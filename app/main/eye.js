'use strict';
// 게임 화면을 작게 줄인 흑백 그림 두 장을 견주어 그사이 얼마나 돌았고 어느 쪽으로 움직였는지 잰다. 그림은 그 자리에서 버리고 숫자만 남긴다.
// 1) 원기둥에 펴서 크게 돈 만큼을 어림하고 2) 눈에 띄는 점 백여 개가 어디로 갔는지 찾은 뒤 3) 돈 것과 움직인 것을 갈라낸다 (가까운 벽 때문에 도는 것으로 잘못 보지 않게).
// 4) 곧은 선들로 고개를 든 각도와 벽이 뻗은 쪽을 알아내고 5) 땅 무늬를 겹쳐 걸은 빠르기를 잰다. 점으로 풀지 못한 때에는 땅 무늬로 돈 각도까지 찾는다.
const { Lines, thin } = require('./lines'), { Floor } = require('./floor'), { zoom, tilt } = require('./zoom');
const D = Math.PI / 180, SPAN = 38, CON = 9; // 한 장에 많아야 50도, 보통 그림의 또렷한 정도
const RING = []; for (let y = -7; y <= 7; y++) for (let x = -10; x <= 10; x++) RING.push([x, y]); RING.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2); RING.splice(0, RING.length, ...RING.flat()); // 점을 찾아볼 자리들(가까운 곳부터)
const RUSH = 5; // 0.05초에 이만큼(도) 넘게 돌면 다음 장을 서둘러 본다
const DIR = 180, FQ = 0.15, side = (a) => (a > 180 ? a - 360 : a <= -180 ? a + 360 : a); // 벽이 뻗은 쪽의 칸(1도), 땅 무늬가 겹쳤다고 볼 정도
class Eye {
  constructor({ w = 320, h = 180, fov = 54, mask = [] } = {}) {
    this.w = w; this.h = h; this.CW = 64; this.CH = 24; this.t0 = 0.4; this.hw = w >> 1; this.hh = h >> 1; this.m1 = new Uint8Array(this.hw * this.hh); this.G = 1; this.m2 = new Uint8Array(this.hw * this.hh);
    this.fovs = [fov, ...(fov - 15 > 37 ? [fov - 15] : []), 35]; this.kap = this.fovs.map((a) => (Math.tan((a / 2) * D) / Math.tan((fov / 2) * D)) ** 2); this.sets = []; this.mask = mask; this.setMask(mask); this.reset();
  }
  // 조준하면 화면이 확대된다(시야각이 좁아진다). 시야각마다 자리표를 따로 만들어 두고 바꿔 끼운다
  lens(k) {
    let s = this.sets[k]; if (!s) { const { w, h, hw, hh, CW, CH, t0 } = this, N = CW * CH, fov = this.fovs[k], f = h / 2 / Math.tan((fov / 2) * D), half = Math.atan((w / 2 - 2) / f), d = (2 * half) / CW, cell = new Int16Array(hw * hh); for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { const a = Math.atan((2 * x + 0.5 - w / 2) / f), t = (-(2 * y + 0.5 - h / 2) * Math.cos(a)) / f, u = Math.floor((a + half) / d), v = Math.floor((t0 - t) / d); cell[y * hw + x] = u < 0 || v < 0 || u >= CW || v >= CH ? -1 : v * CW + u; }
      s = this.sets[k] = { f, half, d, cell, lut: new Int32Array(N), V: [], M: new Float32Array(N), M0: new Float32Array(N), fast: new Float32Array(N), V2: [], LN: new Lines(w, h, fov), FL: new Floor(hw, hh, fov) }; for (let v = 0; v < CH; v++) for (let u = 0; u < CW; u++) { const a = (u + 0.5) * d - half, t = t0 - (v + 0.5) * d, x = (w / 2 + f * Math.tan(a)) / 4, y = (h / 2 - (f * t) / Math.cos(a)) / 4, q = v * CW + u, W = w >> 2, H = h >> 2, ix = Math.max(0, Math.min(W - 1, Math.floor(x))), iy = Math.max(0, Math.min(H - 1, Math.floor(y))); s.lut[q] = iy * W + ix; s.M[q] = s.M0[q] = this.cov((x * 4) / w, (y * 4) / h) ? 0 : 1; } }
    Object.assign(this, s); this.zk = k;
  }
  // 가리는 것들(작은 창, 총, 계기). 화면 비율 [x0, y0, x1, y1]
  setMask(L) {
    const cov = (this.cov = (X, Y) => L.some((m) => X > m[0] && X < m[2] && Y > m[1] && Y < m[3])), { hw, hh } = this; this.sets = []; for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) this.m1[y * hw + x] = cov((x + 0.5) / hw, (y + 0.5) / hh) ? 0 : 1;
    const w4 = this.w >> 2, h4 = this.h >> 2; this.my = new Uint8Array(w4 * h4); for (let y = 0; y < h4; y++) for (let x = 0; x < w4; x++) this.my[y * w4 + x] = cov((x + 0.5) / w4, (y + 0.5) / h4) ? 0 : 1;
    this.lens(0);
  }
  // 고개 각도 i(3도 칸)에 맞추어 편 원기둥의 자리표. 고개를 숙이거나 든 채로 돌면 화면은 비스듬히 휘어 움직이므로, 곧게 선 원기둥에 펴야 옆으로만 밀린다. top: 맨 윗줄의 높이(칸)
  view(i, f = this.f, V = this.V) {
    if (V[i + 20]) return V[i + 20]; const { CW, CH, w, h, hw, hh, d } = this, N = CW * CH, at = new Int16Array(N).fill(-1), cell = new Int16Array(N).fill(-1), p = i * 3 * D, c = Math.cos(p), s = Math.sin(p), top = Math.round(Math.tan(Math.min(p * 0.6 + Math.atan(this.t0), p + 26 * D)) / d);
    for (let v = 0; v < CH; v++) for (let u = 0; u < CW; u++) { const a = (u + 0.5) * d - this.half, t = (top - v - 0.5) * d, n = Math.cos(a), Z = t * s + n * c, x = w / 2 + (f * Math.sin(a)) / Z, y = h / 2 + (f * (n * s - t * c)) / Z; if (Z < 0.2 || x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue; at[v * CW + u] = (y >> 2) * (w >> 2) + (x >> 2); cell[v * CW + u] = this.cell[(y >> 1) * hw + (x >> 1)]; }
    return (V[i + 20] = { at, cell, top });
  }
  // 원기둥에 펴고 둘레보다 밝고 어두운 무늬만 남긴다
  wrap(F, i, f, V) {
    const { CW, CH, G, M } = this, { at, cell, top } = this.view(i, f, V), N = CW * CH, W = CW + 1, S = new Float64Array(W * (CH + 1)), C = new Int32Array(W * (CH + 1)), O = new Float32Array(N), m = new Uint8Array(N), c = F.c, my = this.my, R = f ? {} : F; let e = 0, all = 0;
    for (let v = 0; v < CH; v++) { let s = 0, n = 0; for (let u = 0; u < CW; u++) { const k = v * CW + u, q = at[k]; if (q >= 0 && (cell[k] < 0 ? my[q] : M[cell[k]])) { m[k] = 1; s += O[k] = c[q]; n++; } S[(v + 1) * W + u + 1] = S[v * W + u + 1] + s; C[(v + 1) * W + u + 1] = C[v * W + u + 1] + n; } }
    for (let v = 0; v < CH; v++) { const y0 = Math.max(0, v - 3) * W, y1 = Math.min(CH, v + 4) * W; let s = 0, n = 0; for (let u = 0; u < CW; u++) { const k = v * CW + u; if (!m[k]) continue; const x0 = Math.max(0, u - 3), x1 = Math.min(CW, u + 4); O[k] -= (S[y1 + x1] - S[y0 + x1] - S[y1 + x0] + S[y0 + x0]) / (C[y1 + x1] - C[y0 + x1] - C[y1 + x0] + C[y0 + x0]); e += Math.abs(O[k]); all++; s += O[k]; n++; } s /= n || 1; for (let u = 0; u < CW; u++) if (m[v * CW + u]) O[v * CW + u] -= s; } // 지평선처럼 옆으로 똑같은 것은 뺀다. 어느 쪽으로 돌아도 맞아 보이기 때문이다
    const con = e / (all || 1); e = con + 0.5 * G; for (let k = 0; k < N; k++) O[k] = Math.max(-3, Math.min(3, O[k] / e)); R.O = O; R.m = m; R.top = top; R.i = i; R.e = e; R.con = con; return R;
  }
  reset() { this.lens(0); this.zh = []; this.zr = []; this.rn = this.zev = null; this.cut = 0; this.rush = 0; this.looks = 0; this.ti = -1; this.pv = 9; this.zn = [0.01, 0.16]; this.roll = this.upn = this.noup = this.slope = this.lv = this.go = 0; this.fast.fill(0); this.M.set(this.M0); this.P = null; this.A = null; this.Y = 0; this.keys = []; this.n = 0; this.gone = 0; this.lost = 0; this.g = [0, 0]; this.pitch = -3; this.mem = new Array(8).fill(0.4); }
  // 마우스를 확 채면 0.05초에 40도 넘게 돈다. 두 장이 겹치는 곳이 거의 없으면 얼마나 돌았는지 알 수 없으므로, 빨리 도는 동안과 놓친 직후에는 다음 장을 서둘러 보아야 한다
  get hurry() { return this.t1 < this.rush; }
  anchor() { this.lost = 0; this.keys = []; this.cut = this.n; for (const h of this.zh) h.raw = h.val = 0; } // 정확한 위치를 알게 되면 되찾을 것도, 그 앞의 각도를 고칠 것도 없다
  // 둘레는 다 움직이는데 혼자 그대로인 칸은 화면에 붙박인 글자나 그림이다. 견줄 때 뺀다
  stuck(P, F) {
    const { M, M0, fast } = this, N = M.length; let mv = 0, all = 0; for (let k = 0; k < N; k++) if (M0[k]) { all++; if (Math.abs(F.A[k] - P.A[k]) > 1.5) mv++; } if (mv < all * 0.4) return;
    for (let k = 0; k < N; k++) { const d = Math.abs(F.A[k] - P.A[k]); fast[k] = d < 0.7 ? Math.min(1, fast[k] + 0.12) : d > 2 ? fast[k] * 0.4 : fast[k]; M[k] = M0[k] && fast[k] < 0.55 ? 1 : 0; }
  }
  // 여러 크기의 그림과 원기둥 그림
  prep(Y, st) {
    const { w, h, hw, hh, G } = this, a = new Float32Array(w * h); if (st === w) for (let k = 0; k < a.length; k++) a[k] = Y[k] * G; else for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = Y[y * st + x] * G;
    const b = half(a, w, h), c = half(b, hw, hh), { CW, CH, lut } = this, A = new Float32Array(CW * CH); for (let k = 0; k < A.length; k++) A[k] = c[lut[k]];
    const W = hw + 1, I = new Float64Array(W * (hh + 1)); for (let y = 0; y < hh; y++) { let s = 0; for (let x = 0; x < hw; x++) { s += b[y * hw + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + s; } } return this.wrap({ a, b, c, I, A }, this.ti);
  }
  // 밤이나 안개처럼 흐릿하면 또렷하게 키워서 본다. 키우는 정도는 가끔만 바꾸고, 바꿀 때는 들고 있는 그림도 같이 바꾼다
  light(F) {
    const G = Math.max(1, Math.min(8, (CON * this.G) / Math.max(0.05, F.con))); if (G < this.G * 1.3 && G > this.G * 0.75) return; const q = G / this.G; this.G = G; for (const f of new Set([F, this.P, this.Q])) if (f) { for (const m of [f.a, f.b, f.c, f.I, f.A]) for (let k = 0; k < m.length; k++) m[k] *= q; f.con *= q; }
  }
  // 크게 돈 만큼 어림 (도: 오른쪽 +, 위 +). 먼저 짐작한 둘레만 보고, 또렷하지 않으면 끝까지 본다
  coarse(A, B, g = this.g) {
    const dg = this.d / D, px = Math.round(-g[0] / dg), py = Math.round(g[1] / dg), r = Math.abs(px) < 20 ? this.shift(A, B, g, Math.max(-SPAN, px - 7), Math.min(SPAN, px + 7), Math.max(-4, py - 2), Math.min(4, py + 2)) : null; return r && r.c > 0.78 && r.in ? r : this.shift(A, B, g, -SPAN, SPAN, -4, 4, true);
  }
  // q: 얼마나 믿을 만한가. 또렷하면 1, 흐릿해도 둘째 봉우리보다 뚜렷이 높으면 0.9, 아니면 0
  shift(A, B, g, X0, X1, Y0, Y1, all) {
    const { CW, CH } = this, dg = this.d / D, W = X1 - X0 + 1, MA = A.m, MB = B.m, oy = B.top - A.top; let best = -9, bx = 0, vy = 0; const S = this.S9 || (this.S9 = new Float32Array((2 * SPAN + 1) * 9)), P = A.O, Q = B.O;
    const sum = (dx, dy, by) => { const x0 = Math.max(0, -dx), x1 = Math.min(CW, CW - dx), y0 = Math.max(0, -dy - oy), y1 = Math.min(CH, CH - dy - oy), k = (dy + oy) * CW + dx; let ab = 0, aa = 0, bb = 0, n = 0; for (let y = y0; y < y1; y += by) for (let p = y * CW + x0, e = p + x1 - x0; p < e; p++) if (MA[p] !== 0 && MB[p + k] !== 0) { const a = P[p], b = Q[p + k]; ab += a * b; aa += a * a; bb += b * b; n++; } const c = n * by < 160 ? -1 : ab / Math.sqrt(aa * bb + 1e-6) - 0.004 * Math.abs(dx + g[0] / dg) - 0.012 * Math.abs(dy - g[1] / dg); S[(dy - Y0) * W + dx - X0] = c; if (c > best) { best = c; bx = dx; vy = dy; } };
    for (let dy = Y0; dy <= Y1; dy++) for (let dx = X0; dx <= X1; dx++) sum(dx, dy, 2); const cx = bx, cy = vy; best = -9; for (let dy = Math.max(Y0, cy - 1); dy <= Math.min(Y1, cy + 1); dy++) for (let dx = Math.max(X0, cx - 1); dx <= Math.min(X1, cx + 1); dx++) sum(dx, dy, 1); // 한 줄 걸러 훑은 뒤 가장 맞는 자리 둘레만 빠짐없이
    const tops = () => { const T = []; for (let y = 0; y <= Y1 - Y0; y++) for (let x = 0; x < W; x++) if (S[y * W + x] > best - 0.25) T.push([S[y * W + x], x + X0, y + Y0]); T.sort((a, b) => b[0] - a[0]); const O = []; for (const [, x, y] of T) if (O.length < 3 && Math.abs(x) > 2 && O.every((o) => Math.abs(o[0] - x) > 3)) O.push([x, y]); return O.map(([x, y]) => [-x * dg, y * dg]); };
    const peak = () => { let s = -9; for (let y = 0; y <= Y1 - Y0; y++) for (let x = 0; x < W; x++) if (Math.abs(x + X0 - bx) > 4) s = Math.max(s, S[y * W + x]); const gap = best - s; const q = best > 0.62 && gap > 0.06 ? 1 : gap > 0.14 && best > 0.3 ? 0.9 : gap > 0.08 && best > 0.25 ? 0.75 : 0; return { gap, q, tops: q ? null : tops() }; };
    const at = (x, y) => (x < X0 || x > X1 || y < Y0 || y > Y1 ? best - 0.2 : S[(y - Y0) * W + x - X0]), sub = (l, r) => { const q = l - 2 * best + r; return q < -1e-6 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / q)) : 0; }; return { yaw: -(bx + sub(at(bx - 1, vy), at(bx + 1, vy))) * dg, pitch: (vy + sub(at(bx, vy - 1), at(bx, vy + 1))) * dg, c: best, in: bx > X0 && bx < X1, ...(all ? peak() : { gap: 1, q: 1 }) };
  }
  // 눈에 띄는 점 고르기: 칸마다 하나
  corners(F) {
    const { hw, hh, m2 } = this, b = F.b, C = 9, out = []; for (let cy = 5; cy + C < hh - 4; cy += C) for (let cx = 5; cx + C < hw - 4; cx += C) { let bq = 0, bx = 0, by = 0; for (let y = cy; y < cy + C; y += 2) for (let x = cx; x < cx + C; x += 2) { if (!m2[y * hw + x]) continue; let xx = 0, yy = 0, xy = 0; for (let j = -2; j <= 2; j++) { let p = (y + j) * hw + x - 2; for (let i = -2; i <= 2; i++, p++) { const gx = b[p + 1] - b[p - 1], gy = b[p + hw] - b[p - hw]; xx += gx * gx; yy += gy * gy; xy += gx * gy; } } const q = (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy); if (q > bq) { bq = q; bx = x; by = y; } } if (bq > 90) out.push([bx, by, bq]); } return out;
  }
  // 점이 어디로 갔나: 반 크기에서 찾고 제 크기에서 다듬는다
  track(A, B, px, py, qx, qy) {
    const { w, h, hw, hh, m1 } = this, a1 = A.b, b1 = B.b, R = 3; let best = 1e9, second = 1e9, bx = 0, by = 0; const x0 = Math.round(qx / 2 - 0.25), y0 = Math.round(qy / 2 - 0.25); let ma = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) ma += a1[(py + j) * hw + px + i]; ma /= 49; const S = this.S || (this.S = new Float32Array(21 * 15)), I = B.I, W = hw + 1; S.fill(1e9);
    for (let k = 0; k < RING.length; k += 2) { const dx = RING[k], dy = RING[k + 1], x = x0 + dx, y = y0 + dy; if (x < R || y < R || x >= hw - R || y >= hh - R || !m1[y * hw + x]) continue; const u = (y - R) * W + x - R, v = u + 7 * W, mb = (I[v + 7] - I[u + 7] - I[v] + I[u]) / 49 - ma, stop = best * 1.23; let s = 0; for (let j = -R; j <= R && s < stop; j++) { let p = (py + j) * hw + px - R, q = (y + j) * hw + x - R; for (let i = -R; i <= R; i++, p++, q++) s += Math.abs(b1[q] - mb - a1[p]); } S[(dy + 7) * 21 + dx + 10] = s; if (s < best) { best = s; bx = dx; by = dy; } } // 가운데에서 바깥으로. 이미 찾은 자리보다 훨씬 나쁘면 도중에 그만둔다
    if (best > 49 * 14) return null; for (let dy = -7; dy <= 7; dy++) for (let dx = -10; dx <= 10; dx++) if (Math.abs(dx - bx) > 2 || Math.abs(dy - by) > 2) second = Math.min(second, S[(dy + 7) * 21 + dx + 10]); if (best > second * 0.82) return null;
    // 제 크기에서 작은 어긋남까지 (루카스-카나데)
    const X = 2 * px, Y = 2 * py, a = A.a, b = B.a, r = 5; let tx = 2 * (x0 + bx), ty = 2 * (y0 + by), res = 0; if (X < r + 1 || Y < r + 1 || X >= w - r - 2 || Y >= h - r - 2) return null; let H00 = 0.1, H01 = 0, H11 = 0.1, am = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const p = (Y + j) * w + X + i, gx = (a[p + 1] - a[p - 1]) / 2, gy = (a[p + w] - a[p - w]) / 2; H00 += gx * gx; H01 += gx * gy; H11 += gy * gy; am += a[p]; } const n = (2 * r + 1) ** 2, det = H00 * H11 - H01 * H01; if (det < 1e-3) return null; am /= n;
    for (let it = 0; it < 6; it++) { const ix = Math.floor(tx), iy = Math.floor(ty), fx = tx - ix, fy = ty - iy; if (ix < r + 1 || iy < r + 1 || ix >= w - r - 2 || iy >= h - r - 2) return null; const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy; let bm = 0; for (let j = -r; j <= r; j++) { let q = (iy + j) * w + ix - r; for (let i = -r; i <= r; i++, q++) bm += b[q] * w0 + b[q + 1] * w1 + b[q + w] * w2 + b[q + w + 1] * w3; } bm = bm / n - am; let g0 = 0, g1 = 0; res = 0; for (let j = -r; j <= r; j++) { let q = (iy + j) * w + ix - r, p = (Y + j) * w + X - r; for (let i = -r; i <= r; i++, q++, p++) { const e = b[q] * w0 + b[q + 1] * w1 + b[q + w] * w2 + b[q + w + 1] * w3 - bm - a[p]; res += Math.abs(e); g0 += (e * (a[p + 1] - a[p - 1])) / 2; g1 += (e * (a[p + w] - a[p - w])) / 2; } } const dx = -(H11 * g0 - H01 * g1) / det, dy = -(H00 * g1 - H01 * g0) / det; if (Math.abs(dx) > 3 || Math.abs(dy) > 3) return null; tx += dx; ty += dy; if (Math.abs(dx) + Math.abs(dy) < 0.02) break; }
    return res / n > 13 ? null : [tx, ty, res / n];
  }
  /* 사람은 곧게 선 축으로 도는데, 고개를 숙이면 그 축이 화면에서는 기울어 보인다. 돌 때마다 축이 기운 만큼으로 고개 각도를 바로잡는다 (w1, w2: 화면의 세로 축과 앞뒤 축으로 돈 각도).
     걸을 때 고개가 갸우뚱거리면 앞뒤 축으로도 돌므로, 거의 돌지 않을 때 그 크기를 재어 두고(zn, 도²) 클수록 덜 따른다 */
  axis(w1, w2, go, bad) { const z = this.zn, i = go ? 1 : 0; if (Math.abs(w1) < 3 && bad < 0.2) z[i] += (Math.min(9, (w2 + w1 * Math.tan(this.pitch * D)) ** 2) - z[i]) * 0.06; const Y = Math.hypot(w1, w2); if (Y < 0.3) return; const s = Math.sign(w1), v = (2 * Math.max(z[i], go ? 0.05 : 0.002) + bad * bad) / (Y * D) ** 2 + 1, k = this.pv / (this.pv + v); this.pitch += (Math.atan2(-w2 * s, w1 * s) / D - this.pitch) * k; this.pv *= 1 - k; }
  // Q 의 점들이 F 에서 어디로 갔는지, g 만큼 돌았다고 보고 그 둘레에서 찾는다. 고개를 숙이거나 들었어도 몸은 곧게 선 축으로 돈다 (x 오른쪽, y 아래, z 앞)
  trace(Q, F, g, z = 0) {
    const { w, h, f } = this, f2 = f * Math.exp(z), L = [], cx = w / 2 - 0.5, cy = h / 2 - 0.5, cs = Math.cos(g.yaw * D), sn = Math.sin(g.yaw * D), p1 = this.pitch * D, p2 = p1 + g.pitch * D, c1 = Math.cos(p1), s1 = Math.sin(p1), c2 = Math.cos(p2), s2 = Math.sin(p2);
    const turn = (x, y) => { const v = y * c1 - s1, z = y * s1 + c1, X = x * cs - z * sn, Z = x * sn + z * cs, Z2 = Z * c2 - v * s2; return [X / Z2, (v * c2 + Z * s2) / Z2, Z2]; }, back = (x, y) => { const v = y * c2 - s2, Z = y * s2 + c2, X = x * cs + Z * sn, z = Z * cs - x * sn, Z1 = z * c1 - v * s1; return [X / Z1, (v * c1 + z * s1) / Z1]; };
    for (const [x, y] of (Q.K ||= this.corners(Q))) { const nx = (2 * x - cx) / f, ny = (2 * y - cy) / f, q = turn(nx, ny); if (q[2] < 0.2) continue; const X = q[0] * f2 + cx, Y = q[1] * f2 + cy; if (X < 6 || Y < 6 || X > w - 7 || Y > h - 7) continue; const t = this.track(Q, F, x, y, X, Y); if (!t) continue; const u = back((t[0] - cx) / f2, (t[1] - cy) / f2); L.push([nx, ny, u[0] - nx, u[1] - ny]); } return L;
  }
  solve(L, mem) { return L.length >= 10 ? solve(L, 0.35 / this.f, this.pitch * D, mem) : null; }
  // 가리는 것과 화면에 붙박인 것을 뺀 화소들
  cover() { const { m1, m2, cell, M } = this; for (let k = 0; k < m2.length; k++) m2[k] = m1[k] && (cell[k] < 0 || M[cell[k]]) ? 1 : 0; }
  /* 곧은 선들을 본다. up: 고개를 든 각도, gain: 그 값을 얼마나 따를지, W: 선들이 뻗은 쪽의 표(0.3초에 한 번. 지도의 벽들과 견줘 보는 쪽을 바로잡는 데 쓴다).
     곧게 선 것이 뚜렷하면 그것으로 재고, 없으면 각도를 조금씩 바꿔 보며 땅과 나란한 선들이 가장 또렷하게 한곳으로 모이는 각도를 찾는다. 갑자기 크게 달라진 각도는 다섯 번 이어서 그렇게 보일 때만 믿는다 */
  look(F, g) {
    const L = this.LN; if (L.edges(F.a, this.m2) < 60) return null; let th = this.pitch + (g.q ? g.pitch : 0); const o = { gain: 0.5 }, wide = this.upn > 0 || ++this.looks % 4 === 0; this.roll *= 0.7; const u = L.upright(th, wide ? 60 : 12);
    if (u && u.part > 0.4 && u.q > 90 && Math.abs(u.roll) < 4 && Math.abs(u.pitch) < 50) { const d = u.pitch - th, far = Math.abs(d) > 7; if (far) { this.upn = u.part > 0.5 && u.q > 150 && this.upd != null && Math.abs(this.upd - d) < 4 ? this.upn + 1 : 1; this.upd = d; } if (!far || this.upn > 4) { o.up = u.pitch; if (far) o.gain = 1; this.roll = u.roll; this.upn = 0; } } else this.upn = 0;
    if (o.up != null) { th = o.up; this.noup = 0; } else if (L.n > 300 && ++this.noup % 2) {
      const P = [], wd = this.noup > 15 ? 2.5 : 1.5, by = L.n / 700; for (let k = -4; k <= 4; k++) { const { S, sum } = L.vote((th + k * wd) * D, this.roll * D, by); let m = 0, at = 0; for (let b = 0; b < DIR; b++) if (S[b] > m) { m = S[b]; at = b; } P.push([m / (sum + 50 / Math.max(1, by)), at]); }
      let m = 4; for (let k = 0; k < 9; k++) if (P[k][0] > P[m][0] * (k === 4 ? 1 : 1.03)) m = k; const p = P[m][0]; if (m > 0 && m < 8 && p > 0.09 && p - Math.max(P[Math.max(0, m - 3)][0], P[Math.min(8, m + 3)][0]) > 0.22 * p && Math.abs(P[m][1] - 90) > 25) { const l = P[m - 1][0], r = P[m + 1][0], q = l - 2 * p + r, d = (m - 4 + (q < -1e-9 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / q)) : 0)) * wd; this.noup = 0; o.up = th + d; o.gain = 0.3; th += d * 0.5; }
    }
    if (this.n % 3 === 0) { const C = (this.C ||= new Float32Array(12 * DIR + 12)).fill(0); L.vote(th * D, this.roll * D, 1, C); o.W = thin(C); } return o;
  }
  // 땅 무늬로 걸은 빠르기를 잰다. 점으로 풀지 못했으면 돈 각도와 걸은 쪽도 여기서 찾는다. 땅이 잘 겹치지 않으면 점으로 잰 것을 그대로 둔다
  floor(Q, F, r, dt, P, g) {
    const L = this.FL, m = this.m2, A = (Q.X ||= L.across(Q.b)), t1 = this.pitch * D, far = (dir, dyaw, dpitch) => { const t2 = t1 + dpitch * D; L.put(L.flow(Q.b, dir * D, t1, L.at)); return L.dist(L.flow(F.b, (dir - dyaw) * D, t2, null, m), m, dir * D, dyaw * D, t1, t2, max, gs); }, max = 4.8 * dt, gs = this.slope, go = this.go; if (L.pick(A, m, t1) < 150) { if (r.dir != null) this.go = r.dir; return; }
    if (r.see) { if (r.dir == null) return; let b = null; for (const c of [{ dir: r.dir, dyaw: r.dyaw, dpitch: r.dpitch, m: 0 }, ...r.or]) { const q = far(c.dir, c.dyaw, c.dpitch); q.k = 0.3 * Math.max(0, q.q) - c.m; if (!b || q.k > b.k) b = { ...q, c }; } this.go = r.dir = b.c.dir; r.dyaw = b.c.dyaw; r.dpitch = b.c.dpitch; r.fq = b.q; r.slope = b.g; if (b.q > FQ) { this.slope += (b.g - gs) * 0.2; r.v = b.s / dt; this.lv = this.lv * 0.7 + r.v * 0.3; } else this.slope *= 0.95; return; }
    // 어림한 각도도 미덥지 않으면 넓게 돌려 보며 땅이 겹치는 각도부터 찾는다. 옆으로 걸은 것과 돈 것은 땅만 봐서는 헷갈리므로, 따라간 점들이 그 풀이와 어긋나는 만큼 깎는다
    const B2 = (F.X ||= L.across(F.b)), hold = r.c > 0.5 ? 0.004 : r.c > 0.3 ? 0.002 : 0.0006; let Y = [[r.dyaw, r.dpitch]]; if (r.sure < 1 || r.c < 0.6) { const q = []; for (let y = -50; y <= 50; y += 2.5) for (const s of new Set([0, this.lv * dt])) q.push([L.score(B2, m, s, go * D, y * D, t1, t1), y]); q.sort((a, b) => b[0] - a[0]); if (r.sure < 0.5) Y = []; for (const [c, y] of q) if (c > 0.12 && Y.length < 3 && Y.every((z) => Math.abs(z[0] - y) > 4)) Y.push([y, 0]); }
    let b = null; for (const [y, dp] of Y) for (const d of new Set(P.length < 8 && (r.sure < 1 || Y.length > 1) ? [go] : [go, side(go + 45), side(go - 45), 0])) { const q = L.fit(B2, m, d * D, y * D, t1, t1 + dp * D, max, { g: gs, dy: [-2, 0, 2], dp: [-0.7, 0.7] }), k = q.f - (d === go ? 0 : 0.02) - hold * Math.min(40, Math.abs(y + q.dyaw - r.dyaw)) * r.sure - (P.length < 8 ? 0 : miss(P, (y + q.dyaw - g.yaw) * D, (dp + q.nod - g.pitch) * D, d * D, t1, 2 / this.f)); if (!b || k > b.k) b = { ...q, dir: d, k, y: y + q.dyaw, dpitch: dp + q.nod }; } if (!b) return; r.fq = b.q; r.slope = b.g;
    if (b.q > FQ + 0.05) { r.dyaw = b.y; const z = far(b.dir, b.y, b.dpitch); r.fq = z.q; r.slope = z.g; if (z.q > FQ) { this.slope += (z.g - gs) * 0.2; r.v = z.s / dt; } else r.v = b.s / dt; r.half = true; r.dir = r.v < 0.35 ? null : b.dir; if (r.dir != null) this.go = r.dir; if (r.v > 0) this.lv = this.lv * 0.7 + r.v * 0.3; }
  }
  /* 새 그림 한 장(t 는 ms). 돈 각도는 장마다 어림해 이어 붙이고, 0.1초마다 한 번 점을 따라가 다듬는다. 그 사이에는 null.
     돌아온 값: dt 초, dyaw 오른쪽으로 돈 각도, dpitch 위로 든 각도, sure 돈 각도가 맞을 그럴듯함(0~1), lost 놓침, fix 놓쳤던 것을 되찾아 더할 각도, drop 되찾기를 그만둠, idle 그림이 멈춰 있음(소지품 창), see 움직인 쪽을 믿을 만함, dir 움직인 쪽(도, 0 앞, 90 오른쪽, null 멈춤), v 빠르기 ÷ 눈높이(1/초), fq 땅 무늬가 겹친 정도(클수록 v 가 정확하다), half 점으로는 못 풀고 땅 무늬로 풀었음, pitch 고개를 든 각도, W·wide 벽이 뻗은 쪽의 표와 그 표가 옆으로 담는 각도 */
  feed(Yb, st = this.w, t = (this.tick = (this.tick || 0) + 100)) {
    const F = this.prep(Yb, st), P = this.P; this.light(F); this.P = F; if (!P) { this.Q = F; this.A = null; this.sp = [0, 0]; this.t1 = this.tQ = t; return null; }
    const gt = Math.max(0.1, (t - this.t1) / 50), by = Math.min(1.5, gt); this.g = [this.sp[0] * 0.75 * by, this.sp[1] * 0.3 * by]; this.t1 = t; // 바로 앞에 돌던 빠르기(0.05초에 몇 도)로 이번에 돌았을 만큼을 미리 짐작한다
    this.stuck(P, F); if (Math.abs(this.pitch - this.ti * 3) > 2) this.ti = tilt(this.pitch); for (const f of new Set([P, this.Q, F])) if (f.i !== this.ti) this.wrap(f, this.ti); let g = this.coarse(P, F); const A = this.A || (this.A = { yaw: 0, pitch: 0, c: 1, q: 1, n: 0 }); A.yaw += g.yaw; A.pitch += g.pitch; A.c = Math.min(A.c, g.c); A.q = Math.min(A.q, g.q); A.n++; this.sp = g.q ? [g.yaw / gt, g.pitch / gt] : [0, 0]; if (!g.q || Math.abs(g.yaw) / gt > RUSH) this.rush = t + 90;
    if (t - this.tQ < 85 && Math.abs(A.yaw) < 26) return null; const Q = this.Q, dt = (t - this.tQ) / 1000; this.Q = F; this.tQ = t; this.A = null; g = A; if (g.q < 1 && A.n > 1) { const q = this.coarse(Q, F, [0, 0]); if (q.q > g.q || (q.q === g.q && q.c > g.c + 0.1)) g = q; } // 사이의 한 장이 어그러졌으면 건너뛰어 견준다
    this.cover(); const V = this.n % 3 === 0 || this.pv > 4 ? this.look(F, g) : null; // 고개 각도가 확실하면 가끔만
    // 어림이 흐릿하면 안 돌았다고도, 다음으로 그럴듯한 만큼 돌았다고도 놓아 보고, 점들이 가장 많이 들어맞는 쪽을 고른다
    const mem0 = [...this.mem]; let L = [], S = null; if (g.q) { if (Math.abs(g.yaw) < 48) { L = this.trace(Q, F, g); S = this.solve(L, this.mem); } } else { let m = 13; for (const [yaw, pitch] of [[0, 0], ...(g.tops || [])]) { if (Math.abs(yaw) > 45) continue; const l = this.trace(Q, F, { yaw, pitch }), mem = [...this.mem], s = this.solve(l, mem); if (s && s.in > 0.6 && s.in * l.length > m * 1.2) { m = s.in * l.length; L = l; S = s; g = { ...g, yaw, pitch, mem }; } } if (S) this.mem = g.mem; else if (g.c < 0.1 || Math.abs(g.yaw) > (30.5 * this.d) / D) g = { ...g, yaw: 0, pitch: 0 }; } // 놓친 장에서 크게 돈 것처럼 보이는 것은 거의 늘 틀렸다
    let z = 0; if (!S || S.in < 0.8 || g.q < 1) { const b = this.swell(Q, F); if (!S || b.c > g.c + 0.02) { const l = this.trace(Q, F, b, b.z), mem = [...mem0], q = this.solve(l, mem); if (q && q.in * l.length > 14 && q.in > 0.6 && q.in * l.length > 1.15 * (S ? S.in * L.length : 0)) { L = l; S = q; z = b.z; this.mem = mem; g = { ...g, yaw: b.yaw, pitch: b.pitch, c: b.c, q: Math.max(g.q, 0.9) }; } } }
    const B = S && L.length >= 12 ? this.spread(L, S, z) : null, big = this.grows(B); // 모두 똑같이 벌어지면 걷는 것이 아니라 조준하느라 화면이 확대되는 중이다
    const f = this.f, r = { dt, dyaw: g.yaw, dpitch: g.pitch, sure: g.q, see: false, dir: null, v: 0, n: L.length, in: 0, c: g.c, e: F.e };
    if (S && S.in > 0.5 && L.length * S.in > 12 && Math.abs(S.w[1] / D) < 6) { const p1 = this.pitch * D, y1 = g.yaw * Math.cos(p1); this.axis(y1 + S.w[1] / D, S.w[2] / D - g.yaw * Math.sin(p1), S.dir != null, 1 - S.in); const p = this.pitch * D, turned = (q) => (y1 + q.w[1] / D) / Math.cos(p); r.dyaw = turned(S); r.dpitch += S.w[0] / D; r.or = S.near.map((q) => ({ dir: q.dir, m: q.m - S.m, dyaw: turned(q), dpitch: g.pitch + q.w[0] / D })); r.sure = 1; r.see = true; r.dir = S.dir; r.in = S.in; r.move = S.move * f; r.v = S.dir == null ? 0 : (ground(S, L, this.pitch * D) || 0) / dt; }
    // 소지품 창처럼 거의 멈춰 있는 그림이면 idle. 그 앞뒤로 이어지지 않는 것은 조금 전에 봐 둔 그림들과 견주어 다시 맞춘다. 그 뒤로 많이 걸어갔으면 쓸모가 없어 버린다
    if (dt < 0.4 && !big) this.floor(Q, F, r, dt, L, g); if (r.fq > 0.3 && V?.up == null) this.pitch += Math.max(-6, Math.min(6, r.slope || 0)) * 0.02 * Math.min(1, this.pv / 10);
    if (r.half) r.sure = 0.98; else if (!r.see && r.sure) r.sure = r.c > 0.7 ? 0.985 : r.c > 0.5 ? 0.96 : r.c > 0.3 ? 0.9 : 0.55; // 시험 영상에서 4도 안으로 맞은 몫
    let on = 0; for (let k = 0; k < F.A.length; k++) if (Math.abs(F.A[k] - Q.A[k]) > 0.3) on++; if (on < F.A.length * 0.3) r.idle = true;
    this.zev = null; const zk = this.zk, zf = this.zoom(L, S, g, r.dyaw, Q, F, B, r.fq > 0.3 ? r.v * 1.6 : 0); if (zf) { if (zf.found) { r.fix = zf.fix; this.lost = 0; } else r.dyaw += zf.fix; if (zk !== this.zk) r.dpitch = 0; } r.zoom = this.fovs[this.zk]; if (this.zev) r.zev = this.zev;
    if (big) { r.see = false; r.dir = null; r.v = 0; }
    this.n++; if (r.see && r.dir != null) this.gone += Math.max(1, Math.min(4, r.v || 2)) * dt; const K = this.keys; let Yw = this.Y + r.dyaw + (r.fix || 0); if (r.sure < 0.5) { r.lost = true; this.lost = 15; }
    if (this.lost && !r.idle && r.sure > 0.5) { let b = null; for (let i = 0; i < Math.min(5, K.length); i++) { const k = K[(this.at = ((this.at || 0) + 1) % K.length)]; if (k.k !== this.zk) continue; const m = this.coarse(k, F, [0, 0]); if (!b || m.c > b.c) b = { c: m.c, gap: m.gap, yaw: k.yaw + m.yaw }; } if (b && (b.c > 0.76 || (b.c > 0.6 && b.gap > 0.15))) { r.fix = (r.fix || 0) + b.yaw - Yw; Yw = b.yaw; this.lost = 0; } else if (!--this.lost) { K.length = 0; r.drop = true; } } this.Y = Yw;
    if (!this.lost && r.sure > 0.5 && !r.idle) { const near = K.findIndex((k) => k.k === this.zk && Math.abs((((k.yaw - Yw) % 360) + 540) % 360 - 180) < 14); if (near < 0 || this.n - K[near].n > 8) { if (near >= 0) K.splice(near, 1); K.push({ k: this.zk, O: F.O, m: F.m, top: F.top, yaw: Yw, n: this.n, go: this.gone }); } while (K.length && (this.gone - K[0].go > 25 || K.length > 30)) K.shift(); }
    // 고개 각도: 점으로 풀렸거나 어림이 또렷할 때만 움직인 만큼 더한다. 그렇지 않으면 그만큼 못 미더워지고(pv, 도²), 못 미더울수록 보통 때의 각도로 빨리 돌아간다
    if (r.see || (g.q === 1 && g.c > 0.6)) { this.pitch += Math.max(-8, Math.min(8, r.dpitch)); this.pv += r.see ? 0.01 + 2 * (1 - r.in) ** 2 + (r.in * r.n < 25 ? 0.1 : 0) : 0.3; } else this.pv += 4; this.pitch += (-3 - this.pitch) * 0.044 * Math.min(1, this.pv / 100); if (V?.up != null && zk === this.zk) { const k = V.gain === 1 ? 1 : this.pv / (this.pv + (r.lost ? 25 : 8)); this.pitch += (V.up - this.pitch) * k; this.pv = Math.max(this.pv * (1 - k), k === 1 ? 4 : 0); } this.pitch = Math.max(-60, Math.min(60, this.pitch)); this.pv = Math.min(150, this.pv * 0.995); if (!(this.pv >= 0)) { this.pitch = -3; this.pv = 100; } r.pitch = this.pitch; if (this.zr[0]) this.zr[0].p = this.pitch; if (V?.W && zk === this.zk && r.sure > 0.5 && this.pv < 8) { r.W = V.W; r.wide = (2 * this.LN.half) / D; } return r;
  }
}
// 점들의 움직임 = 돈 것 + (움직인 것 ÷ 거리). 사람은 보는 쪽을 기준으로 여덟 쪽으로만 걷는다(앞, 옆, 뒤, 비스듬히).
// 쪽마다 놓아 보고 벗어난 만큼이 작은 것을 고르되, 바로 앞 그림들에서 본 쪽을 이어 간다. 멀리 있는 점은 도는 것만으로 움직이므로, 한꺼번에 똑같이 돈 것처럼 보이는 점이 많은 각도에서도 풀이를 시작해 본다
function solve(L, s0, pitch, mem) {
  const n = L.length, B = L.map(([x, y]) => [x * y, -(1 + x * x), y, 1 + y * y, -x * y, -x]);
  const rot = (T, w0, it) => {
    let w = w0, sum = 0, inl = 0; for (let k = 0; k < it; k++) { const H = [0, 0, 0, 0, 0, 0], G = [0, 0, 0]; sum = 0; inl = 0; const c = s0 * (k ? 2.2 : 5); for (let i = 0; i < n; i++) { const [x, y, u, v] = L[i], b = B[i]; const add = (nx, ny) => { const a0 = nx * b[0] + ny * b[3], a1 = nx * b[1] + ny * b[4], a2 = nx * b[2] + ny * b[5], e = nx * u + ny * v - a0 * w[0] - a1 * w[1] - a2 * w[2], q = (e / c) ** 2, wt = 1 / (1 + q) ** 2; sum += Math.min(1, q); if (q < 1) inl++; H[0] += wt * a0 * a0; H[1] += wt * a0 * a1; H[2] += wt * a0 * a2; H[3] += wt * a1 * a1; H[4] += wt * a1 * a2; H[5] += wt * a2 * a2; G[0] += wt * a0 * e; G[1] += wt * a1 * e; G[2] += wt * a2 * e; }; if (T) { const ex = -T[0] + x * T[2], ey = -T[1] + y * T[2], m = Math.hypot(ex, ey); if (m < 0.03) { inl++; continue; } add(-ey / m, ex / m); } else { add(1, 0); add(0, 1); } }
      H[0] += 0.05; H[3] += 0.15; H[5] += 0.3; const c00 = H[3] * H[5] - H[4] ** 2, c01 = H[2] * H[4] - H[1] * H[5], c02 = H[1] * H[4] - H[2] * H[3], det = H[0] * c00 + H[1] * c01 + H[2] * c02; if (Math.abs(det) < 1e-12) break; const c11 = H[0] * H[5] - H[2] ** 2, c12 = H[1] * H[2] - H[0] * H[4], c22 = H[0] * H[3] - H[1] ** 2; w = [(c00 * G[0] + c01 * G[1] + c02 * G[2]) / det + w[0], (c01 * G[0] + c11 * G[1] + c12 * G[2]) / det + w[1], (c02 * G[0] + c12 * G[1] + c22 * G[2]) / det + w[2]]; }
    return { w, cost: sum / (T ? n : 2 * n), in: inl / (T ? n : 2 * n) };
  };
  const far = (w) => { let c = 0; const k = 1 / (s0 * 2.5) ** 2; for (let i = 0; i < n; i++) { const [, , u, v] = L[i], b = B[i], fu = u - b[0] * w[0] - b[1] * w[1] - b[2] * w[2], fv = v - b[3] * w[0] - b[4] * w[1] - b[5] * w[2], q = (fu * fu + fv * fv) * k; if (q < 1) c += (1 - q) ** 2; } return c / n; };
  const R0 = rot(null, [0, 0, 0], 5), starts = [R0.w]; { // 똑같이 돈 것처럼 보이는 점이 많은 각도
    const BIN = 0.35 * D, N = 47, H = new Float32Array(N), V = L.map(([x, y, u, v]) => -(u - x * y * R0.w[0]) / (1 + x * x) / BIN + 23); for (const k of V) { const j = Math.floor(k); if (j < 1 || j > N - 3) continue; const t = k - j; H[j] += 1 - t; H[j + 1] += t; H[j - 1] += (1 - t) / 2; H[j + 2] += t / 2; } let m = 0; for (let j = 1; j < N; j++) if (H[j] > H[m]) m = j; const w1 = (m - 23) * BIN; if (H[m] >= Math.max(4, n * 0.15) && Math.abs(R0.w[1] - w1) > 0.5 * D) { const r = rot(null, [R0.w[0], w1, 0], 5); starts.push(Math.abs(R0.w[1] - r.w[1]) > 0.25 * D ? r.w : [R0.w[0], w1, 0]); } }
  const K = []; const go = (a, b, it, from) => { const T = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], r = rot(T, from, it); let pos = 0, all = 0; const mv = []; for (let i = 0; i < n; i++) { const [x, y, u, v] = L[i], q = B[i], fu = u - q[0] * r.w[0] - q[1] * r.w[1] - q[2] * r.w[2], fv = v - q[3] * r.w[0] - q[4] * r.w[1] - q[5] * r.w[2], ex = -T[0] + x * T[2], ey = -T[1] + y * T[2], d = (fu * ex + fv * ey) / (Math.hypot(ex, ey) + 1e-6), z = Math.min(Math.abs(d), 6 * s0); if (d > 0) pos += z; all += z; mv.push(Math.abs(d)); } mv.sort((p, q) => p - q); r.pos = all > 0 ? pos / all : 0.5; r.a = a; r.b = b; r.T = T; r.move = mv[n >> 1]; r.far = far(r.w); r.score = r.cost + 0.4 * (1 - r.pos) + 0.5 * (1 - r.far) + Math.min(0.1, 0.005 * (r.w[1] / D) ** 2); return r; };
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, b0 = Math.cos(a) * pitch; let r = null; for (const w of starts) for (const e of [0, -0.16, 0.16]) { const q = go(a, b0 + e, 4, w); if (!r || q.score < r.score) r = q; } for (const e of [-0.08, 0.08]) { const q = go(a, r.b + e, 4, r.w); if (q.score < r.score) r = q; } K.push(r); }
  const still = R0.cost < 0.16 || R0.in > 0.93, PRI = [0, 0.05, 0.05, 0.12, 0.1, 0.12, 0.05, 0.05]; let k = 0; for (let i = 0; i < 8; i++) { mem[i] = still ? mem[i] * 0.8 : mem[i] * 0.72 + (K[i].score + PRI[i]) * 0.28; if (mem[i] < mem[k]) k = i; } const S = still ? R0 : K[k];
  return { w: S.w, in: S.in, cost: S.cost, move: still ? 0 : S.move, dir: still ? null : k > 4 ? k * 45 - 360 : k * 45, T: S.T, raw: S.w, B, far: S.far, near: still ? [] : K.map((q, i) => ({ dir: i > 4 ? i * 45 - 360 : i * 45, w: q.w, in: q.in, m: mem[i] })).filter((q, i) => i !== k && q.m < mem[k] + 0.15 && q.in > 0.5), m: mem[k] };
}
// 점들이 돈 각 y, 고개 p, 걸은 쪽 d 라는 풀이와 어긋나는 정도(0~1). c: 봐줄 만한 어긋남
function miss(L, y, p, d, pitch, c) { const b = Math.cos(d) * pitch, T0 = Math.sin(d) * Math.cos(b), T1 = Math.sin(b), T2 = Math.cos(d) * Math.cos(b); let s = 0; for (const [X, Y, u, v] of L) { const ex = -T0 + X * T2, ey = -T1 + Y * T2, m = Math.hypot(ex, ey); if (m < 0.03) continue; const e = ((v - (1 + Y * Y) * p + X * Y * y) * ex - (u - X * Y * p + (1 + X * X) * y) * ey) / m / c; s += Math.min(1, e * e); } return s / L.length; }
// 땅에 있는 점이 밀린 정도로 빠르기 ÷ 눈높이
function ground(S, L, pitch) { const V = []; L.forEach(([x, y, u, v], i) => { const dn = y * Math.cos(pitch) - Math.sin(pitch); if (dn < 0.16) return; const q = S.B[i], fu = u - q[0] * S.raw[0] - q[1] * S.raw[1] - q[2] * S.raw[2], fv = v - q[3] * S.raw[0] - q[4] * S.raw[1] - q[5] * S.raw[2], ex = -S.T[0] + x * S.T[2], ey = -S.T[1] + y * S.T[2], m = ex * ex + ey * ey; if (m > 0.01) V.push((fu * ex + fv * ey) / m / dn); }); if (V.length < 5) return null; V.sort((a, b) => a - b); return Math.max(0, V[V.length >> 1]); }
function half(A, w, h) { const W = w >> 1, H = h >> 1, O = new Float32Array(W * H); for (let y = 0; y < H; y++) { let p = 2 * y * w; for (let x = 0; x < W; x++, p += 2) O[y * W + x] = (A[p] + A[p + 1] + A[p + w] + A[p + w + 1]) / 4; } return O; }
// 글줄 세기: 밝고 어두운 것이 잦게 바뀌는 가로줄이 띠를 이루고, 띠 사이가 비어 있다. 세로로 큰 화면은 반으로 줄여 본다
function lines(d, w, h, step) {
  const q = h > 700 ? 2 : 1, W2 = Math.floor(w / q), H2 = Math.floor(h / q), v = new Uint8Array(W2); let bands = 0, run = 0, quiet = 0; for (let y = 0; y <= H2; y++) {
    let hit = 0; if (y < H2) { const p = y * q * step + 1; if (q === 1) for (let x = 0; x < W2; x++) v[x] = d[p + x * 4]; else for (let x = 0; x < W2; x++) { const i = p + x * 8; v[x] = (d[i] + d[i + 4] + d[i + step] + d[i + step + 4]) >> 2; } let on = false; for (let x = 0; x < W2 - 2; x++) { const k = v[x + 2] - v[x]; if (!on && k > 55 && v[x + 2] > 150) { hit++; on = true; } else if (on && k < -45) on = false; } }
    if (hit >= 7) { run++; quiet = 0; } else if (run && ++quiet > 1) { if (run >= 5 && run <= 34) bands++; run = 0; }
  } return bands;
}
Object.assign(Eye.prototype, zoom);
module.exports = { Eye, lines };
