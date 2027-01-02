// 게임 위에 떠 있는 작은 창(켠 사람만). 마우스는 게임으로 그대로 지나간다.
// 꺼 둔 동안에는 지도를 만들지 않고, 보이지 않는 채로 화면 글자 읽기만 맡는다.
import { MapView } from './view.js';
import { baseLabels } from './labels.js';
import { mapName, FLAT } from './ko.js';
import { S, D, on, act, start, now, duration, here } from './store.js';
import { Guide, pins, say, talk, shotKey } from './guide.js';
import { exitNames } from './exits.js';
import { strip, short } from './inside.js';
import { h, fill, ic, dist, clock, ago, $ } from './util.js';
import { readImage, readList, warm } from './ocr.js';
import { film } from './film.js';

let view, guide, loaded = null, shown = false, raf = 0, prev = 0, anim = 0, planT, noteT; const box = $('#box'); const G = {};
window.app = { ready: false, S, get g() { return guide; }, get view() { return view; } };
const want = () => S.raid?.map || S.pos?.map || S.map, need = () => S.settings.overlay.on || S.overlay.big || S.overlay.edit || S.overlay.test > now();
async function open(k) {
  if (!k || k === loaded || FLAT.has(k)) return; loaded = k; const m = await view.load(`/maps/${k}.tnm`); if (loaded !== k) return; guide.open(m, k); view.labels.set(baseLabels(m)); await view.built.ready; me(0); replan(); frame(); hud(); app.ready = true;
}
const replan = (ms = 0) => { clearTimeout(planT); planT = setTimeout(async () => { if (!guide.nav) return; planAt = performance.now(); planD = S.est?.d ?? 0; await guide.plan(S, D); view.labels.set(pins(S, D, loaded, guide, {}), 'pins'); dirty(); }, ms); };
// 내 자리. 화면을 보고 따라온 자리까지 쓰거나(실시간), 마지막으로 찍힌 자리만 쓴다. 친구의 자리는 어느 쪽이든 이 창에 그리지 않는다
const mine = (k = loaded) => (S.settings.overlay.live !== false ? here(k) : S.pos?.map === k ? S.pos : null);
let planAt = 0, planD = 0, trailAt = 0, tellT = 0; function walk() {
  const p = loaded && mine(); if (!p) { if (view.player) me(0), hud(); return; } const first = !view.player; view.setPlayer(p, first ? 0 : 240); if (first) { frame(); hud(); } const t = performance.now(); if (t - trailAt > 2000) { trailAt = t; if (S.trail.length > 1) view.setTrail(S.trail.map((q) => [-q[0], q[1]])); } tellT ||= setTimeout(tell, 250); dirty();
}
// 남은 거리와 방향 글은 1초에 네 번. 길에서 벗어났거나 꽤 걸었으면 길을 다시 찾는다
function tell() { tellT = 0; const p = loaded && mine(), t = performance.now(); if (!p || p.est == null) return; if ((!guide.move(p) && t - planAt > 2500) || (Math.abs((S.est?.d ?? 0) - planD) > 25 && t - planAt > 6000)) replan(); dirty(); }
function me(ms = 900) { const p = mine(); if (!p) { view.setPlayer(null); view.setTrail(null); return; } const first = !view.player; view.setPlayer(p, first ? 0 : ms); if (S.trail.length > 1) view.setTrail(S.trail.map((q) => [-q[0], q[1]])); anim = performance.now() + 1200; }
// 화면 잡기: 작을 때는 나를 따라가고, 크게 볼 때는 맵 전체
function frame() {
  if (!view.map) return; const o = S.settings.overlay, big = S.overlay.big; document.body.classList.toggle('big', big); document.body.classList.toggle('editing', !!S.overlay.edit); box.style.opacity = big ? 1 : o.opacity; view.northUp = o.north; view.navDist = o.zoom;
  if (big) { view.follow = false; if (view.map.indoor) view.setFloor(view.player?.level ?? null); view.fit(false); } else if (view.player) view.setFollow(true, 0); else view.fit(false); dirty();
}
function hud() {
  const i = guide?.info, T = $('#top'), p = mine(), r = S.raid; T.className = i && S.settings.overlay.hud ? `on${i.exit ? ' exit' : ''}` : ''; if (i) fill(T, h('div.a', {}, h('span', { html: ic('up', 30, 2.8), style: { transform: `rotate(${i.rel ?? 0}deg)` } })), h('div.b', {}, h('div.m', {}, say(i) || dist(i.len)), h('div.n', {}, h('b', {}, i.name), ` ${[i.floor, i.dy ? `${i.dy > 0 ? '위' : '아래'} ${Math.abs(i.dy)} m` : null, dist(i.len)].filter(Boolean).join(' · ')}`), i.warn ? h('div.w', {}, i.warn) : null));
  const key = shotKey(S), o = r?.open; const W = $('#wait'); W.className = !p && !S.overlay.big ? 'on' : ''; $('#l').style.visibility = W.className ? 'hidden' : ''; if (!p) fill(W, h('b', {}, mapName(loaded || '')), S.overlay.test && !r ? '시험 중입니다. 레이드에서는 저절로 나타납니다' : r && !r.t0 ? '곧 시작합니다' : [o ? h('div', {}, `이번 판 탈출구: ${exitNames(S, D, loaded).join(', ')}`) : S.peek?.on ? h('div', {}, 'O 두 번: 이번 판 탈출구 읽기') : null, h('div', {}, `${S.game?.auto?.length ? '한 걸음 걸으면' : `스크린샷 키(${key})`}: ${o ? '가까운 탈출구로 안내' : '내 위치'}`)]); $('#peek').className = p && S.peek?.on && !S.overlay.big ? 'on' : ''; floor(); foot();
}
// 층 막대: 지금 층과 다음에 갈 층
function floor() { const L = view.map && view.player && !S.overlay.big ? strip(view, guide.info) : null, e = $('#fl'); e.className = L ? 'on' : ''; fill(e, L?.map((q) => h(`div${q.on ? '.on' : q.go ? '.go' : ''}`, {}, q.t, q.go ? h('span', { html: ic(q.go > 0 ? 'up' : 'dn', 11, 3.4) }) : null))); }
// 지금 든 건물
function where() { const p = view.player, q = p?.in; if (!q) return null; return q.h ? `${view.houses.name(q.h, p)} ${short(view.map, q.level)}` : `건물 안${q.name ? ` · ${q.name}` : ''}`; }
function foot() { const p = mine(), r = S.raid, dur = duration(r), left = r?.t0 && dur && r.side !== 'scav' ? dur * 6e4 - (now() - r.t0) : null, a = p ? now() - p.t : 0, w = p && where(); fill($('#foot'), p ? h(`span${a > 9e4 ? '.old' : ''}`, {}, p.est != null ? (p.est < 5 ? '따라가는 중' : `±${p.est} m`) : `위치 ${ago(p.t, now())}`) : h('span', { style: { visibility: 'hidden' } }), w ? h('span.in', {}, w) : null, r?.t0 ? h(`span${left != null && left < 6e5 ? '.low' : ''}`, {}, left != null ? `${clock(left)} 남음` : clock(now() - r.t0)) : null); }
function note(t) { const n = $('#note'); n.className = `on ${t.kind || ''}`; n.textContent = t.text; clearTimeout(noteT); noteT = setTimeout(() => (n.className = ''), t.ms || 6000); }

