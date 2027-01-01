// 길찾기. 맵 파일의 걷기 격자 위에서 가장 싼 길을 찾는다 (A*).
// 격자 값: 0 맵 밖, 1 도로, 2 포장, 3 풀밭, 4 숲, 5 실내, 6 흙길, 7 계단(8 올라가기만, 9 내려가기만), 20 바위, 30 물, 40 벽, 41 울타리, 42 문 자리가 다 그려진 벽(인터체인지 쇼핑몰), 50 지뢰/저격
const table = (o) => { const a = new Float32Array(64).fill(0); for (const k in o) a[k] = o[k]; return a; };
export const COST = {
  fast: table({ 0: 0, 1: 1, 2: 1.02, 3: 1.18, 4: 1.35, 5: 1.5, 6: 1.06, 7: 1.6, 8: 1.6, 9: 1.6, 20: 14, 30: 9, 40: 46, 41: 34, 42: 400, 50: 240 }),
  // 트인 길보다 숲과 건물 쪽으로 붙어 가는 길
  hide: table({ 0: 0, 1: 2.9, 2: 2.3, 3: 1.5, 4: 1, 5: 1.35, 6: 1.9, 7: 1.5, 8: 1.5, 9: 1.5, 20: 12, 30: 10, 40: 46, 41: 34, 42: 400, 50: 240 }),
};
// 실내 맵은 문이 다 뚫려 있는 도면이라, 돌아가는 길이 있으면 벽을 넘지 않는다
const HARD = Object.fromEntries(Object.entries(COST).map(([k, t]) => { const a = t.slice(); a[40] = 400; return [k, a]; }));

