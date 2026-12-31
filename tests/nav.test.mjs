import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib';
import { parseMap } from '../app/ui/js/tnm.js'; import { Nav, nextTurn } from '../app/ui/js/nav.js';
const load = (k) => { const b = zlib.gunzipSync(fs.readFileSync(new URL(`../app/maps/${k}.tnm`, import.meta.url))); return parseMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const W = (x, z, level) => ({ x: -x, z, level });
test('세관: 기숙사에서 옛 주유소까지 길을 찾는다', () => {
  const m = load('customs'), n = new Nav(m), t = performance.now(), r = n.find(W(200, 130), W(330, -160)); const ms = performance.now() - t; assert.ok(r); const straight = Math.hypot(130, 290);
  console.log('  길이', Math.round(r.len), '직선', Math.round(straight), 'ms', Math.round(ms), '점', r.pts.length); assert.ok(r.len >= straight * 0.98 && r.len < straight * 1.7);
});
test('모든 맵에서 양 끝을 잇는 길이 나온다', () => {
  for (const f of fs.readdirSync(new URL('../app/maps/', import.meta.url))) { const m = load(f.slice(0, -4)), n = new Nav(m); const ok = []; for (let k = 0; k < n.size; k += 1) if (n.g[n.lay(1) * n.size + k] > 0 && n.g[n.lay(1) * n.size + k] < 20) ok.push(k); const p = (k) => { const [x, z] = n.pos(k); return { x, z, level: m.indoor ? 1 : null }; };
    const t = performance.now(), r = n.find(p(ok[Math.floor(ok.length * 0.02)]), p(ok[Math.floor(ok.length * 0.98)])); const ms = performance.now() - t; console.log(' ', f, r ? Math.round(r.len) + 'm' : '없음', Math.round(ms) + 'ms'); assert.ok(r, f); assert.ok(ms < 2500, f); }
});
test('연구소: 1층에서 2층으로 계단을 타고 간다', () => {
  const m = load('the-lab'), n = new Nav(m), r = n.find(W(-230, -400, 1), W(-180, -335, 2)); assert.ok(r); assert.ok(r.pts.some((p, i) => i && p[2] !== r.pts[i - 1][2])); console.log('  길이', Math.round(r.len)); assert.ok(r.len < 400);
});
test('순서 정하기와 꺾는 안내', () => {
  const m = load('customs'), n = new Nav(m), S = [W(500, -60), W(100, -60), W(300, -60)], o = n.tour(W(600, -60), S, null); assert.deepEqual(o.map((p) => -p.x), [500, 300, 100]);
  const t = nextTurn([[0, 0], [0, -50], [40, -50]], 0); assert.ok(Math.abs(t.turn - 90) < 25 && Math.abs(t.dist - 50) < 1); assert.equal(nextTurn([[0, 0], [0, -50]], 180).turn, -180);
});
