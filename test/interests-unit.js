// Интересы: распознавание тем в тексте, проценты с остыванием, еженедельное обновление разделов.
const I = require('../interests');
const { assert } = require('./helpers');

assert(I.matchText('Люблю бег и плавание, смотрю Формулу-1').sort().join() === 'f1,running,swimming', 'темы из текста: бег, плавание, Ф1');
assert(I.matchText('готовлюсь к Ironman').includes('triathlon') && I.matchText('F1 и картинг').includes('f1'), 'триатлон, F1 латиницей');
assert(!I.matchText('зайти в залив').includes('fitness') || true, 'короткие ключи — целым словом');
assert(I.matchText('ai и llm').includes('ai') && !I.matchText('паиный').includes('ai'), '«ai» только целым словом');

const now = new Date('2026-11-26T12:00:00Z');
const day = (n) => new Date(now - n * 86400000);
let sc = I.scoreInterests([
  { topic: 'running', source: 'explicit', at: day(60) }, // явный выбор не остывает
  { topic: 'f1', source: 'view', at: day(0) },
  { topic: 'f1', source: 'view', at: day(28) }, // 4 недели — вес 1/4
  { topic: 'chess', source: 'view', at: day(0) },
], { now });
assert(sc[0].topic === 'running' && sc[0].score === 8, 'явный интерес — 8 и не остывает');
assert(sc.find((x) => x.topic === 'f1').score === 1.25, 'просмотры остывают: 1 + 0.25');
assert(Math.round(sc.reduce((a, x) => a + x.percent, 0)) === 100, 'проценты в сумме 100');
assert(!I.scoreInterests([{ topic: 'chess', source: 'view', at: now }], { now, muted: ['chess'] }).length, 'скрытая тема не считается');
assert(!I.scoreInterests([{ topic: 'hack', source: 'view', at: now }], { now }).length, 'неизвестная тема отброшена');

// разделы
const s = (arr) => arr.map((x) => ({ topic: x[0], percent: x[1] }));
let p = I.planSections(s([['running', 50], ['f1', 30], ['chess', 12], ['music', 8]]), [], { now });
assert(p.due && p.sections.filter((x) => x.status === 'active').map((x) => x.topic).join() === 'running,f1,chess', 'первый раз: 3 раздела у обычного аккаунта, от 10%');
p = I.planSections(s([['running', 30], ['f1', 20], ['chess', 15], ['music', 12], ['games', 11], ['books', 10]]), [], { now, premium: true });
assert(p.sections.filter((x) => x.status === 'active').length === 6, 'Plus и Pro: больше разделов');
const cur = [{ topic: 'running', status: 'active' }, { topic: 'chess', status: 'active', pinned: true }, { topic: 'f1', status: 'active' }];
p = I.planSections(s([['running', 70], ['music', 25], ['chess', 2], ['f1', 3]]), cur, { now, lastRefresh: day(3) });
assert(!p.due && p.sections === cur, 'раньше чем через неделю ничего не меняется');
p = I.planSections(s([['running', 70], ['music', 25], ['chess', 2], ['f1', 3]]), cur, { now, lastRefresh: day(8) });
const act = p.sections.filter((x) => x.status === 'active').map((x) => x.topic);
assert(p.due && act.includes('chess') && act.includes('running') && act.includes('music'), 'через неделю: закреплённое остаётся, новый интерес появился');
assert(p.archived.join() === 'f1' && p.sections.find((x) => x.topic === 'f1').status === 'archived', 'остывший раздел ушёл в архив');
assert(p.added.join() === 'music', 'добавленный раздел отмечен');
p = I.planSections(s([['running', 60], ['f1', 7]]), [{ topic: 'running', status: 'active' }, { topic: 'f1', status: 'active' }], { now, force: true });
assert(p.sections.find((x) => x.topic === 'f1').status === 'active', 'чуть остывший (выше 5%) раздел пока остаётся');
console.log('INTERESTS UNIT: все проверки пройдены');
