'use strict';
// 레이드의 시작과 끝, 죽음과 생존을 가려낸다.
const { EventEmitter } = require('events'); const { mapKey } = require('./maps');

// 결과: survived 생존, dead 사망, mia 실종, left 이탈, run 도주, transit 다른 맵으로 이동, null 모름
const ALIVE = new Set(['survived', 'run', 'transit']), DEAD = new Set(['dead', 'mia', 'left']);

class RaidTracker extends EventEmitter {
  constructor() { super(); this.mode = 'regular'; this.cur = null; this.group = false; this.soon = null; }
  // 기록 한 줄에서 나온 사건을 차례대로 넣는다
  feed(e) {
    const c = this.cur;
    switch (e.t) {
      case 'mode': this.mode = e.mode; this.emit('mode', e.mode); break;
      case 'group': this.group = e.on !== false; break;
      case 'loading': { const k = mapKey(e.location) || mapKey(e.bundle); if (k) { this.soon = { map: k, loc: e.location || e.bundle, time: e.time }; this.emit('hint', k, e.time); } break; }
      case 'raid': { const map = mapKey(e.location); if (map) this.open(e, map, e.location, e.online); else this.emit('unknown', e.location); break; }
      case 'local': { const s = this.near(e.time), map = s?.map || mapKey(e.location); if (!map) { this.emit('unknown', e.location); break; } if (c && !c.done && !c.t0 && c.online) break; this.open(e, map, mapKey(e.location) === map ? e.location : s.loc, false); if (e.count > 0) this.cur.transits = e.count; break; }
      case 'starting': case 'started': {
        let q = c; if (!q || q.done) { const s = this.near(e.time); if (!s) break; this.open({ time: e.time }, s.map, s.loc, null); q = this.cur; } // 들어갔다는 줄이 없어도, 맵을 불러온 뒤 시작했다면 그 맵의 판이다
        if (e.t === 'starting') { q.starting = e.time; if (!q.t0) { q.state = 'countdown'; this.emit('change', q); } break; }
        if (!q.t0) { q.t0 = e.time; q.side = q.online === false ? null : q.starting ? (e.time - q.starting > 3000 ? 'pmc' : 'scav') : q.from ? 'pmc' : null; q.state = 'in'; this.emit('start', q); } break; // 이 컴퓨터에서 여는 판은 시작 셈이 없어서 PMC 인지 스캐브인지 알 수 없다
      }
      case 'transitIn': if (c && !c.done && e.count > 0) { c.transits = e.count; if (!c.side) c.side = 'pmc'; this.emit('change', c); } break;
      case 'pos': if (c && !c.done) this.emit('pos', { x: e.x, y: e.y, z: e.z, t: e.time }); break;
      case 'over': if (c && !c.done && (e.local ? c.online !== true : !e.id || e.id === c.id)) { const was = c.over; this.end(c, e.time); if (e.local && !was && !c.result) this.emit('watch', c, 'profile'); } break; // 이 컴퓨터에서 연 판은 끝나자마자 결과 화면이 나온다
      case 'spectate': if (c && !c.over && c.t0) this.end(c, e.time); if (c && !c.result) this.setResult(c, 'dead', 'log'); break;
      case 'transitOut': if (c && c.t0 && !c.result) { this.end(c, e.time); this.setResult(c, 'transit', 'log'); this.lastTransit = { id: c.id, time: e.time, group: c.group }; } break;
      case 'left': if (c && c.t0 && !c.done) { this.end(c, e.time); c.left = e.time; if (!c.result) this.emit('watch', c, 'left'); } break;
      case 'profile': this.calm(); if (c && c.over && !c.done && !c.result) this.emit('watch', c, 'profile'); break;
      case 'resultClosed': if (c && c.over && !c.done) this.finish(c, e.time); break;
      case 'menu': if (c && !c.done) { if (c.t0) { this.end(c, e.time); this.finish(c, e.time); } else this.drop(c); } break;
      case 'cancel': this.calm(); if (c && !c.t0 && !c.done) this.drop(c); break;
    }
  }
  // 조금 전에 불러온 맵. 사람을 찾느라 몇 분 걸리기도 한다
  near(time) { const s = this.soon; return s && time - s.time < 20 * 60e3 ? s : null; }
  // 맵을 불러오다 그만두었거나 메뉴로 돌아왔다
  calm() { if (this.soon) { this.soon = null; this.emit('calm'); } }
  open(e, map, loc, online) {
    const c = this.cur; if (c && !c.done) { if (c.id === e.id && c.map === map) return; this.finish(c, e.time); } // 끝난 기록이 없는 앞 레이드
    const from = this.lastTransit && e.time - this.lastTransit.time < 10 * 60e3 ? this.lastTransit : null, group = this.group || !!from?.group; this.group = false;
    this.cur = { id: e.id || String(e.time), map, loc: String(loc || '').toLowerCase(), mode: this.mode, online, t: e.time, t0: null, t1: null, side: null, group, result: null, by: null, from: from?.id || null, state: 'loading' };
    if (online === false && this.mode !== 'pve') this.cur.drill = true; // 연습 모드: 생존 기록에 넣지 않는다
    this.lastTransit = this.soon = null; this.emit('raid', this.cur);
  }
  drop(c) { c.done = true; this.cur = null; this.emit('drop', c); }
  end(c, time) { if (c.over) return; c.over = c.t1 = time; c.state = 'ending'; this.emit('end', c); }
  setResult(c, result, by) { if (c.result && c.by !== 'ocr') return; c.result = result; c.by = by; this.emit('result', c); }
  finish(c, time) { if (c.done) return; if (!c.over) { c.over = c.t1 = time; } c.done = true; c.state = 'done'; this.emit('done', c); }
}

