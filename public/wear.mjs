// Одежда людей: перекраска того, что надето, и вещи поверх — куртка, пальто, чапан, платье из атласа, шапка, доппи.
// Кожа и волосы не меняются: краска ложится только на ткань. Что надеть — решает big-wear.mjs по месту, погоде и празднику.
import * as THREE from './vendor/three/three.module.min.js';
const TOP = new Set([0, 1, 2, 3, 6, 7, 8, 10, 11, 12]), LEG = new Set([14, 15, 18, 19]); // кости: туловище и руки, ноги
const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const tx = new Map(), memo = (k, f) => { if (!tx.has(k)) tx.set(k, f()); return tx.get(k); };
let seed = 7; const r = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const noise = (g, w, h, a, n = 5000) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${a * r()})`; g.fillRect(r() * w, r() * h, 1.5, 1.5); } };
// узоры ткани: светлые, цвет даёт материал; у атласа и чапана — свои цвета
const CLOTH = {
  plain: () => cv(128, 128, (g, w, h) => { g.fillStyle = '#eee'; g.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 2) { g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`; g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); } noise(g, w, h, 0.12); }),
  puffer: () => cv(128, 256, (g, w, h) => { for (let y = 0; y < h; y++) { const u = (y % 32) / 32, l = 120 + 130 * Math.sin(Math.PI * Math.min(1, u * 1.04)) ** 0.6; g.fillStyle = `rgb(${l},${l},${l})`; g.fillRect(0, y, w, 1); } noise(g, w, h, 0.1, 2000); }),
  ikat: () => cv(256, 256, (g, w, h) => { g.fillStyle = '#f3ead2'; g.fillRect(0, 0, w, h); const C = ['#c2183c', '#f0b21b', '#0f8a5f', '#1c4fa3', '#7b1f6b', '#101114']; for (let k = 0; k < 4; k++) { const x = k * 64 + 32; for (let y = 0; y < h; y += 1) { const u = (y + (k % 2) * 64) % 128, d = Math.abs(u - 64) / 64; [[30, 0], [23, k + 1], [15, k + 3], [7, 5]].forEach(([m, c]) => { const q = m * (1 - d) + (r() - 0.5) * 5; if (q > 1) { g.fillStyle = C[c % 6]; g.globalAlpha = 0.9; g.fillRect(x - q, y, q * 2, 1.2); } }); } } g.globalAlpha = 1; for (let i = 0; i < w; i += 3) { g.fillStyle = `rgba(255,255,255,${r() * 0.12})`; g.fillRect(i, 0, 1, h); } }),
  chapan: () => cv(256, 64, (g, w, h) => { const C = ['#20306b', '#20306b', '#b98a2d', '#1c2550', '#6b1f33', '#d9c48a', '#1d5147', '#20306b']; let x = 0, i = 0; while (x < w) { const s = 6 + r() * 12; g.fillStyle = C[i++ % 8]; g.fillRect(x, 0, s, h); x += s; } noise(g, w, h, 0.18, 2500); }),
  plaid: () => cv(128, 128, (g, w, h) => { g.fillStyle = '#ddd'; g.fillRect(0, 0, w, h); for (const [a, s, c] of [[0, 26, 'rgba(0,0,0,.28)'], [46, 8, 'rgba(255,255,255,.5)'], [70, 26, 'rgba(0,0,0,.28)'], [112, 5, 'rgba(180,30,30,.5)']]) { g.fillStyle = c; g.fillRect(a, 0, s, h); g.fillRect(0, a, w, s); } }),
  floral: () => cv(256, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, s = 5 + r() * 7; g.fillStyle = ['#d6456b', '#e8a53a', '#4f8fd0', '#8a5bbf'][i % 4]; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + Math.cos(k * 1.257) * s, y + Math.sin(k * 1.257) * s, s * 0.62, 0, 7); g.fill(); } g.fillStyle = '#f7e7a0'; g.beginPath(); g.arc(x, y, s * 0.45, 0, 7); g.fill(); } }),
};
const cloth = (k) => memo('c' + k, CLOTH[k] || CLOTH.plain);
// где на атласе ткань, её средняя яркость и оттенок кожи этого человека
const jp = (b, i) => new THREE.Vector3().setFromMatrixPosition(b.inv[i].clone().invert()), jy = (b, i, d) => (b.inv[i] ? jp(b, i).y : d), jx = (b, i, d) => (b.inv[i] ? jp(b, i).x : d);
export function study(b) {
  if (b.cloth) return b.cloth; const W = 320, H = 192, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b.mat.map.image, 0, 0, W, H); const D = g.getImageData(0, 0, W, H).data, at = b.geos[0].attributes, n = at.position.count, uv = at.uv, si = at.skinIndex, sw = at.skinWeight, P = at.position;
  const px = (u, v) => { const i = (Math.min(H - 1, Math.max(0, v * H | 0)) * W + Math.min(W - 1, Math.max(0, u * W | 0))) * 4; return [D[i], D[i + 1], D[i + 2]].map((q) => (q / 255) ** 2.2); };
  const main = new Uint8Array(n); for (let i = 0; i < n; i++) { let m = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, m)) m = k; main[i] = si.getComponent(i, m); }
  const S = [0, 0, 0], A = [0, 0, 0]; let sn = 0; for (let i = 0; i < n; i++) if (main[i] === 5 && P.getZ(i) > 0.06 && P.getY(i) < b.m.h - 0.09 && P.getY(i) > b.m.h - 0.2) { const q = px(uv.getX(i), uv.getY(i)), l = q[0] + q[1] + q[2]; if (l > 0.3) { for (let k = 0; k < 3; k++) { S[k] += q[k] / l; A[k] += q[k]; } sn++; } } const skin = S.map((x) => x / (sn || 1));
  const skinny = (q) => { const l = q[0] + q[1] + q[2]; return l > 0.42 && Math.hypot(q[0] / l - skin[0], q[1] / l - skin[1], q[2] / l - skin[2]) < 0.085; };
  const zone = new Uint8Array(n * 2), sum = [0, 0], cnt = [0, 0]; for (let i = 0; i < n; i++) { const z = TOP.has(main[i]) ? 0 : LEG.has(main[i]) ? 1 : -1; if (z < 0 || uv.getX(i) > 0.605) continue; const mid = uv.getX(i) > 0.2 && uv.getX(i) < 0.4, low = main[i] === 0 || z === 1 ? (mid ? 0 : 1) : z, q = px(uv.getX(i), uv.getY(i)); if (skinny(q)) continue; zone[i * 2 + low] = 255; sum[low] += q[0] * 0.3 + q[1] * 0.59 + q[2] * 0.11; cnt[low]++; }
  for (const o of b.geos) o.setAttribute('zone', new THREE.BufferAttribute(zone, 2, true));
  return (b.cloth = { main, skin, tone: A.map((x) => x / (sn || 1)), lum: sum.map((s, i) => s / (cnt[i] || 1)), bareLegs: cnt[1] });
}
// пляжное и спортивное: где ткань кончается, видна кожа. Крой закрытый, спортивный; надевается только на взрослых
const SLIM = `if(cutK>.5){ vec3 nn=objectNormal; int L=position.x*JJ[0].x>0.?0:3, A=position.x*JJ[6].x>0.?6:9; float ay=JJ[2].y+.03, top=JJ[0].y-(cutK<1.5?.34:cutK>3.5?.24:.16);
  if(cutK<4.5&&position.y<top&&position.y>ay&&abs(position.x)<abs(JJ[6].x)+.02){ if(position.y>JJ[1].y) slim(JJ[L],JJ[L+1],.088,.056,slimP,nn); else slim(JJ[L+1],JJ[L+2],.058,.037,slimP,nn); }
  else if(abs(position.x)>abs(JJ[6].x)+.05&&abs(position.x)<abs(JJ[8].x)-.005){ if(abs(position.x)<abs(JJ[7].x)) slim(JJ[A],JJ[A+1],.05,.041,slimP,nn); else slim(JJ[A+1],JJ[A+2],.041,.028,slimP,nn); }
  objectNormal=nn; }`;
