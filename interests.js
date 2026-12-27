// Интересы: каталог тем, подсчёт процента интереса по сигналам и еженедельное обновление разделов.
// Чистые функции: всё, что зависит от времени, получает now параметром (так проще тестировать).

const T = (id, icon, title, keywords, outdoor = false) => ({ id, icon, title, keywords, outdoor });
const TOPICS = [
  T('running', '🏃', 'Бег', ['бег', 'бега', 'бегаю', 'бегун', 'бегов', 'пробежк', 'марафон', 'running', 'run', 'трейл', 'полумарафон'], true),
  T('swimming', '🏊', 'Плавание', ['плаван', 'бассейн', 'плаваю', 'swim'], false),
  T('triathlon', '🏅', 'Триатлон', ['триатлон', 'ironman', 'айронмен', 'triathlon'], true),
  T('cycling', '🚴', 'Велоспорт', ['велосипед', 'велоспорт', 'вело', 'cycling', 'bike'], true),
  T('football', '⚽', 'Футбол', ['футбол', 'football', 'soccer'], true),
  T('f1', '🏎️', 'Формула-1', ['формул', 'f1', 'гонк', 'автоспорт', 'motorsport', 'картинг'], false),
  T('fitness', '💪', 'Фитнес', ['фитнес', 'спортзал', 'зал', 'тренажер', 'кроссфит', 'gym', 'fitness', 'качалк'], false),
  T('yoga', '🧘', 'Йога и медитация', ['йога', 'медитац', 'yoga', 'растяжк'], false),
  T('hiking', '🥾', 'Походы и горы', ['поход', 'горы', 'туризм', 'хайкинг', 'hiking', 'альпин'], true),
  T('chess', '♟️', 'Шахматы', ['шахмат', 'chess'], false),
  T('games', '🎮', 'Игры', ['игры', 'игр', 'гейм', 'киберспорт', 'game', 'esports', 'dota', 'cs2'], false),
  T('music', '🎵', 'Музыка', ['музык', 'гитар', 'песн', 'music', 'концерт', 'dj'], false),
  T('cinema', '🎬', 'Кино и сериалы', ['кино', 'фильм', 'сериал', 'movie', 'аниме'], false),
  T('books', '📚', 'Книги', ['книг', 'чтение', 'читаю', 'литератур', 'books'], false),
  T('travel', '✈️', 'Путешествия', ['путешеств', 'travel', 'поездк', 'туризм'], false),
  T('food', '🍜', 'Еда и кулинария', ['кулинар', 'готов', 'рецепт', 'еда', 'кофе', 'food', 'ресторан'], false),
  T('cars', '🚗', 'Автомобили', ['машин', 'автомобил', 'тачк', 'car', 'электромобил', 'тесла', 'tesla'], false),
  T('home', '🏡', 'Дом и уют', ['дом', 'интерьер', 'ремонт', 'квартир', 'уют', 'дача'], false),
  T('ai', '🤖', 'ИИ и нейросети', ['ии', 'нейросет', 'ai', 'промпт', 'chatgpt', 'llm', 'машинное обучение'], false),
  T('coding', '💻', 'Программирование', ['программир', 'код', 'разработ', 'javascript', 'python', 'coding', 'developer'], false),
  T('design', '🎨', 'Дизайн и искусство', ['дизайн', 'рисова', 'искусств', 'design', 'арт', 'иллюстрац'], false),
  T('photo', '📷', 'Фото и видео', ['фото', 'съемк', 'видео', 'photo', 'монтаж'], false),
  T('business', '📈', 'Бизнес и финансы', ['бизнес', 'стартап', 'инвест', 'финанс', 'маркетинг', 'крипт', 'business'], false),
  T('science', '🔬', 'Наука', ['наук', 'физик', 'космос', 'биолог', 'science', 'астроном'], false),
  T('fashion', '👗', 'Мода и стиль', ['мода', 'стиль', 'одежд', 'fashion'], false),
  T('pets', '🐾', 'Питомцы', ['кот', 'кошк', 'собак', 'питом', 'pets'], false),
];
const BY_ID = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');
// Какие темы встречаются в тексте. Короткие ключи (≤3 букв) — только целым словом, длинные — по началу слова.
function matchText(text) {
  const words = norm(text).split(/[^a-zа-я0-9-]+/i).filter(Boolean);
  const found = new Set();
  for (const t of TOPICS) {
    for (const k of t.keywords) {
      const hit = k.length <= 3 ? words.includes(k) : words.some((w) => w.startsWith(k)) || (k.includes(' ') && norm(text).includes(k));
      if (hit) { found.add(t.id); break; }
    }
  }
  return [...found];
}

