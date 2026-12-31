'use strict';
// 프로그램의 중심. 게임 기록과 스크린샷 이름을 읽어 상태를 만들고, 큰 창·게임 위 작은 창·휴대폰 화면에 나눠 준다.
const { app, BrowserWindow, ipcMain, protocol, screen, globalShortcut, Tray, Menu, nativeImage, shell, dialog, clipboard, desktopCapturer, net, powerMonitor, session } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const ROOT = path.join(__dirname, '..'), BOOT = global.naviBoot || {}, ENV = process.env, VERSION = require('../package.json').version;
const HOME = ENV.NAVI_HOME || path.join(ENV.LOCALAPPDATA || app.getPath('appData'), 'TarkovNavi'), DATA = path.join(HOME, 'data');
fs.mkdirSync(DATA, { recursive: true }); app.setPath('userData', path.join(DATA, 'web')); app.setName('타르코프 내비'); app.setAppUserModelId('kr.tarkovnavi.app');
const note = (...a) => { try { const f = path.join(DATA, 'log.txt'); try { if (fs.statSync(f).size > 1e6) fs.renameSync(f, f + '.old'); } catch {} fs.appendFileSync(f, `${new Date().toISOString()} ${a.map((x) => (x instanceof Error ? x.stack : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`); } catch {} if (ENV.NAVI_DEBUG) console.log(...a); };
process.on('uncaughtException', (e) => note('오류', e)); process.on('unhandledRejection', (e) => note('오류', e instanceof Error ? e : String(e)));
if (!app.requestSingleInstanceLock()) { app.exit(0); return; }

const { settingsFile, merge, JsonFile } = require('./settings'); const { findLogs, shotDirs } = require('./paths'); const { LogWatcher, history, sessions } = require('./logwatch'); const { RaidTracker, record, readResult, stats } = require('./raids');
const { ShotWatcher } = require('./shots'); const { Updater } = require('./updater'); const { Data } = require('./data'); const { startSide, sideName } = require('./exits'); const { ListReader } = require('./exitlist'); const { Follow } = require('./follow'); const { Friends, COLORS, newCode, okCode } = require('./friends'); const SPAWN = require('./spawns.json'); const { Lan } = require('./lan'); const front = require('./front'); const { mapName, mapKey } = require('./maps'); const { makeWindows } = require('./windows');

const cfg = settingsFile(DATA), quests = new JsonFile(path.join(DATA, 'quests.json'), { modes: {}, scanned: 0 }), book = new JsonFile(path.join(DATA, 'raids.json'), { list: [], scanned: 0 });
const qs = (m = S.mode) => (quests.data.modes[m] ||= { status: {}, objs: {}, picks: [] });

const S = { ver: VERSION, now: Date.now(), settings: cfg.data, mode: 'regular', game: { logs: null, shots: null, session: null, live: false, fs: null, shotKey: null }, map: null, pos: null, est: null, trail: [], raid: null, plan: { visited: [], shut: [], extra: [], end: 'auto' }, quest: null, raids: null, update: { step: 'idle' }, keys: {}, lan: { on: false, clients: 0 }, overlay: { big: false, edit: false }, peek: { on: false }, friends: { step: 'none', list: [], colors: COLORS }, screens: { n: 1, apart: false }, toast: null, data: { at: 0, busy: false }, scan: null };
S.quest = qs(); S.raids = book.data.list;
let win = null; const lan = new Lan({ serve, state: () => pub(S), act: (t, d) => (['map', 'pick', 'visit', 'end', 'shut', 'obj', 'target', 'skip'].includes(t) ? act(t, d) : null) });
const pub = (s) => { const o = { ...s }; if (o.settings) o.settings = { ...o.settings, lan: { ...o.settings.lan, key: undefined }, friend: undefined }; return o; }; // 휴대폰에는 열쇠와 친구 코드를 보내지 않는다
function set(p) { Object.assign(S, p); win?.send('patch', { ...p, now: Date.now() }); lan.send({ ...pub(p), now: Date.now() }); }
const toast = (text, kind = 'info', ms = 6000, more) => set({ toast: { text, kind, id: Date.now(), ms, ...more } });
const saveCfg = (p) => { cfg.data = merge(cfg.data, p); cfg.save(); set({ settings: cfg.data }); };

