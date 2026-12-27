// Заголовки безопасности и CSP: каждый раздел открывается без нарушений политики и ошибок на странице.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const sfx = Date.now().toString(36);

(async () => {
  // файлы запуска: bat — только с переводами строк Windows (иначе cmd выполняет обрывки русского текста), sh — только с LF
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  for (const f of fs.readdirSync(root).filter((x) => x.endsWith('.bat'))) {
    const b = fs.readFileSync(path.join(root, f), 'latin1');
    assert(!/[^\r]\n/.test(b) && b.includes('\r\n'), `${f}: переводы строк CRLF`);
  }
  for (const f of fs.readdirSync(path.join(root, 'deploy')).filter((x) => x.endsWith('.sh'))) assert(!fs.readFileSync(path.join(root, 'deploy', f), 'latin1').includes('\r'), `deploy/${f}: переводы строк LF`);
  const r = await fetch(HTTP + '/');
  const csp = r.headers.get('content-security-policy') || '';
  assert(/frame-ancestors 'self'/.test(csp) && /object-src 'none'/.test(csp) && /default-src 'self'/.test(csp), 'CSP на странице');
  assert(r.headers.get('x-frame-options') === 'SAMEORIGIN' && r.headers.get('x-content-type-options') === 'nosniff', 'запрет встраивания и подмены типа');
  assert(/geolocation=\(self\)/.test(r.headers.get('permissions-policy') || ''), 'permissions-policy');
  assert(r.headers.get('cache-control') === 'no-cache', 'страница перепроверяется');
  const v = await fetch(HTTP + '/vendor/leaflet/leaflet.js');
  assert(/max-age=604800/.test(v.headers.get('cache-control') || ''), 'библиотеки кешируются');
  assert((await fetch(HTTP + '/../server.js')).status !== 200, 'исходники сервера не отдаются');

  const cookie = await login(`sec-${sfx}@test.local`);
  await fetch(`${HTTP}/api/me`, { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `sec-${sfx}` }) });
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const bad = [];
  page.on('pageerror', (e) => bad.push('ошибка: ' + e.message));
  page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
  const sections = ['arena', 'messages', 'posts', 'video', 'community', 'interests', 'events', 'close', 'news', 'map', 'world', 'team', 'creative', 'career', 'media', 'services'];
  for (const s of sections) {
    await page.goto(`${HTTP}/?t=${s}#${s}`);
    await page.waitForTimeout(700);
  }
  assert(!bad.length, 'разделы открываются без нарушений CSP и ошибок:\n' + [...new Set(bad)].join('\n'));
  await browser.close();
  console.log('SECURITY: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
