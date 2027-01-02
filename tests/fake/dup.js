'use strict';
// 가짜 모니터: 윈도우가 아닌 컴퓨터에서 '화면을 보는 보조 프로세스'를 시험할 때 쓴다. NAVI_FAKE 에 적힌 대로 도는 무늬 벽이나 찍어 둔 영상(흑백 320x180)을 보여 준다.
const fs = require('fs'); const { Shrink } = require('../../app/main/dxgi.js'); const cfg = JSON.parse(process.env.NAVI_FAKE || '{}'), W = 320, H = 180, D = Math.PI / 180;
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, TW = 1440, TH = 400; let tex = null, fd = 0, lost = false;
function wall() { tex = new Float32Array(TW * TH).fill(110); for (const [g, a] of [[90, 60], [36, 45], [12, 30], [5, 18]]) { const w = Math.ceil(TW / g), h = Math.ceil(TH / g) + 2, N = Float32Array.from({ length: w * h }, () => (rnd() - 0.5) * 2 * a); for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const u = x / g, v = y / g, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, q = (p, r) => N[r * w + (p % w)]; tex[y * TW + x] += (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t; } } }
class Dup {
  constructor() { this.t0 = performance.now(); this.at = null; if (cfg.film) fd = fs.openSync(cfg.film); else wall(); }
  open() { this.level = '가짜'; this.seen = [{ card: 0 }]; this.first = true; return (this.b = { x: 0, y: 0, w: 1280, h: 720 }); }
  now() { if (!cfg.film) { const s = (performance.now() - this.t0) / 1000; return cfg.cut ? (s < cfg.cut ? s : 99) : cfg.still ? 0 : s; } let a; try { a = fs.readFileSync(cfg.go, 'utf8').split(' ').map(Number); } catch { return cfg.from || 0; } return Math.min(cfg.to ?? 1e9, a[0] + Math.max(0, Math.floor((Date.now() - a[1]) / 50))); } // cut: 그때 딱 한 번 깜깜한 화면에서 풍경으로 바뀌고 멈춰 있음
  next() { if (cfg.lose && !lost && performance.now() - this.t0 > cfg.lose) { lost = true; const e = new Error('새 그림 0x887a0026'); e.code = 0x887a0026; throw e; } const i = this.now(); if (i === this.at && !this.first) return null; this.first = false; this.at = i; return performance.now(); }
  slot(g, half = 0, n = 1) { return { g, half, w: g.w >> half, h: g.h >> half, outs: Array.from({ length: n }, () => ({})) }; } toss() {} close() {} keep(s) { s.kept = this.at; } pull(s, o = s.outs[0]) { o.at = s.kept; o.t = performance.now(); }
  // late: 그래픽 카드가 바빠 꺼내기까지 걸리는 시간(ms)
  read(s, o = s.outs[0]) {
    if (performance.now() - o.t < (cfg.late || 0)) return null;
    const d = Buffer.alloc(s.w * s.h * 4, 0), put = (x, y, v) => { const p = (y * s.w + x) * 4; d[p] = d[p + 1] = d[p + 2] = v; }; let Y = null; if (cfg.film) { Y = Buffer.alloc(W * H); fs.readSync(fd, Y, 0, W * H, o.at * W * H); }
    if (cfg.cut && o.at < 99) return { data: d, step: s.w * 4 };
    const f = 360 / Math.tan(27 * D), yaw = (cfg.turn || 0) * o.at, k = 1 << s.half; for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const X = s.g.x + (x + 0.5) * k, V = s.g.y + (y + 0.5) * k; if (Y) { put(x, y, Y[Math.min(H - 1, Math.floor(V / 4)) * W + Math.min(W - 1, Math.floor(X / 4))]); continue; } const a = Math.atan((X - 640) / f), t = Math.atan(((V - 360) / f) * Math.cos(a)) / D, u = Math.floor(((((yaw + a / D) % 360) + 360) % 360) * 4), v = Math.max(0, Math.min(TH - 1, Math.floor(200 + t * 4))); put(x, y, Math.max(0, Math.min(255, tex[v * TW + u]))); }
    if (cfg.lines && !s.half) for (let n = 0; n < 4; n++) for (let y = 30 + n * 28; y < 42 + n * 28; y++) for (let x = 200; x < 540; x++) put(x, y, (x >> 2) % 2 ? 230 : 20); return { data: d, step: s.w * 4 };
  }
}
module.exports = { Dup, Shrink };
