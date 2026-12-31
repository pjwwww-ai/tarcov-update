// 새 버전 알리기: node build/feed.mjs <비밀 열쇠 파일> "<바뀐 점 1>" "<바뀐 점 2>" ...
// 릴리스에 올라간 묶음을 내려받아 지금 소스와 똑같은지 보고, 지문을 적어 서명한 latest.json 을 만든다. 비밀 열쇠는 저장소에 두지 않는다.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
const [keyFile, ...notes] = process.argv.slice(2), root = path.resolve(import.meta.dirname, '..'), app = path.join(root, 'app'), version = JSON.parse(fs.readFileSync(path.join(app, 'package.json'))).version, repo = 'https://github.com/pjwwww-ai/tarcov-update/releases/download';
const get = async (name) => { const r = await fetch(`${repo}/v${version}/${name}`); if (!r.ok) throw new Error(`${name}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); }; const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const gz = await get(`app-${version}.asar.gz`), raw = zlib.gunzipSync(gz); // asar: 머리(json) + 파일 내용
const hs = raw.readUInt32LE(12), head = JSON.parse(raw.subarray(16, 16 + hs).toString('utf8')), base = 8 + raw.readUInt32LE(4); const list = []; (function walk(n, p) { for (const [k, v] of Object.entries(n.files)) v.files ? walk(v, p + k + '/') : list.push([p + k, raw.subarray(base + +v.offset, base + +v.offset + v.size)]); })(head, '');
const src = []; (function walk(d, p) { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name), p + e.name + '/') : src.push(p + e.name); })(app, '');
const diff = list.filter(([n, b]) => !src.includes(n) || !fs.readFileSync(path.join(app, n)).equals(b)).map((x) => x[0]), lost = src.filter((n) => !list.some((x) => x[0] === n)); if (diff.length || lost.length) throw new Error(`소스와 다른 파일: ${[...diff, ...lost].join(', ')}`);
const body = JSON.stringify({ version, notes, minRuntime: 1, setup: { url: `${repo}/v${version}/tarkov-navi-setup.exe` }, app: { url: `${repo}/v${version}/app-${version}.asar.gz`, size: gz.length, sha256: sha(gz) } });
const sig = crypto.sign(null, Buffer.from(body, 'utf8'), fs.readFileSync(keyFile)).toString('base64'); fs.writeFileSync(path.join(root, 'latest.json'), JSON.stringify({ 내용: body, 서명: sig }, null, 1) + '\n');
const { readFeed } = createRequire(import.meta.url)('../app/main/updater.js'); console.log('파일', list.length, '개 같음,', readFeed(fs.readFileSync(path.join(root, 'latest.json'), 'utf8')));
