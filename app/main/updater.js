'use strict';
// 새 버전 받기. latest.json 의 서명을 확인하고, 받은 파일의 크기와 지문이 맞을 때만 쓴다.
const crypto = require('crypto'); const fs = require('fs'); const path = require('path'); const zlib = require('zlib'); const { EventEmitter } = require('events');
const PUB = require('./pubkey'); const FEED = 'https://raw.githubusercontent.com/pjwwww-ai/tarcov-update/main/latest.json';
const HOSTS = ['raw.githubusercontent.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'];
const cmp = (a, b) => { const A = String(a).split('.').map(Number), B = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) - (B[i] || 0); return 0; };
function readFeed(text, pub = PUB) {
  const j = JSON.parse(text); const body = j['내용'], sig = Buffer.from(String(j['서명'] || ''), 'base64');
  if (typeof body !== 'string' || !crypto.verify(null, Buffer.from(body, 'utf8'), pub, sig)) throw new Error('업데이트 정보의 서명이 맞지 않습니다.');
  const f = JSON.parse(body); if (!/^\d+\.\d+\.\d+$/.test(f.version) || !/^[0-9a-f]{64}$/.test(f.app?.sha256 || '') || !(f.app.size > 0 && f.app.size < 2e8)) throw new Error('업데이트 정보를 읽을 수 없습니다.'); return f;
}
class Updater extends EventEmitter {
  constructor({ version, runtime, versions, fetch: f, feed }) { super(); Object.assign(this, { version, runtime, versions }); this.fetch = f || fetch; this.feed = feed || FEED; this.state = { step: 'idle' }; }
  put(s) { this.state = s; this.emit('state', s); }
  async get(url, onPart, size) {
    const r = await this.fetch(url, { redirect: 'follow', cache: 'no-store' }); if (!r.ok) throw new Error(`서버가 ${r.status} 로 답했습니다.`);
    const u = new URL(r.url || url); if (u.protocol !== 'https:' && !this.feedLocal) throw new Error('안전하지 않은 주소입니다.'); if (!HOSTS.includes(u.hostname) && !this.feedLocal) throw new Error('알 수 없는 서버입니다: ' + u.hostname);
    const parts = []; let n = 0; for await (const c of r.body) { parts.push(Buffer.from(c)); n += c.length; if (size && n > size) throw new Error('받은 파일이 예상보다 큽니다.'); onPart?.(n); } return Buffer.concat(parts);
  }
  // 묶음 받기. 릴리스 자리가 몇 분씩 400 만 답하는 때가 있어(2027-01-02 에 겪음) 같은 파일을 저장소의 files 가지에서도 받아 본다. 어디서 받든 서명된 크기와 지문이 맞아야 쓴다
  async pack(a, onPart) {
    const from = [a.url, ...(typeof a.alt === 'string' ? [a.alt] : [])], why = [];
    for (let i = 0; i < 2; i++) { if (i) await new Promise((r) => setTimeout(r, this.pause ?? 5000)); for (const url of from) try { const gz = await this.get(url, onPart, a.size); if (gz.length !== a.size || crypto.createHash('sha256').update(gz).digest('hex') !== a.sha256) throw new Error('받은 파일이 온전하지 않습니다. 다시 시도해 주세요.'); return gz; } catch (e) { why.push(String(e.message || e)); } }
    const e = new Error(why[0]); e.why = why.join(' | '); throw e;
  }
  async check(quiet) {
    if (['check', 'down', 'ready'].includes(this.state.step)) return this.state; this.put({ step: 'check', quiet });
    try {
      const f = readFeed((await this.get(`${this.feed}?t=${Math.floor(Date.now() / 6e4)}`, null, 2e5)).toString('utf8'));
      if (cmp(f.version, this.version) <= 0) { this.put({ step: 'latest', version: f.version, at: Date.now() }); return this.state; }
      this.put({ step: 'found', version: f.version, notes: f.notes || [], size: f.app.size, full: (f.minRuntime || 1) > this.runtime || this.stuck ? f.setup || null : null, feed: f }); return this.state;
    } catch (e) { this.put({ step: 'error', message: quiet ? '' : String(e.message || e), why: String(e.message || e), at: Date.now() }); return this.state; }
  }
  // 받아서 확인하고 자리에 놓는다. 다음에 켤 때 새 버전으로 열린다.
  async install() {
    const s = this.state; if (s.step !== 'found' || s.full) return s; const f = s.feed;
    try {
      this.put({ ...s, step: 'down', done: 0 }); let last = 0; const gz = await this.pack(f.app, (n) => { if (n < last) last = 0; if (n - last > 2e5) { last = n; this.put({ ...s, step: 'down', done: n }); } });
      const raw = zlib.gunzipSync(gz), out = path.join(this.versions, `${f.version}.asar`), ofs = originalFs(); ofs.mkdirSync(this.versions, { recursive: true }); ofs.writeFileSync(out + '.part', raw); for (let i = 0; ; i++) try { ofs.renameSync(out + '.part', out); break; } catch (e) { if (i > 9) throw e; await new Promise((r) => setTimeout(r, 500)); } // 백신이 막 쓴 파일을 들여다보는 동안에는 이름이 안 바뀐다
      const sum = (b) => crypto.createHash('sha256').update(b).digest('hex'); if (sum(ofs.readFileSync(out)) !== sum(raw)) { ofs.rmSync(out, { force: true }); throw new Error('받은 파일이 디스크에 온전히 쓰이지 않았습니다.'); }
      const mark = path.join(this.versions, 'state.json'); try { const st = JSON.parse(fs.readFileSync(mark, 'utf8')); delete (st.bad || {})[f.version]; fs.writeFileSync(mark, JSON.stringify(st)); } catch {}
      this.put({ step: 'ready', version: f.version, notes: f.notes || [] });
    } catch (e) { this.put({ ...s, step: 'error', message: String(e.message || e), why: e.why || '' }); } return this.state;
  }
}
// 일렉트론의 fs 는 .asar 를 폴더처럼 보기 때문에 진짜 파일로 다루려면 원래 fs 가 필요하다
function originalFs() { try { return require('original-fs'); } catch { return fs; } }
module.exports = { Updater, readFeed, cmp, originalFs, FEED };
