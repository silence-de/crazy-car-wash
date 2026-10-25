// Assemble the artifact page: title + meta + inlined CSS + body markup + inlined JS,
// without doctype/html/head/body (the claude.ai artifact host wraps the page in its own skeleton).
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist-artifact');
const out = path.resolve(process.argv[2] || path.join(dist, 'bubble-bay.html'));
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const pick = (re, what) => {
  const m = html.match(re);
  if (!m) throw new Error(`could not find ${what} in dist-artifact/index.html`);
  return m;
};
const title = pick(/<title>([^<]*)<\/title>/, 'title')[1];
const cssFile = pick(/<link rel="stylesheet"[^>]*href="\.\/(assets\/[^"]+\.css)"[^>]*>/, 'stylesheet')[1];
const jsFile = pick(/<script type="module"[^>]*src="\.\/(assets\/[^"]+\.js)"[^>]*><\/script>/, 'module script')[1];
const body = pick(/<body>([\s\S]*)<\/body>/, 'body')[1].replace(/<script[\s\S]*?<\/script>/g, '').trim();
const css = fs.readFileSync(path.join(dist, cssFile), 'utf8');
const js = fs.readFileSync(path.join(dist, jsFile), 'utf8').replace(/<\/script/gi, '<\\/script');
const page = [
  `<title>${title}</title>`,
  '<meta name="claude:viewport-fit-sides" content="cover">',
  `<style>${css}</style>`,
  body,
  `<script type="module">${js}</script>`,
  '',
].join('\n');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
console.log(`wrote ${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
