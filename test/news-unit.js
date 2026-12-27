// Новости: разбор RSS и Atom, очистка текста, защита от загрузки внутренних адресов, порядок «для вас».
const N = require('../news');
const { assert } = require('./helpers');

const rss = `<?xml version="1.0"?><rss xmlns:media="x"><channel><title>Лента &amp; Ко</title>
<item><title><![CDATA[Бег: <b>рекорд</b> марафона]]></title><link>https://ex.com/a</link><guid>a1</guid><pubDate>Thu, 26 Nov 2026 10:00:00 GMT</pubDate>
<description>&lt;p&gt;Текст&lt;script&gt;steal()&lt;/script&gt; &amp;laquo;важно&amp;raquo;&lt;img src="https://ex.com/i.jpg" onerror="x"&gt;&lt;/p&gt;</description></item>
<item><title>Без ссылки</title></item>
<item><title>Опасная ссылка</title><link>javascript:alert(1)</link></item>
<item><title>Картинка по http</title><link>https://ex.com/c</link><media:thumbnail url="http://ex.com/p.jpg"/><pubDate>2099-01-01</pubDate></item>
</channel></rss>`;
const f = N.parseFeed(rss);
assert(f.title === 'Лента & Ко' && f.items.length === 2, 'RSS: заголовок, заметки без ссылки и с опасной ссылкой отброшены');
assert(f.items[0].title === 'Бег: рекорд марафона' && f.items[0].summary === 'Текст «важно»' && f.items[0].image === 'https://ex.com/i.jpg', 'HTML и скрипты убраны, сущности раскрыты, картинка найдена');
assert(f.items[0].published === '2026-11-26T10:00:00.000Z' && f.items[1].published === null, 'дата; дата из будущего не принимается');
assert(f.items[1].image === null, 'картинки только по https');
const atom = N.parseFeed('<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title><entry><title>Космос</title><link rel="alternate" href="https://ex.com/b"/><id>urn:b1</id><updated>2026-11-26T09:00:00Z</updated><summary type="html">&lt;i&gt;Звёзды&lt;/i&gt;</summary></entry></feed>');
assert(atom.items[0].link === 'https://ex.com/b' && atom.items[0].guid === 'urn:b1' && atom.items[0].summary === 'Звёзды', 'Atom');
let threw = false; try { N.parseFeed('<html><body>не лента</body></html>'); } catch { threw = true; }
assert(threw, 'HTML-страница — не лента');
assert(N.toText('x'.repeat(500), 100).length <= 100 && N.decode('&#x1F600;&#0;') === '😀', 'обрезка длинного текста, плохие коды символов');

// защита от запросов во внутреннюю сеть
for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) assert(N.privateIp(ip), 'внутренний адрес: ' + ip);
assert(!N.privateIp('8.8.8.8') && !N.privateIp('2a00:1450::1'), 'внешние адреса разрешены');
(async () => {
  const fakeDns = (map) => async (host) => (map[host] || []).map((address) => ({ address }));
  const chk = (u, map) => N.checkUrl(u, { allowPrivate: false, lookup: fakeDns(map) });
  assert(/http и https/.test(await chk('file:///etc/passwd', {})) && /http и https/.test(await chk('gopher://x', {})), 'только http и https');
  assert(/Внутренние/.test(await chk('http://127.0.0.1/rss', {})) && /Внутренние/.test(await chk('http://[::1]/rss', {})), 'прямые внутренние адреса запрещены');
  assert(/Внутренние/.test(await chk('https://evil.example/rss', { 'evil.example': ['8.8.8.8', '10.0.0.5'] })), 'имя, указывающее во внутреннюю сеть, запрещено');
  assert(/логином/.test(await chk('https://user:pass@ex.com/rss', {})) && /порт/.test(await chk('https://ex.com:6379/', {})), 'логин в адресе и чужие порты запрещены');
  assert(await chk('https://news.example/rss', { 'news.example': ['93.184.216.34'] }) === null, 'обычный сайт разрешён');

  const now = new Date('2026-11-27T12:00:00Z'), h = (n) => new Date(now - n * 3600000).toISOString();
  const ranked = N.rankNews([
    { id: 'fresh', title: 'Свежее', published_at: h(1) },
    { id: 'run', title: 'Бег', topics: ['running'], published_at: h(5) },
    { id: 'old', title: 'Старое', published_at: h(40) },
    { id: 'read', title: 'Прочитано', published_at: h(0.5) },
  ], { interests: { running: 60 }, now, read: new Set(['read']) });
  assert(ranked[0].id === 'run' && ranked[ranked.length - 1].id === 'old' && ranked[0].why[0].includes('Бег'), 'по интересам выше, старое ниже, объяснение');
  assert(ranked.findIndex((x) => x.id === 'read') > ranked.findIndex((x) => x.id === 'fresh'), 'прочитанное ниже');
  assert(N.topicsOf({ title: 'Формула-1 и бег', summary: '' }).sort().join() === 'f1,running', 'темы новости');
  assert(N.defaultFeeds({}).length >= 8 && N.defaultFeeds({ NEWS_FEEDS: '[{"url":"https://a.b/rss","category":"bad"}]' })[0].category === 'other', 'ленты по умолчанию и свой список');
  console.log('NEWS UNIT: все проверки пройдены');
})();
