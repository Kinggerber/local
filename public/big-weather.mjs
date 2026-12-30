// Погода большой карты: ясно, пасмурно, дождь, снег, туман. Капли и хлопья летят вокруг камеры, асфальт мокнет и блестит, снег ложится на всё, что смотрит вверх.
// Общие uniform-ы лежат в U материалов: uWet — мокро 0..1, uSnow — снег 0..1, uRain — идёт дождь 0..1, uMask — можно ли писать маску отражений.
import * as THREE from './vendor/three/three.module.min.js';
import { DAYS } from './big-view.mjs';

// sky — яркость облаков, haze — цвет дали, fog — густота, sunK — солнце сквозь тучи, veil — насколько небо закрыто дымкой, grip — сцепление с дорогой
export const WX = {
  clear: { grip: 1 },
  cloud: { sky: 1.15, haze: '#b4bdc4', fog: 0.00018, sunK: 0.75, hemi: 1.3, veil: 0, grip: 1 },
  rain: { sky: 0.85, haze: '#99a3ab', fog: 0.0011, sunK: 0.3, hemi: 1.12, veil: 0.25, grip: 0.72, wet: 1, rain: 1, sound: 'rain' },
  snow: { sky: 1.3, haze: '#c6ccd2', fog: 0.0022, sunK: 0.5, hemi: 1.2, veil: 0.5, grip: 0.45, snow: 1, flakes: 1 },
  fog: { sky: 1.2, haze: '#bcc2c6', fog: 0.013, sunK: 0.35, hemi: 1.25, veil: 1, grip: 0.92, wet: 0.35 },
};
const c1 = new THREE.Color(), c2 = new THREE.Color();
export const mixHex = (a, b, t, k = 1) => '#' + c1.set(a).lerp(c2.set(b), t).multiplyScalar(k).getHexString();
// тот же вид, но под тучами; k — сколько дневного света осталось
export function overcast(d, wx, day, k = day === 'eve' ? 0.55 : 1) {
  const w = WX[wx]; if (day === 'night') return { ...d, over: true, haze: mixHex('#0d131c', w.haze, 0.05), fog: w.fog, sunK: 0.12, veil: w.veil, hemi: [d.hemi[0], d.hemi[1], wx === 'snow' ? 1.35 : 1.0], env: 0.5 };
  return { ...d, pic: 'sky-over', over: true, sky: w.sky * k, haze: mixHex(w.haze, day === 'eve' ? '#a98f86' : w.haze, 0.35, day === 'eve' ? Math.min(1, 0.07 + k) : 1), fog: w.fog, sun: '#e9eef4', sunK: w.sunK * k, veil: w.veil, hemi: ['#d5dde6', wx === 'snow' ? '#c4c9d0' : '#8f8a7c', w.hemi * (k + 0.08)], env: 1.0 * (day === 'eve' ? Math.min(1, k + 0.45) : 1), exp: 0.95 };
}
// вид неба и света для пары «час дня + погода»
export function lookOf(day, wx) { if (!WX[wx]?.haze) return day; const key = day + '-' + wx; DAYS[key] ??= overcast(DAYS[day], wx, day); return key; }

