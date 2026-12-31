// Кто во что одет на «Большой карте»: место, погода, время года, праздник. Рисует одежду wear.mjs, здесь только выбор.
const pick = (a) => a[Math.floor(Math.random() * a.length)], hit = (p) => Math.random() < p;
export const DARK = ['#1d2129', '#262b36', '#30343c', '#2b2622', '#23303f'], CALM = ['#4a4038', '#5b6470', '#6f6a5c', '#39506b', '#5d4a3c', '#7b7f86', '#42503f'], BRIGHT = ['#b02a3b', '#1f6bb0', '#1c7a55', '#d08a1f', '#7a3f8f', '#c4577a', '#2a8f98'], LIGHT = ['#e8e4da', '#d9d2c4', '#cfd8e0', '#e7dcd0', '#f2efe8'], NIGHT = ['#111216', '#8f1f4a', '#4b2a7f', '#b8b9c4', '#a3142f', '#16324f', '#c9a14a'];
/** обстановка на улице: big.mjs обновляет температуру и праздник */
export const mood = { temp: 18, party: '', high: false };
const F6 = 'female06', suit = (c) => ({ top: c, low: c });
const COLD = (f) => (hit(0.55) ? { over: { kind: 'jacket', cloth: 'puffer', color: pick(f ? [...CALM, ...BRIGHT, ...LIGHT] : [...DARK, ...DARK, ...CALM, '#1f4d7a', '#7a2630']) } } : { over: { kind: 'coat', cloth: 'plain', color: pick(f ? [...CALM, '#a8324a', '#c9b79c', ...DARK] : [...DARK, ...CALM]) } });
const HAT = () => ({ kind: 'beanie', color: pick([...DARK, ...CALM, '#7a2630', '#e6e2d8']) });
const NATIVE = (f) => (f ? { over: { kind: 'dress', cloth: 'ikat' } } : { over: { kind: 'long', cloth: 'chapan' }, hat: { kind: 'doppi' } });
// кому идёт короткая спортивная форма: у модели нет юбки, жилета и сумки
export const SPORTY = new Set(['female01', 'female05', 'female08', 'female17', 'female09', 'male02', 'male06', 'male08', 'male09', 'male11']);
/** place: street, mosque, church, work, sport, club, uni, shop, wedding, resort. Возвращает описание для wear.dress или null — остаётся как есть */
export function outfit(id, place = 'street', m = mood) {
  const f = /female/.test(id), sport = /sports/.test(id), old = /male(03|05|13|14)$|businessmale07/.test(id) && !f, busy = /business/.test(id); if (/police|security|medical|chef|construction/.test(id)) return null;
  const T = m.temp, fest = m.party;
  if (place === 'mosque') return id === F6 ? { top: pick([...CALM, '#5a3f6b', '#2f5a5a']), low: pick(CALM) } : { ...(hit(0.4) ? { over: { kind: 'coat', cloth: hit(0.25) ? 'chapan' : 'plain', color: '#e9e4d8' } } : {}), ...(hit(0.4) ? { top: pick(LIGHT) } : {}), hat: { kind: 'doppi' } };
  if (id === 'sportsmale01') return null; if (place === 'beach' && T > 22 && !old && SPORTY.has(id)) return f ? { cut: 'one', top: pick(BRIGHT) } : { cut: 'trunks', low: pick(BRIGHT) }; if (place === 'sport' && SPORTY.has(id) && hit(0.7)) return { cut: 'gym', top: pick(BRIGHT), low: pick(DARK) };
  if (place === 'church') return { top: pick([...CALM, ...DARK]) }; if (sport) return hit(0.5) ? { top: pick(BRIGHT) } : null;
  if (place === 'sport') return { top: pick([...BRIGHT, ...DARK]), low: pick(DARK) }; if (place === 'club') return { top: pick(NIGHT), low: pick(['#111216', '#1b1d26', '#23262f']) };
  if (place === 'wedding') return f ? { over: { kind: 'dress', cloth: hit(0.5) ? 'ikat' : 'plain', color: hit(0.5) ? pick(['#7a1f3d', '#1f4f7a', '#2a6b52', '#b08a3a']) : '#fff' } } : suit(pick(DARK));
  if (place === 'work') return busy ? suit(pick(f ? [...DARK, '#5b3a45', '#39506b'] : DARK)) : { top: pick(LIGHT), low: pick(DARK) }; if (place === 'uni') return hit(0.55) ? { top: pick(LIGHT), low: pick(DARK) } : { top: pick([...CALM, ...BRIGHT]) };
  if ((fest === 'navruz' && hit(0.5)) || (fest && hit(0.22))) return f || T < 24 ? NATIVE(f) : { top: pick(LIGHT), hat: { kind: 'doppi' } }; const inside = place === 'shop';
  if (place === 'resort' && T < 14) return { over: { kind: 'jacket', cloth: 'puffer', color: pick(BRIGHT) }, low: pick(DARK), hat: hit(0.7) ? HAT() : null };
  if (id === F6) return { top: pick([...CALM, '#5a3f6b', '#2f5a5a', '#8a5a3f']), low: pick(DARK), ...(T < 8 && !inside ? { over: { kind: 'coat', cloth: 'plain', color: pick(CALM) } } : {}) };
  if (old && T < 20 && hit(T < 12 ? 0.35 : 0.1)) return NATIVE(false); if (f && T > 12 && hit(0.16)) return NATIVE(true);
  if (T < 9) return { ...(hit(inside ? 0.6 : 0.92) ? COLD(f) : {}), low: hit(0.5) ? pick(DARK) : '', hat: !inside && T < 5 && hit(0.4) ? HAT() : old ? { kind: 'doppi' } : null };
  if (T < 17) return hit(0.4) ? { over: { kind: 'jacket', cloth: hit(0.25) ? 'plaid' : 'plain', color: pick([...CALM, ...DARK, '#8a5a3f']) } } : { top: pick([...CALM, ...BRIGHT, ...LIGHT]) };
  if (id === 'female03' && T > 20) return { top: pick([...BRIGHT, ...LIGHT]) }; if (T > 26 && SPORTY.has(id) && hit(0.35)) return { cut: 'tank', top: pick([...LIGHT, ...BRIGHT]) };
  if (f && hit(0.3)) return { over: { kind: 'dress', cloth: hit(0.6) ? 'floral' : 'plain', color: pick(['#ffffff', '#f6e3e0', '#dbe8f2', '#c4577a', '#2a8f98']) } }; return { top: pick(T > 27 ? [...LIGHT, ...LIGHT, ...BRIGHT] : [...LIGHT, ...BRIGHT, ...CALM]), low: hit(0.4) ? pick([...CALM, ...DARK]) : '', hat: !f && T > 27 && hit(0.2) ? { kind: 'cap', color: pick([...DARK, ...LIGHT]) } : null };
}
/** манекен в витрине */
export const dollWear = (job, i, f) => (job === 'dollwed' ? (f ? { over: { kind: 'dress', cloth: 'plain', color: '#ffffff' } } : suit('#1d2129')) : job === 'dollnat' ? NATIVE(f) : f ? pick([{ over: { kind: 'coat', cloth: 'plain', color: '#a8324a' }, low: '#1d2129' }, { over: { kind: 'dress', cloth: 'floral', color: '#ffffff' } }, { top: '#1c7a55', low: '#e8e4da' }]) : pick([{ over: { kind: 'jacket', cloth: 'puffer', color: '#39506b' }, low: '#2b2622' }, { over: { kind: 'jacket', cloth: 'plaid', color: '#b02a3b' }, low: '#23303f' }, suit('#23303f')]));
// в жару — те, у кого короткий рукав; в мороз — без разницы, сверху куртка
// у кого своя летняя одежда: в холод этих людей на улице нет
const SUMMER = new Set(['male01', 'femaleparty02', 'sportsmale01']);
const SHORT = new Set(['female03', 'female13', 'female17', 'male01', 'male12', 'femaleparty02', 'female01', 'female08', 'female05', 'female11', 'female15', 'male08', 'male09', 'male11', 'male16', 'male02', 'male06']);
export const fits = (id, m = mood) => !(m.temp < 20 && SUMMER.has(id)) && (m.temp < 24 || SHORT.has(id) || /business|06$/.test(id) || hit(0.35));
/** какая одежда в комнате: вид места → обстановка */
export const PLACE = { mosque: 'mosque', church: 'church', club: 'club', bar: 'club', sport: 'sport', office: 'work', bank: 'work', gov: 'work', tech: 'work', uni: 'uni', college: 'uni', school: 'uni', edu: 'uni', wedding: 'wedding' };

