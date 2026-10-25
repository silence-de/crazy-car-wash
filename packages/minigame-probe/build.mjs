// Bundles the probe into ready-to-import WeChat and Douyin mini-game projects under dist/.
//
//   node build.mjs                                       buttons only
//   node build.mjs --report http://127.0.0.1:4318/report also runs the unattended checks on launch and
//                                                        posts the results there (see serve-report.mjs)
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const at = process.argv.indexOf('--report');
const report = at >= 0 ? process.argv[at + 1] ?? '' : '';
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
    define: { __PROBE_REPORT__: JSON.stringify(report) },
  });
  console.log(`${target}: ${join('dist', target)} (game.js ${(statSync(join(out, 'game.js')).size / 1024).toFixed(1)} KB)`);
}
if (report) console.log(`打开项目后会自动测一遍，结果发到 ${report}`);
