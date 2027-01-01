// 선로의 끝: 게임 자료의 자리가 모두 걸을 수 있는 바닥 위에 있고, 시작 자리마다 탈출구까지 벽을 뚫지 않고 이어지는지
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { parseMap } from '../app/ui/js/tnm.js'; import { MapView } from '../app/ui/js/view.js'; import { Nav } from '../app/ui/js/nav.js'; import { EXTRA_LABELS } from '../app/ui/js/ko.js'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const b = zlib.gunzipSync(fs.readFileSync(new URL('../app/maps/end-of-the-line.tnm', import.meta.url))), m = parseMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), v = Object.create(MapView.prototype); v.map = m; v.gar = null; v.level = null; v.house = null; const N = new Nav(m);
const P = JSON.parse(fs.readFileSync(new URL('../mapbuild/points/end-of-the-line.json', import.meta.url))).spawn, pts = []; for (let i = 0; i < P.length; i += 3) pts.push({ x: P[i] / 100, y: P[i + 1] / 100, z: P[i + 2] / 100 });
const lv = (y) => +Object.entries(m.extra.ranges).find(([, [a, c]]) => y >= a && y < c)[0], W = (p) => { const w = { x: -p.x, z: p.z }; w.level = v.levelAt(w.x, p.y + 1.5, w.z); return w; };
test('자리 97곳이 제 층, 걸을 수 있는 바닥 위에 있다', () => {
  const off = []; for (const p of pts) { const w = W(p), g = N.at(w), q = N.pos(N.snap(w)), d = Math.hypot(q[0] - w.x, q[1] - w.z); if (w.level !== lv(p.y) || d > 2.6) off.push(`${p.x} ${p.y} ${p.z}: 층 ${w.level}, 바닥까지 ${d.toFixed(1)} m (${g})`); } assert.equal(pts.length, 97); assert.deepEqual(off, []);
});
test('시작 자리에서 탈출구 셋까지', () => {
  const S = [[-125, 67], [7, 87], [-187, -28.5], [82, -25], [77.5, 18.5], [50, 64], [-44, -92.5], [5, -81.3]].map(([x, z]) => W(pts.find((p) => Math.hypot(p.x - x, p.z - z) < 9 && p.y < -15))), E = [['물에 잠긴 지하', { x: 124.57, z: 54.69, level: -1 }], ['안내자의 길', { x: -7.13, z: 18.31, level: 4 }], ['삼림', { x: -9.92, z: 38.27, level: 4 }]];
  for (const s of S) for (const [n, e] of E) { const t = performance.now(), r = N.find(s, e), ms = performance.now() - t; assert.ok(r, n); let wall = 0; for (let i = 0; i + 1 < r.pts.length; i++) { const [ax, az, al] = r.pts[i], [bx, bz, bl] = r.pts[i + 1]; if (al !== bl) continue; const d = Math.hypot(bx - ax, bz - az), k = Math.ceil(d / 0.2); for (let j = 0; j < k; j++) { const c = N.at({ x: ax + ((bx - ax) * j) / k, z: az + ((bz - az) * j) / k, level: al }); if (c === 40 || c === 0) wall += d / k; } }
    console.log(`  ${(-s.x).toFixed(0)},${s.z.toFixed(0)} -> ${n}: ${Math.round(r.len)} m, 층 ${[...new Set(r.pts.map((p) => p[2]))].join('>')}, 벽 ${wall.toFixed(1)} m, ${Math.round(ms)} ms`); assert.ok(wall < 1, `${n} 벽 ${wall.toFixed(1)}`); assert.ok(ms < 2500); }
});
test('화면을 보고 따라갈 때도 같은 층으로 안다', async () => {
  const { Follow } = createRequire(import.meta.url)('../app/main/follow.js'), F = new Follow({ file: (k) => fileURLToPath(new URL(`../app/maps/${k}.tnm`, import.meta.url)) }), G = await F.grid('end-of-the-line');
  for (const p of pts) { assert.equal(F.level(G, p), lv(p.y), `${p.x} ${p.y} ${p.z}`); assert.equal(F.level(G, { ...p, y: p.y + 1.5 }), lv(p.y)); }
});
test('방 이름이 제 층의 바닥 위에 있고, 도면이 없는 층에는 무엇이 있는지 적혀 있다', () => {
  const L = EXTRA_LABELS[m.key]; assert.ok(L.length > 40); const off = []; for (const [t, x, z, l] of L) { const q = N.pos(N.snap({ x: -x, z, level: l })), d = Math.hypot(q[0] + x, q[1] - z); if (d > 2.2 || q[2] !== l) off.push(`${t} ${d.toFixed(1)} m`); } assert.deepEqual(off, []);
  for (const f of m.floors) { assert.ok(f.s && f.ko.length > f.s.length, f.ko); assert.equal(!!f.x, !!f.n, f.ko); } assert.equal(m.floors.filter((f) => f.x).length, 4);
});
