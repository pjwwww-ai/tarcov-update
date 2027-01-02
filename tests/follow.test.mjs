// 화면만 보고 따라가기: 그림에서 돈 각도 재기(낮과 밤), 지도 위에서 걸은 만큼 옮기기, 숫자와 시험 영상 남기기
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; Math.random = rnd; const need = createRequire(import.meta.url), { Follow } = need('../app/main/follow.js'), { Eye } = need('../app/main/eye.js'); const file = (k) => new URL(`../app/maps/${k}.tnm`, import.meta.url), D = Math.PI / 180;

// 둥글게 둘러싼 무늬 벽을 가운데에서 돌아보는 그림
const TW = 1440, TH = 400, tex = new Float32Array(TW * TH).fill(110); for (const [g, a] of [[90, 60], [36, 45], [12, 30], [5, 18]]) { const w = Math.ceil(TW / g), h = Math.ceil(TH / g) + 2, N = Float32Array.from({ length: w * h }, () => (rnd() - 0.5) * 2 * a); for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const u = x / g, v = y / g, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, q = (p, r) => N[r * w + (p % w)]; tex[y * TW + x] += (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t; } }
const W = 320, H = 180, f = H / 2 / Math.tan(27 * D), look = (yaw, dim = 1) => { const Y = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = yaw + Math.atan((x + 0.5 - W / 2) / f) / D, t = Math.atan(((y + 0.5 - H / 2) / f) * Math.cos(Math.atan((x + 0.5 - W / 2) / f))) / D; const u = Math.floor((((a % 360) + 360) % 360) * 4), v = Math.max(0, Math.min(TH - 1, Math.floor(200 + t * 4))); Y[y * W + x] = Math.max(0, Math.min(255, tex[v * TW + u] * dim + (rnd() - 0.5) * 3)); } return Y; };
const turn = (E, dim, step = (i) => (i < 20 ? 3 : i < 32 ? -11 : 1.5)) => { let yaw = 40, sum = 0, all = 0, bad = 0; E.feed(look(yaw, dim), W, 0); for (let i = 0; i < 44; i++) { yaw += step(i); all += step(i); const r = E.feed(look(yaw, dim), W, (i + 1) * 50); if (r) { sum += r.dyaw; if (r.lost) bad++; } } return { sum, all, bad }; };

test('돈 각도: 천천히 돌 때와 휙 돌 때를 잰다', () => { const r = turn(new Eye({ fov: 54 }), 1); assert.equal(r.bad, 0); assert.ok(Math.abs(r.sum - r.all) < 2, `${r.sum} / ${r.all}`); });
test('마우스로 확 돌려도, 다른 창에 몇 초 다녀와도 돌아간 각도를 잃지 않는다', () => {
  const E = new Eye({ fov: 54 }); let yaw = 40, t = 0, sum = 0, fast = 0; const see = () => { const r = E.feed(look(yaw), W, t); if (r) sum += r.dyaw + (r.fix || 0); }; see(); for (let i = 0; i < 10; i++) { t += 50; yaw += 1; see(); }
  for (const way of [130, -150, 90]) { const a = yaw, t0 = t; while (t < t0 + 700) { if (E.hurry) fast++; t += E.hurry ? 1000 / 60 : 50; const k = Math.max(0, Math.min(1, (t - t0 - 30) / 250)); yaw = a + (way * (1 - Math.cos(Math.PI * k))) / 2; see(); } } // 0.25초 만에 휙
  assert.ok(fast > 20 && fast < 90, `${fast}`); assert.ok(Math.abs(sum - (yaw - 40)) < 6, `${sum} / ${yaw - 40}`); const was = sum; t += 4000; yaw += 38; see(); t += 50; see(); assert.ok(Math.abs(sum - was - 38) < 3, `${sum - was}`);
});
test('밤처럼 어두워도 돈 각도를 잰다', () => { const E = new Eye({ fov: 54 }), r = turn(E, 0.12); assert.ok(E.G > 2); assert.equal(r.bad, 0); assert.ok(Math.abs(r.sum - r.all) < 4, `${r.sum} / ${r.all}`); });
test('멈춘 그림은 멈춘 것으로, 화면에 붙은 글자는 빼고 본다', () => {
  const E = new Eye(), Y = look(10); let r; for (let i = 0; i < 6; i++) r = E.feed(Y, W, i * 50) || r; assert.equal(r.idle, true); assert.ok(Math.abs(r.dyaw) < 0.05);
  const K = new Eye(), stamp = (P) => { for (let y = 4; y < 60; y++) for (let x = 170; x < 316; x++) P[y * W + x] = (x >> 2) % 2 && (y >> 2) % 3 ? 235 : 25; return P; }; let yaw = 0, sum = 0; for (let i = 0; i < 60; i++) { yaw += 2.4; const q = K.feed(stamp(look(yaw)), W, i * 50); if (q && i >= 14) sum += q.dyaw; } assert.ok(Math.abs(sum - 47 * 2.4) < 8, String(sum)); // 처음 몇 장은 붙박인 것을 알아보는 데 쓴다
});

