'use strict';
// 시작 화면 알아보기. 레이드가 시작하자마자 보인 화면을 아주 작은 무늬(36×16칸, 칸마다 선이 어느 쪽으로 뻗었는지만)로 줄여 어디서 본 것인지와 함께 이 컴퓨터에 남긴다.
// 다음에 같은 자리에서 시작하면 스크린샷 키를 누르지 않아도 알아본다. 무늬로는 원래 그림을 되살릴 수 없고, 밝기를 쓰지 않아 낮과 밤이 달라도 견줄 수 있다.
const fs = require('fs'); const zlib = require('zlib'); const { writeSafe } = require('./settings');
const D = Math.PI / 180, U = 36, V = 16, B = 6, S = 4, STEP = 2.4, TOP = 0.44, OFF = -128; // 칸 수(가로, 세로), 방향 수, 칸마다 보는 점, 한 칸의 각도, 맨 윗줄(기울기), 가린 칸
const GW = U * S + 2, GH = V * S + 2, PX = (STEP / S) * D, LOG = 1e-3;

// 흑백 그림(세로 h)을 무늬로. mask: 총이나 글자가 가리는 자리(화면 비율 [x0, y0, x1, y1])
function sketch(Y, w, h, fov, mask = []) {
  const f = h / 2 / Math.tan((fov / 2) * D), W = w >> 1, H = h >> 1, b = new Float32Array(W * H), G = new Float32Array(GW * GH).fill(-1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = 2 * y * w + 2 * x; b[y * W + x] = (Y[p] + Y[p + 1] + Y[p + w] + Y[p + w + 1]) / 4; }
  // 보는 쪽을 가운데 둔 원기둥에 편다. 해상도나 시야각이 달라도 같은 칸에 같은 것이 온다
  for (let v = 0; v < GH; v++) for (let u = 0; u < GW; u++) {
    const a = (u - GW / 2 + 0.5) * PX, t = TOP - (v - 0.5) * PX, X = w / 2 + f * Math.tan(a), Z = h / 2 - (f * t) / Math.cos(a), x = X / 2 - 0.5, y = Z / 2 - 0.5; if (x < 0 || y < 0 || x > W - 1.001 || y > H - 1.001) continue; if (mask.some((m) => X / w > m[0] && X / w < m[2] && Z / h > m[1] && Z / h < m[3])) continue;
    const i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, k = j * W + i; G[v * GW + u] = (b[k] * (1 - p) + b[k + 1] * p) * (1 - q) + (b[k + W] * (1 - p) + b[k + W + 1] * p) * q;
  }
  const M = new Float32Array(U * V * B), ok = new Uint8Array(U * V), mags = []; const gx = new Float32Array(U * V * S * S), gy = new Float32Array(gx.length); let n = 0;
  for (let cv = 0; cv < V; cv++) for (let cu = 0; cu < U; cu++) { let c = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++, n++) { const k = (cv * S + j + 1) * GW + cu * S + i + 1; if (G[k - 1] < 0 || G[k + 1] < 0 || G[k - GW] < 0 || G[k + GW] < 0) { gx[n] = NaN; continue; } gx[n] = G[k + 1] - G[k - 1]; gy[n] = G[k + GW] - G[k - GW]; mags.push(Math.hypot(gx[n], gy[n])); c++; } ok[cv * U + cu] = c > (S * S) / 2 ? 1 : 0; }
  if (mags.length < U * V * 4) return null; mags.sort((p, q) => p - q); const mid = mags[Math.floor(mags.length * 0.6)], hi = mags[Math.floor(mags.length * 0.9)]; if (hi < 3) return null; const k0 = Math.max(1.2, mid); // 온통 캄캄하거나 아무것도 없는 화면은 쓰지 않는다
  // 점마다 둘레 네 칸에 나누어 넣는다. 조금 비켜서 봐도 무늬가 갑자기 달라지지 않게
  for (let c = 0, m = 0; c < U * V; c++) for (let i = 0; i < S * S; i++, m++) {
    if (!(gx[m] === gx[m])) continue; const g = Math.hypot(gx[m], gy[m]); if (g < 0.4) continue; const e = g / (g + k0); let a = (Math.atan2(gy[m], gx[m]) / Math.PI) * B; if (a < 0) a += B; const l = Math.floor(a), r = a - l, fu = (c % U) + ((i % S) + 0.5) / S - 0.5, fv = Math.floor(c / U) + (Math.floor(i / S) + 0.5) / S - 0.5, u0 = Math.floor(fu), v0 = Math.floor(fv), pu = fu - u0, pv = fv - v0;
    for (let j = 0; j < 2; j++) for (let q = 0; q < 2; q++) { const u = u0 + q, v = v0 + j; if (u < 0 || v < 0 || u >= U || v >= V || !ok[v * U + u]) continue; const w = e * (q ? pu : 1 - pu) * (j ? pv : 1 - pv), k = (v * U + u) * B; M[k + (l % B)] += w * (1 - r); M[k + ((l + 1) % B)] += w * r; }
  }
  // 둘레 칸들의 세기로 나누고(그늘과 볕), 방향마다 평균을 뺀다
  const E = new Float32Array(U * V); for (let c = 0; c < U * V; c++) for (let q = 0; q < B; q++) E[c] += M[c * B + q] ** 2; const O = new Float32Array(M.length), mean = new Float32Array(B); let cells = 0;
  for (let v = 0; v < V; v++) for (let u = 0; u < U; u++) { const c = v * U + u; if (!ok[c]) continue; let s = 0, m = 0; for (let j = Math.max(0, v - 1); j <= Math.min(V - 1, v + 1); j++) for (let i = Math.max(0, u - 1); i <= Math.min(U - 1, u + 1); i++) if (ok[j * U + i]) { s += E[j * U + i]; m++; } const z = Math.sqrt(s / m + 2); for (let q = 0; q < B; q++) mean[q] += O[c * B + q] = Math.min(0.7, M[c * B + q] / z); cells++; }
  if (cells < U * V * 0.4) return null; const out = new Int8Array(U * V * B); for (let c = 0; c < U * V; c++) for (let q = 0; q < B; q++) out[c * B + q] = ok[c] ? Math.max(-127, Math.min(127, Math.round((O[c * B + q] - mean[q] / cells) * 160))) : OFF; return out;
}

