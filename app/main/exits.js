'use strict';
// 탈출구 조건표(exits.json, mapbuild/exits.py 가 만든다)를 받은 자료에 붙이고, 처음 찍힌 자리로 어느 쪽에서 출발했는지 짐작한다.
const T = require('./exits.json'), KEY = require('./keys.json'), { near } = require('./raids'), { toward } = require('./maps');
const norm = (s) => String(s || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^0-9a-z가-힣]/g, '');
function find(map, e) {
  const L = T[map]?.ex; if (!L || e.f === 'scav') return null; const one = L.find((x) => x.k === e.k); if (one) return one; const n = [norm(e.k), norm(e.name)].filter(Boolean);
  const strict = (c) => c.sort((a, b) => b.t - a.t || (b.need?.length || 0) - (a.need?.length || 0))[0]; // 이름이 같은 것이 둘이면 까다로운 쪽으로 본다
  return strict(L.filter((x) => x.n.some((a) => n.includes(a)))) || strict(L.filter((x) => x.n.some((a) => a.length > 6 && n.some((b) => b.length > 6 && (a.includes(b) || b.includes(a)))))) || null;
}
const FIELDS = ['how', 'need', 'at', 'later', 'solo', 'train', 'car', 'coop', 'from', 'pull'];
// t: 0 열림, 1 닫힌 판이 있음, 2 할 일(표에 없는 곳도 저절로 고르지 않게 여기), 3 특별한 물건, 4 닫힘 / from: 이쪽에서 출발했을 때만 열림
function tag(map, e, mode) {
  for (const f of [...FIELDS, 't', 'side']) delete e[f]; if (e.f === 'scav') { e.t = 0; return e; }
  const x = find(map, e), r = x && mode === 'pvp-season' && x.s ? { ...x, ...x.s } : x, S = T[map]?.sides;
  if (r) { e.t = r.t; for (const f of FIELDS) if (r[f] != null) e[f] = r[f]; } else if (/협동|co-?op/i.test(`${e.k} ${e.name}`)) Object.assign(e, { t: 2, how: '스캐브와 함께 나가야 함', coop: true }); else Object.assign(e, T[map] ? { t: 2, how: '열리는지 확인하지 못한 곳' } : { t: 1 });
  if (e.from && S) { const ko = e.from.map((s) => S[s].ko).filter(Boolean).join('·'); if (ko) e.side = ko; } return e;
}
const RAW = /^[a-z0-9]+(?:_[a-z0-9]+)+$/i; // 게임에도 아직 번역이 없어 열쇠가 그대로 온 글 (tr_woods_eol_01_DESC)
const dress = (j, mode) => { for (const k in j.maps) { for (const e of j.maps[k].ex) { tag(k, e, mode); if (e.train) e.dur = j.maps[k].dur; } for (const t of j.maps[k].tr || []) { if (RAW.test(t.name)) t.name = t.to ? toward(t.to) : '다른 맵으로 이동'; if (RAW.test(t.cond)) t.cond = ''; } for (const l of j.maps[k].lock || []) l.key = l.key || KEY[l.kid] || ''; } return j; };
// 출발하고 sec 초가 지났을 때 p 에 있었다면 출발한 쪽은 어디였을까. 그동안 갈 수 있는 거리 안의 쪽을 모두 돌려준다
function startSide(map, p, sec = 0) {
  const S = T[map]?.sides; if (!S) return null; const D = Object.entries(S).map(([s, v]) => { let d = 1e9; for (let i = 0; i < v.at.length; i += 2) d = Math.min(d, Math.hypot(v.at[i] - p.x, v.at[i + 1] - p.z)); return [s, d]; }).sort((a, b) => a[1] - b[1]);
  const far = 25 + Math.max(0, sec) * 5.5, L = D.filter((x) => x[1] <= far).map((x) => x[0]); return L.length ? L : D[0][1] < 90 ? [D[0][0]] : null;
}
// 화면에서 읽은 글에서 이번 판 탈출구 목록을 찾는다. t: { eng, kor } 같은 자리를 두 번 읽은 글, L: 내가 쓸 수 있는 탈출구
// 돌려주는 것 ids: 이름이 맞은 탈출구, rows: 목록에 보인 줄 수, head: 제목이나 '탈출구 01' 같은 줄 머리가 있었는지
function readExits(t, L) {
  const split = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean), E = split(t?.eng ?? t), K = split(t?.kor), out = new Set(), left = [];
  const names = L.flatMap((e) => [...new Set([e.name, String(e.name || '').replace(/\(.*?\)|\[.*?\]/g, ''), / |^[^_]{6,}$/.test(e.k || '') ? e.k : ''].map(fold))].filter((n) => n.length > 1).map((n) => ({ e, n, max: slack(n) })));
  const put = (name) => { for (const e of L) if (e.name === name) out.add(e.id); };
  for (const row of [...E, ...K]) {
    const r = fold(row); if (r.length < 2) continue; let q = 0, best = new Set(); const bare = fold(row.replace(HEAD, ''));
    for (const { e, n, max } of names) { let d = 0; if (n.length < 4) { if (bare !== n && !row.split(/\s+/).some((w) => fold(w) === n && /\w-\w/.test(w))) continue; } else if ((d = near(r, n)) > max) continue; const v = n.length - d * 3; if (v > q) { q = v; best = new Set([e.name]); } else if (v === q) best.add(e.name); }
    if (best.size === 1) put([...best][0]); else if (best.size) left.push(best);
  }
  const hit = new Set(L.filter((e) => out.has(e.id)).map((e) => e.name)); for (const b of left) { const c = [...b].filter((n) => !hit.has(n)); if (c.length === 1 && c.length < b.size) put(c[0]); } // Gate 0 과 Gate 3 처럼 헷갈리면, 다른 줄에서 이미 나온 것을 뺀다
  const rows = Math.max(count(E.map((x) => /[ex]{1,2}[fp][il1|!]{1,3}\s?([0-9a-z]{2})\b/i.exec(x))), count(K.filter((x) => !/목.?록/.test(x)).map((x) => /^.{0,3}탈.{0,2}구\s*(\S{0,2})/.exec(x))));
  return { ids: [...out], rows, head: rows > 0 || E.some((x) => near(fold(x), fold('find an extraction point')) < 5) || K.some((x) => /탈.{0,2}구\s*목.?록/.test(x)) };
}
const HEAD = /^.{0,3}(탈.{0,2}구|[ex]{1,2}[fp][il1|!]{1,3})\s*[0-9a-z이]{1,2}\s/i;
// 줄 머리의 번호로 줄 수를 센다. 번호를 잘못 읽었을 수 있어 센 것보다 많이 크면 버린다
const count = (M) => { const L = M.filter(Boolean), n = new Set(L.map((m) => +String(m[1]).toLowerCase().replace(/[oq이]/g, '0').replace(/[tli|]/g, '1').replace(/z/g, '2').replace(/s/g, '5').replace(/b/g, '8')).filter((v) => v > 0 && v < 21)), top = Math.max(0, ...n); return top && top <= n.size + 2 ? top : Math.max(n.size, 0) || L.length; };
const slack = (n) => (/[가-힣]/.test(n) ? (n.length < 4 ? 0 : n.length < 7 ? 1 : 2) : n.length < 5 ? 0 : n.length < 8 ? 1 : n.length < 13 ? 2 : 4); // 틀려도 되는 글자 수
const fold = (s) => String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '').replace(/[0oq]/g, 'o').replace(/[1il|]/g, 'l').replace(/5/g, 's').replace(/8/g, 'b');
const sideName = (map, L) => (L?.length === 1 && T[map]?.sides?.[L[0]]?.ko) || null;
// 미리 골라 둔 탈출구가 다 읽은 이번 판 목록에 없으면 그 탈출구. 게임이 목록에 보여 주지 않는 비밀 탈출구는 따지지 않는다
const missed = (L, open, end) => (open?.sure && L.find((e) => e.id === end && !open.ids.includes(e.id) && !/secret/i.test(e.k || ''))) || null;
module.exports = { missed, readExits, tag, dress, startSide, sideName, norm };
