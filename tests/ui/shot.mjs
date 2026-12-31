// 개발용 화면 찍기: node shot.mjs <출력폴더> <맵키> '<카메라 json 배열>' [폭] [높이]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire('/tmp/npm/'); const { chromium } = require('playwright-core');
const root = path.resolve(import.meta.dirname, '../..');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.tnm': 'application/octet-stream' };
const srv = http.createServer((q, s) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(0);
const [out, key, cams = '[null]', w = 1456, h = 900, tag = ''] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 1500)); }); p.on('pageerror', (e) => console.log('ERR', e.stack));
await p.goto(`http://127.0.0.1:${srv.address().port}/tests/ui/shot.html`); await p.waitForFunction('window.ready');
let i = 0; for (const c of JSON.parse(cams)) { const r = await p.evaluate(([k, c]) => window.go(k, c), [key, c]); const f = `${out}/${key}${tag}_${i++}.png`; await p.screenshot({ path: f }); console.log(f, JSON.stringify(r)); }
await b.close(); srv.close();
