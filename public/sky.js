// Небо в реальном времени: положение Солнца и Луны, восход и закат, цвет неба, время намаза.
// Работает в браузере (window.Sky) и в Node (тесты). Точность — около минуты, этого хватает для оформления.
(function (root) {
  const RAD = Math.PI / 180, DEG = 180 / Math.PI;
  const days = (date) => date / 86400000 + 2440587.5 - 2451545.0; // дни от эпохи J2000

  function sunCoords(d) {
    const g = (357.529 + 0.98560028 * d) * RAD;
    const q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
    const e = (23.439 - 0.00000036 * d) * RAD;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    return { ra, dec };
  }
  function horizontal(d, lat, lon, ra, dec) {
    const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
    const H = (gmst * 15 + lon) * RAD - ra;
    const phi = lat * RAD;
    const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI; // от севера по часовой
    return { altitude: alt * DEG, azimuth: (az * DEG) % 360 };
  }
  // Солнце: высота над горизонтом (°) и азимут (°, 0 — север, 90 — восток)
  function sunPosition(date, lat, lon) {
    const d = days(date);
    const { ra, dec } = sunCoords(d);
    return { ...horizontal(d, lat, lon, ra, dec), declination: dec * DEG };
  }
  // Луна (упрощённо): положение и фаза 0..1 (0 — новолуние, 0.5 — полнолуние)
  function moonPosition(date, lat, lon) {
    const d = days(date);
    const L = (218.316 + 13.176396 * d) * RAD, M = (134.963 + 13.064993 * d) * RAD, F = (93.272 + 13.229350 * d) * RAD;
    const l = L + 6.289 * RAD * Math.sin(M), b = 5.128 * RAD * Math.sin(F), e = 23.4397 * RAD;
    const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
    const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
    const phase = ((((d - 6.09) / 29.530588853) % 1) + 1) % 1; // от новолуния 6 января 2000
    return { ...horizontal(d, lat, lon, ra, dec), phase };
  }

  // Моменты за сутки (с полуночи по местному времени устройства), когда высота Солнца пересекает angle
  function crossings(dayStart, lat, lon, angle) {
    const up = [], down = [];
    let prev = sunPosition(dayStart, lat, lon).altitude - angle;
    for (let m = 2; m <= 1440; m += 2) {
      const t = new Date(dayStart.getTime() + m * 60000);
      const cur = sunPosition(t, lat, lon).altitude - angle;
      if (prev < 0 && cur >= 0) up.push(new Date(t - 60000 * 2 * (cur / (cur - prev))));
      if (prev >= 0 && cur < 0) down.push(new Date(t - 60000 * 2 * (cur / (cur - prev))));
      prev = cur;
    }
    return { up: up[0] || null, down: down[0] || null };
  }
  const midnight = (date) => { const x = new Date(date); x.setHours(0, 0, 0, 0); return x; };

  function sunTimes(date, lat, lon) {
    const start = midnight(date);
    const rise = crossings(start, lat, lon, -0.833), civil = crossings(start, lat, lon, -6), golden = crossings(start, lat, lon, 6);
    let noon = start, best = -90;
    for (let m = 0; m <= 1440; m += 2) {
      const t = new Date(start.getTime() + m * 60000), a = sunPosition(t, lat, lon).altitude;
      if (a > best) { best = a; noon = t; }
    }
    return { sunrise: rise.up, sunset: rise.down, dawn: civil.up, dusk: civil.down, goldenMorningEnd: golden.up, goldenEveningStart: golden.down, noon, maxAltitude: best };
  }

  // Время намаза. Методы: углы Фаджра и Иша (или Иша через N минут после Магриба).
  const PRAYER_METHODS = {
    mwl: { title: 'Всемирная исламская лига', fajr: 18, isha: 17 },
    isna: { title: 'ISNA (Северная Америка)', fajr: 15, isha: 15 },
    egypt: { title: 'Египетское управление', fajr: 19.5, isha: 17.5 },
    makkah: { title: 'Умм аль-Кура (Мекка)', fajr: 18.5, ishaMinutes: 90 },
    muftiate: { title: 'Муфтияты СНГ (15°)', fajr: 15, isha: 15 },
  };
  function prayerTimes(date, lat, lon, { method = 'mwl', asr = 'hanafi' } = {}) {
    const M = PRAYER_METHODS[method] || PRAYER_METHODS.mwl;
    const start = midnight(date);
    const st = sunTimes(date, lat, lon);
    const fajr = crossings(start, lat, lon, -M.fajr).up;
    const isha = M.ishaMinutes ? (st.sunset && new Date(st.sunset.getTime() + M.ishaMinutes * 60000)) : crossings(start, lat, lon, -M.isha).down;
    // Аср: тень предмета = длина предмета × (1 или 2) + тень в полдень
    const dec = sunPosition(st.noon, lat, lon).declination;
    const factor = asr === 'hanafi' ? 2 : 1;
    const asrAlt = Math.atan(1 / (factor + Math.tan(Math.abs(lat - dec) * RAD))) * DEG;
    let asrTime = null;
    for (let m = 2; m <= 720; m += 1) {
      const t = new Date(st.noon.getTime() + m * 60000);
      if (sunPosition(t, lat, lon).altitude <= asrAlt) { asrTime = t; break; }
    }
    const dhuhr = new Date(st.noon.getTime() + 2 * 60000);
    return { fajr, sunrise: st.sunrise, dhuhr, asr: asrTime, maghrib: st.sunset, isha };
  }
  const PRAYER_NAMES = { fajr: 'Фаджр', dhuhr: 'Зухр', asr: 'Аср', maghrib: 'Магриб', isha: 'Иша' };

  // Цвет неба по высоте Солнца: опорные точки [высота, верх, середина, горизонт]
  const STOPS = [
    [-90, '#01030b', '#030817', '#070d22'],
    [-18, '#020617', '#0a1230', '#111c44'],
    [-12, '#0b1638', '#1a2a63', '#2b3a7a'],
    [-6, '#1b2b68', '#5b4b8a', '#c26a77'],
    [-2, '#28418c', '#a86a8a', '#f28c5a'],
    [2, '#3a66b8', '#e58f73', '#ffb35c'],
    [6, '#3f7fd0', '#9fc0e8', '#ffd59a'],
    [12, '#2f7be0', '#7fb4ee', '#d6ecff'],
    [30, '#1f6ee0', '#5ea4f0', '#bfe2ff'],
    [90, '#1660d8', '#4d98ee', '#aedaff'],
  ];
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => '#' + hex(a).map((x, i) => Math.round(x + (hex(b)[i] - x) * t).toString(16).padStart(2, '0')).join('');
  function skyColors(altitude) {
    let i = 0;
    while (i < STOPS.length - 2 && altitude > STOPS[i + 1][0]) i++;
    const [a0, ...c0] = STOPS[i], [a1, ...c1] = STOPS[i + 1];
    const t = Math.min(1, Math.max(0, (altitude - a0) / (a1 - a0)));
    const [top, middle, horizon] = c0.map((c, k) => mix(c, c1[k], t));
    const phase = altitude < -12 ? 'night' : altitude < -0.833 ? 'twilight' : altitude < 6 ? 'golden' : 'day';
    return { top, middle, horizon, phase, dark: altitude < -2, stars: Math.min(1, Math.max(0, (-altitude - 4) / 10)) };
  }

  // Какая заставка уместна сейчас: восход или закат (±40 минут), иначе null
  function momentNow(date, lat, lon, windowMin = 40) {
    const t = sunTimes(date, lat, lon);
    const near = (x) => x && Math.abs(date - x) <= windowMin * 60000;
    if (near(t.sunrise)) return 'sunrise';
    if (near(t.sunset)) return 'sunset';
    return null;
  }

  // Примерные координаты по часовому поясу, если город не выбран
  function guessCoords(date = new Date()) {
    return { lat: 45, lon: Math.max(-180, Math.min(180, -date.getTimezoneOffset() / 4)), guessed: true };
  }

  const api = { sunPosition, moonPosition, sunTimes, prayerTimes, PRAYER_METHODS, PRAYER_NAMES, skyColors, momentNow, guessCoords };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Sky = api;
})(typeof window !== 'undefined' ? window : globalThis);
