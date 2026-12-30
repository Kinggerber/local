// «Мои близкие» на сервере и в браузере: список только у владельца, поводы, тексты, открытки внутри платформы.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const sfx = Date.now().toString(36);
async function call(cookie, method, url, body) {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}
const d0 = new Date(), d3 = new Date(Date.now() + 3 * 86400000);

(async () => {
  assert((await call(null, 'GET', '/api/close')).status === 401, 'только после входа');
  const a = await login(`close-${sfx}@test.local`), b = await login(`close2-${sfx}@test.local`);
  const hb = `cb${sfx}`.slice(0, 18);
  await call(a, 'POST', '/api/me', { handle: `ca${sfx}`.slice(0, 18) });
  await call(b, 'POST', '/api/me', { handle: hb });

  let r = await call(a, 'POST', '/api/close/person', { name: 'Мама', relation: 'mom', bday_day: d3.getDate(), bday_month: d3.getMonth() + 1, bday_year: 1971, holidays: ['newyear', 'navruz'], notes: 'любит тюльпаны' });
  assert(r.ok && r.data.people.length === 1 && ((q) => q && q.daysLeft === 3 && q.level === 'week')(r.data.upcoming.find((q) => q.kind === 'birthday')) /* под Новый год первым идёт праздник */, 'человек добавлен, день рождения через 3 дня');
  r = await call(a, 'POST', '/api/close/person', { name: 'Брат', relation: 'brother', bday_day: d0.getDate(), bday_month: d0.getMonth() + 1, handle: hb });
  const brother = r.data.people.find((p) => p.name === 'Брат');
  assert(r.data.upcoming[0].daysLeft === 0 && r.data.upcoming[0].level === 'today' && brother.handle === hb, 'день рождения сегодня; связан с человеком на платформе');
  assert((await call(a, 'POST', '/api/close/person', { name: 'Кто-то', handle: 'нет-такого-' + sfx })).status === 400, 'имя на платформе проверяется');
  assert((await call(a, 'POST', '/api/close/person', { name: 'X', bday_day: 31, bday_month: 2 })).status === 400, 'несуществующая дата');
  // приватность
  const other = await call(b, 'GET', '/api/close');
  assert(other.data.people.length === 0, 'другой человек не видит чужой список');
  assert((await call(b, 'POST', '/api/close/person', { id: brother.id, name: 'Взлом' })).status === 404, 'чужого не изменить');
  assert((await call(b, 'POST', '/api/close/person/delete', { id: brother.id })).status === 404, 'чужого не удалить');
  assert((await call(b, 'POST', '/api/close/text', { person_id: brother.id, occasion: 'birthday' })).status === 404, 'текст для чужого близкого не получить');
  // изменить
  r = await call(a, 'POST', '/api/close/person', { id: brother.id, name: 'Брат Тимур', relation: 'brother', bday_day: d0.getDate(), bday_month: d0.getMonth() + 1, bday_year: 2000, handle: hb });
  assert(r.data.people.find((p) => p.id === brother.id).name === 'Брат Тимур' && r.data.upcoming[0].age === d0.getFullYear() - 2000, 'изменено, возраст посчитан');
  // текст
  r = await call(a, 'POST', '/api/close/text', { person_id: brother.id, occasion: 'birthday', age: 26, variant: 0 });
  const t0 = r.data.text;
  assert(r.data.by === 'template' && t0.startsWith('Братишка!') && /26 лет/.test(t0), 'текст по шаблону');
  assert((await call(a, 'POST', '/api/close/text', { person_id: brother.id, occasion: 'birthday', age: 26, variant: 1 })).data.text !== t0, 'другой вариант текста');

  // открытки на платформе
  const wb = await client(b);
  const mom = (await call(a, 'GET', '/api/close')).data.people.find((p) => p.name === 'Мама');
  r = await call(a, 'POST', '/api/close/send', { cards: [{ person_id: brother.id, occasion: 'birthday', template: 'balloons', text: 'С днём рождения, сука-брат!' }, { person_id: mom.id, occasion: 'birthday', template: 'flowers', text: 'Мама!' }] });
  assert(r.ok && r.data.sent.join() === brother.id && r.data.skipped.join() === mom.id, 'открытка ушла тому, кто на платформе; маме — нельзя (её нет на платформе)');
  await wait(() => wb.events.some((e) => e.type === 'card_received'));
  assert(true, 'получатель онлайн — уведомлён сразу');
  const inbox = (await call(b, 'GET', '/api/close')).data;
  assert(inbox.unseen === 1 && inbox.inbox[0].template === 'balloons' && inbox.inbox[0].text.includes('****') && inbox.inbox[0].from_handle, 'открытка во входящих, мат скрыт');
  await call(b, 'POST', '/api/close/seen');
  assert((await call(b, 'GET', '/api/close')).data.unseen === 0, 'отмечено просмотренным');
  assert((await call(a, 'POST', '/api/close/send', { cards: Array(6).fill({ person_id: brother.id, occasion: 'holiday', text: 'x' }) })).status === 403, 'обычный аккаунт: до 5 открыток за раз');
  wb.ws.close();
  // лимит списка
  for (let i = 0; i < 8; i++) await call(a, 'POST', '/api/close/person', { name: 'Друг ' + i, relation: 'friend' });
  assert((await call(a, 'POST', '/api/close/person', { name: 'Одиннадцатый' })).status === 403, 'обычный аккаунт: 10 человек');

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pb_sid', value: a.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/');
  await page.waitForFunction(() => /сегодня/.test(document.querySelector('.toasts')?.textContent || ''));
  assert(/Брат Тимур/.test(await page.textContent('.toasts')), 'напоминание при входе: день рождения сегодня');
  assert(/Брат Тимур|Мама/.test(await page.textContent('#hero')), 'ближайший повод в приветствии');
  await page.click('[data-section="close"]');
  await page.waitForSelector('#cUpcoming .occ.today');
  await page.click('#cUpcoming .occ.today [data-occ]');
  await page.waitForSelector('#cardCanvas');
  assert(await page.evaluate(() => { const c = document.querySelector('#cardCanvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const set = new Set(); for (let i = 0; i < d.length; i += 4000) set.add(d[i] + ',' + d[i + 1]); return set.size > 10; }), 'открытка нарисована сразу при открытии');
  const before = await page.$eval('#cardText', (t) => t.value);
  await page.click('[data-reroll="0"]');
  await page.waitForFunction((b0) => document.querySelector('#cardText').value !== b0, before);
  await page.click('[data-tpl="stars"]');
  const painted = await page.evaluate(() => { const c = document.querySelector('#cardCanvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const set = new Set(); for (let i = 0; i < d.length; i += 4000) set.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return set.size; });
  assert(painted > 10, 'открытка нарисована');
  assert(await page.$('a[href^="https://wa.me/?text="]') && await page.$('a[href^="https://t.me/share/url"]'), 'отправка через WhatsApp и Telegram');
  await page.click('[data-send]');
  await page.waitForFunction(() => /Отправлено: 1/.test(document.querySelector('.toasts').textContent));
  assert((await call(b, 'GET', '/api/close')).data.inbox[0].template === 'stars', 'открытка из браузера дошла с выбранным дизайном');
  // форма: человек с датой и праздниками
  await page.click('[data-section="close"]');
  await page.click('[data-cdel]').catch(() => {});
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('CLOSE: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
