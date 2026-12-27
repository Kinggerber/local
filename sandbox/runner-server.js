// Раннер песочницы: отдельный внутренний сервис, единственный с доступом к Docker.
// Веб-сервер, который смотрит в интернет, Docker не трогает: доступ к docker.sock = root на машине,
// поэтому он есть только у раннера, а раннер доступен только из внутренней сети и по токену.
//   POST /run  { code, fnName, inputs }  ->  { parsed, timedOut, truncated, exit, ms, busy }
//   GET  /healthz
const http = require('node:http');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const sandbox = require('./index');

const PORT = Number(process.env.RUNNER_PORT || 8081);
const TOKEN = process.env.RUNNER_TOKEN || '';
const MAX_BODY = 256 * 1024;
const IMAGE = process.env.SANDBOX_IMAGE || 'node:22-alpine';

if (TOKEN.length < 32) {
  console.error('RUNNER_TOKEN должен быть не короче 32 символов (например: openssl rand -hex 32)');
  process.exit(1);
}

const authorized = (req) => {
  const got = Buffer.from(String(req.headers.authorization || ''));
  const want = Buffer.from(`Bearer ${TOKEN}`);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
};

const reply = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

function valid(job) {
  return job && typeof job.code === 'string' && job.code.length <= 20_000 &&
    typeof job.fnName === 'string' && /^[A-Za-z_$][\w$]*$/.test(job.fnName) &&
    Array.isArray(job.inputs) && job.inputs.length <= 100 && job.inputs.every(Array.isArray);
}

const server = http.createServer(async (req, res) => {
  if (req.url === '/healthz') return reply(res, 200, { ok: true, ...sandbox.stats() });
  if (req.url !== '/run' || req.method !== 'POST') return reply(res, 404, { error: 'not found' });
  if (!authorized(req)) return reply(res, 401, { error: 'unauthorized' });

  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) return reply(res, 413, { error: 'too large' });
    chunks.push(c);
  }
  let job;
  try {
    job = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return reply(res, 400, { error: 'bad json' });
  }
  if (!valid(job)) return reply(res, 400, { error: 'bad job' });
  reply(res, 200, await sandbox.run({ code: job.code, fnName: job.fnName, inputs: job.inputs }));
});

// Образ песочницы скачиваем заранее, а не на первом запуске кода
if (process.env.SANDBOX !== 'process' && spawnSync('docker', ['image', 'inspect', IMAGE], { stdio: 'ignore' }).status !== 0) {
  console.log(`скачиваю образ песочницы ${IMAGE}…`);
  spawnSync('docker', ['pull', IMAGE], { stdio: 'inherit', timeout: 300_000 });
}
const sb = sandbox.init();
server.listen(PORT, () => console.log(`раннер песочницы: порт ${PORT}, режим ${sb.driver}${sb.runtime ? ` (${sb.runtime})` : ''}`));

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
