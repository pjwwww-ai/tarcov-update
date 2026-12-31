// 친구: 코드로 잇기, 누가 켜 놓았는지, 같은 판이면 지도에 자리 보이기
import { S, act, here, now } from './store.js';
import { h, fill, icon, ic, dist, ago } from './util.js';
import { mapName } from './ko.js';
import { toWorld, angDiff } from './view.js';

const list = () => S.friends?.list || [], conf = () => S.settings.friend || {};
// 지금 지도에 그릴 친구들. 같은 판일 때만 자리가 온다
export function matesOn(key) {
  if (!key || S.raid?.map !== key) return []; const t = now();
  return list().filter((f) => f.same && (f.pos || f.over)).map((f) => { const p = f.pos || f.over, old = t - p.t; return { id: f.id, name: f.name, color: f.color, p, over: !f.pos, old, note: !f.pos ? '먼저 끝남' : old > 45e3 ? ago(p.t, t) : '' }; });
}
// 내 자리에서 그 친구까지: 거리와 화면에서 가리킬 쪽
export function toward(f, key, cam) { const me = here(key); if (!me) return null; const a = toWorld(me), b = toWorld(f.p), dx = b.x - a.x, dz = b.z - a.z; return { d: Math.hypot(dx, dz), rot: angDiff(cam, (Math.atan2(dx, -dz) * 180) / Math.PI) }; }
// 지도 왼쪽 아래의 작은 목록
export function mateCard(key, cam, fly) {
  const L = matesOn(key); if (!L.length) return null;
  return h('div.card.mates', {}, L.map((f) => {
    const w = toward(f, key, cam), far = w && w.d > 4, mark = h('span.w', { html: far ? ic('arrow', 15) : ic('pin', 15, 2), style: { color: f.color, transform: far ? `rotate(${Math.round(w.rot)}deg)` : '' } });
    return h(`button${f.over ? '.over' : ''}`, { onclick: () => fly(f.p), title: '누르면 그 자리로' }, mark, h('b', {}, f.name), h('span', {}, [w ? (w.d < 12 ? '바로 옆' : dist(w.d)) : null, f.note].filter(Boolean).join(' · ')));
  }));
}
const where = (f) => (f.same ? (f.pos ? null : f.over ? '같은 판 · 먼저 끝남' : f.show ? '같은 판 · 위치를 기다리는 중' : '같은 판 · 위치를 숨김') : f.map ? `${mapName(f.map)} · 다른 판` : '레이드 밖');
export function friendTab(ui) {
  const c = conf(), F = S.friends || {}, put = (o) => act('friend', o), tog = (v, f) => h(`button.tog${v ? '.on' : ''}`, { role: 'switch', 'aria-checked': String(!!v), onclick: () => f(!v) });
  const name = (sub) => h('div.set', {}, h('div.t', {}, '내 이름', h('small', {}, sub)), h('input.nm', { type: 'text', maxLength: 12, value: c.name || '', placeholder: '이름', 'aria-label': '내 이름', onfocus: () => (ui.busy = true), onblur: (e) => { ui.busy = false; if (e.target.value.trim() !== (c.name || '')) put({ cmd: 'set', name: e.target.value }); }, onkeydown: (e) => e.key === 'Enter' && e.target.blur() }));
  if (!c.on || !c.code) {
    let box; const join = async () => { const nm = ui.el.querySelector('.nm')?.value; const r = await put({ cmd: 'join', code: box.value, name: nm }); if (r?.error) { ui.toast(r.error, 'bad'); box.focus(); } else ui.busy = false; };
    return fill(ui.el, h('section.s', {}, h('h3', {}, '친구와 위치 나누기'), h('p.sub', {}, '같은 친구 코드를 넣은 사람끼리, 같은 판에 있을 때만 서로의 위치가 지도에 보입니다. 다른 사람의 위치는 볼 수 없습니다.'), name('친구 화면에 이 이름으로 보입니다.'),
      h('div.pair', {}, h('b', {}, '처음 잇는다면'), h('p', {}, '코드를 만들어 친구에게 보내세요.'), h('button.btn.pri.w', { onclick: () => { ui.busy = false; put({ cmd: 'new', name: ui.el.querySelector('.nm')?.value }); } }, '새 코드 만들기')),
      h('div.pair', {}, h('b', {}, '친구에게 코드를 받았다면'), h('div.cd', {}, (box = h('input', { type: 'text', placeholder: 'ABCD-EFGH-JKLM', 'aria-label': '친구 코드', spellcheck: 'false', autocomplete: 'off', maxLength: 24, onfocus: () => (ui.busy = true), onblur: () => (ui.busy = false), onkeydown: (e) => e.key === 'Enter' && join() })), h('button.btn', { onclick: join }, '잇기')))), what());
  }
  const st = { on: ['ok', `이어져 있음${F.list?.length ? ` · 친구 ${F.list.length}명` : ' · 아직 들어온 친구가 없습니다'}`], wait: ['no', '잇는 중입니다. 인터넷 연결을 확인하고 있습니다'], rest: ['', '쉬는 중. 게임을 켜면 저절로 이어집니다'] }[F.step] || ['', '잇는 중']; let sure = false;
  fill(ui.el, h('section.s', {}, h('h3', {}, '친구 코드'), h('div.code', {}, h('b', {}, c.code), h('button.btn.sm', { onclick: async () => { await put({ cmd: 'copy' }); ui.toast('코드를 복사했습니다. 친구에게 붙여 넣어 보내세요.', 'good'); } }, icon('copy', 14, 2), '복사')), h('p.sub', {}, '친구에게만 보내세요. 이 코드를 넣은 사람은 같은 판에서 내 위치를 볼 수 있습니다.'), h(`p.link-st.${st[0] || 'x'}`, {}, h('i'), st[1])),
    h('section.s', {}, h('h3', {}, '친구들'), list().length ? list().map((f) => { const on = f.same && (f.pos || f.over), m = on && matesOn(S.raid?.map).find((x) => x.id === f.id), w = m && toward(m, S.raid.map, 0); return h(`button.li${f.same ? '.on' : ''}`, { onclick: () => m && ui.go('map') & ui.fly(m.p) }, h('span.dot', { style: { background: f.color } }), h('span.t', {}, h('b', {}, f.name), h('small', {}, where(f) || ['같은 판', w ? (w.d < 12 ? '바로 옆' : `${dist(w.d)} 떨어짐`) : null, f.pos.est ? '따라가는 중' : `${ago(f.pos.t, now())} 위치`].filter(Boolean).join(' · ')))); }) : h('p.empty', {}, '친구가 이 코드를 넣고 프로그램을 켜면 여기에 나타납니다.'), h('p.sub', { style: { marginTop: '10px' } }, '한 조로 들어가면 한 사람만 스크린샷 키를 눌러도 모두의 시작 위치가 잡힙니다.')),
    h('section.s', {}, h('h3', {}, '나'), name('친구 화면에 보이는 이름'), h('div.set', {}, h('div.t', {}, '내 색'), h('div.sw', {}, (F.colors || []).map((x) => h(`button${c.color === x ? '.on' : ''}`, { style: { background: x }, 'aria-label': '색 고르기', onclick: () => put({ cmd: 'set', color: x }) })))), h('div.set', {}, h('div.t', {}, '내 위치 보여 주기', h('small', {}, '끄면 친구 위치만 보고 내 위치는 보내지 않습니다.')), tog(c.show !== false, (v) => put({ cmd: 'set', show: v }))),
      h('div.acts', { style: { marginTop: '12px' } }, h('button.btn.sm', { onclick: (e) => { if (!sure) { sure = true; e.currentTarget.textContent = '정말 바꾸기 (친구들과 끊어집니다)'; return; } put({ cmd: 'new' }); } }, '새 코드로 바꾸기'), h('button.btn.sm', { onclick: () => put({ cmd: 'leave' }) }, '그만 쓰기'))), what());
}
const what = () => h('section.s.fine', {}, h('h3', {}, '무엇을 보내나요'), h('p', {}, '내 이름과 색, 지금 있는 맵, 같은 판에 친구가 있을 때의 내 시작 자리, 위치, 보는 방향만 보냅니다. 1초에 한 번쯤이고, 게임을 켰거나 이 창을 열어 둔 동안에만 이어집니다.'), h('p', {}, '보내기 전에 이 컴퓨터에서 친구 코드로 잠급니다. 누구나 쓰는 공개 중계 서버(EMQX, HiveMQ, Mosquitto)를 거치지만, 서버가 볼 수 있는 것은 접속한 인터넷 주소와 잠긴 글의 크기뿐입니다.'));
