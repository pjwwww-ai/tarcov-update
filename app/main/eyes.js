'use strict';
// 화면을 보는 보조 프로세스. 게임 화면을 세로 180칸으로 줄여 1초에 20번(빨리 둘러볼 때는 60번쯤) 보고 숫자만 넘긴다.
// 그래픽 카드는 게임을 그리느라 바빠서 작은 그림 한 장을 꺼내는 데도 0.1초 가까이 걸린다. 그래서 기다리지 않고 1초에 60장을 줄 세워 베껴 두고(LANE), 다 된 것부터 차례로 본다. 평소에는 그 가운데 20장만 재고, 휙 돈 것을 알면 그 뒤로 줄 서 있던 장을 빠짐없이 잰다. 탈출구 목록과 결과 화면은 글자를 읽을 때만 그 자리를 잘라 넘긴다.
// 따로 둔 까닭: 그래픽 카드나 모니터 쪽에서 탈이 나도 내비는 멈추지 않는다. 그림은 저장하지도 인터넷으로 보내지도 않는다.
const { Dup, Shrink } = require((process.platform !== 'win32' && process.env.NAVI_DUP) || './dxgi'); const { Eye, lines } = require('./eye'), { sketch, LOW, LIST } = require('./views'), front = require('./front'); // 다른 컴퓨터에서 시험할 때만 가짜 화면을 쓴다
const port = process.parentPort || { on: (e, f) => process.on(e, (data) => f({ data })), postMessage: (m) => process.send(m) }, say = (m) => port.postMessage(m);
const STEP = 50, COPY = 16, LANE = 16, ROWS = 180, now = () => performance.now(), nap = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms))); let wake = null; const rest = (ms) => new Promise((r) => { const t = setTimeout(r, Math.max(0, ms)); wake = () => { clearTimeout(t); r(); }; }); // 드물게 보다가 다시 자주 보라고 하면 바로 일어난다
// on: 게임이 맨 앞에 있음, game: 게임 창 자리(실제 점), watch: 따라가기 { fov, mask, film, first(막 시작한 판), step(재는 사이 ms), copy(베껴 두는 사이 ms) }, list: 탈출구 목록 자리, page: 결과 화면 자리(모두 게임 창에 대한 비율), show: 사람이 직접 확인하려고 한 장 보자고 한 번호(게임이 앞에 있지 않아도 본다)
const want = { on: false, game: null, watch: null, list: null, page: null, show: null }; let koffi = null, dup = null, up = false, area = null, W = null, C = {}, eye = null, going = false, moved = false, fails = 0, asks = [];
let last = null, clock = 0, none = 0, none1 = 0, copies = 0, late = 0, born = 0, n = 0, t0 = 0, cpu = 0; const used = () => { const c = process.cpuUsage(); return c.user + c.system; }; const kind = () => JSON.stringify([want.watch.fov, want.watch.mask]), busy = () => !!want.show || ((want.on || front.ready) && !!(want.watch || want.list || want.page));
if (process.platform === 'win32' && process.argv[2]) front.load([require('path').dirname(process.argv[2])]); const here = () => (front.ready ? front.isGame(front.current()) : want.on); // 게임이 맨 앞에 있는지 스스로도 자주 물어본다. 다른 창을 보다가 게임으로 돌아오자마자 고개를 돌리는 것을 놓치지 않으려고

port.on('message', ({ data: m }) => {
  if (m.want) { const g = JSON.stringify(want.game), s = pause(); Object.assign(want, m.want); if (g !== JSON.stringify(want.game)) moved = true; if (pause() < s) wake?.(); }
  if (m.anchor) eye?.anchor(); if (m.next && C.list) { C.list.wait = 0; C.list.next = now() + 300; } if (m.ask) asks.push({ id: m.ask, t: now() }); if (busy() && !going) run();
});

const pause = () => (want.watch ? (eye?.hurry ? Math.min(COPY, want.watch.copy || COPY) : want.watch.copy || COPY) : 4 * STEP);
async function run() {
  going = true; tick(1); t0 = now(); cpu = used(); n = copies = late = 0; let away = 0; for (let due = now(); busy(); ) {
    if (!want.show && !here()) { if (!away) { away = now(); tick(0); try { dup?.drop(); } catch {} } if (up && now() - away > 60e3) shut(); await rest(now() - away > 60e3 ? 150 : STEP); due = now(); continue; } // 다른 창이 앞에 있는 동안은 보지 않는다
    if (away) { away = 0; tick(1); last = null; if (W) W.free.push(...W.Q.splice(0).map((q) => q.o)); due = now(); }
    try { if (want.show) await once(want.show); if (!busy()) break; if (moved) shut(); if (!up) open(); await look(); } catch (e) { shut(); if (++fails === 1 || fails % 10 === 0) say({ fail: String(e.message || e), n: fails }); await nap(Math.min(3000, 250 * fails)); due = now(); continue; }
    due = Math.max(due + pause(), now()); await rest(due - now()); due = Math.min(due, now());
  } shut(); tick(0); going = false;
}
// 1초에 20번을 고르게 보려면 윈도우 시계가 촘촘해야 한다. 보는 동안만 켠다
let winmm = null, keen = false; function tick(on) { if (process.platform !== 'win32') return; try { koffi ||= require(process.argv[2]); winmm ||= koffi.load('winmm.dll'); winmm.func(on ? 'timeBeginPeriod' : 'timeEndPeriod', 'uint32', ['uint32'])(1); if (on && !keen) { keen = true; const k = koffi.load('kernel32.dll'), b = Buffer.alloc(12); b.writeUInt32LE(1, 0); b.writeUInt32LE(5, 4); k.func('SetProcessInformation', 'int32', ['void *', 'int32', 'void *', 'uint32'])(k.func('GetCurrentProcess', 'void *', [])(), 4, b, 12); } } catch {} } // 윈도우 11 은 창이 없는 프로세스의 시계를 느슨하게 한다. 이 프로세스만 그러지 말라고 해 둔다

