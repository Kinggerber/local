// Большая карта вблизи: стены домов, заборы, деревья, вывески, остановки. Всё рисуется на месте, без чужих картинок.
import * as THREE from './vendor/three/three.module.min.js';
import { mergeGeometries } from './vendor/three/BufferGeometryUtils.js';
import { hash } from './big-geo.mjs';
import { photo } from './big-view.mjs';
import { WX_HEAD, WX_ROUGH, WX_ALPHA, wxGround, wxUniforms } from './big-weather.mjs';

// ---------- стены: u — вдоль, y — от земли, L — длина, код — вид, зерно, высота, материал (см. code в big-geo.mjs) ----------
const HEAD = `uniform float uNight; uniform sampler2D uNoise, uConc, uBrick; varying vec4 vX; flat varying float vCode;
float h1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float bx(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return step(max(d.x, d.y), 0.0); }
float ln(float x, float w, float fw) { return (1.0 - smoothstep(w, w + fw, abs(x))) * min(1.0, 2.0 * w / fw + 0.15); }
`;
const WALL = `
  vec2 phN = vec2(0.0); vec3 phC = texture2D(uConc, vec2(vX.x, -vX.y) / 2.9).rgb, phB = texture2D(uBrick, vec2(vX.x, -vX.y) / 1.55).rgb;
  float mat = floor(vCode / 2097152.0), rest = vCode - mat * 2097152.0, hh = floor(rest / 2048.0), r2 = rest - hh * 2048.0, seed = floor(r2 / 16.0), kind = r2 - seed * 16.0, win = 0.0, lit = 0.0, gl = 0.0, HT = hh * 0.5; float litTone = 0.0;
  float u = vX.x, y = vX.y, L = vX.z, fw = max(fwidth(u), fwidth(y)) + 0.0005, nr = 1.0 - smoothstep(0.03, 0.12, fw), md = 1.0 - smoothstep(0.15, 0.6, fw), far = smoothstep(0.5, 1.8, fw); float sunIn = 1.0, glass1 = 0.0, room1 = 1.0;
  vec3 wT, wB, wN = normalize(vNormal); { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vX.xy), s1 = dFdy(vX.xy); float dv = s0.x * s1.y - s0.y * s1.x; wT = normalize(q0 * s1.y - q1 * s0.y + vec3(1e-7)) * sign(dv); wB = normalize(q1 * s0.x - q0 * s1.x + vec3(1e-7)) * sign(dv); }
  vec3 vd = normalize(vViewPosition), E = vec3(dot(vd, wT), dot(vd, wB), max(0.14, dot(vd, wN))); // взгляд в осях стены: вдоль, вверх, наружу
  if (kind > 8.5 && kind < 9.5) { // крепость: оплывшая глина, ряды кладки, редкие торцы балок
    float m2 = 1.0 - smoothstep(0.3, 1.2, fw);
    diffuseColor.rgb *= 0.93 + 0.07 * sin(u * 0.55 + sin(y * 0.4) * 1.3); diffuseColor.rgb *= mix(1.0, 0.88 + 0.12 * step(0.16, fract(y * 5.0)), nr);
    vec2 b = abs(fract(vec2(u / 3.2 + 0.5 * mod(floor(y / 2.6), 2.0), y / 2.6)) - 0.5) * vec2(3.2, 2.6); diffuseColor.rgb *= 1.0 - 0.6 * step(max(b.x, b.y), 0.13) * step(2.0, y) * m2; diffuseColor.rgb *= 0.74 + 0.26 * smoothstep(0.0, 3.0, y); diffuseColor.rgb *= phC.r * 2.0; phN = (phC.gb * 2.0 - 1.0) * 1.3;
  } else if (kind > 7.5 && kind < 11.5 && y > 0.0) { // старина: жжёный кирпич, стрельчатые ниши, изразцовые пояса; узкие грани (минареты) — ромбы
    float fr = smoothstep(0.35, 1.4, fw); vec3 turq = vec3(0.03, 0.34, 0.40), blue = vec3(0.03, 0.08, 0.32), white = vec3(0.72, 0.70, 0.60);
    if (kind > 9.5) { turq = vec3(0.42, 0.31, 0.19); blue = vec3(0.30, 0.21, 0.12); white = vec3(0.60, 0.47, 0.31); }
    float br = step(0.12, fract(y * 7.0)) * step(0.06, fract(u * 3.0 + 0.5 * mod(floor(y * 7.0), 2.0))); diffuseColor.rgb *= phB.r * 2.0; phN = phB.gb * 2.0 - 1.0;
    if (L < 3.2) { vec2 q = vec2(fract((u + y) * 0.7), fract((u - y) * 0.7)); float r = step(q.x, 0.24) + step(q.y, 0.24); vec3 tl = r > 1.5 ? white : turq; float bnd = step(0.86, fract(y / 5.0)); diffuseColor.rgb = mix(diffuseColor.rgb, tl, mix(min(1.0, r), 0.45, fr) * 0.85); diffuseColor.rgb = mix(diffuseColor.rgb, blue, bnd * 0.9); }
    else { float n = max(1.0, floor(L / 4.6)), cw = L / n, x = (fract(u / cw) - 0.5) * cw, fh = 5.4, v = mod(y, fh), hw = cw * 0.33, k = clamp((v - 2.7) / 1.7, 0.0, 1.0), ed = hw * sqrt(max(0.0, 1.0 - k * k * 0.98)) * (1.0 - 0.25 * k); float ins = step(0.25, v) * step(v, 4.4) * step(abs(x), ed), rim = step(0.05, v) * step(v, 4.75) * step(abs(x), ed + 0.28) * (1.0 - ins), box = step(abs(x), hw + 0.55) * step(v, 4.95);
      vec2 g = fract(vec2(x, v) * 1.6) - 0.5; float star = step(abs(g.x) + abs(g.y), 0.3) + step(max(abs(g.x), abs(g.y)), 0.2); vec3 tile = mix(blue, star > 1.5 ? white : turq, min(1.0, star)); tile = mix(tile, mix(blue, turq, 0.6), fr);
      float spandrel = box * (1.0 - ins) * (1.0 - rim) * step(2.7, v); diffuseColor.rgb = mix(diffuseColor.rgb, tile, spandrel * 0.92); diffuseColor.rgb = mix(diffuseColor.rgb, turq, rim * 0.9); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.34, ins); float band = step(4.98, v); diffuseColor.rgb = mix(diffuseColor.rgb, mix(tile, turq, 0.3), band * 0.85); }
    diffuseColor.rgb *= 0.8 + 0.2 * smoothstep(0.0, 1.4, y);
  } else if (kind > 14.5 && seed > 0.5) { // плоская крыша: полосы рулонов, латки, пыль
    vec2 g = vX.xy; float a = texture2D(uNoise, g * 0.013).r * texture2D(uNoise, g * 0.09 + 0.4).r, pt = step(0.8, h1(floor(g / 3.7))); diffuseColor.rgb *= (0.72 + 0.5 * a) * phC.r * 2.0 * (1.0 - 0.14 * pt * md); diffuseColor.rgb *= 1.0 - 0.3 * md * ln(fract(g.x) - 0.5, 0.02, fw); phN = (phC.gb * 2.0 - 1.0) * 0.8;
  } else if (kind > 11.5 && kind < 12.5) { // скатная крыша: волна шифера и ряды листов
    float w = mix(0.5, 0.5 + 0.5 * sin(u * 34.0), 1.0 - smoothstep(0.02, 0.09, fw)); diffuseColor.rgb *= 0.86 + 0.2 * w; diffuseColor.rgb *= 1.0 - 0.18 * md * ln(fract(u / 1.1) * 1.1 - 0.05, 0.02, fw) ; diffuseColor.rgb *= 0.82 + 0.36 * texture2D(uNoise, vec2(u, y) * 0.013 + seed).r;
  } else if (kind > 12.5 && kind < 13.5) { // лоджии: у каждого этажа своя — открытая или застеклённая, обшита кто чем
    float fh = 3.1, f = floor(y / fh), Y = y - f * fh, id = h1(vec2(seed * 3.1, f)), id2 = h1(vec2(f, seed + 7.0)), side = step(L, 1.2);
    vec3 clad = id < 0.35 ? diffuseColor.rgb * 0.92 : id < 0.55 ? vec3(0.62, 0.64, 0.64) : id < 0.7 ? vec3(0.32, 0.42, 0.5) : id < 0.85 ? vec3(0.56, 0.47, 0.34) : vec3(0.42, 0.24, 0.17);
    float par = step(Y, 1.08), slab = step(Y, 0.14) + step(fh - 0.1, Y), head = step(2.72, Y); float rib = id > 0.35 ? mix(1.0, 0.86 + 0.14 * step(0.18, fract(u * 9.0)), nr) : 1.0;
    float glz = step(0.32, id2), n = id > 0.5 ? 4.0 : 3.0, px = fract(u / L * n) * L / n, m = max(ln(px, 0.035, fw), ln(px - L / n, 0.035, fw)); m = max(m, max(ln(Y - 1.12, 0.05, fw), ln(Y - 2.68, 0.05, fw))); if (id > 0.4) m = max(m, ln(Y - 2.25, 0.03, fw) * step(1.1, Y));
    float in1 = (1.0 - par) * (1.0 - head); vec3 dark = vec3(0.05, 0.05, 0.05) + diffuseColor.rgb * 0.22 * smoothstep(2.7, 1.0, Y); vec3 pane = mix(vec3(0.10, 0.13, 0.16), vec3(0.3, 0.34, 0.36), h1(vec2(id, floor(u / L * n)))); vec3 fr = id > 0.62 ? vec3(0.74) : vec3(0.34, 0.24, 0.15);
    vec3 c = clad * rib; c = mix(c, diffuseColor.rgb * 0.95, head); c = mix(c, glz > 0.5 ? mix(pane, fr, clamp(m, 0.0, 1.0) * (1.0 - far)) : dark, in1); c = mix(c, diffuseColor.rgb * 0.8, clamp(slab, 0.0, 1.0)); diffuseColor.rgb = c; win = in1 * glz * (1.0 - m); lit = step(0.62, h1(vec2(id2, seed + f))) * uNight; litTone = id; win = mix(win, 0.35, far);
  } else if (kind > 13.5 && kind < 14.5) { // двери, витрины, ворота
    if (seed < 0.5) { float n = max(1.0, floor(L / 1.45)), cw = L / n, i = floor(u / cw), x = u - i * cw, m = max(max(ln(x, 0.045, fw), ln(x - cw, 0.045, fw)), max(ln(y - 2.55, 0.06, fw), ln(y - 2.12, 0.03, fw))); float door = step(abs(i - floor(n * 0.5)), 0.1), kick = step(y, mix(0.42, 0.1, door)); m = max(m, door * ln(x - cw + 0.16, 0.02, fw) * bx(vec2(0.0, y), vec2(0.0, 1.1), vec2(1.0, 0.35)));
      float g = h1(vec2(i, floor(L * 10.0))), shelf = step(0.72, fract(y * 2.2)) * step(0.45, y) * step(y, 1.9) * (1.0 - door); vec3 goods = mix(vec3(0.16, 0.18, 0.19), vec3(h1(vec2(floor(u * 5.0), floor(y * 2.2))), h1(vec2(floor(u * 5.0), 3.0 + floor(y * 2.2))), 0.3) * 0.3 + 0.05, shelf * nr * 0.7); vec3 c = mix(goods, vec3(0.34, 0.4, 0.43), 0.25 + 0.3 * smoothstep(0.4, 0.0, abs(fract((u + y * 0.6) / 5.0) - 0.5)));
      c = mix(c, vec3(0.55) * (0.35 + 0.65 * step(0.4, g)), clamp(m, 0.0, 1.0)); c = mix(c, vec3(0.2, 0.19, 0.18), kick); diffuseColor.rgb = c; win = (1.0 - m) * (1.0 - kick); lit = uNight; litTone = 0.9; }
    else if (seed < 1.5) { float e = max(max(ln(u, 0.07, fw), ln(u - L, 0.07, fw)), ln(y - 2.13, 0.07, fw)), p = bx(vec2(abs(u - L * 0.5), y), vec2(L * 0.24, 0.62), vec2(L * 0.15, 0.36)) + bx(vec2(abs(u - L * 0.5), y), vec2(L * 0.24, 1.5), vec2(L * 0.15, 0.3)); diffuseColor.rgb *= 1.0 - 0.3 * p * nr - 0.5 * ln(u - L * 0.5, 0.012, fw); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42), e); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7), bx(vec2(u, y), vec2(L * 0.5 + 0.1, 1.02), vec2(0.025, 0.1))); }
    else if (seed < 2.5) { float x = abs(u - L * 0.5), e = max(max(ln(x - L * 0.5, 0.09, fw), ln(x, 0.05, fw)), max(ln(y - 2.38, 0.08, fw), ln(y - 2.05, 0.04, fw))); vec3 c = mix(vec3(0.14, 0.18, 0.2), vec3(0.36, 0.42, 0.45), smoothstep(0.4, 0.0, abs(fract((u + y) / 3.0) - 0.5)) * 0.6); c = mix(c, diffuseColor.rgb, clamp(e + step(y, 0.22), 0.0, 1.0)); diffuseColor.rgb = c; win = 1.0 - e; lit = uNight * 0.7; litTone = 0.3; }
    else if (seed > 3.5) { float r = length(vec2(u - 0.32, y - 0.28)), box1 = step(0.5, L); diffuseColor.rgb *= 1.0 - 0.75 * box1 * nr * step(r, 0.23) * (0.55 + 0.45 * step(0.4, fract(r * 22.0))); diffuseColor.rgb *= 1.0 - 0.25 * (1.0 - box1) * nr * step(0.4, fract(y * 18.0)); diffuseColor.rgb *= 0.85 + 0.3 * texture2D(uNoise, vX.xy * 0.4).r; }
    else { float x = abs(u - L * 0.5), post = step(L * 0.5 - 0.2, x), leaf = 1.0 - post, rib = mix(0.92, 0.8 + 0.2 * step(0.2, fract(u * 6.0)), nr), orn = step(abs(length(vec2(x - L * 0.21, y - 1.25)) - 0.34), 0.03) + step(abs(abs(x - L * 0.21) + abs(y - 1.25) - 0.5), 0.03); vec3 c = diffuseColor.rgb * rib * (1.0 - 0.6 * ln(x, 0.02, fw)); c = mix(c, vec3(0.62, 0.56, 0.4), clamp(orn, 0.0, 1.0) * 0.8 * nr); c = mix(c, c * 1.35, step(2.2, y) * 0.6); c = mix(c, vec3(0.5, 0.42, 0.32), post); diffuseColor.rgb = c; }
  } else if (kind > 0.5 && kind < 1.5 && mat > 4.5 && y > 0.0) { // новостройка: витрины внизу, окна в пол, акцентные полосы, панорамные углы
    float fh = 3.1, n = max(1.0, floor(L / 3.0)), cw = L / n, i = floor(u / cw), g0 = 4.05, top = HT - y, shop = step(y, g0), f = floor(max(0.0, y - 0.95) / fh), Y = max(0.0, y - 0.95) - f * fh, X = (fract(u / cw) - 0.5) * cw, id = h1(vec2(i + seed * 3.1, f + seed)), id2 = h1(vec2(f * 1.7 + seed, i + 5.0)), st = h1(vec2(seed, 4.0));
    vec3 base = diffuseColor.rgb, acc = st < 0.33 ? vec3(0.30, 0.19, 0.11) : st < 0.66 ? vec3(0.10, 0.11, 0.12) : vec3(0.42, 0.40, 0.36); float per = 3.0 + mod(seed, 3.0), pan = step(mod(i, per), 0.5), room = step(HT - fh * 0.9, f * fh + 0.95), has = step(L, 2.2) > 0.5 ? 0.0 : 1.0 - room;
    float ww = pan > 0.5 ? cw * 0.5 - 0.1 : (h1(vec2(i, seed)) > 0.5 ? 0.62 : 0.95), s0 = pan > 0.5 ? 0.2 : 0.35, s1 = 2.68, dp = 0.2 * md; vec2 sh = E.xy / E.z * dp;
    float side = pan > 0.5 ? 0.0 : step(ww, X) * step(X, ww + 0.55) ; diffuseColor.rgb = mix(diffuseColor.rgb, acc * (st < 0.33 ? mix(1.0, 0.8 + 0.2 * step(0.2, fract(u * 7.0)), nr) : 1.0), side * step(0.35, Y) * step(Y, 2.68) * (1.0 - room) * has);
    float joint = max(ln(Y - 0.02, 0.018, fw), ln(X - cw * 0.5, 0.012, fw)); diffuseColor.rgb *= 1.0 - 0.35 * joint * md; diffuseColor.rgb *= mix(1.0, phC.r * 2.0, 0.4) * (0.92 + 0.12 * texture2D(uNoise, vec2(u * 0.02 + seed, y * 0.008)).r); phN = (phC.gb * 2.0 - 1.0) * 0.25;
    if (shop > 0.5 && L > 5.0) { // первый этаж — стекло и тёмный камень
      float sn = max(1.0, floor(L / 1.8)), sw = L / sn, si = floor(u / sw), sx = u - si * sw, m = max(max(ln(sx, 0.05, fw), ln(sx - sw, 0.05, fw)), max(ln(y - 0.35, 0.05, fw), ln(y - 2.9, 0.06, fw))), pier = step(mod(si, 6.0), 0.5) * step(0.5, sn - 1.0), g = h1(vec2(si, seed + 2.0)), inn = step(0.35, y) * step(y, 3.7) * (1.0 - pier); vec3 deep = mix(vec3(0.12, 0.13, 0.14), vec3(0.34, 0.30, 0.24), g * 0.7) * (0.7 + 0.5 * smoothstep(0.3, 2.6, y)); deep = mix(deep, vec3(h1(vec2(floor(u * 3.0), 2.0)), h1(vec2(floor(u * 3.0), 7.0)), 0.35) * 0.4 + 0.08, step(0.6, fract(u * 1.5)) * step(y, 1.5) * nr * 0.5);
      vec3 c = mix(vec3(0.17, 0.165, 0.16) * (0.8 + 0.4 * phC.r), mix(deep, vec3(0.2), clamp(m, 0.0, 1.0)), inn); diffuseColor.rgb = c; glass1 = inn * (1.0 - clamp(m, 0.0, 1.0)); win = glass1; lit = uNight * step(0.25, g); litTone = 0.8; phN *= 1.0 - inn; }
    else if (shop < 0.5) {
      float ins = step(abs(X), ww) * step(s0, Y) * step(Y, s1) * has; float X1 = X - sh.x, Y1 = Y - sh.y, jamb = ins * (1.0 - step(abs(X1), ww) * step(s0, Y1) * step(Y1, s1)), np = pan > 0.5 ? 3.0 : ww > 0.8 ? 2.0 : 1.0, px = fract((X1 + ww) / (2.0 * ww) * np) * 2.0 * ww / np;
      #if NUM_DIR_LIGHTS > 0
      { vec3 Ld = directionalLights[0].direction; vec3 S = vec3(dot(Ld, wT), dot(Ld, wB), dot(Ld, wN)); if (S.z > 0.02) { vec2 q = vec2(X1, Y1) + S.xy / S.z * dp; float e2 = 0.03 + fw; sunIn = mix(1.0, (1.0 - smoothstep(ww - e2, ww + e2, abs(q.x))) * (1.0 - smoothstep(s1 - e2, s1 + e2, q.y)), ins * md); } }
      #endif
      float m = max(max(ln(px, 0.035, fw), ln(px - 2.0 * ww / np, 0.035, fw)), max(ln(Y1 - s0, 0.05, fw), ln(Y1 - s1, 0.05, fw))); if (pan > 0.5) m = max(m, ln(Y1 - 1.05, 0.03, fw)); float cur = step(0.45, id2) * step(0.3 + 0.4 * id, abs(X1) / ww);
      vec3 pane = mix(vec3(0.09, 0.12, 0.14), vec3(0.28, 0.33, 0.36), id * 0.6 + 0.3 * h1(vec2(floor((X1 + ww) / (2.0 * ww) * np), id))); pane = mix(pane, mix(vec3(0.62, 0.59, 0.52), vec3(0.44, 0.40, 0.36), id), cur * 0.6 * md); vec3 frm = vec3(0.13, 0.135, 0.14); m *= 1.0 - jamb;
      vec3 c = mix(mix(pane, frm, clamp(m, 0.0, 1.0) * (1.0 - far)), min(vec3(1.0), base * 0.8), jamb); diffuseColor.rgb = mix(diffuseColor.rgb, c, ins * (1.0 - far)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(base, vec3(0.17, 0.2, 0.22), 0.45 * has), far); glass1 = ins * (1.0 - jamb) * (1.0 - clamp(m, 0.0, 1.0)); win = mix(glass1, 0.35 * has, far); lit = step(0.52, h1(vec2(id, seed))) * uNight; litTone = id2; phN *= 1.0 - ins; phN += glass1 * md * (vec2(h1(vec2(id, 1.0)), h1(vec2(id, 2.0))) - 0.5) * 0.05; room1 = 0.7 + 0.5 * id; }
    if (top < 0.8) diffuseColor.rgb = mix(diffuseColor.rgb, acc, 0.6);
  } else if (kind < 7.5 && y > 0.0) { // обычные дома
    float apt = step(0.5, kind) * step(kind, 1.5), com = step(1.5, kind) * step(kind, 2.5), pub = step(2.5, kind) * step(kind, 3.5), ind = step(3.5, kind) * step(kind, 4.5), wor = step(4.5, kind) * step(kind, 5.5), glass = step(6.5, kind), low = step(kind, 0.5), top = HT - y;
    float bw = glass > 0.5 ? 1.5 : apt > 0.5 ? 3.0 : pub > 0.5 ? 3.3 : com > 0.5 ? 3.0 : ind > 0.5 ? 6.0 : wor > 0.5 ? 4.0 : 3.4, fh = glass > 0.5 ? 3.5 : pub > 0.5 ? 3.5 : 3.1; if (low > 0.5 && HT < 5.5) fh = max(HT, 2.6);
    float n = max(1.0, floor(L / bw)), cw = L / n, i = floor(u / cw), f = floor(y / fh), X = (fract(u / cw) - 0.5) * cw, Y = y - f * fh, id = h1(vec2(i + seed * 3.1, f + seed)), id2 = h1(vec2(f * 1.7 + seed, i + 5.0)), st = h1(vec2(seed, 4.0));
    float logw = step(5.5, mat), rock = max(step(6.5, mat), logw * step(y, HT < 7.0 ? 0.75 : 3.0)); // горы: каменный низ и бревно
    if (logw > 0.5) { fh = HT < 5.4 ? max(2.9, HT) : 3.1; bw = 2.9; }
    float brick = mat > 0.5 && mat < 1.5 ? 1.0 : (apt > 0.5 && mat < 0.5 ? step(0.74, st) : 0.0), dirt = texture2D(uNoise, vec2(u * 0.011 + seed * 0.13, y * 0.006)).r * texture2D(uNoise, vec2(u * 0.09, y * 0.02 + seed * 0.07)).r;
    if (brick > 0.5 && mat < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, seed > 50.0 ? vec3(0.44, 0.23, 0.15) : vec3(0.60, 0.44, 0.27), 0.75);
    vec3 base = diffuseColor.rgb; float room = step(HT - fh * 0.92, f * fh); // последний неполный этаж — глухой
    if (glass > 0.5) { // навесной фасад: полосы перекрытий, тонкие импосты, стёкла чуть разного тона
      float sp = step(Y, 0.75), tone = 0.35 * id + 0.65 * texture2D(uNoise, vec2(u * 0.004 + seed, y * 0.003)).r, m = max(max(ln(X - cw * 0.5, 0.04, fw), ln(X + cw * 0.5, 0.04, fw)), max(ln(Y - 0.75, 0.05, fw), ln(Y, 0.05, fw))); vec3 tint = seed > 60.0 ? vec3(0.2, 0.42, 0.52) : seed > 22.0 ? vec3(0.17, 0.3, 0.46) : vec3(0.27, 0.32, 0.35);
      vec3 c = mix(tint * 0.5, tint * 1.25, tone); c = mix(c, tint * 0.42, sp * 0.8); c = mix(c, vec3(0.6, 0.63, 0.65), m * (1.0 - far) * 0.8); if (top < 0.9) c = base * 0.7; diffuseColor.rgb = c; gl = 1.0; win = (1.0 - m) * (1.0 - sp * 0.5); lit = step(0.7, h1(vec2(floor(id * 40.0), seed))) * uNight * (0.35 + 0.5 * id2); litTone = id2 > 0.5 ? 0.8 : 0.5;
    } else {
      // стена: швы панелей, кирпич, штукатурка с потёками
      diffuseColor.rgb *= 0.7 + 0.46 * dirt;
      if (brick > 0.5) { diffuseColor.rgb *= phB.r * 2.0; phN = phB.gb * 2.0 - 1.0; } else { diffuseColor.rgb *= mix(1.0, phC.r * 2.0, 0.75); phN = (phC.gb * 2.0 - 1.0) * 0.55; }
      if (logw > 0.5) { float lg = fract(y / 0.34), rn = sin(lg * 3.1416); vec3 wc = base * (0.42 + 0.7 * rn) * (0.82 + 0.36 * h1(vec2(floor(y / 0.34), seed))) * (0.86 + 0.28 * texture2D(uNoise, vec2(u * 0.05, y * 1.7)).r); wc = mix(wc, base * 1.02, smoothstep(0.08, 0.3, fw)); if (HT > 7.0 && st < 0.5) { wc = vec3(0.74, 0.69, 0.60) * (0.86 + 0.2 * phC.r) * (0.9 + 0.2 * dirt); wc = mix(wc, base * 0.7, max(step(cw * 0.5 - 0.11, abs(X)), step(Y, 0.24)) * (1.0 - far)); lg = 0.5; } // фахверк: светлая штукатурка и брус
      vec2 sq = vec2(u, y) / vec2(0.62, 0.36); sq.x += 0.5 * mod(floor(sq.y), 2.0) + 0.25 * h1(vec2(floor(sq.y), 3.0)); vec2 sf = fract(sq); float jt = smoothstep(0.0, 0.1, min(sf.x, 1.0 - sf.x)) * smoothstep(0.0, 0.14, min(sf.y, 1.0 - sf.y)); vec3 rcx = mix(vec3(0.30, 0.31, 0.32), vec3(0.50, 0.50, 0.49), h1(floor(sq))) * (0.5 + 0.5 * mix(jt, 0.8, smoothstep(0.05, 0.2, fw))) * (0.8 + 0.4 * phC.r); diffuseColor.rgb = mix(wc, rcx, rock); phN = mix(vec2(0.0, cos(lg * 3.1416) * 0.7) * nr, (phC.gb * 2.0 - 1.0) * 0.8, rock); }
      if (brick > 0.5) {}
      else if (apt > 0.5) { float s = max(ln(Y, 0.02, fw), max(ln(X - cw * 0.5, 0.02, fw), ln(X + cw * 0.5, 0.02, fw))); diffuseColor.rgb *= 1.0 - 0.4 * s; if (st < 0.4) diffuseColor.rgb = mix(diffuseColor.rgb, base * vec3(0.72, 0.8, 0.86), 0.7 * step(mod(i + floor(seed / 7.0), 4.0), 0.5)); }
      if (pub > 0.5 || (com > 0.5 && st > 0.5)) { float pil = smoothstep(cw * 0.5 - 0.34, cw * 0.5 - 0.28, abs(X)); diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), base * 1.12), pil * 0.8 * md); diffuseColor.rgb *= 1.0 - 0.22 * md * ln(abs(X) - cw * 0.5 + 0.34, 0.03, fw); }
      if (ind > 0.5) diffuseColor.rgb *= mix(0.95, 0.88 + 0.12 * step(0.3, fract(u * 3.2)), nr);
      if (low > 0.5 && st > 0.72) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.47, 0.3, 0.2) * mix(1.0, 0.84 + 0.16 * step(0.16, fract(y * 11.0)), nr), step(y, HT * 0.36) * 0.85);
      // окно
      float ww = apt > 0.5 ? (id2 > 0.6 ? 0.62 : 0.88) : com > 0.5 ? cw * 0.5 - 0.22 : pub > 0.5 ? cw * 0.5 - 0.62 : ind > 0.5 ? cw * 0.5 - 0.7 : wor > 0.5 ? 0.75 : 0.72, s0 = ind > 0.5 ? max(1.6, fh - 1.4) : com > 0.5 ? 0.75 : pub > 0.5 ? 0.85 : 0.92, s1 = ind > 0.5 ? fh - 0.45 : wor > 0.5 ? 2.75 : com > 0.5 ? 2.65 : pub > 0.5 ? 2.85 : 2.38; s1 = min(s1, fh - 0.35);
      if (apt > 0.5) ww = h1(vec2(i, seed)) > 0.6 ? 0.62 : 0.88;
      float has = step(2.2, L) * (1.0 - room * step(0.5, f)); if (apt > 0.5 && L < 14.6 && mod(seed, 2.0) < 0.5) has *= step(abs(i - floor(n * 0.5)), 0.1) * step(0.4, st); if (low > 0.5 && HT < 5.5) has *= step(0.34, h1(vec2(i, seed + 2.0))); if (ind > 0.5) has *= step(0.3, st); if (logw > 0.5) { has = step(2.4, L) * (1.0 - room * step(0.5, f)) * (1.0 - step(6.5, mat)) * step(HT < 5.4 ? 0.3 : 0.12, h1(vec2(i, seed + f))); ww = HT > 5.4 && h1(vec2(i, seed)) > 0.4 ? 0.95 : 0.6; s0 = HT > 5.4 && f > 0.5 ? 0.25 : 1.0; s1 = min(2.4, fh - 0.4); } if (ww + 0.12 > cw * 0.5) ww = cw * 0.5 - 0.12;
      float ed = 0.0; if (wor > 0.5) { float k = clamp((Y - s1 + 0.8) / 0.8, 0.0, 1.0); ed = ww * (1.0 - sqrt(max(0.0, 1.0 - k * k))); }
      // проём утоплен в стену: смотрим сквозь него под углом — видны откосы, а само окно сдвигается
      float dp = (low > 0.5 || wor > 0.5 ? 0.24 : com > 0.5 ? 0.12 : 0.17) * md, X0 = X, Y0 = Y; vec2 sh = E.xy / E.z * dp;
      float dx = abs(X) - ww + ed, ins = step(dx, 0.0) * step(s0, Y) * step(Y, s1) * has, ring = step(dx, 0.13) * step(s0 - 0.05, Y) * step(Y, s1 + 0.13) * has * (1.0 - ins);
      X = X0 - sh.x; Y = Y0 - sh.y; float jamb = ins * (1.0 - step(abs(X) - ww + ed, 0.0) * step(s0, Y) * step(Y, s1)), under = step(s1, Y);
      #if NUM_DIR_LIGHTS > 0
      { vec3 Ld = directionalLights[0].direction; vec3 S = vec3(dot(Ld, wT), dot(Ld, wB), dot(Ld, wN)); if (S.z > 0.02) { vec2 q = vec2(X, Y) + S.xy / S.z * dp; float e2 = 0.03 + fw; sunIn = mix(1.0, (1.0 - smoothstep(ww - ed - e2, ww - ed + e2, abs(q.x))) * (1.0 - smoothstep(s1 - e2, s1 + e2, q.y)), ins * md); } }
      #endif
      float dark = apt > 0.5 ? step(0.72, id2) : low; vec3 fr = dark > 0.5 && st > 0.5 ? vec3(0.3, 0.19, 0.11) : vec3(0.76, 0.76, 0.74);
      float np = ww > 1.1 ? 3.0 : ww > 0.7 ? 3.0 : 2.0; if (com > 0.5 && ww > 1.1) np = 4.0; float px = fract((X + ww) / (2.0 * ww) * np) * 2.0 * ww / np, m = max(max(ln(px, 0.04, fw), ln(px - 2.0 * ww / np, 0.04, fw)), max(ln(Y - s0, 0.06, fw), ln(Y - s1, 0.06, fw))); if (id > 0.45 || pub > 0.5) m = max(m, ln(Y - s1 + 0.5, 0.03, fw));
      vec3 pane = mix(vec3(0.07, 0.09, 0.11), vec3(0.25, 0.3, 0.34), id * 0.7 + 0.3 * h1(vec2(floor((X + ww) / (2.0 * ww) * np), id))); float cur = step(0.42, id2) * step(0.45 + 0.3 * id, abs(X) / ww); pane = mix(pane, mix(vec3(0.5, 0.46, 0.38), vec3(0.42, 0.3, 0.26), id), cur * 0.55 * md); { // комната за стеклом: пол, потолок, стены — видны в глубине
        vec3 rd = vec3(-E.x, -E.y, -E.z); vec3 hw = vec3(cw * 0.5, fh, 3.4); float tx = ((rd.x > 0.0 ? hw.x : -hw.x) - X) / (abs(rd.x) < 1e-3 ? 1e-3 : rd.x), ty = ((rd.y > 0.0 ? fh - 0.15 : 0.0) - Y) / (abs(rd.y) < 1e-3 ? 1e-3 : rd.y), tz = hw.z / E.z, t1 = min(tx, min(ty, tz)); vec3 hp = vec3(X, Y, 0.0) + rd * t1; vec3 wc = mix(vec3(0.5, 0.44, 0.34), vec3(0.36, 0.42, 0.44), id2); vec3 rc = t1 == ty ? (rd.y > 0.0 ? vec3(0.62) : vec3(0.26, 0.17, 0.1)) : t1 == tx ? wc * 0.8 : wc; if (t1 == tz) rc *= 1.0 - 0.45 * bx(hp.xy, vec2((id - 0.5) * cw * 0.5, 0.9), vec2(0.55, 0.9));
        float fall = 1.0 / (1.0 + 0.5 * -hp.z * -hp.z); room1 = 0.35 + 1.1 * smoothstep(3.4, 0.0, -hp.z) * 0.5 + 0.55 * rc.g; pane = mix(pane, mix(rc * fall * 0.3, rc * 0.85, uNight), (1.0 - cur * 0.8) * 0.75 * md); }
      diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), base * (low > 0.5 || pub > 0.5 ? 1.16 : 0.9)), ring * md * 0.8);
      m *= 1.0 - jamb; vec3 hole = mix(mix(pane, fr, clamp(m, 0.0, 1.0) * (1.0 - far)), min(vec3(1.0), base * (under > 0.5 ? 0.55 : Y < s0 ? 1.1 : 0.85)), jamb); glass1 = ins * (1.0 - jamb) * (1.0 - clamp(m, 0.0, 1.0)); X = X0; Y = Y0;
      diffuseColor.rgb = mix(diffuseColor.rgb, hole, ins * (1.0 - far)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(0.16, 0.19, 0.21), 0.3 * has), far);
      float sill = step(abs(X), ww + 0.12) * has; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6), sill * step(s0 - 0.1, Y) * step(Y, s0) * md * 0.8); diffuseColor.rgb *= 1.0 - 0.35 * md * sill * step(s0 - 0.24, Y) * step(Y, s0 - 0.1); { float sk = texture2D(uNoise, vec2(u * 1.9 + seed * 0.3, y * 0.05)).r; diffuseColor.rgb *= 1.0 - 0.42 * md * sill * step(Y, s0 - 0.1) * smoothstep(-0.5, s0, Y) * smoothstep(0.5, 0.85, sk); sk = texture2D(uNoise, vec2(u * 0.7 + seed, y * 0.03)).r; diffuseColor.rgb *= 1.0 - 0.4 * md * smoothstep(3.2, 0.0, top) * smoothstep(0.5, 0.9, sk); }
      if (apt > 0.5 && L < 14.6 && L > 7.0 && st > 0.55 && mod(seed, 3.0) < 1.5 && has < 0.5) { // мозаичное панно на торце
        float a = u - L * 0.5, w = L * 0.3; vec2 g = fract(vec2(a, y) / 1.6) - 0.5; float r = length(g), an = atan(g.y, g.x), star = step(r, 0.32 + 0.12 * cos(an * 8.0)); vec3 c = mix(vec3(0.12, 0.34, 0.46), vec3(0.72, 0.62, 0.42), star); c = mix(c, vec3(0.55, 0.2, 0.12), step(r, 0.14)); c = mix(c, vec3(0.3, 0.4, 0.42), 1.0 - md); diffuseColor.rgb = mix(diffuseColor.rgb, c * (0.75 + 0.5 * dirt), step(abs(a), w) * step(fh * 0.9, y) * step(1.2, top) * 0.9); }
      phN *= 1.0 - max(ins, ring); phN += glass1 * md * ((vec2(h1(vec2(id, 1.0)), h1(vec2(id, 2.0))) - 0.5) * 0.07 + (vec2(texture2D(uNoise, vX.xy * 0.006, 1.0).r, texture2D(uNoise, vX.yx * 0.005 + 0.5, 1.0).r) - 0.5) * 0.1); win = ins * (1.0 - m) * (1.0 - jamb); win = mix(win, 0.2 * has, far); lit = step(0.6, h1(vec2(id, seed))) * uNight * (ind > 0.5 ? 0.3 : 1.0); litTone = id2;
      // цоколь, карниз
      float pl = low > 0.5 ? 0.45 : 0.75; diffuseColor.rgb = mix(diffuseColor.rgb, base * 0.52, step(y, pl) * 0.85); if (HT > 3.0) { diffuseColor.rgb = mix(diffuseColor.rgb, base * 1.08, step(top, 0.34) * 0.8); diffuseColor.rgb *= 1.0 - 0.3 * step(0.34, top) * step(top, 0.52) * md; }
    }
    diffuseColor.rgb *= 0.72 + 0.28 * smoothstep(0.0, 1.6, y);
  }`;
