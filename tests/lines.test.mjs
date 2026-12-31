// 곧은 선으로 고개 각도와 벽이 뻗은 쪽 재기, 땅 무늬로 걸은 거리와 돈 각도 재기, 지도의 벽으로 보는 쪽 바로잡기
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { createRequire } from 'node:module'; const need = createRequire(import.meta.url), { Lines, thin } = need('../app/main/lines.js'), { Floor } = need('../app/main/floor.js'), { Eye } = need('../app/main/eye.js'), { Tracker, Grid, Walls, wrap } = need('../app/main/track.js');
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; Math.random = rnd; const D = Math.PI / 180, W = 320, H = 180, f = H / 2 / Math.tan(27 * D);

// 창문이 늘어선 네모난 마당(24 × 16 m)과 얼룩진 바닥. 눈높이 1.6 m. 한 화소를 아홉 군데에서 재어 고르게 한다(게임 화면도 크게 그린 것을 줄여서 본다)
const spot = Float32Array.from({ length: 256 * 256 }, rnd), stain = (x, z) => { const u = Math.floor(x), v = Math.floor(z), s = x - u, t = z - v, q = (i, j) => spot[(((v + j) & 255) << 8) + ((u + i) & 255)]; return (q(0, 0) * (1 - s) + q(1, 0) * s) * (1 - t) + (q(0, 1) * (1 - s) + q(1, 1) * s) * t; };
const see = ({ x = 0, z = 0, yaw = 0, pitch = 0, road = false }) => {
  const Y = new Uint8Array(W * H), sy = Math.sin(yaw * D), cy = Math.cos(yaw * D), sp = Math.sin(pitch * D), cp = Math.cos(pitch * D); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let sum = 0; for (let q = 0; q < 9; q++) {
    const a = (i + (q % 3) / 3 + 1 / 6 - W / 2) / f, b = -(j + Math.floor(q / 3) / 3 + 1 / 6 - H / 2) / f, up = b * cp + sp, go = cp - b * sp, dx = a * cy + go * sy, dz = go * cy - a * sy, tx = dx > 0 ? (12 - x) / dx : (-12 - x) / dx, tz = dz > 0 ? (8 - z) / dz : (-8 - z) / dz, t = Math.min(tx, tz), h = 1.6 + up * t; let c;
    if (h < 0) { const k = -1.6 / up, X = x + dx * k, Z = z + dz * k; c = road ? (Math.abs((((X % 2.4) + 2.4) % 2.4) - 1.2) < 0.1 ? 235 : 70 + 26 * stain(X * 3 + 40, Z * 3 + 40) + 18 * stain(X * 9 + 90, Z * 9 + 7)) : 60 + 70 * stain(X * 3 + 40, Z * 3 + 40) + 50 * stain(X * 9 + 90, Z * 9 + 7); } else if (h > 7) c = 205; else { const u = (((tx < tz ? z + dz * t : x + dx * t) % 2) + 2) % 2, v = h % 2.4; c = u > 0.6 && u < 1.5 && v > 0.9 && v < 2 ? 35 : 130; } sum += c / 9;
  } Y[j * W + i] = Math.max(0, Math.min(255, sum + (rnd() - 0.5) * 8)); } return Y;
};
const all = new Uint8Array((W * H) / 4).fill(1), flat = (Y) => Float32Array.from(Y);

