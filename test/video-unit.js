// Видеолента: разбор ссылок, встраивание, категории, обучение на действиях, порядок ленты.
const V = require('../video');
const { assert } = require('./helpers');

const p = (u) => V.parseUrl(u);
assert(p('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10').id === 'dQw4w9WgXcQ' && p('https://youtu.be/dQw4w9WgXcQ').provider === 'youtube', 'YouTube: обычная и короткая ссылка');
assert(p('https://youtube.com/shorts/dQw4w9WgXcQ').kind === 'short' && p('https://m.youtube.com/watch?v=dQw4w9WgXcQ'), 'YouTube Shorts и мобильная');
assert(p('https://www.tiktok.com/@user.name/video/7301234567890123456?lang=ru').id === '7301234567890123456', 'TikTok');
assert(p('https://www.instagram.com/reel/C1a2B3c4D5e/').kind === 'reel' && p('https://instagram.com/p/C1a2B3c4D5e/').kind === 'p', 'Instagram: reel и пост');
assert(p('https://vimeo.com/76979871').id === '76979871', 'Vimeo');
for (const bad of ['javascript:alert(1)', 'https://evil.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v=<script>', 'https://www.tiktok.com/@a/video/abc', 'не ссылка', 'ftp://youtube.com/watch?v=dQw4w9WgXcQ'])
  assert(!p(bad), 'отклонено: ' + bad);
const y = p('https://youtu.be/dQw4w9WgXcQ');
assert(V.embedUrl({ provider: 'youtube', ext_id: y.id }).startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'YouTube встраивается без cookies');
assert(V.embedUrl({ provider: 'tiktok', ext_id: '123456' }).startsWith('https://www.tiktok.com/player/v1/') && V.embedUrl({ provider: 'instagram', ext_id: 'C1a2B3c4D5e', kind: 'reel' }).endsWith('/embed'), 'TikTok и Instagram: официальные плееры');

assert(V.categorize('Как бегать правильно: урок техники') === 'useful', 'полезное');
assert(V.categorize('Смешной кот прикол 😂') === 'humor', 'юмор');
assert(V.categorize('ТРЭШ кринж шок') === 'trash', 'трэш');
assert(V.categorize('Official video — новая песня') === 'music', 'музыка');
assert(V.categorize('просто видео') === 'other', 'без признаков — разное');
assert(V.topicsOf('Формула-1: обгоны и бег').sort().join() === 'f1,running', 'темы видео из каталога интересов');

// обучение
const now = new Date('2026-11-27T12:00:00Z');
const ev = (kind, category, value = 0, daysAgo = 0, topics = []) => ({ kind, value, category, topics, at: new Date(now - daysAgo * 86400000) });
let a = V.affinity([ev('like', 'humor'), ev('dwell', 'humor', 45), ev('skip', 'trash'), ev('skip', 'trash'), ev('hide', 'trash'), ev('comment', 'useful', 0, 0, ['running'])], now);
assert(a.category.humor === 6 && a.category.trash === -7 && a.category.useful === 2 && a.topic.running === 1.2, 'лайк, досмотр, пропуски, скрытие, комментарий');
assert(V.affinity([ev('like', 'humor', 0, 10)], now).category.humor === 1.5, 'действия остывают: через 10 дней — половина');
assert(V.actionWeight('dwell', 1) < 0 && V.actionWeight('dwell', 300) === 3, 'досмотр: мгновенно — минус, долго — не больше 3');

