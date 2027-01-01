// 퀘스트 목록과 자세히 보기. 할 일, 받는 것, 순서는 타르코프 위키를 따르고 지도의 자리는 tarkov.dev 것이다(main/quests.js 가 한 벌로 모은다)
import { S, D, act, phone, link } from './store.js';
import { mapName } from './ko.js';
import { h, fill, icon, ic, trader, TRADER, josa, $ } from './util.js';
const st = { q: '', where: 'here', show: 'active', who: '', open: null, from: null, n: 60, all: new Set() }, raw = new Map(); // raw: 펼쳐 본 위키 원문과 사진
const flat = (s) => String(s || '').toLowerCase().replace(/\s+/g, ''), text = (t) => (t.find ||= flat([t.name, t.en, trader(t.trader), t.trader, ...t.maps.map(mapName), ...t.obj.flatMap((o) => [o.text, o.item]), ...(t.rew || []).flatMap((r) => [r.t, r.e]), ...(t.item || []).flatMap((r) => [r.t, r.e]), ...(t.keys || [])].join('|')));
const status = (t) => S.quest.status[t.id]?.s || null, placed = (t) => t.obj.some((o) => o.at.length);

export function questTab(ui) {
  const q = S.quest, picks = new Set(q.picks), has = D.quests.some((t) => status(t) === 'active'), show = st.show === 'active' && !has ? 'all' : st.show, w = flat(st.q), known = (t) => status(t) || picks.has(t.id) || st.open === t.id;
  const twin = new Set(D.quests.filter((t) => t.dup && known(t)).map((t) => t.dup)), hide = (t) => !known(t) && (t.gone || t.dup || twin.has(t.id)); // 위키가 없어졌다고 한 것과 똑같은 것이 둘일 때 하나는 가린다
  const ok = (t) => { if (w) return text(t).includes(w) && !(t.dup && hide(t)) && !twin.has(t.id); if (picks.has(t.id) || st.open === t.id) return true; const s = status(t); return !hide(t) && (st.where === 'all' || t.maps.includes(ui.map)) && (show === 'all' ? s !== 'done' : s === show); };
  const L = D.quests.filter((t) => (!st.who || trader(t.trader) === st.who || st.open === t.id) && ok(t)), rank = (t) => (picks.has(t.id) ? 0 : status(t) === 'active' ? 1 : t.gone ? 3 : 2); L.sort((a, b) => rank(a) - rank(b) || (a.no ?? 999) - (b.no ?? 999) || a.lvl - b.lvl || a.name.localeCompare(b.name, 'ko'));
  const at = L.findIndex((t) => t.id === st.open); if (at >= st.n) st.n = at + 20;
  const again = () => { st.n = 60; ui.again(); }, seg = (key, items) => h('div.seg', { style: { marginBottom: '8px' } }, items.map(([k, n]) => h(`button${!w && (key === 'show' ? show : st[key]) === k ? '.on' : ''}`, { onclick: () => { st[key] = k; st.q = ''; again(); } }, n)));
  const inp = h('input', { value: st.q, placeholder: '퀘스트, 물건, 상인 이름으로 찾기', 'aria-label': '퀘스트 찾기', oninput: (e) => { st.q = e.target.value; st.n = 60; const i = e.target.selectionStart; questTab(ui); const f = $('.find input', ui.el); f.focus(); f.setSelectionRange(i, i); } });
  const names = [...new Set(D.quests.map((t) => trader(t.trader)))].filter(Boolean).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)), who = h('select.who', { 'aria-label': '상인 고르기', onchange: (e) => { st.who = e.target.value; again(); } }, h('option', { value: '' }, '모든 상인'), names.map((n) => h('option', { value: n, selected: st.who === n }, n)));
  const n = q.picks.filter((id) => D.byId.get(id)).length, spots = new Set((ui.guide?.list || []).filter((t) => !t.own && !t.lever && !t.done && !t.seen).map((t) => ui.guide.no?.get(t.id) || t.id)).size; let last = null;
  const rows = L.slice(0, st.n).flatMap((t) => { const g = !w && !st.who && show === 'all' && rank(t) === 2 ? trader(t.trader) : null, out = [g && g !== last ? h('div.hd.tr', {}, g) : null, row(ui, t, picks, status(t))]; last = g; return out; });
  const none = !D.quests.length ? h('div.empty', {}, '퀘스트 자료를 아직 받지 못했습니다.', h('div', {}, h('button.btn', { onclick: () => act('data'), disabled: S.data?.busy }, S.data?.busy ? '받는 중' : '다시 받기'))) : h('div.empty', {}, w ? '찾는 퀘스트가 없습니다. 영어 이름으로도 찾아 보세요.' : show === 'done' ? '끝낸 퀘스트가 아직 없습니다.' : '여기에 맞는 퀘스트가 없습니다. 위에서 “모두”나 “전체 맵”을 눌러 보세요.');
  fill(ui.el, h('label.find', {}, icon('search', 16), inp, st.q ? h('button', { onclick: () => { st.q = ''; again(); }, 'aria-label': '지우기' }, icon('x', 15)) : null), seg('show', [['active', '진행 중'], ['all', '모두'], ['done', '끝낸 것']]), h('div.fil', {}, seg('where', [['here', mapName(ui.map)], ['all', '전체 맵']]), who),
    w ? h('div.hd', { style: { margin: '12px 0 6px' } }, `찾은 퀘스트 ${L.length}개`, h('span.r', {}, '모든 맵에서 찾았습니다')) : n ? h('div.hd', { style: { margin: '12px 0 6px' } }, `고른 퀘스트 ${n}개`, h('span.r', {}, spots ? `이 맵에서 들를 곳 ${spots}곳 ` : '', h('button.link', { onclick: () => act('pick', { clear: true, on: false }) }, '모두 빼기'))) : h('p.fine', { style: { margin: '10px 0' } }, '퀘스트를 누르면 지도에 자리가 뜨고 가는 길을 이어 줍니다.'),
    rows, L.length > st.n ? h('button.btn.w', { onclick: () => { st.n += 120; ui.again(); } }, `더 보기 (${L.length - st.n}개 남음)`) : null, L.length ? null : none);
}
const ORDER = Object.values(TRADER);
function why(t, w) { if (!w || flat([t.name, t.en, trader(t.trader), t.trader, ...t.maps.map(mapName)].join('|')).includes(w)) return null; const f = (x) => flat(x.t + '|' + (x.e || '')).includes(w), i = t.item?.find(f), r = t.rew?.find(f), n = (x) => (x.n ? ` ×${x.n.toLocaleString('en-US')}` : ''); return i ? `필요한 물건: ${i.t}${n(i)}` : r ? `${r.k === 'buy' ? '살 수 있게 됨' : r.k === 'craft' ? '만들 수 있게 됨' : '받는 것'}: ${r.t}${n(r)}` : null; }

