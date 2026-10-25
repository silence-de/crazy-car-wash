// Receives the probe's unattended results (a build made with `--report`), prints them and saves them
// to reports/<platform>-<time>.json.
//
//   node serve-report.mjs [--port 4318] [--once]
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
};
const port = Number(arg('port', '4318'));
const once = process.argv.includes('--once');
const dir = join(here, 'reports');

const server = createServer((req, res) => {
  if (req.method !== 'POST') {
    res.writeHead(404);
    return res.end();
  }
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      res.writeHead(400);
      return res.end();
    }
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${data.kind ?? 'unknown'}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(file, JSON.stringify(data, null, 1));
    console.log(`\n${data.kind} · ${JSON.stringify(data.system ?? {})}`);
    for (const r of data.results ?? []) console.log(`  ${r.label}（${r.ms} ms${r.timedOut ? '，超时' : ''}）: ${r.lines.join(' / ')}`);
    console.log(`  → ${file}`);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
    if (once) server.close();
  });
});
server.listen(port, '127.0.0.1', () => console.log(`等探针的结果：http://127.0.0.1:${port}/report`));