// 두 무늬가 얼마나 닮았나(1 이면 똑같다). dx 칸 옆으로, dy 칸 위아래로 밀어 가며 가장 잘 맞는 자리. yaw: B 를 볼 때가 A 를 볼 때보다 오른쪽으로 돈 각도
function like(A, C, R = 8, Q = 1) {
  let best = -1, bx = 0, by = 0; const row = new Float32Array(2 * R + 1).fill(-1); for (let dy = -Q; dy <= Q; dy++) for (let dx = -R; dx <= R; dx++) {
    let ab = 0, aa = 0, bb = 0, n = 0; const u0 = Math.max(0, -dx), u1 = Math.min(U, U - dx), v0 = Math.max(0, -dy), v1 = Math.min(V, V - dy);
    for (let v = v0; v < v1; v++) { let p = (v * U + u0) * B, q = ((v + dy) * U + u0 + dx) * B; for (let u = u0; u < u1; u++, p += B, q += B) { if (A[p] === OFF || C[q] === OFF) continue; n++; for (let k = 0; k < B; k++) { const a = A[p + k], b = C[q + k]; ab += a * b; aa += a * a; bb += b * b; } } }
    const c = n < U * V * 0.25 ? -1 : ab / Math.sqrt(aa * bb + LOG) - 0.006 * Math.abs(dx) - 0.01 * Math.abs(dy); if (c > row[dx + R]) row[dx + R] = c; if (c > best) { best = c; bx = dx; by = dy; }
  }
  const at = (d) => row[d + R], s = bx > -R && bx < R ? (at(bx - 1) - at(bx + 1)) / (2 * (at(bx - 1) - 2 * best + at(bx + 1)) || 1) : 0; return { c: best, yaw: -(bx + Math.max(-0.5, Math.min(0.5, s))) * STEP, dy: by };
}

