// 건물 안 안내: 큰 건물과 층 알아내기, 계단으로 나오는 길, 탈출구가 있는 층
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { parseMap, groundAt } from '../app/ui/js/tnm.js'; import { MapView } from '../app/ui/js/view.js'; import { Houses, legs, strip, layered } from '../app/ui/js/inside.js';
const load = (k) => { const b = zlib.gunzipSync(fs.readFileSync(new URL(`../app/maps/${k}.tnm`, import.meta.url))), m = parseMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); m.key ??= k; return m; }; const view = (m) => { const v = Object.create(MapView.prototype); v.map = m; v.gy = (x, z) => groundAt(m, x, z); return v; };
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
