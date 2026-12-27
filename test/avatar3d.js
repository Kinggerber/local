// 3D-аватар в профиле и портреты в списках: только сохранённые аватары, живой 3D в профиле, выключатель.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const sfx = Date.now().toString(36);
async function call(cookie, method, url, body) {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}

(async () => {
  const a = await login(`a3-${sfx}@test.local`), b = await login(`a3b-${sfx}@test.local`);
  const ha = `aa${sfx}`.slice(0, 18), hb = `ab${sfx}`.slice(0, 18);
  await call(a, 'POST', '/api/me', { handle: ha });
  await call(b, 'POST', '/api/me', { handle: hb });
  assert((await call(null, 'GET', `/api/3d/avatars?handles=${ha}`)).status === 401, 'портреты — после входа');
  await call(a, 'POST', '/api/3d/avatar', { hair: 'curly', top: '#dc2626', accessories: ['music'] });
  let r = await call(b, 'GET', `/api/3d/avatars?handles=${ha},${hb},nobody-${sfx}`);
  assert(Object.keys(r.data).join() === ha && r.data[ha].config.hair === 'curly' && r.data[ha].aura, 'только сохранённые 3D-аватары, без лишних людей');
  await call(b, 'POST', '/api/friends', { action: 'request', handle: ha });
  await call(a, 'POST', '/api/friends', { action: 'accept', handle: hb });

  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pb_sid', value: b.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/#community');
  await page.waitForSelector(`#friendsBody .ava.a3d[data-a3d="${ha}"]`);
  assert(await page.$eval(`#friendsBody .ava[data-a3d="${ha}"]`, (e) => /url\("?data:image\/png/.test(e.style.backgroundImage) && e.textContent === ''), 'в списке друзей — портрет с 3D-аватара');
  assert(!(await page.$(`.ava.a3d[data-a3d="${hb}"]`)), 'у кого нет 3D-аватара — остаётся эмодзи');
  await page.click(`#friendsBody [data-user="${ha}"]`);
  await page.waitForSelector('.profile-modal .pv3d canvas');
  assert(true, 'в профиле — живой 3D-аватар');
  await page.click('.profile-modal [data-close]');
  assert(!(await page.$('.pv3d')), 'закрыли профиль — 3D освобождён');
  // кэш: после перезагрузки портрет берётся из браузера без перерисовки
  await page.reload();
  await page.waitForSelector(`#friendsBody .ava.a3d[data-a3d="${ha}"]`);
  assert(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('pb_a3d_cache'))).length === 1), 'портрет запомнен в браузере');
  // выключатель в разделе 3D
  await page.goto(HTTP + '/?x=1#world');
  await page.waitForSelector('[data-wtab="world"].on'); // первой открывается «Мой мир»
  await page.click('[data-wtab="avatar"]');
  await page.waitForSelector('#a3dToggle');
  await page.uncheck('#a3dToggle');
  await page.goto(HTTP + '/?x=2#community');
  await page.waitForSelector(`#friendsBody .ava[data-a3d="${ha}"]`);
  await page.waitForTimeout(500);
  assert(await page.$eval(`#friendsBody .ava[data-a3d="${ha}"]`, (e) => !e.classList.contains('a3d') && e.textContent.length > 0), 'портреты можно выключить');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('AVATAR3D: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
