// Небо: восход и закат, высота Солнца, цвета неба, время намаза.
const S = require('../public/sky');
const { assert } = require('./helpers');
const hm = (d) => d.getUTCHours() * 60 + d.getUTCMinutes();
const near = (d, h, m, tol = 4) => Math.abs(hm(d) - (h * 60 + m)) <= tol;

// равноденствие в Гринвиче (по UTC): восход ~06:02, закат ~18:13
let t = S.sunTimes(new Date('2026-03-20T12:00:00Z'), 51.4779, 0);
assert(near(t.sunrise, 6, 2) && near(t.sunset, 18, 13), 'Лондон, равноденствие');
// солнцестояние в Москве: восход 03:44 МСК (00:44 UTC), закат 21:18 МСК (18:18 UTC)
t = S.sunTimes(new Date('2026-06-21T12:00:00Z'), 55.75, 37.62);
assert(near(t.sunrise, 0, 44) && near(t.sunset, 18, 18), 'Москва, солнцестояние');
assert(t.sunset < t.dusk && t.maxAltitude > 57 && t.maxAltitude < 58, 'вечерние сумерки после заката, высота в полдень ~57.7°');

assert(S.sunPosition(new Date('2026-06-21T09:15:00Z'), 55.75, 37.62).altitude > 55, 'днём Солнце высоко');
assert(S.sunPosition(new Date('2026-06-21T22:00:00Z'), 55.75, 37.62).altitude < 0, 'ночью под горизонтом');
assert(Math.abs(S.sunPosition(new Date('2026-03-20T06:05:00Z'), 51.4779, 0).azimuth - 90) < 3, 'на восходе в равноденствие — восток');

// цвета: ночь тёмная со звёздами, день светлый, на закате тёплый горизонт
assert(S.skyColors(-30).dark && S.skyColors(-30).stars === 1 && S.skyColors(-30).phase === 'night', 'ночь');
assert(!S.skyColors(40).dark && S.skyColors(40).phase === 'day' && S.skyColors(40).stars === 0, 'день');
const golden = S.skyColors(1).horizon;
assert(parseInt(golden.slice(1, 3), 16) > 230 && S.skyColors(1).phase === 'golden', 'золотой час: тёплый горизонт');

// заставка: около восхода — рассвет, днём — ничего
const tt = S.sunTimes(new Date('2026-03-20T12:00:00Z'), 51.4779, 0);
assert(S.momentNow(new Date(tt.sunrise.getTime() + 10 * 60000), 51.4779, 0) === 'sunrise' && S.momentNow(new Date('2026-03-20T12:00:00Z'), 51.4779, 0) === null, 'момент для заставки');

// намаз в Ташкенте: правильный порядок и разумные интервалы
for (const method of Object.keys(S.PRAYER_METHODS)) {
  const p = S.prayerTimes(new Date('2026-11-26T08:00:00Z'), 41.3, 69.24, { method });
  const order = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].map((k) => p[k]);
  assert(order.every((x, i) => x && (i === 0 || x > order[i - 1])), 'намаз по порядку: ' + method);
}
const p = S.prayerTimes(new Date('2026-11-26T08:00:00Z'), 41.3, 69.24, { method: 'muftiate', asr: 'hanafi' });
const shafi = S.prayerTimes(new Date('2026-11-26T08:00:00Z'), 41.3, 69.24, { method: 'muftiate', asr: 'shafi' });
assert(shafi.asr < p.asr, 'ханафитский аср позже шафиитского');
assert((p.sunrise - p.fajr) / 60000 > 60 && (p.sunrise - p.fajr) / 60000 < 110, 'фаджр за 1–2 часа до восхода');
const mk = S.prayerTimes(new Date('2026-11-26T08:00:00Z'), 21.42, 39.83, { method: 'makkah' });
assert(Math.round((mk.isha - mk.maghrib) / 60000) === 90, 'Умм аль-Кура: иша через 90 минут после магриба');
console.log('SKY UNIT: все проверки пройдены');
