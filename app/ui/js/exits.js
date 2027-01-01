// 탈출구가 지금 나에게 열려 있을지, 자동으로는 어디로 안내할지
export const isScav = (S) => S.raid?.side === 'scav' || (!S.raid && S.settings?.faction === 'scav');
// 갖추고 있으면 열리는 것들: [짧은 이름, 조건, 처음 값]. 화면에서 눌러 고른 것은 settings.have 에 남는다
export const NEED = {
  un: ['UN과 적대 아님', 'UN과 적대 상태면 못 나감', true], gps: ['GPS', 'GPS 내비게이터를 지니고 있어야 함'], flare: ['초록 신호탄', '초록 신호탄(RSP-30)을 하늘로 쏴야 함'], bag: ['배낭 없음', '배낭 없이 들어가야 함'], rebel: ['Red Rebel·Paracord', 'Red Rebel 아이스 바일과 Paracord가 있어야 하고 방탄복은 벗어야 함'],
  end5: ['지구력 5', '지구력이 5레벨은 되어야 함'], end7: ['지구력 7', '지구력이 7레벨은 되어야 함'], str7: ['근력 7', '근력이 7레벨은 되어야 함'], int7: ['지력 7', '지력이 7레벨은 되어야 함'], per15: ['인지능력 15', '인지능력이 15레벨은 되어야 함'], fkey: ['공장 비상구 열쇠', 'Factory emergency exit key가 있어야 함'],
};
export const has = (S, n) => S.settings?.have?.[n] ?? !!NEED[n]?.[2];
const MONEY = { eur: '유로', rub: '루블', usd: '달러' };
// t: 0 열림, 1 닫힐 때 있음, 2 준비물이나 할 일, 3 특별한 물건, 4 이번 판에는 닫힘 / wait: 열릴 때까지 남은 초
export function gate(S, e) {
  if (S.plan?.shut?.includes(e.id)) return { t: 4, how: '닫혀 있어서 건너뜀' }; const r = S.raid, from = r?.from, why = []; let t = e.t ?? 1, wait = 0;
  const on = listed(r, e); if (on < 0) return r.open.sure ? { t: 4, how: '이번 판 목록에 없음' } : { t: 3, how: '목록에서 찾지 못함' }; // 게임이 보여 준 목록이 우리 표보다 정확하다
  if (isScav(S)) return e.coop ? { t: 2, how: 'PMC와 함께 나가야 함' } : { t: 0, how: '' };
  if (t === 4 && on > 0) t = e.coop || /co-?op|협동/i.test(`${e.k} ${e.name}`) ? 3 : 1; if (t === 4) return { t, how: e.how || '이번 판에는 닫혀 있음' }; if (!on && e.solo && r?.group) return { t: 4, how: '혼자 들어간 판에만 열림' };
  if (!on && e.from && from?.length && !e.from.some((s) => from.includes(s))) return { t: 4, how: '이번 판에는 닫혀 있을 곳' };
  const run = r?.t0 ? Math.max(0, Date.now() + (S.skew || 0) - r.t0) / 6e4 : null; // 시작하고 지난 분
  if (e.at) { if (run == null) why.push(`시작하고 ${e.at}분 뒤에 열림`); else if (run < e.at) { wait = (e.at - run) * 60; why.push(`앞으로 ${Math.ceil(e.at - run)}분 뒤에 열림`); } }
  if (e.train) { const [a, b, stay] = e.train, left = run != null && e.dur ? e.dur - run : null; if (left == null) why.push(`레이드가 ${a}분에서 ${b}분 남았을 때 와서 ${stay}분 서 있음`); else if (left < b - stay) return { t: 4, how: '기차가 이미 떠났을 시간' }; else if (left > a) { wait = (left - b) * 60; why.push(`앞으로 ${Math.ceil(left - a)}~${Math.ceil(left - b)}분 뒤에 와서 ${stay}분 서 있음`); } else why.push(left > a - stay ? '기차가 곧 오거나 와 있을 시간' : '기차가 떠나려는 시간. 이미 떠났을 수 있음'); }
  if (e.later) { t = Math.max(t, 1); why.push('시작하고 시간이 지나야 열림'); } if (e.car) why.push(`${e.fee ? `한 사람에 ${e.fee.n.toLocaleString()}${MONEY[e.fee.c] || ''}, ` : '돈을 내는 차. '}네 명까지. 차가 없는 판도 있음`); else if (e.fee) why.push(`한 사람에 ${e.fee.n.toLocaleString()}${MONEY[e.fee.c] || ''}를 내야 함`);
  for (const n of e.need || []) if (!has(S, n)) { t = Math.max(t, 2); why.push(NEED[n][1]); } else if (n === 'un') { t = Math.max(t, 1); why.push(NEED.un[1]); } if (e.how) why.push(e.how); if (e.solo && !r) why.push('혼자 들어간 판에만 열림');
  if (!on && e.from && (!from?.length || from.some((s) => !e.from.includes(s)))) { t = Math.max(t, 1); why.push(e.side ? `${e.side}에서 출발했을 때 열림` : '출발한 곳에 따라 닫혀 있을 수 있음'); } // 어느 쪽에서 출발했는지 아직 모른다
  return { t, how: why.join('. '), wait };
}
// 게임의 탈출구 목록에 1: 있음, -1: 없음, 0: 아직 못 읽었거나 목록에 안 나오는 비밀 탈출구
export const listed = (r, e) => (!r?.open ? 0 : r.open.ids.includes(e.id) ? 1 : /secret/i.test(e.k || '') ? 0 : -1);
export const exitNames = (S, D, map) => [...new Set((D.maps[map]?.ex || []).filter((e) => S.raid?.open?.ids.includes(e.id)).map((e) => e.name.replace(/\s*\(.*?\)/, '')))];
const COST = [0, 220, 2500, 1e5, 1e7], PACE = 3.9; // 덜 확실한 곳과 아직 안 열린 곳은 그만큼 먼 곳으로 친다
// keep: 지금 안내하던 곳. 비슷하게 가까우면 바꾸지 않는다
export const pickExit = (S, L, far, keep) => L.reduce((a, e) => { const g = gate(S, e), d = far(e) * (e.id === keep ? 0.85 : 1), c = d + COST[g.t] + Math.max(0, (g.wait || 0) * PACE - d); return !a || c < a[0] ? [c, e] : a; }, null)?.[1] || null;
