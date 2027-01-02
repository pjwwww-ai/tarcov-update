// 부드러운 움직임과 길 위를 흐르는 화살표
import test from 'node:test'; import assert from 'node:assert/strict'; import { Glide, damp } from '../app/ui/js/glide.js'; import { Flow } from '../app/ui/js/flow.js';
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('들쭉날쭉 오는 자리를 받아도 고른 빠르기로 걷고, 서면 그 자리에 딱 멈춘다', () => {
  const G = new Glide(), V = []; let t = 1000, next = t, x = 0, was = null; G.snap({ x: 0, z: 0, gy: 0, heading: 350, r: 5 }, t);
  for (; t < 6000; t += 33) { while (next <= t) { x = ((next - 1000) / 1000) * 5; G.to({ x, z: 0, gy: 0, heading: (350 + (next - 1000) / 100) % 360, r: 5 }, next); next += 60 + rnd() * 90; } const p = { ...G.step(t) }; if (was && t > 2000) V.push((p.x - was.x) / 0.033); was = p; }
  const m = V.reduce((a, b) => a + b, 0) / V.length, sd = Math.sqrt(V.reduce((a, b) => a + (b - m) ** 2, 0) / V.length); assert.ok(Math.abs(m - 5) < 0.2 && sd < 0.6, `${m} ± ${sd}`); assert.ok(Math.abs(was.x - x) < 2.6, `${was.x} / ${x}`); assert.ok(was.heading > 350 && was.heading < 410, String(was.heading)); // 360도를 넘어도 짧은 쪽으로 돈다
  for (let i = 0; i < 90 && !G.still; i++) G.step((t += 33)); assert.ok(G.still); assert.equal(G.now.x, x); assert.ok(G.now.heading >= 0 && G.now.heading < 360);
});
test('자리가 크게 바로잡혀도 넘치지 않고 1초 안에 다가가며, 오래 쉬었다 그려도 터지지 않는다', () => {
  const G = new Glide(); G.snap({ x: 0, z: 0, gy: 0, heading: 0, r: 0 }, 0); G.to({ x: 40, z: 0, gy: 0, heading: 170, r: 9 }, 100); let top = 0, at = 0; for (let t = 100; t < 2500; t += 33) { const p = G.step(t); top = Math.max(top, p.x); if (!at && p.x > 38) at = t; } assert.ok(top <= 40.001 && at < 1100, `${top} ${at}`);
  const [x, v] = damp(0, 10, 0, 0.2, 30); assert.ok(Math.abs(x - 10) < 1e-6 && Math.abs(v) < 1e-6);
});
test('길 위의 화살표: 내 자리 앞쪽에만, 목적지 쪽을 보고, 시간이 가면 목적지로 다가간다', () => {
  const S = []; let P = []; const ctx = { setTransform() {}, clearRect() {}, beginPath() { P = []; }, moveTo(x, y) { P.push([[x, y]]); }, lineTo(x, y) { P.at(-1).push([x, y]); }, closePath() {}, stroke() {}, fill() { S.push(...P); } }, F = new Flow({ getContext: () => ctx }); F.resize(800, 600, 1);
  const m = [1 / 50, 0, 0, 0, 0, 0, 0, 0, 0, -1 / 50, 0, 0, 0, 0, 0, 100].map((v, i) => (i === 15 ? 100 : v * 100)); // 위에서 곧게 내려다보기: x 가 오른쪽, z 가 아래
  const N = 21, L = { P: new Float32Array(N * 3), D: new Float32Array(N), a: 1, last: true, from: 60 }; for (let i = 0; i < N; i++) { L.P.set([-40 + i * 4, 0, 0], i * 3); L.D[i] = 80 - i * 4; } F.set([L]);
  const look = (t) => { S.length = 0; assert.ok(F.draw(t, m, 100, 0.125, 2)); return S.map((q) => q[0][0]).sort((a, b) => a - b); }, a = look(95), b = look(195), X = (x) => (0.5 + x / 100) * 800; assert.ok(a.length > 4, String(a.length)); assert.ok(a[0] > X(-20) && a.at(-1) < X(41), `${a[0]} ${a.at(-1)}`); for (const q of S) assert.ok(q[0][0] > q[1][0] && Math.abs(q[0][1] - 300) < 1); assert.ok(b[2] > a[2] && b[2] - a[2] < 12, `${a[2]} ${b[2]}`); // 세모 끝이 가는 쪽을 본다
  F.set([]); assert.equal(F.draw(300, m, 100, 0.125), false);
});

test('작은 창의 지도는 홱 돌아도 정한 빠르기를 넘지 않고, 넘치지 않게 선다', async () => {
  const { spin } = await import('../app/ui/js/glide.js'); let d = 180, v = 0, fast = 0, t = 0; while (Math.abs(d) > 0.5 && t < 3) { const [x, w] = spin(d, v, 0.18, 0.033, 270); fast = Math.max(fast, Math.abs(x - d) / 0.033); assert.ok(x > -1, '넘침'); d = x; v = w; t += 0.033; }
  assert.ok(fast < 271, String(fast)); assert.ok(t > 0.6 && t < 1.4, `180도에 ${t.toFixed(2)}초`); d = -20; v = 0; for (let i = 0; i < 15; i++) [d, v] = spin(d, v, 0.18, 0.033, 270); assert.ok(Math.abs(d) < 1.2, `작은 돌림은 0.5초 안에 (${d.toFixed(2)})`);
});
