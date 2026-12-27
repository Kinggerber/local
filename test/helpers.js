// Общие функции тестов: вход по ссылке из DEV_MAIL_OUTBOX и WebSocket-клиент с cookie.
const fs = require('node:fs');
const WebSocket = require('ws');

const HTTP = `http://localhost:${process.env.PORT || 3999}`;
const ORIGIN = HTTP;
const OUTBOX = process.env.DEV_MAIL_OUTBOX;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cookieFrom = (res, name) => {
  for (const c of res.headers.getSetCookie()) if (c.startsWith(name + '=')) return c.split(';')[0];
  return null;
};

async function lastLink(email) {
  for (let i = 0; i < 40; i++) {
    const lines = fs.existsSync(OUTBOX) ? fs.readFileSync(OUTBOX, 'utf8').trim().split('\n').filter(Boolean) : [];
    const m = lines.map((l) => JSON.parse(l)).filter((x) => x.to === email && x.link).pop(); // письма-оповещения о входе без ссылки пропускаем
    if (m) return m.link;
    await sleep(50);
  }
  throw new Error('письмо не найдено: ' + email);
}

async function requestLink(email, origin = ORIGIN) {
  return fetch(`${HTTP}/auth/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
    body: JSON.stringify({ email }),
  });
}

async function verify(token) {
  return fetch(`${HTTP}/auth/email/verify`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN },
    body: new URLSearchParams({ token }),
  });
}

// Возвращает cookie сессии вида "pb_sid=..."
async function login(email) {
  const r = await requestLink(email);
  if (!r.ok) throw new Error('request link ' + r.status);
  const token = new URL(await lastLink(email)).searchParams.get('token');
  const v = await verify(token);
  if (v.status !== 303) throw new Error('verify ' + v.status);
  return cookieFrom(v, 'pb_sid');
}

const me = async (cookie) => (await (await fetch(`${HTTP}/api/me`, { headers: cookie ? { cookie } : {} })).json()).user;

function client(cookie, { origin = ORIGIN } = {}) {
  const headers = { origin };
  if (cookie) headers.cookie = cookie;
  const ws = new WebSocket(HTTP.replace('http', 'ws') + '/ws', { headers });
  const c = { ws, last: null, events: [], send: (m) => ws.send(JSON.stringify(m)) };
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.type === 'state') c.last = m;
    else c.events.push(m);
  });
  return new Promise((res, rej) => {
    ws.on('open', () => res(c));
    ws.on('unexpected-response', (_req, resp) => rej(Object.assign(new Error('ws rejected'), { status: resp.statusCode })));
    ws.on('error', rej);
  });
}

const wait = (cond, ms = 15000) =>
  new Promise((res, rej) => {
    const t0 = Date.now();
    const i = setInterval(() => {
      if (cond()) {
        clearInterval(i);
        res();
      } else if (Date.now() - t0 > ms) {
        clearInterval(i);
        rej(new Error('timeout'));
      }
    }, 50);
  });

const assert = (ok, msg) => {
  if (!ok) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
  console.log('ok -', msg);
};

module.exports = { HTTP, ORIGIN, sleep, cookieFrom, lastLink, requestLink, verify, login, me, client, wait, assert };