const CUTS = { trunks: 1, one: 2, gym: 4, tank: 5 };
function paint(b, top, low, doll, cut) { // общий рисунок складок остаётся, меняется цвет
  const c = study(b), m = b.mat.clone(); m.userData.own = true; const U = { cTop: { value: new THREE.Color(top || '#fff') }, cLow: { value: new THREE.Color(low || '#fff') }, kDoll: { value: doll ? 1 : 0 }, kZone: { value: new THREE.Vector2(top ? 1 : 0, low ? 1 : 0) }, avg: { value: new THREE.Vector2(Math.max(0.02, c.lum[0]), Math.max(0.02, c.lum[1])) }, skinC: { value: new THREE.Vector3(...c.skin) }, tone: { value: new THREE.Vector3(...c.tone) }, cutK: { value: CUTS[cut] || 0 }, lev: { value: new THREE.Vector4(b.hip, jy(b, 4, 1.5), jy(b, 15, 0.5), Math.abs(jx(b, 7, 0.17))) }, JJ: { value: [14, 15, 16, 18, 19, 20, 7, 8, 9, 11, 12, 13].map((i) => (b.inv[i] ? jp(b, i) : new THREE.Vector3())) } }; if (cut && m.normalScale) m.normalScale.set(0.25, 0.25);
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 zone;varying vec2 vZone;varying vec3 vRest; uniform float cutK; uniform vec3 JJ[12];\nvoid slim(vec3 a,vec3 b,float ra,float rb,inout vec3 p,inout vec3 nn){ vec3 d=b-a; float t=clamp(dot(p-a,d)/dot(d,d),0.,1.); vec3 o=p-a-d*t; o-=normalize(d)*dot(o,normalize(d)); float l=max(length(o),.0001), r=mix(ra,rb,t); p+=o/l*(r-l); nn=normalize(mix(nn,o/l,.85)); }').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 slimP=position;' + SLIM).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=slimP;vZone=zone;vRest=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vZone;uniform vec3 cTop,cLow,skinC;uniform vec2 kZone,avg; uniform float kDoll,cutK; uniform vec4 lev; uniform vec3 tone,JJ[12]; varying vec3 vRest;').replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 q=diffuseColor.rgb; float l=q.r+q.g+q.b, y=dot(q,vec3(.3,.59,.11)); float sk=l>.3?1.-smoothstep(.06,.1,length(q/max(l,.001)-skinC)):0.; vec2 z=vZone*kZone*(1.-sk*(1.-smoothstep(.75,.98,max(vZone.x,vZone.y))));
  diffuseColor.rgb=mix(diffuseColor.rgb,cTop*clamp(mix(1.,y/avg.x,.55),.3,1.6),smoothstep(.35,.65,z.x)); diffuseColor.rgb=mix(diffuseColor.rgb,cLow*clamp(mix(1.,y/avg.y,.55),.3,1.6),smoothstep(.35,.65,z.y)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.76,.73),kDoll*(1.-smoothstep(.3,.6,max(vZone.x,vZone.y))));
  if(cutK>.5){ float h=vRest.y-lev.x, a=abs(vRest.x), chest=lev.y-.17-vRest.y, body=h<.2?step(a,.235):1.-smoothstep(lev.w-.03,lev.w-.02,a), limb=(cutK>4.5?0.:step(JJ[2].y+.03,vRest.y)*step(h,-.1)*step(a,lev.w))+step(lev.w,a)*step(a,abs(JJ[8].x)-.005), cloth=max(max(smoothstep(.35,.65,z.x),smoothstep(.35,.65,z.y)),min(limb,1.));
    float neck=max(smoothstep(-.065,-.06,chest),smoothstep(.058,.064,a))*body, on; vec3 dye=cTop;
    if(cutK<1.5){ on=smoothstep(lev.z+.095,lev.z+.1,vRest.y)*step(h,.07); dye=cLow; } else if(cutK<2.5) on=smoothstep(-.155,-.15,h)*neck; else if(cutK>4.5){ on=neck; if(h<.07&&a<.235) cloth=0.; } else { on=h<.07?smoothstep(lev.z+.215,lev.z+.22,vRest.y):neck; if(h<.07) dye=cLow; }
    float f=clamp(mix(1.,y/(z.x>z.y?avg.x:avg.y),.12),.85,1.1); diffuseColor.rgb=mix(diffuseColor.rgb,mix(tone*f,dye*f,on),cloth); } }`); };
  m.customProgramCacheKey = () => 'wear3'; return m;
}
// ---- вещь поверх: оболочка туловища и рук, чуть больше тела, и подол до нужной длины ----
const LONG = { jacket: 0.1, coat: 0.42, long: 0.86, dress: 0.98 };
function shell(b, kind, len, grow) {
  const key = `${kind}|${len}|${grow}`; b.shells ||= new Map(); if (b.shells.has(key)) return b.shells.get(key); const c = study(b), at = b.geos[0].attributes, P = at.position, N = at.normal, n = P.count, SI = at.skinIndex, SW = at.skinWeight, hip = b.hip, short = kind === 'tee';
  const hem = [], pos = [], nor = [], uv = [], si = [], sw = [], idx = [], map = new Map(); const neck = b.loc[4] ? new THREE.Vector3().setFromMatrixPosition(b.inv[4].clone().invert()).y : 1.5, cut = hip - 0.05;
  const ok = (i) => { const m = c.main[i]; return TOP.has(m) && at.uv.getX(i) < 0.605 && P.getY(i) > cut && !(short && (m === 8 || m === 12)); };
  const add = (i) => { if (map.has(i)) return map.get(i); const x = P.getX(i), y = P.getY(i), z = P.getZ(i), m = c.main[i], arm = m > 5, k = grow * (arm ? 0.72 : y > neck - 0.1 ? 0.6 : 1), a = arm ? Math.atan2(z, y - 1.3) : Math.atan2(x, z); pos.push(x + N.getX(i) * k, y + N.getY(i) * k, z + N.getZ(i) * k); nor.push(N.getX(i), N.getY(i), N.getZ(i)); uv.push(arm ? a * 0.32 : (a < 0 ? a + Math.PI * 2 : a) * 0.48, arm ? Math.abs(x) * 1.9 : y * 1.9); for (let q = 0; q < 4; q++) { si.push(SI.getComponent(i, q)); sw.push(Math.round(SW.getComponent(i, q) * 255)); } hem.push(-1); map.set(i, pos.length / 3 - 1); return pos.length / 3 - 1; };
  const I = b.geos[0].index; for (let i = 0; i < I.count; i += 3) { const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; if (t.every(ok)) idx.push(...t.map(add)); } for (let i = 0; i < idx.length; i += 3) { const u = [0, 1, 2].map((k) => uv[idx[i + k] * 2]); if (Math.max(...u) - Math.min(...u) > 1.2) for (let k = 0; k < 3; k++) if (u[k] < 1) { const j = idx[i + k], e = pos.length / 3; pos.push(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]); nor.push(nor[j * 3], nor[j * 3 + 1], nor[j * 3 + 2]); uv.push(uv[j * 2] + Math.PI * 0.96, uv[j * 2 + 1]); si.push(...si.slice(j * 4, j * 4 + 4)); sw.push(...sw.slice(j * 4, j * 4 + 4)); hem.push(-1); idx[i + k] = e; } }
  if (len > 0.03) { // подол: по обхвату бёдер, ниже — шире, следует за обеими ногами
    const K = 28, ring = new Float32Array(K).fill(0.1); for (let i = 0; i < n; i++) { const y = P.getY(i); if (c.main[i] > 13 || c.main[i] === 0) if (y > hip - 0.16 && y < hip + 0.1 && at.uv.getX(i) < 0.605) { const x = P.getX(i), z = P.getZ(i), k = Math.round((Math.atan2(x, z) / Math.PI / 2 + 1) * K) % K; ring[k] = Math.max(ring[k], Math.hypot(x, z)); } } const sm = ring.map((v, k) => Math.max(v, (ring[(k + 1) % K] + ring[(k + K - 1) % K]) / 2)); const R = 7, base = pos.length / 3, y0 = hip + 0.07;
    for (let j = 0; j <= R; j++) for (let k = 0; k <= K; k++) { const a = (k / K) * Math.PI * 2, u = j / R, y = y0 - u * (len + 0.07), rr = sm[k % K] + grow * 0.9 + u * len * (kind === 'dress' ? 0.17 : 0.11) + (kind === 'dress' ? Math.sin(k * 1.6) * 0.012 * u : 0), x = Math.sin(a) * rr, z = Math.cos(a) * rr; pos.push(x, y, z); nor.push(Math.sin(a), 0.12, Math.cos(a)); uv.push(a * 0.48, y * 1.9);
      const down = Math.min(1, Math.max(0, (hip + 0.02 - y) / 0.3)), l = 0.5 + 0.5 * Math.max(-1, Math.min(1, Math.sin(a) * 1.25)), thigh = down * 0.82, calf = Math.max(0, Math.min(0.55, (hip - 0.42 - y) * 1.5)) * thigh; const w = [1 - thigh, 0, 0, 0], T = thigh - calf; w[1] = T * l + calf * l * 0.5; w[2] = T * (1 - l) + calf * (1 - l) * 0.5; w[3] = l > 0.5 ? calf * 0.5 : calf * 0.5; const s = w[0] + w[1] + w[2] + w[3]; si.push(0, 14, 18, l > 0.5 ? 15 : 19); for (const q of w) sw.push(Math.round((q / s) * 255)); hem.push(u); }
    for (let j = 0; j < R; j++) for (let k = 0; k < K; k++) { const a = base + j * (K + 1) + k, d = a + K + 1; idx.push(a, d, a + 1, a + 1, d, d + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(sw), 4, true)); g.setAttribute('hem', new THREE.Float32BufferAttribute(hem, 1)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4); b.shells.set(key, g); return g;
}
// подол огибает обе ноги: на каждой высоте ткань отодвигается туда, где бедро или голень, — ноги сквозь неё не проходят
function drape(m, b) {
  const at = (i) => new THREE.Vector3().setFromMatrixPosition(b.inv[i].clone().invert()), U = { J: { value: [14, 15, 16, 18, 19, 20].map(at) }, pel: { value: at(0) } };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute float hem; uniform vec3 J[6]; uniform vec3 pel;
float side(vec3 h, vec3 k, vec3 a, float y, vec2 d, vec2 o){ vec2 p; float r;
  if(y>k.y||k.y<=a.y+.02){ float t=clamp((h.y-y)/max(.02,h.y-k.y),0.,1.); p=mix(h.xz,k.xz,t); r=mix(.1,.075,t); } else { float t=clamp((k.y-y)/max(.02,k.y-a.y),0.,1.); p=mix(k.xz,a.xz,t); r=mix(.08,.07,t); }
  return dot(p-o,d)+r+.03; }`).replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
