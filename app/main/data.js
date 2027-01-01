'use strict';
// 퀘스트, 탈출구 등의 자료. tarkov.dev(커뮤니티 공개 자료)에서 하루 한 번 받아 저장하고, 못 받으면 함께 넣어 둔 것을 쓴다.
const fs = require('fs'); const path = require('path'); const zlib = require('zlib'); const { mapKey } = require('./maps'); const { writeSafe } = require('./settings'); const { dress } = require('./exits');
const BASE = 'https://json.tarkov.dev', DAY = 864e5, SV = 8; // SV: 저장하는 모양이 바뀌면 올린다. 옛 모양이면 하루가 안 지났어도 새로 받는다
const vals = (o) => (Array.isArray(o) ? o : o && typeof o === 'object' ? Object.values(o) : []);
const r1 = (v) => Math.round(v * 10) / 10; const pt = (p) => (p && isFinite(p.x) && isFinite(p.z) ? { x: r1(p.x), y: r1(p.y || 0), z: r1(p.z) } : null);
// 번역표에 있는 글은 한국어로 바꾼다
function translate(o, dict) { if (typeof o === 'string') return dict[o] ?? o; if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) o[i] = translate(o[i], dict); return o; } if (o && typeof o === 'object') { for (const k in o) if (k !== 'id' && k !== 'normalizedName' && k !== 'nameId') o[k] = translate(o[k], dict); } return o; }
const CASH = { '5449016a4bdc2d6f028b456f': 'rub', '5696686a4bdc2da3298b456a': 'usd', '569668774bdc2da2298b4568': 'eur' }, fee = (t) => { const c = CASH[t?.item?.id || t?.item]; return c && t.count ? { n: t.count, c } : undefined; };
const WRONG = { 'ground-zero': ['Exit_E10_coop', 'East Gate'] }; // 다른 맵의 탈출구가 잘못 들어 있는 것
const STASH = { '5d6d2bb386f774785b07a77a': 'b', '5d6d2b5486f774785c2ba8ea': 'g' }; // 장독대: 땅에 묻힌 통(b)과 상자(g)
const FOES = { Knight: '나이트', Partisan: '파르티잔', Kaban: '카반', Kollontay: '콜론타이', 'Santa Claus': '산타클로스', 'UNTAR Patrolman': 'UNTAR 순찰병', 'UNTAR QRF': 'UNTAR 기동대', 'UNTAR Security': 'UNTAR 경비병', 'UNTAR Sniper': 'UNTAR 저격수', 'Shadow of Tagilla': '타길라의 그림자', 'The Wedge': '웨지', 'Povodyr Follower': '포보디르 부하', USEC: 'USEC 봇', BEAR: 'BEAR 봇' }; // 한국어 게임에도 영어로 나오는 이름
const FACTION = { pmc: 'pmc', scav: 'scav', shared: 'shared', all: 'shared' };

