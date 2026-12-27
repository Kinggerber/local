// «Персонаж = я»: ваш персонаж в 3D-городе повторяет вашу жизнь — по данным, которые вы сами внесли и разрешили.
// Чистые функции: проверка профиля и событий, виртуальный кошелёк персонажа (зарплата, покупки, рассрочки, еда).
// Деньги здесь — только виртуальные: платформа ничего не покупает и не платит настоящими деньгами.
const City = require('./public/city.js');

const CONSENTS = {
  work: 'Работа и график: персонаж ходит на работу в те же дни и часы',
  money: 'Зарплата и покупки: виртуальный кошелёк персонажа, рассрочки, машина у дома',
  love: 'Отношения: пара (только взаимно) живёт в одном доме',
  food: 'Заказы еды: курьер приносит заказ персонажу',
  public: 'Другие видят мою жизнь в городе (только работу и чем занят — не деньги и не покупки)',
};
const CURRENCIES = { UZS: 'сум', USD: '$', RUB: '₽', KZT: '₸', EUR: '€', TRY: '₺' };
const CATEGORIES = { food: '🍽 Еда', clothes: '👕 Одежда', home: '🛋 Для дома', car: '🚗 Машина', tech: '📱 Техника', other: '📦 Другое' };
const CARS = ['sedan', 'suv', 'hatchback_sports', 'taxi', 'van'];
const MAX_EVENTS = 500;

const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
const time = (v, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '')); if (!m) return d; const h = Number(m[1]), mi = Number(m[2]); return h < 24 && mi < 60 ? `${String(h).padStart(2, '0')}:${m[2]}` : d; };
const hours = (t) => { const [h, m] = t.split(':').map(Number); return h + m / 60; };
const dateOnly = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10); };

// профиль: согласия, работа, график, зарплата, дом
function validateProfile(input = {}, prev = {}) {
  const c = input.consent || {};
  const consent = Object.fromEntries(Object.keys(CONSENTS).map((k) => [k, c[k] === true]));
  const j = input.job || {};
  const cityJob = City.JOBS[j.city] ? j.city : null;
  const days = Array.isArray(j.days) ? [...new Set(j.days.map(Number).filter((d) => d >= 0 && d <= 6))].sort() : [1, 2, 3, 4, 5];
  const job = { title: str(j.title, 40) || (cityJob ? City.JOBS[cityJob].title : ''), city: cityJob, start: time(j.start, '09:00'), end: time(j.end, '18:00'), days };
  if (hours(job.end) <= hours(job.start)) return { error: 'Конец работы должен быть позже начала' };
  const sa = input.salary || {};
  const amount = sa.amount === '' || sa.amount == null ? null : num(sa.amount, 0, 1e12);
  if (sa.amount != null && sa.amount !== '' && amount === null) return { error: 'Зарплата — число' };
  const savings = sa.savings === '' || sa.savings == null ? 0 : num(sa.savings, 0, 1e13) || 0;
  const salary = { amount, savings, currency: CURRENCIES[sa.currency] ? sa.currency : 'UZS', payday: Math.round(num(sa.payday, 1, 28) || 10),
    // с какого дня считать зарплату: при первом указании или смене суммы — с сегодня
    since: amount != null && prev.salary?.amount === amount && prev.salary?.since ? prev.salary.since : amount != null ? new Date().toISOString().slice(0, 10) : null };
  const country = City.COUNTRY[input.country] ? input.country : 'mix';
  const homes = City.cityAt(new Date(), country).homes.map((h) => h.id);
  const home = homes.includes(input.home) ? input.home : 'home0';
  const age = input.age === '' || input.age == null ? null : Math.round(num(input.age, 16, 99) || 0) || null;
  return { profile: { consent, job, salary, country, home, age } };
}

// событие жизни: покупка, рассрочка, заказ еды
function validateEvent(input = {}) {
  const kind = ['purchase', 'installment', 'food'].includes(input.kind) ? input.kind : null;
  if (!kind) return { error: 'Неизвестное событие' };
  const title = str(input.title, 60);
  if (title.length < 2) return { error: 'Что именно? Хотя бы 2 буквы' };
  const price = num(input.price, 0, 1e12);
  if (price === null) return { error: 'Цена — число' };
  const category = kind === 'food' ? 'food' : CATEGORIES[input.category] ? input.category : 'other';
  const at = dateOnly(input.at || Date.now()) || new Date().toISOString().slice(0, 10);
  const ev = { kind, title, price, category, at };
  if (kind === 'installment') {
    const months = Math.round(Number(input.months));
    if (!(months >= 1 && months <= 60)) return { error: 'Срок рассрочки — от 1 до 60 месяцев' };
    ev.months = months;
  }
  if (category === 'car') ev.model = CARS.includes(input.model) ? input.model : 'sedan';
  return { event: ev };
}