class Heap { // 최소 힙 (열쇠는 Float32, 값은 번호)
  constructor(n) { this.k = new Float32Array(n); this.v = new Int32Array(n); this.n = 0; }
  push(k, v) { if (this.n >= this.k.length) { const a = new Float32Array(this.n * 2); a.set(this.k); this.k = a; const b = new Int32Array(this.n * 2); b.set(this.v); this.v = b; } let i = this.n++; const K = this.k, V = this.v; while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() { const K = this.k, V = this.v, r = V[0], n = --this.n; if (n > 0) { const k = K[n], v = V[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; } return r; }
}

export class Nav {
  constructor(m) {
    this.m = m; const n = m.nav; this.w = n.w; this.h = n.h; this.r = n.r; this.g = m.navGrid; this.levels = n.levels || [null]; this.size = this.w * this.h; this.N = this.size * this.levels.length;
    this.G = new Float32Array(this.N); this.from = new Int32Array(this.N); this.mark = new Uint32Array(this.N); this.done = new Uint32Array(this.N); this.run = 0;
  }
  lay(level) { const i = this.levels.indexOf(level); return i < 0 ? Math.max(0, this.levels.indexOf(1)) : i; }
  cell(p) { const i = Math.floor((p.x - this.m.x0) / this.r), j = Math.floor((p.z - this.m.z0) / this.r); return [Math.min(this.w - 1, Math.max(0, i)), Math.min(this.h - 1, Math.max(0, j))]; }
  at(p) { const [i, j] = this.cell(p); return this.g[this.lay(p.level) * this.size + j * this.w + i]; }
  // 막힌 자리면 가까운 걸을 수 있는 자리로. skip 이 참인 칸에는 붙지 않는다
  snap(p, max = 40, skip = null) {
    const [ci, cj] = this.cell(p), b = this.lay(p.level) * this.size, ok = (v) => v > 0 && v < 20; let best = -1, bd = 1e9;
    if (ok(this.g[b + cj * this.w + ci]) && !skip?.(b + cj * this.w + ci)) return b + cj * this.w + ci;
    const R = Math.ceil(max / this.r); for (let r = 1; r <= R; r++) { if (best >= 0 && r > bd + 1) break; for (let q = -r; q <= r; q++) for (const [i, j] of [[ci + q, cj - r], [ci + q, cj + r], [ci - r, cj + q], [ci + r, cj + q]]) { if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue; const k = b + j * this.w + i; if (!ok(this.g[k]) || skip?.(k)) continue; const d = Math.hypot(i - ci, j - cj); if (d < bd) { bd = d; best = k; } } }
    return best >= 0 ? best : b + cj * this.w + ci;
  }
  pos(k) { const l = Math.floor(k / this.size), q = k - l * this.size, i = q % this.w, j = (q - i) / this.w; return [this.m.x0 + (i + 0.5) * this.r, this.m.z0 + (j + 0.5) * this.r, this.levels[l]]; }

  // a, b: {x, z, level} 월드 좌표 -> {pts:[[x,z,level]], len, cost} 또는 null
  find(a, b, mode = 'fast', at = null) {
    const { w, h, g, G, from, mark, done, size } = this, T = this.m.indoor || this.m.hard ? HARD : COST, C = T[mode] || T.fast, L = this.levels.length, s = at?.s ?? this.snap(a), t = at?.t ?? this.snap(b); const id = ++this.run, H = (this.heap ||= new Heap(1 << 16)); H.n = 0;
    const tl = Math.floor(t / size), tq = t - tl * size, ti = tq % w, tj = (tq - ti) / w, cmin = mode === 'hide' ? 1 : 1, hop = 5 / this.r;
    const hh = (k) => { const l = Math.floor(k / size), q = k - l * size, i = q % w, j = (q - i) / w, dx = Math.abs(i - ti), dz = Math.abs(j - tj); return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * cmin + Math.abs(l - tl) * hop; };
    G[s] = 0; mark[s] = id; from[s] = -1; H.push(hh(s), s); let hit = false, n = 0;
    while (H.n) {
      const k = H.pop(); if (done[k] === id) continue; done[k] = id; n++; if (k === t) { hit = true; break; }
      const l = Math.floor(k / size), base = l * size, q = k - base, i = q % w, j = (q - i) / w, g0 = G[k], c0 = C[g[k]];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const x = i + di, y = j + dj; if (x < 0 || y < 0 || x >= w || y >= h) continue; const o = base + y * w + x; if (done[o] === id) continue; const c = C[g[o]]; if (!c) continue;
        if (di && dj && (C[g[base + j * w + x]] > 30 || C[g[base + y * w + i]] > 30) && c < 30) continue; // 벽 모서리를 비스듬히 뚫지 않기
        const cost = g0 + ((c + (c0 || c)) / 2) * (di && dj ? 1.4142 : 1); if (mark[o] !== id || cost < G[o]) { mark[o] = id; G[o] = cost; from[o] = k; H.push(cost + hh(o), o); }
      }
      if (L > 1 && g[k] >= 7 && g[k] <= 9) for (const d of [-1, 1]) { const nl = l + d; if (nl < 0 || nl >= L || g[k] === (d < 0 ? 8 : 9)) continue; const o = nl * size + q; const v = g[o]; if ((v < 7 || v > 9 || v === (d < 0 ? 9 : 8)) && v !== 5) continue; if (done[o] === id) continue; const cost = g0 + hop * (v >= 7 ? 1 : 1.6); if (mark[o] !== id || cost < G[o]) { mark[o] = id; G[o] = cost; from[o] = k; H.push(cost + hh(o), o); } }
    }
    if (!hit) { // 둘레가 끊긴 작은 조각에 붙은 것이면, 그 조각을 빼고(갈 곳이면 닿는 칸 가운데서) 다시 가까운 칸을 찾아 한 번 더
      if (at) return null; const own = (k) => done[k] === id, small = n * this.r * this.r < 900, q = small ? { s: this.snap(a, 15, own), t } : { s, t: this.snap(b, 15, (k) => !own(k)) }; return (small ? q.s !== s && !own(q.s) : own(q.t)) ? this.find(a, b, mode, q) : null;
    }
    const ks = []; for (let k = t; k >= 0; k = from[k]) ks.push(k); ks.reverse();
    const pts = smooth(this, ks, C); let len = 0; for (let i = 1; i < pts.length; i++) len += pts[i][2] === pts[i - 1][2] ? Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) : 4;
    return { pts, len, cost: G[t] * this.r, n };
  }

  // 여러 곳을 도는 순서 정하기: 가까운 곳부터 고른 뒤 자리를 바꿔 가며 줄인다. end 는 맨 끝에 둔다.
  tour(start, stops, end, mode = 'fast') {
    const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) + (a.level !== b.level ? 12 : 0), left = [...stops], out = []; let cur = start || left[0];
    while (left.length) { let bi = 0, bd = 1e9; left.forEach((p, i) => { const q = d(cur, p); if (q < bd) { bd = q; bi = i; } }); cur = left.splice(bi, 1)[0]; out.push(cur); }
    const S = start ? [start, ...out] : out, tot = (A) => { let s = 0; for (let i = 1; i < A.length; i++) s += d(A[i - 1], A[i]); return s + (end && A.length ? d(A.at(-1), end) : 0); };
    let best = tot(S), again = S.length > 3; while (again) { again = false; for (let i = 1; i < S.length - 1; i++) for (let j = i + 1; j < S.length; j++) { const A = [...S.slice(0, i), ...S.slice(i, j + 1).reverse(), ...S.slice(j + 1)], q = tot(A); if (q < best - 0.01) { best = q; S.splice(0, S.length, ...A); again = true; } } }
    return start ? S.slice(1) : S;
  }
}

