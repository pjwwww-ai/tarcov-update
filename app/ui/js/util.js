// 화면을 만들 때 함께 쓰는 작은 도구들
export function h(tag, props, ...kids) {
  const [n, ...cls] = tag.split('.'), [t, id] = n.split('#'), e = document.createElement(t || 'div'); if (id) e.id = id; if (cls.length) e.className = cls.join(' ');
  for (const k in props || {}) { const v = props[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else if (k === 'class') e.className += ' ' + v; else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v); else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  add(e, kids); return e;
}
export function add(e, kids) { for (const k of kids.flat(9)) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(k)); return e; }
export const fill = (e, ...kids) => { e.replaceChildren(); return add(e, kids); };
export const $ = (q, r = document) => r.querySelector(q);
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

const P = {
  map: '<path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4Z"/><path d="M9 4v13M15 7v13"/>', quest: '<path d="M7 3h10a2 2 0 0 1 2 2v16l-7-4-7 4V5a2 2 0 0 1 2-2Z"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  users: '<circle cx="9" cy="8.500" r="3"/><path d="M3.500 19c.6-3.200 2.700-5 5.500-5s4.900 1.800 5.500 5"/><path d="M15.500 5.800a3 3 0 0 1 0 5.500M17 14.300c2 .6 3.200 2.200 3.600 4.700"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', exit: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  skull: '<path d="M12 3a8 8 0 0 0-5 14v3h10v-3a8 8 0 0 0-5-14Z"/><circle cx="9" cy="11" r="1.4" fill="currentColor"/><circle cx="15" cy="11" r="1.4" fill="currentColor"/>', bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6l1-7Z"/>', warn: '<path d="M12 4 2.8 20h18.4L12 4Z"/><path d="M12 10v4.5M12 17.4v.1"/>',
  bus: '<rect x="4" y="5" width="16" height="12" rx="2"/><path d="M4 11h16M7.5 20v-3M16.5 20v-3"/>', gun: '<path d="M3 9h16l2 2v2h-8l-1 4H8l1-4H3V9Z"/>', arrow: '<path d="M12 3 5 20l7-4 7 4L12 3Z" fill="currentColor" stroke-linejoin="round"/>', target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>', dn: '<path d="M12 4v15M6 13l6 6 6-6"/>', house: '<path d="M4 11 12 4l8 7v9H4v-9ZM10 20v-5h4v5"/>', stairs: '<path d="M4 20h4v-4h4v-4h4V8h4"/>', go: '<path d="m9 6 6 6-6 6"/>', check: '<path d="m5 12.5 4.5 4.5L19 7"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  jar: '<path d="M8 4h8M9 4v2.500M15 4v2.500M9 6.500h6c2.600 1.400 4 3.600 4 6.300 0 3-1.700 5.400-4 7.200H9c-2.300-1.800-4-4.200-4-7.200 0-2.700 1.400-4.900 4-6.300ZM5.300 11.500h13.400"/>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><rect x="12" y="11.5" width="6.5" height="5" rx="1" fill="currentColor"/>', layers: '<path d="m12 4 9 5-9 5-9-5 9-5ZM3.5 13.5 12 18l8.5-4.5"/>', down: '<path d="m6 9 6 6 6-6"/>', search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.6-4.6"/>', pin: '<path d="M12 21s7-6.4 7-11.5a7 7 0 0 0-14 0C5 14.600 12 21 12 21Z"/><circle cx="12" cy="9.500" r="2.300"/>', turn: '<path d="M7 20v-7a4 4 0 0 1 4-4h8M15 5l4 4-4 4"/>', swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>', window: '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="8" width="6" height="5" rx="1" fill="currentColor"/>', flag: '<path d="M6 21V4M6 4h11l-2 4 2 4H6"/>',
};
export const ic = (n, s = 18, w = 1.8) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
export const icon = (n, s, w) => { const e = h('span.ic', { html: ic(n, s, w) }); return e; };

export const dist = (m) => (m == null ? '' : m < 1000 ? `${m < 100 ? Math.round(m) : Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
export const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const mins = (ms) => { const m = Math.round(ms / 6e4); return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`; };
export const ago = (t, now = Date.now()) => { const s = Math.max(0, Math.round((now - t) / 1000)); return s < 60 ? `${s}초 전` : s < 3600 ? `${Math.floor(s / 60)}분 전` : s < 86400 ? `${Math.floor(s / 3600)}시간 전` : `${Math.floor(s / 86400)}일 전`; };
export const day = (t) => { const d = new Date(t), n = new Date(), p = (x) => String(x).padStart(2, '0'); const same = d.toDateString() === n.toDateString(); return `${same ? '오늘' : d.getFullYear() === n.getFullYear() ? `${d.getMonth() + 1}월 ${d.getDate()}일` : `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`} ${p(d.getHours())}:${p(d.getMinutes())}`; };
// 조사 붙이기: 받침이 있으면 앞의 것, 없으면 뒤의 것
export const josa = (w, a, b) => { const c = String(w).replace(/[)\]"' ]+$/, '').slice(-1).charCodeAt(0) - 0xac00; const has = c >= 0 && c < 11172 ? c % 28 > 0 : /[0136780lmnr]$/i.test(String(w)); return w + (has ? a : b); };
export const TRADER = { prapor: '프라퍼', therapist: '테라피스트', fence: '펜스', skier: '스키어', peacekeeper: '피스키퍼', mechanic: '메카닉', ragman: '래그맨', jaeger: '예거', lightkeeper: '등대지기', ref: '레프', 'btr driver': 'BTR 운전사' };
export const trader = (t) => TRADER[String(t || '').toLowerCase()] || t || '';
// 확대 비율 막대(0~100)와 둘레 거리(m). 110 m가 100%이고, 오른쪽으로 갈수록 크게 보인다
export const zoomAt = (v) => Math.round((440 * (40 / 440) ** (v / 100)) / 5) * 5, zoomBar = (m) => Math.round((Math.log(440 / m) / Math.log(440 / 40)) * 100), zoomText = (m) => `${Math.round(11000 / m)}% · 둘레 ${m} m`;
