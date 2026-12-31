'use strict';
// 발밑 땅의 무늬 두 장을 겹쳐 보고 그사이 얼마나 걸었는지, 몇 도 돌았는지 잰다. 땅은 눈높이 아래 평평하다고 보고, 걸은 만큼과 돈 만큼을 바꿔 가며 가장 잘 겹치는 것을 고른다.
// 땅 화소를 작은 구역으로 나눠 구역마다 따로 견주므로 몇 구역이 울타리나 물건에 가려도 된다. 길이는 모두 눈높이(선 키에서 1.6 m)를 1로 친다.
const D = Math.PI / 180, BX = 8, NB = BX * 4, MAX = 720;

class Floor {
  constructor(w, h, fov) { this.w = w; this.h = h; this.f = h / 2 / Math.tan((fov / 2) * D); this.P = new Float32Array(MAX * 3); this.B = new Uint8Array(MAX); for (const k of ['ab', 'aa', 'bb', 'cn', 'c0']) this[k] = new Float64Array(NB); this.cand = new Int32Array(w * h); this.at = new Int32Array(MAX); this.n = 0; }
  // 잔무늬만 남긴다 (둘레 9×9 평균을 뺀다). I: 그림의 누적합
  high(b, I) {
    const { w, h } = this, O = new Float32Array(w * h), W = w + 1, R = 4;
    for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - R) * W, y1 = Math.min(h, y + R + 1) * W, n = y1 / W - y0 / W; for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1); O[y * w + x] = b[y * w + x] - (I[y1 + x1] - I[y0 + x1] - I[y1 + x0] + I[y0 + x0]) / ((x1 - x0) * n); } } return O;
  }
  // 옆으로 바뀌는 무늬만 남긴다. 문턱이나 턱처럼 옆으로 뻗은 줄은 어느 쪽으로 돌아도 겹쳐 보여 돈 각도를 잴 때 속인다
  across(b) { const { w, h } = this, O = new Float32Array(w * h), R = 4; for (let y = 0; y < h; y++) { const q = y * w; let s = 0, n = 0; for (let x = 0; x < R; x++) { s += b[q + x]; n++; } for (let x = 0; x < w; x++) { if (x + R < w) { s += b[q + x + R]; n++; } if (x - R - 1 >= 0) { s -= b[q + x - R - 1]; n--; } O[q + x] = b[q + x] - s / n; } } return O; }
  /* 걸으면 땅의 점들은 걷는 쪽에서 뻗어 나온 줄을 따라 밀린다. 그 줄을 따라 바뀌는 무늬만 남긴다. 차선이나 길 가장자리처럼 걷는 쪽으로 뻗은 선은 얼마를 걸어도 겹쳐 보여, 걸은 거리를 잴 때 속인다
     b: 그림, a: 걷는 쪽, t: 고개 각도, I: 이 화소들만. 없으면 땅으로 보이는 곳 모두(m: 가리개) */
  flow(b, a, t, I, m) {
    const { w, h, f } = this, cx = w / 2 - 0.5, cy = h / 2 - 0.5, v = Math.cos(a) * t, X = Math.sin(a) * Math.cos(v), Y = Math.sin(v), Z = Math.cos(a) * Math.cos(v), O = new Float32Array(I ? this.n : w * h), g = (x, y) => { x = x < 0 ? 0 : x > w - 1.01 ? w - 1.01 : x; y = y < 0 ? 0 : y > h - 1.01 ? h - 1.01 : y; const i = x | 0, j = y | 0, p = j * w + i, u = x - i, q = y - j; return (b[p] * (1 - u) + b[p + 1] * u) * (1 - q) + (b[p + w] * (1 - u) + b[p + w + 1] * u) * q; };
    const one = (p) => { const x = p % w, y = (p - x) / w; let dx = Z * (x - cx) - X * f, dy = Z * (y - cy) + Y * f; const l = 2 / (Math.hypot(dx, dy) + 1e-3); dx *= l; dy *= l; return b[p] - (g(x + dx, y + dy) + g(x - dx, y - dy) + g(x + 2 * dx, y + 2 * dy) + g(x - 2 * dx, y - 2 * dy)) / 4; };
    if (I) for (let i = 0; i < this.n; i++) O[i] = one(I[i]); else for (let p = Math.max(0, Math.floor(cy + Math.tan(t + 0.02) * f)) * w; p < w * h; p++) if (m[p]) O[p] = one(p); return O;
  }
  put(V) { for (let i = 0; i < this.n; i++) this.P[i * 3 + 2] = V[i]; }
  // 고개 각도 th(라디안)일 때 땅으로 보일 화소들을 고루 고른다. m: 가리개
  pick(A, m, th) {
    const { w, h, f, P, B, c0, cand } = this, st = Math.sin(th), ct = Math.cos(th), cx = w / 2 - 0.5, cy = h / 2 - 0.5; let c = 0, n = 0; for (let y = 4; y < h - 3; y++) if (st - ((y - cy) / f) * ct < -0.13) for (let x = 4 + (y & 1); x < w - 4; x += 2) if (m[y * w + x]) cand[c++] = y * w + x; c0.fill(0);
    for (let q = 0, s = Math.max(1, c / (MAX - 5)); q < c && n < MAX; q += s) { const k = cand[q | 0], x = k % w, y = (k - x) / w, i = n * 3, ny = (y - cy) / f, u = st - ny * ct, b = (u > -0.2 ? 0 : u > -0.3 ? 1 : u > -0.42 ? 2 : 3) * BX + Math.min(BX - 1, Math.floor((x / w) * BX)); P[i] = (x - cx) / f; P[i + 1] = ny; P[i + 2] = A[k]; this.at[n] = k; B[n++] = b; c0[b]++; } return (this.n = n);
  }
  // 겹치는 정도(0~1). s 걸은 거리, a 걸은 쪽, yaw 돈 각, t1/t2 앞뒤의 고개 각도(땅에서 잰). 모두 라디안
  score(F, m, s, a, yaw, t1, t2) {
    const { w, h, f, P, B, n, ab, aa, bb, cn, c0 } = this, sy = Math.sin(yaw), cyw = Math.cos(yaw), s1 = Math.sin(t1), c1 = Math.cos(t1), st = Math.sin(t2), ct = Math.cos(t2), cx = w / 2 - 0.5, cy = h / 2 - 0.5, tx = s * Math.sin(a), tz = s * Math.cos(a); ab.fill(0); aa.fill(0); bb.fill(0); cn.fill(0);
    for (let i = 0, k = 0; i < n; i++, k += 3) { const ny = P[k + 1], u = s1 - ny * c1; if (u > -0.04) continue; const l = -1 / u, X = P[k] * l - tx, Z = (c1 + ny * s1) * l - tz, z = X * sy + Z * cyw, cz = z * ct - st; if (cz < 0.1) continue; const g = f / cz, px = (X * cyw - Z * sy) * g + cx, py = (z * st + ct) * g + cy; if (px < 1 || py < 1 || px >= w - 2 || py >= h - 2) continue; const ix = px | 0, iy = py | 0, j = iy * w + ix; if (!m[j]) continue; const fx = px - ix, fy = py - iy, v = (F[j] * (1 - fx) + F[j + 1] * fx) * (1 - fy) + (F[j + w] * (1 - fx) + F[j + w + 1] * fx) * fy, q = P[k + 2], b = B[i]; ab[b] += q * v; aa[b] += q * q; bb[b] += v * v; cn[b]++; }
    let S = 0, W = 0; for (let b = 0; b < NB; b++) { if (c0[b] < 8) continue; W += c0[b]; if (cn[b] < 8) continue; const r = ab[b] / (Math.sqrt(aa[b] * bb[b]) + cn[b] * 1.5); if (r > 0.25) S += cn[b] * (r - 0.25); } return W ? S / W / 0.75 : 0;
  }
  // 돈 각도를 알 때 걸은 거리를 찾는다. 비탈일 수 있으니 땅이 기운 만큼(g, 도)도 둘레에서 같이 찾는다
  dist(F, m, a, yaw, t1, t2, max, g0 = 0) {
    const N = 12, at = (s, g) => this.score(F, m, s, a, yaw, t1 + g * D, t2 + g * D) - 0.004 * Math.abs(g - g0) - 0.0015 * Math.abs(g); let b = { q: -1, s: 0, g: g0 }, R = null; for (const g of [g0, g0 - 4, g0 + 4]) { const L = []; for (let i = 0; i <= N; i++) { const q = at((max * i) / N, g); L.push(q); if (q > b.q) { b = { q, s: (max * i) / N, g }; R = L; } } }
    if (b.q <= 0) return b; for (const [h, e] of [[max / N / 2, 2], [max / N / 4, 1]]) for (let k = 0; k < 2; k++) { let up = false; for (const [x, y] of [[h, 0], [-h, 0], [0, e], [0, -e]]) { const s = b.s + x; if (s < 0) continue; const q = at(s, b.g + y); if (q > b.q) { b = { q, s, g: b.g + y }; up = true; } } if (!up) break; } return b;
  }
  // 돈 각도와 고개 움직임까지 같이 다듬는다. sy, sp: 그 둘을 못 믿는 정도(도), dy, dp: 처음에 놓아 볼 어긋남(도)
  fit(F, m, a, yaw, t1, t2, max, { sy = 4, sp = 1.2, g = 0, dy = [0], dp = [0] }) {
    const at = (x) => (x[0] < 0 || x[0] > max * 1.1 || Math.abs(x[2]) > 14 ? -1 : this.score(F, m, x[0], a, yaw + x[1] * D, t1 + x[2] * D, t2 + (x[2] + x[3]) * D) - 0.02 * (Math.min(9, (x[1] / sy) ** 2) + Math.min(9, (x[3] / sp) ** 2)) - 0.0006 * x[2] ** 2); const N = 8; let b = null; for (const p of dp) for (const d of dy) for (let i = 0; i <= N; i++) { const x = [(max * i) / N, d, g, p], q = at(x); if (!b || q > b.q) b = { q, x }; }
    const st = [max / N / 2, 1.6, 4, 0.8]; for (let it = 0; it < 16; it++) { let up = false; for (const k of [0, 1, 3, 2]) for (const e of [1, -1]) { const x = [...b.x]; x[k] += e * st[k]; const q = at(x); if (q > b.q + 1e-5) { b = { q, x }; up = true; break; } } if (!up) { for (let k = 0; k < 4; k++) st[k] /= 2; if (st[1] < 0.15) break; } }
    const [s, dyaw, slope, nod] = b.x; return { q: this.score(F, m, s, a, yaw + dyaw * D, t1 + slope * D, t2 + (slope + nod) * D), s, dyaw, nod, g: slope, f: b.q };
  }
}
module.exports = { Floor };
