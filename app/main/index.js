'use strict';
// 프로그램의 중심. 게임 기록과 스크린샷 이름을 읽어 상태를 만들고, 큰 창·게임 위 작은 창·휴대폰 화면에 나눠 준다.
const { app, BrowserWindow, ipcMain, protocol, screen, globalShortcut, Tray, Menu, nativeImage, shell, dialog, clipboard, utilityProcess, net, powerMonitor, session } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const ROOT = path.join(__dirname, '..'), BOOT = global.naviBoot || {}, ENV = process.env, VERSION = require('../package.json').version;
const HOME = ENV.NAVI_HOME || path.join(ENV.LOCALAPPDATA || app.getPath('appData'), 'TarkovNavi'), DATA = path.join(HOME, 'data');
fs.mkdirSync(DATA, { recursive: true }); app.setPath('userData', path.join(DATA, 'web')); app.setName('타르코프 내비'); app.setAppUserModelId('kr.tarkovnavi.app');
const note = (...a) => { try { const f = path.join(DATA, 'log.txt'); try { if (fs.statSync(f).size > 1e6) fs.renameSync(f, f + '.old'); } catch {} fs.appendFileSync(f, `${new Date().toISOString()} ${a.map((x) => (x instanceof Error ? x.stack : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`); } catch {} if (ENV.NAVI_DEBUG) console.log(...a); };
process.on('uncaughtException', (e) => note('오류', e)); process.on('unhandledRejection', (e) => note('오류', e instanceof Error ? e : String(e)));
if (!app.requestSingleInstanceLock()) { app.exit(0); return; }

const { settingsFile, merge, JsonFile } = require('./settings'); const { findLogs, shotDirs, snips } = require('./paths'); const { LogWatcher, history, sessions } = require('./logwatch'); const { RaidTracker, record, readResult, stats, wipe, unwipe } = require('./raids');
const { ShotWatcher } = require('./shots'); const { Updater, cmp } = require('./updater'); const { Data } = require('./data'); const { Wiki } = require('./wiki'); const { Book } = require('./quests'); const { missed, startSide, sideName } = require('./exits'); const { ListReader, usable, whose } = require('./exitlist'); const { Follow } = require('./follow'); const { Views } = require('./views'); const { Pace } = require('./pace'); const { Friends, COLORS, newCode, okCode } = require('./friends'); const SPAWN = require('./spawns.json'); const { Sight } = require('./sight'); const { Lan } = require('./lan'); const front = require('./front'); const { mapName, mapKey } = require('./maps'); const { makeWindows } = require('./windows');

const cfg = settingsFile(DATA), quests = new JsonFile(path.join(DATA, 'quests.json'), { modes: {}, scanned: 0 }), book = new JsonFile(path.join(DATA, 'raids.json'), { list: [], scanned: 0, from: 0, gone: null }); // from: 기록을 초기화한 때. 그 전에 끝난 판은 다시 읽어 오지 않는다. gone: 초기화하며 치워 둔 판들
if (book.data.gone && Date.now() - book.data.gone.t > 7 * 864e5) { book.data.gone = null; book.save(); }
const qs = (m = S.mode) => (quests.data.modes[m] ||= { status: {}, objs: {}, picks: [] });

if (!cfg.data.ran) { cfg.data.ran = VERSION; cfg.save(); } const NEWS = require('../news.json'); // 새로 깐 사람에게는 바뀐 점을 보여 주지 않는다
const S = { ver: VERSION, news: { open: cmp(VERSION, cfg.data.ran) > 0, notes: NEWS.notes }, now: Date.now(), settings: cfg.data, mode: 'regular', game: { logs: null, shots: null, session: null, live: false, fs: null, shotKey: null, snip: null, win: null }, map: null, soon: null, pos: null, est: null, trail: [], raid: null, plan: { visited: [], shut: [], extra: [], end: 'auto' }, quest: null, raids: null, update: { step: 'idle' }, keys: {}, lan: { on: false, clients: 0 }, overlay: { big: false, edit: false }, peek: { on: false }, friends: { step: 'none', list: [], colors: COLORS }, screens: { n: 1, apart: false }, blind: null, toast: null, data: { at: 0, busy: false }, scan: null };
const gone = () => (book.data.gone ? { n: book.data.gone.list.length, t: book.data.gone.t } : null), past = (c, end) => (c.t1 || end) < book.data.from;
S.quest = qs(); S.raids = book.data.list; S.gone = gone();
let win = null; const lan = new Lan({ serve, state: () => pub(S), act: (t, d) => (['map', 'pick', 'visit', 'end', 'shut', 'obj', 'target', 'skip', 'mine'].includes(t) ? act(t, d) : null) });
const pub = (s) => { const o = { ...s }; if (o.settings) o.settings = { ...o.settings, lan: { ...o.settings.lan, key: undefined }, friend: undefined }; return o; }; // 휴대폰에는 열쇠와 친구 코드를 보내지 않는다
function set(p) { Object.assign(S, p); win?.send('patch', { ...p, now: Date.now() }); lan.send({ ...pub(p), now: Date.now() }); }
const toast = (text, kind = 'info', ms = 6000, more) => set({ toast: { text, kind, id: Date.now(), ms, ...more } });
const saveCfg = (p) => { cfg.data = merge(cfg.data, p); cfg.save(); set({ settings: cfg.data }); };

