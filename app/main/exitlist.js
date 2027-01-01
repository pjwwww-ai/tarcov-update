'use strict';
// 레이드가 시작되면 화면 오른쪽 위에 나오는 탈출구 목록을 읽어 이번 판에 열리는 곳을 안다.
// 그림은 보이지 않는 창이 받아 글자만 읽고 바로 버린다(ui/js/look.js). 저장하거나 어디로 보내지 않는다.
const { EventEmitter } = require('events'); const { readExits } = require('./exits');

class ListReader extends EventEmitter {
  constructor(settle = 7000) { super(); this.settle = settle; this.job = null; }
  // L: 내가 쓸 수 있는 탈출구, ms: 얼마나 오래 볼지. 같은 판이면 앞에 읽은 것에 이어서 본다
  start(raid, L, ms) {
    if (!L?.length) return false; const J = this.job; if (J?.raid === raid) J.until = Math.max(J.until, Date.now() + ms); else this.job = { raid, L, until: Date.now() + ms, votes: new Map(), rows: 0, reads: 0, whole: false };
    clearTimeout(this.t); this.t = setTimeout(() => this.finish(), this.job.until - Date.now()); this.emit('look', this.job); return true;
  }
  stop() { clearTimeout(this.t); clearTimeout(this.q); if (this.job) { this.job = null; this.emit('look', null); } }
  finish() { const J = this.job; if (J?.votes.size && J.whole && !J.sure) { J.sure = true; this.tell(J); } this.stop(); }
  // 어느 쪽인지 알게 되면 그쪽 탈출구만 남긴다
  narrow(L) { const J = this.job; if (!J) return; J.L = L; for (const id of [...J.votes.keys()]) if (!L.some((e) => e.id === id)) J.votes.delete(id); }
  tell(J) { this.emit('open', { ids: [...J.votes.keys()], rows: Math.max(J.rows, J.votes.size), sure: !!J.sure, t: Date.now() }); }
  // t: 한 번 읽은 글 { eng, kor }
  seen(t) {
    const J = this.job; if (!J) return null; const R = readExits(t, J.L); if (!R.ids.length || (!R.head && R.ids.length < 2)) return R; // 목록이 아닌 글
    const n = J.votes.size; for (const id of R.ids) J.votes.set(id, (J.votes.get(id) || 0) + 1); J.rows = Math.max(J.rows, R.rows); J.reads++;
    const was = J.whole; J.whole = J.rows > 0 && J.votes.size >= J.rows; const again = [...J.votes.values()].every((v) => v > 1); if (J.whole && again) J.sure = true;
    if (J.votes.size !== n || J.sure || J.whole !== was) this.tell(J); if (J.sure) this.stop(); else if (J.whole) { clearTimeout(this.q); this.q = setTimeout(() => this.finish(), this.settle); } // 한 번에 다 읽었는데 목록이 곧 사라지면 그것으로 한다
    return R;
  }
}
// 내가 쓸 수 있는 탈출구. 이 컴퓨터에서 연 판처럼 어느 쪽인지 모르면 모두 후보로 두고, 목록에 나온 이름으로 PMC 인지 스캐브인지 안다
const usable = (ex, side) => ex.filter((e) => e.f === 'shared' || !side || e.f === side);
function whose(ex, ids) { const n = (f) => ex.filter((e) => e.f === f && ids.includes(e.id)).length, d = n('scav') - n('pmc'); return d > 0 ? 'scav' : d < 0 ? 'pmc' : null; }
module.exports = { ListReader, usable, whose };
