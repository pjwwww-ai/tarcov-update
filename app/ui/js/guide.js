// 안내: 고른 퀘스트의 자리를 모아 도는 순서를 정하고, 길을 찾고, 다음에 할 일을 알려 준다.
import { Nav, nextTurn } from './nav.js';
import { toWorld, yawToHeading, angDiff, inPoly } from './view.js';
import { ic, dist } from './util.js';
import { FLOOR, ko } from './ko.js';
import { gate, isScav, pickExit } from './exits.js';
import { length, legs, short } from './inside.js';

const SPEED = 3.9; // 걷고 뛰는 평균 빠르기(m/s)
export class Guide {
  constructor(view, act) { this.v = view; this.act = act; this.info = null; this.from = null; this.n = 0; this.list = []; }
  open(m, key) { this.nav = new Nav(m); this.key = key; this.from = null; this.info = null; this.list = []; this.end = null; }
  spot(p) { const w = toWorld(p), v = this.v; if (p.est != null) { const q = v.soft(p); w.y = q.y; w.level = q.level; return w; } w.level = p.hi != null ? v.levelIn(w.x, w.z, p.lo, p.hi) : v.levelAt(w.x, w.y ?? 0, w.z); return w; }
  // 이 맵에서 들를 곳
  targets(S, D) {
    const out = [], q = S.quest || { picks: [], objs: {} }, skip = new Set(S.plan?.visited || []);
    for (const id of q.picks) { const t = D.byId.get(id); if (!t) continue; for (const o of t.obj) { const at = o.at.filter((a) => a.map === this.key); if (at.length) out.push({ id: o.id, quest: id, name: t.name, text: o.text, item: o.item, spots: at.map((a) => ({ ...this.spot(a), ring: a.ring })), done: !!q.objs[o.id], seen: skip.has(o.id) }); } }
    for (const x of S.plan?.extra || []) if (x.map === this.key) out.push({ id: x.id, name: x.name, text: x.text || '직접 찍은 곳', own: true, spots: [this.spot(x)], seen: skip.has(x.id) });
    return out;
  }
  exits(S, D) { const M = D.maps[this.key]; if (!M) return []; const scav = isScav(S); return M.ex.filter((e) => e.f === 'shared' || e.f === (scav ? 'scav' : 'pmc')).map((e) => ({ ...e, w: this.spot(e) })); }

