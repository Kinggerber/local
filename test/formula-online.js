// «Формула UZ»: онлайн-гонка с друзьями через сервер Local (fr-rooms.js + public/formula/local-room.js).
// Сервер: без входа в комнату нельзя, имя комнаты проверяется, до 12 пилотов, чат комнаты через фильтр,
// чужие видят только присутствие из игры (никаких ников Local и id), лишние обновления отбрасываются.
// Браузер: два друга входят по коду, видят друг друга, чат доходит, хозяин даёт старт — у второго гонка.
const { HTTP, login, client, wait, sleep, assert } = require('./helpers');

(async () => {
  const [ca, cb] = await Promise.all([login(`fo-a-${Date.now()}@test.local`), login(`fo-b-${Date.now()}@test.local`)]);

  // ---------- сервер ----------
  const anon = await client(null);
  anon.send({ type: 'fr_join', room: 'uz-test1' });
  await wait(() => anon.events.some((m) => m.type === 'fr_error'));
  assert(anon.events.find((m) => m.type === 'fr_error').code === 'not_permitted', 'без входа в Local в комнату не пускают');
  anon.ws.close();

  const a = await client(ca), b = await client(cb);
  a.send({ type: 'fr_join', room: 'uz-Плохо!' });
  await wait(() => a.events.some((m) => m.type === 'fr_error'));
  assert(a.events.find((m) => m.type === 'fr_error').code === 'bad_room', 'неверное имя комнаты отклоняется');

  const room = 'uz-t' + String(Date.now()).slice(-6);
  a.send({ type: 'fr_join', room });
  await wait(() => a.events.some((m) => m.type === 'fr_joined'));
  b.send({ type: 'fr_join', room });
  await wait(() => b.events.some((m) => m.type === 'fr_joined'));
  const jb = b.events.find((m) => m.type === 'fr_joined');
  assert(jb.peers.length === 2 && jb.peers.every((p) => /^[0-9a-f]{12}$/.test(p.peer) && JSON.stringify(p.presence) === '{}'), 'второй видит двоих: только случайный номер и пустое присутствие');
  await wait(() => a.events.some((m) => m.type === 'fr_peer' && m.peer === jb.me));
  assert(!JSON.stringify(a.events).match(/fo-[ab]-|"handle"|"user"|"email"/), 'о друге не приходит ничего из аккаунта Local');

  a.send({ type: 'fr_pres', room, p: { v: 1, nick: 'Азиз', car: [1, 2, 0.5, 30], chat: [{ i: 1, t: Date.now(), x: 'привет, блять' }] } });
  await wait(() => b.events.some((m) => m.type === 'fr_peer' && m.presence.nick === 'Азиз'));
  const pa = b.events.filter((m) => m.type === 'fr_peer' && m.presence.nick === 'Азиз').pop().presence;
  assert(pa.car[3] === 30 && pa.chat[0].x.startsWith('привет') && !/блять/.test(pa.chat[0].x), 'присутствие доходит, мат в чате комнаты скрыт');
  a.send({ type: 'fr_pres', room, p: { prog: 120 } });
  await wait(() => b.events.some((m) => m.type === 'fr_peer' && m.presence.prog === 120));
  assert(b.events.filter((m) => m.type === 'fr_peer').pop().presence.nick === 'Азиз', 'обновление дополняет присутствие, а не стирает его');
  a.send({ type: 'fr_pres', room, p: { big: 'x'.repeat(9000) } });
  await wait(() => a.events.some((m) => m.type === 'fr_error' && m.code === 'too_big'));
  assert(true, 'слишком большое присутствие не принимается');
  const before = b.events.length;
  for (let i = 0; i < 60; i++) a.send({ type: 'fr_pres', room, p: { n: i } });
  await sleep(600);
  const got = b.events.length - before;
  assert(got > 0 && got <= 21, `частые обновления ограничены: дошло ${got} из 60 за секунду`);
  a.ws.close();
  await wait(() => b.events.some((m) => m.type === 'fr_left'));
  assert(true, 'закрыл вкладку — друзья видят, что он ушёл');
  b.ws.close();

  // ---------- браузер: два друга ----------
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const bad = [];
  const open = async (cookie, nick) => {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } });
    await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => bad.push(nick + ': ' + e.message));
    p.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
    p.on('request', (q) => { if (!q.url().startsWith(HTTP) && !q.url().startsWith(HTTP.replace('http', 'ws')) && !/^(data|blob):/.test(q.url())) bad.push('внешний запрос: ' + q.url()); });
    await p.goto(HTTP + '/formula/#sam');
    await p.waitForSelector('#intro:not([hidden])', { timeout: 90000 });
    await p.click('#bMp');
    await p.waitForSelector('#mpD:not([hidden])');
    await p.fill('#mpNick', nick);
    return p;
  };
  const A = await open(ca, 'Азиз'), B = await open(cb, 'Лена');
  const code = 'f' + String(Date.now()).slice(-6);
  await A.fill('#mpCode', code); await A.click('#mpJoin');
  await B.fill('#mpCode', code); await B.click('#mpJoin');
  for (const P of [A, B]) await P.waitForFunction(() => mpPeers().length === 2, null, { timeout: 15000 });
  const names = await A.evaluate(() => mpPeers().map((p) => p.nick).sort().join(','));
  assert(names === 'Азиз,Лена', 'в комнате двое, видны ники из игры: ' + names);
  assert(!(await A.textContent('#mpD')).includes('claude.ai'), 'в окне онлайн-гонки нет отсылок к claude.ai');
  if (process.env.SHOT_DIR) await A.screenshot({ path: process.env.SHOT_DIR + '/formula-online.png' });

  await B.evaluate(() => mpSend('Погнали!'));
  await A.waitForFunction(() => /Погнали/.test(document.getElementById('mpCL')?.textContent || ''), null, { timeout: 10000 });
  assert(true, 'сообщение в чате комнаты дошло до друга');

  const host = (await A.evaluate(() => mpHost().me)) ? A : B, guest = host === A ? B : A;
  await host.evaluate(() => mpStart());
  await guest.waitForSelector('#mpH:not([hidden])', { timeout: 20000 });
  assert(true, 'хозяин дал старт — у друга началась онлайн-гонка');
  await guest.waitForFunction(() => document.querySelectorAll('#mpHO li').length === 2, null, { timeout: 15000 });
  assert(true, 'в табло онлайн-гонки у друга — оба пилота');
  if (process.env.SHOT_DIR) { await sleep(2500); await guest.screenshot({ path: process.env.SHOT_DIR + '/formula-online-race.png' }); }

  assert(!bad.length, 'без ошибок, нарушений CSP и внешних запросов: ' + [...new Set(bad)].slice(0, 5).join('; '));
  await browser.close();
  console.log('FORMULA-ONLINE: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