// Сила сигналов: явный выбор весит больше всего, просмотр — меньше всего
const WEIGHTS = { explicit: 8, profile: 4, club: 3, view: 1, activity: 2 };
const HALF_LIFE_DAYS = 14; // интерес «остывает»: сигнал двухнедельной давности весит вдвое меньше
const STABLE = new Set(['explicit', 'profile']); // то, что человек сам указал, не остывает

// signals: [{ topic, source, weight?, at }], muted: темы, которые человек скрыл
function scoreInterests(signals, { now = new Date(), muted = [] } = {}) {
  const raw = {};
  for (const s of signals) {
    if (!BY_ID[s.topic] || muted.includes(s.topic)) continue;
    const ageDays = Math.max(0, (now - new Date(s.at)) / 86400000);
    const decay = STABLE.has(s.source) ? 1 : Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
    raw[s.topic] = (raw[s.topic] || 0) + (s.weight ?? WEIGHTS[s.source] ?? 1) * decay;
  }
  const total = Object.values(raw).reduce((a, b) => a + b, 0);
  return Object.entries(raw)
    .map(([topic, score]) => ({ topic, score: Math.round(score * 100) / 100, percent: total ? Math.round((score / total) * 1000) / 10 : 0 }))
    .sort((a, b) => b.score - a.score);
}

const REFRESH_DAYS = 7;
const LIMITS = { free: 3, premium: 8 };
const MIN_PERCENT = 10; // меньше — раздел не создаётся
const ARCHIVE_PERCENT = 5; // меньше — раздел уходит в архив

// Пересчёт разделов. current: [{ topic, status: active|archived, pinned }]. Возвращает новый список и что изменилось.
function planSections(scores, current, { premium = false, now = new Date(), lastRefresh = null, force = false } = {}) {
  const due = force || !lastRefresh || now - new Date(lastRefresh) >= REFRESH_DAYS * 86400000;
  if (!due) return { due: false, sections: current, added: [], archived: [] };
  const limit = premium ? LIMITS.premium : LIMITS.free;
  const pct = Object.fromEntries(scores.map((s) => [s.topic, s.percent]));
  const pinned = current.filter((c) => c.pinned && c.status === 'active').map((c) => c.topic);
  const wanted = [...pinned];
  for (const s of scores) {
    if (wanted.length >= limit) break;
    if (!wanted.includes(s.topic) && s.percent >= MIN_PERCENT) wanted.push(s.topic);
  }
  const wasActive = current.filter((c) => c.status === 'active').map((c) => c.topic);
  // остаётся активным: в списке нужных, или ещё не остыл ниже порога архива и есть место
  for (const t of wasActive) if (!wanted.includes(t) && (pct[t] || 0) >= ARCHIVE_PERCENT && wanted.length < limit) wanted.push(t);
  const added = wanted.filter((t) => !wasActive.includes(t));
  const archived = wasActive.filter((t) => !wanted.includes(t));
  const sections = [
    ...wanted.map((t) => ({ topic: t, status: 'active', pinned: pinned.includes(t) })),
    ...current.filter((c) => c.status === 'archived' && !wanted.includes(c.topic)).map((c) => ({ ...c, pinned: false })),
    ...archived.map((t) => ({ topic: t, status: 'archived', pinned: false })),
  ];
  return { due: true, sections, added, archived };
}

module.exports = { TOPICS, BY_ID, matchText, scoreInterests, planSections, WEIGHTS, LIMITS, REFRESH_DAYS, MIN_PERCENT, ARCHIVE_PERCENT };