// наклон поверхности по фото: вдоль — vX.x, вверх — vX.y
const UVN = `{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vX.xy), s1 = dFdy(vX.xy); vec3 T = normalize(q0 * s1.y - q1 * s0.y + vec3(1e-7)), B = normalize(q1 * s0.x - q0 * s1.x + vec3(1e-7)); float dv = s0.x * s1.y - s0.y * s1.x; T *= sign(dv); B *= sign(dv); normal = normalize(normal + (T * phN.x + B * phN.y) * 0.9); }`;
export function wallMat(m, U, noise) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = U.uNight; s.uniforms.uNoise = { value: noise }; s.uniforms.uConc = photo('concrete'); s.uniforms.uBrick = photo('brick');
    s.vertexShader = 'attribute vec4 aX; varying vec4 vX; flat varying float vCode;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vX = aX; vCode = aX.w;');
    s.fragmentShader = HEAD + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + WALL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + UVN)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, gl > 0.5 ? 0.08 : 0.07, clamp(win, 0.0, 1.0));')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= sunIn; reflectedLight.directSpecular *= sunIn; reflectedLight.indirectSpecular *= 1.0 + 3.2 * glass1;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, gl > 0.5 ? 0.45 : 0.12, clamp(win, 0.0, 1.0));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += (litTone > 0.7 ? vec3(0.8, 0.88, 1.0) : litTone > 0.35 ? vec3(1.0, 0.72, 0.4) : vec3(1.0, 0.6, 0.28)) * (0.3 + diffuseColor.rgb * 1.6) * lit * room1 * clamp(win, 0.0, 1.0) * (gl > 0.5 ? 0.5 : 0.65 + 0.8 * fract(litTone * 7.0));');
  };
  m.customProgramCacheKey = () => 'big-walls4'; return m;
}

