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
export async function readImage(png) {
  const im = await createImageBitmap(new Blob([png], { type: 'image/png' })), c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); ink(g, c.width, c.height); return read(c, 'kor');
}
// 오른쪽 위 탈출구 목록. im: 그 자리만 자른 그림. 이름은 대개 영어, 줄 머리와 몇몇 이름은 한국어라 두 번 읽는다. both 가 아니면 영어 글자가 보일 때만 한국어로도 읽는다
export async function readList(im, both = true) {
  const k = im.height < 700 ? 2 : 1, c = new OffscreenCanvas(im.width * k, im.height * k), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); ink(g, c.width, c.height, 110, 190);
  const eng = (await read(c, 'eng')).text; return { eng, kor: both || /[A-Za-z]{5}/.test(eng) ? (await read(c, 'kor')).text : '' };
}
// 글줄이 여러 개 떠 있을 만한 그림인지 싸게 본다: 밝고 어두운 것이 잦게 바뀌는 가로줄이 띠를 이루고, 띠 사이가 비어 있다
export function lines(d, w, h) {
  const hit = new Uint16Array(h); for (let y = 0; y < h; y++) { let n = 0, up = false; for (let x = 0, i = y * w * 4; x < w - 2; x++, i += 4) { const a = d[i + 1], b = d[i + 9], q = b - a; if (!up && q > 55 && b > 150) { n++; up = true; } else if (up && q < -45) up = false; } hit[y] = n; }
  let bands = 0, run = 0, quiet = 0; for (let y = 0; y <= h; y++) { if (y < h && hit[y] >= 7) { run++; quiet = 0; } else if (run && ++quiet > 1) { if (run >= 5 && run <= 34) bands++; run = 0; } } return bands;
}