function open() {
  koffi ||= process.platform === 'win32' ? require(process.argv[2]) : null; dup ||= new Dup(koffi); const g = want.game, b = dup.open(g ? g.x + g.w / 2 : 0, g ? g.y + g.h / 2 : 0); up = true; born = now(); area = { x: 0, y: 0, w: b.w, h: b.h };
  if (g) { const x = Math.max(0, g.x - b.x), y = Math.max(0, g.y - b.y), w = Math.min(b.w, g.x - b.x + g.w) - x, h = Math.min(b.h, g.y - b.y + g.h) - y; if (w >= 640 && h >= 400) area = { x, y, w, h }; } say({ ready: { ...area, level: dup.level, cards: new Set(dup.seen?.map((q) => q.card)).size } });
}
function shut() { if (up) for (const s of [W, C.list, C.page]) try { dup.toss(s?.s); } catch {} W = null; C = {}; up = moved = false; last = null; try { dup?.close(); } catch {} } // 눈은 마지막에 본 장을 쥐고 있다가, 다시 볼 때 그사이 돌아간 각도를 거기서부터 잰다
const fetch = async (s) => { for (let i = 0; i < 80; i++) { const r = dup.read(s); if (r) return r; await nap(2); } throw new Error('그림을 꺼내지 못함'); };
// 글자를 읽을 자리
function crop(k) { const o = want[k], key = JSON.stringify(o); if (C[k]?.key === key) return C[k]; if (C[k]) dup.toss(C[k].s); const g = { x: area.x + Math.round(area.w * o.x), y: area.y + Math.round(area.h * o.y), w: Math.floor(area.w * o.w), h: Math.floor(area.h * o.h) }; return (C[k] = { key, s: dup.slot(g), got: false, n: 0, next: 0, wait: 0, spare: now() + 8000 }); }
// 그림을 빈틈없이 이어 붙인다. 파랑과 빨강이 바뀐 채지만 글자는 가장 밝은 색만 보고 읽으므로 그대로 둔다
const pack = (r, w, h) => { const o = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) o.set(r.data.subarray(y * r.step, y * r.step + w * 4), y * w * 4); const u = new Uint32Array(o.buffer); for (let i = 0; i < u.length; i++) u[i] |= 0xff000000; return o; };

