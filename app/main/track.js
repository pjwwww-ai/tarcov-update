'use strict';
// 스크린샷을 찍지 않는 동안의 위치를 짐작한다. 출발 자리, 이동 글쇠, 마우스가 돈 만큼을 이어 붙이고 지도에서 갈 수 없는 길을 지워 나간다(입자 필터).
// 좌표는 게임 좌표(x, z)와 게임의 yaw(도, 0 이면 +z, 90 이면 +x). 정확한 위치(스크린샷, 기록)가 들어오면 거기로 모으고 걸음 빠르기와 마우스 감도를 배운다.
const D2R = Math.PI / 180, YAW = 0.125; // 감도 1 일 때 마우스 한 칸에 도는 각도
const BASE = { walk: 3.2, sprint: 5.2 }; // m/s. 배우기 전 처음 값
const PACE = [0, 1.4, BASE.walk, BASE.sprint]; // 화면으로만 볼 때의 걸음: 멈춤, 천천히, 걷기, 달리기
const TUNE = { sig: 0.4, floor: 0.35, pri: [0.3, 0.05, 0.42, 0.23], pow: 2.5, swap: 0.7 }; // 가짜 영상 다섯 편으로 맞춘 값
const SEEN = { known: 0.12, vary: 0.2, own: 0.08, sig: 0.28, pull: 6, low: 0.08 }; // 땅 무늬로 잰 빠르기: 믿을 만큼 겹친 정도, 토막마다·판마다의 어긋남. 벽으로 방향을 고를 때의 세기와, 견줄 만한 벽이 없다고 볼 정도
const BLIND = 0.4; // 놓친 뒤로 전에 본 풍경을 끝내 되찾지 못했을 때, 어느 쪽을 보는지 아예 모르는 것으로 칠 몫
const POSE = { stand: 1, crouch: 0.6, prone: 0.22 };
const rnd = Math.random, gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

