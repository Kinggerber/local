// Настоящее время и настоящая погода на «Большой карте». Солнце стоит там, где оно сейчас над этим городом: высота и сторона света
// считаются по часам и месту героя в игре (не по телефону). Часы сверяются с сервером, поэтому у всех друзей в городе одно небо.
import { DAYS, sunDir } from './big-view.mjs';
import { WX, overcast, mixHex, fromReal } from './big-weather.mjs';

const RAD = Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const blend = (a, b, t) => ({ ...a, sky: lerp(a.sky, b.sky, t), haze: mixHex(a.haze, b.haze, t), fog: lerp(a.fog, b.fog, t), sun: mixHex(a.sun, b.sun, t), sunK: lerp(a.sunK, b.sunK, t), hemi: [mixHex(a.hemi[0], b.hemi[0], t), mixHex(a.hemi[1], b.hemi[1], t), lerp(a.hemi[2], b.hemi[2], t)], env: lerp(a.env, b.env, t), exp: lerp(a.exp, b.exp, t) });
// вид неба по высоте солнца (градусы) и его стороне (0 — север, 90 — восток). dark: 0 — день, 1 — ночь
export function lookAt(alt, az, moon, wx) {
  const dark = step(3, -7, alt), night = alt < -7.5; let d;
  if (night) { d = { ...DAYS.night, sunK: 0.12 + 0.42 * (moon.altitude > 4 ? Math.sin(Math.PI * moon.phase) : 0) }; const m = moon.altitude > 4 ? moon : { altitude: 48, azimuth: 200 }; d.az = Math.PI - m.azimuth * RAD; d.el = Math.max(14, Math.min(80, m.altitude)) * RAD; d.moon = moon.altitude > 4; }
  else {
    const E = DAYS.eve, D = DAYS.day; d = alt > 12 ? blend(D, E, 1 - step(12, 26, alt)) : blend(E, D, step(9, 30, alt)); // низкое солнце — тёплый свет
    const lo = step(-8, 5, alt); d.sky *= lerp(0.07, 1, lo); d.sunK *= step(-0.8, 7, alt); d.hemi[2] *= lerp(0.75, 1, lo); d.env *= lerp(0.3, 1, lo); d.haze = mixHex('#171a2b', d.haze, step(-9, 4, alt)); d.exp = lerp(1.12, d.exp, lo); d.top = alt < 4 ? mixHex('#141d38', '#33507f', step(-8, 1, alt)) : null;
    d.az = Math.PI - az * RAD; d.el = Math.max(alt, 5) * RAD; d.low = alt < 0;
  }
  d.dark = dark; d.k = night ? 'night' : alt < 9 ? 'eve' : 'day'; return WX[wx]?.haze ? { ...overcast(d, wx, d.k, night ? 1 : lerp(0.22, 1, step(-5, 14, alt))), dark, k: d.k } : d;
}

