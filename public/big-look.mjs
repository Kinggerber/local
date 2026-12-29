// Большая карта вблизи: стены домов, заборы, деревья, вывески, остановки. Всё рисуется на месте, без чужих картинок.
import * as THREE from './vendor/three/three.module.min.js';
import { mergeGeometries } from './vendor/three/BufferGeometryUtils.js';
import { hash } from './big-geo.mjs';
import { photo } from './big-view.mjs';

// ---------- стены: u — вдоль, y — от земли, L — длина, код — вид, зерно, высота, материал (см. code в big-geo.mjs) ----------
const HEAD = `uniform float uNight; uniform sampler2D uNoise, uConc, uBrick; varying vec4 vX; flat varying float vCode;
float h1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float bx(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return step(max(d.x, d.y), 0.0); }
float ln(float x, float w, float fw) { return (1.0 - smoothstep(w, w + fw, abs(x))) * min(1.0, 2.0 * w / fw + 0.15); }
`;
const WALL = `
  vec2 phN = vec2(0.0); vec3 phC = texture2D(uConc, vec2(vX.x, -vX.y) / 2.9).rgb, phB = texture2D(uBrick, vec2(vX.x, -vX.y) / 1.55).rgb;
  float mat = floor(vCode / 2097152.0), rest = vCode - mat * 2097152.0, hh = floor(rest / 2048.0), r2 = rest - hh * 2048.0, seed = floor(r2 / 16.0), kind = r2 - seed * 16.0, win = 0.0, lit = 0.0, gl = 0.0, HT = hh * 0.5; float litTone = 0.0;
  float u = vX.x, y = vX.y, L = vX.z, fw = max(fwidth(u), fwidth(y)) + 0.0005, nr = 1.0 - smoothstep(0.03, 0.12, fw), md = 1.0 - smoothstep(0.15, 0.6, fw), far = smoothstep(0.5, 1.8, fw);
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
  } else if (kind > 11.5 && kind < 12.5) { // скатная крыша: волна шифера и ряды листов
    float w = mix(0.5, 0.5 + 0.5 * sin(u * 34.0), 1.0 - smoothstep(0.02, 0.09, fw)); diffuseColor.rgb *= 0.86 + 0.2 * w; diffuseColor.rgb *= 1.0 - 0.18 * md * ln(fract(u / 1.1) * 1.1 - 0.05, 0.02, fw) ; diffuseColor.rgb *= 0.82 + 0.36 * texture2D(uNoise, vec2(u, y) * 0.013 + seed).r;
  } else if (kind > 12.5 && kind < 13.5) { // лоджии: у каждого этажа своя — открытая или застеклённая, обшита кто чем
    float fh = 3.1, f = floor(y / fh), Y = y - f * fh, id = h1(vec2(seed * 3.1 + floor(L * 40.0), f)), id2 = h1(vec2(f, seed + 7.0)), side = step(L, 1.2);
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
    else { float x = abs(u - L * 0.5), post = step(L * 0.5 - 0.2, x), leaf = 1.0 - post, rib = mix(0.92, 0.8 + 0.2 * step(0.2, fract(u * 6.0)), nr), orn = step(abs(length(vec2(x - L * 0.21, y - 1.25)) - 0.34), 0.03) + step(abs(abs(x - L * 0.21) + abs(y - 1.25) - 0.5), 0.03); vec3 c = diffuseColor.rgb * rib * (1.0 - 0.6 * ln(x, 0.02, fw)); c = mix(c, vec3(0.62, 0.56, 0.4), clamp(orn, 0.0, 1.0) * 0.8 * nr); c = mix(c, c * 1.35, step(2.2, y) * 0.6); c = mix(c, vec3(0.5, 0.42, 0.32), post); diffuseColor.rgb = c; }
  } else if (kind < 7.5 && y > 0.0) { // обычные дома
    float apt = step(0.5, kind) * step(kind, 1.5), com = step(1.5, kind) * step(kind, 2.5), pub = step(2.5, kind) * step(kind, 3.5), ind = step(3.5, kind) * step(kind, 4.5), wor = step(4.5, kind) * step(kind, 5.5), glass = step(6.5, kind), low = step(kind, 0.5), top = HT - y;
    float bw = glass > 0.5 ? 1.5 : apt > 0.5 ? 3.0 : pub > 0.5 ? 3.3 : com > 0.5 ? 3.0 : ind > 0.5 ? 6.0 : wor > 0.5 ? 4.0 : 3.4, fh = glass > 0.5 ? 3.5 : pub > 0.5 ? 3.5 : 3.1; if (low > 0.5 && HT < 5.5) fh = max(HT, 2.6);
    float n = max(1.0, floor(L / bw)), cw = L / n, i = floor(u / cw), f = floor(y / fh), X = (fract(u / cw) - 0.5) * cw, Y = y - f * fh, id = h1(vec2(i + seed * 3.1, f + seed)), id2 = h1(vec2(f * 1.7 + seed, i + 5.0)), st = h1(vec2(seed, 4.0));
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
      if (brick > 0.5) {}
      else if (apt > 0.5) { float s = max(ln(Y, 0.02, fw), max(ln(X - cw * 0.5, 0.02, fw), ln(X + cw * 0.5, 0.02, fw))); diffuseColor.rgb *= 1.0 - 0.4 * s; if (st < 0.4) diffuseColor.rgb = mix(diffuseColor.rgb, base * vec3(0.72, 0.8, 0.86), 0.7 * step(mod(i + floor(seed / 7.0), 4.0), 0.5)); }
      if (pub > 0.5 || (com > 0.5 && st > 0.5)) { float pil = smoothstep(cw * 0.5 - 0.34, cw * 0.5 - 0.28, abs(X)); diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), base * 1.12), pil * 0.8 * md); diffuseColor.rgb *= 1.0 - 0.22 * md * ln(abs(X) - cw * 0.5 + 0.34, 0.03, fw); }
      if (ind > 0.5) diffuseColor.rgb *= mix(0.95, 0.88 + 0.12 * step(0.3, fract(u * 3.2)), nr);
      if (low > 0.5 && st > 0.72) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.47, 0.3, 0.2) * mix(1.0, 0.84 + 0.16 * step(0.16, fract(y * 11.0)), nr), step(y, HT * 0.36) * 0.85);
      // окно
      float ww = apt > 0.5 ? (id2 > 0.6 ? 0.62 : 0.88) : com > 0.5 ? cw * 0.5 - 0.22 : pub > 0.5 ? cw * 0.5 - 0.62 : ind > 0.5 ? cw * 0.5 - 0.7 : wor > 0.5 ? 0.75 : 0.72, s0 = ind > 0.5 ? max(1.6, fh - 1.4) : com > 0.5 ? 0.75 : pub > 0.5 ? 0.85 : 0.92, s1 = ind > 0.5 ? fh - 0.45 : wor > 0.5 ? 2.75 : com > 0.5 ? 2.65 : pub > 0.5 ? 2.85 : 2.38; s1 = min(s1, fh - 0.35);
      if (apt > 0.5) ww = h1(vec2(i, seed)) > 0.6 ? 0.62 : 0.88;
      float has = step(2.2, L) * (1.0 - room * step(0.5, f)); if (apt > 0.5 && L < 14.6 && mod(seed, 2.0) < 0.5) has *= step(abs(i - floor(n * 0.5)), 0.1) * step(0.4, st); if (low > 0.5 && HT < 5.5) has *= step(0.34, h1(vec2(i, seed + 2.0))); if (ind > 0.5) has *= step(0.3, st); if (ww + 0.12 > cw * 0.5) ww = cw * 0.5 - 0.12;
      float ed = 0.0; if (wor > 0.5) { float k = clamp((Y - s1 + 0.8) / 0.8, 0.0, 1.0); ed = ww * (1.0 - sqrt(max(0.0, 1.0 - k * k))); }
      float dx = abs(X) - ww + ed, ins = step(dx, 0.0) * step(s0, Y) * step(Y, s1) * has, ring = step(dx, 0.13) * step(s0 - 0.05, Y) * step(Y, s1 + 0.13) * has * (1.0 - ins);
      float dark = apt > 0.5 ? step(0.72, id2) : low; vec3 fr = dark > 0.5 && st > 0.5 ? vec3(0.3, 0.19, 0.11) : vec3(0.76, 0.76, 0.74);
      float np = ww > 1.1 ? 3.0 : ww > 0.7 ? 3.0 : 2.0; if (com > 0.5 && ww > 1.1) np = 4.0; float px = fract((X + ww) / (2.0 * ww) * np) * 2.0 * ww / np, m = max(max(ln(px, 0.04, fw), ln(px - 2.0 * ww / np, 0.04, fw)), max(ln(Y - s0, 0.06, fw), ln(Y - s1, 0.06, fw))); if (id > 0.45 || pub > 0.5) m = max(m, ln(Y - s1 + 0.5, 0.03, fw));
      vec3 pane = mix(vec3(0.07, 0.09, 0.11), vec3(0.25, 0.3, 0.34), id * 0.7 + 0.3 * h1(vec2(floor((X + ww) / (2.0 * ww) * np), id))); float cur = step(0.42, id2) * step(0.45 + 0.3 * id, abs(X) / ww); pane = mix(pane, mix(vec3(0.5, 0.46, 0.38), vec3(0.42, 0.3, 0.26), id), cur * 0.55 * md); pane *= 1.0 - 0.55 * smoothstep(s1 - 0.32, s1 - 0.04, Y) - 0.25 * smoothstep(-ww + 0.16, -ww, X);
      diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), base * (low > 0.5 || pub > 0.5 ? 1.16 : 0.9)), ring * md * 0.8);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(pane, fr, clamp(m, 0.0, 1.0) * (1.0 - far)), ins * (1.0 - far)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(0.16, 0.19, 0.21), 0.3 * has), far);
      float sill = step(abs(X), ww + 0.12) * has; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6), sill * step(s0 - 0.1, Y) * step(Y, s0) * md * 0.8); diffuseColor.rgb *= 1.0 - 0.35 * md * sill * step(s0 - 0.24, Y) * step(Y, s0 - 0.1);
      if ((apt > 0.5 || pub > 0.5 || com > 0.5) && f > 0.5) { float ac = has * step(0.62, h1(vec2(id2, i))) * nr; vec2 q = vec2(X - 0.25, Y - s0 + 0.52); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.66, 0.63), ac * bx(q, vec2(0.0), vec2(0.4, 0.27))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22), ac * step(abs(length(q - vec2(0.1, 0.0)) - 0.15), 0.05)); diffuseColor.rgb *= 1.0 - 0.45 * ac * bx(q, vec2(0.05, -0.33), vec2(0.4, 0.05)); }
      if (apt > 0.5 && L < 14.6 && L > 7.0 && st > 0.55 && mod(seed, 3.0) < 1.5 && has < 0.5) { // мозаичное панно на торце
        float a = u - L * 0.5, w = L * 0.3; vec2 g = fract(vec2(a, y) / 1.6) - 0.5; float r = length(g), an = atan(g.y, g.x), star = step(r, 0.32 + 0.12 * cos(an * 8.0)); vec3 c = mix(vec3(0.12, 0.34, 0.46), vec3(0.72, 0.62, 0.42), star); c = mix(c, vec3(0.55, 0.2, 0.12), step(r, 0.14)); c = mix(c, vec3(0.3, 0.4, 0.42), 1.0 - md); diffuseColor.rgb = mix(diffuseColor.rgb, c * (0.75 + 0.5 * dirt), step(abs(a), w) * step(fh * 0.9, y) * step(1.2, top) * 0.9); }
      phN *= 1.0 - max(ins, ring); win = ins * (1.0 - m); win = mix(win, 0.2 * has, far); lit = step(0.6, h1(vec2(id, seed))) * uNight * (ind > 0.5 ? 0.3 : 1.0); litTone = id2;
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
    s.vertexShader = 'attribute vec4 aX; varying vec4 vX; flat varying float vCode;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vX = aX; vCode = floor(aX.w + 0.5);');
    s.fragmentShader = HEAD + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + WALL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + UVN)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, gl > 0.5 ? 0.08 : 0.18, clamp(win, 0.0, 1.0));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, gl > 0.5 ? 0.45 : 0.12, clamp(win, 0.0, 1.0));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += (litTone > 0.7 ? vec3(0.8, 0.88, 1.0) : litTone > 0.35 ? vec3(1.0, 0.72, 0.4) : vec3(1.0, 0.6, 0.28)) * (0.3 + diffuseColor.rgb * 1.6) * lit * clamp(win, 0.0, 1.0) * (gl > 0.5 ? 0.5 : 0.65 + 0.8 * fract(litTone * 7.0));');
  };
  m.customProgramCacheKey = () => 'big-walls3'; return m;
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
export function sideMat(m, noise) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uConc = photo('concrete'); s.uniforms.uPav = photo('pavers'); s.uniforms.uNoise = { value: noise }; s.vertexShader = 'attribute vec4 aX; varying vec4 vX;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vX = aX;');
    s.fragmentShader = 'uniform sampler2D uNoise, uPav, uConc; varying vec4 vX;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + UVN).replace('#include <color_fragment>', `#include <color_fragment>
      vec2 phN = vec2(0.0);
      { vec2 p = vX.xy; float fw = max(fwidth(p.x), fwidth(p.y)), nr = 1.0 - smoothstep(0.02, 0.09, fw); float k = texture2D(uNoise, p * 0.31).r * texture2D(uNoise, p * 0.023).r;
        if (vX.w > 0.5) { diffuseColor.rgb = vec3(0.4, 0.395, 0.375) * (0.6 + 0.6 * k) * (1.0 - 0.45 * step(fract(p.y), 0.03) * nr); vec3 q = texture2D(uConc, p * 0.4).rgb; diffuseColor.rgb *= q.r * 2.0; phN = q.gb * 2.0 - 1.0; }
        else { vec3 q = texture2D(uPav, vec2(p.x, -p.y) * 0.52).rgb; vec3 a = mix(vec3(0.27, 0.255, 0.235), vec3(0.30, 0.205, 0.165), step(0.8, fract(p.y / 9.0))); diffuseColor.rgb = a * (0.62 + 0.55 * k) * q.r * 2.0; phN = (q.gb * 2.0 - 1.0) * nr; } }`);
  };
  m.customProgramCacheKey = () => 'big-side3'; return m;
}

// ---------- деревья: крона из листвы, вдали — её же снимок на двух скрещённых плоскостях ----------
export const SPECIES = 5; // чинара, тут, тополь, ель, куст
const KIND = [
  { n: 120, rx: 3.0, ry: 2.8, cy: 6.2, sz: 1.6, trunk: [0.17, 0.27, 5.2], bark: ['#8d8672', '#b3ab93'], lo: '#33521f', hi: '#86a64a' },
  { n: 100, rx: 2.15, ry: 1.8, cy: 4.4, sz: 1.2, trunk: [0.13, 0.2, 3.6], bark: ['#4e3f31', '#6b5946'], lo: '#2c4a1e', hi: '#6f9440' },
  { n: 90, rx: 0.95, ry: 4.6, cy: 6.4, sz: 1.05, trunk: [0.1, 0.2, 6], bark: ['#8a8574', '#a49e8a'], lo: '#38561f', hi: '#93ab4e' },
  { n: 62, rx: 1.75, ry: 4, cy: 4.7, sz: 1.25, trunk: [0.08, 0.17, 6], bark: ['#4a3a2d', '#5c4a3a'], lo: '#1f3a2a', hi: '#5b7f68', cone: true },
  { n: 40, rx: 2.5, ry: 1.7, cy: 1.7, sz: 1.7, trunk: [0.05, 0.1, 1.6], bark: ['#5a4a38', '#75634c'], lo: '#4a5a30', hi: '#94a263' },
];
export function pickSpecies(x, z, k) { if (k < 0.42) return 4; const s = hash(Math.floor(x / 150) + 3, Math.floor(z / 150)), r = hash(x * 1.3, z * 0.7), q = r > 0.8 ? hash(z, x + 1) : s; return q < 0.4 ? 0 : q < 0.74 ? 1 : q < 0.9 ? 2 : 3; }
// лист 2048×1024: четыре вида листвы 512×512 слева, две коры справа (public/photo/leaves.webp); без фото — рисованная замена
const CELL = [0, 1, 2, 3, 2], BARK = [0.505, 0.755, 0.505, 0.755, 0.755];
function leafAtlas() { const t = leafTexture(), c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#9e9e9e'; g.fillRect(512, 0, 512, 512); for (let i = 0; i < 4; i++) g.drawImage(t.image, (i % 2) * 256, (i >> 1) * 256, 256, 256); t.dispose(); const q = new THREE.CanvasTexture(c); q.flipY = false; q.colorSpace = THREE.SRGBColorSpace; q.anisotropy = 4; return q; }
function leafTexture() { // лист к листу: справа — гроздь листьев, слева внизу — сплошное пятно для ствола
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = 'rgba(110,125,80,0)'; g.clearRect(0, 0, n, n);
  for (let i = 0; i < 210; i++) { const a = hash(i, 1) * 6.283, r = Math.sqrt(hash(i, 2)) * 106 * (0.8 + 0.2 * Math.sin(a * 5)), x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, l = 9 + hash(i, 3) * 9, v = 150 + hash(i, 4) * 105; g.save(); g.translate(x, y); g.rotate(hash(i, 5) * 6.283); g.fillStyle = `rgb(${v},${v},${v * 0.92 | 0})`; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * 0.75, l, 0); g.quadraticCurveTo(0, l * 0.75, -l, 0); g.fill(); g.strokeStyle = 'rgba(70,80,50,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); g.restore(); }
  const im = g.getImageData(0, 0, n, n); for (let q = 0; q < n * n; q++) if (im.data[q * 4 + 3] < 8) im.data.set([170, 170, 155, 0], q * 4); g.putImageData(im, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, n - 12, 12, 12);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function crown(K, si) {
  const P = [], N = [], C = [], UV = [], I = [], lo = new THREE.Color(K.lo), hi = new THREE.Color(K.hi), c = new THREE.Color(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), R = (i, k) => hash(i * 7 + si * 131, k + si);
  const [r1, r0, th] = K.trunk, bl = new THREE.Color(K.bark[0]), bh = new THREE.Color(K.bark[1]);
  const cu = (CELL[si] % 2) * 0.25, cv = (CELL[si] >> 1) * 0.5;
  const tube = (ax, az, ay, bx, bz, by, ra, rb, m) => { const L = Math.max(1, Math.round((by - ay) / 1.9)); for (let l = 0; l < L; l++) { const b = P.length / 3, t0 = l / L, t1 = (l + 1) / L, mx = (t) => [ax + (bx - ax) * t, az + (bz - az) * t, ay + (by - ay) * t, ra + (rb - ra) * t]; for (let i = 0; i <= m; i++) { const a = (i / m) * 6.283, x = Math.cos(a), z = Math.sin(a); for (const [k, t] of [[0, t0], [1, t1]]) { const [px, pz, py, r0] = mx(t), r = r0 * (1 + 0.09 * Math.sin(a * 3 + py * 1.3 + si)) * (py < 0.5 ? 1 + 0.5 * (0.5 - py) : 1); P.push(px + x * r, py, pz + z * r); N.push(x, 0.1, z); c.copy(bl).lerp(bh, 0.35 + 0.3 * hash(l, si)).multiplyScalar(1.8); C.push(c.r, c.g, c.b); UV.push(BARK[si] + (i / m) * 0.24, (l + k) % 2 ? 0.02 : 0.98); } if (i) { const q = b + i * 2; I.push(q - 2, q - 1, q, q, q - 1, q + 1); } } } };
  tube(0, 0, -0.3, 0.05, 0.03, th, r0, r1, 10); if (!K.cone && th > 3) for (let i = 0; i < 4; i++) { const a = i * 1.57 + R(i, 40), y = th * (0.62 + i * 0.09), l = K.rx * 0.62; tube(0.03, 0.02, y, Math.cos(a) * l, Math.sin(a) * l, y + l * 0.95, r1 * 0.7, 0.03, 4); }
  for (let i = 0; i < K.n; i++) {
    const v = 1 - (2 * (i + 0.5)) / K.n, a = i * 2.39996 + R(i, 1) * 0.7, s = Math.sqrt(1 - v * v); let lb = 0; for (let q = 0; q < 6; q++) { const la = q * 2.4 + R(q, 60) * 1.5, lv = -0.35 + 1.2 * R(q, 61), ls = Math.sqrt(Math.max(0, 1 - lv * lv)); lb = Math.max(lb, Math.cos(a) * s * Math.cos(la) * ls + v * lv + Math.sin(a) * s * Math.sin(la) * ls); } const k = (0.6 + 0.4 * Math.sqrt(R(i, 2))) * (0.66 + 0.46 * Math.max(0, lb) ** 3); let x = Math.cos(a) * s * K.rx * k, y = K.cy + v * K.ry * k, z = Math.sin(a) * s * K.rx * k;
    if (K.cone) { const t = (i + 0.5) / K.n, rr = K.rx * (1 - t) ** 0.8 * (0.5 + 0.5 * k) + 0.05; x = Math.cos(a) * rr; z = Math.sin(a) * rr; y = 0.7 + t * (K.cy + K.ry - 1.1); }
    const out = new THREE.Vector3(x / K.rx, ((y - K.cy) / K.ry) * 0.9 + 0.15, z / K.rx).normalize(); Z.copy(out).add(new THREE.Vector3(R(i, 5) - 0.5, R(i, 6) - 0.4, R(i, 7) - 0.5).multiplyScalar(1.5)).normalize(); X.set(-Z.z, 0, Z.x).normalize(); Y.crossVectors(Z, X); const t = R(i, 8) * 6.283, ct = Math.cos(t), st = Math.sin(t), sz = K.sz * (0.75 + R(i, 9) * 0.5) * (K.cone ? 1.15 - 0.6 * (i / K.n) : 1);
    const depth = Math.min(1, Math.hypot(x / K.rx, (y - K.cy) / K.ry, z / K.rx)), h = Math.max(0, Math.min(1, (y - K.cy + K.ry) / (2 * K.ry))); c.copy(lo).lerp(hi, h * 0.65 + R(i, 10) * 0.35).multiplyScalar((0.62 + 0.42 * depth) * 2.7); const b = P.length / 3;
    for (const [q, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = (q * ct - w * st) * sz / 2, r = (q * st + w * ct) * sz / 2, px = x + X.x * p + Y.x * r, py = y + X.y * p + Y.y * r, pz = z + X.z * p + Y.z * r; P.push(px, Math.max(0.05, py), pz); const n = new THREE.Vector3(px / K.rx, (py - K.cy) / K.ry + 0.35, pz / K.rx).normalize(); N.push(n.x, n.y, n.z); C.push(c.r, c.g, c.b); UV.push(cu + ((q + 1) / 2 * 0.96 + 0.02) * 0.25, cv + ((w + 1) / 2 * 0.96 + 0.02) * 0.5); }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); return g;
}
const NOFLIP = (s) => s.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
export function createTrees(renderer, U, pic) {
  const tex = pic || leafAtlas(), near = KIND.map(crown), SW = 256, SH = 352, HM = 12.6, WM = HM * SW / SH; // кадр снимка в метрах
  const rt = new THREE.WebGLRenderTarget(SW * SPECIES, SH, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, samples: 4 }); rt.texture.anisotropy = 4;
  const flat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide, toneMapped: false, fog: false }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-WM / 2, WM / 2, HM - 0.3, -0.3, 0.1, 60); cam.position.z = 30;
  const old = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha(), au = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.setClearColor('#4c6630', 0); renderer.clear();
  near.forEach((g, i) => { const m = new THREE.Mesh(g, flat); sc.add(m); rt.viewport.set(i * SW, 0, SW, SH); rt.scissor.set(i * SW, 0, SW, SH); rt.scissorTest = true; renderer.setRenderTarget(rt); renderer.render(sc, cam); sc.remove(m); });
  rt.viewport.set(0, 0, SW * SPECIES, SH); rt.scissorTest = false; renderer.setRenderTarget(null); renderer.setClearColor(old, oa); renderer.autoClear = au; flat.dispose();
  const far = new THREE.BufferGeometry(); { const P = [], N = [], T = [], I = []; for (const a of [0.4, 0.4 + Math.PI / 2]) { const b = P.length / 3, c = Math.cos(a), s = Math.sin(a); for (const [q, w] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(c * q * WM / 2, w * HM - 0.3, s * q * WM / 2); const n = new THREE.Vector3(c * q * 0.7, 0.25 + w * 0.6, s * q * 0.7).normalize(); N.push(n.x, n.y, n.z); T.push((q + 1) / 2, w); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); } far.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); far.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); far.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); far.setIndex(I); }
  const nearM = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.8 });
  nearM.onBeforeCompile = (s) => { s.uniforms.uTime = U.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n { float w = max(0.0, position.y - 2.0) * 0.012, p = instanceMatrix[3][0] + instanceMatrix[3][2]; transformed.x += sin(uTime * 1.3 + p + position.y) * w; transformed.z += cos(uTime * 1.7 + p * 1.3 + position.x * 2.0) * w; }'); s.fragmentShader = NOFLIP(s.fragmentShader).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n #if NUM_DIR_LIGHTS > 0\n { float th = max(0.0, dot(-normal, directionalLights[0].direction)) * 0.35 + pow(max(0.0, dot(normalize(vViewPosition), -directionalLights[0].direction)), 4.0) * 0.5; reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.15, 1.1, 0.5) * directionalLights[0].color * th * 0.3; }\n #endif`); }; nearM.customProgramCacheKey = () => 'big-leaf-near2';
  const farM = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.8 }); // порода — в целой части красного: 4·номер
  farM.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'float sp = floor(instanceColor.r / 4.0); vColor = vec3(instanceColor.r - sp * 4.0, instanceColor.gb); ').replace('#include <uv_vertex>', `vMapUv = vec2((uv.x + floor(instanceColor.r / 4.0)) / ${SPECIES}.0, uv.y);`);
    s.fragmentShader = NOFLIP(s.fragmentShader).replace('#include <map_fragment>', `#include <map_fragment>\n { vec2 t = vMapUv * vec2(${SW * SPECIES}.0, ${SH}.0); float l = 0.5 * log2(max(dot(dFdx(t), dFdx(t)), dot(dFdy(t), dFdy(t)))); diffuseColor.rgb /= max(0.25, diffuseColor.a); diffuseColor.a *= 1.0 + max(0.0, l) * 0.32; }`); }; farM.customProgramCacheKey = () => 'big-leaf-far2';
  return { near, far, nearM, farM, dispose() { near.forEach((g) => g.dispose()); far.dispose(); tex.dispose(); rt.dispose(); nearM.dispose(); farM.dispose(); } };
}