// ---- гардероб героя ----
const MIX = ['#111216', '#f2efe8', '#39506b', '#7a2630', '#2a6b52', '#c9a14a', '#7a3f8f', '#8a5a3f', '#c4577a', '#1f6bb0'];
/** id → { i: значок, n: название, c: цена в тысячах сумов, at: где продают, w(цвет) → вещи, sex, cols } */
export const ITEMS = {
  top: { i: '👕', n: 'Новый верх', c: 160, at: ['wear', 'mall', 'bazaar', 'sport'], w: (c) => ({ top: c }), cols: MIX }, low: { i: '👖', n: 'Новый низ', c: 260, at: ['wear', 'mall', 'bazaar', 'sport'], w: (c) => ({ low: c }), cols: MIX },
  suit: { i: '🤵', n: 'Костюм', c: 1900, at: ['wear', 'mall', 'wed'], w: (c) => ({ top: c, low: c }), cols: ['#1d2129', '#23303f', '#5b6470', '#f2efe8', '#5d4a3c'] },
  jacket: { i: '🧥', n: 'Лёгкая куртка', c: 480, at: ['wear', 'mall', 'bazaar', 'sport'], w: (c) => ({ over: { kind: 'jacket', cloth: 'plain', color: c } }), cols: MIX }, plaid: { i: '🧥', n: 'Куртка в клетку', c: 420, at: ['wear', 'mall'], w: (c) => ({ over: { kind: 'jacket', cloth: 'plaid', color: c } }), cols: ['#b02a3b', '#39506b', '#42503f', '#c9b79c'] },
  puffer: { i: '🧥', n: 'Пуховик', c: 950, at: ['wear', 'mall', 'bazaar', 'sport'], w: (c) => ({ over: { kind: 'jacket', cloth: 'puffer', color: c } }), cols: MIX }, coat: { i: '🧥', n: 'Пальто', c: 1300, at: ['wear', 'mall'], w: (c) => ({ over: { kind: 'coat', cloth: 'plain', color: c } }), cols: ['#30343c', '#c9b79c', '#5d4a3c', '#a8324a', '#39506b'] },
  chapan: { i: '🥋', n: 'Чапан', c: 850, at: ['bazaar', 'gift', 'tailor'], w: () => ({ over: { kind: 'long', cloth: 'chapan' } }) }, atlas: { i: '👗', n: 'Платье из атласа', c: 650, sex: 'f', at: ['bazaar', 'wear', 'tailor', 'gift'], w: () => ({ over: { kind: 'dress', cloth: 'ikat' } }) },
  floral: { i: '👗', n: 'Платье в цветочек', c: 420, sex: 'f', at: ['wear', 'mall', 'bazaar'], w: (c) => ({ over: { kind: 'dress', cloth: 'floral', color: c } }), cols: ['#ffffff', '#f6d9d6', '#d5e6f4', '#f3e7b8'] }, gown: { i: '👗', n: 'Вечернее платье', c: 1500, sex: 'f', at: ['wear', 'mall', 'wed'], w: (c) => ({ over: { kind: 'dress', cloth: 'plain', color: c } }), cols: ['#111216', '#7a1f3d', '#1f4f7a', '#2a6b52'] },
  bride: { i: '👰', n: 'Свадебное платье', c: 4200, sex: 'f', at: ['wed'], w: () => ({ over: { kind: 'dress', cloth: 'plain', color: '#ffffff' } }) },
  tank: { i: '👚', n: 'Топ без рукавов', c: 130, at: ['wear', 'mall', 'bazaar', 'sport'], w: (c) => ({ cut: 'tank', top: c }), cols: MIX }, gym: { i: '🎽', n: 'Майка и шорты', c: 280, at: ['wear', 'mall', 'bazaar', 'sport'], w: (c) => ({ cut: 'gym', top: c, low: '#1d2129' }), cols: MIX }, swim: { i: '🩱', n: 'Спортивный купальник', c: 390, sex: 'f', beach: true, at: ['mall', 'sport'], w: (c) => ({ cut: 'one', top: c }), cols: MIX }, trunks: { i: '🩳', n: 'Плавки-шорты', c: 240, sex: 'm', beach: true, at: ['mall', 'sport'], w: (c) => ({ cut: 'trunks', low: c }), cols: MIX },
  robe: { i: '🥋', n: 'Домашний халат', c: 320, at: ['wear', 'mall', 'bazaar', 'home'], w: (c) => ({ over: { kind: 'long', cloth: 'plain', color: c } }), cols: ['#f2efe8', '#39506b', '#7a2630', '#2a6b52', '#c4577a'] },
  doppi: { i: '🧢', n: 'Доппи', c: 90, at: ['bazaar', 'gift'], w: () => ({ hat: { kind: 'doppi' } }) }, cap: { i: '🧢', n: 'Кепка', c: 120, at: ['wear', 'mall', 'bazaar', 'sport'], w: (c) => ({ hat: { kind: 'cap', color: c } }), cols: MIX }, beanie: { i: '🧶', n: 'Вязаная шапка', c: 110, at: ['wear', 'mall', 'bazaar', 'sport'], w: (c) => ({ hat: { kind: 'beanie', color: c } }), cols: MIX },
};
export const slot = (id) => (['top', 'low', 'suit'].includes(id) ? id : ['gym', 'swim', 'trunks', 'tank'].includes(id) ? 'suit' : ['doppi', 'cap', 'beanie'].includes(id) ? 'hat' : 'over');
/** надетое: { slot: [id, цвет] } → одно описание */
export function wearing(on, beach = true) { const o = {}; if (ITEMS[on.suit?.[0]]?.beach) { if (!beach) on = { ...on, suit: null }; else on = { suit: on.suit, hat: on.hat }; } for (const k of ['suit', 'top', 'low', 'over', 'hat']) { const q = on[k]; if (q && ITEMS[q[0]]) Object.assign(o, ITEMS[q[0]].w(q[1] || ITEMS[q[0]].cols?.[0])); } return o; }
// одежда для друзей по сети: «over:puffer:3,hat:cap:0» — только номера вещей из этого списка; пляжное — лишь на пляже и только подходящим моделям
export const packWear = (on, beach = false) => ['suit', 'top', 'low', 'over', 'hat'].map((k) => on[k] && ITEMS[on[k][0]] && (beach || !ITEMS[on[k][0]].beach) ? `${k}:${on[k][0]}:${Math.max(0, ITEMS[on[k][0]].cols?.indexOf(on[k][1]) ?? 0)}` : '').filter(Boolean).join(',');
export function readWear(x, who = {}, beach = false) { const on = {}; for (const q of String(x || '').split(',').slice(0, 5)) { const [k, id, c] = q.split(':'), it = Object.hasOwn(ITEMS, id || '') ? ITEMS[id] : null; if (!it || slot(id) !== k || (it.sex && who.sex && it.sex !== who.sex) || (['gym', 'swim', 'trunks', 'tank'].includes(id) && !SPORTY.has(who.id))) continue; on[k] = [id, it.cols?.[+c] || it.cols?.[0] || '']; } return wearing(on, beach); }
export function cleanWear(q) { const own = {}, on = {}, col = (id, c) => (ITEMS[id].cols?.includes(c) ? c : ITEMS[id].cols?.[0] || ''), things = {}; for (const id of Array.isArray(q?.own) ? q.own : []) if (ITEMS[id]) own[id] = 1; for (const k in q?.on || {}) { const v = q.on[k]; if (Array.isArray(v) && own[v[0]] && slot(v[0]) === k) on[k] = [v[0], col(v[0], v[1])]; } for (const k in q?.things || {}) if (GOODS_ALL.has(k) && Number.isInteger(q.things[k]) && q.things[k] > 0) things[k] = Math.min(999, q.things[k]); return { own: Object.keys(own), on, things }; }