const NEAR = 9, SURE = 0.52, GAP = 0.1, PLAIN = 0.72, LOW = [0, 0.72, 1, 1], LIST = [0.74, 0, 1, 0.34], NO = 40; // 같은 곳으로 치는 거리(m), 알아봤다고 할 만큼 닮은 정도, 다른 곳과 벌어져야 하는 만큼, 다른 곳인데 이만큼 닮았으면 소지품 창 같은 것, 손과 글자가 나오는 아래쪽, O 두 번으로 탈출구 목록이 뜨는 오른쪽 위, 풍경이 아닌 그림을 기억해 둘 수
class Views {
  constructor({ file, max = 600 }) { this.file = file; this.max = max; this.mem = null; }
  load() { if (this.mem) return this.mem; let L = []; try { const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(this.file))); if (j.v === 1) L = j.list; } catch {} return (this.mem = L.map((e) => ({ ...e, o: new Int8Array(Buffer.from(e.o, 'base64')) })).filter((e) => e.o.length === U * V * B)); }
  save() { try { fs.mkdirSync(require('path').dirname(this.file), { recursive: true }); writeSafe(this.file, zlib.gzipSync(JSON.stringify({ v: 1, list: this.load().map((e) => ({ ...e, o: Buffer.from(e.o.buffer, e.o.byteOffset, e.o.length).toString('base64') })) }))); } catch {} }
  // 이 맵에서 본 적 있는 시작 화면 가운데 가장 닮은 것. gap: 다른 곳에서 본 것 중 가장 닮은 것과 벌어진 만큼
  find(map, o) {
    if (this.plain(o)) return null; let b = null, far = 0; const R = []; for (const e of this.load()) if (e.m === map) { const r = like(e.o, o, 6); R.push([e, r]); if (!b || r.c > b.c) b = { e, ...r }; } if (!b) return null; for (const [e, r] of R) if (Math.hypot(e.x - b.e.x, e.z - b.e.z) > NEAR) far = Math.max(far, r.c);
    return { x: b.e.x, z: b.e.z, y: b.e.y, r: b.e.r, l: b.e.l, yaw: b.e.yaw + b.yaw, c: b.c, gap: b.c - far, e: b.e, sure: b.c > SURE && b.c - far > GAP };
  }
  // 시작한 자리를 알게 됐을 때 그때 본 화면을 남긴다. 같은 자리에서 거의 같은 화면이면 날짜만 고치고, 자리마다 여섯 장까지만 둔다
  learn(p) {
    if (this.plain(p.o)) return false; const L = this.load(), far = (e) => e.m !== p.m || Math.hypot(e.x - p.x, e.z - p.z) > 25, twins = L.filter((e) => e.m && far(e) && like(e.o, p.o, 1, 0).c > PLAIN); if (twins.length) { for (const e of twins) L.splice(L.indexOf(e), 1); this.never(p.o, p.at); return false; } // 전혀 다른 곳에서 똑같은 것을 봤다면 풍경이 아니라 창이다
    const same = L.filter((e) => e.m === p.m && Math.hypot(e.x - p.x, e.z - p.z) < 1.5), twin = same.find((e) => like(e.o, p.o).c > 0.9); if (twin) { twin.at = p.at; this.save(); return false; }
    if (same.length >= 6) L.splice(L.indexOf(same.sort((a, b) => a.at - b.at)[0]), 1); L.push(p); while (L.length > this.max) L.splice(L.indexOf(L.reduce((a, b) => (b.at < a.at ? b : a))), 1); this.save(); return true;
  }
  clear() { this.mem = []; this.save(); }
  // 풍경이 아닌 그림(소지품 창 따위). 자리 없이 남겨 두고, 이것과 닮은 화면은 보지 않은 것으로 친다
  plain(o) { return this.load().some((e) => !e.m && like(e.o, o, 1, 0).c > PLAIN); }
  never(o, at) { const L = this.load(); L.push({ m: '', o, at }); const N = L.filter((e) => !e.m); if (N.length > NO) L.splice(L.indexOf(N[0]), 1); this.save(); }
  // 화면 o 를 보고 e 의 자리라고 했는데 틀렸다. 지우고, 둘이 거의 똑같은 그림이었다면 풍경이 아닌 것으로 친다
  wrong(e, o, at) { const i = this.load().indexOf(e); if (i >= 0) this.mem.splice(i, 1); if (like(e.o, o, 1, 0).c > PLAIN) this.never(o, at); else this.save(); }
  get size() { return this.load().filter((e) => e.m).length; }
}
module.exports = { Views, sketch, like, U, V, B, LOW, LIST, NEAR, SURE, GAP };
