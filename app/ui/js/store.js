// 프로그램 상태를 받아 오고 부탁을 보낸다. 컴퓨터에서는 프로그램과 바로, 휴대폰에서는 같은 공유기로 통한다.
export const S = {}; const subs = new Set(); let api = null, skew = 0; export let D = { maps: {}, quests: [], byId: new Map(), at: 0 };
export const phone = !window.navi; export const on = (f) => { subs.add(f); return () => subs.delete(f); }; export const act = (t, d) => api.act(t, d); export const now = () => Date.now() + skew; export const link = (p) => p + (api.q || ''); // 휴대폰은 주소에 열쇠를 붙인다
export const duration = (r) => { const M = D.maps[r?.map]; return M ? M.durs?.[r.loc] ?? M.dur : null; }; // 밤 팩토리처럼 같은 자리라도 시간이 다른 맵이 있다
// 지금 있는 곳. 스크린샷 뒤로 화면을 보고 따라온 자리가 있으면 그것(est: 어긋날 수 있는 거리 m), 아니면 마지막 스크린샷 자리.
// 게임 위에 뜨는 작은 창은 이것을 쓰지 않고 스크린샷 자리만 보여 준다
export const here = (key) => { const e = S.est, p = S.pos?.map === key ? S.pos : null; return e?.good && e.map === key && (!p || e.t >= p.t) && (!p || e.d > 1.5) ? { map: key, x: e.x, z: e.z, y: e.d < 25 ? (p ? p.y : e.seen ? e.y : null) : null, yaw: e.yaw, t: e.t, est: e.r, level: e.level, d: e.d, seen: e.seen, pal: e.pal } : p; };
const put = (p) => { if (p.now) skew = phone ? p.now - Date.now() : 0; Object.assign(S, p, { skew }); for (const f of subs) f(p); };
function phoneApi() {
  const k = location.hash.slice(1) || localStorage.navi || ''; if (k) localStorage.navi = k; let first, es; const got = new Promise((r) => (first = r));
  const open = () => { es = new EventSource('/api/events?k=' + encodeURIComponent(k)); es.onmessage = (e) => { const p = JSON.parse(e.data); if (first) { first(p); first = null; } else put(p); put({ link: true }); }; es.onerror = () => { put({ link: false }); if (es.readyState === 2) setTimeout(open, 3000); }; }; open();
  return { get: () => got, on: () => {}, act: (type, data) => fetch('/api/act', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-key': k }, body: JSON.stringify({ type, data }) }).then((r) => r.json()), q: '&k=' + encodeURIComponent(k) };
}
export async function start() { api = window.navi || phoneApi(); api.on(put); Object.assign(S, await api.get()); await loadData(); on((p) => { if (p.data && p.data.v !== D.v && !p.data.busy) loadData().then(() => put({ D: true })); }); return S; }
export async function loadData() { const v = S.data?.v, mode = S.mode; try { const j = await (await fetch(link(`/data/quests.json?m=${mode}`))).json(); D = { ...j, v, byId: new Map(j.quests.map((q) => [q.id, q])) }; } catch { D = { maps: {}, quests: [], byId: new Map(), at: 0, v }; } }
