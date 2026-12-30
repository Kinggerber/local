// «Объектив» большой карты: фотонебо, фотоматериалы и обработка кадра (мягкие тени в углах, свечение, плёночный цвет).
// Материалы — public/photo (CC0, собирает tools/build-photo.py). Пока картинка не загрузилась, стоит нейтральная точка: мир работает и без неё.
import * as THREE from './vendor/three/three.module.min.js';

// ---------- фотоматериалы ----------
const cache = new Map(), dot = (r, g, b, a = 255) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.needsUpdate = true; return t; };
// { value: текстура } — общий uniform: подменится, когда фото придёт
export function photo(name, { color = false, blank = [128, 128, 128], repeat = true } = {}) {
  if (cache.has(name)) return cache.get(name); const u = { value: dot(...blank) }; cache.set(name, u);
  u.ready = new THREE.TextureLoader().loadAsync(`/photo/${name}.webp`).then((t) => { t.flipY = false; if (color) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; u.value.dispose(); u.value = t; return t; }).catch(() => null);
  return u;
}
export function disposePhotos() { for (const u of cache.values()) u.value.dispose(); cache.clear(); }
// GLSL: в красном — светлота (0,5 = средняя), в зелёном и синем — наклон поверхности
export const FLAT_N = (k) => `{ vec3 dn = (viewMatrix * vec4(phN.x, 0.0, -phN.y, 0.0)).xyz; normal = normalize(normal + dn * ${k}); }`;

// ---------- небо и часы дня ----------
// az — откуда светит солнце, el — высота; sky — яркость фото; остальное — свет сцены
export const DAYS = {
  day: { pic: 'sky-day', az: -0.91, el: 0.93, sky: 1.75, haze: '#c9d3d9', fog: 0.00011, sun: '#ffeed4', sunK: 3.9, hemi: ['#dfe8f7', '#a08c68', 0.75], env: 1.0, exp: 0.9 },
  eve: { pic: 'sky-eve', az: -1.45, el: 0.2, sky: 1.15, haze: '#d9b492', fog: 0.00016, sun: '#ffb877', sunK: 3.4, hemi: ['#c9c6da', '#8c6b4c', 0.6], env: 0.95, exp: 0.98 },
  night: { pic: null, az: 0.7, el: 0.85, sky: 1, haze: '#141c2c', fog: 0.00014, sun: '#9db4ff', sunK: 0.5, hemi: ['#8393c4', '#5a5049', 1.15], env: 0.55, exp: 1.12 },
};
export const sunDir = (d, v = new THREE.Vector3()) => v.set(Math.sin(d.az) * Math.cos(d.el), Math.sin(d.el), Math.cos(d.az) * Math.cos(d.el));
const EQ = 'uniform sampler2D pic; uniform float has, rot, bright, uDark, veil; uniform vec3 haze, top, sunC, sunV; varying vec3 vP;';
const SKYF = `vec3 skyAt(vec3 d) {
  float y = max(d.y, 0.0); vec3 c = mix(haze, top, pow(y, 0.55));
  if (has > 0.5) { float u = fract(atan(d.x, -d.z) / 6.2831853 + rot), v = 1.0 - asin(clamp(y, 0.0, 1.0)) / 1.5707963; vec3 s = textureLod(pic, vec2(u, clamp(v, 0.001, 0.985)), 0.0).rgb; c = s * s * 4.0 * bright; c = mix(c, haze, exp(-y * 16.0) * 0.8); }
  float g = max(0.0, dot(d, sunV)); c += sunC * (pow(g, 1400.0) * 14.0 + pow(g, 60.0) * 0.22) * (1.0 - uDark); c += uDark * (vec3(1.0, 0.62, 0.32) * 0.05 * exp(-y * 9.0) + vec3(0.75, 0.82, 1.0) * smoothstep(0.99985, 0.99992, g) * 2.2 + vec3(0.3, 0.36, 0.5) * pow(g, 220.0) * 0.25);
  c = mix(c, haze, veil * (0.75 + 0.25 * exp(-y * 3.0))); return c; }`;
