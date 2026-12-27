// Тест входа: email-ссылка, Google (через поддельный сервер токенов), сессии, защита.
// Сервер запускать с GOOGLE_* из README (раздел «Тесты»), поддельный Google поднимается здесь.
const http = require('node:http');
const { HTTP, ORIGIN, cookieFrom, lastLink, requestLink, verify, login, me, client, wait, assert } = require('./helpers');

const FAKE_PORT = Number(process.env.FAKE_GOOGLE_PORT || 4999);
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || 'test-client';
const sfx = Date.now().toString(36);

// --- поддельный token endpoint Google: code -> claims для id_token ---
const codes = new Map();
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const p = new URLSearchParams(body);
    const claims = codes.get(p.get('code'));
    const okClient = p.get('client_id') === CLIENT_ID && p.get('client_secret') && p.get('code_verifier');
    if (!claims || !okClient) return res.writeHead(400).end('{"error":"invalid_grant"}');
    codes.delete(p.get('code'));
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id_token: `${enc({ alg: 'RS256' })}.${enc(claims)}.sig`, access_token: 'x' }));
  });
});

async function googleStart() {
  const r = await fetch(`${HTTP}/auth/google`, { redirect: 'manual' });
  const loc = new URL(r.headers.get('location'));
  return { status: r.status, loc, stateCookie: cookieFrom(r, 'pb_gstate') };
}

async function googleLogin(claimsFn, { tamperState = false } = {}) {
  const { loc, stateCookie } = await googleStart();
  const state = loc.searchParams.get('state');
  const code = 'code-' + Math.random().toString(36).slice(2);
  const now = Math.floor(Date.now() / 1000);
  codes.set(code, claimsFn({
    iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: 'g-' + sfx, email: `gina-${sfx}@test.local`,
    email_verified: true, given_name: 'Gina', iat: now, exp: now + 3600, nonce: loc.searchParams.get('nonce'),
  }));
  const cookie = tamperState ? 'pb_gstate=attacker' : stateCookie;
  const r = await fetch(`${HTTP}/auth/google/callback?code=${code}&state=${state}`, { redirect: 'manual', headers: { cookie } });
  return { status: r.status, session: cookieFrom(r, 'pb_sid') };
}

