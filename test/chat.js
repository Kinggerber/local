// Чат и прямой эфир на настоящем сервере.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');

const sfx = Date.now().toString(36);
const FULL = 'Функция slugify: нижний регистр, всё кроме латинских букв и цифр заменить дефисом, повторные дефисы схлопнуть, убрать дефисы по краям.';
const ev = (c, t) => c.events.filter((e) => e.type === t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chats = (c, channel) => ev(c, 'chat').filter((m) => m.channel === channel);
const lastErr = (c) => ev(c, 'error').filter((e) => e.source === 'chat').pop()?.message || '';

async function user(name, email = `${name}-${sfx}@test.local`) {
  const cookie = await login(email);
  await fetch(`${HTTP}/api/me`, { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `${name}-${sfx}` }) });
  const c = await client(cookie);
  c.cookie = cookie;
  c.handle = `${name}-${sfx}`;
  return c;
}

(async () => {
  // --- общий чат ---
  const guest = await client(null);
  guest.send({ type: 'chat_sub' });
  await wait(() => ev(guest, 'chat_history').length);
  guest.send({ type: 'chat', channel: 'global', text: 'привет' });
  await wait(() => lastErr(guest));
  assert(/Войдите/.test(lastErr(guest)), 'гость читает, но писать не может');

  const a = await user('cha');
  const b = await user('chb');
  for (const c of [a, b]) c.send({ type: 'chat_sub' });
  await wait(() => ev(a, 'chat_history').length && ev(b, 'chat_history').length);
  a.send({ type: 'chat', channel: 'global', text: 'Всем привет, ну ты и сука' });
  await wait(() => chats(b, 'global').length && chats(guest, 'global').length);
  const m1 = chats(b, 'global')[0];
  assert(m1.handle === a.handle && m1.text === 'Всем привет, ну ты и ****', `сообщение у всех подписчиков, мат скрыт: «${m1.text}»`);
  a.send({ type: 'chat', channel: 'global', text: 'ещё' });
  await wait(() => lastErr(a));
  assert(/быстро/.test(lastErr(a)), 'не чаще одного сообщения в 1,5 секунды');
  await sleep(1600);
  a.send({ type: 'chat', channel: 'global', text: 'x'.repeat(301) });
  await wait(() => /длиннее/.test(lastErr(a)));
  assert(true, 'длинное сообщение отклонено');
  b.send({ type: 'chat', channel: 'global', text: '<img src=x onerror=alert(1)>' });
  await wait(() => chats(a, 'global').some((m) => m.handle === b.handle));
  assert(chats(a, 'global').find((m) => m.handle === b.handle).text === '<img src=x onerror=alert(1)>', 'HTML приходит как обычный текст (страница выводит его текстом)');

  const late = await client(null);
  late.send({ type: 'chat_sub' });
  await wait(() => ev(late, 'chat_history').length);
  assert(ev(late, 'chat_history')[0].messages.some((m) => m.text === 'Всем привет, ну ты и ****'), 'история чата сохраняется для новых зрителей');

  // --- чат комнаты: зрители не подсказывают игрокам ---
  const room = 'chatroom-' + sfx;
  const viewer = await user('chv');
  a.send({ type: 'join', roomId: room, role: 'player', model: 'mock-coder', challenge: 'slugify' });
  b.send({ type: 'join', roomId: room, role: 'player', model: 'mock-coder' });
  await wait(() => a.last?.roomId === room && a.last.status === 'live');
  viewer.send({ type: 'join', roomId: room, role: 'spectator' });
  await wait(() => viewer.last?.roomId === room);
  viewer.send({ type: 'chat', channel: 'room', text: 'подсказка: пиши про дефисы по краям' });
  await wait(() => chats(viewer, 'room').length);
  await sleep(400);
  assert(!chats(a, 'room').length && !chats(b, 'room').length, 'во время батла сообщение зрителя игрокам не приходит');
  await sleep(1600);
  a.send({ type: 'chat', channel: 'room', text: 'удачи!' });
  await wait(() => chats(viewer, 'room').some((m) => m.text === 'удачи!') && chats(b, 'room').some((m) => m.text === 'удачи!'));
  assert(chats(viewer, 'room').find((m) => m.text === 'удачи!').slot === 'A', 'сообщение игрока видят все, с пометкой слота');

  a.send({ type: 'prompt', text: FULL });
  b.send({ type: 'prompt', text: 'slugify, пробелы в дефис' });
  await wait(() => ev(a, 'response_end').length && ev(b, 'response_end').length);
  a.send({ type: 'submit' });
  b.send({ type: 'submit' });
  await wait(() => a.last.status === 'finished', 20000);
  await wait(() => ev(a, 'chat_history').some((h) => h.channel === 'room' && h.messages.some((m) => m.text.startsWith('подсказка'))));
  assert(true, 'после батла игроки видят и сообщения зрителей');

  // --- модерация ---
  const mod = await user('chmod', 'chatmod@test.local');
  mod.send({ type: 'chat_sub' });
  await wait(() => ev(mod, 'chat_history').length);
  const target = ev(mod, 'chat_history')[0].messages.find((m) => m.handle === b.handle);
  b.send({ type: 'chat_delete', id: target.id });
  await wait(() => /модератор/.test(lastErr(b)));
  assert(true, 'удалять может только модератор');
  mod.send({ type: 'chat_delete', id: target.id });
  await wait(() => ev(a, 'chat_deleted').some((d) => d.id === target.id));
  assert(true, 'модератор удалил сообщение, оно исчезло у всех');
  mod.send({ type: 'chat_mute', handle: a.handle, minutes: 5 });
  await wait(() => ev(mod, 'chat_notice').length);
  a.send({ type: 'chat', channel: 'global', text: 'а теперь?' });
  await wait(() => /запретил/.test(lastErr(a)));
  assert(true, 'заглушённый пользователь не может писать');

  // --- прямой эфир в браузере: страница растёт, пока модель пишет ---
  const { chromium } = require('playwright');
  const fs = require('node:fs');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(HTTP + '/');
  await page.waitForSelector('#login:not([hidden])');
  const email = `live-${sfx}@test.local`;
  await page.fill('#email', email);
  await page.click('#emailForm button');
  await page.waitForFunction(() => document.querySelector('#emailMsg').textContent.length > 0);
  const link = fs.readFileSync(process.env.DEV_MAIL_OUTBOX, 'utf8').trim().split('\n').map(JSON.parse).filter((x) => x.to === email && x.link).pop().link;
  await page.goto(link);
  await page.click('button');
  await page.waitForSelector('#quick:not([hidden])');
  await page.selectOption('#qMode', 'free');
  await page.selectOption('#pChallenge', 'free-car-dealer');
  await page.click('#practiceBtn');
  await page.waitForSelector('#arena:not(.hidden)');
  await page.waitForSelector('.intro', { state: 'detached', timeout: 6000 }).catch(() => {});
  await page.click('[data-live]');
  await page.waitForSelector('#livePanel:not([hidden])');
  await page.fill('#promptInput', 'Лендинг автосалона: каталог с ценами, кредит, тест-драйв, контакты; стильный дизайн');
  await page.click('#sendBtn');
  const sizes = [];
  for (let i = 0; i < 40; i++) {
    const st = await page.evaluate(() => ({ len: document.querySelector('#lpBody iframe')?.srcdoc.length || 0, state: document.querySelector('#lpState').textContent }));
    if (st.state === 'модель пишет…' && st.len) sizes.push(st.len);
    if (st.state === 'готово') break;
    await sleep(120);
  }
  const growing = sizes.length >= 2 && sizes[sizes.length - 1] > sizes[0];
  assert(growing, `эфир: страница растёт, пока модель пишет (${sizes.slice(0, 4).join(' → ')}…)`);
  await page.waitForFunction(() => document.querySelector('#lpState').textContent === 'готово');
  const done = await page.evaluate(() => document.querySelector('#lpBody iframe').getAttribute('sandbox'));
  assert(done === 'allow-scripts', 'окно эфира тоже изолировано (sandbox без allow-same-origin)');
  // чат-панель открывается и показывает историю
  await page.click('#chatToggle');
  // ждём историю, а не заглушку «Пока тихо», которая видна до её прихода
  await page.waitForFunction(() => document.querySelector('#chatList').textContent.includes('Всем привет'), null, { timeout: 5000 });
  assert(true, 'чат-панель в браузере показывает общий чат');
  await browser.close();

  [guest, a, b, late, viewer, mod].forEach((c) => c.ws.close());
  console.log('CHAT: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
