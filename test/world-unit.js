// 3D: настройки аватара, аксессуары, сияние, предметы комнаты.
const W = require('../world3d');
const I = require('../interests');
const { assert } = require('./helpers');

let v = W.validateAvatar({ skin: W.SKIN[3], hair: 'curly', hairColor: '#FF0000', top: 'red', pose: 'dance', accessories: ['running', 'music', 'music'] });
assert(v.avatar.skin === W.SKIN[3] && v.avatar.hair === 'curly' && v.avatar.hairColor === '#ff0000' && v.avatar.top === W.DEFAULT_AVATAR.top && v.avatar.pose === 'dance', 'аватар: цвета только #rrggbb, остальное по умолчанию');
assert(v.avatar.accessories.join() === 'running,music', 'аксессуары без повторов');
assert(/не больше 2/.test(W.validateAvatar({ accessories: ['running', 'music', 'pets'] }).error) && !W.validateAvatar({ accessories: ['running', 'music', 'pets'] }, { premium: true }).error, 'аксессуары: 2 у обычного, до 5 в Plus и Pro');
assert(W.validateAvatar({ accessories: ['<script>', 'running'] }).avatar.accessories.join() === 'running', 'неизвестные аксессуары отброшены');
{ const v = W.validateAvatar({ skin: 'url(x)', hair: 'mohawk', pose: 'fly' }).avatar; assert(v.skin === W.DEFAULT_AVATAR.skin && v.hair === W.DEFAULT_AVATAR.hair && v.pose === W.DEFAULT_AVATAR.pose, 'тон кожи — только цвет #rrggbb; причёски и позы — из списка'); }
for (const t of Object.keys(W.ACCESSORIES)) assert(I.BY_ID[t], 'аксессуар соответствует теме интересов: ' + t);
assert(W.suggestAccessories([{ topic: 'f1' }, { topic: 'chess' }, { topic: 'nope' }]).join() === 'f1,chess', 'подсказка аксессуаров по интересам');
assert(W.aura(1).tier === 'none' && W.aura(3).tier === 'blue' && W.aura(15).tier === 'gold' && W.aura(40).tier === 'legend', 'сияние растёт с уровнем');

assert(W.sceneFor('running') === 'stadium' && W.sceneFor('f1') === 'racetrack' && W.sceneFor('coding') === 'office' && W.sceneFor('pets') === 'lounge', 'сцены комнат по темам');
let r = W.validateItems([{ type: 'plant', x: 100, z: -3.333, rot: 405 }, { type: 'sofa', x: 'abc', z: 1, color: '#ABCDEF' }]);
assert(r.items[0].x === 8.5 && r.items[0].z === -3.33 && r.items[0].rot === 45 && r.items[1].x === 0 && r.items[1].color === '#abcdef' && r.items[0].color === null, 'предметы: внутри комнаты, угол 0–359, цвет');
assert(/Неизвестный/.test(W.validateItems([{ type: 'bomb', x: 0, z: 0 }]).error), 'неизвестный предмет отклонён');
assert(/не больше 6/.test(W.validateItems(Array(7).fill({ type: 'cube' })).error) && W.validateItems(Array(7).fill({ type: 'cube' }), { premium: true }).items.length === 7, 'предметов: 6 у обычного, до 30 в Plus и Pro');
assert(W.validateItems('nope').error, 'нужен список');
console.log('WORLD UNIT: все проверки пройдены');
