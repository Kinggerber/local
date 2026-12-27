// Карьера: профиль навыков, вакансии с порогом рейтинга, отклики, контакт только работодателю, приглашение.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const K = require('../career');
const { pool } = require('../db/pool');
const sfx = Date.now().toString(36);
const call = async (cookie, method, url, body) => { const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) }; };

(async () => {
  // модуль
  assert(K.contactOk('@hr_team') === 'https://t.me/hr_team' && K.contactOk('hr@firm.uz') === 'mailto:hr@firm.uz' && K.contactOk('https://firm.uz/jobs') === 'https://firm.uz/jobs' && K.contactOk('javascript:alert(1)') === null && K.contactOk('') === '', 'контакт: Telegram, почта, https; опасное — нет');
  assert(K.skillsOf('Python, промпты, python, , SQL').join() === 'python,промпты,sql', 'навыки: без повторов и пустых');
  assert(/порог/i.test(K.validateJob({ title: 'Инженер', company: 'Firm', description: 'x'.repeat(30), contact: '@hr_team', min_rating: 5 }).error) && /режиме/.test(K.validateJob({ title: 'Инженер', company: 'Firm', description: 'x'.repeat(30), contact: '@hr_team', min_rating: 1400 }).error), 'порог рейтинга и режим проверяются');
  const job = { section: 'vibe_coding', min_rating: 1400, skills: ['python', 'промпты'] };
  assert(!K.matchJob(job, { ratings: { vibe_coding: 1300 }, skills: [] }).ok && K.matchJob(job, { ratings: { vibe_coding: 1450 }, skills: ['промпты'] }).ok && /промпты/.test(K.matchJob(job, { ratings: { vibe_coding: 1450 }, skills: ['промпты'] }).reasons.join()), 'подбор вакансии: порог и совпадение навыков');

  const emp = await login(`emp-${sfx}@test.local`), cand = await login(`cand-${sfx}@test.local`), other = await login(`oth-${sfx}@test.local`);
  const hc = `cand${sfx}`.slice(0, 18);
  await call(cand, 'POST', '/api/me', { handle: hc });
  assert((await call(null, 'GET', '/api/career')).status === 401, '«Карьера» — после входа');
  let r = await call(cand, 'GET', '/api/career');
  assert(r.ok && r.data.me.sections.length === 4 && r.data.me.sections.every((s) => s.rating === null), 'профиль навыков: 4 режима, пока без рейтинга');
  assert((await call(cand, 'POST', '/api/career/profile', { contact: 'javascript:x' })).status === 400, 'опасный контакт не сохранить');
  r = await call(cand, 'POST', '/api/career/profile', { open: true, headline: 'Промпт-инженер', skills: 'промпты, python', city: 'Ташкент', remote: true, contact: '@cand_tg' });
  assert(r.ok && r.data.me.profile.contact === 'https://t.me/cand_tg', 'профиль сохранён');
  const pub = await call(null, 'GET', `/api/career/u/${hc}`);
  assert(pub.ok && pub.data.profile.headline === 'Промпт-инженер' && pub.data.profile.contact === undefined, 'публичная карточка без контакта');

  // вакансия
  r = await call(emp, 'POST', '/api/career/jobs', { title: 'Промпт-инженер', company: 'AI Lab', description: 'Пишем промпты для поддержки клиентов, удалённо, гибкий график.', skills: 'промпты, python', section: 'vibe_coding', min_rating: 1400, format: 'remote', salary: 'от 1500$', contact: '@ailab_hr' });
  const jobId = r.data.id;
  assert(r.ok && jobId, 'вакансия опубликована');
  assert((await call(emp, 'POST', '/api/career/jobs', { title: 'Вторая', company: 'AI Lab', description: 'x'.repeat(30), contact: '@ailab_hr' })).status === 403, 'обычный аккаунт: одна открытая вакансия');
  r = await call(cand, 'GET', '/api/career');
  let j = r.data.jobs.find((x) => x.id === jobId);
  assert(!j.match.ok && /1400/.test(j.match.reasons[0]), 'без рейтинга вакансия не подходит');
  assert((await call(cand, 'POST', '/api/career/apply', { id: jobId, message: 'Хочу к вам' })).status === 403, 'откликнуться без нужного рейтинга нельзя');
  // рейтинг кандидата 1450 (как после батлов)
  await pool.query(`INSERT INTO user_ratings (user_id, section_id, rating) SELECT u.id, s.id, 1450 FROM users u, sections s WHERE lower(u.handle) = lower($1) AND s.slug = 'vibe_coding'
    ON CONFLICT (user_id, section_id) DO UPDATE SET rating = 1450`, [hc]);
  j = (await call(cand, 'GET', '/api/career')).data.jobs.find((x) => x.id === jobId);
  assert(j.match.ok && j.match.reasons.some((x) => /1450/.test(x)) && j.match.reasons.some((x) => /промпты/.test(x)), 'с рейтингом 1450 подходит, видно почему');
  assert((await call(cand, 'POST', '/api/career/apply', { id: jobId, message: 'Решаю задачи на 1450, пишу промпты каждый день' })).ok, 'отклик отправлен');
  assert((await call(cand, 'POST', '/api/career/apply', { id: jobId, message: 'ещё раз' })).status === 409, 'второй раз не откликнуться');
  assert((await call(emp, 'POST', '/api/career/apply', { id: jobId, message: 'сам себе' })).status === 400, 'на свою вакансию — нельзя');
  assert((await call(other, 'GET', `/api/career/jobs/${jobId}/applicants`)).status === 404, 'чужие отклики не видны');
  r = await call(emp, 'GET', `/api/career/jobs/${jobId}/applicants`);
  const app = r.data.applicants[0];
  assert(app.handle === hc && app.contact === 'https://t.me/cand_tg' && /1450/.test(app.message), 'работодатель видит отклик и контакт кандидата');
  const wc = await client(cand);
  assert((await call(other, 'POST', '/api/career/applicant', { id: app.id, status: 'invited' })).status === 404, 'чужой отклик не поменять');
  await call(emp, 'POST', '/api/career/applicant', { id: app.id, status: 'invited' });
  await wait(() => wc.events.some((e) => e.type === 'career_invite'));
  assert((await call(cand, 'GET', '/api/career')).data.applications[0].status === 'invited', 'кандидата пригласили — он видит статус и уведомление');
  wc.ws.close();
  r = await call(emp, 'GET', '/api/career/candidates?section=vibe_coding&min=1400');
  assert(r.data.candidates.some((c) => c.handle === hc && !c.contact), 'поиск кандидатов по рейтингу, без контактов');
  await call(cand, 'POST', '/api/career/profile', { open: false, contact: '@cand_tg' });
  assert((await call(null, 'GET', `/api/career/u/${hc}`)).status === 404, 'закрытый профиль не виден');
  await call(emp, 'POST', '/api/career/jobs/status', { id: jobId, status: 'closed' });
  assert(!(await call(cand, 'GET', '/api/career')).data.jobs.some((x) => x.id === jobId), 'закрытая вакансия пропала из списка');
  await call(emp, 'POST', '/api/career/jobs/status', { id: jobId, status: 'open' });

  // браузер
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pb_sid', value: other.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/#career');
  await page.waitForSelector('#crBody .job');
  assert(/Пока не проходите/.test(await page.textContent('#crBody')), 'в браузере: вакансия и причина, почему не подходит');
  await page.click('[data-crtab="me"]');
  await page.fill('#crProfile [name=headline]', 'Аналитик');
  await page.click('#crProfile button');
  await page.waitForFunction(() => document.querySelector('#crProfile [name=headline]')?.value === 'Аналитик');
  await page.click('[data-crtab="post"]');
  await page.waitForSelector('#crJob');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  await pool.end();
  console.log('CAREER: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