// ── 화면 파일 내주기 (창과 휴대폰이 함께 쓴다) ─────────────
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2', json: 'application/json; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', wasm: 'application/wasm', tnm: 'application/octet-stream', gz: 'application/octet-stream', txt: 'text/plain; charset=utf-8' };
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'";
async function serve(p, q) {
  if (p === '/data/quests.json') return { type: TYPES.json, body: Buffer.from(JSON.stringify(data.load(q?.get('m') || S.mode))) };
  const rel = path.posix.normalize(decodeURIComponent(p)).replace(/^\/+/, ''); if (!/^(ui|maps)\//.test(rel) || rel.includes('..') || rel.includes('\\') || rel.includes('\0')) return null;
  try { const body = await fs.promises.readFile(path.join(ROOT, ...rel.split('/'))); const ext = rel.split('.').pop(); return { type: TYPES[ext] || 'application/octet-stream', body, csp: ext === 'html' ? CSP : null }; } catch { return null; }
}
protocol.registerSchemesAsPrivileged([{ scheme: 'navi', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

// ── 자료 ──────────────────────────────────────────
const data = new Data({ dir: DATA, bundled: path.join(ROOT, 'data'), fetch: (u, o) => net.fetch(u, o) });
async function refresh(force) { if (S.data.busy) return; const mode = S.mode; set({ data: { ...S.data, busy: true, error: null } }); try { await data.refresh(mode, force); set({ data: { at: data.load(mode).at, mode, busy: false, v: Date.now() } }); } catch (e) { note('자료', e); set({ data: { at: data.load(mode).at, mode, busy: false, error: force ? '자료 서버에 닿지 못했습니다. 저장된 자료를 씁니다.' : null, v: S.data.v } }); } }
function setMode(m) { if (S.mode === m) return; set({ mode: m, quest: qs(m), data: { at: data.load(m).at, mode: m, busy: false, v: Date.now() } }); refresh(); }

// ── 레이드 ─────────────────────────────────────────
const tracker = new RaidTracker(); let quiet = true;
function keep(c) { const r = record(c), L = book.data.list, i = L.findIndex((x) => x.id === r.id && x.map === r.map && Math.abs((x.t0 || 0) - (r.t0 || 0)) < 6e4); if (i >= 0) { if (L[i].by === 'user') { r.result = L[i].result; r.by = 'user'; r.side = L[i].side; } L[i] = { ...L[i], ...r }; } else if (r.t0) { L.push(r); L.sort((a, b) => a.t0 - b.t0); } book.save(); set({ raids: L }); }
let from = null; // 출발한 쪽. 쪽마다 열리는 탈출구가 다르다
const raidView = (c) => (c && !c.done ? { from, fromKo: sideName(c.map, from), id: c.id, map: c.map, loc: c.loc, side: c.side, t: c.t, t0: c.t0, state: c.state, group: c.group, online: c.online, open: c.open } : null);
tracker.on('mode', (m) => setMode(m)); tracker.on('hint', (k) => { if (!quiet) goMap(k); });
let last = null; // 마지막으로 찍은 위치. 게임 기록보다 사진이 먼저 보일 때가 있어, 방금 찍은 것이면 새 판의 위치로 쓴다
tracker.on('raid', (c) => { list.stop(); chase.stop(); team(); from = null; goMap(c.map); set({ raid: raidView(c), pos: null, est: null, trail: [], plan: { ...S.plan, visited: [], shut: [] } }); if (last && Date.now() - last.t < 1e4) position(last); });
tracker.on('change', (c) => { set({ raid: raidView(c) }); if (!quiet && c.state === 'countdown') sendLook(true); });
tracker.on('start', (c) => { set({ raid: raidView(c) }); if (!quiet) { keep(c); peek(180e3); chaseOn(c, true); } });
tracker.on('pos', (p) => position({ ...p, yaw: null, src: 'log' }));
tracker.on('end', (c) => { list.stop(); chase.stop(); team(); set({ raid: raidView(c) }); keep(c); }); tracker.on('result', (c) => { keep(c); if (!quiet) toast(`${mapName(c.map)} · ${RES[c.result]}${c.by === 'ocr' ? ' (화면 글자로 확인)' : ''}`, ['survived', 'transit', 'run'].includes(c.result) ? 'good' : 'bad', 9000, { raid: c.id }); stopEyes(); });
tracker.on('done', (c) => { keep(c); stopEyes(); chase.stop(); team(); set({ raid: null }); if (!quiet && !c.result && c.t0) toast(`${mapName(c.map)} · 살았는지 확인하지 못했습니다. 프로그램에서 눌러 주세요.`, 'ask', 15000, { raid: c.id }); });
tracker.on('drop', () => { list.stop(); chase.stop(); team(); set({ raid: null }); }); tracker.on('watch', (c, why) => { if (!quiet) eyes(c, why); });
tracker.on('unknown', (id) => note('모르는 맵', id));
const RES = { survived: '생존', dead: '사망', mia: '실종', left: '이탈', run: '도주', transit: '다른 맵으로 이동' };
function goMap(k) { if (k && S.map !== k) set({ map: k, pos: null, est: null, trail: [] }); }
function position(p) {
  const map = S.raid?.map || S.map; if (!map) return; if (S.raid && !from && p.src !== 'demo' && S.raid.side !== 'scav') { from = startSide(map, p, S.raid.t0 ? ((p.t || Date.now()) - S.raid.t0) / 1000 : 0); if (from) set({ raid: { ...S.raid, from, fromKo: sideName(map, from) } }); } const pos = { x: p.x, y: p.y, z: p.z, yaw: p.yaw ?? S.pos?.yaw ?? 0, t: p.t || Date.now(), map, src: p.src || 'shot' };
  const T = S.trail, k = T.length - seg; if (seg) { const e = T.at(-1), dx = pos.x - e[0], dz = pos.z - e[1]; for (let i = 0; i < seg; i++) { const q = T[k + i], a = (i + 1) / seg; q[0] += dx * a; q[1] += dz * a; } } seg = 0; // 짐작하며 온 길을 정확한 자리에 맞춰 편다
  const l = T.at(-1); if (!l || Math.hypot(l[0] - pos.x, l[1] - pos.z) > 2) T.push([pos.x, pos.z, pos.y]); while (T.length > 600) T.shift(); set({ pos, trail: T }); if (p.src !== 'demo') { chase.fix({ ...pos, yaw: p.yaw ?? null }); friends.here({ x: pos.x, z: pos.z, y: pos.y, yaw: p.yaw ?? null, r: 2, level: null, t: pos.t, est: false }); } if (pos.src === 'shot' && !cfg.data.told.pos) saveCfg({ told: { pos: true } });
}

// 친구와 위치 나누기: 같은 코드를 넣은 사람끼리, 같은 판(게임 기록의 판 번호가 같을 때)에서만
let gameAt = 0; const friends = new Friends(ENV.NAVI_RELAY ? { servers: ENV.NAVI_RELAY.split(',') } : {}); friends.on('change', (v) => set({ friends: { ...v, colors: COLORS } }));
function team() { const c = tracker.cur; if (quiet) return; friends.play(c && !c.done && !c.over && /^\w{4,10}$/.test(c.id) ? { id: c.id, map: c.map } : null); }
function friendAct(d) {
  const f = cfg.data.friend, clean = (s) => String(s ?? '').trim().slice(0, 12), id = f.id || require('crypto').randomBytes(8).toString('hex'), color = f.color || COLORS[Math.floor(Math.random() * COLORS.length)], nm = d.name != null && clean(d.name) ? { name: clean(d.name) } : {};
  if (d.cmd === 'copy') { clipboard.writeText(f.code); return true; } if (d.cmd === 'join') { const code = okCode(d.code); if (!code) return { error: '코드가 맞지 않습니다. 열두 글자를 다시 확인해 주세요.' }; saveCfg({ friend: { on: true, code, id, color, ...nm } }); }
  else if (d.cmd === 'new') saveCfg({ friend: { on: true, code: newCode(), id, color, ...nm } }); else if (d.cmd === 'leave') saveCfg({ friend: { on: false, code: '' } }); else if (d.cmd === 'set') saveCfg({ friend: { ...('name' in d ? { name: clean(d.name) } : {}), ...(COLORS.includes(d.color) ? { color: d.color } : {}), ...('show' in d ? { show: !!d.show } : {}) } });
  friends.set(cfg.data.friend); return true;
}
// 위치 따라가기: 보이지 않는 창이 게임 화면을 작게 1초에 20번 보고 숫자만 보내온다. 그것으로 스크린샷 사이의 자리를 짐작한다.
let seg = 0; const chase = new Follow({ file: (k) => path.join(ROOT, 'maps', `${k}.tnm`), dir: path.join(DATA, 'follow'), know: cfg.data.follow.know });
function chaseOn(c, fresh) { if (!cfg.data.follow.on || !c || c.done || c.over || !c.t0) return; const L = fresh ? SPAWN[c.map]?.[c.side === 'scav' ? 'scav' : 'pmc'] || [] : []; seg = 0; chase.begin(c.id, c.map, L.map(([x, , z, yaw, level]) => ({ x, z, yaw, level }))).then(() => { const p = S.pos; if (p && p.src !== 'demo' && Date.now() - p.t < 3e4) chase.fix(p); }); }
chase.on('know', (k) => saveCfg({ follow: { know: k } })); chase.on('anchor', () => win.overlay.webContents.send('watch', { anchor: true })); chase.on('fixed', (r) => { if (r.off != null) note('따라가기', `${Math.round(r.far)} m 를 가는 동안 ${Math.round(r.off)} m 어긋남`); });
chase.on('est', (e) => { if (!e) { seg = 0; if (S.est) set({ est: null }); return; } const p = { est: e }; if (e.good && e.d > 1.5) friends.here({ x: e.x, z: e.z, y: e.d < 25 ? e.y : null, yaw: e.yaw, r: e.r, level: e.level, t: e.t, est: true }); if (e.good && e.d > 3) { const T = S.trail, l = T.at(-1); if (!l || Math.hypot(l[0] - e.x, l[1] - e.z) > 5) { T.push([e.x, e.z, 0]); seg++; while (T.length > 600) T.shift(); seg = Math.min(seg, T.length); p.trail = T; } } set(p); });
chase.on('watch', () => { eyeFails = 0; sendWatch(); }); let watchN = 0, watching = null, eyeFails = 0;
chase.on('filmed', () => { saveCfg({ follow: { film: false } }); note('시험 영상을 남김'); });
ipcMain.on('saw', (_, r) => { if (r?.film) { if (!chase.film(r)) win.overlay.webContents.send('watch', { film: false }); return; } if (r?.error || r?.end) { note('따라가기', r.error || '화면 받기가 끊김'); watching = null; if (chase.cur && ++eyeFails < 6) setTimeout(sendWatch, 3000 * eyeFails); return; } if (r?.cost) { S.cost = r.cost; if (ENV.NAVI_DEBUG) note('따라가기에 쓴 CPU', r.cost.join('% · 1초에 '), '장'); } if (watching) watching.at = Date.now(); chase.see(r); });
async function sendWatch() {
  const to = win.overlay.webContents, n = ++watchN; if (!chase.cur || !cfg.data.follow.on) { watching = null; return to.send('watch', null); }
  try {
    const r = await screenOf(); if (!r || n !== watchN) return; const { s, b, g, d } = r, k = 180 / g.h, w = Math.round((b.width * k) / 2) * 2, h = Math.round((b.height * k) / 2) * 2, x = Math.max(0, Math.round((g.x - b.x) * k)), y = Math.max(0, Math.round((g.y - b.y) * k)); const mask = [[0.42, 0.5, 1, 1]]; // 총이 가리는 자리
    if (cfg.data.overlay.on) { const o = win.overlay.getBounds(), a = d.bounds; mask.push([(o.x - a.x) / a.width, (o.y - a.y) / a.height, (o.x + o.width - a.x) / a.width, (o.y + o.height - a.y) / a.height]); }
    watching = { id: d.id, on: watchOk(), at: Date.now() }; to.send('watch', { id: s.id, w, h, x, y, vw: Math.min(w - x, Math.floor((g.w * k) / 4) * 4) & ~3, vh: Math.min(h - y, 180) & ~3, fov: S.game.fov || 60, mask, on: watching.on, film: !!cfg.data.follow.film });
  } catch (e) { note('따라가기', e); }
}
const watchOk = () => !front.ready || isGame(front.current()); // 게임이 맨 앞에 있을 때만 본다
// 게임이 있는 모니터와 그 안의 게임 자리
async function screenOf() {
  const d = gameDisplay(), src = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }), s = src.find((q) => q.display_id === String(d.id)) || src[0]; if (!s) return null;
  const b = screen.dipToScreenRect ? screen.dipToScreenRect(null, d.bounds) : { x: d.bounds.x * d.scaleFactor, y: d.bounds.y * d.scaleFactor, width: Math.round(d.bounds.width * d.scaleFactor), height: Math.round(d.bounds.height * d.scaleFactor) }; let g = lastGame?.rect; if (!g || g.w < 640 || g.x < b.x - 20 || g.y < b.y - 20 || g.x + g.w > b.x + b.width + 20) g = { x: b.x, y: b.y, w: b.width, h: b.height }; return { s, b, g, d };
}

// 탈출구 목록 읽기: 레이드가 시작되고 몇 분 동안만 화면 오른쪽 위를 1초에 한 번 본다. 읽고 나면 그만둔다.
const list = new ListReader(); const mine = (map, side) => (data.load(S.mode).maps[map]?.ex || []).filter((e) => e.f === 'shared' || e.f === (side === 'scav' ? 'scav' : 'pmc'));
function peek(ms) { const c = tracker.cur; if (!cfg.data.exits || !c || c.done || c.over || !c.t0) return false; return list.start(c.id, mine(c.map, c.side), ms); }
list.on('look', (J) => { const on = !!J; if (on !== S.peek.on || on) { set({ peek: on ? { on, until: J.until } : { on } }); win.layout(gameDisplay()); } sendLook(false); });
list.on('open', (o) => { const c = tracker.cur; if (!c) return; const first = !c.open; c.open = o; set({ raid: { ...S.raid, open: o } }); note('탈출구 목록', `${o.ids.length}/${o.rows}`, o.sure ? '다 읽음' : ''); if (o.sure || (first && o.ids.length >= o.rows)) toast(S.pos ? `이번 판 탈출구 ${o.ids.length}곳을 읽었습니다. 가장 가까운 곳으로 안내합니다.` : `이번 판 탈출구 ${o.ids.length}곳을 읽었습니다.`, 'good', 5000); });
ipcMain.on('seen', (_, r) => { if (r?.error) { note('화면 보기', r.error); return; } const R = list.seen(r); if (R && ENV.NAVI_DEBUG) note('목록 글자', JSON.stringify({ ...r, ...R }).slice(0, 600)); });
let lookN = 0; async function sendLook(wait) { // wait: 시작 셈을 하는 동안 화면과 글자 읽기를 미리 준비만 한다
  const J = list.job, n = ++lookN, to = win.overlay.webContents; if (!cfg.data.exits || (!J && !wait)) return to.send('look', null);
  try {
    const r = await screenOf(); if (!r || n !== lookN) return; const { s, b, g } = r;
    const x = Math.max(0, Math.round(g.x - b.x + g.w * 0.55)), y = Math.max(0, g.y - b.y); to.send('look', { id: s.id, w: b.width, h: b.height, wait: !!wait && !J, korean: !!J?.L.some((e) => /^[^a-z]*$/i.test(e.name)), crop: { x, y, w: Math.min(b.width - x, Math.round(g.w * 0.45)), h: Math.min(b.height - y, Math.round(g.h * 0.45)) } });
  } catch (e) { note('화면 보기', e); }
}

// 결과 화면의 글자 읽기: 레이드가 끝난 직후 몇 초 동안, 게임이 맨 앞에 있을 때만 화면을 찍어 글자를 본다. 사진은 저장하지 않는다.
let look = null, ocrN = 0; const ocrWait = new Map(); ipcMain.on('ocr', (_, id, t) => { ocrWait.get(id)?.(t); ocrWait.delete(id); });
const ocr = (png) => new Promise((ok) => { const id = ++ocrN; ocrWait.set(id, ok); win.overlay.webContents.send('ocr', id, png); setTimeout(() => { if (ocrWait.delete(id)) ok(null); }, 20000); });
function stopEyes() { if (look) { look.off = true; look.timers.forEach(clearTimeout); look = null; } }
function eyes(c, why) {
  if (!cfg.data.ocr || (look && (look.why === 'profile' || why === 'left'))) return; stopEyes(); const L = (look = { why, off: false, timers: [], busy: false, votes: {} });
  for (const ms of why === 'profile' ? [500, 1200, 2000, 3000, 4200, 5600, 7500, 10000, 13000, 17000, 22000] : [20000, 24000, 28000, 34000, 42000]) L.timers.push(setTimeout(async () => {
    if (L.off || L.busy) return; L.busy = true; try {
      if (front.ready && !isGame(front.current())) return; const t = await readScreen(); if (L.off || !t) return; const r = readResult(t); note('결과 화면', r ? `${r.result} ${r.word}` : '-', String(t).replace(/\s+/g, ' ').slice(0, 160)); if (!r) return;
      L.votes[r.result] = (L.votes[r.result] || 0) + (r.exact && r.word.length > 3 ? 2 : 1); if (L.votes[r.result] >= 2) tracker.setResult(c, r.result, 'ocr');
    } catch (e) { note('글자 읽기', e); } finally { L.busy = false; }
  }, ms));
}
async function readScreen() {
  const d = gameDisplay(), W = Math.round(d.size.width * d.scaleFactor), H = Math.round(d.size.height * d.scaleFactor); const src = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: W, height: H } });
  const s = src.find((q) => q.display_id === String(d.id)) || src[0]; if (!s || s.thumbnail.isEmpty()) return null; const z = s.thumbnail.getSize(); let im = s.thumbnail.crop({ x: Math.round(z.width * 0.12), y: 0, width: Math.round(z.width * 0.76), height: Math.round(z.height * 0.5) });
  const w = im.getSize().width; if (w > 1500) im = im.resize({ width: 1500, quality: 'good' }); const t = await ocr(im.toPNG()); return t?.text ?? (t?.error ? (note('글자 읽기', t.error), null) : null);
}

