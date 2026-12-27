// Карта: места по интересам из OpenStreetMap (Overpass), маршруты (OSRM), рекомендации по пути.
// Чистые функции + клиент с кэшем. Адреса сервисов настраиваются (для тестов и своих зеркал).

// Интерес → какие объекты OpenStreetMap ему подходят (селекторы Overpass) и значок
const POI = {
  running: { icon: '🌳', label: 'Парк или стадион', sel: ['leisure=park', 'leisure=track', 'leisure=stadium'] },
  swimming: { icon: '🏊', label: 'Бассейн', sel: ['leisure=swimming_pool', 'leisure=sports_centre][sport=swimming'] },
  triathlon: { icon: '🏊', label: 'Бассейн или стадион', sel: ['leisure=swimming_pool', 'leisure=track'] },
  cycling: { icon: '🚲', label: 'Веломагазин или прокат', sel: ['shop=bicycle', 'amenity=bicycle_rental'] },
  football: { icon: '⚽', label: 'Футбольное поле', sel: ['leisure=pitch][sport=soccer'] },
  f1: { icon: '🏎️', label: 'Картинг или автодром', sel: ['sport=karting', 'sport=motor'] },
  fitness: { icon: '💪', label: 'Фитнес-клуб', sel: ['leisure=fitness_centre'] },
  yoga: { icon: '🧘', label: 'Йога', sel: ['sport=yoga', 'leisure=fitness_centre][sport=yoga'] },
  hiking: { icon: '⛰️', label: 'Смотровая или заповедник', sel: ['tourism=viewpoint', 'leisure=nature_reserve'] },
  chess: { icon: '♟️', label: 'Шахматный клуб или парк', sel: ['sport=chess', 'leisure=park'] },
  games: { icon: '🎮', label: 'Игры', sel: ['shop=video_games', 'amenity=internet_cafe', 'leisure=amusement_arcade'] },
  music: { icon: '🎵', label: 'Музыка', sel: ['shop=musical_instrument', 'amenity=music_venue'] },
  cinema: { icon: '🎬', label: 'Кинотеатр', sel: ['amenity=cinema'] },
  books: { icon: '📚', label: 'Книжный или библиотека', sel: ['shop=books', 'amenity=library'] },
  travel: { icon: '🏛️', label: 'Достопримечательность', sel: ['tourism=attraction', 'tourism=museum'] },
  food: { icon: '☕', label: 'Кафе или ресторан', sel: ['amenity=cafe', 'amenity=restaurant'] },
  cars: { icon: '⛽', label: 'Заправка, зарядка, сервис', sel: ['amenity=fuel', 'amenity=charging_station', 'shop=car_repair'] },
  home: { icon: '🛋️', label: 'Для дома', sel: ['shop=furniture', 'shop=doityourself', 'shop=hardware'] },
  ai: { icon: '💡', label: 'Коворкинг', sel: ['amenity=coworking_space', 'office=coworking'] },
  coding: { icon: '💻', label: 'Коворкинг или электроника', sel: ['amenity=coworking_space', 'shop=electronics'] },
  design: { icon: '🎨', label: 'Галерея или арт-магазин', sel: ['tourism=gallery', 'shop=art'] },
  photo: { icon: '📷', label: 'Красивый вид', sel: ['tourism=viewpoint', 'tourism=artwork'] },
  business: { icon: '📈', label: 'Коворкинг или банк', sel: ['amenity=coworking_space', 'amenity=bank'] },
  science: { icon: '🔬', label: 'Музей или планетарий', sel: ['tourism=museum', 'amenity=planetarium'] },
  fashion: { icon: '👗', label: 'Одежда', sel: ['shop=clothes', 'shop=shoes'] },
  pets: { icon: '🐾', label: 'Зоомагазин или ветклиника', sel: ['shop=pet', 'amenity=veterinary'] },
};

const round = (x, d = 4) => Math.round(Number(x) * 10 ** d) / 10 ** d;
const validPoint = (p) => p && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && Number.isFinite(p.lat) && Number.isFinite(p.lon);

// Запрос Overpass: объекты по темам рядом с точкой или вдоль линии маршрута
function overpassQuery(topics, { around, line, radius = 1000, limit = 80 }) {
  const area = line ? `around:${radius},${line.map((p) => `${round(p.lat)},${round(p.lon)}`).join(',')}` : `around:${radius},${round(around.lat)},${round(around.lon)}`;
  const parts = [];
  for (const t of topics) for (const s of POI[t]?.sel || []) for (const kind of ['node', 'way']) parts.push(`${kind}[${s}][name](${area});`);
  return `[out:json][timeout:20];(${parts.join('')});out center ${limit};`;
}

