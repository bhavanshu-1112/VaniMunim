import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'coverage',
  'playwright-report',
  'test-results',
  '.pglite-data',
]);

const SECRET_PATTERNS = [
  { name: 'Google API Key', regex: /AIza[0-9A-Za-z_-]{35}/g },
  { name: 'Private Key PEM', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: 'GCP Service Account JSON', regex: /"type"\s*:\s*"service_account"/g },
  {
    name: 'Generic Bearer/Secret Assignment',
    regex: /(GEMINI_API_KEY|JWT_SECRET)[ \t]*=[ \t]*(?!dev-only|your_|changeme|<)[^\s'"]{16,}/g,
  },
];

const ALLOWLIST_PATHS = new Set(['.env.example']);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (IGNORE_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full, out);
    } else if (st.isFile() && st.size < 1024 * 1024) {
      out.push(full);
    }
  }
  return out;
}

let findings = 0;
const root = process.cwd();
for (const file of walk(root)) {
  const rel = relative(root, file).replace(/\\/g, '/');
  if (ALLOWLIST_PATHS.has(rel) || rel.endsWith('.test.ts') || rel.endsWith('.security.test.ts')) {
    continue;
  }
  const content = readFileSync(file, 'utf8');
  for (const pat of SECRET_PATTERNS) {
    if (pat.regex.test(content)) {
      console.error(`[secrets] Potential ${pat.name} in ${rel}`);
      findings += 1;
    }
  }
}

const gitleaks = spawnSync('gitleaks', ['version'], { stdio: 'ignore' });
if (gitleaks.status === 0) {
  const res = spawnSync('gitleaks', ['detect', '--no-git', '--source', '.'], { stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
} else {
  console.log('[secrets] gitleaks CLI not installed; ran built-in regex scanner.');
}

if (findings > 0) {
  process.exit(1);
}
console.log('[secrets] OK: 0 secrets detected');
