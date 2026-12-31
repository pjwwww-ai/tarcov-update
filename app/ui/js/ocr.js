// 결과 화면의 글자 읽기. 모두 이 컴퓨터 안에서 한다.
let W = null, idle;
async function worker() {
  if (!W) W = (async () => { if (!window.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/ui/vendor/ocr/tesseract.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); }); const w = await Tesseract.createWorker('kor', 1, { workerPath: '/ui/vendor/ocr/worker.min.js', corePath: '/ui/vendor/ocr/core.js', langPath: '/ui/vendor/ocr', cacheMethod: 'none', workerBlobURL: false, gzip: true }); await w.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' }); return w; })().catch((e) => { W = null; throw e; });
  return W;
}
export async function readImage(png) {
  const im = await createImageBitmap(new Blob([png], { type: 'image/png' })), c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height), a = d.data; // 밝은 글자만 남겨 흰 바탕에 검은 글자로 뒤집는다
  for (let i = 0; i < a.length; i += 4) { const v = Math.max(a[i], a[i + 1], a[i + 2]); const o = v > 150 ? 0 : v < 95 ? 255 : 255 - (v - 95) * 4.6; a[i] = a[i + 1] = a[i + 2] = o; } g.putImageData(d, 0, 0);
  const w = await worker(); clearTimeout(idle); idle = setTimeout(async () => { const q = W; W = null; (await q)?.terminate(); }, 12e4); const r = await w.recognize(await c.convertToBlob({ type: 'image/png' })); return { text: r.data.text, conf: r.data.confidence };
}
