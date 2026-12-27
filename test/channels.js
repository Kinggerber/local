// Каналы и обсуждения: создание и адрес, открытые и закрытые (приглашение), подписка, посты только админов,
// просмотры, реакции, ветки комментариев (ответы, ответ на ответ, лайки, сортировка), фильтр мата в публичных
// комментариях, запрет комментировать, чёрный список, удаление; подсказки ответов; браузер.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const Ch = require('../channels');
const Suggest = require('../public/suggest.js');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);

(async () => {
  // ---- правила ----
  assert(Ch.validateChannel({ handle: 'local_support', title: 'x' }).error && Ch.validateChannel({ handle: 'ab', title: 'x' }).error && Ch.validateChannel({ handle: '1abc', title: 'x' }).error, 'адрес: длина, с буквы, «поддержку» и «официальный» не занять');
  assert(Ch.validateChannel({ handle: '@Nash_Dvor', title: ' Наш двор ' }).channel.handle === 'nash_dvor', 'адрес приводится к строчным');
  assert(Ch.cleanComment('ну ты сука').text === 'ну ты ****' && Ch.cleanPost('сука').text === 'сука', 'публичные комментарии — с фильтром мата, пост автора — как есть');
  const rows = [
    { id: 1, rootId: null, likes: 0, from: 'a' }, { id: 2, rootId: null, likes: 5, from: 'b' },
    { id: 3, rootId: 1, replyToId: 1, likes: 0, from: 'c' }, { id: 4, rootId: 1, replyToId: 3, likes: 1, from: 'd' }, { id: 5, rootId: null, likes: 0, from: 'x', authorId: 'blocked' },
  ];
  const th = Ch.buildThreads(rows, { sort: 'top', hide: new Set(['blocked']) });
  assert(th.length === 2 && th[0].id === 2 && th[1].replies.length === 2 && th[1].replies[1].replyTo === 'c' && th[1].replies[0].replyTo === null, 'ветки: популярные сверху, ответ на ответ — в той же ветке с «↩ кому», заблокированные скрыты');
  assert(Ch.buildThreads(rows, { sort: 'new' })[0].id === 5, 'сортировка «новые»');
  assert(Suggest.replies('Привет! Как дела?').includes('Отлично, спасибо! А у тебя?') && Suggest.replies('Ассалому алейкум').includes('Ва алейкум ассалям!') && Suggest.replies('спасибо!').includes('Пожалуйста! 🙂') && Suggest.replies('', { photo: true }).includes('Красиво! 😍'), 'подсказки ответов: приветствие, салам, благодарность, фото');
  assert(Suggest.replies('Новый закон', { kind: 'comment' }).includes('Можно подробнее?') && Suggest.replies('курага').length === 3, 'подсказки к посту; без ложных срабатываний');

  const mk = async (n) => {
    const cookie = await login(`c${n}-${sfx}@test.local`), handle = `c${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b'), C = await mk('c');
  assert((await fetch(HTTP + '/api/ch/mine')).status === 401, 'без входа — 401');
  const wa = await client(A.cookie), wb = await client(B.cookie);
  const h = `dvor${sfx}`;
  let r = await A.call('POST', '/api/ch/create', { handle: h, title: 'Наш двор', about: 'Новости двора', emoji: '🏠' });
  const ch = r.body.id;
  assert(ch && r.body.handle === h, 'канал создан');
  assert((await B.call('POST', '/api/ch/create', { handle: h.toUpperCase(), title: 'Подделка' })).status === 409, 'адрес занят — второй такой не создать');
  r = await B.call('GET', '/api/ch/discover?q=двор');
  assert(r.body.channels.some((c) => c.handle === h && c.subscribers === 1 && !c.joined && c.invite === undefined), 'открытый канал находится поиском; ссылку-приглашение видят только админы');
  assert((await B.call('POST', `/api/ch/${ch}/post`, { text: 'Я тоже' })).status === 403, 'не подписчик не публикует');
  await B.call('POST', `/api/ch/${ch}/join`, {});
  assert((await B.call('POST', `/api/ch/${ch}/post`, { text: 'Я тоже' })).status === 403, 'подписчик не публикует — только админы');
  r = await A.call('POST', `/api/ch/${ch}/post`, { text: 'Завтра отключат воду с 10 до 14' });
  const p1 = r.body.post;
  assert(p1.id && p1.views === 0, 'пост опубликован');
  await wait(() => ev(wb, 'ch_post').length);
  assert(ev(wb, 'ch_post')[0].post.text.startsWith('Завтра'), 'подписчик получил пост сразу');
  assert((await B.call('GET', '/api/ch/mine')).body.channels.find((c) => c.id === ch).unread === 1, 'у подписчика — 1 непрочитанный');
  await B.call('POST', '/api/ch/view', { channel: ch, ids: [p1.id] }); await B.call('POST', '/api/ch/view', { channel: ch, ids: [p1.id] });
  r = await C.call('GET', `/api/ch/@${h}`);
  assert(r.body.posts[0].views === 1 && !r.body.channel.joined, 'просмотр считается один раз; открытый канал читается без подписки');
  assert((await B.call('GET', '/api/ch/mine')).body.channels.find((c) => c.id === ch).unread === 0, 'прочитано');
  assert((await B.call('POST', `/api/ch/post/${p1.id}/react`, { emoji: '💩' })).status === 400 && (await B.call('POST', `/api/ch/post/${p1.id}/react`, { emoji: '🙏' })).body.reactions[0].count === 1, 'реакции — только из набора');
  // ---- обсуждение ----
  assert((await C.call('POST', `/api/ch/post/${p1.id}/comment`, { text: 'А горячую?' })).status === 403, 'комментировать — только подписчикам');
  await C.call('POST', `/api/ch/${ch}/join`, {});
  const c1 = (await B.call('POST', `/api/ch/post/${p1.id}/comment`, { text: 'Спасибо, что предупредили!' })).body.id;
  await wait(() => ev(wa, 'ch_comment').length);
  const c2 = (await C.call('POST', `/api/ch/post/${p1.id}/comment`, { text: 'А горячую тоже?', parent: c1 })).body.id;
  const c3 = (await A.call('POST', `/api/ch/post/${p1.id}/comment`, { text: 'Да, обе', parent: c2 })).body.id;
  const c4 = (await C.call('POST', `/api/ch/post/${p1.id}/comment`, { text: 'Опять, сука, без воды' })).body.id;
  r = await B.call('GET', `/api/ch/post/${p1.id}/comments?sort=new`);
  assert(r.body.threads.length === 2 && r.body.threads[0].id === c4 && r.body.threads[0].text === 'Опять, ****, без воды', 'новые сверху; мат в комментарии скрыт');
  const t1 = r.body.threads.find((t) => t.id === c1);
  assert(t1.replies.map((x) => x.id).join() === [c2, c3].join() && t1.replies[1].replyTo === C.handle && r.body.post.comments === 4, 'ветка: ответ и ответ на ответ — в одной ветке, видно кому');
  assert((await B.call('POST', `/api/ch/comment/${c2}/like`)).body.likes === 1 && (await A.call('POST', `/api/ch/comment/${c1}/like`)).body.liked, 'лайки комментариев');
  assert((await B.call('POST', `/api/ch/comment/${c2}/like`)).body.likes === 0, 'повторный лайк снимает');
  assert((await B.call('GET', `/api/ch/post/${p1.id}/comments?sort=top`)).body.threads[0].id === c1, 'популярные: ветка с лайками и ответами — сверху');
  assert((await B.call('POST', `/api/ch/comment/${c2}/delete`)).status === 403 && (await B.call('POST', `/api/ch/comment/${c2}/edit`, { text: 'взлом' })).status === 403, 'чужой комментарий не удалить и не править');
  // запрет и чёрный список
  await A.call('POST', `/api/ch/${ch}/ban`, { handle: C.handle });
  assert((await C.call('POST', `/api/ch/post/${p1.id}/comment`, { text: 'ещё' })).status === 403, 'админ запретил C комментировать');
  await A.call('POST', `/api/ch/${ch}/ban`, { handle: C.handle, on: false });
  assert((await C.call('POST', `/api/ch/post/${p1.id}/comment`, { text: 'Понял, спасибо', parent: c3 })).status === 200, 'запрет снят');
  await B.call('POST', '/api/msg/block', { handle: C.handle });
  r = await B.call('GET', `/api/ch/post/${p1.id}/comments`);
  assert(!r.body.threads.flatMap((t) => [t, ...t.replies]).some((x) => x.from === C.handle), 'кого вы заблокировали — того комментариев не видно');
  await B.call('POST', '/api/msg/block', { handle: C.handle, on: false });
  assert((await A.call('POST', `/api/ch/comment/${c4}/delete`)).status === 200, 'админ удаляет любой комментарий');
  // админы
  assert((await B.call('POST', `/api/ch/${ch}/admins`, { handle: C.handle })).status === 403, 'подписчик не назначает админов');
  await A.call('POST', `/api/ch/${ch}/admins`, { handle: B.handle });
  assert((await B.call('POST', `/api/ch/${ch}/post`, { text: 'Пост от админа' })).status === 200 && (await B.call('POST', `/api/ch/${ch}/admins`, { handle: C.handle })).status === 403, 'админ публикует, но админов назначает только владелец');
  assert((await B.call('POST', `/api/ch/${ch}/settings`, { comments: false })).status === 200 && (await C.call('POST', `/api/ch/post/${p1.id}/comment`, { text: 'x' })).status === 403, 'обсуждения выключены — комментировать нельзя');
  await A.call('POST', `/api/ch/${ch}/settings`, { comments: true });
  // закрытый канал
  r = await A.call('POST', '/api/ch/create', { handle: `fam${sfx}`, title: 'Семья', public: false });
  const priv = r.body.id;
  await A.call('POST', `/api/ch/${priv}/post`, { text: 'Только для своих' });
  assert((await B.call('GET', `/api/ch/@fam${sfx}`)).status === 404 && !(await B.call('GET', '/api/ch/discover?q=Семья')).body.channels.some((c) => c.id === priv), 'закрытый канал не виден и не находится');
  const inv = (await A.call('GET', `/api/ch/@fam${sfx}`)).body.channel.invite;
  r = await B.call('GET', `/api/ch/invite/${inv}`);
  assert(r.status === 200 && r.body.posts[0].text === 'Только для своих' && (await B.call('POST', `/api/ch/${priv}/join`, { invite: inv })).status === 200, 'по ссылке-приглашению — можно прочитать и подписаться');
  assert((await C.call('POST', `/api/ch/${priv}/join`, {})).status === 404, 'без приглашения в закрытый не подписаться');
  await A.call('POST', `/api/ch/${priv}/settings`, { newInvite: true });
  assert((await C.call('GET', `/api/ch/invite/${inv}`)).status === 404, 'новая ссылка — старая больше не работает');
  // удаление
  assert((await A.call('POST', `/api/ch/${priv}/delete`, { confirm: 'не то' })).status === 400 && (await A.call('POST', `/api/ch/${priv}/delete`, { confirm: `fam${sfx}` })).status === 200, 'канал удаляется только с подтверждением адресом');
  // удалил аккаунт — его комментарии стёрты, ветка осталась
  const D = await mk('d');
  await D.call('POST', `/api/ch/${ch}/join`, {});
  const cd = (await D.call('POST', `/api/ch/post/${p1.id}/comment`, { text: 'мой адрес такой-то', parent: c1 })).body.id;
  await D.call('POST', '/api/me/delete', { confirm: D.handle });
  r = await A.call('GET', `/api/ch/post/${p1.id}/comments`);
  const gone = r.body.threads.flatMap((t) => [t, ...t.replies]).find((x) => x.id === cd);
  assert(gone && gone.deleted && gone.text === '' && r.body.threads.find((t) => t.id === c1).replies.length >= 3, 'удалил аккаунт — текст его комментариев стёрт, ответы других остались');
  for (const w of [wa, wb]) w.ws.close();

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const bad = [];
  const open = async (who, viewport = { width: 1280, height: 860 }) => {
    const ctx = await browser.newContext({ viewport });
    await ctx.addCookies([{ name: 'pb_sid', value: who.cookie.split('=')[1], url: HTTP }]);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => bad.push('ошибка: ' + e.message));
    page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
    page.on('dialog', (d) => d.accept());
    return page;
  };
  const E = await mk('e');
  const pa = await open(A), pe = await open(E);
  // E находит канал поиском и подписывается
  await pe.goto(HTTP + '/#messages');
  await pe.click('[data-mtab="channels"]');
  await pe.fill('#msgSearch', 'двор');
  await pe.waitForSelector(`[data-copen="${h}"]`);
  await pe.click(`[data-copen="${h}"]`);
  await pe.waitForSelector('#chFeed .chpost');
  assert((await pe.textContent('#chFeed')).includes('отключат воду') && await pe.isVisible('[data-cjoin]'), 'E видит посты и кнопку «Подписаться»');
  await pe.click('[data-cjoin]');
  await pe.waitForSelector('[data-cmute]');
  assert(true, 'E подписался');
  // A публикует из браузера — E видит сразу
  await pa.goto(HTTP + '/#messages');
  await pa.click('[data-mtab="channels"]');
  await pa.click(`[data-copen="${h}"]`);
  await pa.waitForSelector('#chText');
  await pa.fill('#chText', 'Во дворе субботник в воскресенье в 10:00'); await pa.press('#chText', 'Enter');
  await pe.waitForFunction(() => document.getElementById('chFeed').textContent.includes('субботник'), null, { timeout: 8000 });
  assert(true, 'пост пришёл подписчику без перезагрузки');
  // обсуждение: подсказка, ответ в ветке
  const last = pe.locator('#chFeed .chpost').filter({ hasText: 'субботник' });
  await last.locator('[data-cdisc]').click();
  await pe.waitForSelector('#chCText');
  assert(await pe.isVisible('#chSugg button'), 'над полем — подсказки готовых ответов');
  await pe.locator('#chSugg [data-sugg="Согласен 👍"]').click();
  assert(await pe.inputValue('#chCText') === 'Согласен 👍', 'подсказка только вставляет текст — отправляет человек');
  await pe.fill('#chCText', 'Приду с граблями'); await pe.press('#chCText', 'Enter');
  await pe.waitForFunction(() => document.getElementById('chDisc').textContent.includes('Приду с граблями'), null, { timeout: 8000 });
  await pa.locator('#chFeed .chpost').filter({ hasText: 'субботник' }).locator('[data-cdisc]').waitFor();
  await pa.waitForFunction(() => /1 комментарий/.test([...document.querySelectorAll('#chFeed .chpost')].pop().textContent), null, { timeout: 8000 });
  await pa.locator('#chFeed .chpost').filter({ hasText: 'субботник' }).locator('[data-cdisc]').click();
  await pa.waitForSelector('#chDisc .chc');
  await pa.click('#chDisc [data-creply]');
  assert((await pa.textContent('#chBar')).includes('Приду с граблями'), 'ответ: цитата над полем');
  await pa.fill('#chCText', 'Спасибо! Грабли будут'); await pa.click('#chCForm .mgsend');
  await pe.waitForFunction(() => document.querySelector('#chDisc .chc.reply')?.textContent.includes('Грабли будут'), null, { timeout: 8000 });
  assert(true, 'ответ в ветке пришёл к E сразу');
  await pe.click('#chDisc .chc:not(.reply) [data-clike]');
  await pe.waitForFunction(() => document.querySelector('#chDisc .chc:not(.reply) [data-clike]').textContent.includes('♥ 1'));
  assert(true, 'лайк комментария');
  await pe.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/ch-disc.png' : '/dev/null' }).catch(() => {});
  await pa.click('[data-cdback]');
  await pa.waitForSelector('#chFeed');
  await pa.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/ch-feed.png' : '/dev/null' }).catch(() => {});
  // подсказки в личном чате
  const dm = (await A.call('POST', '/api/msg/dm', { handle: E.handle })).body.id;
  await A.call('POST', `/api/msg/chat/${dm}/send`, { text: 'Привет! Как дела?' });
  await pe.click('[data-cdback]');
  await pe.click('[data-mtab="chats"]');
  await pe.click(`[data-mopen="${dm}"]`);
  await pe.waitForSelector('#msgSugg:not([hidden]) button');
  assert((await pe.textContent('#msgSugg')).includes('Отлично, спасибо! А у тебя?'), 'в личном чате — подсказки к последнему сообщению');
  await pe.locator('#msgSugg [data-sugg="Отлично, спасибо! А у тебя?"]').click();
  assert(await pe.inputValue('#msgText') === 'Отлично, спасибо! А у тебя?', 'подсказка вставлена в поле');
  // телефон: список каналов → канал во весь экран
  const pm = await open(E, { width: 390, height: 800 });
  await pm.goto(HTTP + '/#messages');
  await pm.click('[data-mtab="channels"]');
  await pm.click(`[data-copen="${h}"]`);
  await pm.waitForSelector('#chFeed .chpost');
  assert(!(await pm.isVisible('.msglist')) && await pm.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'телефон: канал во весь экран, без горизонтальной прокрутки');
  assert(!bad.length, 'без ошибок и нарушений CSP:\n' + [...new Set(bad)].join('\n'));
  await browser.close();
  console.log('CHANNELS: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
