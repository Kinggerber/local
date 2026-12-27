// Выполняется ВНУТРИ песочницы. Получает в stdin { code, fnName, inputs } и печатает в stdout
// { outputs: [...] }: что вернула функция на каждом наборе аргументов.
// Ожидаемых ответов здесь нет: сравнивает сервер. Поэтому код, вырвавшийся из vm,
// не может отчитаться «всё прошло», не зная правильных ответов.
'use strict';
const vm = require('node:vm');
const write = process.stdout.write.bind(process.stdout);

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  const { code, fnName, inputs } = JSON.parse(raw);
  const result = { outputs: [], error: null };
  try {
    const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: true, wasm: false } });
    vm.runInContext(`${code}\n;globalThis.__fn = ${fnName};`, ctx, { timeout: 1000 });
    for (const args of inputs) {
      // аргументы передаём строкой: объекты из основного процесса дают известный путь выхода из vm
      ctx.__argsJson = JSON.stringify(args);
      try {
        const v = vm.runInContext('__fn(...JSON.parse(__argsJson))', ctx, { timeout: 500 });
        result.outputs.push({ ok: true, json: v === undefined ? 'undefined' : JSON.stringify(v) ?? String(v) });
      } catch (e) {
        result.outputs.push({ ok: false, error: String(e && e.message ? e.message : e).slice(0, 300) });
      }
    }
  } catch (e) {
    result.error = String(e && e.message ? e.message : e).slice(0, 300);
  }
  write('\n__RESULT__' + JSON.stringify(result) + '\n');
});
