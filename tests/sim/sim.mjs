import fs from 'node:fs'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), R = new URL('../../app/', import.meta.url).pathname; const { Tracker, Grid, wrap, BASE, YAW } = require(R + 'main/track.js'); const { Nav } = await import('../../app/ui/js/nav.js'); const { parseMap } = await import(R + 'ui/js/tnm.js');
export const load = (k) => { const b = zlib.gunzipSync(fs.readFileSync(`${R}maps/${k}.tnm`)); return parseMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const F = { customs: 'bigmap', interchange: 'interchange', woods: 'woods', shoreline: 'shoreline', reserve: 'rezervbase', lighthouse: 'lighthouse', 'streets-of-tarkov': 'tarkovstreets', 'ground-zero': 'sandbox', factory: 'factory4_day' };
export const spawns = (k) => { const b = JSON.parse(fs.readFileSync(`${process.env.SPT || '/home/user/paulov-t/paulov.tarkov.db'}/database/locations/${F[k]}/base.json`, 'utf8')); return b.SpawnPointParams.filter((s) => s.Categories.includes('Player') && !(s.Sides.length === 1 && s.Sides[0] === 'Savage')).map((s) => ({ x: s.Position.x, y: s.Position.y, z: s.Position.z, yaw: s.Rotation, side: s.Infiltration })); };
let sd = 1; const rnd = () => ((sd = (sd * 48271) % 2147483647) / 2147483647), g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283185 * rnd());
export const seed = (n) => (sd = (n * 7919 + 13) % 2147483647);
const D = Math.PI / 180;
export function spoil(m) { // 지도가 실제와 조금 다를 때: 전체가 살짝 밀리고, 없는 벽이 있거나 있는 벽이 없다
  const n = m.nav, c = m.navGrid.slice(), out = new Uint8Array(c.length), sx = Math.round(g() * 1.0 / n.r), sz = Math.round(g() * 1.0 / n.r), S = n.w * n.h; for (let l = 0; l < c.length / S; l++) for (let j = 0; j < n.h; j++) for (let i = 0; i < n.w; i++) { const a = i + sx, b = j + sz; out[l * S + j * n.w + i] = a < 0 || b < 0 || a >= n.w || b >= n.h ? 0 : c[l * S + b * n.w + a]; }
  const K = Math.round((n.w * n.h * n.r * n.r) / 4000); for (let q = 0; q < K; q++) { const i = Math.floor(rnd() * n.w), j = Math.floor(rnd() * n.h), L = Math.round((4 + rnd() * 10) / n.r), h = rnd() < 0.5, add = rnd() < 0.6; for (let t = 0; t < L; t++) for (let e = 0; e < 2; e++) { const a = h ? i + t : i + e, b = h ? j + e : j + t; if (a < n.w && b < n.h) { const k = b * n.w + a; if (add ? out[k] > 0 && out[k] < 20 : out[k] === 40 || out[k] === 41) out[k] = add ? 40 : 3; } } }
  return new Grid(m, out);
}
// 사람처럼 걷는 가짜 플레이어. 100ms 마다 {dt, dx, f, s, press} 와 진짜 자리를 낸다
export function* player(m, nav, start, { minutes = 10, sens = 0.7, kw = 1, ks = 1, gain = 1, dy = 0, flick = 28 } = {}) {
  let stuck = 0, vx = 0, vz = 0, fac = 1; let x = start.x, z = start.z, yaw = start.yaw + dy, st = 130, run = false, cooldown = 0, rest = 0, side = 0, sideT = 0, path = null, k = 0; const dt = 0.1; const free = (a, b) => { const c = nav.at({ x: -a, z: b, level: 1 }); return c > 0 && c < 20; };
  for (let t = 0; t < minutes * 600; t++) {
    if (!path || k >= path.length) { for (let q = 0; q < 40; q++) { const a = rnd() * 360 * D, d = 90 + rnd() * 330, gx = x + Math.sin(a) * d, gz = z + Math.cos(a) * d; if (!free(gx, gz)) continue; const r = nav.find({ x: -x, z, level: 1 }, { x: -gx, z: gz, level: 1 }, rnd() < 0.5 ? 'fast' : 'hide'); if (r && r.pts.length > 1 && r.cost < d * 6) { path = r.pts.map((p) => [-p[0], p[1]]); k = 1; break; } } if (!path || k >= path.length) { yield { i: { dt, dx: 0, f: 0, s: 0 }, x, z, yaw }; continue; } if (rnd() < 0.5) rest = 5 + rnd() * 25; }
    let press = false, f = 0, s = 0, want = yaw;
    if (rest > 0) { rest -= dt; want = yaw + g() * 4; if (rnd() < 0.02) want += g() * (flick > 28 ? 110 : 60); run = false; }
    else {
      while (k < path.length && Math.hypot(path[k][0] - x, path[k][1] - z) < 1.2) k++; if (k >= path.length) { yield { i: { dt, dx: 0, f: 0, s: 0 }, x, z, yaw }; continue; }
      const dir = Math.atan2(path[k][0] - x, path[k][1] - z) / D; if (sideT > 0) sideT -= dt; else if (!run && rnd() < 0.012) { side = [45, -45, 90, -90][Math.floor(rnd() * 4)]; sideT = 0.6 + rnd() * 2.5; } else side = 0;
      if (cooldown > 0) cooldown -= dt; if (!run && cooldown <= 0 && !side && st > 40 && rnd() < 0.03) { run = true; press = true; } else if (run && (st < 4 || rnd() < 0.006)) { if (st > 4) press = true; run = false; cooldown = 3 + rnd() * 10; }
      want = dir - side + g() * 2; const err = Math.abs(wrap(want - yaw)); if (err < 50) { f = Math.abs(side) > 60 ? 0 : 1; s = Math.sign(side); } else if (run) { run = false; press = false; }
    }
    const fl = rest > 0 ? flick : 28; const d = Math.max(-fl, Math.min(fl, wrap(want - yaw) * (rest > 0 && flick > 28 ? 0.7 : 0.45))); const counts = Math.round(d / (sens * YAW * gain)); yaw += counts * sens * YAW * gain; st = run ? st - 4 * dt : Math.min(130, st + 3 * dt);
    if (rnd() < 0.02) fac = Math.exp(g() * 0.05); { const go = f || s, a0 = go ? Math.atan2(s, f) / D : 0, v = !go ? 0 : (run ? BASE.sprint * ks : BASE.walk * kw * (f ? (s ? 0.96 : 1) : 0.86)) * fac, h = (yaw + a0) * D, al = 1 - Math.exp(-dt / 0.28); vx += (Math.sin(h) * v - vx) * al; vz += (Math.cos(h) * v - vz) * al; const nx = x + vx * dt, nz = z + vz * dt; const ox = x, oz = z; if (free(nx, nz)) { x = nx; z = nz; } else if (free(nx, z)) x = nx; else if (free(x, nz)) z = nz; if (go && Math.hypot(x - ox, z - oz) < v * dt * 0.3) { stuck += dt; if (stuck > 0.6) { path = null; stuck = 0; } } else stuck = 0; }
    yield { i: { dt, dx: counts * sens, f, s, press }, x, z, yaw, run };
  }
}
export { Tracker, Grid, wrap, Nav, rnd, g };
