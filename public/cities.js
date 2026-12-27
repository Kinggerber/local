// Оформление под город: силуэт внизу экрана, цвета, значок. Работает в браузере (window.Cities) и в Node (тесты).
(function (root) {
  const C = (names, icon, sky, accent) => ({ names, icon, sky, accent });
  const LIST = [
    C(['ташкент', 'tashkent', 'toshkent'], '🕌', 'domes', ['#0e7490', '#38bdf8']),
    C(['самарканд', 'samarkand', 'samarqand'], '🕌', 'domes', ['#1d4ed8', '#22d3ee']),
    C(['бухара', 'bukhara', 'buxoro'], '🕌', 'domes', ['#b45309', '#0ea5e9']),
    C(['хива', 'khiva', 'xiva'], '🕌', 'domes', ['#b45309', '#14b8a6']),
    C(['москва', 'moscow'], '🏰', 'kremlin', ['#b91c1c', '#facc15']),
    C(['санкт-петербург', 'saint petersburg', 'петербург'], '⛵', 'spire', ['#1e3a8a', '#eab308']),
    C(['казань', 'kazan'], '🕌', 'domes', ['#047857', '#38bdf8']),
    C(['алматы', 'almaty'], '🏔️', 'mountains', ['#0369a1', '#a3e635']),
    C(['бишкек', 'bishkek'], '🏔️', 'mountains', ['#b91c1c', '#facc15']),
    C(['душанбе', 'dushanbe'], '🏔️', 'mountains', ['#15803d', '#dc2626']),
    C(['тбилиси', 'tbilisi'], '🏔️', 'mountains', ['#b91c1c', '#f8fafc']),
    C(['астана', 'astana'], '🌇', 'towers', ['#0ea5e9', '#facc15']),
    C(['баку', 'baku'], '🔥', 'towers', ['#0369a1', '#f97316']),
    C(['дубай', 'dubai'], '🌇', 'towers', ['#a16207', '#0ea5e9']),
    C(['нью-йорк', 'new york'], '🗽', 'towers', ['#1e40af', '#f59e0b']),
    C(['стамбул', 'istanbul'], '🕌', 'domes', ['#b91c1c', '#0ea5e9']),
    C(['париж', 'paris'], '🗼', 'eiffel', ['#1d4ed8', '#e11d48']),
    C(['лондон', 'london'], '🎡', 'clock', ['#b91c1c', '#1e3a8a']),
    C(['минск', 'minsk'], '🏙️', 'towers', ['#15803d', '#dc2626']),
  ];
  const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
  function themeFor(name) {
    const n = norm(name);
    const hit = LIST.find((c) => c.names.includes(n));
    return hit ? { ...hit, known: true } : { names: [n], icon: '🏙️', sky: 'generic', accent: ['#475569', '#38bdf8'], known: false };
  }

  // Силуэты: простой SVG, рисуется цветом темы (currentColor)
  const base = '<rect x="0" y="200" width="1200" height="20"/>';
  const box = (x, w, h) => `<rect x="${x}" y="${200 - h}" width="${w}" height="${h}"/>`;
  const dome = (cx, r, y) => `<path d="M${cx - r} ${y} a${r} ${r} 0 0 1 ${2 * r} 0z"/><rect x="${cx - 2}" y="${y - r - 14}" width="4" height="14"/>`;
  const SKY = {
    domes: base + box(380, 150, 90) + dome(455, 55, 110) + box(560, 90, 120) + dome(605, 38, 80) + box(680, 160, 80) + dome(760, 60, 120) + box(330, 22, 160) + box(880, 22, 160) + dome(341, 11, 40) + dome(891, 11, 40),
    kremlin: base + box(300, 600, 50) + [320, 420, 520, 680, 780, 880].map((x) => box(x, 26, 80) + `<path d="M${x - 4} 120 L${x + 13} 85 L${x + 30} 120z"/>`).join('') + box(570, 60, 140) + `<path d="M560 60 L600 0 L640 60z"/>`,
    spire: base + box(320, 560, 60) + box(580, 40, 110) + `<path d="M590 90 L600 -10 L610 90z"/>` + `<path d="M120 200 Q240 140 360 200" fill="none" stroke="currentColor" stroke-width="8"/><path d="M840 200 Q960 140 1080 200" fill="none" stroke="currentColor" stroke-width="8"/>`,
    mountains: base + `<path d="M0 200 L180 70 L300 150 L470 30 L640 160 L780 60 L960 170 L1080 90 L1200 200z"/>` + box(500, 40, 70) + box(560, 30, 100) + box(620, 50, 60),
    towers: base + [[240, 50, 90], [300, 40, 130], [350, 60, 170], [420, 36, 110], [470, 44, 150], [530, 30, 190], [575, 50, 120], [640, 40, 160], [700, 60, 100], [770, 44, 140], [830, 50, 90]].map(([x, w, h]) => box(x, w, h)).join('') + `<path d="M540 10 L545 -20 L550 10z"/>`,
    eiffel: base + `<path d="M520 200 L585 70 L592 0 L608 0 L615 70 L680 200 L650 200 Q600 130 550 200z"/><rect x="560" y="120" width="80" height="8"/>` + box(240, 120, 50) + box(820, 140, 60),
    clock: base + box(560, 60, 150) + `<path d="M555 52 L590 0 L625 52z"/><circle cx="590" cy="78" r="16" fill="var(--bg)"/>` + box(300, 240, 70) + box(680, 220, 60) + `<circle cx="1000" cy="130" r="65" fill="none" stroke="currentColor" stroke-width="8"/>`,
    generic: base + [[260, 60, 70], [330, 40, 110], [380, 70, 90], [460, 50, 140], [520, 60, 100], [590, 40, 160], [640, 70, 80], [720, 50, 120], [780, 60, 90]].map(([x, w, h]) => box(x, w, h)).join(''),
  };
  const skyline = (sky) => `<svg viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice" fill="currentColor">${SKY[sky] || SKY.generic}</svg>`;

  const api = { LIST, themeFor, skyline, SKY };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Cities = api;
})(typeof window !== 'undefined' ? window : globalThis);
