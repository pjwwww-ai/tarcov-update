'use strict';
// 지금 맨 앞에 있는 창이 무엇인지, 게임 창이 어디에 있는지만 윈도우에 물어본다 (GetForegroundWindow, FindWindow). 게임 프로그램 자체는 열거나 읽지 않는다.
const path = require('path'); const fs = require('fs');
let api = null;
function load(dirs) {
  if (process.platform !== 'win32') return false;
  for (const d of dirs) { try {
    const file = path.join(d, 'koffi.node'); if (!fs.existsSync(file)) continue; const koffi = require(file), u = koffi.load('user32.dll');
    const RECT = koffi.struct('NaviRect', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
    api = { fg: u.func('intptr_t __stdcall GetForegroundWindow()'), title: u.func('int __stdcall GetWindowTextW(intptr_t h, _Out_ uint16_t *s, int n)'), rect: u.func('bool __stdcall GetWindowRect(intptr_t h, _Out_ NaviRect *r)'), set: u.func('bool __stdcall SetForegroundWindow(intptr_t h)'), RECT }; try { api.find = u.func('intptr_t __stdcall FindWindowW(str16 cls, str16 name)'); } catch (e) { module.exports.error = String(e.message || e); } module.exports.file = file; return true;
  } catch (e) { module.exports.error = String(e.message || e); } } return false;
}
const place = (h) => { const r = {}; return api.rect(h, r) ? { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top } : null; };
function current() {
  if (!api) return null; try { const h = api.fg(); if (!h) return { h: 0, title: '' }; const b = new Uint16Array(256), n = api.title(h, b, 256); return { h, title: String.fromCharCode(...b.subarray(0, n)), rect: place(h) }; } catch { return null; }
}
// 다른 창이 앞에 있어도 이름으로 게임 창을 찾는다. 최소화되어 있으면 자리가 없는 것으로 본다
function find(...names) { if (!api?.find) return null; try { for (const [title, cls] of names) { const h = api.find(cls || null, title); if (!h) continue; const rect = place(h); return { h, title, rect: rect && rect.w >= 300 ? rect : null }; } } catch {} return null; }
// 게임 창 이름은 EscapeFromTarkov. 띄어 쓴 이름은 같은 이름의 폴더를 연 탐색기일 수 있어서 게임 엔진의 창인지까지 본다
const isGame = (f, seek = find) => { const t = f?.title?.trim() || ''; return /^escapefromtarkov$/i.test(t) || (/^escape from tarkov( \(live\))?$/i.test(t) && seek([f.title, 'UnityWndClass'])?.h === f.h); };
const activate = (h) => { try { return !!(api && h && api.set(h)); } catch { return false; } };
module.exports = { load, current, find, isGame, activate, get ready() { return !!api; } };
