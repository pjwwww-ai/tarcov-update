// 건물 안 안내: 큰 건물과 층 알아내기, 계단으로 나오는 길, 탈출구가 있는 층
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { parseMap } from '../app/ui/js/tnm.js'; import { MapView } from '../app/ui/js/view.js'; import { Houses, legs, strip, layered, short } from '../app/ui/js/inside.js'; import { Nav } from '../app/ui/js/nav.js'; import { Guide, steps } from '../app/ui/js/guide.js';
const load = (k) => { const b = zlib.gunzipSync(fs.readFileSync(new URL(`../app/maps/${k}.tnm`, import.meta.url))), m = parseMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); m.key ??= k; return m; }; const view = (m) => { const v = Object.create(MapView.prototype); v.map = m; v.gar = m.floors.find((f) => f.u) || null; v.level = v.rest; v.house = null; return v; };
const at = (v, H, x, y, z) => { const w = { x: -x, y, z }; w.level = v.levelAt(w.x, y, z); return { w, q: H.of(w) }; };

test('스트리트 영화관 2층: 건물과 층을 알고, 계단으로 1층까지 나온다', () => {
  const m = load('streets-of-tarkov'), v = view(m), H = new Houses(m), { w, q } = at(v, H, -150, 11.6, 404); assert.equal(H.name(q.h, w), '영화관'); assert.equal(q.level, 2); const r = H.down(w, { x: w.x + 200, z: w.z }); assert.ok(r); assert.deepEqual(legs(r.pts).map((l) => l.level), [2, 1]); assert.ok(r.len < 200); assert.equal(at(v, H, -150, 60, 404).q?.h ?? null, null);
});
test('작은 건물은 안에 있다는 것만, 길 위에서는 아무것도', () => {
  const m = load('customs'), v = view(m), H = new Houses(m); const hut = at(v, H, 83, 3.2, -150).q; assert.equal(hut.h, null); assert.equal(hut.name, '폐가'); assert.equal(at(v, H, 200, 2, 125).q, null); assert.equal(H.name(at(v, H, 183, 7.9, 167).q.h), '3층 기숙사');
});
test('이름이 있는 큰 건물마다 층이 있고, 계단이 있는 곳은 위층에서 내려온다', () => {
  let n = 0; for (const k of ['customs', 'streets-of-tarkov', 'shoreline', 'ground-zero', 'interchange', 'reserve']) { const m = load(k), H = new Houses(m); for (const h of H.list) { n++; assert.ok(h.levels.length); assert.ok(h.long >= h.short); for (const l of h.levels) assert.ok(Number.isFinite(H.y(h, l))); } } assert.equal(n, 48);
});
test('연구소 탈출구가 있는 층', () => {
  const m = load('the-lab'), v = view(m), L = (x, z, lo, hi) => v.levelIn(-x, z, lo, hi); assert.equal(L(-170.5, -218.9, -0.6, 11.7), 1); assert.equal(L(-231.5, -457.8, 0, 12.4), 1); assert.equal(L(-111.8, -408.5, 3.9, 6.9), 2); assert.equal(L(-122.9, -258.3, -4.9, -2.4), -1);
  assert.ok(layered(m)); assert.ok(!layered(load('factory'))); v.follow = true; v.player = { level: 2 }; v.level = 2; assert.deepEqual(strip(v, { legs: [{ level: 2, len: 5 }, { level: 1, len: 3 }, { level: -1, len: 9 }] }).map((q) => [q.t, q.on, q.go]), [['2층', true, 0], ['1층', false, -1], ['지하', false, 0]]);
});
// 길이 벽(40) 위로 이어서 지나는 가장 긴 거리(m). 모서리를 둥글게 도느라 벽 끝을 스치는 것은 0.8 m 까지 봐준다
const through = (n, pts) => { let run = 0, top = 0; for (let i = 1; i < pts.length; i++) { const [ax, az, al] = pts[i - 1], [bx, bz, bl] = pts[i]; if (al !== bl) { run = 0; continue; } const d = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(d / 0.1)); for (let j = 0; j < k; j++) if (n.at({ x: ax + ((bx - ax) * j) / k, z: az + ((bz - az) * j) / k, level: al }) >= 40) top = Math.max(top, (run += d / k)); else run = 0; } return top; };
test('팩토리: 지상과 지하로만 나누고, 기숙사(사무동)에 들어가야 안쪽을 보여 준다', () => {
  const m = load('factory'), v = view(m), H = new Houses(m), g = (x, y, z) => { const { w, q } = at(v, H, x, y, z); return [w.level, q?.h ? H.name(q.h, w) : null]; };
  assert.deepEqual(g(20, 5.7, 41.5), [2, '기숙사 (사무동)']); assert.deepEqual(g(22, 1.5, 6), [1, null]); assert.deepEqual(g(30, 9.6, -12), [3, null]); assert.deepEqual(g(8, -1.4, 0), [-1, null]);
  assert.equal(v.rest, 1); v.level = 1; assert.deepEqual([1, 2, 3, -1].map((l) => v.sees(l)), [true, true, true, false]); v.level = -1; assert.deepEqual([1, 2, -1].map((l) => v.sees(l)), [false, false, true]); v.house = H.list[0]; v.level = 2; assert.deepEqual([1, 2, 3].map((l) => v.sees(l)), [false, true, false]);
  const n = new Nav(m); for (const [to, lv] of [[[23.8, 68.9], 1], [[-17.5, -61.3], 1], [[73.9, -29.1], -1]]) { const r = n.find({ x: -20, z: 41.5, level: 2 }, { x: -to[0], z: to[1], level: lv }); assert.ok(r); assert.ok(through(n, r.pts) < 0.8); assert.equal(r.pts.at(-1)[2], lv); }
});
test('인터체인지: 지하 주차장과 매장 층을 높이로 나누고, 차가 드나드는 입구 열두 곳이 모두 길과 이어진다', () => {
  const m = load('interchange'), v = view(m), H = new Houses(m), L = (x, y, z) => { const { w, q } = at(v, H, x, y, z); return [w.level == null ? null : short(m, w.level), q?.h ? H.name(q.h, w) : null]; };
  assert.deepEqual(L(20, 22.9, -130), ['지하', '쇼핑몰']); assert.deepEqual(L(-20, 28.7, -55), ['1층', '쇼핑몰']); assert.deepEqual(L(60, 38.2, -100), ['2층', '쇼핑몰']); assert.deepEqual(L(112, 23, -160), [null, null]); assert.deepEqual(L(-95, 20.3, -55), ['지하', '쇼핑몰']);
  assert.deepEqual(L(-150, 28.7, -40), ['1층', '쇼핑몰']); assert.deepEqual(L(101.5, 23, -150), [null, null]); // 벽에 붙어 서도 아래층으로 보이지 않고, 밖에서 벽에 붙으면 밖이다
  assert.equal(v.levelIn(47.7, 44.1, 21.3, 24.6), 1); assert.equal(v.levelIn(97.5, -73.1, 15.6, 20.6), 1); assert.equal(v.levelIn(-112, -160, 20, 25), null); assert.ok(Math.abs(v.gy(162, -294) - 26.5) < 0.6); assert.ok(Math.abs(v.gy(95, -55) - 18.7) < 0.1); // 경사로 꼭대기, 스캐브 캠프 바닥
  const n = new Nav(m), E = [[-86, -226, -112, -226], [-92, -97, -116, -97], [-92, -15, -116, -15], [-86, 127, -112, 127], [-36, 186, -36, 215], [77, 197, 77, 218], [-21, -298, -21, -332], [80, -306, 80, -332], [150, -254, 175, -254], [150, 143, 175, 143], [190, -125, 205, -125], [190, 20, 205, 20]];
  for (const [ax, az, bx, bz] of E) { const r = n.find({ x: ax, z: az }, { x: bx, z: bz }); assert.ok(r.len < Math.hypot(ax - bx, az - bz) * 1.5 + 3, `입구 ${ax},${az}: ${r.len}`); assert.ok(through(n, r.pts) < 0.8); }
});
test('인터체인지: 2층 매장에서 지하를 지나 도로로, 하역장에서는 경사로로', () => {
  const m = load('interchange'), v = view(m); v.houses = new Houses(m); const g = new Guide(v, () => {}); g.open(m, 'interchange'); const H = v.houses, n = H.nav(H.list[0]), W = (x, y, z) => { const w = { x, y, z }; w.level = v.levelAt(x, y, z); return w; }, under = (x, z) => [5, 42].includes(g.nav.at({ x, z }));
  const r = g.way(W(-60, 38.2, -100), W(-112, 23, -226), 'fast'), q = legs(r.pts, under); assert.deepEqual(q.map((l) => [l.level, l.out]), [[3, undefined], [2, undefined], [1, false], [1, true]]); assert.ok(r.len < 420, String(r.len)); assert.match(steps({ legs: q }, m).join(' > '), /^2층.* > 1층.* > 지하.* > 바깥/); // 서쪽 길로
  const b = g.way(W(-112, 23, -226), W(-60, 38.2, -100), 'fast'); assert.ok(Math.abs(b.len - r.len) < 40); // 거꾸로도
  const d = g.way(W(140, 28.7, -55), W(205, 23, -260), 'fast'); assert.deepEqual(legs(d.pts, under).map((l) => l.level), [2, 1]); const hop = d.pts.findIndex((p, i) => p[2] === 2 && d.pts[i + 1][2] !== 2); assert.ok(v.gar.tops.length === 4 && d.pts[hop][0] > 155, '하역장 쪽 경사로로 내려간다'); assert.ok(through(n, d.pts.slice(0, hop + 1)) < 0.8);
  for (const s of [...v.gar.stairs, ...H.floor(3).stairs]) { const c = s.r[0], x = (c[0] + c[4]) / 20, z = (c[1] + c[5]) / 20, up = s.c === 8 ? 2 : 2, t = n.find({ x, z, level: s.c === 8 ? 1 : 3 }, { x: 30, z: -55, level: up }); assert.ok(t); assert.ok(through(n, t.pts) < 0.8, `계단 ${x},${z}: ${through(n, t.pts)}`); } // 계단마다 벽을 넘지 않고 1층 매장에 닿는다
});
