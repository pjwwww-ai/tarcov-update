'use strict';
// 게임이 저장한 스크린샷의 "파일 이름"에서 내 위치와 바라보는 방향을 읽는다. 사진 안은 보지 않는다.
const { EventEmitter } = require('events'); const fs = require('fs'); const path = require('path');
const N = '(-?\\d+(?:\\.\\d+)?)';
const RE = new RegExp(`^(\\d{4}-\\d\\d-\\d\\d)\\[(\\d\\d)-(\\d\\d)\\]_?${N}, ${N}, ${N}_?${N}, ${N}, ${N}, ${N}(?:_${N})?(?: ?\\(\\d+\\))?\\.(?:png|jpg)$`, 'i');
function parseShot(name) {
  const m = RE.exec(name); if (!m) return null; const [x, y, z, rx, ry, rz, rw] = m.slice(4, 11).map(Number);
  const yaw = (Math.atan2(2 * (rw * ry + rx * rz), 1 - 2 * (rz * rz + ry * ry)) * 180) / Math.PI; return { x, y, z, yaw: (yaw + 360) % 360 };
}
class ShotWatcher extends EventEmitter {
  constructor(dirs) { super(); this.dirs = dirs; this.dir = null; this.seen = null; this.busy = false; }
  start() { this.t0 = Date.now() - 1500; this.timer = setInterval(() => this.tick(), 400); this.tick(); return this; }
  stop() { clearInterval(this.timer); this.w?.close(); this.w = null; }
  setDirs(d) { this.dirs = d; this.dir = null; this.seen = null; this.w?.close(); this.w = null; }
  async tick() {
    if (this.busy) return; this.busy = true;
    try {
      if (!this.dir) { for (const d of this.dirs()) { const s = await fs.promises.stat(d).catch(() => null); if (s?.isDirectory()) { this.dir = d; break; } } if (!this.dir) return; this.seen = new Set(); this.mt = 0; this.emit('dir', this.dir); try { this.w = fs.watch(this.dir, () => this.tick()); this.w.on('error', () => {}); } catch {} }
      const st = await fs.promises.stat(this.dir).catch(() => null); if (!st) { this.dir = null; this.w?.close(); this.w = null; return; } if (st.mtimeMs === this.mt && Date.now() - st.mtimeMs > 2500) return; this.mt = st.mtimeMs;
      const names = await fs.promises.readdir(this.dir), fresh = names.filter((n) => !this.seen.has(n)); names.length > 20000 ? null : (this.seen = new Set(names));
      const got = []; for (const n of fresh) { const p = parseShot(n); const s = await fs.promises.stat(path.join(this.dir, n)).catch(() => null); if (!s || s.mtimeMs < this.t0) continue; // 켜기 전에 찍은 것은 지나간다
        const born = s.birthtimeMs || s.mtimeMs; if (p) got.push([born, { ...p, t: Math.min(Date.now(), born), file: path.join(this.dir, n) }]); else if (/\.(png|jpg)$/i.test(n)) this.emit('plain', n); }
      got.sort((a, b) => a[0] - b[0]).forEach((g) => this.emit('shot', g[1])); // 거의 동시에 찍은 두 장도 찍은 차례대로
    } finally { this.busy = false; }
  }
}
module.exports = { parseShot, ShotWatcher };
