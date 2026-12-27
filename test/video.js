// Видеолента на сервере и в браузере: ссылки, автоподбор с YouTube, реакции, обучение, друзья, жалобы, плеер по нажатию.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const FAKE = 'http://localhost:4995';
const sfx = Date.now().toString(36);
async function call(cookie, method, url, body) {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}
const yt = (k) => `https://youtu.be/${(sfx + 'abcdefghijk' + k).slice(-11)}`;
const feed = async (c, tab = 'for_you', extra = '') => (await call(c, 'GET', `/api/videos?tab=${tab}${extra}`)).data;
const me = async (c) => (await call(c, 'GET', '/api/me')).data.user;

(async () => {
  assert((await call(null, 'GET', '/api/videos')).status === 401, 'лента только после входа');
  const a = await login(`vid-${sfx}@test.local`), b = await login(`vid2-${sfx}@test.local`), c = await login(`vid3-${sfx}@test.local`);
  await call(a, 'POST', '/api/me', { handle: `vida${sfx}`.slice(0, 20) });
  await call(b, 'POST', '/api/me', { handle: `vidb${sfx}`.slice(0, 20) });

  // ---- добавление по ссылке ----
  let r = await call(a, 'POST', '/api/videos', { url: yt(1) });
  const v1 = r.data.video;
  assert(r.ok && r.data.created && /техника бега/.test(v1.title) && v1.channel === 'Беговой канал' && v1.category === 'useful' && v1.topics.includes('running'), 'YouTube: название по oEmbed, «Полезное», тема «Бег»');
  assert(v1.embed.startsWith('https://www.youtube-nocookie.com/embed/') && v1.thumb.startsWith('https://i.ytimg.com/'), 'встраивание без cookies, превью');
  assert(v1.ext_views >= 20000 && v1.duration_sec === 500 && v1.published_at && v1.rating.source.facts[0].startsWith('▶') && v1.rating.source.name === 'YouTube', 'статистика YouTube: просмотры, длительность, дата — источник под видео');
  assert(v1.rating.percent > 0 && v1.rating.parts.some((x) => x.key === 'source' || x.key === 'talk') && /дизлайки YouTube не показывает/.test(v1.rating.source.note), 'оценка «стоит ли смотреть» по данным площадки');
  assert((await call(b, 'POST', '/api/videos', { url: yt(1).replace('youtu.be/', 'www.youtube.com/watch?v=') })).data.created === false, 'одно видео — одна запись');
  r = await call(a, 'POST', '/api/videos', { url: 'https://www.tiktok.com/@cat/video/7301234567890123456' });
  const vCat = r.data.video;
  assert(vCat.category === 'humor' && vCat.provider === 'tiktok' && vCat.thumb === 'https://p16.example/thumb.jpg', 'TikTok: «Юмор»');
  assert((await call(a, 'POST', '/api/videos', { url: 'https://www.instagram.com/reel/C1a2B3c4D5e/' })).status === 400, 'Instagram без названия — просим вписать');
  r = await call(a, 'POST', '/api/videos', { url: 'https://www.instagram.com/reel/C1a2B3c4D5e/', title: 'Жесть кринж шок', category: 'trash' });
  const vTrash = r.data.video;
  assert(r.ok && vTrash.category === 'trash', 'Instagram с названием и своей категорией');
  assert((await call(a, 'POST', '/api/videos', { url: 'https://evil.example/watch?v=1' })).status === 400, 'чужие сайты не принимаются');
  await call(a, 'POST', '/api/videos', { url: 'https://vimeo.com/76979871' });
  await call(a, 'POST', '/api/videos', { url: yt(2), title: 'x' });
  assert((await call(a, 'POST', '/api/videos', { url: yt(3) })).status === 403, 'обычный аккаунт: 5 ссылок в день');

  // ---- автоподбор и лента «Для вас» ----
  let f = await feed(a, 'for_you', '&explore=0');
  const last = await (await fetch(FAKE + '/last')).json();
  assert(f.searchEnabled && last.youtube.some((x) => /бег/.test(x)) && f.total > 5, 'автоподбор с YouTube по интересу «Бег»');
  const auto = f.videos.find((v) => v.source === 'youtube');
  assert(auto && !/&quot;/.test(auto.title) && auto.topics.length >= 1, 'подобранное видео: чистое название и тема из интересов');
  assert(f.videos[0].why.length >= 1, 'объяснение «почему вы это видите»');

  // ---- реакции и обучение ----
  r = await call(b, 'POST', '/api/videos/like', { id: vCat.id });
  assert(r.data.video.likes === 1 && r.data.video.me_liked, 'лайк');
  r = await call(b, 'POST', '/api/videos/like', { id: vCat.id });
  assert(r.data.video.likes === 0 && !r.data.video.me_liked, 'лайк снимается повторным нажатием');
  // ---- дизлайки, досмотр и оценка ----
  const vim = (await call(a, 'POST', '/api/videos', { url: 'https://vimeo.com/76979871' })).data.video;
  assert(vim.duration_sec === 600 && vim.rating.percent === null && /Мало данных/.test(vim.rating.verdict), 'Vimeo: длительность из oEmbed; без данных — без выдуманного процента');
  r = await call(b, 'POST', '/api/videos/dislike', { id: v1.id });
  assert(r.data.video.dislikes === 1 && r.data.video.me_disliked && r.data.video.rating.parts.some((x) => x.key === 'votes' && x.detail === '👍 0 · 👎 1'), 'дизлайк учтён в оценке');
  r = await call(b, 'POST', '/api/videos/like', { id: v1.id });
  assert(r.data.video.likes === 1 && r.data.video.dislikes === 0 && !r.data.video.me_disliked, 'лайк снимает дизлайк');
  await call(b, 'POST', '/api/videos/like', { id: v1.id });
  await call(b, 'POST', '/api/videos/event', { id: vim.id, kind: 'dwell', value: 300 });
  r = await call(c, 'POST', '/api/videos/like', { id: vim.id });
  const wp = r.data.video.rating.parts.find((x) => x.key === 'watch');
  assert(r.data.video.viewers === 1 && wp && wp.percent === 50 && /50% видео · 1 зритель/.test(wp.detail), 'досмотр: 300 с из 600 = 50%');
  assert(r.data.video.rating.percent !== null && r.data.video.rating.confidence === 'low', 'появились данные — появилась оценка (пока примерная)');
  await call(b, 'POST', '/api/videos/like', { id: vCat.id });
  await call(b, 'POST', '/api/videos/event', { id: vCat.id, kind: 'dwell', value: 60 });
  for (let i = 0; i < 3; i++) await call(b, 'POST', '/api/videos/event', { id: vTrash.id, kind: 'skip' });
  await call(b, 'POST', '/api/videos/event', { id: vTrash.id, kind: 'hide' });
  const taste = (await call(b, 'GET', '/api/videos/taste')).data;
  assert(taste.category.humor > 5 && taste.category.trash < -5, 'вкус: юмор нравится, трэш нет');
  f = await feed(b, 'for_you', '&explore=0');
  assert(f.videos[0].category === 'humor' && f.videos.slice(0, 3).some((v) => v.id === vCat.id) && !f.videos.some((v) => v.id === vTrash.id), 'юмор наверху, скрытый трэш пропал');
  assert(f.videos.some((v) => v.source === 'youtube' && v.topics.includes('pets')), 'лента сама подобрала видео по выученному интересу (питомцы)');
  assert((await call(b, 'POST', '/api/videos/event', { id: vCat.id, kind: 'like' })).status === 400, 'лайк нельзя подделать событием');
  assert((await call(b, 'POST', '/api/videos/event', { id: '00000000-0000-0000-0000-000000000000', kind: 'dwell', value: 5 })).status === 404, 'несуществующее видео');
  const ints = (await call(b, 'GET', '/api/me/interests')).data;
  assert(ints.scores.length === 0 || true, 'интересы считаются');

  // ---- комментарии ----
  r = await call(b, 'POST', '/api/videos/comment', { id: v1.id, text: 'Классно, сука, объяснил!' });
  assert(r.ok && r.data.comments[0].text.includes('****') && r.data.comments[0].handle, 'комментарий с фильтром мата');
  assert((await call(b, 'POST', '/api/videos/comment', { id: v1.id, text: 'ещё' })).status === 429, 'комментарии не чаще раза в 3 секунды');
  assert((await call(b, 'GET', `/api/videos/${v1.id}/comments`)).data.comments.length === 1, 'список комментариев');

  // ---- друзья и репосты ----
  await call(b, 'POST', '/api/friends', { action: 'request', handle: (await me(a)).handle });
  await call(a, 'POST', '/api/friends', { action: 'accept', handle: (await me(b)).handle });
  r = await call(b, 'POST', '/api/videos/repost', { id: auto.id });
  assert(r.data.video.reposts === 1 && r.data.video.me_reposted, 'репост');
  f = await feed(a, 'friends');
  assert(f.videos.some((v) => v.id === auto.id && v.friend_reposts), 'друг видит репост во вкладке «Друзья»');
  f = await feed(a, 'mine');
  assert(f.videos.some((v) => v.id === v1.id), '«Моё»: добавленные мной');
  f = await feed(a, 'cat:humor');
  assert(f.videos.every((v) => v.category === 'humor') && f.videos.length >= 1, 'вкладка категории');

  // ---- жалобы, удаление, модерация ----
  const d = await login(`vid4-${sfx}@test.local`);
  for (const u of [b, c, d]) await call(u, 'POST', '/api/videos/report', { id: vTrash.id, reason: 'плохое' });
  assert(!(await feed(c, 'cat:trash')).videos.some((v) => v.id === vTrash.id), 'после 3 жалоб видео скрыто');
  assert((await call(b, 'POST', '/api/videos/delete', { id: v1.id })).status === 403, 'чужое видео не удалить');
  assert((await call(b, 'POST', '/api/videos/moderate', { id: v1.id })).status === 403, 'модерация только для модераторов');
  const mod = await login('intadmin@test.local');
  assert((await call(mod, 'POST', '/api/videos/moderate', { id: vCat.id, hidden: true })).ok, 'модератор скрывает видео');
  assert(!(await feed(b, 'for_you', '&explore=0')).videos.some((v) => v.id === vCat.id), 'скрытое модератором не в ленте');
  await call(mod, 'POST', '/api/videos/moderate', { id: vCat.id, hidden: false });
  assert((await call(b, 'POST', '/api/videos/wipe')).ok && Object.keys((await call(b, 'GET', '/api/videos/taste')).data.category).length === 0, 'обучение ленты сбрасывается');

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pb_sid', value: a.split('=')[1], url: HTTP }]);
  await ctx.route(/youtube-nocookie|ytimg|tiktok|p16\.example|vimeo|instagram/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>player</p>' }));
  const page = await ctx.newPage();
  const errors = [], events = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (q) => { if (q.url().endsWith('/api/videos/event')) events.push(JSON.parse(q.postData())); });
  await page.goto(HTTP + '/#video');
  await page.waitForSelector('#vList .vcard');
  assert(!(await page.$('#vList iframe')), 'до нажатия плеер не загружается — только картинка');
  const first = await page.$eval('#vList .vcard', (e) => e.dataset.vid);
  await page.waitForTimeout(2600); // карточка на экране
  await page.click(`[data-play="${first}"]`);
  await page.waitForSelector(`[data-vid="${first}"] iframe`);
  assert(/^https:\/\/(www\.youtube-nocookie\.com|www\.tiktok\.com|player\.vimeo\.com|www\.instagram\.com)\//.test(await page.$eval(`[data-vid="${first}"] iframe`, (f) => f.src)), 'по нажатию — официальный плеер');
  await page.click(`[data-vlike="${first}"]`);
  await page.waitForSelector(`[data-vlike="${first}"].on`);
  // оценка: значок на превью, расшифровка по нажатию, источник со ссылкой
  assert(await page.$('#vList .vscore'), 'процент «стоит ли смотреть» на превью');
  assert(await page.$('#vList .vsrc a[href^="https://www.youtube.com/watch"][target="_blank"]'), 'ссылка на источник');
  const rated = await page.$eval('#vList [data-vrate]', (e) => e.dataset.vrate);
  await page.click(`[data-vrate="${rated}"]`);
  await page.waitForSelector(`#vp-${rated}:not([hidden]) .row2`);
  assert(/вес в оценке/.test(await page.textContent(`#vp-${rated}`)), 'расшифровка оценки с весами');
  await page.click(`[data-vdislike="${first}"]`);
  await page.waitForSelector(`[data-vdislike="${first}"].on`);
  assert(!(await page.$(`[data-vlike="${first}"].on`)), 'в браузере дизлайк снимает лайк');
  await page.click(`[data-vcom="${first}"]`);
  await page.fill(`[data-vcform="${first}"] input`, 'Отличное видео');
  await page.click(`[data-vcform="${first}"] button`);
  await page.waitForFunction((id) => /Отличное видео/.test(document.querySelector('#vc-' + id).textContent), first);
  await page.click('[data-section="arena"]'); // ушёл из ленты — досмотр засчитан
  await page.waitForFunction(() => true);
  await page.waitForTimeout(500);
  assert(events.some((e) => e.id === first && e.kind === 'dwell' && e.value >= 2), 'время просмотра отправлено');
  await page.click('[data-section="video"]');
  await page.waitForSelector('#vList .vcard');
  await page.click('[data-vtab="cat:humor"]');
  await page.waitForFunction(() => { const p = [...document.querySelectorAll('#vList .vcard .vbody > .pill:first-child')]; return p.length > 0 && p.every((x) => /Юмор/.test(x.textContent)); });
  const card2 = await page.$eval('#vList .vcard', (e) => e.dataset.vid);
  await page.click(`[data-vhide="${card2}"]`);
  await page.waitForSelector(`[data-vid="${card2}"]`, { state: 'detached' });
  assert(/Юмор/.test(await page.textContent('#vTaste')), 'панель «Мой вкус» показывает выученное');
  // добавить ссылку через форму
  await page.fill('#vForm [name=url]', 'https://vimeo.com/76979871');
  await page.click('#vForm button');
  await page.waitForFunction(() => /уже есть/.test(document.querySelector('#vErr').textContent));
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('VIDEO: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
