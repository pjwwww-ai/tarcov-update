// 맵 자료를 three.js 물체로 바꾼다. 색은 셰이더가 sRGB 값을 그대로 낸다.
import * as T from '../vendor/three.js';
import { groundAt } from './tnm.js';

export const PALETTE = {
  night: {
    sky: '#15191d', ground: ['#39452f', '#6b7072', '#3d444a', '#6a5a42', '#1f4350', '#6a543a', '#2c3a29', '#757061', '#5a6066', '#474c55', '#8d9397', '#5a2d2b'],
    wall: '#8b8f8d', wall2: '#a3937a', wall3: '#8a675a', roof: '#474d52', roof2: '#53565a', glass: '#1d2831', lit: '#ffd79a', lit2: '#cfe6ff',
    tree: '#4d6a3c', tree2: '#6a7f45', rock: '#8c8777', fence: '#a9b3a4', floor: '#8d9296', floorLocked: '#9a7f4e', inwall: '#c9c6bb', stair: '#e0b83c',
  },
};
const hex = (h) => new T.Color().setStyle(h, T.LinearSRGBColorSpace); // 변환 없이 그대로 쓴다

// 모든 재질이 함께 쓰는 값
export function sharedUniforms() {
  const p = PALETTE.night;
  return {
    uSky: { value: hex(p.sky) },
    uFocus: { value: new T.Vector3() },       // 보는 중심
    uFog: { value: new T.Vector2(1e5, 2e5) }, // 중심에서 흐려지는 거리
    uSun: { value: new T.Vector3(-0.52, 0.66, 0.54).normalize() },
    uTime: { value: 0 },
    uPlayer: { value: new T.Vector4(0, 0, 0, 0) },  // xyz, w=1 이면 앞을 가리는 건물을 비운다
    uCut: { value: new T.Vector3(1e5, 0, 0) },      // x: 이 높이 위를 자름, y: 반지름(0=전체)
    uEye: { value: new T.Vector3() },
  };
}

