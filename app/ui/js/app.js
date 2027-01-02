// 큰 창(과 휴대폰 화면)
import { MapView } from './view.js';
import { baseLabels } from './labels.js';
import { MAPS, mapName, FLAT, ko, SPOT } from './ko.js';
import { S, D, on, act, start, phone, now, duration, here } from './store.js';
import { Guide, pins, say, steps, talk, shotKey, snipped, lost } from './guide.js';
import { short, layered } from './inside.js';
import { h, fill, icon, ic, dist, clock, ago, josa, $ } from './util.js';
import { questTab } from './quests.js';
import { recordTab } from './record.js';
import { setupTab } from './setup.js';
import { friendTab, matesOn, mateCard } from './friends.js';
import { gate, isScav, NEED, has, listed, exitNames } from './exits.js';

const mem = JSON.parse(localStorage.ui || '{}'); const save = () => (localStorage.ui = JSON.stringify(mem));
export const ui = { go: (k) => go(k), tab: 'map', map: null, el: $('#panel'), again: () => tab(true), view: null, guide: null, openMap, fly, toast, menu, pop: null };
let view, guide, loading = 0, loaded = null;

// ── 위쪽 막대 ───────────────────────────────────────
function bar() {
  const b = $('#bar'), r = S.raid, g = S.game || {}, go1 = !r && S.soon && now() - S.soon.t < 12e5 ? S.soon : null; let st, cls;
  if (r) { const dur = duration(r), left = dur && r.t0 && r.side !== 'scav' ? dur * 6e4 - (now() - r.t0) : null; cls = 'in'; st = r.t0 ? [h('b', {}, r.state === 'ending' ? '레이드 끝' : '레이드 중'), h('span', {}, [mapName(r.map), r.side ? (r.side === 'pmc' ? 'PMC' : '스캐브') : null].filter(Boolean).join(' · ')), h('b', {}, left != null ? `${clock(left)} 남음` : clock(now() - r.t0))] : [h('b', {}, '레이드 들어가는 중'), h('span', {}, mapName(r.map))]; }
  else if (go1) { cls = 'in'; st = [h('b', {}, '레이드 들어가는 중'), h('span', {}, mapName(go1.map))]; } else if (phone && S.link === false) { cls = 'bad'; st = ['컴퓨터와 연결이 끊겼습니다']; } else if (!g.logs) { cls = 'bad'; st = ['타르코프를 찾지 못했습니다', phone ? null : h('button.link', { onclick: () => go('setup') }, '폴더 알려주기')]; }
  else { cls = 'ok'; st = ['타르코프 기록 연결됨', h('small', {}, g.front ? '게임이 앞에 있음' : '레이드를 기다리는 중')]; }
  const u = S.update || {}; const up = phone ? null : u.step === 'ready' ? h('button.btn.sm.pri.upd', { onclick: () => act('update', { cmd: 'restart' }) }, `${u.version} 준비됨 · 다시 시작`) : u.step === 'found' ? h('button.btn.sm.pri.upd', { onclick: () => act('update', { cmd: u.full ? 'full' : 'install' }) }, '지금 업데이트') : u.step === 'down' ? h('span.upd.tag', {}, `업데이트 받는 중 ${Math.round((u.done / u.size) * 100) || 0}%`) : null;
  fill(b, h('span.logo', {}, icon('arrow', 18), h('span', {}, '타르코프 내비')), h('button.mapbtn', { onclick: mapMenu, 'aria-haspopup': true }, ui.map ? mapName(ui.map) : '맵 고르기', icon('down', 16, 2.4)), h(`div.state.${cls}`, {}, h('i'), st), up);
}
function mapMenu() {
  const last = {}; for (const r of S.raids || []) last[r.map] = (last[r.map] || 0) + 1;
  const m = h('div.card.maps', { role: 'menu' }, MAPS.filter((x) => !FLAT.has(x[0])).map(([k, n]) => h(`button${k === ui.map ? '.on' : ''}`, { onclick: () => { close(); openMap(k); act('map', { key: k }); } }, h('img', { src: `/ui/thumbs/${k}.webp`, alt: '', loading: 'lazy' }), h('span', {}, n, h('small', {}, S.raid?.map === k ? '지금 이 맵' : last[k] ? `${last[k]}판` : ''))))); const s = h('div.shade', { onclick: () => close() }); const close = () => { m.remove(); s.remove(); }; $('#over').append(s, m);
}
function menu(at, items) { const r = at.getBoundingClientRect(), m = h('div.card.menu', {}, items.map(([t, f, i]) => h('button', { onclick: () => { close(); f(); } }, i ? icon(i, 15, 2.2) : null, t))), s = h('div.shade', { onclick: () => close() }); const close = () => { m.remove(); s.remove(); }; $('#over').append(s, m); const w = m.offsetWidth, hh = m.offsetHeight; m.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`; m.style.top = `${r.bottom + hh + 8 > innerHeight ? r.top - hh - 4 : r.bottom + 4}px`; }
function toast(t, kind = '', ms = 5000, btns = []) { $('.toast')?.remove(); const e = h(`div.toast.${kind || 'x'}`, { role: 'status' }, t, btns.map(([n, f]) => h('button.btn.sm', { onclick: () => { e.remove(); f(); } }, n))); $('#over').append(e); setTimeout(() => e.remove(), ms); }

// ── 탭 ─────────────────────────────────────────────
const TABS = [['map', '지도', 'map'], ['quest', '퀘스트', 'quest'], ['friend', '친구', 'users'], ['record', '생존 기록', 'chart'], ['setup', '설정', 'gear']].filter((t) => !phone || ['map', 'quest'].includes(t[0]));
const WATCH = { friend: ['settings', 'friends', 'raid', 'pos'], map: ['raid', 'plan', 'settings', 'pos', 'quest', 'D', 'game', 'peek', 'screens'], quest: ['quest', 'D', 'mode', 'data'], record: ['raids', 'scan', 'mode'], setup: ['settings', 'game', 'keys', 'lan', 'update', 'data', 'scan', 'fps', 'raids', 'gone', 'overlay'] };
function tabs() { fill($('#tabs'), TABS.map(([k, n, i]) => h('button', { role: 'tab', 'aria-selected': String(ui.tab === k), onclick: () => { const side = $('#side'); if (phone && ui.tab === k) side.classList.toggle('shut'); else { side.classList.remove('shut'); go(k); } if (phone) setTimeout(size, 0); } }, icon(i, 19), n))); }
// 게임 화면 위의 작은 창을 켜고 끄는 단추. 어디에 뜨는지와 크기를 바꾸는 곳을 함께 알려 준다
function pip() { const o = S.settings.overlay, on = !o.on; act('settings', { overlay: { on } }); toast(on ? `게임 위 작은 창을 켰습니다. ${{ raid: '레이드 중에', game: '게임이 앞에 있을 때', always: '항상' }[o.when] || ''} 게임 화면에 뜹니다.` : '게임 위 작은 창을 껐습니다.', on ? 'good' : '', 9000, on ? [['크기와 확대 비율', () => { go('setup'); $('#ov')?.scrollIntoView({ block: 'start' }); }]] : []); }
export function go(k) { ui.tab = mem.tab = k; save(); tabs(); tab(); ui.el.scrollTop = 0; }
function tab(keep) { const y = ui.el.scrollTop; ({ map: mapTab, quest: questTab, friend: friendTab, record: recordTab, setup: setupTab })[ui.tab](ui); const n = news(); if (n) ui.el.prepend(n); if (keep) ui.el.scrollTop = y; }

// 새 버전으로 바뀐 뒤 한 번: 무엇이 달라졌는지. 닫을 때까지 어느 탭에서나 맨 위에 있고, 레이드 중에는 숨는다
const news = () => (phone || S.raid || !S.news?.open ? null : h('section.s.first.news', {}, h('h3', {}, `새 버전 ${S.ver}에서 달라진 점`, h('button.link', { onclick: () => act('news', { open: false }) }, '닫기')), h('ul', {}, S.news.notes.map((t) => h('li', {}, t)))));

// 새 버전 알림창: 프로그램을 켰을 때(또는 켜 둔 동안) 새 버전이 나와 있으면 화면 가운데에 띄운다. 레이드 중에는 띄우지 않고, '나중에'를 누르면 이번에 켜 둔 동안은 그 버전을 다시 묻지 않는다
let later = ''; function ask() {
  const u = S.update || {}, old = $('.ask-up'), on = !phone && !S.raid && u.version && u.version !== later && (['found', 'down', 'ready'].includes(u.step) || (u.step === 'error' && old)); if (!on) { old?.remove(); return; }
  const k = u.step === 'down' ? Math.min(99, Math.round((u.done / u.size) * 100) || 0) : u.step === 'ready' ? 100 : 0, sub = u.step === 'ready' ? '받아 두었습니다. 다시 시작하면 몇 초 안에 바뀝니다.' : u.step === 'down' ? `받는 중입니다 · ${k}%` : u.step === 'error' ? `받지 못했습니다. 잠시 뒤에 다시 받습니다. ${u.message || ''}` : u.full ? '이번에는 설치 파일을 받아 실행해 주세요. 생존 기록과 설정은 그대로 남습니다.' : '곧 받기 시작합니다.';
  const go1 = u.step === 'ready' ? h('button.btn.pri', { onclick: () => act('update', { cmd: 'restart' }) }, '지금 다시 시작') : u.full ? h('button.btn.pri', { onclick: () => act('update', { cmd: 'full' }) }, '설치 파일 받기') : u.step === 'error' ? h('button.btn.pri', { onclick: () => act('update', {}) }, '다시 받기') : h('button.btn.pri', { disabled: u.step === 'down', onclick: () => act('update', { cmd: 'install' }) }, u.step === 'down' ? '받는 중' : '지금 받기');
  const e = h('div.ask-up', {}, h('div.box', { role: 'dialog', 'aria-modal': 'true', 'aria-label': '새 버전' }, h('span.ring', {}, icon('dn', 30, 2.6)), h('h2', {}, `새 버전 ${u.version}이 나왔습니다`), h('p', {}, sub), u.full ? null : h('div.track', {}, h('i', { style: { width: `${k}%` } })), u.notes?.length ? h('ul', {}, u.notes.slice(0, 5).map((t) => h('li', {}, t))) : null, h('div.acts', {}, go1, h('button.btn', { onclick: () => { later = u.version; ask(); } }, '나중에')))); const y = $('.ask-up ul')?.scrollTop; old ? old.replaceWith(e) : $('#over').append(e); if (y) $('.ask-up ul').scrollTop = y; if (!old) $('.ask-up .pri')?.focus();
}
// 처음 준비: 게임과 같이 쓰려면 한 번 해 둘 것들. 다 되면 스스로 줄어든다
function first() {
  if (phone || S.raid || !S.settings.start) return null; const g = S.game || {}, t = S.settings.told || {}, only = snipped(S); const bye = () => act('settings', { start: false }), two = S.screens?.n > 1;
  const L = [
    [!!g.logs, '게임 기록 찾기', '타르코프가 깔린 폴더를 골라 주세요.', ['고르기', () => act('folder', { what: 'logs' })]],
    [g.fs != null && g.fs !== 0, '게임 화면을 테두리 없음으로', g.fs === 0 ? '지금은 전체 화면이라 화면의 탈출구 목록을 읽지 못할 수 있습니다. 게임 설정의 그래픽에서 바꿔 주세요.' : '게임을 한 번 켜면 확인합니다.'],
    two ? [S.screens.apart, '이 창을 옆 모니터에 두기', `게임이 없는 모니터로 끌어다 놓으면 다음에도 그 자리에 열립니다.${S.settings.overlay.on ? '' : ' 게임 화면 위에는 아무것도 띄우지 않습니다.'}`] : null,
    [!only, '스크린샷 키 바꾸기', '게임 설정의 조작에서 ‘스크린샷’을 키패드 *나 마우스 옆 버튼처럼 누르기 쉬운 키로 바꿔 주세요. PrtScn은 윈도우 캡처 도구가 먼저 가져가서 안 찍힐 수 있습니다.'],
    two ? null : [t.test, '작은 창 시험', '모니터가 하나면 게임 위에 작은 창을 띄울 수 있습니다. 누르고 게임으로 돌아가면 15초 동안 떠 있습니다.', ['시험', () => act('overlay', { cmd: 'test', map: ui.map })]],
    [t.pos, '레이드에서 스크린샷 한 번', S.settings.follow.on ? '시작하자마자 한 번 누르면 내 자리가 정확히 찍히고, 그 뒤로는 화면을 보고 따라갑니다. 화살표가 어긋나 보이면 한 번 더 누르세요.' : '누르면 내 위치와 보는 방향이 지도에 찍힙니다.'],
  ].filter(Boolean), n = L.filter((x) => x[0]).length;
  return h('section.s.first', {}, h('h3', {}, n === L.length ? '준비가 끝났습니다' : `타르코프와 같이 쓸 준비 ${n}/${L.length}`, h('button.link', { onclick: bye }, n === L.length ? '닫기' : '그만 보기')), L.map(([ok, name, sub, b]) => h(`div.li${ok ? '.done' : ''}`, {}, h('span.dot', { html: ok ? ic('check', 13, 2.8) : '' }), h('span.t', {}, h('b', {}, name), ok ? null : h('small', {}, sub)), b && (!ok || name === '작은 창 시험') ? h(`button.btn.sm${ok ? '' : '.pri'}`, { onclick: b[1] }, b[0]) : null)));
}
// 스크린샷 키를 따로 누르지 않아도 되게: 게임의 '스크린샷' 둘째 칸에 걷는 키를 넣어 두면 걸음을 뗄 때마다 게임이 스스로 찍는다. 프로그램은 글쇠를 누르지도 게임 설정을 고치지도 않는다
export function handy(close) {
  if (phone || S.game?.auto?.length) return null; const key = shotKey(S);
  return h('section.s.first', {}, h('h3', {}, '스크린샷 키를 안 눌러도 되게 하기', close ? h('button.link', { onclick: () => act('settings', { told: { handy: true } }) }, '그만 보기') : null), h('p.sub', {}, `걸음을 뗄 때마다 게임이 스스로 찍게 해 두면, 레이드에서 ${key} 키를 누를 일이 없습니다.`),
    [['게임 설정 > 조작에서 ‘스크린샷’ 찾기', '칸이 두 개 있습니다. 첫째 칸은 그대로 두세요.'], ['둘째 칸에 W(앞으로 가기) 넣고 저장', 'W로 걷는 것은 그대로입니다. 혹시 ‘앞으로’ 칸에서 W가 지워졌으면 거기에도 다시 넣어 주세요.'], ['게임을 다시 켜기', '제대로 됐으면 이 안내가 저절로 사라집니다.']].map(([a, b], i) => h('div.li', {}, h('span.dot', { style: { color: 'var(--dim, #a3b1ba)', fontSize: '11px', fontWeight: 700 } }, String(i + 1)), h('span.t', {}, h('b', {}, a), h('small', {}, b)))),
    h('div.li', {}, h('span.t', {}, h('b', {}, '레이드가 끝나면 찍힌 사진 지우기'), h('small', {}, '내비가 읽은 사진만 지웁니다. 휴지통에도 남지 않습니다.')), h(`button.tog${S.settings.cleanShots === 'end' ? '.on' : ''}`, { role: 'switch', 'aria-checked': String(S.settings.cleanShots === 'end'), 'aria-label': '레이드가 끝나면 찍힌 사진 지우기', onclick: () => act('settings', { cleanShots: S.settings.cleanShots === 'end' ? false : 'end' }) })));
}
// 층이 여럿인 실내 맵(연구소 등): 층마다 탈출구와 방
const lvl = (e) => (loaded && loaded === ui.map && layered(view.map) ? guide.spot(e).level : null);
function layerGuide(ex) {
  const m = view?.map; if (!layered(m) || loaded !== ui.map) return null; const base = view.labels.groups.get('base') || [];
  return h('section.s', {}, h('h3', {}, '층별 안내'), [...m.floors].sort((a, b) => b.level - a.level).map((f) => {
    const out = ex.filter((e) => lvl(e) === f.level).map((e) => e.name), rooms = [...new Set(base.filter((b) => (b.levels?.length ? b.levels : [b.level]).includes(f.level)).map((b) => b.text))], t = short(m, f.level), rest = m.apart ? f.ko : f.ko.replace(t, '').trim();
    return h(`button.li.ext${view.level === f.level ? '.on' : ''}`, { onclick: () => floorTo(f.level) }, h('span.lv', {}, t), h('span.t', {}, view.player?.level === f.level || rest ? h('b', {}, [rest, view.player?.level === f.level ? '지금 있는 층' : null].filter(Boolean).join(' · ')) : null, out.length ? h('small.ex', {}, `탈출구 ${out.join(', ')}`) : null, f.x ? h('small', {}, `${f.n}. 방 도면이 없어 넓이와 계단만 표시`) : rooms.length ? h('small', {}, rooms.join(', ')) : null)); }));
}
// 게임의 탈출구 목록을 읽었는지
function listText() {
  const r = S.raid, o = r?.open, again = (t) => (phone || !S.settings.exits ? null : h('button.link', { onclick: () => act('exits') }, t)); if (!r?.t0) return '레이드에서 O 키를 두 번 누르면 이번 판에 열리는 탈출구를 화면에서 읽어 표시합니다.';
  if (o) return [h('b', {}, `게임 목록에서 이번 판 탈출구 ${exitNames(S, D, r.map).length}곳을 읽었습니다${o.sure ? '' : ' (덜 읽었을 수 있음)'}. `), again('다시 읽기')]; if (S.peek?.on) return h('b', {}, '게임에서 O 키를 두 번 누르세요. 이번 판 탈출구를 읽습니다.'); return ['게임에서 O 키를 두 번 누르면 이번 판에 열리는 탈출구가 나옵니다. ', again('지금 읽기')];
}
function mapTab() {
  const M = D.maps[ui.map], end = S.plan?.end, me = here(ui.map), gap = (e) => (me ? Math.hypot(e.x - me.x, e.z - me.z) : null); const scav = isScav(S); const all = M ? M.ex : [], ex = all.filter((e) => e.f === 'shared' || e.f === (scav ? 'scav' : 'pmc')).map((e) => ({ e, w: gate(S, e) })).sort((a, b) => (a.w.t > 2) - (b.w.t > 2) || (me ? gap(a.e) - gap(b.e) : Math.min(a.w.t, 2) - Math.min(b.w.t, 2)));
  const row = (id, name, sub, cls, i, v, e, off, seen) => h(`button.li${end === id ? '.on' : ''}${off ? '.no' : ''}${e ? '.ext' : ''}`, { onclick: () => { if (e && id !== end && S.raid?.open?.sure && listed(S.raid, e) < 0) toast(`이번 판 목록에 없는 탈출구(${e.name})라서 자리만 보여 드립니다. 안내는 그대로입니다.`, '', 8000, [['그래도 안내', () => act('end', { id })]]); else act('end', { id }); if (e) fly(e); } }, h(`span.dot.${cls}`, { html: ic(i, 13, 2.4) }), h('span.t', {}, h('b', {}, name), seen ? h('small.ex', {}, '이번 판 목록에 있음') : null, sub ? h('small', {}, sub) : null), v != null || e ? h('span.v', {}, [e && lvl(e) != null ? short(view.map, lvl(e)) : null, v != null ? dist(v) : null].filter(Boolean).join(' · ')) : null);
  const auto = guide?.end && end === 'auto' ? guide.end.name : null, L = S.settings.layers, lay = [['extract', '탈출구', 'exit'], ['transit', '맵 이동', 'swap'], ['quest', '퀘스트', 'target'], ['stash', '장독대', 'jar'], ['boss', '보스', 'skull'], ['lock', '잠긴 문', 'lock'], ['switch', '스위치', 'bolt'], ['hazard', '위험 지역', 'warn'], ['btr', 'BTR 정류장', 'bus'], ['gun', '거치 총', 'gun']];
  const extra = (S.plan?.extra || []).filter((x) => x.map === ui.map), big = loaded && loaded === ui.map ? view.houses.list.filter((q) => q.names.length) : []; const set = (p) => act('settings', p), needs = scav ? [] : Object.keys(NEED).filter((n) => ex.some(({ e }) => e.need?.includes(n)));
  const near = L.stash && me ? (M?.st || []).map((s) => ({ s, d: gap(s) })).sort((a, b) => a.d - b.d).slice(0, 3) : [];
  const LG = layerGuide([...ex.map((x) => x.e), ...(M?.tr || [])]), few = view?.map?.floors.length < 5; fill(ui.el, first(), S.raid || S.settings.told?.handy ? null : handy(true), few ? LG : null,
    h('section.s', {}, h('h3', {}, '어디로 나갈까요', phone ? null : h('span.seg', { style: { padding: '2px' } }, [['pmc', 'PMC'], ['scav', '스캐브']].map(([k, n]) => h(`button${(scav ? 'scav' : 'pmc') === k ? '.on' : ''}`, { onclick: () => set({ faction: k }), disabled: !!S.raid?.side }, n)))), ex.length ? h('p.sub', {}, S.raid?.fromKo && !scav ? `${S.raid.fromKo}에서 출발한 판입니다. ` : S.mode === 'pvp-season' && !scav ? '시즌 PvP 조건입니다. ' : '', listText()) : null, needs.length ? h('div.have', {}, h('span', {}, '갖춘 것'), needs.map((n) => h(`button.chip${has(S, n) ? '.on' : ''}`, { 'aria-pressed': String(has(S, n)), title: NEED[n][1], onclick: () => set({ have: { [n]: !has(S, n) } }) }, NEED[n][0]))) : null,
      row('auto', '가까운 탈출구 자동', auto ? `지금은 ${auto}` : '들를 곳을 다 돈 뒤 가장 가까운 곳', 'pmc', 'flag'), ex.map(({ e, w }) => row(e.id, e.name, w.how || (e.sw.length ? `먼저 켤 것: ${e.sw.map(ko).join(', ')}` : ''), e.f, 'exit', gap(e), e, w.t > 2, listed(S.raid, e) > 0)), M?.tr.map((e) => row(e.id, e.name, e.cond || '다른 맵으로 이동', 'tr', 'swap', gap(e), e)), h(`button.li${end == null ? '.on' : ''}`, { onclick: () => act('end', { id: null }) }, h('span.dot', { html: ic('x', 13, 2.6) }), h('span.t', {}, h('b', {}, '탈출구 안내 안 함'))),
      !M ? h('div.empty', {}, D.at ? '이 맵의 탈출구 자료가 아직 없습니다.' : '탈출구 자료를 아직 받지 못했습니다.', h('div', {}, h('button.btn', { onclick: () => act('data') }, '다시 받기'))) : null),
    near.length ? h('section.s', {}, h('h3', {}, '가까운 장독대', h('span.r', {}, `이 맵에 모두 ${M.st.length}곳`)), near.map(({ s, d }) => h('div.li', { role: 'button', onclick: () => fly(s) }, h('span.dot.stash', { html: ic('jar', 13, 2.2) }), h('span.t', {}, h('b', {}, s.k === 'b' ? '땅에 묻힌 통' : '땅에 묻힌 상자'), h('small', {}, dist(d))), h('button.btn.sm', { onclick: (e) => { e.stopPropagation(); act('target', { id: `s${Math.round(s.x)}_${Math.round(s.z)}`, name: '장독대', map: ui.map, x: s.x, y: s.y, z: s.z }); } }, '안내')))) : null,
    few ? null : LG, big.length ? h('section.s', {}, h('h3', {}, '큰 건물 안쪽 보기'), h('div.chips', {}, big.map((q) => h(`button.chip${view.house === q ? '.on' : ''}`, { onclick: () => (view.house === q ? view.leave() : view.enter(q)) }, icon('house', 14, 2), view.houses.name(q))))) : null,
    extra.length ? h('section.s', {}, h('h3', {}, '직접 찍은 곳', h('button.link', { onclick: () => act('target', { clear: true }) }, '모두 지우기')), extra.map((x) => h('div.li', {}, h('span.dot', { style: { background: 'var(--amber)' }, html: ic('pin', 13, 2.2) }), h('span.t', {}, h('b', {}, x.name)), h('button.btn.sm', { onclick: () => act('target', { remove: x.id }) }, '지우기')))) : null,
    phone ? null : h('section.s', {}, h('h3', {}, '길 고르기'), h('div.seg', {}, [['fast', '빠른 길'], ['hide', '숨어서 가는 길']].map(([k, n]) => h(`button${S.settings.route.mode === k ? '.on' : ''}`, { onclick: () => set({ route: { mode: k } }) }, n)))),
    phone ? null : h('section.s', {}, h('h3', {}, '지도에 보일 것'), h('div.chips', {}, lay.map(([k, n, i]) => h(`button.chip${L[k] ? '.on' : ''}`, { 'aria-pressed': String(!!L[k]), onclick: () => set({ layers: { [k]: !L[k] } }) }, icon(i, 15, 2), n)))),
  );
}

// ── 지도 ───────────────────────────────────────────
async function openMap(k) {
  if (!k || k === loaded) return; if (FLAT.has(k)) { if (S.raid) toast(`${josa(mapName(k), '은', '는')} 아직 3D 지도가 없습니다. 레이드 기록만 남깁니다.`, '', 9000); return; } const n = ++loading; ui.map = mem.map = k; save(); bar(); $('.load')?.remove(); const ld = h('div.load', {}, `${mapName(k)} 여는 중`); $('#stage').append(ld);
  try { const m = await view.load(`/maps/${k}.tnm`); if (n !== loading) return; loaded = k; guide.open(m, k); view.labels.set((ui.names = baseLabels(m))); await view.built.ready; const p = here(k); if (p) { view.setPlayer(p, 0); seat(0); } trail(); floors(); replan(); tab(); hud(); mates(true); dirty(); } catch (e) { ld.textContent = '맵을 열지 못했습니다.'; console.error(e); return; } finally { if (n === loading) ld.isConnected && ld.textContent !== '맵을 열지 못했습니다.' && ld.remove(); }
}
let planT, planAt = 0, planD = 0; function replan(ms = 0) { clearTimeout(planT); planT = setTimeout(async () => { await calm(); if (!loaded) return; planAt = performance.now(); planD = S.est?.d ?? 0; await guide.plan(S, D); marks(); if (ui.tab === 'map') tab(true); }, ms); }
function marks() { if (loaded) view.labels.set(pins(S, D, loaded, guide, { onPick: showPop }), 'pins'); }
// 이 창은 넓게 보는 창이라 시점을 고정해 둔다: 밖에서는 맵 전체, 큰 건물 안에서는 그 층의 건물 전체. 드나들거나 층이 바뀔 때만 화면을 바꾸고, 나를 따라 움직이거나 돌지 않는다. 오른쪽의 화살표 단추를 켠 동안만 나를 따라간다
const seat = (ms = 700) => (mem.chase ? view.setFollow(true, ms) : view.board(ms)); const ride = (on) => { mem.chase = on; save(); spot = null; seat(); };
// 레이드 중에는 이 창을 만질 수 없으므로, 지도를 옮겨 놓고 20초 동안 만지지 않으면 보던 대로 돌아온다
let spot = null, back = false, sat = 0; function lead(exact) {
  if (!mem.chase) { const p = view.player, q = p ? [p.in?.h?.i ?? '', p.in?.h || view.map.indoor || (view.map.deep && p.level < 1) ? p.level : ''].join('/') : null, was = spot, idle = performance.now() - view.touched; if (q == null || S.raid?.state !== 'in') { spot = q; return; } if (idle < 5000) return; spot = q; if (q !== was || view.follow || (view.touched > sat && idle > 20e3)) { sat = performance.now(); closePop(); view.board(); } return; }
  const p = view.player, q = p ? (p.in?.h ? `${p.in.h.i}/${p.level}` : '') : null, was = spot, idle = performance.now() - view.touched; spot = q; if (q == null || S.raid?.state !== 'in') { back = false; return; } if (idle < 5000) { back = false; return; }
  if (view.follow) { if (back && was && !q) { back = false; view.fit(); } return; } const go = (q !== was && was != null && (q || view.house)) || (exact && !view.whole) || (!view.whole && idle > 20e3); if (go) { back = view.whole; closePop(); view.setFollow(true); }
}
// 화면을 보고 따라온 자리로 옮긴다. 길은 이미 찾아 둔 것 위에서 이어 가고, 벗어나거나 꽤 걸었을 때만 다시 찾는다
let trailAt = 0; function walk() {
  const p = loaded && here(loaded); if (!p || p.est == null) { if (loaded && view.ring) { view.setPlayer(p, 0); last(); if (S.est && !S.est.good && !phone) lost(S); } return; } const first = !view.player; view.setPlayer(p, first ? 0 : 240); if (first) seat(); lead(false); const t = performance.now(); if (t - trailAt > 2000) { trailAt = t; trail(); } tellT ||= setTimeout(tell, first ? 0 : 200); dirty();
}
// 글로 적는 것(남은 거리, 돌 곳, 친구까지의 거리)은 1초에 다섯 번이면 된다
let tellT = 0; function tell() {
  tellT = 0; const p = loaded && here(loaded), t = performance.now(); if (!p || p.est == null) return; if ((!guide.move(p) && t - planAt > 2500) || (Math.abs((S.est.d ?? 0) - planD) > 25 && t - planAt > 6000)) replan(); if (S.friends?.list?.length) mates(); last(); dirty();
}
const trail = () => { if (loaded && S.pos?.map === loaded && S.trail?.length > 1) view.setTrail(S.trail.map((p) => [-p[0], p[1], view.map.deep ? p[3] ?? (p[2] ? view.levelAt(-p[0], p[2], p[1]) : null) : null])); };
export function fly(p, d = 170) { const w = guide.spot(p), l = w.level; view.focus(w.x, w.z, view.map.indoor ? 60 : d, view.map.indoor || l != null ? l : undefined); }
function floors() {
  $('.fl')?.remove(); const m = view.map; if (!m || !m.floors.length) return; const H = view.house, p = view.player, hall = m.hall && !H, L = m.floors.filter((f) => (hall ? Math.abs(f.level) === 1 : !H || H.levels.includes(f.level))).sort((a, b) => b.level - a.level); const b = (lv, n, x) => h(`button${(hall ? view.level > 0 === lv > 0 : view.level === lv) ? '.on' : ''}${x ? '.x' : ''}`, { onclick: () => floorTo(lv), title: x ? '방 도면이 없는 층' : null }, n);
  $('#hud').append(h(`div.card.fl${H ? '.hs' : ''}`, {}, H ? h('b', {}, view.houses.name(H, view.follow ? p : null)) : hall ? null : b(null, m.indoor ? '모든 층' : '바깥'), L.map((f) => b(f.level, H ? short(m, f.level) : hall ? (f.level > 0 ? '지상층' : '지하층') : f.ko, f.x)), H ? h('button', { onclick: () => view.leave() }, '지도로') : null)); }
function floorTo(lv) { view.setFloor(lv); if (view.house && !view.follow) view.fly({ y: view.houses.y(view.house, lv) }, 300); else if (view.map.indoor && !view.follow) view.fit(); if (ui.tab === 'map' && layered(view.map)) tab(true); }
const where = () => { const p = view.player, q = p?.in; return !q ? null : q.h ? `${view.houses.name(q.h, p)} ${short(view.map, q.level)}` : `건물 안${q.name ? ` · ${q.name}` : ''}`; };

let said = ''; const sign = (i) => (i ? [say(i), i.name, dist(i.len), Math.round((i.rel ?? 0) / 12), i.floor, i.left, i.live].join('|') : ''); // 따라가는 동안에는 말이 바뀔 때만 다시 그린다
function hud() {
  const H = $('#hud'), i = guide.info, q = (c) => $(c, H); q('.guide')?.remove(); q('.tip')?.remove();
  if (i && loaded) {
    const st = steps(i, view.map), rot = i.rel ?? 0, main = i.live ? say(i) || dist(i.len) : dist(i.len); H.append(h(`div.card.guide${i.exit ? '.exit' : ''}`, { role: 'status' }, h('div.a', {}, h('span', { html: ic(i.live ? 'up' : 'target', 42, 2.6), style: { transform: `rotate(${rot}deg)`, display: 'grid' } })), h('div.b', {}, h('div.m', {}, main), h('div.n', {}, i.name), h(`div.o${i.no ? '.no' : ''}`, {}, [i.floor, i.dy ? `${i.dy > 0 ? '위로' : '아래로'} ${Math.abs(i.dy)} m` : null, i.no ? `${i.text}. 나가지 못할 수 있습니다` : i.text].filter(Boolean).join(' · ')), st ? h('div.st', {}, st.map((t, k) => [k ? icon(i.legs[k].level === i.legs[k - 1].level ? 'go' : 'stairs', 13, 2.2) : null, h('span', {}, t)])) : null, i.exit && S.peek?.on && !S.raid?.open ? h('div.st', {}, 'O 두 번 누르면 이번 판에 열린 곳으로 다시 고릅니다') : null), h('div.f', {}, h('span', {}, `${dist(i.len)} · 약 ${Math.max(1, Math.round(i.nextTime / 6e4))}분`), i.left > 1 ? h('span', {}, `모두 ${i.left}곳 ${dist(i.total)}`) : null, h('button.btn.sm', { onclick: skip, title: i.exit ? '이 탈출구가 닫혀 있으면 다음으로 가까운 곳을 찾습니다' : '이 목표는 다녀온 것으로 하고 다음으로' }, i.no ? '열린 곳으로' : i.exit ? '다른 탈출구' : '다음 목표'))));
  } else if (loaded && S.raid?.t0 && S.raid.map === loaded && !S.pos) {
    const o = S.raid.open, key = shotKey(S), deaf = !S.game?.shots && now() - S.raid.t0 > 45e3, L = o ? exitNames(S, D, loaded) : []; H.append(h('div.card.tip.ask', {}, h('b', {}, S.game?.auto?.length ? '한 걸음 걸으면 위치가 잡힙니다' : `게임에서 스크린샷 키(${key})를 한 번 눌러 주세요`), h('div', {}, o ? `이번 판 탈출구 ${L.length}곳(${L.join(', ')})을 읽었습니다. 키를 누르면 내 자리에서 가장 가까운 곳으로 안내를 시작합니다.` : `내 자리에서 바로 길 안내를 시작합니다.${S.settings.exits ? ' O 키를 두 번 누르면 이번 판에 열린 탈출구도 읽습니다.' : ''}`, S.raid.group && S.raid.side !== 'scav' && S.friends?.list?.some((f) => f.same) ? ' 같은 조의 친구가 눌러도 됩니다.' : ''),
      deaf || snipped(S) ? h('div.warn', {}, `눌러도 그대로인가요? ${snipped(S) ? 'PrtScn은 윈도우 캡처 도구가 먼저 가져가서 안 찍힐 수 있습니다. ' : ''}게임 설정 > 조작에서 ‘스크린샷’을 키패드 * 같은 다른 키로 바꾸고 눌러 보세요.`) : null));
  } else if (loaded && !S.pos && (guide.list.some((t) => !t.done && !t.seen))) H.append(h('div.card.tip', {}, h('b', {}, '어디서 출발하나요?'), h('div', {}, phone ? '게임에서 스크린샷 키를 누르면 내 위치에서 길을 잇습니다.' : '지도를 눌러 출발할 곳을 정하거나, 레이드 안에서 스크린샷 키를 눌러 내 위치를 찍으세요.')));
  last();
  if (!q('.ctl')) H.append(h('div.card.ctl', {}, h('button.cmp', { title: '북쪽을 위로', onclick: () => { if (view.follow) { view.northUp = !view.northUp; view.setFollow(true); } else view.fly({ heading: view.map.up }); } }, h('span#nd', { html: '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M12 2.500 16 12H8Z" fill="#ff6257"/><path d="M12 21.500 8 12h8Z" fill="#8c9aa4"/></svg>' })), h('div.two', {}, h('button', { title: '가까이', onclick: () => zoom(0.7) }, icon('plus', 20, 2.2)), h('button', { title: '멀리', onclick: () => zoom(1.43) }, icon('minus', 20, 2.2))), h('button', { title: '맵 전체 보기', onclick: () => { if (view.map.indoor) view.setFloor(null); view.fit(); floors(); } }, icon('layers', 20)), phone ? null : h('button#pip', { title: '게임 위 작은 창 켜기와 끄기', onclick: pip }, icon('pip', 20)), h('button#me', { title: '켜면 지도가 나를 따라 움직이고 돕니다. 끄면 전체를 고정해서 봅니다', onclick: () => { view.plain = false; if (view.player) ride(!view.follow); else toast('아직 내 위치를 모릅니다. 레이드 안에서 스크린샷 키를 누르면 찍힙니다.'); } }, icon('arrow', 20)))); $('#me').classList.toggle('on', view.follow); $('#pip')?.classList.toggle('on', !!S.settings.overlay.on);
}
function last() { const e = $('.last'); const p = loaded && here(loaded); if (!p) return e?.remove(); const a = now() - p.t, lost = S.raid?.t0 && S.est && !S.est.good && S.est.map === loaded && S.est.from, el = e || h('div.card.last'); el.classList.toggle('old', a > 9e4 || !!lost); const w = where(); fill(el, icon(w ? 'house' : 'pin', 15, 2), p.est != null ? `${p.pal ? `${p.pal} 곁에서 시작` : p.seen ? '시작 화면을 알아봄' : '따라가는 중'} · ${p.est < 5 ? '거의 정확' : `±${p.est} m`}${w ? ` · ${w}` : ''}` : lost ? S.game?.auto?.length ? '위치를 놓쳤습니다. 걸음을 떼면 다시 맞춥니다' : `위치를 놓쳤습니다. 스크린샷 키(${shotKey(S)})를 한 번 눌러 주세요` : `내 위치 ${ago(p.t, now())}${w ? ` · ${w}` : ''}`); if (!e) $('#hud').append(el); }
// 같은 판에 있는 친구들: 지도 위의 화살표와 왼쪽 아래 작은 목록
let mateAt = 0; function mates(force) {
  if (!loaded || !view.map) return; const t = performance.now(); if (!force && t - mateAt < 900) return; mateAt = t; const L = matesOn(loaded); if (L.length || view.mates?.size) { view.setMates(L, (f) => fly(f.p, 140)); dirty(); }
  const old = $('.mates'), c = mateCard(loaded, view.cam.heading, (p) => fly(p, 140)); if (old && c) old.replaceWith(c); else if (old) old.remove(); else if (c) $('#hud').append(c);
}
const zoom = (f) => { if (view.follow) view.setNavDist(view.navDist * f); else view.fly({ dist: Math.max(30, Math.min(3200, view.cam.dist * f)) }, 220); };
function skip() { const i = guide.info; if (i) act(i.exit ? 'shut' : 'visit', { id: i.id }); }

// 지도 위 말풍선
function closePop() { ui.pop?.el.remove(); ui.pop = null; }
function showPop({ p, w, text, ...x }) {
  closePop(); const e = x.e, acts = []; let t = text, sub = ''; if (x.kind === 'exit' || x.kind === 'transit') { sub = x.kind === 'transit' ? e.cond || '다른 맵으로 이동하는 곳' : { pmc: 'PMC 탈출구', scav: '스캐브 탈출구', shared: '함께 쓰는 탈출구' }[e.f] + ((w) => (w ? ` · ${w}` : e.sw?.length ? ` · 먼저 켤 것: ${e.sw.map(ko).join(', ')}` : ''))(gate(S, e).how); acts.push(h('button.btn.sm.pri', { onclick: () => { act('end', { id: e.id }); closePop(); } }, '여기로 안내')); }
  else if (x.kind === 'goal') { t = x.t.name; sub = [...new Set(x.all.map((q) => q.text))]; acts.push(h('button.btn.sm', { onclick: () => { if (x.t.own) act('target', { remove: x.t.id }); else for (const q of x.all) act('visit', { id: q.id, on: !x.t.seen }); closePop(); } }, x.t.own ? '지우기' : x.t.seen ? '다시 안내' : '다녀왔음')); } else if (x.kind === 'lock') { t = text || '잠긴 문'; sub = [text ? `이 열쇠로 여는 ${x.l.kind === 'trunk' ? '트렁크' : '문'}` : '열쇠가 필요함', x.l.power && '전원도 켜야 함']; } else if (x.kind === 'stash') { t = '장독대'; sub = x.s.k === 'b' ? '땅에 묻힌 통 (3×4칸)' : '땅에 묻힌 나무 상자 (4×4칸)'; } else if (x.kind === 'boss') { const [a, ...more] = x.f.who, at = SPOT[loaded]?.[x.f.at] || nearby(w); if (more.length) { t = at || text; sub = x.f.who.map((q) => `${q.name}: ${q.say.join(', ')}`); } else { t = a.name; sub = [at, ...a.say]; } } else { sub = { switch: '스위치', hazard: '위험 지역', btr: 'BTR 정류장', gun: '거치 총' }[x.kind] || ''; }
  if (!['exit', 'transit', 'goal'].includes(x.kind)) acts.push(h('button.btn.sm.pri', { onclick: () => { act('target', { id: 'p' + Date.now(), name: t || '찍은 곳', map: loaded, x: p.x, y: p.y ?? 0, z: p.z }); closePop(); } }, '여기로 안내')); place({ w, el: h('div.card.pop', {}, h('b', {}, t || '이름 없음'), [sub].flat().filter(Boolean).map((s) => h('p', {}, s)), h('div.acts', {}, acts)) });
}
// 가장 가까운 곳의 이름. 다른 층의 이름은 멀리 있는 것으로 친다
const nearby = (w) => { let b = null, d = 110; for (const l of ui.names || []) { if (l.cls === 'road') continue; const q = Math.hypot(l.x - w.x, l.z - w.z) + ((l.level ?? 1) !== (w.level ?? 1) ? 30 : 0); if (q < d) { d = q; b = l; } } return b ? `${b.text}${d < 20 ? '' : ' 근처'}` : ''; };
function place(p) { ui.pop = p; $('#hud').append(p.el); movePop(); }
function movePop() { const q = ui.pop; if (!q || !view.labels) return; const v = view.labels.v.set(q.w.x, (q.w.gy ?? (view.map.deep && view.level != null && q.w.level != null ? view.floorY(q.w.x, q.w.z, q.w.level) : Math.max(q.w.y ?? 0, view.map.indoor ? -99 : view.gy(q.w.x, q.w.z)))) + (view.map.indoor ? view.lift(q.w.level) : 0) + 2, q.w.z).project(view.camera); const X = q.el.offsetWidth / 2 + 8, Y = q.el.offsetHeight + 24; q.el.style.left = `${Math.max(X, Math.min(view.w - X, (v.x * 0.5 + 0.5) * view.w))}px`; q.el.style.top = `${Math.max(Y, Math.min(view.h + 8, (0.5 - v.y * 0.5) * view.h))}px`; }
function tap(px, py) {
  if (ui.pop) return closePop(); const a = view.pick(px, py); if (!a) return; const lv = view.map.indoor ? (a.level ?? view.level ?? 1) : view.level, y = lv != null ? view.floorY(a.x, a.z, lv) - view.lift(lv) + 1 : a.y; const w = { ...a, level: lv, gy: a.y }, p = { map: loaded, x: Math.round(-a.x * 10) / 10, y: Math.round(y * 10) / 10, z: Math.round(a.z * 10) / 10 };
  const o = view.house || view.map.indoor ? null : view.houses.over(a.x, 1e3, a.z), at = view.house ? null : view.map.indoor ? a.h : view.houses.at(a.x, a.z, lv ?? 1), hs = at || o?.h, low = !at && lv == null && o?.level < 1; // low: 땅 위를 눌렀고 그 밑에 지하가 있다
  place({ w, el: h('div.card.pop', {}, h('b', {}, hs && !low ? view.houses.name(hs, a) : '여기'), h('div.acts', {}, hs ? h('button.btn.sm', { onclick: () => { closePop(); view.enter(hs, low ? o.level : undefined); } }, low ? `밑의 ${view.houses.name(hs, a)} 보기` : '안쪽 보기') : null, h('button.btn.sm.pri', { onclick: () => { act('target', { id: 'p' + Date.now(), name: '찍은 곳', ...p }); closePop(); } }, '여기로 안내'), S.pos?.map === loaded ? null : h('button.btn.sm', { onclick: () => { guide.from = { x: a.x, z: a.z, y, level: view.map.indoor ? lv : lv != null ? view.levelAt(a.x, y, a.z) : null }; closePop(); replan(); } }, '여기서 출발'))) });
}

// ── 그리기 ─────────────────────────────────────────
// 게임을 하는 동안에는 1초에 서른 번까지만 그린다(그림 품질이 낮음이면 스무 번, 높음이면 예순 번. 지도를 직접 만질 때는 빼고). 게임 프레임이 많이 떨어지는 컴퓨터에서는 더 드물게(S.ease)
// 서 있을 때는 무거운 지도는 그대로 두고, 길 위로 흐르는 작은 화살표만 그 위의 얇은 판에 그린다
// S.pace: 게임 프레임을 재는 중. 1 이면 그대로 있어도 계속 그리고, 2 면 그리지 않는다
const RATE = { low: 50, mid: 33, high: 16 };
let raf = 0, anim = 0, wait = 0, drawn = 0, busy = 0, woke = 0; const dirty = () => { if (!raf && !wait) raf = requestAnimationFrame(draw); };
function draw(t) {
  raf = 0; const own = t < busy, test = S.pace === 1 && !phone; if (!view.map || document.hidden || (S.pace === 2 && !phone && !own)) return;
  const every = S.game?.front && !own ? [RATE[S.settings.quality] || 33, 80, 160, 330, 500][(!phone && S.ease) || 0] : own || document.hasFocus() ? 15 : 33, gap = every - (t - drawn); if (gap > 4) { wait = setTimeout(() => { wait = 0; dirty(); }, gap - 3); return; } drawn = t;
  let more = t < anim || test; if (view.dirty || more) { if (view.render(t)) more = true; const n = $('#nd'); if (n) n.style.transform = `rotate(${view.map.up - view.cam.heading}deg)`; movePop(); woke = t; if (after) { setTimeout(after); after = null; } } if ((view.flow(t) && (S.raid || t - woke < 12e4)) || more) dirty(); // 레이드가 아니고 2분 동안 아무 일도 없으면 화살표도 쉰다
}
// 길 찾기처럼 잠깐 걸리는 일은 한 장을 막 그린 바로 뒤에 한다. 다음 장까지 틈이 있어 움직임이 덜 멈칫한다
let after = null; const calm = () => new Promise((ok) => { if (!view.dirty || document.hidden) return ok(); after = ok; setTimeout(ok, 120); });
document.addEventListener('visibilitychange', () => dirty());
for (const e of ['pointerdown', 'pointermove', 'wheel']) $('#stage').addEventListener(e, () => { busy = performance.now() + 1500; if (wait) { clearTimeout(wait); wait = 0; dirty(); } }, { passive: true, capture: true });
const size = () => { view.resize($('#stage').clientWidth, $('#stage').clientHeight); dirty(); };

let began = 0; function patch(p) {
  if ('pace' in p) dirty();
  if (p.quest || p.plan || p.settings || p.D || p.raid !== undefined || p.pos !== undefined) replan(p.pos ? Math.max(0, 2000 - (performance.now() - planAt)) : 30); // 걸을 때마다 찍히게 해 두면 위치가 몇 초마다 온다
  if (p.soon?.map) openMap(p.soon.map); if (p.map && (S.raid || !loaded)) openMap(p.map); if (S.raid?.t0 && began !== S.raid.t0) { began = S.raid.t0; if (!phone && ui.tab !== 'map' && !ui.busy) go('map'); } // 레이드가 시작되면 지도 쪽으로 넘긴다
  if ('pos' in p) { if (p.pos && p.pos.map !== loaded) openMap(p.pos.map); else if (p.pos) { const first = !view.player; view.setPlayer(p.pos, first ? 0 : 900); trail(); if (first || view.follow) seat(); lead(true); anim = performance.now() + 1200; hud(); if (!phone && !S.settings.overlay.on) setTimeout(() => talk(S, guide.info), 500); } else { view.setPlayer(null); view.setTrail(null); hud(); } }
  if (p.friends || 'raid' in p) mates(true); if ('est' in p) walk(); if ('raid' in p || 'soon' in p || p.game || p.update || p.link !== undefined || p.D) bar(); if (p.update || 'raid' in p) ask(); if (p.peek || ('raid' in p && !p.pos)) hud(); if (p.skip) skip(); if (p.key === 'zoom' && view.player) { mem.chase = true; view.cycle(); mem.nav = view.navDist; save(); } if (p.key === 'all') ride(!mem.chase); if (p.settings) quality();
  if (p.toast) { const r = (S.raids || []).find((x) => x.id === p.toast.raid); toast(p.toast.text, p.toast.kind, p.toast.ms, p.toast.kind === 'ask' && r && !phone ? [['살았음', () => act('raid', { id: r.id, result: 'survived' })], ['죽었음', () => act('raid', { id: r.id, result: 'dead' })]] : []); }
  if (p.settings) $('#pip')?.classList.toggle('on', !!S.settings.overlay.on);
  if ((p.news || WATCH[ui.tab].some((k) => k in p)) && !(['setup', 'friend'].includes(ui.tab) && ui.busy)) tab(true);
}
let qual; function quality() { const q = S.settings.quality; if (view.meKind !== S.settings.me) view.setMe(S.settings.me); if (q === qual) return; qual = q; view.opt.dpr = { low: 1, mid: Math.min(1.5, devicePixelRatio), high: Math.min(2, devicePixelRatio) }[q] || 1; size(); }

(async () => {
  await start(); view = ui.view = new MapView($('#c'), { labels: $('#l'), flow: $('#f'), fog: [2.2, 5], power: 'default' }); guide = ui.guide = new Guide(view, act); guide.here = here; guide.onInfo = (i) => { const s = S.est?.good ? sign(i) : ''; if (s && s === said) return; said = s; hud(); dirty(); };
  view.navDist = mem.nav || view.navDist; view.onDirty = dirty; view.onTap = tap; view.onFollow = () => $('#me')?.classList.toggle('on', view.follow); view.onFloor = () => { floors(); last(); }; view.onHouse = () => { floors(); last(); if (ui.tab === 'map') tab(true); }; view.controls(); new ResizeObserver(size).observe($('#stage'));
  ui.tab = TABS.some((t) => t[0] === mem.tab) ? mem.tab : 'map'; quality(); on(patch); bar(); tabs(); tab(); ask(); if (phone) $('#side').classList.add('shut'); await openMap(S.raid?.map || S.pos?.map || S.map || mem.map || (S.raids || []).at(-1)?.map || 'customs'); let beat = 0; setInterval(() => { if (document.hidden) return; bar(); last(); mates(); if (ui.tab === 'friend' && !ui.busy && S.friends?.list?.length && beat % 5 === 0) tab(true); if (S.raid?.t0 && ++beat % 30 === 0) replan(); if (S.raid?.t0 && !S.pos && beat % 15 === 0) hud(); }, 1000); // 시간이 지나 열리고 닫히는 탈출구가 있다
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); if (/INPUT/.test(e.target.tagName)) return; if (e.key === '+' || e.key === '=') zoom(0.8); if (e.key === '-') zoom(1.25); }); document.addEventListener('visibilitychange', dirty); act('ready'); window.app = { ui, S, view, guide };
})();
