'use strict';
/* 조준하면 화면이 확대된다(시야각이 좁아진다). 그러면 같은 각도를 돌아도 화면이 더 크게 밀리므로, 모르고 있으면 돈 각도와 걸은 거리를 크게 잘못 잰다. 지금 어느 시야각인지 네 가지로 알아낸다.
   1) 확대되는 동안에는 먼 것까지 모두 한가운데에서 똑같은 비율로 벌어진다. 걸을 때는 먼 것이 벌어지지 않는다. 벌어진 만큼을 더하면 얼마나 확대됐는지 나온다
   2) 벌어지기 앞뒤의 그림을 시야각 후보마다 펴서 겹쳐 본다. 맞는 후보에서 가장 잘 겹치고, 그사이 돈 각도도 바로 나온다
   3) 시야각이 좁으면 돌 때 화면 가장자리가 가운데보다 덜 밀린다. 그 비율 κ(자리표가 맞으면 1)를 돈 각도와 함께 최소제곱으로 잰다
   4) 아주 빨리 돌 때는 맞는 시야각으로 폈을 때 잇닿은 두 장이 가장 잘 겹친다
   지난 십 초 동안 시야각이 어떻게 달라져 왔다고 보아야 이 모든 것에 가장 잘 맞는지를 장마다 다시 찾는다(비터비). 달라진 때를 놓쳤다가 나중에 알게 되어도 그때부터 잘못 잰 각도를 되짚어 고칠 수 있다. 눈(eye.js)의 메서드로 섞여 들어간다 */
