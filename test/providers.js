// Адаптеры провайдеров против поддельных API: формат запроса, ключи, стрим, токены, ошибки.
const { server, PORT, KEYS } = require('./fake-providers');
const { assert } = require('./helpers');

const base = `http://localhost:${PORT}`;
Object.assign(process.env, {
  OPENAI_API_KEY: KEYS.openai, OPENAI_MODEL: 'test-gpt', OPENAI_BASE_URL: `${base}/openai/v1`,
  GEMINI_API_KEY: KEYS.gemini, GEMINI_MODEL: 'test-gemini', GEMINI_BASE_URL: `${base}/gemini/v1beta`,
});
const providers = require('../providers');
const { runTests } = require('../autotest');
const sandbox = require('../sandbox');
const challenge = require('../challenges').find((c) => c.slug === 'is-valid-ipv4');
const lastReq = async () => (await fetch(`${base}/last`)).json();

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  sandbox.init();
  assert(providers.find('test-gpt') && providers.find('test-gemini'), 'провайдеры включены при заданных ключе и модели');

  const dialog = [
    { role: 'user', content: 'первый промпт' },
    { role: 'assistant', content: 'первый ответ' },
    { role: 'user', content: 'Напиши isValidIPv4 по условию' },
  ];

  for (const key of ['test-gpt', 'test-gemini']) {
    const deltas = [];
    const out = await providers.find(key).stream(dialog, (d) => deltas.push(d), { challenge });
    assert(deltas.length > 5 && deltas.join('') === out.text, `${key}: ответ пришёл стримом по частям (${deltas.length})`);
    assert(out.tokensIn > 0 && out.tokensOut > 0, `${key}: токены из usage (${out.tokensIn} → ${out.tokensOut})`);
    const t = await runTests(out.text, challenge);
    assert(t.passed === t.total, `${key}: код из ответа проходит тесты задачи`);

    const req = await lastReq();
    if (key === 'test-gpt') {
      assert(req.headers.authorization === `Bearer ${KEYS.openai}` && req.body.model === 'test-gpt' && req.body.stream === true, 'OpenAI: ключ в Authorization, модель, stream');
      assert(req.body.messages[0].role === 'system' && req.body.messages.slice(1).map((m) => m.role).join() === 'user,assistant,user', 'OpenAI: системный промпт и весь диалог');
    } else {
      assert(req.headers['x-goog-api-key'] === KEYS.gemini && !req.url.includes(KEYS.gemini), 'Gemini: ключ в заголовке, не в адресе');
      assert(req.url.includes('/models/test-gemini:streamGenerateContent?alt=sse'), 'Gemini: модель в адресе, SSE');
      assert(req.body.systemInstruction.parts[0].text.length > 10 && req.body.contents.map((c) => c.role).join() === 'user,model,user', 'Gemini: системная инструкция, роль assistant стала model');
    }
  }

  // ошибки провайдера становятся исключением с кодом, без ключа в тексте
  process.env.OPENAI_API_KEY = 'wrong-key';
  const err = await providers.find('test-gpt').stream(dialog, () => {}).then(() => null, (e) => e);
  assert(err && /401/.test(err.message) && !err.message.includes('wrong-key'), `неверный ключ: ошибка с кодом (${err?.message.slice(0, 40)})`);
  process.env.OPENAI_API_KEY = KEYS.openai;

  // через сервер (если он запущен с поддельными провайдерами): тренировка на модели GPT
  const models = await fetch(`${process.env.TEST_HTTP || 'http://localhost:3999'}/api/models`).then((r) => r.json(), () => null);
  if (models?.some((m) => m.key === 'test-gpt')) {
    const { login, client, wait } = require('./helpers');
    const c = await client(await login(`prov-${Date.now()}@test.local`));
    c.send({ type: 'practice', model: 'test-gpt', challenge: 'is-valid-ipv4' });
    await wait(() => c.last?.status === 'live');
    c.send({ type: 'prompt', text: 'Напиши isValidIPv4 по условию задачи' });
    await wait(() => c.events.some((e) => e.type === 'response_end'));
    const end = c.events.find((e) => e.type === 'response_end');
    assert(end.tests.passed === end.tests.total && end.stats.tokensIn === 42, 'сервер: тренировка на GPT-провайдере, тесты пройдены, токены записаны');
    assert(models.map((m) => m.name).join() === 'Mock Coder,GPT,Gemini', 'сервер: в списке моделей все три провайдера');
    c.ws.close();
  } else console.log('   (сервер с поддельными провайдерами не запущен, проверка через сервер пропущена)');

  server.close();
  console.log('PROVIDERS: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
