// 3D 맵 화면. 카메라, 층 보기, 이름표, 내 위치, 경로를 다룬다.
import * as T from '../vendor/three.js';
import { loadMap, groundAt } from './tnm.js';
import { buildScene, sharedUniforms, ribbonGeo, ribbonMat, pathGeo, pathMat, slopeAt, hex, PALETTE } from './scene.js';
import { Glide, spin } from './glide.js';
import { Flow } from './flow.js';
import { Houses } from './inside.js';

const DEG = Math.PI / 180;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const angDiff = (a, b) => ((((b - a) % 360) + 540) % 360) - 180; // a 에서 b 로 도는 각 (오른쪽 +)
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// 게임 좌표 <-> 월드. 월드 X = -x, Z = z
export const toWorld = (p) => ({ x: -p.x, y: p.y, z: p.z });
export const yawToHeading = (yaw) => (((yaw + 180) % 360) + 360) % 360;
export const UP = { 180: 0, 90: 270, 270: 90, 0: 180 };

const FAST = 270; // 작은 창의 지도가 도는 가장 빠른 빠르기(1초에 몇 도). 시점을 홱 돌려도 지도는 눈으로 따라갈 수 있게 돈다
export class MapView {
  constructor(canvas, opt = {}) {
    this.canvas = canvas; this.opt = opt;
    const r = (this.renderer = new T.WebGLRenderer({ canvas, antialias: opt.antialias !== false, alpha: !!opt.alpha, powerPreference: opt.power || 'default', preserveDrawingBuffer: !!opt.keep, premultipliedAlpha: true }));
    r.outputColorSpace = T.LinearSRGBColorSpace; // 셰이더가 sRGB 값을 바로 낸다
    r.setClearColor(hex(PALETTE.night.sky), opt.alpha ? 0 : 1);
    r.info.autoReset = true;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(opt.fov || 38, 1, 1, 6000);
    this.U = sharedUniforms();
    // heading: 화면 위쪽이 가리키는 방향(도). 0 = 월드 -Z
    this.cam = { x: 0, z: 0, y: 0, dist: 900, tilt: 52, heading: 0, shift: 0 };
    this.anim = null; this.map = null; this.built = null; this.player = null; this.level = null; this.route = null;
    this.house = null; this.houses = null; this.houseZoom = 1; this.plain = false; // plain: 건물 안이어도 지도를 보여 준다
    this.dyn = new T.Group(); this.scene.add(this.dyn);
    this.labels = opt.labels ? new LabelLayer(opt.labels, this) : null;
    this.touched = -1e9; this.whole = false; this.sy = this.pend = null; // 사람이 지도를 만진 때, 맵 전체를 보는 중인지, 마지막으로 밖에 있던(또는 찍은) 높이, 바뀌려는 건물
    this.follow = false; this.navDist = opt.navDist || 120; this.northUp = false; this.dirty = true; this.lastRender = 0;
    this.glide = new Glide(); this.camV = {}; this.pv = new T.Matrix4(); this.arrows = new Flow(opt.flow); this.ringObj = makeRing(); this.dyn.add(this.ringObj); this.setMe(opt.me);
    this.resize();
  }

  async load(url, map = null) {
    const m = map || (await loadMap(url));
    if (this.built) { this.scene.remove(this.built.root); this.built.dispose(); }
    m.up = UP[m.rot] ?? 0;
    this.map = m; this.gar = m.floors.find((f) => f.u) || null; this.level = null; this.anim = null; this.house = null; this.U.uAxis.value.z = 0; this.houses = new Houses(m);
    this.setRoute(null); this.setTrail(null); this.setPlayer(null); if (this.mates) this.setMates([]);
    this.built = buildScene(m, this.U, this.opt);
    this.scene.add(this.built.root);
    this.follow = false; this.setFloor(null); this.fit(false);
    if (this.labels) this.labels.set([]);
    this.built.ready.then(() => this.touch());
    return m;
  }
  unload() { if (this.built) { this.scene.remove(this.built.root); this.built.dispose(); this.built = this.map = null; } }
  // 땅 높이. 인터체인지는 하역장 경사로와, 땅보다 낮은 지하 통로까지 친다
  // 손으로 지도를 옮길 때 따라갈 높이. 리저브의 깊은 지하를 볼 때는 그 층
  base(x, z) { const f = this.map.deep && this.level != null && this.map.floors.find((q) => q.level === this.level); return f ? f.y : this.gy(x, z); }
  gy(x, z) { const m = this.map; if (!m) return 0; if (this.gar) { const s = slopeAt(m.ramps, x, z) ?? slopeAt(m.tunnels, x, z); if (s != null) return s; const r = this.gar.rooms.find((r) => r.y < this.gar.y - 1 && !r.t && inPoly(r.r, x, z)); if (r) return r.y; } return groundAt(m, x, z); }
  // 땅 위를 걸을 때의 바닥. 리저브의 언덕 속 터널은 언덕 꼭대기가 아니라 터널 바닥
  walkY(x, z) { const r = roomAt(this.map.floors.find((f) => f.level === 1), x, z); return r ? r.y + 0.25 : this.gy(x, z); }
  // 그 자리의 바닥 높이 (층이 있으면 층 바닥)
  floorY(x, z, level) { const f = level != null && this.map.floors.find((q) => q.level === level); if (f) { const r = roomAt(f, x, z); return (r ? r.y : f.y ?? this.gy(x, z)) + this.lift(level); } return this.gy(x, z); }