test('곧게 선 것들로 고개를 든 각도를 잰다', () => { for (const [pitch, yaw] of [[-14, 25], [0, 50], [11, -35]]) { const L = new Lines(W, H, 54); assert.ok(L.edges(flat(see({ yaw, pitch })), all) > 300); const u = L.upright(0, 60); assert.ok(Math.abs(u.pitch - pitch) < 1.5, `${u.pitch} / ${pitch}`); assert.ok(u.part > 0.4 && Math.abs(u.roll) < 1); } });
test('벽이 뻗은 쪽을 안다', () => { for (const yaw of [20, -35, 64]) { const L = new Lines(W, H, 54); L.edges(flat(see({ yaw, pitch: -4 })), all); const { S } = L.vote(-4 * D); let m = 0; for (let i = 0; i < 180; i++) if (S[i] > S[m]) m = i; const off = (((m + 0.5 + yaw) % 90) + 135) % 90 - 45; assert.ok(Math.abs(off) < 4, `${m} ${yaw} ${off}`); } }); // 벽은 0도와 90도로만 뻗었다
test('땅 무늬로 걸은 거리와 돈 각도를 잰다', () => {
  const E = new Eye(), F = new Floor(W / 2, H / 2, 54), high = (o) => { const P = E.prep(see(o), W); return F.high(P.b, P.I); }, a = high({ yaw: 30, pitch: -12 }), go = 0.35, b = high({ x: Math.sin(30 * D) * go, z: Math.cos(30 * D) * go, yaw: 33, pitch: -11 }); assert.ok(F.pick(a, all, -12 * D) > 400);
  const r = F.dist(b, all, 0, 3 * D, -12 * D, -11 * D, 0.48); assert.ok(r.q > 0.35, `겹침 ${r.q}`); assert.ok(Math.abs(r.s * 1.6 - go) < 0.05, `${r.s * 1.6} m`); const q = F.fit(b, all, 0, 1 * D, -12 * D, -12 * D, 0.48, { dy: [-2, 0, 2], dp: [-0.7, 0.7] }); assert.ok(Math.abs(q.dyaw - 2) < 0.8, `${q.dyaw}`); assert.ok(Math.abs(q.s * 1.6 - go) < 0.07);
  const c = high({ x: 9, z: -5, yaw: 200, pitch: -12 }); assert.ok(F.dist(c, all, 0, 0, -12 * D, -12 * D, 0.48).q < 0.15, '다른 땅이면 겹치지 않는다');
});
test('걸으며 도는 동안 빠르기와 돈 각도를 함께 잰다', () => {
  const E = new Eye(); let x = -5, z = -4, yaw = 40, sum = 0, all = 0, go = 0, n = 0; E.feed(see({ x, z, yaw, pitch: -6 }), W, 0); for (let i = 1; i <= 36; i++) { yaw += 0.8; x += Math.sin(yaw * D) * 0.15; z += Math.cos(yaw * D) * 0.15; const r = E.feed(see({ x, z, yaw, pitch: -6 }), W, i * 50); if (!r) continue; sum += r.dyaw; all += 1.6; if (i > 6 && r.fq > 0.12) { go += r.v * 1.6; n++; } assert.equal(r.lost, undefined); if (r.W) assert.ok(r.W.length === 732 && Math.abs(r.wide - 84.4) < 1); }
  assert.ok(Math.abs(sum - all) < 2.5, `돈 각도 ${sum} / ${all}`); assert.ok(n > 9, String(n)); assert.ok(Math.abs(go / n - 3) < 0.45, `빠르기 ${go / n}`);
});
test('차선처럼 걷는 쪽으로 뻗은 선 위에서도 빠르기를 제대로 잰다', () => {
  const E = new Eye(); let z = -6, go = 0, n = 0; const at = () => see({ x: 0.4, z, pitch: -4, road: true }); E.feed(at(), W, 0); for (let i = 1; i <= 36; i++) { z += 0.2; const r = E.feed(at(), W, i * 50); if (r && i > 6 && r.fq > 0.12) { go += r.v * 1.6; n++; } } assert.ok(n > 9, String(n)); assert.ok(Math.abs(go / n - 4) < 0.5, `빠르기 ${go / n}`);
});
test('아래나 위를 보며 돌아도 돈 각도를 맞게 재고, 도는 모양으로 고개 각도를 알아낸다', () => {
  for (const pitch of [-16, 12]) { const E = new Eye(); let yaw = 20, sum = 0, all = 0, r = null; E.feed(see({ yaw, pitch }), W, 0); [...Array(10).fill(3), ...Array(6).fill(17), ...Array(8).fill(-5)].forEach((s, i) => { yaw += s; all += s; const q = E.feed(see({ yaw, pitch }), W, (i + 1) * 50); if (!q) return; sum += q.dyaw; r = q; assert.equal(q.lost, undefined, `${pitch}도 ${i}장`); }); assert.ok(Math.abs(sum - all) < 1.5, `돈 각도 ${sum} / ${all}`); assert.ok(Math.abs(r.pitch - pitch) < 1.2, `고개 ${r.pitch} / ${pitch}`); }
});
const map = (k) => { const b = zlib.gunzipSync(fs.readFileSync(new URL(`../app/maps/${k}.tnm`, import.meta.url))), n = b.readUInt32LE(4), m = JSON.parse(b.toString('utf8', 8, 8 + n)), [o, len] = m.buf.nav; return { m, G: new Grid(m, new Uint8Array(b.subarray(8 + n + o, 8 + n + o + len))) }; };
for (const [name, key, X, Z, lv] of [['지도의 벽들과 견줘 보는 쪽을 바로잡는다. 벽이 보이지 않으면 그대로 둔다', 'customs', [-300, 600], [-200, 200], 1], ['실내 맵에서는 층마다 걷기 격자의 경계를 벽으로 본다', 'the-lab', [-280, -80], [-440, -220], 2]]) test(name, () => {
  const { m, G } = map(key), M = m.indoor ? Walls.grid(G) : Walls.of(m), l = G.lay(lv), FOV = 84; let at = null; for (let x = X[0]; x < X[1] && !at; x += 7) for (let z = Z[0]; z < Z[1] && !at; z += 7) { const c = G.at(x, z, l), T = [...M.view(x, z, l)].filter(Boolean); if (c > 0 && c < 20 && T.length > 40 && new Set(T).size >= (m.indoor ? 2 : 5)) at = { x, z }; } assert.ok(at);
  const seen = (yaw) => { const C = new Float32Array(12 * 180 + 12), T = M.view(at.x, at.z, l); for (let c = 0; c < 12; c++) { const k = T[((Math.round((yaw + (c + 0.5) * 7 - 42) / 5) % 72) + 72) % 72]; if (!k) continue; C[c * 180 + Math.floor((((((k - 1) * 2 - yaw) % 180) + 180) % 180))] = 60; C[12 * 180 + c] = 70; } return thin(C); };
  const run = (off, table) => { const T = new Tracker(G, {}, 900); T.begin([{ ...at, yaw: 100 + off, dy: 9, r: 0.6, level: lv }]); for (let i = 0; i < 24; i++) { T.sight({ dt: 0.1, dyaw: 5, see: true, dir: null }); T.walls(table(100 + (i + 1) * 5), M, FOV); } return Math.abs(wrap(T.get().yaw - 100 - 120)); };
  assert.ok(run(13, seen) < 4, String(run(13, seen))); assert.ok(run(13, () => new Uint16Array(732)) > 9, '볼 것이 없으면 고치지 않는다');
});
