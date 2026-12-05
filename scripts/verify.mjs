import { spawnSync } from 'node:child_process';

const steps = [
  { name: 'Lint (ESLint)', cmd: 'npm', args: ['run', 'lint'] },
  { name: 'Format check (Prettier)', cmd: 'npm', args: ['run', 'format:check'] },
  { name: 'Typecheck', cmd: 'npm', args: ['run', 'typecheck'] },
  { name: 'Circular dependency check', cmd: 'npm', args: ['run', 'cycles'] },
  { name: 'Build workspaces', cmd: 'npm', args: ['run', 'build'] },
  { name: 'Unit tests', cmd: 'npm', args: ['run', 'test:unit'] },
  { name: 'Integration tests', cmd: 'npm', args: ['run', 'test:int'] },
  { name: 'Security tests', cmd: 'npm', args: ['run', 'test:security'] },
  { name: 'E2E + Accessibility tests', cmd: 'npm', args: ['run', 'test:e2e'] },
  { name: 'Bundle size budget', cmd: 'npm', args: ['run', 'bundle'] },
  { name: 'Dependency audit', cmd: 'npm', args: ['run', 'audit:deps'] },
  { name: 'Secrets scan', cmd: 'npm', args: ['run', 'secrets'] },
];

for (const step of steps) {
  console.log(`\n=== [verify] ${step.name} ===`);
  const res = spawnSync(step.cmd, step.args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, '--experimental-vm-modules']
        .filter(Boolean)
        .join(' '),
    },
  });
  if (res.status !== 0) {
    console.error(`\n[verify] FAILED at: ${step.name} (exit ${res.status ?? 1})`);
    process.exit(res.status ?? 1);
  }
}

console.log('\n[verify] ALL GATES PASSED');