(async () => {
  await new Promise((r) => fake.listen(FAKE_PORT, r));

  // --- email ---
  const email = `gina-${sfx}@test.local`;
  assert((await requestLink(email, null)).status === 403, 'запрос ссылки без Origin отклонён (CSRF)');
  assert((await requestLink(email, 'https://evil.example')).status === 403, 'запрос ссылки с чужого сайта отклонён');
  assert((await requestLink('not-an-email')).status === 400, 'неверный email отклонён');

  const linkResp = await requestLink(email);
  assert(linkResp.ok && !('devLink' in (await linkResp.json())), 'ссылка запрошена; в ответе её нет (показ на странице только на localhost в разработке)');
  const link = await lastLink(email);
  assert(link.startsWith(ORIGIN + '/auth/email/confirm?token='), 'ссылка ведёт на APP_URL, а не на Host из запроса');
  const token = new URL(link).searchParams.get('token');
  const confirm = await fetch(link);
  assert(confirm.ok && (await confirm.text()).includes('method="post"'), 'GET по ссылке не входит, а показывает кнопку');

  const v1 = await verify(token);
  const sid = cookieFrom(v1, 'pb_sid');
  assert(v1.status === 303 && sid, 'вход по ссылке выдал сессию');
  const setCookie = v1.headers.getSetCookie().join(';');
  assert(/HttpOnly/i.test(setCookie) && /SameSite=Lax/i.test(setCookie), 'cookie сессии HttpOnly и SameSite=Lax');
  assert((await verify(token)).status === 400, 'повторный вход по той же ссылке отклонён');
  const u1 = await me(sid);
  assert(u1?.email === email && u1.providers.includes('email'), '/api/me возвращает пользователя');

  // --- лимит: 3 письма на адрес за 15 минут ---
  const flood = `flood-${sfx}@test.local`;
  const codesFlood = [];
  for (let i = 0; i < 4; i++) codesFlood.push((await requestLink(flood)).status);
  assert(codesFlood.join() === '200,200,200,429', 'четвёртое письмо на один адрес упирается в лимит');

  // --- Google ---
  const start = await googleStart();
  assert(start.status === 303 && start.loc.searchParams.get('code_challenge_method') === 'S256', 'редирект в Google с PKCE');
  assert(start.loc.searchParams.get('redirect_uri') === ORIGIN + '/auth/google/callback', 'redirect_uri от APP_URL');

  assert((await googleLogin((c) => c, { tamperState: true })).status === 400, 'Google: чужой state в cookie отклонён');
  assert((await googleLogin((c) => ({ ...c, nonce: 'wrong' }))).status === 400, 'Google: неверный nonce отклонён');
  assert((await googleLogin((c) => ({ ...c, aud: 'other-app' }))).status === 400, 'Google: токен для другого приложения отклонён');
  assert((await googleLogin((c) => ({ ...c, email_verified: false }))).status === 400, 'Google: неподтверждённый email отклонён');
  assert((await googleLogin((c) => ({ ...c, exp: 1 }))).status === 400, 'Google: просроченный токен отклонён');

  const g = await googleLogin((c) => c);
  assert(g.status === 303 && g.session, 'Google: вход выдал сессию');
  const u2 = await me(g.session);
  assert(u2.id === u1.id && u2.providers.join() === 'email,google', 'Google с тем же email привязан к тому же аккаунту');

  // --- имя ---
  const setHandle = (cookie, handle) => fetch(`${HTTP}/api/me`, {
    method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle }),
  });
  assert((await setHandle(sid, 'gina-' + sfx)).ok, 'имя меняется');
  const other = await login(`other-${sfx}@test.local`);
  assert((await setHandle(other, 'gina-' + sfx)).status === 409, 'занятое имя не отдаётся другому');
  assert((await setHandle(other, '<script>')).status === 400, 'имя с недопустимыми символами отклонено');

  // --- WebSocket ---
  let rejected = null;
  await client(sid, { origin: 'https://evil.example' }).catch((e) => (rejected = e.status));
  assert(rejected === 403, 'WebSocket с чужого сайта отклонён');

  const anon = await client(null);
  anon.send({ type: 'join', roomId: 'auth-' + sfx, role: 'player', model: 'mock-coder' });
  await wait(() => anon.events.some((e) => e.type === 'error'));
  const errs = () => anon.events.filter((e) => e.type === 'error');
  assert(/Войдите/.test(errs()[0].message), 'без входа играть нельзя');
  anon.send({ type: 'join', roomId: 'auth-' + sfx, role: 'spectator' });
  await wait(() => anon.last?.you.role === 'spectator');
  anon.send({ type: 'vote', slot: 'A' });
  await wait(() => errs().length >= 2);
  assert(/голосовать/.test(errs()[1].message), 'без входа смотреть можно, голосовать нельзя');

  const player = await client(sid);
  player.send({ type: 'join', roomId: 'auth-' + sfx, role: 'player', name: 'подмена', model: 'mock-coder' });
  await wait(() => player.last?.players.length === 1);
  assert(player.last.players[0].name === 'gina-' + sfx, 'имя игрока берётся из сессии, а не из сообщения');
  [anon, player].forEach((c) => c.ws.close());

  // --- выход ---
  const out = await fetch(`${HTTP}/auth/logout`, { method: 'POST', headers: { cookie: sid, origin: ORIGIN } });
  assert(out.status === 204 && (await me(sid)) === null, 'после выхода сессия недействительна');
  assert((await me(g.session))?.id === u1.id, 'другие сессии пользователя не затронуты');

  console.log('AUTH: все проверки пройдены');
  fake.close();
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