const vids = [
  { id: 'a', category: 'humor', topics: [], likes: 0, created_at: now },
  { id: 'b', category: 'trash', topics: [], likes: 50, created_at: now },
  { id: 'c', category: 'useful', topics: ['running'], likes: 0, created_at: now },
  { id: 'd', category: 'music', topics: [], likes: 0, created_at: new Date(now - 30 * 86400000) },
  { id: 'e', category: 'humor', topics: [], likes: 0, created_at: now },
];
const ranked = V.rank(vids, { aff: a, interests: { running: 40 }, seen: { e: 30 }, hidden: new Set(['d']), now, explore: false });
assert(ranked[0].id === 'a' && ranked.map((x) => x.id).join() !== '' && !ranked.some((x) => x.id === 'd'), 'любимая категория первой, скрытое убрано');
assert(ranked.findIndex((x) => x.id === 'b') > ranked.findIndex((x) => x.id === 'c'), 'нелюбимый трэш ниже, несмотря на лайки');
assert(ranked.find((x) => x.id === 'e').score < ranked.find((x) => x.id === 'a').score, 'уже просмотренное ниже такого же нового');
assert(ranked[0].why.some((w) => /Юмор/.test(w)) && ranked.find((x) => x.id === 'c').why.some((w) => /Бег/.test(w)), 'объяснение «почему вы это видите»');
const many = Array.from({ length: 20 }, (_, i) => ({ id: 'v' + i, category: i < 15 ? 'humor' : 'science', topics: [], likes: 0, created_at: now }));
const ex = V.rank(many, { aff: { category: { humor: 6 }, topic: {} }, now, random: () => 0.99 });
assert(ex[4].why[0] === 'что-то новое для вас' && ex[4].category === 'science', 'каждое пятое — что-то новое');
// ---- оценка «стоит ли смотреть» ----
assert(V.parseDuration('PT1H2M3S') === 3723 && V.parseDuration('PT8M20S') === 500 && V.parseDuration('PT45S') === 45 && V.parseDuration('x') === null, 'длительность YouTube');
assert(V.fmtNum(1234) === '1,2 тыс' && V.fmtNum(25300) === '25 тыс' && V.fmtNum(1500000) === '1,5 млн' && V.fmtNum(42) === '42', 'числа по-русски');
const none = V.worth({ provider: 'tiktok', url: 'u' });
assert(none.percent === null && none.confidence === 'none' && /Мало данных/.test(none.verdict), 'без данных — честно «мало данных», а не выдуманный процент');
const onlyMatch = V.worth({ provider: 'tiktok', url: 'u', category: 'humor', topics: [] }, { aff: { category: { humor: 5 }, topic: {} } });
assert(onlyMatch.percent === null, 'одно совпадение с интересами без данных о видео — ещё не оценка');
const great = V.worth({ provider: 'youtube', url: 'u', ext_views: 100000, ext_likes: 5000, ext_comments: 500, likes: 8, dislikes: 0, viewers: 6, completion: 0.9 });
const bad = V.worth({ provider: 'youtube', url: 'u', ext_views: 100000, ext_likes: 200, ext_comments: 10, likes: 0, dislikes: 6, viewers: 6, completion: 0.1 });
assert(great.percent >= 85 && great.verdict === 'Стоит посмотреть' && great.confidence === 'high', 'хорошее видео: высокий процент, данных достаточно');
assert(bad.percent < 45 && bad.verdict === 'Можно пропустить', 'плохое видео: можно пропустить');
assert(great.parts.reduce((a, p) => a + p.share, 0) >= 99 && great.parts.every((p) => p.detail && p.label), 'расшифровка: части с весами и пояснениями');
const one = V.worth({ provider: 'vimeo', url: 'u', likes: 0, dislikes: 1 });
assert(one.confidence === 'low', 'один голос — оценка примерная');
const hiddenLikes = V.worth({ provider: 'youtube', url: 'u', ext_views: 5000, ext_likes: null, ext_comments: 40 });
assert(!hiddenLikes.parts.some((p) => p.key === 'source') && /скрыл лайки/.test(hiddenLikes.source.note), 'скрытые лайки: часть не считаем и объясняем');
assert(great.source.facts.join(' ') === '▶ 100 тыс 👍 5 тыс 💬 500' && /дизлайки YouTube не показывает/.test(great.source.note), 'источник: просмотры, лайки, комментарии площадки');
const pers = (aff) => V.worth({ provider: 'youtube', url: 'u', ext_views: 10000, ext_likes: 200, category: 'humor', topics: [] }, { aff: { category: { humor: aff }, topic: {} } }).percent;
assert(pers(6) > pers(0) && pers(0) > pers(-6), 'личное совпадение сдвигает оценку');
const withWatch = V.worth({ provider: 'tiktok', url: 'u', viewers: 3, avg_watch: 30 });
assert(withWatch.parts[0].key === 'watch' && /30 с · 3 зрителя/.test(withWatch.parts[0].detail), 'без длительности — среднее время просмотра');
const r2 = V.rank([{ id: 'x', category: 'humor', topics: [], likes: 0, dislikes: 5, created_at: now }, { id: 'y', category: 'humor', topics: [], likes: 0, dislikes: 0, created_at: now }], { aff: { category: {}, topic: {} }, now, explore: false });
assert(r2[0].id === 'y', 'с дизлайками — ниже в ленте');
console.log('VIDEO UNIT: все проверки пройдены');
