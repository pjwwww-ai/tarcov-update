'use strict';
// 설정과 기록 파일. 쓰다가 꺼져도 깨지지 않게 새 파일에 쓰고 바꿔치기한다.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const DEFAULTS = {
  v: 0, logs: '', shots: '', cleanShots: false, quality: 'mid', me: 'arrow', voice: false, autostart: false, tray: true, seen: 0,
  overlay: { on: false, when: 'raid', // 게임 화면 위에는 스스로 아무것도 띄우지 않는다. 켠 사람에게만, 고른 귀퉁이(tl tr bl br)에 띄운다
    w: 330, h: 330, x: null, y: null, corner: 'tl', opacity: 1, zoom: 80, north: false, live: true, hud: true, display: null },
  keys: { overlay: 'F6', zoom: 'F7', big: 'F8', edit: 'F9', next: 'F10' },
  route: { mode: 'fast', end: true }, layers: { extract: true, transit: true, quest: true, stash: true, boss: false, lock: false, switch: false, hazard: true, btr: false, gun: false },
  lan: { on: false, port: 31137, key: '' }, ocr: true, exits: true, faction: 'pmc', lang: 'ko', window: null,
  follow: { on: true, first: true, film: false, know: {}, pace: null }, // 스크린샷 사이의 위치를 화면 그림으로 따라가기, 시작 화면 기억하기, 시험 영상 한 판 남기기, 배운 걸음 빠르기, 게임 프레임에 주는 영향을 잰 것
  friend: { on: false, code: '', id: '', name: '', color: '', show: true }, // 친구와 위치 나누기: 코드, 이 컴퓨터의 번호, 보일 이름과 색
  have: {}, // 탈출구에 필요한 것 가운데 갖춘 것
  start: true, told: { pos: false, test: false }, // 처음 준비 목록
  ran: '', // 바뀐 점을 마지막으로 읽은 버전
};
const merge = (d, s) => { const o = { ...d }; for (const k in s || {}) o[k] = d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && s[k] && typeof s[k] === 'object' ? merge(d[k], s[k]) : s[k]; return o; };
function writeSafe(file, text) { fs.mkdirSync(path.dirname(file), { recursive: true }); const t = `${file}.${process.pid}.tmp`; const h = fs.openSync(t, 'w'); try { fs.writeSync(h, text); fs.fsyncSync(h); } finally { fs.closeSync(h); } for (let i = 0; ; i++) { try { fs.renameSync(t, file); return; } catch (e) { if (i > 4) { try { fs.unlinkSync(t); } catch {} throw e; } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40); } } }
class JsonFile {
  constructor(file, def) { this.file = file; this.def = def; this.data = this.read(); }
  read() { for (const f of [this.file, this.file + '.bak']) { try { return merge(this.def, JSON.parse(fs.readFileSync(f, 'utf8'))); } catch (e) { if (e.code !== 'ENOENT' && f === this.file) { try { fs.copyFileSync(f, this.file + '.broken'); } catch {} } } } return structuredClone(this.def); }
  save() { clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 400); }
  flush() { clearTimeout(this.t); this.t = null; const s = JSON.stringify(this.data); try { if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak'); } catch {} writeSafe(this.file, s); }
}
function settingsFile(dir) { const file = path.join(dir, 'settings.json'), had = fs.existsSync(file), f = new JsonFile(file, DEFAULTS); if (had) f.data.ran ||= '0'; if (!f.data.lan.key) { f.data.lan.key = crypto.randomBytes(9).toString('base64url'); f.save(); } const v = f.data.v; if (v < 2) f.data.overlay.on = false; if (v < 3) { const o = f.data.overlay; if (o.opacity === 0.94) o.opacity = 1; o.corner = 'tl'; f.data.v = 3; f.save(); } if (f.data.v < 4) { const o = f.data.overlay; if (had && o.zoom > 80) o.zoom = 80; f.data.v = 4; f.save(); } if (f.data.v < 5) { f.data.overlay.live = true; f.data.v = 5; f.save(); } return f; } // v2(1.1.0): 켜져 있던 작은 창을 한 번 끈다. v3(1.8.0): 귀퉁이를 고를 수 있게 됨, 처음에는 불투명하게
module.exports = { DEFAULTS, merge, JsonFile, settingsFile, writeSafe };