const FOG = /* glsl */`
uniform vec3 uSky; uniform vec3 uFocus; uniform vec2 uFog;
vec3 fogged(vec3 c, vec3 w){ float d=distance(w.xz,uFocus.xz); float f=smoothstep(uFog.x,uFog.y,d); return mix(c,uSky,f); }
`;
const NOISE = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
`;
// 플레이어를 가리는 건물에 구멍을 낸다 (점무늬로 비움)
const PEEK = /* glsl */`
uniform vec4 uPlayer; uniform vec3 uCut; uniform vec3 uEye;
void peek(vec3 w){
  if(uCut.x<1e4){ float dc=distance(w.xz,uPlayer.xz); if(w.y>uCut.x && (uCut.y<=0. || dc<uCut.y)) discard; }
  if(uPlayer.w>0.5){
    vec3 a=uPlayer.xyz+vec3(0.,1.5,0.), d=uEye-a; float L=length(d); d/=L; float t=dot(w-a,d);
    if(t>1.0 && t<L){ float r=length(w-a-d*t); float k=1.-smoothstep(5.,13.,r);
      ivec2 q=ivec2(gl_FragCoord.xy)&3; int b=q.x^q.y; float th=(float((((b&1)<<3)|((q.y&1)<<2)|((b&2))|((q.y&2)>>1)))+.5)/16.;
      if(k*.93>th) discard; }
  }
}
`;

export function buildScene(m, U, opt = {}) {
  const pal = PALETTE.night;
  const root = new T.Group();
  const disposables = [];
  const keep = (o) => (disposables.push(o), o);
  const gy = (x, z) => groundAt(m, x, z);
  const out = { root, m, U, floors: new Map(), gy, dispose() { disposables.forEach((d) => d.dispose()); } };

  // ── 구운 빛 ─────────────────────────────
  const tex = keep(new T.Texture());
  tex.colorSpace = T.NoColorSpace; tex.minFilter = T.LinearFilter; tex.magFilter = T.LinearFilter; tex.generateMipmaps = false; tex.flipY = false;
  const white = document.createElement('canvas'); white.width = white.height = 1; white.getContext('2d').fillStyle = '#ddd'; white.getContext('2d').fillRect(0, 0, 1, 1);
  tex.image = white; tex.needsUpdate = true;
  out.ready = createImageBitmap(new Blob([m.lightWebp], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).then((b) => {
    tex.dispose(); tex.image = b; tex.needsUpdate = true;
  }).catch(() => {});

  // ── 바닥 ────────────────────────────────
  {
    const n = m.mat.length, a = new Uint16Array(n * 4);
    for (let i = 0; i < n; i++) { a[i * 4] = m.pos[i * 3]; a[i * 4 + 1] = m.pos[i * 3 + 1]; a[i * 4 + 2] = m.pos[i * 3 + 2]; a[i * 4 + 3] = m.mat[i]; }
    const g = keep(new T.BufferGeometry());
    g.setAttribute('aPos', new T.BufferAttribute(a, 4));
    g.setIndex(new T.BufferAttribute(m.idx, 1));
    const mat = keep(new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { ...U, uPal: { value: pal.ground.map(hex) }, uLight: { value: tex }, uOrg: { value: new T.Vector4(m.x0, m.z0, m.w, m.d) } },
      vertexShader: /* glsl */`attribute vec4 aPos; uniform vec4 uOrg; varying vec3 vW; flat varying float vM;
        void main(){ vW=vec3(uOrg.x+aPos.x/32., aPos.y/100.-200., uOrg.y+aPos.z/32.); vM=aPos.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: /* glsl */`precision highp float; uniform vec3 uPal[12]; uniform sampler2D uLight; uniform vec4 uOrg; uniform vec3 uSun; uniform float uTime; varying vec3 vW; flat varying float vM;
        ${FOG}${NOISE}
        void main(){
          int k=int(vM+.5); vec3 c=uPal[k];
          float px=length(fwidth(vW.xz));
          float n1=vnoise(vW.xz*.13), n2=vnoise(vW.xz*1.7), n3=vnoise(vW.xz*6.);
          float fine=1.-smoothstep(.15,.9,px);
          if(k==0||k==6){ c*=.8+.34*n1; c=mix(c,c*vec3(1.16,1.1,.8),smoothstep(.55,.85,vnoise(vW.xz*.05+9.))*.5); c*=1.+(n3-.5)*.34*fine; }
          else if(k==2){ c*=.93+.12*n1; c*=1.+(n3-.5)*.1*fine; }
          else if(k==1){ c*=.92+.14*n1; vec2 q=abs(fract(vW.xz/3.)-.5); float j=smoothstep(.5-.02-px*.4,.5,max(q.x,q.y)); c*=1.-.10*j*fine; c*=1.+(n2-.5)*.06; }
          else if(k==3){ c*=.82+.3*n1; c*=1.+(n3-.5)*.3*fine; }
          else if(k==4){ float w=sin(vW.x*.35+uTime*.5+n1*6.)*sin(vW.z*.31-uTime*.4+n1*5.); c*=.9+.12*n1+.05*w; c+=vec3(.05,.07,.08)*smoothstep(.72,1.,vnoise(vW.xz*.5+uTime*.12))*fine; }
          else if(k==7){ c*=.72+.45*n1; c*=1.+(n2-.5)*.3; }
          vec3 nn=normalize(cross(dFdx(vW),dFdy(vW))); if(nn.y<0.) nn=-nn;
          float hill=clamp(dot(nn,uSun)/uSun.y,0.,1.7);
          float l=texture2D(uLight,(vW.xz-uOrg.xy)/uOrg.zw).r;
          c*=mix(vec3(.44,.52,.66),vec3(1.0,.985,.95),l)*(.42+.58*hill);
          gl_FragColor=vec4(fogged(c,vW),1.);
        }`,
    }));
    const mesh = new T.Mesh(g, mat);
    mesh.frustumCulled = false; mesh.name = 'ground';
    root.add(mesh);
    out.ground = mesh;
  }

  // ── 단색 물체용 재질 (정점 색 + 방향 음영) ───
  const solid = (extra = {}) => keep(new T.ShaderMaterial({
    side: extra.side ?? T.FrontSide, transparent: !!extra.alpha, depthWrite: extra.depthWrite ?? true,
    defines: { ...(extra.inst ? { INST: 1 } : {}), ...(extra.peek ? { PEEKED: 1 } : {}) },
    uniforms: { ...U, uAlpha: { value: extra.alpha ?? 1 } },
    vertexShader: /* glsl */`attribute vec3 color; varying vec3 vW,vN,vC;
      void main(){ vec4 p=vec4(position,1.); vN=normal; vC=color;
      #ifdef INST
        p=instanceMatrix*p; vN=mat3(instanceMatrix)*normal;
        #ifdef USE_INSTANCING_COLOR
          vC*=instanceColor;
        #endif
      #endif
      vW=(modelMatrix*p).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    fragmentShader: /* glsl */`precision highp float; uniform vec3 uSun; uniform float uAlpha; varying vec3 vW,vN,vC; ${FOG}
      #ifdef PEEKED
      ${PEEK}
      #endif
      void main(){
      #ifdef PEEKED
        peek(vW);
      #endif
        vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; float s=max(dot(n,uSun),0.); float h=.5+.5*n.y;
        vec3 c=vC*(mix(vec3(.40,.44,.54),vec3(.62,.66,.72),h)+vec3(.58,.54,.46)*s);
        gl_FragColor=vec4(fogged(c,vW),uAlpha); }`,
  }));
  out.solid = solid;

  // ── 건물 ────────────────────────────────
  if (m.buildings.length) {
    const P = [], N = [], A = [], B = [], I = [];
    const roofs = { P: [], N: [], C: [], I: [] };
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const b of m.buildings) {
      const s = rnd(), kind = b.s === 'tower' ? 3 : b.h >= 30 ? 0 : s < 0.42 ? 1 : s < 0.64 ? 2 : 0;
      const y0 = b.b - 1.5, y1 = b.b + b.h, ry = y1 - (b.h > 6 ? 0.8 : 0.25);
      for (const r of b.r) {
        const n = r.length / 2; let u = s * 40;
        let area = 0;
        for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += r[i * 2] * r[j * 2 + 1] - r[j * 2] * r[i * 2 + 1]; }
        const flip = (area > 0) === (r === b.r[0]) ? 1 : -1;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, ax = r[i * 2] / 10, az = r[i * 2 + 1] / 10, bx = r[j * 2] / 10, bz = r[j * 2 + 1] / 10;
          const L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue;
          const nx = ((bz - az) / L) * flip, nz = (-(bx - ax) / L) * flip, k = P.length / 3;
          P.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
          for (let q = 0; q < 4; q++) N.push(nx, 0, nz);
          A.push(u, y0 - b.b, u + L, y0 - b.b, u + L, y1 - b.b, u, y1 - b.b);
          for (let q = 0; q < 4; q++) B.push(b.h, s, kind, L);
          if (flip > 0) I.push(k, k + 2, k + 1, k, k + 3, k + 2); else I.push(k, k + 1, k + 2, k, k + 2, k + 3);
          u += L;
        }
      }
      const c = hex(s < 0.5 ? pal.roof : pal.roof2).multiplyScalar(0.9 + 0.25 * rnd());
      flatPoly(roofs, b.r, ry, c);
      // 옥상 설비
      if (b.h > 8 && !m.indoor) {
        const R = b.r[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (let i = 0; i < R.length; i += 2) { x0 = Math.min(x0, R[i]); x1 = Math.max(x1, R[i]); z0 = Math.min(z0, R[i + 1]); z1 = Math.max(z1, R[i + 1]); }
        const area = ((x1 - x0) * (z1 - z0)) / 100, cnt = Math.min(5, Math.floor(area / 420));
        for (let q = 0; q < cnt; q++) {
          const x = (x0 + (x1 - x0) * (0.15 + 0.7 * rnd())) / 10, z = (z0 + (z1 - z0) * (0.15 + 0.7 * rnd())) / 10, w = 1.6 + 2.6 * rnd(), d = 1.6 + 2 * rnd();
          if ([[-w, -d], [w, -d], [w, d], [-w, d]].every(([a, e]) => inRings(b.r, (x + a) * 10, (z + e) * 10))) boxTo(roofs, x, ry, z, w, 0.8 + 1.5 * rnd(), d, c.clone().multiplyScalar(1.22));
        }
      }
    }
    const g = keep(new T.BufferGeometry());
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
    g.setAttribute('aUv', new T.Float32BufferAttribute(A, 2)); g.setAttribute('aB', new T.Float32BufferAttribute(B, 4)); g.setIndex(I);
    const wall = keep(new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { ...U, uW: { value: [hex(pal.wall), hex(pal.wall2), hex(pal.wall3), hex('#6f7f88')] }, uGlass: { value: hex(pal.glass) }, uLit: { value: hex(pal.lit) }, uLit2: { value: hex(pal.lit2) } },
      vertexShader: /* glsl */`attribute vec2 aUv; attribute vec4 aB; varying vec3 vW,vN; varying vec2 vU; flat varying vec4 vB;
        void main(){ vW=position; vN=normal; vU=aUv; vB=aB; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: /* glsl */`precision highp float; uniform vec3 uW[4],uGlass,uLit,uLit2,uSun; varying vec3 vW,vN; varying vec2 vU; flat varying vec4 vB; ${FOG}${NOISE}${PEEK}
        void main(){
          peek(vW);
          int k=int(vB.z+.5); vec3 c=uW[k]*(.86+.3*fract(vB.y*7.3));
          vec3 n=normalize(vN); bool inner=!gl_FrontFacing;
          float s=max(dot(inner?-n:n,uSun),0.);
          vec3 lightc=vec3(.44,.49,.60)+vec3(.62,.57,.46)*s;
          float px=max(fwidth(vU.x),fwidth(vU.y));
          vec3 em=vec3(0.);
          if(inner){ c*=.55; }
          else if(vB.x>2.8){
            float fh=vB.x<7.?vB.x:3.3, fl=floor(vU.y/fh), v=vU.y-fl*fh;
            float cw=k==3?1.6:(k==2?2.5:3.0), ci=floor(vU.x/cw), u=vU.x-ci*cw;
            float hw=k==3?.62:(k==1?.62:.82), lo=k==3?.35:1.0, hi=k==3?3.05:2.45; if(fh<3.2){lo=.8;hi=min(2.,fh-.5);} 
            float e=px*.75+.02;
            float win=smoothstep(cw*.5-hw-e,cw*.5-hw+e,u)*(1.-smoothstep(cw*.5+hw-e,cw*.5+hw+e,u))*smoothstep(lo-e,lo+e,v)*(1.-smoothstep(hi-e,hi+e,v));
            win*=step(0.,vU.y)*step(fl*fh+hi,vB.x-.3)*step(cw,vB.w);
            float r=h21(vec2(ci+floor(vB.y*991.),fl+floor(vB.y*77.)));
            float lit=step(.9,r)*step(vB.x,60.)+step(.8,r)*step(60.,vB.x);
            vec3 gl=uGlass*(1.+.8*s)+vec3(.02,.03,.04)*r*3.;
            vec3 lc=mix(uLit,uLit2,step(.965,r))*(.62+.38*fract(r*31.));
            float far=smoothstep(.5,1.6,px);
            vec3 wc=mix(gl,lc*.92,lit);
            float cover=(2.*hw/cw)*((hi-lo)/fh);
            c=c*lightc; 
            c*=1.-.16*(1.-smoothstep(.0,.16+px,abs(v-.08)))*(1.-far);
            c=mix(c,wc,win*(1.-far)*.94);
            c=mix(c,mix(c,gl+lc*.10,cover*.9),far);
            em=vec3(1.); 
          }
          if(em.x<.5) c*=lightc;
          c*=.62+.38*smoothstep(-1.,9.,vU.y);
          if(vU.y>vB.x-.35&&!inner&&vB.x>6.) c*=1.28;
          gl_FragColor=vec4(fogged(c,vW),1.);
        }`,
    }));
    const wm = new T.Mesh(g, wall), rg = keep(toGeo(roofs)), rm = new T.Mesh(rg, solid({ peek: true, side: T.DoubleSide }));
    const grp = new T.Group(); grp.add(wm, rm); grp.name = 'buildings'; root.add(grp); out.buildings = grp;
  }

  // ── 울타리, 철길, 차선, 경계선 ─────────────
  if (m.fences.length) {
    const P = [], A = [], I = [];
    for (const f of m.fences) { let u = 0;
      for (let i = 0; i + 3 < f.length; i += 2) {
        let ax = f[i] / 10, az = f[i + 1] / 10; const ex = f[i + 2] / 10, ez = f[i + 3] / 10, L0 = Math.hypot(ex - ax, ez - az), st = Math.max(1, Math.ceil(L0 / (m.cell * 0.7)));
        for (let q = 0; q < st; q++) { const bx = f[i] / 10 + ((ex - f[i] / 10) * (q + 1)) / st, bz = f[i + 1] / 10 + ((ez - f[i + 1] / 10) * (q + 1)) / st, L = L0 / st, k = P.length / 3, ya = gy(ax, az), yb = gy(bx, bz);
          P.push(ax, ya - 0.1, az, bx, yb - 0.1, bz, bx, yb + 2.1, bz, ax, ya + 2.1, az); A.push(u, 0, u + L, 0, u + L, 2.2, u, 2.2); I.push(k, k + 1, k + 2, k, k + 2, k + 3); u += L; ax = bx; az = bz; }
      } }
    const g = keep(new T.BufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aUv', new T.Float32BufferAttribute(A, 2)); g.setIndex(I);
    const mt = keep(new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...U, uC: { value: hex(pal.fence) } },
      vertexShader: `attribute vec2 aUv; varying vec2 vU; varying vec3 vW; void main(){ vU=aUv; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: /* glsl */`precision highp float; uniform vec3 uC; varying vec2 vU; varying vec3 vW; ${FOG}
        void main(){ float px=max(fwidth(vU.x),fwidth(vU.y)); vec2 q=abs(fract(vec2(vU.x+vU.y,vU.x-vU.y)*1.6)-.5); float w=1.-smoothstep(.0,.09+px,min(q.x,q.y));
          float post=1.-smoothstep(.05,.05+px,abs(fract(vU.x/2.6)-.5)*2.6); float top=smoothstep(2.1-px,2.1,vU.y);
          float a=mix(.55*w,.24,smoothstep(.08,.4,px)); a=max(a,max(post,top)*.85); gl_FragColor=vec4(fogged(uC,vW),a); }` }));
    const o = new T.Mesh(g, mt); o.renderOrder = 3; root.add(o); out.fences = o;
  }
  const decal = (lines, width, frag, uni = {}, lift = 0.05, order = 1) => {
    const g = keep(ribbonGeo(lines, width, gy, m.cell * 0.5, lift));
    const mt = keep(ribbonMat(U, frag, uni)); const o = new T.Mesh(g, mt); o.renderOrder = order; o.frustumCulled = false; root.add(o); return o;
  };
  const dm = (f) => { const a = []; for (let i = 0; i < f.length; i += 2) a.push([f[i] / 10, f[i + 1] / 10]); return a; };
  if (m.rails.length) decal(m.rails.map(dm), 2.6, `float x=abs(vU.y); float tie=step(.5,fract(vU.x/1.1))*step(x,1.2); float rail=1.-smoothstep(.07,.07+px,abs(x-.76)); float far=smoothstep(.3,1.1,px);
     c=mix(vec3(.27,.23,.2),vec3(.62,.62,.62),rail); a=mix(max(rail,tie*.8),.45*step(x,1.25),far);`);
  const marks = (m.marks || []).map(dm).concat((m.roads || []).filter((r) => r[r.length - 1] >= 7.5).map((r) => dm(r.slice(0, -1))));
  if (marks.length) decal(marks, 0.34, `float d=step(fract(vU.x/7.),.45); c=vec3(.80,.79,.72); a=.62*d*(1.-smoothstep(.10,.17,abs(vU.y)))*(1.-smoothstep(.25,1.1,px));`);
  if (m.border.length) out.border = decal(m.border.map(dm), 1.6, `float d=step(fract(vU.x/5.),.6); c=vec3(.86,.42,.33); a=.55*d*(1.-smoothstep(.35,.8,abs(vU.y)));`, {}, 0.12, 2);

  // ── 위험 구역 ───────────────────────────
  if (m.danger.length) {
    const D = { P: [], N: [], C: [], I: [] }, c = hex('#ffffff');
    for (const r of m.danger) flatPoly(D, r, 0, c);
    for (let i = 0; i < D.P.length; i += 3) D.P[i + 1] = gy(D.P[i], D.P[i + 2]) + 0.25;
    const g = keep(toGeo(D));
    const o = new T.Mesh(g, keep(new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12, uniforms: { ...U },
      vertexShader: `varying vec3 vW; void main(){ vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: `precision highp float; varying vec3 vW; ${FOG} void main(){ float s=step(.5,fract((vW.x+vW.z)/5.)); gl_FragColor=vec4(fogged(vec3(.78,.2,.17),vW),.16+.16*s); }` })));
    o.renderOrder = 2; root.add(o); out.danger = o;
  }

  // ── 바위 ────────────────────────────────
  if (m.rocks.length) {
    const R = { P: [], N: [], C: [], I: [] }, base = hex(pal.rock); let sd = 5; const rn = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (const k of m.rocks) {
      const p = dm(k.r), n = p.length; if (n < 3) continue; let cx = 0, cz = 0; for (const [x, z] of p) { cx += x / n; cz += z / n; }
      const col = base.clone().multiplyScalar(0.78 + 0.4 * rn()), y = gy(cx, cz);
      const lv = [0, 0.3, 0.72].map((t, q) => p.map(([x, z]) => { const f = t * (0.85 + 0.3 * rn()); const X = x + (cx - x) * f, Z = z + (cz - z) * f; return [X, (q ? y : Math.min(gy(X, Z), y) - 0.6) + (q === 1 ? k.h * (0.5 + 0.25 * rn()) : q === 2 ? k.h * (0.85 + 0.2 * rn()) : 0), Z]; }));
      for (let q = 0; q < 2; q++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(R, lv[q][i], lv[q + 1][i], lv[q][j], col, [cx, y, cz]); tri(R, lv[q][j], lv[q + 1][i], lv[q + 1][j], col, [cx, y, cz]); }
      const topc = [cx, y + k.h, cz]; for (let i = 0; i < n; i++) tri(R, lv[2][i], topc, lv[2][(i + 1) % n], col, [cx, y, cz]);
    }
    const o = new T.Mesh(keep(toGeo(R)), solid({ side: T.DoubleSide })); root.add(o); out.rocks = o;
  }

  // ── 나무 ────────────────────────────────
  const nt = m.trees.length / 4;
  if (nt && opt.trees !== false) {
    const kinds = [coniferGeo(pal), leafyGeo(pal)].map(keep), mt = solid({ inst: true }), M = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), col = new T.Color();
    const grp = new T.Group(); grp.name = 'trees';
    const step = Math.max(1, Math.ceil(nt / (opt.maxTrees || 9000)));
    for (const kd of [0, 1]) {
      const list = []; for (let i = 0; i < nt; i += step) if (m.trees[i * 4 + 3] === kd) list.push(i);
      if (!list.length) continue;
      const im = new T.InstancedMesh(kinds[kd], mt, list.length);
      list.forEach((i, k) => { const x = m.x0 + m.trees[i * 4] / 10, z = m.z0 + m.trees[i * 4 + 1] / 10, s = m.trees[i * 4 + 2] / 100, h = ((i * 7919) % 997) / 997;
        q.setFromAxisAngle(up, h * 6.28); M.compose(new T.Vector3(x, gy(x, z) - 0.1, z), q, new T.Vector3(s, s * (0.9 + 0.3 * h), s)); im.setMatrixAt(k, M); im.setColorAt(k, col.setRGB(0.82 + 0.34 * h, 0.86 + 0.24 * ((h * 13) % 1), 0.8 + 0.2 * h)); });
      im.frustumCulled = false; grp.add(im); disposables.push(im);
    }
    root.add(grp); out.trees = grp;
  }

  // ── 송전탑과 전선 ────────────────────────
  if (m.pylons.length || m.wires.length) {
    const P = [], L = (a, b) => P.push(...a, ...b), H = 22;
    for (const [x, z, w0] of m.pylons) { const y = gy(x, z), w = Math.max(1.6, w0 / 2), c = [[-w, -w], [w, -w], [w, w], [-w, w]];
      for (let i = 0; i < 4; i++) { const [a, b] = c[i], [e, f] = c[(i + 1) % 4]; L([x + a, y, z + b], [x + a * 0.2, y + H, z + b * 0.2]);
        for (let k = 0; k < 5; k++) { const t = k / 5, u = (k + 1) / 5, s = 1 - 0.8 * t, v = 1 - 0.8 * u; L([x + a * s, y + H * t, z + b * s], [x + e * v, y + H * u, z + f * v]); } } }
    for (const w of m.wires) { const p = dm(w); for (let i = 0; i + 1 < p.length; i++) { const [ax, az] = p[i], [bx, bz] = p[i + 1], ya = gy(ax, az) + H - 1, yb = gy(bx, bz) + H - 1, dl = Math.hypot(bx - ax, bz - az), sag = Math.min(6, dl * 0.04); let pr = null; for (let k = 0; k <= 10; k++) { const t = k / 10, q = [ax + (bx - ax) * t, ya + (yb - ya) * t - sag * 4 * t * (1 - t), az + (bz - az) * t]; if (pr) L(pr, q); pr = q; } } }
    const g = keep(new T.BufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
    const o = new T.LineSegments(g, keep(new T.ShaderMaterial({ transparent: true, uniforms: { ...U }, vertexShader: `varying vec3 vW; void main(){ vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`, fragmentShader: `precision highp float; varying vec3 vW; ${FOG} void main(){ gl_FragColor=vec4(fogged(vec3(.60,.63,.62),vW),.6); }` })));
    root.add(o); out.wires = o;
  }

  // ── 실내 층 ─────────────────────────────
  for (const f of m.floors) {
    const S = { P: [], N: [], C: [], I: [] }, W = { P: [], N: [], C: [], I: [] };
    const cf = hex(pal.floor), cl = hex(pal.floorLocked), cs = hex(pal.stair), cw = hex(pal.inwall), wh = m.indoor ? 2.7 : 2.4;
    const yOf = (e) => (m.flat ? e.y : e.y);
    for (const r of f.rooms) flatPoly(S, r.r, yOf(r) + 0.12, r.k ? cl : cf);
    for (const r of f.stairs) flatPoly(S, r.r, yOf(r) + 0.2, cs);
    for (const w of f.walls) { const y = yOf(w); wallsTo(W, w.r, y, y + wh, cw); flatPoly(W, w.r, y + wh, cw.clone().multiplyScalar(1.12)); }
    const g = new T.Group(); g.visible = false;
    g.add(new T.Mesh(keep(toGeo(S)), solid({ side: T.DoubleSide })), new T.Mesh(keep(toGeo(W)), solid({ side: T.DoubleSide })));
    g.userData = f; root.add(g); out.floors.set(f.level, g);
  }
  return out;
}

