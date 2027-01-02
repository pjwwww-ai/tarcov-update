'use strict';
// 모니터 받기: 윈도우의 '화면 복제'(Desktop Duplication). 방송·녹화 프로그램들이 쓰는 방식이고, 게임 프로그램에는 손대지 않으며 화면에 아무 표시도 생기지 않는다.
// 줄이는 일은 그래픽 카드 안에서 끝내고 작아진 그림만 꺼낸다. 받은 장을 다음에 볼 때까지 쥐고 있어서, 그사이 게임이 그린 장들은 윈도우가 따로 베끼지 않는다.
const NONE = 0x887a0027, BUSY = 0x887a000a, BGRA = 87; // 새 그림 없음, 아직 꺼내는 중, 색 배열
const guid = (a, b, c, ...d) => { const g = Buffer.alloc(16); g.writeUInt32LE(a, 0); g.writeUInt16LE(b, 4); g.writeUInt16LE(c, 6); d.forEach((v, i) => (g[8 + i] = v)); return g; };
const FACTORY1 = guid(0x770aae78, 0xf26f, 0x4dba, 0xa8, 0x29, 0x25, 0x3c, 0x83, 0xd1, 0xb3, 0x87), OUTPUT1 = guid(0x00cddea8, 0x939b, 0x4b83, 0xa3, 0x40, 0xa6, 0x85, 0x22, 0x66, 0x66, 0xcc), TEXTURE = guid(0x6f15aaf2, 0xd208, 0x4e89, 0x9a, 0xb4, 0x48, 0x95, 0x35, 0xd3, 0x4f, 0x9c);
const u32 = (...L) => { const b = Buffer.alloc(L.length * 4); L.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4)); return b; }, cell = () => Buffer.alloc(8), at = (b) => b.readBigUInt64LE(0);
const need = (hr, what) => { if (hr >= 0) return hr; const e = new Error(`${what} 0x${(hr >>> 0).toString(16)}`); e.code = hr >>> 0; throw e; };

// 윈도우 그래픽 물건(COM)의 몇 번째 함수를 부를 수 있게 한다
function com(koffi) {
  const P = 'void *', types = new Map(), made = new Map(), type = (s) => { let t = types.get(s); if (!t) types.set(s, (t = koffi.proto(`navi_${types.size}`, 'int32', ['p', ...s].map((c) => (c === 'p' ? P : 'uint32'))))); return t; };
  const fn = (o, i, s) => { const a = koffi.decode(koffi.decode(o, P), i * 8, P), k = `${a}${s}`; let f = made.get(k); if (!f) made.set(k, (f = koffi.decode(a, type(s)))); return (...x) => f(o, ...x); };
  return { fn, free: (o) => { if (o) fn(o, 2, '')(); }, as: (o, id, what) => { const q = cell(); need(fn(o, 0, 'pp')(id, q), what); return at(q); } };
}

