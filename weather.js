// Погода из открытого источника Open-Meteo (без ключа): поиск города, прогноз, советы что надеть и взять.
// Советы и эффекты — чистые функции, их проверяют юнит-тесты. Сеть — через makeClient с кэшем.

// Коды погоды WMO → вид, подпись, значок
function wmo(code) {
  const c = Number(code);
  if (c === 0) return { kind: 'clear', text: 'Ясно', icon: '☀️' };
  if (c === 1 || c === 2) return { kind: 'partly', text: 'Переменная облачность', icon: '⛅' };
  if (c === 3) return { kind: 'cloudy', text: 'Пасмурно', icon: '☁️' };
  if (c === 45 || c === 48) return { kind: 'fog', text: 'Туман', icon: '🌫️' };
  if (c >= 51 && c <= 57) return { kind: 'drizzle', text: 'Морось', icon: '🌦️' };
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return { kind: 'rain', text: c >= 65 || c === 82 ? 'Сильный дождь' : 'Дождь', icon: '🌧️' };
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { kind: 'snow', text: c === 75 || c === 86 ? 'Сильный снег' : 'Снег', icon: '🌨️' };
  if (c >= 95) return { kind: 'storm', text: 'Гроза', icon: '⛈️' };
  return { kind: 'cloudy', text: 'Облачно', icon: '☁️' };
}

// w: { temp, feels, kind, wind (м/с), gusts, precipProb (%), uv, tmin, tmax, isDay }
function advise(w) {
  const t = Number.isFinite(w.feels) ? w.feels : w.temp;
  const wear = [], take = [];
  if (t <= -15) wear.push('пуховик, термобельё, тёплая шапка и варежки');
  else if (t <= -5) wear.push('зимняя куртка, шапка, шарф и перчатки');
  else if (t <= 5) wear.push('тёплая куртка и шапка');
  else if (t <= 12) wear.push('лёгкая куртка или плотная толстовка');
  else if (t <= 18) wear.push('кофта или ветровка поверх футболки');
  else if (t <= 25) wear.push('футболка, лёгкие брюки или джинсы');
  else wear.push('лёгкая светлая одежда из натуральных тканей');

  const wet = ['rain', 'drizzle', 'storm'].includes(w.kind) || (w.precipProb >= 50 && w.kind !== 'snow');
  if (wet) { take.push('зонт ☂️'); wear.push('непромокаемая обувь'); }
  else if (w.precipProb >= 30 && w.kind !== 'snow') take.push('компактный зонт на всякий случай');
  if (w.kind === 'snow') wear.push('обувь с нескользящей подошвой');
  if (w.wind >= 10 || w.gusts >= 15) { wear.push('одежда с капюшоном: сильный ветер'); }
  if (w.uv >= 6 || (w.kind === 'clear' && t > 22)) take.push('солнцезащитный крем и очки 🕶️');
  if (t > 25) take.push('бутылка воды 💧');
  if (w.kind === 'storm') take.push('заряженный телефон: при грозе лучше переждать в помещении');
  if (w.kind === 'fog') take.push('светоотражающий элемент: в тумане плохо видно');
  if (Number.isFinite(w.tmin) && Number.isFinite(w.tmax) && w.tmax - w.tmin >= 10) take.push('ещё один слой одежды: днём и вечером большая разница температур');

  let note = 'Хорошая погода для прогулки.';
  if (w.kind === 'storm') note = 'Гроза: прогулки и пробежки лучше перенести.';
  else if (t <= -15) note = 'Сильный мороз: долго на улице лучше не быть.';
  else if (wet) note = 'Будет мокро: планируйте дела под крышей или возьмите зонт.';
  else if (w.kind === 'snow') note = 'Снег: на дорогах скользко, выходите чуть раньше.';
  else if (w.wind >= 12) note = 'Сильный ветер: осторожнее рядом с деревьями и рекламными щитами.';
  else if (t > 30) note = 'Жарко: в полдень лучше быть в тени.';

  return { wear, take, note, effect: effectOf(w) };
}