// ── 게임이 앞에 있는지 ───────────────────────────────
const isGame = (f) => !!f && /^escape\s?from\s?tarkov( \(live\))?$/i.test(f.title.trim()); let lastGame = null;
const gameDisplay = () => { try { if (lastGame?.rect) { const p = screen.screenToDipPoint ? screen.screenToDipPoint({ x: lastGame.rect.x + lastGame.rect.w / 2, y: lastGame.rect.y + lastGame.rect.h / 2 }) : { x: lastGame.rect.x, y: lastGame.rect.y }; return screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }); } } catch {} return screen.getPrimaryDisplay(); };
function tick() {
  const o = cfg.data.overlay, f = front.ready ? front.current() : null; if (isGame(f)) lastGame = f; const g = f ? isGame(f) : null;
  const raid = S.raid && ['loading', 'countdown', 'in'].includes(S.raid.state); let show = S.overlay.edit || S.overlay.big || (o.on && (o.when === 'always' || o.when === 'game' || raid)); if (show && g === false && !S.overlay.edit && o.when !== 'always') show = false; if (S.overlay.test > Date.now()) show = true;
  if (g) gameAt = Date.now(); friends.wake(!!S.raid || Date.now() - gameAt < 6e5 || (win.main.isVisible() && !win.main.isMinimized())); // 게임을 하거나 이 창을 보고 있을 때만 이어 둔다
  holdKeys(!front.ready || !!g || !!BrowserWindow.getFocusedWindow());
  win.showOverlay(show, gameDisplay()); const n = screen.getAllDisplays().length, apart = n > 1 && win.main.isVisible() && screen.getDisplayMatching(win.main.getBounds()).id !== gameDisplay().id; if (n !== S.screens.n || apart !== S.screens.apart) set({ screens: { n, apart } }); if (S.game.front !== g) set({ game: { ...S.game, front: g } });
  if (watching) { const on = g !== false; if (gameDisplay().id !== watching.id || (on && watching.on && Date.now() - watching.at > 15e3)) sendWatch(); else if (on !== watching.on) { watching.on = on; watching.at = Date.now(); win.overlay.webContents.send('watch', { on }); } }
}

