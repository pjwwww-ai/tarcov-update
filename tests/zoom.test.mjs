// 조준하면 화면이 확대된다(시야각이 좁아진다). 그래도 돈 각도를 맞게 재는지
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; const { Eye } = createRequire(import.meta.url)('../app/main/eye.js');
import { see, rnd, D, W } from './fixtures/yard.mjs'; Math.random = rnd;

// steps: [장 수, 한 장에 도는 각도, 시야각(닿을 때까지 한 장에 3도씩), 한 장에 걷는 거리(m)] 를 차례대로. 1초에 20장
const play = (steps, { x = -5, z = -4, yaw = 40, pitch = -5, jump = false, on = () => {} } = {}) => {
  const E = new Eye(), o = { x, z, yaw, pitch, fov: 54, rough: true }, R = []; let t = 0, sum = 0; E.feed(see(o), W, 0);
  steps.forEach(([n, turn, fov, go = 0], k) => { for (let i = 0; i < n; i++) { o.fov = jump ? fov : o.fov + Math.max(-3, Math.min(3, fov - o.fov)); o.yaw += turn; o.x += Math.sin(o.yaw * D) * go; o.z += Math.cos(o.yaw * D) * go; t += 50; const r = E.feed(see(o), W, t); if (r) { sum += r.dyaw + (r.fix || 0); R.push({ ...r, k, fov: o.fov, off: sum - (o.yaw - yaw) }); } on(E, k, i, R.at(-1)); } }); return { E, R, at: o };
};
const end = (R, k) => R.filter((r) => r.k === k).at(-1);

test('조준해 화면이 확대되어도, 다시 풀어도 돈 각도를 맞게 잰다', () => {
  for (const fov of [39, 35]) { const { R, E } = play([[10, 1, 54], [34, 1.5, fov], [20, -2, 54]]); assert.equal(end(R, 1).zoom, fov); assert.ok(Math.abs(end(R, 1).off) < 2.5, `${fov}: 조준한 동안 ${end(R, 1).off}도`); assert.equal(E.fovs[E.zk], 54); assert.ok(Math.abs(end(R, 2).off) < 3, `${fov}: 푼 뒤 ${end(R, 2).off}도`); }
});
test('서서 조준하는 것을 걸은 것으로 치지 않는다', () => { const { R } = play([[10, 0.3, 54], [14, 0.3, 39], [14, 0.3, 54]]); const go = R.reduce((a, r) => a + (r.see && r.dir != null ? r.v * 1.6 * r.dt : 0), 0); assert.ok(go < 0.4, `${go} m`); });
test('걸어가거나 벽으로 뛰어가 멈추는 것은 조준한 것이 아니다', () => {
  for (const go of [0.15, 0.24]) { const n = Math.floor(10.6 / go), { R, E } = play([[n, 0, 54, go], [8, 0, 54], [24, 2.5, 54]], { x: 0, z: -4, yaw: 90, ...(go > 0.2 ? { x: -1 } : {}) }); assert.equal(E.fovs[E.zk], 54, `${go}`); assert.ok(Math.abs(end(R, 2).off) < 4, `${go}: ${end(R, 2).off}도`); }
});
test('확대되는 순간을 보지 못했어도 나중에 알아채고, 그동안 잘못 잰 각도까지 고친다', () => {
  const blind = (E, k) => { E.change = k === 1 ? () => null : Object.getPrototypeOf(E).change; }, { R } = play([[10, 1, 54], [6, 2, 39], [30, 2, 39]], { on: blind }); assert.equal(end(R, 2).zoom, 39); assert.ok(Math.abs(end(R, 2).off) < 3, `${end(R, 2).off}도`);
});
test('스크린샷으로 정확한 쪽을 안 뒤에는 그 앞의 각도를 다시 고치지 않는다', () => {
  let cut = false; const fixes = []; play([[10, 1, 54], [14, 3, 39], [30, 2, 39]], { on: (E, k, i, r) => { E.change = () => null; if (k === 1 && i < 13) { E.zoomed ||= E.zoom; E.zoom = (...a) => { const s = E.zh.length, v = E.zoomed(...a); return s && v && !cut ? null : v; }; } if (k === 1 && i === 13) { E.zoom = E.zoomed; E.anchor(); cut = true; } if (cut && r?.fix) fixes.push(r.fix); } }); assert.ok(fixes.every((f) => Math.abs(f) < 3), String(fixes));
});
