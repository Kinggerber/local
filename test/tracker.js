// Бег, авто, события на сервере и в браузере: только владелец видит свои данные, лимиты тарифа, клубные события, напоминания.
const { HTTP, ORIGIN, login, assert } = require('./helpers');

const sfx = Date.now().toString(36);
async function call(cookie, method, url, body) {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}
const today = new Date().toISOString().slice(0, 10);

(async () => {
  assert((await call(null, 'GET', '/api/me/running')).status === 401 && (await call(null, 'GET', '/api/events')).status === 401, 'без входа нельзя');
  const a = await login(`run-${sfx}@test.local`), b = await login(`run2-${sfx}@test.local`);

  // ---- бег ----
  let r = await call(a, 'POST', '/api/me/running/shoe', { name: 'Pegasus', limit_km: 100 });
  const shoe = r.data.shoes[0].id;
  r = await call(a, 'POST', '/api/me/running/run', { date: today, distance_km: 85, duration_sec: 85 * 330, shoe_id: shoe, note: 'длинная' });
  assert(r.ok && r.data.weekKm >= 85 && r.data.runs[0].pace === '5:30' && r.data.shoes[0].status.level === 'soon', 'пробежка: неделя, темп, износ кроссовок');
  assert(r.data.tips.some((x) => /углеводы/.test(x)), 'совет после длинной пробежки');
  assert((await call(a, 'POST', '/api/me/running/run', { date: today, distance_km: 10, duration_sec: 100 })).status === 400, 'неверная пробежка отклонена');
  await call(a, 'POST', '/api/me/running/shoe', { name: 'Вторая пара' });
  assert((await call(a, 'POST', '/api/me/running/shoe', { name: 'Третья пара' })).status === 403, 'обычный аккаунт: до 2 пар кроссовок');
  r = await call(b, 'POST', '/api/me/running/run', { date: today, distance_km: 5, duration_sec: 1500, shoe_id: shoe });
  assert(r.ok && !r.data.runs[0].shoe, 'чужие кроссовки к своей пробежке не привязать');
  assert((await call(b, 'GET', '/api/me/running')).data.runs.length === 1, 'другой человек не видит чужие пробежки');
  await call(b, 'POST', '/api/me/running/run/delete', { id: (await call(a, 'GET', '/api/me/running')).data.runs[0].id });
  assert((await call(a, 'GET', '/api/me/running')).data.runs.length === 1, 'чужую пробежку не удалить');
  r = await call(a, 'POST', '/api/me/running/steps', { day: today, steps: 12345 });
  r = await call(a, 'POST', '/api/me/running/goal', { weekly_km: 30 });
  assert(r.data.steps[0].steps === 12345 && r.data.goal === 30 && r.data.tips.some((x) => /выполнена/.test(x)), 'шаги и цель недели');
  const ints = await call(a, 'GET', '/api/me/interests');
  assert(ints.data.reasons.running?.includes('ваша активность'), 'пробежка — сигнал интереса к бегу');

  // ---- авто ----
  r = await call(a, 'GET', '/api/me/cars');
  assert(r.ok && r.data.cars.length === 0 && r.data.dream && r.data.dream.title, 'без машины — машина мечты по интересам');
  r = await call(a, 'POST', '/api/me/cars', { name: 'Cobalt', fuel: 'petrol', odometer: 10000 });
  const car = r.data.cars[0].id;
  assert((await call(a, 'POST', '/api/me/cars', { name: 'Вторая', fuel: 'diesel' })).status === 403, 'обычный аккаунт: одна машина');
  for (const f of [{ odometer: 10000, amount: 40, cost: 400 }, { odometer: 10500, amount: 40, cost: 400 }]) await call(a, 'POST', `/api/me/cars/${car}/fill`, { date: today, ...f, full: true });
  r = await call(a, 'POST', `/api/me/cars/${car}/service`, { title: 'Замена масла', every_km: 8000, last_km: 2000 });
  const c0 = r.data.cars[0];
  assert(c0.stats.per100 === 8 && c0.stats.costPerKm === 0.8 && c0.odometer === 10500 && c0.services[0].due.level === 'overdue', 'расход 8 л/100 км, ТО просрочено');
  r = await call(a, 'POST', '/api/me/cars/service/done', { id: c0.services[0].id, odometer: 10500 });
  assert(r.data.cars[0].services[0].due.level === 'ok', '«Сделано» сбрасывает напоминание');
  assert((await call(b, 'POST', `/api/me/cars/${car}/fill`, { date: today, odometer: 1, amount: 1 })).status === 404, 'в чужую машину не записать');
  assert((await call(b, 'POST', '/api/me/cars/service/done', { id: c0.services[0].id, odometer: 1 })).status === 404, 'чужое ТО не отметить');
  assert((await call(b, 'POST', '/api/me/cars/not-a-uuid/fill', { date: today, odometer: 1, amount: 1 })).status === 404, 'кривой id — 404, а не ошибка базы');

  // ---- события ----
  const soon = new Date(Date.now() + 3 * 3600000 + 20 * 60000).toISOString();
  r = await call(a, 'POST', '/api/events', { title: 'Забег 10 км в парке', topic: 'running', starts_at: soon, city: 'Ташкент', place: 'Парк', description: 'Темп 6:00' });
  const evId = r.data.id;
  assert(r.ok && evId, 'событие создано');
  r = await call(b, 'GET', '/api/events?topic=running');
  const seen = r.data.events.find((e) => e.id === evId);
  assert(seen && seen.going === 1 && !seen.me_going && !seen.mine, 'событие видно другим, автор уже идёт');
  await call(b, 'POST', '/api/events/rsvp', { id: evId });
  r = await call(b, 'GET', '/api/events?going=1');
  assert(r.data.events.some((e) => e.id === evId && e.me_going && e.going === 2), '«Иду» отмечено');
  assert((await call(b, 'POST', '/api/events/delete', { id: evId })).status === 404, 'чужое событие не удалить');
  assert((await call(a, 'POST', '/api/events', { title: 'Плохая ссылка', topic: 'running', starts_at: soon, link: 'javascript:alert(1)' })).status === 400, 'опасная ссылка отклонена');
  // клубное событие видят только участники
  const club = (await call(a, 'POST', '/api/clubs', { name: `Бегуны ${sfx}`, kind: 'interest', description: 'бег по утрам' })).data;
  const slug = club.slug || club.club?.slug;
  r = await call(b, 'POST', '/api/events', { title: 'Тайная встреча', topic: 'running', starts_at: soon, club_slug: slug });
  assert(r.status === 403, 'событие клуба создаёт только участник');
  r = await call(a, 'POST', '/api/events', { title: 'Встреча клуба', topic: 'running', starts_at: soon, club_slug: slug });
  const clubEv = r.data.id;
  assert(!(await call(b, 'GET', '/api/events')).data.events.some((e) => e.id === clubEv), 'не участник клубное событие не видит');
  assert((await call(b, 'POST', '/api/events/rsvp', { id: clubEv })).status === 404, 'и не может на него записаться');
  await call(a, 'POST', '/api/events', { title: 'Третье', topic: 'running', starts_at: soon });
  assert((await call(a, 'POST', '/api/events', { title: 'Четвёртое', topic: 'running', starts_at: soon })).status === 403, 'обычный аккаунт: до 3 предстоящих событий');

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pb_sid', value: b.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/#i:running');
  await page.waitForSelector('#runForm');
  // GPX из файла: заполняет форму, маршрут не уходит на сервер
  const sent = [];
  page.on('request', (q) => q.method() === 'POST' && sent.push(q.postData() || ''));
  const gpx = `<gpx><trk><name>Вечер</name><trkseg><trkpt lat="41.3" lon="69.24"><time>${today}T15:00:00Z</time></trkpt><trkpt lat="41.3045" lon="69.24"><time>${today}T15:05:00Z</time></trkpt><trkpt lat="41.309" lon="69.24"><time>${today}T15:10:00Z</time></trkpt></trkseg></trk></gpx>`;
  await page.setInputFiles('#gpxFile', { name: 'run.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx) });
  await page.waitForFunction(() => /Из файла/.test(document.querySelector('#runErr').textContent));
  await page.click('#runForm button');
  await page.waitForFunction(() => /GPX/.test(document.querySelector('#topicModule').textContent));
  assert(sent.length && !sent.some((x) => /41\.30|69\.24|trkpt/.test(x)), 'из GPX на сервер ушли только итоги, без координат');
  assert(/📅 События/.test(await page.textContent('#topicEvents')) && /Забег 10 км/.test(await page.textContent('#topicEvents')), 'в разделе «Бег» видны беговые события');
  await page.goto(HTTP + '/#i:cars');
  await page.waitForSelector('#topicModule .dream');
  await page.fill('#carForm [name=name]', 'Nexia');
  await page.fill('#carForm [name=odometer]', '50000');
  await page.click('#carForm button');
  await page.waitForSelector('[data-fill]');
  await page.click('#sectionsNav [data-section="events"]');
  await page.waitForSelector('#evList .ev');
  // напоминание: событие через 1,5 часа, на которое иду
  await call(b, 'POST', '/api/events', { title: 'Скоро старт', topic: 'running', starts_at: new Date(Date.now() + 90 * 60000).toISOString() });
  await page.reload();
  await page.waitForFunction(() => /Скоро начало/.test(document.body.textContent));
  assert(/Скоро старт/.test(await page.textContent('#hero')), 'ближайшее событие в приветствии');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('TRACKER: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
