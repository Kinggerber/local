// «Мои близкие»: проверка ввода, ближайшие поводы (дни рождения, свои даты, праздники), тексты поздравлений.
// Даты праздников считаются по календарям из public/seasons.js. Чистые функции.
const Seasons = require('./public/seasons');

const RELATIONS = {
  mom: { title: 'Мама', word: 'мамочка', g: 'f' }, dad: { title: 'Папа', word: 'папа', g: 'm' }, sister: { title: 'Сестра', word: 'сестрёнка', g: 'f' }, brother: { title: 'Брат', word: 'братишка', g: 'm' },
  wife: { title: 'Жена', word: 'любимая', g: 'f' }, husband: { title: 'Муж', word: 'любимый', g: 'm' }, daughter: { title: 'Дочь', word: 'доченька', g: 'f' }, son: { title: 'Сын', word: 'сынок', g: 'm' },
  grandma: { title: 'Бабушка', word: 'бабуля', g: 'f' }, grandpa: { title: 'Дедушка', word: 'дедуля', g: 'm' }, friend: { title: 'Друг', word: null, g: null }, colleague: { title: 'Коллега', word: null, g: null },
  teacher: { title: 'Учитель', word: null, g: null }, other: { title: 'Другое', word: null, g: null },
};
// Праздники: фиксированные даты и по календарям (через Seasons)
const HOLIDAYS = {
  newyear: { title: 'Новый год', icon: '🎄', fixed: [1, 1] },
  march8: { title: '8 Марта', icon: '🌷', fixed: [3, 8] },
  feb23: { title: '23 Февраля', icon: '🎖️', fixed: [2, 23] },
  navruz: { title: 'Навруз', icon: '🌱', fixed: [3, 21] },
  victory: { title: 'День Победы и памяти', icon: '🕊️', fixed: [5, 9] },
  teachers: { title: 'День учителя', icon: '🍎', fixed: [10, 1] },
  eid_fitr: { title: 'Ураза-байрам', icon: '🌙', season: 'eid_fitr', tradition: 'islam' },
  eid_adha: { title: 'Курбан-байрам', icon: '🌙', season: 'eid_adha', tradition: 'islam' },
  xmas_orthodox: { title: 'Рождество (7 января)', icon: '⭐', fixed: [1, 7] },
  xmas_western: { title: 'Рождество (25 декабря)', icon: '⭐', fixed: [12, 25] },
  easter_orthodox: { title: 'Пасха (православная)', icon: '🥚', easter: 'orthodox' },
  easter_western: { title: 'Пасха (западная)', icon: '🥚', easter: 'western' },
};
const LIMITS = { people: { free: 10, premium: 200 }, batch: { free: 5, premium: 200 } };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const validDay = (d, m, y = 2000) => Number.isInteger(d) && Number.isInteger(m) && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y || 2000, m, 0)).getUTCDate();

function validatePerson(b) {
  const name = clean(b.name, 60);
  if (name.length < 1) return { error: 'Как зовут?' };
  const relation = RELATIONS[b.relation] ? b.relation : 'other';
  let bday = null;
  if (b.bday_day || b.bday_month) {
    const d = Number(b.bday_day), m = Number(b.bday_month), y = b.bday_year ? Number(b.bday_year) : null;
    if (y !== null && !(Number.isInteger(y) && y >= 1900 && y <= new Date().getFullYear())) return { error: 'Год рождения: от 1900 до текущего' };
    if (!validDay(d, m, y || 2000)) return { error: 'Такой даты нет' };
    bday = { day: d, month: m, year: y };
  }
  const dates = [];
  for (const x of (Array.isArray(b.dates) ? b.dates : []).slice(0, 5)) {
    const label = clean(x.label, 40), d = Number(x.day), m = Number(x.month), y = x.year ? Number(x.year) : null;
    if (!label || !validDay(d, m, y || 2000) || (y !== null && !(y >= 1900 && y <= 2100))) return { error: 'Проверьте свои даты: нужны название, день и месяц' };
    dates.push({ label, day: d, month: m, year: y });
  }
  const holidays = [...new Set((Array.isArray(b.holidays) ? b.holidays : []).filter((h) => HOLIDAYS[h]))];
  return { person: { name, relation, bday, dates, holidays, notes: clean(b.notes, 300) || null, handle: clean(b.handle, 40) || null } };
}

