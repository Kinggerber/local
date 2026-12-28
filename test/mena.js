// Биржа Rocket (бывшая «Мена») в Local (/tools/mena/): общие данные на сервере Local и правила записи (tooldb.js) —
// заявки и сделки только от своего имени, без денег не купить, чужую позицию и чужие поля сделки не изменить,
// пополнения, курсы и споры — только владелец биржи (модератор Local); деньги — только внутренние кредиты;
// перепродажа, новости, выплаты держателям, отчёты, удаление; два браузера торгуют вживую, без внешних запросов.
const fs = require('node:fs');
const path = require('node:path');
const { HTTP, ORIGIN, login, assert } = require('./helpers');

(async () => {
  const sfx = Date.now().toString(36);
  const mk = async (email) => {
    const cookie = await login(email);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    const me = (await call('GET', '/api/tooldb/mena')).body.me;
    const put = (coll, id, data, op = 'set') => call('POST', '/api/tooldb/mena/doc', { coll, id, op, data });
    return { cookie, call, me, put };
  };
  assert((await fetch(HTTP + '/api/tooldb/mena')).status === 401, 'без входа данных биржи не видно');
  const A = await mk(`mena-a-${sfx}@test.local`), B = await mk(`mena-b-${sfx}@test.local`), M = await mk('menaadmin@test.local');
  assert(A.me && B.me && A.me !== B.me, 'у каждого свой id участника');
  const sym = ('W' + sfx.slice(-4)).toUpperCase().replace(/[^A-Z0-9]/g, 'X').slice(0, 6);
  const ins = { sym, name: 'Пшеница', unit: 'т', cat: 'Товары', p0: 200, desc: '', by: A.me, ts: Date.now(), hist: [{ fake: 1 }] };
  assert((await A.put('instruments', sym, ins)).status === 200, 'участник выводит свою позицию');
  assert((await A.call('GET', '/api/tooldb/mena')).body.docs.find((d) => d.id === sym).data.hist.length === 0, 'историю цен подделать нельзя');
  assert((await B.put('instruments', sym, { ...ins, p0: 1 })).status === 403, 'чужую позицию не изменить');
  assert((await B.put('instruments', 'X' + sym.slice(1), { ...ins, sym: 'X' + sym.slice(1), by: A.me })).status === 403, 'позицию нельзя вывести от чужого имени');

  const ord = { sym, side: 'sell', price: 200, qty: 10, left: 10, by: A.me, ts: Date.now(), st: 'open' };
  assert((await A.put('orders', 'o1' + sfx, ord)).status === 200, 'заявка на продажу');
  assert((await B.put('orders', 'o2' + sfx, { ...ord, by: A.me })).status === 403, 'заявка только от своего имени');
  const tr = { sym, price: 200, qty: 2, buyer: B.me, seller: A.me, taker: B.me, mo: 'o1' + sfx, ts: Date.now() };
  assert((await B.put('trades', 't0' + sfx, { ...tr, mo: undefined })).status === 403, 'сделка только против встречной заявки');
  assert((await B.put('trades', 't0' + sfx, { ...tr, price: 150 })).status === 403, 'цена сделки — цена встречной заявки');
  assert((await B.put('trades', 't1' + sfx, tr)).status === 200, 'покупка по встречной заявке');
  assert((await B.put('orders', 'o1' + sfx, { left: 8, st: 'open' }, 'update')).status === 200, 'остаток встречной заявки уменьшается');
  assert((await B.put('orders', 'o1' + sfx, { left: 9, st: 'open' }, 'update')).status === 403, 'остаток нельзя увеличить');
  assert((await B.put('orders', 'o1' + sfx, { price: 1 }, 'update')).status === 403, 'цену чужой заявки не изменить');
  assert((await B.put('trades', 't2' + sfx, { ...tr, buyer: A.me, seller: B.me })).status === 403, 'нельзя «продать» человеку без его заявки на покупку');
  assert((await M.put('trades', 't2' + sfx, { ...tr, taker: M.me })).status === 403, 'сделку нельзя записать за других');
  await A.put('orders', 'o3' + sfx, { ...ord, qty: 1000, left: 1000 });
  const big = await B.put('trades', 't3' + sfx, { ...tr, qty: 100, mo: 'o3' + sfx });
  assert(big.status === 403 && /денег/.test(big.body.error), 'без денег не купить: ' + big.body.error);
  assert((await B.put('trades', 't1' + sfx, { ...tr, qty: 1 })).status === 403, 'сделку нельзя переписать');

  const deal = { sym, buyer: B.me, seller: A.me };
  assert((await A.put('deals', 't1' + sfx, { ...deal, sent: Date.now() })).status === 200, 'продавец отмечает отправку');
  assert((await A.put('deals', 't1' + sfx, { ...deal, sent: 1, got: Date.now() })).status === 403, 'продавец не может отметить получение за покупателя');
  const cur = async () => (await B.call('GET', '/api/tooldb/mena')).body.docs.filter((d) => d.id === 't1' + sfx && d.coll === 'deals').pop().data;
  assert((await B.put('deals', 't1' + sfx, { ...(await cur()), got: Date.now(), rate: 5 })).status === 200, 'покупатель подтверждает получение и ставит оценку');
  assert((await B.put('deals', 't1' + sfx, { ...(await cur()), rate: 9 })).status === 403, 'оценка только от 1 до 5');
  assert((await B.put('deals', 't1' + sfx, { ...(await cur()), arb: 'ref' })).status === 403, 'спор решает не покупатель');
  assert((await M.put('deals', 't1' + sfx, { ...(await cur()), arb: 'ref', arbTs: Date.now() })).status === 200, 'владелец биржи решает спор');
  assert((await A.put('grants', 'g1' + sfx, { to: A.me, amt: 1e6, by: A.me, ts: Date.now() })).status === 403, 'себе деньги не начислить');
  assert((await M.put('grants', 'g2' + sfx, { to: B.me, amt: 500, by: M.me, ts: Date.now() })).status === 200, 'владелец пополняет кошелёк');
  assert((await A.put('config', 'main', { RUB: 1, UZS: 1 })).status === 403 && (await M.put('config', 'main', { RUB: 1, UZS: 150, ts: Date.now() })).status === 200, 'курсы задаёт только владелец');
  assert((await A.put('orders', 'o1' + sfx, { st: 'cxl' }, 'update')).status === 200, 'свою заявку можно снять');
  await A.put('orders', 'o3' + sfx, { st: 'cxl' }, 'update');

  // ---- только внутренние кредиты ----
  const real = await M.put('config', 'main', { RUB: 1, UZS: 150, real: true, pay: true, ts: Date.now() });
  assert(real.status === 403 && /кредит/.test(real.body.error), 'режим реальных денег в Local не включается');
  assert((await M.put('config', 'main', { RUB: 1, UZS: 150, eq: true })).status === 403, 'закрытый раздел долей не открывается');
  assert((await B.put('waitlist', 'w' + sfx, { sym, by: B.me, side: 'buy', price: 1, qty: 1, ts: Date.now() })).status === 403, 'предзаказов на реальные деньги нет');
  assert((await A.put('instruments', 'SH' + sfx.slice(-4).toUpperCase().replace(/[^A-Z0-9]/g, 'X'), { ...ins, sym: 'SH' + sfx.slice(-4).toUpperCase().replace(/[^A-Z0-9]/g, 'X'), unit: 'доля' })).status === 403, 'доли и акции не выводятся');

  // ---- маркетмейкер: виртуальная ликвидность рядом с рынком ----
  const dm = { sym, qty: 1, buyer: B.me, seller: 'demo', taker: B.me, ts: Date.now(), fee: 0.05 };
  assert((await B.put('trades', 'd1' + sfx, { ...dm, price: 200.4 })).status === 200, 'покупка у маркетмейкера по рыночной цене');
  assert((await B.put('trades', 'd2' + sfx, { ...dm, price: 20 })).status === 403, 'у маркетмейкера не купить в десять раз дешевле');
  assert((await B.put('trades', 'd3' + sfx, { ...dm, seller: B.me, buyer: 'demo', price: 2000 })).status === 403, 'маркетмейкеру не продать в десять раз дороже');

  // ---- машины и продукты: в базе их нет, цену по часам знает сервер ----
  const catalog = require('../mena-catalog');
  for (const sy of ['COB', 'BEEF', 'SAY5']) {
    const p0 = catalog.item(sy).p0, r2 = (x) => Math.round(x * 100) / 100, t = { sym: sy, qty: 1, buyer: B.me, seller: 'demo', taker: B.me, fee: 0.025 };
    assert((await B.put('trades', 'c' + sy + sfx, { ...t, ts: Date.now(), price: r2(p0 * 1.004) })).status === 200, `${sy}: покупка по рыночной цене`);
    assert((await B.put('trades', 'k' + sy + sfx, { ...t, ts: Date.now(), price: r2(p0 / 2) })).status === 403, `${sy}: за полцены не купить`);
  }
  assert((await A.put('instruments', 'COB', { ...ins, sym: 'COB' })).status === 403, 'тикер машины не занять');

  // ---- перепродажа, новости, выплаты, отчёты, удаление ----
  const rsym = ('R' + sfx.slice(-4)).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
  assert((await A.put('instruments', rsym, { ...ins, sym: rsym, cat: 'Услуги', unit: 'час', rs: { lic: 50, pct: 10 } })).status === 200, 'позиция с правом перепродажи');
  const lic = { sym: rsym, by: B.me, to: A.me, lic: 50, pct: 10, fee: 0.08, ts: Date.now() };
  assert((await B.put('resell', (rsym + '_' + B.me).replace(/[^\w-]/g, '_'), { ...lic, lic: 1 })).status === 403, 'право перепродажи — по цене продавца');
  assert((await B.put('resell', (rsym + '_' + B.me).replace(/[^\w-]/g, '_'), lic)).status === 200, 'участник покупает право перепродажи');
  assert((await A.put('resell', (rsym + '_' + A.me).replace(/[^\w-]/g, '_'), { ...lic, by: A.me })).status === 403, 'своё право себе не продать');
  const news = { sym: rsym, title: 'Новый мастер', text: '', k: 1, d: 5, by: B.me, ts: Date.now() };
  assert((await B.put('news', 'n1' + sfx, news)).status === 403, 'новости о чужой позиции не публикуются');
  assert((await A.put('news', 'n2' + sfx, { ...news, by: A.me })).status === 200, 'продавец публикует новость');
  assert((await B.put('news', 'n2' + sfx, {}, 'delete')).status === 403, 'чужую новость не удалить');
  assert((await A.put('news', 'n2' + sfx, {}, 'delete')).status === 200, 'свою новость можно удалить');
  const gone = (await B.call('GET', '/api/tooldb/mena')).body.docs.filter((d) => d.coll === 'news' && d.id === 'n2' + sfx).pop();
  assert(gone && gone.data._del, 'удаление доходит до других страниц');
  const pay = { sym, per: 1, note: '', by: A.me, dec: A.me, ts: Date.now(), snap: { [B.me]: 1 }, n: 1, tot: 999 };
  assert((await B.put('payouts', 'p1' + sfx, { ...pay, dec: B.me })).status === 403, 'выплаты держателям начисляет только продавец');
  const pr = await A.put('payouts', 'p2' + sfx, pay);
  assert(pr.status === 200 && pr.body.doc.tot === 1, 'продавец начисляет выплату, сумму считает сервер');
  assert((await A.put('reports', sym + '_2026-11', { sym, per: '2026-11', rev: 1000, prof: 100, emp: 3, note: '', by: A.me, ts: Date.now() })).status === 200, 'продавец публикует отчёт');
  assert((await A.put('reports', sym + '_2026-11', {}, 'delete')).status === 403 && (await M.put('reports', sym + '_2026-11', {}, 'delete')).status === 200, 'отчёт удаляет владелец биржи');
  assert((await A.put('managed', 'm_x' + sfx, { name: 'Торты', by: A.me, ts: Date.now() })).status === 403, 'продавцов на витрине заводит только владелец биржи');
  const ev = { id: 'abcdef' + sfx.slice(-4).toLowerCase().replace(/[^a-z0-9]/g, 'a'), name: 'Кофейня', desc: '', by: B.me, uid: B.me, ts: Date.now() };
  assert((await B.put('evlinks', B.me + '_' + ev.id, ev)).status === 200, 'ссылка на оценку Анализатора');
  assert((await A.put('evlinks', B.me + '_' + ev.id, {}, 'delete')).status === 403, 'чужую ссылку не удалить');

  // ---- два браузера торгуют вживую ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const bad = [];
  const open = async (who, market) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addCookies([{ name: 'pb_sid', value: who.cookie.split('=')[1], url: HTTP }]);
    await ctx.addInitScript(() => { try { localStorage.setItem('mena', JSON.stringify({ iq: 'skip', view: 'term' })); } catch {} });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => bad.push('ошибка: ' + e.message));
    page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
    page.on('request', (q) => { if (!q.url().startsWith(HTTP) && !/^(data|blob):/.test(q.url())) bad.push('внешний запрос: ' + q.url()); });
    // курс маркетмейкера колеблется каждую секунду: для сделки между людьми убираем его из стакана
    if (!market) await page.route('**/tools/mena/', async (rt) => {
      const r = await rt.fetch(), t = await r.text();
      if (!t.includes('function virt(sym,side){')) bad.push('не найден маркетмейкер (virt)');
      await rt.fulfill({ response: r, body: t.replace('function virt(sym,side){', 'function virt(sym,side){return[];') });
    });
    await page.goto(HTTP + '/tools/mena/');
    await page.waitForFunction(() => /онлайн/.test(document.getElementById('mode').textContent));
    return page;
  };
  const pa = await open(A), pb = await open(B);
  await pa.waitForTimeout(3000);
  const tz = (await pa.textContent('#toasts')).trim(); assert(!tz, 'при входе нет уведомлений о старых сделках: ' + tz);
  assert(await pa.$('a#bLocal[href="/"]'), 'есть путь назад в Local');
  // закрытый раздел (доли, индексы клубов) — только владельцу биржи; участникам не открыть
  assert(!(await pa.$('#ins [data-s="ARLN"]')), 'участник не видит закрытый раздел');
  const pm = await open(M);
  await pm.waitForSelector('#ins [data-s="ARLN"]', { timeout: 15000 });
  await pm.click('#cfgB');
  assert(await pm.isVisible('#cown') && !(await pm.isVisible('#ceq')) && !(await pm.isVisible('#creal')), 'владелец видит раздел сам, но открыть его всем и включить реальные деньги нельзя');
  await pm.close();
  await pa.click(`#ins [data-s="${sym}"]`);
  await pa.click('#of .side2 [data-s="sell"]');
  const px = 200.4; // рядом с начальной ценой позиции
  await pa.fill('#fp', String(px)); await pa.fill('#fq', '3');
  await pa.click('#go');
  await pa.waitForFunction(() => /выставлена/.test(document.getElementById('msg').textContent), null, { timeout: 15000 }).catch(async (e) => { throw new Error('заявка: ' + px + ' → ' + (await pa.textContent('#msg'))); });
  await pb.click(`#ins [data-s="${sym}"]`);
  await pb.waitForFunction(([s, p]) => book(s).asks[0]?.p === p, [sym, px], { timeout: 15000 });
  await pb.click('#otype [data-o="mkt"]');
  await pb.fill('#fq', '1');
  await pb.click('#go');
  await pb.waitForFunction(() => /Исполнено 1/.test(document.getElementById('msg').textContent));
  await pa.waitForFunction(() => /Ваша заявка исполнена/.test(document.getElementById('toasts').textContent), null, { timeout: 15000 });
  await pa.click('#tabs [data-p="dlv"]');
  await pa.waitForSelector('[data-d="sent"]');
  await pa.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/mena.png' : '/dev/null' }).catch(() => {});
  // серверный режим Rocket (вход по телефону, пополнения, выплаты) в Local выключен; фото товаров лежат на сервере Local
  assert(await pa.evaluate(() => SRV === null), 'серверный режим Rocket с настоящими деньгами выключен');
  // машина покупается со страницы у маркетмейкера: цена страницы сходится с серверной
  const pc = await open(B, true);
  await pc.click('#ins [data-s="COB"]');
  await pc.click('#of .side2 [data-s="buy"]');
  await pc.click('#otype [data-o="mkt"]');
  await pc.fill('#fq', '1');
  await pc.click('#go');
  await pc.waitForFunction(() => /Исполнено 1/.test(document.getElementById('msg').textContent), null, { timeout: 15000 }).catch(async () => { throw new Error('покупка машины: ' + (await pc.textContent('#msg'))); });
  assert(true, 'машина куплена со страницы');
  // без входа — демо и подсказка войти
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(HTTP + '/tools/mena/');
  await anon.waitForFunction(() => /войдите в Local/.test(document.getElementById('mode').textContent));
  assert(!(await anon.isVisible('#cfgB')) && !/ARLN/.test(await anon.evaluate(() => document.body.innerText)), 'без входа не видны ни закрытый раздел, ни настройки владельца');
  const pics = ['cars', 'food'].flatMap((d) => fs.readdirSync(path.join(__dirname, '../public/tools/mena', d)).map((f) => d + '/' + f));
  for (const u of pics) { const r = await fetch(HTTP + '/tools/mena/' + u); if (r.status !== 200 || !/image\/jpeg/.test(r.headers.get('content-type'))) bad.push('фото ' + u + ' ' + r.status); }
  assert(pics.length >= 40, 'фото машин и продуктов отдаёт сервер Local: ' + pics.length);
  assert(!bad.length, 'без ошибок, нарушений CSP и внешних запросов: ' + bad.join('; '));
  await browser.close();
  console.log('MENA (Rocket): все проверки пройдены');
})().catch((e) => { console.error('FAIL', e.message.split('\n')[0], e.stack.split('\n').find((l) => l.includes('mena.js'))); process.exit(1); });
