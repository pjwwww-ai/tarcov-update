// 맵 이름표 만들기
import { ko, EXTRA_LABELS, FAR } from './ko.js';
import { roomAt } from './view.js';

const ROAD = /(거리|대로|골목)$/, HALL = /^(IDEA|Goshan|OLI)$/; // HALL: 인터체인지를 밖에서 볼 때도 이름을 보일 큰 매장
export function baseLabels(m) {
  const out = [], seen = new Map();
  const roof = m.hall ? Math.max(...m.buildings.map((b) => b.b + b.h)) : 0; // 홀 안에 닫혀 있는 건물(팩토리 기숙사)의 지붕
  const gar = m.floors.some((f) => f.u), deck = (l) => (!gar ? undefined : l.top === 24 ? 1 : l.top > 900 ? 3 : l.bottom === 25 ? 2 : undefined); // 지하 주차장이 있는 맵: 이름표마다 적힌 높이로 층을 나눈다
  const push = (t, x, z, level, big, levels, far, top, hide) => {
    const road = ROAD.test(t), k = t + (level ?? ''); // 같은 이름이 가까이 두 번 나오면 하나만
    if ((seen.get(k) || []).some(([a, b]) => Math.hypot(a - x, b - z) < 60)) return; seen.set(k, [...(seen.get(k) || []), [x, z]]);
    const b = !m.indoor && !road && m.buildings.find((q) => inside(q.r[0], x, z)); const f = (m.indoor || gar || m.deep) && m.floors.find((q) => q.level === level), home = !m.hall ? undefined : top ? 'roof' : roomAt(f, x, z)?.o ? 'in' : undefined; const y = top ? roof : m.indoor ? f?.y ?? 0 : b ? b.b + b.h : ground(m, x, z);
    out.push({ text: t, x, z, y: y + (m.indoor ? 1.5 : b ? 1.5 : 3), level: m.indoor || gar || (m.deep && f) ? level : undefined, fy: !m.indoor && f ? (m.deep ? roomAt(f, x, z)?.y ?? f.y : f.y) + 1.5 : undefined, hide: hide || (!!m.deep && !!f), top: !!m.deep && !f, levels: levels?.length ? levels : undefined, home, cls: road ? 'road' : big ? 'big' : 'place', pr: big ? 9 : road ? 6 : b ? 5 : 4, max: m.indoor || big || far ? 1e9 : Math.max(m.w, m.d) * (m.labels.length > 40 ? 0.75 : 1.6) });
  };
  for (const l of m.labels) {
    let lv, lvs; if (m.indoor) { // 높이 범위가 걸치는 층 모두에 보인다
      lvs = Object.entries(m.extra.ranges).filter(([, [a, b]]) => Math.min(b, l.top ?? 1e4) - Math.max(a, l.bottom ?? -1e4) > Math.min(1, (b - a) * 0.4)).map(([k]) => +k); lv = !lvs.length || lvs.includes(1) ? 1 : lvs[0]; }
    push(ko(l.t), l.x, l.z, lv ?? deck(l), false, lvs, m.labels.length > 40 && FAR.has(l.t.trim()), !!m.hall && l.t.trim() === 'Office Building', deck(l) && !HALL.test(l.t.trim()));
  }
  for (const [t, x, z, lv] of EXTRA_LABELS[m.key] || []) push(t, -x, z, lv ?? (m.indoor ? 1 : undefined), false);
  return out;
}
const inside = (r, x, z) => { let c = false; const X = x * 10, Z = z * 10; for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) { const zi = r[i * 2 + 1], zj = r[j * 2 + 1]; if (zi > Z !== zj > Z && X < ((r[j * 2] - r[i * 2]) * (Z - zi)) / (zj - zi) + r[i * 2]) c = !c; } return c; };
function ground(m, x, z) { const i = Math.min(m.nx, Math.max(0, Math.round((x - m.x0) / m.cell))), j = Math.min(m.nz, Math.max(0, Math.round((z - m.z0) / m.cell))); return m.height[j * (m.nx + 1) + i]; }
