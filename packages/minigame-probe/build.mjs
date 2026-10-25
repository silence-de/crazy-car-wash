// Bundles the probe into ready-to-import WeChat and Douyin mini-game projects under dist/.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
rmSync(dist, { recursive: true, force: true });

for (const target of ['wechat', 'douyin']) {
  const out = join(dist, target);
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'templates', target), out, { recursive: true });
  await build({
    entryPoints: [join(here, 'src/main.ts')],
    outfile: join(out, 'game.js'),
    bundle: true,
    format: 'iife',
    target: 'es2017',
    charset: 'utf8',
    legalComments: 'none',
    logLevel: 'warning',
  });
  console.log(`${target}: ${join('dist', target)} (game.js ${(statSync(join(out, 'game.js')).size / 1024).toFixed(1)} KB)`);
}
