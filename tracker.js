// Бег, авто, события: проверка ввода и расчёты. Чистые функции, всё время — параметром.
const I = require('./interests');

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (x, min, max) => { const v = Number(x); return Number.isFinite(v) && v >= min && v <= max ? v : null; };
const day = (x) => { const s = String(x || ''); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00Z')) ? s : null; };

// ---------- бег ----------
function validateRun(b) {
  const distance_km = num(b.distance_km, 0.1, 400), duration_sec = num(b.duration_sec, 60, 72 * 3600), date = day(b.date);
  if (!distance_km) return { error: 'Дистанция: от 0,1 до 400 км' };
  if (!duration_sec) return { error: 'Время: от 1 минуты' };
  if (!date) return { error: 'Дата в формате ГГГГ-ММ-ДД' };
  const pace = duration_sec / distance_km;
  if (pace < 120) return { error: 'Слишком быстро для бега (быстрее 2:00 на км). Проверьте дистанцию и время.' };
  return { run: { date, distance_km: Math.round(distance_km * 100) / 100, duration_sec: Math.round(duration_sec), shoe_id: b.shoe_id || null, note: clean(b.note, 200) || null, source: b.source === 'gpx' || b.source === 'gps' ? b.source : 'manual' } };
}
const pace = (sec, km) => { if (!km) return '—'; const p = Math.round(sec / km); return `${Math.floor(p / 60)}:${String(p % 60).padStart(2, '0')}`; };

// Неделя начинается с понедельника. Возвращает [{week: 'YYYY-MM-DD', km}] за последние n недель.
function weeklyKm(runs, now = new Date(), n = 8) {
  const monday = (d) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x; };
  const start = monday(now);
  const weeks = Array.from({ length: n }, (_, i) => { const w = new Date(start); w.setUTCDate(w.getUTCDate() - 7 * (n - 1 - i)); return { week: w.toISOString().slice(0, 10), km: 0 }; });
  for (const r of runs) {
    const w = monday(new Date(r.date + 'T12:00:00Z')).toISOString().slice(0, 10);
    const hit = weeks.find((x) => x.week === w);
    if (hit) hit.km = Math.round((hit.km + Number(r.distance_km)) * 10) / 10;
  }
  return weeks;
}

// Износ кроссовок: обычный ресурс 500–800 км
function shoeStatus(shoe) {
  const used = Number(shoe.used_km || 0), limit = Number(shoe.limit_km || 700), share = used / limit;
  if (share >= 1) return { level: 'replace', share, text: `Пробег ${Math.round(used)} из ${limit} км — пора менять: амортизация уже не та` };
  if (share >= 0.8) return { level: 'soon', share, text: `Пробег ${Math.round(used)} из ${limit} км — скоро менять, присмотрите новую пару` };
  return { level: 'ok', share, text: `Пробег ${Math.round(used)} из ${limit} км` };
}

// Подсказка по питанию и восстановлению: по последней пробежке и неделе
function runTips({ last, weekKm, goalKm }) {
  const tips = [];
  if (last && last.distance_km >= 15) tips.push('После длинной пробежки: углеводы и белок в первые 30–60 минут, больше воды.');
  else if (last && last.distance_km >= 8) tips.push('Восстановление: стакан воды, перекус с углеводами и белком.');
  if (goalKm && weekKm < goalKm) tips.push(`До цели недели осталось ${Math.round((goalKm - weekKm) * 10) / 10} км.`);
  if (goalKm && weekKm >= goalKm) tips.push('Цель недели выполнена! 🎉');
  if (!last) tips.push('Добавьте первую пробежку: вручную или файлом GPX из часов.');
  return tips;
}

