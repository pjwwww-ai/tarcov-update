// 보이지 않는 작은 창이 화면 오른쪽 위를 1초에 한 번 보고, 글줄이 떠 있으면 글자를 읽어 넘긴다.
// 그림은 여기서만 쓰고 바로 버린다. 저장하지도 보내지도 않는다.
import { readList, lines, warm } from './ocr.js';
import { sleep } from './util.js';

let job = null;
// o: { id 화면, w, h 화면 크기, crop 볼 자리, korean 한글 이름이 있는 맵, wait 아직 읽지는 않음, every, max } 없으면 그만둔다
export function look(o, front, seen) {
  if (!o) { if (job) { job.off = true; job.close?.(); job = null; } return; } if (job && job.o.id === o.id) { job.o = o; return; }
  look(null); const J = (job = { o, off: false, n: 0 }); run(J, front, seen).catch((e) => seen({ error: String(e?.message || e) })).finally(() => { J.close?.(); if (job === J) job = null; });
}
async function run(J, front, seen) {
  warm(); const { id, w, h } = J.o, s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, minWidth: w, maxWidth: w, minHeight: h, maxHeight: h, maxFrameRate: 1 } } });
  const track = s.getVideoTracks()[0], reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader(); J.close = () => { J.close = null; track.stop(); reader.cancel().catch(() => {}); }; if (J.off) return J.close();
  let last = 0, spare = performance.now() + 8000; for (;;) {
    const { value: f, done } = await reader.read(); if (done || J.off) { f?.close(); return; } const o = J.o, t = performance.now(); if (o.wait || !front() || t - last < 900) { f.close(); continue; } last = t;
    const k = f.displayWidth / w, c = o.crop, g = new OffscreenCanvas(c.w, c.h), x = g.getContext('2d', { willReadFrequently: true }); x.drawImage(f, c.x * k, c.y * k, c.w * k, c.h * k, 0, 0, c.w, c.h); f.close();
    // 글줄이 있는지 먼저 싸게 본다. 놓칠 수 있으니 가끔은 그냥 읽어 본다
    const q = c.h > 700 ? 2 : 1, sw = Math.round(c.w / q), sh = Math.round(c.h / q); let im = x; if (q > 1) { im = new OffscreenCanvas(sw, sh).getContext('2d', { willReadFrequently: true }); im.drawImage(g, 0, 0, sw, sh); }
    const n = lines(im.getImageData(0, 0, sw, sh).data, sw, sh), sure = n >= 2; if (!sure && t < spare) continue; if (!sure) spare = t + 12e3; if (sure && J.n++ > (o.max || 20)) { spare = t + 12e3; J.n = 0; await sleep(3000); continue; }
    const r = await readList(g, sure || o.korean); if (J.off) return; seen({ ...r, bands: n, ms: Math.round(performance.now() - t) }); last = performance.now() - 300;
  }
}