// 걷기 격자: 맵 파일(.tnm)의 머리와 nav 칸만 쓴다
class Grid {
  constructor(head, cells) { const n = head.nav; Object.assign(this, { w: n.w, h: n.h, r: n.r, x0: head.x0, z0: head.z0, g: cells, size: n.w * n.h, levels: n.levels || [null] }); }
  at(x, z, l = 0) { const i = Math.floor((-x - this.x0) / this.r), j = Math.floor((z - this.z0) / this.r); return i < 0 || j < 0 || i >= this.w || j >= this.h ? 0 : this.g[l * this.size + j * this.w + i]; }
  lay(level) { const i = this.levels.indexOf(level); return i < 0 ? Math.max(0, this.levels.indexOf(1)) : i; }
  // 그 도형 안의 칸들을 고친다. put(칸, 가장자리인지) 가 새 값
  fill(rings, put) {
    const X = [], R = this.r; let lo = 1e9, hi = -1e9; for (const q of rings) for (let i = 1; i < q.length; i += 2) { lo = Math.min(lo, q[i]); hi = Math.max(hi, q[i]); }
    const span = (j) => { const z = (this.z0 + (j + 0.5) * R) * 10, C = []; for (const q of rings) for (let i = 0, n = q.length / 2, k = n - 1; i < n; k = i++) { const a = q[i * 2 + 1], b = q[k * 2 + 1]; if (a > z !== b > z) C.push(q[i * 2] + ((z - a) * (q[k * 2] - q[i * 2])) / (b - a)); } return C.sort((a, b) => a - b); };
    const j0 = Math.max(0, Math.floor((lo / 10 - this.z0) / R)), j1 = Math.min(this.h - 1, Math.floor((hi / 10 - this.z0) / R)), I = new Set(); for (let j = j0; j <= j1; j++) { const C = span(j); for (let k = 0; k + 1 < C.length; k += 2) for (let i = Math.max(0, Math.ceil((C[k] / 10 - this.x0) / R - 0.5)); i <= Math.min(this.w - 1, Math.floor((C[k + 1] / 10 - this.x0) / R - 0.5)); i++) I.add(j * this.w + i); }
    for (const q of I) X.push([q, !(I.has(q - 1) && I.has(q + 1) && I.has(q - this.w) && I.has(q + this.w))]); for (const [q, edge] of X) this.g[q] = put(this.g[q], edge);
  }
  // 그 칸이 얼마나 좁은지: 둘레 열여섯 쪽 가운데 3 m 넘게 트인 쪽이 적을수록 크다(0 은 사방이 트임). 좁은 길을 벽에 안 걸리고 지나갔다면 우연이 아니다
  tight(k) { const T = (this.T ||= new Uint8Array(this.g.length)); if (!T[k]) { const l = Math.floor(k / this.size), q = k - l * this.size, i = q % this.w, j = (q - i) / this.w; let n = 0; for (let a = 0; a < 16; a++) { const x = Math.cos((a * Math.PI) / 8), z = Math.sin((a * Math.PI) / 8); let ok = true; for (let s = 1; ok && s * this.r <= 3; s++) { const u = Math.round(i + x * s), v = Math.round(j + z * s); ok = u >= 0 && v >= 0 && u < this.w && v < this.h && FREE(this.g[l * this.size + v * this.w + u]); } if (ok) n++; } T[k] = 1 + n; } return TIGHT[T[k] - 1]; }
  // 층을 잇는 계단마다 6 m 안에서 걸어 닿는 칸들: 칸 -> [넘어갈 층, 계단 칸, 1초에 넘어가 볼 몫]
  mouths() {
    const M = new Map(), { w, size, g } = this; for (let l = 0; l < this.levels.length; l++) for (const d of [-1, 1]) { const t = l + d; if (t < 0 || t >= this.levels.length) continue; let Q = []; for (let q = 0; q < size; q++) { const c = g[l * size + q]; if (c < 7 || c > 9 || c === (d < 0 ? 8 : 9) || !STEP(g[t * size + q], d > 0)) continue; Q.push([q, q]); }
      const seen = new Map(Q); for (let n = 0; n * this.r <= DEEP.far && Q.length; n++) { const N = [], p = (d > 0 ? DEEP.down : DEEP.rise) * Math.exp((-n * this.r) / DEEP.near); for (const [q, s] of Q) { const k = l * size + q; if (!(M.get(k)?.[2] >= p)) M.set(k, [t, s, p]); for (const e of [q - 1, q + 1, q - w, q + w]) if (!seen.has(e) && FREE(g[l * size + e])) { seen.set(e, s); N.push([e, s]); } } Q = N; } } return M;
  }
}
const FREE = (c) => c > 0 && c < 20; // 걸을 수 있는 칸
const TIGHT = Array.from({ length: 17 }, (_, n) => Math.log(16 / Math.max(1, n)));
const SOFT = { 20: 0.985, 30: 0.98, 43: 0.5, 50: 0.95 }; // 바위, 물, 문 자리를 모르는 벽, 지뢰: 지도가 거칠어서 막지는 않고 덜 그럴듯하게만 본다
const STEP = (c, up) => c === 5 || c === 7 || c === (up ? 8 : 9); // 계단으로 넘어가 설 수 있는 칸. 길찾기(nav.js)와 같은 규칙
const DEEP = { down: 2.5, rise: 0.4, keen: 0.2, near: 2.5, far: 6 }; // 흉내 낸 걷기 120판으로 맞춘 값. 리저브: 계단 어귀에서 1초에 내려가 보고 올라가 보는 몫. 땅 위는 막는 벽이 적어 무엇이든 맞아 보이므로 올라가는 쪽을 아낀다. keen: 좁은 길에 맞게 1 m 걸을 때마다 믿음을 더하는 정도. near, far: 어귀로 치는 거리(m)

