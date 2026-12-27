// Частые места и «исследованная» карта. Всё считается и хранится только на устройстве пользователя.
// Работает в браузере (window.Places) и в Node (тесты).
(function (root) {
  const CELL = 0.0015; // ~150 м: одна «точка», где человек бывает
  const EXPLORE = 0.01; // ~1 км: клетка «исследованной» карты
  const cellOf = (p, size = CELL) => `${Math.floor(p.lat / size)}:${Math.floor(p.lon / size)}`;
  const centerOf = (key, size = CELL) => { const [a, b] = key.split(':').map(Number); return { lat: (a + 0.5) * size, lon: (b + 0.5) * size }; };

  // samples: [{lat, lon, t}] — отметки раз в несколько минут, пока открыта страница с разрешением
  function frequent(samples, { min = 3, top = 8 } = {}) {
    const cells = new Map();
    for (const s of samples) {
      const k = cellOf(s);
      const c = cells.get(k) || { key: k, count: 0, night: 0, workday: 0, days: new Set(), last: 0 };
      const d = new Date(s.t), h = d.getHours(), wd = d.getDay();
      c.count++;
      if (h >= 22 || h < 6) c.night++;
      if (wd >= 1 && wd <= 5 && h >= 9 && h < 18) c.workday++;
      c.days.add(d.toDateString());
      c.last = Math.max(c.last, s.t);
      cells.set(k, c);
    }
    return [...cells.values()]
      .filter((c) => c.count >= min)
      .sort((a, b) => b.days.size - a.days.size || b.count - a.count)
      .slice(0, top)
      .map((c) => ({ key: c.key, ...centerOf(c.key), visits: c.count, days: c.days.size, last: c.last, guess: guess(c) }));
  }
  // Догадка, что это за место. Только подсказка: человек может переименовать или удалить.
  function guess(c) {
    if (c.night / c.count >= 0.4) return { icon: '🏠', label: 'Похоже на дом' };
    if (c.workday / c.count >= 0.6) return { icon: '💼', label: 'Работа или учёба?' };
    return { icon: '📍', label: 'Часто бываете' };
  }
  // Новая отметка только если сдвинулись больше чем на ~50 м или прошло 10 минут
  function shouldRecord(prev, p, minMeters = 50, minMs = 10 * 60000) {
    if (!prev) return true;
    const dLat = (p.lat - prev.lat) * 111320, dLon = (p.lon - prev.lon) * 111320 * Math.cos(p.lat * Math.PI / 180);
    return Math.hypot(dLat, dLon) >= minMeters || p.t - prev.t >= minMs;
  }
  // Исследованные клетки ~1 км и уровни «исследователя»
  const exploredCells = (samples) => [...new Set(samples.map((s) => cellOf(s, EXPLORE)))];
  const LEVELS = [[0, '🐣 Домосед'], [5, '🚶 Прогулочник'], [15, '🧭 Исследователь'], [40, '🗺️ Путешественник'], [100, '🚀 Первооткрыватель']];
  function explorer(n) {
    let i = 0;
    while (i < LEVELS.length - 1 && n >= LEVELS[i + 1][0]) i++;
    const next = LEVELS[i + 1];
    return { cells: n, title: LEVELS[i][1], next: next ? { title: next[1], left: next[0] - n } : null };
  }
  // Ограничение памяти: храним не больше max отметок и не старше days дней
  const prune = (samples, now = Date.now(), max = 5000, days = 90) => samples.filter((s) => now - s.t <= days * 86400000).slice(-max);

  const api = { frequent, guess, shouldRecord, exploredCells, explorer, prune, cellOf, centerOf, CELL, EXPLORE, LEVELS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Places = api;
})(typeof window !== 'undefined' ? window : globalThis);