// сколько раз прошёл день N месяца в промежутке (from, to] — для зарплаты и платежей по рассрочке
function monthDaysBetween(from, to, day) {
  const out = [];
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), day));
  if (d <= from) d.setUTCMonth(d.getUTCMonth() + 1);
  while (d <= to) { out.push(new Date(d)); d.setUTCMonth(d.getUTCMonth() + 1); }
  return out;
}
// виртуальный кошелёк персонажа: зарплата приходит сама в день выплаты, рассрочки платятся сами каждый месяц
function wallet(profile, events = [], now = new Date()) {
  if (!profile?.consent?.money) return null;
  const cur = profile.salary?.currency || 'UZS', today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  let balance = profile.salary?.savings || 0, income = 0, spent = 0; // накопления — с них персонаж начинает
  const log = [];
  if (profile.salary?.amount && profile.salary.since) {
    for (const d of monthDaysBetween(new Date(profile.salary.since + 'T00:00:00Z'), today, profile.salary.payday)) {
      balance += profile.salary.amount; if (d >= monthStart) income += profile.salary.amount;
      log.push({ at: d.toISOString().slice(0, 10), title: 'Зарплата', amount: profile.salary.amount });
    }
  }
  const installments = [];
  for (const e of events) {
    const at = new Date(e.at + 'T00:00:00Z');
    if (e.kind === 'installment') {
      const monthly = Math.round((e.price / e.months) * 100) / 100;
      // первый платёж — в день покупки, дальше — раз в месяц в тот же день
      const pays = [at, ...monthDaysBetween(at, today, at.getUTCDate() > 28 ? 28 : at.getUTCDate())].filter((d) => d <= today).slice(0, e.months);
      for (const d of pays) { balance -= monthly; if (d >= monthStart) spent += monthly; log.push({ at: d.toISOString().slice(0, 10), title: `Рассрочка: ${e.title} (${pays.indexOf(d) + 1} из ${e.months})`, amount: -monthly }); }
      const next = pays.length < e.months ? new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + pays.length, Math.min(at.getUTCDate(), 28))).toISOString().slice(0, 10) : null;
      installments.push({ id: e.id, title: e.title, category: e.category, monthly, paid: pays.length, months: e.months, left: Math.round((e.price - monthly * pays.length) * 100) / 100, next });
    } else if (at <= today) {
      balance -= e.price; if (at >= monthStart) spent += e.price;
      log.push({ at: e.at, title: e.title, amount: -e.price });
    }
  }
  log.sort((a, b) => (a.at < b.at ? 1 : -1));
  return { currency: cur, sign: CURRENCIES[cur], balance: Math.round(balance * 100) / 100, income, spent: Math.round(spent * 100) / 100, installments, recent: log.slice(0, 10) };
}

// что персонаж несёт в город: облик, работа, часы, дом, машина (только то, на что есть согласие)
function cityCharacter(user, profile, events, avatar, { forOthers = false } = {}) {
  if (!profile) return null;
  const c = profile.consent || {};
  if (forOthers && !c.public) return null;
  const car = !forOthers && c.money ? [...events].reverse().find((e) => e.category === 'car' && e.kind !== 'food')?.model || null : null;
  const cfg = avatar?.config || {};
  const female = /^w_|female/.test(cfg.body || '');
  return {
    id: 'life-' + user.handle, name: user.handle, gender: female ? 'f' : 'm', body: (cfg.body && !String(cfg.body).startsWith('mini_')) ? cfg.body : female ? 'w_casual' : 'm_casual',
    cfg: { skin: cfg.skin, hairColor: cfg.hairColor, top: cfg.top, height: cfg.height, build: cfg.build },
    job: c.work ? profile.job.city : null, hours: c.work ? { start: hours(profile.job.start), end: hours(profile.job.end), days: profile.job.days } : null,
    home: profile.partnerHome || profile.home, age: profile.age || 30, life: true, owner: user.handle, car, jobTitle: c.work ? profile.job.title : null,
  };
}

module.exports = { CONSENTS, CURRENCIES, CATEGORIES, CARS, MAX_EVENTS, validateProfile, validateEvent, wallet, cityCharacter, monthDaysBetween };