// Какую анимацию показать на экране
function effectOf(w) {
  if (w.kind === 'storm') return 'storm';
  if (w.kind === 'rain' || w.kind === 'drizzle') return 'rain';
  if (w.kind === 'snow') return 'snow';
  if (w.kind === 'fog') return 'fog';
  if (w.wind >= 8 || w.gusts >= 13) return 'wind';
  if (w.kind === 'clear' && w.isDay !== false) return 'sun';
  if (w.kind === 'cloudy') return 'clouds';
  return null;
}

// Ответ Open-Meteo → наш формат
function fromOpenMeteo(j) {
  const cur = j.current || {};
  const d = j.daily || {};
  const day = (i) => ({
    date: d.time?.[i], ...wmo(d.weather_code?.[i]),
    tmin: d.temperature_2m_min?.[i], tmax: d.temperature_2m_max?.[i],
    precipProb: d.precipitation_probability_max?.[i] ?? 0, wind: d.wind_speed_10m_max?.[i] ?? 0, uv: d.uv_index_max?.[i] ?? 0,
  });
  const days = (d.time || []).map((_, i) => day(i));
  const now = {
    ...wmo(cur.weather_code), elev: Number.isFinite(j.elevation) ? j.elevation : null, temp: cur.temperature_2m, feels: cur.apparent_temperature, wind: cur.wind_speed_10m ?? 0, gusts: cur.wind_gusts_10m ?? 0,
    isDay: cur.is_day !== 0, precipProb: days[0]?.precipProb ?? 0, uv: days[0]?.uv ?? 0, tmin: days[0]?.tmin, tmax: days[0]?.tmax,
  };
  return { timezone: j.timezone, now, days, advice: advise(now), tomorrow: days[1] ? { ...days[1], advice: advise({ ...days[1], temp: (days[1].tmin + days[1].tmax) / 2, isDay: true, gusts: 0 }) } : null };
}

const round1 = (x) => Math.round(Number(x) * 10) / 10; // ~10 км: точного места сервер не знает

function makeClient({ fetchImpl = fetch, forecastUrl = process.env.WEATHER_API_URL || 'https://api.open-meteo.com/v1/forecast',
  geocodeUrl = process.env.GEOCODE_API_URL || 'https://geocoding-api.open-meteo.com/v1/search', ttlMs = 10 * 60 * 1000 } = {}) {
  const cache = new Map();
  const cached = async (key, load) => {
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    const value = await load();
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    cache.set(key, { value, until: Date.now() + ttlMs });
    return value;
  };
  const getJson = async (url) => {
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'prompt-battle-local' } });
    if (!r.ok) throw new Error('погода: ответ ' + r.status);
    return r.json();
  };
  return {
    async geocode(q) {
      q = String(q || '').trim().slice(0, 60);
      if (q.length < 2) return [];
      return cached('g:' + q.toLowerCase(), async () => {
        const j = await getJson(`${geocodeUrl}?name=${encodeURIComponent(q)}&count=6&language=ru&format=json`);
        return (j.results || []).map((r) => ({ name: r.name, country: r.country || '', admin1: r.admin1 || '', lat: round1(r.latitude), lon: round1(r.longitude) }));
      });
    },
    async forecast(lat, lon) {
      lat = round1(lat); lon = round1(lon);
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw Object.assign(new Error('bad coords'), { status: 400 });
      return cached(`f:${lat},${lon}`, async () => {
        const params = new URLSearchParams({
          latitude: lat, longitude: lon, timezone: 'auto', forecast_days: '3', wind_speed_unit: 'ms',
          current: 'temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,is_day',
          daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,wind_speed_10m_max',
        });
        return fromOpenMeteo(await getJson(`${forecastUrl}?${params}`));
      });
    },
  };
}

module.exports = { wmo, advise, effectOf, fromOpenMeteo, makeClient, round1 };
