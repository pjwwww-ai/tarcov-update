// 3D 맵 화면. 카메라, 이름표, 내 위치, 경로를 다룬다.
import * as T from '../vendor/three.js';
import { loadMap, groundAt } from './tnm.js';
import { buildScene, sharedUniforms, ribbonGeo, ribbonMat, hex, PALETTE, toGeo } from './scene.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerpAng = (a, b, t) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;

export class MapView {
  constructor(canvas, opt = {}) {
    this.canvas = canvas; this.opt = opt;
    const r = (this.renderer = new T.WebGLRenderer({ canvas, antialias: opt.antialias !== false, alpha: !!opt.alpha, powerPreference: opt.power || 'default', preserveDrawingBuffer: !!opt.keep, premultipliedAlpha: true }));
    r.outputColorSpace = T.LinearSRGBColorSpace; // 셰이더가 sRGB 값을 바로 낸다
    r.setClearColor(hex(PALETTE.night.sky), opt.alpha ? 0 : 1);
    this.scene = new T.Scene();
    this.scene.matrixWorldAutoUpdate = true;
    this.camera = new T.PerspectiveCamera(opt.fov || 38, 1, 1, 6000);
    this.U = sharedUniforms();
    // heading: 화면 위쪽이 가리키는 방위(도). 0 = 북
    this.cam = { x: 0, z: 0, y: 0, dist: 900, tilt: 52, heading: 0, shift: 0 };
    this.goal = null; this.map = null; this.built = null; this.player = null; this.level = null;
    this.dynamic = new T.Group(); this.scene.add(this.dynamic);
    this.labels = opt.labels ? new LabelLayer(opt.labels) : null;
    this.dirty = true;
    this.resize();
  }

  async load(url, map = null) {
    const m = map || (await loadMap(url));
    if (this.built) { this.scene.remove(this.built.root); this.built.dispose(); }
    this.map = m; this.level = null; this.player = null; this.U.uPlayer.value.w = 0;
    this.built = buildScene(m, this.U, this.opt);
    this.scene.add(this.built.root);
    this.dynamic.clear();
    this.fit();
    this.built.ready.then(() => this.touch());
    return m;
  }
  gy(x, z) { return this.map ? groundAt(this.map, x, z) : 0; }

  // 북쪽(게임 +z 를 위로 놓은 원래 지도 방향)을 화면 위로
  get north() { return this.map ? this.map.north ?? 0 : 0; }

  fit() {
    const m = this.map, a = this.camera.aspect;
    this.cam = { x: m.x0 + m.w / 2, z: m.z0 + m.d / 2, y: 0, dist: 1, tilt: 54, heading: m.up ?? 0, shift: 0 };
    const h = (this.cam.heading * DEG), w = Math.abs(m.w * Math.cos(h)) + Math.abs(m.d * Math.sin(h)), d = Math.abs(m.w * Math.sin(h)) + Math.abs(m.d * Math.cos(h));
    this.cam.dist = Math.max(w / a, d * 0.86) / (2 * Math.tan((this.camera.fov * DEG) / 2)) * 0.98;
    this.cam.y = this.gy(this.cam.x, this.cam.z);
    this.touch();
  }

  resize(w = this.canvas.clientWidth, h = this.canvas.clientHeight, dpr = this.opt.dpr || Math.min(2, window.devicePixelRatio || 1)) {
    if (!w || !h) return;
    this.w = w; this.h = h; this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.touch();
  }
  touch() { this.dirty = true; }

  placeCamera() {
    const c = this.cam, cam = this.camera, h = c.heading * DEG, t = c.tilt * DEG;
    // heading 0 -> 화면 위 = 월드 -Z
    const fx = Math.sin(h), fz = -Math.cos(h);
    const s = c.shift * c.dist * Math.tan((cam.fov * DEG) / 2); // 중심을 화면 아래로 내린다
    const tx = c.x + fx * s, tz = c.z + fz * s;
    cam.position.set(tx - fx * Math.cos(t) * c.dist, c.y + Math.sin(t) * c.dist, tz - fz * Math.cos(t) * c.dist);
    cam.up.set(fx, 0.0001 + Math.cos(t), fz); if (c.tilt > 89) cam.up.set(fx, 0, fz);
    cam.lookAt(tx, c.y, tz);
    cam.near = Math.max(0.5, c.dist * 0.04); cam.far = c.dist * 6 + 3000; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.U.uEye.value.copy(cam.position); this.U.uFocus.value.set(tx, c.y, tz);
    this.U.uFog.value.set(this.opt.fog ? this.opt.fog[0] * c.dist : c.dist * 2.2 + 500, this.opt.fog ? this.opt.fog[1] * c.dist : c.dist * 4.5 + 1600);
  }

  render() {
    this.placeCamera();
    this.renderer.render(this.scene, this.camera);
    if (this.labels) this.labels.update(this);
    this.dirty = false;
  }
}

// 화면에 겹쳐 놓는 HTML 이름표
export class LabelLayer {
  constructor(el) { this.el = el; this.items = []; this.v = new T.Vector3(); }
  set(items) {
    this.el.textContent = ''; this.items = items;
    for (const it of items) { const d = document.createElement('div'); d.className = 'lb ' + (it.cls || ''); d.textContent = it.text; this.el.append(d); it.el = d; it.on = true; }
  }
  update(view) {
    const boxes = [], W = view.w, H = view.h;
    for (const it of this.items) {
      this.v.set(it.x, it.y, it.z).project(view.camera);
      let on = this.v.z < 1 && Math.abs(this.v.x) < 1.05 && Math.abs(this.v.y) < 1.05 && !it.hidden && (!it.max || view.cam.dist < it.max);
      const x = (this.v.x * 0.5 + 0.5) * W, y = (0.5 - this.v.y * 0.5) * H;
      if (on) { if (!it.bw) { it.bw = it.el.offsetWidth || it.text.length * 12; it.bh = it.el.offsetHeight || 18; }
        const b = [x - it.bw / 2 - 3, y - it.bh / 2 - 2, x + it.bw / 2 + 3, y + it.bh / 2 + 2];
        if (!it.force && boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) on = false; else boxes.push(b); }
      if (on !== it.on) { it.el.style.display = on ? '' : 'none'; it.on = on; }
      if (on) it.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    }
  }
}
