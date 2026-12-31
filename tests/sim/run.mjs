import { load, spawns, seed, spoil, player, Tracker, Nav, g, wrap } from './sim.mjs';
const [mapsArg, N = 12, mode = 'known', learned = '0', eye = '0'] = process.argv.slice(2);
for (const k of mapsArg.split(',')) {
  const m = load(k), nav = new Nav(m), SP = spawns(k); const E = {}, hit = {}, rr = {}; let ms = 0, steps = 0; const marks = mode === 'known' ? [30, 60, 120, 240, 480] : [60, 120, 200, 400, 800];
  for (let q = 0; q < +N; q++) {
    seed(q + 1); const s = SP[Math.floor((q * 37) % SP.length)], grid = spoil(m), T0 = 0; const kw = Math.exp(g() * 0.12), ks = kw * Math.exp(g() * 0.04), gain = 1 + g() * 0.03; const T = new Tracker(grid, +learned ? { walk: kw * (1 + g() * 0.025), sprint: ks * (1 + g() * 0.025), gain: gain * (1 + g() * 0.006), runs: 5 } : {}, +(process.env.P || 900));
    T.begin(mode === 'known' ? [s] : SP.map((p) => ({ ...p }))); let t = 0, go = 0, px = s.x, pz = s.z, mi = 0;
    for (const p of player(m, nav, s, { minutes: mode === 'known' ? 8.2 : 12, kw, ks, gain, dy: g() * 5 })) { t += 0.1; go += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z; const a = performance.now(); if (+eye && steps % 5 === 0) T.see({ run: (Math.random() < +eye) === !!p.run ? 0.8 : 0.2 }); T.step(p.i); ms += performance.now() - a; steps++; const at = mode === 'known' ? t : go; if (mi < marks.length && at >= marks[mi]) { const e = T.get(), d = Math.hypot(e.x - p.x, e.z - p.z); (E[marks[mi]] ||= []).push(d); (hit[marks[mi]] ||= []).push([d < 40, e.p]); (rr[marks[mi]] ||= []).push(e.r); mi++; } if (mi >= marks.length) break; }
  }
  const med = (a, f = 0.5) => [...a].sort((p, q) => p - q)[Math.min(a.length - 1, Math.floor(a.length * f))]; console.log(k.padEnd(18), marks.map((x) => E[x] ? `${x}${mode === 'known' ? '초' : 'm'}: ${med(E[x]).toFixed(0)}/${med(E[x], 0.85).toFixed(0)}m ${mode === 'known' ? '' : `맞음 ${Math.round(hit[x].filter((h) => h[0]).length / hit[x].length * 100)}% (몫 ${med(hit[x].map((h) => h[1])).toFixed(2)})`} r${med(rr[x]).toFixed(0)}` : '-').join(' | '), `${(ms / steps).toFixed(3)}ms/걸음`);
}
