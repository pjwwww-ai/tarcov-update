// 화면 글자 읽기(결과 화면, 탈출구 목록). 모두 이 컴퓨터 안에서 한다.
const W = {}, idle = {};
async function worker(lang) {
  if (!W[lang]) W[lang] = (async () => { if (!window.Tesseract) await (window.tess ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/ui/vendor/ocr/tesseract.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); })); const w = await Tesseract.createWorker(lang, 1, { workerPath: '/ui/vendor/ocr/worker.min.js', corePath: '/ui/vendor/ocr/core.js', langPath: '/ui/vendor/ocr', cacheMethod: 'none', workerBlobURL: false, gzip: true }); await w.setParameters({ tessedit_pageseg_mode: lang === 'eng' ? '6' : '11', preserve_interword_spaces: '1' }); return w; })().catch((e) => { delete W[lang]; throw e; });
  return W[lang];
}
async function read(canvas, lang) { const w = await worker(lang); clearTimeout(idle[lang]); idle[lang] = setTimeout(async () => { const q = W[lang]; delete W[lang]; (await q)?.terminate(); }, 12e4); const r = await w.recognize(await canvas.convertToBlob({ type: 'image/png' })); return { text: r.data.text, conf: r.data.confidence }; }
// 밝은 글자만 남겨 흰 바탕에 검은 글자로 뒤집는다
function ink(g, w, h, lo = 95, hi = 150) { const d = g.getImageData(0, 0, w, h), a = d.data, k = 255 / (hi - lo); for (let i = 0; i < a.length; i += 4) { const v = Math.max(a[i], a[i + 1], a[i + 2]); const o = v > hi ? 0 : v < lo ? 255 : 255 - (v - lo) * k; a[i] = a[i + 1] = a[i + 2] = o; } g.putImageData(d, 0, 0); }
export async function readImage(png) {
  const im = await createImageBitmap(new Blob([png], { type: 'image/png' })), c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); ink(g, c.width, c.height); return read(c, 'kor');
}
// 오른쪽 위 탈출구 목록. im: 그 자리만 자른 그림, korean: 한글로 된 이름이 있는 맵
export async function readList(im, korean) {
  const k = im.height < 700 ? 2 : 1, c = new OffscreenCanvas(im.width * k, im.height * k), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); ink(g, c.width, c.height, 110, 190); const a = await read(c, 'eng'); if (!korean) return a.text; const b = await read(c, 'kor'); return a.text + '\n' + b.text;
}
