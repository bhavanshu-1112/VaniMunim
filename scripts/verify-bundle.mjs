import { readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const MAX_GZIP_BYTES = 200 * 1024;
const distDir = resolve('apps/web/dist');
const indexHtmlPath = join(distDir, 'index.html');

if (!existsSync(indexHtmlPath)) {
  console.error('[bundle] apps/web/dist/index.html not found; run build first.');
  process.exit(1);
}

const html = readFileSync(indexHtmlPath, 'utf8');
const scriptMatches = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
const preloadMatches = [...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)].map(
  (m) => m[1],
);

const initialScripts = [...new Set([...scriptMatches, ...preloadMatches])].filter(Boolean);

let totalGzip = 0;
for (const src of initialScripts) {
  const normalized = src.replace(/^\//, '');
  const assetPath = join(distDir, normalized);
  if (!existsSync(assetPath)) continue;
  const gz = gzipSync(readFileSync(assetPath)).byteLength;
  totalGzip += gz;
  console.log(`[bundle] ${normalized}: ${(gz / 1024).toFixed(2)} KB gzipped`);
}

console.log(
  `[bundle] Initial JS total: ${(totalGzip / 1024).toFixed(2)} KB gzipped (limit: 200.00 KB)`,
);

if (totalGzip > MAX_GZIP_BYTES) {
  console.error('[bundle] Initial JS bundle exceeds 200 KB gzipped limit.');
  process.exit(1);
}