const record = (c) => ({ id: c.id, map: c.map, mode: c.mode, side: c.side, group: !!c.group, t0: c.t0, t1: c.t1, result: c.result, by: c.by, from: c.from || undefined });

// 생존 확률 셈. 결과를 모르는 판은 빼고 센다.
function stats(list, f = {}) {
  const L = list.filter((r) => r.t0 && (!f.side || (r.side || 'pmc') === f.side) && (!f.mode || r.mode === f.mode) && (!f.map || r.map === f.map) && (!f.since || r.t0 >= f.since));
  const sum = (A) => { const alive = A.filter((r) => ALIVE.has(r.result)).length, dead = A.filter((r) => DEAD.has(r.result)).length, known = alive + dead; return { total: A.length, alive, dead, unknown: A.length - known, rate: known ? alive / known : null, time: A.reduce((s, r) => s + Math.max(0, (r.t1 || r.t0) - r.t0), 0) }; };
  const by = {}; for (const r of L) (by[r.map] ||= []).push(r); let streak = 0, kind = null; for (const r of [...L].sort((a, b) => b.t0 - a.t0)) { const k = ALIVE.has(r.result) ? 'alive' : DEAD.has(r.result) ? 'dead' : null; if (!k) continue; if (!kind) kind = k; if (k !== kind) break; streak++; }
  return { ...sum(L), streak, streakKind: kind, maps: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, sum(v)])), last20: sum([...L].filter((r) => r.result).sort((a, b) => b.t0 - a.t0).slice(0, 20)) };
}

// 화면에서 읽은 글자로 결과를 맞춘다. 글자 하나둘이 틀려도 되도록 느슨하게 본다.
const WORDS = [
  ['mia', ['작전중실종', '실종mia', 'missinginaction']], ['left', ['작전중이탈', '작전이탈', 'lefttheaction']], ['dead', ['작전중사망', '사망kia', 'killedinaction', '전사함']],
  ['run', ['도주함', '도주', 'ranthrough', 'runthrough']], ['survived', ['생존함', '생존', 'survived']],
];
function readResult(text) {
  const s = String(text || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, ''); if (!s) return null; let best = null;
  for (const [res, ws] of WORDS) for (const w of ws) { const d = near(s, w), lim = w.length >= 10 ? 3 : w.length >= 5 ? 1 : 0; if (d <= lim) { const score = w.length * 2 - d * 3; if (!best || score > best.score) best = { result: res, score, word: w, exact: d === 0 }; } }
  return best;
}
// 글 s 안에서 w 와 가장 비슷한 자리의 고침 횟수
function near(s, w) { let p = new Array(s.length + 1).fill(0); for (let i = 1; i <= w.length; i++) { const q = [i]; for (let j = 1; j <= s.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (s[j - 1] === w[i - 1] ? 0 : 1)); p = q; } return Math.min(...p); }

// 생존 기록 초기화: 지운 판들은 B.gone 에 치워 두었다가 되돌릴 수 있다. B.from 보다 먼저 끝난 판은 게임 기록에서 다시 읽어 오지 않는다
function wipe(B, now) { if (B.list.length) B.gone = { t: now, from: B.from, list: B.list }; B.list = []; B.from = now; }
function unwipe(B) { if (!B.gone) return false; const had = new Set(B.gone.list.map((r) => r.id + r.map)); B.list = [...B.gone.list, ...B.list.filter((r) => !had.has(r.id + r.map))].sort((a, b) => a.t0 - b.t0); B.from = B.gone.from; B.gone = null; return true; }
module.exports = { RaidTracker, record, stats, readResult, near, wipe, unwipe, ALIVE, DEAD };
