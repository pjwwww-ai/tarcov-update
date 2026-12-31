'use strict';
// 탈출구 조건표(exits.json, mapbuild/exits.py 가 만든다)를 받은 자료에 붙이고, 처음 찍힌 자리로 어느 쪽에서 출발했는지 짐작한다.
const T = require('./exits.json'), { near } = require('./raids');
const norm = (s) => String(s || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^0-9a-z가-힣]/g, '');
function find(map, e) {
  const L = T[map]?.ex; if (!L || e.f === 'scav') return null; const one = L.find((x) => x.k === e.k); if (one) return one; const n = [norm(e.k), norm(e.name)].filter(Boolean);
  const strict = (c) => c.sort((a, b) => b.t - a.t || (b.need?.length || 0) - (a.need?.length || 0))[0]; // 이름이 같은 것이 둘이면 까다로운 쪽으로 본다
  return strict(L.filter((x) => x.n.some((a) => n.includes(a)))) || strict(L.filter((x) => x.n.some((a) => a.length > 6 && n.some((b) => b.length > 6 && (a.includes(b) || b.includes(a)))))) || null;
}
const FIELDS = ['how', 'need', 'at', 'later', 'solo', 'train', 'car', 'coop', 'from'];
// t: 0 열림, 1 닫힌 판이 있음, 2 할 일(표에 없는 곳도 저절로 고르지 않게 여기), 3 특별한 물건, 4 닫힘 / from: 이쪽에서 출발했을 때만 열림
function tag(map, e, mode) {
  for (const f of [...FIELDS, 't', 'side']) delete e[f]; if (e.f === 'scav') { e.t = 0; return e; }
  const x = find(map, e), r = x && mode === 'pvp-season' && x.s ? { ...x, ...x.s } : x, S = T[map]?.sides;
  if (r) { e.t = r.t; for (const f of FIELDS) if (r[f] != null) e[f] = r[f]; } else if (/협동|co-?op/i.test(`${e.k} ${e.name}`)) Object.assign(e, { t: 2, how: '스캐브와 함께 나가야 함', coop: true }); else Object.assign(e, T[map] ? { t: 2, how: '열리는지 확인하지 못한 곳' } : { t: 1 });
  if (e.from && S) { const ko = e.from.map((s) => S[s].ko).filter(Boolean).join('·'); if (ko) e.side = ko; } return e;
}
const dress = (j, mode) => { for (const k in j.maps) for (const e of j.maps[k].ex) { tag(k, e, mode); if (e.train) e.dur = j.maps[k].dur; } return j; };
// 출발하고 sec 초가 지났을 때 p 에 있었다면 출발한 쪽은 어디였을까. 그동안 갈 수 있는 거리 안의 쪽을 모두 돌려준다
function startSide(map, p, sec = 0) {
  const S = T[map]?.sides; if (!S) return null; const D = Object.entries(S).map(([s, v]) => { let d = 1e9; for (let i = 0; i < v.at.length; i += 2) d = Math.min(d, Math.hypot(v.at[i] - p.x, v.at[i + 1] - p.z)); return [s, d]; }).sort((a, b) => a[1] - b[1]);
  const far = 25 + Math.max(0, sec) * 5.5, L = D.filter((x) => x[1] <= far).map((x) => x[0]); return L.length ? L : D[0][1] < 90 ? [D[0][0]] : null;
}
// 화면에서 읽은 탈출구 목록의 글에서 이 맵의 탈출구를 찾는다. 글자 몇 개가 틀려도 되지만, 비슷한 이름끼리는 더 닮은 쪽만 고른다
function readExits(text, L) {
  const rows = String(text || '').split('\n').map((t) => fold(t.replace(/^.{0,3}[xf][f1il]{1,3}[l1i]?\s*[0-9oil]{1,2}/i, ''))).filter((t) => t.length > 2), out = new Map();
  for (const r of rows) { let best = null; for (const e of L) for (const n of new Set([e.name, e.k].map((x) => fold(String(x || '').replace(/\(.*?\)|\[.*?\]/g, ''))).concat(fold(e.name)))) { if (n.length < 3) continue; const d = near(r, n), q = d / n.length; if (d <= (n.length > 12 ? 4 : n.length > 7 ? 2 : n.length > 4 ? 1 : 0) && (!best || q < best.q || (q === best.q && n.length > best.n))) best = { q, e, n: n.length }; } if (best && (!out.has(best.e.id) || out.get(best.e.id) > best.q)) out.set(best.e.id, best.q); }
  return [...out.keys()];
}
const fold = (s) => String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '').replace(/[0oq]/g, 'o').replace(/[1il|]/g, 'l').replace(/5/g, 's').replace(/8/g, 'b');
const sideName = (map, L) => (L?.length === 1 && T[map]?.sides?.[L[0]]?.ko) || null;
module.exports = { readExits, tag, dress, startSide, sideName, norm };