// ---------- заборы: u — вдоль, y — от земли, h — высота, вид: 0 стена, 1 решётка, 2 дувал ----------
export function fenceMat(m, noise) {
  m.alphaTest = 0.5;
  m.onBeforeCompile = (s) => {
    s.uniforms.uConc = photo('concrete'); s.uniforms.uNoise = { value: noise }; s.vertexShader = 'attribute vec4 aX; varying vec4 vX;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vX = aX;');
    s.fragmentShader = 'uniform sampler2D uNoise, uConc; varying vec4 vX;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + UVN).replace('#include <color_fragment>', `#include <color_fragment>
      vec2 phN = vec2(0.0); if (vX.w < 0.5 || vX.w > 1.5) { vec3 q = texture2D(uConc, vec2(vX.x, -vX.y) / 2.6).rgb; diffuseColor.rgb *= q.r * 2.0; phN = q.gb * 2.0 - 1.0; }
      { float u = vX.x, y = vX.y, h = vX.z, fw = max(fwidth(u), fwidth(y)), nr = 1.0 - smoothstep(0.02, 0.1, fw), md = 1.0 - smoothstep(0.1, 0.5, fw);
        if (vX.w > 0.5 && vX.w < 1.5) { float p = fract(u / 2.5) * 2.5, post = step(p, 0.09), bar = step(fract(u / 0.13) * 0.13, 0.026), rail = step(abs(y - 0.22), 0.03) + step(abs(y - h + 0.16), 0.03), base = step(y, 0.12); float a = max(max(post, rail), max(base, mix(0.0, bar, nr))); diffuseColor.a = fw > 0.1 ? step(0.55, fract(dot(floor(gl_FragCoord.xy), vec2(0.5, 0.25)) + 0.1)) + base : a; if (base > 0.5) diffuseColor.rgb = vec3(0.42, 0.4, 0.37); }
        else { float d = texture2D(uNoise, vec2(u * 0.02, y * 0.03)).r * texture2D(uNoise, vec2(u, y) * 0.17).r; diffuseColor.rgb *= 0.66 + 0.5 * d; float p = fract(u / (vX.w > 1.5 ? 5.2 : 3.0)) * (vX.w > 1.5 ? 5.2 : 3.0); if (vX.w < 0.5) { diffuseColor.rgb *= 1.0 + 0.12 * step(p, 0.34) * md; diffuseColor.rgb *= 1.0 - 0.3 * step(abs(p - 0.36), 0.03) * nr; } else diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.6, 0.5), step(y, 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.72, step(h - 0.12, y) * step(y, h - 0.001)); diffuseColor.rgb *= 0.7 + 0.3 * smoothstep(0.0, 0.8, y); } }`);
  };
  m.customProgramCacheKey = () => 'big-fence3'; return m;
}
// ---------- тротуар: плитка вдоль улицы (0) и бордюр (1) ----------
export function sideMat(m, noise, U) {
  m.onBeforeCompile = (s) => { wxUniforms(s, U);
    s.uniforms.uConc = photo('concrete'); s.uniforms.uPav = photo('pavers'); s.uniforms.uNoise = { value: noise }; s.vertexShader = 'attribute vec4 aX; varying vec4 vX;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vX = aX;');
    s.fragmentShader = 'uniform sampler2D uNoise, uPav, uConc; varying vec4 vX;\n' + WX_HEAD + s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + UVN).replace('#include <color_fragment>', `#include <color_fragment>
      vec2 phN = vec2(0.0);
      { vec2 p = vX.xy; float fw = max(fwidth(p.x), fwidth(p.y)), nr = 1.0 - smoothstep(0.02, 0.09, fw); float k = texture2D(uNoise, p * 0.31).r * texture2D(uNoise, p * 0.023).r;
        if (vX.w > 0.5) { diffuseColor.rgb = vec3(0.4, 0.395, 0.375) * (0.6 + 0.6 * k) * (1.0 - 0.45 * step(fract(p.y), 0.03) * nr); vec3 q = texture2D(uConc, p * 0.4).rgb; diffuseColor.rgb *= q.r * 2.0; phN = q.gb * 2.0 - 1.0; }
        else { vec3 q = texture2D(uPav, vec2(p.x, -p.y) * 0.52).rgb; vec3 a = mix(vec3(0.27, 0.255, 0.235), vec3(0.30, 0.205, 0.165), step(0.8, fract(p.y / 9.0))); diffuseColor.rgb = a * (0.62 + 0.55 * k) * q.r * 2.0; phN = (q.gb * 2.0 - 1.0) * nr; } }\n` + wxGround('vX.xy', 2)).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + WX_ROUGH).replace('#include <dithering_fragment>', '#include <dithering_fragment>' + WX_ALPHA);
  };
  m.customProgramCacheKey = () => 'big-side4'; return m;
}

// ---------- деревья: крона из листвы, вдали — её же снимок на двух скрещённых плоскостях ----------
export const SPECIES = 7; // чинара, тут, тополь, ель, куст, вторая чинара, второй тут
// cl — сколько пучков веток, sp — веток в пучке, sz — длина ветки, м; rx, ry, cy — размах, половина высоты и середина кроны
const KIND = [
  { cl: 21, sp: 10, rx: 3.1, ry: 3.1, cy: 6.3, sz: 1.75, trunk: [0.14, 0.27, 6.4], bark: ['#8d8672', '#b3ab93'], lo: '#2f4a22', hi: '#75904a' },
  { cl: 17, sp: 10, rx: 2.4, ry: 2.0, cy: 4.5, sz: 1.35, trunk: [0.1, 0.2, 4.4], bark: ['#4e3f31', '#6b5946'], lo: '#294320', hi: '#648546' },
  { cl: 21, sp: 7, rx: 0.8, ry: 4.9, cy: 6.4, sz: 1.35, trunk: [0.05, 0.2, 9.8], bark: ['#8a8574', '#a49e8a'], lo: '#34502a', hi: '#7f964f', column: true },
  { cl: 0, sp: 0, rx: 1.85, ry: 4, cy: 4.7, sz: 1.5, trunk: [0.03, 0.17, 8.3], bark: ['#4a3a2d', '#5c4a3a'], lo: '#1d3528', hi: '#54755f', cone: true },
  { cl: 11, sp: 8, rx: 2.1, ry: 1.35, cy: 1.55, sz: 1.3, trunk: [0.05, 0.08, 0.5], bark: ['#5a4a38', '#75634c'], lo: '#43542e', hi: '#87975e', bush: true },
  { cl: 18, sp: 11, rx: 3.6, ry: 2.6, cy: 6.0, sz: 1.8, trunk: [0.15, 0.28, 5.6], bark: ['#938b76', '#b8b098'], lo: '#33501f', hi: '#7f9848' },
  { cl: 14, sp: 11, rx: 2.0, ry: 2.5, cy: 4.9, sz: 1.35, trunk: [0.09, 0.18, 5.2], bark: ['#54453a', '#6f5e4c'], lo: '#2b471f', hi: '#6d8b43' },
];
export function pickSpecies(x, z, k) { if (k < 0.42) return 4; const s = hash(Math.floor(x / 150) + 3, Math.floor(z / 150)), r = hash(x * 1.3, z * 0.7), q = r > 0.8 ? hash(z, x + 1) : s, v = hash(z * 0.31, x * 0.47) > 0.5; return q < 0.4 ? (v ? 5 : 0) : q < 0.74 ? (v ? 6 : 1) : q < 0.9 ? 2 : 3; }
// лист 2048×1024: четыре вида листвы 512×512 слева, две коры справа (public/photo/leaves.webp); без фото — рисованная замена
const CELL = [0, 1, 2, 3, 2, 0, 1], BARK = [0.505, 0.755, 0.505, 0.755, 0.755, 0.505, 0.755];
function leafAtlas() { const t = leafTexture(), c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#9e9e9e'; g.fillRect(512, 0, 512, 512); for (let i = 0; i < 4; i++) g.drawImage(t.image, (i % 2) * 256, (i >> 1) * 256, 256, 256); t.dispose(); const q = new THREE.CanvasTexture(c); q.flipY = false; q.colorSpace = THREE.SRGBColorSpace; q.anisotropy = 4; return q; }
function leafTexture() { // лист к листу: справа — гроздь листьев, слева внизу — сплошное пятно для ствола
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = 'rgba(110,125,80,0)'; g.clearRect(0, 0, n, n);
  for (let i = 0; i < 210; i++) { const a = hash(i, 1) * 6.283, r = Math.sqrt(hash(i, 2)) * 106 * (0.8 + 0.2 * Math.sin(a * 5)), x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, l = 9 + hash(i, 3) * 9, v = 150 + hash(i, 4) * 105; g.save(); g.translate(x, y); g.rotate(hash(i, 5) * 6.283); g.fillStyle = `rgb(${v},${v},${v * 0.92 | 0})`; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * 0.75, l, 0); g.quadraticCurveTo(0, l * 0.75, -l, 0); g.fill(); g.strokeStyle = 'rgba(70,80,50,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); g.restore(); }
  const im = g.getImageData(0, 0, n, n); for (let q = 0; q < n * n; q++) if (im.data[q * 4 + 3] < 8) im.data.set([170, 170, 155, 0], q * 4); g.putImageData(im, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, n - 12, 12, 12);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function crown(K, si) {
  const P = [], N = [], C = [], UV = [], AK = [], I = [], lo = new THREE.Color(K.lo), hi = new THREE.Color(K.hi), c = new THREE.Color(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), R = (i, k) => hash(i * 7 + si * 131, k + si);
  const [r1, r0, th] = K.trunk, bl = new THREE.Color(K.bark[0]), bh = new THREE.Color(K.bark[1]);
  const cu = (CELL[si] % 2) * 0.25, cv = (CELL[si] >> 1) * 0.5;
  const tube = (ax, az, ay, bx, bz, by, ra, rb, m) => { const L = Math.max(1, Math.round((by - ay) / 1.9)); for (let l = 0; l < L; l++) { const b = P.length / 3, t0 = l / L, t1 = (l + 1) / L, mx = (t) => [ax + (bx - ax) * t, az + (bz - az) * t, ay + (by - ay) * t, ra + (rb - ra) * t]; for (let i = 0; i <= m; i++) { const a = (i / m) * 6.283, x = Math.cos(a), z = Math.sin(a); for (const [k, t] of [[0, t0], [1, t1]]) { const [px, pz, py, r0] = mx(t), r = r0 * (1 + 0.09 * Math.sin(a * 3 + py * 1.3 + si)) * (py < 0.5 ? 1 + 0.5 * (0.5 - py) : 1); P.push(px + x * r, py, pz + z * r); N.push(x, 0.1, z); c.copy(bl).lerp(bh, 0.35 + 0.3 * hash(l, si)).multiplyScalar(1.8); C.push(c.r, c.g, c.b); AK.push(0); UV.push(BARK[si] + (i / m) * 0.24, (l + k) % 2 ? 0.02 : 0.98); } if (i) { const q = b + i * 2; I.push(q - 2, q - 1, q, q, q - 1, q + 1); } } } };
  // ветка-картинка: низ — у точки крепления, верх смотрит вдоль d; нормаль — от середины пучка и от середины кроны, поэтому свет лепит объём
  const D = new THREE.Vector3(), q3 = new THREE.Vector3(), card = (x, y, z, dx, dy, dz, sz, cx, cy, cz, shade, tint, i) => {
    Y.set(dx, dy, dz).normalize(); q3.set(R(i, 5) - 0.5, R(i, 6) - 0.5, R(i, 7) - 0.5).normalize(); X.crossVectors(Y, q3).normalize(); const b = P.length / 3, w2 = sz * 0.52;
    for (const [q, w] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      const px = x + X.x * q * w2 + Y.x * w * sz, py = y + X.y * q * w2 + Y.y * w * sz - w * w * sz * 0.12, pz = z + X.z * q * w2 + Y.z * w * sz; P.push(px, Math.max(0.05, py), pz);
      D.set(px - cx, py - cy + 0.2, pz - cz).normalize(); q3.set(px / K.rx, (py - K.cy) / K.ry + 0.25, pz / K.rx).normalize(); D.lerp(q3, 0.45).normalize(); N.push(D.x, D.y, D.z);
      const h = Math.max(0, Math.min(1, (py - K.cy + K.ry) / (2 * K.ry))); c.copy(lo).lerp(hi, Math.min(1, h * 0.5 + tint * 0.5)).multiplyScalar((shade + (1 - shade) * (0.35 + 0.65 * w)) * 2.5); C.push(c.r, c.g, c.b);
      AK.push(K.cone ? 0 : 0.05 + 0.95 * R(i, 14)); UV.push(cu + ((q + 1) / 2 * 0.98 + 0.01) * 0.25, cv + (1 - w * 0.98 - 0.01) * 0.5);
    }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const lean = K.bush || K.cone || K.column ? 0 : 0.35 * (R(1, 90) - 0.5), lz = lean ? 0.35 * (R(2, 90) - 0.5) : 0;
  tube(0, 0, -0.3, lean, lz, th, r0, r1, 10); let n = 0;
  if (K.cone) for (let j = 0; j < 23; j++) { // ель: ярусы лап, внизу длиннее и свисают
    const t = j / 23, y = 0.75 + t * (K.cy + K.ry - 1.2), m = Math.round(8 - 4 * t), len = K.rx * (1 - t) ** 0.8 + 0.35;
    for (let i = 0; i < m; i++, n++) { const a = (i / m) * 6.283 + j * 1.1 + R(n, 1) * 0.5, l = len * (0.8 + R(n, 2) * 0.35), dx = Math.cos(a), dz = Math.sin(a); card(dx * 0.05, y, dz * 0.05, dx, -0.32 + 0.75 * t, dz, l * 1.12, 0, y - 0.4, 0, 0.42, R(n, 10), n); }
  } else for (let i = 0; i < K.cl; i++) { // лиственные: пучок на конце каждого сука
    const u = (i + 0.5) / K.cl, a = i * 2.39996 + R(i, 1) * 0.9, v = K.column ? 1 - 2 * u : 1 - 1.75 * u, s = Math.sqrt(Math.max(0, 1 - v * v)), k = 0.52 + 0.4 * R(i, 2), rr = K.column ? K.rx * (0.35 + 0.5 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.12))) * (0.6 + 0.4 * R(i, 3)) : K.rx * s * k;
    const x = Math.cos(a) * rr + lean, z = Math.sin(a) * rr + lz, y = K.cy + v * K.ry * (K.column ? 0.86 : 0.74) + (R(i, 4) - 0.5) * 0.7, far = Math.hypot(x, z), y0 = Math.max(K.bush ? 0.05 : th * 0.34, Math.min(th * 0.97, y - far * (K.column ? 1.6 : 0.75) - 0.35)), t0 = Math.max(0, y0 / th);
    if (y > y0 + 0.05) tube(lean * t0, lz * t0, y0, x * 0.96, z * 0.96, y, Math.max(0.03, (r0 + (r1 - r0) * t0) * 0.42), 0.018, 5);
    const depth = Math.min(1, Math.hypot(x / K.rx, (y - K.cy) / K.ry, z / K.rx)), shade = 0.34 + 0.34 * depth, tint = R(i, 11), ox = x / (far || 1), oz = z / (far || 1);
    for (let q = 0; q < K.sp; q++, n++) { // ветки расходятся во все стороны, больше — наружу и вверх
      const w = 1 - (2 * (q + 0.5)) / K.sp, b = q * 2.39996 + R(n, 12) * 0.8, sw = Math.sqrt(1 - w * w), o = K.column ? 0.25 : 0.55; const dx = Math.cos(b) * sw + ox * o, dy = (K.column ? w * 0.6 + 1.1 : w + 0.38), dz = Math.sin(b) * sw + oz * o, back = 0.22 * R(n, 13);
      card(x - dx * back, y - dy * back, z - dz * back, dx, dy, dz, K.sz * (0.72 + R(n, 9) * 0.5), x, y, z, shade, tint * 0.6 + R(n, 10) * 0.4, n);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aK', new THREE.Float32BufferAttribute(AK, 1)); g.setIndex(I); return g;
}
const NOFLIP = (s) => s.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
export function createTrees(renderer, U, pic) {
  const tex = pic || leafAtlas(), near = KIND.map(crown), SW = 256, SH = 352, HM = 12.6, WM = HM * SW / SH; // кадр снимка в метрах
  const rt = new THREE.WebGLRenderTarget(SW * SPECIES, SH, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, samples: 4 }); rt.texture.anisotropy = 4;
  const uBare = { value: 0 }, bareV = (s) => { s.uniforms.uBare = uBare; s.vertexShader = 'attribute float aK; varying float vK;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vK = aK;'); s.fragmentShader = 'uniform float uBare; varying float vK;\n' + s.fragmentShader.replace('#include <alphatest_fragment>', 'if (uBare > 0.5 && vK > 0.02) { if (vK > 0.09) discard; diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(1.5, 1.05, 0.66); }\n#include <alphatest_fragment>'); };
  const flat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide, toneMapped: false, fog: false }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-WM / 2, WM / 2, HM - 0.3, -0.3, 0.1, 60); cam.position.z = 30;
  flat.onBeforeCompile = bareV; flat.customProgramCacheKey = () => 'big-leaf-flat';
  const bake = () => { const old = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha(), au = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.setClearColor('#4c6630', 0); renderer.clear();
  near.forEach((g, i) => { const m = new THREE.Mesh(g, flat); sc.add(m); rt.viewport.set(i * SW, 0, SW, SH); rt.scissor.set(i * SW, 0, SW, SH); rt.scissorTest = true; renderer.setRenderTarget(rt); renderer.render(sc, cam); sc.remove(m); });
  rt.viewport.set(0, 0, SW * SPECIES, SH); rt.scissorTest = false; renderer.setRenderTarget(null); renderer.setClearColor(old, oa); renderer.autoClear = au; }; bake();
  const depthM = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.42, side: THREE.DoubleSide }); depthM.onBeforeCompile = (s) => { bareV(s); s.vertexShader = s.vertexShader.replace('vK = aK;', 'vK = aK; if (aK > 0.52) transformed = vec3(0.0);'); }; depthM.customProgramCacheKey = () => 'big-leaf-depth2'; // для тени хватает половины веток
  const far = new THREE.BufferGeometry(); { const P = [], N = [], T = [], I = []; for (const a of [0.4, 0.4 + Math.PI / 2]) { const b = P.length / 3, c = Math.cos(a), s = Math.sin(a); for (const [q, w] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(c * q * WM / 2, w * HM - 0.3, s * q * WM / 2); const n = new THREE.Vector3(c * q * 0.7, 0.25 + w * 0.6, s * q * 0.7).normalize(); N.push(n.x, n.y, n.z); T.push((q + 1) / 2, w); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); } far.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); far.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); far.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); far.setIndex(I); }
  const nearM = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.8 });
  nearM.onBeforeCompile = (s) => { bareV(s); s.uniforms.uSnow = U.uSnow; s.uniforms.uLine = U.uLine; s.fragmentShader = 'uniform float uSnow, uLine;\n' + s.fragmentShader.replace('#include <alphahash_fragment>', '#include <alphahash_fragment>\n{ float up = dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7, 0.76, 0.84), smoothstep(0.35, 0.8, up) * max(uSnow, smoothstep(uLine - 60.0, uLine + 140.0, (cameraPosition.y - dot(viewMatrix[1].xyz, vViewPosition)))) * 0.8); }'); s.uniforms.uTime = U.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n { float w = max(0.0, position.y - 2.0) * 0.012, p = instanceMatrix[3][0] + instanceMatrix[3][2]; transformed.x += sin(uTime * 1.3 + p + position.y) * w; transformed.z += cos(uTime * 1.7 + p * 1.3 + position.x * 2.0) * w; }'); s.fragmentShader = NOFLIP(s.fragmentShader).replace('#include <alphatest_fragment>', `{ vec3 gn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); if (vMapUv.x < 0.5) diffuseColor.a *= smoothstep(0.06, 0.3, abs(dot(gn, normalize(vViewPosition)))); } // ветка ребром к глазу исчезает, а не тянется полосой\n#include <alphatest_fragment>`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n #if NUM_DIR_LIGHTS > 0\n { float th = max(0.0, dot(-normal, directionalLights[0].direction)) * 0.35 + pow(max(0.0, dot(normalize(vViewPosition), -directionalLights[0].direction)), 4.0) * 0.5; reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.15, 1.1, 0.5) * directionalLights[0].color * th * 0.3; }\n #endif`); }; nearM.customProgramCacheKey = () => 'big-leaf-near5';
  const farM = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.8 }); // порода — в целой части красного: 4·номер
  farM.color.setScalar(0.78); farM.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'float sp = floor(instanceColor.r / 4.0); vColor = vec3(instanceColor.r - sp * 4.0, instanceColor.gb); ').replace('#include <uv_vertex>', `vMapUv = vec2((uv.x + floor(instanceColor.r / 4.0)) / ${SPECIES}.0, uv.y);`);
    s.fragmentShader = NOFLIP(s.fragmentShader).replace('#include <map_fragment>', `#include <map_fragment>\n { vec2 t = vMapUv * vec2(${SW * SPECIES}.0, ${SH}.0); float l = 0.5 * log2(max(dot(dFdx(t), dFdx(t)), dot(dFdy(t), dFdy(t)))); diffuseColor.rgb /= max(0.25, diffuseColor.a); diffuseColor.a *= 1.0 + max(0.0, l) * 0.32; }`); }; farM.customProgramCacheKey = () => 'big-leaf-far2';
  return { near, far, nearM, farM, depthM, get bare() { return uBare.value > 0.5; }, season(b) { uBare.value = b ? 1 : 0; bake(); }, dispose() { flat.dispose(); depthM.dispose(); near.forEach((g) => g.dispose()); far.dispose(); tex.dispose(); rt.dispose(); nearM.dispose(); farM.dispose(); } };
}

