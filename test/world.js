// 3D на сервере и в браузере: аватар, комнаты, живые данные, гости только у друзей, сцена рисуется.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const sfx = Date.now().toString(36);
async function call(cookie, method, url, body) {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}

(async () => {
  assert((await call(null, 'GET', '/api/3d/avatar')).status === 401, '3D только после входа');
  const a = await login(`w3-${sfx}@test.local`), b = await login(`w3b-${sfx}@test.local`), c = await login(`w3c-${sfx}@test.local`);
  const ha = `wa${sfx}`.slice(0, 18), hb = `wb${sfx}`.slice(0, 18);
  await call(a, 'POST', '/api/me', { handle: ha });
  await call(b, 'POST', '/api/me', { handle: hb });
  for (const t of ['running', 'f1']) await call(a, 'POST', '/api/me/interests/pref', { topic: t, value: 'like' });

  // ---- аватар ----
  let r = await call(a, 'GET', '/api/3d/avatar');
  assert(r.ok && !r.data.saved && r.data.level === 1 && r.data.suggested.includes('running') && r.data.suggested.includes('f1') && r.data.limits.accessories === 2 && r.data.itemTypes.sofa, 'аватар по умолчанию, подсказки по интересам, каталог');
  r = await call(a, 'POST', '/api/3d/avatar', { hair: 'bun', top: '#22c55e', pose: 'run', accessories: ['running', 'f1'] });
  assert(r.ok && r.data.saved && r.data.config.hair === 'bun' && r.data.config.accessories.join() === 'running,f1', 'аватар сохранён');
  assert((await call(a, 'POST', '/api/3d/avatar', { accessories: ['running', 'f1', 'music'] })).status === 403, 'обычный аккаунт: 2 аксессуара');
  r = await call(b, 'GET', `/api/3d/avatar/${ha}`);
  assert(r.ok && r.data.config.accessories.join() === 'running,f1' && !r.data.suggested, 'чужой аватар виден, а его интересы — нет');

  // ---- комнаты ----
  await call(a, 'POST', '/api/me/running/run', { date: new Date().toISOString().slice(0, 10), distance_km: 10, duration_sec: 3000 });
  r = await call(a, 'GET', '/api/3d/room/running');
  assert(r.ok && r.data.scene === 'stadium' && r.data.items.length === 0 && r.data.stats.weekKm === 10 && r.data.avatar.config.hair === 'bun', 'беговая комната: стадион, живые данные, мой аватар');
  r = await call(a, 'POST', '/api/3d/room/running', { items: [{ type: 'trophy', x: 1, z: 2, rot: 90 }, { type: 'plant', x: 50, z: 0 }] });
  assert(r.ok && r.data.items.length === 2 && r.data.items[1].x === 8.5, 'предметы сохранены, за стену не выходят');
  assert((await call(a, 'POST', '/api/3d/room/running', { items: Array(7).fill({ type: 'cube', x: 0, z: 0 }) })).status === 403, 'обычный аккаунт: 6 предметов');
  assert((await call(a, 'GET', '/api/3d/room/hack')).status === 404, 'тема только из каталога');
  // гости: только друзья
  assert((await call(b, 'GET', `/api/3d/room/${ha}/running`)).status === 404, 'не друг в комнату не попадёт');
  await call(b, 'POST', '/api/friends', { action: 'request', handle: ha });
  await call(a, 'POST', '/api/friends', { action: 'accept', handle: hb });
  r = await call(b, 'GET', `/api/3d/room/${ha}/running`);
  assert(r.ok && r.data.guest && r.data.items.length === 2 && r.data.owner.handle === ha && !r.data.stats, 'друг в гостях: предметы и аватар хозяина, без личных данных');
  assert((await call(b, 'GET', '/api/3d/rooms')).data.friends.some((x) => x.handle === ha && x.topic === 'running'), 'список комнат друзей');
  await call(a, 'POST', '/api/3d/room/running', { items: [{ type: 'trophy', x: 1, z: 2 }], visibility: 'me' });
  assert((await call(b, 'GET', `/api/3d/room/${ha}/running`)).status === 404, 'закрытая комната недоступна даже другу');
  assert((await call(c, 'GET', `/api/3d/room/${ha}/running`)).status === 404, 'посторонний — тоже');
  await call(a, 'POST', '/api/3d/room/running', { items: [{ type: 'trophy', x: 1, z: 2 }], visibility: 'friends' });

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 860 } });
  await ctx.addCookies([{ name: 'pb_sid', value: a.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/#world');
  await page.waitForSelector('[data-wtab="world"].on'); // первой открывается вкладка «Мой мир»
  await page.click('[data-wtab="avatar"]');
  await page.waitForSelector('#worldView canvas');
  await page.waitForSelector('#avSave');
  await page.waitForTimeout(800);
  // сцена действительно нарисована: в кадре много разных цветов
  const colors = async () => page.evaluate(() => {
    const src = document.querySelector('#worldView canvas'), c = document.createElement('canvas');
    c.width = 64; c.height = 64; c.getContext('2d').drawImage(src, 0, 0, 64, 64);
    const d = c.getContext('2d').getImageData(0, 0, 64, 64).data, set = new Set();
    for (let i = 0; i < d.length; i += 4) set.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4));
    return set.size;
  });
  assert(await colors() > 20, 'аватар нарисован (WebGL)');
  assert(/Повязка/.test(await page.textContent('#worldPanel')) && /Гоночный шлем/.test(await page.textContent('#worldPanel')), 'аксессуары по интересам в панели');
  await page.click('[data-pose="wave"]');
  await page.click('[data-hair="cap"]');
  await page.click('#avSave');
  await page.waitForFunction(() => /Аватар сохранён/.test(document.body.textContent));
  assert((await call(a, 'GET', '/api/3d/avatar')).data.config.hair === 'cap', 'аватар сохранён из браузера');
  // комната: поставить предмет кликом по полу
  await page.click('[data-wtab="rooms"]');
  await page.waitForSelector('[data-room="running"]');
  await page.click('[data-room="running"]');
  await page.waitForSelector('[data-additem="lamp"]');
  await page.waitForTimeout(500);
  assert(await colors() > 20, 'комната нарисована');
  await page.click('[data-additem="lamp"]');
  const box = await (await page.$('#worldView')).boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.82);
  await page.waitForFunction(() => /Обстановка · 2/.test(document.querySelector('#worldPanel').textContent));
  await page.waitForTimeout(900); // автосохранение
  const saved = (await call(a, 'GET', '/api/3d/room/running')).data.items;
  assert(saved.length === 2 && saved[1].type === 'lamp', 'предмет поставлен на пол и сохранён');
  // ссылка из раздела интереса открывает 3D-комнату
  await page.goto(HTTP + '/?r=1#i:f1');
  await page.waitForSelector('[data-room-topic="f1"]');
  await page.click('[data-room-topic="f1"]');
  await page.waitForFunction(() => /Формула-1/.test(document.querySelector('#worldTitle').textContent));
  // уход из раздела освобождает видеокарту
  await page.click('[data-section="arena"]');
  assert(!(await page.$('#worldView canvas')), '3D выключается при уходе из раздела');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('WORLD: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
