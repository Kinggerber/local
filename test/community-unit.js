// Правила профиля и клубов без сервера.
const C = require('../community');
const { assert } = require('./helpers');

let r = C.validateProfile({ avatar_emoji: '🦊', avatar_color: 'violet', bio: '  Люблю   промпты  ' });
assert(r.errors.length === 0 && r.profile.bio === 'Люблю промпты' && r.profile.avatar_emoji === '🦊', 'профиль без личных данных сохраняется без согласия');
r = C.validateProfile({ avatar_emoji: '<script>', avatar_color: 'hacker' });
assert(r.profile.avatar_emoji === '🙂' && r.profile.avatar_color === 'blue', 'неизвестный аватар и цвет заменяются на стандартные');
r = C.validateProfile({ work: 'Яндекс, аналитик' });
assert(r.errors.some((e) => /согласие/.test(e)), 'личные данные без согласия не сохраняются');
r = C.validateProfile({ work: 'Яндекс, аналитик', consent: true });
assert(r.errors.length === 0 && r.profile.visibility.work === 'friends', 'с согласием сохраняются, видимость по умолчанию: друзья');
r = C.validateProfile({ emoji_status: '👑' });
assert(r.errors.some((e) => /Plus и Pro/.test(e)) && r.profile.emoji_status === null, 'эмодзи-статус только с подпиской');
r = C.validateProfile({ emoji_status: '👑' }, { premium: true });
assert(r.profile.emoji_status === '👑', 'у подписчика эмодзи-статус сохраняется');
r = C.validateProfile({ interests: 'игры, музыка, игры, ' + 'x'.repeat(40) + ', a, b, c, d, e, f, g', consent: true });
assert(r.profile.interests.length === 8 && r.profile.interests[0] === 'игры' && r.profile.interests[2].length === 24, 'увлечения: без повторов, до 8, каждое до 24 символов');

const p = {
  avatar_emoji: '🦊', avatar_color: 'blue', bio: 'hi', status: 'ищу работу', work: 'Яндекс', education: 'МГУ', city: 'Москва',
  visibility: { status: 'everyone', work: 'friends', education: 'me', city: 'everyone' },
};
const other = C.visibleProfile(p, 'other');
const friend = C.visibleProfile(p, 'friend');
const self = C.visibleProfile(p, 'self');
assert(other.status && !other.work && !other.education && other.city, 'посторонний видит только поля «все»');
assert(friend.work && !friend.education, 'друг видит поля «все» и «друзья»');
assert(self.education, 'владелец видит всё');
assert(C.badgeFor('pro', null) === '💎' && C.badgeFor('plus', '🎮') === '🎮' && C.badgeFor('free', null) === null, 'значок: эмодзи-статус или значок тарифа');

let c = C.validateClub({ name: 'МГУ им. Ломоносова', kind: 'university' });
assert(c.club && c.club.emoji === '🎓' && c.club.slugBase === 'мгу-им-ломоносова', `клуб вуза: адрес ${c.club?.slugBase}`);
c = C.validateClub({ name: 'ab', kind: 'university' });
assert(/от 3/.test(c.error), 'слишком короткое название клуба');
c = C.validateClub({ name: 'Клуб', kind: 'secret' });
assert(/Тип клуба/.test(c.error), 'неизвестный тип клуба');

console.log('COMMUNITY UNIT: все проверки пройдены');
