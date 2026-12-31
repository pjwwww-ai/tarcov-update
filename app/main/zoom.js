'use strict';
/* 조준하면 화면이 확대된다(시야각이 좁아진다). 그러면 같은 각도를 돌아도 화면이 더 크게 밀리므로, 모르고 있으면 돈 각도와 걸은 거리를 크게 잘못 잰다. 지금 어느 시야각인지 세 가지로 알아낸다.
   1) 확대되는 동안에는 모든 점이 한가운데에서 똑같은 비율로 벌어진다. 걸을 때는 먼 것이 덜 벌어진다. 벌어지기 앞의 그림을 그만큼 키워 지금 그림과 겹쳐 보면 그사이 돈 각도도 안다
   2) 시야각이 좁으면 돌 때 화면 가장자리가 가운데보다 덜 밀린다. 그 비율 κ(자리표가 맞으면 1)를 돈 각도와 함께 최소제곱으로 잰다
   3) 아주 빨리 돌 때는 맞는 시야각으로 폈을 때 두 장이 가장 잘 겹친다
   시야각 후보마다 그럴듯함(zp)을 이어 가다가 다른 것이 뚜렷해지면 눈(eye.js)의 자리표를 바꾸고, 그동안 잘못 잰 각도를 고친다. 눈의 메서드로 섞여 들어간다 */