class Dup {
  constructor(koffi) {
    const P = 'void *', dxgi = koffi.load('dxgi.dll'), d3d = koffi.load('d3d11.dll'), nt = koffi.load('ntdll.dll'), k = koffi.load('kernel32.dll'); this.C = com(koffi);
    this.factory = dxgi.func('CreateDXGIFactory1', 'int32', [P, P]); this.device = d3d.func('D3D11CreateDevice', 'int32', [P, 'uint32', P, 'uint32', P, 'uint32', 'uint32', P, P, P]); this.copy = nt.func('memcpy', P, [P, P, 'size_t']);
    const f = cell(); k.func('QueryPerformanceFrequency', 'int32', [P])(f); this.hz = Number(f.readBigInt64LE(0)) / 1000; this.info = Buffer.alloc(48); this.res = cell(); this.map = Buffer.alloc(16); this.kept = [];
  }
  // (x, y) 가 들어 있는 모니터를 연다. 그 모니터를 맡은 그래픽 카드로 연다
  open(x, y) {
    this.close(); const { fn, free, as } = this.C, own = (o) => (this.kept.push(o), o), q = cell(); need(this.factory(FACTORY1, q), '화면 목록'); const F = own(at(q)); let card = null, out = null, first = null; this.seen = [];
    for (let i = 0; !out && fn(F, 12, 'up')(i, q) >= 0; i++) { const A = own(at(q)); for (let j = 0; fn(A, 7, 'up')(j, q) >= 0; j++) { const O = own(at(q)), d = Buffer.alloc(96); if (fn(O, 7, 'p')(d) < 0 || !d.readInt32LE(80)) continue; const b = { x: d.readInt32LE(64), y: d.readInt32LE(68) }; b.w = d.readInt32LE(72) - b.x; b.h = d.readInt32LE(76) - b.y; b.turn = d.readInt32LE(84); this.seen.push({ ...b, card: i }); first ||= [A, O, b]; if (x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) { card = A; out = O; this.b = b; break; } } }
    if (!out && first) [card, out, this.b] = first; if (!out) throw new Error('켜진 모니터를 찾지 못함'); if (this.b.turn > 1) throw new Error('세로로 돌린 모니터'); const D = cell(), X = cell(), lv = Buffer.alloc(4); need(this.device(card, 0, null, 0x20, null, 0, 7, D, lv, X), '그래픽 장치'); const dev = (this.dev = own(at(D))), ctx = own(at(X)); this.level = lv.readUInt32LE(0).toString(16);
    const o1 = own(as(out, OUTPUT1, '모니터')); need(fn(o1, 22, 'pp')(dev, q), '화면 복제'); const dup = own(at(q)), ds = Buffer.alloc(36); fn(dup, 7, 'p')(ds); this.memory = !!ds.readInt32LE(32); this.size = [ds.readUInt32LE(0), ds.readUInt32LE(4)]; this.rate = ds.readUInt32LE(8) / (ds.readUInt32LE(12) || 1); this.frames = 0; // 모니터가 1초에 바꾸는 횟수, 지금까지 화면에 나온 장수(보지 않고 지나간 장까지 윈도우가 센다)
    this.G = { take: fn(dup, 8, 'upp'), let: fn(dup, 14, ''), tex: fn(dev, 5, 'ppp'), view: fn(dev, 7, 'ppp'), map: fn(ctx, 14, 'puuup'), unmap: fn(ctx, 15, 'pu'), cut: fn(ctx, 46, 'puuuupup'), mips: fn(ctx, 54, 'p'), flush: fn(ctx, 111, '') }; return this.b;
  }
  // 새 장이 있으면 게임이 그것을 내보낸 때(ms), 없으면 null. ms 만큼까지 기다린다
  next(ms) {
    const { fn, free, as } = this.C; this.drop(); const hr = this.G.take(ms, this.info, this.res); if (hr >>> 0 === NONE) return null; need(hr, '새 그림'); this.held = true; this.frames += this.info.readUInt32LE(16); const r = at(this.res), t = this.info.readBigInt64LE(0); if (t && r) this.now = as(r, TEXTURE, '그림'); free(r); if (!this.now) { this.drop(); return null; } return Number(t) / this.hz; // 마우스만 움직였을 때는 t 가 0
  }
  drop() { if (this.now) { this.C.free(this.now); this.now = null; } if (this.held) { this.held = false; this.G.let(); } }
  tex(w, h, levels, usage, bind, cpu, misc) { const q = cell(); need(this.G.tex(u32(w, h, levels, 1, BGRA, 1, 0, usage, bind, cpu, misc), null, q), '그림 자리'); return at(q); }
  // 꺼낼 자리. g: 모니터 왼쪽 위에서 잰 자리, half: 가로세로를 반으로 줄이는 횟수, n: 꺼내기를 몇 장까지 겹쳐 둘지
  slot(g, half = 0, n = 1) { const s = { w: Math.max(1, g.w >> half), h: Math.max(1, g.h >> half), half, box: u32(g.x, g.y, 0, g.x + g.w, g.y + g.h, 1) }; try { s.outs = []; for (let i = 0; i < n; i++) s.outs.push(this.tex(s.w, s.h, 1, 3, 0, 0x20000, 0)); s.work = this.tex(g.w, g.h, half + 1, 0, half ? 0x28 : 0, 0, half ? 1 : 0); if (half) { const q = cell(); need(this.G.view(s.work, null, q), '보기'); s.view = at(q); } } catch (e) { this.toss(s); throw e; } return s; }
  toss(s) { for (const k of ['view', 'work']) if (s?.[k]) { this.C.free(s[k]); s[k] = null; } for (const o of s?.outs?.splice(0) || []) this.C.free(o); }
  // 지금 쥔 장에서 그 자리를 그래픽 카드 안에 베껴 둔다. 화면이 멈춰 있으면 새 장이 오지 않으므로 나중에 볼 것도 이렇게 해 둔다
  keep(s) { this.G.cut(s.work, 0, 0, 0, 0, this.now, 0, s.box); }
  // 베껴 둔 것을 줄여 꺼내기 시작한다. 그래픽 카드가 할 일만 적어 두고 바로 돌아온다
  pull(s, o = s.outs[0]) { const G = this.G; if (s.half) G.mips(s.view); G.cut(o, 0, 0, 0, 0, s.work, s.half, null); G.flush(); }
  // 다 됐으면 { data, step } (한 점에 네 칸: 파랑, 초록, 빨강), 아직이면 null
  read(s, o = s.outs[0]) {
    const G = this.G, hr = G.map(o, 0, 1, 0x100000, this.map); if (hr >>> 0 === BUSY) return null; need(hr, '꺼내기'); const step = this.map.readUInt32LE(8), n = step * (s.h - 1) + s.w * 4; if (!s.data || s.data.length < n) s.data = Buffer.alloc(n); this.copy(s.data, at(this.map), n); G.unmap(o, 0); return { data: s.data, step };
  }
  close() { if (this.G) try { this.drop(); } catch {} for (const o of this.kept.reverse()) try { this.C.free(o); } catch {} this.kept = []; this.G = null; this.now = null; this.held = false; }
}