  // ── 층 ─────────────────────────────────
  // 팩토리처럼 넓은 홀 하나인 맵은 늘 지상(1)이나 지하에 있다. 층을 고르지 않았을 때의 층
  get rest() { return this.map?.hall ? 1 : null; }
  get exploded() { return !!(this.map?.indoor && this.level == null); }
  // 그 층이 지금 온전히 보이는지. 홀에서는 지상의 층들이 한꺼번에 보인다
  sees(level) { const a = level ?? 1, b = this.level ?? 1; return this.exploded || a === b || (!!this.map.hall && !this.house && a > 0 === b > 0); }
  lift(level) {
    if (!this.exploded || level == null) return 0;
    if (this.map.apart) return this.map.floors.find((f) => f.level === level)?.dy || 0; const L = this.map.floors.map((f) => f.level), gap = this.map.style === 'ship' ? 9 : Math.max(14, Math.min(this.map.w, this.map.d) * 0.2), i = L.indexOf(level);
    return i < 0 ? 0 : (i - (L.length - 1) / 2) * gap;
  }
  setFloor(level) {
    const m = this.map; if (!m) return;
    this.level = level ??= this.rest; if (m.hall) { this.showHall(); this.laid(level); return; }
    const at = m.floors.findIndex((f) => f.level === level), base = m.floors[at]?.x ? m.floors.findLastIndex((f, i) => i < at && !f.x) : at - 1; // 도면이 없는 층에서는 도면이 있는 아래층을 비쳐 보인다
    m.floors.forEach((f, i) => {
      const g = this.built.floors.get(f.level);
      if (m.indoor) {
        const ex = level == null, below = at - i;
        g.visible = ex ? !f.x : !below || (m.style === 'ship' ? below > 0 && below < 3 : i === base && !f.x);
        g.position.y = this.lift(f.level);
        const dim = ex || !below ? 1 : 0.34; g.userData.mats.forEach((q) => (q.uniforms.uDim.value = dim));
        g.children[1].visible = ex || !below;
      } else {
        g.visible = f.level === level; if (m.deep) { const near = level != null && !g.visible && f.level < 1, over = near && f.level > level; g.visible ||= near; g.children.forEach((c, k) => { c.renderOrder = over ? -1 : 0; c.visible = !near || !k; }); g.userData.mats.forEach((q) => { q.uniforms.uDim.value = near ? 0.36 : 1; q.depthTest = !over; q.depthWrite = !over && !q.transparent; }); return; } // 리저브: 다른 지하층은 흐리게 깔아 둔다. 보고 있는 층보다 위에 있어도 가리지 않게 먼저 그린다
        if (!this.gar) return; // 지하 주차장은 밖에서도 입구 너머로 보이게 천장까지 늘려 둔다. 2층에서는 뚫린 자리로 1층이 보인다
        const out = f.u && level == null, low = level > f.level && !f.u; g.visible ||= out || low; g.scale.y = out ? 1.9 : 1; g.position.y = out ? f.y * -0.9 : 0; g.userData.mats.forEach((q) => (q.uniforms.uDim.value = out ? 0.5 : low ? 0.4 : 1)); g.children[1].visible = !low;
      }
    });
    const cut = !m.indoor && level != null;
    this.U.uCut.value.set(cut ? m.floors[at]?.cut ?? (level < 0 ? -1.2 : Math.max(0, (level - 1) * 3.4) + 0.3) : 1e5, 0, 0);
    this.lit(); this.show(); this.laid(level);
  }
  laid(level) {
    if (this.player) this.placePlayer(false);
    if (this.route) this.setRoute(this.route.src); if (this.map.deep && this.walked) this.setTrail(this.walked);
    this.touch(); this.onFloor?.(level);
  }
  // 홀: 지상은 위층 다리까지 제 높이에 두고 안쪽 건물은 닫아 둔다. 건물에 들어가면 그 층만 벗겨 보이고, 밖은 그 층 높이까지만 남아 어두워진다
  showHall() {
    const b = this.built, lv = this.level, h = !!this.house, L = this.map.floors.map((f) => f.level), at = L.indexOf(lv); this.U.uCut.value.set(1e5, 0, 0);
    L.forEach((l, i) => {
      b.floors.get(l).visible = h ? l > 0 && i <= at : l > 0 === lv > 0; const q = b.inner.get(l); if (!q) return; const under = at - i;
      q.visible = h && l > 0 && (under === 0 || under === 1); q.userData.mats.forEach((m) => (m.uniforms.uDim.value = under ? 0.34 : 1)); q.children[1].visible = !under;
    });
    const F = b.flights, on = (k, v) => { if (F.get(k)) F.get(k).visible = v; }; on('down', true); on('downIn', lv < 0); on('shaft', lv > 0); on('up', h ? lv > 1 : lv > 0); on('high', h ? lv > 2 : lv > 0); b.buildings.visible = !h && lv > 0; this.show();
  }
  show() {
    const b = this.built, lv = this.level, m = this.map, h = !!this.house, on = (k, v) => { if (b[k]) b[k].visible = v; };
    on('roofIn', m.indoor || lv == null); on('rim', lv == null); on('roofOut', !h); on('trees', !h && !(lv != null && (lv < 0 || m.deep))); on('props', !h); on('wires', !h); if (m.deep) { const low = lv != null && lv < 1; for (const k of ['buildings', 'fences', 'rails', 'marks', 'danger', 'props', 'wires']) on(k, !low && !(h && /props|wires/.test(k))); on('foot', low); } // 깊은 지하를 볼 때는 땅 위의 것을 치우고 건물은 바닥 자국만 남긴다
    on('hull', lv == null || lv < 2);
    if (b.ground) { const see = lv != null && (lv < 0 || !!m.deep) && !m.indoor, q = b.ground.material; q.uniforms.uSee.value = see ? 0.24 : 1; if (m.deep) { q.depthWrite = !see; b.ground.renderOrder = see ? -2 : 0; on('rocks', !see); } } // 깊은 지하는 비치는 땅에 가리지 않게 땅을 먼저 그린다
  }
  // 건물 보기: 그 건물만 밝게 남기고, 둘레는 어둡게 깔아 둔다
  setHouse(h) {
    if (h === this.house) return; this.house = h; this.houseZoom = 1; const t = (h?.head || 0) * DEG; this.U.uAxis.value.set(Math.sin(t), Math.cos(t), h ? 1 : 0); this.lit();
    if (this.map.hall) this.showHall(); else this.show(); if (this.route) this.setRoute(this.route.src); this.touch(); this.onHouse?.(h);
  }
  // 밝게 남길 네모. 지하 주차장은 밖의 길까지 이어져 보이게 둘레 24 m 를 더 남긴다
  lit() { const h = this.house, e = this.gar && this.level === this.gar.level ? 24 : 0.6; if (h) this.U.uBox.value.set(h.x, h.z, h.long / 2 + e, h.short / 2 + e); }
  // 내가 없어도 건물 안을 들여다보기
  // 시점을 고정해 두고 보기: 밖에서는 맵 전체, 큰 건물 안에서는 그 건물 전체를 위에서. 내가 돌거나 걸어도 화면은 그대로이고 화살표만 움직인다
  board(ms = 700) {
    const p = this.player, m = this.map; if (!p) return this.fit(ms > 0); const h = p.in?.h || null, to = h || m.indoor || (m.deep && p.level < 1) ? p.level : null, was = this.follow; this.follow = false; this.setHouse(h); if ((to ?? this.rest) !== this.level) this.setFloor(to);
    if (h) { this.whole = false; this.fly(this.houseCam(h, null), ms); } else this.fit(ms > 0); if (was) this.onFollow?.(false);
  }
  enter(h, level = h.levels.findLast((l) => this.map.deep && l < 0) ?? h.levels.find((l) => l > 0 && l !== this.gar?.level) ?? h.levels.at(-1)) { this.touched = performance.now(); this.follow = this.whole = false; this.onFollow?.(false); this.setHouse(h); this.setFloor(level); this.fly(this.houseCam(h, null), 700); }
  leave() { const h = this.house; if (!h) return; if (this.follow) { this.plain = true; this.setFollow(true); return; } this.setHouse(null); this.setFloor(null); if (!this.follow) this.fly({ x: h.x, z: h.z, y: this.gy(h.x, h.z), tilt: 54, dist: Math.max(this.cam.dist, 190), shift: 0 }, 600); }
  // 높이로 내가 있는 층 찾기. 건물 밖이면 null. 벽에 붙어 서거나 문턱을 넘는 중이면 한 걸음 옆의 방으로 본다
  levelAt(x, y, z, exact = false) {
    let best = null, bd = 9; const m = this.map; if (m.apart && y != null) { const q = Object.entries(m.extra.ranges).find(([, [a, b]]) => y >= a && y < b); if (q) return +q[0]; } // 층 사이가 멀리 떨어진 맵은 높이만으로 안다
    for (const any of m.hall ? [false, true] : [m.indoor]) for (const f of best == null ? m.floors : []) { // 홀에서는 그 자리에 바닥이 있는 층부터 본다
      const r = roomAt(f, x, z) || (any ? { y: f.y } : null); if (!r) continue;
      const d = y - r.y, c = d >= -0.8 ? (r.h && d < r.h ? Math.min(d, 1.6) : d) : -d * 3; if (c < bd) { bd = c; best = f.level; } // r.h: 그 높이까지 트인 방(리저브의 나선 계단)
    }
    if (m.indoor) return best ?? m.floors.find((f) => f.level === 1)?.level ?? m.floors[0].level;
    if (bd < 3.4) return best; if (m.deep) return exact || y > this.gy(x, z) - 1.5 ? null : this.beside(x, y, z); if (exact || !m.buildings.some((b) => b.in && y > b.b - 1.5 && y < b.b + b.h - 0.6 && inPoly(b.r, x, z))) return null;
    for (const [a, b] of BESIDE) { const q = this.levelAt(x + a, y, z + b, true); if (q != null) return q; } if (!this.gar) return null; const f = m.floors.filter((q) => y > q.y - 0.5).at(-1); return f && !f.u ? f.level : null; // 쇼핑몰은 층 높이가 정해져 있어 도면에 안 그려진 구석도 층은 안다
  }

