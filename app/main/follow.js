'use strict';
// 스크린샷과 스크린샷 사이의 위치를 짐작한다. 보이지 않는 창이 게임 화면을 작게 보고 숫자(돈 각도, 움직인 쪽)만 보내오면 그것을 지도 위의 움직임으로 바꾼다.
// 게임의 메모리, 통신, 입력은 읽지 않는다. 남기는 것은 지난 몇 판의 숫자뿐이고 이 컴퓨터를 떠나지 않는다.
const { EventEmitter } = require('events'); const fs = require('fs'); const path = require('path'); const zlib = require('zlib'); const { promisify } = require('util');
const { Tracker, Grid } = require('./track'); const gunzip = promisify(zlib.gunzip);
const EYE = 1.6, KEEP = 6, FILM = 15 * 60e3; // 선 키의 눈높이(m), 숫자를 남겨 둘 판 수, 시험 영상 길이
const r1 = (v) => Math.round(v * 10) / 10;

class Follow extends EventEmitter {
  constructor({ file, dir = null, know = {}, now = Date.now }) { super(); Object.assign(this, { file, dir, know, now, cur: null, grids: new Map() }); }
  // 걷기 격자. 맵 파일에서 머리와 그 칸들만 꺼낸다
  async grid(map) {
    if (this.grids.has(map)) return this.grids.get(map); const b = await gunzip(await fs.promises.readFile(this.file(map))), n = b.readUInt32LE(4), m = JSON.parse(b.toString('utf8', 8, 8 + n)), [o, len] = m.buf.nav;
    const G = new Grid(m, new Uint8Array(b.subarray(8 + n + o, 8 + n + o + len))); G.indoor = !!m.indoor; G.floors = (m.floors || []).map((f) => [f.level, f.y]).sort((p, q) => p[1] - q[1]); this.grids.clear(); this.grids.set(map, G); return G;
  }
  // 판이 시작됨. spots: 출발했을 만한 자리들(모르면 비워 둔다)
  async begin(id, map, spots = []) {
    if (this.cur?.id === id && this.cur.map === map) return; this.stop(); const c = (this.cur = { id, map, t0: this.now(), T: null, H: [], sent: 0, fixed: 0, text: '', log: null }); let G; try { G = await this.grid(map); } catch { if (this.cur === c) this.cur = null; return; } if (this.cur !== c) return;
    c.T = new Tracker(G, this.know, spots.length > 8 ? 2200 : 900); this.log(c, { 판: map, 시작: c.t0, 앎: c.T.know }); if (spots.length) c.T.begin(spots); if (c.pend) this.fix(c.pend); this.emit('watch', true);
  }
  level(G, y) { if (!G.indoor || y == null) return 1; let l = G.floors[0]?.[0] ?? 1; for (const [k, fy] of G.floors) if (y >= fy - 0.6) l = k; return l; }
  // 정확한 위치(스크린샷). 찍고 나서 읽기까지 그새 움직인 만큼은 옮겨 준다
  fix(p) {
    const c = this.cur; if (!c) return null; if (!c.T) { c.pend = p; return null; } const T = c.T, now = this.now(), old = c.H.find((q) => q.t >= (p.t ?? now)), nw = c.H.at(-1); let dx = 0, dz = 0, dy = 0; if (old && nw && now - (p.t ?? now) < 5000) { dx = nw.x - old.x; dz = nw.z - old.z; dy = nw.turn - old.turn; if (Math.hypot(dx, dz) > 20) dx = dz = 0; }
    const yaw = p.yaw == null ? null : p.yaw + dy, far = T.sinceFix, r = T.fix({ x: p.x + dx, z: p.z + dz, yaw, level: this.level(T.G, p.y) }), off = r.was && c.fixed ? Math.hypot(r.was.x - p.x - dx, r.was.z - p.z - dz) : null; c.fixed = p.t ?? now; c.y = p.y ?? null; c.H.length = 0; c.miss = off;
    this.log(c, { 정확: [r1(p.x), r1(p.z), r1(p.y ?? 0), p.yaw == null ? null : r1(p.yaw)], t: (p.t ?? now) - c.t0, 짐작: r.was && [r1(r.was.x), r1(r.was.z), r1(r.was.yaw), r1(r.was.r), +r.was.p.toFixed(2)], 어긋남: off == null ? null : r1(off), 간거리: r1(far) }); if (r.good) { this.know = { ...T.know }; this.emit('know', this.know); } this.emit('anchor'); this.emit('fixed', { off, far }); this.tell(c, true); return off;
  }
  // 화면에서 온 숫자 한 토막
  see(r) {
    const c = this.cur; if (!c?.T) return; const T = c.T; T.sight({ ...r, v: (r.v || 0) * EYE }); const now = this.now(); if (!T.on) { this.line(c, r, null, now); return; }
    c.n = (c.n || 0) + 1; const e = c.n % 2 ? c.e : (c.e = T.get()); if (e) { c.H.push({ t: now, x: e.x, z: e.z, turn: T.turn }); if (c.H.length > 60) c.H.shift(); } this.line(c, r, c.n % 2 ? null : e, now); if (now - c.sent >= 190) this.tell(c);
  }
  tell(c, force) {
    const T = c.T, e = (c.e = T.get()); if (!e) return; const now = this.now(), r = Math.round((c.fixed ? 2 : 4) + 1.7 * e.r); c.sent = now;
    const good = c.fixed ? e.p > 0.5 && r < 80 : e.p > 0.75 && r < 45 && T.sinceFix > 80;
    this.emit('est', { map: c.map, x: r1(e.x), z: r1(e.z), yaw: Math.round(e.yaw), r, p: +e.p.toFixed(2), level: e.level ?? 1, y: c.y, d: Math.round(T.sinceFix), t: now, from: c.fixed, good }, force);
  }
  stop() { const c = this.cur; if (!c) return; this.cur = null; this.flush(c); this.filmEnd(c); this.emit('watch', false); this.emit('est', null); }
  // 지난 몇 판의 숫자를 남긴다. 어디서 어긋나는지 고치는 데만 쓴다. 조금씩 모아 덧붙이므로 갑자기 꺼져도 앞부분은 남는다
  log(c, o) { if (!this.dir) return; c.text = (c.text || '') + JSON.stringify(o) + '\n'; if (c.text.length > 24000) this.flush(c); }
  flush(c) { if (!this.dir || !c.text) return; try { c.log ||= this.name(c, 'jsonl.gz', KEEP); fs.appendFileSync(c.log, zlib.gzipSync(c.text)); c.text = ''; } catch { this.dir = null; } }
  // 새 파일 이름. 오래된 것은 지운다
  name(c, ext, keep) { fs.mkdirSync(this.dir, { recursive: true }); const old = fs.readdirSync(this.dir).filter((f) => f.endsWith('.' + ext)).sort(); for (const f of old.slice(0, Math.max(0, old.length - keep + 1))) fs.unlinkSync(path.join(this.dir, f)); const d = new Date(c.t0), z = (v) => String(v).padStart(2, '0'); return path.join(this.dir, `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}-${c.map}.${ext}`); }
  // 시험 영상: 스스로 켠 판만, 눈이 본 작은 흑백 그림을 그대로 남긴다(IVF). 15분까지, 지난 두 판까지. 더 받지 않을 때 false
  film(r) {
    const c = this.cur; if (!c || !this.dir || c.filmed) return false;
    try {
      if (!c.ivf) { c.ivf = this.name(c, 'ivf', 2); c.f0 = r.t; const h = Buffer.alloc(32); h.write('DKIF'); h.writeUInt16LE(32, 6); h.write('VP80', 8); h.writeUInt16LE(r.w, 12); h.writeUInt16LE(r.h, 14); h.writeUInt32LE(1000, 16); h.writeUInt32LE(1, 20); c.fb = [h]; c.fn = 0; }
      const h = Buffer.alloc(12); h.writeUInt32LE(r.film.length, 0); h.writeBigUInt64LE(BigInt(Math.round(r.t)), 4); c.fb.push(h, Buffer.from(r.film)); c.fn += r.film.length; if (c.fn > 2e5) { fs.appendFileSync(c.ivf, Buffer.concat(c.fb)); c.fb = []; c.fn = 0; } if (r.t - c.f0 > FILM) this.filmEnd(c); return !c.filmed;
    } catch { c.filmed = true; return false; }
  }
  filmEnd(c) { if (!c.ivf || c.filmed) return; c.filmed = true; try { if (c.fb.length) fs.appendFileSync(c.ivf, Buffer.concat(c.fb)); } catch {} c.fb = null; this.emit('filmed', c.ivf); }
  line(c, r, e, now) { this.log(c, [now - c.t0, Math.round(r.dt * 1000), +(r.dyaw || 0).toFixed(2), r.sure ?? 1, r.lost ? 1 : r.idle ? 2 : 0, r.fix == null ? null : r1(r.fix), r.see ? r.dir : 'x', +(r.v || 0).toFixed(2), +(r.c || 0).toFixed(2), r.n || 0, ...(e ? [r1(e.x), r1(e.z), Math.round(e.yaw), r1(e.r), +e.p.toFixed(2)] : [])]); }
}
module.exports = { Follow, EYE };
