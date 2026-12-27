// Город под страну: профили (имена, вера, святыни), мечеть и храм, пятничный намаз и воскресная служба,
// свои жители по странам, отдельные комнаты стран, мини-карта, азан и колокола в браузере.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const City = require('../public/city.js'), Parts = require('../public/parts.js');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);

(async () => {
  // ---- страны ----
  assert(City.countryOf('Узбекистан') === 'uz' && City.countryOf('', 'Asia/Tashkent') === 'uz' && City.countryOf('Россия') === 'ru' && City.countryOf('', 'Europe/Moscow') === 'ru'
    && City.countryOf('Türkiye') === 'tr' && City.countryOf('Germany') === 'west' && City.countryOf('', 'Asia/Almaty') === 'kz' && City.countryOf('', 'UTC') === 'mix', 'страна по названию и часовому поясу');
  let fri = new Date(2026, 11, 1); while (fri.getDay() !== 5) fri = new Date(fri.getTime() + 86400000);
  const at = (base, h, m = 0) => new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m);
  const sun = new Date(fri.getTime() + 2 * 86400000);
  const uz = City.cityAt(at(fri, 10), 'uz'), tr = City.cityAt(at(fri, 10), 'tr'), west = City.cityAt(at(fri, 10), 'west'), ru = City.cityAt(at(fri, 10), 'ru');
  const ids = (c) => c.buildings.map((b) => b.id);
  assert(ids(uz).includes('mosque') && ids(uz).includes('church') && ids(tr).includes('mosque') && !ids(tr).includes('church') && !ids(west).includes('mosque') && ids(west).includes('church'), 'святыни по стране: УЗ — мечеть и храм, Турция — мечеть, Европа — храм');
  assert(uz.places.cafe.title.startsWith('Чайхана') && west.places.cafe.title.includes('Coffee'), 'чайхана в Узбекистане, кофейня на Западе');
  assert(west.shells.length > uz.shells.length, 'где нет мечети — на её месте обычные дома');
  assert(uz.parts.some((p) => p.b === 'mosque' && p.t === 'dome') && uz.parts.some((p) => p.b === 'mosque' && p.t === 'minaret') && uz.parts.some((p) => p.b === 'church' && p.t === 'bell_tower' && p.m === 'metal') && west.parts.some((p) => p.t === 'bell_tower' && p.m === 'stone'),
    'купол и минарет у мечети; колокольня — с луковицей или шпилем');
  assert(uz.parts.every((p) => Parts.PARTS[p.t]) && ['dome', 'minaret', 'bell_tower'].every((t) => Parts.PARTS[t]), 'новые детали есть и в конструкторе');
  const roads = City.STREETS.flatMap((s) => [{ x0: -80, x1: 80, z0: s - 4, z1: s + 4 }, { x0: s - 4, x1: s + 4, z0: -80, z1: 80 }]);
  const cross = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
  const bl = [...uz.buildings, uz.site].filter(Boolean);
  assert(bl.every((b) => !roads.some((r) => cross(b, r))) && bl.every((b, i) => bl.every((o, j) => i === j || !cross(b, o))), 'мечеть и храм не на дорогах и ни с чем не пересекаются');
  const uzNames = City.residents(at(fri, 10), [], 'uz').map((r) => r.name), westNames = City.residents(at(fri, 10), [], 'west').map((r) => r.name);
  assert(uzNames.some((n) => ['Бобур', 'Шерзод', 'Дилноза', 'Севара', 'Отабек', 'Мохира', 'Ислом', 'Жасур', 'Азиз', 'Малика'].includes(n)) && westNames.every((n) => /^[A-Za-zé]+$/.test(n)), 'имена жителей — по стране');
  // ---- молитва по распорядку ----
  const acts = (country, d) => { const rs = City.residents(d, [], country), o = { pray: 0, place: {} }; rs.forEach((r) => { const L = City.lifeAt(r, d); if (L.act === 'pray') { o.pray++; o.place[L.place] = (o.place[L.place] || 0) + 1; o.yaw = L.yaw; } }); return o; };
  const juma = acts('uz', at(fri, 13, 5));
  assert(juma.pray >= 10 && juma.place.mosque >= 10, `пятница, 13:05 в Узбекистане — намаз в мечети: ${JSON.stringify(juma)}`);
  const q = (242 * Math.PI) / 180;
  assert(Math.abs(juma.yaw - Math.atan2(Math.sin(q), -Math.cos(q))) < 1e-6, 'молящиеся стоят лицом к кибле');
  const service = acts('ru', at(sun, 10));
  assert(service.place.church >= 8, `воскресенье, 10:00 в России — служба в храме: ${JSON.stringify(service)}`);
  assert(!acts('west', at(fri, 13, 5)).place.mosque, 'где нет мечети — туда никто не идёт');
  assert(acts('uz', at(fri, 3)).pray === 0, 'ночью все спят');
  // свой житель: страна и вера
  const v = City.validateResident({ name: 'Отабек', gender: 'm', body: 'm_casual', home: 'home1', country: 'uz', faith: 'muslim' }).resident;
  assert(v.country === 'uz' && v.faith === 'muslim' && City.validateResident({ name: 'Ли', gender: 'm', body: 'm_casual', home: 'home1', country: 'mars', faith: 'x' }).resident.country === 'mix', 'страна и вера своего жителя проверяются');

  // ---- API: свои жители живут в городе своей страны ----
  const mk = async (n) => {
    const cookie = await login(`h${n}-${sfx}@test.local`), handle = `h${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b'), C = await mk('c');
  const made = await A.call('POST', '/api/city/resident', { name: 'Отабек', gender: 'm', body: 'm_casual', home: 'home1', job: 'office', country: 'uz', faith: 'muslim', cfg: { skin: '#c98f6b' } });
  assert(made.status === 200 && made.body.country === 'uz', 'житель поселён в Узбекистане');
  const inUz = (await B.call('GET', '/api/city?country=uz')).body, inRu = (await B.call('GET', '/api/city?country=ru')).body;
  assert(inUz.residents.some((r) => r.name === 'Отабек' && r.faith === 'muslim') && !inRu.residents.some((r) => r.owner === A.handle), 'его видно в городе Узбекистана и не видно в России');
  assert((await B.call('GET', '/api/city?country=zz')).body.country === 'mix', 'неизвестная страна — смешанный город');
  const mineId = made.body.residents.find((r) => r.owner === A.handle).id;
  assert((await A.call('DELETE', `/api/city/resident/${mineId}?country=uz`)).body.residents.every((r) => r.id !== mineId), 'выселили');

  // ---- комнаты стран ----
  const wa = await client(A.cookie), wb = await client(B.cookie), wc = await client(C.cookie);
  wa.send({ type: 'world_join', place: 'city', country: 'uz' });
  await wait(() => ev(wa, 'world_joined').length);
  wb.send({ type: 'world_join', place: 'city', country: 'ru' });
  await wait(() => ev(wb, 'world_joined').length);
  wc.send({ type: 'world_join', place: 'city', country: 'uz' });
  await wait(() => ev(wc, 'world_joined').length);
  assert(ev(wc, 'world_joined')[0].peers.some((p) => p.handle === A.handle) && !ev(wb, 'world_joined')[0].peers.some((p) => p.handle === A.handle), 'в городе Узбекистана видят друг друга, в России — нет');
  for (const w of [wa, wb, wc]) w.ws.close();

  // ---- браузер: город Узбекистана, мини-карта, мечеть, азан ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.addCookies([{ name: 'pb_sid', value: B.cookie.split('=')[1], url: HTTP }]);
  await ctx.addInitScript(() => { localStorage.setItem('pb_city_country', '"uz"'); localStorage.setItem('pb_world_wx', '"sun"'); localStorage.setItem('pb_world_time', '13'); });
  const page = await ctx.newPage(), bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push(m.text()); });
  await page.goto(HTTP + '/#world');
  await page.waitForFunction(() => window.pbGame?.state().loaded, null, { timeout: 90000 });
  await page.click('[data-wtab="city"]');
  await page.waitForFunction(() => window.pbGame?.city && window.pbGame.state().loaded, null, { timeout: 120000 });
  assert(/🇺🇿 Узбекистан/.test(await page.textContent('#worldTitle')) && (await page.inputValue('#cityCountry')) === 'uz', 'город Узбекистана: в заголовке и в выборе страны');
  const lm = await page.evaluate(() => pbGame.landmarks().map((h) => h.kind).sort().join());
  assert(lm === 'church,mosque', 'в городе есть мечеть и храм: ' + lm);
  assert(await page.$('#worldView .minimap canvas'), 'мини-карта на экране');
  // нажатие на мечеть на мини-карте — переход к ней
  const box = await page.locator('#worldView .minimap').boundingBox();
  const K = box.width / 224;
  await page.mouse.click(box.x + (48 + 112) * K, box.y + (47 + 112) * K);
  const pos = await page.evaluate(() => pbGame.state().pos);
  assert(Math.abs(pos.x - 47) < 0.5 && Math.abs(pos.z - 29) < 0.5, 'по нажатию на мечеть на карте — у её входа: ' + JSON.stringify(pos));
  await page.evaluate(() => { pbGame.joystick(0, 1); pbGame.simulate(6.5); pbGame.joystick(0, 0); pbGame.simulate(0.5); });
  assert((await page.evaluate(() => pbGame.state().inside)) === 'mosque', 'зашли в мечеть');
  // азан: облачко, свет минарета, подсказка; клавиша M прячет карту
  assert(await page.evaluate(() => cityHoly('mosque', 'Азан: время намаза Зухр')), 'азан звучит в городе с мечетью');
  assert(/Азан: время намаза Зухр/.test(await page.textContent('#worldHint')), 'подсказка об азане');
  assert(await page.evaluate(() => cityHoly('church', 'Колокольный звон')), 'колокола у храма');
  await page.keyboard.press('KeyM');
  assert(await page.evaluate(() => document.querySelector('#worldView .minimap').style.display === 'none'), 'M — спрятать карту');
  // смена страны — другой город
  await page.selectOption('#cityCountry', 'tr');
  await page.waitForFunction(() => window.pbGame?.city && pbGame.state().loaded && pbGame.country()?.id === 'tr', null, { timeout: 120000 });
  assert((await page.evaluate(() => pbGame.landmarks().map((h) => h.kind).join())) === 'mosque' && /Турция/.test(await page.textContent('#worldTitle')), 'Турция: только мечеть, заголовок сменился');
  assert(!bad.length, 'без ошибок и нарушений CSP:\n' + bad.join('\n'));
  await browser.close();
  console.log('HOLY: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
