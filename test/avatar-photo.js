// Аватар по своему фото: подтверждение «это я», хранение только при показе, удаление метаданных, видимость, настройки, удаление;
// в браузере — кадрирование, цвета с фото, лицо на 3D-аватаре, фото профиля в портретах.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const W = require('../world3d');
const sfx = Date.now().toString(36);
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z', 'base64');
function withExif(jpeg) {
  const d = Buffer.from('Exif\0\0GPSLatitude 41.3111 GPSLongitude 69.2797', 'latin1'), h = Buffer.from([0xff, 0xe1, 0, 0]);
  h.writeUInt16BE(d.length + 2, 2);
  return Buffer.concat([jpeg.slice(0, 2), h, d, jpeg.slice(2)]);
}
const call = async (cookie, method, url, body, type = 'application/json') => {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': type }, body: body == null ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  const buf = Buffer.from(await r.arrayBuffer());
  let json = null; try { json = JSON.parse(buf.toString()); } catch {}
  return { status: r.status, json, buf, type: r.headers.get('content-type') };
};
const dist = (a, b) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const [x, y] = [p(a), p(b)]; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };

(async () => {
  // свой тон кожи из фото сохраняется
  assert(W.validateAvatar({ skin: '#c48a66' }).avatar.skin === '#c48a66' && W.validateAvatar({ skin: 'red' }).avatar.skin === W.DEFAULT_AVATAR.skin, 'тон кожи: любой цвет #rrggbb');

  const a = await login(`ph-${sfx}@test.local`), b = await login(`ph2-${sfx}@test.local`);
  const ha = `pha${sfx}`.slice(0, 20);
  await call(a, 'POST', '/api/me', { handle: ha }); await call(b, 'POST', '/api/me', { handle: `phb${sfx}`.slice(0, 20) });
  const up = (q, body = withExif(JPEG), type = 'image/jpeg') => call(a, 'POST', '/api/3d/photo?' + q, body, type);
  assert((await up('portrait=1&face=1')).status === 400, 'без подтверждения «на фото я» — отказ');
  assert((await up('mine=1')).status === 400, 'нигде не показывать — значит, и хранить незачем');
  assert((await up('portrait=1&mine=1', Buffer.from('<svg onload=alert(1)>'), 'image/svg+xml')).status === 400, 'не фото — отказ');
  assert((await up('portrait=1&mine=1', Buffer.alloc(700 * 1024, 1))).status === 413, 'больше 600 КБ — отказ');
  assert((await call(null, 'POST', '/api/3d/photo?portrait=1&mine=1', JPEG, 'image/jpeg')).status === 401, 'только после входа');
  let r = await up('portrait=1&face=1&mine=1');
  assert(r.status === 200 && r.json.photo.portrait && r.json.photo.face3d && r.json.photo.v, 'фото сохранено: портрет и лицо на 3D');
  const ph = await call(b, 'GET', `/api/3d/photo/${ha}`);
  assert(ph.status === 200 && ph.type === 'image/jpeg' && !ph.buf.includes(Buffer.from('GPSLatitude')) && !ph.buf.includes(Buffer.from('Exif')), 'другим виден снимок без метаданных (GPS удалён)');
  assert((await call(null, 'GET', `/api/3d/photo/${ha}`)).status === 401, 'без входа фото не отдаётся');
  const list = (await call(b, 'GET', `/api/3d/avatars?handles=${ha}`)).json;
  assert(list[ha]?.photo?.portrait === true && list[ha].photo.face3d === true, 'в списках видно, что у человека фото (без самого снимка)');
  r = await call(a, 'POST', '/api/3d/photo/settings', { portrait: false, face3d: true });
  assert(r.json.photo.portrait === false && r.json.photo.face3d === true, 'настройки показа меняются');
  r = await call(a, 'POST', '/api/3d/photo/settings', { portrait: false, face3d: false });
  assert(r.json.photo === null && (await call(b, 'GET', `/api/3d/photo/${ha}`)).status === 404, 'выключили всё — фото удалено с сервера');
  await up('portrait=1&mine=1');
  await call(a, 'POST', '/api/3d/photo/delete', {});
  assert((await call(b, 'GET', `/api/3d/photo/${ha}`)).status === 404 && (await call(a, 'GET', '/api/3d/avatar')).json.photo === null, 'кнопка «удалить фото»');

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies([{ name: 'pb_sid', value: a.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/#world');
  await page.waitForSelector('[data-wtab="world"].on'); // первой открывается «Мой мир»
  await page.click('[data-wtab="avatar"]');
  await page.waitForSelector('[data-avphoto]');
  // «фото»: нарисованное лицо — кожа, тёмно-каштановые волосы, синие глаза
  const png = Buffer.from((await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 800; const g = c.getContext('2d');
    g.fillStyle = '#9fb7c9'; g.fillRect(0, 0, 600, 800);
    g.fillStyle = '#4a2a17'; g.beginPath(); g.ellipse(300, 330, 230, 300, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#c98f6b'; g.beginPath(); g.ellipse(300, 420, 180, 240, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; for (const x of [240, 360]) { g.beginPath(); g.ellipse(x, 396, 26, 14, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#1f4e9c'; for (const x of [240, 360]) { g.beginPath(); g.arc(x, 396, 11, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = '#8a3b33'; g.lineWidth = 8; g.beginPath(); g.arc(300, 520, 45, 0.2, Math.PI - 0.2); g.stroke();
    return c.toDataURL('image/png');
  })).split(',')[1], 'base64');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-avphoto]')]);
  await chooser.setFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
  await page.waitForSelector('.fp-modal canvas');
  // совместить: лицо на рисунке чуть ниже центра — сдвигаем снимок вверх перетаскиванием
  const st = await page.$('.fp-stage');
  const bx = await st.boundingBox();
  await page.mouse.move(bx.x + 160, bx.y + 160); await page.mouse.down(); await page.mouse.move(bx.x + 160, bx.y + 149, { steps: 4 }); await page.mouse.up();
  await page.click('[data-fp="next"]');
  await page.waitForSelector('[data-fp="step2"]:not([hidden])');
  const col = await page.$$eval('[data-c]', (xs) => Object.fromEntries(xs.map((x) => [x.dataset.c, x.value])));
  assert(dist(col.skin, '#c98f6b') < 40, `тон кожи с фото: ${col.skin} ≈ #c98f6b`);
  assert(dist(col.hair, '#4a2a17') < 50, `цвет волос с фото: ${col.hair} ≈ #4a2a17`);
  assert(dist(col.eyes, '#1f4e9c') < 120 && parseInt(col.eyes.slice(5, 7), 16) > parseInt(col.eyes.slice(1, 3), 16), `глаза голубые: ${col.eyes}`);
  // без галочек фото не уходит на сервер
  await page.check('[data-o="face3d"]');
  assert(await page.isVisible('[data-fp="mineRow"]'), 'при показе фото — просим подтвердить, что на нём вы');
  await page.click('[data-fp="next"]');
  assert(/Подтвердите/.test(await page.textContent('[data-fp="err"]')), 'без подтверждения не применяется');
  await page.check('[data-o="mine"]');
  await page.click('[data-fp="next"]');
  await page.waitForSelector('.fp-modal', { state: 'detached' });
  await page.waitForSelector('.avphoto img');
  const saved = (await call(a, 'GET', '/api/3d/avatar')).json;
  assert(saved.photo?.face3d === true && saved.photo.portrait === false && dist(saved.config.skin, '#c98f6b') < 40 && saved.config.eyes === col.eyes, 'сохранено: лицо на 3D и цвета с фото');
  const img = await call(a, 'GET', `/api/3d/photo/${ha}`);
  assert(img.status === 200 && img.buf.length < 120_000, 'на сервере — маленький снимок 384×384, а не исходное фото');
  await page.waitForTimeout(1200);
  if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/avatar-photo.png' }); // снимок для отчёта
  // портрет с лицом с фото у другого человека в списках
  const pb = await (await browser.newContext()).newPage();
  await pb.context().addCookies([{ name: 'pb_sid', value: b.split('=')[1], url: HTTP }]);
  await pb.goto(HTTP + '/');
  const portrait = await pb.evaluate(async (h) => { const W3 = await import('/world3d.mjs'); const got = await (await fetch('/api/3d/avatars?handles=' + h)).json(); return W3.renderPortraitWithFace(got[h].config, W3.faceOf({ ...got[h], handle: h }), 64); }, ha);
  assert(/^data:image\/png;base64,/.test(portrait) && portrait.length > 2000, '3D-портрет с лицом с фото рисуется');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('AVATAR PHOTO: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
