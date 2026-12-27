// «Команда»: создание, приглашение, вход по коду, роли, рабочие статусы, живое присутствие,
// вызов коллеги (тихо при «не беспокоить»), чат и голос команды, удаление; интерфейс в браузере.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const T = require('../teams');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);

(async () => {
  assert(T.validateTeam({ name: 'x' }).error && T.validateTeam({ name: '  Отдел продаж  ', emoji: '🚀' }).team.name === 'Отдел продаж', 'проверка названия команды');
  assert(T.validateStatus({ status: 'party' }).error && T.validateStatus({ status: 'focus', minutes: 99999 }).status.until - Date.now() <= 24 * 3600e3 + 1000, 'статус: только из списка, срок — не дольше суток');
  assert(T.validateStatus({ status: 'away', tz: '<script>' }).status.tz === null && T.validateStatus({ status: 'away', tz: 'Asia/Tashkent' }).status.tz === 'Asia/Tashkent', 'часовой пояс проверяется');
  assert(T.effective({ status: 'dnd', until: new Date(Date.now() - 1000) }, true).status === 'available' && T.effective({ status: 'dnd' }, false).status === 'offline', 'истёкший статус — «на связи», без сети — «не в сети»');

  const mk = async (n) => {
    const cookie = await login(`t${n}-${sfx}@test.local`), handle = `t${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b'), C = await mk('c'), D = await mk('d');
  assert((await A.call('POST', '/api/teams', { name: 'x' })).status === 400, 'короткое название — 400');
  const id = (await A.call('POST', '/api/teams', { name: 'Отдел дизайна', emoji: '🎨' })).body.id;
  let t = (await A.call('GET', `/api/teams/${id}`)).body;
  assert(t.name === 'Отдел дизайна' && t.role === 'owner' && t.code && t.members.length === 1 && t.limit === 15, 'команда создана: владелец, код, лимит 15');
  assert((await D.call('GET', `/api/teams/${id}`)).status === 404, 'посторонний не видит команду');

  // приглашение по нику и живое оповещение
  const wb = await client(B.cookie), wa = await client(A.cookie);
  assert((await A.call('POST', `/api/teams/${id}/invite`, { handle: B.handle })).status === 200, 'приглашение отправлено');
  await wait(() => ev(wb, 'team_invite_in').length);
  assert(ev(wb, 'team_invite_in')[0].from === A.handle, 'B получил приглашение сразу');
  const inv = (await B.call('GET', '/api/teams')).body.invites;
  assert(inv.length === 1 && inv[0].id === id, 'приглашение в списке B');
  assert((await B.call('POST', `/api/teams/invites/${id}/accept`)).status === 200, 'B принял приглашение');
  // вход по коду
  assert((await C.call('POST', '/api/teams/join', { code: 'NOPE0000' })).status === 404, 'неверный код — 404');
  assert((await C.call('POST', '/api/teams/join', { code: t.code.toLowerCase() })).status === 200, 'C вошёл по коду (регистр не важен)');
  t = (await A.call('GET', `/api/teams/${id}`)).body;
  assert(t.members.length === 3, 'в команде трое');
  assert((await C.call('GET', `/api/teams/${id}`)).body.code === null, 'участнику код не показывается');
  assert((await C.call('POST', `/api/teams/${id}/invite`, { handle: D.handle })).status === 403, 'участник не может приглашать');

  // статусы и живое присутствие
  const mb = t.members.find((m) => m.handle === B.handle), mc = t.members.find((m) => m.handle === C.handle);
  assert(mb.online && mb.status === 'available' && !mc.online && mc.status === 'offline', 'B в сети («на связи»), C — не в сети');
  const before = ev(wa, 'team_presence').length;
  assert((await B.call('POST', '/api/me/work-status', { status: 'meeting', text: 'Созвон с клиентом', minutes: 60, tz: 'Asia/Tashkent' })).status === 200, 'B сменил статус');
  await wait(() => ev(wa, 'team_presence').length > before);
  const pr = ev(wa, 'team_presence').at(-1);
  assert(pr.id === mb.id && pr.status === 'meeting' && pr.text === 'Созвон с клиентом' && pr.tz === 'Asia/Tashkent' && pr.until, 'A сразу видит новый статус B');
  const wc = await client(C.cookie);
  await wait(() => ev(wa, 'team_presence').some((x) => x.id === mc.id && x.online));
  assert(true, 'C зашёл на сайт — A видит «в сети»');
  wc.ws.close();
  await wait(() => ev(wa, 'team_presence').some((x) => x.id === mc.id && !x.online));
  assert(true, 'C ушёл — A видит «не в сети»');

  // вызов коллеги
  await B.call('POST', '/api/me/work-status', { status: 'dnd' });
  let r = await A.call('POST', `/api/teams/${id}/ping`, { handle: B.handle, note: 'Глянь макет' });
  assert(r.status === 200 && r.body.quiet === true, 'вызов при «не беспокоить» — тихий');
  await wait(() => ev(wb, 'team_ping').length);
  assert(ev(wb, 'team_ping')[0].from === A.handle && ev(wb, 'team_ping')[0].note === 'Глянь макет' && ev(wb, 'team_ping')[0].quiet, 'B получил тихий вызов с пометкой');
  assert((await A.call('POST', `/api/teams/${id}/ping`, { handle: B.handle })).status === 429, 'повторный вызов — не сразу');
  assert((await A.call('POST', `/api/teams/${id}/ping`, { handle: D.handle })).status === 404, 'позвать можно только коллегу');

  // чат и голос команды
  assert((await B.call('POST', `/api/teams/${id}/chat`, { text: 'Всем привет, сука, начинаем!' })).status === 200, 'сообщение в чат команды');
  await wait(() => ev(wa, 'team_chat').length && ev(wb, 'team_chat').length);
  assert(ev(wa, 'team_chat')[0].text.includes('****') && ev(wa, 'team_chat')[0].team === id, 'чат: всем участникам, мат скрыт');
  assert((await C.call('GET', `/api/teams/${id}/chat`)).body.messages.length === 1 && (await D.call('GET', `/api/teams/${id}/chat`)).status === 404, 'история — только участникам');
  wb.send({ type: 'voice_join', channel: `team:${id}` });
  await wait(() => ev(wb, 'voice_joined').length || ev(wb, 'voice_error').length);
  assert(ev(wb, 'voice_joined').length === 1 && /Отдел дизайна/.test(ev(wb, 'voice_joined')[0].title), 'голос команды для участника');
  wb.send({ type: 'voice_leave' });
  const wd = await client(D.cookie);
  wd.send({ type: 'voice_join', channel: `team:${id}` });
  await wait(() => ev(wd, 'voice_error').length);
  assert(/только для её участников/.test(ev(wd, 'voice_error')[0].message), 'посторонний — без голоса команды');

  // роли, выход, удаление
  assert((await A.call('POST', `/api/teams/${id}/role`, { handle: B.handle, role: 'admin' })).status === 200, 'B стал админом');
  assert((await B.call('POST', `/api/teams/${id}/invite`, { handle: D.handle })).status === 200, 'админ приглашает');
  assert((await B.call('POST', `/api/teams/${id}/role`, { handle: C.handle, role: 'admin' })).status === 403, 'роли меняет только владелец');
  assert((await B.call('POST', `/api/teams/${id}/remove`, { handle: C.handle })).status === 200, 'админ убрал C');
  assert((await C.call('GET', `/api/teams/${id}`)).status === 404, 'C больше не видит команду');
  assert((await A.call('POST', `/api/teams/${id}/leave`)).status === 400, 'владелец не уходит, а удаляет');
  const code1 = (await A.call('GET', `/api/teams/${id}`)).body.code, code2 = (await A.call('POST', `/api/teams/${id}/code`)).body.code;
  assert(code2 && code2 !== code1 && (await D.call('POST', '/api/teams/join', { code: code1 })).status === 404, 'новый код — старый перестаёт работать');

  assert((await D.call('POST', `/api/teams/invites/${id}/accept`)).status === 200, 'D принял приглашение админа');
  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies([{ name: 'pb_sid', value: A.cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/#team');
  await page.waitForSelector('.tmem');
  assert(/Отдел дизайна/.test(await page.textContent('#tBoard')) && (await page.$$('.tmem')).length === 3, 'доска команды: трое');
  assert(/Не беспокоить/.test(await page.textContent(`[data-tmem="${mb.id}"]`)), 'у B виден статус «Не беспокоить»');
  await B.call('POST', '/api/me/work-status', { status: 'break', text: 'обед' });
  await page.waitForFunction((id2) => /Перерыв — обед/.test(document.querySelector(`[data-tmem="${id2}"]`).textContent), mb.id);
  assert(true, 'статус коллеги меняется на странице сам');
  await page.selectOption('#tStForm [name=status]', 'focus');
  await page.fill('#tStForm [name=text]', 'Пишу отчёт');
  await page.click('#tStForm button');
  await page.waitForFunction(() => /Пишу отчёт/.test(document.querySelector('#tBoard').textContent));
  const mine = (await A.call('GET', '/api/teams')).body.status;
  assert(mine.status === 'focus' && mine.text === 'Пишу отчёт' && mine.tz, 'свой статус сохранён с часовым поясом');
  await page.fill('#tChatText', 'Отчёт к 17:00');
  await page.press('#tChatText', 'Enter');
  await page.waitForFunction(() => /Отчёт к 17:00/.test(document.querySelector('#tChat').textContent));
  await wait(() => ev(wb, 'team_chat').some((m) => m.text === 'Отчёт к 17:00'));
  assert(true, 'сообщение из браузера дошло до коллеги');
  // вызов из браузера → у D (статус «на связи») — обычный, не тихий
  await page.click(`[data-tping="${D.handle}"]`);
  await wait(() => ev(wd, 'team_ping').length);
  assert(!ev(wd, 'team_ping')[0].quiet && ev(wd, 'team_ping')[0].from === A.handle, 'вызов из браузера дошёл до D');
  // удаление команды
  page.on('dialog', (d) => d.accept());
  await page.click('[data-tdel]');
  await wait(() => ev(wb, 'team_changed').some((m) => m.removed));
  await page.waitForFunction(() => /Пока нет команд/.test(document.querySelector('#tList').textContent));
  assert(true, 'команда удалена у всех');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  wa.ws.close(); wb.ws.close(); wd.ws.close();
  await browser.close();
  console.log('TEAMS: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
