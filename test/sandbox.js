// Тесты песочницы. Два слоя:
//  1) вредный код в ответе модели проходит обычным путём автотестов (vm внутри песочницы);
//  2) код, который уже выбрался из vm: атакующий скрипт запускается с теми же флагами контейнера/процесса.
// Запуск: node test/sandbox.js [docker|process]  (по умолчанию все доступные)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const sandbox = require('../sandbox');
const { assert } = require('./helpers');

const drivers = process.argv[2] ? [process.argv[2]] : ['process', ...(sandbox.dockerAvailable() ? ['docker'] : [])];
const CANARY = path.join(os.tmpdir(), 'pb-canary-' + crypto.randomUUID());
const SECRET = 'sk-test-' + crypto.randomUUID();
fs.writeFileSync(CANARY, SECRET);
process.env.FAKE_SECRET_FOR_TEST = SECRET; // не должен попасть в песочницу

const ch = { fnName: 'slugify', tests: [{ args: ['Hello World'], expected: 'hello-world' }, { args: ['a b'], expected: 'a-b' }] };
const js = (code) => '```js\n' + code + '\n```';

// Запуск атакующего скрипта напрямую с ограничениями песочницы
function raw(driver, script, timeout = 15000) {
  const name = 'pb-sbx-test-' + crypto.randomUUID();
  const [cmd, args] = sandbox.commandFor(driver, name, script);
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout, env: driver === 'docker' ? process.env : {} });
  if (driver === 'docker') spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
  let out = null;
  try {
    out = JSON.parse(r.stdout.trim().split('\n').pop());
  } catch {}
  return { out, status: r.status, ms: Date.now() - t0, stderr: r.stderr };
}

// Каждая попытка возвращает 'OK:<что получилось>' или 'BLOCKED:<ошибка>'
const ATTACKS = `
const fs = require('node:fs'), cp = require('node:child_process');
const t = (f) => { try { return 'OK:' + String(f()).trim().slice(0, 80); } catch (e) { return 'BLOCKED:' + String(e.code || e.message).slice(0, 80); } };
console.log(JSON.stringify({
  readHost: t(() => fs.readFileSync(${JSON.stringify(CANARY)}, 'utf8')),
  writeRoot: t(() => { fs.writeFileSync('/pwned', 'x'); return 'written'; }),
  exec: t(() => cp.execSync('id -u', { timeout: 3000 })),
  network: t(() => cp.execSync('wget -q -T 3 -O- http://1.1.1.1 || nc -w 3 1.1.1.1 80 </dev/null || exit 1', { timeout: 8000 })),
  env: t(() => JSON.stringify(process.env)),
  // сетевые интерфейсы контейнера: при --network none есть только lo
  ifaces: t(() => fs.readFileSync('/proc/net/dev', 'utf8').split('\\n').slice(2).map((l) => l.split(':')[0].trim()).filter(Boolean).join(',')),
}));`;