const NONE = new Uint8Array(72);
// 벽이 뻗은 쪽들. 1 m 칸마다 거기 있는 벽의 방위(2도 단위 1~90, 0 은 벽이 없음)를 적어 두고, 어느 자리에서 둘러볼 때 어느 쪽에 어떤 벽이 보이는지는 그때그때 셈해 둔다
class Walls {
  // L: [x1, z1, x2, z2] 게임 좌표의 벽들
  constructor(L, far = 140) {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const s of L) { x0 = Math.min(x0, s[0], s[2]); x1 = Math.max(x1, s[0], s[2]); z0 = Math.min(z0, s[1], s[3]); z1 = Math.max(z1, s[1], s[3]); } this.x0 = x0 - 2; this.z0 = z0 - 2; this.w = Math.max(1, Math.ceil(x1 - x0 + 4)); this.h = Math.max(1, Math.ceil(z1 - z0 + 4)); this.g = new Uint8Array(this.w * this.h); this.far = far; this.C = new Map(); this.n = L.length;
    for (const s of L) { const dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz); if (!(l > 0)) continue; const a = (((Math.atan2(dx, dz) / D2R) % 180) + 180) % 180, k = 1 + (Math.round(a / 2) % 90); for (let t = 0; t <= l; t += 0.4) this.g[Math.floor(s[1] + (dz * t) / l - this.z0) * this.w + Math.floor(s[0] + (dx * t) / l - this.x0)] = k; }
  }
  // 맵 파일의 머리에서: 건물 벽과 울타리. 1 m 가 안 되는 짧은 벽은 빼놓는다
  static of(m) { const L = [], line = (r, shut) => { for (let i = 0; i + 1 < r.length / 2 + (shut ? 1 : 0); i++) { const a = i * 2, b = ((i + 1) * 2) % r.length, s = [-r[a] / 10, r[a + 1] / 10, -r[b] / 10, r[b + 1] / 10]; if (Math.hypot(s[2] - s[0], s[3] - s[1]) > 1) L.push(s); } }; for (const b of m.buildings || []) for (const r of b.r) line(r, true); for (const f of m.fences || []) line(f, false); return L.length ? new Walls(L) : null; }
  // 깊은 지하가 있는 맵(리저브): 땅 위는 건물과 울타리, 지하는 층마다의 벽
  static deep(m, levels) { const Q = levels.map((l) => (l == null ? Walls.of(m) : Walls.of({ buildings: m.floors.find((f) => f.level === l)?.walls }))); return Q.some(Boolean) ? { view: (x, z, l) => Q[l]?.view(x, z) || NONE } : null; }
  // 실내 맵: 걷기 격자에서 걸을 수 있는 칸과 없는 칸의 경계가 2 m 넘게 곧은 곳을 벽으로 본다. 층마다 따로 둔다
  static grid(G) {
    const { w, h, r } = G, min = Math.round(2 / r), Q = G.levels.map((_, l) => { const L = [], free = (i, j) => i >= 0 && j >= 0 && i < w && j < h && FREE(G.g[l * w * h + j * w + i]), X = (i) => -(G.x0 + i * r), Z = (j) => G.z0 + j * r; const scan = (A, B, cell, put) => { for (let a = 0; a < A - 1; a++) for (let b = 0, s = 0, from = 0; b <= B; b++) { const p = b < B && cell(a, b), q = b < B && cell(a + 1, b), e = p === q ? 0 : p ? 1 : 2; if (e === s) continue; if (s && b - from >= min) L.push(put(a + 1, from, b)); s = e; from = b; } }; scan(h, w, (a, b) => free(b, a), (a, p, q) => [X(p), Z(a), X(q), Z(a)]); scan(w, h, (a, b) => free(a, b), (a, p, q) => [X(a), Z(p), X(a), Z(q)]); return L.length ? new Walls(L, 40) : null; });
    return Q.some(Boolean) ? { view: (x, z, l) => Q[l]?.view(x, z) || NONE } : null;
  }
  // (x, z) 에서 5도마다 처음 만나는 벽의 방위
  view(x, z) {
    const a = Math.round(x / 2), b = Math.round(z / 2), k = a * 65536 + b; let T = this.C.get(k); if (T) return T; if (this.C.size > 6000) this.C.clear(); T = new Uint8Array(72); const { g, w, h } = this, X = a * 2 - this.x0, Z = b * 2 - this.z0;
    for (let q = 0; q < 72; q++) { const sx = Math.sin(q * 5 * D2R) * 0.8, sz = Math.cos(q * 5 * D2R) * 0.8; let px = X + sx, pz = Z + sz; for (let t = 0.8; t < this.far; t += 0.8, px += sx, pz += sz) if (px >= 0 && pz >= 0 && px < w && pz < h) { const v = g[(pz | 0) * w + (px | 0)]; if (v) { T[q] = v; break; } } } this.C.set(k, T); return T;
  }
}
class Tracker {
  constructor(grid, know = {}, n = 900) {
    this.G = grid; this.n = n; this.know = { gain: 1, walk: 1, sprint: 1, see: 1.35, pace: 1, runs: 0, ...know }; for (const k of ['x', 'z', 'off', 'gain', 'kw', 'ks', 'kv', 'st', 'cap', 'w']) this[k] = new Float64Array(n); for (const k of ['run', 'lv', 'src']) this[k] = new Uint8Array(n);
    this.turn = 0; this.on = false; this.pose = 'stand'; this.slow = false; this.level = 1; this.aim = false; this.moved = 0; this.sinceFix = 0;
  }
  prior(i) { const k = this.know, s = k.runs > 2 ? 0.035 : k.runs ? 0.06 : 0.13; this.gain[i] = k.gain * (1 + gauss() * (k.runs > 2 ? 0.012 : 0.035)); this.kw[i] = k.walk * Math.exp(gauss() * s); this.ks[i] = k.sprint * Math.exp(gauss() * s); this.kv[i] = k.pace * Math.exp(gauss() * (k.runs > 2 ? SEEN.own / 2 : SEEN.own)); this.cap[i] = 100 + rnd() * 70; this.st[i] = this.cap[i]; this.run[i] = 0; }
  // 출발 자리 후보들: [{x, z, yaw(모르면 null), level, p(그럴듯함), r(자리가 어긋났을 만큼 m), dy(방향이 어긋났을 만큼 도)}]
  begin(spots) {
    const P = spots.map((s) => s.p ?? 1), sum = P.reduce((a, b) => a + b, 0); this.turn = 0; this.moved = 0; this.sinceFix = 0; this.pose = 'stand'; this.slow = false; this.level = 1; this.aim = false; this.off0 = null; this.dir = null; this.on = spots.length > 0; this.at = null; let j = 0, c = P[0]; const u0 = rnd();
    for (let i = 0; i < this.n; i++) { const u = ((i + u0) / this.n) * sum; while (u > c && j < spots.length - 1) c += P[++j]; const s = spots[j]; this.x[i] = s.x + gauss() * (s.r ?? 0.5); this.z[i] = s.z + gauss() * (s.r ?? 0.5); this.off[i] = s.yaw == null ? rnd() * 360 : s.yaw + gauss() * (s.dy ?? 5); this.lv[i] = this.G.lay(s.level ?? 1); this.src[i] = j < 255 ? j : 255; this.w[i] = 1 / this.n; this.prior(i); }
  }
  // 정확한 위치. yaw 를 모르면 null. r: 지도에서 손으로 짚은 자리처럼 그만큼(m) 어긋날 수 있음
  fix(p) {
    const R = p.r || 0.3, s = Math.max(3, this.sinceFix * 0.03, (p.r || 0) * 1.5), had = this.on && this.moved > 0, was = had ? this.get() : null; let sum = 0; if (had) for (let i = 0; i < this.n; i++) { const d2 = (this.x[i] - p.x) ** 2 + (this.z[i] - p.z) ** 2, dy = p.yaw == null ? 0 : wrap(this.off[i] + this.turn * this.gain[i] - p.yaw); sum += this.w[i] *= Math.exp(-d2 / (2 * s * s) - (dy * dy) / 72); } // was: 찍기 바로 전의 짐작
    const good = had && sum > 1e-9; if (good) { for (let i = 0; i < this.n; i++) this.w[i] /= sum; if (!p.r) this.learn(); this.draw(); } else for (let i = 0; i < this.n; i++) this.prior(i);
    for (let i = 0; i < this.n; i++) { this.x[i] = p.x + gauss() * R; this.z[i] = p.z + gauss() * R; this.off[i] = p.yaw == null ? (good ? this.off[i] : rnd() * 360) : p.yaw - this.turn * this.gain[i] + gauss() * 0.7; this.w[i] = 1 / this.n; this.lv[i] = this.G.lay(p.level ?? 1); this.src[i] = 0; }
    this.on = true; this.off0 = null; this.sinceFix = 0; this.moved = 0; return { good, was };
  }
  learn() { // 살아남은 입자들의 평균으로 걸음과 감도를 배운다
    if (this.sinceFix < 40) return; const k = this.know, m = (A) => { let s = 0; for (let i = 0; i < this.n; i++) s += this.w[i] * A[i]; return s; }; const r = 1 / Math.min(8, k.runs + 1.5); const mix = (a, b, lo, hi) => Math.min(hi, Math.max(lo, a + (b - a) * r));
    k.gain = mix(k.gain, m(this.gain), 0.6, 1.4); if (this.walked > 25) k.walk = mix(k.walk, m(this.kw), 0.5, 1.7); if (this.ran > 25) k.sprint = mix(k.sprint, m(this.ks), 0.5, 1.7); if (this.paced > 25) k.pace = mix(k.pace, m(this.kv), 0.7, 1.4); k.runs++; this.walked = this.ran = this.paced = 0;
  }
  /* 한 토막(dt 초)의 움직임: dx 마우스가 오른쪽으로 간 칸 × 감도, f/s 앞뒤·좌우(-1, 0, 1), sprint: 'on' 눌러서 시작, 'hold' 누르고 있음, null */
  step({ dt, dx = 0, f = 0, s = 0, press = false, hold = null, still = false }) {
    if (!this.on) return; const { n, G } = this; this.turn += dx * YAW; if (still) f = s = 0; const go = f || s, a0 = go ? Math.atan2(s, f) / D2R : 0, side = f > 0 ? (s ? 0.96 : 1) : f < 0 ? 0.78 : 0.86; const mul = POSE[this.pose] * (this.slow ? 0.34 : 0.35 + 0.65 * this.level) * (this.aim ? 0.62 : 1); let far = 0, fast = 0;
    for (let i = 0; i < n; i++) {
      if (hold != null) this.run[i] = hold && f > 0 && this.st[i] > 2 ? 1 : 0; else if (press && f > 0) this.run[i] = this.run[i] ? (rnd() < 0.6 ? 0 : 1) : rnd() < 0.94 && this.st[i] > 8 ? 1 : 0; if (this.run[i] && (f <= 0 || this.st[i] <= 0)) this.run[i] = 0;
      this.st[i] = this.run[i] ? this.st[i] - 4.2 * dt : Math.min(this.cap[i], this.st[i] + (go ? 2.6 : 4.5) * dt); if (!go) continue;
      const v = this.run[i] ? BASE.sprint * this.ks[i] : BASE.walk * this.kw[i] * side * mul, d = v * dt; far += d; fast += this.run[i] ? d : 0; this.hop(i, (this.off[i] + this.turn * this.gain[i] + a0) * D2R, d, dt);
    }
    this.sum(far / n, fast / n);
  }
  /* 화면에서 본 곧은 선들의 방위(W: 띠 12 × 칸 60 과 띠마다의 합)와 그 자리에서 보일 벽들의 방위(M)를 견줘 보는 쪽을 바로잡는다. fov: 화면이 옆으로 담는 각도.
     방향만 고른다: 가까이(8 m) 모인 입자들끼리만 견줘, 벽이 더 많은 먼 자리로 끌려가지 않게 한다. 거의 그대로인 화면은 같은 증거이므로 조금만 친다 */
  walls(W, M, fov) {
    if (!this.on || !M) return; const { n } = this, C = 12, B = 60, o = C * B, bg = 5 / 180, dA = fov / C; let all = 0; for (let c = 0; c < C; c++) all += W[o + c]; const N = all + 1200, R = new Float64Array(n), G = new Map(), K = new Int32Array(n); let top = 0;
    for (let i = 0; i < n; i++) { const yaw = this.off[i] + this.turn * this.gain[i], T = M.view(this.x[i], this.z[i], this.lv[i]); let q = 0; for (let c = 0; c < C; c++) { const w = W[o + c]; if (!w) continue; let s = Math.round((yaw + (c + 0.5) * dA - fov / 2) / 5) % 72; if (s < 0) s += 72; const k = T[s]; if (!k) continue; let p = (((k - 1) * 2 - yaw) % 180) / 180; if (p < 0) p += 1; const f = p * B - 0.5, b = Math.floor(f), t = f - b; q += W[c * B + ((b + B) % B)] * (1 - t) + W[c * B + ((b + 1) % B)] * t - bg * w; } R[i] = q / N; if (R[i] > top) top = R[i]; }
    this.fit = top; if (top < SEEN.low) return; const now = [this.turn, this.sinceFix], was = this.at || [1e9, 0], k = SEEN.pull * Math.min(1, 0.1 + Math.abs(now[0] - was[0]) / 4 + Math.abs(now[1] - was[1]) / 0.6) * Math.min(1, all / 4800); this.at = now;
    for (let i = 0; i < n; i++) { K[i] = Math.floor(this.x[i] / 8) * 65536 + Math.floor(this.z[i] / 8); const q = G.get(K[i]); if (!q) G.set(K[i], [this.w[i], R[i], 0]); else { q[0] += this.w[i]; if (R[i] > q[1]) q[1] = R[i]; } } for (let i = 0; i < n; i++) { const q = G.get(K[i]); q[2] += this.w[i] *= Math.exp(k * (R[i] - q[1])); } let sq = 0; for (let i = 0; i < n; i++) { const q = G.get(K[i]); this.w[i] = q[2] > 0 ? (this.w[i] / q[2]) * q[0] : 0; sq += this.w[i] * this.w[i]; } if (sq * n > 2) this.draw();
  }
  // 입자 하나를 h 쪽으로 d 만큼 옮긴다. 벽이면 미끄러지고, 드물게는 뚫고 지나간다(지도에 없는 문이나 틈일 수도 있다)
  hop(i, h, d, dt) {
    const { G } = this, mx = Math.sin(h) * d, mz = Math.cos(h) * d, L = this.lv[i], x = this.x[i], z = this.z[i], c = G.at(x + mx, z + mz, L);
    if (FREE(c)) { this.x[i] = x + mx; this.z[i] = z + mz; if (G.levels.length > 1) this.climb(i, L, c, d, dt); return; }
    if (SOFT[c]) { this.x[i] = x + mx * 0.8; this.z[i] = z + mz * 0.8; this.w[i] *= Math.pow(SOFT[c], dt * 10); return; }
    const was = G.at(x, z, L); if (!FREE(was) && !SOFT[was]) { this.x[i] = x + mx; this.z[i] = z + mz; this.w[i] *= Math.pow(0.8, dt * 10); return; } // 이미 벽 안이면 빠져나오게
    const slip = (m) => Math.pow(G.mouth ? Math.pow(0.93, Math.max(0.2, 1 - Math.abs(m) / d)) : 0.985, dt * 10); // 깊은 지하: 벽에 막혀 못 간 만큼 덜 그럴듯하게
    if (FREE(G.at(x + mx, z, L))) { this.x[i] = x + mx; this.w[i] *= slip(mx); } else if (FREE(G.at(x, z + mz, L))) { this.z[i] = z + mz; this.w[i] *= slip(mz); }
    else if (rnd() < dt * 1.2) { this.x[i] = x + mx; this.z[i] = z + mz; this.w[i] *= 0.35; } else this.w[i] *= Math.pow(0.93, dt * 10);
  }
  // 계단 칸에 있으면 가끔 다른 층으로 넘어가 본다. 깊은 지하가 있는 맵은 계단 어귀에서도(건물 안의 길을 몰라서 계단을 정확히 밟지 못한다)
  climb(i, L, c, d, dt) {
    const { G } = this; if (G.mouth) { const k = L * G.size + Math.floor((this.z[i] - G.z0) / G.r) * G.w + Math.floor((-this.x[i] - G.x0) / G.r), m = G.mouth.get(k); this.w[i] *= 1 + DEEP.keen * d * G.tight(k); if (m && rnd() < dt * m[2]) { this.lv[i] = m[0]; this.x[i] = -(G.x0 + ((m[1] % G.w) + rnd()) * G.r); this.z[i] = G.z0 + (Math.floor(m[1] / G.w) + rnd()) * G.r; } return; }
    if (c < 7 || c > 9 || rnd() >= dt * 0.35) return; const l = L + (c === 8 ? 1 : c === 9 || rnd() < 0.5 ? -1 : 1); if (l >= 0 && l < G.levels.length && STEP(G.at(this.x[i], this.z[i], l), l > L)) this.lv[i] = l;
  }
  // 한 토막이 끝난 뒤: 간 거리를 적고 무게를 고르게 한다
  sum(far, fast) { const { n } = this; this.moved += far; this.sinceFix += far; this.walked = (this.walked || 0) + far - fast; this.ran = (this.ran || 0) + fast; let sum = 0, sq = 0; for (let i = 0; i < n; i++) sum += this.w[i]; if (!(sum > 0)) { this.w.fill(1 / n); sum = 1; } for (let i = 0; i < n; i++) { this.w[i] /= sum; sq += this.w[i] * this.w[i]; } if (1 / sq < n * 0.5) this.draw(); }
  /* 화면 그림에서 본 한 토막(dt 초). dyaw 오른쪽으로 돈 각도, sure 그 각도가 맞을 그럴듯함(0~1), lost 놓침, fix 놓쳤던 것을 되찾아 더할 각도, drop 되찾기를 그만둠, see 움직인 쪽을 믿을 만함, half 땅 무늬로 알아낸 쪽, dir 그쪽(보는 쪽에서 잰 도, null 이면 멈춤), v 땅이 밀린 빠르기(m/s, 모르면 0), fq 땅 무늬가 겹친 정도(그만큼 v 가 정확하다), move 밀린 정도(화소) */
  sight({ dt, dyaw = 0, sure = 1, lost = false, fix = null, drop = false, see = true, half = false, dir = null, v = 0, fq = 0, move = 9 }) {
    if (!this.on) return; const { n } = this, s1 = Math.sqrt(dt * 10) * (0.1 + 0.012 * Math.abs(dyaw)) + (see ? 0 : half ? 0.5 : 1), saw = see || half; this.turn += dyaw; if (saw) this.dir = dir; const go = saw ? dir : this.dir ?? null, know = saw && fq > SEEN.known && v > 0, ahead = go != null && Math.abs(go) <= 50; if (lost && !this.off0) this.off0 = this.off.slice(); if (fix != null) { this.turn += fix; if (this.off0) for (let i = 0; i < n; i++) this.off[i] = this.off0[i] + gauss() * 2; } if (fix != null || drop) this.off0 = null; if (drop) for (let i = 0; i < n; i++) if (rnd() < BLIND) this.off[i] += rnd() * 360;
    // 네 가지 걸음(멈춤, 천천히, 걷기, 달리기)이 지금 그림에 얼마나 맞는가. 제자리에서 돌기만 해도 조금은 밀려 보인다
    const q = this.tune || TUNE, f = (s) => { const r = Math.log(v / (s * (know ? 1 : this.know.see))) / (know ? SEEN.sig : q.sig); return q.floor + Math.exp((-r * r) / 2); }, small = move < 0.6 ? 1 : move < 1.2 ? 0.5 : 0, L = !see && !know ? null : go == null ? [1, 0.12, 0.04, 0.02] : v > 0.9 ? [0.05, f(PACE[1]), f(PACE[2]), ahead ? f(PACE[3]) : 0.02] : v > 0 ? [0.5 + 0.4 * small, 0.6, 0.25, ahead ? 0.15 : 0.02] : [0.1 + 0.6 * small, 0.5, 0.9 - 0.5 * small, ahead ? 0.9 - 0.5 * small : 0.02];
    const R = q.pri, T = L && L[0] * R[0] + L[1] * R[1] + L[2] * R[2] + L[3] * R[3], top = L && Math.max(...L), W = L && L.map((x) => Math.pow(x, q.pow * dt)), swap = L && L.map((x) => 1 - Math.exp(-(q.swap + 5 * Math.max(0, 0.4 - x / top)) * dt)); let far = 0, fast = 0;
    for (let i = 0; i < n; i++) {
      this.off[i] += gauss() * s1; if (rnd() < 0.005) this.off[i] += gauss() * 2; if (sure < 1 && rnd() > (lost ? 0.65 : sure)) this.off[i] += rnd() < 0.5 ? gauss() * 5 - dyaw : gauss() * 40;
      if (L) { if (rnd() < swap[this.run[i]]) { let u = rnd() * T; this.run[i] = (u -= L[0] * R[0]) < 0 ? 0 : (u -= L[1] * R[1]) < 0 ? 1 : (u -= L[2] * R[2]) < 0 ? 2 : 3; } this.w[i] *= W[this.run[i]]; }
      const m = this.run[i]; this.st[i] = m === 3 ? this.st[i] - 4.2 * dt : Math.min(this.cap[i], this.st[i] + 2.8 * dt); if (m === 3 && this.st[i] <= 0) this.run[i] = 2; if (!m && !(know && v > 0.9)) continue;
      const u = rnd(), a0 = go == null ? 0 : u < 0.9 ? go : u < 0.97 ? go + (rnd() < 0.5 ? 45 : -45) : 0, side = go == null || Math.abs(go) < 50 ? 1 : Math.abs(go) > 130 ? 0.78 : 0.86, d = (know ? v * this.kv[i] * Math.exp(gauss() * SEEN.vary) : PACE[m] * (m === 3 ? this.ks[i] : this.kw[i] * side)) * dt; far += d; if (m === 3) fast += d; this.hop(i, (this.off[i] + this.turn * this.gain[i] + a0 + gauss() * 4) * D2R, d, dt);
    }
    this.flow = (this.flow || 0) + (see && go != null && v > 0.3 ? v * dt : 0); if (know) this.paced = (this.paced || 0) + far / n; this.sum(far / n, fast / n);
  }
  // 그럴듯한 입자를 더 많이 남기고 조금씩 흩는다
  draw() {
    const { n } = this, pick = new Int32Array(n); let c = this.w[0], j = 0; const u0 = rnd() / n; for (let i = 0; i < n; i++) { const u = u0 + i / n; while (u > c && j < n - 1) c += this.w[++j]; pick[i] = j; }
    for (const k of ['x', 'z', 'off', 'off0', 'gain', 'kw', 'ks', 'kv', 'st', 'cap', 'run', 'lv', 'src']) { const A = this[k]; if (!A) continue; const B = A.slice(); for (let i = 0; i < n; i++) A[i] = B[pick[i]]; }
    for (let i = 0; i < n; i++) { this.x[i] += gauss() * 0.25; this.z[i] += gauss() * 0.25; this.off[i] += gauss() * 0.35; this.gain[i] *= 1 + gauss() * 0.0015; this.kw[i] *= 1 + gauss() * 0.004; this.ks[i] *= 1 + gauss() * 0.004; this.kv[i] *= 1 + gauss() * 0.004; this.w[i] = 1 / n; }
  }
  // 가장 그럴듯한 무리의 가운데, 퍼진 정도(r), 그 무리가 차지하는 몫(p), 다른 무리들
  get() {
    if (!this.on) return null; const { n } = this, S = 14, B = new Map(), key = (a, b) => a * 65536 + b; for (let i = 0; i < n; i++) { const a = Math.floor(this.x[i] / S) + 32768 + (this.G.mouth ? this.lv[i] * 4096 : 0), b = Math.floor(this.z[i] / S) + 32768, k = key(a, b); let q = B.get(k); if (!q) B.set(k, (q = { a, b, m: 0, I: [], g: -1 })); q.m += this.w[i]; q.I.push(i); }
    const L = [], C = [...B.values()].sort((p, q) => q.m - p.m); for (const q of C) { if (q.g >= 0) continue; const g = L.length, grp = { m: 0, I: [] }, Q = [q]; q.g = g; while (Q.length) { const t = Q.pop(); grp.m += t.m; grp.I.push(...t.I); for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const u = B.get(key(t.a + da, t.b + db)); if (u && u.g < 0) { u.g = g; Q.push(u); } } } L.push(grp); }
    L.sort((p, q) => q.m - p.m); const sum = (g) => { let x = 0, z = 0, sx = 0, cy = 0, v = 0; const lv = {}; for (const i of g.I) { const w = this.w[i] / g.m, y = (this.off[i] + this.turn * this.gain[i]) * D2R; x += w * this.x[i]; z += w * this.z[i]; sx += w * Math.sin(y); cy += w * Math.cos(y); lv[this.lv[i]] = (lv[this.lv[i]] || 0) + w; } for (const i of g.I) v += (this.w[i] / g.m) * ((this.x[i] - x) ** 2 + (this.z[i] - z) ** 2); return { x, z, yaw: ((Math.atan2(sx, cy) / D2R) + 360) % 360, r: Math.sqrt(v), p: g.m, level: this.G.levels[+Object.entries(lv).sort((a, b) => b[1] - a[1])[0][0]] }; };
    const top = sum(L[0]); top.alts = L.slice(1, 5).filter((g) => g.m > 0.06).map(sum); top.go = this.sinceFix; return top;
  }
}
module.exports = { Tracker, Grid, Walls, wrap, BASE, YAW, DEEP };