// ── 화면 파일 내주기 (창과 휴대폰이 함께 쓴다) ─────────────
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2', json: 'application/json; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', wasm: 'application/wasm', tnm: 'application/octet-stream', gz: 'application/octet-stream', txt: 'text/plain; charset=utf-8' };
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'";
async function serve(p, q) {
  const m = /^[\w-]{1,20}$/.test(q?.get('m') || '') ? q.get('m') : S.mode, json = (o) => ({ type: TYPES.json, body: Buffer.from(JSON.stringify(o)) });
  if (p === '/data/quests.json') return json({ ...data.load(m), quests: tasks.list(m), wiki: wiki.load().at }); if (p === '/data/quest.json') return json(tasks.one(m, q?.get('id')));
  if (p === '/wiki/pic') return wiki.pic(q?.get('f')).catch((e) => (note('위키 사진', e), null)); // 위키 퀘스트 쪽에 있는 사진만
  const rel = path.posix.normalize(decodeURIComponent(p)).replace(/^\/+/, ''); if (!/^(ui|maps)\//.test(rel) || rel.includes('..') || rel.includes('\\') || rel.includes('\0')) return null;
  try { const body = await fs.promises.readFile(path.join(ROOT, ...rel.split('/'))); const ext = rel.split('.').pop(); return { type: TYPES[ext] || 'application/octet-stream', body, csp: ext === 'html' ? CSP : null }; } catch { return null; }
}
protocol.registerSchemesAsPrivileged([{ scheme: 'navi', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

// ── 자료 ──────────────────────────────────────────
const data = new Data({ dir: DATA, bundled: path.join(ROOT, 'data'), fetch: (u, o) => net.fetch(u, o) }), wiki = new Wiki({ dir: DATA, seed: path.join(ROOT, 'data', 'wiki.json.gz'), fetch: (u, o) => net.fetch(u, o) }), tasks = new Book({ data, wiki, dir: path.join(ROOT, 'data') });
// 위키의 퀘스트 글은 일주일에 한 번, 레이드가 아닐 때 받는다. 레이드 때문에 미뤘으면 끝나고 받는다
let owe = false; const pay = () => setTimeout(() => owe && wikiUp(), 15e3);
async function wikiUp(force) { owe = !!S.raid; if (owe) return; try { if (await wiki.refresh(tasks.titles(S.mode), force)) { note('위키', `퀘스트 ${Object.keys(wiki.load().pages).length}쪽을 받음`); set({ data: { ...S.data, v: Date.now() } }); } } catch (e) { note('위키', e); } }
async function refresh(force) { if (S.data.busy) return; const mode = S.mode; set({ data: { ...S.data, busy: true, error: null } }); try { await data.refresh(mode, force); set({ data: { at: data.load(mode).at, mode, busy: false, v: Date.now() } }); } catch (e) { note('자료', e); set({ data: { at: data.load(mode).at, mode, busy: false, error: force ? '자료 서버에 닿지 못했습니다. 저장된 자료를 씁니다.' : null, v: S.data.v } }); } await wikiUp(force); }
function setMode(m) { if (S.mode === m) return; set({ mode: m, quest: qs(m), data: { at: data.load(m).at, mode: m, busy: false, v: Date.now() } }); refresh(); }

// ── 레이드 ─────────────────────────────────────────
const tracker = new RaidTracker(); let quiet = true;
function keep(c) { if (c.drill) return; const r = record(c), L = book.data.list, i = L.findIndex((x) => x.id === r.id && x.map === r.map && Math.abs((x.t0 || 0) - (r.t0 || 0)) < 6e4); if (i >= 0) { if (L[i].by === 'user') { r.result = L[i].result; r.by = 'user'; r.side = L[i].side; } L[i] = { ...L[i], ...r }; } else if (r.t0 && !past(r, Date.now())) { L.push(r); L.sort((a, b) => a.t0 - b.t0); } book.save(); set({ raids: L }); }
let from = null; // 출발한 쪽. 쪽마다 열리는 탈출구가 다르다
const raidView = (c) => (c && !c.done ? { from, fromKo: sideName(c.map, from), id: c.id, map: c.map, loc: c.loc, side: c.side, t: c.t, t0: c.t0, state: c.state, group: c.group, online: c.online, drill: c.drill, open: c.open } : null);
tracker.on('mode', (m) => setMode(m)); tracker.on('hint', (k) => { if (!quiet) coming(k); }); tracker.on('calm', () => { if (S.soon) set({ soon: null }); });
function coming(k) { goMap(k); set({ soon: { map: k, t: Date.now() } }); note('맵을 불러오는 중', k); } // 게임이 맵을 불러오기 시작하면 창도 바로 그 맵을 편다
let last = null; // 마지막으로 찍은 위치. 게임 기록보다 사진이 먼저 보일 때가 있어, 방금 찍은 것이면 새 판의 위치로 쓴다
tracker.on('raid', (c) => { list.stop(); chase.stop(); team(); from = null; goMap(c.map); if (!quiet) note('레이드', c.map, c.mode, c.online === false ? '이 컴퓨터에서 여는 판' : c.online ? '서버에서 여는 판' : '여는 곳 모름'); set({ soon: null, raid: raidView(c), pos: null, est: null, trail: [], plan: { ...S.plan, visited: [], shut: [] } }); if (last && Date.now() - last.t < 4e3) position(last); });
tracker.on('change', (c) => { set({ raid: raidView(c) }); if (!quiet && c.state === 'countdown' && cfg.data.exits) win.overlay.webContents.send('list', null); }); // 시작 셈을 하는 동안 글자 읽기를 미리 불러 둔다
tracker.on('start', (c) => { set({ raid: raidView(c) }); if (!quiet) { note('레이드 시작', c.map, c.side || '', S.game.front ? '게임이 앞에 있음' : '다른 창이 앞에 있음', S.game.shots ? '' : '스크린샷 폴더 없음'); keep(c); peek(180e3); chaseOn(c, true); } });
tracker.on('pos', (p) => position({ ...p, yaw: null, src: 'log' }));
tracker.on('end', (c) => { list.stop(); chase.stop(); team(); set({ raid: raidView(c) }); keep(c); if (!quiet) note('레이드 끝', c.map, c.t0 ? `${Math.round((c.t1 - c.t0) / 6e3) / 10}분` : '', `찍은 위치 ${shotN}번`); shotN = 0; if (taken.size) sweep(2e4); }); tracker.on('result', (c) => { keep(c); if (!quiet) toast(`${mapName(c.map)} · ${RES[c.result]}${c.by === 'ocr' ? ' (화면 글자로 확인)' : ''}`, ['survived', 'transit', 'run'].includes(c.result) ? 'good' : 'bad', 9000, { raid: c.id }); stopEyes(); });
tracker.on('done', (c) => { keep(c); stopEyes(); chase.stop(); team(); set({ raid: null }); pay(); if (!quiet && !c.result && c.t0 && !c.drill) toast(`${mapName(c.map)} · 살았는지 확인하지 못했습니다. 프로그램에서 눌러 주세요.`, 'ask', 15000, { raid: c.id }); });
tracker.on('drop', () => { list.stop(); chase.stop(); team(); set({ raid: null }); pay(); }); tracker.on('watch', (c, why) => { if (!quiet && !c.drill) eyes(c, why); });
tracker.on('unknown', (id) => note('모르는 맵', id));
const RES = { survived: '생존', dead: '사망', mia: '실종', left: '이탈', run: '도주', transit: '다른 맵으로 이동' };
function goMap(k) { if (k && S.map !== k) set({ map: k, pos: null, est: null, trail: [] }); }
function sided(map, p, sec) { if (!S.raid || from || S.raid.side === 'scav') return; from = startSide(map, p, sec); if (from) set({ raid: { ...S.raid, from, fromKo: sideName(map, from) } }); } // 어느 쪽에서 출발했는지
function position(p) {
  const map = S.raid?.map || S.map; if (!map) return; if (p.src !== 'demo') sided(map, p, S.raid?.t0 ? ((p.t || Date.now()) - S.raid.t0) / 1000 : 0); const pos = { x: p.x, y: p.y, z: p.z, yaw: p.yaw ?? (p.src === 'hand' && S.est?.good ? S.est.yaw : S.pos?.yaw) ?? 0, t: p.t || Date.now(), map, src: p.src || 'shot' };
  const T = S.trail, k = T.length - seg; if (seg) { const e = T.at(-1), dx = pos.x - e[0], dz = pos.z - e[1]; for (let i = 0; i < seg; i++) { const q = T[k + i], a = (i + 1) / seg; q[0] += dx * a; q[1] += dz * a; } } seg = 0; // 짐작하며 온 길을 정확한 자리에 맞춰 편다
  const l = T.at(-1); if (!l || Math.hypot(l[0] - pos.x, l[1] - pos.z) > 2) T.push([pos.x, pos.z, pos.y]); while (T.length > 600) T.shift(); set({ pos, trail: T }); if (p.src !== 'demo') { chase.fix({ ...pos, yaw: p.yaw ?? null, r: p.r }); friends.here({ x: pos.x, z: pos.z, y: pos.y, yaw: p.yaw ?? null, r: p.r || 2, level: null, t: pos.t, est: false }); } if (pos.src === 'shot' && !cfg.data.told.pos) saveCfg({ told: { pos: true } });
}

// 친구와 위치 나누기: 같은 코드를 넣은 사람끼리, 같은 판(게임 기록의 판 번호가 같을 때)에서만
let gameAt = 0; const friends = new Friends(ENV.NAVI_RELAY ? { servers: ENV.NAVI_RELAY.split(',') } : {}); friends.on('change', (v) => set({ friends: { ...v, colors: COLORS } }));
// 한 조로 들어온 친구가 시작한 자리를 알면 내 자리도 안다
const pal = (h) => { if (S.raid?.group && S.raid.side !== 'scav') chase.near(h); }; friends.on('home', pal);
function team() { const c = tracker.cur; if (quiet) return; friends.play(c && !c.done && !c.over && /^\w{4,10}$/.test(c.id) ? { id: c.id, map: c.map } : null); }
function friendAct(d) {
  const f = cfg.data.friend, clean = (s) => String(s ?? '').trim().slice(0, 12), id = f.id || require('crypto').randomBytes(8).toString('hex'), color = f.color || COLORS[Math.floor(Math.random() * COLORS.length)], nm = d.name != null && clean(d.name) ? { name: clean(d.name) } : {};
  if (d.cmd === 'copy') { clipboard.writeText(f.code); return true; } if (d.cmd === 'join') { const code = okCode(d.code); if (!code) return { error: '코드가 맞지 않습니다. 열두 글자를 다시 확인해 주세요.' }; saveCfg({ friend: { on: true, code, id, color, ...nm } }); }
  else if (d.cmd === 'new') saveCfg({ friend: { on: true, code: newCode(), id, color, ...nm } }); else if (d.cmd === 'leave') saveCfg({ friend: { on: false, code: '' } }); else if (d.cmd === 'set') saveCfg({ friend: { ...('name' in d ? { name: clean(d.name) } : {}), ...(COLORS.includes(d.color) ? { color: d.color } : {}), ...('show' in d ? { show: !!d.show } : {}) } });
  friends.set(cfg.data.friend); return true;
}
// 화면 보기: 보조 프로세스(eyes.js)가 게임이 맨 앞에 있고 볼 것이 있을 때만 게임 화면을 본다.
const sight = new Sight(() => utilityProcess.fork(path.join(__dirname, 'eyes.js'), [front.file || ''], { serviceName: '타르코프 내비 눈', stdio: 'ignore' })); let sawAs = '';
sight.on('ready', ({ ready: r }) => { const t = JSON.stringify(r); if (t !== sawAs) note('화면 보기', (sawAs = t)); if (S.blind) set({ blind: null }); }); sight.on('fell', (code) => note('화면 보기가 꺼짐', String(code))); sight.on('fail', ({ fail, n }) => { note('화면 보기', fail, `${n}번째`); if (n >= 10 && !S.blind) { set({ blind: fail }); toast('게임 화면을 받지 못해 따라가기와 화면 읽기를 쉽니다. 스크린샷을 찍으면 위치는 그대로 나옵니다.', 'info', 9000); } });

// 위치 따라가기: 화면을 작게 1초에 20번 본 숫자로 스크린샷 사이의 자리를 짐작한다.
let seg = 0; const views = new Views({ file: path.join(DATA, 'views.json.gz') }), chase = new Follow({ file: (k) => path.join(ROOT, 'maps', `${k}.tnm`), dir: path.join(DATA, 'follow'), know: cfg.data.follow.know, views });
chase.on('start', (p) => { sided(p.map, p, 0); toast(`${p.pal ? `같이 시작한 ${p.pal}의 자리로 내 위치를 잡았습니다.` : '전에 본 시작 화면이라 위치를 바로 잡았습니다.'} 다르면 스크린샷 키를 눌러 주세요.`, 'good', 9000); note('시작한 자리', p.pal ? '친구 자리로 앎' : `화면으로 알아봄 ${p.c.toFixed(2)}`); }); chase.on('home', (h) => friends.home(h)); chase.on('learned', () => set({ looks: views.size }));
function chaseOn(c, fresh) { if (!cfg.data.follow.on || !c || c.done || c.over || !c.t0) return; const L = fresh ? SPAWN[c.map]?.[c.side === 'scav' ? 'scav' : 'pmc'] || [] : []; seg = 0; chase.begin(c.id, c.map, L.map(([x, y, z, yaw, level]) => ({ x, y, z, yaw, level })), fresh && cfg.data.follow.first).then(() => { const p = S.pos; if (p && p.src !== 'demo' && Date.now() - p.t < (fresh ? 8e3 : 3e4)) chase.fix(p); else for (const w of friends.same()) if (w.st) pal({ ...w.st, name: w.n }); }); }
chase.on('know', (k) => saveCfg({ follow: { know: k } })); chase.on('anchor', () => sight.tell({ anchor: true })); chase.on('fixed', (r) => { if (r.off != null) note('따라가기', `${Math.round(r.far)} m 를 가는 동안 ${Math.round(r.off)} m 어긋남`); });
chase.on('est', (e) => { if (!e) { seg = 0; if (S.est) set({ est: null }); return; } const p = { est: e }; if (e.good && (e.d > 1.5 || e.seen)) friends.here({ x: e.x, z: e.z, y: e.d < 25 ? e.y : null, yaw: e.yaw, r: e.r, level: e.level, t: e.t, est: true }); if (e.good && e.d > 3) { const T = S.trail, l = T.at(-1); if (!l || Math.hypot(l[0] - e.x, l[1] - e.z) > 5) { T.push([e.x, e.z, 0, e.level]); seg++; while (T.length > 600) T.shift(); seg = Math.min(seg, T.length); p.trail = T; } } set(p); });
// 게임 프레임 지킴이: 가만히 서 있는 동안 잠깐씩 쉬어 보며 이 프로그램이 게임 프레임을 얼마나 떨어뜨리는지 잰다. 재는 동안 지도도 같이 그리거나 같이 쉰다
const pace = new Pace(cfg.data.follow.pace, VERSION, ENV.NAVI_PACE ? +ENV.NAVI_PACE : undefined); set({ pace: 0, fps: pace.last, ease: pace.lv }); pace.on('mode', (m) => { set({ pace: m }); watch(); }); pace.on('know', (k) => { cfg.data.follow.pace = k; cfg.save(); set({ fps: k.last, ease: k.lv }); });
pace.on('ease', (l) => { toast(`게임 프레임이 ${Math.round(l.d)} 떨어져서, 레이드 중에는 지도를 덜 자주 그리도록 바꿨습니다.`, 'info', 9000); note('게임 프레임', JSON.stringify(l)); });
let cost = null, costs = []; chase.on('watch', (on) => { if (costs.length) { const m = (i) => Math.round(costs.reduce((a, c) => a + c[i], 0) / costs.length); note('화면 보기 평균', `CPU 한 개의 ${m(0)}%, 1초에 ${m(1)}장 재고 ${m(2)}장 베낌, 꺼내기까지 ${m(3)} ms`); costs = []; } sight.falls = 0; on ? pace.begin(chase.cur.map) : pace.end(); watch(); }); sight.on('look', (m) => chase.look(m.look)); sight.on('saw', ({ saw: r }) => { if (r.cost) { cost = r.cost; costs.push(r.cost); if (ENV.NAVI_DEBUG) note('화면 보기에 쓴 CPU', JSON.stringify(r.cost)); } if (!cfg.data.follow.film) pace.feed(r); delete r.f; delete r.at; delete r.hz; chase.see(r); });
sight.on('film', (m) => win.overlay.webContents.send('film', m)); ipcMain.on('filmed', (_, r) => chase.film(r)); chase.on('filmed', () => { saveCfg({ follow: { film: false } }); win.overlay.webContents.send('film', null); watch(); note('시험 영상을 남김'); });
function watch() {
  if (!chase.cur || !cfg.data.follow.on) return sight.set({ watch: null }); const mask = [[0.42, 0.5, 1, 1]]; // 총이 가리는 자리
  if (cfg.data.overlay.on) { const o = win.overlay.getBounds(), a = gameDisplay().bounds; mask.push([(o.x - a.x) / a.width, (o.y - a.y) / a.height, (o.x + o.width - a.x) / a.width, (o.y + o.height - a.y) / a.height]); } sight.set({ watch: { fov: S.game.fov || 60, mask, film: !!cfg.data.follow.film, first: chase.cur.first, step: pace.step, copy: pace.copy } });
}

// 탈출구 목록 읽기: 레이드가 시작되고 몇 분 동안만 화면 오른쪽 위를 1초에 한 번 본다. 읽고 나면 그만둔다.
const list = new ListReader(); const exOf = (map) => data.load(S.mode).maps[map]?.ex || [], mine = (map, side) => usable(exOf(map), side);
function peek(ms) { const c = tracker.cur; if (!cfg.data.exits || !c || c.done || c.over || !c.t0) return false; return list.start(c.id, mine(c.map, c.side), ms); }
list.on('look', (J) => { const on = !!J; if (on !== S.peek.on || on) { set({ peek: on ? { on, until: J.until } : { on } }); win.layout(gameDisplay()); if (cfg.data.overlay.on) watch(); } sight.set({ list: J && cfg.data.exits ? { x: 0.55, y: 0, w: 0.45, h: 0.45 } : null }); });
list.on('open', (o) => { const c = tracker.cur; if (!c) return; const first = !c.open, w = !c.side && o.ids.length >= Math.min(2, o.rows) && whose(exOf(c.map), o.ids); if (w) { c.side = w; const L = mine(c.map, w); list.narrow(L); o = { ...o, ids: o.ids.filter((id) => L.some((e) => e.id === id)) }; note('탈출구 이름으로 어느 쪽인지 앎', w); keep(c); } c.open = o; const gone = missed(exOf(c.map), o, S.plan.end); set({ raid: { ...S.raid, side: c.side, open: o }, ...(gone ? { plan: { ...S.plan, end: 'auto' } } : {}) }); if (gone) note('골라 둔 탈출구가 목록에 없어 가까운 곳으로 바꿈'); note('탈출구 목록', `${o.ids.length}/${o.rows}`, o.sure ? '다 읽음' : ''); if (gone) toast(`골라 두신 탈출구(${gone.name})가 이번 판 목록에 없어서, 열려 있는 가까운 탈출구로 안내합니다.`, 'info', 9000); else if (o.sure || (first && o.ids.length >= o.rows)) toast(S.pos ? `이번 판 탈출구 ${o.ids.length}곳을 읽었습니다. 가장 가까운 곳으로 안내합니다.` : `이번 판 탈출구 ${o.ids.length}곳을 읽었습니다.`, 'good', 5000); });
sight.on('list', ({ list: o }) => win.overlay.webContents.send('list', { ...o, both: o.sure || !!list.job?.L.some((e) => /^[^a-z]*$/i.test(e.name)) })); // 한글 이름이 있는 맵은 한국어로도 읽는다
ipcMain.on('seen', (_, r) => { sight.tell({ next: true }); if (r?.error) { note('화면 보기', r.error); return; } const R = list.seen(r); if (R && ENV.NAVI_DEBUG) note('목록 글자', JSON.stringify({ ...r, ...R }).slice(0, 600)); });

// 결과 화면의 글자 읽기: 레이드가 끝난 직후 몇 초 동안, 게임이 맨 앞에 있을 때만 화면을 찍어 글자를 본다. 사진은 저장하지 않는다.
let look = null, ocrN = 0; const ocrWait = new Map(); ipcMain.on('ocr', (_, id, t) => { ocrWait.get(id)?.(t); ocrWait.delete(id); });
const ocr = (o) => new Promise((ok) => { const id = ++ocrN; ocrWait.set(id, ok); win.overlay.webContents.send('ocr', id, o); setTimeout(() => { if (ocrWait.delete(id)) ok(null); }, 20000); });
function stopEyes() { if (look) { look.off = true; look.timers.forEach(clearTimeout); look = null; } sight.set({ page: null }); }
function eyes(c, why) {
  if (!cfg.data.ocr || (look && (look.why === 'profile' || why === 'left'))) return; stopEyes(); const L = (look = { why, off: false, timers: [], busy: false, votes: {} }), at = why === 'profile' ? [500, 1200, 2000, 3000, 4200, 5600, 7500, 10000, 13000, 17000, 22000] : [20000, 24000, 28000, 34000, 42000];
  L.timers.push(setTimeout(() => !L.off && sight.set({ page: { x: 0.12, y: 0, w: 0.76, h: 0.5 } }), at[0] - 500), setTimeout(() => !L.off && stopEyes(), at.at(-1) + 9000)); for (const ms of at) L.timers.push(setTimeout(async () => {
    if (L.off || L.busy) return; L.busy = true; try {
      if (front.ready && !isGame(front.current())) return; const t = await readScreen(); if (L.off || !t) return; const r = readResult(t); note('결과 화면', r ? `${r.result} ${r.word}` : '-', String(t).replace(/\s+/g, ' ').slice(0, 160)); if (!r) return;
      L.votes[r.result] = (L.votes[r.result] || 0) + (r.exact && r.word.length > 3 ? 2 : 1); if (L.votes[r.result] >= 2) tracker.setResult(c, r.result, 'ocr');
    } catch (e) { note('글자 읽기', e); } finally { L.busy = false; }
  }, ms));
}
const readScreen = async () => { const p = await sight.ask(), t = p && (await ocr({ w: p.w, h: p.h, data: p.data })); return t?.text ?? (t?.error ? (note('글자 읽기', t.error), null) : null); };

// ── 게임이 앞에 있는지 ───────────────────────────────
const isGame = (f) => front.isGame(f), gameWin = () => front.find(['EscapeFromTarkov'], ['Escape from Tarkov', 'UnityWndClass']); let lastGame = null, looked = 0;
const gameDisplay = () => { try { if (lastGame?.rect) { const p = screen.screenToDipPoint ? screen.screenToDipPoint({ x: lastGame.rect.x + lastGame.rect.w / 2, y: lastGame.rect.y + lastGame.rect.h / 2 }) : { x: lastGame.rect.x, y: lastGame.rect.y }; return screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }); } } catch {} return screen.getPrimaryDisplay(); };
// 게임 창이 어느 모니터에 있는지. 처음 찾았을 때와 옮겨 갔을 때만 적어 둔다
function found(r) {
  if (!r || r.w < 300) return; const d = gameDisplay(), A = screen.getAllDisplays(), xs = A.map((q) => q.bounds.x), ys = A.map((q) => q.bounds.y), side = A.length < 2 ? '' : d.bounds.x > Math.min(...xs) ? (d.bounds.x < Math.max(...xs) ? '가운데' : '오른쪽') : d.bounds.x < Math.max(...xs) ? '왼쪽' : d.bounds.y > Math.min(...ys) ? '아래쪽' : '위쪽', w = { w: r.w, h: r.h, side };
  if (JSON.stringify(w) !== JSON.stringify(S.game.win)) { note('게임 창을 찾음', `${r.w}×${r.h} 자리 ${r.x},${r.y}`, `모니터 ${A.length}대${side ? ` 가운데 ${side}` : ''}`, `배율 ${d.scaleFactor}`); set({ game: { ...S.game, win: w } }); }
}
function tick() {
  if (quitting || win.main.isDestroyed()) return; const o = cfg.data.overlay, f = front.ready ? front.current() : null; if (isGame(f)) { lastGame = f; found(f.rect); } else if (front.ready && looked++ % 10 === 0) { const w = gameWin(); if (w?.rect) { lastGame = w; found(w.rect); } else if (!w && S.game.win) { note('게임 창이 닫힘'); set({ game: { ...S.game, win: null } }); } } const g = f ? isGame(f) : null;
  const raid = S.raid && ['loading', 'countdown', 'in'].includes(S.raid.state); let show = S.overlay.edit || S.overlay.big || (o.on && (o.when === 'always' || o.when === 'game' || raid)); if (show && g === false && !S.overlay.edit && o.when !== 'always') show = false; if (S.overlay.test > Date.now()) show = true;
  if (g) gameAt = Date.now(); friends.wake(!!S.raid || Date.now() - gameAt < 6e5 || (win.main.isVisible() && !win.main.isMinimized())); // 게임을 하거나 이 창을 보고 있을 때만 이어 둔다
  holdKeys(!front.ready || !!g || !!BrowserWindow.getFocusedWindow());
  win.showOverlay(show, gameDisplay()); const n = screen.getAllDisplays().length, apart = n > 1 && win.main.isVisible() && screen.getDisplayMatching(win.main.getBounds()).id !== gameDisplay().id; if (n !== S.screens.n || apart !== S.screens.apart) set({ screens: { n, apart } }); if (S.game.front !== g) set({ game: { ...S.game, front: g } });
  const q = lastGame?.rect; sight.set({ on: !front.ready || !!g, game: q && q.w >= 640 ? { x: q.x, y: q.y, w: q.w, h: q.h } : null });
}

// ── 단축키 ─────────────────────────────────────────
const DO = {
  overlay: () => { saveCfg({ overlay: { on: !cfg.data.overlay.on } }); tick(); }, zoom: () => { if (!cfg.data.overlay.on) return win.send('patch', { key: 'zoom' }); const Z = [60, 110, 200, 360], i = Z.findIndex((z) => z > cfg.data.overlay.zoom + 1); saveCfg({ overlay: { zoom: Z[i < 0 ? 0 : i] } }); },
  big: () => { if (!cfg.data.overlay.on && !S.overlay.big) return win.send('patch', { key: 'all' }); set({ overlay: { ...S.overlay, big: !S.overlay.big } }); win.layout(gameDisplay()); tick(); }, edit: () => edit(!S.overlay.edit), next: () => act('skip'),
};
// 레이드에 들어가지 않고도 게임 위에 뜨는지 15초 동안 보여 준다
let testT; function showFor(ms) { clearTimeout(testT); set({ overlay: { ...S.overlay, test: Math.max(S.overlay.test || 0, Date.now() + ms) } }); tick(); testT = setTimeout(() => { set({ overlay: { ...S.overlay, test: 0 } }); tick(); }, S.overlay.test - Date.now() + 100); }
function tryOverlay(map, ms = 15e3) { if (!S.map && map) set({ map }); saveCfg({ overlay: { on: true }, told: { test: true } }); showFor(ms); }
function edit(on) { set({ overlay: { ...S.overlay, edit: on } }); win.setEdit(on); tick(); if (!on && lastGame && front.ready) front.activate(lastGame.h); }
// 단축키는 게임이나 이 프로그램이 앞에 있을 때만 잡는다. 다른 프로그램에서 F7, F9 같은 키를 쓰는 데 걸리지 않게
let bound = false; function bindKeys() { globalShortcut.unregisterAll(); const K = {}; for (const [id, key] of Object.entries(cfg.data.keys)) { let ok = false; if (key) try { ok = globalShortcut.register(key, DO[id]); } catch {} K[id] = { key, ok: !key || ok }; } bound = true; if (JSON.stringify(K) !== JSON.stringify(S.keys)) set({ keys: K }); }
function holdKeys(on) { if (on === bound) return; if (on) bindKeys(); else { globalShortcut.unregisterAll(); bound = false; } }

// ── 화면에서 온 부탁 ───────────────────────────────
async function act(type, d = {}) {
  switch (type) {
    case 'ready': BOOT.confirm?.(); return true;
    case 'settings': { const k = d.keys; saveCfg(d); if (k) bindKeys(); if (d.overlay) { win.layout(gameDisplay()); tick(); watch(); if (cfg.data.overlay.on && ['on', 'corner', 'opacity', 'w', 'zoom', 'north'].some((k) => k in d.overlay)) showFor(6000) /* 바꾼 모습을 잠깐 미리 보여 준다 */; } if (d.exits === false) list.stop(); if (d.follow && 'on' in d.follow) { pace.reset(); d.follow.on ? chaseOn(tracker.cur, false) : chase.stop(); } if (d.follow && 'film' in d.follow) { if (!d.follow.film) win.overlay.webContents.send('film', null); watch(); } if ('logs' in d || 'shots' in d) await locate(); if ('autostart' in d) autostart(); return cfg.data; }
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
    case 'raids': { // 생존 기록 초기화와 되돌리기
      const B = book.data; if (d.cmd === 'clear') wipe(B, Date.now()); else if (d.cmd !== 'undo' || !unwipe(B)) return false;
      book.save(); set({ raids: B.list, gone: gone() }); return true;
    }
    case 'scan': book.data.from = 0; scan(true); return true;
    case 'overlay': if (d.cmd === 'test') tryOverlay(d.map, d.ms); else if (DO[d.cmd]) DO[d.cmd](); else if (d.cmd === 'done') edit(false); else if (d.cmd === 'size') win.resizeBy(d); else if (d.cmd === 'reset') { saveCfg({ overlay: { x: null, y: null, w: 330, h: 330 } }); win.layout(gameDisplay()); } return true;
    case 'news': saveCfg({ ran: VERSION }); set({ news: { ...S.news, open: !!d.open } }); return true; // 바뀐 점 닫기, 다시 보기
    case 'update': if (d.cmd === 'restart') { saveCfg({ want: S.update.version || '' }); quit(true); } else if (d.cmd === 'full') shell.openExternal(S.update.full?.url || 'https://github.com/pjwwww-ai/tarcov-update/releases/latest'); else if (d.cmd === 'install') updater.install(); else updater.check(false); return true;
    case 'exits': { const c = tracker.cur; if (!c?.t0 || c.over) return false; c.open = undefined; list.stop(); set({ raid: raidView(c) }); return peek(60e3); } // 탈출구 목록 다시 읽기
    case 'lan': await phone(d.on); return S.lan;
    case 'data': refresh(true); return true; case 'looks': if (d.clear) views.clear(); set({ looks: views.size }); return true;
    case 'folder': { const r = await dialog.showOpenDialog(win.main, { title: d.what === 'logs' ? '타르코프가 깔린 폴더(또는 Logs 폴더)를 골라 주세요' : '스크린샷 폴더를 골라 주세요', properties: ['openDirectory'] }); if (r.canceled) return null; saveCfg({ [d.what]: r.filePaths[0] }); await locate(); return r.filePaths[0]; }
    case 'open': { const p = { shots: S.game.shots, logs: S.game.logs, data: DATA }[d.what]; if (p) shell.openPath(p); return !!p; }
    case 'link': { const u = String(d.url || ''); if (/^https:\/\/(github\.com|tarkov\.dev|reemr\.se|(www\.)?re3mr\.com|escapefromtarkov\.fandom\.com|creativecommons\.org)\//.test(u)) shell.openExternal(u); return true; }
    case 'mine': if (S.raid?.state !== 'in' || d.map !== S.raid.map || ![d.x, d.y, d.z].every(Number.isFinite)) return false; position({ x: d.x, y: d.y, z: d.z, yaw: null, r: 4, src: 'hand' }); return true; // 지도에서 '내가 여기 있음'을 누름
    case 'demo': position({ ...d, src: 'demo' }); return true;
    case 'see': { const r = await sight.show(); note('화면 확인', r.error || `${r.from.w}×${r.from.h}`); return r.error ? { error: r.error } : { w: r.w, h: r.h, data: r.data }; } // 내비가 보는 화면 한 장. 보여 주기만 하고 남기지 않는다
    case 'info': return { data: DATA, front: front.ready, frontError: front.error || null, game: gameWin()?.rect || null, runtime: BOOT.runtime || 0, electron: process.versions.electron, gpu: app.getGPUFeatureStatus(), shotDirs: dirs(), eye: cost, usage: app.getAppMetrics().map((m) => `${m.type} ${m.cpu.percentCPUUsage.toFixed(1)}% ${Math.round(m.memory.workingSetSize / 1024)}MB`) };
  } return null;
}

// ── 폴더 찾기, 지난 기록 ─────────────────────────────
const dirs = () => shotDirs(ENV.NAVI_SHOTS || cfg.data.shots, app.getPath('documents')); let logs = null;
async function locate() { logs = await findLogs(ENV.NAVI_LOGS || cfg.data.logs); const snip = await snips(); set({ game: { ...S.game, logs, snip } }); shots.setDirs(dirs); watcher.cur = null; }
const watcher = new LogWatcher(() => logs), shots = new ShotWatcher(dirs);
watcher.on('session', (s) => { quiet = true; tracker.cur = null; chase.stop(); set({ raid: null, soon: null, game: { ...S.game, session: s.time } }); });
watcher.on('event', (e, old) => {
  if (e.t === 'quest') return questEvent(tracker.mode, e); if (e.t === 'settings') return gameSettings(e);
  tracker.feed(e); if (e.t === 'menu' && !old) goMenu();
});
watcher.on('caught', () => { quiet = Date.now() - (watcher.last || 0) > 6e5; const c = tracker.cur; if (c && !c.done && Date.now() - c.t > 4 * 36e5) tracker.drop(c); quiet = false; const s = tracker.soon; if (!tracker.cur && s && Date.now() - s.time < 6e5) coming(s.map); if (tracker.cur) note('레이드 도중에 켜짐', tracker.cur.map, tracker.cur.state); peek(60e3); chaseOn(tracker.cur, false); team(); if (book.data.scanned < 1) scan(false); else catchUp(); });
watcher.on('fail', (e) => note('기록 읽기', e)); const goMenu = () => {};
let shotN = 0; shots.on('dir', (d) => { note('스크린샷 폴더', d); set({ game: { ...S.game, shots: d } }); }); shots.on('plain', (n) => { if (S.game.auto?.length) return take(path.join(S.game.shots, n)); toast('이 스크린샷에는 위치가 없습니다. 레이드 안에서 찍어야 합니다.', 'info', 4000); });
// 게임의 '스크린샷' 키를 걷는 키와 겹쳐 둔 사람은 사진이 저절로 많이 쌓인다. 고른 사람만, 이 프로그램이 이번에 읽은 그 파일들만 지운다(레이드가 끝난 뒤, 레이드 밖이면 조금 뒤)
const taken = new Set(); let wipeT = 0; const take = (f) => { if (cfg.data.cleanShots !== 'end') return; taken.add(f); sweep(S.raid ? 3e5 : 2e4); };
function sweep(ms) { if (wipeT && ms > 2e4) return; clearTimeout(wipeT); wipeT = setTimeout(async () => { wipeT = 0; const all = [...taken], L = S.raid && S.raid.state !== 'ending' ? all.slice(0, Math.max(0, all.length - 300)) : all; let n = 0; for (const f of L) { taken.delete(f); await fs.promises.unlink(f).then(() => n++, () => {}); } if (n) note('찍힌 사진 지움', `${n}장`); if (taken.size) sweep(3e5); }, ms); }
let peekAt = 0; shots.on('shot', (p) => { if (S.game.auto?.length && !S.raid) { last = p; return take(p.file); } last = p; if (!shotN++) note('위치를 찍음', S.raid ? `시작하고 ${S.raid.t0 ? Math.round((p.t - S.raid.t0) / 1000) : '?'}초` : '레이드로 보지 않는 때'); position(p); if (!tracker.cur?.open?.sure && Date.now() - peekAt > 6e4) { peekAt = Date.now(); peek(20e3); } set({ game: { ...S.game, shotAt: Date.now() } }); take(p.file); if (cfg.data.cleanShots === true) setTimeout(() => shell.trashItem(p.file).catch((e) => note('정리', e)), 4000); });
function questEvent(mode, e) { const q = qs(mode), was = q.status[e.quest]; if (was && was.t >= e.time) return; q.status[e.quest] = { s: { started: 'active', failed: 'failed', finished: 'done' }[e.status], t: e.time }; if (e.status !== 'started') q.picks = q.picks.filter((x) => x !== e.quest); quests.save(); if (mode === S.mode) set({ quest: q }); }
const keysOf = (L) => (L || []).map((v) => (v?.keyCode || []).join('+')).filter(Boolean);
function gameSettings(e) {
  if (e.what === 'graphics') { const m = e.data.FullScreenMode ?? e.data.DisplaySettings?.FullScreenMode; if (m != null) set({ game: { ...S.game, fs: m } }); }
  if (e.what === 'game') { const f = +e.data.FieldOfView; if (f >= 40 && f <= 90) set({ game: { ...S.game, fov: f } }); }
  if (e.what === 'control') { const b = (e.data.keyBindings || e.data.KeyBindings || []).find((k) => /screenshot/i.test(k.keyName)); if (b) { const mine = keysOf(b.variants), all = new Set([...(e.data.keyBindings || e.data.KeyBindings || []).filter((k) => k !== b).flatMap((k) => keysOf(k.variants)), ...(e.data.axisBindings || e.data.AxisBindings || []).flatMap((a) => (a.pairs || []).flatMap((q) => keysOf([q.positive, q.negative])))]); set({ game: { ...S.game, shotKey: mine, auto: mine.filter((k) => all.has(k)) } }); } }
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
function old(h) { const R = new RaidTracker(), L = book.data.list, F = []; R.on('raid', (c) => F.push(c)); for (const e of h.events) { if (e.t === 'quest') { const q = qs(R.mode), w = q.status[e.quest]; if (!w || w.t < e.time) q.status[e.quest] = { s: { started: 'active', failed: 'failed', finished: 'done' }[e.status], t: e.time }; } else R.feed(e); } let n = 0; for (const c of F) { if (!c.t0 || past(c, c.t0)) continue; const r = record(c), i = L.findIndex((x) => x.id === r.id && x.map === r.map); if (i < 0) { L.push(r); n++; } else if (!L[i].result && r.result) L[i] = { ...L[i], ...r }; } if (n) L.sort((a, b) => a.t0 - b.t0); return n; }

// ── 업데이트, 휴대폰, 켜고 끄기 ──────────────────────
const updater = new Updater({ version: VERSION, runtime: BOOT.runtime || 1, versions: BOOT.versions || path.join(HOME, 'versions'), fetch: (u, o) => net.fetch(u, o), feed: ENV.NAVI_FEED }); updater.feedLocal = !!ENV.NAVI_FEED;
if (cfg.data.want) { if (cmp(VERSION, cfg.data.want) < 0) { updater.stuck = true; let st = ''; try { st = fs.readFileSync(path.join(BOOT.versions, 'state.json'), 'utf8').slice(0, 300); } catch {} note('다시 시작했는데도 새 버전이 아님', cfg.data.want, st); } saveCfg({ want: '' }); } // 받아서 다시 켰는데 그대로면, 다음에는 설치 파일로 바꾸게 안내한다
let retry = null, tried = 0; // 받다가 끊기면 세 시간을 기다리지 않고 2분, 10분, 30분 뒤에 다시 받는다
let stepWas = ''; updater.on('state', (s) => { const { feed, ...x } = s; set({ update: x }); if (s.step !== stepWas && !['check', 'latest'].includes(s.step)) note('업데이트', s.step, s.version || '', s.why || s.message || ''); stepWas = s.step; if (s.step === 'error') { clearTimeout(retry); retry = setTimeout(() => updater.check(true), [1, 2, 5, 15][Math.min(3, tried++)] * 6e4); } else if (['ready', 'latest'].includes(s.step)) tried = 0; fetchNew(); });
const fetchNew = () => { const s = updater.state; if (s.step === 'found' && !s.full && !S.raid && BOOT.versions) updater.install(); }; setInterval(fetchNew, 3e4); // 레이드 중에 알게 된 새 버전은 끝난 뒤에 받는다
async function phone(on) { if (on) { try { const r = await lan.start(cfg.data.lan.port, cfg.data.lan.key); set({ lan: { on: true, urls: r.urls, clients: 0 } }); } catch (e) { set({ lan: { on: false, error: String(e.message || e) } }); } } else { await lan.stop(); set({ lan: { on: false } }); } saveCfg({ lan: { on: !!on } }); }
lan.on('clients', (n) => set({ lan: { ...S.lan, clients: n } }));
const autostart = () => { if (process.platform === 'win32' && app.isPackaged) app.setLoginItemSettings({ openAtLogin: cfg.data.autostart, args: ['--hidden'] }); };
let quitting = false; function quit(again) { quitting = true; chase.stop(); sight.close(); friends.stop(); cfg.flush(); quests.flush(); book.flush(); if (again) app.relaunch({ args: process.argv.slice(1).filter((a) => a !== '--hidden') }); app.exit(0); }
const calm = () => { try { for (const m of app.getAppMetrics()) os.setPriority(m.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {} }; // 게임에 양보한다

app.on('second-instance', () => win?.open()); app.on('window-all-closed', () => {}); app.on('before-quit', () => { if (!quitting) quit(); });
app.whenReady().then(async () => {
  session.defaultSession.setSpellCheckerLanguages([]); session.defaultSession.setSpellCheckerEnabled(false);   // 맞춤법 사전을 인터넷에서 받지 않게
  protocol.handle('navi', async (req) => { const u = new URL(req.url), f = u.hostname === 'app' ? await serve(u.pathname, u.searchParams) : null; return f ? new Response(f.body, { headers: { 'Content-Type': f.type, ...(f.csp ? { 'Content-Security-Policy': f.csp } : {}) } }) : new Response('', { status: 404 }); });
  front.load([path.join(process.resourcesPath || '', 'native'), ENV.NAVI_NATIVE || ''].filter(Boolean));
  ipcMain.handle('get', () => S); ipcMain.handle('act', (_, t, d) => act(t, d));
  win = makeWindows({ ROOT, cfg, S, saveCfg, note, onClose: () => { if (!cfg.data.tray) quit(); else if (!cfg.data.trayTold) { saveCfg({ trayTold: true }); win.tray?.displayBalloon?.({ title: '타르코프 내비', content: '창을 닫아도 계속 켜져 있습니다. 끄려면 오른쪽 아래 아이콘을 눌러 주세요.' }); } }, quit: () => quit(), toggle: () => DO.overlay(), hidden: process.argv.includes('--hidden') });
  S.data = { at: data.load(S.mode).at, mode: S.mode, busy: false, v: 1 }; bindKeys(); friends.set(cfg.data.friend); screen.on('display-metrics-changed', () => win.layout(gameDisplay()));
  await locate(); shots.start(); watcher.start(); set({ looks: views.size }); setInterval(tick, 400); setInterval(calm, 30e3); setTimeout(calm, 4000);
  setTimeout(() => { refresh(); updater.check(true); }, ENV.NAVI_FEED ? 1500 : 2500); setInterval(() => { updater.check(true); refresh(); }, 36e5); if (cfg.data.lan.on) phone(true); autostart();
  note('시작', VERSION, `런타임 ${BOOT.runtime || '-'}`, `앞창 확인 ${front.ready}`, `기록 ${logs}`);
});
