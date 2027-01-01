// 리저브의 깊은 지하: 높이로 층 알기, 모든 방이 이어지는 길, 레버부터 들르는 D-2 안내, 계단을 내려가며 따라가기
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
let seed = 5; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const need = createRequire(import.meta.url), { Follow } = need('../app/main/follow.js');
import { parseMap } from '../app/ui/js/tnm.js'; import { MapView } from '../app/ui/js/view.js'; import { Houses, legs, short } from '../app/ui/js/inside.js'; import { Nav } from '../app/ui/js/nav.js'; import { Guide, steps } from '../app/ui/js/guide.js'; import { baseLabels } from '../app/ui/js/labels.js';
const file = new URL('../app/maps/reserve.tnm', import.meta.url), b = zlib.gunzipSync(fs.readFileSync(file)), m = parseMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); m.key = 'reserve';
const v = Object.create(MapView.prototype); Object.assign(v, { map: m, gar: null, level: null, house: null, houses: new Houses(m), setRoute() {}, setBeacon() {}, touch() {} }); const n = new Nav(m), W = (x, y, z) => ({ x: -x, y, z, level: v.levelAt(-x, y, z) });
const through = (pts) => { let run = 0, top = 0; for (let i = 1; i < pts.length; i++) { const [ax, az, al] = pts[i - 1], [bx, bz, bl] = pts[i]; if (al !== bl) { run = 0; continue; } const d = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(d / 0.1)); for (let j = 0; j < k; j++) if (n.at({ x: ax + ((bx - ax) * j) / k, z: az + ((bz - az) * j) / k, level: al }) >= 40) top = Math.max(top, (run += d / k)); else run = 0; } return top; }; // 벽(40) 위를 이어서 지나는 거리(m)
const D2 = [-121.5, -17, 172.3], LEVER = [-117.2, -13, 22.7];

