// Удаление аккаунта: подтверждение именем, нельзя во время батла, личное стирается,
// у соперника история батла остаётся с «удалённым игроком» без текста промптов.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);
const call = async (cookie, method, url, body) => {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})), headers: r.headers };
};
const user = async (name) => {
  const cookie = await login(`${name}-${sfx}@test.local`);
  await call(cookie, 'POST', '/api/me', { handle: `${name}-${sfx}` });
  const c = await client(cookie); c.cookie = cookie; c.handle = `${name}-${sfx}`; return c;
};

(async () => {
  const a = await user('dela'), b = await user('delb');
  // батл до конца
  a.send({ type: 'queue', model: 'mock-coder', mode: 'text' });
  await wait(() => a.events.length);
  // в очереди удалить нельзя
  let r = await call(a.cookie, 'POST', '/api/me/delete', { confirm: a.handle });
  assert(r.status === 409, 'в очереди удалить нельзя');
  b.send({ type: 'queue', model: 'mock-coder', mode: 'text' });
  await wait(() => a.last?.status === 'live' && b.last?.status === 'live', 8000);
  r = await call(a.cookie, 'POST', '/api/me/delete', { confirm: a.handle });
  assert(r.status === 409, 'во время батла удалить нельзя');
  a.send({ type: 'prompt', text: 'секретный промпт про мой адрес: песня с рифмой' }); b.send({ type: 'prompt', text: 'песня' });
  await wait(() => ev(a, 'response_end').length && ev(b, 'response_end').length);
  a.send({ type: 'submit' }); b.send({ type: 'submit' });
  await wait(() => a.last.status === 'finished' && a.last.results?.saved && b.last.results, 20000);
  const battleId = a.last.battleId;

  // личные данные
  assert((await call(a.cookie, 'POST', '/api/close/person', { name: 'Мама', relation: 'mom', bday_day: 3, bday_month: 4 })).status === 200, 'близкий добавлен');
  const post = await call(a.cookie, 'POST', '/api/posts', { text: 'мой пост перед удалением', visibility: 'public' });
  assert(post.status === 200, 'пост создан');
  const postB = await call(b.cookie, 'POST', '/api/posts', { text: 'пост соперника', visibility: 'public' });
  assert((await call(a.cookie, 'POST', '/api/posts/comment', { id: postB.body.post.id, text: 'комментарий удаляемого' })).status === 200, 'комментарий');
  assert((await call(a.cookie, 'POST', '/api/career/profile', { open: true, headline: 'Промпт-инженер', contact: '@dela_tg' })).status === 200, 'профиль карьеры');

  // подтверждение
  assert((await call(a.cookie, 'POST', '/api/me/delete', { confirm: 'не то имя' })).status === 400, 'без верного имени не удаляется');
  assert((await call(a.cookie, 'POST', '/api/me/delete', { confirm: a.handle }).then((x) => x)).status === 200, 'аккаунт удалён');
  await wait(() => a.ws.readyState === 3, 3000);
  assert(a.ws.readyState === 3, 'соединение закрыто');
  assert((await call(a.cookie, 'GET', '/api/me')).body.user === null, 'сессия больше не действует');

  // у соперника история на месте, без имени и текста
  const det = await call(b.cookie, 'GET', `/api/battles/${battleId}`);
  const s = JSON.stringify(det.body);
  assert(det.status === 200 && !s.includes(a.handle) && /удалённый-/.test(s), 'у соперника батл остался, вместо имени — удалённый игрок');
  assert(!s.includes('секретный промпт'), 'текст промптов удалённого стёрт');
  const cm = await call(b.cookie, 'GET', `/api/posts/${postB.body.post.id}/comments`);
  assert(!JSON.stringify(cm.body).includes('комментарий удаляемого'), 'комментарии удалены');
  const feed = await call(b.cookie, 'GET', '/api/posts');
  assert(!JSON.stringify(feed.body).includes('мой пост перед удалением'), 'посты удалены');
  assert((await call(b.cookie, 'GET', `/api/career/u/${a.handle}`)).status === 404, 'профиль карьеры удалён');
  // имя свободно, войти заново можно — это новый пустой аккаунт
  const again = await login(`dela-${sfx}@test.local`);
  const me = await call(again, 'GET', '/api/me');
  assert(me.body.user && me.body.user.handle !== undefined, 'с той же почтой создаётся новый аккаунт');
  assert((await call(again, 'GET', '/api/close')).body.people?.length === 0, 'новый аккаунт пустой');
  b.ws.close();

  // страница политики конфиденциальности
  const pr = await fetch(HTTP + '/privacy.html');
  assert(pr.ok && /Политика конфиденциальности/.test(await pr.text()), 'политика конфиденциальности открывается');
  console.log('ACCOUNT: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