  // 깊은 지하의 벽이나 문틀에 걸친 자리: 4 m(땅보다 3 m 넘게 낮으면 10 m) 안에서 높이가 맞는 가장 가까운 방의 층. 방 바로 밑이면 높이는 따지지 않는다
  beside(x, y, z) {
    let best = null, bd = 1e9; const K = y < this.gy(x, z) - 3 ? [0, 1, 2.8, 5, 7.5] : [0, 1, 2.8]; for (const [a, b] of K.flatMap((k) => (k ? BESIDE.map(([a, b]) => [a * k, b * k]) : [[0, 0]]))) for (const f of this.map.floors) { const r = roomAt(f, x + a, z + b), s = Math.hypot(a, b), d = r ? Math.abs(y - 1.6 - r.y) : 9; if ((d < 3 || (r && !s && y < r.y)) && s + d < bd) { bd = s + d; best = f.level; } } return best;
  }

  // 바닥 lo 에서 천장 hi 까지인 자리(탈출구)가 어느 층인지. 땅이 그 안에 들면 땅, 아니면 가장 낮은 층
  levelIn(x, z, lo, hi) {
    const m = this.map, g = m.indoor ? null : this.gy(x, z); if (g != null && g > lo - 1 && g < hi) return this.gar && roomAt(this.gar, x, z) ? this.gar.level : null; let best = null, y = 1e9;
    for (const f of m.floors) { const r = roomAt(f, x, z); if (r && r.y > lo - 1 && r.y < hi && r.y < y) { y = r.y; best = f.level; } } return best ?? this.levelAt(x, lo + 1.5, z);
  }

  // 화면에 담을 넓이: 맵 전체, 실내 맵에서 층을 골랐으면 그 층이 놓인 만큼
  span() {
    const m = this.map, f = m.indoor && !m.hall && this.level != null && m.floors.find((q) => q.level === this.level); if (!f || !f.rooms.length) return { x: m.x0 + m.w / 2, z: m.z0 + m.d / 2, w: m.w, d: m.d };
    if (!f.box) { const q = [1e9, -1e9, 1e9, -1e9]; for (const r of f.rooms) for (let i = 0, p = r.r[0]; i < p.length; i += 2) { q[0] = Math.min(q[0], p[i]); q[1] = Math.max(q[1], p[i]); q[2] = Math.min(q[2], p[i + 1]); q[3] = Math.max(q[3], p[i + 1]); } f.box = { one: true, x: (q[0] + q[1]) / 20, z: (q[2] + q[3]) / 20, w: (q[1] - q[0]) / 10 + 14, d: (q[3] - q[2]) / 10 + 14 }; } return f.box;
  }
  // ── 카메라 ───────────────────────────────
  fit(smooth = true) {
    const m = this.map; if (!m) return; const a = this.camera.aspect, tilt = m.indoor ? 56 : 54, b = this.span();
    const h = m.up * DEG, w = Math.abs(b.w * Math.cos(h)) + Math.abs(b.d * Math.sin(h)), d = Math.abs(b.w * Math.sin(h)) + Math.abs(b.d * Math.cos(h));
    const t = Math.tan((this.camera.fov * DEG) / 2), s = Math.sin(tilt * DEG), c = Math.cos(tilt * DEG); let dist = (Math.max(w / a, d * 0.86) / (2 * t)) * (this.exploded ? 1.25 : 1.0), o = 0;
    if (b.one) { dist = Math.max((d * (s * s - t * t * c * c)) / (2 * s * t), (w * (s + t * c)) / (2 * a * t * s)); o = (Math.hypot(dist, c * d) - dist) / (2 * c); } // 층 하나: 가까운 쪽이 더 커 보이는 만큼 물러나고 내려 잡아 네 끝이 다 들어오게
    const x = b.x - Math.sin(h) * o, z = b.z + Math.cos(h) * o, y = m.indoor ? (this.level != null ? this.map.floors.find((f) => f.level === this.level).y : (m.floors[0].y + m.floors.at(-1).y) / 2) : this.gy(x, z);
    this.follow = false; this.whole = true; if (this.house) { this.setHouse(null); this.setFloor(null); } this.fly({ x, z, y, dist, tilt, heading: m.up, shift: 0 }, smooth ? 700 : 0);
  }
  fly(to, ms = 600, lin = false) {
    if (!ms) { Object.assign(this.cam, to); this.anim = null; this.touch(); return; }
    const from = { ...this.cam }; const t = { ...from, ...to }; t.heading = from.heading + angDiff(from.heading, t.heading);
    this.anim = { from, to: t, t0: performance.now(), ms, lin, jump: lin ? 0 : Math.hypot(t.x - from.x, t.z - from.z) }; this.touch();
  }
  // 좌표를 화면 가운데로
  focus(x, z, dist = 160, level = undefined) {
    this.touched = performance.now(); this.setHouse(null); if (level !== undefined && level !== this.level) this.setFloor(level);
    this.follow = this.whole = false; this.fly({ x, z, y: this.floorY(x, z, this.level), dist: Math.min(this.cam.dist, dist), shift: 0 }, 650);
  }
  // 건물이 화면에 꽉 차게. 건물의 네 방향 가운데 보던 쪽에 가까운 쪽을 위로 둔다. 아주 큰 건물은 내 둘레만
  houseCam(h = this.house, p = this.player && (this.shown || this.player)) {
    const a = this.camera.aspect, up = p && !this.northUp ? p.heading : this.map.up, now = (this.anim?.to || this.cam).heading, off = (k) => Math.abs(angDiff(up, h.head + k * 90)) - (this.follow && Math.abs(angDiff(now, h.head + k * 90)) < 2 ? 14 : 0), /* 비스듬히 볼 때 건물이 이쪽저쪽으로 뒤집히지 않게 보던 쪽을 조금 더 친다 */ K = p ? [0, 1, 2, 3] : a > 1 === h.long > h.short ? [1, 3] : [0, 2], k = K.reduce((x, y) => (off(y) < off(x) ? y : x)), head = h.head + k * 90, t = head * DEG;
    const W = k % 2 ? h.long : h.short, D = k % 2 ? h.short : h.long, cap = this.opt.span || 1e9, w = Math.min(W, cap) / this.houseZoom, d = Math.min(D, cap) / this.houseZoom, [top, low] = this.opt.pad || [0.07, 0.07], tilt = p ? 70 : 80;
    const q = p || h, dx = q.x - h.x, dz = q.z - h.z, hold = (v, m) => clamp(v, -Math.max(0, m), Math.max(0, m)), r = hold(dx * Math.cos(t) + dz * Math.sin(t), (W - w) / 2), u = hold(dx * Math.sin(t) - dz * Math.cos(t), (D - d) / 2);
    const dist = (Math.max((w + 3) / a, ((d + 3) * Math.sin(tilt * DEG)) / (1 - top - low)) / (2 * Math.tan((this.camera.fov * DEG) / 2))) * 1.1;
    return { x: h.x + Math.cos(t) * r + Math.sin(t) * u, z: h.z + Math.sin(t) * r - Math.cos(t) * u, y: p ? p.gy : this.houses.y(h, this.level), dist, tilt, heading: ((head % 360) + 360) % 360, shift: top - low };
  }
  navCam() {
    const near = this.opt.near && this.house; if (this.house && !near) return this.houseCam(); const p = this.shown || this.player; const tall = clamp(this.camera.aspect, 0.6, 1.8);
    return { x: p.x, z: p.z, y: p.gy + this.lift(this.level), dist: near ? clamp(this.navDist * 0.9, 36, 400) : this.navDist, tilt: near ? 66 : clamp(33 + (this.navDist - 60) * 0.055, 33, 62), heading: this.northUp ? this.map.up : p.heading, shift: this.northUp ? 0 : 0.42 / Math.max(1, tall * 0.8) };
  }
  setFollow(on, ms = 700) { this.follow = on && !!this.player; if (this.follow) { this.whole = false; const p = this.player; this.setHouse((!this.plain && p.in?.h) || null); if (p.level !== this.level) this.setFloor(p.level); } if (this.follow) this.chase(ms); this.onFollow?.(this.follow); }
  // 따라가는 자리로 날아간다. 가는 동안에도 내가 움직이면 갈 곳이 함께 움직인다
  chase(ms) { this.fly(this.navCam(), ms); if (this.anim) this.anim.follow = true; this.camV = {}; }
  // 따라가는 동안: 자리는 이미 다듬은 것(shown)이라 그대로 붙고, 도는 것과 높이만 한 번 더 부드럽게. 아직 움직이는 중이면 true
  hold(dt) {
    const c = this.cam, to = this.navCam(), V = this.camV, near = !!this.opt.near, soft = !!this.house && !near; let more = false; for (const k of ['x', 'z', 'y', 'dist', 'tilt', 'shift', 'heading']) {
      if (!soft && (k === 'x' || k === 'z' || k === 'y')) { c[k] = to[k]; V[k] = 0; continue; } const d = k === 'heading' ? angDiff(to[k], c[k]) : c[k] - to[k], e = k === 'heading' ? 0.05 : k === 'shift' ? 1e-4 : 0.01, [x, v] = spin(d, V[k] || 0, soft ? 0.34 : near && k === 'heading' ? 0.18 : 0.26, dt, near && k === 'heading' ? FAST : 1e9); if (Math.abs(x) < e && Math.abs(v) < e * 6) { c[k] = to[k]; V[k] = 0; } else { c[k] = to[k] + x; V[k] = v; more = true; }
    } return more;
  }
  // 가까이·멀리 키. 큰 건물 안에서는 지도로 넘어가고, 한 바퀴 돌면 건물 보기로 돌아온다
  cycle() { const Z = [60, 110, 200, 360], z = Z.find((q) => q > this.navDist + 1) ?? Z[0]; if (this.player?.in?.h) this.plain = this.house ? true : z > 60 && this.plain; this.navDist = z; this.setFollow(true); }
  setNavDist(d) { if (this.house && this.follow && !this.opt.near) this.houseZoom = clamp((this.houseZoom * this.navDist) / d, 0.5, 6); else this.navDist = clamp(d, 35, 700); if (this.follow) this.chase(300); }

