'use strict';
// 아주 작은 MQTT 3.1.1 손님. 정한 이름의 방에 글을 올리고(확인 없이) 받아 볼 뿐이다. 내용은 friends.js 가 잠근 다음에 넘기므로 가운데 서버는 읽지 못한다.
const { EventEmitter } = require('events'); const crypto = require('crypto');
const size = (n) => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return Buffer.from(o); };
const str = (s) => { const b = Buffer.from(s), h = Buffer.alloc(2); h.writeUInt16BE(b.length); return Buffer.concat([h, b]); };
const pack = (type, ...parts) => { const b = Buffer.concat(parts); return Buffer.concat([Buffer.from([type]), size(b.length), b]); };
const KEEP = 40, BIG = 64 * 1024; // 살아 있다고 알리는 사이(초), 이보다 큰 것은 받지 않는다

class Mqtt extends EventEmitter {
  constructor(url, { socket = (u) => new WebSocket(u, 'mqtt') } = {}) { super(); this.url = url; this.socket = socket; this.topics = new Set(); this.up = false; this.run = false; this.fails = 0; this.id = 0; }
  start() { if (this.run) return; this.run = true; this.open(); }
  open() {
    clearTimeout(this.t); if (!this.run) return; let ws; try { ws = this.socket(this.url); } catch { return this.again(); } this.ws = ws; ws.binaryType = 'arraybuffer'; this.buf = Buffer.alloc(0);
    const dead = () => { if (this.ws !== ws) return; this.ws = null; const was = this.up; this.up = false; clearInterval(this.beat); clearTimeout(this.wait); try { ws.close(); } catch {} if (was) this.emit('down'); this.again(); }; this.dead = dead; this.wait = setTimeout(dead, 12e3);
    ws.onopen = () => { const keep = Buffer.alloc(2); keep.writeUInt16BE(KEEP); this.raw(pack(0x10, str('MQTT'), Buffer.from([4, 2]), keep, str('tn' + crypto.randomBytes(9).toString('hex')))); }; ws.onmessage = (e) => { try { this.read(Buffer.from(e.data)); } catch { dead(); } }; ws.onclose = dead; ws.onerror = dead;
  }
  again() { if (!this.run) return; clearTimeout(this.t); this.t = setTimeout(() => this.open(), Math.min(60e3, 1500 * 2 ** Math.min(6, this.fails++)) * (0.8 + Math.random() * 0.4)); }
  raw(b) { try { this.ws?.send(b); } catch { this.dead?.(); } }
  read(d) {
    this.buf = Buffer.concat([this.buf, d]); for (;;) {
      const b = this.buf; let n = 0, m = 1, i = 1; for (; ; i++) { if (i >= b.length) return; n += (b[i] & 127) * m; if (!(b[i] & 128)) break; m *= 128; if (i > 4) throw new Error('size'); } if (n > BIG) throw new Error('big'); const end = i + 1 + n; if (b.length < end) return; this.buf = b.subarray(end); this.got(b[0], b.subarray(i + 1, end));
    }
  }
  got(type, b) {
    const k = type >> 4; this.seen = Date.now();
    if (k === 2) { if (b[1] !== 0) return this.dead(); clearTimeout(this.wait); this.up = true; this.fails = 0; if (this.topics.size) this.ask(0x82, [...this.topics]); clearInterval(this.beat); this.beat = setInterval(() => { if (Date.now() - this.seen > KEEP * 1500 + 5000) return this.dead(); this.raw(Buffer.from([0xc0, 0])); }, KEEP * 500); this.beat.unref?.(); this.emit('up'); }
    else if (k === 3) { const n = b.readUInt16BE(0), topic = b.toString('utf8', 2, 2 + n), o = 2 + n + (type & 6 ? 2 : 0); if (this.topics.has(topic)) this.emit('message', topic, b.subarray(o)); }
  }
  ask(type, L) { const id = Buffer.alloc(2); this.id = (this.id % 65000) + 1; id.writeUInt16BE(this.id); this.raw(pack(type, id, ...L.map((t) => (type === 0x82 ? Buffer.concat([str(t), Buffer.from([0])]) : str(t))))); }
  sub(t) { if (this.topics.has(t)) return; this.topics.add(t); if (this.up) this.ask(0x82, [t]); }
  unsub(t) { if (this.topics.delete(t) && this.up) this.ask(0xa2, [t]); }
  pub(t, data) { if (this.up) this.raw(pack(0x30, str(t), data)); return this.up; }
  stop() { this.run = false; clearTimeout(this.t); clearTimeout(this.wait); clearInterval(this.beat); const ws = this.ws; this.ws = null; if (ws) { try { if (this.up) ws.send(Buffer.from([0xe0, 0])); ws.close(); } catch {} } this.up = false; }
}
module.exports = { Mqtt, pack, str, size };