// ---------- вывески: одна картинка на кусок ----------
const BOARD = [['#1d4f8f', '#8c2a2a', '#2f6b3c', '#30343a'], ['#2c7a3f', '#c43b2e', '#d98a1f', '#1f6f7a'], ['#6b2f1c', '#30343a', '#a3341f', '#7a5a1e'], ['#1f8a4c', '#1a7f74', '#2b8f5b'], ['#17407a', '#0f5c56', '#6d1f3a'], ['#a03a78', '#7a3f9a', '#c0567a'], ['#c2641a', '#29323c', '#8f1f1f'], ['#23262b', '#54305e', '#8c2f4a'], ['#5a3d1c', '#1f3f6b', '#3a3f46'], ['#1f5fa8', '#2a7f8f'], ['#1b3c70', '#7a1f1f'], ['#3b4754', '#27506b'], ['#1559a8', '#c22f2f', '#20242a'], ['#8a5a1f', '#3a5f2f', '#a5431f'], ['#6a2a5e', '#1f4f7a', '#8a3a1f']];
export function signMesh(list, stops) { // list: [x, y низ, z, nx, nz, ширина, вид, имя]
  const W = 1024, RH = 48, put = []; let x = 0, r = 0; const all = [...stops, ...list];
  for (const s of all) { const h = s[6] === 99 ? 0.42 : s[5] > 7 ? 1 : 0.74, w = Math.min(W, Math.round((s[5] / h) * RH)); if (x + w > W) { x = 0; r++; } if ((r + 1) * RH > 2496) break; put.push([s, h, x, r * RH, w]); x += w; }
  if (!put.length) return null; const H = (r + 1) * RH, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), P = [], N = [], T = [], I = []; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [s, h, px, py, w] of put) {
    const [sx, sy, sz, nx, nz, sw, cat, name] = s, stop = cat === 99, q = hash(Math.round(sx * 7), Math.round(sz * 7)), pal = BOARD[cat] || BOARD[0], bg = stop ? '#1b56a0' : pal[Math.floor(q * pal.length)], light = !stop && q > 0.82; g.fillStyle = light ? '#eceae4' : bg; g.fillRect(px, py, w, RH); g.fillStyle = light ? bg : 'rgba(255,255,255,.16)'; g.fillRect(px + 1, py + RH - 6, w - 2, 3);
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
