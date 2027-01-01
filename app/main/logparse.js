'use strict';
// 타르코프가 스스로 남기는 기록(Logs 폴더)을 읽어 사건으로 바꾼다. 게임에는 손대지 않고 글만 읽는다.
const HEAD = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\.(\d{3})(?: [+-]\d\d:\d\d)?\|/;
const KINDS = { application: /application(_\d+)?\.log$/i, push: /(push-)?notifications(_\d+)?\.log$/i, backend: /backend(_\d+)?\.log$/i, output: /output(_\d+)?\.log$/i };
const kindOf = (name) => Object.keys(KINDS).find((k) => KINDS[k].test(name)) || null;
const MODES = { pvpseason: 'pvp-season', regular: 'regular', pve: 'pve' };

// 조각조각 들어오는 글을 기록(머리줄 + 딸린 줄) 단위로 자른다
class Splitter {
  constructor() { this.rest = ''; this.cur = null; }
  push(chunk) {
    const out = [], lines = (this.rest + chunk).split('\n'); this.rest = lines.pop();
    for (const raw of lines) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw, m = HEAD.exec(line);
      if (m) { if (this.cur) out.push(this.cur); this.cur = { time: +new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]), head: line, body: '' }; }
      else if (this.cur && this.cur.body.length < 400000) this.cur.body += line + '\n';
    }
    return out;
  }
  // 더 들어오는 글이 없을 때 마지막 기록을 내보낸다
  flush() { if (this.rest) return null; const c = this.cur; this.cur = null; return c; }
}

const SPECTATE = /EnterSpectatingModeDelayed|InRaidSpectatorController|EFT\.UI\.SpectatorScreen/;
const TRANSIT = /ShowTransitSaveWaitScreen/;

function parse(kind, r) {
  const h = r.head, b = r.body; let m; const ev = (t, o) => ({ t, time: r.time, ...o });
  if (kind === 'application') {
    if (!h.includes('|application|')) return null;
    if ((m = /Session mode: (\w+)/.exec(h))) return ev('mode', { mode: MODES[m[1].toLowerCase()] || m[1].toLowerCase() });
    if ((m = /profileStatus: '.*?RaidMode: (\w+).*?Location: ([^,]+),.*?shortId: (\w*)/.exec(h))) return ev('raid', { online: m[1] === 'Online', location: m[2].trim(), id: m[3] });
    if ((m = /scene preset path:maps\/([\w-]+)\.bundle(?: rcid:([\w-]+)\.)?/.exec(h))) return ev('loading', { bundle: m[1].replace(/_preset$/, ''), location: m[2] || null });
    if (h.includes('|GameStarting')) return ev('starting'); if (h.includes('|GameStarted')) return ev('started');
    if ((m = /\[Transit\] .*?RaidId:(\w*),? .*?Count:(\d+),? Locations:([^>]*)->\s*(\S*)/.exec(h))) return ev('local', { id: m[1], count: +m[2], location: (m[4] || m[3]).trim() }); // 이 컴퓨터에서 여는 판(연습 모드, PVE)은 서버에 들어갔다는 줄이 없고 이 줄이 남는다
    if ((m = /\[Transit\] .*?Count:(\d+)/.exec(h))) return ev('transitIn', { count: +m[1] });
    if (h.includes('CompleteSelectedProfile ') || h.includes('|SelectProfile ')) return ev('profile');
    if (h.includes('Init: pstrGameVersion')) return ev('menu', { version: (/Tarkov ([\d.]+)/.exec(h) || [])[1] });
    if ((m = /Matching with group id:? *(\S*)/.exec(h))) return ev('group', { on: /[1-9a-f]/i.test(m[1]) }); // 번호가 비어 있으면 혼자다
    if (h.includes('Network game matching aborted') || h.includes('Network game matching cancelled')) return ev('cancel');
    if ((m = /Reason:\w+, Position:\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/.exec(h))) return ev('pos', { x: +m[1], y: +m[2], z: +m[3] });
    if ((m = /(Graphics|Control|Game) settings:/.exec(h))) { const j = json(b); return j ? ev('settings', { what: m[1].toLowerCase(), data: j }) : null; }
    return null;
  }
  if (kind === 'push') {
    if (!h.includes('Got notification')) return null; const j = json(b); if (!j) return null;
    if (/ChatMessageReceived/.test(h)) { const q = j.message || {}, st = { 10: 'started', 11: 'failed', 12: 'finished' }[q.type]; const id = String(q.templateId || '').split(' ')[0]; return st && /^[0-9a-f]{24}$/.test(id) ? ev('quest', { status: st, quest: id }) : null; }
    if (/userMatchOver/i.test(h)) return ev('over', { location: j.location, id: j.shortId });
    if (/GroupMatchStartGame|GroupMatchRaidReady/i.test(h)) return ev('group');
    return null;
  }
  if ((kind === 'backend' || kind === 'output') && h.includes('---> Request') && h.includes('/client/match/local/end')) return ev('over', { local: true });
  if (kind === 'backend') { if (h.includes('userMatchOver') && (m = /"location":"([^"]+)"/.exec(h))) return ev('over', { location: m[1], id: (/"shortId":"([^"]+)"/.exec(h) || [])[1] }); return null; }
  if (kind === 'output') {
    if (h.includes('userMatchOver') && (m = /"location":"([^"]+)"/.exec(h))) return ev('over', { location: m[1], id: (/"shortId":"([^"]+)"/.exec(h) || [])[1] });
    if (h.includes('Connection.Disconnect()')) return ev('left');
    if (h.includes('SessionEndUIScene.unity') && h.includes('Unloading')) return ev('resultClosed');
    if (b && TRANSIT.test(b)) return ev('transitOut'); if (b && SPECTATE.test(b)) return ev('spectate');
    return null;
  }
  return null;
}
function json(b) { const i = b.indexOf('{'); if (i < 0) return null; try { return JSON.parse(b.slice(i)); } catch { const e = b.lastIndexOf('\n}'); if (e > i) try { return JSON.parse(b.slice(i, e + 2)); } catch {} return null; } }

module.exports = { Splitter, parse, kindOf, HEAD, MODES };
