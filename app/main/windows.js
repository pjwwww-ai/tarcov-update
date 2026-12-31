'use strict';
// 창 세 가지: 큰 창, 게임 위에 떠 있는 작은 창(마우스가 그대로 통과한다), 작업 표시줄 아이콘
const { BrowserWindow, Tray, Menu, screen, nativeImage, shell } = require('electron'); const path = require('path');
function makeWindows({ ROOT, cfg, S, saveCfg, note, onClose, quit, toggle, hidden }) {
  const web = { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }; const icon = path.join(ROOT, 'ui', 'icon.png'); const W = {}; const o = () => cfg.data.overlay;
  const guard = (w) => { w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e) => e.preventDefault()); w.webContents.on('render-process-gone', (_, d) => { note('화면이 멈춤', d); if (d.reason !== 'clean-exit') setTimeout(() => { try { w.reload(); } catch {} }, 1000); }); w.webContents.on('console-message', (e) => { if (/vendor\/ocr/.test(e.sourceId || '')) return; if (e.level === 'error' || e.level === 'warning') note('화면', e.message, `${e.sourceId}:${e.lineNumber}`); }); };
  const fits = (b) => b && screen.getAllDisplays().some((d) => b.x < d.workArea.x + d.workArea.width - 80 && b.x + b.width > d.workArea.x + 80 && b.y >= d.workArea.y - 10 && b.y < d.workArea.y + d.workArea.height - 60);
  const wb = fits(cfg.data.window) ? cfg.data.window : null, side = screen.getAllDisplays().find((d) => d.id !== screen.getPrimaryDisplay().id), wa = (side || screen.getPrimaryDisplay()).workArea; // 모니터가 둘이면 처음부터 게임이 없는 쪽에 연다
  const w0 = Math.min(1440, wa.width - 60), h0 = Math.min(900, wa.height - 40);
  const main = (W.main = new BrowserWindow({ ...(wb ? { x: wb.x, y: wb.y, width: wb.width, height: wb.height } : { width: w0, height: h0, x: wa.x + Math.round((wa.width - w0) / 2), y: wa.y + Math.round((wa.height - h0) / 2) }), minWidth: 900, minHeight: 560, show: false, title: '타르코프 내비', icon, backgroundColor: '#15191d', titleBarStyle: 'hidden', titleBarOverlay: { color: '#1b2126', symbolColor: '#aebac2', height: 44 }, webPreferences: web }));
  guard(main); main.removeMenu(); main.loadURL('navi://app/ui/index.html'); main.once('ready-to-show', () => { if (!hidden) { main.show(); if (wb?.max) main.maximize(); } });
  const saveB = () => { if (!main.isMinimized() && main.isVisible()) saveCfg({ window: { ...(main.isMaximized() ? main.getNormalBounds() : main.getBounds()), max: main.isMaximized() } }); }; let t; for (const e of ['resize', 'move']) main.on(e, () => { clearTimeout(t); t = setTimeout(saveB, 600); });
  main.on('close', (e) => { e.preventDefault(); main.hide(); onClose(); });

  const ov = (W.overlay = new BrowserWindow({ width: 330, height: 330, show: false, frame: false, transparent: true, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, focusable: false, alwaysOnTop: true, title: '타르코프 내비 작은 창', backgroundColor: '#00000000', webPreferences: { ...web, backgroundThrottling: false } }));
  guard(ov); ov.setAlwaysOnTop(true, 'screen-saver'); ov.setIgnoreMouseEvents(true); ov.setVisibleOnAllWorkspaces?.(true); ov.loadURL('navi://app/ui/overlay.html'); ov.on('close', (e) => e.preventDefault());

  let disp = null, shown = false, top = 0;
  W.layout = (d) => {
    disp = d || disp || screen.getPrimaryDisplay(); const a = disp.bounds; let b;
    if (S.overlay.big) { const h = Math.round(a.height * 0.84), w = Math.round(Math.min(a.width * 0.86, h * 1.5)); b = { width: w, height: h, x: a.x + Math.round((a.width - w) / 2), y: a.y + Math.round((a.height - h) / 2) }; }
    else { const w = Math.round(Math.min(o().w, a.width)), h = Math.round(Math.min(o().h, a.height)), m = 18; const x = o().x ?? (/r/.test(o().corner) ? a.width - w - m : m), y = o().y ?? (/b/.test(o().corner) ? a.height - h - m : Math.min(a.height - h - m, Math.round(a.height * 0.46))); b = { width: w, height: h, x: a.x + Math.round(Math.max(0, Math.min(a.width - w, x))), y: a.y + Math.round(Math.max(0, Math.min(a.height - h, y))) }; }
    if (S.peek?.on && !S.overlay.big && !S.overlay.edit && b.x + b.width > a.x + a.width * 0.55 && b.y < a.y + a.height * 0.42) b.y = a.y + Math.min(a.height - b.height, Math.round(a.height * 0.46)); // 읽는 동안에는 탈출구 목록을 가리지 않게 비켜 있는다
    const c = ov.getBounds(); if (c.x !== b.x || c.y !== b.y || c.width !== b.width || c.height !== b.height) ov.setBounds(b);
  };
  W.showOverlay = (on, d) => {
    if (on && (!disp || d.id !== disp.id) && !S.overlay.edit) W.layout(d);
    if (on !== shown) { shown = on; if (on) { W.layout(d); ov.showInactive(); ov.setAlwaysOnTop(true, 'screen-saver'); ov.moveTop(); } else ov.hide(); ov.webContents.send('patch', { shown: on }); }
    else if (on && ++top % 5 === 0) { ov.setAlwaysOnTop(true, 'screen-saver'); ov.moveTop(); }
  };
  // 옮기기 모드: 이때만 마우스를 받는다
  W.setEdit = (on) => { ov.setFocusable(on); ov.setIgnoreMouseEvents(!on); ov.setSkipTaskbar(true); if (on) { ov.show(); ov.focus(); } else { ov.blur(); if (!S.overlay.big) { const b = ov.getBounds(), a = (disp || screen.getPrimaryDisplay()).bounds; saveCfg({ overlay: { x: b.x - a.x, y: b.y - a.y, w: b.width, h: b.height } }); } } };
  let base = null; W.resizeBy = ({ start, dx = 0, dy = 0 }) => { if (start) { base = ov.getBounds(); return; } if (!base) return; ov.setBounds({ x: base.x, y: base.y, width: Math.max(200, Math.min(900, Math.round(base.width + dx))), height: Math.max(160, Math.min(900, Math.round(base.height + dy))) }); };
  W.send = (ch, p) => { for (const w of [main, ov]) if (!w.isDestroyed()) w.webContents.send(ch, p); };
  let up; W.open = () => { if (main.isMinimized()) main.restore(); main.show(); main.setAlwaysOnTop(true); main.moveTop(); main.focus(); clearTimeout(up); up = setTimeout(() => { main.setAlwaysOnTop(false); main.moveTop(); }, 300); }; // 윈도우가 앞으로 나오는 것을 막아도 다른 창에 가려지지 않게. 바로 되돌리면 순서가 안 바뀔 때가 있다
  try { const im = nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }); const tray = (W.tray = new Tray(im)); tray.setToolTip('타르코프 내비'); tray.on('click', W.open); tray.setContextMenu(Menu.buildFromTemplate([{ label: '타르코프 내비 열기', click: W.open }, { label: '게임 위 작은 창 켜기/끄기', click: toggle }, { type: 'separator' }, { label: '끝내기', click: quit }])); } catch (e) { note('아이콘', e); }
  return W;
}
module.exports = { makeWindows };
