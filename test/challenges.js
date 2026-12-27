// Проверка самих задач в настоящей песочнице:
//  - эталон проходит все тесты (значит, тесты верны);
//  - типичное слабое решение падает на скрытых (значит, скрытые тесты что-то ловят);
//  - код «под примеры» проходит открытые тесты, но не скрытые;
//  - входы скрытых тестов не попадают в лог проверки и в публичный API.
const allChallenges = require('../challenges');
const challenges = allChallenges.filter((c) => (c.kind || 'tests') === 'tests'); // свободная тема без тестов: test/freeform.js
const sandbox = require('../sandbox');
const { runTests } = require('../autotest');
const providers = require('../providers');
const { HTTP, assert } = require('./helpers');

const js = (code) => '```js\n' + code + '\n```';

// Таблица ответов на открытые примеры: идеальный результат на примерах без решения задачи
function memorizer(c) {
  const table = Object.fromEntries(c.tests.filter((t) => !t.throws).map((t) => [JSON.stringify(t.args), t.expected]));
  return `function ${c.fnName}(...a) { const t = ${JSON.stringify(table)}; return t[JSON.stringify(a)]; }`;
}

(async () => {
  sandbox.init();
  const slugs = new Set();
  for (const c of challenges) {
    console.log(`\n== ${c.slug} ==`);
    assert(!slugs.has(c.slug) && /^[a-z0-9-]+$/.test(c.slug), `${c.slug}: slug уникален и корректен`);
    slugs.add(c.slug);
    assert(c.tests.length >= 3 && c.hidden.length >= 3, `${c.slug}: открытых ${c.tests.length}, скрытых ${c.hidden.length}`);
    assert([1, 2, 3].includes(c.difficulty) && c.statement.includes(c.fnName), `${c.slug}: сложность и имя функции в условии`);

    const ref = await runTests(js(c.reference), c);
    assert(ref.passed === ref.total, `${c.slug}: эталон проходит все ${ref.total} тестов`);

    const naive = await runTests(js(c.naive), c);
    assert(naive.hiddenPassed < naive.hiddenTotal, `${c.slug}: слабое решение падает на скрытых (${naive.hiddenPassed}/${naive.hiddenTotal}, открытые ${naive.passed - naive.hiddenPassed}/${c.tests.length})`);

    const mem = await runTests(js(memorizer(c)), c);
    const publicOk = mem.passed - mem.hiddenPassed;
    assert(publicOk === c.tests.filter((t) => !t.throws).length && mem.hiddenPassed < mem.hiddenTotal,
      `${c.slug}: код «под примеры» проходит открытые (${publicOk}), но не скрытые (${mem.hiddenPassed}/${mem.hiddenTotal})`);

    const secrets = c.hidden.map((t) => JSON.stringify(t.args[0])).filter((s) => s.length > 4 && !c.tests.some((p) => JSON.stringify(p.args).includes(s)));
    const leaked = secrets.filter((s) => naive.log.includes(s) || mem.log.includes(s));
    assert(leaked.length === 0 && /Скрытые тесты: \d+\/\d+/.test(naive.log), `${c.slug}: в логе только счёт скрытых тестов, без входов`);

    const full = c.requirements.map((g) => g[0]).join(', ');
    const out = await providers.get('mock-coder').stream([{ role: 'user', content: `${c.fnName}: ${full}` }], () => {}, { challenge: c });
    const viaMock = await runTests(out.text, c);
    assert(viaMock.passed === viaMock.total, `${c.slug}: Mock Coder по полному промпту даёт рабочее решение`);
    const off = await providers.get('mock-coder').stream([{ role: 'user', content: 'создать лендинг пейдж для бизнеса продажи авто' }], () => {}, { challenge: c });
    const viaOff = await runTests(off.text, c);
    assert(viaOff.passed === 0 && /нет кода на JavaScript/.test(viaOff.log) && viaOff.log.includes(c.fnName), `${c.slug}: просили страницу — понятное «в ответе нет кода», с именем функции`);
    const vague = await providers.get('mock-coder').stream([{ role: 'user', content: 'разбей слово на части' }], () => {}, { challenge: c });
    const viaVague = await runTests(vague.text, c);
    assert(viaVague.passed === 0 && viaVague.log.startsWith(`В коде нет функции ${c.fnName}`), `${c.slug}: промпт без имени функции — понятное «в коде нет функции»`);
  }

  // публичный API (если сервер запущен): скрытые тесты не отдаются
  try {
    const list = await (await fetch(`${HTTP}/api/challenges`)).json();
    const body = JSON.stringify(list);
    assert(list.length === allChallenges.length, `API: ${list.length} задач`);
    assert(!body.includes('"hidden"') && !body.includes('reference') && challenges.every((c) => !body.includes(JSON.stringify(c.hidden[0].args[0]).slice(1, -1) + '"]')),
      'API: скрытых тестов и эталонов в ответе нет');
  } catch (e) {
    if (e.code !== 'ECONNREFUSED' && !/fetch failed/.test(e.message)) throw e;
    console.log('   (сервер не запущен, проверка API пропущена)');
  }
  console.log('\nCHALLENGES: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
