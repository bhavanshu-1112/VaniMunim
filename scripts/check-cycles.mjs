import { parseDependencyTree, parseCircular } from 'dpdm';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const targets = [
  'packages/shared/src/index.ts',
  'apps/server/src/index.ts',
  'apps/web/src/main.tsx',
].filter((p) => existsSync(resolve(p)));

let foundCycles = false;

for (const entry of targets) {
  const tree = await parseDependencyTree(entry, {
    extensions: ['.ts', '.tsx', '.js', '.mjs'],
    exclude: /node_modules/,
  });
  const circulars = parseCircular(tree);
  if (circulars.length > 0) {
    foundCycles = true;
    console.error(`Circular dependencies detected in ${entry}:`);
    for (const cycle of circulars) {
      console.error('  ->', cycle.join(' -> '));
    }
  } else {
    console.log(`[cycles] OK: ${entry} (0 cycles)`);
  }
}

if (foundCycles) {
  process.exit(1);
}