// ---------- авто ----------
const FUELS = { petrol: 'Бензин', diesel: 'Дизель', gas: 'Газ', electric: 'Электро', hybrid: 'Гибрид' };
const unitOf = (fuel) => (fuel === 'electric' ? 'кВт·ч' : 'л');
function validateCar(b) {
  const name = clean(b.name, 60);
  if (name.length < 2) return { error: 'Название машины: от 2 символов' };
  if (!FUELS[b.fuel]) return { error: 'Тип топлива: бензин, дизель, газ, электро или гибрид' };
  return { car: { name, fuel: b.fuel, year: num(b.year, 1950, 2100), odometer: num(b.odometer, 0, 3_000_000) ?? 0 } };
}
function validateFill(b) {
  const odometer = num(b.odometer, 0, 3_000_000), amount = num(b.amount, 0.1, 2000), cost = num(b.cost ?? 0, 0, 10_000_000), date = day(b.date);
  if (odometer === null) return { error: 'Пробег (одометр) обязателен' };
  if (!amount) return { error: 'Сколько заправлено: от 0,1' };
  if (!date) return { error: 'Дата в формате ГГГГ-ММ-ДД' };
  return { fill: { date, odometer, amount, cost: cost ?? 0, full: b.full !== false, station: clean(b.station, 80) || null } };
}
// Расход между полными заправками: сумма залитого после предыдущей полной / пройденное
function consumption(fills) {
  const f = [...fills].sort((a, b) => a.odometer - b.odometer);
  let lastFull = null, acc = 0, accCost = 0, km = 0, used = 0, money = 0;
  for (const x of f) {
    if (lastFull !== null) { acc += Number(x.amount); accCost += Number(x.cost || 0); }
    if (x.full) {
      if (lastFull !== null && x.odometer > lastFull) { km += x.odometer - lastFull; used += acc; money += accCost; }
      lastFull = x.odometer; acc = 0; accCost = 0;
    }
  }
  if (!km) return { per100: null, costPerKm: null, km: 0 };
  return { per100: Math.round((used / km) * 1000) / 10, costPerKm: money ? Math.round((money / km) * 100) / 100 : null, km };
}
function monthlySpend(fills, now = new Date()) {
  const m = now.toISOString().slice(0, 7);
  return Math.round(fills.filter((x) => String(x.date).slice(0, 7) === m).reduce((a, x) => a + Number(x.cost || 0), 0));
}
function validateService(b) {
  const title = clean(b.title, 60);
  if (title.length < 2) return { error: 'Что обслуживать: например, «Замена масла»' };
  const every_km = num(b.every_km, 100, 500000), every_months = num(b.every_months, 1, 120);
  if (!every_km && !every_months) return { error: 'Укажите интервал: в км или в месяцах' };
  return { service: { title, every_km, every_months, last_km: num(b.last_km, 0, 3_000_000), last_date: day(b.last_date) } };
}
function serviceDue(s, odometer, now = new Date()) {
  const out = [];
  if (s.every_km && s.last_km !== null && s.last_km !== undefined) {
    const left = Number(s.last_km) + Number(s.every_km) - Number(odometer);
    out.push({ left, unit: 'км', level: left <= 0 ? 'overdue' : left <= s.every_km * 0.1 ? 'soon' : 'ok' });
  }
  if (s.every_months && s.last_date) {
    const due = new Date(s.last_date + 'T00:00:00Z'); due.setUTCMonth(due.getUTCMonth() + Number(s.every_months));
    const left = Math.ceil((due - now) / 86400000);
    out.push({ left, unit: 'дн.', level: left <= 0 ? 'overdue' : left <= 30 ? 'soon' : 'ok' });
  }
  const order = { overdue: 2, soon: 1, ok: 0 };
  const worst = out.sort((a, b) => order[b.level] - order[a.level])[0] || { level: 'unknown' };
  return { ...worst, all: out };
}

// Машина мечты: по главным интересам, если своей машины ещё нет. Честно говорим, откуда выбор.
const DREAMS = [
  { when: ['f1', 'cars'], icon: '🏎️', title: 'Спорткар', text: 'Низкий, лёгкий, с задним приводом — для трека и картинга по выходным.' },
  { when: ['hiking', 'travel', 'cycling'], icon: '🚙', title: 'Внедорожник', text: 'Полный привод, багажник под велосипед и палатку — горы и дальние поездки.' },
  { when: ['ai', 'coding', 'science'], icon: '⚡', title: 'Электромобиль', text: 'Тихий, с автопилотом и обновлениями по воздуху — технологии на колёсах.' },
  { when: ['home', 'pets', 'food'], icon: '🚐', title: 'Семейный минивэн', text: 'Много места для семьи, питомцев и покупок.' },
  { when: ['fashion', 'design', 'photo'], icon: '🚘', title: 'Стильное купе', text: 'Красивые линии и интерьер — машина как часть стиля.' },
  { when: ['running', 'triathlon', 'swimming', 'fitness', 'football', 'yoga'], icon: '🚗', title: 'Компактный кроссовер', text: 'Удобно до стадиона, бассейна и старта, вся экипировка помещается.' },
];
function dreamCar(scores) {
  for (const s of scores) {
    const d = DREAMS.find((x) => x.when.includes(s.topic));
    if (d) return { icon: d.icon, title: d.title, text: d.text, because: I.BY_ID[s.topic]?.title || s.topic };
  }
  return { icon: '🚗', title: 'Городской хэтчбек', text: 'Экономичный и простой в парковке — хороший первый автомобиль.', because: null };
}

// ---------- события ----------
function validateEvent(b, now = new Date()) {
  const title = clean(b.title, 100);
  if (title.length < 3) return { error: 'Название: от 3 символов' };
  if (!I.BY_ID[b.topic]) return { error: 'Выберите тему события' };
  const starts = new Date(b.starts_at);
  if (isNaN(starts)) return { error: 'Дата и время начала' };
  if (starts < new Date(now.getTime() - 3600000)) return { error: 'Событие уже прошло' };
  if (starts > new Date(now.getTime() + 2 * 365 * 86400000)) return { error: 'Не дальше чем на два года вперёд' };
  let link = clean(b.link, 300) || null;
  if (link && !/^https:\/\/[^\s<>"']+$/.test(link)) return { error: 'Ссылка должна начинаться с https://' };
  return { event: { title, topic: b.topic, starts_at: starts.toISOString(), place: clean(b.place, 120) || null, city: clean(b.city, 60) || null, description: clean(b.description, 1000) || null, link, club_slug: clean(b.club_slug, 80) || null } };
}
// Когда напомнить: за сутки и за 2 часа. Возвращает ключ напоминания или null.
function reminderFor(startsAt, now = new Date()) {
  const left = new Date(startsAt) - now;
  if (left <= 0) return null;
  if (left <= 2 * 3600000) return 'soon';
  if (left <= 24 * 3600000) return 'day';
  return null;
}

const LIMITS = { cars: { free: 1, premium: 5 }, events: { free: 3, premium: 20 }, shoes: { free: 2, premium: 10 } };

module.exports = { validateRun, pace, weeklyKm, shoeStatus, runTips, FUELS, unitOf, validateCar, validateFill, consumption, monthlySpend, validateService, serviceDue, dreamCar, validateEvent, reminderFor, LIMITS, clean, num, day };