function normMaps(raw, ids) {
  const out = {}, L = vals(raw?.maps || raw).map((m) => [mapKey(m.nameId) || mapKey(String(m.normalizedName || '').replace('-tutorial', '')) || (ids && ids[m.id]) || slugKey(m.normalizedName), m]).filter((x) => x[0]).sort((a, b) => (b[1].normalizedName === b[0]) - (a[1].normalizedName === a[0]));
  for (const [key, m] of L) {
    const name = (v) => String(v || '').replace(/\s+/g, ' ').trim(), foe = (v) => FOES[name(v)] || name(v);
    const foes = (only) => vals(m.bosses).map((b) => ({ name: foe(raw?.mobs?.[b.mob]?.name || b.name || b.boss?.name || b.mob), only, ch: b.spawnChance ?? null, sec: b.spawnTime > 0 ? b.spawnTime : undefined, sw: b.spawnTrigger ? 1 : undefined, at: vals(b.spawnLocations).map((l) => ({ name: name(l.name), ch: l.chance ?? null, pts: vals(l.positions || l.spawnPoints).map(pt).filter(Boolean) })) }));
    // 밤 팩토리, 어두운 연구소 등은 본래 맵과 자리가 같고 시간만 다르다. 거기에만 나오는 적은 그렇다고 달아 둔다
    if (ids) ids[m.id] = key; const loc = String(m.nameId || '').toLowerCase(); if (out[key]) { const o = out[key], V = /night/.test(loc) ? 'night' : /high/.test(loc) ? 'high' : null; if (loc && m.raidDuration) o.durs[loc] = m.raidDuration; if (V) o.boss.push(...foes(V).filter((b) => !o.boss.some((q) => q.name === b.name))); continue; }
    const zone = (h) => ({ name: name(h.name), ...pt(h.position), ring: vals(h.outline).map((p) => [r1(p.x), r1(p.z)]) });
    const sw = (id) => vals(m.switches).find((q) => q.id === (id?.id || id)), first = (q, n = 5) => (q?.activatedBy && n ? first(sw(q.activatedBy), n - 1) : q), pull = (e) => pt(vals(e.switches).map((s) => first(sw(s))).find((q) => q?.position && Math.hypot(q.position.x - e.position?.x, q.position.z - e.position?.z) > 10)?.position) || undefined; // 떨어진 곳의 레버부터 올려야 열리는 탈출구: 전원을 켜는 맨 처음 레버의 자리
    out[key] = {
      dur: m.raidDuration || null, durs: loc && m.raidDuration ? { [loc]: m.raidDuration } : {}, name: name(m.name),
      ex: vals(m.extracts).map((e) => ({ id: e.id || name(e.name), k: e.raw ? e.raw.slice(1) : undefined, name: name(e.name), f: FACTION[String(e.faction || 'shared').toLowerCase()] || 'shared', sw: vals(e.switches).map((s) => name(s.name || s)).filter((s) => s && !/^[0-9a-f]{12,}$/i.test(s)), fee: fee(e.transferItem), lever: pull(e), ...pt(e.position), ...(isFinite(e.bottom) && isFinite(e.top) && e.top > e.bottom ? { lo: r1(e.bottom), hi: r1(e.top) } : {}) })).filter((e) => e.x != null && !WRONG[key]?.includes(e.k)),
      tr: vals(m.transits).map((e) => ({ id: e.id, name: name(e.description || e.name), cond: name(e.conditions).replace(/^[A-Z0-9_]+$/, ''), to: ids?.[e.map?.id || e.map] || null, ...pt(e.position) })).filter((e) => e.x != null),
      sp: vals(m.spawns).map((s) => ({ side: vals(s.sides).join(), cat: vals(s.categories).join(), zone: name(s.zoneName), ...pt(s.position) })).filter((s) => s.x != null && /player/i.test(s.cat)),
      boss: foes(),
      lock: vals(m.locks).map((l) => ({ kind: name(l.lockType), key: name(l.key?.name || l.keyName || ''), kid: l.key?.id || (typeof l.key === 'string' ? l.key : null), power: !!l.needsPower, ...pt(l.position) })).filter((l) => l.x != null),
      sw: vals(m.switches).map((s) => ({ name: name(s.name), ...pt(s.position) })).filter((s) => s.x != null), haz: vals(m.hazards).map(zone).filter((h) => h.x != null),
      st: vals(m.lootContainers).map((c) => ({ k: STASH[c.lootContainer?.id || c.lootContainer], ...pt(c.position) })).filter((c) => c.k && c.x != null),
      gun: vals(m.stationaryWeapons).map((s) => ({ name: name(s.stationaryWeapon?.name || raw?.stationaryWeapons?.[s.stationaryWeapon]?.name || s.name), ...pt(s.position) })).filter((s) => s.x != null), btr: vals(m.btrStops).map((s) => ({ name: name(s.name), ...pt(s) })).filter((s) => s.x != null),
    };
  }
  return out;
}
const SLUG = new Set(['ground-zero', 'factory', 'customs', 'interchange', 'woods', 'shoreline', 'reserve', 'lighthouse', 'streets-of-tarkov', 'the-lab', 'the-labyrinth', 'terminal', 'icebreaker', 'end-of-the-line']);
const slugKey = (s) => { s = String(s || '').toLowerCase(); if (SLUG.has(s)) return s; if (/^night-factory/.test(s)) return 'factory'; if (/^ground-zero/.test(s)) return 'ground-zero'; if (/labyrinth/.test(s)) return 'the-labyrinth'; if (/^lab/.test(s)) return 'the-lab'; return null; };

