'use strict';
// 친구의 위치 나누기. 같은 '친구 코드'를 넣은 사람끼리만, 같은 판에 있을 때만 서로의 자리를 주고받는다.
// 코드에서 방 이름과 자물쇠를 만들고, 글은 이 컴퓨터에서 잠가 올린다. 가운데 서버는 누가 어디 있는지 알 수 없고, 코드가 없는 사람은 방도 찾지 못한다.
// 두 가지 방: 모임 방(누가 켜 놓았나, 같은 판인가)과 판 방(그 판의 자리). 판 방의 이름과 자물쇠는 코드에 판 번호를 섞어 만들어, 같은 판에 들어온 사람만 열 수 있다.
const { EventEmitter } = require('events'); const crypto = require('crypto'); const { Mqtt } = require('./mqtt');
const SERVERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt']; // 누구나 쓰는 공개 서버. 하나가 쉬어도 되도록 셋에 함께 올린다
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', COLORS = ['#ff9f40', '#c77dff', '#ff6fae', '#ffd84d', '#4dd6c1', '#ff6b57', '#9be15d', '#e8a87c'], MAX = 12;
const HI = 40e3, GONE = 100e3, STEP = 1000, REST = 5000; // 인사 사이, 이만큼 소식이 없으면 나간 것, 움직일 때와 서 있을 때 자리를 알리는 사이