#ifdef USE_SKINNING
if(hem>=0.) objectNormal=normalize(vec3(normal.x,.12,normal.z));
#endif`).replace('#include <skinning_vertex>', `#include <skinning_vertex>
#ifdef USE_SKINNING
if(hem>=0.){ mat4 P=bindMatrixInverse*getBoneMatrix(0.)*bindMatrix; vec3 c=(P*vec4(pel,1.)).xyz, w=(P*vec4(position,1.)).xyz; float y=max(.035,c.y-(pel.y-position.y));
  vec3 h1=(bindMatrixInverse*getBoneMatrix(14.)*bindMatrix*vec4(J[0],1.)).xyz,k1=(bindMatrixInverse*getBoneMatrix(15.)*bindMatrix*vec4(J[1],1.)).xyz,a1=(bindMatrixInverse*getBoneMatrix(16.)*bindMatrix*vec4(J[2],1.)).xyz,h2=(bindMatrixInverse*getBoneMatrix(18.)*bindMatrix*vec4(J[3],1.)).xyz,k2=(bindMatrixInverse*getBoneMatrix(19.)*bindMatrix*vec4(J[4],1.)).xyz,a2=(bindMatrixInverse*getBoneMatrix(20.)*bindMatrix*vec4(J[5],1.)).xyz;
  vec2 d=normalize(position.xz); float r0=length(position.xz), r=max(r0*mix(1.,.88,hem),max(side(h1,k1,a1,y,d,c.xz),side(h2,k2,a2,y,d,c.xz))); r=mix(r0,r,smoothstep(0.,.25,hem)); vec3 q=vec3(c.x+d.x*r,y,c.z+d.y*r); transformed=mix(w,q,smoothstep(0.,.2,hem)); }