// 다시 그린 뒤에도 누른 줄이 제자리에 있게
function keep(ui, f) { const y = $('.q.now', ui.el)?.getBoundingClientRect().top; f(); ui.again(); const e = $('.q.open', ui.el); if (e && y != null) ui.el.scrollTop += e.getBoundingClientRect().top - y; }
function row(ui, t, picks, s) {
  const p = picks.has(t.id), open = st.open === t.id, n = t.obj.filter((o) => o.at.some((a) => a.map === ui.map)).length, maps = t.maps.map(mapName);
  const hit = why(t, flat(st.q)), sub = [trader(t.trader), t.lvl > 1 ? `${t.lvl}레벨` : null, t.fac ? `${t.fac.toUpperCase()}만` : null, maps.length ? maps.slice(0, 3).join(', ') + (maps.length > 3 ? ` 외 ${maps.length - 3}` : '') : '맵 상관없음', t.kappa ? '카파' : null].filter(Boolean).join(' · ');
  const e = h(`div.q${p ? '.pick' : ''}${open ? '.open' : ''}${s === 'done' ? '.done' : ''}`, {}, h('div.qh', {}, h('button.mk', { html: ic('check', 14, 3), 'aria-pressed': String(p), title: p ? '길 안내에서 빼기' : '길 안내에 넣기', onclick: () => act('pick', { quest: t.id, on: !p }) }),
    h('button.li', { 'aria-expanded': String(open), onclick: () => { e.classList.add('now'); keep(ui, () => { st.from = null; st.open = open ? null : t.id; if (!open) { if (!p && placed(t) && s !== 'done') act('pick', { quest: t.id, on: true }); jump(ui, t); } }); } }, h('span.t', {}, h('b', {}, t.name), t.en && t.en !== t.name ? h('small', {}, t.en) : null, h('small', {}, sub), hit ? h('small.hit', {}, hit) : null), s === 'active' ? h('span.tag.a', {}, '진행 중') : s === 'failed' ? h('span.tag', {}, '실패') : t.gone ? h('span.tag', {}, '지금은 없음') : null, n ? h('span.v', {}, `${n}곳`) : null)));
  if (open) e.append(detail(ui, t, s, p)); return e;
}
const sec = (name, ...kids) => h('div.qs', {}, h('h4', {}, name), kids);
const many = (x) => (x.n ? h('i', {}, ` ×${x.n.toLocaleString('en-US')}`) : null), side = (x) => (x.o ? h('span.tag', {}, x.o.toUpperCase()) : null);
// 길면 접어 둔다
function cut(ui, key, L, n = 6) { const all = st.all.has(key) || L.length <= n + 1; return [all ? L : L.slice(0, n), all ? null : h('button.link', { onclick: () => { st.all.add(key); ui.again(); } }, `모두 보기 (${L.length})`)]; }
function detail(ui, t, s, p) {
  const other = /season/.test(S.mode) ? '시즌 자료' : '게임 자료';
  const goal = (o) => { const done = !!S.quest.objs[o.id], a = o.at.find((x) => x.map === ui.map) || o.at[0]; return h(`div.ob${done ? '.done' : ''}`, {}, h('button.bx', { html: ic('check', 11, 3.4), title: done ? '아직 안 끝남으로' : '끝냈음', onclick: () => act('obj', { id: o.id, on: !done }) }), h('span.tx', {}, o.text, o.n ? h('b', {}, ` (${o.n.toLocaleString('en-US')})`) : '', o.opt ? h('span.tag', {}, '안 해도 됨') : null, o.dn ? h('small', {}, `${other}에는 ${o.dn}`) : o.dev && t.src ? h('small', {}, '위키에는 없는 줄') : null), a ? h('button.go', { onclick: () => show(ui, a) }, a.map === ui.map ? '보기' : mapName(a.map)) : null); };
  const R = t.rew || [], got = R.filter((r) => !['item', 'buy', 'craft'].includes(r.k)), item = R.filter((r) => r.k === 'item'), open = R.filter((r) => r.k === 'buy' || r.k === 'craft'), it = (r) => h('div.it', { title: r.e || null }, h('span', {}, r.t, many(r), side(r)), r.s ? h('small', {}, r.s) : null);
  const need = (t.item || []).map((x) => h('div.it.r', { title: x.e || null }, h('span', {}, x.t, many(x)), h('small', {}, [x.s, x.fir ? (x.s ? '레이드에서 구한 것' : '레이드에서 찾는 것') : null].filter(Boolean).join(' · ')))), keys = !t.item?.length && t.keys?.length ? h('div.it', {}, h('span', {}, `열쇠: ${t.keys.join(', ')}`)) : null;
  const kin = (name, L) => (L?.length ? sec(name, h('div.chips', {}, L.map((x) => { const q = x.id && D.byId.get(x.id), d = q && status(q) === 'done'; return h(`button.chip${d ? '.ok' : ''}`, { disabled: !q, onclick: () => go(ui, x.id, t.id) }, d ? icon('check', 12, 3) : null, q?.name || x.t); }))) : null);
  return h('div.in', {}, st.from && D.byId.get(st.from) ? h('button.link.back', { onclick: () => go(ui, st.from, null) }, `← ${josa(D.byId.get(st.from).name, '으로', '로')} 돌아가기`) : null,
    t.gone ? h('p.sub', {}, '위키에는 지금 게임에 없는 퀘스트로 적혀 있습니다.') : null, sec('할 일', t.obj.map(goal)), t.how || t.src ? sec('어떻게', t.how ? h('p', {}, t.how) : null, t.late ? h('p.sub', {}, '이 설명을 쓴 뒤에 위키 글이 바뀌었습니다. 원문도 확인해 주세요.') : null, source(ui, t)) : null,
    need.length || keys ? sec('필요한 물건', cut(ui, t.id + 'i', need), keys) : null,
    R.length ? sec('받는 것', got.length ? h('div.gets', {}, got.map((r) => h(`span.g.${r.k}`, {}, r.t, side(r)))) : null, got.filter((r) => r.s).map((r) => h('p.sub', {}, `${r.t.replace(/^[\d,]+ /, '')}: ${r.s}`)), cut(ui, t.id + 'r', item.map(it))) : null, open.length ? sec('끝내면 풀리는 것', cut(ui, t.id + 'o', open.map(it))) : null,
    t.need?.length || t.note ? sec('받는 조건', (t.need || []).map((x) => h('p', {}, x)), (t.note || []).map((x) => h('p', {}, `시즌에서 다른 점: ${x}`))) : null, kin(t.or ? '앞 퀘스트 (하나만 끝내면 됨)' : '앞 퀘스트', t.prev), kin('다음 퀘스트', t.next), kin('함께 할 수 없는 퀘스트', t.alt),
    h('div.acts', {}, h('button.btn.sm', { onclick: () => act('status', { quest: t.id, status: s === 'active' ? null : 'active' }) }, s === 'active' ? '진행 중 해제' : '진행 중으로'), h('button.btn.sm', { onclick: () => act('status', { quest: t.id, status: s === 'done' ? null : 'done' }) }, s === 'done' ? '안 끝냄으로' : '끝냈음'), placed(t) ? h('button.btn.sm', { onclick: () => act('pick', { quest: t.id, on: !p }) }, p ? '길에서 빼기' : '길에 넣기') : null),
    t.rew ? h('p.fine', {}, '출처: ', t.wiki && !phone ? h('button.link', { onclick: () => act('link', { url: t.wiki }) }, '타르코프 위키의 이 퀘스트') : '타르코프 위키', ' (CC BY-NC-SA)') : t.wiki && !phone ? h('p.fine', {}, h('button.link', { onclick: () => act('link', { url: t.wiki }) }, '위키에서 찾기')) : null);
}
// 이어지는 퀘스트로 옮겨 간다
function go(ui, id, from) { st.open = id; st.from = from; st.q = ''; ui.again(); const e = $('.q.open', ui.el); if (e) ui.el.scrollTop += e.getBoundingClientRect().top - ui.el.getBoundingClientRect().top - 8; const t = D.byId.get(id); if (t) jump(ui, t); }