const D = Math.PI / 180, SPAN = 38, GROW = 0.04, KEEP = 100, NO = -20, tilt = (p) => Math.max(-20, Math.min(20, Math.round(p / 3)));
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
// 도는 것(셋)과 확대(하나)만으로 점들의 움직임을 풀어 본다. 확대되는 장은 걷는 것으로 풀면 잘 풀리지 않는다. c: 봐줄 만한 어긋남
function fan(L, c) {
  let best = null; for (const e0 of [0, 0.12, -0.12]) {
    const p = [0, 0, 0, e0]; let n = 0; for (let it = 0; it < 7; it++) {
      const H = [0, 1, 2, 3].map(() => new Float64Array(5)), k = (it < 2 ? 6 : it < 4 ? 2.5 : 1) * c, add = (a, r) => { const q = (r / k) ** 2, w = 1 / (1 + q) ** 2; if (q < 1) n++; for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) H[i][j] += w * a[i] * a[j]; H[i][4] += w * a[i] * r; } }; n = 0;
      for (const [x, y, u, v] of L) { add([x * y, -(1 + x * x), y, x], u - x * y * p[0] + (1 + x * x) * p[1] - y * p[2] - x * p[3]); add([1 + y * y, -x * y, -x, y], v - (1 + y * y) * p[0] + x * y * p[1] + x * p[2] - y * p[3]); }
      for (let i = 0; i < 4; i++) H[i][i] += 1e-3; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const t = H[j][i] / H[i][i]; for (let q = i; q < 5; q++) H[j][q] -= t * H[i][q]; } const d = [0, 0, 0, 0]; for (let i = 3; i >= 0; i--) { let q = H[i][4]; for (let j = i + 1; j < 4; j++) q -= H[i][j] * d[j]; d[i] = q / H[i][i]; p[i] += d[i]; }
    } n /= 2 * L.length; if (!best || n > best.in) best = { w: p.slice(0, 3), e: p[3], in: n };
  } return best;
}
const MORE = 1.3, WALL = 2; // 벌어짐이 갑자기 시작됐다가 그쳤다면 조준일 때가 서너 배 흔하다. 벽 앞에서 시작됐으면 드물다
const SUM = [[0.3, -7], [0.45, -3.5], [0.55, -1], [0.65, 0.3], [0.75, 1], [0.85, 1.8], [0.92, 3], [1, 3.3], [1.06, 2.5], [1.2, 0.5], [1.32, -0.7], [1.6, -1.5], [2, -4]], PART = [[0.15, -3], [0.25, -1.5], [0.4, 0], [0.55, 1], [0.8, 1], [1.05, 0.8], [1.25, 0], [1.6, -1], [2, -3]];
const line = (P, x) => { const i = P.findIndex((p) => x <= p[0]); if (i < 1) return P[i ? P.length - 1 : 0][1]; const [a, b] = P[i - 1], [c, d] = P[i]; return b + ((d - b) * (x - a)) / (c - a); }; // 꺾은선에서 읽기
const flag = (B) => (!B ? 0 : B[0] > GROW ? 1 : B[1] < -GROW && B[2] < 0.02 ? -1 : 0); // 먼 것까지 모두 벌어졌나(1), 오므라들었나(-1). 걸을 때는 먼 것이 벌어지지 않고, 앞으로 가면서 오므라드는 일은 없다
const more = (B, b, d) => d * (B[1] - b[1]) > 0.045 || (d > 0 && B[0] - b[0] + B[1] - b[1] > 0.07); // 바로 앞 장 b 보다 뚜렷이 더 벌어졌나
const zoom = {
  // 지금 확대되는(풀리는) 중인가. 모두 거의 똑같이 벌어지고, 그것이 갑자기 시작됐을 때만. 벽으로 걸어갈 때에도 모두 벌어지지만 천천히 커진다
  grows(B) { const g = flag(B), b = this.zr[0]?.B; return !!g && B[2] - B[0] < 0.6 * Math.abs(B[1]) && (!!this.rn || !b || more(B, b, g)); },
  // 점들이 한가운데에서 벌어진(오므라든) 비율의 로그: [적은 쪽 20%, 가운데, 많은 쪽 20%]
  spread(L, S, z = 0) {
    const Z = S && S.in > 0.8 ? null : fan(L, 0.77 / this.f), by = Z && Z.in > (S?.in || 0) ? Z : S; if (!by || by.in < 0.45) return null; const V = [], [a, b, c] = by.w; for (const [x, y, u, v] of L) { const q = x * x + y * y; if (q > 0.05) V.push(((u - (x * y * a - (1 + x * x) * b + y * c)) * x + (v - ((1 + y * y) * a - x * y * b - x * c)) * y) / q); } if (V.length < 8) return null; V.sort((p, q) => p - q); return [0.2, 0.5, 0.8].map((q) => z + Math.log(Math.max(0.3, 1 + V[Math.floor(q * (V.length - 1))])));
  },
  // 확대되는 장은 그냥 겹쳐서는 맞지 않는다. 얼마나 확대됐다고 볼 때 가장 잘 겹치는지 찾는다. z: 비율의 로그. 먼저 두 가지로 넓게 보고, 나은 쪽 둘레만 다시 본다
  swell(Q, F) {
    const T = (this.VZ ||= {}), at = (z, g, r) => ({ ...this.shift(Q, this.wrap(F, this.ti, this.f * Math.exp(z), (T[this.zk + '/' + z] ||= [])), [0, 0], Math.max(-SPAN, g - r), Math.min(SPAN, g + r), -3, 3), z }), best = (L) => L.reduce((a, b) => (b.c > a.c ? b : a)), b = best([at(-0.14, 0, SPAN), at(0.14, 0, SPAN)]), x = Math.round((-b.yaw * D) / this.d); return best([b, at(b.z / 2, x, 5), at(b.z * 1.5, x, 5)]);
  },
  // 4) 잇닿은 두 장을 시야각마다 펴서 견준다
  whirl(Q, F, dyaw, ll) {
    const { kap, zk } = this, C = kap.map((_, k) => { const s = Math.sqrt(kap[k] / kap[zk]); this.lens(k); const X = Math.round((-dyaw * s * D) / this.d), t = tilt(Math.atan(Math.tan(this.pitch * D) * s) / D); return this.shift(this.wrap(Q, t, this.f, this.V), this.wrap(F, t, this.f, this.V), [0, 0], Math.max(-SPAN, X - 6), Math.min(SPAN, X + 6), -4, 4).c; }), m = Math.max(...C); this.lens(zk); if (m > 0.35) for (let k = 0; k < ll.length; k++) ll[k] += Math.max(-3, 12 * (C[k] - m));
  },
  /* 2) 앞의 그림 q(시야각 후보 j)와 지금 그림 F(후보 k)를 겹쳐 본다. 가까운 것은 걸으면서 어긋나므로 옆으로 다섯 토막마다 따로 재어, 맞는 토막들이 얼마나 되는지 본다.
     어림한 돈 각도 둘레에서 찾고, 고개가 달라졌으면 그 각도로 다시 펴서 한 번 더 본다. s: 맞는 정도(0~1), yaw·pitch: 그사이 돌고 고개를 든 각도 */
  same(q, F, j, k, turn) {
    const { CW, CH, zk, sets } = this; for (const i of [j, k, 0]) this.lens(i); const dg = this.d / D, V = (this.V2 ||= {}), pic = (c, t, i) => this.wrap({ c }, t, sets[i].f, (V[i] ||= [])), i0 = tilt(q.p), A = pic(q.c, i0, j), T = [0, 1, 2, 3].map(() => new Float64Array(5));
    const scan = (B, X0, X1, Y0, Y1, by) => { const oy = B.top - A.top, [ab, aa, bb, nn] = T, S = new Map(); let b = { s: 0, dx: 0, dy: 0 }; for (let dy = Y0; dy <= Y1; dy++) for (let dx = X0; dx <= X1; dx++) {
      const x0 = Math.max(0, -dx), x1 = Math.min(CW, CW - dx), y0 = Math.max(0, -dy - oy), y1 = Math.min(CH, CH - dy - oy), o = (dy + oy) * CW + dx; for (const t of T) t.fill(0); for (let y = y0; y < y1; y += by) for (let x = x0, p = y * CW + x0; x < x1; x++, p++) if (A.m[p] && B.m[p + o]) { const a = A.O[p], c = B.O[p + o], t = (((x + dx / 2) * 5) / CW) | 0; ab[t] += a * c; aa[t] += a * a; bb[t] += c * c; nn[t]++; }
      let n = 0, s = 0, w = 20; for (let t = 0; t < 5; t++) { n += nn[t]; if (nn[t] * by > 40) { const e = Math.sqrt(aa[t] * bb[t]); s += e * Math.max(0, ab[t] / (e + 1e-6)) ** 2; w += e; } } s = n * by < 200 ? 0 : Math.sqrt(s / w); S.set(dy * 256 + dx, s); if (s > b.s) b = { s, dx, dy }; }
      const l = S.get(b.dy * 256 + b.dx - 1), r = S.get(b.dy * 256 + b.dx + 1), c = l + r - 2 * b.s; b.x = b.dx + (c < -1e-6 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / c)) : 0); return b; };
    const X = Math.max(-34, Math.min(34, Math.round(-turn / dg))); let b = scan(pic(F.c, i0, k), Math.min(0, X) - 6, Math.max(0, X) + 6, -9, 9, 2), i = tilt((i0 + (b.dy * dg) / 3) * 3); b = i === i0 ? scan(pic(F.c, i0, k), b.dx - 2, b.dx + 2, b.dy - 1, b.dy + 1, 1) : scan(pic(F.c, i, k), b.dx - 3, b.dx + 3, -2, 2, 1); this.lens(zk); return { s: b.s, yaw: -b.x * dg, pitch: (i - i0) * 3 + b.dy * dg };
  },
  /* 1) 이번 장 me 에서 벌어짐(오므라듦)이 그쳤나. 그쳤으면 { q: 그 앞의 장, s: 걷느라 벌어진 만큼을 뺀 합, n: 벌어진 장 수, nul: 보지 못한 장 수 }
     먼 것까지 모두, 바로 앞 장보다 뚜렷이 더 벌어지면 시작이고, 벌어짐이 그 앞만큼으로 돌아오면 끝이다. 먼 것이 벌어지지 않은 듯 보이는 장도 둘까지는 넣는다(손에 든 총처럼 화면에 붙박인 점이 많을 때 그렇다) */
  ended(me) {
    const { B } = me, Z = this.zr, g = flag(B), R = this.rn; this.zr = [me, ...Z.slice(0, 3)]; if (!R) {
      if (!Z[0]?.B) return null; let i = 0; while (g && i < 2 && Z[i + 1]?.B && g * (Z[i].B[1] - Z[i + 1].B[1]) > 0.025) i++; if (!B || (g && more(B, Z[i].B, g))) this.rn = { q: Z[i], L: B ? [...Z.slice(0, i).map((z) => z.B[1]), B[1]] : [], d: g, nul: B ? 0 : 1, off: B ? 0 : 1, soft: 0 }; return null; }
    if (!B) { R.nul++; if (++R.off < 2 || R.L.length < 2) { if (R.nul > 14) this.rn = null; return null; } } // 벌어지다가 놓치고 말았으면 본 데까지만으로 따진다
    else { const e = B[1] - R.q.B[1], d = R.d || g || (Math.abs(e) > 0.06 ? Math.sign(e) : 0); R.off = 0; if (d && more(B, R.q.B, d) && (g === d || R.soft < 2) && R.L.length < 7) { R.L.push(B[1]); R.soft = g ? 0 : R.soft + 1; R.d = d; return null; } }
    this.rn = null; const { q, nul } = R, n = R.L.length; if (!n) return { q, dir: 0, s: 0, n, nul, L: [] }; const m = R.L.reduce((x, y) => x + y) / n, dir = Math.sign(m), part = (B) => dir < 0 && B[2] < 0.012 && B[1] < -0.02, C = [q.B, B].filter(Boolean); if (B && dir * (m - B[1]) < 0.04) return null;
    const calm = C.filter((B) => !part(B)).map((B) => B[1]); let b = calm.length ? calm.reduce((x, y) => x + y) / calm.length : 0; b = dir < 0 ? Math.max(-0.02, Math.min(0.08, b)) : Math.min(b, 0.5 * m); return { q, dir, s: (m - b) * n + C.filter(part).reduce((x, B) => x + B[1], 0), n, nul, gone: !B, L: R.L };
  },
  /* 막 그친 벌어짐이 시야각이 후보 j 에서 k 로 달라진 것일 그럴듯함 T(로그). 벽으로 뛰어가다 멈출 때에도 모두 벌어지므로 그것과 가려야 한다.
     벌어진 합이 그 둘 사이의 비율과 얼마나 맞는지(SUM: 다 보았을 때, PART: 보지 못한 장이 있을 때)와, 시야각이 달라졌다고 볼 때 그대로라고 볼 때보다 그림이 얼마나 더 잘 겹치는지를 더한다. 값들은 시험 영상에서 참과 거짓이 나온 비율이다 */
  change(E, F, Y) {
    const { kap, zk } = this, n = kap.length, turn = Y - E.q.Y, T = kap.map((_, j) => kap.map((_, k) => (j === k ? 0 : NO))), J = {}; if (E.n ? Math.abs(E.s) < 0.05 : E.gone) return null;
    const none = { s: 0, yaw: 0, pitch: 0 }, same = (j, k) => (E.gone || Math.abs(turn) > 60 ? none : this.same(E.q, F, j, k, turn)), C = same(zk, zk), log = { dir: E.dir, s: E.s, n: E.n, L: E.L, nul: E.nul, turn, zk, C0: C.s, C: [] }, wall = E.dir > 0 && flag(E.q.B) > 0, less = 1.5 * Math.max(0, E.n + E.nul - 5) + (wall ? WALL : 0); for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) { if (!j === !k) continue; const d = Math.log(kap[j] / kap[k]) / 2; if (E.dir * d < 0) continue; if (!E.dir && j !== zk) continue;
      const m = same(j, k); T[j][k] = (E.n ? line(E.nul ? PART : SUM, E.s / d) + MORE : -5) - less + Math.max(-4, Math.min(wall ? 0 : 6, 18 * (m.s - C.s - 0.12))) * Math.max(0, Math.min(1, (Math.max(m.s, C.s) - 0.3) / 0.3)); J[j * 3 + k] = m; log.C.push([j, k, m.s, m.yaw, m.pitch, T[j][k]]); }
    this.zev = log; return { T, J, q: E.q };
  },
  /* 점 L 과 풀이 S, 어림한 각도 g, 이번에 돌았다고 본 각도 dyaw, 그림 두 장, 벌어진 정도 B, 걷는 빠르기 v(m/s). 돌려줄 값: 지난 일을 다르게 보게 되었으면 { fix: 고칠 각도, found: 놓쳤던 것까지 다시 찾았나 }, 아니면 null
     zh: 지난 장들. ll 시야각마다 맞는 정도, T 이 장에서 달라졌을 그럴듯함, raw 자리표 u 로 잰 돈 각도, val 지금까지 친 각도, k 그렇다고 보는 시야각, from 어느 시야각에서 왔나 */
  zoom(L, S, g, dyaw, Q, F, B, v) {
    const { zh, kap, zk, sets } = this, n = kap.length, still = S?.dir == null, W1 = g.yaw * D + (S ? S.w[1] : 0), W0 = g.pitch * D + (S ? S.w[0] : 0), w = Math.hypot(W0, W1) / D, ll = new Array(n).fill(0), Y = this.Y + dyaw;
    if (S && L.length >= 12 && !flag(B) && w > (still ? 0.1 : 2)) { const K = kappa(L, S, W0, W1, 0.6 / this.f), q = ((still ? 1 : 3) * K.sd * kap[zk]) ** 2 + (still ? 0.07 : 0.35) ** 2 + (0.3 * (w / 8) ** 2) ** 2; for (let k = 0; k < n; k++) ll[k] = Math.log(Math.exp(-((K.k * kap[zk] - kap[k]) ** 2) / 2 / q) + (still ? 0.04 : 0.3)); } // 서 있을 때는 아주 정확하고, 걸을 때는 가까운 것들 때문에 흔들린다
    if (zk && v > 3.2) ll[0] += 0.3; if (Math.abs(dyaw) > 10) this.whirl(Q, F, dyaw, ll); // 조준한 채로는 뛰지 못한다
    const E = this.ended({ c: F.c, Y, p: this.pitch, B, n: this.n }), X = E && this.change(E, F, Y), cost = (j, k, X) => (j === k ? 0 : !j === !k ? NO : Math.max(-9, X ? X.T[j][k] : NO));
    const h = { ll, X, raw: dyaw, u: zk, val: dyaw, k: zk, n: this.n, from: [], v: [] }, P = zh.length ? zh.at(-1).v : kap.map((_, k) => (k ? -3 : 0)); for (let k = 0; k < n; k++) { let b = -1e9; for (let j = 0; j < n; j++) { const q = P[j] + cost(j, k, X); if (q > b) { b = q; h.from[k] = j; } } h.v[k] = b + ll[k]; } const top = Math.max(...h.v); h.v = h.v.map((x) => x - top); zh.push(h); if (zh.length > KEEP) zh.shift();
    // 가장 그럴듯한 흐름을 거꾸로 되짚고, 지금 믿고 있는 흐름보다 뚜렷이 나을 때만 바꾼다
    const N = zh.length, st = new Array(N); st[N - 1] = h.v.indexOf(0); for (let i = N - 1; i > 0; i--) st[i - 1] = zh[i].from[st[i]]; const score = (f) => { let s = zh[0].v[f(0)]; for (let i = 1; i < N; i++) s += zh[i].ll[f(i)] + cost(f(i - 1), f(i), zh[i].X); return s; }; let at = 0; while (at < N && st[at] === zh[at].k) at++; if (at === N || score((i) => st[i]) - score((i) => zh[i].k) < 1) return null;
    for (let k = 0; k < n; k++) if (!sets[k]) this.lens(k); const want = zh.map((h, i) => (h.raw * sets[h.u].f) / sets[st[i]].f), J = (i) => (i && st[i] !== st[i - 1] && zh[i].X ? zh[i].X.J[st[i - 1] * 3 + st[i]] : null); for (let i = 1; i < N; i++) { const m = J(i); if (!m) continue; let s = want[i]; const c = zh[i].n - zh[i].X.q.n - 1, f0 = sets[st[i - 1]].f, f1 = sets[st[i]].f; for (let k = i - 1, t = c; k >= 0 && t > 0; k--, t--) s += want[k] = (zh[k].raw * sets[zh[k].u].f) / (f0 + ((f1 - f0) * (t - 0.5)) / c); if (m.s > 0.6 && zh[i].X.q.n >= this.cut && Math.abs(m.yaw - s) < 4 + 0.6 * Math.abs(s)) want[i] += m.yaw - s; }
    let fix = 0; for (let i = 0; i < N; i++) { fix += want[i] - zh[i].val; zh[i].val = want[i]; zh[i].k = st[i]; } this.keys = this.keys.filter((k) => k.n < zh[at].n); const to = st[N - 1], f = sets[zk].f, m = J(N - 1); this.lens(to); if (to === zk) return { fix };
    this.pitch = m?.s > 0.4 ? X.q.p + m.pitch : Math.atan((Math.tan(this.pitch * D) * f) / this.f) / D; this.ti = tilt(this.pitch); this.g = [0, 0]; const { lut, CW, CH } = this, A = new Float32Array(CW * CH); for (let k = 0; k < A.length; k++) A[k] = F.c[lut[k]]; F.A = A; F.X = null; F.K = null; this.wrap(F, this.ti); return { fix, found: !!m && m.s > 0.6 };
  },
};
module.exports = { zoom, tilt, flag, fan };