let hold = 0, moving = false; const dirty = () => { if (!raf && !hold) raf = requestAnimationFrame(draw); };
// 게임 화면 위이므로 움직일 때 1초에 서른 번, 길 위의 화살표만 흐를 때 스무 번까지만
function draw(t) {
  raf = 0; if (!view.map || (!shown && !G.test) || (S.pace === 2 && !G.test)) return; const gap = [moving ? 33 : 50, 60, 90, 140, 250][S.ease || 0] - (t - prev); if (gap > 4) { hold = setTimeout(() => { hold = 0; dirty(); }, gap - 3); return; } prev = t;
  moving = t < anim || S.pace === 1; if (view.dirty || moving) { if (view.render(t)) moving = true; } if (view.flow(t) || moving) dirty();
}
const size = () => { view.resize(innerWidth, innerHeight, { low: 1, mid: Math.min(1.25, devicePixelRatio), high: Math.min(2, devicePixelRatio) }[S.settings.quality] || 1); frame(); dirty(); };
function patch(p) {
  if ('shown' in p) shown = p.shown; if (!view) { if (!need()) return; make(); return; } if ('pace' in p) dirty(); if ('shown' in p) { dirty(); return; } const k = want(); if (k && k !== loaded) { open(k); return; } if ('est' in p && !('pos' in p) && S.settings.overlay.live !== false) walk(); if ('pos' in p) { me(); if (p.pos) { if (!S.overlay.big) view.setFollow(true); setTimeout(() => S.settings.overlay.on && talk(S, guide.info), 500); } else frame(); hud(); }
  if (p.quest || p.plan || p.D || p.raid !== undefined || 'pos' in p || p.settings) replan(p.pos ? Math.max(0, 2000 - (performance.now() - planAt)) : 40); if (p.overlay || p.settings) { if (p.settings) turn(); if (p.settings && view.meKind !== S.settings.me) view.setMe(S.settings.me); p.settings ? size() : frame(); hud(); } if ('raid' in p || p.peek) hud(); if (p.toast) note(p.toast); if (p.skip) { const i = guide.info; if (i) act(i.exit ? 'shut' : 'visit', { id: i.id }); }
}
// 큰 건물 안에서 가까이·멀리 키: 건물 보기에서 지도로 넘어가고, 한 바퀴 돌면 건물 보기로 돌아온다
function turn() { const z = S.settings.overlay.zoom, was = G.zoom; G.zoom = z; if (was === z || !view.player?.in?.h) return; view.plain = view.house ? true : z > 60 && view.plain; }
function make() {
  view = new MapView($('#c'), { flow: $('#f'), me: S.settings.me, labels: $('#l'), alpha: false, fog: [2.2, 5], power: 'low-power', maxTrees: 5000, pad: [0.24, 0.12], span: 100, near: true }); guide = new Guide(view, act); guide.here = mine; guide.onInfo = () => { hud(); dirty(); }; view.onDirty = dirty; G.zoom = S.settings.overlay.zoom; view.onHouse = view.onFloor = () => { if (guide.nav) { floor(); foot(); } }; view.controls(); G.test = !!window.acts;
  addEventListener('resize', size); size(); let beat = 0; setInterval(() => { if (!shown && !G.test) return; foot(); if (S.raid?.t0 && ++beat % 30 === 0) replan(); }, 1000); const k = want(); if (k) open(k); else app.ready = true;
}
// 화면을 보는 쪽이 잘라 준 탈출구 목록 그림을 읽어 글만 돌려준다. 그림이 없으면 미리 불러만 둔다
async function list(o) { if (!o) return warm(); const t = performance.now(); let r; try { r = await readList(o, o.both); } catch (e) { r = { error: String(e?.message || e) }; } window.navi.seen({ ...r, bands: o.bands, ms: Math.round(performance.now() - t) }); }
(async () => {
  await start(); on(patch); window.navi.onOcr?.(readImage); window.navi.onList?.(list); window.navi.onFilm?.((o) => film(o, window.navi.filmed)); if (need()) make(); else app.ready = true; $('#done').onclick = () => act('overlay', { cmd: 'done' }); const g = $('#grip'); let s = null; g.onpointerdown = (e) => { g.setPointerCapture(e.pointerId); s = [e.screenX, e.screenY]; act('overlay', { cmd: 'size', start: true }); }; g.onpointermove = (e) => { if (s) act('overlay', { cmd: 'size', dx: e.screenX - s[0], dy: e.screenY - s[1] }); }; g.onpointerup = () => (s = null);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') act('overlay', { cmd: 'done' }); });
})();
