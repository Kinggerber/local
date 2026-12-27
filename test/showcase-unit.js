// Надёжность и правило кандидата без сервера: «модель» отвечает правильно через раз.
const { checkReliability, messagesFor } = require('../showcase');
const { promptScore, showcaseEligible } = require('../scoring');
const { assert } = require('./helpers');

const challenge = { fnName: 'f', tests: [{ args: [1], expected: 2 }], hidden: [] };
const good = '```js\nfunction f(x){ return x * 2; }\n```';
const bad = '```js\nfunction f(x){ return x; }\n```';
// проверка тестов подменена: без песочницы, по тексту ответа
const runTests = async (text) => ({ passed: text === good ? 1 : 0, total: 1 });
const model = (answers) => {
  let i = 0;
  return async () => {
    const a = answers[i++ % answers.length];
    if (a instanceof Error) throw a;
    return { text: a };
  };
};

(async () => {
  let r = await checkReliability({ messages: [], stream: model([good]), runTests, challenge, reruns: 3 });
  assert(r.passed === 3 && r.ok, 'стабильная модель: 3/3, публикуем');
  r = await checkReliability({ messages: [], stream: model([good, bad, good]), runTests, challenge, reruns: 3 });
  assert(r.passed === 2 && r.ok, '2/3 проходит порог');
  r = await checkReliability({ messages: [], stream: model([good, bad, bad]), runTests, challenge, reruns: 3 });
  assert(r.passed === 1 && !r.ok, '1/3: ответ был удачей, в витрину не идёт');
  r = await checkReliability({ messages: [], stream: model([new Error('rate limit'), good, new Error('x')]), runTests, challenge, reruns: 3 });
  assert(r.passed === 1 && !r.ok, 'ошибки модели считаются неудачными повторами');

  const msgs = messagesFor([{ body: 'p1', response: 'r1' }, { body: 'p2', response: 'r2' }]);
  assert(JSON.stringify(msgs) === JSON.stringify([{ role: 'user', content: 'p1' }, { role: 'assistant', content: 'r1' }, { role: 'user', content: 'p2' }]),
    'повтор воспроизводит диалог, без ответа на последний промпт');

  assert(Math.round(promptScore({ correctness: 100, efficiency: 100, spectators: 0 })) === 100, 'балл промпта не зависит от голосов зрителей');
  assert(!showcaseEligible({ passed: 9, total: 10 }, 95), 'не все тесты: не кандидат');
  assert(!showcaseEligible({ passed: 10, total: 10 }, 60), 'балл ниже 70: не кандидат');
  assert(showcaseEligible({ passed: 10, total: 10 }, 80), 'все тесты и балл 80: кандидат');
  console.log('SHOWCASE UNIT: все проверки пройдены');
})();
