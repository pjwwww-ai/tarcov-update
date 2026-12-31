// 탈출구가 지금 나에게 열려 있을지, 자동으로는 어디로 안내할지
export const isScav = (S) => S.raid?.side === 'scav' || (!S.raid && S.settings?.faction === 'scav');
// t: 0 열림, 1 닫힐 때 있음, 2 준비물이나 할 일, 3 특별한 물건, 4 이번 판에는 닫힘
export function gate(S, e) {
  if (S.plan?.shut?.includes(e.id)) return { t: 4, how: '닫혀 있어서 건너뜀' }; const from = S.raid?.from;
  if (isScav(S)) return e.coop ? { t: 2, how: 'PMC와 함께 나가야 함' } : { t: 0, how: '' };
  if (e.from && from?.length && !e.from.some((s) => from.includes(s))) return { t: 4, how: '이번 판에는 닫혀 있을 곳' };
  const maybe = e.from && (!from?.length || from.some((s) => !e.from.includes(s))); // 어느 쪽에서 출발했는지 아직 모른다
  return { t: Math.max(e.t ?? 1, maybe ? 1 : 0), how: [e.how, maybe ? (e.side ? `${e.side}에서 출발했을 때 열림` : '출발한 곳에 따라 닫혀 있을 수 있음') : null].filter(Boolean).join('. ') };
}
const COST = [0, 220, 2500, 1e5, 1e7]; // 덜 확실한 곳은 그만큼 먼 곳으로 친다
export const pickExit = (S, L, far) => L.reduce((a, e) => { const c = far(e) + COST[gate(S, e).t]; return !a || c < a[0] ? [c, e] : a; }, null)?.[1] || null;
