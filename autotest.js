// Автопроверка ответа: код из последнего ```js блока выполняется в песочнице (sandbox/),
// а сравнение с ожидаемыми ответами делается здесь, вне песочницы.
const sandbox = require('./sandbox');

function extractCode(text) {
  const blocks = [...text.matchAll(/```(?:js|javascript)?\s*\n([\s\S]*?)```/g)];
  return blocks.length ? blocks[blocks.length - 1][1] : null;
}

const MAX_CODE = 20_000;

// Каноническая запись значения: ключи объектов по алфавиту, поэтому {a,b} и {b,a} равны.
// Собираем строку, а не объект: так ключ "__proto__" остаётся обычным ключом.
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}

function matches(test, out) {
  if (test.throws) return !out.ok; // ожидалась ошибка
  if (!out.ok) return false;
  try {
    return canon(out.json === 'undefined' ? undefined : JSON.parse(out.json)) === canon(test.expected);
  } catch {
    return false;
  }
}

const shown = (t) => (t.throws ? 'ошибку' : JSON.stringify(t.expected));

// challenge: { fnName, tests, hidden? }. Открытые тесты выполняются первыми: код не может
// подсмотреть входы скрытых тестов и вернуть их в ответе на открытый.
async function runTests(text, challenge) {
  const hidden = challenge.hidden || [];
  const all = [...challenge.tests, ...hidden];
  const total = all.length;
  const fail = (log, runtimeMs = 0) => ({ passed: 0, failed: total, total, hiddenTotal: hidden.length, hiddenPassed: 0, runtimeMs, log });
  const code = extractCode(text);
  if (!code) return fail(`В ответе нет кода на JavaScript: модель сделала не то, что требует задача. Назовите в промпте функцию ${challenge.fnName} и её правила.`);
  if (code.length > MAX_CODE) return fail('Код слишком длинный');
  if (!/^[A-Za-z_$][\w$]*$/.test(challenge.fnName)) return fail('Некорректное имя функции в задаче');

  const r = await sandbox.run({ code, fnName: challenge.fnName, inputs: all.map((t) => t.args) });
  if (r.busy) return fail('Песочница перегружена, попробуйте ещё раз');
  if (r.timedOut) return fail('Превышено время выполнения', r.ms);
  if (r.truncated) return fail('Слишком большой вывод', r.ms);
  if (!r.parsed) return fail(`Код аварийно завершился (${r.exit})`, r.ms);
  // код есть, но нужной функции в нём нет: модель назвала её иначе или написала не то
  if (r.parsed.error && new RegExp(`^${challenge.fnName} is not defined$`).test(r.parsed.error)) {
    return fail(`В коде нет функции ${challenge.fnName}: модель назвала её иначе или написала не то. Назовите функцию в промпте.`, r.ms);
  }
  if (r.parsed.error) return fail(`Ошибка выполнения: ${r.parsed.error}`, r.ms);

  const log = [];
  let passed = 0;
  let hiddenPassed = 0;
  all.forEach((t, i) => {
    const o = r.parsed.outputs[i] || { ok: false, error: 'нет результата' };
    const ok = matches(t, o);
    if (ok) passed++;
    if (i >= challenge.tests.length) {
      if (ok) hiddenPassed++;
      return; // по скрытым тестам не показываем ни входы, ни ответы, ни тексты ошибок
    }
    const call = `${challenge.fnName}(${t.args.map((a) => JSON.stringify(a)).join(', ')})`;
    const got = o.ok ? String(o.json).slice(0, 200) : `Ошибка: ${o.error}`;
    log.push(`${ok ? '✓' : '✗'} ${call} → ${got}` + (ok ? '' : ` (ожидалось ${shown(t)})`));
  });
  if (hidden.length) log.push(`${hiddenPassed === hidden.length ? '✓' : '✗'} Скрытые тесты: ${hiddenPassed}/${hidden.length}`);
  return { passed, failed: total - passed, total, hiddenTotal: hidden.length, hiddenPassed, runtimeMs: r.ms, log: log.join('\n') };
}

module.exports = { runTests, extractCode, canon };