// ---------- вывески: одна картинка на кусок ----------
const BOARD = [['#1d4f8f', '#8c2a2a', '#2f6b3c', '#30343a'], ['#2c7a3f', '#c43b2e', '#d98a1f', '#1f6f7a'], ['#6b2f1c', '#30343a', '#a3341f', '#7a5a1e'], ['#1f8a4c', '#1a7f74', '#2b8f5b'], ['#17407a', '#0f5c56', '#6d1f3a'], ['#a03a78', '#7a3f9a', '#c0567a'], ['#c2641a', '#29323c', '#8f1f1f'], ['#23262b', '#54305e', '#8c2f4a'], ['#5a3d1c', '#1f3f6b', '#3a3f46'], ['#1f5fa8', '#2a7f8f'], ['#1b3c70', '#7a1f1f'], ['#3b4754', '#27506b'], ['#1559a8', '#c22f2f', '#20242a'], ['#8a5a1f', '#3a5f2f', '#a5431f'], ['#6a2a5e', '#1f4f7a', '#8a3a1f']];
export function signMesh(list, stops) { // list: [x, y низ, z, nx, nz, ширина, вид, имя]
  const W = 1024, RH = 48, put = []; let x = 0, r = 0; const all = [...stops, ...list];
  for (const s of all) { const h = s[6] === 99 ? 0.42 : s[5] > 7 ? 1 : 0.74, w = Math.min(W, Math.round((s[5] / h) * RH)); if (x + w > W) { x = 0; r++; } if ((r + 1) * RH > 2496) break; put.push([s, h, x, r * RH, w]); x += w; }
  if (!put.length) return null; const H = (r + 1) * RH, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), P = [], N = [], T = [], I = []; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [s, h, px, py, w] of put) {
    const [sx, sy, sz, nx, nz, sw, cat, name] = s, stop = cat === 99, q = hash(Math.round(sx * 7), Math.round(sz * 7)), pal = (cat === 98 ? ['#1d2125', '#2a2622', '#20303a'] : BOARD[cat] || BOARD[0]), bg = stop ? '#1b56a0' : pal[Math.floor(q * pal.length)], light = !stop && q > 0.82; g.fillStyle = light ? '#eceae4' : bg; g.fillRect(px, py, w, RH); g.fillStyle = light ? bg : 'rgba(255,255,255,.16)'; g.fillRect(px + 1, py + RH - 6, w - 2, 3);
    let tx = px + w / 2, tw = w - 16; if (cat === 3) { g.fillStyle = light ? bg : '#fff'; g.fillRect(px + 12, py + 19, 24, 9); g.fillRect(px + 19.5, py + 12, 9, 24); tx += 18; tw -= 36; }
    const t = name.length < 16 && !stop ? name.toUpperCase() : name; let f = 30; g.font = `700 ${f}px "Segoe UI",Roboto,Arial,sans-serif`; const m = g.measureText(t).width; if (m > tw) f = Math.max(13, Math.floor((f * tw) / m)); g.font = `700 ${f}px "Segoe UI",Roboto,Arial,sans-serif`; g.fillStyle = light ? bg : '#fff'; g.fillText(t, tx, py + RH / 2 - 1, tw);
    const ax = -nz, az = nx, o = stop ? 0.05 : 0.17, u0 = (px + 0.5) / W, u1 = (px + w - 0.5) / W, v1 = 1 - (py + 0.5) / H, v0 = 1 - (py + RH - 0.5) / H, e = [u0 + 1 / W, v1 - 1 / H], X = (t, d) => [sx + ax * t + nx * d, sz + az * t + nz * d], hw = sw / 2;
    const face = (a, b, y0, y1, n, uv) => { const k = P.length / 3; P.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]); for (let i = 0; i < 4; i++) N.push(...n); T.push(...uv); I.push(k, k + 2, k + 1, k, k + 3, k + 2); }; const E = [...e, ...e, ...e, ...e];
    // если смотреть на стену снаружи, «вправо» — это −ax, −az
    face(X(hw, o), X(-hw, o), sy, sy + h, [nx, 0, nz], [u0, v0, u1, v0, u1, v1, u0, v1]); if (stop) { face(X(-hw, -o), X(hw, -o), sy, sy + h, [-nx, 0, -nz], [u0, v0, u1, v0, u1, v1, u0, v1]); continue; }
    face(X(hw, 0), X(hw, o), sy, sy + h, [ax, 0, az], E); face(X(-hw, o), X(-hw, 0), sy, sy + h, [-ax, 0, -az], E);
    const k = P.length / 3, A = X(hw, 0), B = X(hw, o), C = X(-hw, o), D = X(-hw, 0); for (const [y, n] of [[sy + h, 1], [sy, -1]]) { const k = P.length / 3; P.push(A[0], y, A[1], B[0], y, B[1], C[0], y, C[1], D[0], y, D[1]); for (let i = 0; i < 4; i++) N.push(0, n, 0); T.push(...E); if (n > 0) I.push(k, k + 1, k + 2, k, k + 2, k + 3); else I.push(k, k + 2, k + 1, k, k + 3, k + 2); }
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); geo.setIndex(I); geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.45, side: THREE.DoubleSide })); m.userData.count = put.length; m.userData.free = () => { geo.dispose(); map.dispose(); m.material.dispose(); }; return m;
}

