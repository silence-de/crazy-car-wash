// Assembles the GitHub Pages site in dist-pages/: the page comparing the three ways to play
// (pages/index.html) and the single-file game as play.html (?v=1, ?v=2, ?v=3 pick the version).
// Run after `vite build && node scripts/inline.mjs`; `npm run build:pages` does all three.
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('dist-pages');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
fs.copyFileSync(path.resolve('pages/index.html'), path.join(out, 'index.html'));
fs.copyFileSync(path.resolve('dist/bubble-bay.html'), path.join(out, 'play.html'));
// a plain static site: no Jekyll processing on GitHub Pages
fs.writeFileSync(path.join(out, '.nojekyll'), '');
for (const f of fs.readdirSync(out)) console.log(`${f}  ${(fs.statSync(path.join(out, f)).size / 1024).toFixed(0)} KB`);
