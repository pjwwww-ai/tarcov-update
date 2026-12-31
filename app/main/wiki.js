'use strict';
// 퀘스트 설명과 보상. 타르코프 위키(escapefromtarkov.fandom.com)가 열어 둔 API 에서 퀘스트 쪽을 쉰 개씩 묶어 일주일에 한 번 받고, 필요한 것만 추려 이 컴퓨터에 둔다.
// 위키 글은 CC BY-NC-SA 이다. 화면에는 출처와 그 쪽으로 가는 링크를 함께 보인다.
const fs = require('fs'); const path = require('path'); const zlib = require('zlib'); const { writeSafe } = require('./settings');
const API = 'https://escapefromtarkov.fandom.com/api.php', WEEK = 7 * 864e5, V = 1; // V: 추려 두는 모양이 바뀌면 올린다
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 위키 글 한 줄에서 꾸밈을 벗긴다
const bare = (s) => String(s || '').replace(/<ref[^>]*>.*?<\/ref>|<ref[^>]*\/>|<!--.*?-->/gs, '').replace(/\[\[(?:File|Image|Category):[^\[\]]*(?:\[\[[^\]]*\]\][^\[\]]*)*\]\]/gi, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[https?:\S+\s+([^\]]*)\]/g, '$1').replace(/\{\{PAGENAME\}\}/g, '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>|'{2,}/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const link = (s) => { const m = /\[\[([^\]|#]*)/.exec(s || ''); return m ? m[1].trim() : ''; }, links = (s) => [...String(s || '').matchAll(/\[\[([^\]|#]*)/g)].map((m) => m[1].trim()).filter((x) => x && !/^(File|Image|Category):/i.test(x));
const num = (s) => Number(String(s).replace(/,/g, ''));
// == 제목 == 아래의 글
function part(t, name) { const m = new RegExp(`^==\\s*${name}\\s*==\\s*$`, 'im').exec(t); if (!m) return ''; const r = t.slice(m.index + m[0].length), e = /^==[^=]|^\{\{Navbox|^\[\[Category:/m.exec(r); return e ? r.slice(0, e.index) : r; }
function info(t) { const i = t.search(/\{\{Infobox quest/i), o = {}; if (i < 0) return o; let d = 0, e = i; for (; e < t.length; e++) { if (t.startsWith('{{', e)) { d++; e++; } else if (t.startsWith('}}', e)) { d--; e++; if (!d) break; } } for (const l of t.slice(i, e).split('\n')) { const m = /^\|\s*([^=|]+?)\s*=\s*(.*)$/.exec(l); if (m) o[m[1].toLowerCase()] = m[2].trim(); } return o; }

// 보상 한 줄을 종류와 숫자로: 경험치, 우호도, 돈, 물건, 상점에 풀리는 것, 제작, 스킬. 모르는 모양이면 글 그대로
const COIN = { rouble: 'rub', dollar: 'usd', euro: 'eur', 'gp coin': 'gp' }; const coin = (s) => { const m = /(rouble|dollar|euro|gp coin)/i.exec(s); return m ? COIN[m[1].toLowerCase()] : null; };
function reward(l) {
  const s = bare(l), a = links(l); let m; if (!s) return null;
  if ((m = /^\+?([\d,]+) EXP/.exec(s))) return { k: 'exp', n: num(m[1]) }; if ((m = /^(.+?) Rep ([+-][\d.]+)/.exec(s))) return { k: 'rep', who: m[1], n: Number(m[2]) };
  if ((m = /^\+(\d+) (.+?)(?: skill)? levels?$/.exec(s))) return { k: 'skill', name: m[2], n: +m[1] }; if ((m = /^([\d,]+)(?: \(.*?\))? (Roubles?|Dollars?|Euros?|GP coins?)$/i.exec(s))) return { k: 'money', c: coin(m[2]), n: num(m[1]) };
  if ((m = /^([\d,]+) ?[×x] ?(.+)$/.exec(s))) return { k: 'item', name: a[0] || m[2], n: num(m[1]), more: tail(m[2], a[0]) };
  if ((m = /^Unlocks (purchase|barter) (?:of|for) (.+) at (\S+(?: \S+)?) LL(\d)/i.exec(s))) return { k: m[1].toLowerCase() === 'purchase' ? 'buy' : 'barter', name: a[0] || m[2], more: tail(m[2], a[0]), who: m[3], ll: +m[4] };
  if ((m = /^Unlocks craft (?:of|for) (.+) at (.+?) level (\d)/i.exec(s))) return { k: 'craft', name: a[0] || m[1], at: m[2], ll: +m[3] }; if ((m = /^Unlocks achievement (.+)$/i.exec(s))) return { k: 'medal', name: m[1] }; return { k: 'text', t: s };
}
const tail = (s, a) => { const m = a && s.startsWith(a) ? s.slice(a.length) : /\(.*\)$/.exec(s)?.[0]; return m?.trim() || undefined; };
function rewards(t) {
  const out = []; let last = null, only; for (const l of t.split('\n')) {
    const s = l.trim(); const g = /^=+\s*(BEAR|USEC) Exclusive/i.exec(s); if (g) { only = g[1].toLowerCase(); continue; } if (/^\*\*/.test(s)) { const m = /([\d,]+).*Level (\d)/i.exec(bare(s)); if (m && last?.k === 'money') (last.intel ||= {})[m[2]] = num(m[1]); continue; } if (!/^\*/.test(s)) continue; const r = reward(s.replace(/^\*\s*/, '')); if (!r) continue; if (only) r.only = only; out.push((last = r));
  } return out;
}
// 필요한 물건 표: 이름, 수, 어떻게 쓰는지, 레이드에서 구한 것이어야 하는지
function goods(t) {
  const out = []; for (const [T] of t.matchAll(/\{\|[\s\S]*?\n\|\}/g)) { if (!/Related Quest Items/i.test(T)) continue; const R = T.split(/\n\|-[^\n]*/), head = (R.find((r) => /!\s*Item name/i.test(r)) || '').split('\n').filter((l) => /^!/.test(l) && !/colspan/.test(l)).map((l) => bare(l.slice(1)).toLowerCase()), at = (n) => head.findIndex((h) => h.startsWith(n)); if (at('item name') < 0) continue;
    for (const r of R) { const C = []; for (const l of r.split('\n')) { if (/^[|!](?![-}])/.test(l)) for (const c of l.slice(1).split(/\|\||!!/)) C.push(c.replace(/^\s*(?:(?:style|colspan|rowspan|class)="[^"]*"\s*)+\|/, '')); else if (C.length && l.trim()) C[C.length - 1] += ' ' + l; } if (C.length < 4 || /Item name/i.test(r)) continue; const name = link(C[at('item name')]) || bare(C[at('item name')]); if (!name || out.some((x) => x.name === name)) continue; const f = at('find in raid') >= 0 ? bare(C[at('find in raid')]) : '';
      out.push({ name, n: num(bare(C[at('amount')])) || undefined, use: bare(C[at('requirement')]) || undefined, fir: /^yes/i.test(f) || undefined }); }
  } return out.slice(0, 60);
}
// 설명 글: 표, 그림, 접힌 틀을 빼고 문단만
function prose(t) {
  let s = t.replace(/\{\|[\s\S]*?\n\|\}/g, '\n').replace(/<gallery[\s\S]*?<\/gallery>/gi, '\n').replace(/<\/?li[^>]*>/gi, '\n'); for (let i = 0; i < 4; i++) s = s.replace(/\{\{[^{}]*\}\}/g, ''); const L = [];
  for (const l of s.split('\n')) { const h = /^=+\s*(.+?)\s*=+$/.exec(l.trim()), m = /^([*#:]+)\s*(.*)$/.exec(l.trim()), x = bare(h ? h[1] : m ? m[2] : l); if (x && !/^(File|Image):/i.test(x)) L.push(h ? `■ ${x}` : m ? `• ${x}` : x); } return L.join('\n').slice(0, 6000);
}
// 자리를 보여 주는 그림: 파일 이름과 짧은 설명. 그림은 누를 때만 위키에서 받는다
const pics = (t) => [...t.matchAll(/<gallery[^>]*>([\s\S]*?)<\/gallery>/gi)].flatMap((m) => m[1].split('\n')).map((l) => { const [f, ...c] = l.trim().replace(/^(?:File|Image):/i, '').split('|'); return /\.(png|jpe?g|webp|gif)$/i.test(f) ? { f: f.trim().replace(/_/g, ' '), c: bare(c.filter((x) => !/^\s*(?:link|alt)=/.test(x)).join('|')) || undefined } : null; }).filter(Boolean).slice(0, 24);
function parse(text) {
  const i = info(text), O = part(text, 'Objectives').split('\n').filter((l) => /^\s*\*/.test(l)).map((l) => { const s = bare(l.replace(/^\s*\*+\s*/, '')), o = /\(?\boptional\b\)?:?/i.test(s); return s ? { t: s.replace(/\(optional\)\s*|^optional:?\s*/i, ''), ...(o ? { opt: true } : {}) } : null; }).filter(Boolean);
  return { by: link(i['given by']) || bare(i['given by']) || undefined, loc: links(i.location), ll: +bare(i['ll requirement']) || undefined, llq: +bare(i['ll quests']) || undefined, prev: links(i.previous), next: links(i['leads to']), kappa: /yes/i.test(i.reqkappa || '') || undefined, limit: bare(i['time limit']) || undefined, obj: O, rew: rewards(part(text, 'Rewards')), req: part(text, 'Requirements').split('\n').filter((l) => /^\s*\*/.test(l)).map((l) => bare(l.replace(/^\s*\*+\s*/, ''))).filter(Boolean).slice(0, 20), item: goods(text), pics: pics(part(text, 'Guide') || text), alt: links(i.related), pmc: +bare(i['pmc level']) || undefined, how: prose(part(text, 'Guide')) };
}

class Wiki {
  // seed: 함께 넣어 둔 것(설명 글은 없다). 인터넷이 안 되어도 보상과 순서는 보인다
  constructor({ dir, seed, fetch: f, gap = 1200 }) { this.file = path.join(dir, 'cache', 'wiki.json.gz'); this.seed = seed; this.fetch = f || fetch; this.gap = gap; this.mem = null; }
  load() { if (this.mem) return this.mem; for (const f of [this.file, this.seed]) try { const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(f))); if (j.v === V && j.pages) return (this.mem = j); } catch {} return (this.mem = { v: V, at: 0, pages: {}, to: {} }); }
  // 영어 이름으로 찾는다. 이름이 바뀐 쪽은 옮겨 간 곳으로
  find(name) { const { pages: P, to } = this.load(); let n = name; for (let i = 0; i < 3 && n && !P[n]; i++) n = to[n]; return P[n] ? { ...P[n], title: n } : null; }
  async refresh(names, force) {
    const cur = this.load(), L = [...new Set(names)].filter(Boolean).sort(); if (!L.length || this.busy || (!force && cur.at && Date.now() - cur.at < WEEK && L.every((n) => cur.pages[n] || cur.to[n] || cur.none?.includes(n)))) return false; this.busy = true;
    try {
      const j = { v: V, at: Date.now(), pages: {}, to: {}, none: [] }; for (let i = 0; i < L.length; i += 50) {
        if (i) await wait(this.gap); const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main', redirects: '1', titles: L.slice(i, i + 50).join('|') }), r = await this.fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q.toString(), signal: AbortSignal.timeout(60e3) }); if (!r.ok) throw new Error(`위키 ${r.status}`); const d = (await r.json()).query || {};
        for (const k of ['normalized', 'redirects']) for (const x of d[k] || []) j.to[x.from] = x.to; for (const p of d.pages || []) { const v = p.revisions?.[0], t = v?.slots?.main?.content; if (t) j.pages[p.title] = { ed: v.timestamp?.slice(0, 10), ...parse(t) }; else j.none.push(p.title); }
      } if (Object.keys(j.pages).length < L.length * 0.6) throw new Error('위키에서 받은 쪽이 모자랍니다'); fs.mkdirSync(path.dirname(this.file), { recursive: true }); writeSafe(this.file, zlib.gzipSync(JSON.stringify(j))); this.mem = j; return true;
    } finally { this.busy = false; }
  }
}
module.exports = { Wiki, parse, bare };
