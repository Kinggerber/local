// «Персонаж = я»: проверка профиля и событий, виртуальный кошелёк (зарплата, накопления, покупки, рассрочки),
// согласия (без них данные не принимаются), пара — только взаимно, общий дом; что видят другие; «Стереть всё»;
// браузер: настройка, банкир в банке, машина у дома, курьер с заказом.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const Life = require('../life');
const City = require('../public/city.js');
const sfx = Date.now().toString(36);

(async () => {
  // ---- чистые функции ----
  const v = Life.validateProfile({ consent: { work: true, money: true, extra: true }, job: { title: '  Банкир  ', city: 'banker', start: '9:00', end: '18:30', days: [1, 2, 3, 4, 5, 9] }, salary: { amount: '8000000', currency: 'UZS', payday: 40, savings: 5000000 }, country: 'uz', home: 'home2', age: 31 });
  const P = v.profile;
  assert(P.consent.work && P.consent.money && !P.consent.love && !('extra' in P.consent), 'согласия: только известные, по умолчанию — нет');
  assert(P.job.title === 'Банкир' && P.job.start === '09:00' && P.job.end === '18:30' && P.job.days.join() === '1,2,3,4,5' && P.salary.payday === 28 && P.salary.since && P.home === 'home2' && P.age === 31, 'профиль приводится к норме');
  assert(Life.validateProfile({ job: { start: '18:00', end: '09:00' } }).error, 'конец работы раньше начала — ошибка');
  assert(Life.validateProfile({ home: 'nowhere', country: 'zz' }).profile.home === 'home0', 'неизвестный дом — первый дом');
  assert(Life.validateEvent({ kind: 'installment', title: 'Телефон', price: 1200, months: 0 }).error && Life.validateEvent({ kind: 'hack', title: 'x', price: 1 }).error && Life.validateEvent({ kind: 'purchase', title: 'A', price: 1 }).error, 'неверные события отклоняются');
  P.salary.since = '2026-09-01';
  const w = Life.wallet(P, [{ id: 1, kind: 'installment', title: 'iPhone', price: 12000000, months: 12, at: '2026-10-05', category: 'tech' }, { id: 2, kind: 'purchase', title: 'Cobalt', price: 9000000, at: '2026-11-20', category: 'car', model: 'sedan' }, { id: 3, kind: 'food', title: 'Плов', price: 60000, at: '2026-11-29', category: 'food' }], new Date('2026-11-29T12:00:00Z'));
  assert(w.balance === 5000000 + 3 * 8000000 - 2 * 1000000 - 9000000 - 60000, 'баланс: накопления + 3 зарплаты − 2 платежа − машина − еда = ' + w.balance);
  assert(w.income === 8000000 && w.spent === 1000000 + 9000000 + 60000, 'доход и расходы за месяц');
  assert(w.installments[0].paid === 2 && w.installments[0].left === 10000000 && w.installments[0].next === '2026-12-05', 'рассрочка: 2 из 12, следующий платёж 5 декабря');
  assert(Life.wallet({ consent: {} }, [], new Date()) === null, 'без согласия на деньги — кошелька нет');
  const ch = Life.cityCharacter({ handle: 'ayub' }, P, [{ category: 'car', kind: 'purchase', model: 'suv' }], { config: { body: 'm_casual' } });
  const pub = Life.cityCharacter({ handle: 'ayub' }, { ...P, consent: { ...P.consent, public: true } }, [{ category: 'car', kind: 'purchase', model: 'suv' }], { config: {} }, { forOthers: true });
  assert(ch.car === 'suv' && ch.job === 'banker' && ch.hours.start === 9 && pub && pub.car === null && !('wallet' in pub) && Life.cityCharacter({ handle: 'x' }, P, [], {}, { forOthers: true }) === null, 'себе — машина и график; другим — только если разрешено и без денег');
  const me = City.residents(new Date(2026, 11, 2, 10), [ch], 'uz').find((r) => r.id === 'life-ayub');
  assert(City.lifeAt(me, new Date(2026, 11, 2, 10)).what.includes('Банк') && City.lifeAt(me, new Date(2026, 11, 2, 3)).act === 'sleep' && me.age === 31, 'персонаж-банкир: в 10 утра в банке, ночью спит');

  // ---- API ----
  const mk = async (n) => {
    const cookie = await login(`l${n}-${sfx}@test.local`), handle = `l${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b'), C = await mk('c');
  assert((await fetch(HTTP + '/api/life')).status === 401, 'без входа — 401');
  let g = (await A.call('GET', '/api/life')).body;
  assert(g.profile === null && Object.keys(g.consents).length === 5 && g.jobs.some((j) => j.id === 'banker') && g.wallet === null, 'сначала профиля нет');
  assert((await A.call('POST', '/api/life/event', { kind: 'purchase', title: 'Машина', price: 100 })).status === 403, 'без согласия покупки не принимаются');
  g = (await A.call('POST', '/api/life', { consent: { work: true, money: true, food: true, love: true, public: true }, job: { title: 'Банкир', city: 'banker', start: '09:00', end: '18:00', days: [1, 2, 3, 4, 5] }, salary: { amount: 1000, currency: 'USD', payday: 5, savings: 2000 }, country: 'uz', home: 'home3', age: 30 })).body;
  assert(g.profile.consent.money && g.wallet.balance === 2000 && g.wallet.sign === '$', 'профиль сохранён, кошелёк с накоплениями');
  g = (await A.call('POST', '/api/life/event', { kind: 'installment', title: 'Ноутбук', price: 1200, months: 12, category: 'tech' })).body;
  assert(g.wallet.installments[0].monthly === 100 && g.wallet.installments[0].paid === 1 && g.wallet.balance === 1900, 'рассрочка: первый платёж списан сразу');
  g = (await A.call('POST', '/api/life/event', { kind: 'purchase', title: 'Chevrolet', price: 500, category: 'car', model: 'suv' })).body;
  g = (await A.call('POST', '/api/life/event', { kind: 'food', title: 'Плов', price: 5 })).body;
  assert(g.wallet.balance === 1395 && g.events.length === 3, 'покупка и еда списаны');
  const ev = g.events.find((e) => e.kind === 'food');
  assert((await B.call('DELETE', `/api/life/event/${ev.id}`)).status === 404, 'чужую запись не удалить');
  assert((await A.call('DELETE', `/api/life/event/${ev.id}`)).body.wallet.balance === 1400, 'свою — удалить');
  // пара: только взаимно
  assert((await A.call('POST', '/api/life/partner', { handle: B.handle })).body.partner.status === 'pending', 'A предложил B');
  assert((await B.call('POST', '/api/life/partner', { accept: A.handle })).status === 403, 'B без согласия на отношения принять не может');
  await B.call('POST', '/api/life', { consent: { love: true, work: true, public: false }, job: { city: 'office' }, country: 'uz', home: 'home5' });
  assert((await B.call('GET', '/api/life')).body.partner.incoming === true, 'у B — входящее предложение');
  assert((await C.call('POST', '/api/life/partner', { accept: A.handle })).status === 403 || (await C.call('POST', '/api/life/partner', { accept: A.handle })).status === 404, 'посторонний не примет чужое предложение');
  assert((await B.call('POST', '/api/life/partner', { accept: A.handle })).body.partner.status === 'accepted', 'B принял — пара');
  const cityB = (await B.call('GET', '/api/city?country=uz')).body;
  assert(cityB.me.home === 'home3', 'у пары общий дом — дом того, кто предложил');
  // что видят другие: A разрешил «показывать» — C видит работу, но не машину и не деньги; B не разрешал — его не видно
  const cityC = (await C.call('GET', '/api/city?country=uz')).body;
  const seenA = cityC.life.find((x) => x.owner === A.handle);
  assert(seenA && seenA.job === 'banker' && seenA.car === null && !JSON.stringify(seenA).includes('1000') && !cityC.life.some((x) => x.owner === B.handle), 'другие видят только работу и только тех, кто разрешил');
  const cityA = (await A.call('GET', '/api/city?country=uz')).body;
  assert(cityA.me.car === 'suv' && cityA.me.job === 'banker' && !cityA.life.some((x) => x.owner === A.handle), 'себе — своя машина и работа, себя в списке чужих нет');
  // отозвал согласие на отношения — пара распалась
  await B.call('POST', '/api/life', { consent: { love: false }, country: 'uz', home: 'home5' });
  assert((await A.call('GET', '/api/life')).body.partner === null, 'согласие отозвано — пары нет');
  // стереть всё
  const wiped = (await A.call('DELETE', '/api/life')).body;
  assert(wiped.profile === null && wiped.events.length === 0 && wiped.wallet === null && !(await C.call('GET', '/api/city?country=uz')).body.life.some((x) => x.owner === A.handle), '«Стереть всё» — ничего не осталось');

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.addCookies([{ name: 'pb_sid', value: C.cookie.split('=')[1], url: HTTP }]);
  await ctx.addInitScript(() => { localStorage.setItem('pb_city_country', '"uz"'); localStorage.setItem('pb_world_time', '11'); localStorage.setItem('pb_world_wx', '"sun"'); });
  const page = await ctx.newPage(), bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('dialog', (d) => d.accept('Плов'));
  await page.goto(HTTP + '/#world');
  await page.waitForFunction(() => window.pbGame?.state().loaded, null, { timeout: 90000 });
  await page.click('[data-wtab="city"]');
  await page.waitForFunction(() => window.pbGame?.city && window.pbGame.state().loaded, null, { timeout: 120000 });
  await page.waitForSelector('#cLife [data-lopen]');
  assert(/повторять вашу жизнь/.test(await page.textContent('#cLife')), 'в панели города — «Моя жизнь в городе»');
  await page.click('#cLife [data-lopen]');
  await page.waitForSelector('#lifeForm');
  for (const k of ['work', 'money', 'food']) await page.check(`#lifeForm [name="c_${k}"]`);
  await page.fill('#lifeForm [name="jtitle"]', 'Банкир');
  await page.selectOption('#lifeForm [name="jcity"]', 'banker');
  await page.fill('#lifeForm [name="samount"]', '9 000 000');
  await page.fill('#lifeForm [name="ssave"]', '20000000');
  await page.selectOption('#lifeForm [name="home"]', 'home1');
  await page.click('#lifeForm button:not([type])');
  await page.waitForSelector('#lifeBuy');
  await page.selectOption('#lifeBuy [name="category"]', 'car');
  await page.fill('#lifeBuy [name="title"]', 'Chevrolet Cobalt');
  await page.fill('#lifeBuy [name="price"]', '150000000');
  await page.click('#lifeBuy button');
  await page.waitForFunction(() => pbGame.state().lifeCar?.home === 'home1', null, { timeout: 20000 });
  assert(/Chevrolet Cobalt/.test(await page.textContent('#lifeModal')), 'покупка в кошельке, машина у дома в городе');
  await page.click('#lifeModal [data-close]');
  assert(/Банкир/.test(await page.textContent('#cLife')) && /👛/.test(await page.textContent('#cLife')), 'в панели: кем работает персонаж и кошелёк');
  // заказ еды — курьер приходит к персонажу
  await page.click('#cLife [data-lfood]');
  await page.waitForFunction(() => pbGame.state().couriers === 1, null, { timeout: 20000 });
  await page.evaluate(() => pbGame.simulate(8));
  assert(await page.evaluate(() => pbGame.state().delivered === 1), 'курьер принёс заказ');
  await page.screenshot({ path: '/tmp/life-test.png' });
  assert(!bad.length, 'без ошибок: ' + bad.join('; '));
  await browser.close();
  console.log('LIFE: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