// ── 단축키 ─────────────────────────────────────────
const DO = {
  overlay: () => { saveCfg({ overlay: { on: !cfg.data.overlay.on } }); tick(); }, zoom: () => { if (!cfg.data.overlay.on) return win.send('patch', { key: 'zoom' }); const Z = [60, 110, 200, 360], i = Z.findIndex((z) => z > cfg.data.overlay.zoom + 1); saveCfg({ overlay: { zoom: Z[i < 0 ? 0 : i] } }); },
  big: () => { if (!cfg.data.overlay.on && !S.overlay.big) return win.send('patch', { key: 'all' }); set({ overlay: { ...S.overlay, big: !S.overlay.big } }); win.layout(gameDisplay()); tick(); }, edit: () => edit(!S.overlay.edit), next: () => act('skip'),
};
// 레이드에 들어가지 않고도 게임 위에 뜨는지 15초 동안 보여 준다
let testT; function tryOverlay(map, ms = 15e3) { clearTimeout(testT); if (!S.map && map) set({ map }); set({ overlay: { ...S.overlay, test: Date.now() + ms } }); saveCfg({ overlay: { on: true }, told: { test: true } }); tick(); testT = setTimeout(() => { set({ overlay: { ...S.overlay, test: 0 } }); tick(); }, ms + 100); }
function edit(on) { set({ overlay: { ...S.overlay, edit: on } }); win.setEdit(on); tick(); if (!on && lastGame && front.ready) front.activate(lastGame.h); }
// 단축키는 게임이나 이 프로그램이 앞에 있을 때만 잡는다. 다른 프로그램에서 F7, F9 같은 키를 쓰는 데 걸리지 않게
let bound = false; function bindKeys() { globalShortcut.unregisterAll(); const K = {}; for (const [id, key] of Object.entries(cfg.data.keys)) { let ok = false; if (key) try { ok = globalShortcut.register(key, DO[id]); } catch {} K[id] = { key, ok: !key || ok }; } bound = true; if (JSON.stringify(K) !== JSON.stringify(S.keys)) set({ keys: K }); }
function holdKeys(on) { if (on === bound) return; if (on) bindKeys(); else { globalShortcut.unregisterAll(); bound = false; } }

