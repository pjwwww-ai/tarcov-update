'use strict';
// 스크린샷과 스크린샷 사이의 위치를 짐작한다. 보이지 않는 창이 게임 화면을 작게 보고 숫자(돈 각도, 움직인 쪽)만 보내오면 그것을 지도 위의 움직임으로 바꾼다.
// 게임의 메모리, 통신, 입력은 읽지 않는다. 남기는 것은 지난 몇 판의 숫자뿐이고 이 컴퓨터를 떠나지 않는다.
const { EventEmitter } = require('events'); const fs = require('fs'); const path = require('path'); const zlib = require('zlib'); const { promisify } = require('util');
const { Tracker, Grid, Walls, wrap } = require('./track'), { like } = require('./views'); const gunzip = promisify(zlib.gunzip);
const EYE = 1.6, KEEP = 6, FILM = 15 * 60e3, PAST = 6000, CREW = 20; // 선 키의 눈높이(m), 숫자를 남겨 둘 판 수, 시험 영상 길이, 되밟을 수 있는 토막 수(10분), 한 조가 시작하는 자리들의 넓이(m)
const r1 = (v) => Math.round(v * 10) / 10;

// 리저브: 게임 자리와 높이로 지하의 몇 층인지. 그 높이의 바닥이 그 자리에 없으면 땅 위(1). 벽이나 문틀에 걸쳤어도 지하만큼 낮으면 가까운 방을 본다
function under(m) {
  const ring = (r, X, Z) => { let c = false; for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) { const a = r[i * 2 + 1], b = r[j * 2 + 1]; if (a > Z !== b > Z && X < ((r[j * 2] - r[i * 2]) * (Z - a)) / (b - a) + r[i * 2]) c = !c; } return c; };
  const F = m.floors.filter((f) => f.level < 1), roof = Math.max(...F.flatMap((f) => f.rooms.filter((r) => !r.t && r.y < 0).map((r) => r.y))) + 1.7;
  const at = (x, y, z) => { let best = null, bd = 3.4; for (const f of F) for (const r of f.rooms) { const d = y - r.y, c = d < -0.8 ? -d * 3 : r.h && d < r.h ? Math.min(d, 1.6) : d; if (c < bd && ring(r.r[0], -x * 10, z * 10) && !r.r.slice(1).some((h) => ring(h, -x * 10, z * 10))) { bd = c; best = f.level; } } return best; };
  return ({ x, y, z }) => { if (y == null) return 1; let l = at(x, y, z); for (const d of l == null && y < roof ? [0.7, 1.4, 2.8, 4] : []) for (let a = 0; a < 8 && l == null; a++) l = at(x + Math.cos((a * Math.PI) / 4) * d, y, z + Math.sin((a * Math.PI) / 4) * d); return l ?? 1; };
}