#endif`); }; m.customProgramCacheKey = () => 'drape'; return m;
}
// ---- головные уборы ----
// доппи — чёрная тюбетейка с белым узором
let capG = null, capM = null;
function cap() {
  if (!capG) { capG = new THREE.CylinderGeometry(0.86, 1.02, 0.07, 20, 1); const c = document.createElement('canvas'); c.width = 256; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#14161a'; g.fillRect(0, 0, 256, 32); g.strokeStyle = g.fillStyle = '#e9e6dd'; g.lineWidth = 2.5; for (let i = 0; i < 8; i++) { const x = i * 32 + 16; g.beginPath(); g.moveTo(x - 9, 25); g.quadraticCurveTo(x - 10, 6, x + 4, 7); g.quadraticCurveTo(x + 11, 14, x, 18); g.stroke(); g.beginPath(); g.arc(x + 1, 14, 2.5, 0, 7); g.fill(); } g.fillRect(0, 29, 256, 2); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const top = new THREE.MeshStandardMaterial({ color: '#15171b', roughness: 0.8 }); capM = [new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), top, top]; }
  const m = new THREE.Mesh(capG, capM); m.castShadow = true; return m;
}
const HATS = {
  doppi: () => null,
  beanie: () => memo('gb', () => new THREE.SphereGeometry(1.06, 18, 10, 0, 7, 0, 1.62).scale(1, 1.05, 1)), hard: () => memo('gh', () => new THREE.SphereGeometry(1.14, 18, 10, 0, 7, 0, 1.57)),
  cap: () => memo('gc', () => { const d = new THREE.SphereGeometry(1.07, 18, 9, 0, 7, 0, 1.55), v = new THREE.CylinderGeometry(0.85, 0.85, 0.05, 16, 1, false, -0.95, 1.9).translate(0, 0.03, 0.62), P = [], N = [], U = [], I = []; let o = 0; for (const g of [d, v]) { P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); U.push(...g.attributes.uv.array); for (const i of g.index.array) I.push(i + o); o += g.attributes.position.count; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g; }),
};
const drapeMesh = (m, b, g) => new THREE.SkinnedMesh(g, drape(m, b));
const own = (o) => { o.userData.own = true; return o; };
/** надеть на человека c (folk.mjs): { top, low, over: { kind: jacket|coat|long|dress, cloth, color }, hat: { kind: beanie|cap|hard, color } } */
export function dress(c, w = {}) {
  strip(c); const b = c.body, kit = { mesh: [], mat: c.mesh.material }; c.kit = kit; c.wear = w; study(b); const far = w.over ? { ikat: '#a8486a', chapan: '#33406b', floral: '#e6d3d3' }[w.over.cloth] || w.over.color : '', T0 = far || w.top, L0 = w.over?.kind === 'dress' || w.over?.kind === 'long' ? far : w.low; if (T0 || L0 || w.doll) c.mesh.material = paint(b, T0 || (w.cut && '#fff'), L0 || (w.cut && w.cut !== 'tank' && '#fff'), w.doll, w.cut);
  if (w.over) { const o = w.over, len = o.len ?? LONG[o.kind] ?? 0, g = shell(b, o.kind, len, o.kind === 'dress' ? 0.012 : o.cloth === 'puffer' ? 0.034 : 0.02), m = own(new THREE.MeshStandardMaterial({ map: cloth(o.cloth || 'plain'), color: o.color || '#fff', roughness: o.cloth === 'puffer' ? 0.5 : o.cloth === 'ikat' ? 0.42 : 0.86, side: THREE.DoubleSide })), s = drapeMesh(m, b, g); s.bind(c.mesh.skeleton, c.mesh.bindMatrix); s.castShadow = s.receiveShadow = true; s.boundingSphere = c.mesh.boundingSphere; s.computeBoundingSphere = () => {}; s.name = 'wear'; c.mesh.parent.add(s); kit.mesh.push(s); }
  if (w.hat?.kind === 'doppi') { const m = cap(), k = c.skull; m.scale.set(k.rx + 0.008, 1, k.rz + 0.008); kit.hat = c.attach(m, 5, k.x, c.top - 0.028, k.z, 0.02); } else if (w.hat && HATS[w.hat.kind]) { const k = c.skull, m = new THREE.Mesh(HATS[w.hat.kind](), own(new THREE.MeshStandardMaterial({ map: cloth('plain'), color: w.hat.color || '#333', roughness: w.hat.kind === 'hard' ? 0.35 : 0.95 }))); m.castShadow = true; const y = 0.125; m.scale.set(k.rx * 1.2 + 0.008, y, k.rz * 1.17 + 0.01); const h = c.attach(m, 5, k.x, c.top - y + 0.012, k.z, -0.06); kit.hat = h; kit.hatMesh = m; }
  return c;
}
export function strip(c) { const k = c.kit; if (!k) return; if (c.mesh.material.userData.own) c.mesh.material.dispose(); c.mesh.material = k.mat; for (const s of k.mesh) { s.removeFromParent(); s.material.dispose(); } if (k.hat) { k.hatMesh?.material.dispose(); k.hat.removeFromParent(); } c.kit = null; c.wear = null; }
/** вдали вещи поверх не рисуем: тело уже выкрашено в тот же цвет */
export const seen = (c, d) => { if (c.kit) for (const s of c.kit.mesh) s.visible = d < 70; };
export function disposeWear(bodies) { for (const b of bodies) { b.shells?.forEach((g) => g.dispose()); b.shells = null; } for (const t of tx.values()) t.dispose(); tx.clear(); }
