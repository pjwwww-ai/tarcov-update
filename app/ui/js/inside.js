// 건물 안내: 내가 든 건물과 층을 알아내고, 위층이나 지하에서 계단으로 나오는 길을 찾는다.
import TABLE from './houses.js';
import { ko } from './ko.js';
import { Nav } from './nav.js';
import { inPoly, BESIDE } from './view.js';

export class Houses {
  constructor(m) {
    this.m = m; const q = TABLE[m.key]; this.r = q?.r || {};
    this.list = (q?.h || []).map((h, i) => ({ i, names: h.n.map(([n, x, z]) => ({ n: ko(n), x, z })), x: h.b[0], z: h.b[1], long: h.b[2], short: h.b[3], head: h.b[4], levels: h.l, whole: !!h.w }));
  }
  floor(level) { return this.m.floors.find((f) => f.level === level); }
  // 그 층 그 자리에 방이 있는 큰 건물. 벽에 붙은 자리는 한 걸음 옆의 방으로 본다
  at(x, z, level) {
    const h = this.exact(x, z, level); if (h || level == null || this.m.indoor || !this.m.buildings.some((b) => b.in && inPoly(b.r, x, z))) return h; for (const [a, b] of BESIDE) { const q = this.exact(x + a, z + b, level); if (q) return q; }
    return this.floor(level)?.y != null && level > 1 && this.m.floors.some((f) => f.u) ? this.list[0] : null; // 쇼핑몰 안의 안 그려진 구석
  }
  exact(x, z, level) {
    const f = this.floor(level), t = this.r[level]; if (!f || !t) return null;
    for (const [k, L] of [['r', f.rooms], ['s', f.stairs]]) { const i = L.findIndex((r) => inPoly(r.r, x, z)); if (i >= 0) { const h = t[k]?.[i] ?? -1; if (h >= 0) return this.list[h]; } } return null;
  }
  // 층을 모를 때: 그 자리에 있는 큰 건물과 높이가 가장 가까운 층. 지하는 높이가 맞을 때만(땅 위에 서 있는데 지하로 보지 않게)
  over(x, y, z) { let best = null, bd = 1e9; for (const f of this.m.floors) { const h = this.exact(x, z, f.level); if (!h) continue; const r = f.rooms.find((q) => inPoly(q.r, x, z)) || f.stairs.find((q) => inPoly(q.r, x, z)), d = Math.abs(y - 1.6 - r.y); if (f.level < 1 && d > 2.5 && y < 900) continue; if (d < bd) { bd = d; best = { h, level: f.level }; } } return best; }
  // p: 월드 자리와 층. 큰 건물이면 { h, level }, 작은 건물이면 { h: null, name }, 밖이면 null
  of(p) {
    const m = this.m, h = p.level != null ? this.at(p.x, p.z, p.level) : null; if (h) return { h, level: p.level }; if (m.indoor) return null;
    const b = m.buildings.find((q) => inPoly(q.r, p.x, p.z)), under = b && p.y < b.b + b.h - 0.6 && p.y > b.b - 1.5; if (under && p.level == null && !m.deep) { const o = this.over(p.x, p.y, p.z); if (o) return { ...o, off: true }; } // 도면에 없는 층
    return under || p.level != null ? { h: null, level: p.level, name: this.near(p.x, p.z, 14) } : null;
  }
  y(h, level) { const f = this.floor(level) || this.floor(h.levels[0]), t = this.r[f.level]?.r || [], r = f.rooms.find((q, i) => t[i] === h.i); return r ? r.y : 0; } // 그 건물 그 층의 바닥 높이
  near(x, z, max = 30) { let n = null, bd = max; for (const l of this.m.labels) { if (/(St\.|Ave\.|Alley)$/.test(l.t.trim())) continue; const d = Math.hypot(l.x - x, l.z - z); if (d < bd) { bd = d; n = ko(l.t); } } return n; }
  // 여러 이름이 붙은 건물이면 가까운 쪽 이름
  name(h, p) { const L = h.names; if (!L.length) return '큰 건물'; if (h.whole) return L[0].n; return p ? L.reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a)).n : L.slice(0, 2).map((q) => q.n).join(' · '); }

  // 건물 하나의 층별 걷기 격자. 계단이 그려진 건물만. 지하 주차장이 있는 쇼핑몰은 그 층을 바깥 격자에서 둘레까지 옮겨 와, 어느 계단으로 내려가야 밖으로 빨리 나가는지까지 따진다
  nav(h) {
    if (h.nav !== undefined) return h.nav; h.nav = null; const m = this.m, B = [[], [], [], []], gar = m.floors.find((f) => f.u && h.levels.includes(f.level)), e = gar ? 14 : 2, r = gar ? 0.4 : 0.3; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    h.levels.forEach((lv, l) => { const f = this.floor(lv), t = this.r[lv]; for (const [k, L] of [['r', f.rooms], ['s', f.stairs]]) L.forEach((q, i) => { if (t[k]?.[i] !== h.i) return; B[k === 's' ? 3 : 0].push([l, q.r, k === 's' ? q.c || 7 : 5]); const r = q.r[0]; for (let j = 0; j < r.length; j += 2) { x0 = Math.min(x0, r[j] / 10); x1 = Math.max(x1, r[j] / 10); z0 = Math.min(z0, r[j + 1] / 10); z1 = Math.max(z1, r[j + 1] / 10); } }); for (const q of f.ways || []) B[2].push([l, q.r, 5]); for (const q of f.tops || []) B[3].push([l, q.r, 8]); });
    if (!B[3].length || h.levels.length < 2) return null; x0 -= e; z0 -= e; const w = Math.ceil((x1 + e - x0) / r), d = Math.ceil((z1 + e - z0) / r), g = new Uint8Array(w * d * h.levels.length).fill(40), fill = (L) => { for (const [l, rs, v] of L) fillPoly(g, l * w * d, w, d, rs, x0, z0, r, v); };
    fill(B[0]); for (const [l, rs] of B[0]) edges(g, l * w * d, w, rs, x0, z0, r); fill(B[2]); if (gar) { const n = m.nav, o = h.levels.indexOf(gar.level) * w * d; for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const a = Math.floor((x0 + (i + 0.5) * r - m.x0) / n.r), b = Math.floor((z0 + (j + 0.5) * r - m.z0) / n.r); g[o + j * w + i] = a < 0 || b < 0 || a >= n.w || b >= n.h ? 0 : m.navGrid[b * n.w + a]; } }
    fill(B[3]); h.box = [x0, z0, x1 + e, z1 + e]; return (h.nav = new Nav({ x0, z0, hard: !!gar, nav: { w, h: d, r, levels: h.levels }, navGrid: g }));
  }
  // 1층이 아닌 곳에서 1층까지. to 쪽에 가까운 계단으로
  down(p, to, mode) {
    if (this.m.indoor || p.level == null || p.level === 1) return null; const h = this.at(p.x, p.z, p.level), n = h && h.levels.includes(1) && this.nav(h); if (!n) return null; const b = h.box, c = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const r = n.find(p, { x: c(to.x, b[0], b[2]), z: c(to.z, b[1], b[3]), level: 1 }, mode); if (!r) return null; let i = r.pts.length - 1; while (i > 0 && r.pts[i - 1][2] === 1) i--; const pts = r.pts.slice(0, i + 1), g = pts.at(-1); if (g[2] !== 1) return null; return { pts, len: length(pts), end: { x: g[0], z: g[1], level: null } };
  }
}
// 층을 짧게: 3층, 지하, 지하2. 맵에 짧은 이름이 적혀 있으면 그대로(인터체인지는 1 이 지하, 2 가 1층 매장이다)
export const short = (m, lv) => m.floors.find((f) => f.level === lv)?.s || (lv == null ? '지상' : lv < 0 ? (m.floors.filter((f) => f.level < 0).length > 1 ? `지하${-lv}` : '지하') : `${lv}층`);
// 층을 골라 가며 안내할 실내 맵인지. 팩토리(홀 하나)는 지상과 지하로만 나눈다
export const layered = (m) => !!m?.indoor && m.floors.length > 1 && !m.hall;
// 층 막대: 지금 건물(또는 실내 맵)의 층과, 길이 다음으로 이어지는 층. 위층이 위로 온다
export function strip(v, info, max = 5) {
  const m = v.map, h = v.house; if (!h && !layered(m)) return null; const cur = v.follow && v.player ? v.player.level : v.level, L = (h ? h.levels : m.floors.map((f) => f.level)).slice().sort((a, b) => b - a), go = v.player && info?.legs?.[0]?.level === (v.player.level ?? 1) ? info.legs[1]?.level : null;
  const i = Math.max(0, L.indexOf(cur)), a = Math.max(0, Math.min(L.length - max, i - (max >> 1))); return L.slice(a, a + max).map((l) => ({ level: l, t: short(m, l), on: l === cur, go: l === go ? Math.sign(go - (v.player.level ?? 1)) : 0 }));
}
export function length(pts) { let s = 0; for (let i = 1; i < pts.length; i++) s += (pts[i][2] ?? 1) === (pts[i - 1][2] ?? 1) ? Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) : 4; return s; }
// 지나는 층과 층마다 걷는 거리. under(x, z): 땅과 이어진 지하 주차장 안인지. 주면 지하와 바깥(out)도 나눈다
export function legs(pts, under) {
  const L = []; pts.forEach((p, i) => {
    const lv = p[2] ?? 1, q = pts[i - 1], split = under && lv === 1; if (L.at(-1)?.level !== lv) return void L.push({ level: lv, len: 0, ...(split ? { out: !under(p[0], p[1]) } : {}) }); const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (!split) { L.at(-1).len += d; return; }
    const n = Math.max(1, Math.ceil(d / 2)); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, o = !under(q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t); if (o !== L.at(-1).out) L.push({ level: 1, len: 0, out: o }); L.at(-1).len += d / n; }
  });
  for (let i = L.length - 1; i > 0 && under; i--) { const a = L[i - 1], b = L[i]; if (a.level === b.level && (a.len < 6 || b.len < 6 || a.out === b.out)) { a.out = a.len < b.len ? b.out : a.out; a.len += b.len; L.splice(i, 1); } } return L; // 몇 걸음뿐인 토막은 옆에 붙인다
}

