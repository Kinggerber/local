// «Мои близкие»: проверка ввода, ближайшие поводы, праздники по календарям, тексты поздравлений.
const C = require('../close');
const { assert } = require('./helpers');

let v = C.validatePerson({ name: '  Мама ', relation: 'mom', bday_day: 30, bday_month: 11, bday_year: 1971, holidays: ['navruz', 'hack', 'navruz'], dates: [{ label: 'Свадьба', day: 5, month: 12, year: 1995 }] });
assert(v.person.name === 'Мама' && v.person.bday.year === 1971 && v.person.holidays.join() === 'navruz' && v.person.dates.length === 1, 'человек: имя, день рождения, праздники без повторов и мусора, свои даты');
assert(/Такой даты нет/.test(C.validatePerson({ name: 'X', bday_day: 31, bday_month: 4 }).error) && /Такой даты нет/.test(C.validatePerson({ name: 'X', bday_day: 29, bday_month: 2, bday_year: 2001 }).error), '31 апреля и 29 февраля в невисокосный год — нет');
assert(!C.validatePerson({ name: 'X', bday_day: 29, bday_month: 2 }).error, '29 февраля без года — можно');
assert(/1900/.test(C.validatePerson({ name: 'X', bday_day: 1, bday_month: 1, bday_year: 2999 }).error) && /Как зовут/.test(C.validatePerson({ name: ' ' }).error), 'год и имя проверяются');
assert(C.validatePerson({ name: 'X', relation: 'boss' }).person.relation === 'other', 'неизвестное родство — «другое»');

const now = new Date(2026, 10, 27); // 27 ноября 2026
const ppl = [
  { id: 'm', name: 'Мама', relation: 'mom', bday: { day: 30, month: 11, year: 1971 }, dates: [], holidays: ['newyear', 'navruz', 'eid_fitr'] },
  { id: 'a', name: 'Азиз', relation: 'friend', bday: { day: 27, month: 11, year: null }, dates: [{ label: 'Свадьба', day: 5, month: 12, year: 2020 }], holidays: ['newyear'] },
  { id: 'l', name: 'Лейла', relation: 'sister', bday: { day: 29, month: 2, year: 2000 }, dates: [], holidays: [] },
];
const up = C.upcoming(ppl, { now, horizon: 60 });
const ids = up.map((u) => `${u.daysLeft}:${u.key}:${u.people.map((p) => p.id).join('')}`);
assert(ids[0] === '0:birthday:a' && ids[1] === '3:birthday:m' && up[1].age === 55, 'день рождения сегодня и через 3 дня, возраст');
assert(up.find((u) => u.key === 'date').years === 6 && up.find((u) => u.key === 'date').daysLeft === 8, 'своя дата: годовщина 6 лет');
assert(up.find((u) => u.key === 'newyear').people.length === 2 && up.find((u) => u.key === 'newyear').daysLeft === 35, 'Новый год: все, кто отмечает, вместе');
assert(!up.some((u) => u.key === 'navruz'), 'Навруз дальше горизонта');
const far = C.upcoming(ppl, { now, horizon: 400 });
assert(far.find((u) => u.key === 'navruz').date.getMonth() === 2 && far.find((u) => u.key === 'navruz').date.getDate() === 21, 'Навруз 21 марта');
const eid = far.find((u) => u.key === 'eid_fitr').date;
assert(eid.getFullYear() === 2027 && eid.getMonth() === 2 && eid.getDate() >= 8 && eid.getDate() <= 11, 'Ураза-байрам 2027 по лунному календарю (около 9–10 марта)');
const leila = far.find((u) => u.people[0].id === 'l');
assert(leila.date.getMonth() === 1 && leila.date.getDate() === 28 && leila.age === 27, 'родилась 29 февраля — в обычный год поздравляем 28-го');
assert(C.reminderLevel(0) === 'today' && C.reminderLevel(1) === 'tomorrow' && C.reminderLevel(6) === 'week' && C.reminderLevel(20) === null, 'когда напоминать');
const ny = C.nextHoliday('easter_orthodox', new Date(2027, 0, 1));
assert(ny.getMonth() === 4 && ny.getDate() === 2, 'православная Пасха 2027 — 2 мая');

let t = C.greeting({ occasion: 'birthday', person: ppl[0], age: 55, from: 'Лена' }, 1);
assert(t.startsWith('Мамочка!') && /55 лет/.test(t) && /Желаю, чтобы/.test(t) && /С любовью, Лена/.test(t), 'поздравление маме с возрастом и подписью');
assert(/21 год/.test(C.greeting({ occasion: 'birthday', person: ppl[2], age: 21 })) && /22 года/.test(C.greeting({ occasion: 'birthday', person: ppl[2], age: 22 })) && /11 лет/.test(C.greeting({ occasion: 'birthday', person: ppl[2], age: 11 })), 'склонение: год, года, лет');
assert(/Навруз/.test(C.greeting({ occasion: 'holiday', holidayKey: 'navruz', person: ppl[1] })) && /хайит/.test(C.greeting({ occasion: 'holiday', holidayKey: 'eid_adha', person: ppl[1] })), 'праздничные тексты');
assert(C.greeting({ occasion: 'birthday', person: ppl[1] }, 0) !== C.greeting({ occasion: 'birthday', person: ppl[1] }, 1), 'варианты текста разные');
assert(C.templateFor('holiday', 'newyear') === 'winter' && C.templateFor('holiday', 'eid_fitr') === 'crescent' && C.templateFor('birthday') === 'balloons', 'дизайн под повод');
console.log('CLOSE UNIT: все проверки пройдены');