// ---------- мокрое и белое на материалах ----------
export const WX_HEAD = 'uniform float uWet, uSnow, uRain, uMask, uTime, uLine;\n';
export const wxUniforms = (s, U) => { for (const k of ['uWet', 'uSnow', 'uRain', 'uMask', 'uTime', 'uLine']) s.uniforms[k] = U[k]; };
// дорога, тротуар, земля. g — «vec2» в метрах, kind: 0 земля, 1 асфальт, 2 плитка. Меняет diffuseColor и phN, задаёт wxPud (лужа) и wxM (маска отражений)
export const wxGround = (g, kind) => `float wxPud = 0.0, wxM = 0.0; { vec2 wg = ${g}; float wd = length(vViewPosition);
  if (uWet > 0.001) { float a = texture2D(uNoise, wg * 0.0078125).r + texture2D(uNoise, wg * 0.03125).r * 0.8 + texture2D(uNoise, wg * 0.125).r * 0.4; wxPud = smoothstep(${kind === 1 ? '1.795, 1.845' : kind === 2 ? '1.82, 1.86' : '1.84, 1.88'}, a) * smoothstep(0.55, 1.0, uWet); diffuseColor.rgb *= mix(1.0, ${kind ? '0.5' : '0.62'}, uWet); diffuseColor.rgb *= 1.0 - 0.45 * wxPud;
    phN *= 1.0 - 0.96 * wxPud; ${kind ? 'phN *= 1.0 - 0.45 * uWet;' : ''}
    if (uRain > 0.01 && wd < 45.0) { vec2 rp = vec2(0.0); for (int i = 0; i < 2; i++) { vec2 q = wg * (i == 0 ? 2.6 : 3.7) + float(i) * 7.3, ic = floor(q); float h = fract(sin(dot(ic, vec2(127.1, 311.7))) * 43758.5), t = fract(uTime * 1.35 + h * 7.0); vec2 f = fract(q) - 0.5 - (vec2(fract(h * 91.7), fract(h * 47.3)) - 0.5) * 0.4; float r = length(f), w = sin((r - t * 0.42) * 42.0) * smoothstep(0.09, 0.0, abs(r - t * 0.42)) * (1.0 - t); rp += f / max(r, 0.01) * w; } phN += rp * uRain * (0.12 + 0.55 * wxPud) * (1.0 - smoothstep(18.0, 45.0, wd)); }
    wxM = uWet * mix(${kind === 1 ? '0.42' : kind === 2 ? '0.34' : '0.0'}, 1.0, wxPud); }
  float snK = uSnow, snT = 1.0; if (uLine < 5000.0) { float hy = (cameraPosition.y - dot(viewMatrix[1].xyz, vViewPosition)), up = dot(normalize(vNormal), viewMatrix[1].xyz), n1 = texture2D(uNoise, wg * 0.001953125).r, n2 = texture2D(uNoise, wg * 0.015625).r, n3 = texture2D(uNoise, wg * 0.125).r, al = smoothstep(uLine - 90.0, uLine + 170.0, hy + (n1 - 0.6) * 260.0), bare = smoothstep(0.91, 0.79, up + (n2 - 0.6) * 0.34 + (n3 - 0.6) * 0.12), tuft = smoothstep(0.66, 0.74, n2 * 0.6 + n3 * 0.4 + 0.05) * (1.0 - smoothstep(uLine + 250.0, uLine + 1100.0, hy)); al *= 1.0 - 0.96 * bare; al *= 1.0 - 0.6 * tuft; if (al > snK) { snK = al; snT = 0.8 + 0.1 * n1; } if (bare > 0.0 && hy > 1000.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.155, 0.142) * (0.35 + 1.1 * n3), bare * 0.92 * smoothstep(1000.0, 1500.0, hy)); } // снеговая линия в горах
  if (snK > 0.001) { float a = texture2D(uNoise, wg * 0.0078125).r + texture2D(uNoise, wg * 0.0625).r * 0.7 + texture2D(uNoise, wg * 0.5).r * 0.5, sn = snK; ${kind === 1 ? 'float ql = abs(fract((vX.x + max(mod(floor(vX.w + 0.5), 16.0), 1.0) * 1.75) / 3.5) - 0.5); float tr = smoothstep(0.06, 0.2, ql) * smoothstep(0.44, 0.3, ql) * (0.35 + 0.65 * smoothstep(1.7, 1.83, texture2D(uNoise, wg * 0.00390625).r + texture2D(uNoise, wg * 0.01171875).r * 0.8 + texture2D(uNoise, wg * 0.09375).r * 0.4)); sn *= mix(0.9, 0.3 + 0.4 * smoothstep(1.7, 1.84, a), tr);' : kind === 2 ? 'sn *= 0.72 + 0.28 * smoothstep(1.7, 1.8, a);' : 'sn *= 0.93 + 0.07 * smoothstep(1.7, 1.8, a);'} diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.35 * snK), vec3(0.74, 0.79, 0.86) * (0.8 + 0.2 * a / 1.78) * snT, sn); phN *= 1.0 - 0.6 * sn; } }`;
