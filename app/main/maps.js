'use strict';
// 게임 기록에 나오는 맵 이름 -> 프로그램의 맵 이름
const MAPS = [
  ['ground-zero', '그라운드 제로', ['sandbox', 'sandbox_high', 'sandbox_start']], ['factory', '팩토리', ['factory4_day', 'factory4_night', 'factory']], ['customs', '세관', ['bigmap', 'customs']],
  ['interchange', '인터체인지', ['interchange', 'shopping_mall']], ['woods', '삼림', ['woods', 'wood']], ['shoreline', '해안선', ['shoreline']], ['reserve', '리저브', ['rezervbase', 'rezerv_base', 'reserve']],
  ['lighthouse', '등대', ['lighthouse']], ['streets-of-tarkov', '스트리트', ['tarkovstreets', 'city']], ['the-lab', '연구소', ['laboratory', 'laboratory_labs']], ['the-labyrinth', '미궁', ['labyrinth']],
  ['terminal', '터미널', ['terminal']], ['icebreaker', '쇄빙선', ['icebreaker']], ['end-of-the-line', '선로의 끝', ['end_of_line', 'endofline', 'end_of_the_line']],
];
const mapKey = (id) => { const q = String(id || '').toLowerCase(); if (!q) return null; return (MAPS.find((m) => m[2].includes(q)) || MAPS.find((m) => m[2].some((n) => q.startsWith(n))) || [])[0] || null; };
const mapName = (key) => (MAPS.find((m) => m[0] === key) || [])[1] || key;
const toward = (key) => { const n = mapName(key), c = n.charCodeAt(n.length - 1) - 0xac00, k = c >= 0 && c < 11172 ? c % 28 : 0; return `${n}${k && k !== 8 ? '으로' : '로'} 이동`; };
module.exports = { MAPS, mapKey, mapName, toward };
