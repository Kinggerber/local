// Карта: запрос Overpass, разбор мест, рекомендации по пути, частые места и «исследователь».
const M = require('../map');
const Places = require('../public/places');
const I = require('../interests');
const { assert } = require('./helpers');

for (const t of Object.keys(M.POI)) assert(I.BY_ID[t], 'тема карты есть в каталоге интересов: ' + t);
const q = M.overpassQuery(['running', 'food'], { around: { lat: 41.3, lon: 69.24 }, radius: 800 });
assert(q.includes('node[leisure=park][name](around:800,41.3,69.24)') && q.includes('amenity=cafe') && q.startsWith('[out:json]'), 'запрос Overpass вокруг точки');
const ql = M.overpassQuery(['cars'], { line: [{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }], radius: 250 });
assert(ql.includes('around:250,1,2,3,4') && ql.includes('amenity=fuel'), 'запрос Overpass вдоль маршрута');
assert(M.topicOf({ leisure: 'sports_centre', sport: 'swimming' }, ['swimming']) === 'swimming' && M.topicOf({ leisure: 'sports_centre' }, ['swimming']) === null, 'составной селектор');

const parsed = M.parseOverpass({ elements: [
  { type: 'node', id: 1, lat: 41.3, lon: 69.2, tags: { amenity: 'cafe', name: 'Кофе', website: 'javascript:alert(1)' } },
  { type: 'way', id: 2, center: { lat: 41.31, lon: 69.21 }, tags: { leisure: 'park', name: 'Парк' } },
  { type: 'node', id: 3, lat: 41.3, lon: 69.2, tags: { amenity: 'cafe', name: 'Кофе' } },
  { type: 'node', id: 4, lat: 41.3, lon: 69.2, tags: { amenity: 'bench', name: 'Лавочка' } },
  { type: 'node', id: 5, lat: 41.3, lon: 69.2, tags: { amenity: 'cafe' } },
] }, ['food', 'running']);
assert(parsed.length === 2 && parsed[1].lat === 41.31 && parsed[0].icon === '☕' && parsed[0].website === null, 'разбор: дубли, без названия и чужие теги отброшены, опасные ссылки убраны');

assert(Math.abs(M.dist({ lat: 41.3, lon: 69.24 }, { lat: 41.309, lon: 69.24 }) - 1000) < 5, 'расстояние ~1 км');
const route = [{ lat: 41.3, lon: 69.24 }, { lat: 41.31, lon: 69.24 }, { lat: 41.31, lon: 69.25 }];
const pr = M.project(route, { lat: 41.305, lon: 69.2405 });
assert(Math.abs(pr.along - 556) < 10 && Math.abs(pr.offset - 42) < 5, 'проекция места на маршрут: где по пути и как далеко в сторону');
const al = M.alongRoute(route, [{ name: 'далеко', lat: 41.2, lon: 69.1, topic: 'food' }, { name: 'в конце', lat: 41.31, lon: 69.249, topic: 'food' }, { name: 'в начале', lat: 41.301, lon: 69.2401, topic: 'running' }]);
assert(al.map((x) => x.name).join() === 'в начале,в конце', 'по пути: по порядку движения, далёкие отброшены');
assert(M.simplify(Array.from({ length: 500 }, (_, i) => ({ lat: i, lon: i })), 40).length === 40, 'длинный маршрут упрощается для запроса');

// частые места: дом (ночью), работа (будни днём), случайное место
const base = new Date('2026-11-23T00:00:00').getTime(); // понедельник
const samples = [];
for (let d = 0; d < 5; d++) {
  for (const h of [23, 2]) samples.push({ lat: 41.3001, lon: 69.2401, t: base + d * 86400000 + h * 3600000 });
  for (const h of [10, 13, 16]) samples.push({ lat: 41.3301, lon: 69.2801, t: base + d * 86400000 + h * 3600000 });
}
samples.push({ lat: 41.5, lon: 69.5, t: base });
const fr = Places.frequent(samples);
assert(fr.length === 2 && fr.some((f) => f.guess.label === 'Похоже на дом') && fr.some((f) => /Работа/.test(f.guess.label)), 'частые места: дом и работа угаданы, разовое место не считается');
assert(Places.shouldRecord(null, { lat: 1, lon: 1, t: 0 }) && !Places.shouldRecord({ lat: 41.3, lon: 69.2, t: 0 }, { lat: 41.3001, lon: 69.2, t: 60000 }) && Places.shouldRecord({ lat: 41.3, lon: 69.2, t: 0 }, { lat: 41.301, lon: 69.2, t: 60000 }), 'новая отметка только при сдвиге или по времени');
assert(Places.exploredCells(samples).length === 3 && Places.explorer(3).title.includes('Домосед') && Places.explorer(16).title.includes('Исследователь') && Places.explorer(16).next.left === 24, 'исследованные квадраты и уровни');
assert(Places.prune([{ t: 0 }, { t: Date.now() }]).length === 1, 'старые отметки удаляются');
console.log('MAP UNIT: все проверки пройдены');
