// Оформление под себя: темы, разделы, правила для обычных и премиум-аккаунтов. Чистые функции.
const THEMES = {
  auto: 'Табло (по системе)', neon: 'Неон', ocean: 'Океан', sunset: 'Закат', forest: 'Лес', mono: 'Минимал', retro: 'Ретро', sky: 'Небо сейчас',
};
const SECTIONS = ['arena', 'messages', 'posts', 'video', 'community', 'interests', 'events', 'close', 'news', 'map', 'world', 'team', 'creative', 'career', 'media', 'services'];
const DEFAULTS = { theme: 'auto', nav: { order: SECTIONS, hidden: [] }, seasonal: false, saved_themes: [] };

function normalizeNav(nav = {}) {
  const order = Array.isArray(nav.order) ? nav.order.filter((x) => SECTIONS.includes(x)) : [];
  for (const s of SECTIONS) if (!order.includes(s)) order.push(s); // неизвестное выкидываем, пропущенное дописываем
  const hidden = (Array.isArray(nav.hidden) ? nav.hidden : []).filter((x) => SECTIONS.includes(x) && x !== 'arena'); // арену не спрятать
  return { order: [...new Set(order)], hidden: [...new Set(hidden)] };
}

// current: текущие настройки из БД; input: что прислал клиент; premium: Plus или Pro
function applySettings(current, input, { premium }) {
  const next = {
    theme: THEMES[input.theme] ? input.theme : current.theme,
    nav: normalizeNav(input.nav || current.nav),
    seasonal: typeof input.seasonal === 'boolean' ? input.seasonal : current.seasonal,
    saved_themes: current.saved_themes,
    changes_used: current.changes_used,
  };
  if (Array.isArray(input.saved_themes)) {
    if (!premium && input.saved_themes.length) return { error: 'Несколько сохранённых тем есть в подписке Plus и Pro' };
    next.saved_themes = input.saved_themes
      .filter((t) => THEMES[t?.theme])
      .slice(0, 5)
      .map((t) => ({ name: String(t.name || THEMES[t.theme]).replace(/\s+/g, ' ').trim().slice(0, 24), theme: t.theme, nav: normalizeNav(t.nav) }));
  }
  const looks = (x) => JSON.stringify([x.theme, normalizeNav(x.nav)]);
  const changed = looks(next) !== looks(current);
  if (changed && !premium) {
    if (current.changes_used >= 1) return { error: 'Обычный аккаунт настраивает оформление один раз. В Plus и Pro — без ограничений и с несколькими темами.' };
    next.changes_used = current.changes_used + 1;
  }
  return { settings: next, changed };
}

module.exports = { THEMES, SECTIONS, DEFAULTS, normalizeNav, applySettings };