// ── 도형 도우미 ────────────────────────────
export function toGeo(o) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(o.P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(o.N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(o.C, 3));
  g.setIndex(o.I); return g;
}
function inRings(rs, x, z) { let c = false; for (const r of rs) for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) { const xi = r[i * 2], zi = r[i * 2 + 1], xj = r[j * 2], zj = r[j * 2 + 1]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; }
export function flatPoly(o, rings, y, c) {
  const V = rings.map((r) => { const a = []; for (let i = 0; i < r.length; i += 2) a.push(new T.Vector2(r[i] / 10, r[i + 1] / 10)); return a; });
  if (V[0].length < 3) return;
  const cw = T.ShapeUtils.isClockWise(V[0]); if (cw) V[0].reverse();
  for (let i = 1; i < V.length; i++) if (!T.ShapeUtils.isClockWise(V[i])) V[i].reverse();
  const f = T.ShapeUtils.triangulateShape(V[0], V.slice(1)), k = o.P.length / 3;
  for (const v of V.flat()) { o.P.push(v.x, y, v.y); o.N.push(0, 1, 0); o.C.push(c.r, c.g, c.b); }
  for (const [a, b, d] of f) o.I.push(k + a, k + d, k + b);
}
export function wallsTo(o, rings, y0, y1, c) {
  for (const r of rings) { const n = r.length / 2; let area = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += r[i * 2] * r[j * 2 + 1] - r[j * 2] * r[i * 2 + 1]; }
    const s = (area > 0) === (r === rings[0]) ? 1 : -1;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = r[i * 2] / 10, az = r[i * 2 + 1] / 10, bx = r[j * 2] / 10, bz = r[j * 2 + 1] / 10, L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue;
      const k = o.P.length / 3, nx = ((bz - az) / L) * s, nz = (-(bx - ax) / L) * s; o.P.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az); for (let q = 0; q < 4; q++) { o.N.push(nx, 0, nz); const d = q < 2 ? 0.72 : 1; o.C.push(c.r * d, c.g * d, c.b * d); } o.I.push(k, k + 1, k + 2, k, k + 2, k + 3); } }
}
function boxTo(o, x, y, z, w, h, d, c) {
  const r = [[Math.round((x - w / 2) * 10), Math.round((z - d / 2) * 10), Math.round((x + w / 2) * 10), Math.round((z - d / 2) * 10), Math.round((x + w / 2) * 10), Math.round((z + d / 2) * 10), Math.round((x - w / 2) * 10), Math.round((z + d / 2) * 10)]];
  wallsTo(o, r, y, y + h, c); flatPoly(o, r, y + h, c);
}
function tri(o, a, b, c, col, inside) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const L = Math.hypot(...n) || 1; n = n.map((q) => q / L);
  const f = n[0] * (a[0] - inside[0]) + n[1] * (a[1] - inside[1]) + n[2] * (a[2] - inside[2]) < 0; if (f) n = n.map((q) => -q);
  const k = o.P.length / 3; o.P.push(...a, ...b, ...c); for (let q = 0; q < 3; q++) { o.N.push(...n); o.C.push(col.r, col.g, col.b); } f ? o.I.push(k, k + 2, k + 1) : o.I.push(k, k + 1, k + 2);
}
function cone(o, r0, r1, y0, y1, n, c, tw = 0) {
  for (let i = 0; i < n; i++) { const a = ((i + tw) / n) * 6.2832, b = ((i + 1 + tw) / n) * 6.2832, A = [Math.cos(a) * r0, y0, Math.sin(a) * r0], B = [Math.cos(b) * r0, y0, Math.sin(b) * r0], C = [Math.cos(b) * r1, y1, Math.sin(b) * r1], D = [Math.cos(a) * r1, y1, Math.sin(a) * r1], m = [0, (y0 + y1) / 2 - 0.4, 0];
    tri(o, A, B, C, c, m); if (r1 > 0.01) tri(o, A, C, D, c, m); }
}
function coniferGeo(p) { const o = { P: [], N: [], C: [], I: [] }, c = hex(p.tree); cone(o, 0.16, 0.14, 0, 1.6, 4, hex('#5b4a38')); cone(o, 1.9, 0.5, 1.2, 4.6, 6, c); cone(o, 1.35, 0, 3.9, 8.2, 6, c.clone().multiplyScalar(1.16), 0.5); return toGeo(o); }
function leafyGeo(p) { const o = { P: [], N: [], C: [], I: [] }, c = hex(p.tree2); cone(o, 0.17, 0.13, 0, 2.2, 4, hex('#5b4a38')); cone(o, 0.9, 2.1, 1.9, 3.3, 6, c.clone().multiplyScalar(0.82)); cone(o, 2.1, 1.7, 3.3, 4.6, 6, c, 0.2); cone(o, 1.7, 0, 4.6, 6, 6, c.clone().multiplyScalar(1.15), 0.4); return toGeo(o); }

