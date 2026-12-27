// Батлы в 3D: разбор сцены из ответа, защита от мусора и больших значений, тестовая модель и судья.
const S = require('../scene3d');
const { judged, weightsFor, computeScores } = require('../scoring');
const challenges = require('../challenges');
const { assert } = require('./helpers');

const room = challenges.find((c) => c.slug === 'scene-cozy-room');
assert(challenges.filter((c) => c.kind === 'scene').length === 4 && room.keywords.length === 6, '4 темы 3D-сцен');

const answer = 'Вот сцена:\n```json\n' + JSON.stringify({
  title: 'Комната <b>мечты</b>', sky: '#123', ground: 'red',
  objects: [
    { name: 'Диван', shape: 'box', pos: [0, 0.4, -2], size: [3, 0.8, 1], color: '#7C3AED', metal: 5, anim: 'spin' },
    { name: 'Шар', shape: 'sphere', pos: [999, -5, 'x'], size: [-1, 100, 1], rot: [10, 20, 30], color: '#fff', glow: 'yes' },
    { name: 'Взлом', shape: 'script', pos: [0, 0, 0] },
    'мусор',
  ],
  lights: Array(10).fill({ pos: [0, 5, 0], color: '#ffcc00', power: 99 }),
}) + '\n```\nГотово!';
const sc = S.extractScene(answer);
assert(sc && sc.objects.length === 2 && sc.title === 'Комната мечты', 'неизвестные фигуры и мусор отброшены, теги из названия убраны');
assert(sc.sky === '#112233' && sc.ground === '#334155', 'цвета: короткий #rgb раскрыт, неверный — по умолчанию');
const ball = sc.objects[1];
assert(ball.pos[0] === 20 && ball.pos[1] === -5 && ball.pos[2] === 0 && ball.size[0] === 0.05 && ball.size[1] === 20 && ball.color === '#ffffff' && ball.glow === false, 'координаты и размеры в пределах сцены, glow только true');
assert(sc.objects[0].metal === 1 && sc.objects[0].anim === 'spin' && sc.objects[0].color === '#7c3aed', 'металличность 0..1, анимация из списка');
assert(sc.lights.length === 6 && sc.lights[0].power === 5, 'не больше 6 источников света, яркость до 5');
assert(S.extractScene('просто текст') === null && S.extractScene('```json\n{"objects":[]}\n```') === null && S.extractScene('```json\n{сломан\n```') === null, 'нет сцены — null');
const big = { objects: Array.from({ length: 500 }, (_, i) => ({ shape: 'box', pos: [i % 20, 0, 0] })) };
assert(S.extractScene('```json\n' + JSON.stringify(big) + '\n```').objects.length === S.LIMITS.objects, `не больше ${S.LIMITS.objects} фигур`);
assert(S.extractScene('{"objects":[{"shape":"cone","pos":[1,2,3]}]}').objects[0].shape === 'cone', 'JSON без блока кода тоже читается');

// тестовая модель: подробный промпт — больше деталей темы
const vague = S.extractScene(S.mockScene(['сделай комнату'], room));
const detailed = S.extractScene(S.mockScene(['уютная комната: диван, торшер, книжная полка, ковёр, растение и окно; всё светится и движется'], room));
assert(vague.objects.length < detailed.objects.length && detailed.objects.some((o) => o.glow) && detailed.lights.length, 'подробный промпт — подробнее сцена');
const sv = S.mockScore(vague, room), sd = S.mockScore(detailed, room);
assert(sd.scores.brief_fit === 10 && sv.scores.brief_fit < 3 && /Не хватает/.test(sv.comment), 'тестовый судья: тема раскрыта или чего не хватает');
assert(Object.keys(sd.scores).join() === Object.keys(S.CRITERIA).join() && Object.values(sd.scores).every((v) => v >= 0 && v <= 10), 'оценки 0..10 по четырём критериям');
assert(/Диван: box/.test(S.describe(sc)) && /Фигур: 2/.test(S.describe(sc)), 'описание сцены для судьи');

(async () => {
  const v = await S.judge(room, [{ slot: 'A', scene: detailed }, { slot: 'B', scene: vague }, { slot: 'C', scene: null }], () => {});
  assert(v.mock && v.results.A.score > v.results.B.score && v.results.C.score === 0 && v.results.C.comment === 'Сцены нет.', 'судья: подробная сцена выше, без сцены — 0');
  assert(judged('scene') && judged('free') && !judged('tests') && 'judge' in weightsFor('scene'), 'сцену оценивает судья, как свободную тему');
  const [a] = computeScores([{ slot: 'A', iterations: 1, tokens: 100, best: {}, judge: 80 }], { A: 0, B: 0 }, 'scene');
  assert(a.criteria.judge === 80 && !('correctness' in a.criteria), 'итог: судья вместо тестов');
  console.log('SCENE3D UNIT: все проверки пройдены');
})();