// ---------- ближайшие поводы ----------
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 86400000);
// следующая дата «день.месяц» начиная с сегодня (29 февраля в невисокосный год — 28-го)
function nextYearly(day, month, now) {
  for (const y of [now.getFullYear(), now.getFullYear() + 1]) {
    const last = new Date(y, month, 0).getDate();
    const d = new Date(y, month - 1, Math.min(day, last));
    if (daysBetween(now, d) >= 0) return d;
  }
  return null;
}
// следующий день праздника (по календарям — перебором дней вперёд, с кэшем на год)
const holidayCache = new Map();
function nextHoliday(key, now) {
  const h = HOLIDAYS[key];
  if (h.fixed) return nextYearly(h.fixed[1], h.fixed[0], now);
  if (h.easter) {
    for (const y of [now.getFullYear(), now.getFullYear() + 1]) {
      const d = h.easter === 'orthodox' ? Seasons.easterOrthodox(y) : Seasons.easterWestern(y);
      if (daysBetween(now, d) >= 0) return d;
    }
  }
  if (h.season) {
    const ck = key + ':' + startOfDay(now).toISOString().slice(0, 10);
    if (holidayCache.has(ck)) return holidayCache.get(ck);
    for (let i = 0; i < 400; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      const ev = Seasons.activeEvents(d, { tradition: h.tradition, seasonal: false });
      if (ev.some((e) => e.id === h.season)) {
        // первый день праздника: если сегодня уже второй-третий день — всё равно повод
        holidayCache.set(ck, d);
        return d;
      }
    }
  }
  return null;
}
// people: [{ id, name, relation, bday, dates, holidays }]. Возвращает поводы на horizon дней вперёд, по дате.
function upcoming(people, { now = new Date(), horizon = 60 } = {}) {
  const out = [];
  const byHoliday = new Map();
  for (const p of people) {
    if (p.bday) {
      const d = nextYearly(p.bday.day, p.bday.month, now);
      const left = daysBetween(now, d);
      if (left <= horizon) out.push({ kind: 'birthday', key: 'birthday', icon: '🎂', title: 'День рождения', date: d, daysLeft: left, people: [p], age: p.bday.year ? d.getFullYear() - p.bday.year : null });
    }
    for (const x of p.dates || []) {
      const d = nextYearly(x.day, x.month, now);
      const left = daysBetween(now, d);
      if (left <= horizon) out.push({ kind: 'date', key: 'date', icon: '💞', title: x.label, date: d, daysLeft: left, people: [p], years: x.year ? d.getFullYear() - x.year : null });
    }
    for (const h of p.holidays || []) (byHoliday.get(h) || byHoliday.set(h, []).get(h)).push(p);
  }
  for (const [key, list] of byHoliday) {
    const d = nextHoliday(key, now);
    if (!d) continue;
    const left = daysBetween(now, d);
    if (left <= horizon) out.push({ kind: 'holiday', key, icon: HOLIDAYS[key].icon, title: HOLIDAYS[key].title, date: d, daysLeft: left, people: list });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.title.localeCompare(b.title));
}
const reminderLevel = (daysLeft) => (daysLeft === 0 ? 'today' : daysLeft === 1 ? 'tomorrow' : daysLeft <= 7 ? 'week' : null);

// ---------- тексты поздравлений ----------
const ageWord = (n) => { const a = n % 100, b = n % 10; return a >= 11 && a <= 14 ? 'лет' : b === 1 ? 'год' : b >= 2 && b <= 4 ? 'года' : 'лет'; };
const WISHES = [
  'Желаю здоровья, тепла и света, а ещё — побольше поводов улыбаться!',
  'Желаю, чтобы каждый день приносил радость, а рядом всегда были любимые люди!',
  'Желаю сил на всё задуманное, удачи в делах и спокойствия на душе!',
  'Желаю ярких впечатлений, исполнения желаний и уютных вечеров с близкими!',
  'Желаю вдохновения, крепкого здоровья и чтобы мечты сбывались без задержек!',
];
function greeting({ occasion, person, age = null, years = null, holidayKey = null, from = null }, variant = 0) {
  const rel = RELATIONS[person.relation] || RELATIONS.other;
  const hello = rel.word ? `${rel.word.charAt(0).toUpperCase() + rel.word.slice(1)}!` : `${person.name}!`;
  const wish = WISHES[Math.abs(variant) % WISHES.length];
  let body;
  if (occasion === 'birthday') {
    body = age ? `С днём рождения! ${age} ${ageWord(age)} — прекрасный возраст. ${wish}` : `С днём рождения! ${wish}`;
  } else if (occasion === 'date') {
    body = years ? `Поздравляю: ${years} ${ageWord(years)} — это важно! ${wish}` : `Поздравляю с этим днём! ${wish}`;
  } else {
    const h = HOLIDAYS[holidayKey];
    const special = { newyear: 'С Новым годом! Пусть он будет добрым и щедрым на хорошее.', march8: 'С 8 Марта! Весны, цветов и нежности.', navruz: 'С Наврузом! Пусть весна обновит силы и принесёт достаток в дом.',
      eid_fitr: 'Рамазан хайит муборак! С праздником Ураза-байрам! Пусть Всевышний примет ваш пост и молитвы.', eid_adha: 'Курбан хайит муборак! С праздником Курбан-байрам! Мира и благополучия вашему дому.',
      xmas_orthodox: 'С Рождеством Христовым! Света и мира в доме.', xmas_western: 'С Рождеством! Тепла и чудес.', easter_orthodox: 'Христос воскресе! Светлой Пасхи!', easter_western: 'Счастливой Пасхи!',
      feb23: 'С 23 Февраля! Сил, мужества и надёжных друзей рядом.', victory: 'С Днём памяти и Победы. Мира нам всем.', teachers: 'С Днём учителя! Спасибо за знания и терпение.' }[holidayKey];
    body = `${special || `С праздником: ${h?.title || ''}!`} ${wish}`;
  }
  return `${hello}\n${body}${from ? `\n\nС любовью, ${from}` : ''}`;
}
const TEMPLATES = { confetti: '🎉 Конфетти', balloons: '🎈 Шарики', flowers: '🌸 Цветы', stars: '✨ Звёзды', winter: '❄️ Зима', spring: '🌱 Весна', crescent: '🌙 Полумесяц', minimal: '🤍 Минимал' };
const templateFor = (occasion, holidayKey) => ({ newyear: 'winter', xmas_orthodox: 'winter', xmas_western: 'winter', navruz: 'spring', march8: 'flowers', eid_fitr: 'crescent', eid_adha: 'crescent', easter_orthodox: 'spring', easter_western: 'spring' }[holidayKey] || (occasion === 'birthday' ? 'balloons' : occasion === 'date' ? 'flowers' : 'confetti'));

module.exports = { RELATIONS, HOLIDAYS, LIMITS, TEMPLATES, validatePerson, nextYearly, nextHoliday, upcoming, reminderLevel, greeting, templateFor, daysBetween, clean };