// 방 둘레는 벽. 문은 도면에서 뚫려 있는 곳이라 저절로 비고, 문이 안 그려진 방은 벽 하나를 넘는 값을 치르고 나온다
function edges(g, base, w, rings, x0, z0, r) { for (const q of rings) for (let i = 0, n = q.length / 2, j = n - 1; i < n; j = i++) { const ax = q[j * 2] / 10, az = q[j * 2 + 1] / 10, dx = q[i * 2] / 10 - ax, dz = q[i * 2 + 1] / 10 - az, s = Math.max(1, Math.ceil((Math.hypot(dx, dz) / r) * 1.6)); for (let k = 0; k <= s; k++) g[base + Math.floor((az + (dz * k) / s - z0) / r) * w + Math.floor((ax + (dx * k) / s - x0) / r)] = 40; } }
function fillPoly(g, base, w, d, rings, x0, z0, r, v) {
  const E = []; let lo = 1e9, hi = -1e9; for (const q of rings) for (let i = 0, n = q.length / 2, j = n - 1; i < n; j = i++) { const az = q[j * 2 + 1] / 10, bz = q[i * 2 + 1] / 10; if (az === bz) continue; E.push([q[j * 2] / 10, az, q[i * 2] / 10, bz]); lo = Math.min(lo, az, bz); hi = Math.max(hi, az, bz); }
  for (let j = Math.max(0, Math.floor((lo - z0) / r)); j <= Math.min(d - 1, Math.floor((hi - z0) / r)); j++) { const z = z0 + (j + 0.5) * r, X = []; for (const [ax, az, bx, bz] of E) if (az > z !== bz > z) X.push(ax + ((z - az) * (bx - ax)) / (bz - az)); X.sort((a, b) => a - b); for (let k = 0; k + 1 < X.length; k += 2) for (let i = Math.max(0, Math.ceil((X[k] - x0) / r - 0.5)); i <= Math.min(w - 1, Math.floor((X[k + 1] - x0) / r - 0.5)); i++) g[base + j * w + i] = v; }
}