// 위키 원문(영어)과 자리 사진. 누를 때만 받는다
function source(ui, t) {
  const r = raw.get(t.id), name = [t.pics ? `사진 ${t.pics}장` : null, '위키 원문'].filter(Boolean).join('과 '); if (!r) return t.src ? h('button.link', { onclick: async () => { raw.set(t.id, h('p.sub', {}, '받는 중')); ui.again(); try { const j = await (await fetch(link(`/data/quest.json?m=${S.mode}&id=${encodeURIComponent(t.id)}`))).json(); raw.set(t.id, page(ui, t, j)); } catch { raw.set(t.id, h('p.sub', {}, '위키 글을 가져오지 못했습니다.')); } ui.again(); } }, `${name} 보기`) : null;
  return r;
}
function page(ui, t, j) {
  const P = (j?.pics || []).map((x) => { const src = link(`/wiki/pic?f=${encodeURIComponent(x.f)}`), b = h('button.ph', { onclick: () => zoom(src, x) }, h('img', { src, alt: x.c || '자리 사진', loading: 'lazy', onerror: () => { b.replaceWith(h('p.sub', {}, '사진을 받지 못했습니다.')); } }), x.c ? h('span', {}, x.c) : null); return b; });
  return h('div.raw', {}, P.length ? h('div.phs', {}, P) : null, j?.how ? h('div.en', { lang: 'en' }, j.how.split('\n').map((l) => h(l.startsWith('■') ? 'h5' : 'p', {}, l.replace(/^■ /, '')))) : h('p.sub', {}, S.data?.busy ? '위키 글을 받는 중입니다. 조금 뒤에 다시 열어 주세요.' : j?.pics?.length ? null : '위키 원문은 인터넷에 연결되면 받아 옵니다.'), h('button.link', { onclick: () => { raw.delete(t.id); ui.again(); } }, '접기'));
}
function zoom(src, x) { const e = h('div.big', { onclick: () => e.remove(), role: 'dialog' }, h('img', { src, alt: x.c || '' }), h('p', {}, x.e && /[A-Za-z]{3}/.test(x.c) ? x.e : x.c || x.e || '')); $('#over').append(e); addEventListener('keydown', (k) => k.key === 'Escape' && e.remove(), { once: true }); }
async function show(ui, a) { if (a.map !== ui.map) { await ui.openMap(a.map); act('map', { key: a.map }); } ui.fly(a, 150); }
function jump(ui, t) { const a = t.obj.flatMap((o) => o.at); if (!a.length) return; const x = a.find((p) => p.map === ui.map) || a[0]; if (S.raid && x.map !== ui.map) return; if (!ui.view.follow) show(ui, x); }
