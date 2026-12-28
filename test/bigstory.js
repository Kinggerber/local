// «Большая карта»: сюжет «Йўлдош» — все десять заданий от начала до конца, провалы и повтор, выбор, перевод, запись прохождения.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const sfx = Date.now().toString(36);
(async () => {
  const { MISSIONS, WHO, UI } = await import('../public/big-story-data.mjs'), AREAS = require('../tools/big-areas.json');
  const tri = (a) => Array.isArray(a) && a.length === 3 && a.every((x) => typeof x === 'string' && x.trim()); let lines = 0, bad = [];
  for (const m of MISSIONS) { if (!tri(m.t) || (m.ch && !tri(m.ch))) bad.push(m.id); for (const q of m.steps) { if (q.goal && !tri(q.goal)) bad.push(m.id + ' цель'); if (q.at && AREAS[q.at[0]].spots.filter((s) => s[0] === q.at[1]).length !== 1) bad.push(q.at.join()); for (const l of q.l || []) { lines++; if (!WHO[l[0]] || !tri(l.slice(1))) bad.push(m.id + ' реплика ' + l[1]); } if (q.o && !(tri(q.q) && q.o.every((o) => tri(o[0])))) bad.push(m.id + ' выбор'); } }
  for (const k in UI) if (!tri(UI[k])) bad.push('UI ' + k); assert(!bad.length && MISSIONS.length === 10, `10 заданий, ${lines} реплик на трёх языках ${bad.join('; ')}`);
  const cookie = await login(`bigs-${sfx}@test.local`);
  await fetch(HTTP + '/api/me', { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `bigs${sfx}`.slice(0, 20) }) });
  const { chromium } = require('playwright'), browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } }); await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]); await ctx.addInitScript(() => localStorage.setItem('pb_world_q', '"low"'));
  const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (x) => { if (x.type() === 'error') errors.push(x.text()); });
  const shot = (n) => process.env.SHOT_DIR && page.screenshot({ path: `${process.env.SHOT_DIR}/${n}.png` }), st = () => page.evaluate(() => ({ ...pbGame.story.state(), talk: pbGame.story.talking }));
  const enter = async () => { await page.goto(HTTP + '/#world'); await page.click('[data-wtab="big"]'); await page.waitForFunction(() => window.pbGame?.big && window.pbGame.state().loaded, null, { timeout: 90000 }); };
  const wait = (what) => page.waitForFunction(() => { const s = pbGame.story, q = s.state(); return !s.on || s.talking || q.ready || q.far; }, null, { timeout: 60000, polling: 100 }).catch(async () => { assert(false, `зависло: ${what} ${JSON.stringify(await st())}`); });
  const jump = () => page.evaluate(() => { const g = pbGame, C = g.debug.car, q = g.story.state(); g.debug.traffic.length = 0; C.x = q.x; C.z = q.z; C.v = 0; C.y = g.debug.surface(C.x, C.z, 1e4); g.simulate(1.2); });
  await enter();
  assert((await page.locator('#bigStory [data-story]').count()) === 1 && !(await page.evaluate(() => pbGame.story.start('home'))), 'открыто только первое задание');
  const seen = {}; let coins0 = await page.evaluate(() => pbGame.rules.data.coins);
  async function step(id) { // один шаг; провалы проверяем по одному разу
    await wait(id); const q = await st(); if (!q.id) return false;
    if (q.fail) { assert(false, `${id}: провал ${q.fail} на шаге ${q.step}`); }
    if (q.talk) {
      if (!seen.talk) { seen.talk = 1; await page.waitForFunction(() => pbGame.debug.guest, null, { timeout: 20000 }); await page.waitForTimeout(1200); await shot('story-talk'); assert((await page.evaluate(() => { const g = pbGame.debug.guest, c = pbGame.debug.car; return Math.hypot(g.x - c.x, g.z - c.z); })) < 4, 'собеседник стоит рядом'); assert(/Дильноза/.test(await page.locator('.bigtalk').textContent()), 'разговор с портретом и именем'); await page.click('.bigtalk [data-say]'); return true; }
      if (q.choice) { assert((await page.locator('.bigtalk [data-say]').count()) === 2, 'выбор из двух'); await page.click(`.bigtalk [data-say="${seen.no ? 1 : 0}"]`); return true; }
      await page.evaluate(() => pbGame.story.answer('ok')); return true;
    }
    if (q.far) { if (!seen.far) { seen.far = 1; assert(await page.locator('.bigstory [data-b="train"]').waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false), 'в другой город — поезд'); await page.click('.bigstory [data-b="train"]'); await page.waitForFunction(() => pbGame.story.state().ready, null, { timeout: 60000 }); } else assert(await page.evaluate(() => pbGame.story.train()), `${id}: поезд`); return true; }
    if (q.kind === 'find') {
      if (!seen.find) { seen.find = 1; await page.evaluate(() => { const g = pbGame, [x, z] = g.story.state().items[0], C = g.debug.car; g.debug.camState.yaw = Math.atan2(C.x - x, C.z - z); g.debug.camState.free = 99; }); await page.waitForTimeout(700); await shot('story-find'); const n = q.items.length; await page.evaluate(() => { const g = pbGame, C = g.debug.car, o = g.story.state().items[0]; g.keep = [C.x, C.z]; C.x = o[0]; C.z = o[1]; g.simulate(0.1); }); assert((await st()).items.length === n, 'из машины письмо не поднять'); await page.evaluate(() => { const g = pbGame; [g.debug.car.x, g.debug.car.z] = g.keep; }); }
      await page.evaluate(() => { const g = pbGame, P = g.debug.player; P.inCar = false; for (const [x, z] of g.story.state().items) { P.x = x; P.z = z; g.simulate(0.05); } P.inCar = true; }); return true;
    }
    if (q.kind === 'race') {
      if (!seen.race) { seen.race = 1; const a = await page.evaluate(() => { const g = pbGame, r = g.story.rival, s0 = r.s; g.simulate(1, { fwd: 1 }); const held = g.debug.car.v; g.simulate(9); return { held, s0, s1: r.s, x: r.x, z: r.z, near: Math.min(...r.pts.map((p, i) => i ? (() => { const [ax, az] = r.pts[i - 1], dx = p[0] - ax, dz = p[1] - az, t = Math.max(0, Math.min(1, ((r.x - ax) * dx + (r.z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - r.x, az + dz * t - r.z); })() : 1e9)) }; }); assert(a.held === 0 && a.s1 - a.s0 > 40 && a.near < 8, 'до старта стоим, потом Тимур едет по дороге ' + JSON.stringify(a)); await page.evaluate(() => { const r = pbGame.story.rival, C = pbGame.debug.car; C.v = 0; pbGame.simulate(0.1); }); await page.waitForTimeout(400); const g = await page.evaluate(() => pbGame.story.goal()), lead = Number(g.match(/([−+])(\d+) m/)?.[2]); assert(g.includes('−') && Math.abs(lead - a.s1) < 40, 'отрыв считается по дороге: ' + g); await shot('story-race');
        await page.evaluate(() => { const r = pbGame.story.rival; r.s = r.len - 5; pbGame.debug.car.v = 0; pbGame.simulate(1); }); assert((await st()).fail === 'f_race', 'Тимур приехал первым — провал'); await page.click('.bigtalk [data-say="ok"]'); await page.waitForFunction(() => pbGame.story.state().ready && !pbGame.story.talking, null, { timeout: 60000 }); assert((await page.evaluate(() => pbGame.story.rival.s)) < 60, 'повтор: снова со старта'); }
      await page.evaluate(() => pbGame.simulate(3.3)); await jump(); return true;
    }
    if (q.kind === 'tail') {
      const r = await page.evaluate(() => { const g = pbGame, C = g.debug.car; let t = 0, min = 1e9, max = 0; g.simulate(3.2); while (g.story.rival && t < 900) { const r = g.story.rival, s = Math.max(1, r.s - 45); let i = 1; while (i < r.pts.length - 1 && r.D[i] < s) i++; const a = r.pts[i - 1], b = r.pts[i], k = (s - r.D[i - 1]) / (r.D[i] - r.D[i - 1] || 1); C.x = a[0] + (b[0] - a[0]) * k; C.z = a[1] + (b[1] - a[1]) * k; C.v = 0; C.y = r.y; g.debug.traffic.length = 0; const d = Math.hypot(r.x - C.x, r.z - C.z); min = Math.min(min, d); max = Math.max(max, d); g.simulate(0.25); t += 0.25; } return { t, min, max, st: g.story.state() }; }); assert(!r.st.fail && r.t > 30 && r.t < 330, `слежка: ${Math.round(r.t)} с, расстояние ${Math.round(r.min)}–${Math.round(r.max)} м ${r.st.fail || ''}`); return true;
    }
    if (id === 'glass' && q.step === 2 && !seen.bump) { seen.bump = 1; await page.evaluate(() => { const g = pbGame, C = g.debug.car; for (let i = 0; i < 3; i++) { C.bumps += 5; g.simulate(1.5); } }); assert((await st()).fail === 'f_bump', 'три удара — сервиз разбит (подряд считаются за один)'); await page.evaluate(() => pbGame.story.answer('ok')); await page.waitForFunction(() => pbGame.story.state().ready && !pbGame.story.talking, null, { timeout: 60000 }); }
    if (id === 'archive' && q.step === 4 && !seen.time) { seen.time = 1; assert(/⏱/.test(await page.evaluate(() => pbGame.story.goal())), 'есть отсчёт времени'); }
    await jump(); return true;
  }
  for (const m of MISSIONS) {
    assert(await page.evaluate((id) => pbGame.story.start(id), m.id), `началось: ${m.t[0]}`); let n = 0; while (n++ < 60 && await step(m.id)); assert((await page.evaluate(() => pbGame.story.data.done)).includes(m.id), `пройдено: ${m.t[0]}`);
    const c = await page.evaluate(() => pbGame.rules.data.coins); assert(c >= coins0 + m.pay, `награда ${m.pay}`); coins0 = c;
  }
  await enter(); assert((await page.evaluate(() => pbGame.story.data.done.length)) === 10 && (await page.evaluate(() => pbGame.story.data.flags.help)) === true, 'прохождение и выбор сохранились');
  seen.no = 1; assert(await page.evaluate(() => pbGame.story.start('choice')), 'пройденное можно повторить'); const c1 = await page.evaluate(() => pbGame.rules.data.coins); let hops = 0; while (hops < 30 && await step('choice')) hops++; assert(hops <= 6 && (await page.evaluate(() => pbGame.story.data.flags.help)) === false && (await page.evaluate(() => pbGame.rules.data.coins)) - c1 < 300, `«Ехать дальше»: короткая ветка, ${hops} шагов, повтор платит меньше`);
  await page.evaluate(() => I18N.set('uz')); await page.evaluate(() => pbGame.story.start('garage')); await wait('uz'); assert(await page.evaluate(() => pbGame.story.train()), 'поезд обратно в Ташкент'); await wait('uz'); await jump(); await page.waitForFunction(() => pbGame.story.talking, null, { timeout: 20000 }); assert(/Nihoyat/.test(await page.locator('.bigtalk').textContent()), 'узбекский разговор'); await page.evaluate(() => pbGame.story.stop()); assert(await page.locator('.bigtalk').isHidden() && !(await page.evaluate(() => pbGame.story.on)), 'задание прервано');
  assert(!errors.length, 'ошибок нет: ' + errors.slice(0, 3).join(' | ')); await browser.close(); console.log('OK сюжет'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
