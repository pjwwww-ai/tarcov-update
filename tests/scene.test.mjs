// 맵을 하나도 빠짐없이 3D로 세워 본다(화면 카드 없이): 층마다 바닥이 있고, 땅과 건물의 점이 모두 온전한 숫자인지
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { parseMap } from '../app/ui/js/tnm.js'; import { buildScene, sharedUniforms } from '../app/ui/js/scene.js';
const pen = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }); globalThis.document ??= { createElement: () => ({ getContext: () => pen }) }; globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });
const keys = fs.readdirSync(new URL('../app/maps/', import.meta.url)).filter((f) => f.endsWith('.tnm')).map((f) => f.slice(0, -4));
for (const k of keys) test(`3D로 세우기: ${k}`, async () => {
  const b = zlib.gunzipSync(fs.readFileSync(new URL(`../app/maps/${k}.tnm`, import.meta.url))), m = parseMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), out = buildScene(m, sharedUniforms()); await out.ready;
  assert.deepEqual([...out.floors.keys()].sort((a, c) => a - c), m.floors.map((f) => f.level).sort((a, c) => a - c)); assert.equal(!!out.flights, !!m.hall); assert.equal(!!out.ramps, !!m.ramps);
  let tri = 0; out.root.traverse((o) => { const g = o.geometry; if (!g) return; const p = g.getAttribute('position'); if (!p) return; for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) assert.fail(`${o.name || o.type}: 깨진 점`); tri += (g.index ? g.index.count : p.count) / 3; }); assert.ok(tri > 2000, `${tri}`); for (const g of out.floors.values()) { let n = 0; g.traverse((o) => { n += o.geometry?.index?.count || 0; }); assert.ok(n > 0); } out.dispose();
});