  // 두 자리 사이의 길. 큰 건물의 위층이나 지하는 그 건물 계단까지 따로 찾아 잇는다
  way(a, b, mode) {
    if (this.nav.levels.length > 1) return this.nav.find(a, b, mode); // 층마다 걷기 격자가 있는 맵(실내 맵, 리저브)은 그대로 찾는다
    const H = this.v.houses, h = !this.v.map.indoor && a.level != null && b.level != null && (a.level !== 1 || b.level !== 1) ? H.at(a.x, a.z, a.level) : null; if (h && h === H.at(b.x, b.z, b.level)) { const r = H.nav(h)?.find(a, b, mode); if (r) return r; } // 같은 건물 안
    const A = H.down(a, b, mode), B = H.down(b, a, mode); if (!A && !B) return this.nav.find(a, b, mode);
    const m = this.nav.find(A ? A.end : a, B ? B.end : b, mode); if (!m) return null; const pts = [...(A ? A.pts : []), ...m.pts, ...(B ? B.pts.slice().reverse() : [])]; return { pts, len: length(pts) };
  }
  // 걸어가는 동안: 찾아 둔 길 위를 따라가며 남은 거리와 돌 곳만 새로 말한다. 길에서 벗어났으면 false
  move(p) {
    const L = this.segs; if (!L?.[0]?.pts || !this.nav) return false; const me = this.spot(p), P = L[0].pts; let best = 1e9, at = 0, q = null; for (let i = 0; i + 1 < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((me.x - ax) * dx + (me.z - az) * dz) / l)), d = Math.hypot(ax + dx * t - me.x, az + dz * t - me.z); if (d < best - 0.01) { best = d; at = i; q = [ax + dx * t, az + dz * t, P[i][2]]; } }
    if (best > 14) return false; const pts = [q, ...P.slice(at + 1)]; if (pts.length < 2) return false; const len = length(pts); if (len < 9) return false; this.tell([{ ...L[0], pts, len }, ...L.slice(1)], me, me, yawToHeading(p.yaw), this.chain); return true;
  }
  async plan(S, D) {
    const run = ++this.n, v = this.v; if (!this.nav) return; const P = this.here ? this.here(this.key) : S.pos?.map === this.key ? S.pos : null, pos = P ? this.spot(P) : null, me = pos || this.from, heading = pos ? yawToHeading(P.yaw) : null;
    this.list = this.targets(S, D); const todo = this.list.filter((t) => !t.done && !t.seen), near = (t, p) => t.spots.reduce((a, b) => (gap(p, b) < gap(p, a) ? b : a));
    if (pos && S.raid !== undefined && !(P.est > 12)) for (const t of todo) { const p = near(t, pos); if (gap(pos, p) < 9 && Math.abs((p.y ?? pos.y) - pos.y) < 4) this.act('visit', { id: t.id }); }
    const EX = this.exits(S, D); let end = null; const want = S.plan?.end; const base = me || (todo[0] && todo[0].spots[0]);
    let stops = todo.map((t) => ({ t, ...(base ? near(t, base) : t.spots[0]) }));
    if (want && want !== 'auto') { const all = [...(D.maps[this.key]?.ex || []), ...(D.maps[this.key]?.tr || [])]; const e = all.find((x) => x.id === want); end = e ? { ...e, w: this.spot(e) } : null; }
    if (stops.length > 1) stops = this.nav.tour(me, stops, end?.w, S.settings.route.mode); let p = me; for (const s of stops) { if (s.t.spots.length > 1 && p) Object.assign(s, near(s.t, p)); p = s; }
    if (want === 'auto' && (stops.length || me)) { const p0 = stops.at(-1) || me, up = (e) => (e.lever && !isScav(S) && !S.plan?.visited?.includes(`lever:${e.id}`) ? this.spot(e.lever) : null); end = pickExit(S, EX, (e) => { const l = up(e); return l ? gap(p0, l) + gap(l, e.w) : gap(p0, e.w); }, P?.est != null ? this.end?.id : null); } if (end) end.gate = gate(S, end);
    const lever = end?.lever && end.gate.t < 4 && !isScav(S) && S.settings.route.end !== false && { id: `lever:${end.id}`, lever: true, name: end.pull || '레버', text: `${/레버$/.test(end.pull || '레버') ? '올려야' : '켜야'} ${end.name} 탈출구가 열림`, spots: [this.spot(end.lever)], seen: !!S.plan?.visited?.includes(`lever:${end.id}`) }; // 레버부터 올려야 하는 탈출구는 레버를 먼저 들른다
    if (lever) { this.list.push(lever); if (!lever.seen) { const s = { t: lever, ...lever.spots[0] }; if (pos && S.raid !== undefined && !(P.est > 6) && gap(pos, s) < 5 && Math.abs(s.y - pos.y) < 3) this.act('visit', { id: lever.id }); else stops.push(s); } }
    const chain = [...stops]; if (end && (stops.length || me)) chain.push({ ...end.w, exit: end }); if (S.settings.route.end === false && stops.length) chain.pop();
    this.end = end; this.no = new Map(); this.same = new Map(); stops.forEach((s, i) => { const p = stops[i - 1]; if (p && s.t.quest && p.t.quest === s.t.quest && gap(p, s) < 5) { s.no = p.no; s.lead = p.lead; this.same.get(p.lead).push(s.t); } else { s.no = (p?.no || 0) + 1; s.lead = s.t.id; this.same.set(s.lead, [s.t]); } this.no.set(s.t.id, s.no); }); // 한 자리에서 하는 일은 한 곳으로 센다
    const segs = []; let a = me; if (!a) a = chain.shift(); this.chain = chain;
    const show = () => { v.setRoute(segs.filter((s) => s.pts).map((s, i) => ({ pts: s.pts, kind: i ? 'later' : 'next' }))); v.setBeacon(chain[0] || null, chain[0]?.exit ? '#35c26b' : '#ffc531'); };
    for (let i = 0; i < chain.length; i++) { const b = chain[i], r = this.way(a, b, S.settings.route.mode); segs.push({ to: b, pts: r?.pts, len: r?.len ?? gap(a, b) }); a = b; this.segs = segs; if (i === 0) { this.tell(segs, me, pos, heading, chain); show(); } if (i < chain.length - 1) { await new Promise((ok) => setTimeout(ok, 0)); if (run !== this.n) return; } }
    this.tell(segs, me, pos, heading, chain); show(); if (!chain.length) { v.setRoute(null); v.setBeacon(null); }
  }
  tell(segs, me, pos, heading, chain) {
    const s = segs[0]; if (!s || !me) { this.info = null; this.onInfo?.(null); return; }
    const total = segs.reduce((q, x) => q + (x.len || 0), 0), t = s.to, turn = s.pts ? nextTurn(s.pts, heading) : null, gar = this.v.gar; if (turn?.stairs && gar?.tops?.some((q) => inPoly(q.r, turn.at[0], turn.at[1]))) turn.ramp = true; const under = gar && ((x, z) => { const c = this.nav.at({ x, z }); return c === 5 || c === 42; }); const pts = s.pts || [[me.x, me.z], [t.x, t.z]];
    let k = 1, run = 0; while (k < pts.length - 1 && run < 14) { run += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); if (run >= 14) break; k++; }
    const dir = ((Math.atan2(pts[k][0] - me.x, -(pts[k][1] - me.z)) * 180) / Math.PI + 360) % 360, rel = heading == null ? null : angDiff(heading, dir); const m = this.v.map, dy = (t.y ?? 0) - (me.y ?? 0);
    this.info = { name: t.exit ? t.exit.name : t.t.name, text: t.exit ? t.exit.gate?.how || '탈출구' : t.t.item ? `${t.t.item} 찾기` : t.t.text, exit: !!t.exit, no: t.exit?.gate?.t === 4, warn: t.exit?.gate?.how || null, id: t.exit?.id || t.t.id, len: s.len, total, left: segs.length, stops: new Set(chain.map((s) => s.no || 'end')).size, rel, turn, dir, floor: t.level != null && (m.indoor || t.level !== 1) ? FLOOR(m, t.level) : null, dy: Math.abs(dy) > 3 ? Math.round(dy) : 0, legs: s.pts ? legs(s.pts, under) : [], live: !!pos, time: (total / SPEED) * 1000, nextTime: (s.len / SPEED) * 1000 };
    this.onInfo?.(this.info);
  }
}
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) + (a.level != null && b.level != null && a.level !== b.level ? 14 : 0);
const WAY = (r) => { const w = turnWord(r); return /앞으로|뒤로/.test(w) ? w : w + (/[쪽앞]$/.test(w) ? '으로' : '로'); };
export const turnWord = (r) => { const a = Math.abs(r); return a < 22 ? '앞으로' : a < 67 ? (r > 0 ? '오른쪽 앞' : '왼쪽 앞') : a < 113 ? (r > 0 ? '오른쪽' : '왼쪽') : a < 158 ? (r > 0 ? '오른쪽 뒤' : '왼쪽 뒤') : '뒤로'; };
// 다음 움직임을 한 문장으로
export function say(i) {
  if (!i) return ''; if (i.rel == null) return ''; const t = i.turn; if (Math.abs(i.rel) > 40) return `${WAY(i.rel)} 도세요`;
  if (!t || t.arrive) return `곧장 ${dist(i.len)}`; if (t.stairs) return `${dist(t.dist)} 앞에서 ${t.ramp ? '경사로로' : '계단으로'} ${t.stairs > 0 ? '올라가세요' : '내려가세요'}`; return `${dist(t.dist)} 앞에서 ${t.turn > 0 ? '오른쪽' : '왼쪽'}`;
}
// 층이 바뀌는 길이면 층마다 얼마나 가는지: 3층 20 m, 1층 15 m, 바깥 300 m
export const steps = (i, m) => (i?.legs?.length > 1 ? i.legs.map((l, k, a) => `${!m.indoor && l.level === 1 && (l.out ?? (m.deep || k === a.length - 1)) ? '바깥' : short(m, l.level)}${l.len < 4 ? '' : ` ${dist(l.len)}`}`) : null);
const voiceLine = (i) => (i ? `${i.name}까지 ${Math.round(i.len / 10) * 10 || 10} 미터. ${say(i)}` : '');
// 새 위치가 찍히면 다음 길을 말로. 작은 창을 켰으면 작은 창이, 아니면 큰 창이 말한다
const voice = (t) => { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'ko-KR'; u.rate = 1.1; speechSynthesis.speak(u); };
let spoken = ''; export function talk(S, i) { if (!S.settings.voice || !i?.live) return; const t = voiceLine(i); if (t === spoken) return; spoken = t; voice(t); }
let lostAt = -1e9; export function lost(S) { const t = performance.now(); if (!S.settings.voice || S.game?.auto?.length || t - lostAt < 6e4) return; lostAt = t; voice('위치를 놓쳤습니다. 스크린샷 키를 한 번 눌러 주세요.'); }