const setup = async (dir = null, know = {}) => { let t = 1e12; const F = new Follow({ file, dir, know, now: () => t }), E = []; F.on('est', (e) => E.push(e)); await F.begin('r1', 'customs'); return { F, E, go: (ms) => (t += ms), at: () => t }; };
// 90 m 넘게 곧게 트인 자리를 지도에서 찾는다
const lane = (G) => { for (let x = -250; x < 600; x += 17) for (let z = -200; z < 200; z += 17) for (let h = 0; h < 360; h += 15) { let ok = true; for (let d = -4; d < 96 && ok; d += 1) for (const s of [-3, 0, 3]) { const c = G.at(x + Math.sin(h * D) * d + Math.cos(h * D) * s, z + Math.cos(h * D) * d - Math.sin(h * D) * s); if (!(c > 0 && c < 20)) ok = false; } if (ok) return { x, z, yaw: h }; } };
const walk = (q, sec, speed, more = {}) => { for (let i = 0; i < sec * 10; i++) { q.go(100); q.F.see({ dt: 0.1, dyaw: 0, sure: 1, see: true, dir: 0, v: (speed * 1.35) / 1.6, move: 5, n: 40, c: 0.9, ...more }); } };

test('스크린샷 한 장 뒤로 걸은 만큼 옮기고, 다음 스크린샷에서 얼마나 어긋났는지 안다', async () => {
  const q = await setup(), p = lane(q.F.cur.T.G); assert.ok(p); let off = null, known = 0; q.F.on('fixed', (r) => (off = r.off)); q.F.on('know', () => known++); q.F.fix({ ...p, y: 2, t: q.at() }); walk(q, 20, 3.2); const e = q.E.at(-1), go = Math.hypot(e.x - p.x, e.z - p.z); assert.ok(e.good); assert.ok(go > 48 && go < 80, `64 m 걸음, ${go}`); assert.ok(e.r > 2 && e.r < 40); assert.ok(Math.abs(e.d - go) < 12);
  walk(q, 5, 0, { dir: null, v: 0, move: 0 }); const s = q.E.at(-1); assert.ok(Math.hypot(s.x - e.x, s.z - e.z) < 5, '서 있으면 그대로'); const r = { x: p.x + Math.sin(p.yaw * D) * 64, z: p.z + Math.cos(p.yaw * D) * 64 }; q.F.fix({ ...r, yaw: p.yaw, y: 2, t: q.at() }); assert.ok(off < 18, String(off)); assert.equal(known, 1); const a = q.E.at(-1); assert.ok(Math.hypot(a.x - r.x, a.z - r.z) < 1.5 && a.r <= 3); q.F.stop(); assert.equal(q.E.at(-1), null);
});
test('짐작이 크게 틀렸어도 얼마나 틀렸는지 숫자로 안다', async () => { const q = await setup(), p = lane(q.F.cur.T.G); let off = null; q.F.on('fixed', (r) => (off = r.off)); q.F.fix({ ...p, y: 2, t: q.at() }); walk(q, 5, 3.2); q.F.fix({ x: p.x + 200, z: p.z, yaw: p.yaw, y: 2, t: q.at() }); assert.ok(off > 170 && off < 230, String(off)); });
test('찍고 나서 읽을 때까지 움직인 만큼은 더해 준다', async () => { const q = await setup(), p = lane(q.F.cur.T.G); q.F.fix({ ...p, t: q.at() }); walk(q, 10, 4); const e0 = q.E.at(-1), t0 = q.at(); walk(q, 1.5, 4); const e1 = q.E.at(-1), moved = Math.hypot(e1.x - e0.x, e1.z - e0.z); q.F.fix({ x: e0.x, z: e0.z, yaw: p.yaw, t: t0 }); const a = q.E.at(-1); assert.ok(moved > 2); assert.ok(Math.abs(Math.hypot(a.x - e0.x, a.z - e0.z) - moved) < 1.5); });
test('숫자는 여섯 판, 시험 영상은 두 판까지 15분씩만 남긴다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'follow-')); for (let i = 1; i < 9; i++) for (const e of ['jsonl.gz', 'ivf']) fs.writeFileSync(path.join(dir, `1999010${i}-000000-woods.${e}`), 'x'); const q = await setup(dir), p = lane(q.F.cur.T.G); q.F.fix({ ...p, t: q.at() }); walk(q, 3, 3); let done = 0; q.F.on('filmed', () => done++); const pic = new Uint8Array(500).fill(9); let ok = true, n = 0; for (let t = q.at(); ok; t += 30e3) { ok = q.F.film({ film: pic, t, w: 320, h: 180 }); n++; } assert.equal(n, 32); assert.equal(done, 1); assert.equal(q.F.film({ film: pic, t: q.at(), w: 320, h: 180 }), false); q.F.stop();
  const L = fs.readdirSync(dir), g = L.filter((x) => x.endsWith('.gz')), v = L.filter((x) => x.endsWith('.ivf')); assert.equal(g.length, 6); assert.equal(v.length, 2); const T = zlib.gunzipSync(fs.readFileSync(path.join(dir, g.at(-1)))).toString().trim().split('\n').map((x) => JSON.parse(x)); assert.equal(T[0].판, 'customs'); assert.equal(T.length, 32); const b = fs.readFileSync(path.join(dir, v.at(-1))); assert.equal(b.toString('latin1', 0, 4), 'DKIF'); assert.equal(b.length, 32 + 32 * 512); fs.rmSync(dir, { recursive: true });
});
test('인터체인지: 매장을 걸을 때는 아래 지하 주차장의 벽에 막히지 않는다', async () => {
  const F = new Follow({ file }), G = await F.grid('interchange'); assert.deepEqual(G.levels, [1, 2]); assert.deepEqual([22.9, 20.3, 28.7, 38.2, null].map((y) => F.level(G, { y })), [1, 1, 2, 2, 1]);
  const x = 20, z = -130; assert.equal(G.at(x, z, G.lay(1)), 5); assert.equal(G.at(x, z, G.lay(2)), 40); assert.equal(G.at(112, -160, G.lay(1)), G.at(112, -160, G.lay(2))); const C = await F.grid('customs'); assert.equal(C.top, undefined); assert.equal(F.level(C, { y: 99 }), 1);
});

test('지도에서 내 자리를 손으로 짚으면 그 둘레로 모이고, 보던 쪽은 그대로 둔다', async () => {
  let t = 1e12, est = null; const F = new Follow({ file, now: () => t }); F.on('est', (e) => (est = e)); await F.begin('손', 'customs'); F.fix({ x: 200, y: 2, z: 125, yaw: 200, t }); for (let i = 0; i < 40; i++) { t += 100; F.see({ dt: 0.1, dyaw: 0, sure: 1, see: true, dir: 0, v: 2, move: 5, n: 40, c: 0.9 }); }
  const yaw = est.yaw, runs = F.know.runs || 0; F.fix({ x: est.x + 6, y: 2, z: est.z - 5, yaw: null, r: 4, t }); const p = F.cur.T.get(); assert.ok(Math.hypot(p.x - est.x, p.z - est.z) < 2.5 && p.r > 3 && p.r < 9, JSON.stringify(p)); assert.ok(Math.abs(((p.yaw - yaw + 540) % 360) - 180) < 20, `${yaw} → ${p.yaw}`); assert.equal(F.know.runs || 0, runs, '손으로 짚은 것으로는 걸음을 배우지 않는다'); F.stop();
});
