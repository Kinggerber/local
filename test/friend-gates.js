// Ворота к друзьям в «Стране»: на улице друзей в домашнем городе — арка на каждого, к кому можно в гости
// (друзья и близкие с ником, по настройке «Кто может приходить»); 🟢 — хозяин дома; E — в гости на его участок,
// «Вернуться в страну» — к той же арке. Посторонним ворот нет; закрыл участок — ворота исчезают.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const sfx = Date.now().toString(36);

(async () => {
  const mk = async (n) => {
    const cookie = await login(`fg${n}-${sfx}@test.local`), handle = `fg${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b'), C = await mk('c'), D = await mk('d');
  // A и D — друзья B; C — посторонний (у него ворот к B нет, а к A — тоже нет)
  await A.call('POST', '/api/friends', { action: 'request', handle: B.handle });
  await B.call('POST', '/api/friends', { action: 'accept', handle: A.handle });
  await D.call('POST', '/api/friends', { action: 'request', handle: B.handle });
  await B.call('POST', '/api/friends', { action: 'accept', handle: D.handle });
  await A.call('POST', '/api/world/plot', { parts: [{ t: 'sofa', x: 0, z: 0 }] });
  // A сейчас у себя на участке — у его ворот будет 🟢
  const wa = await client(A.cookie);
  wa.send({ type: 'world_join', owner: A.handle });
  await wait(() => wa.events.some((e) => e.type === 'world_joined'));

  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const open = async (who) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addCookies([{ name: 'pb_sid', value: who.cookie.split('=')[1], url: HTTP }]);
    const page = await ctx.newPage();
    page.bad = [];
    page.on('pageerror', (e) => page.bad.push(e.message));
    page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) page.bad.push('CSP: ' + m.text()); });
    await page.goto(HTTP + '/#world');
    await page.waitForSelector('[data-wtab="country"]');
    await page.click('[data-wtab="country"]');
    await page.waitForFunction(() => window.pbGame?.uz && pbGame.state().loaded, null, { timeout: 180000 });
    return page;
  };
  const countryReady = (page) => page.waitForFunction(() => window.pbGame?.uz && pbGame.state().loaded, null, { timeout: 180000 });
  const friendGates = (page) => page.evaluate(() => pbGame.gates().filter((q) => q.kind === 'friend'));

  const page = await open(B);
  await page.waitForFunction(() => pbGame.gates().filter((q) => q.kind === 'friend').length === 2, null, { timeout: 15000 });
  let fr = await friendGates(page);
  const toA = fr.find((q) => q.handle === A.handle), all = await page.evaluate(() => pbGame.gates());
  assert(toA && fr.some((q) => q.handle === D.handle), 'у B — ворота к обоим друзьям');
  assert(toA.online === true && !fr.find((q) => q.handle === D.handle).online, '🟢 — у того, кто дома');
  assert(fr.every((q) => q.city === 'Ташкент' && !q.home), 'улица друзей — в домашнем городе');
  assert(all.filter((q) => q.home).length === 4, 'свои ворота на месте: их по-прежнему четверо');
  assert(fr.every((q) => all.every((o) => o.id === q.id || Math.hypot(o.x - q.x, o.z - q.z) > 9)), 'арки друзей не стоят на других воротах');
  await page.waitForSelector(`#uzFriends [data-uzgate="friend:${A.handle}"]`);
  assert((await page.textContent(`#uzFriends [data-uzgate="friend:${A.handle}"]`)).includes('🟢'), 'в панели — «Ворота к друзьям», с точкой «дома»');

  // к арке — подсказка с ником; E — в гости
  await page.click(`[data-uzgate="friend:${A.handle}"]`);
  await page.waitForFunction(() => !document.querySelector('.uzgate').hidden, null, { timeout: 5000 });
  const hud = await page.textContent('.uzgate');
  assert(hud.includes('В гости') && hud.includes(A.handle), 'у арки — «E — В гости: ник»: ' + hud);
  if (process.env.SHOT_DIR) await (await page.$('#worldView')).screenshot({ path: require('path').join(process.env.SHOT_DIR, 'friend-gate.png') });
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.pbGame && !pbGame.uz, null, { timeout: 60000 });
  assert(await page.evaluate((h) => worldTab === 'world' && worldOwner === h, A.handle), 'ворота привели на участок друга');
  await page.waitForFunction((h) => document.querySelector('#worldTitle')?.textContent.includes(h), A.handle, { timeout: 15000 });
  await wait(() => wa.events.some((e) => e.type === 'world_peer' && e.peer?.handle === B.handle), 15000);
  assert(true, 'хозяин увидел гостя');
  await page.waitForSelector('[data-uzback]');
  await page.click('[data-uzback]');
  await countryReady(page);
  const st = await page.evaluate(() => pbGame.state());
  assert(Math.hypot(st.x - toA.x, st.z - toA.z) < 8 && !st.inCar, 'обратно — к арке друга');
  assert(await page.evaluate(() => worldOwner === null), 'в стране — снова сам по себе');

  // A закрыл участок — ворота к нему исчезают (список обновляется сам; здесь — без ожидания 30 с)
  assert((await A.call('POST', '/api/world/visibility', { visibility: 'me' })).status === 200, 'A: «только я»');
  await page.waitForFunction(() => pbGame.gates().some((q) => q.kind === 'friend'), null, { timeout: 15000 });
  await page.evaluate(() => uzFriendGates());
  await page.waitForFunction((h) => !pbGame.gates().some((q) => q.handle === h), A.handle, { timeout: 10000 });
  fr = await friendGates(page);
  assert(fr.length === 1 && fr[0].handle === D.handle, 'закрытый участок — без ворот');
  assert(!(await page.$(`#uzFriends [data-uzgate="friend:${A.handle}"]`)), 'и в панели его нет');

  // посторонний: ни одной арки к друзьям, подсказка, как их получить
  const pc = await open(C);
  await pc.waitForSelector('#uzFriends');
  assert((await friendGates(pc)).length === 0 && (await pc.textContent('#uzFriends')).includes('Пока некуда'), 'у постороннего ворот к друзьям нет');

  for (const p of [page, pc]) assert(!p.bad.length, 'без ошибок и нарушений CSP: ' + p.bad.join('; '));
  wa.ws.close();
  await browser.close();
  console.log('FRIEND-GATES: все проверки пройдены');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
