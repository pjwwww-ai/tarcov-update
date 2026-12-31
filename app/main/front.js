'use strict';
// 지금 맨 앞에 있는 창이 무엇인지만 물어본다 (윈도우의 GetForegroundWindow). 게임 프로그램 자체는 열거나 읽지 않는다.
const path = require('path'); const fs = require('fs');
let api = null;
function load(dirs) {
  if (process.platform !== 'win32') return false;
  for (const d of dirs) { try {
    const file = path.join(d, 'koffi.node'); if (!fs.existsSync(file)) continue; const koffi = require(file), u = koffi.load('user32.dll');
    const RECT = koffi.struct('NaviRect', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
    api = { fg: u.func('intptr_t __stdcall GetForegroundWindow()'), title: u.func('int __stdcall GetWindowTextW(intptr_t h, _Out_ uint16_t *s, int n)'), rect: u.func('bool __stdcall GetWindowRect(intptr_t h, _Out_ NaviRect *r)'), set: u.func('bool __stdcall SetForegroundWindow(intptr_t h)'), RECT }; module.exports.file = file; return true;
  } catch (e) { module.exports.error = String(e.message || e); } } return false;
}
function current() {
  if (!api) return null; try { const h = api.fg(); if (!h) return { h: 0, title: '' }; const b = new Uint16Array(256), n = api.title(h, b, 256), r = {}; const ok = api.rect(h, r); return { h, title: String.fromCharCode(...b.subarray(0, n)), rect: ok ? { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top } : null }; } catch { return null; }
}
const activate = (h) => { try { return !!(api && h && api.set(h)); } catch { return false; } };
module.exports = { load, current, activate, get ready() { return !!api; } };
