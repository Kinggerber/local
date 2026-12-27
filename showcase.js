// Проверка надёжности перед публикацией в витрине: та же цепочка промптов заново
// отправляется в ту же модель RERUNS раз, каждый ответ проверяется автотестами.
const showcaseRepo = require('./db/showcase-repo');

const RERUNS = Number(process.env.SHOWCASE_RERUNS || 3);
const MIN_SHARE = 2 / 3; // доля успешных повторов для публикации

// chain: [{ body, response }] от корня; ответ последнего промпта не передаём, его и проверяем заново
function messagesFor(chain) {
  const msgs = [];
  chain.forEach((p, i) => {
    msgs.push({ role: 'user', content: p.body });
    if (i < chain.length - 1 && p.response) msgs.push({ role: 'assistant', content: p.response });
  });
  return msgs;
}

// Чистая функция над внедрёнными зависимостями: удобно проверять на нестабильной «модели»
async function checkReliability({ messages, stream, runTests, challenge, reruns = RERUNS }) {
  let passed = 0;
  for (let i = 0; i < reruns; i++) {
    try {
      const out = await stream(messages, () => {}, { challenge });
      const t = await runTests(out.text, challenge);
      if (t.passed === t.total) passed++;
    } catch {
      // ошибка модели = неудачный повтор
    }
  }
  const reliability = reruns ? passed / reruns : 0;
  return { passed, total: reruns, reliability, ok: reliability >= MIN_SHARE - 1e-9 };
}

// Очередь проверок: по одной, чтобы не перегружать модель и песочницу
function createVerifier({ providers, runTests, challengeById, log = console.log }) {
  const queue = [];
  let busy = false;

  async function verify(responseId) {
    const cand = await showcaseRepo.candidate(responseId);
    if (!cand || cand.status !== 'checking') return;
    const provider = providers.find(cand.model_key);
    const challenge = challengeById(cand.challenge_id);
    if (!provider || !challenge) {
      log(`витрина: модель ${cand.model_key} или задача недоступны, проверка отложена`);
      return showcaseRepo.setStatus(responseId, 'error');
    }
    const chain = await showcaseRepo.chain(cand.prompt_id);
    const r = await checkReliability({ messages: messagesFor(chain), stream: provider.stream.bind(provider), runTests, challenge });
    if (r.ok) await showcaseRepo.publish(responseId, r);
    else await showcaseRepo.setStatus(responseId, 'unreliable', r);
    log(`витрина: ${responseId} ${r.passed}/${r.total} повторов, ${r.ok ? 'опубликован' : 'ненадёжен'}`);
  }

  async function pump() {
    if (busy) return;
    busy = true;
    while (queue.length) {
      const id = queue.shift();
      await verify(id).catch((e) => {
        log('витрина: ошибка проверки', e.message);
        return showcaseRepo.setStatus(id, 'error').catch(() => {});
      });
    }
    busy = false;
  }

  return {
    enqueue(responseId) {
      if (!queue.includes(responseId)) queue.push(responseId);
      pump();
    },
    idle: () => !busy && !queue.length,
  };
}

module.exports = { checkReliability, messagesFor, createVerifier, RERUNS, MIN_SHARE };
