// Сервисы в окнах: каталог и как каждый открывается.
//   embed  — сервис разрешает показывать себя внутри других сайтов: плавающее окно прямо в Local
//            (адреса встраивания перечислены в политике страницы: CSP frame-src на сервере);
//   window — сервис запрещает встраивание (соцсети, мессенджеры, банки, магазины — ради безопасности аккаунтов):
//            отдельное окно браузера, которое встаёт справа от Local; Local помнит его и умеет вернуть на место;
//   app    — у сервиса нет веб-версии: ссылка на приложение;
//   local  — своя страница Local (игры во весь экран): открывается во вкладке.
// На телефоне браузер не показывает несколько окон — там сервисы открываются во вкладке, а Local объясняет почему.
(function (root) {
  const CATS = { talk: '💬 Общение', social: '📱 Соцсети', ai: '🤖 ИИ', meet: '🎥 Встречи', music: '🎵 Музыка', shop: '🛍 Покупки', maps: '🗺 Карты', know: '📚 Знания', work: '💼 Работа', games: '🎮 Игры', tools: '🧰 Мои инструменты' };
  const enc = encodeURIComponent;
  const SERVICES = [
    { id: 'whatsapp', cat: 'talk', icon: '🟢', title: 'WhatsApp', url: 'https://web.whatsapp.com/', mode: 'window' },
    { id: 'telegram', cat: 'talk', icon: '✈️', title: 'Telegram', url: 'https://web.telegram.org/a/', mode: 'window' },
    { id: 'tgpost', cat: 'talk', icon: '📰', title: 'Пост Telegram', mode: 'embed', url: 'https://t.me/', input: 'Ссылка на пост канала: https://t.me/канал/123',
      embed: (q) => { const m = /^https:\/\/t\.me\/([A-Za-z0-9_]{4,32})\/(\d+)/.exec(q || ''); return m ? `https://t.me/${m[1]}/${m[2]}?embed=1` : null; } },
    { id: 'discord', cat: 'talk', icon: '🎧', title: 'Discord', url: 'https://discord.com/app', mode: 'window' },
    { id: 'teams', cat: 'talk', icon: '🟪', title: 'Microsoft Teams', url: 'https://teams.live.com/', mode: 'window', note: 'Skype закрыт в 2025 году — его заменил Teams' },
    { id: 'viber', cat: 'talk', icon: '💜', title: 'Viber', url: 'https://www.viber.com/ru/download/', mode: 'app', note: 'у Viber нет веб-версии — только приложение' },
    { id: 'imo', cat: 'talk', icon: '🔵', title: 'imo', url: 'https://imo.im/', mode: 'app', note: 'у imo нет веб-версии — только приложение' },

    { id: 'instagram', cat: 'social', icon: '📸', title: 'Instagram', url: 'https://www.instagram.com/', mode: 'window' },
    { id: 'tiktok', cat: 'social', icon: '🎵', title: 'TikTok', url: 'https://www.tiktok.com/', mode: 'window' },
    { id: 'youtube', cat: 'social', icon: '▶️', title: 'YouTube', url: 'https://www.youtube.com/', mode: 'window', note: 'отдельные видео открываются в окне Local — раздел «🎬 Видео»' },
    { id: 'threads', cat: 'social', icon: '🧵', title: 'Threads', url: 'https://www.threads.net/', mode: 'window' },
    { id: 'x', cat: 'social', icon: '✖️', title: 'X (Twitter)', url: 'https://x.com/', mode: 'window' },
    { id: 'linkedin', cat: 'social', icon: '💼', title: 'LinkedIn', url: 'https://www.linkedin.com/', mode: 'window' },
    { id: 'reddit', cat: 'social', icon: '👽', title: 'Reddit', url: 'https://www.reddit.com/', mode: 'window' },

    { id: 'chatgpt', cat: 'ai', icon: '🟩', title: 'ChatGPT', url: 'https://chatgpt.com/', mode: 'window' },
    { id: 'claude', cat: 'ai', icon: '🟠', title: 'Claude', url: 'https://claude.ai/', mode: 'window' },
    { id: 'gemini', cat: 'ai', icon: '✨', title: 'Gemini', url: 'https://gemini.google.com/', mode: 'window' },
    { id: 'perplexity', cat: 'ai', icon: '🔎', title: 'Perplexity', url: 'https://www.perplexity.ai/', mode: 'window' },
    { id: 'copilot', cat: 'ai', icon: '🪁', title: 'Copilot', url: 'https://copilot.microsoft.com/', mode: 'window' },

    { id: 'jitsi', cat: 'meet', icon: '🎥', title: 'Видеовстреча (Jitsi)', mode: 'embed', url: 'https://meet.jit.si/', camera: true, note: 'бесплатно, без регистрации; ссылку на комнату можно отправить собеседнику',
      embed: (q, ctx) => `https://meet.jit.si/${enc(q || ctx.room)}#config.prejoinConfig.enabled=true&interfaceConfig.SHOW_JITSI_WATERMARK=false` },
    { id: 'zoom', cat: 'meet', icon: '🔷', title: 'Zoom', url: 'https://app.zoom.us/wc', mode: 'window' },
    { id: 'gmeet', cat: 'meet', icon: '🟦', title: 'Google Meet', url: 'https://meet.google.com/', mode: 'window' },

    { id: 'spotify', cat: 'music', icon: '🟢', title: 'Spotify', mode: 'embed', url: 'https://open.spotify.com/', input: 'Ссылка на трек, альбом или плейлист Spotify (необязательно)',
      embed: (q) => { const m = /open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{10,40})/.exec(q || ''); return m ? `https://open.spotify.com/embed/${m[1]}/${m[2]}` : 'https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M'; } },
    { id: 'soundcloud', cat: 'music', icon: '☁️', title: 'SoundCloud', mode: 'embed', input: 'Ссылка на трек или плейлист SoundCloud',
      embed: (q) => (/^https:\/\/(on\.)?soundcloud\.com\/[^\s]+$/.test(q || '') ? `https://w.soundcloud.com/player/?url=${enc(q)}&visual=true` : null), url: 'https://soundcloud.com/discover' },
    { id: 'ymusic', cat: 'music', icon: '🟡', title: 'Яндекс Музыка', url: 'https://music.yandex.ru/', mode: 'window' },
    { id: 'applemusic', cat: 'music', icon: '🍎', title: 'Apple Music', url: 'https://music.apple.com/', mode: 'window' },
    { id: 'shazam', cat: 'music', icon: '🔷', title: 'Shazam', url: 'https://www.shazam.com/', mode: 'window' },
    { id: 'napster', cat: 'music', icon: '🐱', title: 'Napster', url: 'https://www.napster.com/', mode: 'window' },

    { id: 'uzum', cat: 'shop', icon: '🟣', title: 'Uzum Market', url: 'https://uzum.uz/', mode: 'window' },
    { id: 'wildberries', cat: 'shop', icon: '🍇', title: 'Wildberries', url: 'https://www.wildberries.ru/', mode: 'window' },
    { id: 'olx', cat: 'shop', icon: '🟦', title: 'OLX', url: 'https://www.olx.uz/', mode: 'window' },
    { id: 'aliexpress', cat: 'shop', icon: '🟥', title: 'AliExpress', url: 'https://www.aliexpress.com/', mode: 'window' },
    { id: 'alibaba', cat: 'shop', icon: '🟧', title: 'Alibaba', url: 'https://www.alibaba.com/', mode: 'window' },
    { id: 'amazon', cat: 'shop', icon: '📦', title: 'Amazon', url: 'https://www.amazon.com/', mode: 'window' },
    { id: 'ebay', cat: 'shop', icon: '🏷', title: 'eBay', url: 'https://www.ebay.com/', mode: 'window' },

    { id: 'osm', cat: 'maps', icon: '🗺', title: 'OpenStreetMap', mode: 'embed', url: 'https://www.openstreetmap.org/',
      embed: (q, ctx) => { const d = 0.06, { lat, lon } = ctx.coords; return `https://www.openstreetmap.org/export/embed.html?bbox=${lon - d},${lat - d * 0.7},${lon + d},${lat + d * 0.7}&layer=mapnik&marker=${lat},${lon}`; } },
    { id: 'gmaps', cat: 'maps', icon: '📍', title: 'Google Карты', mode: 'embed', url: 'https://www.google.com/maps', input: 'Что найти на карте (необязательно)',
      embed: (q, ctx) => `https://www.google.com/maps?q=${enc(q || `${ctx.coords.lat},${ctx.coords.lon}`)}&z=13&output=embed` },
    { id: 'ymaps', cat: 'maps', icon: '🟡', title: 'Яндекс Карты', mode: 'embed', url: 'https://yandex.ru/maps/', input: 'Что найти на карте (необязательно)',
      embed: (q, ctx) => `https://yandex.ru/map-widget/v1/?ll=${ctx.coords.lon},${ctx.coords.lat}&z=13${q ? '&text=' + enc(q) : ''}` },

    { id: 'wiki', cat: 'know', icon: '📖', title: 'Википедия', mode: 'embed', url: 'https://ru.m.wikipedia.org/', input: 'Что найти в Википедии (необязательно)',
      embed: (q) => (q ? `https://ru.m.wikipedia.org/w/index.php?search=${enc(q)}` : 'https://ru.m.wikipedia.org/wiki/Заглавная_страница') },
    { id: 'translate', cat: 'know', icon: '🌐', title: 'Google Переводчик', url: 'https://translate.google.com/', mode: 'window' },

    { id: 'gmail', cat: 'work', icon: '✉️', title: 'Gmail', url: 'https://mail.google.com/', mode: 'window' },
    { id: 'gdocs', cat: 'work', icon: '📄', title: 'Google Документы', url: 'https://docs.google.com/', mode: 'window' },
    { id: 'github', cat: 'work', icon: '🐙', title: 'GitHub', url: 'https://github.com/', mode: 'window' },
    { id: 'notion', cat: 'work', icon: '⬛', title: 'Notion', url: 'https://www.notion.so/', mode: 'window' },

    { id: 'mena', cat: 'tools', icon: '📈', title: 'Rocket — биржа', url: '/tools/mena/', mode: 'local', note: 'биржа всего на внутренние кредиты: витрина, терминал, аукционы, перепродажа, аналитика, поставки и споры' },
    { id: 'formulauz', cat: 'games', icon: '🏎', title: 'Formula X (Формула UZ)', url: '/formula/', mode: 'local', note: '3D-гонки и тренажёр: 56 трасс — парки и улицы Узбекистана, автодром «Шёлковый путь», 22 мировые трассы; руль и педали, телеметрия' },
    { id: 'steam', cat: 'games', icon: '🎮', title: 'Steam', url: 'https://store.steampowered.com/', mode: 'window' },
    { id: 'lichess', cat: 'games', icon: '♟', title: 'Шахматы: Lichess TV', mode: 'embed', embed: () => 'https://lichess.org/tv/frame?theme=brown&bg=light', url: 'https://lichess.org/' },
  ];
  const byId = Object.fromEntries(SERVICES.map((s) => [s.id, s]));
  // хосты, которые встраиваются (для CSP frame-src на сервере и проверки в браузере)
  const EMBED_HOSTS = ['https://t.me', 'https://meet.jit.si', 'https://open.spotify.com', 'https://w.soundcloud.com', 'https://www.openstreetmap.org', 'https://www.google.com', 'https://yandex.ru', 'https://ru.m.wikipedia.org', 'https://lichess.org'];
  const embedOk = (u) => { try { return EMBED_HOSTS.includes(new URL(u).origin); } catch { return false; } };

  // ---------- окна рядом (только в браузере) ----------
  const sides = new Map(); // id → окно браузера
  const isDesktop = () => !!root.matchMedia && root.matchMedia('(pointer: fine)').matches && root.innerWidth >= 1000;
  // место справа на экране: 42% ширины, во всю высоту
  function sideRect(i = 0) {
    const s = root.screen || {}, aw = s.availWidth || 1440, ah = s.availHeight || 900, al = s.availLeft || 0, at = s.availTop || 0;
    const w = Math.max(420, Math.round(aw * 0.42)), off = (i % 4) * 28;
    return { left: al + aw - w - off, top: at + off, width: w, height: ah - off };
  }
  function openSide(svc) {
    const s = typeof svc === 'string' ? byId[svc] : svc;
    if (!s?.url) return null;
    const r = sideRect([...sides.values()].filter((h) => h && !h.closed).length);
    // окно без связи с Local (opener = null): чужой сайт не может управлять нашей вкладкой
    const h = root.open('about:blank', 'local_' + s.id, `popup=yes,left=${r.left},top=${r.top},width=${r.width},height=${r.height}`);
    if (!h) return null; // окно заблокировано браузером
    try { h.opener = null; } catch {}
    try { h.location.replace(s.url); } catch { try { h.location = s.url; } catch {} }
    sides.set(s.id, h);
    return h;
  }
  const sideState = (id) => { const h = sides.get(id); return !h ? 'none' : h.closed ? 'closed' : 'open'; };
  // окно без связи с Local браузер разрешает только показать (focus); двигать и закрывать его может лишь сам человек — так безопаснее
  function sideFocus(id) { const h = sides.get(id); if (h && !h.closed) { try { h.focus(); } catch {} return true; } return false; }

  const api = { CATS, SERVICES, byId, EMBED_HOSTS, embedOk, isDesktop, openSide, sideState, sideFocus };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Services = api;
})(typeof window !== 'undefined' ? window : globalThis);
