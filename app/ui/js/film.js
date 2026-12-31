// 시험 영상: 스스로 켠 사람만. 따라가는 눈이 본 작은 흑백 그림을 묶어 이 컴퓨터에 남긴다. 어긋나는 까닭을 찾을 때 쓴다.
let enc = null, n = 0, t0 = 0;
export function film(o, out) {
  if (!o) { try { enc?.close(); } catch {} enc = null; return; } const { film: Y, w, h, t } = o;
  if (!enc) { t0 = t; n = 0; enc = new VideoEncoder({ output: (c) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); out({ film: b, t: t0 + Math.round(c.timestamp / 1000), w, h }); }, error: () => (enc = null) }); enc.configure({ codec: 'vp8', width: w, height: h, bitrate: 8e5, framerate: 20, latencyMode: 'realtime' }); }
  if (enc.encodeQueueSize > 4) return; const k = new Uint8Array((w * h * 3) / 2).fill(128); k.set(Y.subarray(0, w * h)); const f = new VideoFrame(k, { format: 'I420', codedWidth: w, codedHeight: h, timestamp: Math.round((t - t0) * 1000) }); enc.encode(f, { keyFrame: n++ % 200 === 0 }); f.close();
}
