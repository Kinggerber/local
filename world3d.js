// 3D: настройки аватара, аксессуары по интересам, комнаты интересов и предметы в них. Чистые функции.
const I = require('./interests');

const SKIN = ['#f5d0b5', '#e8b796', '#c98f6b', '#a86b4a', '#7a4a30', '#4f2f1f'];
const HAIR_STYLES = { short: 'Короткая', long: 'Длинная', bun: 'Пучок', curly: 'Кудри', bald: 'Без волос', cap: 'Кепка' };
const POSES = { idle: 'Стоит', wave: 'Машет', dance: 'Танцует', run: 'Бежит', think: 'Думает' };
const hex = (x, fb) => (/^#[0-9a-f]{6}$/i.test(String(x)) ? String(x).toLowerCase() : fb);

// Аксессуар по интересу: что надеть или поставить рядом
const ACCESSORIES = {
  running: { icon: '🏃', title: 'Повязка и кроссовки' }, swimming: { icon: '🏊', title: 'Очки и шапочка' }, triathlon: { icon: '🏅', title: 'Медаль финишера' },
  cycling: { icon: '🚴', title: 'Велошлем' }, football: { icon: '⚽', title: 'Мяч' }, f1: { icon: '🏎️', title: 'Гоночный шлем' },
  fitness: { icon: '💪', title: 'Гантель' }, yoga: { icon: '🧘', title: 'Коврик' }, hiking: { icon: '🥾', title: 'Рюкзак' },
  chess: { icon: '♟️', title: 'Шахматный конь' }, games: { icon: '🎮', title: 'Геймпад' }, music: { icon: '🎧', title: 'Наушники' },
  cinema: { icon: '🍿', title: 'Попкорн' }, books: { icon: '📚', title: 'Книга' }, travel: { icon: '🧳', title: 'Чемодан' },
  food: { icon: '👨‍🍳', title: 'Колпак шефа' }, cars: { icon: '🔑', title: 'Модель машины' }, home: { icon: '🪴', title: 'Растение' },
  ai: { icon: '🤖', title: 'Робот-помощник' }, coding: { icon: '💻', title: 'Ноутбук' }, design: { icon: '🎨', title: 'Берет художника' },
  photo: { icon: '📷', title: 'Фотоаппарат' }, business: { icon: '👔', title: 'Галстук' }, science: { icon: '🔬', title: 'Защитные очки' },
  fashion: { icon: '🕶️', title: 'Тёмные очки' }, pets: { icon: '🐱', title: 'Кот рядом' },
};
const LIMITS = { accessories: { free: 2, premium: 5 }, items: { free: 6, premium: 30 } };

// «Мой мир»: модель персонажа и питомец (список совпадает с public/world.mjs и файлами в public/models)
const BODIES = ['worker', 'rogue', 'm_hoodie', 'm_farmer', 'm_casual', 'm_beach', 'm_adventurer', ...['male', 'female'].flatMap((g) => 'abcdef'.split('').map((c) => `mini_${g}_${c}`)), 'w_casual', 'w_formal', 'w_suit', 'w_punk', 'w_adventurer', 'w_medieval', 'w_worker', 'w_scifi', 'w_soldier', 'w_witch'];
const BUILDS = ['slim', 'normal', 'athletic', 'heavy'];
const PETS = ['cat', 'shiba', 'pug', 'husky', 'fox', 'none'];
const DEFAULT_AVATAR = { skin: SKIN[1], hair: 'short', hairColor: '#3b2416', top: '#2b5cff', bottom: '#1f2937', shoes: '#f2542d', pose: 'wave', accessories: [], eyes: '#1f2937' };

function validateAvatar(input = {}, { premium = false } = {}) {
  const max = LIMITS.accessories[premium ? 'premium' : 'free'];
  const acc = [...new Set((Array.isArray(input.accessories) ? input.accessories : []).filter((a) => ACCESSORIES[a]))];
  if (acc.length > max) return { error: `Аксессуаров не больше ${max}${premium ? '' : '. В Plus и Pro — до 5.'}` };
  return {
    avatar: {
      skin: hex(input.skin, DEFAULT_AVATAR.skin), // любой тон: из палитры или подобранный по своему фото
      hair: HAIR_STYLES[input.hair] ? input.hair : DEFAULT_AVATAR.hair,
      hairColor: hex(input.hairColor, DEFAULT_AVATAR.hairColor),
      top: hex(input.top, DEFAULT_AVATAR.top),
      bottom: hex(input.bottom, DEFAULT_AVATAR.bottom),
      shoes: hex(input.shoes, DEFAULT_AVATAR.shoes),
      eyes: hex(input.eyes, DEFAULT_AVATAR.eyes),
      pose: POSES[input.pose] ? input.pose : DEFAULT_AVATAR.pose,
      body: BODIES.includes(input.body) ? input.body : 'worker',
      pet: PETS.includes(input.pet) ? input.pet : 'cat',
      height: Number.isFinite(Number(input.height)) ? Math.max(150, Math.min(200, Math.round(Number(input.height)))) : 175,
      build: BUILDS.includes(input.build) ? input.build : 'normal',
      accessories: acc,
    },
  };
}
// Подсказка: аксессуары по самым сильным интересам (сами интересы наружу не уходят — человек выбирает, что надеть)
const suggestAccessories = (scores, n = 6) => scores.map((s) => s.topic).filter((t) => ACCESSORIES[t]).slice(0, n);
// Сияние по уровню: чем выше уровень, тем ярче
function aura(level = 1) {
  if (level >= 30) return { tier: 'legend', color: '#f59e0b', title: 'Яркое сияние' };
  if (level >= 15) return { tier: 'gold', color: '#facc15', title: 'Золотое сияние' };
  if (level >= 7) return { tier: 'violet', color: '#a855f7', title: 'Фиолетовое сияние' };
  if (level >= 3) return { tier: 'blue', color: '#38bdf8', title: 'Голубое сияние' };
  return { tier: 'none', color: null, title: 'Сияние появится с 3 уровня' };
}

// ---------- комнаты ----------
// Сцена комнаты по теме; остальные темы — общая комната со значком темы
const SCENES = { running: 'stadium', triathlon: 'stadium', football: 'stadium', cars: 'garage', f1: 'racetrack', swimming: 'pool', music: 'stage',
  games: 'gamer', books: 'library', coding: 'office', ai: 'office', business: 'office', science: 'office' };
const sceneFor = (topic) => SCENES[topic] || 'lounge';
// Предметы, которые можно поставить в комнату
const ITEMS = {
  plant: { icon: '🪴', title: 'Растение' }, lamp: { icon: '💡', title: 'Торшер' }, sofa: { icon: '🛋️', title: 'Диван' }, table: { icon: '🪵', title: 'Столик' },
  trophy: { icon: '🏆', title: 'Кубок' }, rug: { icon: '🟥', title: 'Ковёр' }, shelf: { icon: '📚', title: 'Полка' }, tv: { icon: '📺', title: 'Экран' },
  speaker: { icon: '🔊', title: 'Колонка' }, cube: { icon: '🧊', title: 'Неоновый куб' }, flag: { icon: '🚩', title: 'Флаг' }, ball: { icon: '⚽', title: 'Мяч' },
  poster: { icon: '🖼️', title: 'Постер' }, chair: { icon: '🪑', title: 'Кресло' }, bike: { icon: '🚲', title: 'Велосипед' },
};
const ROOM_HALF = 9; // комната 18×18
function validateItems(items, { premium = false } = {}) {
  if (!Array.isArray(items)) return { error: 'Нужен список предметов' };
  const max = LIMITS.items[premium ? 'premium' : 'free'];
  if (items.length > max) return { error: `Предметов в комнате не больше ${max}${premium ? '' : '. В Plus и Pro — до 30.'}` };
  const clamp = (v) => Math.max(-ROOM_HALF + 0.5, Math.min(ROOM_HALF - 0.5, Math.round(Number(v) * 100) / 100 || 0));
  const out = [];
  for (const it of items) {
    if (!ITEMS[it?.type]) return { error: 'Неизвестный предмет' };
    out.push({ type: it.type, x: clamp(it.x), z: clamp(it.z), rot: Math.round((((Number(it.rot) || 0) % 360) + 360) % 360), color: hex(it.color, null) });
  }
  return { items: out };
}
const topicOk = (t) => !!I.BY_ID[t];

module.exports = { BUILDS, BODIES, PETS, SKIN, HAIR_STYLES, POSES, ACCESSORIES, LIMITS, DEFAULT_AVATAR, validateAvatar, suggestAccessories, aura, SCENES, sceneFor, ITEMS, validateItems, ROOM_HALF, topicOk };