class Follow extends EventEmitter {
  constructor({ file, dir = null, know = {}, views = null, now = Date.now }) { super(); Object.assign(this, { file, dir, know, views, now, cur: null, grids: new Map() }); }
  // 걷기 격자. 맵 파일에서 머리와 그 칸들만 꺼낸다
  async grid(map) {
    if (this.grids.has(map)) return this.grids.get(map); const b = await gunzip(await fs.promises.readFile(this.file(map))), n = b.readUInt32LE(4), m = JSON.parse(b.toString('utf8', 8, 8 + n)), [o, len] = m.buf.nav;
    const G = new Grid(m, new Uint8Array(b.subarray(8 + n + o, 8 + n + o + len))); G.indoor = !!m.indoor; G.walls = m.indoor ? Walls.grid(G) : m.deep ? Walls.deep(m, G.levels) : Walls.of(m); if (m.deep) { G.under = under(m); for (const b of m.buildings) if (b.in) G.fill(b.r, (c, edge) => (c < 20 ? c : edge ? 43 : 5)); G.mouth = G.mouths(); } // 지하로 내려가는 건물은 안쪽 길을 모르므로 벽만 남기고 트인 것으로 본다
    G.floors = (m.floors || []).map((f) => [f.level, m.apart ? m.extra.ranges[f.level][0] + 0.6 : f.y]).sort((p, q) => p[1] - q[1]); this.deck(G, m); this.grids.clear(); this.grids.set(map, G); return G;
  }
  // 인터체인지: 땅과 이어진 지하 주차장 위에 매장이 있다. 매장을 걸을 때 지하의 벽에 막히지 않게, 몰 안을 트지도 막지도 않은 칸을 한 벌 더 둔다
  deck(G, m) { const u = (m.floors || []).find((f) => f.u); if (!u) return; const g = new Uint8Array(G.size * 2); g.set(G.g.subarray(0, G.size)); for (let i = 0; i < G.size; i++) g[G.size + i] = G.g[i] === 5 ? 40 : G.g[i]; G.g = g; G.levels = [1, 2]; G.top = u.y + 4.9; }
  // 판이 시작됨. spots: 출발했을 만한 자리들(모르면 비워 둔다), fresh: 막 시작했음(처음 보이는 화면을 알아보거나 기억한다)
  async begin(id, map, spots = [], fresh = false) {
    if (this.cur?.id === id && this.cur.map === map) return; this.stop(); const c = (this.cur = { id, map, t0: this.now(), T: null, H: [], sent: 0, fixed: 0, known: 0, text: '', log: null, spots, first: fresh && this.views ? id : null, turn: 0, len: 0, looks: [], kept: [], base: null, seg: { lo: 0, hi: 0, len: 0, ok: false }, past: spots.length ? [] : null, pal: null }); let G; try { G = await this.grid(map); } catch { if (this.cur === c) this.cur = null; return; } if (this.cur !== c) return; if (G.top != null || G.under) spots = c.spots = spots.map((s) => ({ ...s, level: this.level(G, s) }));
    c.T = new Tracker(G, this.know, spots.length > 8 ? 2200 : 900); this.log(c, { 판: map, 시작: c.t0, 앎: c.T.know }); if (spots.length) c.T.begin(spots); for (const b of c.wait || []) this.look(b); c.wait = null; if (c.pend) this.fix(c.pend); this.emit('watch', true);
  }
  level(G, p) { const y = p.y; if (G.under) return G.under(p); if (G.top != null) return y > G.top ? 2 : 1; if (!G.indoor || y == null) return 1; let l = G.floors[0]?.[0] ?? 1; for (const [k, fy] of G.floors) if (y >= fy - 0.6) l = k; return l; }
  // 정확한 위치(스크린샷). 찍고 나서 읽기까지 그새 움직인 만큼은 옮겨 준다. 판이 시작하기 한참 앞에 찍은 것이면 시작한 자리로 배우지 않는다
  fix(p) {
    const c = this.cur; if (!c) return null; if (!c.T) { c.pend = p; return null; } const T = c.T, now = this.now(), old = c.H.find((q) => q.t >= (p.t ?? now)), nw = c.H.at(-1); let dx = 0, dz = 0, dy = 0; if (old && nw && now - (p.t ?? now) < 5000) { dx = nw.x - old.x; dz = nw.z - old.z; dy = nw.turn - old.turn; if (Math.hypot(dx, dz) > 20) dx = dz = 0; }
    const yaw = p.yaw == null ? null : p.yaw + dy, far = T.sinceFix, home = c.fixed || (p.t ?? now) < c.t0 - 5000 ? null : this.home(c, { ...p, yaw }), r = T.fix({ x: p.x + dx, z: p.z + dz, yaw, r: p.r, level: this.level(T.G, p) }), off = r.was && (c.fixed || c.known) ? Math.hypot(r.was.x - p.x - dx, r.was.z - p.z - dz) : null; c.fixed = p.t ?? now; c.y = p.y ?? null; c.H.length = 0; c.miss = off; const bad = off == null ? null : c.start ? off > Math.max(40, far * 0.15) && c.start : off <= 40 && c.bad; if (bad) { this.views.wrong(bad.e, bad.o, now); this.log(c, { 잘못알아봄: 1 }); } c.start = c.bad = c.past = c.next = null; if (home) { c.base = home; this.keep(c); this.emit('home', { x: home.x, y: home.y, z: home.z, yaw: home.yaw, q: 2 }); }
    this.log(c, { 정확: [r1(p.x), r1(p.z), r1(p.y ?? 0), p.yaw == null ? null : r1(p.yaw)], t: (p.t ?? now) - c.t0, 짐작: r.was && [r1(r.was.x), r1(r.was.z), r1(r.was.yaw), r1(r.was.r), +r.was.p.toFixed(2)], 어긋남: off == null ? null : r1(off), 간거리: r1(far) }); if (r.good) { this.know = { ...T.know }; this.emit('know', this.know); } this.emit('anchor'); this.emit('fixed', { off, far }); this.tell(c, true); return off;
  }
  // 한 토막만큼 옮기고, 벽이 뻗은 쪽이 보이면 보는 쪽을 바로잡는다
  step(T, q) { T.sight(q); if (q.W && T.G.walls) T.walls(q.W, T.G.walls, q.wide); }
  // 화면에서 온 숫자 한 토막
  see(r) {
    const c = this.cur; if (!c?.T) return; const T = c.T, q = { ...r, v: (r.v || 0) * EYE }; this.step(T, q); if (c.past && c.past.push(q) > PAST) c.past = c.next = null; const now = this.now(); c.turn += (r.dyaw || 0) + (r.fix || 0); if ((r.see || r.half) && r.dir != null) c.len += Math.min(6, r.fq > 0.12 && r.v > 0 ? q.v : (r.v || 1.5) * EYE * 1.3) * r.dt; if (c.first) this.live(c, r); if (!T.on) { this.line(c, r, null, now); return; }
    c.n = (c.n || 0) + 1; const e = c.n % 2 ? c.e : (c.e = T.get()); if (e) { c.H.push({ t: now, x: e.x, z: e.z, turn: T.turn }); if (c.H.length > 60) c.H.shift(); } this.line(c, r, c.n % 2 ? null : e, now); if (now - c.sent >= 90) this.tell(c);
  }
  tell(c, force) {
    const T = c.T, e = (c.e = T.get()); if (!e) return; const now = this.now(), r = Math.round((c.fixed ? 2 : 4) + 1.7 * e.r); c.sent = now;
    const lv = e.level ?? 1; if (c.lv == null || force || lv === c.lv) { c.lv = lv; c.ln = 0; } else if (++c.ln > 8) { c.lv = lv; c.ln = 0; } // 층은 1초 가까이 이어서 다를 때만 바꾼다. 계단 어귀에서 화면이 오락가락하지 않게
    const good = c.fixed || c.known ? e.p > 0.5 && r < 80 : e.p > 0.75 && r < 45 && T.sinceFix > 80;
    const E = { map: c.map, x: +e.x.toFixed(2), z: +e.z.toFixed(2), yaw: r1(e.yaw), r, p: +e.p.toFixed(2), level: c.lv, y: c.y, d: Math.round(T.sinceFix), t: now, from: c.fixed || c.known, seen: !c.fixed && !!c.known, pal: c.fixed ? undefined : c.pal?.name, good }, s = [E.x, E.z, E.yaw, r, c.lv, good, c.y].join(); if (!force && s === c.said && now - c.saidAt < 1000) return; c.said = s; c.saidAt = now; this.emit('est', E, force); // 서 있을 때는 같은 말을 되풀이하지 않는다
  }
  // 화면이 확 바뀌면 토막을 나눈다(시작하기 앞의 화면, 소지품 창). 고개를 돌리거나 걷는 대로 그림이 따라 움직인 토막만 풍경으로 치고 기억한다
  cut(c) { c.seg = { lo: c.turn, hi: c.turn, len: c.len, ok: false }; }
  live(c, r) { if (r.lost) return this.cut(c); const s = c.seg; s.lo = Math.min(s.lo, c.turn); s.hi = Math.max(s.hi, c.turn); if (!s.ok && (s.hi - s.lo > 3 || c.len - s.len > 0.6)) { s.ok = true; c.seg0 ||= s; if (c.base) this.keep(c); } }
  // 막 시작한 화면의 무늬. 본 적 있는 곳이면 거기서 시작한 것으로 본다. 두 번 이어서 같은 곳이라고 하거나 아주 닮았을 때만. 이미 스크린샷으로 자리를 찍었으면 바로 기억한다
  look(b) {
    const c = this.cur; if (!c?.first) return; const o = new Int8Array(b.buffer, b.byteOffset, b.length).slice(); if (!c.T) { if (c.wait?.push(b) === undefined) c.wait = [b]; return; } const q = c.prev, d = q ? c.turn - q.turn : 99; if (q?.seg === c.seg && Math.abs(d) < 15) { const k = like(q.o, o); if (k.c < 0.35 || Math.abs(k.yaw - d) > 5) this.cut(c); } c.prev = { turn: c.turn, o, seg: c.seg }; if (c.len < 1.2) { c.looks.push(c.prev); if (c.base) this.keep(c); } if (c.fixed || c.known || c.len > 4) return; const r = this.views.find(c.map, o); if (!r) return; this.log(c, { 닮음: [r1(r.x), r1(r.z), +r.c.toFixed(2), +r.gap.toFixed(2)] });
    if (!r.sure) { c.maybe = null; return; } if (r.c < 0.75 && !(c.maybe && Math.hypot(c.maybe.x - r.x, c.maybe.z - r.z) < 9)) { c.maybe = r; return; }
    c.known = this.now(); c.start = { ...r, o }; const n = c.spots.length; c.T.begin([{ x: r.x, z: r.z, yaw: r.yaw, level: r.l ?? 1, r: r.r ?? 0.7, dy: 4, p: 0.94 }, ...c.spots.map((s) => ({ ...s, yaw: s.yaw == null ? null : s.yaw + c.turn, p: 0.06 / n }))]); c.y = r.y ?? null; this.log(c, { 알아봄: [r1(r.x), r1(r.z), Math.round(wrap(r.yaw))] }); this.emit('start', { map: c.map, x: r.x, y: r.y ?? 0, z: r.z, yaw: r.yaw, c: r.c }); this.emit('home', { x: r.x, y: r.y ?? null, z: r.z, yaw: r.yaw - c.turn, q: 1 }); this.tell(c, true);
  }
  // 같이 들어온 친구가 시작한 자리 p { x, z, y, yaw, q: 2 스크린샷으로 앎 · 1 시작 화면으로 앎, name }. 한 조는 몇 m 안에 모인 다섯 자리에서 나란히 시작한다.
  // 그 자리들에서 지금까지 본 움직임을 처음부터 다시 밟아, 나는 찍지 않았어도 지금 어디쯤인지 안다
  near(p) {
    const c = this.cur; if (!c?.T || c.fixed || !c.past || p.q <= (!c.known ? 0 : c.pal ? c.pal.q : 1) || (c.next && p.q <= c.next.q)) return false; if (c.start && Math.hypot(c.start.x - p.x, c.start.z - p.z) < 40) return false; // 내가 알아본 자리와 맞으면 그대로 둔다
    const L = []; for (const s of c.spots) { const d = Math.hypot(s.x - p.x, s.z - p.z), yaw = s.yaw ?? p.yaw ?? null; if (d < CREW && yaw != null && (p.y == null || s.y == null || Math.abs(s.y - p.y) < 7)) L.push({ ...s, yaw, dy: s.yaw == null ? 14 : 5, r: 0.7, p: Math.exp((-d * d) / 288) * (d < 1 ? 0.3 : 1) }); } if (!L.length) return false; // 친구가 선 바로 그 자리는 아니다
    const T = (c.next = new Tracker(c.T.G, this.know, 900)); T.q = p.q; T.begin(L); const go = (i) => {
      if (this.cur !== c || c.next !== T) return; for (const end = Math.min(c.past.length, i + 100); i < end; i++) this.step(T, c.past[i]); if (i < c.past.length) return void setImmediate(go, i);
      c.T = T; c.next = null; c.known = this.now(); c.pal = { q: p.q, name: p.name || '친구' }; c.bad = c.start || null; c.start = null; c.y = null; c.H.length = 0; this.log(c, { 친구자리: [r1(p.x), r1(p.z), p.q, L.length], 되밟음: c.past.length }); if (p.q > 1) c.past = null; this.emit('start', { map: c.map, x: p.x, y: p.y ?? 0, z: p.z, pal: c.pal.name }); this.tell(c, true);
    }; go(0); return true;
  }
  // 처음 찍힌 정확한 위치에서 거슬러 올라가 시작한 자리를 안다. 거기까지 살아남은 짐작들이 거의 다 한 자리(8 m 안)에서 나왔거나, 아직 거의 움직이지 않았을 때만
  home(c, p) {
    if (!c.first || p.yaw == null) return null; const T = c.T, yaw = p.yaw - c.turn, level = this.level(T.G, p); if (c.len < 3) return { x: p.x, z: p.z, y: p.y, yaw, level, seg: c.seg }; if (!T.on || c.known) return null;
    const s = Math.max(4, T.sinceFix * 0.06), W = new Map(); let all = 0; for (let i = 0; i < T.n; i++) { const d2 = (T.x[i] - p.x) ** 2 + (T.z[i] - p.z) ** 2, dy = wrap(T.off[i] + T.turn * T.gain[i] - p.yaw), w = T.w[i] * Math.exp(-d2 / (2 * s * s) - (dy * dy) / 200); W.set(T.src[i], (W.get(T.src[i]) || 0) + w); all += w; }
    const q = c.spots[[...W].sort((a, b) => b[1] - a[1])[0][0]]; let m = 0; for (const [k, w] of W) if (q && Math.hypot(c.spots[k].x - q.x, c.spots[k].z - q.z) < 8) m += w; if (!(all > 1e-5) || m / all < 0.85 || q.yaw == null || Math.abs(wrap(q.yaw - yaw)) > 25) return null; return { x: q.x, z: q.z, y: q.y, yaw: q.yaw, r: 3, level: q.level ?? 1, seg: c.seg0 };
  }
  // 시작한 자리와 그때 본 화면을 기억한다. 고개를 돌려 가며 본 것까지 한 판에 세 장. 위치를 안 때와 같은 토막(거슬러 올라간 것이면 처음 토막)에서 본 풍경만
  keep(c) {
    const h = c.base; let n = 0; c.looks = c.looks.filter((q) => q.seg === h.seg); if (!h.seg?.ok) return; for (const q of c.looks.splice(0)) if (c.kept.length < 3 && c.kept.every((t) => Math.abs(wrap(t - q.turn)) > 15) && c.kept.push(q.turn) && this.views.learn({ m: c.map, x: r1(h.x), z: r1(h.z), y: h.y == null ? undefined : r1(h.y), r: h.r, l: h.level, yaw: r1(wrap(h.yaw + q.turn)), at: this.now(), o: q.o })) n++; if (n) { this.log(c, { 기억함: n }); this.emit('learned', n); }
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
  line(c, r, e, now) {
    if (r.W && (now - c.t0 < 60e3 || now - (c.wt || 0) > 10e3)) { c.wt = now; this.log(c, { 선: Buffer.from(Uint8Array.from(r.W, (v) => Math.min(255, Math.round(v / 8)))).toString('base64') }); } // 화면에 보인 선들이 뻗은 쪽의 표. 처음 1분과 그 뒤 10초마다
    if (r.zev || r.zoom !== c.zoom) { const z = r.zev, f = (x) => +x.toFixed(2); this.log(c, { 확대: [now - c.t0, r.zoom, ...(z ? [z.zk, z.dir, f(z.s), z.L.map(f), z.nul, r1(z.turn), f(z.C0), ...z.C.map((q) => [q[0], q[1], f(q[2]), r1(q[5])])] : [])] }); c.zoom = r.zoom; } // 시야각이 달라졌다고 본 때와, 따져 본 순간의 값들
    this.log(c, [now - c.t0, Math.round(r.dt * 1000), +(r.dyaw || 0).toFixed(2), r.sure ?? 1, r.lost ? 1 : r.idle ? 2 : 0, r.fix == null ? null : r1(r.fix), r.see || r.half ? r.dir : 'x', +(r.v || 0).toFixed(2), +(r.c || 0).toFixed(2), r.half ? -(r.n || 0) : r.n || 0, +(r.fq || 0).toFixed(2), Math.round(r.pitch || 0), r.W ? +(c.T.fit || 0).toFixed(2) : 0, ...(e ? [r1(e.x), r1(e.z), Math.round(e.yaw), r1(e.r), +e.p.toFixed(2)] : [])]);
  }
}
module.exports = { Follow, EYE };