// 격자 계단을 곧게 편다. 더 비싼 땅을 새로 지나게 되면 펴지 않는다.
function smooth(nav, ks, C) {
  const { w, size, g } = nav, P = ks.map((k) => { const l = Math.floor(k / size), q = k - l * size, i = q % w; return [i, (q - i) / w, l]; }), out = [P[0]];
  const line = (a, b) => { const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 2); let s = 0; for (let k = 0; k <= n; k++) { const t = k / n, i = Math.round(a[0] + (b[0] - a[0]) * t), j = Math.round(a[1] + (b[1] - a[1]) * t), c = C[g[a[2] * size + j * w + i]]; if (!c || c > 8) return 1e9; s += c; } return (s / (n + 1)) * Math.hypot(b[0] - a[0], b[1] - a[1]); };
  const acc = [0]; for (let i = 1; i < P.length; i++) { const c = C[g[ks[i]]] || 1, c0 = C[g[ks[i - 1]]] || 1; acc.push(acc[i - 1] + ((c + c0) / 2) * Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); }
  let a = 0; while (a < P.length - 1) { let b = a + 1, st = Math.min(P.length - 1, a + 90); for (let k = st; k > a + 1; k = k > a + 12 ? k - 6 : k - 1) { if (P[k][2] !== P[a][2]) continue; if (line(P[a], P[k]) <= (acc[k] - acc[a]) * 1.03 + 0.3) { b = k; break; } } out.push(P[b]); a = b; }
  const q = out.map(([i, j, l]) => [nav.m.x0 + (i + 0.5) * nav.r, nav.m.z0 + (j + 0.5) * nav.r, nav.levels[l]]);
  // 모서리를 살짝 둥글게. 둥글린 자리가 벽 끝을 스치면 덜 둥글린다
  const free = (a, b, l) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (nav.r * 0.5))); for (let s = 0; s <= n; s++) { const [i, j] = nav.cell({ x: a[0] + ((b[0] - a[0]) * s) / n, z: a[1] + ((b[1] - a[1]) * s) / n }); if (!(C[g[l * size + j * w + i]] <= 8)) return false; } return true; };
  const r = [q[0]]; for (let i = 1; i < q.length - 1; i++) { const [p, c, n] = [q[i - 1], q[i], q[i + 1]]; if (p[2] !== c[2] || n[2] !== c[2]) { r.push(c); continue; } const d1 = Math.hypot(c[0] - p[0], c[1] - p[1]), d2 = Math.hypot(n[0] - c[0], n[1] - c[1]), k0 = Math.min(3, d1 / 3, d2 / 3), l = out[i][2]; let bend = null;
    for (const k of [k0, k0 * 0.5, k0 * 0.2]) { const A = [c[0] + ((p[0] - c[0]) * k) / d1, c[1] + ((p[1] - c[1]) * k) / d1], B = [c[0] + ((n[0] - c[0]) * k) / d2, c[1] + ((n[1] - c[1]) * k) / d2], M = [(A[0] + B[0] + 2 * c[0]) / 4, (A[1] + B[1] + 2 * c[1]) / 4]; if (free(A, M, l) && free(M, B, l)) { bend = [A, M, B]; break; } } if (bend) r.push(...bend.map((v) => [...v, c[2]])); else r.push(c); }
  if (q.length > 1) r.push(q.at(-1)); return r;
}

// 안내 문장에 쓸 다음 꺾는 곳
export function nextTurn(pts, heading) {
  if (!pts || pts.length < 2) return null; let d = 0; const dir = (a, b) => ((Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI + 360) % 360, df = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;
  const far = (from, m) => { let s = 0; for (let i = from + 1; i < pts.length; i++) { s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (s >= m) return i; } return pts.length - 1; };
  const h0 = dir(pts[0], pts[far(0, 12)]), first = heading == null ? 0 : df(heading, h0); if (Math.abs(first) > 40) return { dist: 0, turn: first, heading: h0 };
  for (let i = 1; i < pts.length - 1; i++) { d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); const st = (pts[i + 1][2] ?? 1) - (pts[i][2] ?? 1); if (st) return { dist: d, stairs: st, at: pts[i] }; const a = dir(pts[i - 1], pts[i]), b = dir(pts[i], pts[far(i, 14)]), t = df(a, b); if (Math.abs(t) > 38 && d > 8) return { dist: d, turn: t }; }
  return { dist: d + Math.hypot(pts.at(-1)[0] - pts.at(-2)[0], pts.at(-1)[1] - pts.at(-2)[1]), arrive: true };
}