export const WX_ROUGH = '\n roughnessFactor = mix(roughnessFactor, mix(0.36, 0.05, wxPud), uWet);';
export const WX_ALPHA = '\n if (uMask > 0.5) gl_FragColor.a = 1.0 - clamp(wxM, 0.0, 1.0) * 0.9;';
// остальное: стены, крыши, заборы, навесы — намокают, сверху ложится снег
export function dress(m, U, key) {
  const f = m.onBeforeCompile, k = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { f?.(s, r); s.uniforms.uSnow = U.uSnow; s.uniforms.uWet = U.uWet; s.uniforms.uLine = U.uLine; s.fragmentShader = 'uniform float uSnow, uWet, uLine;\n' + s.fragmentShader.replace('#include <alphamap_fragment>', '{ float up = dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.24 * uWet), vec3(0.74, 0.79, 0.86) * (uSnow > 0.5 ? 1.0 : 0.84), smoothstep(0.3, 0.75, up) * max(uSnow, smoothstep(uLine - 60.0, uLine + 140.0, (cameraPosition.y - dot(viewMatrix[1].xyz, vViewPosition))))); }\n#include <alphamap_fragment>'); };
  m.customProgramCacheKey = () => 'wx-' + (key || k); return m;
}

// ---------- капли и хлопья ----------
export function createFall(max) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(max * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4));
  const U = { cam: { value: new THREE.Vector3() }, org: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3(0, -9, 0) }, rel: { value: new THREE.Vector3() }, off: { value: new THREE.Vector3() }, box: { value: 26 }, snow: { value: 0 }, near: { value: 0.6 }, tint: { value: new THREE.Color() }, k: { value: 1 }, uT: { value: 0 } };
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `attribute vec4 aS; uniform vec3 cam, org, rel, off; uniform float box, snow, near, uT; varying vec2 vQ; varying float vA;
    void main() { vec3 sw = snow * vec3(sin(uT * 0.9 + aS.w * 40.0), 0.0, cos(uT * 0.7 + aS.x * 40.0)) * 0.5; vec3 p = mod(aS.xyz * box + off * (0.8 + 0.4 * aS.w) + sw - org, box) - box * 0.5; vec3 w = cam + p; float d = length(p);
      vec3 dir = normalize(rel); vec3 view = normalize(p + 1e-4); vec3 side = normalize(cross(dir, view)); float len = snow > 0.5 ? 0.0 : 0.024 * length(rel) * (0.7 + 0.6 * aS.w), wd = max(snow > 0.5 ? 0.014 + 0.014 * aS.w : 0.0045, d * 0.0011);
      vec3 q = snow > 0.5 ? w + side * position.x * wd + normalize(cross(side, view)) * (position.y * 2.0 - 1.0) * wd : w + side * position.x * wd + dir * position.y * len; vQ = vec2(position.x, position.y * 2.0 - 1.0); vA = smoothstep(near, near + 1.0, d) * (1.0 - smoothstep(box * 0.36, box * 0.5, d)); gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0); }`,
    fragmentShader: `uniform float snow, k; uniform vec3 tint; varying vec2 vQ; varying float vA; void main() { float a = snow > 0.5 ? smoothstep(1.0, 0.35, length(vQ)) * 0.9 : (1.0 - vQ.x * vQ.x) * (1.0 - vQ.y * vQ.y) * 0.34; gl_FragColor = vec4(tint, a * vA * k); if (gl_FragColor.a < 0.004) discard;
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.visible = false; let px = null; const org = [0, 0, 0], wind = new THREE.Vector3(1.1, 0, 0.6), v = new THREE.Vector3();
  return {
    mesh, get count() { return mesh.visible ? g.instanceCount : 0; },
    // w — текущая погода (rain, flakes 0..1), cam — камера, O — начало координат сцены, night — темно
    tick(dt, w, cam, O, night, inside) {
      const s = w.flakes > w.rain, n = Math.max(w.rain, w.flakes); mesh.visible = n > 0.02; if (!mesh.visible) { px = null; return; } g.instanceCount = Math.floor(max * (s ? 0.75 : 1) * n);
      const x = cam.position.x + O.x, y = cam.position.y, z = cam.position.z + O.z; if (!px || Math.hypot(px[0] - x, px[2] - z) > 30) px = [x, y, z]; v.set((x - px[0]) / Math.max(dt, 0.008), (y - px[1]) / Math.max(dt, 0.008), (z - px[2]) / Math.max(dt, 0.008)); px = [x, y, z];
      const B = s ? 16 : 26; U.box.value = B; org[0] = x % B; org[1] = y % B; org[2] = z % B; U.org.value.set(...org); U.cam.value.copy(cam.position); U.vel.value.set(wind.x * (s ? 0.7 : 1), s ? -1.25 : -9, wind.z * (s ? 0.7 : 1)); U.off.value.addScaledVector(U.vel.value, dt); U.uT.value = (U.uT.value + dt) % 1000; U.rel.value.copy(U.vel.value).sub(v.clampLength(0, 40)); U.snow.value = s ? 1 : 0; U.near.value = inside ? 2.2 : 0.5; U.tint.value.set(s ? (night ? '#8f9bb0' : '#f3f6fa') : night ? '#5f6d84' : '#c3ccd6').multiplyScalar(s && !night ? 1.25 : 1); U.k.value = 1;
    },
    dispose() { g.dispose(); m.dispose(); },
  };
}

// ---------- вся погода: что сейчас и к чему идёт ----------
export function createWeather({ U, scene, max, sound = () => {} }) {
  const fall = createFall(max), now = { wet: 0, snow: 0, rain: 0, flakes: 0 }; scene.add(fall.mesh); let kind = 'clear', key = '';
  const go = (k, to, up, down, dt) => { const d = to - now[k]; now[k] += Math.sign(d) * Math.min(Math.abs(d), dt / (d > 0 ? up : down)); };
  return {
    fall, now, get kind() { return kind; }, get grip() { const w = WX[kind]; return Math.min(w.grip, 1 - 0.28 * now.wet, 1 - 0.55 * now.snow); },
    set(k, instant = false) { if (!WX[k]) return false; kind = k; if (instant) { const w = WX[k]; for (const q in now) now[q] = w[q] || 0; } return true; },
    // звук нужен, только пока карта на экране; в салоне он тише за счёт самого Sound
    tick(dt, cam, O, night, inside, lens) {
      const w = WX[kind]; go('rain', w.rain || 0, 4, 3, dt); go('flakes', w.flakes || 0, 5, 4, dt); go('wet', w.wet || 0, 9, 45, dt); go('snow', w.snow || 0, 14, 14, dt); U.uWet.value = now.wet; U.uSnow.value = now.snow; U.uRain.value = now.rain; U.uMask.value = lens ? 1 : 0;
      const s = w.sound || ''; if (s !== key) { key = s; sound(s); } fall.tick(dt, now, cam, O, night, inside);
    },
    hush() { if (key) { key = ''; sound(''); } }, dispose() { this.hush(); scene.remove(fall.mesh); fall.dispose(); },
  };
}
// погода с сервера Local (Open-Meteo) → вид на карте
export const fromReal = (kind) => ({ clear: 'clear', partly: 'clear', cloudy: 'cloud', fog: 'fog', drizzle: 'rain', rain: 'rain', storm: 'rain', snow: 'snow' })[kind] || 'clear';
