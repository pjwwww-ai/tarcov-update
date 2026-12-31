'use strict';
// 화면에 보이는 곧은 선들로 고개를 든 각도와 벽이 뻗은 쪽을 잰다. 가까운 벽 옆을 걸을 때에는 그림이 밀리는 것과 고개를 돌리는 것을 가리기 어려운데, 선의 기울기는 돈 만큼만 달라진다.
// 곧게 선 것(벽 모서리, 문틀, 나무줄기)은 가장자리로 갈수록 고개 각도만큼 기울어 보이고, 땅과 나란한 선(지붕, 창틀, 울타리)은 뻗은 쪽의 지평선 한 점으로 모인다.
const D = Math.PI / 180, BINS = 180, COLS = 12, OUT = 60, SA = 2.5 * D, MAX = 9000; // 방위를 1도로 나눈 칸, 화면을 세로로 나눈 띠, 내보낼 때의 방위 칸(3도), 선의 기울기를 못 믿는 정도
const near = (q) => q / (1 + 0.28 * q * q); // 작은 각도의 atan

class Lines {
  constructor(w, h, fov) {
    this.w = w; this.h = h; this.f = h / 2 / Math.tan((fov / 2) * D); this.half = Math.atan(w / 2 / this.f); for (const k of ['xx', 'yy', 'xy']) this[k] = new Float32Array(w * h);
    for (const k of ['X', 'Y', 'A', 'W', 's0', 'c0', 's1', 'c1', 'ca', 'sa']) this[k] = new Float32Array(MAX); this.col = new Uint8Array(MAX); this.n = 0; for (const k of ['ux', 'uy', 'ua', 'uw']) this[k] = new Float32Array(600);
  }
  // 뚜렷한 가장자리마다 자리와 기울기. ok(x, y): 가리는 것(총, 계기)이 아닌가
  edges(a, m1) {
    const { w, h, xx, yy, xy, X, Y, A, W } = this, cx = w / 2 - 0.5, cy = h / 2 - 0.5, f = this.f, hw = w >> 1; xx.fill(0); yy.fill(0); xy.fill(0);
    for (let y = 1; y < h - 1; y++) { let p = y * w + 1; for (let x = 1; x < w - 1; x++, p++) { const d = a[p + 1 - w] - a[p - 1 + w], e = a[p + 1 + w] - a[p - 1 - w], gx = (3 * (d + e) + 10 * (a[p + 1] - a[p - 1])) / 32, gy = (3 * (e - d) + 10 * (a[p + w] - a[p - w])) / 32; xx[p] = gx * gx; yy[p] = gy * gy; xy[p] = gx * gy; } }
    let n = 0; for (let y = 3; y < h - 3; y += 2) for (let x = 3; x < w - 3; x += 2) {
      const o = y * w + x; if (!m1[(y >> 1) * hw + (x >> 1)] || xx[o] + yy[o] + xx[o + 2] + yy[o + 2] + xx[o - 2] + yy[o - 2] + xx[o + 2 * w] + yy[o + 2 * w] + xx[o - 2 * w] + yy[o - 2 * w] < 12) continue; let p2 = 0, q2 = 0, pq = 0; for (let j = -2; j <= 2; j++) { let p = o + j * w - 2; for (let i = 0; i < 5; i++, p++) { p2 += xx[p]; q2 += yy[p]; pq += xy[p]; } }
      const tr = p2 + q2; if (tr < 150 || (p2 - q2) * (p2 - q2) + 4 * pq * pq < 0.74 * tr * tr || n >= MAX) continue; X[n] = (x - cx) / f; Y[n] = (y - cy) / f; A[n] = 0.5 * Math.atan2(2 * pq, p2 - q2) + Math.PI / 2; W[n] = 0.5 + 0.5 * Math.min(1, tr / 1500); this.col[n] = Math.min(COLS - 1, Math.floor(((Math.atan(X[n]) + this.half) / (2 * this.half)) * COLS)); n++;
    }
    for (let i = 0; i < n; i++) { const t = A[i]; this.s0[i] = Math.sin(t - SA); this.c0[i] = Math.cos(t - SA); this.s1[i] = Math.sin(t + SA); this.c1[i] = Math.cos(t + SA); this.ca[i] = Math.cos(t); this.sa[i] = Math.sin(t); } return (this.n = n);
  }
  // 곧게 선 것들로 고개 각도(위 +)와 화면 기울기를 잰다. t0: 짐작한 각도, span: 그 둘레 몇 도까지. part: 곧게 선 것처럼 보이는 가장자리 가운데 맞는 몫
  upright(t0, span) {
    const { X, Y, A, W, n, ux, uy, ua, uw } = this; let m = 0, k = 0; for (let i = 0; i < n; i++) { let e = A[i] - Math.PI / 2; e -= Math.PI * Math.round(e / Math.PI); if (Math.abs(e) < 0.75) k++; } if (k < 40) return null; const st = Math.max(1, k / 590); let c = 0, due = 0; for (let i = 0; i < n && m < 600; i++) { let e = A[i] - Math.PI / 2; e -= Math.PI * Math.round(e / Math.PI); if (Math.abs(e) >= 0.75 || c++ < due) continue; due += st; ux[m] = X[i]; uy[m] = Y[i]; ua[m] = e; uw[m++] = W[i]; }
    const g = 1 / (3.2 * D) ** 2, score = (th, ro, by) => { const s = Math.sin(th * D), c = Math.cos(th * D), r = ro * D; let q = 0; for (let i = 0; i < m; i += by) { const d = ua[i] + near((ux[i] * s) / (c + uy[i] * s)) - r, z = d * d * g; if (z < 1) q += uw[i] * (1 - z) * (1 - z); } return q * by; };
    const by = m > 300 ? 2 : 1; let b = null; for (let t = Math.max(-60, t0 - span); t <= Math.min(60, t0 + span); t += 3) for (let r = -4; r <= 4; r += 2) { const q = score(t, r, by) * (1 - 0.0015 * Math.abs(t - t0)) * (1 - 0.01 * Math.abs(r)); if (!b || q > b.q) b = { q, t, r }; }
    if (!b) return null; b.q = score(b.t, b.r, 1); for (const h of [1.5, 0.75, 0.4]) for (let i = 0; i < 2; i++) for (const [x, y] of [[h, 0], [-h, 0], [0, h], [0, -h]]) { const q = score(b.t + x, b.r + y, 1); if (q > b.q) b = { q, t: b.t + x, r: b.r + y }; } let all = 0; for (let i = 0; i < m; i++) all += uw[i]; return { pitch: b.t, roll: b.r, part: b.q / all, q: (b.q * k) / m };
  }
  // 고개 각도 th, 화면 기울기 ro(라디안)일 때 가장자리마다 "땅과 나란한 선이라면 어느 방위로 뻗었나"를 구간으로 표를 던진다. by: 몇 개마다 하나씩, C: 띠마다 따로 모을 곳
  vote(th, ro = 0, by = 1, C = null) {
    const { X, Y, W, s0, c0, s1, c1, ca, sa, col, n } = this, st = Math.sin(th), ct = Math.cos(th), cr = Math.cos(ro), sr = Math.sin(ro), S = new Float32Array(BINS + 1); let sum = 0; const step = Math.max(1, by); for (let q = 0; q < n; q += step) {
      const i = q | 0, x = X[i] * cr + Y[i] * sr, y = Y[i] * cr - X[i] * sr, u = st - y * ct; if (u < 0.07 && u > -0.07) continue; const tx = ca[i] * cr + sa[i] * sr, ty = sa[i] * cr - ca[i] * sr, vx = x * st, vy = ct + y * st, z = tx * vy - ty * vx; if (z * z < 0.0195 * (vx * vx + vy * vy)) continue; // 지평선 위의 것과 곧게 선 것은 방위를 말해 주지 않는다
      const S0 = s0[i] * cr - c0[i] * sr, C0 = c0[i] * cr + s0[i] * sr, S1 = s1[i] * cr - c1[i] * sr, C1 = c1[i] * cr + s1[i] * sr, w = W[i]; let p = Math.atan2(x * ct * S0 + u * C0, S0), e = Math.atan2(x * ct * S1 + u * C1, S1); if (u > 0) { const t = p; p = e; e = t; } p *= BINS / Math.PI; e = e * (BINS / Math.PI) - p; e -= BINS * Math.floor(e / BINS); p -= BINS * Math.floor(p / BINS); sum += w;
      let j = p | 0, l = e; const t = Math.min(l, 1 - (p - j)), o = C ? col[i] * BINS : 0; const add = (k, v) => { S[k] += v; if (C) C[o + k] += v; }; add(j % BINS, w * t); l -= t; for (j++; l > 0; j++, l--) add(j % BINS, w * Math.min(1, l)); if (C) C[COLS * BINS + col[i]] += w;
    } return { S, sum, bg: (sum * 2 * SA) / Math.PI + 1e-6 };
  }
}
// 띠마다의 표를 3도 칸으로 줄여 넘길 모양으로: 앞에 COLS × OUT, 뒤에 띠마다의 합
function thin(C) { const O = new Uint16Array(COLS * OUT + COLS), k = BINS / OUT; for (let c = 0; c < COLS; c++) { for (let b = 0; b < OUT; b++) { let s = 0; for (let i = 0; i < k; i++) s += C[c * BINS + b * k + i]; O[c * OUT + b] = Math.min(65535, Math.round((s / k) * 8)); } O[COLS * OUT + c] = Math.min(65535, Math.round(C[COLS * BINS + c] * 8)); } return O; }
module.exports = { Lines, thin, BINS, COLS, OUT };