test('리저브: 높이로 지하의 층과 어느 벙커인지 안다', () => {
  const at = (x, y, z) => { const w = W(x, y, z), q = v.houses.of(w); return [short(m, w.level ?? null), q?.h ? v.houses.name(q.h, w) : null]; };
  assert.deepEqual(at(...LEVER), ['지하1', '지하 벙커']); assert.deepEqual(at(...D2), ['지하2', '지하 벙커']); assert.deepEqual(at(57.6, -10.7, -129.2), ['지하1', '창고 벙커']); assert.deepEqual(at(62, -5.3, -180), ['입구', '창고 벙커']);
  assert.deepEqual(at(-20, -4.9, 30), ['지상', null]); for (const p of [[-60, -5, -30], [-97, 3.6, 91], [-105, 0.4, 35]]) assert.deepEqual(at(...p), ['지상', null]); // 지하 위의 건물 층이나 땅 위에 있으면 지하로 보지 않는다
  assert.equal(W(-111.4, -12.8, 38).level, -1); assert.equal(W(-62.3, 1.6, 176).level, -1); assert.equal(W(-144.2, -10, 6.2).level, -1); // 문틀 속, 나선 계단 중간, 두 문 사이의 퀘스트 자리
  const L = baseLabels(m).filter((l) => l.level != null); assert.ok(L.length > 20); for (const l of L) assert.ok(m.floors.find((f) => f.level === l.level).rooms.some((r) => Math.abs(r.y + 1.5 - l.fy) < 0.01), `${l.text}: 방 안이 아니다`);
});
test('리저브: 지하의 모든 방이 벽을 넘지 않고 땅 위까지 이어진다', () => {
  const { w, size, g } = n, free = (c) => c > 0 && c <= 20, seen = new Uint8Array(g.length), Q = [n.snap(W(-20, -4.9, 30))]; seen[Q[0]] = 1;
  while (Q.length) { const k = Q.pop(), l = Math.floor(k / size), q = k - l * size, i = q % w, put = (o) => { if (!seen[o] && free(g[o])) { seen[o] = 1; Q.push(o); } }; if (i) put(k - 1); if (i < w - 1) put(k + 1); if (q >= w) put(k - w); if (q < size - w) put(k + w); if (g[k] >= 7 && g[k] <= 9) for (const d of [-1, 1]) { const o = k + d * size; if (l + d >= 0 && l + d < n.levels.length && g[o] >= 7 && g[o] <= 9) put(o); } }
  let lost = 0, all = 0; for (let k = size; k < g.length; k++) if (free(g[k]) && g[k] < 20) { all++; if (!seen[k]) lost++; } assert.ok(all > 60000, String(all)); assert.ok(lost < 80, `길이 안 닿는 칸 ${lost} / ${all}`); // 20 은 널빤지 길 가장자리처럼 타고 넘는 턱. 남는 것은 문이 안 그려진 구석 몇 칸
});
test('리저브: D-2 는 전원 레버를 먼저 들르고, 레버를 올리면 지하 2층으로 안내한다', async () => {
  const acts = [], G = new Guide(v, (k, o) => acts.push([k, o.id])), P = (a) => ({ x: a[0], y: a[1], z: a[2] }); G.open(m, 'reserve'); const e = { id: 'd2', k: 'EXFIL_Bunker_D2', name: 'D-2', f: 'pmc', t: 2, pull: 'D-2 전원 레버', lever: P(LEVER), ...P(D2) }, near = { id: 'gate', name: 'Gate', f: 'shared', t: 2, lever: { x: -60, y: -5, z: 78 }, x: 62, y: -5.3, z: -190 }, D = { maps: { reserve: { ex: [e, near, { id: 'far', name: 'Far', f: 'shared', t: 2, x: -35, y: -5, z: -180 }], tr: [] } }, byId: new Map() };
  const S = { settings: { route: { mode: 'fast', end: true } }, quest: { picks: [], objs: {} }, plan: { end: 'd2', visited: [], extra: [], shut: [] }, raid: { side: 'pmc', t0: 1 }, pos: { map: 'reserve', x: -20, y: -4.9, z: 30, yaw: 90 } };
  await G.plan(S, D); assert.deepEqual(G.chain.map((c) => c.exit?.name || c.t.name), ['D-2 전원 레버', 'D-2']); assert.ok(G.segs.every((s) => through(s.pts) < 0.8)); assert.match(steps(G.info, m).join(' > '), /^바깥.* > 지하1/); assert.equal(G.info.floor, '지하 1층'); assert.deepEqual([...new Set(legs(G.segs[1].pts).map((l) => l.level))], [-1, -2]);
  S.pos = { map: 'reserve', ...P(LEVER), yaw: 0 }; await G.plan(S, D); assert.deepEqual(acts, [['visit', 'lever:d2']]); S.plan.visited = ['lever:d2']; await G.plan(S, D); assert.deepEqual(G.chain.map((c) => c.exit?.name), ['D-2']); assert.ok(G.info.len < 260); assert.equal(G.info.floor, '지하 2층');
  S.plan = { end: 'auto', visited: [], extra: [], shut: [] }; S.pos = { map: 'reserve', x: 57, y: -10.7, z: -129, yaw: 0 }; await G.plan(S, D); assert.equal(G.end.id, 'far'); // 문은 코앞이라도 레버가 멀면 그만큼 먼 곳으로 친다
  S.raid.side = 'scav'; S.plan.end = 'd2'; await G.plan(S, D); assert.deepEqual(G.chain.map((c) => c.exit?.name), ['D-2']); // 스캐브는 레버 없이
});
test('리저브: 계단을 내려가면 따라가던 자리도 지하로 내려간다', async () => {
  const R = Math.PI / 180, wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180; let low = 0, err = 0;
  for (const [a, c] of [[[-20, -4.9, 30], LEVER], [[-150, -4.9, 20], [-105, -12.9, 42]], [[-60, -4.9, 60], [-117, -13, 30]], [LEVER, D2]]) for (let k = 0; k < 2; k++) {
    let t = 1e12, e = null, yaw = null; const F = new Follow({ file: () => file, now: () => t }); F.on('est', (q) => { if (q) e = q; }); await F.begin('r', 'reserve'); const P = n.find(W(...a), W(...c)).pts;
    for (let i = 0; i + 1 < P.length; i++) { const dx = P[i][0] - P[i + 1][0], dz = P[i + 1][1] - P[i][1], L = Math.hypot(dx, dz); if (L < 0.05) continue; const h = Math.atan2(dx, dz) / R; if (yaw == null) { yaw = h; F.fix({ x: -P[0][0], y: a[1], z: P[0][1], yaw, t }); } const go = (o) => { t += 100; F.see({ dt: 0.1, sure: 1, see: true, n: 40, c: 0.9, ...o }); }; for (let left = wrap(h - yaw); Math.abs(left) > 1; ) { const d = Math.sign(left) * Math.min(18, Math.abs(left)); left -= d; yaw += d; go({ dyaw: d, dir: null, v: 0, move: 0 }); } const s = Math.max(1, Math.round(L / 0.32)); for (let j = 0; j < s; j++) go({ dyaw: 0, dir: 0, v: (L / s / 0.1) * 0.844, move: 5 }); }
    if (e.level === W(...c).level) low++; err += Math.hypot(e.x - c[0], e.z - c[2]); F.stop(); }
  console.log('  층을 맞힌 판', low, '/ 8, 끝 자리 평균', (err / 8).toFixed(1), 'm'); assert.ok(low >= 6, `${low} / 8`); assert.ok(err / 8 < 12, String(err / 8));
  const F = new Follow({ file: () => file }), G = await F.grid('reserve'); assert.deepEqual([LEVER, D2, [-111.4, -12.8, 38], [-62.3, 1.6, 176], [-60, -5, -30], [57.6, -10.7, -129.2], [-20, -4.9, 30]].map(([x, y, z]) => F.level(G, { x, y, z })), [-1, -2, -1, -1, 1, -1, 1]);
});