// ---- виды магазинов и что в них продают (кроме одежды). Цены — порядок настоящих, в тысячах сумов ----
export const SHOPS = {
  wear: ['👗', 'Одежда'], wed: ['👰', 'Свадебный салон'], shoes: ['👟', 'Обувь'], bags: ['👜', 'Сумки'], jewel: ['💍', 'Украшения и часы'], cosm: ['💄', 'Косметика и парфюмерия'], tech: ['📺', 'Электроника'], phone: ['📱', 'Телефоны и связь'], sport: ['🏀', 'Спорттовары'], kids: ['🧸', 'Детские товары'], toys: ['🧸', 'Игрушки'], home: ['🛋', 'Мебель и дом'], carpet: ['🧶', 'Ковры'], tailor: ['🧵', 'Ателье и ткани'], optic: ['👓', 'Оптика'], books: ['📚', 'Книги и канцтовары'], gift: ['🎁', 'Подарки'], florist: ['💐', 'Цветы'],
  sweets: ['🍰', 'Сладости'], bakery: ['🫓', 'Пекарня'], fast: ['🍔', 'Фастфуд'], pizza: ['🍕', 'Пиццерия'], coffee: ['☕', 'Кофейня'], osh: ['🍛', 'Ошхона и чайхана'],
};
export const GOODS = {
  shoes: [['👟', 'Кроссовки', 650], ['👞', 'Туфли', 720], ['🥾', 'Ботинки', 890]], bags: [['👜', 'Сумка', 540], ['🎒', 'Рюкзак', 380], ['🧳', 'Чемодан', 760]], jewel: [['⌚', 'Часы', 1400], ['📿', 'Серебряный браслет', 480], ['👂', 'Серьги', 900]], cosm: [['🌸', 'Духи', 650], ['💄', 'Помада', 95], ['🧴', 'Крем', 120]],
  tech: [['📺', 'Телевизор', 4200], ['🎧', 'Наушники', 390], ['💻', 'Ноутбук', 6800]], phone: [['🔌', 'Зарядка', 70], ['📱', 'Чехол', 60], ['🎧', 'Наушники', 390]], sport: [['⚽', 'Мяч', 190], ['🏸', 'Ракетки', 260], ['🧘', 'Коврик', 140]], kids: [['🧸', 'Мягкая игрушка', 130], ['🧩', 'Конструктор', 240]], toys: [['🧸', 'Мягкая игрушка', 130], ['🧩', 'Конструктор', 240]],
  home: [['🍲', 'Казан', 420], ['🫖', 'Чайный набор', 180], ['🛏', 'Постельное бельё', 460]], carpet: [['🧶', 'Ковёр', 1900]], optic: [['🕶', 'Солнечные очки', 220]], books: [['📖', 'Книга', 65], ['🖊', 'Набор ручек', 25]], florist: [['🌹', 'Роза', 15], ['💐', 'Букет', 150]], tailor: [['🧵', 'Отрез атласа', 180]], wear: [], wed: [], gift: [['🏺', 'Керамика из Риштана', 160]],
};
const GOODS_ALL = new Set(Object.values(GOODS).flat().map((q) => q[1]));
/** меню: цены — порядок настоящих в городских кафе */
export const EATS = { fast: [['🌯', 'Лаваш', 38, 45], ['🍔', 'Бургер', 32, 40], ['🍗', 'Куриные крылья', 36, 40], ['🌭', 'Хот-дог', 18, 25], ['🍟', 'Картошка фри', 16, 15], ['🥤', 'Газировка', 10, 5]], pizza: [['🍕', 'Пицца', 75, 60], ['🥗', 'Салат', 34, 20], ['🥤', 'Газировка', 10, 5]], coffee: [['☕', 'Капучино', 28, 15], ['☕', 'Американо', 20, 12], ['🍰', 'Чизкейк', 36, 20]], osh: [['🍛', 'Плов', 40, 60], ['🍢', 'Шашлык', 20, 30], ['🥗', 'Ачичук', 12, 10], ['🍵', 'Чайник чая', 6, 10]], sweets: [['🍦', 'Мороженое', 12, 8], ['🍰', 'Кусок торта', 30, 20]], bakery: [['🫓', 'Лепёшка', 5, 12], ['🥐', 'Слойка', 12, 15]] ,
  // сети: у EVOS, Oqtepa Lavash и Feed Up — их собственные блюда и цены (Яндекс Карты, oqtepalavash.uz, feedup.uz, 12.2026); у остальных блюда по профилю сети, цены примерные
  evos: [['🌯', 'Лаваш с говядиной', 38, 50], ['🌯', 'Лаваш с курицей', 35, 45], ['🌶', 'Острый лаваш', 38, 50], ['🥙', 'Мачо лаваш', 59, 70], ['🥙', 'Шаурма с говядиной', 35, 45], ['🍔', 'Гамбургер', 34, 40], ['🍔', 'Чизбургер', 36, 42], ['🍔', 'Даблбургер', 50, 60], ['🍖', 'Донар с говядиной', 59, 65]],
  oqtepa: [['🌯', 'Большой лаваш', 37, 50], ['🌯', 'Куриный большой лаваш', 35, 45], ['🥙', 'Шаурма', 31, 42], ['🍔', 'Гамбургер', 34, 40], ['🍔', 'Биг Бургер', 50, 60], ['🌭', 'Хот-дог', 19, 25], ['🍕', 'Пицца Пепперони', 95, 80], ['🍟', 'Большая картошка фри', 25, 20], ['🥤', 'Газировка', 12, 5], ['🍰', 'Медовик', 18, 20]],
  feedup: [['🌯', 'Мангал-лаваш', 45, 55], ['🥪', 'Клаб-сэндвич', 44, 50], ['🍟', 'Картошка фри', 19, 15], ['🍱', 'Комбо «Андижанча»', 41, 55], ['🍱', 'Комбо «Ферганача»', 37, 50], ['🍱', 'Комбо «Коканд»', 45, 60], ['🍖', 'Мангал-донарчи', 45, 55]],
  chicken: [['🍗', 'Куриные крылья', 36, 40], ['🍗', 'Ведёрко курицы', 98, 90], ['🍔', 'Бургер с курицей', 34, 42], ['🌯', 'Ролл с курицей', 32, 38], ['🍟', 'Картошка фри', 18, 15], ['🥤', 'Газировка', 12, 5]],
  burger: [['🍔', 'Гамбургер', 34, 40], ['🍔', 'Чизбургер', 37, 42], ['🍔', 'Даблбургер', 52, 60], ['🍗', 'Наггетсы', 28, 30], ['🍟', 'Картошка фри', 18, 15], ['🥤', 'Молочный коктейль', 26, 15]],
};
// меню заведения: своё у известных сетей, иначе по виду (фастфуд, пиццерия, кофейня…)
const CHAINS = [[/evos|эвос/i, 'evos'], [/oq ?tepa|октепа/i, 'oqtepa'], [/feed ?up/i, 'feedup'], [/kfc|les ailes|chick|чикен/i, 'chicken'], [/wendy|burger|бургер|max way/i, 'burger']];
export const menuOf = (p) => (p.d === 'fast' && CHAINS.find((q) => q[0].test(p.n || ''))?.[1]) || p.d;
