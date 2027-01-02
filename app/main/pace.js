'use strict';
// 게임 프레임 지킴이: 이 프로그램 때문에 게임 프레임이 얼마나 떨어지는지 스스로 재고, 많이 떨어지면 덜 자주 보고 덜 자주 그린다.
// 레이드 중 가만히 서 있는 동안 1초 남짓씩 번갈아 '하던 대로'와 '거의 쉬기'를 하고, 그때마다 게임이 화면에 내보낸 장수를 견준다. 장수는 화면 복제를 쓰는 동안 윈도우가 세어 주는 것이라 따로 드는 힘이 없다.
const { EventEmitter } = require('events');
// 화면을 재는 사이, 지도를 그리는 사이(ms). copy: 그림을 그래픽 카드 안에 베껴 두는 사이. 베껴 두기만 하고 대개 버리지만, 고개를 휙 돌린 것을 알면 그 앞 장들까지 되짚어 본다. 뒤로 갈수록 가볍다. 드물게 보면 고개를 휙 돌릴 때 방향을 놓치기 쉬우므로 그리는 것부터 줄인다
const LEVELS = [{ step: 50, draw: 33, copy: 16 }, { step: 50, draw: 80, copy: 16 }, { step: 50, draw: 160, copy: 16 }, { step: 50, draw: 330, copy: 25 }, { step: 75, draw: 500, copy: 37 }];
const REST = 300, EDGE = 200, SPAN = 1000, FIRST = 60e3, GAP = 8000, DROP = 5; // 쉴 때 보는 사이, 바꾼 뒤 버리는 앞부분, 한 번 재는 길이, 판이 시작하고 기다리는 시간, 잰 뒤 쉬는 시간(ms), 이만큼 넘게 떨어지면 가볍게(프레임)
const r1 = (v) => Math.round(v * 10) / 10;

class Pace extends EventEmitter {
  // know: 지난번까지 잰 것 { lv, last, v }. 프로그램이 새 버전이면 더 가벼워졌을 수 있으니 처음 단계부터 다시 잰다
  constructor(know, v, first = FIRST) { super(); this.first = first; this.v = v; this.lv = know?.v === v ? Math.min(LEVELS.length - 1, know.lv || 0) : 0; this.last = know?.last || null; this.live = false; this.mode = 0; }
  get copy() { return this.mode === 2 ? REST : LEVELS[this.lv].copy; }
  get step() { return this.mode === 2 ? REST : LEVELS[this.lv].step; }
  // 판이 시작하고 끝남
  begin(map) { this.end(); Object.assign(this, { live: true, map, still: 0, next: null, f: null, R: [], S: [], P: null, hz: 0, done: false }); }
  end() { this.live = false; this.set(0); }
  reset() { this.lv = 0; this.last = null; this.S = []; this.done = false; this.set(0); this.tell(); }
  tell() { this.emit('know', { lv: this.lv, last: this.last, v: this.v }); }
  set(m) { clearTimeout(this.dog); if (this.mode === m) return; this.mode = m; this.P = null; this.emit('mode', m); }
  // 재다가 그림이 끊기면(다른 창으로 나감) 지도가 멈춘 채로 있지 않게 바로 하던 대로 돌아간다
  guard() { clearTimeout(this.dog); this.dog = setTimeout(() => { this.still = 0; this.set(0); }, 1500); this.dog.unref?.(); }
  // 화면을 한 번 본 결과. r.f: 지금까지 게임이 내보낸 장수, r.at: 그 그림이 나온 때(ms), r.hz: 모니터가 1초에 바꾸는 횟수
  feed(r) {
    if (!this.live || !(r.f >= 0)) return; this.next ??= r.at + this.first; if (this.mode) this.guard(); const back = this.f != null && r.f < this.f; this.f = r.f; this.hz = r.hz >= 24 ? r.hz : 0; // 가상 모니터는 1 이라고 답하기도 한다
   
    // 서서 한곳을 보고 있을 때만 잰다. 움직이면 바로 하던 대로 돌아간다
    if (back || r.lost || !(r.idle || (r.see && r.dir == null)) || Math.abs((r.dyaw || 0) + (r.fix || 0)) > 0.5 + 2 * Math.max(0, r.dt - 0.1)) { this.still = 0; if (this.mode) { this.next = r.at + 2500; this.set(0); } return; }
    this.still += r.dt; if (!this.mode) { if (this.still > 0.7 && r.at > this.next && !this.done) { this.R = []; this.phase(1, r); } return; }
    const p = this.P; if (p.f == null) { if (r.at - p.from > EDGE) { p.f = r.f; p.at = r.at; } return; } if (r.at - p.at < SPAN) return;
    const R = this.R; R.push(((r.f - p.f) / (r.at - p.at)) * 1000); const n = R.length; if (this.mode === 1 && n > 2) this.sample((R[n - 1] + R[n - 3]) / 2, R[n - 2]); if (n > 6 || this.done || !this.mode) { this.next = r.at + GAP; this.set(0); } else this.phase(3 - this.mode, r);
  }
  phase(m, r) { this.set(m); this.P = { from: r.at }; this.guard(); }
  // 일할 때와 쉴 때의 프레임 한 쌍. 쉴 때도 지도는 멈추지만 화면은 조금 보므로 그 절반쯤 키워 친다
  sample(on, off) {
    if (!(on > 5 && off > 5 && on < 1000 && off < 1000)) return; const S = this.S; S.push({ on, off, d: (off - on) / (1 - LEVELS[this.lv].step / REST / 2) }); const L = S.map((s) => s.d).sort((a, b) => a - b), n = L.length, M = n > 5 ? L.slice(1, -1) : L, d = M.reduce((a, b) => a + b, 0) / M.length, se = n > 2 ? Math.sqrt(M.reduce((a, b) => a + (b - d) ** 2, 0) / (M.length - 1) / M.length) : 9, mean = (k) => S.reduce((a, s) => a + s[k], 0) / n;
    if (n < 3) return; this.last = { map: this.map, on: r1(mean('on')), off: r1(mean('off')), d: r1(d), se: r1(se), n, lv: this.lv, hz: Math.round(this.hz) }; this.done = n > 11 || (n > 5 && se < 0.7);
    if (n > 3 && d - se > DROP && this.lv < LEVELS.length - 1) { this.lv++; this.S = []; this.done = false; this.emit('ease', this.last); this.set(0); } this.tell();
  }
}
module.exports = { Pace, LEVELS, REST };
