// 퀘스트에 함께 넣어 둘 것 만들기: node mapbuild/quests.mjs <tarkov.dev 자료 폴더> <위키 쪽 pages.json> <위키 목록 quests.txt>
//   app/data/names.json    물건과 퀘스트의 영어 이름 → 한국어 이름 (게임에 나오는 이름)
//   app/data/howto.json    howto.txt 와 lines.txt 에 손으로 쓴 한국어. 위키 글이 그 뒤로 바뀌었는지 알 수 있게 글의 지문을 함께 적는다
//   app/data/wiki.json.gz  인터넷이 안 될 때 쓸 보상, 순서, 필요한 물건. 위키의 설명 글은 넣지 않는다 (프로그램이 위키에서 받는다)
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
const need = createRequire(import.meta.url), root = path.resolve(import.meta.dirname, '..'), { parse, listing } = need('../app/main/wiki.js'), { norm, sum, josa, short } = need('../app/main/quests.js');
const [td, pages, list] = process.argv.slice(2), out = path.join(root, 'app/data'), J = (f) => { const j = JSON.parse(fs.readFileSync(path.join(td, f), 'utf8')); return j.data || j; }, has = (f) => fs.existsSync(path.join(td, f)); fs.mkdirSync(out, { recursive: true });

// tarkov.dev 자료에 이름이 없는 것
const MORE = {
  Arena: '아레나', 'Ref dirt': '레프의 약점', '7.62x51mm NATO': '7.62x51mm NATO 탄', 'Weapon crate (Rare)': '무기 상자 (희귀)', 'Supply crate (Rare)': '보급 상자 (희귀)', 'Valuables crate (Rare)': '귀중품 상자 (희귀)', Weapons: '무기', Loot: '전리품', 'AK-50 dust cover (quest item)': 'AK-50 먼지덮개 (퀘스트 물건)',
  'Any PMC figurine': '아무 PMC 피규어', 'Any Scav figurine': '아무 스캐브 피규어', 'Any Boss figurine': '아무 보스 피규어', 'Any boss figurine': '아무 보스 피규어', 'Any Trader figurine': '아무 상인 피규어', 'Any trader figurine': '아무 상인 피규어', Earpieces: '헤드셋', 'Sealed letter (The Hermit)': '봉인된 편지', M4A1: 'M4A1 소총', 'PM pistol': 'PM 권총', 'AK-74': 'AK-74 소총', 'Secure Flash drive (Your car Needs a Service)': '보안 USB', 'AR-15 Magpul ACS Carbine stock': 'AR-15 Magpul ACS 카빈 개머리판', 'AI Tactical Sound Moderator .338 LM sound suppressor': 'AI .338 LM 소음기',
};
// 위키에만 있어서 한국어 제목이 없는 퀘스트
const TITLE = { 'Make Amends - Buyout': 'Make Amends - Buyout', 'Honest Review': '솔직한 후기', "I'm Something of a BTR Myself": '나도 BTR이나 마찬가지', 'Pay the Fare!': '뱃삯을 내라!' };

const item = {}, quest = {}; const put = (O, e, k) => { if (e && k && e !== k && /[가-힣]/.test(k) && !O[e]) O[e] = k; };
for (const [a, b] of [['pvp-season_items_en.json', 'pvp-season_items_ko.json'], ['pvp-season_tasks_en.json', 'pvp-season_tasks_ko.json']]) { const E = J(a), K = J(b); for (const k in E) if (/ Name$/.test(k)) put(item, E[k], K[k]); }
// 한국어 게임에도 영어로 나오는 물건: 영어 이름 뒤에 뜻을 단다. 탄약 팩은 모양이 같아서 저절로
const read = (f) => fs.readFileSync(path.join(root, 'mapbuild', f), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => { const i = l.indexOf(' = '); return [l.slice(0, i), l.slice(i + 3).trim()]; }); for (const [e, k] of read('names.txt')) { if (item[e]) console.log('이미 한국어가 있음', e, item[e]); else item[e] = `${e} (${k})`; }
{ const E = J('pvp-season_items_en.json'); for (const k in E) { const m = / Name$/.test(k) && /^(.+) ammo pack \((\d+) pcs\)$/.exec(E[k]); if (m && !item[E[k]]) item[E[k]] = `${m[1]} 탄약 팩 (${m[2]}발)`; } }
const T = {}; for (const m of ['pvp-season', 'regular']) { const E = has(`${m}_tasks_en.json`) ? J(`${m}_tasks_en.json`) : J('pvp-season_tasks_en.json'), K = J(`${m}_tasks_ko.json`), R = J(`${m}_tasks.json`).tasks; for (const q of Object.values(R)) { const t = decodeURIComponent(q.wikiLink.split('/wiki/')[1]).replace(/_/g, ' '), k = K[q.name], e = E[q.name] || t; if (!(t in T) || (/[가-힣]/.test(k) && !/[가-힣]/.test(T[t]))) T[t] = k || e; } } // 위키 쪽 이름으로
for (const t in T) quest[t] = /[가-힣]/.test(T[t]) ? T[t] : t; Object.assign(item, Object.fromEntries(Object.entries(MORE).filter(([k]) => !item[k])));
const I = new Map(Object.entries(item).map(([k, v]) => [norm(k), short(v)])), Q = new Map(Object.entries({ ...quest, ...TITLE }).map(([k, v]) => [norm(k), v]));