// Какая тема у найденного объекта (по первому подходящему селектору)
function topicOf(tags, topics) {
  for (const t of topics) {
    for (const s of POI[t]?.sel || []) {
      if (s.split('][').every((kv) => { const [k, v] = kv.split('='); return tags[k] === v; })) return t;
    }
  }
  return null;
}

function parseOverpass(json, topics) {
  const seen = new Set(), out = [];
  for (const e of json.elements || []) {
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon, tags = e.tags || {};
    const topic = topicOf(tags, topics);
    if (!topic || !Number.isFinite(lat) || !tags.name) continue;
    const key = tags.name + ':' + round(lat, 3) + ':' + round(lon, 3);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `${e.type}/${e.id}`, name: String(tags.name).slice(0, 80), topic, icon: POI[topic].icon, lat: round(lat, 5), lon: round(lon, 5),
      hours: tags.opening_hours ? String(tags.opening_hours).slice(0, 80) : null, website: /^https?:\/\//.test(tags.website || '') ? String(tags.website).slice(0, 200) : null });
  }
  return out;
}

// Расстояние в метрах
function dist(a, b) {
  const R = 6371008.8, rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Ближайшая точка на маршруте: на каком метре пути и как далеко в сторону
function project(route, p) {
  let best = { off: Infinity, at: 0 }, acc = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], seg = dist(a, b);
    // проекция в локальной плоской системе (для коротких отрезков достаточно)
    const kx = Math.cos(a.lat * Math.PI / 180) * 111320, ky = 110540;
    const bx = (b.lon - a.lon) * kx, by = (b.lat - a.lat) * ky, px = (p.lon - a.lon) * kx, py = (p.lat - a.lat) * ky;
    const t = Math.max(0, Math.min(1, (px * bx + py * by) / (bx * bx + by * by || 1)));
    const off = Math.hypot(px - t * bx, py - t * by);
    if (off < best.off) best = { off, at: acc + t * seg };
    acc += seg;
  }
  return { offset: Math.round(best.off), along: Math.round(best.at) };
}
// Рекомендации по пути: близко к маршруту, по порядку движения, приоритет — сильные интересы
function alongRoute(route, places, { maxOffset = 250, weights = {} } = {}) {
  return places
    .map((p) => ({ ...p, ...project(route, p) }))
    .filter((p) => p.offset <= maxOffset)
    .sort((a, b) => a.along - b.along || (weights[b.topic] || 0) - (weights[a.topic] || 0));
}
// Упростить линию маршрута для запроса Overpass: не больше n точек
function simplify(line, n = 40) {
  if (line.length <= n) return line;
  const step = (line.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => line[Math.round(i * step)]);
}

const PROFILES = { foot: 'routed-foot', bike: 'routed-bike', car: 'routed-car' };

function makeClient({ fetchImpl = fetch, overpassUrl = process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter',
  routeUrl = process.env.ROUTE_URL || 'https://routing.openstreetmap.de', ttlMs = 30 * 60 * 1000 } = {}) {
  const cache = new Map();
  const cached = async (key, load) => {
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    const value = await load();
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    cache.set(key, { value, until: Date.now() + ttlMs });
    return value;
  };
  const ua = { 'user-agent': 'prompt-battle-local' };
  return {
    async places(topics, opts) {
      topics = topics.filter((t) => POI[t]).slice(0, 6);
      if (!topics.length) return [];
      const q = overpassQuery(topics, opts);
      return cached('p:' + q, async () => {
        const r = await fetchImpl(overpassUrl, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { ...ua, 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(25000) });
        if (!r.ok) throw new Error('overpass ' + r.status);
        return parseOverpass(await r.json(), topics);
      });
    },
    async route(from, to, profile = 'foot') {
      const prof = PROFILES[profile] || PROFILES.foot;
      const key = `r:${prof}:${round(from.lat)},${round(from.lon)};${round(to.lat)},${round(to.lon)}`;
      return cached(key, async () => {
        const r = await fetchImpl(`${routeUrl}/${prof}/route/v1/driving/${round(from.lon, 5)},${round(from.lat, 5)};${round(to.lon, 5)},${round(to.lat, 5)}?overview=full&geometries=geojson`, { headers: ua, signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error('route ' + r.status);
        const j = await r.json();
        const rt = j.routes?.[0];
        if (!rt) throw new Error('route: нет пути');
        return { distance: Math.round(rt.distance), duration: Math.round(rt.duration), line: rt.geometry.coordinates.map(([lon, lat]) => ({ lat: round(lat, 5), lon: round(lon, 5) })) };
      });
    },
  };
}

module.exports = { POI, overpassQuery, parseOverpass, topicOf, dist, project, alongRoute, simplify, makeClient, validPoint, PROFILES };
