// 출발 자리표 만들기: node mapbuild/spawns.mjs <SPT 자료 폴더(database)> <tarkov.dev 맵 자료.json>
// 맵 하나만 새로 넣을 때는 뒤에 맵 이름을 붙인다(나머지는 그대로 둔다).
// 자리는 지금 게임 자료(tarkov.dev), 처음 바라보는 쪽과 출발한 편은 SPT 자료에서 같은 자리를 찾아 붙인다. 층은 3D 맵의 방으로 정한다.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { parseMap } from '../app/ui/js/tnm.js'; import { MapView } from '../app/ui/js/view.js';
const [db, live, only] = process.argv.slice(2), root = path.join(import.meta.dirname, '..', 'app'); const vals = (o) => (Array.isArray(o) ? o : Object.values(o || {})), j = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const F = { customs: 'bigmap', interchange: 'interchange', woods: 'woods', shoreline: 'shoreline', reserve: 'rezervbase', lighthouse: 'lighthouse', 'streets-of-tarkov': 'tarkovstreets', 'ground-zero': 'sandbox', factory: 'factory4_day', 'the-lab': 'laboratory', 'the-labyrinth': 'labyrinth' };
const data = j(live), maps = vals((data.data || data).maps || data.data || data), r1 = (v) => Math.round(v * 10) / 10, out = only ? j(path.join(root, 'main', 'spawns.json')) : {};
for (const file of fs.readdirSync(path.join(root, 'maps'))) {
  const k = file.replace('.tnm', ''); if (only && k !== only) continue; const L = maps.find((m) => m.normalizedName === k); if (!L) { console.log(k, '자료 없음'); continue; } const b = zlib.gunzipSync(fs.readFileSync(path.join(root, 'maps', file))), map = parseMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const old = F[k] ? j(path.join(db, 'locations', F[k], 'base.json')).SpawnPointParams : [], sides = []; const view = Object.assign(Object.create(MapView.prototype), { map, gar: null }), level = (p) => (map.floors.length ? view.levelAt(-p.x, p.y, p.z) : null); const row = (s, scav) => {
    const p = s.position; let o = null, d = 3; for (const q of old) { const e = Math.hypot(q.Position.x - p.x, q.Position.y - p.y, q.Position.z - p.z), t = (q.Sides.includes('Savage') && !q.Sides.includes('Pmc')) === scav; if (t && e < d) { d = e; o = q; } }
    let side = -1; if (!scav && o?.Infiltration) { side = sides.indexOf(o.Infiltration); if (side < 0) side = sides.push(o.Infiltration) - 1; } return [r1(p.x), r1(p.y), r1(p.z), o ? Math.round(((o.Rotation % 360) + 360) % 360) : null, level(p), side]; };
  const P = vals(L.spawns).filter((s) => s.categories.includes('player')), pmc = P.filter((s) => s.sides.some((q) => q === 'pmc' || q === 'all')).map((s) => row(s, false)), scav = P.filter((s) => s.sides.includes('scav') || s.sides.includes('all')).map((s) => row(s, !s.sides.includes('all')));
  out[k] = { sides, pmc, scav }; console.log(k.padEnd(18), 'PMC', pmc.length, '방향 모름', pmc.filter((s) => s[3] == null).length, '편', sides.join('/'), '층', [...new Set(pmc.map((s) => s[4]))].join(','), '| 스캐브', scav.length, '방향 모름', scav.filter((s) => s[3] == null).length);
}
fs.writeFileSync(path.join(root, 'main', 'spawns.json'), JSON.stringify(out)); console.log(fs.statSync(path.join(root, 'main', 'spawns.json')).size, '바이트');