  // ── 내 위치 ─────────────────────────────
  // 화면을 보고 짐작한 자리에는 높이가 없다. 밖에서는 땅 위에 놓고, 건물에 들어서면 들어가기 바로 앞의 땅 높이(안에서 찍었으면 그 높이)로 몇 층인지 안다
  soft(p, had = this.sy ?? p.y) { const x = -p.x, z = p.z; if (this.map.indoor) return { y: this.floorY(x, z, p.level) - this.lift(p.level) + 1.5, level: p.level }; if (this.map.deep) { const r = p.level > 0 || p.level == null ? roomAt(this.map.floors.find((f) => f.level === 1), x, z) : { y: this.floorY(x, z, p.level) }; return r && !(p.level > 0 && p.y > r.y + 5) ? { y: r.y + 1.6, level: p.level ?? 1 } : { y: this.gy(x, z) + 1.7, level: null }; } const y = p.y != null && p.d < 12 ? p.y : this.roomy(x, z) ? had ?? this.gy(x, z) + 1.5 : this.gy(x, z) + 1.5; return { y, level: this.levelAt(x, y, z) }; } // 리저브: 지하에 있는지는 따라온 층으로 안다
  // 어느 층이든 그 자리에 도면이 있나
  roomy(x, z) { return this.map.floors.some((f) => roomAt(f, x, z)); }
  // p.est 가 있으면 짐작한 자리: 어긋날 수 있는 거리만큼 둥근 테를 두르고, 매끄럽게 이어 움직인다
  setPlayer(p, ms = 900) {
    if (!p) { this.player = this.shown = null; this.glide.clear(); this.playerObj.visible = this.ringObj.visible = false; this.U.uPlayer.value.w = 0; this.follow = false; this.sy = this.pend = null; this.touch(); return; }
    const soft = p.est != null && this.map ? this.soft(p) : null, w = { x: -p.x, z: p.z, y: soft ? soft.y : p.y, heading: yawToHeading(p.yaw), t: p.t, est: p.est ?? null };
    const lev = soft ? soft.level : this.levelAt(w.x, w.y, w.z), old = this.player, was = [this.house, this.level];
    w.level = lev; w.in = this.houses.of(w); if (w.in?.off) w.level = w.in.level; if (!soft || !this.roomy(w.x, w.z)) this.sy = w.y; if (soft && old?.est != null) this.steady(w, old); else this.pend = null; if (!w.in?.h) this.plain = false; this.player = w; if (this.follow || !old) { this.setHouse((!this.plain && w.in?.h) || null); if (w.level !== this.level) this.setFloor(w.level); }
    this.placePlayer(!(old && ms && Math.hypot(old.x - w.x, old.z - w.z) < 400)); this.playerObj.visible = true;
    if (this.follow && !old) this.chase(0); else if (this.follow && (was[0] !== this.house || was[1] !== this.level)) this.chase(650); // 건물이나 층이 바뀌면 그쪽으로 날아가고, 그 밖에는 그릴 때마다 조금씩 따라간다
    this.touch();
  }
  // ── 친구들 ─────────────────────────────
  // L: [{ id, name, color, p 자리, over 먼저 끝남, note 이름 옆 작은 글 }]. 1초에 한 번쯤 오므로 그 사이는 고르게 이어 움직인다
  setMates(L, onPick) {
    const M = this.mates || (this.mates = new Map()), keep = new Set(L.map((f) => f.id)), at = performance.now(); for (const [id, m] of M) if (!keep.has(id)) { this.dropMate(m); M.delete(id); }
    for (const f of L) {
      const s = f.p.y == null || this.map.indoor || (this.map.deep && f.p.est) ? this.soft(f.p, f.p.y) : { y: f.p.y, level: this.levelAt(-f.p.x, f.p.y, f.p.z) }, x = -f.p.x, z = f.p.z, level = s.level, y = (level != null ? this.floorY(x, z, level) - this.lift(level) : Math.max(this.gy(x, z), s.y - 1.7)), look = [f.color, !!f.over, f.p.yaw != null].join(); let m = M.get(f.id); if (m && m.look !== look) { this.dropMate(m); m = null; }
      if (!m) { m = { look, obj: makeMate(f.color, f.over, f.p.yaw != null), label: { cls: `mate${f.over ? ' over' : ''}`, html: '<i></i><span></span>', pr: 40, force: true, anyLevel: true, up: 0 } }; this.dyn.add(m.obj); M.set(f.id, m); } const h = yawToHeading(f.p.yaw ?? 0), to = { x, y, z, h }; m.from = m.now && Math.hypot(m.now.x - x, m.now.z - z) < 60 ? { ...m.now } : to; m.to = to; m.t0 = at; m.level = level; m.r = f.p.est ? f.p.r : 0; m.f = f;
    }
    const sig = L.map((f) => [f.id, f.name, f.color, f.note, !!f.over].join()).join('|'); if (sig !== this.mateSig) { this.mateSig = sig; this.labels?.set(L.map((f) => { const m = M.get(f.id), l = m.label; l.label = f.note ? `${f.name} · ${f.note}` : f.name; l.html = `<i style="background:${f.color}"></i><span></span>`; l.click = onPick && ((e) => { e.stopPropagation(); onPick(f); }); return l; }), 'mates'); } this.placeMates(at); this.touch();
  }
  dropMate(m) { this.dyn.remove(m.obj); m.obj.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
  placeMates(t) {
    let more = false; for (const m of this.mates?.values() || []) { const k = clamp((t - m.t0) / 1000, 0, 1), a = m.from, b = m.to, o = m.obj, s = clamp(Math.min(this.cam.dist * 0.028, 4.4 + this.cam.dist * 0.0098) * (this.house ? 0.62 : 1), 1.2, 23), off = this.map.indoor && !this.sees(m.level); if (k < 1 && (a.x !== b.x || a.z !== b.z || a.h !== b.h)) more = true; const n = (m.now = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, h: a.h + angDiff(a.h, b.h) * k });
      o.position.set(n.x, n.y + this.lift(m.level) + 0.3, n.z); o.rotation.y = -n.h * DEG; o.scale.setScalar(s); if (m.off !== off) { m.off = off; o.children.forEach((c) => { c.userData.a ??= c.material.opacity; c.material.opacity = c.userData.a * (off ? 0.35 : 1); }); } Object.assign(m.label, { x: n.x, y: n.y + s * 1.1 + (this.map.indoor ? 0.4 : 1.2), z: n.z, level: m.level }); } return more;
  }
  get ring() { return this.ringObj.visible; } // 짐작한 자리를 보이는 중인지
  // 내 위치의 모양을 바꾼다
  setMe(kind) { const o = this.playerObj, n = makePlayer(kind); this.meKind = kind; if (o) { n.position.copy(o.position); n.rotation.copy(o.rotation); n.visible = o.visible; this.dyn.remove(o); o.traverse((q) => { q.geometry?.dispose(); q.material?.dispose(); }); } else n.visible = false; this.playerObj = n; this.dyn.add(n); this.touch(); }
  // 짐작한 자리가 문턱에서 안팎으로 오락가락할 때 지도가 깜빡이지 않게, 건물이나 층은 1초 가까이 이어서 달라야 바꾼다
  steady(w, old) { const k = (p) => `${p.in?.h?.i ?? ''}/${p.level}`, a = k(w), t = performance.now(); if (a === k(old)) { this.pend = null; return; } if (this.pend?.k !== a) this.pend = { k: a, t }; if (t - this.pend.t < 900) { w.in = old.in; w.level = old.level; } else this.pend = null; }
  placePlayer(snap = true) {
    const p = this.player, tall = this.map.deep && p.level != null && roomAt(this.map.floors.find((f) => f.level === p.level), p.x, p.z)?.h; p.gy = tall ? p.y - 1.6 : p.level != null ? this.floorY(p.x, p.z, p.level) - this.lift(p.level) : Math.max(this.gy(p.x, p.z), p.y - 1.7);
    const t = performance.now(), q = { x: p.x, z: p.z, gy: p.gy, heading: p.heading, r: p.est > 4 ? p.est : 0 }; snap ? this.glide.snap(q, t) : this.glide.to(q, t); this.putPlayer(this.glide.now);
  }
  putPlayer(g) {
    const y = g.gy + this.lift(this.player?.level), o = this.playerObj, R = this.ringObj; this.shown = { x: g.x, y, z: g.z, heading: g.heading, gy: g.gy }; o.position.set(g.x, y + 0.35, g.z); o.rotation.y = -g.heading * DEG; this.U.uPlayer.value.set(g.x, y, g.z, 1);
    R.visible = g.r > 0.5; if (R.visible) { R.position.set(g.x, y + 0.3, g.z); R.scale.set(g.r, 1, g.r); }
  }