// 게임에서 위치를 찍는 키의 이름
const KEY = { SysReq: 'PrtScn', Print: 'PrtScn', Mouse3: '마우스 옆 버튼', Mouse4: '마우스 옆 버튼 2', Mouse2: '휠 버튼', KeypadMultiply: '키패드 *', KeypadDivide: '키패드 /', KeypadPlus: '키패드 +', KeypadMinus: '키패드 -', KeypadPeriod: '키패드 .', KeypadEnter: '키패드 Enter', Asterisk: '*', BackQuote: '`', Backslash: '\\', Minus: '-', Equals: '=' };
export const keyName = (k) => k.split('+').map((x) => KEY[x] || x.replace(/^Keypad(\d)$/, '키패드 $1').replace(/^Alpha(\d)$/, '$1')).join('+');
export const shotKey = (S) => (S.game?.shotKey?.length ? S.game.shotKey.map(keyName).join(' 또는 ') : 'PrtScn');

// 위치를 찍는 키가 PrtScn 하나뿐인데 윈도우 캡처 도구가 그 키를 먼저 가져갈 수 있는지
export const snipped = (S) => { const k = S.game?.shotKey; return (!k?.length || k.every((x) => /^(SysReq|Print)$/.test(x))) && S.game?.snip !== false; };

