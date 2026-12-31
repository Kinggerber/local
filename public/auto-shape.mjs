// Форма салона (вид из-за руля в «Большой карте»): профили кабины и капота по размерам машины. Сами машины — в autos.mjs.
// top/bot — верх и низ кузова по длине; cab: [зад у пояса, перед у пояса, зад крыши, перед крыши], H — высота
const SPECS = {
  lochin: { name: 'Lochin', body: 'седан', L: 4.78, W: 1.85, H: 1.45, base: 2.82, R: 0.348, bot: 0.2, top: [[-2.39, 0.93], [-2.2, 1.02], [-1.6, 1.045], [-0.6, 1.0], [0.6, 0.965], [1.2, 0.95], [1.9, 0.9], [2.39, 0.81]],
    cab: [-1.98, 1.28, -0.98, 0.32], roofDrop: 0.05, notch: 1, lamp: 'slim', tail: 'wide', grille: 'bars', rim: 0, vmax: 52, acc: 1 },
  chaqqon: { name: 'Chaqqon', body: 'хэтчбек', L: 4.06, W: 1.76, H: 1.5, base: 2.57, R: 0.325, bot: 0.2, top: [[-2.03, 0.98], [-1.7, 1.04], [-0.6, 1.0], [0.6, 0.97], [1.05, 0.95], [1.65, 0.89], [2.03, 0.81]],
    cab: [-1.99, 1.16, -1.55, 0.28], roofDrop: 0.06, lamp: 'drop', tail: 'tall', grille: 'smile', rim: 1, vmax: 46, acc: 0.95 },
  burgut: { name: 'Burgut', body: 'внедорожник', L: 4.76, W: 1.93, H: 1.74, base: 2.82, R: 0.385, bot: 0.29, top: [[-2.38, 1.08], [-2.1, 1.15], [-0.6, 1.14], [0.7, 1.12], [1.2, 1.1], [1.9, 1.07], [2.38, 1.0]],
    cab: [-2.31, 1.26, -1.92, 0.42], roofDrop: 0.06, clad: 1, rails: 1, lamp: 'split', tail: 'bar', grille: 'mesh', rim: 2, vmax: 50, acc: 0.95 },
  karvon: { name: 'Karvon', body: 'минивэн', L: 5.02, W: 1.93, H: 1.82, base: 3.06, R: 0.355, bot: 0.22, top: [[-2.51, 1.03], [-2.3, 1.09], [-0.6, 1.07], [0.9, 1.04], [1.6, 1.01], [2.1, 0.96], [2.51, 0.87]],
    cab: [-2.46, 1.72, -2.22, 0.62], roofDrop: 0.05, rails: 1, slide: 1, lamp: 'slim', tail: 'tall', grille: 'bars', rim: 1, vmax: 45, acc: 0.8 },
  arava: { name: 'Arava', body: 'микровэн', L: 3.52, W: 1.4, H: 1.8, base: 2.02, R: 0.265, bot: 0.3, top: [[-1.75, 0.96], [-1.2, 1.0], [0.4, 1.0], [1.3, 0.98], [1.6, 0.94], [1.76, 0.86]],
    cab: [-1.72, 1.56, -1.62, 0.82], roofDrop: 0.04, slide: 1, lamp: 'drop', tail: 'tall', grille: 'bars', rim: 0, vmax: 32, acc: 0.6 },
  shunqor: { name: 'Shunqor', body: 'купе', L: 4.62, W: 1.91, H: 1.31, base: 2.73, R: 0.358, bot: 0.15, top: [[-2.31, 0.9], [-2.15, 0.96], [-1.5, 0.95], [-0.5, 0.88], [0.5, 0.85], [1.0, 0.84], [1.7, 0.79], [2.31, 0.67]],
    cab: [-1.95, 1.0, -0.62, 0.05], roofDrop: 0.05, two: 1, notch: 1, lamp: 'blade', tail: 'bar', grille: 'wide', rim: 3, vmax: 68, acc: 1.45 },
  qoplon: { name: 'Qoplon', body: 'пикап', L: 5.3, W: 1.95, H: 1.83, base: 3.24, R: 0.395, bot: 0.34, top: [[-2.65, 1.13], [-2.3, 1.15], [-0.8, 1.15], [0.8, 1.15], [1.5, 1.13], [2.2, 1.08], [2.65, 0.98]],
    cab: [-0.98, 1.4, -0.72, 0.62], roofDrop: 0.03, clad: 1, bed: 1, lamp: 'split', tail: 'tall', grille: 'mesh', rim: 2, vmax: 45, acc: 0.85 },
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, bell = (x, s) => Math.exp(-(x * x) / (s * s));
function curve(p) { // плавная линия через точки (эрмит без выбросов)
  const n = p.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (x) => { if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (x > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h * m[i + 1]; };
}
const SEC = curve([[0, 0.9], [0.1, 0.95], [0.3, 0.975], [0.55, 0.985], [0.74, 1], [0.8, 0.992], [0.92, 0.955], [1, 0.9]]);
const NOSE = curve([[0, 0.13], [0.15, 0.03], [0.35, 0], [0.6, 0.012], [0.85, 0.04], [1, 0.1]]), STERN = curve([[0, 0.14], [0.18, 0.02], [0.4, 0], [0.62, 0.035], [0.9, 0.05], [1, 0.09]]);

function shape(S) { // функции поверхности: a — поперёк, b — вверх, c — вдоль, все −1…1
  const top = curve(S.top), h = S.L / 2, [z0, z1, r0, r1] = S.cab, zm = (r0 + r1) / 2, rh = (r1 - r0) / 2 + 0.25, wz = S.base / 2;
  const roof = (z) => S.H - S.roofDrop * Math.min(3, ((z - zm) / rh) ** 2);
  const body = (a, b, c) => {
    const v = (b + 1) / 2, ac = Math.abs(c), w = clamp((ac - 0.55) / 0.45, 0, 1) ** 2, aa = Math.abs(a), pull = c > 0 ? NOSE(v) + 0.17 * aa ** 4 : STERN(v) + 0.13 * aa ** 3.5;
    const z = Math.sign(c) * (h * ac - w * pull), flare = bell(z - wz, 0.42) + bell(z + wz, 0.46), door = bell(z, 0.95) * bell(v - 0.34, 0.2);
    const hw = (S.W / 2) * SEC(v) * (1 - 0.05 * clamp((Math.abs(z) - h * 0.55) / (h * 0.45), 0, 1) ** 2) - 0.022 + 0.022 * flare * bell(v - 0.55, 0.45) - 0.016 * door;
    const hood = z > z1 ? 1 : 0.4, crown = (0.028 * (1 - a * a) - 0.012 * hood * bell(aa - 0.62, 0.12)) * clamp((h - Math.abs(z)) / 0.35, 0, 1);
    return [a * hw, mix(S.bot + (ac > 0.9 ? (ac - 0.9) * 0.5 : 0), top(z) + crown, v), z];
  };
  const cabin = (a, b, c) => {
    const v = (b + 1) / 2, bow = Math.sin(Math.PI * v) * 0.045, zf = mix(z1, r1, v) + bow, zr = mix(z0, r0, v) - bow * (S.notch ? 1.3 : 0.6), t = (c + 1) / 2, e = Math.abs(c) ** 4;
    const z = mix(zr, zf, t) - Math.sign(c) * e * (c > 0 ? 0.13 : 0.08) * a * a;
    const u = clamp((z - (z0 + z1) / 2) / ((z1 - z0) / 2), -1, 1), plan = 1 - (S.notch ? 0.1 : 0.055) * (u < 0 ? Math.abs(u) ** 3 : Math.abs(u) ** 4 * 0.7);
    const hw = mix((S.W / 2) * 0.9 - 0.03, (S.W / 2) * (S.H > 1.6 ? 0.77 : 0.7), v ** 1.25) * plan;
    return [a * hw, mix(top(z) - 0.09, roof(z) + 0.022 * (1 - a * a), v), z];
  };
  return { top, roof, body, cabin, wz, h, z0, z1, r0, r1 };
}
// новые машины берут салон ближайшей по размеру
const LIKE = { uchqun: 'chaqqon', moychechak: 'chaqqon', nafis: 'lochin', bobo: 'chaqqon', yulduz: 'lochin', tulpor: 'burgut', yukcha: 'arava', turna: 'lochin', laylak: 'lochin', chumchuq: 'chaqqon', qarchigay: 'shunqor', yolbars: 'burgut' };
export const cabinShape = (id) => { const S = SPECS[id] || SPECS[LIKE[id]] || SPECS.lochin; return { S, F: shape(S) }; };