  // ── 경로 ───────────────────────────────
  // src: [{pts:[[x,z,level?]...], kind}] 월드 좌표
  // 지도에 붙은 가는 선 하나(가려진 곳은 옅게)와, 그 위로 목적지까지 흘러가는 작은 화살표들(Flow)
  setRoute(src) {
    for (const o of this.route?.objs || []) { this.dyn.remove(o); o.material.dispose(); o.geometry.dispose(); } this.route = null; this.arrows.set([]);
    if (!src?.length || !this.map) { this.touch(); return; }
    const R = (this.route = { src, objs: [], first: null }), L = [];
    src.forEach((s, i) => {
      if (s.pts.length < 2) return; const later = s.kind !== 'next' && i > 0, lines = splitLevels(s.pts), from = { value: 1e9 }; let far = 0, past = null; if (!i) R.first = { pts: lines.flat(), from };
      for (const ln of lines.reverse()) { // 끝에서부터: 남은 거리를 쌓아 간다
        const len = ln.reduce((a, p, k) => (k ? a + Math.hypot(p[0] - ln[k - 1][0], p[1] - ln[k - 1][1]) : 0), 0), end = ln.at(-1); if (past) far += Math.hypot(past[0] - end[0], past[1] - end[1]); const rest = far; far += len; past = ln[0]; const lev = ln[0][2], up = this.map.indoor || (lev != null && lev !== 1); const off = !this.sees(lev) && (this.map.indoor || !!this.house || up);
        const gy = up ? (x, z) => this.floorY(x, z, lev) : this.map.deep ? (x, z) => this.walkY(x, z) : (x, z) => this.gy(x, z), q = pathGeo(ln, gy, up ? 1.5 : this.map.cell * 0.4, rest); if (!q) continue;
        const uni = (fade) => ({ uC: { value: hex(later ? '#5b83b5' : '#2f9bff') }, uFade: { value: (off ? 0.3 : 1) * fade }, uPx: { value: later ? 5 : 6 }, uFrom: from });
        const o = new T.Mesh(q.g, pathMat(this.U, uni(1))), thru = new T.Mesh(q.g, pathMat(this.U, uni(0.38), { depthTest: false, polygonOffset: false })); o.renderOrder = 20; thru.renderOrder = 19; o.frustumCulled = thru.frustumCulled = false; this.dyn.add(thru, o); R.objs.push(thru, o);
        L.push({ P: q.P, D: q.D, a: (off ? 0.3 : 1) * (later ? 0.5 : 1), last: rest < 0.01, get from() { return from.value; } });
      }
    });
    this.arrows.set(L); this.trim(); this.touch();
  }
  // 걸어온 만큼 길의 앞쪽을 지운다: 내 자리에서 가장 가까운 길 위의 점까지 남은 거리
  trim() {
    const F = this.route?.first, me = this.shown; if (!F || !me) return; const P = F.pts; let best = 1e9, at = null, left = 0; for (let i = P.length - 1; i > 0; i--) { const [ax, az] = P[i - 1], [bx, bz] = P[i], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 1e-3) continue; const t = clamp(((me.x - ax) * dx + (me.z - az) * dz) / (l * l), 0, 1), d = left + l * (1 - t), far = Math.hypot(ax + dx * t - me.x, az + dz * t - me.z) + (F.at != null ? Math.min(6, Math.abs(d - F.at) * 0.05) : 0); if (far < best) { best = far; at = d; F.near = [ax + dx * t, az + dz * t]; } left += l; }
    if (at != null) { F.at = at; F.from.value = at + 0.01; }
  }
  setTrail(pts) {
    if (this.trail) { this.dyn.remove(this.trail); this.trail.geometry.dispose(); this.trail.material.dispose(); this.trail = null; }
    this.walked = pts; const low = !!this.map?.deep && this.level != null && this.level < 1, L = [[]]; for (const p of pts || []) if (!this.map.deep || (low ? p[2] === this.level : !(p[2] < 1))) L.at(-1).push(p); else if (L.at(-1).length) L.push([]); // 리저브: 땅 위에서 걸은 길과 지하에서 걸은 길을 보고 있는 층에 맞춰 보인다
    if (L.some((q) => q.length > 1) && !this.map.indoor) { const o = new T.Mesh(ribbonGeo(L.filter((q) => q.length > 1), 1.6, (x, z) => (low ? this.floorY(x, z, this.level) : this.gy(x, z)), this.map.cell * 0.5, 0.22), ribbonMat(this.U, 'float d=step(fract(vU.x/4.),.5); c=vec3(.95,.97,1.); a=.55*d*(1.-smoothstep(.55,.8,abs(vU.y)));')); o.renderOrder = 18; o.frustumCulled = false; this.dyn.add(o); this.trail = o; }
    this.touch();
  }
  // 목표 지점에 세우는 빛기둥
  setBeacon(p, color = '#ffc531') {
    if (this.beacon) { this.dyn.remove(this.beacon); this.beacon.geometry.dispose(); this.beacon.material.dispose(); this.beacon = null; }
    if (p && this.map) { const h = this.map.indoor ? 9 : 46, g = new T.CylinderGeometry(1, 1, h, 14, 1, true); g.translate(0, h / 2, 0);
      const mt = new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide, uniforms: { ...this.U, uC: { value: hex(color) }, uH: { value: h } }, vertexShader: 'varying float vY; varying vec3 vN,vV; void main(){ vY=position.y; vec4 p=modelMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-p.xyz); gl_Position=projectionMatrix*viewMatrix*p; }', fragmentShader: 'precision highp float; uniform vec3 uC; uniform float uH,uTime; varying float vY; varying vec3 vN,vV; void main(){ float t=vY/uH; float f=pow(abs(dot(vN.xz,normalize(vV.xz))),1.6); gl_FragColor=vec4(uC,(1.-t)*(1.-t)*(.16+.34*f)*(.86+.14*sin(uTime*2.-t*9.))); }' });
      const o = new T.Mesh(g, mt); o.position.set(p.x, this.floorY(p.x, p.z, p.level), p.z); o.renderOrder = 21; o.frustumCulled = false; this.beacon = o; this.dyn.add(o); }
    this.touch();
  }

  resize(w = this.canvas.clientWidth, h = this.canvas.clientHeight, dpr = (this.opt.dpr || Math.min(2, window.devicePixelRatio || 1)) * (this.quality || 1)) {
    if (!w || !h) return;
    this.w = w; this.h = h; this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); this.U.uView.value.set(w, h); this.arrows.resize(w, h, Math.min(dpr, 1.5));
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.follow) Object.assign(this.cam, this.navCam()); this.touch();
  }
  touch() { this.dirty = true; this.onDirty?.(); }

  placeCamera() {
    const c = this.cam, cam = this.camera, h = c.heading * DEG, t = c.tilt * DEG;
    const fx = Math.sin(h), fz = -Math.cos(h);
    const s = c.shift * c.dist * Math.tan((cam.fov * DEG) / 2) / Math.max(0.35, Math.sin(t)); // 중심을 화면 아래로 내린다
    const tx = c.x + fx * s, tz = c.z + fz * s;
    cam.position.set(tx - fx * Math.cos(t) * c.dist, c.y + Math.sin(t) * c.dist, tz - fz * Math.cos(t) * c.dist);
    if (!this.map?.indoor && this.map) { const g = this.gy(cam.position.x, cam.position.z) + 4; if (cam.position.y < g) cam.position.y = g; }
    cam.up.set(fx * Math.sin(t), Math.cos(t) + 1e-5, fz * Math.sin(t));
    cam.lookAt(tx, c.y, tz);
    cam.near = Math.max(0.5, c.dist * 0.05); cam.far = c.dist * 6 + 3000; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.U.uEye.value.copy(cam.position); this.U.uFocus.value.set(tx, c.y, tz);
    const f = this.opt.fog; this.U.uFog.value.set(f && this.follow ? f[0] * c.dist : c.dist * 2.2 + 500, f && this.follow ? f[1] * c.dist : c.dist * 4.5 + 1600);
  }

  // 한 번 그린다. 움직임이 남았으면 true
  render(now = performance.now()) {
    let more = false; this.U.uTime.value = (now / 1000) % 1000;
    const dt = clamp((now - (this.lastRender || now)) / 1000, 0, 0.25);
    if (this.player) { this.putPlayer(this.glide.step(now)); if (!this.glide.still) more = true; if (this.route) this.trim(); }
    if (this.follow && !this.anim && this.hold(dt)) more = true;
    if (this.anim) {
      const A = this.anim; if (A.follow && this.follow) { const q = this.navCam(); Object.assign(A.to, q, { heading: A.from.heading + angDiff(A.from.heading, q.heading) }); } const t = clamp((now - A.t0) / A.ms, 0, 1), k = A.lin ? t : ease(t); for (const q of ['x', 'y', 'z', 'dist', 'tilt', 'heading', 'shift']) this.cam[q] = A.from[q] + (A.to[q] - A.from[q]) * k;
      if (A.jump > this.cam.dist * 1.4) this.cam.dist += Math.sin(Math.PI * k) * A.jump * 0.35; // 멀리 갈 때는 잠깐 높이 뜬다
      if (t >= 1) { this.anim = null; this.cam.heading = ((this.cam.heading % 360) + 360) % 360; } else more = true;
    }
    if (this.playerObj.visible) { const s = clamp(Math.min(this.cam.dist * 0.032, 5 + this.cam.dist * 0.011) * (this.house ? 0.62 : 1), 1.3, 26); this.playerObj.scale.setScalar(s); }
    if (this.mates?.size && this.placeMates(now)) more = true;
    if (this.beacon) { const s = clamp(this.cam.dist * 0.008, 0.7, 6); this.beacon.scale.set(s, clamp(this.cam.dist / 160, 0.7, 4), s); }
    this.placeCamera(); this.renderer.render(this.scene, this.camera); if (this.labels) this.labels.update();
    this.dirty = more; this.lastRender = now; return more;
  }
  // 길 위의 화살표만 그린다. 지도는 건드리지 않는다. 흐르는 것이 화면에 있으면 true
  flow(now = performance.now()) { const d = this.cam.dist, s = this.playerObj.visible ? this.playerObj.scale.x * 1.9 : 0, me = this.shown, q = this.route?.first?.near, off = me && q ? Math.hypot(q[0] - me.x, q[1] - me.z) : 0; // 길에서 몇 걸음 벗어나 있으면 내 자리와 길 사이도 잇는다
    return this.arrows.draw(now, this.pv.elements, d, (2 * d * Math.tan((this.camera.fov * DEG) / 2)) / (this.h || 1), Math.max(0, s - off), off > s * 0.8 && off < 25 ? [me.x, me.y + 0.3, me.z, q[0], me.y + 0.3, q[1], s / off] : null); }

  // 화면 점 -> 땅 좌표
  pick(px, py) {
    const v = new T.Vector3((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(this.camera), o = this.camera.position, d = v.sub(o).normalize(); if (d.y >= -0.01) return null;
    if (this.map.indoor) {
      const F = this.map.floors, on = (y, more) => { const t = (y - o.y) / d.y; return { x: o.x + d.x * t, z: o.z + d.z * t, y, ...more }; };
      if (this.map.hall && !this.house && this.level > 0) { // 홀: 닫힌 건물의 벽과 지붕, 다리, 바닥 가운데 먼저 닿는 것
        const B = this.map.buildings, top = Math.max(...B.map((b) => b.b + b.h)); for (let y = top; y > 0; y -= 0.2) { const q = on(y); if (B.some((b) => y > b.b && y <= b.b + b.h && inPoly(b.r, q.x, q.z))) return { ...q, h: this.houses.list[0] }; const f = F.find((f) => f.level > 1 && Math.abs(f.y - y) < 0.1); if (f && f.rooms.some((r) => !r.o && inPoly(r.r, q.x, q.z))) return { ...on(f.y), level: f.level }; }
        return on(0, { level: 1 });
      }
      return on(this.level != null ? F.find((f) => f.level === this.level).y : this.cam.y, { level: this.level });
    }
    if (this.gar && this.level > 1) { const f = this.map.floors.find((q) => q.level === this.level), t = (f.y - o.y) / d.y, x = o.x + d.x * t, z = o.z + d.z * t; if (roomAt(f, x, z)) return { x, z, y: f.y }; } // 매장은 땅보다 한참 높아서 그 바닥에 맞춘다
    if (this.map.deep && this.level != null) { const f = this.map.floors.find((q) => q.level === this.level), Y = [...new Set(f.rooms.map((r) => r.y))].sort((a, b) => b - a), on = (y) => { const t = (y - o.y) / d.y; return { x: o.x + d.x * t, z: o.z + d.z * t, y }; }; for (const y of Y) { const q = on(y), r = roomAt(f, q.x, q.z); if (r && Math.abs(r.y - y) < 0.3) return q; } return on(f.y); } // 리저브의 지하: 높은 바닥부터 시선이 닿는 방
    let t = 0, step = this.cam.dist / 60; for (let i = 0; i < 400; i++) { t += step; const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y <= this.gy(x, z)) { let a = t - step, b = t; for (let k = 0; k < 14; k++) { const m = (a + b) / 2; o.y + d.y * m <= this.gy(o.x + d.x * m, o.z + d.z * m) ? (b = m) : (a = m); } return { x: o.x + d.x * b, z: o.z + d.z * b, y: this.gy(o.x + d.x * b, o.z + d.z * b) }; } if (t > this.cam.dist * 8) break; }
    return null;
  }

  // 마우스와 손가락으로 움직이기
  controls(el = this.canvas) {
    const P = new Map(); let mode = null, last = null, moved = 0, pinch = null;
    const pan = (dx, dy) => { const c = this.cam, k = (2 * c.dist * Math.tan((this.camera.fov * DEG) / 2)) / this.h, h = c.heading * DEG, a = -dx * k, b = (dy * k) / Math.max(0.35, Math.sin(c.tilt * DEG)); c.x += Math.cos(h) * a + Math.sin(h) * b; c.z += Math.sin(h) * a - Math.cos(h) * b; const m = this.map; c.x = clamp(c.x, m.x0 - 60, m.x0 + m.w + 60); c.z = clamp(c.z, m.z0 - 60, m.z0 + m.d + 60); if (!m.indoor) c.y += (this.base(c.x, c.z) - c.y) * 0.25; };
    const free = () => { this.anim = null; this.whole = false; if (this.follow) { this.follow = false; this.cam.x = this.U.uFocus.value.x; this.cam.z = this.U.uFocus.value.z; this.cam.shift = 0; this.onFollow?.(false); } };
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => { if (!this.map) return; this.touched = performance.now(); el.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.offsetX, e.offsetY]); moved = 0; last = [e.offsetX, e.offsetY]; mode = e.button === 2 || e.button === 1 || e.ctrlKey || e.shiftKey ? 'turn' : 'pan'; pinch = null; });
    el.addEventListener('pointermove', (e) => {
      if (!P.has(e.pointerId)) return; this.touched = performance.now(); const prev = P.get(e.pointerId); P.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), g = Math.atan2(b[1] - a[1], b[0] - a[0]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (pinch) { free(); this.cam.dist = clamp((this.cam.dist * pinch.d) / d, 30, 3200); this.cam.heading -= (g - pinch.g) / DEG; pan(mx - pinch.mx, my - pinch.my); this.touch(); } pinch = { d, g, mx, my }; moved += 9; return; }
      const dx = e.offsetX - prev[0], dy = e.offsetY - prev[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved < 4) return; free();
      if (mode === 'pan') pan(dx, dy); else { this.cam.heading += dx * 0.32; this.cam.tilt = clamp(this.cam.tilt + dy * 0.22, 18, 89.5); } this.touch();
    });
    const up = (e) => { if (P.has(e.pointerId) && moved < 5 && P.size === 1 && e.button === 0) this.onTap?.(e.offsetX, e.offsetY, e); P.delete(e.pointerId); pinch = null; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', (e) => P.delete(e.pointerId));
    el.addEventListener('wheel', (e) => {
      e.preventDefault(); if (!this.map) return; this.touched = performance.now(); const f = Math.exp(clamp(e.deltaY, -120, 120) * 0.0016);
      if (this.follow) { this.setNavDist(this.navDist * f); return; } free(); const c = this.cam, a = this.pick(e.offsetX, e.offsetY), d0 = c.dist; c.dist = clamp(c.dist * f, 25, 3200);
      if (a) { const k = 1 - c.dist / d0; c.x += (a.x - c.x) * k; c.z += (a.z - c.z) * k; if (!this.map.indoor) c.y += (this.base(c.x, c.z) - c.y) * 0.3; } this.touch();
    }, { passive: false });
  }
}

