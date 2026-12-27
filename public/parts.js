// Каталог деталей конструктора «Мой мир» и проверка построек. Один файл для браузера (window.Parts) и сервера (require).
// Деталь на участке: { t: тип, x, z: центр в метрах, r: поворот 0–3 (по 90°), l: этаж 0–1, c: цвет #rrggbb, m: материал }.
(function (root, factory) {
  const P = factory();
  if (typeof module === 'object' && module.exports) module.exports = P; else root.Parts = P;
})(typeof self !== 'undefined' ? self : this, () => {
  const PLOT = 16;      // полуразмер участка, м (участок 32×32)
  const LEVEL_H = 2.9;  // высота этажа, м
  const CATS = { build: '🧱 Стройка', furniture: '🛋 Мебель', garden: '🌳 Сад', decor: '💡 Свет и декор', cars: '🚗 Машины', shop: '🏪 Магазин' };
  const MATS = { plaster: 'Штукатурка', brick: 'Кирпич', wood: 'Дерево', stone: 'Камень', tile: 'Плитка', carpet: 'Ковролин', glass: 'Стекло', metal: 'Металл' };
  // w × d — размер в плане (м), h — высота; snap — шаг сетки; solid — не пройти насквозь; walk — можно стоять сверху;
  // edge — ставится по линиям сетки 2 м (стены); roof — прячется, когда вы внутри; light — светит ночью; model — 3D-модель из /models
  const PARTS = {
    floor: { cat: 'build', icon: '⬜', title: 'Пол', w: 2, d: 2, h: 0.1, snap: 2, color: '#c8a27a', mats: ['wood', 'tile', 'stone', 'carpet'], walk: true },
    wall: { cat: 'build', icon: '🧱', title: 'Стена', w: 2, d: 0.16, h: 2.8, edge: true, color: '#ece6da', mats: ['plaster', 'brick', 'wood', 'stone', 'glass'], solid: true },
    window: { cat: 'build', icon: '🪟', title: 'Стена с окном', w: 2, d: 0.16, h: 2.8, edge: true, color: '#ece6da', mats: ['plaster', 'brick', 'wood', 'stone'], solid: true },
    door: { cat: 'build', icon: '🚪', title: 'Стена с дверью', w: 2, d: 0.16, h: 2.8, edge: true, color: '#ece6da', mats: ['plaster', 'brick', 'wood', 'stone'], solid: true, door: true },
    railing: { cat: 'build', icon: '🚧', title: 'Перила', w: 2, d: 0.1, h: 1, edge: true, color: '#3f3f46', mats: ['metal', 'wood', 'glass'], solid: true },
    roof: { cat: 'build', icon: '🟫', title: 'Крыша', w: 2, d: 2, h: 0.18, snap: 2, color: '#8b3a2f', mats: ['tile', 'wood', 'metal', 'stone'], roof: true, top: true },
    roof_slope: { cat: 'build', icon: '🔺', title: 'Скат крыши', w: 2, d: 2, h: 1.1, snap: 2, color: '#8b3a2f', mats: ['tile', 'wood', 'metal'], roof: true, top: true },
    stairs: { cat: 'build', icon: '🪜', title: 'Лестница', w: 1.2, d: 3.2, h: 2.9, snap: 0.5, color: '#a8794f', mats: ['wood', 'stone', 'metal'], walk: true, stairs: true },
    column: { cat: 'build', icon: '🏛', title: 'Колонна', w: 0.4, d: 0.4, h: 2.8, snap: 1, color: '#f1ede4', mats: ['plaster', 'stone', 'wood'], solid: true },
    dome: { cat: 'build', icon: '🕌', title: 'Купол', w: 6, d: 6, h: 4.5, snap: 1, color: '#0e9fb3', mats: ['tile', 'metal', 'stone'], roof: true, top: true },
    minaret: { cat: 'build', icon: '🗼', title: 'Минарет', w: 2, d: 2, h: 16, snap: 1, color: '#d6a46a', mats: ['brick', 'stone', 'plaster'], solid: true, light: true },
    bell_tower: { cat: 'build', icon: '🔔', title: 'Колокольня', w: 3, d: 3, h: 13, snap: 1, color: '#f8fafc', mats: ['plaster', 'stone', 'metal'], solid: true },
    path: { cat: 'build', icon: '🟦', title: 'Дорожка', w: 1, d: 1, h: 0.05, snap: 1, color: '#b9b3a6', mats: ['stone', 'tile', 'wood'], walk: true },

    bed: { cat: 'furniture', icon: '🛏', title: 'Кровать', w: 1.6, d: 2.1, h: 0.6, snap: 0.25, color: '#5b7bd5', solid: true },
    sofa: { cat: 'furniture', icon: '🛋', title: 'Диван', w: 2, d: 0.9, h: 0.85, snap: 0.25, color: '#4f6d7a', solid: true },
    armchair: { cat: 'furniture', icon: '💺', title: 'Кресло', w: 0.9, d: 0.9, h: 0.85, snap: 0.25, color: '#c2703d', solid: true },
    table: { cat: 'furniture', icon: '🪵', title: 'Стол', w: 1.4, d: 0.9, h: 0.75, snap: 0.25, color: '#8a5a3b', solid: true },
    chair: { cat: 'furniture', icon: '🪑', title: 'Стул', w: 0.5, d: 0.5, h: 0.9, snap: 0.25, color: '#8a5a3b', solid: true },
    desk: { cat: 'furniture', icon: '🖥', title: 'Рабочий стол', w: 1.4, d: 0.7, h: 1.2, snap: 0.25, color: '#e5e7eb', solid: true },
    shelf: { cat: 'furniture', icon: '📚', title: 'Книжный шкаф', w: 1.2, d: 0.35, h: 1.9, snap: 0.25, color: '#7c5a3c', solid: true },
    tv: { cat: 'furniture', icon: '📺', title: 'Телевизор', w: 1.5, d: 0.45, h: 1.35, snap: 0.25, color: '#2d2f36', solid: true },
    kitchen: { cat: 'furniture', icon: '🍳', title: 'Кухня', w: 2, d: 0.65, h: 0.92, snap: 0.25, color: '#f4f1ea', solid: true },
    fridge: { cat: 'furniture', icon: '🧊', title: 'Холодильник', w: 0.7, d: 0.7, h: 1.85, snap: 0.25, color: '#e5e7eb', solid: true },
    rug: { cat: 'furniture', icon: '🟥', title: 'Ковёр', w: 2, d: 1.4, h: 0.02, snap: 0.25, color: '#b45360', walk: true },
    plant: { cat: 'furniture', icon: '🪴', title: 'Растение', w: 0.5, d: 0.5, h: 1.1, snap: 0.25, color: '#c2703d', solid: true },

    tree_oak: { cat: 'garden', icon: '🌳', title: 'Дуб', w: 1.2, d: 1.2, h: 6, snap: 0.5, model: 'tree_oak', solid: true },
    tree_pine: { cat: 'garden', icon: '🌲', title: 'Ель', w: 1, d: 1, h: 6.5, snap: 0.5, model: 'tree_pine', solid: true },
    tree_palm: { cat: 'garden', icon: '🌴', title: 'Пальма', w: 1, d: 1, h: 6, snap: 0.5, model: 'tree_palm', solid: true },
    tree_autumn: { cat: 'garden', icon: '🍂', title: 'Осеннее дерево', w: 1.2, d: 1.2, h: 5.5, snap: 0.5, model: 'tree_autumn', solid: true },
    bush: { cat: 'garden', icon: '🌿', title: 'Куст', w: 1, d: 1, h: 1, snap: 0.5, model: 'bush', solid: true },
    hedge: { cat: 'garden', icon: '🟩', title: 'Живая изгородь', w: 2, d: 0.6, h: 1.2, snap: 0.5, color: '#3f7d3a', solid: true },
    flowerbed: { cat: 'garden', icon: '🌷', title: 'Клумба', w: 2, d: 1, h: 0.35, snap: 0.5, color: '#7a4a2a', solid: true },
    flower: { cat: 'garden', icon: '🌹', title: 'Цветок', w: 0.4, d: 0.4, h: 0.5, snap: 0.25, model: 'flower_red', walk: true },
    rock: { cat: 'garden', icon: '🪨', title: 'Камень', w: 1.2, d: 1.2, h: 1.1, snap: 0.5, model: 'rock_large', solid: true },
    pool: { cat: 'garden', icon: '🏊', title: 'Бассейн', w: 4, d: 2, h: 0.25, snap: 1, color: '#e5e7eb', solid: true },
    bench: { cat: 'garden', icon: '🪑', title: 'Скамейка', w: 1.6, d: 0.6, h: 0.85, snap: 0.25, color: '#8a5a3b', solid: true },

    lamp: { cat: 'decor', icon: '💡', title: 'Торшер', w: 0.4, d: 0.4, h: 1.6, snap: 0.25, color: '#fde68a', solid: true, light: true },
    lamp_post: { cat: 'decor', icon: '🏮', title: 'Фонарь', w: 0.4, d: 0.4, h: 3.2, snap: 0.5, color: '#fde68a', solid: true, light: true },
    campfire: { cat: 'decor', icon: '🔥', title: 'Костёр', w: 1, d: 1, h: 0.6, snap: 0.5, model: 'campfire', solid: true, light: true },
    tent: { cat: 'decor', icon: '⛺', title: 'Палатка', w: 2.2, d: 2.2, h: 1.8, snap: 0.5, model: 'tent', solid: true },
    crate: { cat: 'decor', icon: '📦', title: 'Ящик', w: 0.9, d: 0.9, h: 0.9, snap: 0.25, model: 'crate', solid: true },
    barrels: { cat: 'decor', icon: '🛢', title: 'Бочки', w: 1.2, d: 1.2, h: 1.1, snap: 0.25, model: 'barrels', solid: true },
    chest: { cat: 'decor', icon: '🧰', title: 'Сундук', w: 0.9, d: 0.6, h: 0.7, snap: 0.25, model: 'chest', solid: true },

    store_shelf: { cat: 'shop', icon: '🛒', title: 'Стеллаж с товарами', w: 2, d: 0.9, h: 1.8, snap: 0.25, color: '#e5e7eb', solid: true },
  fridge_case: { cat: 'shop', icon: '🧃', title: 'Холодильная витрина', w: 2, d: 0.8, h: 2, snap: 0.25, color: '#f8fafc', solid: true },
  clothes_rack: { cat: 'shop', icon: '👚', title: 'Вешалка с одеждой', w: 1.6, d: 0.6, h: 1.6, snap: 0.25, color: '#cbd5e1', solid: true },
  checkout: { cat: 'shop', icon: '🧾', title: 'Касса', w: 0.9, d: 2, h: 1.05, snap: 0.25, color: '#334155', solid: true },
  produce: { cat: 'shop', icon: '🍎', title: 'Прилавок с фруктами', w: 1.6, d: 1, h: 0.95, snap: 0.25, color: '#a16207', solid: true },
  mannequin: { cat: 'shop', icon: '🧍', title: 'Манекен', w: 0.5, d: 0.5, h: 1.8, snap: 0.25, color: '#db2777', solid: true },

  sedan: { cat: 'cars', icon: '🚗', title: 'Седан', w: 2, d: 4.4, h: 1.5, snap: 0.5, model: 'sedan', solid: true },
    suv: { cat: 'cars', icon: '🚙', title: 'Внедорожник', w: 2.1, d: 4.6, h: 1.8, snap: 0.5, model: 'suv', solid: true },
    sports: { cat: 'cars', icon: '🏎', title: 'Спорткар', w: 2, d: 4.4, h: 1.3, snap: 0.5, model: 'hatchback_sports', solid: true },
    taxi: { cat: 'cars', icon: '🚕', title: 'Такси', w: 2, d: 4.4, h: 1.6, snap: 0.5, model: 'taxi', solid: true },
  };
  const LIMITS = { parts: { free: 400, premium: 2000 } };

  // центр детали по сетке: пол и крыша — клетки 2×2 м, стены — по линиям сетки 2 м, остальное — по своему шагу
  function snap(t, x, z, r) {
    const p = PARTS[t];
    if (p.edge) {
      const along = (v) => Math.floor(v / 2) * 2 + 1, line = (v) => Math.round(v / 2) * 2;
      return r % 2 ? { x: line(x), z: along(z) } : { x: along(x), z: line(z) };
    }
    if (p.snap === 2) return { x: Math.floor(x / 2) * 2 + 1, z: Math.floor(z / 2) * 2 + 1 };
    const s = p.snap || 0.5;
    return { x: Math.round(x / s) * s, z: Math.round(z / s) * s };
  }
  // размер в плане с учётом поворота
  const footprint = (p, r) => (r % 2 ? [p.d, p.w] : [p.w, p.d]);
  // размер конкретной детали: в городе пол, крыша и длинные стены — одной деталью нужной длины (w, d)
  const dims = (p, def = PARTS[p.t]) => (p.w || p.d ? { ...def, w: p.w || def.w, d: p.d || def.d } : def);
  const inside = (t, x, z, r) => { const [w, d] = footprint(PARTS[t], r); return Math.abs(x) + w / 2 <= PLOT + 0.01 && Math.abs(z) + d / 2 <= PLOT + 0.01; };

  function validate(list, { premium = false } = {}) {
    if (!Array.isArray(list)) return { error: 'Нужен список деталей' };
    const max = LIMITS.parts[premium ? 'premium' : 'free'];
    if (list.length > max) return { error: `Деталей на участке не больше ${max}${premium ? '' : '. В Plus и Pro — до 2000.'}` };
    const out = [];
    for (const p of list) {
      const def = PARTS[p?.t];
      if (!def) return { error: 'Неизвестная деталь' };
      const r = ((Math.round(Number(p.r) || 0) % 4) + 4) % 4, l = p.l === 1 ? 1 : 0;
      const q = (v) => Math.round(Number(v) * 4) / 4;
      const x = q(p.x), z = q(p.z);
      if (!Number.isFinite(x) || !Number.isFinite(z) || !inside(p.t, x, z, r)) return { error: 'Деталь за пределами участка' };
      const c = /^#[0-9a-f]{6}$/i.test(String(p.c || '')) ? String(p.c).toLowerCase() : null;
      const m = def.mats?.includes(p.m) ? p.m : null;
      out.push({ t: p.t, x, z, r, l, c, m });
    }
    return { parts: out };
  }

  // Готовый домик 6×6 м: пол, стены с дверью и окнами, крыша, мебель внутри (сдвиг ox, oz — центр дома)
  function house(ox = -5, oz = -5) { // центр — на нечётной координате: клетки 2×2 м и стены ложатся точно по сетке
    const P = [], add = (t, x, z, r = 0, extra = {}) => P.push({ t, x: ox + x, z: oz + z, r, l: 0, c: null, m: null, ...extra });
    for (const x of [-2, 0, 2]) for (const z of [-2, 0, 2]) { add('floor', x, z, 0, { m: 'wood' }); add('roof', x, z); }
    add('door', 0, 3, 0); add('window', -2, 3, 0); add('window', 2, 3, 0);
    add('wall', -2, -3, 0); add('window', 0, -3, 0); add('wall', 2, -3, 0);
    add('wall', -3, -2, 1); add('window', -3, 0, 1); add('wall', -3, 2, 1);
    add('wall', 3, -2, 1); add('window', 3, 0, 1); add('wall', 3, 2, 1);
    add('sofa', -1.5, 1.9, 2); add('rug', -1.5, 0.6); add('table', -1.5, 0.6); add('tv', -1.5, -2.55);
    add('bed', 1.9, -1.6); add('lamp', 2.5, 0.6); add('plant', -2.5, 2.5); add('shelf', 2.6, 1.8, 3);
    return P.map((p) => ({ ...p, ...snapIfEdge(p) }));
  }
  const snapIfEdge = (p) => (PARTS[p.t].edge || PARTS[p.t].snap === 2 ? snap(p.t, p.x, p.z, p.r) : {});

  return { PLOT, LEVEL_H, CATS, MATS, PARTS, LIMITS, snap, footprint, dims, inside, validate, house };
});
