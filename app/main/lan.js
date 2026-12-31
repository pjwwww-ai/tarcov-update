'use strict';
// 휴대폰·태블릿 화면. 같은 공유기 안에서만 열리고, 주소에 든 열쇠가 있어야 볼 수 있다.
const http = require('http'); const os = require('os'); const { EventEmitter } = require('events');
const mine = (ip) => { ip = String(ip || '').replace(/^::ffff:/, ''); return /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip) || ip === '::1' || /^f[cd]|^fe80/i.test(ip); };
function addresses() { const L = []; for (const [n, A] of Object.entries(os.networkInterfaces())) for (const a of A || []) if (a.family === 'IPv4' && !a.internal && mine(a.address)) L.push({ ip: a.address, w: /virtual|vethernet|vmware|hyper-v|wsl|docker|tailscale|zerotier|vpn/i.test(n) ? 2 : a.address.startsWith('192.168.') ? 0 : 1 }); return L.sort((a, b) => a.w - b.w).map((a) => a.ip); }
class Lan extends EventEmitter {
  constructor({ serve, state, act }) { super(); Object.assign(this, { serve, state, act }); this.clients = new Set(); this.server = null; }
  async start(port, key) {
    await this.stop(); this.key = key;
    for (let p = port; p < port + 8; p++) { const s = http.createServer((q, r) => this.handle(q, r).catch(() => { try { r.writeHead(500).end(); } catch {} })); const ok = await new Promise((done) => { s.once('error', () => done(false)); s.listen(p, '0.0.0.0', () => done(true)); }); if (ok) { this.server = s; this.port = p; break; } }
    if (!this.server) throw new Error('휴대폰 연결용 통로를 열지 못했습니다.'); this.beat = setInterval(() => this.clients.forEach((c) => c.write(': .\n\n')), 15e3); const ip = addresses(); return { urls: ip.map((a) => `http://${a}:${this.port}/#${key}`), port: this.port };
  }
  async stop() { clearInterval(this.beat); this.clients.forEach((c) => c.end()); this.clients.clear(); const s = this.server; this.server = null; if (s) await new Promise((r) => { s.close(r); s.closeAllConnections?.(); }); }
  send(patch) { if (!this.clients.size) return; const m = `data: ${JSON.stringify(patch)}\n\n`; this.clients.forEach((c) => c.write(m)); }
  async handle(q, r) {
    const u = new URL(q.url, 'http://x'); if (!mine(q.socket.remoteAddress)) return r.writeHead(403).end();
    const safe = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache' };
    if (u.pathname === '/api/events' || u.pathname === '/api/act') {
      const k = u.searchParams.get('k') || q.headers['x-key'] || ''; if (k.length !== this.key.length || !require('crypto').timingSafeEqual(Buffer.from(k), Buffer.from(this.key))) return r.writeHead(401, safe).end();
      if (u.pathname === '/api/events') { r.writeHead(200, { ...safe, 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' }); r.write(`data: ${JSON.stringify(this.state())}\n\n`); this.clients.add(r); this.emit('clients', this.clients.size); q.on('close', () => { this.clients.delete(r); this.emit('clients', this.clients.size); }); return; }
      if (q.method !== 'POST' || !/^application\/json/.test(q.headers['content-type'] || '')) return r.writeHead(405, safe).end(); let b = ''; for await (const c of q) { b += c; if (b.length > 1e5) return r.writeHead(413).end(); }
      const j = JSON.parse(b), out = await this.act(j.type, j.data); r.writeHead(200, { ...safe, 'Content-Type': 'application/json' }).end(JSON.stringify(out ?? null)); return;
    }
    if (q.method !== 'GET') return r.writeHead(405, safe).end(); const p = u.pathname === '/' ? '/ui/phone.html' : u.pathname; if (/^\/(data|wiki)\//.test(p) && u.searchParams.get('k') !== this.key) return r.writeHead(401, safe).end();
    const f = await this.serve(p, u.searchParams); if (!f) return r.writeHead(404, safe).end(); r.writeHead(200, { ...safe, 'Content-Type': f.type, ...(f.csp ? { 'Content-Security-Policy': f.csp } : {}), 'Cache-Control': /\.(tnm|woff2)$|^\/wiki\//.test(p) ? 'max-age=3600' : 'no-cache' }).end(f.body);
  }
}
module.exports = { Lan, addresses, mine };
