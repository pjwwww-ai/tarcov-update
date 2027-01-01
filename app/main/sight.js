'use strict';
// 화면을 보는 보조 프로세스(eyes.js)를 볼 것이 있을 때만 켜 둔다. 탈이 나서 꺼지면 조금 쉬었다가 다시 켠다.
const { EventEmitter } = require('events');
class Sight extends EventEmitter {
  // start: 보조 프로세스를 켜는 함수
  constructor(start) { super(); this.start = start; this.want = { on: false, game: null, watch: null, list: null, page: null, show: null }; this.kid = null; this.falls = 0; this.wait = new Map(); this.n = 0; }
  set(p) { let ch = false; for (const k in p) if (JSON.stringify(this.want[k]) !== JSON.stringify(p[k])) { this.want[k] = p[k]; ch = true; } if (ch) this.push(); }
  get busy() { return !!(this.want.watch || this.want.list || this.want.page || this.want.show); }
  push() {
    clearTimeout(this.idle); if (this.kid) { this.kid.postMessage({ want: this.want }); if (!this.busy) this.idle = setTimeout(() => this.close(), 30e3); return; } if (!this.busy || !(this.want.on || this.want.show) || (this.falls > 5 && !this.want.show)) return;
    let k; try { k = this.kid = this.start(); } catch (e) { this.kid = null; this.falls++; this.emit('fell', String(e.message || e)); return; } k.on('message', (m) => { if (this.kid === k) this.got(m); });
    k.once('exit', (code) => { if (this.kid !== k) return; this.kid = null; this.falls++; this.emit('fell', code); clearTimeout(this.back); this.back = setTimeout(() => this.push(), 1500 * this.falls); }); k.postMessage({ want: this.want });
  }
  got(m) { if (m.page) { this.wait.get(m.page)?.(m.data ? m : null); return; } if (m.show) { this.wait.get(m.show)?.(m); return; } for (const k of ['saw', 'look', 'film', 'list', 'fail', 'ready']) if (k in m) this.emit(k, m); }
  tell(m) { this.kid?.postMessage(m); }
  // 결과 화면을 지금 한 장
  ask(ms = 6000) { if (!this.kid) return Promise.resolve(null); const id = ++this.n; return new Promise((ok) => { const t = setTimeout(() => done(null), ms), done = (v) => { clearTimeout(t); this.wait.delete(id); ok(v); }; this.wait.set(id, done); this.kid.postMessage({ ask: id }); }); }
  // 사람이 눈으로 확인할 한 장. 다른 것을 보지 않는 때에도 잠깐 켜서 본다
  show(ms = 9000) { const id = ++this.n; return new Promise((ok) => { const t = setTimeout(() => done({ error: '답이 없음' }), ms), done = (v) => { clearTimeout(t); this.wait.delete(id); this.set({ show: null }); ok(v); }; this.wait.set(id, done); this.set({ show: id }); }); }
  close() { clearTimeout(this.idle); clearTimeout(this.back); const k = this.kid; this.kid = null; try { k?.kill(); } catch {} }
}
module.exports = { Sight };
