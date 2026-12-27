// Новости из RSS и Atom: разбор лент, очистка текста, защита сервера при загрузке чужих адресов, порядок «для вас».
const dns = require('node:dns').promises;
const net = require('node:net');
const I = require('./interests');

const CATEGORIES = {
  main: { icon: '🗞️', title: 'Главное' }, world: { icon: '🌍', title: 'Мир' }, tech: { icon: '💻', title: 'Технологии' }, science: { icon: '🔬', title: 'Наука' },
  sport: { icon: '🏅', title: 'Спорт' }, auto: { icon: '🚗', title: 'Авто' }, economy: { icon: '📈', title: 'Экономика' }, culture: { icon: '🎭', title: 'Культура' }, other: { icon: '📰', title: 'Разное' },
};
// Ленты по умолчанию (открытые RSS). Адреса у изданий иногда меняются: нерабочая лента помечается ошибкой и не мешает остальным.
// Свой список: переменная NEWS_FEEDS — JSON [{ "url": "...", "title": "...", "category": "tech" }].
const DEFAULT_FEEDS = [
  { url: 'https://www.gazeta.uz/ru/rss/', title: 'Газета.uz', category: 'main' },
  { url: 'https://kun.uz/ru/news/rss', title: 'Kun.uz', category: 'main' },
  { url: 'https://www.interfax.ru/rss.asp', title: 'Интерфакс', category: 'world' },
  { url: 'https://habr.com/ru/rss/articles/?fl=ru', title: 'Хабр', category: 'tech' },
  { url: 'https://3dnews.ru/news/rss/', title: '3DNews', category: 'tech' },
  { url: 'https://nplus1.ru/rss', title: 'N + 1', category: 'science' },
  { url: 'https://www.championat.com/rss/news/', title: 'Чемпионат', category: 'sport' },
  { url: 'https://www.sports.ru/rss/main.xml', title: 'Sports.ru', category: 'sport' },
  { url: 'https://www.drive.ru/export/rss.xml', title: 'Drive.ru', category: 'auto' },
  { url: 'https://www.vedomosti.ru/rss/news', title: 'Ведомости', category: 'economy' },
];
function defaultFeeds(env = process.env) {
  if (!env.NEWS_FEEDS) return DEFAULT_FEEDS;
  try { return JSON.parse(env.NEWS_FEEDS).filter((f) => /^https?:\/\//.test(f.url)).map((f) => ({ url: f.url, title: String(f.title || f.url).slice(0, 80), category: CATEGORIES[f.category] ? f.category : 'other' })); } catch { return DEFAULT_FEEDS; }
}

// ---------- разбор XML (только то, что нужно для лент) ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…' };
function decode(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
}
const safeChar = (n) => (n > 0 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '');
// HTML → простой текст: без тегов, скриптов, стилей и лишних пробелов
function toText(html, max = 400) {
  let t = decode(html)
    .replace(/<(script|style|iframe|object|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/p>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  t = decode(t).replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : t;
}
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i')); return m ? m[1] : ''; };
const attr = (xml, name, a) => { const m = xml.match(new RegExp(`<${name}\\b[^>]*\\b${a}=["']([^"']+)["']`, 'i')); return m ? decode(m[1]) : ''; };
const httpUrl = (u) => { try { const x = new URL(String(u).trim()); return ['http:', 'https:'].includes(x.protocol) ? x.href : null; } catch { return null; } };

function parseFeed(xml) {
  xml = String(xml || '');
  const atom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = xml.match(atom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi) || [];
  if (!blocks.length && !/<(rss|feed|rdf:RDF)[\s>]/i.test(xml)) throw new Error('это не RSS и не Atom');
  const head = xml.slice(0, xml.search(atom ? /<entry[\s>]/i : /<item[\s>]/i) >>> 0 || 2000);
  const title = toText(tag(head, 'title'), 80);
  const items = [];
  for (const b of blocks.slice(0, 60)) {
    const link = httpUrl(atom ? (attr(b, 'link[^>]*rel=["\']alternate["\']', 'href') || attr(b, 'link', 'href')) : decode(tag(b, 'link')).trim() || tag(b, 'guid'));
    const t = toText(tag(b, 'title'), 220);
    if (!link || !t) continue;
    const date = new Date(decode(tag(b, atom ? 'updated' : 'pubDate') || tag(b, 'published') || tag(b, 'dc:date')).trim());
    const image = httpUrl(attr(b, 'media:thumbnail', 'url') || attr(b, 'media:content', 'url') || (/<enclosure[^>]+type=["']image/i.test(b) ? attr(b, 'enclosure', 'url') : '') || (decode(tag(b, 'description')).match(/<img[^>]+src=["']([^"']+)/i) || [])[1] || '');
    items.push({
      guid: (decode(tag(b, atom ? 'id' : 'guid')).trim() || link).slice(0, 500),
      title: t, link: link.slice(0, 1000),
      summary: toText(tag(b, atom ? 'summary' : 'description') || tag(b, 'content'), 400),
      image: image && image.startsWith('https://') ? image.slice(0, 1000) : null, // картинки только по https
      published: isNaN(date) || date > new Date(Date.now() + 86400000) ? null : date.toISOString(),
    });
  }
  return { title, items };
}

// ---------- защита при загрузке чужих адресов (чтобы сервер нельзя было натравить на внутреннюю сеть) ----------
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const x = ip.toLowerCase();
  if (x.startsWith('::ffff:')) return privateIp(x.slice(7));
  return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80');
}
async function checkUrl(u, { allowPrivate = process.env.NEWS_ALLOW_PRIVATE === '1', lookup = dns.lookup } = {}) {
  let x;
  try { x = new URL(u); } catch { return 'Неверный адрес'; }
  if (!['http:', 'https:'].includes(x.protocol)) return 'Только http и https';
  if (x.username || x.password) return 'Адрес с логином не подходит';
  if (x.port && !['80', '443', '8080', '8443'].includes(x.port) && !allowPrivate) return 'Нестандартный порт';
  if (allowPrivate) return null;
  const host = x.hostname.replace(/^\[|\]$/g, '');
  const ips = net.isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((r) => r.address);
  if (!ips.length) return 'Сайт не найден';
  if (ips.some(privateIp)) return 'Внутренние адреса недоступны';
  return null;
}
// Скачать ленту: проверка адреса на каждом перенаправлении, ограничение размера и времени
async function fetchFeed(url, { fetchImpl = fetch, max = 2 * 1024 * 1024 } = {}) {
  let u = url;
  for (let hop = 0; hop < 4; hop++) {
    const bad = await checkUrl(u);
    if (bad) throw new Error(bad);
    const r = await fetchImpl(u, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'prompt-battle-news/1.0', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' } });
    if ([301, 302, 303, 307, 308].includes(r.status)) { u = new URL(r.headers.get('location') || '', u).href; continue; }
    if (!r.ok) throw new Error('ответ ' + r.status);
    const reader = r.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) { reader.cancel(); throw new Error('лента больше 2 МБ'); }
      chunks.push(value);
    }
    return parseFeed(Buffer.concat(chunks).toString('utf8'));
  }
  throw new Error('слишком много перенаправлений');
}

// ---------- лента «для вас» ----------
function rankNews(items, { interests = {}, now = new Date(), read = new Set() } = {}) {
  return items.map((n) => {
    const hours = (now - new Date(n.published_at || n.created_at)) / 3600000;
    let s = Math.max(0, 12 - hours / 2); // за сутки свежесть уходит
    const why = [];
    for (const t of n.topics || []) if ((interests[t] || 0) >= 5) { s += interests[t] / 6; why.push(`ваш интерес: ${I.BY_ID[t]?.title}`); }
    if (read.has(n.id)) s -= 6;
    return { ...n, score: Math.round(s * 100) / 100, why: [...new Set(why)].slice(0, 2) };
  }).sort((a, b) => b.score - a.score);
}
const topicsOf = (n) => I.matchText(`${n.title}. ${n.summary || ''}`).slice(0, 4);
const LIMITS = { feeds: { free: 3, premium: 20 } };

module.exports = { CATEGORIES, DEFAULT_FEEDS, defaultFeeds, decode, toText, parseFeed, privateIp, checkUrl, fetchFeed, rankNews, topicsOf, LIMITS };