// ---------- остановка, скамейка, урна ----------
export function propGeos() {
  const B = (w, h, d, x, y, z, col) => { const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), c = new THREE.Color(col), a = new Float32Array(72); for (let i = 0; i < 24; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const G = '#59636b', W = '#8a5f3a', stop = [B(4.6, 0.1, 1.7, 0, 2.55, 0.15, '#2f5f8f'), B(4.6, 0.2, 0.05, 0, 2.5, 1, '#234a72'), B(4.4, 0.1, 1.5, 0, 0.05, 0.1, '#8d8a84')]; // лицом к +z
  for (const x of [-2.15, 0, 2.15]) stop.push(B(0.09, 2.5, 0.09, x, 1.25, -0.6, G)); for (const x of [-2.15, 2.15]) stop.push(B(0.07, 2.5, 0.07, x, 1.25, 0.75, G)); stop.push(B(3.2, 0.06, 0.42, 0, 0.5, -0.3, W), B(0.08, 0.45, 0.35, -1.3, 0.25, -0.3, G), B(0.08, 0.45, 0.35, 1.3, 0.25, -0.3, G), B(0.42, 0.62, 0.42, 2.75, 0.31, 0.2, '#3f6b4a'));
  const pane = (w, h, x, y, z, ry) => { const g = new THREE.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z); return g; }, glass = mergeGeometries([pane(4.2, 1.9, 0, 1.45, -0.6, 0), pane(1.2, 1.9, -2.15, 1.45, 0.05, Math.PI / 2)]);
  const bench = [B(1.7, 0.05, 0.42, 0, 0.46, 0, W), B(1.7, 0.34, 0.05, 0, 0.78, -0.22, W), B(0.07, 0.95, 0.07, -0.7, 0.47, -0.2, G), B(0.07, 0.95, 0.07, 0.7, 0.47, -0.2, G), B(0.07, 0.46, 0.07, -0.7, 0.23, 0.16, G), B(0.07, 0.46, 0.07, 0.7, 0.23, 0.16, G)];
  return { stop: mergeGeometries(stop), glass, bench: mergeGeometries(bench), bin: mergeGeometries([B(0.4, 0.6, 0.4, 0, 0.35, 0, '#3f6b4a'), B(0.44, 0.05, 0.44, 0, 0.67, 0, '#2b2f33')]) };
}