export function createSky(renderer) {
  const U = { pic: { value: dot(0, 0, 0) }, has: { value: 0 }, rot: { value: 0 }, bright: { value: 1 }, uDark: { value: 0 }, veil: { value: 0 }, haze: { value: new THREE.Color() }, top: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunV: { value: new THREE.Vector3(0, 1, 0) } };
  const mk = (extra) => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U, vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: `${EQ}\n${SKYF}\nvoid main(){ vec3 d = normalize(vP); ${extra} #include <tonemapping_fragment>\n #include <colorspace_fragment>\n }` });
  // в отражениях солнца нет (его даёт сам свет), внизу — земля
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100000, 48, 24), mk('gl_FragColor = vec4(skyAt(d), 1.0);\n')), envM = mk('vec3 c = min(skyAt(d), vec3(3.0)); vec3 gr = mix(vec3(0.17, 0.155, 0.13), haze * 0.3, 0.3) * (1.0 - uDark * 0.9); gl_FragColor = vec4(mix(gr, c, smoothstep(-0.06, 0.03, d.y)), 1.0);\n');
  mesh.renderOrder = -1; const envS = new THREE.Scene(); envS.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), envM)); const envs = new Map(); let pm = null, cur = 'day', onEnv = () => {};
  const apply = (k) => { const d = DAYS[k], q = d.pic ? photo(d.pic, { repeat: true, blank: [0, 0, 0] }) : null, img = q?.value.image, has = !!(img && img.width > 4); if (has) { q.value.generateMipmaps = false; q.value.minFilter = THREE.LinearFilter; U.pic.value = q.value; } U.has.value = has ? 1 : 0; U.rot.value = 0.5 - Math.atan2(Math.sin(d.az), -Math.cos(d.az)) / 6.2831853; U.bright.value = d.sky; const dk = k.startsWith('night') || d.k === 'night'; U.uDark.value = dk ? 1 : 0; U.veil.value = d.veil || 0; U.haze.value.set(d.haze); U.top.value.set(d.over ? d.haze : dk ? '#0a1224' : d.top || '#4f86c0'); U.sunC.value.set(d.over || d.low ? '#000000' : d.sun); sunDir(d, U.sunV.value); if ((d.over && dk) || (d.k === 'night' && !d.moon)) U.sunV.value.set(0, -1, 0); return has || !d.pic; };
  function env(k) { // отражения и рассеянный свет — из самого неба
    if (envs.has(k)) return envs.get(k); const ok = apply(k); pm ||= new THREE.PMREMGenerator(renderer); const tm = renderer.toneMapping, ac = renderer.autoClear; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true; const rt = pm.fromScene(envS, 0, 0.1, 100); renderer.toneMapping = tm; renderer.autoClear = ac; if (k === 'now') { apply.now?.dispose(); apply.now = rt; } else if (ok) envs.set(k, rt.texture); else { apply.tmp?.dispose(); apply.tmp = rt.texture; } return rt.texture;
  }
  return { mesh, U, get key() { return cur; }, onEnv(f) { onEnv = f; }, set(k) { cur = k; const d = DAYS[k], had = d.pic && photo(d.pic).value.image?.width > 4, t = env(k); apply(k); if (d.pic) photo(d.pic).ready.then((p) => { if (p && cur === k && DAYS[k] === d && !envs.has(k) && !had) { onEnv(env(k)); apply(k); } }); return t; }, dispose() { envs.forEach((t) => t.dispose()); apply.now?.dispose(); pm?.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); envM.dispose(); } };
}

