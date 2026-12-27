// Своя лента на сервере и в браузере: видимость постов и фото, истории, лайки, комментарии, закладки, жалобы.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const sfx = Date.now().toString(36);
async function call(cookie, method, url, body, headers = {}) {
  const raw = Buffer.isBuffer(body);
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': raw ? 'image/jpeg' : 'application/json', ...headers }, body: body ? (raw ? body : JSON.stringify(body)) : undefined });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, ok: r.ok, headers: r.headers, data: type.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
// маленький настоящий JPEG (1×1) с EXIF и «GPS»
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z', 'base64');
function withExif(jpeg) {
  const d = Buffer.from('Exif\0\0GPSLatitude 41.3111 GPSLongitude 69.2797', 'latin1'), h = Buffer.from([0xff, 0xe1, 0, 0]);
  h.writeUInt16BE(d.length + 2, 2);
  return Buffer.concat([jpeg.slice(0, 2), h, d, jpeg.slice(2)]);
}
const me = async (c) => (await call(c, 'GET', '/api/me')).data.user;

(async () => {
  assert((await call(null, 'GET', '/api/posts')).status === 401, 'лента только после входа');
  const a = await login(`post-${sfx}@test.local`), b = await login(`post2-${sfx}@test.local`), c = await login(`post3-${sfx}@test.local`);
  const ha = `pa${sfx}`.slice(0, 18), hb = `pb${sfx}`.slice(0, 18);
  await call(a, 'POST', '/api/me', { handle: ha });
  await call(b, 'POST', '/api/me', { handle: hb });
  await call(b, 'POST', '/api/friends', { action: 'request', handle: ha });
  await call(a, 'POST', '/api/friends', { action: 'accept', handle: hb });

  // ---- фото ----
  let r = await call(a, 'POST', '/api/posts/photo', withExif(JPEG));
  const ph1 = r.data.id;
  assert(r.ok && ph1, 'фото загружено');
  assert((await call(a, 'POST', '/api/posts/photo', Buffer.from('<svg onload=alert(1)>'))).status === 400, 'не фото — отклонено');
  assert((await call(a, 'POST', '/api/posts/photo', JPEG, { origin: 'https://evil.example' })).status === 403, 'с чужого сайта не загрузить');
  r = await call(a, 'GET', `/media/photo/${ph1}`);
  assert(r.ok && r.headers.get('content-type') === 'image/jpeg' && r.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(r.headers.get('content-security-policy')), 'фото отдаётся как картинка, без угадывания типа');
  assert(!r.data.toString('latin1').includes('GPS') && r.data[0] === 0xff && r.data[1] === 0xd8, 'GPS и EXIF удалены на сервере');
  assert((await call(b, 'GET', `/media/photo/${ph1}`)).status === 404, 'неопубликованное фото видит только автор');

  // ---- посты и видимость ----
  r = await call(a, 'POST', '/api/posts', { text: 'Утренняя пробежка по парку 🏃 #бег #утро', photos: [ph1], visibility: 'friends', place: 'Парк Навруз' });
  const pFriends = r.data.post;
  assert(r.ok && pFriends.photos.length === 1 && pFriends.tags.join() === 'бег,утро' && pFriends.mine, 'пост для друзей с фото и тегами');
  assert((await call(a, 'POST', '/api/posts', { text: 'снова', photos: [ph1] })).status === 403, 'одно фото — в одном посте');
  const ph2 = (await call(a, 'POST', '/api/posts/photo', JPEG)).data.id;
  assert((await call(b, 'POST', '/api/posts', { text: 'чужое', photos: [ph2] })).status === 403, 'чужое фото не опубликовать');
  r = await call(a, 'POST', '/api/posts', { text: 'Привет всем! #привет', photos: [ph2] });
  const pPublic = r.data.post;
  assert(pPublic.visibility === 'everyone', 'публичный пост');
  // друг видит оба, посторонний — только публичный, и фото поста «для друзей» ему не отдаётся
  let feedB = (await call(b, 'GET', '/api/posts')).data.posts.map((x) => x.id);
  let feedC = (await call(c, 'GET', '/api/posts')).data.posts.map((x) => x.id);
  assert(feedB.includes(pFriends.id) && feedB.includes(pPublic.id), 'друг видит пост «для друзей»');
  assert(!feedC.includes(pFriends.id) && feedC.includes(pPublic.id), 'посторонний не видит пост «для друзей»');
  assert((await call(c, 'GET', `/media/photo/${ph1}`)).status === 404 && (await call(c, 'GET', `/media/photo/${ph2}`)).ok, 'фото поста «для друзей» постороннему не отдаётся даже по ссылке');
  assert((await call(null, 'GET', `/media/photo/${ph2}`)).status === 404, 'без входа фото не отдаются');
  assert((await call(c, 'POST', '/api/posts/like', { id: pFriends.id })).status === 404, 'нельзя лайкнуть невидимый пост');
  // клуб
  const club = (await call(a, 'POST', '/api/clubs', { name: `Фото ${sfx}`, kind: 'interest', description: 'фотографы' })).data;
  const slug = club.slug || club.club?.slug;
  assert((await call(c, 'POST', '/api/posts', { text: 'в клуб', visibility: 'club', club_slug: slug })).status === 403, 'пост в клуб — только участник');
  const pClub = (await call(a, 'POST', '/api/posts', { text: 'Только для клуба', visibility: 'club', club_slug: slug })).data.post;
  assert(!(await call(b, 'GET', '/api/posts')).data.posts.some((x) => x.id === pClub.id), 'клубный пост не виден не участнику');
  assert((await call(a, 'POST', '/api/posts', { text: 'четвёртый' })).status === 403, 'обычный аккаунт: 3 поста в день');

  // ---- реакции ----
  r = await call(b, 'POST', '/api/posts/like', { id: pFriends.id });
  assert(r.data.post.likes === 1 && r.data.post.me_liked, 'лайк');
  r = await call(b, 'POST', '/api/posts/save', { id: pPublic.id });
  assert(r.data.post.me_saved && (await call(b, 'GET', '/api/posts?tab=saved')).data.posts[0].id === pPublic.id, 'закладка и вкладка «Сохранённое»');
  r = await call(b, 'POST', '/api/posts/comment', { id: pFriends.id, text: 'Красота!' });
  assert(r.ok && r.data.comments[0].text === 'Красота!', 'комментарий');
  const cid = r.data.comments[0].id;
  assert((await call(c, 'POST', '/api/posts/comment/delete', { id: cid })).status === 403, 'чужой комментарий не удалить');
  assert((await call(a, 'POST', '/api/posts/comment/delete', { id: cid })).ok, 'автор поста удаляет комментарий под своим постом');
  assert((await call(b, 'GET', '/api/posts?tag=бег')).data.posts.map((x) => x.id).join() === pFriends.id, 'поиск по хэштегу');
  assert((await call(b, 'GET', `/api/posts?author=${ha}`)).data.posts.length === 2, 'посты автора');
  assert((await call(b, 'GET', '/api/posts')).data.tags.some((t) => t.tag === 'бег'), 'популярные теги');
  const ints = (await call(a, 'GET', '/api/me/interests')).data;
  assert(ints.reasons.running?.includes('ваша активность'), 'пост про бег — сигнал интереса');

  // ---- истории ----
  const ph3 = (await call(b, 'POST', '/api/posts/photo', JPEG)).data.id;
  r = await call(b, 'POST', '/api/posts', { story: true, photos: [ph3], visibility: 'everyone' });
  const st = r.data.post;
  assert(r.ok && st.story && st.visibility === 'friends', 'история — только для друзей');
  assert(!(await call(a, 'GET', '/api/posts')).data.posts.some((x) => x.id === st.id), 'истории не попадают в ленту');
  assert((await call(a, 'GET', '/api/posts/stories')).data.stories.some((x) => x.id === st.id) && !(await call(c, 'GET', '/api/posts/stories')).data.stories.some((x) => x.id === st.id), 'историю видят друзья, но не посторонние');
  await call(a, 'POST', '/api/posts/view', { id: st.id });
  assert((await call(b, 'GET', '/api/posts/stories')).data.stories.find((x) => x.id === st.id).views === 1, 'автор видит число просмотров');

  // ---- жалобы и модерация ----
  const d = await login(`post4-${sfx}@test.local`);
  for (const u of [b, c, d]) await call(u, 'POST', '/api/posts/report', { id: pPublic.id, reason: 'спам' });
  assert(!(await call(c, 'GET', '/api/posts')).data.posts.some((x) => x.id === pPublic.id) && (await call(c, 'GET', `/media/photo/${ph2}`)).status === 404, 'после 3 жалоб пост и фото скрыты');
  assert((await call(a, 'GET', '/api/posts?tab=mine')).data.posts.some((x) => x.id === pPublic.id), 'автор свой скрытый пост видит');
  const mod = await login('intadmin@test.local');
  await call(mod, 'POST', '/api/posts/moderate', { id: pPublic.id, hidden: false });
  assert((await call(c, 'GET', '/api/posts')).data.posts.some((x) => x.id === pPublic.id), 'модератор вернул пост');
  assert((await call(b, 'POST', '/api/posts/delete', { id: pPublic.id })).status === 403, 'чужой пост не удалить');

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pb_sid', value: b.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [], uploads = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (q) => { if (q.url().endsWith('/api/posts/photo')) uploads.push(q.postDataBuffer()); });
  await page.goto(HTTP + '/#posts');
  await page.waitForSelector('#pList .pcard');
  assert(await page.$eval('#pList', (e) => /Утренняя пробежка/.test(e.textContent)) && await page.$('#pList img[src^="/media/photo/"]'), 'лента с фото');
  await page.waitForSelector('#pStories [data-story]');
  // новый пост с фото (с EXIF): в браузере сжимается и очищается
  const big = withExif(JPEG);
  await page.setInputFiles('#pFiles', { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: big });
  await page.waitForSelector('#pPreviews img');
  await page.fill('#pForm textarea', 'Вечерний закат #закат');
  await page.click('#pSubmit');
  await page.waitForFunction(() => /Вечерний закат/.test(document.querySelector('#pList').textContent));
  assert(uploads.length === 1, 'фото загружено из браузера');
  const cleaned = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const out = new Uint8Array(await (await compress(new File([bytes], 'x.jpg', { type: 'image/jpeg' }))).arrayBuffer());
    return { hadGps: new TextDecoder('latin1').decode(bytes).includes('GPS'), hasGps: new TextDecoder('latin1').decode(out).includes('GPS'), jpeg: out[0] === 0xff && out[1] === 0xd8 };
  }, big.toString('base64'));
  assert(cleaned.hadGps && !cleaned.hasGps && cleaned.jpeg, 'в браузере EXIF и GPS удаляются ещё до отправки');
  // двойное нажатие по фото — лайк
  const pid = await page.$eval('#pList .pcard [data-pdbl]', (e) => e.dataset.pdbl);
  await page.dblclick(`[data-pdbl="${pid}"] img`);
  await page.waitForSelector(`[data-plike="${pid}"].on`);
  // хэштег
  await page.click('#pList .ptext a[data-tag="закат"]');
  await page.waitForFunction(() => /#закат ✕/.test(document.querySelector('#pFilter').textContent));
  // истории: просмотр
  await page.click('[data-ptab="feed"]');
  await page.click('#pStories [data-story]');
  await page.waitForSelector('.sviewer img');
  await page.click('.sviewer [data-sx]');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('POSTS: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