function splitLevels(pts) { const out = []; let cur = []; for (const p of pts) { if (cur.length && (cur.at(-1)[2] ?? 1) !== (p[2] ?? 1)) { if (cur.length > 1) out.push(cur); cur = []; } cur.push(p); } if (cur.length > 1) out.push(cur); return out; }
export function inRing(r, x, z) { let c = false; const X = x * 10, Z = z * 10; for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) { const zi = r[i * 2 + 1], zj = r[j * 2 + 1]; if (zi > Z !== zj > Z && X < ((r[j * 2] - r[i * 2]) * (Z - zi)) / (zj - zi) + r[i * 2]) c = !c; } return c; }
export const inPoly = (rs, x, z) => inRing(rs[0], x, z) && !rs.slice(1).some((h) => inRing(h, x, z));
export const BESIDE = [0.7, 1.4].flatMap((r) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.cos((k * Math.PI) / 4) * r, Math.sin((k * Math.PI) / 4) * r]));
export function roomAt(f, x, z) { return f.rooms.find((r) => inPoly(r.r, x, z)) || f.stairs.find((r) => inPoly(r.r, x, z)) || null; }

const flat = (pts, y, color, a = 1, order = 32) => { const s = new T.Shape(pts.map(([x, z]) => new T.Vector2(x, -z))); const q = new T.ShapeGeometry(s); q.rotateX(-Math.PI / 2); q.translate(0, y, 0); const m = new T.Mesh(q, new T.MeshBasicMaterial({ color: hex(color), transparent: true, opacity: a, depthTest: false, depthWrite: false, side: T.DoubleSide })); m.renderOrder = order; m.frustumCulled = false; return m; };
const arrow = (k) => [[0, -1.25 * k], [0.86 * k, 0.95 * k], [0, 0.48 * k], [-0.86 * k, 0.95 * k]];
// 친구: 저마다의 색으로 칠한 화살표. 먼저 끝난 친구는 마지막 자리에 옅은 점으로 남는다
function makeMate(color, over, turned) {
  const g = new T.Group(), dot = (r, y, c, a, o) => { const m = new T.Mesh(new T.CircleGeometry(r, 28).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: hex(c), transparent: true, opacity: a, depthTest: false, depthWrite: false, side: T.DoubleSide })); m.position.y = y; m.renderOrder = o; m.frustumCulled = false; return m; };
  if (over || !turned) g.add(dot(0.95, 0, '#ffffff', over ? 0.4 : 1, 28), dot(0.7, 0.02, over ? '#7b8891' : color, over ? 0.8 : 1, 29)); else g.add(flat(arrow(1.22), 0, '#ffffff', 1, 28), flat(arrow(0.92), 0.02, color, 1, 29)); return g;
}
// 짐작한 자리가 어긋날 수 있는 만큼의 둥근 테. 반지름 1로 만들어 두고 늘려 쓴다. 두께는 어디서 보든 2px 쯤
function makeRing() { const m = new T.Mesh(new T.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide, vertexShader: 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 vP; void main(){ float d=length(vP), p=max(fwidth(d),1e-4), q=abs(d-1.)/p; gl_FragColor=vec4(.36,.68,1.,max(.75*(1.-smoothstep(.7,1.7,q)),.07*step(d,1.))); }' })); m.renderOrder = 17; m.frustumCulled = false; m.visible = false; return m; }
// 내 위치의 네 가지 모양. fan: 보는 쪽으로 퍼지는 빛(반지름, 반각, 진하기), parts: 아래에서 위로 쌓는 것들(p 다각형, r 동그라미, o 가는 테). 설정 화면의 작은 그림(meSvg)도 이것으로 그린다
const WH = '#ffffff', BL = '#1f8bff';
export const ME = {
  arrow: { name: '화살표', fan: [4.6, 0.62, 0.42], parts: [{ o: 1.58, c: WH }, { p: arrow(1.32), c: WH }, { p: arrow(1), c: BL }] },
  dot: { name: '동그라미', fan: [4.6, 0.62, 0.42], parts: [{ p: [[0, -2.95], [1, -1.42], [-1, -1.42]], c: WH }, { r: 1.25, c: WH }, { p: [[0, -2.56], [0.6, -1.62], [-0.6, -1.62]], c: BL }, { r: 0.95, c: BL }] },
  wing: { name: '꺾쇠', fan: [4.6, 0.62, 0.42], parts: [{ p: [[0, -1.82], [1.62, 1.16], [0.84, 1.6], [0, 0.08], [-0.84, 1.6], [-1.62, 1.16]], c: WH }, { p: [[0, -1.24], [1.2, 0.98], [0.96, 1.12], [0, -0.58], [-0.96, 1.12], [-1.2, 0.98]], c: BL }] },
  eye: { name: '점과 시야', fan: [7, 0.5, 0.75], parts: [{ r: 1, c: WH }, { r: 0.72, c: BL }] },
};
export const meSvg = (k) => { const m = ME[k], [, half, a] = m.fan, R = 4, f = [-1, -0.5, 0, 0.5, 1].map((q) => `${(Math.sin(half * q) * R).toFixed(2)},${(-Math.cos(half * q) * R).toFixed(2)}`).join(' '); return `<svg viewBox="-3.2 -4.1 6.4 6.4" width="40" height="40"><polygon points="0,0 ${f}" fill="#5ab8ff" opacity="${(a * 0.6).toFixed(2)}"/>${m.parts.map((q) => (q.p ? `<polygon points="${q.p.map((v) => v.join()).join(' ')}" fill="${q.c}"/>` : q.r ? `<circle r="${q.r}" fill="${q.c}"/>` : `<circle r="${q.o}" fill="none" stroke="${q.c}" stroke-width=".16" opacity=".55"/>`)).join('')}</svg>`; };
function makePlayer(kind) {
  const g = new T.Group(), { fan: [r, half, a], parts } = ME[kind] || ME.arrow, put = (geo, mat, y, o) => { const m = new T.Mesh(geo.rotateX(-Math.PI / 2), mat); m.position.y = y; m.renderOrder = o; m.frustumCulled = false; g.add(m); };
  put(new T.CircleGeometry(r, 24, Math.PI / 2 - half, half * 2), new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide, vertexShader: 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `precision highp float; varying vec2 vP; void main(){ float d=length(vP)/${r.toFixed(2)}; gl_FragColor=vec4(.35,.72,1.,${a}*(1.-d)*(1.-d*.4)); }` }), 0, 30);
  parts.forEach((q, i) => { const o = 31 + i, y = 0.01 * i; if (q.p) { const m = flat(q.p, 0, q.c, 1, o); m.position.y = y; g.add(m); } else put(q.r ? new T.CircleGeometry(q.r, 36) : new T.RingGeometry(q.o - 0.08, q.o + 0.08, 40), new T.MeshBasicMaterial({ color: hex(q.c), transparent: true, opacity: q.r ? 1 : 0.55, depthTest: false, depthWrite: false, side: T.DoubleSide }), y, o); }); return g;
}