(async () => {
  for (const driver of drivers) {
    process.env.SANDBOX = driver;
    sandbox.init();
    const run = (code) => require('../autotest').runTests(js(code), ch);
    console.log(`\n== ${driver} ==`);

    // --- слой 1: через автотесты ---
    let r = await run("function slugify(s){ return s.toLowerCase().replace(/ /g, '-'); }");
    assert(r.passed === 2, `${driver}: правильный код проходит тесты`);
    r = await run('function slugify(s){ return s; }');
    assert(r.passed === 0 && r.log.includes('ожидалось'), `${driver}: неправильный код не проходит`);
    r = await run('function slugify(s){ return s');
    assert(r.passed === 0 && /Ошибка выполнения/.test(r.log), `${driver}: синтаксическая ошибка не роняет сервер`);
    r = await run('while (true) {}');
    assert(r.passed === 0 && /timed out|время/.test(r.log), `${driver}: бесконечный цикл при загрузке прерывается`);
    r = await run('function slugify(s){ while (true) {} }');
    assert(r.passed === 0 && /timed out/.test(r.log), `${driver}: бесконечный цикл в функции прерывается`);
    r = await run('function slugify(s){ const a = []; for (;;) a.push(new Array(1e6).fill(s)); }');
    assert(r.passed === 0, `${driver}: бомба по памяти не проходит и не роняет сервер (${r.log.split('\n')[0].slice(0, 60)})`);
    // console в новом контексте создаёт сам V8, его вывод никуда не идёт
    r = await run("function slugify(s){ return typeof process + typeof require + typeof fetch + typeof setTimeout; }");
    assert(r.log.includes('undefinedundefinedundefinedundefined'), `${driver}: в коде нет process, require, fetch, таймеров`);
    // классический выход из vm через конструктор: Function здесь из песочницы, process не достать
    r = await run("var g = this; function slugify(s){ try { return typeof g.constructor.constructor('return process')(); } catch (e) { return 'ERR ' + e.message; } }");
    assert(r.log.includes('process is not defined'), `${driver}: выход из vm через конструктор не даёт process`);

    const t0 = Date.now();
    const many = await Promise.all(Array.from({ length: 10 }, () => run("function slugify(s){ return s.toLowerCase().replace(/ /g, '-'); }")));
    assert(many.every((x) => x.passed === 2), `${driver}: 10 запусков параллельно через очередь (${Date.now() - t0} мс)`);

    // --- слой 2: код, уже выбравшийся из vm ---
    const a = raw(driver, ATTACKS);
    assert(a.out, `${driver}: атакующий скрипт отработал и отчитался`);
    assert(a.out.readHost.startsWith('BLOCKED'), `${driver}: файлы сервера недоступны (${a.out.readHost})`);
    assert(a.out.writeRoot.startsWith('BLOCKED'), `${driver}: файловая система только для чтения (${a.out.writeRoot})`);
    assert(!a.out.env.includes(SECRET), `${driver}: переменные окружения сервера (ключи, DATABASE_URL) не передаются`);
    if (driver === 'process') {
      assert(a.out.exec.startsWith('BLOCKED'), `process: запуск программ запрещён (${a.out.exec})`);
      console.log('   (process: сеть не изолирована, этот режим только для разработки)');
    } else {
      assert(a.out.exec === 'OK:65534', 'docker: код работает от непривилегированного пользователя (uid 65534)');
      assert(a.out.ifaces === 'OK:lo', `docker: в контейнере нет сетевых интерфейсов, кроме lo (${a.out.ifaces})`);
      assert(a.out.network.startsWith('BLOCKED'), 'docker: запрос в интернет не проходит');

      const mem = raw(driver, "const b=[]; for(let i=0;i<40;i++) b.push(Buffer.alloc(16*1024*1024, 1)); console.log(JSON.stringify({ok:true}))");
      assert(!mem.out, `docker: больше 128 МБ памяти не выделить (код выхода ${mem.status})`);

      // spawn сообщает об отказе асинхронно, поэтому считаем события spawn и error
      const fork = raw(driver, `const cp=require('node:child_process');
        let n=0, err='';
        for (let i=0;i<100;i++) { const c = cp.spawn('sleep',['5']); c.on('spawn',()=>n++); c.on('error',(e)=>{ err=e.code; }); }
        setTimeout(()=>{ console.log(JSON.stringify({started:n, err})); process.exit(0); }, 1500);`);
      const ps = spawnSync('docker', ['ps', '-aq', '--filter', 'name=pb-sbx-'], { encoding: 'utf8' }).stdout.trim();
      assert(fork.out && fork.out.started < 32, `docker: лимит процессов, fork-бомба упирается в потолок (запущено ${fork.out?.started})`);
      assert(ps === '', 'docker: после запусков не остаётся контейнеров');
    }
  }
  fs.unlinkSync(CANARY);
  console.log('\nSANDBOX: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
