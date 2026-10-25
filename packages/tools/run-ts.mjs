// Runs a TypeScript tool from this package: bundles it with esbuild (workspace packages included,
// so @ccw/core comes straight from its sources) and runs the bundle with the remaining arguments.
//
//   node run-ts.mjs src/calibrate.ts --days 6
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const [entry, ...args] = process.argv.slice(2);
if (!entry) {
  console.error('usage: node run-ts.mjs <file.ts> [args…]');
  process.exit(1);
}
const dir = mkdtempSync(join(tmpdir(), 'ccw-tool-'));
const outfile = join(dir, 'tool.mjs');
await build({ entryPoints: [resolve(entry)], bundle: true, platform: 'node', format: 'esm', target: 'node20', outfile, logLevel: 'warning' });
process.argv = [process.argv[0], resolve(entry), ...args];
try {
  await import(pathToFileURL(outfile).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