// 화면에 겹쳐 놓는 HTML 이름표와 표시
export class LabelLayer {
  constructor(el, view) { this.el = el; this.view = view; this.groups = new Map(); this.v = new T.Vector3(); this.max = 400; }
  // items: {x,y,z,level,text,cls,max(보이는 최대 거리),min,pr(우선순위),html,force,click,dot(이보다 멀거나 다른 표시와 겹치면 숨기지 않고 작은 점으로),slide(겹치면 위아래로 비켜 준다)}
  set(items, group = 'base') {
    this.groups.get(group)?.forEach((i) => i.el.remove());
    for (const it of items) { const d = document.createElement('div'); d.className = 'lb ' + (it.cls || ''); if (it.html) { d.innerHTML = it.html; if (it.label) d.querySelector('span').textContent = it.label; } else d.textContent = it.text; if (it.click) { d.classList.add('hit'); d.addEventListener('click', it.click); } d.style.display = 'none'; this.el.append(d); it.el = d; it.on = false; it.bw = 0; }
    this.groups.set(group, items); this.sorted = [...this.groups.values()].flat().sort((a, b) => (b.pr || 0) - (a.pr || 0)); this.view.touch();
  }
  update() {
    const V = this.view, boxes = [], W = V.w, H = V.h, D = V.cam.dist; let n = 0; const m = V.map; if (!m || !this.sorted) return;
    const lv = V.level;
    for (const it of this.sorted) {
      let on = n < this.max && !(it.max && D > it.max) && !(it.min && D < it.min), x = 0, y = 0;
      if (it.top && lv != null && lv < 1) on = false; // 깊은 지하를 볼 때는 땅 위의 이름을 감춘다
      if (on && it.home) on = it.home === 'roof' ? !V.house && lv > 0 : !!V.house; // 홀 안의 닫힌 건물: 밖에서는 지붕 위 이름만
      if (on && it.level !== undefined && !it.anyLevel) on = m.indoor ? (it.levels || [it.level]).some((l) => V.sees(l)) : it.level == null || (lv == null ? !it.hide : it.level === lv) || it.force;
      if (on) { this.v.set(it.x, (it.fy != null && lv != null ? it.fy : it.y) + (m.indoor ? V.lift(it.level ?? lv) : 0) + (it.up || 0), it.z).project(V.camera); on = this.v.z < 1 && Math.abs(this.v.x) < 1.02 && Math.abs(this.v.y) < 1.02; x = (this.v.x * 0.5 + 0.5) * W; y = (0.5 - this.v.y * 0.5) * H; }
      let dot = on && it.dot > 0 && D > it.dot;
      if (on && !dot) {
        if (!it.bw) { it.el.style.display = ''; it.bw = it.el.offsetWidth || 40; it.bh = it.el.offsetHeight || 18; }
        const px = it.pin ? 3 : 5, b = [x - it.bw / 2 - px, y - it.bh / 2 - 3, x + it.bw / 2 + px, y + it.bh / 2 + 3], hit = (o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1];
        if (it.force) for (let k = 0, up = 0; k < 4; k++) { const o = boxes.find((o) => o.f && hit(o)); if (!o) break; up ||= b[1] + b[3] < o[1] + o[3] ? -1 : 1; const d = up < 0 ? o[1] - b[3] : o[3] - b[1]; y += d; b[1] += d; b[3] += d; } // 꼭 보여야 하는 표시끼리 겹치면 위아래로 비켜 준다
        if (it.slide && (it.dy || boxes.some(hit))) { // 겹치면 위아래의 빈 곳으로 비켜 준다. 자꾸 옮겨 다니지 않게 앞서 비킨 쪽부터 본다
          const s = it.bh + 8, free = (d, m = 0) => !boxes.some((o) => b[0] - m < o[2] && b[2] + m > o[0] && b[1] + d - m < o[3] && b[3] + d + m > o[1]); it.dy = it.dy && free(0, 12) ? 0 : [it.dy || 0, 0, -s, s, -2 * s, 2 * s].find((d) => free(d)) || 0; y += it.dy; b[1] += it.dy; b[3] += it.dy;
        }
        if (!it.force && boxes.some(hit)) { if (it.dot) dot = true; else on = false; } else { b.f = it.force; boxes.push(b); n++; }
      }
      if (on && dot !== !!it.far) { it.el.classList.toggle('far', dot); it.far = dot; } if (on !== it.on || !on) { it.el.style.display = on ? '' : 'none'; it.on = on; }
      if (on) it.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    }
  }
}