// 보스와 적: 한곳에 나오는 이들을 한 표시로 묶고, 그곳의 가운데쯤 자리에 세운다. 같은 이름이 여러 번 나뉘어 나오는 것도 하나로
const mid = (L) => L.reduce((b, p) => { const d = L.reduce((s, q) => s + Math.hypot(p.x - q.x, p.z - q.z), 0); return !b || d < b[1] ? [p, d] : b; }, null)?.[0];
const CHIEF = new Set(['르샬라', '킬라', '타길라', '슈트르만', '글루하', '세니타', '카반', '콜론타이', '즈리야치', '파르티잔', '나이트', '웨지', '포보디르', '타길라의 그림자']), rank = (n) => (CHIEF.has(n) ? 0 : /^(UNTAR|산타)/.test(n) ? 2 : 1);
export function foes(M) {
  const G = new Map(); for (const b of M.boss) for (const a of b.at) {
    const p = mid(a.pts), n = Math.round((b.ch ?? 1) * (a.ch ?? 1) * 100), when = b.sw ? '스위치를 켰을 때' : b.sec >= 9000 ? '정해진 일이 있을 때' : b.sec >= 90 ? `시작하고 약 ${Math.round(b.sec / 60)}분 뒤` : ''; if (!p || !n) continue;
    const near = [...G.values()].find((g) => g.at === a.name || Math.hypot(g.p.x - p.x, g.p.z - p.z) < 6 && Math.abs(g.p.y - p.y) < 2), g = near || { at: a.name, p, who: new Map() }; if (!near) G.set(G.size, g); const name = b.name || '보스';
    const w = g.who.get(name) || { name, top: 0, say: new Set(b.only ? [b.only === 'night' ? '밤에 들어간 판에서만' : '21레벨 이상이 들어가는 판에서만'] : []) }; g.who.set(name, w); if (b.sw || !(b.sec >= 9000)) w.top = Math.max(w.top, n); w.say.add(n < 100 ? `${when} 나올 확률 ${n}%`.trim() : `${when || '항상'} 나옴`);
  }
  return [...G.values()].map((g) => { const who = [...g.who.values()].map((w) => ({ ...w, say: [...w.say] })).sort((a, b) => rank(a.name) - rank(b.name) || b.top - a.top), tag = (w) => `${w.name}${w.top && w.top < 100 ? ` ${w.top}%` : ''}`; return { p: g.p, at: g.at, who, label: who.slice(0, 2).map(tag).join(' · ') + (who.length > 2 ? ` 외 ${who.length - 2}` : '') }; });
}
// 지도 위 표시들
export function pins(S, D, key, g, { onPick, big } = {}) {
  const M = D.maps[key], L = S.settings.layers, out = [], v = g.v, m = v.map; if (!m) return out; const scav = isScav(S);
  const put = (p, cls, icon, text, o = {}) => { const w = g.spot(p); const y = m.indoor ? v.map.floors.find((f) => f.level === w.level)?.y ?? w.y : Math.max(w.y, v.gy(w.x, w.z)), low = m.deep && w.level != null; out.push({ x: w.x, z: w.z, y: y + (m.indoor ? 1.4 : 2.2), fy: low ? v.floorY(w.x, w.z, w.level) + 1.6 : undefined, hide: low && w.level < 1, top: m.deep && !low && !o.anyLevel, level: w.level ?? undefined, cls: `pin ${cls}`, html: `<b>${icon}</b>${text ? `<span></span>` : ''}`, label: text, pin: true, ...o, click: onPick && ((e) => { e.stopPropagation(); onPick({ p, w, cls, text, ...o.data }); }) }); };
  if (M) {
    if (L.extract) for (const e of M.ex) { const mine = e.f === 'shared' || e.f === (scav ? 'scav' : 'pmc'); if (!mine && !S.settings.layers.allExits) continue; const w = gate(S, e); put(e, `${e.f === 'pmc' ? 'ex' : e.f === 'scav' ? 'scav' : 'co'}${g.end?.id === e.id ? ' on' : w.t > 2 ? ' off' : ''}`, ic('exit', 13, 2.4), e.name, { pr: g.end?.id === e.id ? 22 : w.t > 2 ? 8 : 12, force: g.end?.id === e.id, anyLevel: true, data: { kind: 'exit', e } }); }
    if (L.transit) for (const e of M.tr) put(e, 'tr', ic('swap', 13, 2.4), e.name, { pr: 11, anyLevel: true, data: { kind: 'transit', e } });
    if (L.boss) for (const f of foes(M)) put(f.p, 'boss', ic('skull', 13, 2.2), f.label, { pr: 9 - rank(f.who[0].name), dot: 1e9, slide: true, data: { kind: 'boss', f } });
    if (L.stash) for (const s of M.st || []) put(s, 'stash mini', ic('jar', 13, 2.2), '', { pr: 2, dot: 420, data: { kind: 'stash', s, text: '장독대' } });
    if (L.lock) for (const l of M.lock) put(l, 'lock mini', ic('lock', 12, 2.4), '', { pr: 3, max: m.indoor ? 1e9 : 520, data: { kind: 'lock', l, text: l.key } });
    if (L.switch) for (const s of M.sw) put(s, 'sw', ic('bolt', 13, 2.2), ko(s.name), { pr: 6, max: 900, data: { kind: 'switch' } });
    if (L.hazard) for (const z of M.haz) put(z, 'haz mini', ic('warn', 12, 2.4), '', { pr: 5, max: 700, data: { kind: 'hazard', text: ko(z.name) } }); if (L.btr) for (const b of M.btr) put(b, 'btr', ic('bus', 13, 2.2), ko(b.name), { pr: 6, data: { kind: 'btr' } }); if (L.gun) for (const b of M.gun) put(b, 'gun mini', ic('gun', 12, 2.2), '', { pr: 4, max: 700, data: { kind: 'gun', text: b.name } });
  }
  if (L.quest) for (const t of g.list) { const n = g.no?.get(t.id) || 0, off = t.done || t.seen, first = n === 1, all = g.same?.get(t.id) || [t]; const near = g.chain?.find((c) => c.t?.id === t.id); t.spots.forEach((s, i) => { const main = near ? near.x === s.x && near.z === s.z : i === 0; if (main && n && !off && !g.same.has(t.id)) return; const w = { x: -s.x, y: s.y, z: s.z }; put(w, `${t.own ? 'own' : 'q'}${off ? ' off' : ''}${first && main ? ' on' : ''}${main ? '' : ' mini'}`, off ? ic('check', 13, 2.8) : main && n ? String(n) : ic('target', 12, 2.4), main && !off ? t.name : '', { pr: main ? 30 - n : 5, force: main && !off, anyLevel: true, data: { kind: 'goal', t, all: off ? [t] : all } }); }); }
  return out;
}
