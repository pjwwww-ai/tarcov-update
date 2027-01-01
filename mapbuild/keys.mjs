// 잠긴 문이 어느 열쇠로 열리는지 이름표 만들기: node mapbuild/keys.mjs <tarkov.dev 자료 폴더>
//   app/main/keys.json   열쇠 번호 → 게임에 나오는 이름 (한국어 게임에도 영어로 나오는 것은 뒤에 뜻을 단다)
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const need = createRequire(import.meta.url), root = path.resolve(import.meta.dirname, '..'), { short } = need('../app/main/quests.js'), td = process.argv[2], J = (f) => { const j = JSON.parse(fs.readFileSync(path.join(td, f), 'utf8')); return j.data || j; };
const E = J('pvp-season_items_en.json'), K = J('pvp-season_items_ko.json'), N = JSON.parse(fs.readFileSync(path.join(root, 'app/data/names.json'), 'utf8')).item, out = {}, left = new Set();

// 규칙이 있는 이름은 여기서 옮긴다
const WING = { east: '동관', west: '서관' }, RULE = [
  [/^Health Resort (east|west) wing room (\d+) key$/, (m) => `요양원 ${WING[m[1]]} ${m[2]}호`], [/^Health Resort (east|west) wing office room (\d+) key$/, (m) => `요양원 ${WING[m[1]]} 사무실 ${m[2]}호`],
  [/^Dorm room (\d+) key$/, (m) => `기숙사 ${m[1]}호`], [/^Dorm room (\d+) marked key$/, (m) => `기숙사 ${m[1]}호, 문양이 새겨진 것`], [/^(RB-\S+) key$/, () => '리저브 군사 기지'],
];
const MORE = { 'Folding car key': '접이식 자동차', 'VAZ car key': 'VAZ 자동차', 'Convenience store storage room key': '편의점 창고', 'Conference room key': '회의실', 'Police truck cabin key': '경찰 트럭 운전석', 'Merin car trunk key': '메린 자동차 트렁크', 'USEC cottage first safe key': 'USEC 별장 첫째 금고', 'USEC cottage second safe key': 'USEC 별장 둘째 금고', 'USEC cottage room key': 'USEC 별장 방', 'Cold storage room key': '냉장 창고', "Leon's hideout key": '레온의 은신처', 'Hillside house key': '언덕집', 'Water treatment plant storage room key': '정수장 창고', 'Rogue USEC barrack key': '로그 막사', 'Rogue USEC stash key': '로그 보관함', 'Rogue USEC workshop key': '로그 작업장', 'SMW car key': 'SMW 자동차', 'HEP station storage room key': '수력 발전소 창고', "Voron's hideout key": '보론의 은신처', 'Health Resort universal utility room key': '요양원 공용 설비실', 'Station 14-4 KORD Arshavin K. pass (Restored)': '14-4 초소 출입증, 복원된 것', 'Power substation utility cabin key': '변전소 설비실', "Grumpy's hideout key": '그럼피의 은신처', 'NecrusPharm pharmacy key': '네크루스팜 약국', 'OLI outlet utility room key': 'OLI 매장 설비실', 'OLI administration office key': 'OLI 관리 사무실', 'EMERCOM medical unit key': '응급구조대 의료실', 'ULTRA medical storage key': '울트라 의료품 창고', 'Horse restaurant toilet key': '말 식당 화장실', 'Torture room key': '고문실', 'Labyrinth key': '미궁' };
for (const f of ['regular_maps.json', 'pve_maps.json', 'pvp-season_maps.json']) for (const m of Object.values(J(f).maps)) for (const l of m.locks || []) {
  const id = l.key?.id || l.key, e = E[`${id} Name`], k = K[`${id} Name`]; if (!id || out[id] || !(e || k)) continue;
  if (/[가-힣]/.test(k || '')) { out[id] = short(k); continue; } const r = RULE.map(([re, f]) => { const q = re.exec(e); return q && f(q); }).find(Boolean) || MORE[e]; out[id] = r ? `${e} (${r})` : N[e] || e; if (!r && !N[e]) left.add(`${m.normalizedName}: ${e}`);
}
fs.writeFileSync(path.join(root, 'app/main/keys.json'), JSON.stringify(Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)))) + '\n'); console.log('열쇠', Object.keys(out).length, '뜻 없이 영어로 남은 것', left.size); for (const t of left) console.log(' ', t);
