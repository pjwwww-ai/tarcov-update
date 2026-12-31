'use strict';
// 퀘스트 한 벌 만들기. 무엇을 몇 개 하는지, 무엇을 주는지, 앞뒤 순서는 위키를 따르고, 지도 위의 자리와 한국어 할 일 글은 tarkov.dev 것을 쓴다.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto'); const { MAPS, mapName } = require('./maps');
const norm = (s) => String(s || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ''), sum = (s) => crypto.createHash('sha1').update(String(s || '')).digest('hex').slice(0, 8), han = (s) => /[가-힣]/.test(s || ''), uniq = (a) => [...new Set(a)];
// 조사 붙이기: 받침이 있으면 앞의 것, 없으면 뒤의 것. ‘으로/로’는 ㄹ 받침도 뒤의 것
const josa = (w, a, b) => { const s = String(w).replace(/[)\]"'’” ]+$/, ''), c = s.slice(-1).charCodeAt(0) - 0xac00, k = c >= 0 && c < 11172 ? c % 28 : /(?:[178lr]|le)$/i.test(s) ? 8 : /(?:[360mnbp]|ck|ng|[mn]e)$/i.test(s) ? 1 : 0; return w + (k && !(k === 8 && b === '로') ? a : b); };
// 물건 이름 뒤에 한 번 더 적힌 영어는 뗀다: 말 조각상 (Horse figurine)
const short = (s) => { const m = /^(.*\S)\s*\([^()가-힣]*[A-Za-z]{3}[^()가-힣]*\)$/.exec(s); return m && han(m[1]) ? m[1] : s; };
const comma = (n) => Number(n).toLocaleString('en-US');

const TR = { Prapor: '프라퍼', Therapist: '테라피스트', Fence: '펜스', Skier: '스키어', Peacekeeper: '피스키퍼', Mechanic: '메카닉', Ragman: '래그맨', Jaeger: '예거', Ref: '레프', Lightkeeper: '등대지기', 'BTR Driver': 'BTR 운전사' };
const WHO = { '54cb50c76803fa8b248b4571': 'Prapor', '54cb57776803fa99248b456e': 'Therapist', '579dc571d53a0658a154fbec': 'Fence', '58330581ace78e27b8b10cee': 'Skier', '5935c25fb3acc3127c3d8cd9': 'Peacekeeper', '5a7c2eca46aef81a7ca2145d': 'Mechanic', '5ac3b934156ae10c4430e83c': 'Ragman', '5c0647fdd443bc2504c2d371': 'Jaeger', '638f541a29ffd1183d187f57': 'Lightkeeper', '6617beeaa9cfa777ca915b7c': 'Ref', '656f0f98d80a697f855d34b1': 'BTR Driver' };
const PLACE = Object.fromEntries(MAPS.map(([k]) => [norm(k), k])), place = (s) => PLACE[norm(s)] || PLACE[norm('the ' + s)] || null;
const FOE = { 'pmc operatives': 'PMC', pmcs: 'PMC', scavs: '스캐브', 'sniper scavs': '저격수 스캐브', raiders: '레이더', rogues: '로그', cultists: '광신도', boss: '아무 보스', bosses: '아무 보스', targets: '아무나', target: '아무나', reshala: '르샬라', killa: '킬라', tagilla: '타길라', shturman: '슈트르만', glukhar: '글루하', sanitar: '세니타', kaban: '카반', kollontay: '콜론타이', zryachiy: '즈리야치', partisan: '파르티잔', knight: '나이트' };
const SKILL = { troubleshooting: '문제 해결', aimdrills: '조준 훈련', stressresistance: '스트레스 저항력', attention: '주의력', charisma: '카리스마', magdrills: '탄창 훈련', surgery: '수술', intellect: '지력', weaponmaintenance: '무기 유지보수', submachineguns: '기관단총', health: '체력', hideoutmanagement: '은신처 관리', crafting: '제작', search: '검색', immunity: '면역력', shotguns: '산탄총', perception: '인지능력', boltactionrifles: '볼트액션 소총', sniping: '저격', covertmovement: '은밀한 움직임', dmrs: '지정사수소총', heavymachineguns: '중기관총', lightmachineguns: '경기관총', pistols: '권총', revolvers: '리볼버', grenadelaunchers: '유탄 발사기', throwables: '투척무기', underbarrellaunchers: '총열 하부 발사기', vitality: '활력', endurance: '지구력', strength: '근력', metabolism: '신진대사', melee: '근접무기', lightvests: '경장갑', heavyvests: '중장갑', assaultrifles: '돌격소총', memory: '기억력' };
const ROOM = { workbench: '작업대', lavatory: '화장실', medstation: '의료 시설', intelligencecenter: '정보 수집 시설', nutritionunit: '영양 시설', boozegenerator: '양조 시설', bitcoinfarm: '비트코인 농장', watercollector: '집수 시설', scavcase: '스캐브 케이스', gym: '체력 단련실', shootingrange: '사격장', library: '도서관' };
const COIN = { rub: '루블', usd: '달러', eur: '유로', gp: 'GP 코인' };
const USE = [[/^needs to be worn/i, '입고 있어야 함'], [/^used by the player/i, '처치할 때 씀'], [/installed on/i, '총에 달아야 함'], [/modified and handed/i, '개조해서 건네기'], [/^pickup.*handover/i, '찾아서 건네기'], [/^pickup.*placement/i, '찾아서 놓기'], [/^(item to stash|stashed)/i, '숨길 것'], [/^handover/i, '건넬 것'], [/^optional/i, '있으면 좋음'], [/^required/i, '가져갈 것']];
const STYLE = { floor: '바닥', wall: '벽', ceiling: '천장', 'shooting range target': '사격 표적' }, LOOK = { parquet: '쪽마루', dirty: '낡은', bricks: '벽돌', 'white ceiling': '흰', bottle: '병', 'red paint': '빨간 칠', laminate: '장판', 'english herringbone': '헤링본 무늬', duck: '오리', hog: '멧돼지', colored: '색칠한', bear: '곰' };
const GIFT = [
  [/^Unlocks (.+?) Hideout (floor|wall|ceiling|shooting range target) style$/i, (m) => `은신처 ${STYLE[m[2].toLowerCase()]} 꾸미기: ${LOOK[m[1].toLowerCase()] || m[1]}`], [/^Unlocks (\w+) as trader$/i, (m) => `${TR[m[1]] || m[1]}와 거래 시작`], [/^Unlocks (.+) in the location selection$/i, (m) => `${josa(place(m[1]) ? mapName(place(m[1])) : m[1], '을', '를')} 고를 수 있게 됨`],
  [/Lightkeeper service "Zryachiy support"/i, () => '등대지기 도움: 즈리야치의 엄호'], [/Lightkeeper service "Rogue support"/i, () => '등대지기 도움: 로그의 엄호'], [/Lightkeeper service "(.+)"/i, (m, C) => `등대지기 도움: ${C.item(m[1])}`], [/^\+(\d+) pocket slots$/i, (m) => `주머니 ${m[1]}칸 늘어남`], [/^\+(\d+) weekly operational task with skill reward.*?(\d+)?\+?\)?$/i, (m) => `스킬을 주는 주간 임무 ${m[1]}개 늘어남${m[2] ? ` (${m[2]}레벨부터)` : ''}`],
  [/^\+(\d+) daily operational task with (.+) reward$/i, (m, C) => `${josa(C.item(m[2]), '을', '를')} 주는 일일 임무 ${m[1]}개 늘어남`], [/Arena item transfer service/i, () => '아레나와 물건을 주고받는 서비스 (본캐릭터)'], [/^\?,\?\?\? Dollars$/i, () => '달러 (위키에 아직 액수가 없음)'], [/^([\d,]+) Dollars \(\?\?\? with Unheard\)$/i, (m) => `${m[1]} 달러`],
];
const MORE = [[/^clothing$/i, () => '옷'], [/^\(variant (.+)\)$/i, (m) => `${m[1]}형`], [/^\(Black\)$/i, () => '검은색'], [/^\(FDE\)$/i, () => '모래색'], [/only obtainable in the PvE/i, () => 'PvE에서만, 언허드 에디션은 빼고'], [/Edge of Darkness/i, () => 'EoD 에디션을 산 사람만'], [/^\((\d+)× in the PvE mode\)$/i, (m) => `PvE에서는 ${m[1]}개`]];
// 위키 사진 설명에 자주 나오는 말
const CAP = [
  [/^(?:room |building |house |warehouse |approximate )?locations? (?:is |are )?marked on (?:the )?map\.?$/i, () => '지도에 표시한 자리'], [/^(?:room|building|warehouse|garage|stores?|area) (?:is |are )?marked on (?:the )?map\.?$/i, () => '지도에 표시한 자리'], [/^(?:stash(?:ing)?|placement|planting) (?:locations?|spots?) marked on (?:the )?map\.?$/i, () => '놓을 자리를 지도에 표시'], [/^(?:kill|flare|elimination) area marked on (?:the )?map\.?$/i, () => '정해진 구역을 지도에 표시'],
  [/^(.+?)(?: locations?)?(?: is| are)? marked on (?:the )?map\.?$/i, (m) => `지도에 표시: ${m[1]}`], [/^(?:the )?doors? to the room\.?$/i, () => '방 문'], [/^(?:the )?(?:stash(?:ing)?|placement|planting) (?:location|spot|place)\.?$/i, () => '놓을 자리'], [/^the extraction\.?$/i, () => '탈출구'], [/^the transit\.?$/i, () => '맵을 옮겨 가는 곳'], [/^the (?:wanted )?(building|house|office|store|garage|train|convoy|equipment|vehicle|room|apartment|warehouse|bunker|laboratory|playground)\.?$/i, (m) => ({ building: '그 건물', house: '그 집', office: '그 사무실', store: '그 가게', garage: '그 차고', train: '기차', convoy: '호송대', equipment: '장비', vehicle: '그 차', room: '그 방', apartment: '그 아파트', warehouse: '그 창고', bunker: '그 벙커', laboratory: '실험실', playground: '놀이터' })[m[1].toLowerCase()]],
  [/^spawn (?:location )?#?(\d+)\.?$/i, (m) => `나오는 자리 ${m[1]}`], [/^spawn (?:location )?#?(\d+): (.+)$/i, (m) => `나오는 자리 ${m[1]}: ${m[2]}`], [/^way to (?:the )?(.+)$/i, (m) => `가는 길: ${m[1]}`], [/^doors? to (?:the )?(.+)$/i, (m) => `들어가는 문: ${m[1]}`], [/^(?:the )?entrance to (?:the )?(.+)$/i, (m) => `입구: ${m[1]}`], [/^(north|south|east|west)ern entrance\.?$/i, (m) => `${{ north: '북', south: '남', east: '동', west: '서' }[m[1].toLowerCase()]}쪽 입구`],
];
const first = (T, s, C) => { for (const [r, f] of T) { const m = r.exec(s || ''); if (m) return typeof f === 'function' ? f(m, C) : f; } return null; };

// ── 할 일 짝짓기 ────────────────────────────────────
const SKIP = new Set(['the', 'a', 'an', 'in', 'of', 'to', 'and', 'or', 'on', 'at', 'raid', 'found', 'item', 'with', 'any', 'status', 'operative', 'operatives']);
const words = (s) => String(s || '').toLowerCase().replace(/['’]s?\b/g, '').replace(/locate and (neutralize|eliminate)/g, 'eliminate').split(/[^a-z0-9]+/).filter((w) => w && !SKIP.has(w) && !/^\d+$/.test(w)).map((w) => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/(s|x|ch|sh)es$/, '$1').replace(/s$/, '') : w));
const numbers = (s) => [...String(s || '').replace(/\bpart \d+/gi, '').matchAll(/(?<![\w.\-–×])(\d[\d,]*)(?![\w.\-–×%:]|\.\d)/g)].map((m) => Number(m[1].replace(/,/g, '')));
function dice(a, b) { if (!a.length && !b.length) return 1; const B = [...b]; let n = 0; for (const w of a) { const i = B.indexOf(w); if (i >= 0) { B.splice(i, 1); n++; } } return (2 * n) / (a.length + b.length); }
// 위키의 줄마다 tarkov.dev 의 몇째 것과 같은지. 순서대로 맞춘 것과 글이 닮은 것끼리 맞춘 것 중 나은 쪽. named: 위키 줄에 나온 물건의 한국어 이름
function pair(W, D, named = () => []) {
  const w = W.map((o) => [words(o.t), numbers(o.t), named(o)]), d = D.map((o) => [words(o.en || o.text), o.n || 1, numbers(o.en), o.text || '']);
  const like = (i, j) => { const [a, N, K] = w[i], [b, n, M, t] = d[j], x = N.filter((v) => !M.includes(v)); return dice(a, b) + (x.length ? (x.includes(n) ? 0.2 : -0.1) : n > 1 ? -0.05 : 0.05) + (K.some((k) => t.includes(k)) ? 0.3 : K.length && /\[[^\]]+\] 건네주기$/.test(t) ? -0.15 : 0); };
  const S = w.map((_, i) => d.map((_, j) => like(i, j))), row = w.map(() => -1), used = new Set(), L = []; S.forEach((r, i) => r.forEach((s, j) => L.push([s + 0.08 * (1 - Math.abs(i / Math.max(1, w.length) - j / Math.max(1, d.length))), i, j])));
  L.sort((a, b) => b[0] - a[0]); for (const [s, i, j] of L) if (s > 0.4 && row[i] < 0 && !used.has(j)) { row[i] = j; used.add(j); }
  if (w.length === d.length) { const g = row.reduce((t, j, i) => t + (j < 0 ? 0 : S[i][j]), 0), o = w.reduce((t, _, i) => t + S[i][i], 0); if (o >= g - 0.02) return w.map((_, i) => [i, S[i][i]]); // 순서가 같다
    const f = d.map((_, j) => j).filter((j) => !used.has(j)); if (f.length === 1) row[row.indexOf(-1)] = f[0]; }
  return row.map((j, i) => [j, j < 0 ? 0 : S[i][j]]);
}

// ── 위키 글을 한국어로 ──────────────────────────────
const RAID = ' (한 판에)'; const goodsOf = (o) => (o.a || []).filter((x) => !TR[x] && !place(x) && !/^(scavs?|roubles|dollars|euros)$/i.test(x));
// 흔한 모양(찾기, 건네기, 처치, 탈출, 맵 이동)만 바꾼다. 모르는 모양이면 null
function say(o, C, by) {
  const t = String(o.t || '').trim(), one = /\(in one raid\)/i.test(t) ? RAID : '', s = t.replace(/\s*\(in one raid\)/i, ''), fir = /found in raid| in raid\b/i.test(s) ? '레이드에서 구한 ' : ''; let m;
  if (C.line[t]) return C.line[t]; if (C.line[s]) return C.line[s] + one; const G = goodsOf(o), tail = /(?:in raid)?: (.+)$/i.exec(s); if (!G.length && tail) G.push(tail[1]); const who = (o.a || []).find((x) => TR[x] && x !== by), I = uniq(G.map((x) => C.item(x))).join(/ or /.test(s) ? ' 또는 ' : ', ');
  if (I && /^hand ?over\b/i.test(s)) return `${who ? `${TR[who]}에게 ` : ''}${fir}[${I}] 건네주기`; if (I && /^(find|obtain)\b/i.test(s)) return `${fir ? '레이드에서 ' : ''}[${I}] 획득하기`;
  if ((m = /^survive and extract from (.+?)(?: with the .survived. exit status)?$/i.exec(s)) && place(m[1])) return `${mapName(place(m[1]))}에서 살아서 탈출하기${one}`; if ((m = /^use the transit from (.+) to (.+)$/i.exec(s)) && place(m[1]) && place(m[2])) return `${mapName(place(m[1]))}에서 ${josa(mapName(place(m[2])), '으로', '로')} 맵 이동하기${one}`;
  if ((m = /^(?:eliminate|locate and (?:neutralize|eliminate)) (?:any )?(?:\d+ )?(.+?)(?: (?:on|in) (.+))?$/i.exec(s)) && FOE[m[1].toLowerCase()] && (!m[2] || place(m[2]))) return `${m[2] ? `${mapName(place(m[2]))}에서 ` : ''}${FOE[m[1].toLowerCase()]} 처치하기${one}`; return null;
}
const COUNT = /^(findItem|giveItem|shoot|skill|sellItem|useItem|plantItem|)$/; // 몇 개인지 세는 할 일
const DULL = /^(아이템|물품|물건|장비) 건네주기$|^hand over the (?:found )?items?$/i;
function goals(w, q, C, extra) {
  const D = q.obj, W = w.obj, name = (o) => goodsOf(o).map((x) => C.item(x)).filter(han), R = pair(W, D, name), out = []; let bag = [];
  W.forEach((o, i) => {
    const [j, s] = R[i], d = j < 0 ? null : D[j], G = goodsOf(o), N = !d || COUNT.test(d.type) ? numbers(o.t).filter((v) => !numbers(d?.en).includes(v)) : [], give = /^hand ?over/i.test(o.t); if (!d && !extra) return; if (/^(find|obtain|locate and obtain)/i.test(o.t) && G.length) bag = G;
    let text = d && han(d.text) && !DULL.test(d.text) ? d.text : C.line[d?.en] || say(o, C, q.trader) || (d && say({ t: d.en }, C, q.trader)) || null; if (!text && give && !G.length && bag.length) text = `[${uniq(bag.map((x) => C.item(x))).join(', ')}] 건네주기`; if (give) bag = [];
    const other = d && s < 0.75 && N.length && !N.includes(d.n || 1) && C.line[o.t]; if (other) text = other; const n = N.length ? (d && N.includes(d.n || 1) ? d.n : N[0]) : d?.n; // 몇 개인지는 위키를 따른다
    out.push({ ...(d || { id: 'w:' + sum(q.en + o.t), type: '', maps: uniq((o.a || []).map(place).filter(Boolean)), at: [] }), text: text || (d && han(d.text) ? d.text : o.t), n: n > 1 ? n : undefined, opt: o.opt || d?.opt, ...(d && d.type !== 'skill' && n && n !== (d.n || 1) && N.length ? { dn: d.n || 1 } : {}) });
  });
  const rest = plain({ ...q, obj: D.filter((_, j) => !R.some((r) => r[0] === j)) }, C); rest.forEach((d, i) => { if (d.at.length || !rest.slice(0, i).some((x) => x.text === d.text)) out.push({ ...d, dev: true }); }); return out; // 위키에는 없는 줄
}
const plain = (q, C) => { let bag = null; return q.obj.map((d) => { if (/^find/i.test(d.en)) bag = /: (.+)$/.exec(d.en)?.[1] || null; let t = han(d.text) && !DULL.test(d.text) ? d.text : say({ t: d.en || d.text }, C, q.trader); if (!t && bag && DULL.test(d.text)) t = `[${C.item(bag)}] 건네주기`; return { ...d, text: t || d.text }; }); };

// 받는 것: 종류(k), 글(t), 덧붙임(s), 한쪽 편만 받는 것(o)
function gifts(R, C) {
  return (R || []).map((r) => {
    const x = first(MORE, r.more, C) || (r.more ? r.more.replace(/^\(|\)$/g, '') : undefined), o = r.only ? { o: r.only } : {}, it = () => { const t = C.item(r.name); return { t, ...(t !== r.name ? { e: r.name } : {}) }; };
    switch (r.k) {
      case 'exp': return { k: 'exp', t: `경험치 ${comma(r.n)}`, ...o }; case 'rep': return { k: 'rep', t: `${TR[r.who] || r.who} 우호도 ${r.n > 0 ? '+' : ''}${r.n}`, ...o }; case 'skill': return { k: 'skill', t: `${SKILL[norm(r.name)] || r.name} 스킬 +${r.n}레벨`, ...o };
      case 'money': return { k: 'money', t: `${comma(r.n)} ${COIN[r.c]}`, ...(r.intel ? { s: `정보 수집 시설 ${Object.entries(r.intel).map(([l, n]) => `${l}단계 ${comma(n)}`).join(', ')}` } : {}), ...o }; case 'item': return { k: 'item', ...it(), n: r.n > 1 ? r.n : undefined, s: x, ...o };
      case 'buy': return { k: 'buy', ...it(), s: [`${TR[r.who] || r.who} ${r.ll}레벨에서 살 수 있음`, x].filter(Boolean).join(' · '), ...o }; case 'barter': return { k: 'buy', ...it(), s: [`${TR[r.who] || r.who} ${r.ll}레벨에서 물물교환`, x].filter(Boolean).join(' · '), ...o };
      case 'craft': return { k: 'craft', ...it(), s: [`${ROOM[norm(r.at)] || r.at} ${r.ll}단계에서 제작`, x].filter(Boolean).join(' · '), ...o }; case 'medal': return { k: 'medal', t: `업적 ‘${r.name}’`, ...o }; default: return { k: 'text', t: first(GIFT, r.t, C) || r.t, ...o };
    }
  });
}
// 받는 조건
function needs(w, C, pve) {
  const L = [], Q = []; const lv = (pve && w.pmce) || w.pmc || +(w.req || []).map((x) => /must be level (\d+)/i.exec(x)?.[1]).find(Boolean); if (lv) L.push(`${lv}레벨 이상`); if (w.ll > 1 || w.llq) L.push([w.ll > 1 ? `${TR[w.by] || w.by} 우호도 ${w.ll}레벨` : null, w.llq ? `${w.ll > 1 ? '' : (TR[w.by] || w.by) + ' '}${w.ll || 1}레벨 퀘스트 ${w.llq}개 끝내기` : null].filter(Boolean).join(', '));
  for (const x of w.req || []) { let m; if (/must be level|^complete the quests:?$/i.test(x)) continue; if ((m = /only obtainable by (BEAR|USEC)/i.exec(x))) L.push(`${m[1].toUpperCase()}만 받을 수 있음`); else if (/Edge of Darkness/i.test(x)) L.push('EoD 에디션을 산 사람만 받을 수 있음'); else if ((m = /^scav karma of (at least )?([+-]?\d+)/i.exec(x))) L.push(`펜스 우호도 ${m[2]} ${m[2][0] === '-' ? '이하' : '이상'}`);
    else if ((m = /^reach loyalty level (\d) with (.+?)(?: to obtain this quest)?\.?$/i.exec(x))) L.push(`${m[2].split(/,\s*|\s+and\s+/).map((t) => TR[t] || t).join(', ')} 우호도 ${m[1]}레벨`); else if (C.quest(x) !== x) Q.push(C.quest(x)); else L.push(C.line[x] || x); }
  if (Q.length) L.push(`먼저 끝낼 것: ${Q.join(', ')}`); return uniq(L);
}
const bring = (w, C) => (w.item || []).map((i) => { const t = C.item(i.name); return { t, ...(t !== i.name ? { e: i.name } : {}), n: i.n > 1 ? i.n : undefined, s: first(USE, i.use) || undefined, give: /handover|handed/i.test(i.use || '') || undefined, fir: i.fir }; });

// ── 모으기 ─────────────────────────────────────────
class Book {
  constructor({ data, wiki, dir }) { Object.assign(this, { data, wiki, dir, mem: {} }); }
  // 이름표와 설명은 프로그램에 함께 들어 있다(mapbuild/quests.mjs 가 만든다)
  words() {
    if (this.C) return this.C; const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8')); } catch { return {}; } }, N = read('names.json'), H = read('howto.json'), items = new Map(Object.entries(N.item || {}).map(([k, v]) => [norm(k), short(v)])), title = { ...N.quest, ...H.title };
    return (this.C = { item: (n) => items.get(norm(n)) || items.get(norm(String(n).replace(/s$/, ''))) || n, quest: (n) => title[n] || n, known: (n) => n in (N.quest || {}), line: H.line || {}, how: H.how || {} });
  }
  // tarkov.dev 의 퀘스트마다 맞는 위키 쪽. 같은 주소를 함께 쓰는 것(프레스티지 등)은 할 일이 가장 닮은 쪽으로
  page(q) {
    const t = q.page || q.en; let p = t && this.wiki.find(t); const m = /^(.*\(Prestige )\d+\)$/.exec(p?.title || ''); if (!m) return p; let best = -1;
    for (let i = 1; i <= 12; i++) { const x = this.wiki.find(`${m[1]}${i})`); if (!x) continue; const s = fit(x, q); if (s > best + 0.01) { best = s; p = x; } } return p;
  }
  list(mode) {
    const d = this.data.load(mode), w = this.wiki.load(), key = `${d.at}/${w.at}`; if (this.mem[mode]?.key === key) return this.mem[mode].list; const C = this.words(), pve = mode === 'pve', season = /season/.test(mode); const Q = [], by = new Map(), seen = new Map();
    for (const x of d.quests) { const p = this.page(x), q = { ...x, trader: TR[p?.by] ? p.by : WHO[x.trader] || x.trader }, r = { q, p }; Q.push(r); if (p) { if (!seen.has(p.title)) seen.set(p.title, []); seen.get(p.title).push(r); } }
    // 위키 목록에만 있는 퀘스트(이 모드에 없는 줄 아는 것은 빼고)
    for (const t of w.list || []) { const p = this.wiki.find(t); if (!p || p.gone || seen.has(p.title) || C.known(t) || C.known(p.title)) continue; const r = { p, only: true, q: { id: 'w:' + p.title, name: C.quest(p.title), trader: p.by || '', lvl: 0, page: p.title, en: p.title, wiki: `https://escapefromtarkov.fandom.com/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`, req: [], maps: [], keys: [], obj: [] } }; Q.push(r); seen.set(p.title, [r]); }
    for (const [t, L] of seen) { if (L.length > 1) { const same = (a, b) => (a.q.fac || '') === (b.q.fac || ''); for (const r of L) { const s = fit(r.p, r.q), o = L.find((x) => x !== r && same(x, r) && (fit(x.p, x.q) > s + 0.2)); if (o) r.old = true; else { const k = L.find((x) => x !== r && same(x, r) && !x.old && L.indexOf(x) < L.indexOf(r) && Math.abs(fit(x.p, x.q) - s) < 0.05); if (k) r.dup = k.q.id; } } } by.set(t, L); }
    for (const L of seen.values()) for (const n of [L[0].q.en, L[0].q.page]) if (n && !by.has(n)) by.set(n, L); for (const r of Q) if (!r.p && r.q.en && !by.has(r.q.en)) by.set(r.q.en, [r]);
    const at = new Map((w.list || []).map((t, i) => [t, i])), kin = (N, me, r) => uniq(N || []).filter((n) => n !== me).map((n) => { const p = this.wiki.find(n), L = by.get(n) || by.get(p?.title), x = L && (L.find((y) => !y.old && (!y.q.fac || !r.q.fac || y.q.fac === r.q.fac)) || L[0]); return x ? { id: x.q.id, t: named(x, C) } : { t: C.quest(n) }; });
    const list = Q.map((r) => {
      const { q, p } = r, { en: _, ...o } = q; const base = { ...o, en: (p?.title || q.en || '').replace(/ \(quest\)$/i, '') || undefined, name: named(r, C), obj: undefined, req: undefined, page: undefined }; const lean = (L) => L.map(({ en: _e, ...x }) => x);
      if (!p) return { ...base, obj: lean(plain(q, C)), prev: q.req.map((id) => { const x = Q.find((y) => y.q.id === id); return x && { id, t: named(x, C) }; }).filter(Boolean) };
      const h = C.how[p.title], ob = p.gone || r.old || !p.obj.length ? plain(q, C) : goals(p, q, C, !q.fac), note = season ? (p.season || []).map((x) => C.line[x] || x) : [];
      return { ...base, kappa: p.kappa, maps: uniq([...q.maps, ...(p.loc || []).map(place).filter(Boolean)]), obj: lean(ob), no: at.get(p.title), gone: p.gone || r.old || undefined, dup: r.dup, only: r.only, how: h?.[0], late: h && p.how && sum(p.how) !== h[1] ? true : undefined, src: p.how || p.pics?.length ? true : undefined, pics: p.pics?.length || undefined, rew: gifts(p.rew, C).filter((x) => !x.o || !q.fac || x.o === q.fac), item: bring(p, C), need: needs(p, C, pve), note: note.length ? note : undefined, prev: kin(p.prev, p.title, r), or: p.or, next: kin(p.next, p.title, r), alt: kin(p.alt, p.title, r) };
    }); this.mem[mode] = { key, list }; return list;
  }
  // 위키 원문과 사진 목록은 열어 본 퀘스트 것만 보낸다
  one(mode, id) { const q = this.list(mode).find((x) => x.id === id), t = q && (this.data.load(mode).quests.find((x) => x.id === id) || { en: q.en, page: q.en, obj: [] }), p = t && this.page(t); return p ? { title: p.title, how: p.how || '', pics: (p.pics || []).map((x) => { const c = first(CAP, x.c); return { f: x.f, c: c || x.c, ...(c && !c.includes(': ') ? {} : { e: c ? x.c : undefined }) }; }), ed: p.ed } : null; }
  titles(mode) { return uniq(this.data.load(mode).quests.map((q) => q.page || q.en).filter(Boolean)); }
}
const named = (r, C) => name(r, C).replace(/ \(quest\)$/i, ''); function name(r, C) { const n = /\(Prestige (\d+)\)$/.exec(r.p?.title || ''), t = han(r.q.name) ? r.q.name : C.quest(r.p?.title || r.q.en) || r.q.name; return n && !/\d/.test(t) ? `${t} (프레스티지 ${n[1]})` : n ? t.replace(/\(Prestige (\d+)\)/, '(프레스티지 $1)') : t; }
// 위키 쪽과 할 일이 얼마나 닮았는지 (0~1)
function fit(p, q) { const W = p.obj || [], D = q.obj || []; if (!W.length || !D.length) return 0; return pair(W, D).reduce((t, r) => t + Math.max(0, r[1]), 0) / Math.max(W.length, D.length); }
module.exports = { Book, norm, sum, josa, short, words, numbers, dice, pair, say, gifts, needs, goals, fit, TR, place };