const clean = (c) => String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, 'Q').replace(/[I1]/g, 'J').replace(/0/g, 'Q'); // 헷갈리는 글자는 쓰지 않는다
const newCode = () => { const b = crypto.randomBytes(12); let s = ''; for (const x of b) s += ABC[x & 31]; return s.match(/.{4}/g).join('-'); };
const okCode = (c) => { const s = clean(c); return s.length === 12 && [...s].every((x) => ABC.includes(x)) ? s.match(/.{4}/g).join('-') : null; };
const mac = (k, t) => crypto.createHmac('sha256', k).update(t).digest();
const room = (K, name) => ({ topic: 'tn1/' + mac(K, 'topic:' + name).toString('hex').slice(0, 26), key: mac(K, 'key:' + name) });
function seal(R, o) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', R.key, iv); c.setAAD(Buffer.from(R.topic)); const b = Buffer.concat([c.update(JSON.stringify(o)), c.final()]); return Buffer.concat([iv, c.getAuthTag(), b]); }
function unseal(R, b) { if (b.length < 30 || b.length > 1500) return null; try { const d = crypto.createDecipheriv('aes-256-gcm', R.key, b.subarray(0, 12)); d.setAAD(Buffer.from(R.topic)); d.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')); } catch { return null; } }
const num = (v, a, b) => (typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b ? v : null), name = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim().slice(0, 12);

class Friends extends EventEmitter {
  constructor({ servers = SERVERS, now = Date.now, make = (u) => new Mqtt(u) } = {}) { super(); Object.assign(this, { servers, now, make, L: [], who: new Map(), K: null, lobby: null, raid: null, me: null, at: null, q: 0, s: Date.now(), want: false, note: '' }); }
  // c: { on, code, id, name, color, show }
  set(c) {
    const old = this.c || {}; this.c = { ...c }; const code = c.on ? okCode(c.code) : null; if (code !== this.code) { this.close(true); this.code = code; this.K = code ? crypto.scryptSync(clean(code), 'tarkov-navi friends 1', 32, { N: 16384 }) : null; this.lobby = this.K && room(this.K, 'lobby'); this.game && this.enter(this.game); this.run(); }
    else if (old.name !== c.name || old.color !== c.color || old.show !== c.show) { this.hi(); if (!c.show && old.show) this.leave('off'); } this.tell();
  }
  // 게임이 켜져 있거나 창을 보고 있을 때만 이어 둔다
  wake(on) { if (this.want === on) return; this.want = on; this.run(); }
  run() {
    const on = !!(this.K && this.want); if (!on) { this.close(true); return this.tell(); } if (this.L.length) return;
    this.L = this.servers.map((u) => { const m = this.make(u); m.on('message', (t, b) => this.got(t, b)); m.on('up', () => { clearTimeout(this.hiT); this.hiT = setTimeout(() => this.hi(true), 300); this.tell(); }); m.on('down', () => this.tell()); m.sub(this.lobby.topic); if (this.raid) m.sub(this.raid.topic); m.start(); return m; });
    clearInterval(this.beat); this.beat = setInterval(() => this.tick(), 1000); this.beat.unref?.(); this.tell();
  }
  close(bye) { if (bye && this.L.some((m) => m.up)) this.send(this.lobby, { k: 'bye' }); for (const m of this.L) { m.removeAllListeners(); m.on('error', () => {}); m.stop(); } this.L = []; clearInterval(this.beat); clearTimeout(this.hiT); this.who.clear(); }
  stop() { this.close(true); this.want = false; }
  get up() { return this.L.filter((m) => m.up).length; }
  send(R, o) { if (!R) return; const b = seal(R, { ...o, id: this.c.id, s: this.s, q: ++this.q }); for (const m of this.L) m.pub(R.topic, b); }
  // 인사: 켜져 있다는 것과 어느 맵에 있는지. 같은 판인지는 판 번호를 섞어 만든 짧은 표시로만 견준다
  hi(ask = false) { if (!this.up) return; this.hiAt = this.now(); this.send(this.lobby, { k: 'hi', n: name(this.c.name), c: this.c.color, m: this.game?.map || null, r: this.raid?.tag || null, v: this.c.show !== false ? 1 : 0, a: ask ? 1 : 0 }); }
  enter(g) { this.leave(); this.game = g; if (!g || !this.K || !g.id) return; const n = `raid:${g.map}:${g.id}`; this.raid = { ...room(this.K, n), tag: mac(this.K, 'tag:' + n).toString('hex').slice(0, 12) }; for (const m of this.L) m.sub(this.raid.topic); }
  leave(why = 'end') { const R = this.raid; if (!R) return; if (this.sent) this.send(R, { k: 'end', w: why }); this.sent = null; if (why === 'off') return; for (const m of this.L) m.unsub(R.topic); this.raid = null; for (const w of this.who.values()) { w.pos = null; w.over = null; w.st = null; } }
  // 판이 시작되거나 끝남. g: { id 판 번호, map } 또는 null
  play(g) { if ((g?.id || null) === (this.game?.id || null) && (g?.map || null) === (this.game?.map || null)) return; this.st = null; this.enter(g); this.game = g; if (!g) this.at = null; this.hi(!!g); this.tell(); }
  // 내가 시작한 자리를 앎. 같이 들어온 친구는 그 곁에서 시작했으므로, 한 사람만 알아도 모두 안다. s: { x, z, y, yaw, q 1 화면으로 알아봄 · 2 스크린샷 }
  home(s) { const r = (v) => (v == null ? null : Math.round(v * 10) / 10); this.st = [r(s.x), r(s.z), r(s.y), s.yaw == null ? null : Math.round(((s.yaw % 360) + 360) % 360), s.q]; this.sent = null; }
  // 내 자리가 바뀜. p: { x, z, y, yaw, r 어긋날 수 있는 거리, level, t, est }
  here(p) { this.at = p; }
  same() { return this.raid ? [...this.who.values()].filter((w) => w.r === this.raid.tag) : []; }
  tick() {
    const t = this.now(); if (this.up && t - (this.hiAt || 0) > HI) this.hi(); let ch = false; for (const [id, w] of this.who) if (t - w.t > GONE) { this.who.delete(id); ch = true; } if (ch) this.tell();
    const p = this.at; if (!p || !this.raid || !this.up || this.c.show === false || !this.same().length) return; const o = this.sent, far = !o || Math.hypot(o.x - p.x, o.z - p.z) > 1 || Math.abs(((((o.yaw ?? 0) - (p.yaw ?? 0)) % 360) + 540) % 360 - 180) > 12 || !!o.est !== !!p.est; if (o && t - o.at < (far ? STEP - 50 : REST)) return;
    this.sent = { ...p, at: t }; const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10); this.send(this.raid, { k: 'at', x: r1(p.x), z: r1(p.z), y: r1(p.y), h: p.yaw == null ? null : Math.round(p.yaw), r: Math.round(p.r || 0), l: p.level ?? null, e: p.est ? 1 : 0, o: Math.max(0, Math.round(t - p.t)), ...(this.st ? { b: this.st } : {}) });
  }
  got(topic, b) {
    const R = topic === this.lobby?.topic ? this.lobby : topic === this.raid?.topic ? this.raid : null; if (!R) return; const m = unseal(R, b); if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !/^[0-9a-f]{16}$/.test(m.id) || m.id === this.c.id) return; if (!Number.isSafeInteger(m.s) || !Number.isSafeInteger(m.q)) return;
    let w = this.who.get(m.id); if (w && (m.s < w.s || (m.s === w.s && m.q <= w.q))) return; const t = this.now(); // 서버마다 같은 글이 온다. 이미 본 것이나 옛것은 버린다
    if (m.k === 'bye') { if (w) { this.who.delete(m.id); this.tell(); } return; } if (!w) { if (this.who.size >= MAX) return; w = { id: m.id, n: '', c: null, m: null, r: null, pos: null }; this.who.set(m.id, w); if (m.k !== 'hi') this.ask(); } w.s = m.s; w.q = m.q; w.t = t;
    if (m.k === 'hi') { const was = w.r; w.n = name(m.n); w.c = COLORS.includes(m.c) ? m.c : null; w.m = typeof m.m === 'string' ? m.m.slice(0, 30) : null; w.r = typeof m.r === 'string' ? m.r.slice(0, 12) : null; w.v = m.v !== 0; if (!w.v) w.pos = null; if (w.r !== was) { w.st = null; if (!this.raid || w.r !== this.raid.tag) { if (w.pos) w.over = w.pos; w.pos = null; } else { w.over = null; this.sent = null; } } if (m.a === 1) this.ask(); }
    else if (R !== this.raid) return; else if (m.k === 'end') { if (m.w !== 'off' && w.pos) w.over = w.pos; w.pos = null; }
    else if (m.k === 'at') { const x = num(m.x, -9e3, 9e3), z = num(m.z, -9e3, 9e3); if (x == null || z == null) return; w.r = R.tag; w.over = null; w.pos = { x, z, y: num(m.y, -900, 900), yaw: num(m.h, -720, 720), r: num(m.r, 0, 900) ?? 0, level: num(m.l, -9, 20), est: m.e === 1, t: t - (num(m.o, 0, 864e5) ?? 0) };
      const b = Array.isArray(m.b) ? m.b : [], g = { x: num(b[0], -9e3, 9e3), z: num(b[1], -9e3, 9e3), y: num(b[2], -900, 900), yaw: num(b[3], 0, 360), q: b[4] === 2 ? 2 : 1 }; if (g.x != null && g.z != null && (!w.st || w.st.q < g.q)) { w.st = g; this.emit('home', { ...g, name: w.n || '친구' }); } }
    this.tell();
  }
  ask() { if (this.askT) return; this.askT = setTimeout(() => { this.askT = null; this.hi(); }, 300 + Math.random() * 900); this.askT.unref?.(); } // 물어 오면 조금 뒤에 답한다. 여럿이 한꺼번에 답하지 않게
  view() {
    const L = [...this.who.values()].map((w, i) => ({ id: w.id, name: w.n || '친구', color: w.c, map: w.m, same: !!(this.raid && w.r === this.raid.tag), show: w.v !== false, pos: w.pos, over: w.over || null, t: w.t })).sort((a, b) => (a.id < b.id ? -1 : 1)), used = new Set([this.c?.color]); for (const w of L) { if (!w.color || used.has(w.color)) w.color = COLORS.find((c) => !used.has(c)) || w.color || COLORS[0]; used.add(w.color); }
    return { step: !this.K ? 'none' : !this.want ? 'rest' : this.up ? 'on' : 'wait', up: this.up, all: this.servers.length, list: L };
  }
  tell() { if (this.tellT) return; this.tellT = setTimeout(() => { this.tellT = null; this.emit('change', this.view()); }, 200); this.tellT.unref?.(); }
}
module.exports = { Friends, SERVERS, COLORS, newCode, okCode, clean, room, seal, unseal };