// 위키 쪽 읽기
const P = JSON.parse(fs.readFileSync(pages, 'utf8')), W = { v: 1, at: 0, list: listing(fs.readFileSync(list, 'utf8')), pages: {}, to: {}, none: [] }, sums = {}; for (const [t, p] of Object.entries(P)) { if (t === '_map') { Object.assign(W.to, p); continue; } if (!p) { W.none.push(t); continue; } const { how, ...o } = parse(p.t); if (o.arena) { W.none.push(t); continue; } if (!o.by && !o.obj.length) { W.to[t] = `${t} (quest)`; continue; } sums[t] = sum(how); W.pages[t] = Object.fromEntries(Object.entries({ ed: (p.at || p.d || '').slice(0, 10), ...o }).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))); }

// {물건 이름}과 [퀘스트 이름]을 한국어로. 바로 뒤의 조사도 맞춘다
const lost = new Set(), JOSA = { 이: ['이', '가'], 가: ['이', '가'], 은: ['은', '는'], 는: ['은', '는'], 을: ['을', '를'], 를: ['을', '를'], 과: ['과', '와'], 와: ['과', '와'], 으로: ['으로', '로'], 로: ['으로', '로'], 이나: ['이나', '나'], 나: ['이나', '나'] };
const fix = (s, at) => s.replace(/([{[])([^}\]]+)[}\]](으로|이나|[이가은는을를과와로나])?(?=[\s.,)’”]|$|[^가-힣])/g, (m, b, n, j) => name(b, n, at, j)).replace(/\{([^}]+)\}|\[([A-Z][^\]]*)\]/g, (m, a, b) => name(a ? '{' : '[', a || b, at, ''));
function name(b, n, at, j) { if (b === '[' && /[가-힣]/.test(n)) return `[${n}]${j || ''}`; const k = b === '{' ? I.get(norm(n)) || I.get(norm(n.replace(/s$/, ''))) || (/^[^a-z]*$/.test(n) ? n : null) : Q.get(norm(n)); if (!k) lost.add(`${at}: ${b}${n}`); const t = b === '[' ? `‘${k || n}’` : k || n; return j ? josa(t, ...JOSA[j]) : t; }
const how = {}, line = {}; for (const [t, s] of read('howto.txt')) { if (!(t in sums)) { console.log('위키에 없는 제목', t); continue; } if (how[t]) console.log('두 번 적힘', t); how[t] = [fix(s, t), sums[t]]; } for (const [e, s] of read('lines.txt')) line[e] = fix(s, e);
const title = Object.fromEntries(Object.entries(TITLE).filter(([k, v]) => k !== v));

const save = (f, b) => { fs.writeFileSync(path.join(out, f), b); console.log(f, b.length, 'B', '압축하면', zlib.gzipSync(b).length); }; save('names.json', JSON.stringify({ item, quest })); save('howto.json', JSON.stringify({ how, line, title })); W.at = Math.max(...Object.values(P).filter((p) => p?.at).map((p) => Date.parse(p.at))); save('wiki.json.gz', zlib.gzipSync(JSON.stringify(W), { level: 9 }));
console.log('물건', Object.keys(item).length, '퀘스트', Object.keys(quest).length, '한국어 제목', Object.values(quest).filter((x) => /[가-힣]/.test(x)).length, '설명', Object.keys(how).length, '할 일', Object.keys(line).length, '쪽', Object.keys(W.pages).length); console.log('이름을 못 찾음', lost.size, [...lost]);
const miss = new Map(); for (const [t, p] of Object.entries(W.pages)) if (!p.gone) for (const n of [...(p.rew || []).filter((r) => !['skill', 'medal'].includes(r.k)).map((r) => r.name), ...(p.item || []).map((i) => i.name)]) if (n && !I.has(norm(n)) && !I.has(norm(n.replace(/s$/, '')))) miss.set(n, [...(miss.get(n) || []), t]); console.log('영어 이름 그대로 나올 보상과 물건', miss.size); if (process.argv.includes('-v')) for (const [n, t] of miss) console.log('  ', n, '|', t.slice(0, 2).join(', '));