const D = Math.PI / 180, SPAN = 38, GROW = 0.08, tilt = (p) => Math.max(-20, Math.min(20, Math.round(p / 3)));
// 4개(돈 각도 셋과 κ)를 한꺼번에 푸는 최소제곱. 걷는 중이면 걷는 쪽과 수직인 만큼만 본다. sd: κ 의 어림 오차
function kappa(L, S, W0, W1, c) {
  const T = S.dir != null ? S.T : null, p = [0, 0, 0, 0], w = S.w; let s = 0; for (let it = 0; it < 5; it++) {
    const H = [new Float64Array(5), new Float64Array(5), new Float64Array(5), new Float64Array(5)], a = [0, 0, 0, 0]; for (const [x, y, u, v] of L) {
      const fu = u - (x * y * w[0] - (1 + x * x) * w[1] + y * w[2]), fv = v - ((1 + y * y) * w[0] - x * y * w[1] - x * w[2]), q = y * W0 - x * W1;
      const add = (nx, ny) => { a[0] = nx * x * y + ny * (1 + y * y); a[1] = -nx * (1 + x * x) - ny * x * y; a[2] = nx * y - ny * x; a[3] = (nx * x + ny * y) * q; const e = nx * fu + ny * fv - a[0] * p[0] - a[1] * p[1] - a[2] * p[2] - a[3] * p[3], wt = 1 / (1 + (e / c) ** 2) ** 2; for (let i = 0; i < 4; i++) { for (let k = 0; k < 4; k++) H[i][k] += wt * a[i] * a[k]; H[i][4] += wt * a[i] * e; } };
      if (T) { const ex = -T[0] + x * T[2], ey = -T[1] + y * T[2], m = Math.hypot(ex, ey); if (m > 0.03) add(-ey / m, ex / m); } else { add(1, 0); add(0, 1); }
    }
    H[0][0] += 1e-4; H[1][1] += 1e-4; H[2][2] += 1e-4; H[3][3] += 1e-9; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const t = H[j][i] / H[i][i]; for (let k = i; k < 5; k++) H[j][k] -= t * H[i][k]; } const d = [0, 0, 0, 0]; for (let i = 3; i >= 0; i--) { let q = H[i][4]; for (let k = i + 1; k < 4; k++) q -= H[i][k] * d[k]; d[i] = q / H[i][i]; p[i] += d[i]; } s = H[3][3];
  } return { k: 1 + p[3], sd: (c * 0.6) / Math.sqrt(s) };
}
const zoom = {
  /* 점들이 한가운데에서 벌어진(오므라든) 비율. 가장 빽빽하게 모인 값을 쓴다(손에 든 총은 벌어지지 않는다). 옆쪽에 벌어지지 않은 먼 것이 꽤 있으면 가까운 벽을 지나가는 것이므로 0으로 친다
     e: 그 값의 로그, all: 거의 모두 똑같이 벌어졌음 */
  spread(L, S) {
    const V = [], [a, b, c] = S.w; for (const [x, y, u, v] of L) { const q = x * x + y * y; if (q > 0.05) V.push([((u - (x * y * a - (1 + x * x) * b + y * c)) * x + (v - ((1 + y * y) * a - x * y * b - x * c)) * y) / q, Math.abs(x) > 0.25]); } if (V.length < 8) return null; V.sort((p, q) => p[0] - q[0]);
    const h = Math.max(4, Math.round(V.length * 0.4)); let w = 9, e = 0; for (let i = 0; i + h <= V.length; i++) if (V[i + h - 1][0] - V[i][0] < w) { w = V[i + h - 1][0] - V[i][0]; e = V[i + (h >> 1)][0]; }
    if (Math.abs(e) > 0.05) { let n = 0, far = 0; for (const [q, side] of V) if (side) { n++; if (q / e < 0.3) far++; } if (far > n * 0.2) return { e: 0, all: false }; } return { e: Math.log(Math.max(0.3, 1 + e)), all: Math.abs(e) > 0.05 && w < 0.3 * Math.abs(e) };
  },
  // 3) 두 장을 시야각마다 펴서 견준다
  whirl(Q, F, dyaw, ll) {
    const { kap, zk } = this, C = kap.map((_, k) => { const s = Math.sqrt(kap[k] / kap[zk]); this.lens(k); const X = Math.round((-dyaw * s * D) / this.d), t = tilt(Math.atan(Math.tan(this.pitch * D) * s) / D); return this.shift(this.wrap(Q, t, this.f, this.V), this.wrap(F, t, this.f, this.V), [0, 0], Math.max(-SPAN, X - 6), Math.min(SPAN, X + 6), -4, 4).c; }), m = Math.max(...C); this.lens(zk); if (m > 0.35) for (let k = 0; k < ll.length; k++) ll[k] += Math.max(-3, 12 * (C[k] - m));
  },
  // 그림 A 를 (x, y) 칸 밀어 B 와 겹쳤을 때, 옆으로 다섯 토막 저마다 얼마나 맞나. inA: A 의 자리로 나눈다. [맞는 정도, 무늬의 세기]
  parts(A, B, x, y, inA) {
    const { CW, CH } = this, dy = y + B.top - A.top, R = Array.from({ length: 5 }, () => [0, 0, 0, 0]); for (let v = Math.max(0, -dy); v < Math.min(CH, CH - dy); v++) for (let u = Math.max(0, -x); u < Math.min(CW, CW - x); u++) { const p = v * CW + u, q = (v + dy) * CW + u + x; if (!A.m[p] || !B.m[q]) continue; const a = A.O[p], b = B.O[q], r = R[Math.min(4, Math.floor(((inA ? u : u + x) * 5) / CW))]; r[0] += a * b; r[1] += a * a; r[2] += b * b; r[3]++; }
    return R.map(([ab, aa, bb, n]) => (n < 40 ? [0, 0] : [ab / Math.sqrt(aa * bb + 1e-6), Math.sqrt(aa * bb)]));
  },
  // 1) 막 벌어지기를 마쳤으면, 벌어지기 앞의 그림 q 와 견준다. 돌려줄 값: 가장 잘 맞는 후보 k 와 그때 잰 각도
  grown(F, Y, e, ll) {
    const { zr, kap, zk, CW } = this; if (e == null) return null; let s = 0, i = zr.length - 2, gap = 0, big = 0, best = null; for (; i > 0 && zr.length - i < 7; i--) { const q = zr[i].e; if (q == null) { gap++; continue; } if (Math.abs(q) < 0.03 || q * s < 0) break; s += q; if (Math.abs(q) > GROW) big++; }
    const q = zr[i]; if (!q || (Math.abs(e) > 0.055 && e * s > 0) || !((big > 1 - gap && Math.abs(s) > (gap ? 0.1 : 0.15)) || gap > 1)) return null; // 아직 벌어지는 중이거나, 천천히 다가가는 것이거나, 그대로다
    const dg = this.d / D, X = Math.max(-34, Math.min(34, Math.round((q.Y - Y) / dg))), n0 = this.shift(q, F, [0, 0], X - 3, X + 3, -3, 3), o = Y - q.Y, cell = (m) => [Math.round(-m.yaw / dg), Math.round(m.pitch / dg)]; for (let k = 0; k < kap.length; k++) {
      const d = Math.log(kap[zk] / kap[k]) / 2, r = s / d; if (k === zk || Math.abs(d) < 0.2 || r < (gap > 1 ? -0.2 : gap ? 0.3 : 0.4)) continue; const W = this.wrap(F, q.i, this.f * Math.exp(d), (this.V2[k] ||= [])), m = this.shift(q, W, [0, 0], Math.min(0, X) - 6, Math.max(0, X) + 6, -4, 4), P = this.parts(q, W, ...cell(m), d < 0), P0 = this.parts(q, F, ...cell(n0), d < 0); let g = 0, w = 0; for (let t = 0; t < 5; t++) if (P[t][1]) { g += P[t][1] * Math.max(-0.4, Math.min(0.4, P[t][0] - P0[t][0])); w += P[t][1]; } g /= w || 1;
      if (this.ev) this.ev.push({ k, zk, r, gap, c: m.c, c0: n0.c, g, P, P0, s, d, yaw: m.yaw, o, in: m.in });
    } return best;
  },
  // 점 L 과 풀이 S, 어림한 각도 g, 이번에 돌았다고 본 각도 dyaw, 그림 두 장, 벌어진 정도 e, 걷는 빠르기 v(m/s). 돌려줄 값: 자리표를 바꿨으면 고칠 각도, 아니면 null
  zoom(L, S, g, dyaw, Q, F, e, v) {
    const { zp, zh, kap, zr, zk } = this, n = kap.length, still = S?.dir == null, W1 = g.yaw * D + (S ? S.w[1] : 0), W0 = g.pitch * D + (S ? S.w[0] : 0), w = Math.hypot(W0, W1) / D, ll = new Array(n).fill(0), Y = this.Y + dyaw;
    if (S && L.length >= 12 && w > (still ? 0.1 : 2)) { const K = kappa(L, S, W0, W1, 0.6 / this.f), q = ((still ? 1 : 3) * K.sd * kap[zk]) ** 2 + (still ? 0.07 : 0.35) ** 2 + (0.3 * (w / 8) ** 2) ** 2; for (let k = 0; k < n; k++) ll[k] = Math.log(Math.exp(-((K.k * kap[zk] - kap[k]) ** 2) / 2 / q) + (still ? 0.04 : 0.3)); } // 서 있을 때는 아주 정확하고, 걸을 때는 가까운 것들 때문에 흔들린다
    if (zk && v > 3.2) ll[0] += 0.5; if (Math.abs(dyaw) > 10) this.whirl(Q, F, dyaw, ll); // 조준한 채로는 뛰지 못한다
    zr.push({ O: F.O, m: F.m, top: F.top, i: F.i, Y, p: this.pitch, e }); if (zr.length > 12) zr.shift(); const J = this.grown(F, Y, e, ll);
    const P = zp.map((p, k) => (k ? p * 0.985 + (zp[0] * 0.003) / (n - 1) : p * 0.997 + 0.015 * (1 - p))); let sum = 0, b = 0; for (let k = 0; k < n; k++) sum += P[k] *= Math.exp(ll[k]); for (let k = 0; k < n; k++) { zp[k] = P[k] / sum; if (zp[k] > zp[b]) b = k; } zh.push({ ll, dyaw }); if (zh.length > 40) zh.shift(); if (b === zk || zp[zk] > 0.35) return null;
    const f = this.f; let fix = 0; this.lens(b); if (J?.k === b) { if (J.yaw != null) { fix = J.q.Y + J.yaw - Y; this.lost = 0; } this.pitch = J.q.p + J.pitch; } else { // 언제부터 달라졌는지 되짚는다
      let m = 0, at = zh.length, c = 0; for (let i = zh.length - 1; i >= 0; i--) { c += zh[i].ll[b] - zh[i].ll[zk]; if (c > m) { m = c; at = i; } } for (let i = at; i < zh.length; i++) fix += zh[i].dyaw * (f / this.f - 1); this.pitch = Math.atan((Math.tan(this.pitch * D) * f) / this.f) / D;
    }
    zh.length = zr.length = 0; this.ti = tilt(this.pitch); this.g = [0, 0]; const { lut, CW, CH } = this, A = new Float32Array(CW * CH); for (let k = 0; k < A.length; k++) A[k] = F.c[lut[k]]; F.A = A; F.X = null; F.K = null; this.wrap(F, this.ti); return fix;
  },
};
module.exports = { zoom, tilt };
