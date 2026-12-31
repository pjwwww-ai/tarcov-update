'use strict';
// 스크린샷을 찍지 않는 동안의 위치를 짐작한다. 출발 자리, 이동 글쇠, 마우스가 돈 만큼을 이어 붙이고 지도에서 갈 수 없는 길을 지워 나간다(입자 필터).
// 좌표는 게임 좌표(x, z)와 게임의 yaw(도, 0 이면 +z, 90 이면 +x). 정확한 위치(스크린샷, 기록)가 들어오면 거기로 모으고 걸음 빠르기와 마우스 감도를 배운다.
const D2R = Math.PI / 180, YAW = 0.125; // 감도 1 일 때 마우스 한 칸에 도는 각도
const BASE = { walk: 3.2, sprint: 5.2 }; // m/s. 배우기 전 처음 값
const POSE = { stand: 1, crouch: 0.6, prone: 0.22 };
const rnd = Math.random, gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

// 걷기 격자: 맵 파일(.tnm)의 머리와 nav 칸만 쓴다
class Grid {
  constructor(head, cells) { const n = head.nav; Object.assign(this, { w: n.w, h: n.h, r: n.r, x0: head.x0, z0: head.z0, g: cells, size: n.w * n.h, levels: n.levels || [null] }); }
  at(x, z, l = 0) { const i = Math.floor((-x - this.x0) / this.r), j = Math.floor((z - this.z0) / this.r); return i < 0 || j < 0 || i >= this.w || j >= this.h ? 0 : this.g[l * this.size + j * this.w + i]; }
  lay(level) { const i = this.levels.indexOf(level); return i < 0 ? Math.max(0, this.levels.indexOf(1)) : i; }
}
const FREE = (c) => c > 0 && c < 20; // 걸을 수 있는 칸
const SOFT = { 20: 0.985, 30: 0.98, 50: 0.95 }; // 바위, 물, 지뢰: 지도가 거칠어서 막지는 않고 덜 그럴듯하게만 본다

