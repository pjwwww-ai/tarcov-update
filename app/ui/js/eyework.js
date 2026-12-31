// 게임 화면을 작게 받은 그림을 보는 일꾼. 그림에서 돈 각도와 움직인 쪽만 재고 그림은 바로 버린다.
import { Eye } from './eye.js';
let eye = null, on = true, rd = null, o = null, buf = null, g2 = null, n = 0, ms = 0, t0 = 0, last = 0;
onmessage = ({ data: d }) => {
  if (d.o) { o = d.o; eye = new Eye({ w: o.vw, h: o.vh, fov: o.fov, mask: o.mask }); }
  if (d.on != null && d.on !== on) { on = d.on; if (!on) eye?.pause(); }
  if (d.anchor) eye?.anchor(); if (d.open) run(d.open).catch((e) => postMessage({ error: String(e?.message || e) }));
};
// 밝기만 꺼낸다. 색은 쓰지 않는다
async function luma(f) {
  const R = f.visibleRect; if (/^(I420|NV12)/.test(f.format || '') && Math.abs(R.width - o.w) < 3 && Math.abs(R.height - o.h) < 3) { const k = f.allocationSize(); if (!buf || buf.length < k) buf = new Uint8Array(k); const L = await f.copyTo(buf); return [buf.subarray(L[0].offset + o.y * L[0].stride + o.x), L[0].stride]; }
  if (!g2) g2 = new OffscreenCanvas(o.vw, o.vh).getContext('2d', { willReadFrequently: true }); const kx = f.displayWidth / o.w, ky = f.displayHeight / o.h; g2.drawImage(f, o.x * kx, o.y * ky, o.vw * kx, o.vh * ky, 0, 0, o.vw, o.vh); const q = g2.getImageData(0, 0, o.vw, o.vh).data; if (!buf || buf.length < o.vw * o.vh) buf = new Uint8Array(o.vw * o.vh); for (let i = 0, p = 0; i < o.vw * o.vh; i++, p += 4) buf[i] = (q[p] * 77 + q[p + 1] * 150 + q[p + 2] * 29) >> 8; return [buf, o.vw];
}
async function run(readable) {
  rd = readable.getReader(); for (;;) {
    const { value: f, done } = await rd.read(); if (done) return postMessage({ end: true }); if (!on || !eye) { f.close(); continue; }
    const a = performance.now(), t = f.timestamp / 1000; if (t - last < 38) { f.close(); continue; } last = t; let r = null; try { const [Y, st] = await luma(f); r = eye.feed(Y, st, t); } finally { f.close(); } ms += performance.now() - a; n++;
    if (r) { delete r.e; delete r.g; if (a - t0 > 10e3) { if (t0) r.cost = [Math.round((ms / (a - t0)) * 1000) / 10, Math.round((n / (a - t0)) * 1e4) / 10]; t0 = a; ms = n = 0; } postMessage(r); } // cost: 이 일꾼이 쓴 CPU 한 개의 %, 1초에 본 장 수
  }
}
