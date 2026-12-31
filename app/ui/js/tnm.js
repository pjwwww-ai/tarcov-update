// 맵 파일(.tnm) 읽기. gzip 안에 "TNM1" + 머리(JSON) + 숫자 배열들이 들어 있다.
export async function loadMap(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('맵 파일을 열지 못했습니다: ' + url);
  const raw = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return parseMap(raw);
}

export function parseMap(raw) {
  const dv = new DataView(raw);
  if (dv.getUint32(0, false) !== 0x544e4d31) throw new Error('맵 파일 형식이 다릅니다');
  const n = dv.getUint32(4, true);
  const m = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, n)));
  const base = 8 + n;
  const at = (k, C) => new C(raw, base + m.buf[k][0], m.buf[k][1] / C.BYTES_PER_ELEMENT);
  m.pos = at('pos', Uint16Array);
  m.mat = at('mat', Uint8Array);
  m.idx = at('idx', Uint32Array);
  m.height = at('height', Float32Array);
  m.lightWebp = at('light', Uint8Array);
  m.navGrid = at('nav', Uint8Array);
  m.trees = at('trees', Uint16Array);
  m.rpos = at('rpos', Uint16Array);
  m.ridx = at('ridx', Uint32Array);
  m.w = m.nx * m.cell;
  m.d = m.nz * m.cell;
  return m;
}

// 땅 높이. mapbuild 의 Terrain.at 과 같은 삼각형으로 잰다.
export function groundAt(m, x, z) {
  const fx = Math.min(Math.max((x - m.x0) / m.cell, 0), m.nx - 1e-6);
  const fz = Math.min(Math.max((z - m.z0) / m.cell, 0), m.nz - 1e-6);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, s = m.nx + 1, h = m.height;
  const a = h[j * s + i], b = h[j * s + i + 1], c = h[(j + 1) * s + i + 1], d = h[(j + 1) * s + i];
  return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u;
}
