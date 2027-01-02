// 게임 프레임 지킴이: 가짜 게임의 프레임을 정해 두고, 제대로 재고 제때 물러서는지 본다
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { Pace, LEVELS, REST } = createRequire(import.meta.url)('../app/main/pace.js');
// 게임이 쉴 때 base 장을 낸다. 프로그램은 볼 때마다 look, 지도를 그리는 동안 draw 만큼 떨어뜨린다. calm(초): 가만히 서 있는지
function play({ base = 100, look = 0, draw = 0, noise = 4, calm = () => true, secs = 240, know, v = '1', hz = 144, seed = 3 }) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5, P = new Pace(know, v), out = { modes: [], ease: [], know: null, moved: 0 }; P.on('mode', (m) => out.modes.push([+t.toFixed(2), m])); P.on('ease', (l) => out.ease.push(l)); P.on('know', (k) => (out.know = k)); let t = 0, f = 0, w = 0; P.begin('customs');
  while (t < secs) { const dt = Math.max(0.1, P.step / 1000); w = w * 0.98 + rnd() * noise * 0.4; const drop = look * (LEVELS[0].step / P.step) + (P.mode === 2 ? 0 : draw * (LEVELS[0].draw / LEVELS[P.lv].draw)), fps = Math.min(hz, base + w + rnd() * noise - drop); t += dt; f += fps * dt; const c = calm(t); if (!c && P.mode) out.moved++; P.feed({ dt, f: Math.floor(f), at: t * 1000 + 5e6, hz, see: true, dir: c ? null : 0, dyaw: c ? rnd() * 0.3 : 3, idle: false }); if (!c) assert.equal(P.mode, 0, '움직이는데 돌아오지 않음'); } out.P = P; return out;
}
test('떨어뜨리지 않으면 0 가까이, 떨어뜨리면 그만큼으로 잰다', () => {
  const a = play({}); assert.ok(Math.abs(a.know.last.d) < 1.2, JSON.stringify(a.know)); assert.equal(a.P.lv, 0); const b = play({ look: 2, draw: 1.5 }); assert.ok(Math.abs(b.know.last.d - 3.5) < 1.3, JSON.stringify(b.know)); assert.equal(b.P.lv, 0); assert.ok(b.know.last.off > 97 && b.know.last.on < 98.5); assert.ok(b.know.last.n >= 6 && b.know.last.n <= 13);
});
test('첫 1분은 재지 않고, 다 재면 그만둔다. 끝나면 늘 하던 대로로 돌아온다', () => {
  const a = play({}); assert.ok(a.modes[0][0] > 60, JSON.stringify(a.modes[0])); const last = a.modes.at(-1); assert.equal(last[1], 0); assert.ok(last[0] < 200, '다 잰 뒤에도 계속 잼'); assert.equal(a.P.mode, 0);
});
test('움직이면 바로 멈추고, 가만히 서 있을 때만 잰다', () => {
  const a = play({ calm: (t) => t % 9 < 5 }); assert.equal(a.P.lv, 0); for (const [t, m] of a.modes) if (m) assert.ok(t % 9 < 5.4, `움직이는데 잼 ${t}`); assert.ok(a.moved > 2); assert.ok(a.know?.last.n >= 3, '조금씩 서 있어도 모여야 한다'); const b = play({ calm: () => false }); assert.equal(b.modes.length, 0);
});
test('많이 떨어지면 한 단계씩 가볍게 하고, 괜찮아지면 거기서 멈춘다', () => {
  const a = play({ look: 1, draw: 7, secs: 400 }); assert.equal(a.ease.length, 1, JSON.stringify(a.ease)); assert.ok(a.ease[0].d > 6 && a.ease[0].d < 10.5, JSON.stringify(a.ease)); assert.equal(a.P.lv, a.P.last.lv); const b = play({ look: 14, draw: 14, secs: 700 }); assert.equal(b.P.lv, LEVELS.length - 1); assert.equal(b.ease.length, LEVELS.length - 1); const k = b.know; assert.equal(play({ know: k, secs: 1 }).P.lv, LEVELS.length - 1, '다음 판에도 이어 간다'); assert.equal(play({ know: k, v: '2', secs: 1 }).P.lv, 0, '새 버전이면 다시 잰다');
});
test('재다가 그림이 끊기면(다른 창으로 나감) 스스로 하던 대로 돌아온다', async () => {
  const P = new Pace(null, '1', 0); P.begin('woods'); for (let i = 1; !P.mode; i++) P.feed({ dt: 0.1, f: i * 9, at: i * 100, hz: 60, see: true, dir: null, dyaw: 0 }); assert.equal(P.mode, 1); const t = setTimeout(() => {}, 1900); await new Promise((r) => setTimeout(r, 1700)); clearTimeout(t); assert.equal(P.mode, 0);
});
test('화면을 다시 열어 장수가 처음부터 세어지면 그 토막은 버린다', () => {
  const P = new Pace(null, '1'); P.begin('woods'); let t = 0, f = 0; const go = (n) => { for (let i = 0; i < n; i++) { const dt = Math.max(0.1, P.step / 1000); t += dt; f += 90 * dt; P.feed({ dt, f: Math.floor(f), at: t * 1000, hz: 60, see: true, dir: null, dyaw: 0 }); } }; go(640); assert.equal(P.mode > 0, true); f = 0; go(1); assert.equal(P.mode, 0); assert.equal(REST >= LEVELS.at(-1).step * 3, true);
});
