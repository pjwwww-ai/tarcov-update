// 실내 맵에서 끊긴 곳이 없는지: 걸어서, 또 계단으로 이어지는 칸을 모두 세어 본다
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { parseMap } from '../app/ui/js/tnm.js'; import { MapView } from '../app/ui/js/view.js'; import { Nav } from '../app/ui/js/nav.js';
const load = (k) => { const b = zlib.gunzipSync(fs.readFileSync(new URL(`../app/maps/${k}.tnm`, import.meta.url))), m = parseMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); m.key ??= k; return m; };
const view = (m) => { const v = Object.create(MapView.prototype); v.map = m; return v; }, free = (c) => c > 0 && c <= 20;
// 게임 좌표 (x, z, 층) 에서 걸어서 못 가는 칸의 수와 전체 칸의 수
function cut(m, x, z, level) {
  const n = new Nav(m), { w, size, g } = n, seen = new Uint8Array(g.length), Q = [n.snap({ x: -x, z, level })], floors = g.length / size; seen[Q[0]] = 1; const put = (o) => { if (!seen[o] && free(g[o])) { seen[o] = 1; Q.push(o); } };
  while (Q.length) { const k = Q.pop(), l = Math.floor(k / size), q = k - l * size, i = q % w; if (i) put(k - 1); if (i < w - 1) put(k + 1); if (q >= w) put(k - w); if (q < size - w) put(k + w); if (g[k] >= 7 && g[k] <= 9) for (const d of [-1, 1]) { const o = k + d * size; if (l + d >= 0 && l + d < floors && g[o] >= 7 && g[o] <= 9) put(o); } }
  let all = 0, off = 0; for (let k = 0; k < g.length; k++) if (free(g[k])) { all++; if (!seen[k]) off++; } return [off, all];
}
test('연구소: 격납고, 2동 복도, 격리 구역까지 모두 걸어서 갈 수 있다', () => {
  const m = load('the-lab'), [off, all] = cut(m, -180, -335, 1); assert.ok(off < all * 0.02, `${off}/${all}`); const v = view(m); assert.equal(v.levelAt(96.8, 1.5, -434.8), 1); // 격리 구역 안
  const n = new Nav(m); for (const [to, lv] of [[[-96.8, -434.8], 1], [[-231.5, -457.8], 1], [[-170.5, -218.9], 1]]) { const r = n.find({ x: 180, z: -335, level: 2 }, { x: -to[0], z: to[1], level: lv }); assert.ok(r && Math.hypot(r.pts.at(-1)[0] + to[0], r.pts.at(-1)[1] - to[1]) < 4, String(to)); }
});
test('쇄빙선: 기관실에서 함교까지 사다리로 이어진다', () => {
  const m = load('icebreaker'), [off, all] = cut(m, 0, 0, 2); assert.ok(off < all * 0.03, `${off}/${all}`); const n = new Nav(m), r = n.find({ x: 0, z: -10, level: -2 }, { x: 0, z: 30, level: 9 }), seen = []; assert.ok(r); for (const p of r.pts) if (seen.at(-1) !== p[2]) seen.push(p[2]); assert.deepEqual(seen, [...Array(seen.length).keys()].map((i) => seen[0] + i)); assert.deepEqual([seen[0], seen.at(-1)], [-2, 9]);
});
test('끊긴 작은 조각 옆에서 시작하거나 그 위로 가도 길을 찾는다 (쇄빙선 시작 자리는 갑판 끝 바로 밖이다)', () => {
  const n = new Nav(load('icebreaker')), heli = { x: -0.3, z: -66, level: 2 }, a = n.find({ x: 1.4, z: 81.7, level: 1 }, heli), b = n.find(heli, { x: 1.4, z: 77, level: 1 }); assert.ok(a && a.len > 130 && a.len < 190, String(a?.len)); assert.ok(b && Math.hypot(b.pts.at(-1)[0] - 1.4, b.pts.at(-1)[1] - 77) < 9);
});
test('미궁: 스위치로 지나는 통로와 2호실 계단까지 끊긴 곳이 없다', () => { const [off, all] = cut(load('the-labyrinth'), 0, 20, 1); assert.ok(off < 20, `${off}/${all}`); });
test('터미널: 게임 속 높이(바다보다 60 m쯤 아래)에서 건물 안을 알아본다', () => { const v = view(load('terminal')); assert.equal(v.levelAt(-126, -60.1, -419), 1); });
