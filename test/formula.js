// «Формула UZ» — 3D-гонки по паркам Узбекистана, страница Local /formula/:
// всё с нашего сервера (без внешних скриптов и шрифтов), под общей политикой CSP, трассы загружаются и рисуются,
// гараж и чемпионат открываются, есть путь назад в Local и вход из каталога сервисов.
const fs = require('node:fs');
const path = require('node:path');
const { HTTP, assert } = require('./helpers');

(async () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/formula/index.html'), 'utf8');
  assert(!/<script[^>]+src="https?:/i.test(html) && !/fonts\.googleapis/.test(html), 'игра не грузит скрипты и шрифты с чужих серверов');
  const r = await fetch(HTTP + '/formula/');
  assert(r.status === 200 && /script-src 'self'/.test(r.headers.get('content-security-policy') || ''), 'страница отдаётся под политикой CSP Local');
  const j = await fetch(HTTP + '/formula/p_sam.json');
  assert(j.status === 200 && /max-age=86400/.test(j.headers.get('cache-control')) && (await j.json()).track.length > 50, 'данные трасс кешируются браузером');
  const tracks = [...html.matchAll(/"f":"([\w.]+\.json)"/g)].map((m) => m[1]);
  assert(tracks.length >= 20 && tracks.every((f) => fs.existsSync(path.join(__dirname, '../public/formula', f))), `все ${tracks.length} трасс на месте`);

  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const bad = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => bad.push('ошибка: ' + e.message));
  page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
  page.on('requestfailed', (q) => bad.push('не загрузилось: ' + q.url()));
  page.on('request', (q) => { if (!q.url().startsWith(HTTP) && !/^(data|blob):/.test(q.url())) bad.push('внешний запрос: ' + q.url()); });
  await page.goto(HTTP + '/formula/#sam');
  await page.waitForSelector('#intro:not([hidden])', { timeout: 60000 });
  assert((await page.textContent('#iTitle')).length > 5 && (await page.$$eval('#trk option', (o) => o.length)) >= 20, 'трасса загружена, в списке — 20+ трасс');
  assert(await page.evaluate(() => { const c = document.getElementById('c'); return c.width > 0 && !!(c.getContext('webgl2') || c.getContext('webgl')); }), '3D-сцена рисуется');
  await page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/formula.png' : '/dev/null' }).catch(() => {});
  await page.click('#bGar');
  await page.waitForSelector('#gar:not([hidden])');
  assert((await page.textContent('#garSet')).length > 20, 'гараж: настройка болида');
  await page.click('#garGo');
  await page.click('#bChamp');
  await page.waitForSelector('#chp:not([hidden])');
  assert((await page.locator('#chpTeams .tm').count()) >= 4, 'чемпионат: команды и болиды');
  await page.click('#chpClose');
  // редактор шлема: своя раскраска, надпись над визором сохраняется в браузере, окно закрывается
  await page.click('#bHel');
  await page.waitForSelector('#hel:not([hidden])');
  assert(await page.evaluate(() => { const c = document.getElementById('helC'); return c.width > 0 && c.height > 0; }), 'шлем: 3D-просмотр в редакторе');
  if (!(await page.isChecked('#helOn'))) await page.check('#helOn');
  await page.locator('#helTb button').nth(2).click();
  await page.fill('#helNm', 'AZIZ');
  await page.waitForFunction(() => /AZIZ/.test(localStorage.getItem('fuz_helmet') || ''), null, { timeout: 5000 });
  assert(true, 'шлем: своя надпись сохранена на устройстве');
  await page.click('#helOk');
  await page.waitForSelector('#hel', { state: 'hidden' });
  // зал трофеев: список званий, 3D-зал открывается и закрывается; портал claude.ai в Local скрыт
  await page.click('#bTro');
  await page.waitForSelector('#tro:not([hidden])');
  await page.locator('#troTb button').nth(2).click();
  assert((await page.locator('#tro .zvl > *').count()) >= 10, 'зал трофеев: звания');
  await page.click('#troH3');
  await page.waitForSelector('#hal:not([hidden])', { timeout: 60000 });
  await page.waitForFunction(() => document.getElementById('halT').textContent.length > 1, null, { timeout: 60000 });
  await page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/formula-trophies.png' : '/dev/null' }).catch(() => {});
  await page.click('#halX');
  await page.waitForSelector('#hal', { state: 'hidden' });
  if (await page.isVisible('#tro')) await page.keyboard.press('Escape');
  await page.waitForSelector('#tro', { state: 'hidden' });
  assert(!(await page.isVisible('#bPor')) && !/claude\.ai/.test(html), 'отправки гонок на внешний портал в Local нет');
  // квалификация: старт, табло с временем, досрочное завершение → итоги → гонка с решётки квалификации
  await page.click('#bQual');
  await page.waitForSelector('#qB:not([hidden])', { timeout: 15000 });
  assert(/\d:\d\d/.test(await page.textContent('#qT')), 'квалификация: на табло идёт время сессии');
  await page.waitForTimeout(1500);
  await page.click('#qStop');
  await page.waitForSelector('#qres:not([hidden])', { timeout: 15000 });
  assert((await page.locator('#qresTab tr').count()) === 8 && (await page.textContent('#qresTab')).includes('Вы'), 'итоги квалификации: 8 пилотов, вы среди них');
  await page.click('#qR3');
  await page.waitForSelector('#qres', { state: 'hidden' });
  await page.waitForSelector('#lights:not([hidden])', { timeout: 15000 });
  assert(true, 'после квалификации начинается гонка: стартовые огни');
  assert(await page.getAttribute('#bLocal', 'href') === '/', 'есть путь назад в Local');
  assert(!bad.length, 'без ошибок, нарушений CSP и внешних запросов:\n' + [...new Set(bad)].join('\n'));
  for (const k of ['sreg', 'sark', 'skhiva', 'keco']) {

    const p = await browser.newPage({ viewport: { width: 1280, height: 800 } }), errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(HTTP + '/formula/#' + k);
    await p.waitForSelector('#intro:not([hidden])', { timeout: 60000 });
    assert((await p.textContent('#iTitle')).length > 3 && !errs.length, `трасса ${k}: ${await p.textContent('#iTitle')}` + errs.join('; '));
    await p.close();
  }
  // все свои страницы из каталога («Формула UZ» и инструменты, перенесённые из других сессий): без ошибок и внешних запросов
  const Services0 = require('../public/services');
  for (const s of Services0.SERVICES.filter((x) => x.mode === 'local')) {
    const p = await browser.newPage(), errs = [];
    p.on('pageerror', (e) => errs.push('ошибка: ' + e.message));
    p.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) errs.push('CSP: ' + m.text()); });
    p.on('request', (q) => { if (!q.url().startsWith(HTTP) && !/^(data|blob):/.test(q.url())) errs.push('внешний запрос: ' + q.url()); });
    const resp = await p.goto(HTTP + s.url);
    await p.waitForTimeout(1500);
    assert(resp.status() === 200 && !errs.length, `${s.icon} ${s.title} (${s.url}) открывается без ошибок и внешних запросов` + (errs.length ? ':\n' + errs.join('\n') : ''));
    await p.close();
  }
  await browser.close();

  const Services = require('../public/services');
  assert(Services.byId.formulauz?.mode === 'local' && Services.byId.formulauz.url === '/formula/' && Services.byId.formulauz.cat === 'games', 'в каталоге сервисов — «🎮 Игры» → Формула UZ');
  console.log('FORMULA: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