class Tracker {
  constructor(grid, know = {}, n = 900) {
    this.G = grid; this.n = n; this.know = { gain: 1, walk: 1, sprint: 1, runs: 0, ...know }; for (const k of ['x', 'z', 'off', 'gain', 'kw', 'ks', 'st', 'cap', 'w']) this[k] = new Float64Array(n); for (const k of ['run', 'lv', 'src']) this[k] = new Uint8Array(n);
    this.turn = 0; this.on = false; this.pose = 'stand'; this.slow = false; this.level = 1; this.aim = false; this.moved = 0; this.sinceFix = 0;
  }
  prior(i) { const k = this.know, s = k.runs > 2 ? 0.035 : k.runs ? 0.06 : 0.13; this.gain[i] = k.gain * (1 + gauss() * (k.runs > 2 ? 0.012 : 0.035)); this.kw[i] = k.walk * Math.exp(gauss() * s); this.ks[i] = k.sprint * Math.exp(gauss() * s); this.cap[i] = 100 + rnd() * 70; this.st[i] = this.cap[i]; this.run[i] = 0; }
  // 출발 자리 후보들: [{x, z, yaw(모르면 null), level, p}]
  begin(spots) {
    const P = spots.map((s) => s.p ?? 1), sum = P.reduce((a, b) => a + b, 0); this.turn = 0; this.moved = 0; this.sinceFix = 0; this.pose = 'stand'; this.slow = false; this.level = 1; this.aim = false; this.on = spots.length > 0; let j = 0, c = P[0]; const u0 = rnd();
    for (let i = 0; i < this.n; i++) { const u = ((i + u0) / this.n) * sum; while (u > c && j < spots.length - 1) c += P[++j]; const s = spots[j]; this.x[i] = s.x + gauss() * 0.5; this.z[i] = s.z + gauss() * 0.5; this.off[i] = s.yaw == null ? rnd() * 360 : s.yaw + gauss() * (s.dy ?? 5); this.lv[i] = this.G.lay(s.level ?? 1); this.src[i] = j < 255 ? j : 255; this.w[i] = 1 / this.n; this.prior(i); }
  }
  // 정확한 위치. yaw 를 모르면 null
  fix(p) {
    const s = Math.max(3, this.sinceFix * 0.03), had = this.on && this.moved > 0; let sum = 0; if (had) for (let i = 0; i < this.n; i++) { const d2 = (this.x[i] - p.x) ** 2 + (this.z[i] - p.z) ** 2, dy = p.yaw == null ? 0 : wrap(this.off[i] + this.turn * this.gain[i] - p.yaw); sum += this.w[i] *= Math.exp(-d2 / (2 * s * s) - (dy * dy) / 72); }
    const good = had && sum > 1e-9, was = had ? this.get() : null; if (good) { for (let i = 0; i < this.n; i++) this.w[i] /= sum; this.learn(); this.draw(); } else for (let i = 0; i < this.n; i++) this.prior(i);
    for (let i = 0; i < this.n; i++) { this.x[i] = p.x + gauss() * 0.3; this.z[i] = p.z + gauss() * 0.3; this.off[i] = p.yaw == null ? (good ? this.off[i] : rnd() * 360) : p.yaw - this.turn * this.gain[i] + gauss() * 0.7; this.w[i] = 1 / this.n; this.lv[i] = this.G.lay(p.level ?? 1); this.src[i] = 0; }
    this.on = true; this.sinceFix = 0; this.moved = 0; return { good, was };
  }
  learn() { // 살아남은 입자들의 평균으로 걸음과 감도를 배운다
    if (this.sinceFix < 40) return; const k = this.know, m = (A) => { let s = 0; for (let i = 0; i < this.n; i++) s += this.w[i] * A[i]; return s; }; const r = 1 / Math.min(8, k.runs + 1.5); const mix = (a, b, lo, hi) => Math.min(hi, Math.max(lo, a + (b - a) * r));
    k.gain = mix(k.gain, m(this.gain), 0.6, 1.4); if (this.walked > 25) k.walk = mix(k.walk, m(this.kw), 0.5, 1.7); if (this.ran > 25) k.sprint = mix(k.sprint, m(this.ks), 0.5, 1.7); k.runs++; this.walked = this.ran = 0;
  }
  /* 한 토막(dt 초)의 움직임: dx 마우스가 오른쪽으로 간 칸 × 감도, f/s 앞뒤·좌우(-1, 0, 1), sprint: 'on' 눌러서 시작, 'hold' 누르고 있음, null */
  step({ dt, dx = 0, f = 0, s = 0, press = false, hold = null, still = false }) {
    if (!this.on) return; const { n, G } = this; this.turn += dx * YAW; if (still) f = s = 0; const go = f || s, a0 = go ? Math.atan2(s, f) / D2R : 0, side = f > 0 ? (s ? 0.96 : 1) : f < 0 ? 0.78 : 0.86; const mul = POSE[this.pose] * (this.slow ? 0.34 : 0.35 + 0.65 * this.level) * (this.aim ? 0.62 : 1); let far = 0, fast = 0;
    for (let i = 0; i < n; i++) {
      if (hold != null) this.run[i] = hold && f > 0 && this.st[i] > 2 ? 1 : 0; else if (press && f > 0) this.run[i] = this.run[i] ? (rnd() < 0.6 ? 0 : 1) : rnd() < 0.94 && this.st[i] > 8 ? 1 : 0; if (this.run[i] && (f <= 0 || this.st[i] <= 0)) this.run[i] = 0;
      this.st[i] = this.run[i] ? this.st[i] - 4.2 * dt : Math.min(this.cap[i], this.st[i] + (go ? 2.6 : 4.5) * dt); if (!go) continue;
      const v = this.run[i] ? BASE.sprint * this.ks[i] : BASE.walk * this.kw[i] * side * mul, d = v * dt, h = (this.off[i] + this.turn * this.gain[i] + a0) * D2R; let mx = Math.sin(h) * d, mz = Math.cos(h) * d; const L = this.lv[i], x = this.x[i], z = this.z[i], c = G.at(x + mx, z + mz, L); far += d; fast += this.run[i] ? d : 0;
      if (FREE(c)) { this.x[i] = x + mx; this.z[i] = z + mz; if (c === 7 && G.levels.length > 1 && rnd() < dt * 0.35) { const l = L + (rnd() < 0.5 ? -1 : 1); if (l >= 0 && l < G.levels.length && FREE(G.at(this.x[i], this.z[i], l))) this.lv[i] = l; } }
      else if (SOFT[c]) { this.x[i] = x + mx * 0.8; this.z[i] = z + mz * 0.8; this.w[i] *= Math.pow(SOFT[c], dt * 10); }
      else { const was = G.at(x, z, L); if (!FREE(was) && !SOFT[was]) { this.x[i] = x + mx; this.z[i] = z + mz; this.w[i] *= Math.pow(0.8, dt * 10); } // 이미 벽 안이면 빠져나오게
        else if (FREE(G.at(x + mx, z, L))) { this.x[i] = x + mx; this.w[i] *= Math.pow(0.985, dt * 10); } else if (FREE(G.at(x, z + mz, L))) { this.z[i] = z + mz; this.w[i] *= Math.pow(0.985, dt * 10); }
        else if (rnd() < dt * 1.2) { this.x[i] = x + mx; this.z[i] = z + mz; this.w[i] *= 0.35; } else this.w[i] *= Math.pow(0.93, dt * 10); } // 지도에 없는 문이나 틈일 수도 있다
    }
    far /= n; fast /= n; this.moved += far; this.sinceFix += far; this.walked = (this.walked || 0) + far - fast; this.ran = (this.ran || 0) + fast; let sum = 0, sq = 0; for (let i = 0; i < n; i++) sum += this.w[i]; if (!(sum > 0)) { this.w.fill(1 / n); sum = 1; } for (let i = 0; i < n; i++) { this.w[i] /= sum; sq += this.w[i] * this.w[i]; } if (1 / sq < n * 0.5) this.draw();
  }
  // 화면에서 본 것으로 고른다. run: 달리는 중일 그럴듯함(0~1), 0.5 면 모름
  see({ run = 0.5 }) { if (!this.on || run === 0.5) return; let sum = 0; const a = Math.min(0.92, Math.max(0.08, run)); for (let i = 0; i < this.n; i++) sum += this.w[i] *= this.run[i] ? a : 1 - a; if (sum > 0) for (let i = 0; i < this.n; i++) this.w[i] /= sum; }
  // 그럴듯한 입자를 더 많이 남기고 조금씩 흩는다
  draw() {
    const { n } = this, pick = new Int32Array(n); let c = this.w[0], j = 0; const u0 = rnd() / n; for (let i = 0; i < n; i++) { const u = u0 + i / n; while (u > c && j < n - 1) c += this.w[++j]; pick[i] = j; }
    for (const k of ['x', 'z', 'off', 'gain', 'kw', 'ks', 'st', 'cap', 'run', 'lv', 'src']) { const A = this[k], B = A.slice(); for (let i = 0; i < n; i++) A[i] = B[pick[i]]; }
    for (let i = 0; i < n; i++) { this.x[i] += gauss() * 0.25; this.z[i] += gauss() * 0.25; this.off[i] += gauss() * 0.35; this.gain[i] *= 1 + gauss() * 0.0015; this.kw[i] *= 1 + gauss() * 0.004; this.ks[i] *= 1 + gauss() * 0.004; this.w[i] = 1 / n; }
  }
  // 가장 그럴듯한 무리의 가운데, 퍼진 정도(r), 그 무리가 차지하는 몫(p), 다른 무리들
  get() {
    if (!this.on) return null; const { n } = this, S = 14, B = new Map(), key = (a, b) => a * 65536 + b; for (let i = 0; i < n; i++) { const a = Math.floor(this.x[i] / S) + 32768, b = Math.floor(this.z[i] / S) + 32768, k = key(a, b); let q = B.get(k); if (!q) B.set(k, (q = { a, b, m: 0, I: [], g: -1 })); q.m += this.w[i]; q.I.push(i); }
    const L = [], C = [...B.values()].sort((p, q) => q.m - p.m); for (const q of C) { if (q.g >= 0) continue; const g = L.length, grp = { m: 0, I: [] }, Q = [q]; q.g = g; while (Q.length) { const t = Q.pop(); grp.m += t.m; grp.I.push(...t.I); for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const u = B.get(key(t.a + da, t.b + db)); if (u && u.g < 0) { u.g = g; Q.push(u); } } } L.push(grp); }
    L.sort((p, q) => q.m - p.m); const sum = (g) => { let x = 0, z = 0, sx = 0, cy = 0, v = 0; const lv = {}; for (const i of g.I) { const w = this.w[i] / g.m, y = (this.off[i] + this.turn * this.gain[i]) * D2R; x += w * this.x[i]; z += w * this.z[i]; sx += w * Math.sin(y); cy += w * Math.cos(y); lv[this.lv[i]] = (lv[this.lv[i]] || 0) + w; } for (const i of g.I) v += (this.w[i] / g.m) * ((this.x[i] - x) ** 2 + (this.z[i] - z) ** 2); return { x, z, yaw: ((Math.atan2(sx, cy) / D2R) + 360) % 360, r: Math.sqrt(v), p: g.m, level: this.G.levels[+Object.entries(lv).sort((a, b) => b[1] - a[1])[0][0]] }; };
    const top = sum(L[0]); top.alts = L.slice(1, 5).filter((g) => g.m > 0.06).map(sum); top.go = this.sinceFix; return top;
  }
}
module.exports = { Tracker, Grid, wrap, BASE, YAW };