// ── 화면에서 온 부탁 ───────────────────────────────
async function act(type, d = {}) {
  switch (type) {
    case 'ready': BOOT.confirm?.(); return true;
    case 'settings': { const k = d.keys; saveCfg(d); if (k) bindKeys(); if (d.overlay) { win.layout(gameDisplay()); tick(); } if (d.exits === false) list.stop(); if (d.follow && 'on' in d.follow) d.follow.on ? chaseOn(tracker.cur, false) : chase.stop(); if (d.follow && 'film' in d.follow) win.overlay.webContents.send('watch', { film: !!d.follow.film }); if ('logs' in d || 'shots' in d) await locate(); if ('autostart' in d) autostart(); return cfg.data; }
    case 'friend': return friendAct(d);
    case 'map': goMap(d.key); if (d.key) set({ map: d.key }); return true;
    case 'pick': { const q = qs(), i = q.picks.indexOf(d.quest); if (d.only) q.picks = [d.quest]; else if (d.on === false || (d.on == null && i >= 0)) q.picks = q.picks.filter((x) => x !== d.quest); else if (i < 0) q.picks.push(d.quest); if (d.clear) q.picks = []; quests.save(); set({ quest: q, plan: { ...S.plan, visited: S.raid ? S.plan.visited : [] } }); return true; }
    case 'status': { const q = qs(); if (d.status) q.status[d.quest] = { s: d.status, t: Date.now() }; else delete q.status[d.quest]; if (d.status !== 'active') q.picks = q.picks.filter((x) => x !== d.quest); quests.save(); set({ quest: q }); return true; }
    case 'obj': { const q = qs(); if (d.on) q.objs[d.id] = 1; else delete q.objs[d.id]; quests.save(); set({ quest: q }); return true; }
    case 'visit': { const v = new Set(S.plan.visited); d.on === false ? v.delete(d.id) : v.add(d.id); set({ plan: { ...S.plan, visited: [...v] } }); return true; }
    case 'skip': win.send('patch', { skip: Date.now() }); lan.send({ skip: Date.now() }); return true;
    case 'end': set({ plan: { ...S.plan, end: d.id ?? null, shut: (S.plan.shut || []).filter((x) => x !== d.id) } }); return true;
    case 'shut': { const v = new Set(S.plan.shut); d.on === false ? v.delete(d.id) : v.add(d.id); set({ plan: { ...S.plan, shut: [...v], end: S.plan.end === d.id ? 'auto' : S.plan.end } }); return true; }
    case 'target': { let L = S.plan.extra; if (d.remove) L = L.filter((x) => x.id !== d.remove); else if (d.clear) L = []; else L = [...L.filter((x) => x.id !== d.id), d].slice(-20); set({ plan: { ...S.plan, extra: L, visited: S.plan.visited.filter((x) => x !== d.id) } }); return true; }
    case 'raid': { const r = book.data.list.find((x) => x.id === d.id && (!d.t0 || x.t0 === d.t0)); if (!r) return false; if (d.remove) book.data.list = book.data.list.filter((x) => x !== r); else { if ('result' in d) { r.result = d.result; r.by = 'user'; } if ('side' in d) { r.side = d.side; r.by ||= 'user'; } if (tracker.cur?.id === r.id) { tracker.cur.result = r.result; tracker.cur.by = 'user'; } } book.save(); set({ raids: book.data.list }); return true; }
    case 'raidAdd': book.data.list.push({ id: 'u' + Date.now(), map: d.map, mode: S.mode, side: d.side || 'pmc', t0: d.t0 || Date.now(), t1: d.t0 || Date.now(), result: d.result, by: 'user' }); book.data.list.sort((a, b) => a.t0 - b.t0); book.save(); set({ raids: book.data.list }); return true;
    case 'scan': scan(true); return true;
    case 'overlay': if (d.cmd === 'test') tryOverlay(d.map, d.ms); else if (DO[d.cmd]) DO[d.cmd](); else if (d.cmd === 'done') edit(false); else if (d.cmd === 'size') win.resizeBy(d); else if (d.cmd === 'reset') { saveCfg({ overlay: { x: null, y: null, w: 330, h: 330 } }); win.layout(gameDisplay()); } return true;
    case 'update': if (d.cmd === 'restart') { quit(true); } else if (d.cmd === 'full') shell.openExternal(S.update.full?.url || 'https://github.com/pjwwww-ai/tarcov-update/releases/latest'); else if (d.cmd === 'install') updater.install(); else updater.check(false); return true;
    case 'exits': { const c = tracker.cur; if (!c?.t0 || c.over) return false; c.open = undefined; list.stop(); set({ raid: raidView(c) }); return peek(60e3); } // 탈출구 목록 다시 읽기
    case 'lan': await phone(d.on); return S.lan;
    case 'data': refresh(true); return true;
    case 'folder': { const r = await dialog.showOpenDialog(win.main, { title: d.what === 'logs' ? '타르코프가 깔린 폴더(또는 Logs 폴더)를 골라 주세요' : '스크린샷 폴더를 골라 주세요', properties: ['openDirectory'] }); if (r.canceled) return null; saveCfg({ [d.what]: r.filePaths[0] }); await locate(); return r.filePaths[0]; }
    case 'open': { const p = { shots: S.game.shots, logs: S.game.logs, data: DATA }[d.what]; if (p) shell.openPath(p); return !!p; }
    case 'link': { const u = String(d.url || ''); if (/^https:\/\/(github\.com|tarkov\.dev|reemr\.se|(www\.)?re3mr\.com|escapefromtarkov\.fandom\.com|creativecommons\.org)\//.test(u)) shell.openExternal(u); return true; }
    case 'demo': position({ ...d, src: 'demo' }); return true;
    case 'info': return { data: DATA, front: front.ready, frontError: front.error || null, runtime: BOOT.runtime || 0, electron: process.versions.electron, gpu: app.getGPUFeatureStatus(), shotDirs: dirs(), eye: S.cost || null, usage: app.getAppMetrics().map((m) => `${m.type} ${m.cpu.percentCPUUsage.toFixed(1)}% ${Math.round(m.memory.workingSetSize / 1024)}MB`) };
  } return null;
}

// ── 폴더 찾기, 지난 기록 ─────────────────────────────
const dirs = () => shotDirs(ENV.NAVI_SHOTS || cfg.data.shots, app.getPath('documents')); let logs = null;
async function locate() { logs = await findLogs(ENV.NAVI_LOGS || cfg.data.logs); set({ game: { ...S.game, logs } }); shots.setDirs(dirs); watcher.cur = null; }
const watcher = new LogWatcher(() => logs), shots = new ShotWatcher(dirs);
watcher.on('session', (s) => { quiet = true; tracker.cur = null; chase.stop(); set({ raid: null, game: { ...S.game, session: s.time } }); });
watcher.on('event', (e, old) => {
  if (e.t === 'quest') return questEvent(tracker.mode, e); if (e.t === 'settings') return gameSettings(e);
  tracker.feed(e); if (e.t === 'menu' && !old) goMenu();
});
watcher.on('caught', () => { quiet = Date.now() - (watcher.last || 0) > 6e5; const c = tracker.cur; if (c && !c.done && Date.now() - c.t > 4 * 36e5) tracker.drop(c); quiet = false; peek(60e3); chaseOn(tracker.cur, false); team(); if (book.data.scanned < 1) scan(false); else catchUp(); });
watcher.on('fail', (e) => note('기록 읽기', e)); const goMenu = () => {};
shots.on('dir', (d) => set({ game: { ...S.game, shots: d } })); shots.on('plain', () => toast('이 스크린샷에는 위치가 없습니다. 레이드 안에서 찍어야 합니다.', 'info', 4000));
shots.on('shot', (p) => { last = p; position(p); if (!tracker.cur?.open?.sure) peek(20e3); set({ game: { ...S.game, shotAt: Date.now() } }); if (cfg.data.cleanShots) setTimeout(() => shell.trashItem(p.file).catch((e) => note('정리', e)), 4000); });
function questEvent(mode, e) { const q = qs(mode), was = q.status[e.quest]; if (was && was.t >= e.time) return; q.status[e.quest] = { s: { started: 'active', failed: 'failed', finished: 'done' }[e.status], t: e.time }; if (e.status !== 'started') q.picks = q.picks.filter((x) => x !== e.quest); quests.save(); if (mode === S.mode) set({ quest: q }); }
function gameSettings(e) {
  if (e.what === 'graphics') { const m = e.data.FullScreenMode ?? e.data.DisplaySettings?.FullScreenMode; if (m != null) set({ game: { ...S.game, fs: m } }); }
  if (e.what === 'game') { const f = +e.data.FieldOfView; if (f >= 40 && f <= 90) set({ game: { ...S.game, fov: f } }); }
  if (e.what === 'control') { const b = (e.data.keyBindings || e.data.KeyBindings || []).find((k) => /screenshot/i.test(k.keyName)); if (b) set({ game: { ...S.game, shotKey: (b.variants || []).map((v) => (v.keyCode || []).join('+')).filter(Boolean) } }); }
}
let scanning = false;
async function scan(deep) { // 예전 판과 퀘스트 불러오기
  if (scanning || !logs) return; scanning = true; let n = 0; try {
    const all = await sessions(logs), cut = all.length > 40 && !deep ? all[all.length - 40].time : 0;
    for (const part of deep ? [{ deep: true, after: 0 }] : [{ deep: false, after: 0, upto: cut }, { deep: true, after: cut - 1 }]) for await (const h of history(logs, part)) { if (part.upto && h.session.time >= part.upto) break; if (h.session.name === watcher.cur) continue; n += old(h); set({ scan: { i: h.i, n: h.n, deep: part.deep, found: n } }); }
    book.data.scanned = Date.now(); book.save(); quests.save();
  } catch (e) { note('예전 기록', e); } finally { scanning = false; set({ scan: S.scan ? { ...S.scan, done: true } : null, quest: qs(), raids: book.data.list }); }
}
async function catchUp() { if (scanning || !logs) return; scanning = true; try { for await (const h of history(logs, { deep: true, after: book.data.scanned - 2 * 864e5 })) if (h.session.name !== watcher.cur) old(h); book.data.scanned = Date.now(); book.save(); set({ quest: qs(), raids: book.data.list }); } catch (e) { note('지난 기록', e); } finally { scanning = false; } }
function old(h) { const R = new RaidTracker(), L = book.data.list, F = []; R.on('raid', (c) => F.push(c)); for (const e of h.events) { if (e.t === 'quest') { const q = qs(R.mode), w = q.status[e.quest]; if (!w || w.t < e.time) q.status[e.quest] = { s: { started: 'active', failed: 'failed', finished: 'done' }[e.status], t: e.time }; } else R.feed(e); } let n = 0; for (const c of F) { if (!c.t0) continue; const r = record(c), i = L.findIndex((x) => x.id === r.id && x.map === r.map); if (i < 0) { L.push(r); n++; } else if (!L[i].result && r.result) L[i] = { ...L[i], ...r }; } if (n) L.sort((a, b) => a.t0 - b.t0); return n; }

// ── 업데이트, 휴대폰, 켜고 끄기 ──────────────────────
const updater = new Updater({ version: VERSION, runtime: BOOT.runtime || 1, versions: BOOT.versions || path.join(HOME, 'versions'), fetch: (u, o) => net.fetch(u, o), feed: ENV.NAVI_FEED }); updater.feedLocal = !!ENV.NAVI_FEED;
updater.on('state', (s) => { const { feed, ...x } = s; set({ update: x }); if (s.step === 'found' && !s.full && !S.raid && BOOT.versions) updater.install(); });
async function phone(on) { if (on) { try { const r = await lan.start(cfg.data.lan.port, cfg.data.lan.key); set({ lan: { on: true, urls: r.urls, clients: 0 } }); } catch (e) { set({ lan: { on: false, error: String(e.message || e) } }); } } else { await lan.stop(); set({ lan: { on: false } }); } saveCfg({ lan: { on: !!on } }); }
lan.on('clients', (n) => set({ lan: { ...S.lan, clients: n } }));
const autostart = () => { if (process.platform === 'win32' && app.isPackaged) app.setLoginItemSettings({ openAtLogin: cfg.data.autostart, args: ['--hidden'] }); };
let quitting = false; function quit(again) { quitting = true; chase.stop(); friends.stop(); cfg.flush(); quests.flush(); book.flush(); if (again) app.relaunch({ args: process.argv.slice(1).filter((a) => a !== '--hidden') }); app.exit(0); }
const calm = () => { try { for (const m of app.getAppMetrics()) os.setPriority(m.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {} }; // 게임에 양보한다

app.on('second-instance', () => win?.open()); app.on('window-all-closed', () => {}); app.on('before-quit', () => { if (!quitting) quit(); });
app.whenReady().then(async () => {
  session.defaultSession.setSpellCheckerLanguages([]); session.defaultSession.setSpellCheckerEnabled(false);   // 맞춤법 사전을 인터넷에서 받지 않게
  protocol.handle('navi', async (req) => { const u = new URL(req.url), f = u.hostname === 'app' ? await serve(u.pathname, u.searchParams) : null; return f ? new Response(f.body, { headers: { 'Content-Type': f.type, ...(f.csp ? { 'Content-Security-Policy': f.csp } : {}) } }) : new Response('', { status: 404 }); });
  front.load([path.join(process.resourcesPath || '', 'native'), ENV.NAVI_NATIVE || ''].filter(Boolean));
  ipcMain.handle('get', () => S); ipcMain.handle('act', (_, t, d) => act(t, d));
  win = makeWindows({ ROOT, cfg, S, saveCfg, note, onClose: () => { if (!cfg.data.tray) quit(); else if (!cfg.data.trayTold) { saveCfg({ trayTold: true }); win.tray?.displayBalloon?.({ title: '타르코프 내비', content: '창을 닫아도 계속 켜져 있습니다. 끄려면 오른쪽 아래 아이콘을 눌러 주세요.' }); } }, quit: () => quit(), toggle: () => DO.overlay(), hidden: process.argv.includes('--hidden') });
  S.data = { at: data.load(S.mode).at, mode: S.mode, busy: false, v: 1 }; bindKeys(); friends.set(cfg.data.friend); let metT; screen.on('display-metrics-changed', () => { win.layout(gameDisplay()); clearTimeout(metT); metT = setTimeout(() => watching && sendWatch(), 1500); });
  await locate(); shots.start(); watcher.start(); setInterval(tick, 400); setInterval(calm, 30e3); setTimeout(calm, 4000);
  setTimeout(() => { refresh(); updater.check(true); }, ENV.NAVI_FEED ? 1500 : 6000); setInterval(() => { updater.check(true); refresh(); }, 3 * 36e5); if (cfg.data.lan.on) phone(true); autostart();
  note('시작', VERSION, `런타임 ${BOOT.runtime || '-'}`, `앞창 확인 ${front.ready}`, `기록 ${logs}`);
});