// ---------- обработка кадра ----------
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const AO = `uniform sampler2D tD; uniform mat4 iP; uniform vec4 P; uniform vec2 px; varying vec2 vUv;
vec3 at(vec2 uv) { float z = texture2D(tD, uv).r * 2.0 - 1.0; vec4 p = iP * vec4(uv * 2.0 - 1.0, z, 1.0); return p.xyz / p.w; }
void main() {
  float d0 = texture2D(tD, vUv).r; vec3 p = at(vUv); float dist = -p.z; if (d0 >= 0.99999 || dist > 160.0) { gl_FragColor = vec4(1.0, min(dist, 500.0) / 500.0, 0.0, 1.0); return; }
  vec3 r = at(vUv + vec2(px.x, 0.0)) - p, l = p - at(vUv - vec2(px.x, 0.0)), t = at(vUv + vec2(0.0, px.y)) - p, b = p - at(vUv - vec2(0.0, px.y)); vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
  float R = mix(1.1, 3.0, smoothstep(12.0, 90.0, dist)), rs = min(0.22, R * P.x / dist), a0 = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), s = 0.0;
  for (int i = 0; i < 12; i++) { float k = (float(i) + 0.5) / 12.0, a = a0 + float(i) * 2.39996; vec2 o = vec2(cos(a), sin(a) * P.y) * rs * k; vec3 v = at(vUv + o) - p; float vv = dot(v, v), vn = dot(v, n) - 0.012 * dist * 0.12 - 0.015; float f = max(0.0, R * R - vv) / (R * R); s += f * f * max(0.0, vn / (sqrt(vv) + 0.02)); }
  float ao = clamp(1.0 - s * 2.6 / 12.0, 0.0, 1.0); gl_FragColor = vec4(mix(ao, 1.0, smoothstep(90.0, 160.0, dist)), min(dist, 500.0) / 500.0, 0.0, 1.0); }`;
