// Бег, авто, события: проверка ввода, темп, недели, износ, расход, ТО, машина мечты, GPX.
const T = require('../tracker');
const Gpx = require('../public/gpx');
const { assert } = require('./helpers');

assert(T.validateRun({ distance_km: 5, duration_sec: 1500, date: '2026-11-20' }).run.distance_km === 5, 'пробежка принята');
assert(/Дистанция/.test(T.validateRun({ distance_km: 0, duration_sec: 100, date: '2026-11-20' }).error), 'нулевая дистанция отклонена');
assert(/быстро/.test(T.validateRun({ distance_km: 10, duration_sec: 600, date: '2026-11-20' }).error), 'нереальный темп отклонён');
assert(T.validateRun({ distance_km: 5, duration_sec: 1500, date: '20.11.2026' }).error, 'дата только ГГГГ-ММ-ДД');
assert(T.pace(1500, 5) === '5:00' && T.pace(1661, 5) === '5:32', 'темп мин/км');

const now = new Date('2026-11-26T12:00:00Z'); // четверг
const w = T.weeklyKm([{ date: '2026-11-23', distance_km: 5 }, { date: '2026-11-26', distance_km: 7.5 }, { date: '2026-11-22', distance_km: 10 }, { date: '2025-01-01', distance_km: 99 }], now);
assert(w.length === 8 && w[7].week === '2026-11-23' && w[7].km === 12.5 && w[6].km === 10, 'километры по неделям с понедельника');

assert(T.shoeStatus({ used_km: 300, limit_km: 700 }).level === 'ok' && T.shoeStatus({ used_km: 600, limit_km: 700 }).level === 'soon' && T.shoeStatus({ used_km: 720, limit_km: 700 }).level === 'replace', 'износ кроссовок');
assert(T.runTips({ last: { distance_km: 21 }, weekKm: 25, goalKm: 20 }).some((x) => /углеводы/.test(x)) && T.runTips({ last: { distance_km: 21 }, weekKm: 25, goalKm: 20 }).some((x) => /выполнена/.test(x)), 'советы по питанию и цели');

// расход: 3 полные заправки, между ними 500 км и 40 л
const fills = [
  { odometer: 10000, amount: 45, cost: 0, full: true },
  { odometer: 10300, amount: 10, cost: 100, full: false },
  { odometer: 10500, amount: 30, cost: 300, full: true },
  { odometer: 11000, amount: 40, cost: 400, full: true },
];
const c = T.consumption(fills);
assert(c.km === 1000 && c.per100 === 8 && c.costPerKm === 0.8, 'расход 8 л/100 км и стоимость км по полным заправкам');
assert(T.consumption([{ odometer: 1, amount: 10, full: true }]).per100 === null, 'одна заправка — расход ещё неизвестен');
assert(T.monthlySpend([{ date: '2026-11-02', cost: 100 }, { date: '2026-10-30', cost: 999 }, { date: '2026-11-20', cost: 50 }], now) === 150, 'траты за месяц');

const svc = { every_km: 10000, every_months: 12, last_km: 40000, last_date: '2025-12-01' };
assert(T.serviceDue(svc, 49500, now).level === 'soon', 'ТО скоро: осталось 500 км');
assert(T.serviceDue(svc, 51000, now).level === 'overdue', 'ТО просрочено по пробегу');
assert(T.serviceDue({ every_months: 6, last_date: '2026-01-01' }, 0, now).level === 'overdue', 'ТО просрочено по времени');
assert(T.validateService({ title: 'Масло' }).error && !T.validateService({ title: 'Масло', every_km: 8000 }).error, 'интервал ТО обязателен');
assert(T.validateCar({ name: 'X', fuel: 'petrol' }).error && T.validateCar({ name: 'Tesla 3', fuel: 'jet' }).error && T.validateCar({ name: 'Tesla 3', fuel: 'electric' }).car, 'проверка машины');
assert(T.unitOf('electric') === 'кВт·ч' && T.unitOf('petrol') === 'л', 'литры или кВт·ч');

assert(T.dreamCar([{ topic: 'f1' }]).title === 'Спорткар' && T.dreamCar([{ topic: 'chess' }, { topic: 'hiking' }]).title === 'Внедорожник' && T.dreamCar([{ topic: 'ai' }]).because === 'ИИ и нейросети', 'машина мечты по интересам');
assert(T.dreamCar([]).title === 'Городской хэтчбек', 'без интересов — простая городская');

const ev = T.validateEvent({ title: 'Забег 10 км', topic: 'running', starts_at: '2026-12-05T06:00:00Z', link: 'https://example.com/run' }, now);
assert(ev.event && ev.event.topic === 'running', 'событие принято');
assert(/прошло/.test(T.validateEvent({ title: 'Забег', topic: 'running', starts_at: '2026-11-01T06:00:00Z' }, now).error), 'прошедшее событие отклонено');
assert(/https/.test(T.validateEvent({ title: 'Забег', topic: 'running', starts_at: '2026-12-05T06:00:00Z', link: 'javascript:alert(1)' }, now).error), 'опасная ссылка отклонена');
assert(T.validateEvent({ title: 'Забег', topic: 'hack', starts_at: '2026-12-05T06:00:00Z' }, now).error, 'тема только из каталога');
assert(T.reminderFor('2026-11-27T10:00:00Z', now) === 'day' && T.reminderFor('2026-11-26T13:00:00Z', now) === 'soon' && T.reminderFor('2026-11-30T10:00:00Z', now) === null, 'напоминания за сутки и за 2 часа');

// GPX: 3 точки по ~1 км на север, 10 минут
const gpx = `<?xml version="1.0"?><gpx><trk><name>Утренняя пробежка</name><trkseg>
<trkpt lat="41.3000" lon="69.2400"><time>2026-11-20T05:00:00Z</time></trkpt>
<trkpt lat="41.3045" lon="69.2400"><time>2026-11-20T05:05:00Z</time></trkpt>
<trkpt lat="41.3090" lon="69.2400"><time>2026-11-20T05:10:00Z</time></trkpt></trkseg></trk></gpx>`;
const g = Gpx.parse(gpx);
assert(Math.abs(g.distance_km - 1.0) < 0.02 && g.duration_sec === 600 && g.date === '2026-11-20' && g.name === 'Утренняя пробежка', 'GPX: 1 км за 10 минут');
let threw = false; try { Gpx.parse('<gpx></gpx>'); } catch { threw = true; }
assert(threw, 'пустой GPX — понятная ошибка');
console.log('TRACKER UNIT: все проверки пройдены');