// 지금 보이는 화면 한 장을 작게. 새로 열면 윈도우가 지금 화면을 바로 준다
async function once(id) {
  want.show = null; shut(); let s = null; try { open(); let t = null; for (let i = 0; i < 12 && t == null; i++) t = dup.next(60); if (t == null) return void say({ show: id, error: '새 그림이 오지 않음' }); s = dup.slot(area, Math.max(0, Math.floor(Math.log2(area.h / 260) + 1e-9))); dup.keep(s); dup.pull(s); const r = await fetch(s); say({ show: id, w: s.w, h: s.h, from: { ...area }, data: pack(r, s.w, s.h) }); } catch (e) { say({ show: id, error: String(e.message || e) }); } finally { if (s) try { dup.toss(s); } catch {} shut(); }
}
async function look() {
  const t = dup.next(want.watch ? 12 : 4), T = now(); if (t == null) none++; else fails = 0;
  if (t == null && !W?.Q.length && T - born > 700 && (['list', 'page'].some((k) => want[k] && !C[k]?.got) || (want.watch?.first && first.id !== want.watch.first && none > 20))) { moved = true; return; } // 화면이 멈춰 있으면 새 장이 오지 않는다. 볼 자리가 새로 생겼거나 막 시작한 판이면 다시 열어 지금 화면을 받는다
  if (t == null && first.hold && none > 6 && T > first.next && want.watch?.first === first.id && W && !W.Q.length) glimpse(first.hold, null, T);
  if (!want.watch && W) { dup.toss(W.s); W = null; }
  if (t != null) for (const k of ['list', 'page']) if (want[k]) { const c = crop(k); dup.keep(c.s); c.got = true; }
  if (t != null && want.watch) {
    if (!W) { const half = Math.max(0, Math.floor(Math.log2(area.h / ROWS) + 1e-9)), w = Math.max(160, Math.round((area.w * ROWS) / area.h / 4) * 4), s = dup.slot(area, half, LANE); W = { s, w, thin: new Shrink(s.w, s.h, w, ROWS), Q: [], free: [...s.outs] }; }
    const k = kind(); if (!eye || eye.w !== W.w || eye.kind !== k) { eye = new Eye({ w: W.w, h: ROWS, fov: want.watch.fov, mask: want.watch.mask }); eye.kind = k; }
    if (W.free.length) { const o = W.free.pop(); dup.keep(W.s); dup.pull(W.s, o); W.Q.push({ o, t, T, none }); copies++; none = 0; }
  }
  if (W && want.watch) drain(T);
  if (want.list) await rows(crop('list'), T); else if (C.list) { dup.toss(C.list.s); C.list = null; }
  if (!want.page) { if (C.page) { dup.toss(C.page.s); C.page = null; } asks = []; return; } const c = crop('page'); while (asks.length && (c.got || T - asks[0].t > 4000)) { const a = asks.shift(); if (!c.got) { say({ page: a.id }); continue; } dup.pull(c.s); const r = await fetch(c.s); say({ page: a.id, w: c.s.w, h: c.s.h, data: pack(r, c.s.w, c.s.h) }); }
}
// 줄 선 그림을 다 된 것부터 차례로. 바로 앞에 잰 것과 가까운 장은 휙 도는 중이 아니면 꺼내지 않고 버린다
function drain(T) {
  const Q = W.Q, step = (want.watch.step || STEP) - 4; while (Q.length) { const q = Q[0]; if (!eye.hurry && last != null && q.t - last >= 0 && q.t - last < step) { W.free.push(q.o); Q.shift(); continue; } const r = dup.read(W.s, q.o); if (!r) { if (T - q.T > 1500) throw new Error('그림을 꺼내지 못함'); return; } Q.shift(); W.free.push(q.o); late += now() - q.T; none1 = q.none; see(W.thin.run(r.data, r.step), q.t); }
}
// 돈 각도와 움직인 쪽을 잰다. 그림이 한동안 그대로였으면(소지품 창) 그동안은 움직이지 않은 것으로 친다
function see(Y, t) {
  const gap = last == null ? STEP : t - last; last = t; clock += none1 >= 3 && gap > 200 ? STEP : Math.max(5, Math.min(1500, gap)); n++; if (want.watch.film) say({ film: Buffer.from(Y), t: Date.now(), w: W.w, h: ROWS });
  const r = eye.feed(Y, W.w, clock), T = now(); if (want.watch.first) glimpse(Y, r, T); if (!r) return; delete r.e; delete r.g; if (T - t0 > 10e3) { const c = used(); r.cost = [Math.round((c - cpu) / (T - t0)) / 10, Math.round((n * 1e4) / (T - t0)) / 10, Math.round((copies * 1e3) / (T - t0)), Math.round(late / Math.max(1, n))]; t0 = T; cpu = c; n = copies = late = 0; } r.f = dup.frames; r.at = t; r.hz = dup.rate; say({ saw: r }); // cost: CPU 한 개의 몇 %, 1초에 잰 장 수, 1초에 베껴 둔 장 수, 베끼고 나서 꺼내기까지 걸린 시간(ms)
}
// 시작 화면: 판이 막 시작됐을 때만 0.6초에 한 번, 스물여섯 번까지 아주 작은 무늬로 줄여 넘긴다. 화면이 확 바뀐 순간의 장은 건너뛴다. 그 뒤로 화면이 멈춰 있어 새 장이 오지 않으면 마지막 장을 쓴다
let first = { n: 0 }; function glimpse(Y, r, T) { const { first: id, fov, mask } = want.watch; if (first.id !== id) first = { id, n: 0, next: 0 }; first.hold = first.n || Y === first.hold ? null : Buffer.from(Y); if (first.n >= 26 || T < first.next || (r ? r.lost : first.n)) return; const o = sketch(Y, W.w, ROWS, fov, [...mask, LOW, LIST]); first.next = T + (o ? 600 : 200); if (o) { first.hold = null; first.n++; say({ look: Buffer.from(o.buffer) }); } }
// 탈출구 목록: 1초에 한 번, 글줄이 여러 개 떠 있을 만한 그림일 때만 넘긴다. 놓칠 수 있으니 가끔은 그냥 넘겨 본다. 읽는 동안에는 기다린다. 그림을 꺼내는 동안에도 따라가기는 멈추지 않는다
async function rows(c, T) {
  if (!c.pend) { if (!c.got || T < c.next || (c.wait && T - c.wait < 20e3)) return; c.next = T + 900; dup.pull(c.s); c.pend = T; } const { w, h } = c.s, r = dup.read(c.s); if (!r) { if (T - c.pend > 1500) throw new Error('그림을 꺼내지 못함'); return; } c.pend = 0; const b = lines(r.data, w, h, r.step), sure = b >= 2; if (!sure && T < c.spare) return;
  if (!sure) c.spare = T + 12e3; else if (++c.n > 20) { c.n = 0; c.spare = T + 12e3; c.next = T + 3000; return; } c.wait = T; say({ list: { w, h, data: pack(r, w, h), bands: b, sure } });
}