const BLUR = `uniform sampler2D tA; uniform vec2 px; varying vec2 vUv; void main() { vec2 c = texture2D(tA, vUv).rg; float s = 0.0, w = 0.0; for (int i = -2; i < 2; i++) for (int j = -2; j < 2; j++) { vec2 q = texture2D(tA, vUv + (vec2(float(i), float(j)) + 0.5) * px).rg; float k = max(0.0001, 1.0 - abs(q.g - c.g) / (0.0008 + c.g * 0.05)); s += q.r * k; w += k; } gl_FragColor = vec4(s / w, c.g, 0.0, 1.0); }`;
const DOWN = `uniform sampler2D tA; uniform vec2 px; uniform float first; varying vec2 vUv; vec3 g(vec2 o) { vec3 c = min(texture2D(tA, vUv + o * px).rgb, vec3(24.0)); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= max(0.0, l - 1.15) / max(l, 0.001) / (1.0 + l * 0.08); } return c; } void main() { gl_FragColor = vec4(g(vec2(0.0)) * 0.25 + (g(vec2(1.0, 1.0)) + g(vec2(-1.0, 1.0)) + g(vec2(1.0, -1.0)) + g(vec2(-1.0, -1.0))) * 0.1875, 1.0); }`;
const UP = 'uniform sampler2D tA; uniform vec2 px; varying vec2 vUv; void main() { vec3 c = vec3(0.0); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) c += texture2D(tA, vUv + vec2(float(i), float(j)) * px).rgb * (2.0 - abs(float(i))) * (2.0 - abs(float(j))); gl_FragColor = vec4(c / 16.0, 1.0); }';
const OUT = `uniform sampler2D tC, tA, tB; uniform float exposure, uAO, uBloom, uT, uWetK, uTime; uniform sampler2D tD; uniform mat4 iP, mP, wV; uniform vec3 uUp; varying vec2 vUv;
vec3 posAt(vec2 uv) { vec4 p = iP * vec4(uv * 2.0 - 1.0, texture2D(tD, uv).r * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
// мокрая дорога: луч от лужи вверх по кадру; что нашёл — то и отражается
vec3 wetRefl(vec3 c, float m) {
  vec3 p = posAt(vUv); float dist = -p.z; if (dist > 220.0) return c; vec3 v = normalize(p); float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), rough = 1.0 - smoothstep(0.45, 0.95, m);
  vec3 wp = (wV * vec4(p, 1.0)).xyz; vec2 rip = vec2(sin(wp.x * 3.1 + wp.z * 1.7 + uTime * 2.0), cos(wp.z * 3.7 - wp.x * 1.3 + uTime * 1.7)) * 0.004; vec3 n0 = uUp + (transpose(mat3(wV)) * vec3(rip.x, 0.0, rip.y)); float fr = 0.03 + 0.97 * pow(1.0 - max(0.0, dot(-v, uUp)), 5.0);
  vec4 sum = vec4(0.0); // три луча с разным наклоном — пятно вытягивается, а не рассыпается на точки
  for (int k = 0; k < 3; k++) { vec3 r = reflect(v, normalize(n0 + v * ((float(k) + ign) / 3.0 - 0.5) * 0.16 * rough)); float st = max(0.3, dist * 0.04), t = st * (0.5 + 0.5 * ign), t0 = 0.0;
    for (int i = 0; i < 18; i++) { vec3 q = p + r * t; if (q.z > -0.3) break; vec4 s = mP * vec4(q, 1.0); vec2 uv = s.xy / s.w * 0.5 + 0.5; if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break; float dz = posAt(uv).z - q.z;
      if (dz > 0.0 && dz < st * 2.4 + t * 0.12) { float a = t0, b = t; for (int z = 0; z < 3; z++) { float h = (a + b) * 0.5; vec4 e = mP * vec4(p + r * h, 1.0); vec2 u = e.xy / e.w * 0.5 + 0.5; if (posAt(u).z > (p + r * h).z) { b = h; uv = u; } else a = h; }
        vec2 e = smoothstep(vec2(0.0), vec2(0.1), min(uv, 1.0 - uv)), o = vec2(0.0012, 0.0035) * (0.4 + rough); vec3 l = vec3(0.0); for (int z = -1; z <= 1; z++) l += min(texture2D(tC, uv + o * vec2(float(z) * 0.5, float(z))).rgb + texture2D(tC, uv + o * vec2(-float(z), float(z) * 0.5)).rgb, vec3(5.2)) / 6.0; sum += vec4(l, 1.0) * e.x * e.y; break; }
      t0 = t; t += st; st *= 1.27; } }
  float ok = sum.a / 3.0; vec3 hit = sum.rgb / max(sum.a, 0.001);
  return mix(c, hit, ok * clamp(fr * 1.5 + 0.05, 0.0, 0.85) * m * (1.0 - smoothstep(120.0, 220.0, dist))); }
vec3 fit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c) { const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777)), O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602)); return clamp(O * fit(I * (c * exposure / 0.6)), 0.0, 1.0); }
void main() { vec4 c0 = texture2D(tC, vUv); vec3 c = c0.rgb; if (uWetK > 0.01) { float wm = clamp((1.0 - c0.a) / 0.9, 0.0, 1.0); if (wm > 0.03) c = wetRefl(c, wm); } float ao = texture2D(tA, vUv).r, l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= mix(1.0, mix(ao, 1.0, smoothstep(0.7, 2.5, l) * 0.7), uAO); c += texture2D(tB, vUv).rgb * uBloom; c = aces(c);
  vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.28; c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.06); c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(sin(dot(gl_FragCoord.xy + uT, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.014; gl_FragColor = vec4(c, 1.0); }`;
