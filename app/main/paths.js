'use strict';
// 타르코프가 깔린 곳과 스크린샷 폴더 찾기
const fs = require('fs'); const path = require('path'); const { execFile } = require('child_process');
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const reg = (key, val) => new Promise((ok) => { if (process.platform !== 'win32') return ok(null); execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), ['query', key, '/v', val], { windowsHide: true, timeout: 5000 }, (e, out) => ok(e ? null : (/REG_(?:(?:EXPAND_)?SZ|DWORD)\s+(.+)/.exec(out) || [])[1]?.trim() || null)); });
// PrtScn 을 누르면 윈도우 캡처 도구가 열리게 되어 있는지. 사람이 정한 적이 없으면 윈도우 11 은 열리고 10 은 열리지 않는다
const snips = async (ver = require('os').release()) => { const v = await reg('HKCU\\Control Panel\\Keyboard', 'PrintScreenKeyForSnippingEnabled'); return v != null ? parseInt(v) === 1 : +ver.split('.')[2] >= 22621; };
const logsUnder = (d) => { if (!d) return null; for (const s of ['Logs', path.join('build', 'Logs')]) { const p = path.join(d, s); if (isDir(p)) return p; } return null; };

async function findLogs(user) {
  if (user) { const p = /logs$/i.test(user) && isDir(user) ? user : logsUnder(user); if (p) return p; }
  const U = 'Microsoft\\Windows\\CurrentVersion\\Uninstall\\'; const R = [];
  for (const [k, v] of [[`HKLM\\SOFTWARE\\WOW6432Node\\${U}EscapeFromTarkov`, 'InstallLocation'], [`HKLM\\SOFTWARE\\${U}EscapeFromTarkov`, 'InstallLocation'], [`HKLM\\SOFTWARE\\${U}Steam App 3932890`, 'InstallLocation'], [`HKLM\\SOFTWARE\\WOW6432Node\\${U}Steam App 3932890`, 'InstallLocation']]) { const p = await reg(k, v); if (p) R.push(p.replace(/^"|"$/g, '')); }
  const steam = await reg('HKCU\\Software\\Valve\\Steam', 'SteamPath'); if (steam) { const libs = [steam]; try { for (const m of fs.readFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8').matchAll(/"path"\s+"([^"]+)"/g)) libs.push(m[1].replace(/\\\\/g, '\\')); } catch {} for (const l of libs) R.push(path.join(l, 'steamapps', 'common', 'Escape from Tarkov')); }
  if (process.platform === 'win32') for (const d of 'CDEFGH') for (const s of ['Battlestate Games\\Escape from Tarkov', 'Battlestate Games\\EFT', 'Battlestate Games\\EFT (live)', 'Games\\Escape from Tarkov', 'Games\\EFT', 'Program Files\\Battlestate Games\\Escape from Tarkov', 'Escape from Tarkov', 'EFT']) R.push(`${d}:\\${s}`);
  for (const p of R) { const l = logsUnder(p); if (l) return l; } return null;
}
// 게임이 처음 스크린샷을 찍을 때 폴더를 만들기 때문에, 아직 없어도 후보를 돌려준다
function shotDirs(user, documents) { const h = process.env.USERPROFILE || ''; const D = [documents, h && path.join(h, 'Documents'), process.env.OneDrive && path.join(process.env.OneDrive, 'Documents'), process.env.OneDrive && path.join(process.env.OneDrive, '문서')].filter(Boolean); return [...new Set([user, ...D.flatMap((d) => ['Escape from Tarkov', 'Escape From Tarkov'].map((n) => path.join(d, n, 'Screenshots')))].filter(Boolean))]; }
module.exports = { findLogs, shotDirs, logsUnder, isDir, snips };
