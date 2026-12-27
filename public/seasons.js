// Праздники и оформление по датам. Работает в браузере (window.Seasons) и в Node (тесты).
// Общие праздники включаются для всех (можно выключить). Духовные — только если пользователь
// сам выбрал традицию; этот выбор хранится только в его браузере и на сервер не отправляется.
(function (root) {
  const md = (d) => (d.getMonth() + 1) * 100 + d.getDate(); // 1225 = 25 декабря
  const sameOrBetween = (d, from, to) => {
    const x = md(d);
    return from <= to ? x >= from && x <= to : x >= from || x <= to; // через Новый год
  };
  const dayDiff = (a, b) => Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000);

  // Западная Пасха: анонимный григорианский алгоритм
  function easterWestern(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }
  // Православная Пасха: алгоритм Мееса по юлианскому календарю + 13 дней (верно для 1900–2099)
  function easterOrthodox(y) {
    const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
    const month = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
    return new Date(y, month - 1, day + 13);
  }

  function calendarParts(date, calendar) {
    try {
      const fmt = (opts) => new Intl.DateTimeFormat('en-u-ca-' + calendar, opts).formatToParts(date);
      const num = fmt({ day: 'numeric', month: 'numeric', year: 'numeric' });
      const get = (t) => Number(num.find((p) => p.type === t)?.value);
      // в еврейском календаре номер месяца не отдаётся (високосный Адар), поэтому есть и название
      const monthName = fmt({ day: 'numeric', month: 'long' }).find((p) => p.type === 'month')?.value || '';
      return { day: get('day'), month: Number.isFinite(get('month')) ? get('month') : null, monthName };
    } catch {
      return null; // календарь не поддерживается: такие праздники просто не показываем
    }
  }

  const TRADITIONS = {
    islam: 'Ислам',
    orthodox: 'Православие',
    western: 'Католичество и протестантизм',
    judaism: 'Иудаизм',
  };

  // Что сейчас празднуется. tradition: ключ из TRADITIONS или ''. seasonal=false выключает общие праздники.
  function activeEvents(date = new Date(), { tradition = '', seasonal = true } = {}) {
    const out = [];
    if (seasonal) {
      if (sameOrBetween(date, 1220, 110)) out.push({ id: 'newyear', title: 'Новый год', greeting: 'С наступающим и Новым годом! 🎄', effect: 'snow', decor: '🎄⛄', accent: ['#0f766e', '#dc2626'] });
      if (md(date) === 214) out.push({ id: 'valentine', title: 'День святого Валентина', greeting: 'С днём всех влюблённых! ❤️', effect: 'hearts', decor: '💘', accent: ['#e11d48', '#f472b6'] });
      if (sameOrBetween(date, 307, 308)) out.push({ id: 'march8', title: '8 Марта', greeting: 'С 8 Марта! 🌷', effect: 'flowers', decor: '🌷', accent: ['#db2777', '#f59e0b'] });
      if (sameOrBetween(date, 1029, 1031)) out.push({ id: 'halloween', title: 'Хэллоуин', greeting: 'Жуткого Хэллоуина! 🎃', effect: 'pumpkins', decor: '🎃🦇', accent: ['#ea580c', '#7c3aed'] });
    }
    if (tradition === 'islam') {
      const h = calendarParts(date, 'islamic-umalqura');
      if (h?.month === 9) out.push({ id: 'ramadan', title: 'Рамадан', greeting: 'Рамадан мубарак! Пусть пост будет лёгким ☪️', effect: 'stars', decor: '🌙', scene: 'mosque', accent: ['#047857', '#d4af37'] });
      if (h?.month === 10 && h.day <= 3) out.push({ id: 'eid_fitr', title: 'Ураза-байрам', greeting: 'Ид мубарак! С праздником Ураза-байрам 🌙', effect: 'lights', decor: '🌙✨', scene: 'mosque', accent: ['#047857', '#d4af37'] });
      if (h?.month === 12 && h.day >= 10 && h.day <= 13) out.push({ id: 'eid_adha', title: 'Курбан-байрам', greeting: 'Ид аль-Адха мубарак! С праздником Курбан-байрам 🌙', effect: 'lights', decor: '🌙✨', scene: 'mosque', accent: ['#047857', '#d4af37'] });
    }
    if (tradition === 'orthodox') {
      if (sameOrBetween(date, 106, 108)) out.push({ id: 'xmas_orthodox', title: 'Рождество Христово', greeting: 'С Рождеством Христовым! ⭐', effect: 'snow', decor: '⭐', scene: 'church_orthodox', accent: ['#1d4ed8', '#d4af37'] });
      const d = dayDiff(date, easterOrthodox(date.getFullYear()));
      if (d >= -1 && d <= 3) out.push({ id: 'easter_orthodox', title: 'Пасха', greeting: 'Христос воскресе! 🥚', effect: 'eggs', decor: '🥚🌿', scene: 'church_orthodox', accent: ['#b91c1c', '#d4af37'] });
    }
    if (tradition === 'western') {
      if (sameOrBetween(date, 1224, 1226)) out.push({ id: 'xmas_western', title: 'Рождество', greeting: 'Счастливого Рождества! ⭐', effect: 'snow', decor: '⭐', scene: 'church_western', accent: ['#b91c1c', '#15803d'] });
      const d = dayDiff(date, easterWestern(date.getFullYear()));
      if (d >= -1 && d <= 3) out.push({ id: 'easter_western', title: 'Пасха', greeting: 'Счастливой Пасхи! 🥚', effect: 'eggs', decor: '🥚🐣', scene: 'church_western', accent: ['#7c3aed', '#f59e0b'] });
    }
    if (tradition === 'judaism') {
      const h = calendarParts(date, 'hebrew');
      if (h?.monthName === 'Tishri' && h.day <= 2) out.push({ id: 'rosh_hashanah', title: 'Рош ха-Шана', greeting: 'Шана това! Хорошего и сладкого года 🍯', effect: 'lights', decor: '🍎🍯', scene: 'menorah', accent: ['#1d4ed8', '#d4af37'] });
      if ((h?.monthName === 'Kislev' && h.day >= 25) || (h?.monthName === 'Tevet' && h.day <= 2)) out.push({ id: 'hanukkah', title: 'Ханука', greeting: 'Хаг Ханука самеах! 🕎', effect: 'lights', decor: '🕎', scene: 'menorah', accent: ['#1d4ed8', '#e0e7ff'] });
    }
    return out;
  }

  // Пример каждого праздника — чтобы посмотреть оформление в любой день (?season=id)
  const PREVIEW = {
    newyear: new Date(2026, 11, 31), valentine: new Date(2027, 1, 14), march8: new Date(2027, 2, 8), halloween: new Date(2026, 9, 31),
    ramadan: new Date(2026, 1, 20), eid_fitr: new Date(2026, 2, 20), eid_adha: new Date(2026, 4, 27),
    xmas_orthodox: new Date(2027, 0, 7), easter_orthodox: easterOrthodox(2027), xmas_western: new Date(2026, 11, 25), easter_western: easterWestern(2027),
    hanukkah: new Date(2026, 11, 8), rosh_hashanah: new Date(2026, 8, 12),
  };
  const PREVIEW_TRADITION = { ramadan: 'islam', eid_fitr: 'islam', eid_adha: 'islam', xmas_orthodox: 'orthodox', easter_orthodox: 'orthodox', xmas_western: 'western', easter_western: 'western', hanukkah: 'judaism', rosh_hashanah: 'judaism' };
  function preview(id) {
    if (!PREVIEW[id]) return [];
    return activeEvents(PREVIEW[id], { tradition: PREVIEW_TRADITION[id] || '', seasonal: true }).filter((e) => e.id === id);
  }

  const api = { activeEvents, easterWestern, easterOrthodox, calendarParts, TRADITIONS, PREVIEW, preview };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Seasons = api;
})(typeof window !== 'undefined' ? window : globalThis);
