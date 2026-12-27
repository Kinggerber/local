// Погода: коды WMO, советы что надеть и взять, выбор анимации, оформление городов.
const W = require('../weather');
const Cities = require('../public/cities');
const { assert } = require('./helpers');

assert(W.wmo(0).kind === 'clear' && W.wmo(63).kind === 'rain' && W.wmo(75).kind === 'snow' && W.wmo(95).kind === 'storm' && W.wmo(45).kind === 'fog', 'коды погоды WMO');

let a = W.advise({ temp: 9, feels: 6, kind: 'rain', wind: 6, gusts: 11, precipProb: 85, uv: 1, tmin: 6, tmax: 11 });
assert(a.take.some((x) => /зонт/.test(x)) && a.wear.some((x) => /непромокаем/.test(x)) && a.effect === 'rain', 'дождь: зонт, непромокаемая обувь, анимация дождя');
a = W.advise({ temp: -12, feels: -18, kind: 'snow', wind: 4, gusts: 7, precipProb: 70, uv: 0 });
assert(/пуховик/.test(a.wear[0]) && a.wear.some((x) => /нескользящ/.test(x)) && a.effect === 'snow' && /мороз/i.test(a.note), 'мороз и снег: пуховик, обувь, предупреждение');
a = W.advise({ temp: 33, feels: 35, kind: 'clear', wind: 3, gusts: 5, precipProb: 0, uv: 9, isDay: true });
assert(a.take.some((x) => /крем/.test(x)) && a.take.some((x) => /вод/.test(x)) && a.effect === 'sun' && !a.take.some((x) => /зонт/.test(x)), 'жара: крем, вода, солнце, без зонта');
a = W.advise({ temp: 14, kind: 'partly', wind: 13, gusts: 18, precipProb: 10, uv: 2 });
assert(a.effect === 'wind' && a.wear.some((x) => /ветер/.test(x)), 'сильный ветер: анимация ветра и капюшон');
assert(W.advise({ temp: 15, kind: 'storm', wind: 5, precipProb: 90 }).effect === 'storm', 'гроза');
assert(W.advise({ temp: 15, kind: 'clear', wind: 2, precipProb: 0, isDay: false }).effect === null, 'ясная ночь без солнца');
assert(W.round1(41.26465) === 41.3 && W.round1(69.21627) === 69.2, 'координаты округляются до ~10 км');

assert(Cities.themeFor('Ташкент').sky === 'domes' && Cities.themeFor('москва').sky === 'kremlin' && Cities.themeFor('Paris').sky === 'eiffel', 'темы городов');
assert(!Cities.themeFor('Урюпинск').known && Cities.themeFor('Урюпинск').sky === 'generic', 'неизвестный город: общий силуэт');
for (const k of Object.keys(Cities.SKY)) assert(Cities.skyline(k).startsWith('<svg'), 'силуэт ' + k);
console.log('WEATHER UNIT: все проверки пройдены');
