// 친구 위치 나누기: 같은 코드를 넣은 사람끼리, 같은 판에서만 서로의 자리가 보인다
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; const need = createRequire(import.meta.url), { Friends, newCode, okCode, clean, room, seal, unseal } = need('../app/main/friends.js'), { Mqtt, pack, str } = need('../app/main/mqtt.js'); const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 웹소켓 흉내와 그 너머의 작은 MQTT 서버. 글은 일부러 토막 내어 보낸다
class Broker {
  constructor() { this.C = new Set(); this.log = []; this.live = true; }
  socket = () => { const ws = { send: (b) => this.read(ws, Buffer.from(b)), close: () => { if (!this.C.has(ws) && !ws.half) return; this.C.delete(ws); ws.half = false; setTimeout(() => ws.onclose?.(), 0); }, topics: new Set(), half: true }; setTimeout(() => (this.live ? ws.onopen?.() : ws.onerror?.()), 1); return ws; };
  push(ws, b) { for (let i = 0; i < b.length; i += 7) { const p = b.subarray(i, i + 7); ws.onmessage?.({ data: p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength) }); } }
  read(ws, b) {
    const k = b[0] >> 4; let i = 1, n = 0, m = 1; for (; ; i++) { n += (b[i] & 127) * m; m *= 128; if (!(b[i] & 128)) break; } const d = b.subarray(i + 1, i + 1 + n);
    if (k === 1) { assert.equal(d.toString('utf8', 2, 6), 'MQTT'); ws.half = false; this.C.add(ws); this.push(ws, Buffer.from([0x20, 2, 0, 0])); } else if (k === 8) { for (let o = 2; o < d.length; ) { const l = d.readUInt16BE(o); ws.topics.add(d.toString('utf8', o + 2, o + 2 + l)); o += 3 + l; } this.push(ws, Buffer.from([0x90, 3, d[0], d[1], 0])); } else if (k === 10) { for (let o = 2; o < d.length; ) { const l = d.readUInt16BE(o); ws.topics.delete(d.toString('utf8', o + 2, o + 2 + l)); o += 2 + l; } }
    else if (k === 3) { const l = d.readUInt16BE(0), t = d.toString('utf8', 2, 2 + l); this.log.push([t, d.subarray(2 + l)]); for (const c of this.C) if (c.topics.has(t)) setTimeout(() => this.push(c, b), 1); } else if (k === 12) this.push(ws, Buffer.from([0xd0, 0]));
  }
  cut() { for (const c of [...this.C]) { this.C.delete(c); c.onclose?.(); } }
}
const net = (n = 2) => { const B = Array.from({ length: n }, () => new Broker()), all = []; return { B, all, man: (code, id, name, more = {}) => { const F = new Friends({ servers: B.map((_, i) => String(i)), make: (u) => new Mqtt(u, { socket: B[+u].socket }) }); all.push(F); F.set({ on: true, code, id: id.repeat(16), name, color: more.color ?? null, show: true, ...more }); F.wake(true); return F; }, end: () => all.forEach((f) => f.stop()) }; };
const at = (x, z, more = {}) => ({ x, z, y: 2, yaw: 90, r: 10, level: 1, t: Date.now(), est: true, ...more }); const until = async (f, ms = 6000) => { const e = Date.now() + ms; let v; while (Date.now() < e) { v = f(); if (v) return v; await wait(20); } return v; };

test('코드: 헷갈리는 글자를 고쳐 읽고, 틀린 길이는 받지 않는다', () => { const c = newCode(); assert.match(c, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/); assert.equal(okCode(c), c); assert.equal(okCode(` ${c.toLowerCase().replace(/-/g, ' ')} `), c); assert.equal(okCode('ABCD-EFGH'), null); assert.equal(okCode(''), null); assert.notEqual(newCode(), c); assert.equal(clean('a-1o0'), 'AJQQ'); });
test('잠근 글은 같은 방에서만 열린다', () => { const K = Buffer.alloc(32, 3), A = room(K, 'raid:customs:AAA'), B = room(K, 'raid:customs:BBB'), b = seal(A, { hi: 1 }); assert.deepEqual(unseal(A, b), { hi: 1 }); assert.equal(unseal(B, b), null); assert.equal(unseal({ ...A, topic: B.topic }, b), null); b[20] ^= 1; assert.equal(unseal(A, b), null); assert.equal(unseal(A, Buffer.alloc(10)), null); });