export function createLens(renderer) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new THREE.Mesh(tri), sc = new THREE.Scene(); quad.frustumCulled = false; sc.add(quad); const M = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false }), v = (x) => ({ value: x });
  const m = { ao: M(AO, { tD: v(null), iP: v(new THREE.Matrix4()), P: v(new THREE.Vector4()), px: v(new THREE.Vector2()) }), blur: M(BLUR, { tA: v(null), px: v(new THREE.Vector2()) }), down: M(DOWN, { tA: v(null), px: v(new THREE.Vector2()), first: v(0) }), up: M(UP, { tA: v(null), px: v(new THREE.Vector2()) }), out: M(OUT, { tC: v(null), tA: v(null), tB: v(null), exposure: v(1), uAO: v(1), uBloom: v(0.5), uT: v(0), uWetK: v(0), uTime: v(0), tD: v(null), iP: v(new THREE.Matrix4()), mP: v(new THREE.Matrix4()), wV: v(new THREE.Matrix4()), uUp: v(new THREE.Vector3()) }) }; m.up.blending = THREE.CustomBlending; m.up.blendSrc = m.up.blendDst = THREE.OneFactor; m.up.transparent = true;
  const size = new THREE.Vector2(), H = { type: THREE.HalfFloatType, depthBuffer: false }; let rt = null, aoA = null, aoB = null, B = [], W = 0, h = 0;
  function free() { rt?.depthTexture?.dispose(); [rt, aoA, aoB, ...B].forEach((t) => t?.dispose()); rt = aoA = aoB = null; B = []; }
  function fitSize() { renderer.getDrawingBufferSize(size); if (rt && size.x === W && size.y === h) return; free(); W = Math.max(2, size.x); h = Math.max(2, size.y); const d = new THREE.DepthTexture(W, h, THREE.UnsignedIntType); rt = new THREE.WebGLRenderTarget(W, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: d }); const hw = Math.max(1, W >> 1), hh = Math.max(1, h >> 1); aoA = new THREE.WebGLRenderTarget(hw, hh, H); aoB = new THREE.WebGLRenderTarget(hw, hh, H); for (let i = 1; i < 6; i++) B.push(new THREE.WebGLRenderTarget(Math.max(1, W >> i), Math.max(1, h >> i), H)); }
  const pass = (mat, to) => { quad.material = mat; renderer.setRenderTarget(to); renderer.render(sc, cam); };
  let on = true, aoOn = true;
  return {
    get on() { return on; }, set on(x) { on = x; if (!x) free(); }, get ao() { return aoOn; }, set ao(x) { aoOn = x; }, start() { if (!on) return; fitSize(); renderer.setRenderTarget(rt); },
    finish(camera, { exposure = 1, bloom = 0.5, ao = 1, wet = 0, time = 0 } = {}) {
      if (!on) return; const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      if (aoOn) { const u = m.ao.uniforms; u.tD.value = rt.depthTexture; u.iP.value.copy(camera.projectionMatrixInverse); u.P.value.set(camera.projectionMatrix.elements[0] * 0.5, W / h, 0, 0); u.px.value.set(1 / W, 1 / h); pass(m.ao, aoA); m.blur.uniforms.tA.value = aoA.texture; m.blur.uniforms.px.value.set(2 / W, 2 / h); pass(m.blur, aoB); }
      let src = rt; B.forEach((b, i) => { m.down.uniforms.tA.value = src.texture; m.down.uniforms.px.value.set(1 / src.width, 1 / src.height); m.down.uniforms.first.value = i ? 0 : 1; pass(m.down, b); src = b; }); for (let i = B.length - 1; i > 0; i--) { m.up.uniforms.tA.value = B[i].texture; m.up.uniforms.px.value.set(1 / B[i].width, 1 / B[i].height); pass(m.up, B[i - 1]); }
      const o = m.out.uniforms; o.uWetK.value = wet; if (wet > 0.01) { o.tD.value = rt.depthTexture; o.uTime.value = time; o.iP.value.copy(camera.projectionMatrixInverse); o.mP.value.copy(camera.projectionMatrix); o.wV.value.copy(camera.matrixWorld); o.uUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse); } o.tC.value = rt.texture; o.tA.value = aoOn ? aoB.texture : null; o.uAO.value = aoOn ? ao : 0; o.tB.value = B[0].texture; o.exposure.value = exposure; o.uBloom.value = bloom; o.uT.value = (o.uT.value + 7.13) % 97; pass(m.out, null); renderer.shadowMap.autoUpdate = au;
    },
    dispose() { free(); tri.dispose(); Object.values(m).forEach((x) => x.dispose()); },
  };
}