// 꺼낸 그림(w × h)을 W × H 흑백으로 한 번 더 줄인다. 칸이 덮는 넓이만큼 섞는다
class Shrink {
  constructor(w, h, W, H) { const part = (n, N) => { const k = n / N, a = new Uint16Array(N), m = new Uint8Array(N), f = []; for (let i = 0; i < N; i++) { const s = i * k, e = Math.min(n, s + k), p = Math.floor(s); a[i] = p; const L = []; for (let j = p; j < Math.min(n, Math.ceil(e - 1e-9)); j++) L.push((Math.min(e, j + 1) - Math.max(s, j)) / k); m[i] = L.length; f.push(L); } const M = Math.max(...m), F = new Float32Array(N * M); f.forEach((L, i) => L.forEach((v, j) => (F[i * M + j] = v))); return { a, m, F, M }; }; Object.assign(this, { w, h, W, H, X: part(w, W), Y: part(h, H), line: new Float32Array(w), row: new Float32Array(W), sum: new Float32Array(W), out: new Uint8Array(W * H) }); }
  run(d, step) {
    const { w, W, H, X, Y, line, row, sum, out } = this; let had = -1; const get = (y) => { if (had === y) return; had = y; let p = y * step; for (let x = 0; x < w; x++, p += 4) line[x] = d[p] * 25 + d[p + 1] * 129 + d[p + 2] * 66; if (W === w) { row.set(line); return; } for (let i = 0, q = 0; i < W; i++, q += X.M) { let s = 0; const a = X.a[i]; for (let j = 0; j < X.m[i]; j++) s += line[a + j] * X.F[q + j]; row[i] = s; } };
    for (let i = 0; i < H; i++) { sum.fill(0); for (let j = 0; j < Y.m[i]; j++) { get(Y.a[i] + j); const f = Y.F[i * Y.M + j]; for (let x = 0; x < W; x++) sum[x] += row[x] * f; } const o = i * W; for (let x = 0; x < W; x++) out[o + x] = 16.5 + sum[x] / 256; } return out;
  }
}
module.exports = { Dup, Shrink, com };
