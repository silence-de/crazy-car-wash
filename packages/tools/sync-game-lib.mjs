// Copies @ccw/core and @ccw/platform into the Cocos project, where Creator compiles them together with
// the game's own scripts. The copies are generated (and git-ignored): change the packages, then sync.
//
//   npm run game:sync                       (from the repository root)
//   node sync-game-lib.mjs --out <dir>      write somewhere else (for checking the output)
//
// Creator resolves `import … from './file'` but not a directory import such as '../content', so those
// are written out as '../content/index'. Files are only rewritten when their content changed, and
// .meta files of scripts that still exist are kept, so Creator does not re-import everything.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const at = process.argv.indexOf('--out');
const game = join(root, 'packages', 'game');
const out = at >= 0 ? resolve(process.argv[at + 1]) : join(game, 'assets', 'scripts', 'lib');
if (at < 0 && !existsSync(join(game, 'assets'))) {
  console.error('packages/game 还不是 Cocos 工程：先用 Cocos Creator 3.8.8 在那里新建 Empty (2D) 工程。');
  process.exit(1);
}

const PACKAGES = [
  ['core', join(root, 'packages', 'core', 'src')],
  ['platform', join(root, 'packages', 'platform', 'src')],
];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Rewrites relative module specifiers that name a directory to its index file. */
function rewrite(code, file) {
  return code.replace(/(\bfrom\s+|\bimport\s*\(\s*)'(\.{1,2}\/[^']*)'/g, (all, head, spec) => {
    const target = resolve(dirname(file), spec);
    if (existsSync(`${target}.ts`)) return all;
    if (existsSync(join(target, 'index.ts'))) return `${head}'${spec}/index'`;
    throw new Error(`${relative(root, file)}: cannot resolve '${spec}'`);
  });
}

let written = 0;
let removed = 0;
for (const [name, src] of PACKAGES) {
  const dest = join(out, name);
  const wanted = new Set();
  for (const file of walk(src).filter((f) => f.endsWith('.ts'))) {
    const rel = relative(src, file);
    const header = `// 由 npm run game:sync 从 packages/${name}/src/${rel.split('\\').join('/')} 生成，不要直接改。\n`;
    const code = header + rewrite(readFileSync(file, 'utf8'), file);
    const target = join(dest, rel);
    wanted.add(target);
    if (existsSync(target) && readFileSync(target, 'utf8') === code) continue;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, code);
    written++;
  }
  // scripts that no longer exist in the package go, with their .meta
  if (existsSync(dest)) {
    for (const file of walk(dest).filter((f) => f.endsWith('.ts') && !wanted.has(f))) {
      rmSync(file);
      rmSync(`${file}.meta`, { force: true });
      removed++;
    }
  }
}
console.log(`同步到 ${relative(root, out)}：更新 ${written} 个文件，删除 ${removed} 个`);
