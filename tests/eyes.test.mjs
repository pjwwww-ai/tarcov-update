// 화면을 보는 보조 프로세스: 가짜 모니터를 보여 주고 숫자, 탈출구 목록 자리, 결과 화면 한 장이 제대로 넘어오는지
import test from 'node:test'; import assert from 'node:assert/strict'; import path from 'node:path'; import { fork } from 'node:child_process'; import { createRequire } from 'node:module'; const { Sight } = createRequire(import.meta.url)('../app/main/sight.js');
const here = import.meta.dirname, file = path.join(here, '../app/main/eyes.js'), wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f) => { for (let i = 0; i < 160 && !f(); i++) await wait(50); assert.ok(f(), '8초 안에 오지 않음'); }, GAME = { x: 0, y: 0, w: 1280, h: 720 };
const start = (t, fake) => { let made = 0; const s = new Sight(() => { made++; const k = fork(file, [], { env: { ...process.env, NAVI_DUP: path.join(here, 'fake/dup.js'), NAVI_FAKE: JSON.stringify(fake) }, serialization: 'advanced' }); k.postMessage = (m) => k.connected && k.send(m); return k; }); t.after(() => s.close()); const got = { saw: [], look: [], list: [], fail: [], film: [], ready: [] }; for (const k in got) s.on(k, (m) => got[k].push(m[k])); return { s, got, made: () => made }; };

test('게임이 앞에 있을 때만 보고, 돈 각도를 숫자로 넘긴다. 화면이 끊겨도 다시 본다', async (t) => {
  const { s, got, made } = start(t, { turn: 30, lose: 2500 }); s.set({ watch: { fov: 54, mask: [], film: false }, game: GAME }); await wait(150); assert.equal(made(), 0, '게임이 뒤에 있으면 켜지도 않는다'); s.set({ on: true }); await until(() => got.saw.length); await wait(1500);
  const A = got.saw.slice(0, 12), sum = A.reduce((n, r) => n + r.dyaw, 0), sec = A.reduce((n, r) => n + r.dt, 0); assert.ok(Math.abs(sum / sec - 30) < 4, `${sum / sec} 도/초`); assert.ok(A.every((r) => !r.lost && !('e' in r))); await wait(1800); assert.equal(got.fail.length, 1); assert.equal(got.ready.length, 2); const n = got.saw.length; await wait(500); assert.ok(got.saw.length > n + 2, '다시 봄'); s.set({ on: false }); await wait(300); const m = got.saw.length; await wait(400); assert.equal(got.saw.length, m, '게임이 뒤로 가면 보지 않는다'); s.close();
});
test('글줄이 떠 있을 때만 탈출구 목록 자리를 넘기고, 다 읽을 때까지 기다린다. 결과 화면은 달라고 할 때 한 장', async (t) => {
  const { s, got } = start(t, { lines: true, still: true }); s.set({ on: true, game: GAME, list: { x: 0.55, y: 0, w: 0.45, h: 0.45 } }); await until(() => got.list.length); const o = got.list[0]; assert.deepEqual([o.w, o.h, o.sure, o.bands >= 4], [576, 324, true, true]); assert.equal(o.data.length, 576 * 324 * 4); assert.equal(o.data[3], 255); await wait(1500); assert.equal(got.list.length, 1, '읽는 동안 기다림'); s.tell({ next: true }); await wait(900); assert.equal(got.list.length, 2, '화면이 멈춰 있어도 다시 봄');
  s.set({ list: null, page: { x: 0.12, y: 0, w: 0.76, h: 0.5 } }); const p = await s.ask(); assert.deepEqual([p.w, p.h, p.data.length], [972, 360, 972 * 360 * 4]); s.set({ page: null }); s.close(); assert.equal(await s.ask(), null);
});
test('화면 확인: 게임이 앞에 없어도 한 장을 보여 주고 바로 그만둔다. 따라가던 중이면 이어서 본다', async (t) => {
  const { s, got } = start(t, { turn: 20 }), a = await s.show(); assert.deepEqual([a.w, a.h, a.data.length, a.from.w], [640, 360, 640 * 360 * 4, 1280]); await wait(400); assert.equal(got.saw.length, 0); assert.equal(s.want.show, null); s.set({ on: true, game: GAME, watch: { fov: 54, mask: [], film: false } }); await until(() => got.saw.length > 4); const b = await s.show(), n = got.saw.length; assert.equal(b.w, 640); await until(() => got.saw.length > n + 4); assert.equal(got.fail.length, 0);
});
test('시작 화면: 화면이 멈춰 있어도 판이 시작되면 바로 한 장을 무늬로 넘기고, 같은 판에서 되풀이해 다시 열지 않는다', async (t) => {
  const { s, got } = start(t, { still: true }); s.set({ on: true, game: GAME, watch: { fov: 54, mask: [], film: false, first: null } }); await until(() => got.ready.length); await wait(1200); assert.equal(got.look.length, 0, '시작하지 않은 판은 보지 않는다'); const n = got.ready.length;
  s.set({ watch: { fov: 54, mask: [], film: false, first: '판1' } }); await until(() => got.look.length); assert.equal(got.look[0].length, 36 * 16 * 6); await wait(1600); assert.equal(got.ready.length, n + 1, '한 번만 다시 연다');
});

test('그래픽 카드가 바빠 그림이 0.1초 늦게 나와도 1초에 20번 재고, 휙 돌면 더 자주 본다', async (t) => {
  const go = async (turn) => { const { s, got } = start(t, { turn, late: 95 }); s.set({ on: true, game: GAME, watch: { fov: 54, mask: [], film: false } }); await until(() => got.saw.length > 14); got.saw.length = 0; const a = Date.now(); await wait(1500); const A = got.saw.slice(), sec = A.reduce((n, r) => n + r.dt, 0); s.close(); return { deg: A.reduce((n, r) => n + r.dyaw + (r.fix || 0), 0) / sec, most: Math.max(...A.map((r) => r.dt)), lost: A.filter((r) => r.lost).length, n: A.length, sec, real: (Date.now() - a) / 1000 }; };
  const slow = await go(20), fast = await go(420); assert.ok(Math.abs(slow.deg - 20) < 3 && !slow.lost, JSON.stringify(slow)); assert.ok(Math.abs(fast.deg - 420) < 12 && !fast.lost, JSON.stringify(fast)); assert.ok(slow.sec > 1.2 && slow.sec < 1.9, '밀리지 않음');
});

test('막 시작한 판에서 화면이 확 바뀐 뒤 그대로 멈춰 있어도 시작 화면을 넘긴다', async (t) => {
  const { s, got } = start(t, { turn: 20, cut: 2.2 }); s.set({ on: true, game: GAME, watch: { fov: 54, mask: [], film: false, first: '판2' } }); await until(() => got.ready.length); await wait(1500); assert.equal(got.look.length, 0, '깜깜한 화면은 넘기지 않는다'); await wait(1800); assert.ok(got.saw.some((r) => r.lost), '화면이 바뀐 것을 봄'); assert.ok(got.look.length >= 1);
});
