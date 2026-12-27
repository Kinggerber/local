// Сообщество на настоящем сервере: профиль и видимость, друзья, клубы, чат клуба, значки.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');

const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);

async function user(name, email = `${name}-${sfx}@test.local`) {
  const cookie = await login(email);
  const handle = `${name}-${sfx}`;
  await call(cookie, 'POST', '/api/me', { handle });
  return { cookie, handle };
}
async function call(cookie, method, url, body) {
  const r = await fetch(HTTP + url, {
    method,
    headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}

(async () => {
  const a = await user('cma');
  const b = await user('cmb');

  // --- профиль ---
  let r = await call(a.cookie, 'GET', '/api/me/profile');
  assert(r.ok && r.data.profile.avatar_emoji === '🙂' && r.data.options.avatarEmoji.length >= 10 && !r.data.premium, 'профиль по умолчанию и варианты аватара');
  r = await call(a.cookie, 'POST', '/api/me/profile', { work: 'Яндекс, аналитик' });
  assert(r.status === 400 && /согласие/.test(r.data.error), 'личные данные без согласия не сохраняются');
  r = await call(a.cookie, 'POST', '/api/me/profile', { emoji_status: '👑' });
  assert(r.status === 400 && /Plus и Pro/.test(r.data.error), 'эмодзи-статус без подписки отклонён');
  r = await call(a.cookie, 'POST', '/api/me/profile', {
    avatar_emoji: '🦊', avatar_color: 'violet', bio: 'Промпт-инженер', status: 'ищу команду', work: 'Яндекс, аналитик', education: 'МГУ', city: 'Москва',
    interests: 'игры, музыка', consent: true, visibility: { status: 'everyone', work: 'friends', education: 'me', city: 'everyone', interests: 'everyone' },
  });
  assert(r.ok, 'профиль с личными данными сохранён после согласия');

  // --- что видят другие ---
  let pub = (await call(null, 'GET', `/api/users/${a.handle}`)).data;
  assert(pub.avatar.emoji === '🦊' && pub.profile.bio === 'Промпт-инженер' && pub.profile.status === 'ищу команду' && pub.profile.city === 'Москва', 'гость видит аватар, «о себе» и поля «все»');
  assert(!pub.profile.work && !pub.profile.education && pub.relation === 'other', 'гость не видит поля «друзья» и «только я»');
  const self = (await call(a.cookie, 'GET', `/api/users/${a.handle}`)).data;
  assert(self.relation === 'self' && self.profile.education === 'МГУ', 'владелец видит всё');

  // --- друзья ---
  r = await call(b.cookie, 'POST', '/api/friends', { action: 'request', handle: a.handle });
  assert(r.ok && r.data.relation === 'pending_out', 'заявка в друзья отправлена');
  assert((await call(b.cookie, 'POST', '/api/friends', { action: 'request', handle: a.handle })).status === 400, 'повторная заявка отклонена');
  let fa = (await call(a.cookie, 'GET', '/api/friends')).data;
  assert(fa.incoming.length === 1 && fa.incoming[0].handle === b.handle, 'у получателя входящая заявка');
  r = await call(a.cookie, 'POST', '/api/friends', { action: 'accept', handle: b.handle });
  assert(r.ok && r.data.relation === 'friend', 'заявка принята');
  pub = (await call(b.cookie, 'GET', `/api/users/${a.handle}`)).data;
  assert(pub.relation === 'friend' && pub.profile.work === 'Яндекс, аналитик' && !pub.profile.education, 'друг видит поля «друзья», но не «только я»');
  const found = (await call(null, 'GET', `/api/users?search=cma-${sfx}`)).data;
  assert(found.length === 1 && found[0].handle === a.handle && found[0].avatar.emoji === '🦊', 'поиск игроков по имени');
  assert((await call(a.cookie, 'POST', '/api/friends', { action: 'request', handle: a.handle })).status === 400, 'с собой дружить нельзя');

  // встречная заявка = сразу дружба
  const c = await user('cmc');
  await call(c.cookie, 'POST', '/api/friends', { action: 'request', handle: a.handle });
  r = await call(a.cookie, 'POST', '/api/friends', { action: 'request', handle: c.handle });
  assert(r.data.relation === 'friend', 'встречная заявка сразу делает друзьями');
  await call(a.cookie, 'POST', '/api/friends', { action: 'remove', handle: c.handle });
  assert((await call(a.cookie, 'GET', '/api/friends')).data.friends.length === 1, 'удаление из друзей');

  // --- клубы ---
  let clubs = (await call(null, 'GET', '/api/clubs')).data;
  assert(clubs.length >= 7 && clubs.some((x) => x.slug === 'developers'), 'стартовые клубы на месте');
  r = await call(a.cookie, 'POST', '/api/clubs', { name: `Университет ${sfx}`, kind: 'university', description: 'Наш вуз' });
  assert(r.status === 201 && r.data.slug, `клуб вуза создан: ${r.data.slug}`);
  const slug = r.data.slug;
  assert((await call(b.cookie, 'POST', '/api/clubs', { name: `университет ${sfx}`, kind: 'university' })).status === 400, 'дубликат клуба (без учёта регистра) отклонён');
  r = await call(b.cookie, 'POST', `/api/clubs/${encodeURIComponent(slug)}/join`);
  assert(r.ok, 'вступление в клуб');
  let club = (await call(b.cookie, 'GET', `/api/clubs/${encodeURIComponent(slug)}`)).data;
  assert(club.members === 2 && club.joined && club.people.length === 2 && club.people.some((x) => x.handle === a.handle), 'в клубе 2 участника, список с карточками');
  assert(!('id' in club), 'внутренний id клуба наружу не отдаётся');
  assert((await call(a.cookie, 'POST', `/api/clubs/${encodeURIComponent(slug)}/leave`)).status === 400, 'создатель не может выйти из своего клуба');
  for (let i = 2; i <= 3; i++) await call(a.cookie, 'POST', '/api/clubs', { name: `Клуб ${i} ${sfx}`, kind: 'interest' });
  assert((await call(a.cookie, 'POST', '/api/clubs', { name: `Клуб 4 ${sfx}`, kind: 'interest' })).status === 400, 'не больше 3 своих клубов');
  clubs = (await call(null, 'GET', '/api/clubs?kind=university')).data;
  assert(clubs.every((x) => x.kind === 'university') && clubs.some((x) => x.slug === slug), 'фильтр клубов по типу');
  pub = (await call(null, 'GET', `/api/users/${b.handle}`)).data;
  assert(pub.clubs.some((x) => x.slug === slug), 'клубы видны в профиле');

  // --- чат клуба: только участники ---
  const wa = await client(a.cookie);
  const wb = await client(b.cookie);
  const wc = await client(c.cookie);
  for (const w of [wa, wb, wc]) w.send({ type: 'chat_sub', channel: 'club', club: slug });
  await wait(() => ev(wa, 'chat_history').length && ev(wb, 'chat_history').length && ev(wc, 'error').length);
  assert(/только его участникам/.test(ev(wc, 'error')[0].message), 'не участник не читает чат клуба');
  wa.send({ type: 'chat', channel: 'club', text: 'Привет, клуб!' });
  await wait(() => ev(wb, 'chat').some((m) => m.channel === 'club'));
  const msg = ev(wb, 'chat').find((m) => m.channel === 'club');
  assert(msg.text === 'Привет, клуб!' && msg.avatar.emoji === '🦊', 'сообщение клуба у участников, с аватаром');
  wc.send({ type: 'chat', channel: 'club', text: 'я тоже' });
  await wait(() => ev(wc, 'error').length >= 2);
  assert(/только его участникам/.test(ev(wc, 'error')[1].message), 'не участник не пишет в чат клуба');

  // --- значки: эмодзи-статус у подписчика ---
  const mod = await user('cmmod', 'chatmod@test.local');
  await call(mod.cookie, 'POST', '/api/admin/tier', { handle: a.handle, tier: 'pro' });
  r = await call(a.cookie, 'POST', '/api/me/profile', { avatar_emoji: '🦊', avatar_color: 'violet', emoji_status: '👑', consent: true });
  assert(r.ok, 'подписчик ставит эмодзи-статус');
  pub = (await call(null, 'GET', `/api/users/${a.handle}`)).data;
  assert(pub.badge === '👑' && pub.premium, 'значок и премиум-кольцо в профиле');

  // аватар и значок на арене
  wa.send({ type: 'practice', model: 'mock-coder', challenge: 'slugify' });
  await wait(() => wa.last?.practice && wa.last.players[0]?.avatar);
  assert(wa.last.players[0].avatar.emoji === '🦊' && wa.last.players[0].badge === '👑', 'на арене у игрока аватар и значок');
  wa.send({ type: 'abandon' });

  [wa, wb, wc].forEach((w) => w.ws.close());
  console.log('COMMUNITY: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