// w: { place(): [lat, lon] героя, apply(look), weather(kind), say, t, running() }
export function createNow(w) {
  const Sky = () => globalThis.Sky; let on = false, hold = false, given = '', shift = 0, last = '', tick = 0, askAt = -1e9, askPos = null, asking = 0, now = null, days = [], force = 0;
  const time = () => (force || Date.now() + shift), local = (t = time()) => new Date(t + 5 * 3600e3); // Узбекистан живёт по UTC+5 круглый год
  function sun() { const [lat, lon] = w.place(), d = new Date(time()); return { lat, lon, s: Sky().sunPosition(d, lat, lon), m: Sky().moonPosition(d, lat, lon) }; }
  function draw(must) { if (!on || hold || !Sky()) return; const { s, m } = sun(), key = [w.kind(), Math.round(s.altitude * (Math.abs(s.altitude) < 14 ? 1.4 : 0.5)), Math.round(s.azimuth / 4), s.altitude < -6 ? Math.round(m.altitude / 4) : 0].join(); if (!must && key === last) return; last = key; w.apply(lookAt(s.altitude, s.azimuth, m, w.kind())); }
  // в горах холоднее: 6,5° на километр выше точки прогноза; ниже нуля вместо дождя идёт снег
  function here(q) { const y = w.height?.(), up = Number.isFinite(q?.elev) && Number.isFinite(y) ? y - q.elev : 0; if (!q || Math.abs(up) < 150) return q; const temp = q.temp - up * 0.0065, wet = q.kind === 'rain' || q.kind === 'drizzle';
    return wet && temp < 0.5 ? { ...q, temp, kind: 'snow', text: 'Снег', icon: '🌨️' } : q.kind === 'snow' && temp > 3 ? { ...q, temp, kind: 'rain', text: 'Дождь', icon: '🌧️' } : { ...q, temp }; }
  const give = () => { given = here(now).kind; w.weather(fromReal(given)); };
  async function weather(loud) { // раз в 10 минут и после переезда дальше 25 км
    const id = ++asking, [lat, lon] = w.place(); askAt = Date.now(); askPos = [lat, lon]; const r = await fetch(`/api/weather?lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`).catch(() => null); if (!w.running() || id !== asking) return null;
    const at = Date.parse(r?.headers.get('date') || ''); if (at) { const s = at + 500 - Date.now(); shift = Math.abs(s) > 60000 ? s : 0; } if (!r?.ok) { now = null; if (loud) w.say(w.t('Погода сейчас недоступна')); w.changed(); return null; }
    const j = await r.json().catch(() => ({})), q = j.now; if (!q || !w.running() || id !== asking) return null; now = q; days = Array.isArray(j.days) ? j.days : []; if (on && !hold) { give(); draw(true); } if (loud) w.say(line(here(q))); w.changed(); return here(q);
  }
  const line = (q) => `${q.icon} ${w.t(q.text)}, ${q.temp > 0 ? '+' : ''}${Math.round(q.temp)}°`;
  const api = {
    get on() { return on; }, get winter() { if (!on) return false; const d = local(), m = d.getUTCMonth(); return m === 11 || m < 2 || (m === 2 && d.getUTCDate() < 12); }, // зимой листвы нет
    get forecast() { return on && now ? { now: here(now), days } : null; }, get weatherNow() { return on ? here(now) : null; }, time, local, sun, refresh: weather, draw,
    start(loud) { on = true; hold = false; last = ''; draw(true); return weather(loud); }, stop() { on = false; asking++; w.changed(); },
    hold(v) { hold = v; last = ''; if (!v && on) { if (now) give(); draw(true); } }, // сюжет временно ставит своё время
    force(t) { force = t || 0; last = ''; draw(true); }, // для проверок и снимков
    date: () => local(), clock() { const d = local(); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; }, short() { const q = on && here(now); return q ? `${q.icon} ${Math.round(q.temp) > 0 ? '+' : ''}${Math.round(q.temp)}°` : ''; },
    tick(dt) { if (!on || (tick -= dt) > 0) return; tick = 2; if (now && !hold && here(now).kind !== given) { give(); draw(true); } draw(); const [lat, lon] = w.place(); if (Date.now() - askAt > 600e3 || !askPos || Math.hypot((lat - askPos[0]) * 111, (lon - askPos[1]) * 84) > 25) weather(); },
    // сколько людей и машин на улицах в этот час: 0..1
    life() { if (!on) return null; const d = local(), h = d.getUTCHours() + d.getUTCMinutes() / 60, L = [[0, 0.16], [2, 0.07], [5, 0.08], [6.5, 0.35], [8, 0.95], [10, 0.75], [15, 0.75], [17.5, 1], [20, 1], [22, 0.6], [24, 0.16]]; let i = 0; while (h > L[i + 1][0]) i++; const k = lerp(L[i][1], L[i + 1][1], (h - L[i][0]) / (L[i + 1][0] - L[i][0])); return { people: k * ({ rain: 0.4, snow: 0.55 }[w.kind()] || 1), cars: Math.min(1, 0.12 + k) }; },
  }; return api;
}
export { sunDir };
