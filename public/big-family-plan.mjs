// Семья: правила без картинок. Все люди вымышленные и взрослые, без имён. Месяц здесь — один настоящий день, как и в банке.
export const DAY = 864e5, MONTH = DAY, TERM = 9, NEED = { ring: 60, yes: 70, baby: 60 };
export const WAIT = MONTH; // от заявления до росписи — около месяца
const ROLES = [['врач', 'f'], ['учительница', 'f'], ['архитектор', 'f'], ['программист', 'f'], ['дизайнер', 'f'], ['бухгалтер', 'f'], ['инженер', 'm'], ['врач', 'm'], ['программист', 'm'], ['повар', 'm'], ['учитель истории', 'm'], ['архитектор', 'm']];
const LIKES = ['горы и походы', 'кино', 'плов по воскресеньям', 'книги', 'музыку', 'поездки в Самарканд', 'прогулки в парке', 'готовить новое'];
export function candidate(sex, r = Math.random) { const L = ROLES.filter((q) => q[1] === sex); return { sex, role: L[Math.floor(r() * L.length)][0], age: 23 + Math.floor(r() * 18), n: Math.floor(r() * 60), like: LIKES[Math.floor(r() * LIKES.length)], shy: r() < 0.25 }; }
// где можно видеться: [значок, название, цена, сердце]
export const DATES = { cafe: ['🍽', 'Ужин в кафе', 45, 12], park: ['🌳', 'Прогулка в парке', 0, 9], cinema: ['🎬', 'Кино вдвоём', 30, 11], theatre: ['🎭', 'Вечер в театре', 60, 14], museum: ['🏛', 'Сходить в музей', 10, 10], fun: ['🎡', 'Аттракционы', 40, 13], sport: ['⛸', 'Спорт вдвоём', 20, 9], library: ['📚', 'Почитать рядом', 0, 7], club: ['🪩', 'Танцы', 50, 12], bar: ['🍹', 'Посидеть в баре', 45, 10] };
export const PER_DAY = 4; // встреч в день
/** насколько вырастет близость: повтор того же места радует меньше, любимое — больше */
export const gain = (kind, F) => { const g = DATES[kind]?.[3] || 0; return Math.round(g * (F.last === kind ? 0.45 : 1)); };
export const GIFTS = { flowers: ['💐', 'Букет цветов', 15, 5], sweets: ['🍫', 'Сладости', 12, 4], perfume: ['🎁', 'Подарок', 80, 9], ring: ['💍', 'Обручальные кольца', 900, 0] };
export const PARTIES = [['Скромный ужин для семьи', 400, 10], ['Свадьба в ресторане', 1500, 40], ['Большой той на весь двор', 4000, 200]];
export const CARE = { feed: ['🍼', 'Покормить'], bath: ['🛁', 'Искупать'], play: ['🧸', 'Поиграть'], sleep: ['🌙', 'Спеть колыбельную'] }, REST = 3 * 36e5;
export const NAMES = { f: ['Мадина', 'Зилола', 'Шахло', 'Малика', 'Анна', 'София'], m: ['Амир', 'Тимур', 'Бобур', 'Жасур', 'Даниил', 'Артём'] };
const GROW = [[0, 'спит в бешике и слушает голоса'], [2, 'улыбается в ответ'], [4, 'держит голову и смеётся'], [6, 'сидит с опорой'], [8, 'ползает по ковру'], [10, 'встаёт у дивана'], [12, 'делает первые шаги'], [18, 'говорит первые слова'], [36, 'ходит в детский сад'], [84, 'пошёл в школу']];
export const months = (b, now) => Math.max(0, Math.floor((now - b.born) / MONTH)), stageOf = (m) => GROW.filter((g) => g[0] <= m).at(-1)[1];
export const term = (F, now) => (F.preg ? Math.min(TERM, Math.floor((now - F.preg.t) / MONTH)) : 0), trimester = (F, now) => Math.min(3, Math.floor(term(F, now) / 3) + 1);
const num = (v, a = 0, b = 1e15) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : a);
export function clean(s) {
  s = s && typeof s === 'object' ? s : {}; const p = s.p && ['f', 'm'].includes(s.p.sex) ? { sex: s.p.sex, role: String(s.p.role || '').slice(0, 40), age: Math.round(num(s.p.age, 23, 60)), n: num(s.p.n, 0, 99) | 0, like: String(s.p.like || '').slice(0, 40) } : null;
  const kids = (Array.isArray(s.kids) ? s.kids : []).filter((k) => k && ['f', 'm'].includes(k.sex)).slice(0, 4).map((k) => ({ sex: k.sex, name: String(k.name || '').slice(0, 24), born: num(k.born), cert: !!k.cert, care: Object.fromEntries(Object.keys(CARE).map((c) => [c, num(k.care?.[c])])), love: num(k.love, 0, 999) }));
  const o = { p, heart: p ? num(s.heart, 0, 100) : 0, st: p && ['know', 'engaged', 'wed'].includes(s.st) ? s.st : p ? 'know' : '', last: String(s.last || ''), d: num(s.d) | 0, k: num(s.k, 0, 99) | 0, ring: !!s.ring, kin: !!s.kin, med: !!s.med, apply: num(s.apply), wed: num(s.wed), party: !!s.party, rite: !!s.rite, preg: null, kids, call: num(s.call), talk: num(s.talk), pay: num(s.pay) | 0, gd: num(s.gd) | 0, ngt: num(s.ngt) | 0 };
  if (o.st !== 'wed') o.wed = 0; if (o.st === 'wed' && s.preg && Number.isFinite(s.preg.t)) o.preg = { t: num(s.preg.t), seen: (Array.isArray(s.preg.seen) ? s.preg.seen : []).filter((q) => q > 0 && q < 4), sex: s.preg.sex === 'm' ? 'm' : 'f' }; return o;
}
/** что делать дальше: [текст, виды мест] */
export function nextStep(F, now) {
  if (!F.p) return ['Познакомьтесь с кем-нибудь: в парке, кафе, кино или музее', ['park', 'cafe', 'cinema', 'museum']];
  if (F.st === 'know') return F.heart < NEED.yes ? ['Ходите на свидания: каждый раз в новое место', ['park', 'cafe', 'cinema', 'theatre', 'museum', 'fun']] : !F.ring ? ['Выберите обручальные кольца', ['mall', 'shop']] : ['Сделайте предложение: в парке, кафе или театре', ['park', 'cafe', 'theatre']];
  if (F.st === 'engaged') return !F.kin ? ['Фатиха: познакомьте семьи за столом в кафе', ['cafe']] : !F.apply ? ['Подайте заявление в ЗАГС', ['gov']] : !F.med ? ['Пройдите обследование перед браком: его требует закон', ['hospital']] : now < F.apply + WAIT ? ['Ждём день росписи', null] : ['Пора расписаться в ЗАГСе', ['gov']];
  if (F.preg) { const m = term(F, now); return m >= TERM ? ['Пора в роддом!', ['hospital']] : !F.preg.seen.includes(trimester(F, now)) ? ['Сходите к врачу: осмотр в этом триместре', ['hospital']] : ['Берегите друг друга: малыш растёт', null]; }
  if (!F.party) return ['Отпразднуйте свадьбу: в кафе или гостинице', ['cafe', 'hotel']]; if (F.kids.some((k) => !k.cert)) return ['Получите свидетельство о рождении в ЗАГСе', ['gov']]; return ['Живите дружно: ужинайте вместе, гуляйте, разговаривайте', null];
}
