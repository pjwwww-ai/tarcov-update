// 길 위를 목적지까지 줄줄이 흘러가는 작은 화살표.
// 3D 지도와 따로 얇은 판(2D)에만 그린다. 서 있을 때는 무거운 지도를 다시 그리지 않고 이 판만 바꾸면 되므로 게임 프레임을 거의 쓰지 않는다
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const GAP = 46, LAP = 950, SIZE = 6.2; // 화면에서 화살표 사이(px), 한 칸 가는 데 걸리는 시간(ms), 화살표 크기(px)
const HEAD = [[1.15, 0], [-0.85, 0.92], [-0.35, 0], [-0.85, -0.92]];

export class Flow {
  constructor(canvas) { this.c = canvas; this.x = canvas?.getContext('2d'); this.L = []; this.step = 0; this.drawn = false; }
  // L: [{ P: 길을 잘게 나눈 점 [x,y,z]의 나열, D: 점마다 그 구간 끝까지 남은 거리(줄어드는 차례), a: 진하기, from: 여기부터(내 자리까지 남은 거리) }]
  set(L) { this.L = L; }
  resize(w, h, dpr) { if (!this.c) return; this.w = w; this.h = h; this.k = dpr; this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr); this.drawn = false; }
  // 한 번 그린다. m: 투영×보기 행렬, dist: 카메라 거리, unit: 가운데에서 1px 이 몇 m 인지, skip: 내 아이콘에 가리는 거리(m), link: 내 자리에서 길까지 [x,y,z, x,y,z, 아이콘에 가리는 몫]. 화면에 보이는 화살표가 있으면 true
  draw(now, m, dist, unit, skip = 0, link = null) {
    const c = this.x, { w, h } = this; if (!c || !w) return false; if (this.drawn) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.c.width, this.c.height); this.drawn = false; } if (!this.L.length) return false;
    const want = GAP * unit; if (!(want < this.step * 1.5 && want > this.step / 1.5)) this.step = 2 ** (Math.round(Math.log2(want) * 2) / 2); // 확대 비율이 조금 바뀐 것으로는 사이를 다시 잡지 않는다. 화살표가 튀지 않게
    const step = this.step, run = (now / LAP) % 1, B = new Map(); let n = 0;
    for (const l of this.L) {
      const { P, D, a } = l, N = D.length, top = Math.min(l.from, D[0]) - skip; let i = N - 1; if (top <= D[N - 1]) continue;
      const at = (d, j) => { while (j > 0 && D[j - 1] < d) j--; while (j < N - 1 && D[j] > d) j++; const k = j > 0 ? clamp((d - D[j]) / (D[j - 1] - D[j] || 1), 0, 1) : 0, q = j > 0 ? j - 1 : 0, x = P[j * 3] + (P[q * 3] - P[j * 3]) * k, y = P[j * 3 + 1] + (P[q * 3 + 1] - P[j * 3 + 1]) * k, z = P[j * 3 + 2] + (P[q * 3 + 2] - P[j * 3 + 2]) * k, v = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(0.5 + (0.5 * (m[0] * x + m[4] * y + m[8] * z + m[12])) / v) * w, (0.5 - (0.5 * (m[1] * x + m[5] * y + m[9] * z + m[13])) / v) * h, v, j]; };
      for (let d = (Math.floor(D[N - 1] / step) + 1 - run) * step; d < top; d += step) {
        if (d < D[N - 1]) continue; const p = at(d, i); i = p[3]; if (p[2] < 1 || p[0] < -12 || p[1] < -12 || p[0] > w + 12 || p[1] > h + 12) continue;
        const f = at(Math.max(D[N - 1], d - step * 0.16), i), b = at(Math.min(D[0], d + step * 0.16), i); if (f[2] < 1 || b[2] < 1) continue; const dx = f[0] - b[0], dy = f[1] - b[1], q = Math.hypot(dx, dy); if (q < 0.05) continue;
        const far = clamp(dist / p[2], 0.55, 1.25), al = Math.round(a * clamp((top - d) / (step * 1.3), 0, 1) * (l.last ? clamp(d / (step * 0.8), 0, 1) : 1) * clamp(far * 1.6 - 0.5, 0.35, 1) * 10) / 10; if (al <= 0) continue; if (!B.has(al)) B.set(al, []); B.get(al).push(p[0], p[1], (dx / q) * SIZE * far, (dy / q) * SIZE * far); n++;
      }
    }
    if (!n) return false; c.setTransform(this.k, 0, 0, this.k, 0, 0); c.lineJoin = 'round'; if (link) this.link(m, link); c.lineWidth = 2.2; c.strokeStyle = '#0c2f57'; c.fillStyle = '#eaf6ff';
    for (const [al, A] of B) { c.globalAlpha = al; c.beginPath(); for (let i = 0; i < A.length; i += 4) { const x = A[i], y = A[i + 1], u = A[i + 2], v = A[i + 3]; HEAD.forEach(([f, s], k) => c[k ? 'lineTo' : 'moveTo'](x + u * f - v * s, y + v * f + u * s)); c.closePath(); } c.stroke(); c.fill(); }
    c.globalAlpha = 1; return (this.drawn = true);
  }
  link(m, [x, y, z, X, Y, Z, k]) {
    const c = this.x, at = (x, y, z) => { const v = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(0.5 + (0.5 * (m[0] * x + m[4] * y + m[8] * z + m[12])) / v) * this.w, (0.5 - (0.5 * (m[1] * x + m[5] * y + m[9] * z + m[13])) / v) * this.h, v]; }, a = at(x + (X - x) * k, y, z + (Z - z) * k), b = at(X, Y, Z); if (a[2] < 1 || b[2] < 1) return;
    for (const [w, s, o] of [[5.6, '#08141f', 0.5], [3, '#2f9bff', 1]]) { c.globalAlpha = o; c.lineWidth = w; c.strokeStyle = s; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); } c.globalAlpha = 1;
  }
}