test('같은 판이면 서로의 자리가 보이고, 다른 판이거나 코드가 다르면 보이지 않는다', async () => {
  const N = net(), code = newCode(), a = N.man(code, 'a', '민수'), b = N.man(code, 'b', '영희'), c = N.man(code, 'c', '철수'), x = N.man(newCode(), 'd', '남'); try {
    assert.ok(await until(() => [a, b, c].every((f) => f.view().list.length === 2))); assert.equal(x.view().list.length, 0); assert.deepEqual(a.view().list.map((w) => w.name).sort(), ['영희', '철수']); assert.equal(a.view().step, 'on'); assert.equal(a.view().up, 2);
    a.play({ id: 'R1', map: 'customs' }); b.play({ id: 'R1', map: 'customs' }); c.play({ id: 'R2', map: 'customs' }); x.play({ id: 'R1', map: 'customs' }); a.here(at(100, 50)); b.here(at(130, 50)); c.here(at(1, 1)); x.here(at(2, 2));
    const e = await until(() => a.view().list.find((w) => w.name === '영희')?.pos); assert.ok(e); assert.equal(e.x, 130); assert.equal(e.yaw, 90); assert.equal(e.est, true); assert.ok(Math.abs(e.t - Date.now()) < 1500); assert.ok(await until(() => b.view().list.find((w) => w.name === '민수')?.pos)); await wait(1200);
    const cs = a.view().list.find((w) => w.name === '철수'); assert.equal(cs.same, false); assert.equal(cs.pos, null); assert.equal(cs.map, 'customs'); assert.equal(c.view().list.some((w) => w.pos), false); assert.equal(x.view().list.length, 0);
    b.here(at(140, 60)); assert.ok(await until(() => a.view().list.find((w) => w.name === '영희')?.pos?.x === 140)); // 움직이면 따라 바뀐다
    b.play(null); assert.ok(await until(() => a.view().list.find((w) => w.name === '영희')?.over?.x === 140), '먼저 끝난 친구는 마지막 자리로 남는다'); assert.equal(a.view().list.find((w) => w.name === '영희').pos, null); assert.equal(b.view().list.some((w) => w.pos || w.over), false);
    for (const [t, m] of N.B[0].log) { assert.match(t, /^tn1\/[0-9a-f]{26}$/); assert.ok(!/민수|영희|customs|"id"/.test(m.toString("utf8"))); } // 가운데 서버에는 읽을 수 있는 글이 없다
  } finally { N.end(); }
});
test('내 자리를 숨기면 보내지 않고, 코드를 지우면 친구 목록에서 빠진다', async () => {
  const N = net(1), code = newCode(), a = N.man(code, 'a', '가'), b = N.man(code, 'b', '나', { show: false }); try {
    a.play({ id: 'R', map: 'woods' }); b.play({ id: 'R', map: 'woods' }); a.here(at(5, 5)); b.here(at(9, 9)); assert.ok(await until(() => b.view().list[0]?.pos)); await wait(1200); assert.equal(a.view().list[0].pos, null); assert.equal(a.view().list[0].show, false); assert.equal(a.view().list[0].same, true);
    b.set({ ...b.c, show: true }); assert.ok(await until(() => a.view().list[0]?.pos)); b.set({ ...b.c, on: false }); assert.ok(await until(() => a.view().list.length === 0)); assert.equal(b.view().step, 'none');
  } finally { N.end(); }
});
test('서버 하나가 끊겨도 이어지고, 다시 붙는다', async () => { const N = net(2), code = newCode(), a = N.man(code, 'a', '가'), b = N.man(code, 'b', '나'); try { a.play({ id: 'R', map: 'woods' }); b.play({ id: 'R', map: 'woods' }); a.here(at(1, 1)); b.here(at(2, 2)); assert.ok(await until(() => a.view().list[0]?.pos)); N.B[0].cut(); assert.equal(a.up, 1); b.here(at(30, 2)); assert.ok(await until(() => a.view().list[0]?.pos?.x === 30)); assert.ok(await until(() => a.up === 2 && b.up === 2, 5000)); } finally { N.end(); } });
test('이상한 글은 버린다', async () => {
  const N = net(1), code = newCode(), a = N.man(code, 'a', '가'); try { a.play({ id: 'R', map: 'woods' }); await until(() => a.up); const put = (R, o) => a.got(R.topic, seal(R, { id: 'e'.repeat(16), s: 1, q: ++put.q, ...o })); put.q = 0; put(a.lobby, { k: 'hi', n: '아주아주아주아주아주아주긴이름\u202e', c: 'red;', m: 5, r: a.raid.tag }); put(a.raid, { k: 'at', x: 'a', z: 1 }); put(a.raid, { k: 'at', x: 1e9, z: 1 }); let w = a.view().list[0]; assert.equal(w.name.length, 12); assert.match(w.color, /^#/); assert.equal(w.map, null); assert.equal(w.pos, null);
    put(a.raid, { k: 'at', x: 3, z: 4, h: 'x', r: -5, l: 99, o: -1 }); w = a.view().list[0]; assert.deepEqual([w.pos.x, w.pos.yaw, w.pos.r, w.pos.level], [3, null, 0, null]); put.q = 1; put(a.raid, { k: 'at', x: 77, z: 4 }); assert.equal(a.view().list[0].pos.x, 3, '옛 글은 다시 받지 않는다'); a.got(a.raid.topic, Buffer.alloc(40)); for (let i = 0; i < 40; i++) put(a.lobby, { k: 'hi', id: i.toString(16).padStart(16, '0'), n: 'x' }); assert.equal(a.view().list.length, 12);
  } finally { N.end(); }
});
test('시작한 자리를 알면 같은 판 친구에게 한 번씩 알려 주고, 더 정확히 알게 되면 다시 알린다', async () => {
  const N = net(2), code = newCode(), a = N.man(code, 'a', '민수'), b = N.man(code, 'b', '영희'), c = N.man(code, 'c', '철수'), H = [], C = []; b.on('home', (h) => H.push(h)); c.on('home', (h) => C.push(h)); try {
    a.play({ id: 'R1', map: 'customs' }); b.play({ id: 'R1', map: 'customs' }); c.play({ id: 'R2', map: 'customs' }); a.here(at(100, 50)); assert.ok(await until(() => b.view().list.find((w) => w.name === '민수')?.pos)); assert.equal(H.length, 0); a.home({ x: 90.04, z: 41, y: null, yaw: -10, q: 1 }); assert.ok(await until(() => H.length)); assert.deepEqual(H[0], { x: 90, z: 41, y: null, yaw: 350, q: 1, name: '민수' });
    a.here(at(120, 50)); await wait(1300); assert.equal(H.length, 1, '되풀이해 알리지 않는다'); a.home({ x: 91, z: 42, y: 1.26, yaw: 350, q: 2 }); assert.ok(await until(() => H.length === 2)); assert.equal(H[1].q, 2); assert.equal(H[1].y, 1.3); assert.equal(C.length, 0, '다른 판에는 알리지 않는다'); assert.equal(b.same()[0].st.x, 91);
    a.play({ id: 'R3', map: 'woods' }); b.play({ id: 'R3', map: 'woods' }); a.here(at(5, 5)); assert.ok(await until(() => b.view().list.find((w) => w.name === '민수')?.pos?.x === 5)); assert.equal(H.length, 2, '다음 판에 옛 자리를 말하지 않는다'); assert.equal(b.same()[0].st, null);
  } finally { N.end(); }
});
