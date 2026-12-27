// Атмосфера в браузере: тема «Небо сейчас», заставки рассвета и заката, звук, свой плейлист в браузере.
const { HTTP, assert } = require('./helpers');

// маленький WAV (0.2 с тишины) — как будто свой трек
function wav() {
  const n = 1600, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
}

(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/');
  await page.evaluate(() => {
    localStorage.setItem('pb_settings', JSON.stringify({ theme: 'sky', nav: { order: ['arena'], hidden: [] }, seasonal: true }));
    localStorage.setItem('pb_city', JSON.stringify({ name: 'Ташкент', lat: 41.3, lon: 69.2 }));
  });
  // полдень и полночь по времени Ташкента
  await page.goto(HTTP + '/?skytime=2026-06-21T12:30:00%2B05:00');
  await page.waitForSelector('#skyLayer:not([hidden])');
  let st = await page.evaluate(() => ({ skin: document.documentElement.dataset.skin, dark: 'skyDark' in document.documentElement.dataset, phase: $('skyLayer').dataset.phase, sun: !$('skySun').hidden, top: parseFloat($('skySun').style.top) }));
  assert(st.skin === 'sky' && !st.dark && st.phase === 'day' && st.sun && st.top < 30, 'днём: светлое небо, Солнце высоко');
  await page.goto(HTTP + '/?skytime=2026-06-21T23:30:00%2B05:00');
  await page.waitForSelector('#skyLayer:not([hidden])');
  st = await page.evaluate(() => ({ dark: 'skyDark' in document.documentElement.dataset, phase: $('skyLayer').dataset.phase, sun: !$('skySun').hidden, stars: getComputedStyle($('skyLayer')).getPropertyValue('--stars').trim() }));
  assert(st.dark && st.phase === 'night' && !st.sun && st.stars === '1', 'ночью: тёмное небо, звёзды, Солнца нет');

  await page.goto(HTTP + '/?splash=sunrise');
  await page.waitForSelector('#splash');
  assert(/Рассвет|Доброе утро/.test(await page.textContent('#splash')) && /Ташкент/.test(await page.textContent('#splash')), 'заставка рассвета с городом и временем');
  await page.click('[data-sp="close"]');
  await page.waitForSelector('#splash', { state: 'detached' });
  await page.goto(HTTP + '/?splash=sunset');
  await page.waitForSelector('#splash');
  assert(/Закат/.test(await page.textContent('#splash')), 'заставка заката');
  await page.click('[data-sp="never"]');
  assert(await page.evaluate(() => Sound.prefs.splash === false), '«больше не показывать» запоминается');

  // звук: щелчок при переходе запускает звук, дождь — фон дождя
  await page.goto(HTTP + '/?weather=rain');
  await page.click('[data-section="community"]');
  await page.waitForFunction(() => Sound.state() === 'running');
  await page.waitForFunction(() => Sound.ambientKind() === 'rain');
  assert(true, 'щелчок при переходе и шум дождя играют');

  // музыка: свой трек сохраняется в браузере и переживает перезагрузку
  await page.click('#soundBtn');
  await page.setInputFiles('#trackFiles', { name: 'Мой трек.wav', mimeType: 'audio/wav', buffer: wav() });
  await page.waitForFunction(() => /Мой трек/.test(document.querySelector('.profile-modal').textContent));
  await page.setInputFiles('[data-slot="azan"]', { name: 'azan.wav', mimeType: 'audio/wav', buffer: wav() });
  await page.waitForFunction(() => /Азан: azan/.test(document.querySelector('.profile-modal').textContent));
  const bad = await page.evaluate(() => Sound.media.add(new File(['x'], 'a.txt', { type: 'text/plain' }), 'track').then(() => 'ok', (e) => e.message));
  assert(/звуковой файл/.test(bad), 'не звуковой файл отклонён');
  assert((await page.$$('.stations [data-play]')).length === 6, '6 музыкальных станций');
  await page.click('[data-play="lofi"]');
  await page.waitForFunction(() => Sound.music.playing && /Lo-fi/.test(Sound.music.title) && Sound.music.station === 'lofi');
  assert(await page.$('#soundBtn .vinyl'), 'в шапке крутится пластинка, пока играет музыка');
  await page.waitForSelector('.stations [data-play="lofi"].on .eq');
  await page.click('[data-play="jazz"]');
  await page.waitForFunction(() => Sound.music.station === 'jazz' && Sound.prefs.station === 'jazz');
  await page.selectOption('#sndTheme', 'glass');
  assert(await page.evaluate(() => Sound.prefs.theme === 'glass' && JSON.parse(localStorage.getItem('pb_sound')).theme === 'glass'), 'набор звуков «Стекло» сохранён');
  await page.click('[data-mus="stop"]');
  assert(!(await page.$('#soundBtn .vinyl')), 'музыка остановлена — пластинки нет');
  await page.reload();
  const kept = await page.evaluate(async () => (await Sound.media.list()).map((x) => x.kind + ':' + x.name).sort().join());
  assert(kept === 'slot:azan:azan,track:Мой трек', 'плейлист и свой азан хранятся в браузере');

  // намаз: только при выбранной традиции
  await page.evaluate(() => localStorage.setItem('pb_tradition', JSON.stringify('islam')));
  await page.reload();
  await page.click('#soundBtn');
  await page.waitForSelector('.ptimes');
  assert((await page.$$eval('.ptimes div', (x) => x.length)) === 5 && /Фаджр/.test(await page.textContent('.ptimes')), 'время намаза для ислама');
  // адаптивное приветствие: быстро закрытый вариант теряет вес
  await page.goto(HTTP + '/?hero=code');
  await page.click('#heroClose');
  assert(await page.evaluate(() => JSON.parse(localStorage.getItem('pb_hero_w')).code < 1), 'сразу закрытое приветствие будет выпадать реже');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('ATMOSPHERE: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
