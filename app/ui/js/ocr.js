// 화면 글자 읽기(결과 화면, 탈출구 목록). 모두 이 컴퓨터 안에서 한다.
const W = {}, idle = {};
async function worker(lang) {
  if (!W[lang]) W[lang] = (async () => { if (!window.Tesseract) await (window.tess ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/ui/vendor/ocr/tesseract.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); })); const w = await Tesseract.createWorker(lang, 1, { workerPath: '/ui/vendor/ocr/worker.min.js', corePath: '/ui/vendor/ocr/core.js', langPath: '/ui/vendor/ocr', cacheMethod: 'none', workerBlobURL: false, gzip: true }); await w.setParameters({ tessedit_pageseg_mode: lang === 'eng' ? '6' : '11', preserve_interword_spaces: '1' }); return w; })().catch((e) => { delete W[lang]; throw e; });
  return W[lang];
}
export const warm = () => { for (const l of ['eng', 'kor']) worker(l).catch(() => {}); }; // 목록이 뜨기 전에 미리 불러 둔다
async function read(canvas, lang) { const w = await worker(lang); clearTimeout(idle[lang]); idle[lang] = setTimeout(async () => { const q = W[lang]; delete W[lang]; (await q)?.terminate(); }, 12e4); const r = await w.recognize(await canvas.convertToBlob({ type: 'image/png' })); return { text: r.data.text, conf: r.data.confidence }; }
// 밝은 글자만 남겨 흰 바탕에 검은 글자로 뒤집는다
function ink(g, w, h, lo = 95, hi = 150) { const d = g.getImageData(0, 0, w, h), a = d.data, k = 255 / (hi - lo); for (let i = 0; i < a.length; i += 4) { const v = Math.max(a[i], a[i + 1], a[i + 2]); const o = v > hi ? 0 : v < lo ? 255 : 255 - (v - lo) * k; a[i] = a[i + 1] = a[i + 2] = o; } g.putImageData(d, 0, 0); }
// o: { w, h, data } 화면에서 자른 그림. 색 차례가 뒤바뀌어 있어도 된다 (가장 밝은 색만 본다)
const sheet = (o) => { const c = new OffscreenCanvas(o.w, o.h); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(o.data.buffer, o.data.byteOffset, o.data.byteLength), o.w, o.h), 0, 0); return c; };
export async function readImage(o) {
  const k = Math.min(1, 1500 / o.w), c = new OffscreenCanvas(Math.round(o.w * k), Math.round(o.h * k)), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(sheet(o), 0, 0, c.width, c.height); ink(g, c.width, c.height); return read(c, 'kor');
}
// 오른쪽 위 탈출구 목록. o: 그 자리만 자른 그림. 이름은 대개 영어, 줄 머리와 몇몇 이름은 한국어라 두 번 읽는다. both 가 아니면 영어 글자가 보일 때만 한국어로도 읽는다
export async function readList(o, both = true) {
  const k = o.h < 700 ? 2 : 1, c = new OffscreenCanvas(o.w * k, o.h * k), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(sheet(o), 0, 0, c.width, c.height); ink(g, c.width, c.height, 110, 190);
  const eng = (await read(c, 'eng')).text; return { eng, kor: both || /[A-Za-z]{5}/.test(eng) ? (await read(c, 'kor')).text : '' };
}
