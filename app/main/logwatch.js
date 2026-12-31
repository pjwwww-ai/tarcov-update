'use strict';
// Logs 폴더에서 가장 새 게임 기록을 찾아 새로 붙는 줄만 읽는다.
const { EventEmitter } = require('events'); const fs = require('fs'); const path = require('path'); const { StringDecoder } = require('string_decoder'); const { Splitter, parse, kindOf } = require('./logparse');
const SESSION = /^log_(\d{4})\.(\d\d)\.(\d\d)_(\d{1,2})-(\d\d)-(\d\d)/;
const sessionTime = (n) => { const m = SESSION.exec(n); return m ? +new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : 0; };
async function sessions(dir) { const L = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []); return L.filter((d) => d.isDirectory() && SESSION.test(d.name)).map((d) => ({ name: d.name, time: sessionTime(d.name), dir: path.join(dir, d.name) })).sort((a, b) => a.time - b.time); }

class LogWatcher extends EventEmitter {
  constructor(dir) { super(); this.dir = dir; this.cur = null; this.files = new Map(); this.n = 0; }
  start() { this.loop(); return this; }
  stop() { this.over = true; clearTimeout(this.timer); }
  async loop() { if (this.over) return; try { await this.tick(); } catch (e) { this.emit('fail', e); } if (!this.over) this.timer = setTimeout(() => this.loop(), 450); }
  async tick() {
    const dir = this.dir(); if (!dir) return;
    if (this.n++ % 6 === 0) { // 새 게임이 켜졌는지는 3초마다
      const S = await sessions(dir), last = S.at(-1); if (last && last.name !== this.cur) { this.cur = last.name; this.sdir = last.dir; this.files.clear(); this.first = true; this.emit('session', last); }
    }
    if (!this.cur) return; const evs = [];
    for (const n of await fs.promises.readdir(this.sdir).catch(() => [])) { const k = kindOf(n); if (k && !this.files.has(n)) this.files.set(n, { k, at: 0, sp: new Splitter(), dec: new StringDecoder('utf8'), idle: 0 }); }
    for (const [n, f] of this.files) {
      const p = path.join(this.sdir, n), st = await fs.promises.stat(p).catch(() => null); if (!st) continue; if (st.size < f.at) { f.at = 0; f.sp = new Splitter(); }
      if (st.size > f.at) { f.idle = 0; this.last = Date.now(); const h = await fs.promises.open(p, 'r'); try { const buf = Buffer.allocUnsafe(Math.min(1 << 20, st.size - f.at)); while (f.at < st.size) { const { bytesRead } = await h.read(buf, 0, Math.min(buf.length, st.size - f.at), f.at); if (!bytesRead) break; f.at += bytesRead; for (const r of f.sp.push(f.dec.write(buf.subarray(0, bytesRead)))) { const e = parse(f.k, r); if (e) evs.push(e); } } } finally { await h.close(); } if (this.first) { const r = f.sp.flush(), e = r && parse(f.k, r); if (e) evs.push(e); } }
      else if (f.idle++ === 1) { const r = f.sp.flush(); const e = r && parse(f.k, r); if (e) evs.push(e); }
    }
    const old = this.first; this.first = false; evs.sort((a, b) => a.time - b.time); for (const e of evs) this.emit('event', e, old); if (old) this.emit('caught'); // 처음 읽은 것은 지나간 일
  }
}

// 예전 기록 훑기. 한 판씩 돌려주고, 사이사이 쉬어서 컴퓨터가 버벅이지 않게 한다.
async function* history(dir, { deep = true, after = 0 } = {}) {
  const S = (await sessions(dir)).filter((s) => s.time > after); let i = 0;
  for (const s of S) {
    const evs = []; for (const n of await fs.promises.readdir(s.dir).catch(() => [])) { const k = kindOf(n); if (!k || k === 'backend' || (k === 'output' && !deep)) continue; const sp = new Splitter(); try { for await (const ch of fs.createReadStream(path.join(s.dir, n), { encoding: 'utf8', highWaterMark: 1 << 20 })) { for (const r of sp.push(ch)) { const e = parse(k, r); if (e) evs.push(e); } await new Promise((r) => setImmediate(r)); } } catch {} const r = sp.flush(); const e = r && parse(k, r); if (e) evs.push(e); }
    evs.sort((a, b) => a.time - b.time); yield { session: s, events: evs, i: ++i, n: S.length };
  }
}
module.exports = { LogWatcher, sessions, history, sessionTime };
