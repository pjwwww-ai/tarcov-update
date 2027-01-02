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
    uView: { value: new T.Vector2(1, 1) },    // 화면 크기(px)
    uFog: { value: new T.Vector2(1e5, 2e5) }, // 중심에서 흐려지는 거리
    uSun: { value: new T.Vector3(-0.52, 0.66, 0.54).normalize() },
    uTime: { value: 0 },
    uPlayer: { value: new T.Vector4(0, 0, 0, 0) },  // xyz, w=1 이면 앞을 가리는 건물을 비운다
    uCut: { value: new T.Vector3(1e5, 0, 0) },      // x: 이 높이 위를 자름, y: 반지름(0=전체)
    uEye: { value: new T.Vector3() },
    uBox: { value: new T.Vector4(0, 0, 1, 1) },     // 건물 보기: 가운데 x·z, 긴 쪽·짧은 쪽 절반
    uAxis: { value: new T.Vector3(0, 1, 0) },       // 긴 쪽 방향의 sin·cos, z=1 이면 건물 보기
  };
}

const FOG = /* glsl */`
uniform vec3 uSky; uniform vec3 uFocus; uniform vec2 uFog; uniform vec4 uBox; uniform vec3 uAxis;
vec3 fogged0(vec3 c, vec3 w){ float d=distance(w.xz,uFocus.xz); float f=smoothstep(uFog.x,uFog.y,d); return mix(c,uSky,f); }
float beside(vec3 w){ vec2 q=w.xz-uBox.xy; q=abs(vec2(q.x*uAxis.x-q.y*uAxis.y,q.x*uAxis.y+q.y*uAxis.x))-uBox.zw; return length(max(q,0.)); }
vec3 fogged(vec3 c, vec3 w){ c=fogged0(c,w); return uAxis.z>.5?mix(c,mix(uSky,c,.3),smoothstep(.2,3.,beside(w))):c; }
`;
const NOISE = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
`;
// 플레이어를 가리는 건물에 구멍을 낸다 (점무늬로 비움)
const PEEK = /* glsl */`
uniform vec4 uPlayer; uniform vec3 uCut; uniform vec3 uEye;
void peek(vec3 w){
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
      uniforms: { ...U, uPal: { value: pal.ground.map(hex) }, uLight: { value: tex }, uSee: { value: 1 }, uOrg: { value: new T.Vector4(m.x0, m.z0, m.w, m.d) } },
      vertexShader: /* glsl */`attribute vec4 aPos; uniform vec4 uOrg; varying vec3 vW; flat varying float vM;
        void main(){ vW=vec3(uOrg.x+aPos.x/32., aPos.y/100.-200., uOrg.y+aPos.z/32.); vM=aPos.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: /* glsl */`precision highp float; uniform vec3 uPal[12]; uniform sampler2D uLight; uniform vec4 uOrg; uniform vec3 uSun; uniform float uTime,uSee; varying vec3 vW; flat varying float vM;
        ${FOG}${NOISE}
        void main(){
          if(uSee<.99){ ivec2 q=ivec2(gl_FragCoord.xy)&1; if(q.x!=q.y||uSee<.3&&(((int(gl_FragCoord.x)>>1)&1)==0)) discard; }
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
    mesh.frustumCulled = false; mesh.name = 'ground'; mesh.renderOrder = -2;
    root.add(mesh);
    out.ground = mesh;
  }

  // ── 단색 물체용 재질 (정점 색 + 방향 음영) ───
  const solid = (extra = {}) => keep(new T.ShaderMaterial({
    side: extra.side ?? T.FrontSide, transparent: !!extra.alpha, depthWrite: extra.depthWrite ?? true,
    defines: { ...(extra.inst ? { INST: 1 } : {}), ...(extra.peek ? { PEEKED: 1 } : {}) },
    uniforms: { ...U, uAlpha: { value: extra.alpha ?? 1 }, uDim: { value: 1 } },
    vertexShader: /* glsl */`attribute vec3 color; varying vec3 vW,vN,vC;
      void main(){ vec4 p=vec4(position,1.); vN=normal; vC=color;
      #ifdef INST
        p=instanceMatrix*p; vN=mat3(instanceMatrix)*normal;
        #ifdef USE_INSTANCING_COLOR
          vC*=instanceColor;
        #endif
      #endif
      vW=(modelMatrix*p).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    fragmentShader: /* glsl */`precision highp float; uniform vec3 uSun; uniform float uAlpha,uDim; varying vec3 vW,vN,vC; ${FOG}
      #ifdef PEEKED
      ${PEEK}
      #endif
      void main(){
      #ifdef PEEKED
        peek(vW);
      #endif
        vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; float s=max(dot(n,uSun),0.); float h=.5+.5*n.y;
        vec3 c=vC*(mix(vec3(.40,.44,.54),vec3(.62,.66,.72),h)+vec3(.58,.54,.46)*s);
        c=mix(uSky*1.25,c,uDim);
        gl_FragColor=vec4(fogged(c,vW),uAlpha); }`,
  }));
  out.solid = solid;

  // ── 건물 ────────────────────────────────
  if (m.buildings.length) {
    const KIND = { tower: 3, res: 1, brick: 2, ind: 4, house: 5, tank: 6, pool: 6, frame: 7, shop: 8, mall: 9, deck: 10 };
    const P = [], N = [], A = [], B = [], I = [];
    const roofA = { P: [], N: [], C: [], I: [] }, roofB = { P: [], N: [], C: [], I: [] };
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const b of m.buildings) {
      const roofs = b.in ? roofB : roofA; // 안을 볼 수 있는 건물의 지붕은 따로 둔다
      const s = rnd(), kind = KIND[b.s] ?? (b.h >= 30 ? 0 : s < 0.42 ? 1 : s < 0.64 ? 2 : 0);
      const tank = kind === 6, flatTop = tank || kind === 7 || kind === 10;
      const pitch = b.g ? Math.min(b.g[4] * (kind === 5 ? 0.62 : 0.22), kind === 5 ? 3.4 : 2.2) : 0, wh = Math.max(b.h * 0.55, b.h - pitch);
      const y0 = b.b - (b.f ? 0 : 1.5), y1 = b.b + (b.g ? wh : b.h), ry = y1 - (flatTop || b.g ? 0 : b.h > 6 ? 0.8 : 0.25);
      for (const [ri, r] of b.r.entries()) {
        const n = r.length / 2; let u = s * 40;
        let area = 0;
        for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += r[i * 2] * r[j * 2 + 1] - r[j * 2] * r[i * 2 + 1]; }
        const flip = (area > 0) === (r === b.r[0]) ? 1 : -1;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, ax = r[i * 2] / 10, az = r[i * 2 + 1] / 10, bx = r[j * 2] / 10, bz = r[j * 2 + 1] / 10;
          const L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue;
          const nx = ((bz - az) / L) * flip, nz = (-(bx - ax) / L) * flip, ux = (bx - ax) / L, uz = (bz - az) / L;
          const put = (s0, s1, lo) => { if (s1 - s0 < 0.05 || y1 - lo < 0.05) return; const k = P.length / 3; P.push(ax + ux * s0, lo, az + uz * s0, ax + ux * s1, lo, az + uz * s1, ax + ux * s1, y1, az + uz * s1, ax + ux * s0, y1, az + uz * s0);
            for (let q = 0; q < 4; q++) { N.push(nx, 0, nz); B.push(y1 - b.b, b.in ? s + 2 : s, kind, tank ? 1e3 : L); } A.push(u + s0, lo - b.b, u + s1, lo - b.b, u + s1, y1 - b.b, u + s0, y1 - b.b);
            if (flip > 0) I.push(k, k + 2, k + 1, k, k + 3, k + 2); else I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
          let at = 0; for (const [, , g0, g1, gh] of (b.gap || []).filter((q) => q[0] === ri && q[1] === i)) { put(at, g0 / 10, y0); put(g0 / 10, g1 / 10, b.b + gh / 10); at = g1 / 10; } put(at, L, y0); // 트인 자리는 문틀 위만 남긴다
          u += L;
        }
      }
      const tint = kind === 5 ? ['#5f4a42', '#4b5550', '#5d5a4e', '#57464c'][Math.floor(s * 4)] : kind === 4 ? ['#58626a', '#54605a', '#66625a', '#5d666e'][Math.floor(s * 4)] : tank ? (b.s === 'pool' ? '#2c5866' : '#8b9296') : kind === 9 ? '#59636a' : kind === 10 ? '#8b9092' : s < 0.5 ? pal.roof : pal.roof2;
      const c = hex(tint).multiplyScalar(0.9 + 0.25 * rnd());
      if (b.g && pitch > 0.05) gableTo(roofs, b.g, y1, pitch, kind === 5 ? 0.45 : 0.2, c); else flatPoly(roofs, b.r, ry, c);
      // 옥상 설비
      if (b.h > 8 && !m.indoor && !flatTop && !b.g && !(b.gap && b.h < 12)) {
        const R = b.r[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (let i = 0; i < R.length; i += 2) { x0 = Math.min(x0, R[i]); x1 = Math.max(x1, R[i]); z0 = Math.min(z0, R[i + 1]); z1 = Math.max(z1, R[i + 1]); }
        const area = ((x1 - x0) * (z1 - z0)) / 100, cnt = Math.min(kind === 9 ? 26 : 5, Math.floor(area / 420));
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
      uniforms: { ...U, uW: { value: [pal.wall, pal.wall2, pal.wall3, '#6f7f88', '#7d878a', '#a08f74', '#a3a9ab', '#8a8c8a', '#b3aca0', '#99a2a8', '#8f9496'].map(hex) }, uGlass: { value: hex(pal.glass) }, uLit: { value: hex(pal.lit) }, uLit2: { value: hex(pal.lit2) } },
      vertexShader: /* glsl */`attribute vec2 aUv; attribute vec4 aB; varying vec3 vW,vN; varying vec2 vU; flat varying vec4 vB;
        void main(){ vW=position; vN=normal; vU=aUv; vB=aB; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: /* glsl */`precision highp float; uniform vec3 uW[11],uGlass,uLit,uLit2,uSun; varying vec3 vW,vN; varying vec2 vU; flat varying vec4 vB; ${FOG}${NOISE}${PEEK}
        void main(){
          if(vB.y>=2.&&vU.y>uCut.x||uAxis.z>.5&&vB.y<2.&&vU.y>.8) discard;
          peek(vW);
          int k=int(vB.z+.5); float id=fract(vB.y*7.3); vec3 c=uW[k]*(.86+.3*id);
          vec3 n=normalize(vN); bool inner=!gl_FrontFacing;
          float s=max(dot(inner?-n:n,uSun),0.);
          vec3 lightc=vec3(.44,.49,.60)+vec3(.62,.57,.46)*s;
          float px=max(fwidth(vU.x),fwidth(vU.y)), far=smoothstep(.5,1.6,px);
          bool done=false;
          if(inner&&k!=7){ c*=.55; }
          else if(k==4||k==9){                      // 철판 벽과 높은 띠창
            if(k==4) c=mix(c,c*(id<.33?vec3(.82,.98,.90):id<.66?vec3(1.06,1.,.86):vec3(.88,.95,1.08)),.9);
            float rib=smoothstep(.0,.12+px,abs(fract(vU.x/(k==4?.9:3.2))-.5)-.36); c*=1.-.16*rib*(1.-far);
            float band=smoothstep(vB.x-1.9-px,vB.x-1.9+px,vU.y)*(1.-smoothstep(vB.x-.9-px,vB.x-.9+px,vU.y))*step(4.5,vB.x)*step(6.,vB.w);
            float pane=smoothstep(.06,.10+px,abs(fract(vU.x/2.4)-.5)*-1.+.5); float r=h21(vec2(floor(vU.x/2.4),vB.y*91.));
            vec3 gl=mix(uGlass*(1.+.7*s),uLit*.8,step(.93,r)); c=c*lightc; c=mix(c,gl,band*mix(pane,.8,far)*.9); done=true;
            float door=step(3.2,abs(fract(vU.x/27.+id)*27.-13.5)); if(k==4&&vB.w>14.) c=mix(c*.72,c,max(door,smoothstep(3.6,3.6+px,vU.y)));
          }
          else if(k==5){                             // 살림집
            c=mix(c,c*(id<.25?vec3(.72,.84,.80):id<.5?vec3(1.05,.92,.78):id<.75?vec3(.82,.80,.86):vec3(1.1,1.06,.98)),.9);
            float pl=smoothstep(.40,.48,abs(fract(vU.y/.24)-.5)); c*=1.-.13*pl*(1.-smoothstep(.05,.22,px));
            float cw=3.4, ci=floor(vU.x/cw), u=abs(vU.x-ci*cw-cw*.5), e=px*.75+.02;
            float win=(1.-smoothstep(.55-e,.55+e,u))*smoothstep(1.-e,1.+e,vU.y)*(1.-smoothstep(2.15-e,2.15+e,vU.y))*step(2.9,vB.w)*step(2.4,vB.x);
            float r=h21(vec2(ci,floor(vB.y*991.))); c*=lightc; c=mix(c,mix(uGlass*(1.+.7*s),uLit*.9,step(.78,r)),win*(1.-far*.6)*.95); done=true;
          }
          else if(k==10){ float jn=smoothstep(.47,.495,abs(fract(vU.x/6.)-.5)); c*=1.-.14*jn*(1.-far); }   // 하역장 콘크리트
          else if(k==6){ float sm=smoothstep(.46,.49,abs(fract(vU.y/1.8)-.5)); c*=1.-.14*sm*(1.-far); }
          else if(k==7){                             // 뼈대만 있는 건물
            float fl=abs(fract(vU.y/3.3)-.5)*3.3, co=abs(fract(vU.x/4.6)-.5)*4.6; float slab=step(1.65-.22-px*.5,fl), col=step(2.3-.22-px*.5,co);
            if(max(slab,col)<.5) discard; c*=inner?.6:1.; }
          else if(k==8){                             // 가게
            float fas=step(3.2,vU.y)*step(vU.y,4.3); float gl=step(.5,vU.y)*step(vU.y,2.9)*step(.07,abs(fract(vU.x/2.)-.5)*-1.+.5);
            c=mix(c,vec3(.62,.24,.18)*(.8+.5*id),fas*.85); c*=lightc; c=mix(c,mix(uGlass*1.3,uLit*.95,.55),gl*.85); done=true;
          }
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
            vec3 wc=mix(gl,lc*.92,lit);
            float cover=(2.*hw/cw)*((hi-lo)/fh);
            c=c*lightc;
            c*=1.-.16*(1.-smoothstep(.0,.16+px,abs(v-.08)))*(1.-far);
            c=mix(c,wc,win*(1.-far)*.94);
            c=mix(c,mix(c,gl+lc*.10,cover*.9),far); done=true;
          }
          if(!done) c*=lightc;
          c*=.62+.38*smoothstep(-1.,min(9.,vB.x),vU.y);
          if(vU.y>vB.x-.35&&!inner&&vB.x>6.&&k<4) c*=1.28;
          gl_FragColor=vec4(fogged(c,vW),1.);
        }`,
    }));
    const rmat = solid({ peek: true, side: T.DoubleSide }), grp = new T.Group(); grp.add(new T.Mesh(g, wall));
    if (roofA.I.length) grp.add((out.roofOut = new T.Mesh(keep(toGeo(roofA)), rmat)));
    if (roofB.I.length) grp.add((out.roofIn = new T.Mesh(keep(toGeo(roofB)), rmat)));
    grp.name = 'buildings'; root.add(grp); out.buildings = grp;
    if (m.deep) { const F = { P: [], N: [], C: [], I: [] }, c = hex('#2d363d'); for (const b of m.buildings) flatPoly(F, b.r, b.b + 0.1, c); const o = new T.Mesh(keep(toGeo(F)), solid({ side: T.DoubleSide })); o.material.depthTest = o.material.depthWrite = false; o.renderOrder = -1.5; o.visible = false; root.add(o); out.foot = o; } // 깊은 지하를 볼 때 건물 대신 깔아 둘 자국
  }

  // ── 굴뚝, 등대, 돔, 철탑 ─────────────────
  if (m.props?.length) {
    const O = { P: [], N: [], C: [], I: [] }, red = hex('#8e3b33'), wt = hex('#c9c7c0'), brick = hex('#7d4f40');
    const at = (x, z, y, fn) => { const q = { P: [], N: [], C: [], I: [] }; fn(q); const k = O.P.length / 3; for (let i = 0; i < q.P.length; i += 3) O.P.push(q.P[i] + x, q.P[i + 1] + y, q.P[i + 2] + z); O.N.push(...q.N); O.C.push(...q.C); O.I.push(...q.I.map((i) => i + k)); };
    for (const [kind, x, z, y, a, b, h] of m.props) at(x, z, y, (q) => {
      if (kind === 'chimney') { const n = 7; for (let i = 0; i < n; i++) { const t = i / n, u = (i + 1) / n; cone(q, a + (b - a) * t, a + (b - a) * u, h * t, h * u, 12, i >= n - 3 ? (i % 2 ? wt : red) : brick); } cone(q, b, b * 0.7, h, h + 0.02, 12, hex('#1a1512')); }
      else if (kind === 'lighthouse') { cone(q, a, b, 0, h, 16, wt); cone(q, b * 1.35, b * 1.35, h, h + 0.5, 16, hex('#555b60')); cone(q, b * 0.75, b * 0.75, h + 0.5, h + 3, 12, hex('#ffe2a0')); cone(q, b * 0.95, 0.05, h + 3, h + 4.8, 12, red); }
      else if (kind === 'dome') { const n = 7, c = hex('#b9bfc2'); for (let i = 0; i < n; i++) { const t0 = -0.35 + (i / n) * 1.92, t1 = -0.35 + ((i + 1) / n) * 1.92; cone(q, Math.cos(t0) * a, Math.max(0.02, Math.cos(t1) * a), Math.sin(t0) * a + a * 0.3, Math.sin(t1) * a + a * 0.3, 18, c.clone().multiplyScalar(i % 2 ? 1 : 0.93), 0.5 * (i % 2)); } }
      else if (kind === 'mast') { const bar = (p, r) => { const d = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]; const L = Math.hypot(...d), w = 0.11, u = Math.abs(d[1]) > L * 0.9 ? [w, 0, 0] : [0, w, 0], v = [((d[1] * u[2] - d[2] * u[1]) / L), ((d[2] * u[0] - d[0] * u[2]) / L), ((d[0] * u[1] - d[1] * u[0]) / L)]; const mid = [(p[0] + r[0]) / 2, (p[1] + r[1]) / 2, (p[2] + r[2]) / 2]; const cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [0, 1, 2].map((k) => u[k] * i + v[k] * j)); for (let i = 0; i < 4; i++) { const e = cs[i], f = cs[(i + 1) % 4], A1 = p.map((o, k) => o + e[k]), B1 = p.map((o, k) => o + f[k]), C1 = r.map((o, k) => o + f[k]), D1 = r.map((o, k) => o + e[k]); const col = Math.floor(mid[1] / 6) % 2 ? red : wt; tri(q, A1, B1, C1, col, mid); tri(q, A1, C1, D1, col, mid); } };
        const n = Math.max(4, Math.round(h / 6)), w = (t) => a + (b - a) * t; const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (let i = 0; i < n; i++) { const t = i / n, u = (i + 1) / n; for (let e = 0; e < 4; e++) { const [p, r] = c[e], [p2, r2] = c[(e + 1) % 4]; bar([p * w(t), h * t, r * w(t)], [p * w(u), h * u, r * w(u)]); bar([p * w(t), h * t, r * w(t)], [p2 * w(u), h * u, r2 * w(u)]); } } }
    });
    const o = new T.Mesh(keep(toGeo(O)), solid({ side: T.DoubleSide, peek: true })); root.add(o); out.props = o;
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
  if (m.rails.length) out.rails = decal(m.rails.map(dm), 2.6, `float x=abs(vU.y); float tie=step(.5,fract(vU.x/1.1))*step(x,1.2); float rail=1.-smoothstep(.07,.07+px,abs(x-.76)); float far=smoothstep(.3,1.1,px);
     c=mix(vec3(.27,.23,.2),vec3(.62,.62,.62),rail); a=mix(max(rail,tie*.8),.45*step(x,1.25),far);`);
  const marks = (m.marks || []).map(dm).concat((m.roads || []).filter((r) => r[r.length - 1] >= 7.5).map((r) => dm(r.slice(0, -1))));
  if (marks.length) out.marks = decal(marks, 0.34, `float d=step(fract(vU.x/7.),.45); c=vec3(.80,.79,.72); a=.62*d*(1.-smoothstep(.10,.17,abs(vU.y)))*(1.-smoothstep(.25,1.1,px));`);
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
  if (m.ridx.length) {
    const g = keep(new T.BufferGeometry());
    g.setAttribute('aPos', new T.BufferAttribute(m.rpos, 3)); g.setIndex(new T.BufferAttribute(m.ridx, 1));
    const o = new T.Mesh(g, keep(new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...U, uC: { value: hex(pal.rock) }, uOrg: { value: new T.Vector2(m.x0, m.z0) } },
      vertexShader: `attribute vec3 aPos; uniform vec2 uOrg; varying vec3 vW; void main(){ vW=vec3(uOrg.x+aPos.x/32., aPos.y/100.-200., uOrg.y+aPos.z/32.); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: /* glsl */`precision highp float; uniform vec3 uC,uSun; varying vec3 vW; ${FOG}${NOISE}
        void main(){ vec3 n=normalize(cross(dFdx(vW),dFdy(vW))); if(n.y<0.) n=-n; float s=max(dot(n,uSun),0.); vec3 c=uC*(.78+.34*vnoise(vW.xz*.23));
          c=mix(c,c*vec3(.72,.86,.62),smoothstep(.55,.95,n.y)*smoothstep(.45,.8,vnoise(vW.xz*.4+3.))*.7);
          c*=mix(vec3(.36,.41,.50),vec3(.52,.56,.62),.5+.5*n.y)+vec3(.62,.58,.48)*s; gl_FragColor=vec4(fogged(c,vW),1.); }` })));
    o.frustumCulled = false; root.add(o); out.rocks = o;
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
  const FL = [pal.floor, '#9a7f4e', '#8a8068', '#66798f', '#8e3b38', '#5f7085', '#6a7278', '#3b4349', '#3f7f7c', '#94803c', '#614b8a', '#85443f', '#96643b', '#41774a', '#4169a3', '#4c7468', '#8a7355'].map(hex); // 7 은 도면이 없는 자리, 8부터 14는 '선로의 끝' 안내판의 구역 색, 15 는 물이 찬 통로, 16 은 널빤지
  const wallH = m.style === 'ship' ? 2.1 : m.indoor ? 2.6 : 2.4;
  const storey = (f, pick = () => true, peek = false, flat = true) => {
    const S = { P: [], N: [], C: [], I: [] }, W = { P: [], N: [], C: [], I: [] }, G = { P: [], N: [], C: [], I: [] }, X = { P: [], N: [], C: [], I: [] }, of = (k) => (f[k] || []).filter(pick);
    const cs = hex(pal.stair), cw = hex(pal.inwall), top = cw.clone().multiplyScalar(1.15), th = m.indoor ? 0.3 : 0.12;
    for (const o of of('solid')) flatPoly(S, o.r, f.y + 0.13, hex('#23282c'));
    for (const r of of('rooms')) { if (r.t) continue; const c = FL[r.k] || FL[0]; if (r.k === 7) { flatPoly(X, r.r, r.y + 0.1, c); continue; } flatPoly(S, r.r, r.y + 0.1, c); if (m.indoor || f.deep) wallsTo(S, r.r, r.y + 0.1 - th, r.y + 0.1, c.clone().multiplyScalar(0.6)); }
    for (const o of of('walk')) flatPoly(S, o.r, o.y + 0.14, hex('#8f9698'));
    if (f.u) for (const t of m.tunnels || []) slopeTo(S, t, FL[6].clone().multiplyScalar(0.92), 0.1);
    for (const q of f.slopes || []) slopeTo(S, q, FL[0].clone().multiplyScalar(0.86), 0.1); for (const q of f.flights || []) flightTo(S, q, cs); for (const q of [...(f.slopes || []), ...(f.flights || [])]) if (q[7]) railTo(W, q, cw, top); // 리저브 지하의 비탈과 계단
    if (flat) for (const r of of('stairs')) { if (r.t) continue; flatPoly(S, r.r, r.y + 0.16, cs); stairMarks(S, r.r, r.y, cs); }
    for (const w of of('walls')) { const hi = w.t ?? w.y + wallH; wallsTo(W, w.r, w.b ?? w.y, hi, cw); flatPoly(W, w.r, hi, top); }
    for (const [x, z] of f.cols || []) boxTo(W, x / 10, f.y, z / 10, 0.9, wallH, 0.9, hex('#a9adaa'));
    for (const w of of('low')) { wallsTo(W, w.r, w.y, w.y + 0.9, hex('#8f9aa6')); flatPoly(W, w.r, w.y + 0.9, hex('#a5b0bb')); }
    for (const d of of('doors')) { const c = d.k ? hex('#d04a3c') : hex('#c08a5a'); flatPoly(S, d.r, d.y + 0.13, c); wallsTo(W, d.r, d.y + 2.1, d.y + wallH, c); flatPoly(W, d.r, d.y + wallH, c); }
    for (const o of of('objs')) { const c = hex('#6b7478'); wallsTo(W, o.r, o.y, o.y + o.h, c); flatPoly(W, o.r, o.y + o.h, c.clone().multiplyScalar(1.2)); }
    for (const o of of('pits')) flatPoly(S, o.r, o.y + 0.13, hex('#241c1e'));
    for (const o of of('glass')) wallsTo(G, o.r, o.y, o.t ?? o.y + wallH, hex('#86c8dc')); for (const o of of('marks')) { const c = hex('#a7afb3'); wallsTo(S, o.r, o.y, o.y + o.h, c.clone().multiplyScalar(0.7)); flatPoly(S, o.r, o.y + o.h, c); } // 바닥에 깔린 선로
    const g = new T.Group(); g.visible = false;
    const mats = [solid({ side: T.DoubleSide, peek }), solid({ side: T.DoubleSide, peek })];
    const slab = new T.Mesh(keep(toGeo(S)), mats[0]); if (!m.indoor && !f.u && !f.deep && f.level <= 1) { mats[0].depthTest = mats[0].depthWrite = false; slab.renderOrder = -1; } // 땅이 살짝 솟은 자리에서도 바닥이 가려지지 않게 땅 바로 다음에 그린다
    g.add(slab, new T.Mesh(keep(toGeo(W)), mats[1]));
    for (const [B, alpha] of [[G, 0.38], [X, 0.6]]) if (B.P.length) { const gm = solid({ side: T.DoubleSide, alpha, depthWrite: false }); g.add(new T.Mesh(keep(toGeo(B)), gm)); mats.push(gm); } // 유리, 도면이 없는 자리
    g.userData = { f, mats }; root.add(g); return g;
  };
  if (m.ramps) { // 마당에서 하역장으로 오르는 경사로와, 밖에서 볼 때의 하역장 난간
    const R = { P: [], N: [], C: [], I: [] }, E = { P: [], N: [], C: [], I: [] }, c = hex('#8b9194'), d = hex('#9aa0a2'), deck = m.floors.find((f) => f.low);
    for (const r of m.ramps) slopeTo(R, r, c, 0.05, r[1] - 0.6, 0.7); for (const w of deck?.low || []) { wallsTo(E, w.r, w.y - 0.1, w.y + 0.9, d); flatPoly(E, w.r, w.y + 0.9, d.clone().multiplyScalar(1.15)); }
    root.add((out.ramps = new T.Mesh(keep(toGeo(R)), solid({ side: T.DoubleSide, peek: true }))), (out.rim = new T.Mesh(keep(toGeo(E)), solid({ side: T.DoubleSide, peek: true }))));
  }
  if (!m.hall) for (const f of m.floors) out.floors.set(f.level, storey(f));
  else { // 넓은 홀: 층마다 바깥(다리, 난간)과 건물 안을 따로 둔다. 계단은 층과 층을 잇는 진짜 높이로 세운다
    out.inner = new Map(); out.flights = new Map(); for (const f of m.floors) { out.floors.set(f.level, storey(f, (q) => !q.o, f.level > 1, false)); if (f.rooms.some((q) => q.o)) out.inner.set(f.level, storey(f, (q) => q.o)); }
    const Q = new Map(), c = hex(pal.stair), dark = hex('#33383c'); const at = (k) => Q.get(k) || (Q.set(k, { P: [], N: [], C: [], I: [] }), Q.get(k));
    for (const [a, b, ...q] of m.flights) flightTo(at(`${a < 0 ? 'down' : b > 2 ? 'high' : 'up'}${q.pop() ? 'In' : ''}`), q, c);
    const shaft = at('shaft'), low = m.floors.find((f) => f.level < 0), one = m.floors.find((f) => f.level === 1); // 내려가는 계단 둘레의 벽과 바닥
    for (const r of one.stairs) if (m.flights.some(([a, , x, , z, X, , Z]) => a < 0 && inRings(r.r, (x + X) * 5, (z + Z) * 5))) { wallsTo(shaft, [r.r[0]], low.y, one.y + 0.1, dark); flatPoly(shaft, [r.r[0]], low.y + 0.02, dark.clone().multiplyScalar(0.6)); }
    for (const [k, o] of Q) { const g = new T.Mesh(keep(toGeo(o)), solid({ side: T.DoubleSide, peek: k !== 'down' && k !== 'shaft' })); g.visible = false; root.add(g); out.flights.set(k, g); }
  }
  if (m.extra?.hull) {
    const H = { P: [], N: [], C: [], I: [] }, lo = Math.min(...m.floors.map((f) => f.y)) - 1.5, hi = 17.2;
    for (const r of m.extra.hull) wallsTo(H, r, lo, hi, hex('#5d6f86'));
    const o = new T.Mesh(keep(toGeo(H)), solid({ side: T.DoubleSide, alpha: 0.2, depthWrite: false })); o.renderOrder = 6; root.add(o); out.hull = o;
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
// 매끈한 비탈. lo 까지 옆을 막고, curb 가 있으면 양옆에 난간을 둔다
function slopeTo(o, [x0, y0, z0, x1, y1, z1, w], c, lift = 0, lo = null, curb = 0) {
  const L = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / L, uz = (z1 - z0) / L, n = [-ux * (y1 - y0) / L, 1, -uz * (y1 - y0) / L], p = (t, s, y) => [x0 + ux * L * t - uz * s, y, z0 + uz * L * t + ux * s], Y = (t) => y0 + (y1 - y0) * t + lift, e = c.clone().multiplyScalar(0.78), g = c.clone().multiplyScalar(1.16);
  const quad = (a, b, q, r, v, k) => { const i = o.P.length / 3, e = [0, 1, 2].map((j) => b[j] - a[j]), f = [0, 1, 2].map((j) => q[j] - a[j]), out = (e[1] * f[2] - e[2] * f[1]) * v[0] + (e[2] * f[0] - e[0] * f[2]) * v[1] + (e[0] * f[1] - e[1] * f[0]) * v[2] > 0; for (const s of [a, b, q, r]) { o.P.push(...s); o.N.push(...v); o.C.push(k.r, k.g, k.b); } o.I.push(...(out ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((j) => i + j)); }, h = w / 2;
  quad(p(0, -h, Y(0)), p(1, -h, Y(1)), p(1, h, Y(1)), p(0, h, Y(0)), n, c);
  if (lo != null) for (const s of [-h, h]) quad(p(0, s, lo), p(1, s, lo), p(1, s, Y(1)), p(0, s, Y(0)), [-uz * Math.sign(s), 0, ux * Math.sign(s)], e);
  if (curb) for (const s of [-1, 1]) { const a = h * s, b = (h - 0.35) * s, v = [-uz * s, 0, ux * s]; quad(p(0, a, Y(0)), p(1, a, Y(1)), p(1, a, Y(1) + curb), p(0, a, Y(0) + curb), v, e); quad(p(0, b, Y(0)), p(1, b, Y(1)), p(1, b, Y(1) + curb), p(0, b, Y(0) + curb), v.map((q) => -q), e); quad(p(0, a, Y(0) + curb), p(1, a, Y(1) + curb), p(1, b, Y(1) + curb), p(0, b, Y(0) + curb), n, g); }
}
// 비탈이나 계단 양옆에 기울기를 따라 세우는 벽. q[7] 이 높이
function railTo(o, [x0, y0, z0, x1, y1, z1, w, h], c, top) {
  const L = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / L, uz = (z1 - z0) / L, d = h > 2 ? 0.35 : 0.14, p = (t, s, y) => [x0 + ux * L * t - uz * s, y0 + (y1 - y0) * t + y, z0 + uz * L * t + ux * s];
  for (const s of [-1, 1]) { const a = (w / 2) * s, b = (w / 2 + d) * s, m = p(0.5, (a + b) / 2, h / 2); for (const [q, k] of [[[p(0, a, 0), p(1, a, 0), p(1, a, h), p(0, a, h)], c], [[p(0, b, -0.2), p(1, b, -0.2), p(1, b, h), p(0, b, h)], c], [[p(0, a, h), p(1, a, h), p(1, b, h), p(0, b, h)], top], [[p(0, a, 0), p(0, b, 0), p(0, b, h), p(0, a, h)], c], [[p(1, a, 0), p(1, b, 0), p(1, b, h), p(1, a, h)], c]]) { tri(o, q[0], q[1], q[2], k, m); tri(o, q[0], q[2], q[3], k, m); } }
}
// 그 비탈 위면 높이를, 아니면 null
export function slopeAt(L, x, z) { for (const [x0, y0, z0, x1, y1, z1, w] of L || []) { const dx = x1 - x0, dz = z1 - z0, q = dx * dx + dz * dz, t = ((x - x0) * dx + (z - z0) * dz) / q; if (t >= 0 && t <= 1 && Math.abs((x - x0) * dz - (z - z0) * dx) <= (w / 2) * Math.sqrt(q)) return y0 + (y1 - y0) * t; } return null; }
// 오르막 하나를 디딤판으로. 높이가 같으면 층계참이다
function flightTo(o, [x0, y0, z0, x1, y1, z1, w], c) {
  const L = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / L, uz = (z1 - z0) / L, dy = y1 - y0, n = Math.abs(dy) < 0.05 ? 1 : Math.max(2, Math.round(Math.abs(dy) / 0.3)), rise = dy / n, h = w / 2, d = c.clone().multiplyScalar(0.5), e = c.clone().multiplyScalar(0.72);
  const p = (t, s, y) => [x0 + ux * L * t - uz * h * s, y, z0 + uz * L * t + ux * h * s], quad = (a, b, q, r, v, k) => { const i = o.P.length / 3, e = [0, 1, 2].map((j) => b[j] - a[j]), f = [0, 1, 2].map((j) => q[j] - a[j]), out = (e[1] * f[2] - e[2] * f[1]) * v[0] + (e[2] * f[0] - e[0] * f[2]) * v[1] + (e[0] * f[1] - e[1] * f[0]) * v[2] > 0; for (const s of [a, b, q, r]) { o.P.push(...s); o.N.push(...v); o.C.push(k.r, k.g, k.b); } o.I.push(...(out ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((j) => i + j)); };
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, y = y0 + rise * (i + 1) + 0.1, lo = y - Math.max(Math.abs(rise), 0.15) - 0.22;
    quad(p(a, -1, y), p(b, -1, y), p(b, 1, y), p(a, 1, y), [0, 1, 0], i % 2 ? e : c); quad(p(a, -1, lo), p(a, -1, y), p(a, 1, y), p(a, 1, lo), [-ux, 0, -uz], d); quad(p(b, -1, lo), p(b, -1, y), p(b, 1, y), p(b, 1, lo), [ux, 0, uz], d);
    for (const s of [-1, 1]) quad(p(a, s, lo), p(b, s, lo), p(b, s, y), p(a, s, y), [-uz * s, 0, ux * s], d); }
}
// 계단은 줄무늬로
function stairMarks(o, rings, y, c) {
  const r = rings[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
  if (r.length !== 8 || rings.length > 1) return;
  const lx = x1 - x0, lz = z1 - z0, d = c.clone().multiplyScalar(0.55), n = Math.floor(Math.max(lx, lz) / 4);
  for (let i = 1; i < n; i++) { const t = i / n, q = lx > lz ? [x0 + lx * t - 0.6, z0, x0 + lx * t + 0.6, z0, x0 + lx * t + 0.6, z1, x0 + lx * t - 0.6, z1] : [x0, z0 + lz * t - 0.6, x1, z0 + lz * t - 0.6, x1, z0 + lz * t + 0.6, x0, z0 + lz * t + 0.6]; flatPoly(o, [q], y + 0.19, d); }
}
function gableTo(o, g, y, h, ov, c) {
  let [ax, az, bx, bz, w] = g; const L = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / L, dz = (bz - az) / L; ax -= dx * ov; az -= dz * ov; bx += dx * ov; bz += dz * ov;
  const drop = (h * ov) / w, W = w + ov, px = -dz * W, pz = dx * W, m = [(ax + bx) / 2, y - 2, (az + bz) / 2];
  const A = [ax, y + h, az], B = [bx, y + h, bz], c2 = c.clone().multiplyScalar(0.72);
  for (const s of [1, -1]) { const p = [ax + px * s, y - drop, az + pz * s], q = [bx + px * s, y - drop, bz + pz * s]; tri(o, A, B, q, c, m); tri(o, A, q, p, c, m); }
  for (const [e, x, z] of [[A, ax, az], [B, bx, bz]]) tri(o, e, [x + px, y - drop, z + pz], [x - px, y - drop, z - pz], c2, m);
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
export function ribbonGeo(lines, width, gy, step, lift = 0.05, flatAcross = false) {
  const P = [], A = [], I = [];
  if (lines.length && typeof lines[0][0] === 'number') lines = [lines];
  for (const raw of lines) {
    const p = []; for (let i = 0; i + 1 < raw.length; i++) { const [ax, az] = raw[i], [bx, bz] = raw[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step)); for (let k = 0; k < n; k++) p.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]); } if (!raw.length) continue; p.push(raw[raw.length - 1].slice(0, 2));
    if (p.length < 2) continue; let u = 0; const k0 = P.length / 3;
    for (let i = 0; i < p.length; i++) { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)]; let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; if (i) u += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      const yc = flatAcross ? Math.max(gy(p[i][0], p[i][1]), gy(p[i][0] - dz * width * 0.5, p[i][1] + dx * width * 0.5), gy(p[i][0] + dz * width * 0.5, p[i][1] - dx * width * 0.5)) : 0;
      for (const s of [-1, 1]) { const x = p[i][0] - dz * s * width * 0.5, z = p[i][1] + dx * s * width * 0.5; P.push(x, (flatAcross ? yc : gy(x, z)) + lift, z); A.push(u, s * width * 0.5); }
      if (i) { const k = k0 + i * 2; I.push(k - 2, k - 1, k, k, k - 1, k + 1); } }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aUv', new T.Float32BufferAttribute(A, 2)); g.setIndex(I); return g;
}
export function ribbonMat(U, frag, uni = {}, o = {}, bright = false) {
  return new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, ...o, uniforms: { ...U, ...uni },
    vertexShader: `attribute vec2 aUv; varying vec2 vU; varying vec3 vW; void main(){ vU=aUv; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `precision highp float; uniform float uTime; ${Object.entries(uni).map(([k, v]) => `uniform ${v.value.isColor || v.value.isVector3 ? 'vec3' : 'float'} ${k};`).join('')} varying vec2 vU; varying vec3 vW; ${FOG} void main(){ float px=max(fwidth(vU.x),fwidth(vU.y)); vec3 c=vec3(1.); float a=1.; ${frag} gl_FragColor=vec4(fogged${bright ? '0' : ''}(c,vW),a); }` });
}
// 길: 어디서 보든 굵기가 같은 가는 선. pts [[x,z]..], far: 이 선이 끝난 뒤 그 구간에 남은 거리. 잘게 나눈 점(P)과 점마다 남은 거리(D)도 돌려주어 그 위로 화살표를 흘린다
export function pathGeo(pts, gy, step, far = 0, lift = 0.3) {
  const C = []; for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 1e-3) continue; const n = Math.max(1, Math.ceil(L / step)); for (let k = 0; k < n; k++) C.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]); } C.push(pts.at(-1).slice(0, 2)); if (C.length < 2) return null;
  const N = C.length, P = new Float32Array(N * 3), D = new Float32Array(N), pos = new Float32Array(N * 6), dir = new Float32Array(N * 4), uv = new Float32Array(N * 4), I = []; let d = far; for (let i = N - 1; i >= 0; i--) { if (i < N - 1) d += Math.hypot(C[i + 1][0] - C[i][0], C[i + 1][1] - C[i][1]); D[i] = d; }
  for (let i = 0; i < N; i++) { const [x, z] = C[i], a = C[Math.max(0, i - 1)], b = C[Math.min(N - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, y = gy(x, z) + lift; P.set([x, y, z], i * 3); pos.set([x, y, z, x, y, z], i * 6); dir.set([(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[0] - a[0]) / l, (b[1] - a[1]) / l], i * 4); uv.set([D[i], -1, D[i], 1], i * 4); if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k, k - 1, k + 1); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aDir', new T.BufferAttribute(dir, 2)); g.setAttribute('aUv', new T.BufferAttribute(uv, 2)); g.setIndex(I); return { g, P, D };
}
// uPx: 테두리까지 합친 굵기(px), uFrom: 남은 거리가 이보다 먼 곳(이미 지나온 길)은 그리지 않는다
export function pathMat(U, uni, o = {}) {
  const m = ribbonMat(U, 'if(vU.x>uFrom) discard; float e=abs(vU.y)*uPx*.5, core=1.-smoothstep(1.1,1.9,e), edge=1.-smoothstep(1.9,3.,e); c=mix(vec3(.03,.08,.15),uC,core); a=max(core,edge*.5)*uFade;', uni, o, true);
  m.vertexShader = 'uniform vec2 uView; uniform float uPx; attribute vec2 aDir, aUv; varying vec2 vU; varying vec3 vW; void main(){ vU=aUv; vW=position; mat4 m=projectionMatrix*viewMatrix; vec4 c=m*vec4(position,1.), d=m*vec4(aDir.x,0.,aDir.y,0.); vec2 s=normalize((d.xy*c.w-c.xy*d.w)*uView+vec2(1e-7,0.)); c.xy+=vec2(-s.y,s.x)*aUv.y*uPx/uView*c.w; gl_Position=c; }'; return m;
}
export { hex };
