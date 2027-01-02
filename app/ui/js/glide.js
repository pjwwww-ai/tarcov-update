// 움직임 다듬기: 1초에 열 번쯤 띄엄띄엄, 들쭉날쭉 오는 자리를 끊김 없이 잇는다.
// 먼저 앞뒤 두 자리 사이를 고른 빠르기로 잇고(aim), 그 위를 용수철처럼 부드럽게 따라간다(damp). 튀지도 멈칫하지도 않고, 늦는 것은 0.3초 안쪽이다
const KEYS = ['x', 'z', 'gy', 'heading', 'r'], SLOW = { x: 0.24, z: 0.24, gy: 0.25, heading: 0.11, r: 0.3 }, EPS = { x: 0.015, z: 0.015, gy: 0.02, heading: 0.08, r: 0.05 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;
// 넘치지 않는 용수철 한 걸음. x 지금, to 갈 곳, v 빠르기, T 굼뜸(초), dt 지난 시간(초) -> [자리, 빠르기]. 몇 초 만에 불러도 터지지 않는다
export function damp(x, to, v, T, dt) { const w = 2 / T, e = Math.exp(-w * dt), d = x - to, q = (v + w * d) * dt; return [to + (d + q) * e, (v - w * q) * e]; }

// 남은 만큼 d 를 0 으로 줄이되 1초에 most 보다 빨리는 줄이지 않는다 -> [남은 만큼, 빠르기]
export function spin(d, v, T, dt, most) { const [x, w] = damp(d, 0, v, T, dt), m = most * dt; return Math.abs(x - d) > m ? [d + Math.sign(x - d) * m, Math.sign(x - d) * most] : [x, w]; }

export class Glide {
  constructor() { this.clear(); }
  clear() { this.now = this.goal = this.from = null; this.v = {}; this.t0 = this.last = 0; this.ms = 120; this.still = true; }
  // 바로 그 자리에 놓는다
  snap(p, t) { this.now = { ...p }; this.goal = { ...p }; this.from = { ...p }; for (const k of KEYS) this.v[k] = 0; this.t0 = this.last = t; this.ms = 120; this.still = true; }
  // 새 자리. 오는 사이가 들쭉날쭉해도 고르게 걷도록 요즘 오던 사이만큼 걸려서 간다. 한동안 안 오다 왔으면 그동안 서 있었던 것이다
  to(p, t) {
    if (!this.now) return this.snap(p, t); const a = this.aim(t), gap = t - this.t0; if (gap > 15) this.ms = gap > 500 ? 120 : clamp(this.ms + (clamp(gap, 40, 320) * 1.12 - this.ms) * 0.3, 60, 360); if (this.still) this.last = Math.max(this.last, t - 17);
    this.from = a; this.goal = { ...p, heading: a.heading + turn(a.heading, p.heading) }; this.t0 = t; this.still = false;
  }
  aim(t) { const k = clamp((t - this.t0) / this.ms, 0, 1), a = this.from, b = this.goal, o = {}; for (const q of KEYS) o[q] = a[q] + (b[q] - a[q]) * k; return o; }
  // 그릴 때마다: 지금 보일 자리. 다 왔으면 still
  step(t) {
    if (!this.now || this.still) return this.now; const dt = clamp((t - this.last) / 1000, 0, 0.5), a = this.aim(t); this.last = t; let rest = t - this.t0 >= this.ms;
    for (const k of KEYS) { const [x, v] = damp(this.now[k], a[k], this.v[k], SLOW[k], dt); this.now[k] = x; this.v[k] = v; if (Math.abs(x - this.goal[k]) > EPS[k] || Math.abs(v) > EPS[k] * 8) rest = false; }
    if (rest) { Object.assign(this.now, this.goal); for (const k of KEYS) this.v[k] = 0; this.now.heading = this.goal.heading = ((this.goal.heading % 360) + 360) % 360; this.from = { ...this.goal }; this.still = true; } return this.now;
  }
}