// 땅을 따라가는 띠
export function ribbonGeo(lines, width, gy, step, lift = 0.05) {
  const P = [], A = [], I = [];
  for (const raw of lines) {
    const p = []; for (let i = 0; i + 1 < raw.length; i++) { const [ax, az] = raw[i], [bx, bz] = raw[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step)); for (let k = 0; k < n; k++) p.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]); } if (!raw.length) continue; p.push(raw[raw.length - 1].slice(0, 2));
    if (p.length < 2) continue; let u = 0; const k0 = P.length / 3;
    for (let i = 0; i < p.length; i++) { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)]; let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; if (i) u += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      for (const s of [-1, 1]) { const x = p[i][0] - dz * s * width * 0.5, z = p[i][1] + dx * s * width * 0.5; P.push(x, gy(x, z) + lift, z); A.push(u, s * width * 0.5); }
      if (i) { const k = k0 + i * 2; I.push(k - 2, k - 1, k, k, k - 1, k + 1); } }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aUv', new T.Float32BufferAttribute(A, 2)); g.setIndex(I); return g;
}
export function ribbonMat(U, frag, uni = {}, o = {}) {
  return new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, ...o, uniforms: { ...U, ...uni },
    vertexShader: `attribute vec2 aUv; varying vec2 vU; varying vec3 vW; void main(){ vU=aUv; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `precision highp float; uniform float uTime; ${Object.entries(uni).map(([k, v]) => `uniform ${v.value.isColor || v.value.isVector3 ? 'vec3' : 'float'} ${k};`).join('')} varying vec2 vU; varying vec3 vW; ${FOG} void main(){ float px=max(fwidth(vU.x),fwidth(vU.y)); vec3 c=vec3(1.); float a=1.; ${frag} gl_FragColor=vec4(fogged(c,vW),a); }` });
}
export { hex };
