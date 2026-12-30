// Поддельные открытые сервисы для тестов: Open-Meteo (прогноз и поиск города).
// Погода зависит от широты: 41.3 — дождь, 55.8 — снег и мороз, остальное — ясно и жарко. GET /hits — счётчик запросов.
const http = require('node:http');
const PORT = Number(process.env.FAKE_OPENDATA_PORT || 4995);
const hits = {};
const last = {};

const CITIES = [
  { name: 'Ташкент', country: 'Узбекистан', admin1: 'Ташкент', latitude: 41.26465, longitude: 69.21627 },
  { name: 'Москва', country: 'Россия', admin1: 'Москва', latitude: 55.75222, longitude: 37.61556 },
  { name: 'Дубай', country: 'ОАЭ', admin1: 'Дубай', latitude: 25.07725, longitude: 55.30927 },
];

function forecast(lat) {
  const days = ['2026-11-26', '2026-11-27', '2026-11-28'];
  const kind = lat > 50 ? 'snow' : lat > 40 ? 'rain' : 'hot';
  const W = {
    rain: { code: 63, t: 9, feels: 6, wind: 6, gusts: 11, prob: 85, uv: 1, tmin: 6, tmax: 11 },
    snow: { code: 73, t: -12, feels: -18, wind: 4, gusts: 7, prob: 70, uv: 0, tmin: -15, tmax: -9 },
    hot: { code: 0, t: 33, feels: 35, wind: 3, gusts: 5, prob: 0, uv: 9, tmin: 24, tmax: 36 },
  }[kind];
  return {
    timezone: 'Asia/Tashkent',
    elevation: 455,
    current: { temperature_2m: W.t, apparent_temperature: W.feels, precipitation: 0, weather_code: W.code, wind_speed_10m: W.wind, wind_gusts_10m: W.gusts, is_day: 1 },
    daily: {
      time: days, weather_code: [W.code, 3, 0], temperature_2m_max: [W.tmax, W.tmax + 1, W.tmax + 2], temperature_2m_min: [W.tmin, W.tmin, W.tmin + 1],
      precipitation_probability_max: [W.prob, 20, 0], uv_index_max: [W.uv, 2, 3], wind_speed_10m_max: [W.wind, 5, 4],
    },
  };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  hits[url.pathname] = (hits[url.pathname] || 0) + 1;
  const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (url.pathname === '/hits') return send(200, hits);
  if (url.pathname === '/rates') return send(200, [['USD', '1', '12300.00', '47.95'], ['EUR', '1', '13100.00', '-20.10'], ['RUB', '1', '155.50', '0.40'], ['KZT', '1', '24.10', '0'], ['GBP', '1', '15600.00', '12'], ['CNY', '1', '1720.00', '3'], ['TRY', '10', '2900.00', '-5'], ['AED', '1', '3349.00', '13']].map(([Ccy, Nominal, Rate, Diff]) => ({ Ccy, Nominal, Rate, Diff, Date: '30.12.2026' })));
  // Служба push: принимает зашифрованное уведомление, отдаёт тесту для расшифровки. /push/gone-* — подписки больше нет (410)
  const pm = url.pathname.match(/^\/push\/([\w-]+)$/);
  if (pm && req.method === 'POST') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (pm[1].startsWith('gone')) return send(410, { error: 'gone' });
      (last.push = last.push || []).push({ id: pm[1], headers: req.headers, body: Buffer.concat(chunks).toString('base64'), at: Date.now() });
      res.writeHead(201); res.end();
    });
    return;
  }
  if (url.pathname === '/push-log') return send(200, last.push || []);
  if (url.pathname === '/meteo/search') {
    const q = (url.searchParams.get('name') || '').toLowerCase();
    return send(200, { results: CITIES.filter((c) => c.name.toLowerCase().startsWith(q)) });
  }
  if (url.pathname === '/meteo/forecast') {
    if (!url.searchParams.get('current')?.includes('weather_code')) return send(400, { error: true, reason: 'no current' });
    return send(200, forecast(Number(url.searchParams.get('latitude'))));
  }
  // Overpass: отдаёт места по тегам, которые есть в запросе, вокруг первой точки
  if (url.pathname === '/overpass' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const q = decodeURIComponent(body.replace(/^data=/, '').replace(/\+/g, ' '));
      last.overpass = q;
      const m = q.match(/around:\d+,([-\d.]+),([-\d.]+)/);
      const lat = Number(m[1]), lon = Number(m[2]);
      const out = [];
      const add = (tags, dLat, dLon, name) => out.push({ type: 'node', id: out.length + 1, lat: lat + dLat, lon: lon + dLon, tags: { ...tags, name } });
      if (q.includes('leisure=park')) { add({ leisure: 'park' }, 0.002, 0.001, 'Парк Навруз'); add({ leisure: 'park' }, 0.009, 0.004, 'Ботанический сад'); }
      if (q.includes('amenity=cafe')) add({ amenity: 'cafe', opening_hours: 'Mo-Su 08:00-22:00', website: 'https://coffee.example' }, 0.004, 0.0005, 'Кофейня «Утро»');
      if (q.includes('amenity=fuel')) add({ amenity: 'fuel' }, 0.0015, 0.0006, 'АЗС №1');
      if (q.includes('amenity=cinema')) add({ amenity: 'cinema' }, -0.004, 0.003, 'Кинотеатр «Звезда»');
      add({ amenity: 'bench' }, 0.001, 0.001, 'Лавочка'); // лишнее: должно отфильтроваться
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ elements: out }));
    });
    return;
  }
  if (url.pathname === '/last') return send(200, last);
  // OSRM: путь из трёх точек между from и to
  const rm = url.pathname.match(/^\/route\/(routed-\w+)\/route\/v1\/driving\/([-\d.]+),([-\d.]+);([-\d.]+),([-\d.]+)$/);
  if (rm) {
    if (process.env.FAKE_ROUTE_DOWN) return send(502, { error: 'down' });
    const [, prof, lon1, lat1, lon2, lat2] = rm.map((x, i) => (i > 1 ? Number(x) : x));
    last.route = prof;
    const mid = [(lon1 + lon2) / 2, (lat1 + lat2) / 2 + 0.001];
    return send(200, { routes: [{ distance: 1800, duration: prof === 'routed-car' ? 240 : 1380, geometry: { coordinates: [[lon1, lat1], mid, [lon2, lat2]] } }] });
  }
  // тайлы: прозрачная картинка 1×1
  // oEmbed: название и канал по ссылке
  const oe = url.pathname.match(/^\/oembed\/(youtube|tiktok|vimeo)$/);
  if (oe) {
    const u = url.searchParams.get('url') || '';
    hits.oembed = (hits.oembed || 0) + 1;
    if (u.includes('NoTitle')) return send(404, { error: 'not found' });
    const titles = { youtube: 'Как бегать правильно: техника бега для начинающих', tiktok: 'Смешной кот прикол 😂', vimeo: 'Космос: как устроена Вселенная' };
    return send(200, { title: titles[oe[1]], author_name: oe[1] === 'youtube' ? 'Беговой канал' : 'автор', thumbnail_url: oe[1] === 'tiktok' ? 'https://p16.example/thumb.jpg' : undefined, ...(oe[1] === 'vimeo' ? { duration: 600 } : {}) });
  }
  // YouTube Data API: поиск по теме
  if (url.pathname === '/youtube/search') {
    if (url.searchParams.get('key') !== 'test-yt-key') return send(403, { error: 'bad key' });
    const qq = url.searchParams.get('q') || '';
    last.youtube = [...(last.youtube || []), qq];
    const id = (k) => (Buffer.from(qq + k).toString('base64').replace(/[^A-Za-z0-9]/g, '') + 'xxxxxxxxxxx').slice(0, 11);
    const items = [1, 2, 3].map((k) => ({ id: { videoId: id(k) }, snippet: { title: `${qq} — видео ${k} &quot;лучшее&quot;`, channelTitle: 'Канал ' + k } }));
    return send(200, { items });
  }
  // YouTube Data API: статистика и длительность (дизлайки YouTube не отдаёт с 2021 года)
  if (url.pathname === '/youtube/videos') {
    if (url.searchParams.get('key') !== 'test-yt-key') return send(403, { error: 'bad key' });
    hits.ytstats = (hits.ytstats || 0) + 1;
    const items = (url.searchParams.get('id') || '').split(',').filter(Boolean).map((id) => {
      const n = [...id].reduce((a, ch) => a + ch.charCodeAt(0), 0);
      const views = 20000 + (n % 50) * 1000;
      // каждое третье видео — со скрытыми лайками
      return { id, snippet: { publishedAt: '2025-03-01T10:00:00Z' }, contentDetails: { duration: 'PT8M20S' },
        statistics: { viewCount: String(views), ...(n % 3 ? { likeCount: String(Math.round(views * 0.035)) } : {}), commentCount: String(Math.round(views * 0.002)) } };
    });
    return send(200, { items });
  }
  // RSS и Atom для новостей
  if (url.pathname.startsWith('/feeds/')) {
    hits.feeds = (hits.feeds || 0) + 1;
    const now = Date.now(), d = (h) => new Date(now - h * 3600000).toUTCString();
    const item = (g, title, desc, h, img = '') => `<item><title><![CDATA[${title}]]></title><link>https://news.example/${g}</link><guid>${g}</guid><pubDate>${d(h)}</pubDate><description>${desc}</description>${img}</item>`;
    const rss = (title, items) => `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>${title}</title>${items}</channel></rss>`;
    const send = (code, body, type = 'application/rss+xml') => { res.writeHead(code, { 'content-type': type + '; charset=utf-8' }); res.end(body); };
    if (url.pathname === '/feeds/main') return send(200, rss('Главные новости', [
      item('m1', 'В Ташкенте прошёл осенний марафон: бег собрал 5000 участников', '&lt;p&gt;Забег прошёл &lt;b&gt;в центре&lt;/b&gt;&lt;script&gt;alert(1)&lt;/script&gt;города&lt;/p&gt;', 1, '<media:thumbnail url="https://img.example/m1.jpg"/>'),
      item('m2', 'Погода: на выходных ожидается дождь', 'Синоптики советуют взять зонт', 2),
      item('m3', 'Новый парк откроют весной', 'Будут дорожки для прогулок', 30),
    ].join('')));
    if (url.pathname === '/feeds/tech') return send(200, rss('Техно', [
      item('t1', 'Нейросети научились писать код быстрее', 'ИИ и программирование: что изменилось', 3, '<enclosure url="http://img.example/insecure.jpg" type="image/jpeg"/>'),
      item('t2', 'Формула-1: новая машина команды показана публике', 'Гонки, болиды и скорость', 5),
    ].join('')));
    if (url.pathname === '/feeds/science') { res.writeHead(200, { 'content-type': 'application/atom+xml' }); return res.end(`<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Наука сегодня</title><entry><title>Телескоп нашёл новую планету</title><link rel="alternate" href="https://news.example/s1"/><id>s1</id><updated>${new Date(now - 4 * 3600000).toISOString()}</updated><summary>Космос и астрономия</summary></entry></feed>`); }
    if (url.pathname === '/feeds/blog') return send(200, rss('Мой блог о шахматах', item('b1', 'Разбор партии: шахматы для начинающих', 'Дебют и миттельшпиль', 1)));
    if (url.pathname === '/feeds/redirect') { res.writeHead(302, { location: '/feeds/blog' }); return res.end(); }
    if (url.pathname === '/feeds/html') return send(200, '<html><body>не лента</body></html>', 'text/html');
    if (url.pathname === '/feeds/huge') { res.writeHead(200, { 'content-type': 'application/rss+xml' }); res.write('<rss><channel>'); res.end('x'.repeat(3 * 1024 * 1024)); return; }
    return send(500, 'error', 'text/plain');
  }
  // SMS: Twilio и Eskiz. GET /sms/last?to=… — последнее сообщение на номер
  if (url.pathname === '/sms/last') return send(200, (last.sms || []).filter((m) => m.to === url.searchParams.get('to')).pop() || null);
  if (url.pathname === '/sms/count') return send(200, { n: (last.sms || []).length });
  if (url.pathname.startsWith('/twilio/') || url.pathname.startsWith('/eskiz/')) {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      last.sms ||= [];
      if (url.pathname.startsWith('/twilio/')) {
        const ok = req.headers.authorization === 'Basic ' + Buffer.from('AC123:tok').toString('base64');
        if (!ok) return send(401, { message: 'bad auth' });
        const f = new URLSearchParams(body);
        if (f.get('To') === '+998900000000') return send(400, { message: 'invalid number' });
        last.sms.push({ to: f.get('To'), text: f.get('Body'), via: 'twilio' });
        return send(201, { sid: 'SM1' });
      }
      if (url.pathname === '/eskiz/auth/login') return send(200, { data: { token: 'esk-token' } });
      if (req.headers.authorization !== 'Bearer esk-token') return send(401, {});
      const phone = (body.match(/name="mobile_phone"\r\n\r\n([^\r]+)/) || [])[1], text = (body.match(/name="message"\r\n\r\n([^\r]+)/) || [])[1];
      last.sms.push({ to: '+' + phone, text, via: 'eskiz' });
      return send(200, { status: 'waiting' });
    });
    return;
  }
  // тайл-заглушка «улицы» (SVG) для скриншотов
  const sv = url.pathname.match(/^\/svgtiles\/(\d+)\/(\d+)\/(\d+)\.svg$/);
  if (sv) {
    const [, , x, y] = sv.map(Number), r = (k) => ((x * 73856093) ^ (y * 19349663) ^ (k * 83492791)) >>> 0;
    let g = '<rect width="256" height="256" fill="#efe9de"/>';
    if (r(1) % 3 === 0) g += `<rect x="${r(2) % 150}" y="${r(3) % 150}" width="90" height="70" rx="12" fill="#c8e6b0"/>`;
    for (let i = 0; i < 3; i++) g += `<path d="M0 ${r(10 + i) % 256} L256 ${r(20 + i) % 256}" stroke="#fff" stroke-width="${6 + i * 2}"/>`;
    for (let i = 0; i < 2; i++) g += `<path d="M${r(30 + i) % 256} 0 L${r(40 + i) % 256} 256" stroke="#ffd98a" stroke-width="7"/>`;
    if (r(5) % 5 === 0) g += `<path d="M0 ${r(6) % 256} Q128 ${r(7) % 256} 256 ${r(8) % 256}" stroke="#a5c8f0" stroke-width="14" fill="none"/>`;
    res.writeHead(200, { 'content-type': 'image/svg+xml' });
    return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">${g}</svg>`);
  }
  if (url.pathname.startsWith('/tiles/')) {
    res.writeHead(200, { 'content-type': 'image/png' });
    return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'));
  }
  send(404, { error: 'not found' });
});

if (require.main === module) server.listen(PORT, () => console.log(`fake open data on ${PORT}`));
module.exports = { server, forecast, CITIES };
