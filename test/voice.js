// Голосовой чат: доступ к каналам, пересылка сигналов только внутри канала, звонок другу, настоящий звук между браузерами.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const sfx = Date.now().toString(36);
async function call(cookie, method, url, body) {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}
const ev = (c, type) => c.events.filter((e) => e.type === type);

(async () => {
  const a = await login(`va-${sfx}@test.local`), b = await login(`vb-${sfx}@test.local`), c = await login(`vc-${sfx}@test.local`), d = await login(`vd-${sfx}@test.local`);
  const H = { a: `va${sfx}`.slice(0, 18), b: `vb${sfx}`.slice(0, 18), c: `vc${sfx}`.slice(0, 18), d: `vd${sfx}`.slice(0, 18) };
  for (const [k, cookie] of Object.entries({ a, b, c, d })) await call(cookie, 'POST', '/api/me', { handle: H[k] });
  const club = (await call(a, 'POST', '/api/clubs', { name: `Голос ${sfx}`, kind: 'interest', description: 'говорим' })).data;
  const slug = club.slug || club.club?.slug;
  await call(b, 'POST', `/api/clubs/${encodeURIComponent(slug)}/join`);
  await call(c, 'POST', '/api/friends', { action: 'request', handle: H.a });
  await call(a, 'POST', '/api/friends', { action: 'accept', handle: H.c });

  // ---- доступ (через WebSocket) ----
  const guest = await client(null);
  guest.send({ type: 'voice_join', channel: `club:${slug}` });
  await wait(() => ev(guest, 'voice_error').length);
  assert(/Войдите/.test(ev(guest, 'voice_error')[0].message), 'без входа голос недоступен');
  const wd = await client(d);
  wd.send({ type: 'voice_join', channel: `club:${slug}` });
  await wait(() => ev(wd, 'voice_error').length);
  assert(/участников/.test(ev(wd, 'voice_error')[0].message), 'канал клуба — только участникам');
  wd.send({ type: 'voice_join', channel: `room:${H.a}` });
  await wait(() => ev(wd, 'voice_error').length === 2);
  assert(/друзьям/.test(ev(wd, 'voice_error')[1].message), 'в комнату — только друзьям');
  const wa = await client(a), wb = await client(b);
  wa.send({ type: 'voice_join', channel: `club:${slug}` });
  await wait(() => ev(wa, 'voice_joined').length);
  const ja = ev(wa, 'voice_joined')[0];
  assert(ja.peers.length === 0 && ja.cap === 6 && /Голос/.test(ja.title) && Array.isArray(ja.iceServers), 'вошёл в канал клуба');
  wb.send({ type: 'voice_join', channel: `club:${slug}` });
  await wait(() => ev(wb, 'voice_joined').length && ev(wa, 'voice_peer').length);
  assert(ev(wb, 'voice_joined')[0].peers[0].handle === H.a && ev(wa, 'voice_peer')[0].peer.handle === H.b, 'участники видят друг друга');
  assert((await call(d, 'GET', `/api/voice/presence?channels=club:${slug}`)).data[`club:${slug.toLowerCase()}`] === 2, 'сколько человек говорит в клубе');
  // сигналы: только внутри канала
  wb.send({ type: 'voice_signal', to: ja.me, data: { sdp: { type: 'offer', sdp: 'x' } } });
  await wait(() => ev(wa, 'voice_signal').length);
  assert(ev(wa, 'voice_signal')[0].from && ev(wa, 'voice_signal')[0].data.sdp.type === 'offer', 'сигнал передан участнику канала');
  wd.send({ type: 'voice_signal', to: ja.me, data: { candidate: 'x' } });
  wb.send({ type: 'voice_state', muted: true });
  await wait(() => ev(wa, 'voice_peer').some((e) => e.action === 'state'));
  assert(ev(wa, 'voice_signal').length === 1, 'чужой не может слать сигналы в канал');
  assert(ev(wa, 'voice_peer').find((e) => e.action === 'state').muted === true, 'видно, кто выключил микрофон');
  // вторая вкладка того же человека вытесняет первую
  const wa2 = await client(a);
  wa2.send({ type: 'voice_join', channel: `club:${slug}` });
  await wait(() => ev(wa, 'voice_kicked').length && ev(wa2, 'voice_joined').length);
  assert(ev(wa2, 'voice_joined')[0].peers.length === 1, 'вторая вкладка заняла место, а не добавила человека');
  // звонок: только другу и только онлайн
  const wc = await client(c);
  wa2.send({ type: 'voice_ring', handle: H.b });
  await wait(() => ev(wa2, 'voice_error').length);
  assert(/только друга/.test(ev(wa2, 'voice_error')[0].message), 'позвать можно только друга');
  wa2.send({ type: 'voice_ring', handle: H.c });
  await wait(() => ev(wc, 'voice_incoming').length);
  assert(ev(wc, 'voice_incoming')[0].from === H.a && ev(wc, 'voice_incoming')[0].channel === `room:${H.a.toLowerCase()}`, 'друг получил звонок');
  wa2.send({ type: 'voice_ring', handle: H.c });
  await wait(() => ev(wa2, 'voice_error').length === 2);
  assert(/Подождите/.test(ev(wa2, 'voice_error')[1].message), 'звонить без остановки нельзя');
  wc.send({ type: 'voice_decline', channel: `room:${H.a}` });
  await wait(() => ev(wa2, 'voice_declined').length);
  assert(ev(wa2, 'voice_declined')[0].handle === H.c, 'отказ дошёл до звонящего');
  for (const x of [guest, wd, wa, wb, wa2, wc]) x.ws.close();
  await new Promise((r) => setTimeout(r, 300));
  assert(!(await call(d, 'GET', `/api/voice/presence?channels=club:${slug}`)).data[`club:${slug.toLowerCase()}`], 'закрыли вкладки — канал пуст');

  // d становится другом a: для звонка из браузера (c уже звонили — сработало бы ограничение частоты)
  await call(d, 'POST', '/api/friends', { action: 'request', handle: H.a });
  await call(a, 'POST', '/api/friends', { action: 'accept', handle: H.d });
  // ---- браузеры: настоящий звук через WebRTC ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const open = async (cookie) => {
    const ctx = await browser.newContext({ permissions: ['microphone'] });
    await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
    const p = await ctx.newPage();
    p.errors = [];
    p.on('pageerror', (e) => p.errors.push(e.message));
    await p.goto(HTTP + '/#community');
    await p.waitForSelector('#clubList .person');
    return p;
  };
  const pa = await open(a), pb = await open(b), pc = await open(d);
  for (const p of [pa, pb]) {
    await p.evaluate((s) => openClub(s), slug);
    await p.waitForSelector('[data-club-voice]');
    await p.click('[data-club-voice]');
    await p.waitForSelector('#voiceDock');
  }
  const connected = (p) => p.waitForFunction(() => [...V.peers.values()].some((x) => x.pc?.connectionState === 'connected' && x.audio?.srcObject), null, { timeout: 20000 });
  await connected(pa); await connected(pb);
  assert(true, 'два браузера соединились напрямую (WebRTC) и получают звук друг друга');
  await pb.waitForFunction(() => document.querySelectorAll('#voiceDock .vp.speaking').length > 0, null, { timeout: 15000 });
  assert(true, 'видно, кто говорит (уровень звука)');
  assert(/2\/6/.test(await pa.textContent('#voiceDock .vh')), 'счётчик участников');
  await pa.click('#voiceDock [data-vmute]');
  await pb.waitForFunction(() => /🔇/.test(document.querySelector('#voiceDock .vppl').textContent));
  assert(await pa.evaluate(() => V.stream.getAudioTracks().every((t) => !t.enabled)), 'микрофон выключен по-настоящему, а не только значок');
  await pa.click('#voiceDock [data-vmute]');
  // звонок другу из списка друзей
  await pa.click('#voiceDock [data-vleave]');
  await pa.waitForSelector('#voiceDock', { state: 'detached' });
  await pb.waitForFunction(() => V.peers.size === 0);
  assert(true, 'вышел — у остальных пропал');
  await pa.reload();
  await pa.waitForSelector('[data-call]');
  await pa.click(`[data-call="${H.d}"]`);
  await pc.waitForSelector('.ring-modal [data-accept]');
  await pc.click('.ring-modal [data-accept]');
  await connected(pa); await connected(pc);
  assert(/Комната/.test(await pc.textContent('#voiceDock .vh')), 'друг принял звонок и слышит');
  assert(!pa.errors.length && !pb.errors.length && !pc.errors.length, 'без ошибок на страницах: ' + [...pa.errors, ...pb.errors, ...pc.errors].join());
  await browser.close();
  console.log('VOICE: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