// 위키 주소에서 영어 이름을 얻는다: .../wiki/Delivery_from_the_Past -> Delivery from the Past
const wikiPage = (u) => { try { return decodeURIComponent(String(u || '').split('/wiki/')[1] || '').replace(/_/g, ' ').trim(); } catch { return ''; } }, wikiName = (u) => wikiPage(u).replace(/ \((quest|event).*\)$/i, '');
function normTasks(raw, ids) {
  const items = raw?.questItems || {}; const Q = [];
  const mk = (m) => (m == null ? null : ids[typeof m === 'object' ? m.id : m] || slugKey(m.normalizedName) || null);
  for (const t of vals(raw?.tasks || raw)) {
    const obj = vals(t.objectives).map((o) => {
      const at = [];
      for (const z of vals(o.zones)) { const p = pt(z.position), k = mk(z.map); if (p && k) at.push({ map: k, ...p, ring: vals(z.outline).map((q) => [r1(q.x), r1(q.z)]) }); }
      for (const l of vals(o.possibleLocations)) { const k = mk(l.map); for (const q of vals(l.positions)) { const p = pt(q); if (p && k) at.push({ map: k, ...p }); } }
      const spot = new Set(), one = at.filter((a) => { const k = [a.map, Math.round(a.x), Math.round(a.y / 2), Math.round(a.z)].join(); return !spot.has(k) && spot.add(k); }); // 같은 자리가 두 번 적힌 것이 있다
      const it = o.questItem && (typeof o.questItem === 'string' ? items[o.questItem] : o.questItem);
      return { id: o.id, type: String(o.type || ''), text: String(o.description || ''), en: o.en, n: o.count > 1 ? o.count : undefined, opt: o.optional || undefined, maps: [...new Set(vals(o.maps).map(mk).filter(Boolean))], item: it?.name || undefined, at: one };
    });
    const maps = [...new Set([mk(t.map), ...obj.flatMap((o) => [...o.maps, ...o.at.map((a) => a.map)])].filter(Boolean))];
    Q.push({ id: t.id, name: String(t.name || ''), trader: String(t.trader?.name || t.trader || ''), lvl: t.minPlayerLevel || 0, kappa: t.kappaRequired || undefined, fac: /bear|usec/i.test(t.factionName || '') ? t.factionName.toLowerCase() : undefined, wiki: t.wikiLink || undefined, page: wikiPage(t.wikiLink) || undefined, en: wikiName(t.wikiLink) || undefined, req: vals(t.taskRequirements).map((r) => r.task?.id || r.task).filter(Boolean), maps, keys: [...new Set(vals(t.neededKeys).flatMap((k) => vals(k.keys).map((x) => x.shortName || x.name || '')).filter(Boolean))], obj });
  }
  return Q;
}

class Data {
  constructor({ dir, bundled, fetch: f }) { this.dir = path.join(dir, 'cache'); this.bundled = bundled; this.fetch = f || fetch; this.mem = {}; }
  file(m) { return path.join(this.dir, `${m}.json.gz`); }
  load(mode) {
    if (this.mem[mode]) return this.mem[mode]; let best = null;
    for (const f of [this.file(mode), path.join(this.bundled, `${mode}.json.gz`), path.join(this.bundled, 'regular.json.gz')]) { try { const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(f))); if (j.quests && (!best || j.at > best.at)) best = j; if (best && f === this.file(mode)) break; } catch {} }
    return (this.mem[mode] = dress(best || { at: 0, maps: {}, quests: [] }, mode));
  }
  async get(p) { const r = await this.fetch(`${BASE}/${p}`, { signal: AbortSignal.timeout(60e3) }); if (!r.ok) throw new Error(`tarkov.dev ${r.status}`); return r.json(); }
  async refresh(mode, force) {
    const cur = this.load(mode); if (!force && Date.now() - cur.at < DAY && cur.at && cur.sv === SV) return null;
    const [m, mk] = await Promise.all([this.get(`${mode}/maps`), this.get(`${mode}/maps_ko`).catch(() => null)]); let t = null, tk = null, te = null; try { [t, tk, te] = await Promise.all([this.get(`${mode}/tasks`), this.get(`${mode}/tasks_ko`), this.get(`${mode}/tasks_en`).catch(() => null)]); } catch {} // 퀘스트를 못 받아도 탈출구는 쓴다
    const j = build(m, mk, t, tk, te); if (Object.keys(j.maps).length < 8 || Object.values(j.maps).filter((x) => x.ex.length).length < 6) throw new Error('받은 자료가 모자랍니다.'); if (!j.quests.length && cur.quests.length) j.quests = cur.quests;
    j.at = Date.now(); fs.mkdirSync(this.dir, { recursive: true }); writeSafe(this.file(mode), zlib.gzipSync(JSON.stringify(j))); this.mem[mode] = dress(j, mode); return j;
  }
}
function build(m, mk, t, tk, te) { const ids = {}, E = te?.data || te || {}; for (const q of vals((t?.data || t)?.tasks || t?.data || t)) for (const o of vals(q?.objectives)) if (E[o.description]) o.en = E[o.description]; /* 위키와 짝을 맞출 영어 글 */ for (const x of vals((m.data || m).maps || m.data || m)) for (const e of vals(x?.extracts)) e.raw = '#' + (e.name || ''); /* 번역되기 전 이름 */ const M = translate(m.data || m, mk?.data || mk || {}); normMaps(M, ids); const maps = normMaps(M, ids); return { at: 0, sv: SV, maps, quests: t ? normTasks(translate(t.data || t, tk?.data || tk || {}), ids) : [] }; }
module.exports = { Data, build, translate, normMaps, normTasks };
