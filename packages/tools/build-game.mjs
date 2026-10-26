// Builds the Cocos project for a mini-game platform with Creator's command line, using the options in
// packages/game/build-config/<platform>.json:
//
//   npm run game:build                      (WeChat; syncs core and platform first)
//   node build-game.mjs wechatgame
//
// Quit the Creator editor first: a second Creator process on the same project shares library/ and temp/.
// CCW_CREATOR points at another Creator binary; the default is the 3.8.8 install from Cocos Dashboard.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const project = join(root, 'packages', 'game');
const platform = process.argv[2] ?? 'wechatgame';
const config = join(project, 'build-config', `${platform}.json`);
const creator = process.env.CCW_CREATOR ?? '/Applications/Cocos/Creator/3.8.8/CocosCreator.app/Contents/MacOS/CocosCreator';

if (!existsSync(config)) {
  console.error(`没有 ${platform} 的构建配置：${config}`);
  process.exit(1);
}
if (!existsSync(creator)) {
  console.error(`找不到 Cocos Creator：${creator}（可以用 CCW_CREATOR 指定）`);
  process.exit(1);
}
let running = '';
try {
  running = execFileSync('pgrep', ['-fl', `CocosCreator --project ${project}`], { encoding: 'utf8' });
} catch {
  // pgrep exits 1 when nothing matches
}
if (running.trim()) {
  console.error('Creator 编辑器正开着这个工程，先退出编辑器再构建。');
  process.exit(1);
}

const result = spawnSync(creator, ['--project', project, '--build', `configPath=${config}`], { stdio: 'inherit' });
// Creator exits with 36 when the build succeeded.
if (result.status !== 36) {
  console.error(`构建失败（退出码 ${result.status}），日志在 packages/game/temp/builder/log/`);
  process.exit(1);
}

const out = join(project, 'build', platform);
const size = (dir) => readdirSync(dir).reduce((s, name) => {
  const p = join(dir, name);
  const st = statSync(p);
  return s + (st.isDirectory() ? size(p) : st.size);
}, 0);
const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;
const subpackages = join(out, 'subpackages');
const sub = existsSync(subpackages) ? size(subpackages) : 0;
const total = size(out);
console.log(`\n构建完成：${out}`);
console.log(`主包 ${mb(total - sub)}（上限 4 MB），分包 ${mb(sub)}，合计 ${mb(total)}`);
