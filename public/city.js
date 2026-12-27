// Живой город: улицы, здания из деталей конструктора (в них можно зайти), стройка, которая растёт каждый день,
// жители со своим распорядком (работа, обед, покупки, парк, школа, сон) и возрастом.
// Один файл для браузера (window.City) и сервера (require). Всё вычисляется из времени: у всех один и тот же город
// и жители в одно и то же время делают одно и то же — без сервера и синхронизации.
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const C = factory(node ? require('./parts.js') : root.Parts);
  if (node) module.exports = C; else root.City = C;
})(typeof self !== 'undefined' ? self : this, (Parts) => {
  const DAY = 86400000;
  const STREETS = [-72, -24, 24, 72];               // осевые линии улиц (дорога 8 м, тротуары по 2 м)
  const LANES = STREETS.flatMap((c) => [c - 5, c + 5]); // середины тротуаров: по ним ходят жители
  const EXTENT = 96;                                // ровная земля: город и пригород
  const FOUNDED = Date.UTC(2026, 10, 20);           // день основания: с него считаются стройки
  const BUILD_DAYS = 4;                             // дом строится 4 дня
  const LIFE = 80;                                  // жизнь жителя — 80 «лет»; 1 реальный день = 1 год
  const LOTS = 20;

  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
  const hash = (v) => { let h = 2166136261; for (const ch of String(v)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const pick = (r, a) => a[Math.floor(r() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const P = (x, z) => ({ x, z });

  // местное время: день от начала эпохи и час (с долями)
  const localMs = (now) => now.getTime() - now.getTimezoneOffset() * 60000;
  const localDay = (now) => Math.floor(localMs(now) / DAY);
  const hourOf = (now) => (localMs(now) % DAY) / 3600000;
  // стройка: сколько домов в пригороде уже готово и как идёт текущий
  function building(now) {
    const days = Math.max(0, (localMs(now) - FOUNDED) / DAY);
    const built = Math.min(LOTS, Math.floor(days / BUILD_DAYS));
    if (built >= LOTS) return { built, lot: null, progress: 1 };
    const within = days - built * BUILD_DAYS, work = clamp((hourOf(now) - 8) / 9, 0, 1);
    return { built, lot: built, progress: (Math.floor(within) + work) / BUILD_DAYS };
  }

  // ---------- здания ----------
  // вход: дверь, точка сразу за дверью внутри и точка на тротуаре напротив
  function entrance(b, at) {
    const f = b.front;
    if (f === 's') Object.assign(b, { door: P(at, b.z1), inside: P(at, b.z1 - 1.5), out: P(at, LANES.find((v) => v > b.z1 + 0.5)) });
    if (f === 'n') Object.assign(b, { door: P(at, b.z0), inside: P(at, b.z0 + 1.5), out: P(at, [...LANES].reverse().find((v) => v < b.z0 - 0.5)) });
    if (f === 'e') Object.assign(b, { door: P(b.x1, at), inside: P(b.x1 - 1.5, at), out: P(LANES.find((v) => v > b.x1 + 0.5), at) });
    if (f === 'w') Object.assign(b, { door: P(b.x0, at), inside: P(b.x0 + 1.5, at), out: P([...LANES].reverse().find((v) => v < b.x0 - 0.5), at) });
  }
  // прямоугольник без «дыры» (проём под лестницу)
  function cut(R, H) {
    if (!H) return [R];
    const out = [];
    if (H.z0 > R.z0) out.push({ x0: R.x0, z0: R.z0, x1: R.x1, z1: H.z0 });
    if (H.z1 < R.z1) out.push({ x0: R.x0, z0: H.z1, x1: R.x1, z1: R.z1 });
    if (H.x0 > R.x0) out.push({ x0: R.x0, z0: H.z0, x1: H.x0, z1: H.z1 });
    if (H.x1 < R.x1) out.push({ x0: H.x1, z0: H.z0, x1: R.x1, z1: H.z1 });
    return out;
  }
  const adder = (b) => (t, x, z, r = 0, l = 0, ex = {}) => b.parts.push({ t, x, z, r, l, c: null, m: null, b: b.id, ...ex });
  // мебель и прочее: этаж — в ex.l (по умолчанию первый)
  const placer = (b) => (t, x, z, r = 0, ex = {}) => b.parts.push({ t, x, z, r, l: 0, c: null, m: null, b: b.id, ...ex });
  // коробка здания: пол, перекрытия, крыша, стены с окнами и дверями (стены — по линиям сетки 2 м)
  function shell(b, o) {
    const { levels = 1, wall, wm = 'plaster', floor = null, fm = 'wood', roof = null, rm = 'tile', doors = [], glass = false, hole = null, win = 1 } = o;
    const add = adder(b), { x0, z0, x1, z1 } = b;
    add('floor', (x0 + x1) / 2, (z0 + z1) / 2, 0, 0, { w: x1 - x0, d: z1 - z0, c: floor, m: fm });
    for (let l = 1; l < levels; l++) for (const r of cut({ x0, z0, x1, z1 }, hole)) add('floor', (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 0, l, { w: r.x1 - r.x0, d: r.z1 - r.z0, c: floor, m: fm });
    for (const [side, r] of [['n', 0], ['s', 0], ['w', 1], ['e', 1]]) {
      const horiz = r === 0, a0 = horiz ? x0 : z0, a1 = horiz ? x1 : z1, line = { n: z0, s: z1, w: x0, e: x1 }[side];
      for (let l = 0; l < levels; l++) {
        const segs = [];
        for (let a = a0 + 1; a < a1; a += 2) {
          let t = 'wall', m = wm;
          if (l === 0 && side === b.front && doors.includes(a)) t = 'door';
          else if (l === 0 && side === b.front && glass) m = 'glass';
          else if (win && a > a0 + 1 && a < a1 - 1 && (win === 1 || ((a - a0 - 1) / 2) % 2 === 1)) t = 'window';
          segs.push({ a, t, m });
        }
        // подряд идущие простые стены — одной деталью
        for (let i = 0; i < segs.length;) {
          let j = i;
          if (segs[i].t === 'wall') while (j + 1 < segs.length && segs[j + 1].t === 'wall' && segs[j + 1].m === segs[i].m) j++;
          const mid = (segs[i].a + segs[j].a) / 2, ex = { c: segs[i].m === 'glass' ? '#cfe6ff' : wall, m: segs[i].m };
          if (j > i) ex.w = (j - i + 1) * 2;
          add(segs[i].t, horiz ? mid : line, horiz ? line : mid, r, l, ex);
          i = j + 1;
        }
      }
    }
    add('roof', (x0 + x1) / 2, (z0 + z1) / 2, 0, levels - 1, { w: x1 - x0, d: z1 - z0, c: roof, m: rm });
  }

  // ---------- страна города: имена, цвета домов, кофейня, вера жителей, святыни ----------
  // qibla — направление на Мекку (азимут, градусы): так стоят молящиеся в мечети
  const COUNTRY = {
    uz: { title: 'Узбекистан', flag: '🇺🇿', qibla: 242,
      f: ['Мадина', 'Нигора', 'Дилноза', 'Севара', 'Шахзода', 'Лола', 'Наргиза', 'Феруза', 'Малика', 'Гульнора', 'Зарина', 'Камила', 'Мохира', 'Нодира', 'Юлдуз', 'Барно', 'Ойша', 'Сабина'],
      m: ['Азиз', 'Бобур', 'Жасур', 'Шерзод', 'Санжар', 'Улугбек', 'Фаррух', 'Сардор', 'Акмаль', 'Тимур', 'Рустам', 'Отабек', 'Дилшод', 'Бехзод', 'Жахонгир', 'Ислом', 'Шохрух', 'Абдулла'],
      walls: ['#e7c9a0', '#f1e4d1', '#d6b48a', '#fff7ed', '#e9d5b7'], wms: ['brick', 'plaster', 'brick'], roofs: ['#0e7490', '#155e75', '#0f766e', '#a16207'],
      cafe: 'Чайхана «Навруз»', cafeIcon: '🫖', bank: 'Банк «Ишонч»', faith: { muslim: 0.88, christian: 0.07 }, mosque: 'Мечеть «Нур»', church: 'Свято-Успенский храм', churchStyle: 'onion' },
    kz: { title: 'Казахстан', flag: '🇰🇿', qibla: 250,
      f: ['Айгерим', 'Динара', 'Айжан', 'Асель', 'Мадина', 'Жанар', 'Анна', 'Елена', 'Сауле', 'Камила', 'Алия', 'Дана', 'Мария', 'Гульмира'],
      m: ['Ержан', 'Данияр', 'Нурлан', 'Арман', 'Асхат', 'Тимур', 'Бауыржан', 'Алексей', 'Ерлан', 'Санжар', 'Дмитрий', 'Айдос', 'Руслан', 'Марат'],
      walls: ['#f1e4d1', '#e2e8f0', '#dbeafe', '#fde68a', '#ffffff'], wms: ['plaster', 'brick', 'plaster'], roofs: ['#1e3a8a', '#0e7490', '#334155', '#8b3a2f'],
      cafe: 'Кофейня «Дала»', cafeIcon: '☕', faith: { muslim: 0.65, christian: 0.25 }, mosque: 'Мечеть «Нур-Астана»', church: 'Вознесенский собор', churchStyle: 'onion' },
    ru: { title: 'Россия', flag: '🇷🇺', qibla: 165,
      f: ['Анна', 'Мария', 'Елена', 'Дарья', 'Ксения', 'Полина', 'Виктория', 'Алина', 'София', 'Ольга', 'Наталья', 'Татьяна', 'Юлия', 'Ирина'],
      m: ['Иван', 'Алексей', 'Дмитрий', 'Максим', 'Артём', 'Никита', 'Михаил', 'Кирилл', 'Сергей', 'Андрей', 'Олег', 'Павел', 'Егор', 'Роман'],
      walls: ['#f1e4d1', '#fde68a', '#fecaca', '#e2e8f0', '#d9f99d'], wms: ['brick', 'plaster', 'wood'], roofs: ['#166534', '#8b3a2f', '#334155', '#1e3a8a'],
      cafe: 'Кофейня «Утро»', cafeIcon: '☕', faith: { christian: 0.65, muslim: 0.1 }, mosque: 'Соборная мечеть', church: 'Храм Покрова', churchStyle: 'onion' },
    tr: { title: 'Турция', flag: '🇹🇷', qibla: 160,
      f: ['Элиф', 'Зейнеп', 'Мерве', 'Айше', 'Фатма', 'Эмине', 'Бюшра', 'Седа', 'Гизем', 'Дефне', 'Азра', 'Ясемин'],
      m: ['Мехмет', 'Мустафа', 'Ахмет', 'Эмре', 'Бурак', 'Мурат', 'Али', 'Хасан', 'Омер', 'Кемаль', 'Керем', 'Озан'],
      walls: ['#fff7ed', '#fde68a', '#fecaca', '#ffffff', '#f1e4d1'], wms: ['plaster', 'stone', 'plaster'], roofs: ['#b45309', '#8b3a2f', '#7c2d12'],
      cafe: 'Чайный дом «Лале»', cafeIcon: '🫖', bank: 'Банк «Гювен»', faith: { muslim: 0.92 }, mosque: 'Мечеть «Сулеймание»', church: null },
    west: { title: 'Европа и США', flag: '🇪🇺', qibla: 120,
      f: ['Emma', 'Olivia', 'Sophie', 'Mia', 'Anna', 'Laura', 'Julia', 'Lena', 'Clara', 'Ella', 'Grace', 'Chloé'],
      m: ['Liam', 'Noah', 'Lucas', 'Leon', 'Paul', 'Ben', 'Jack', 'Oscar', 'Felix', 'Hugo', 'Ethan', 'Mateo'],
      walls: ['#ffffff', '#e2e8f0', '#fde68a', '#fecaca', '#dbeafe'], wms: ['brick', 'wood', 'plaster', 'stone'], roofs: ['#334155', '#8b3a2f', '#57534e', '#1e3a8a'],
      cafe: 'Coffee House «Morning»', cafeIcon: '☕', bank: 'City Bank', faith: { christian: 0.55, muslim: 0.05 }, mosque: null, church: 'St. Mary’s Church', churchStyle: 'spire' },
    mix: { title: 'Смешанный', flag: '🌍', qibla: 200,
      f: ['Мадина', 'Нигора', 'Алина', 'София', 'Дилноза', 'Елена', 'Камила', 'Зарина', 'Анна', 'Севара', 'Мария', 'Гульнара', 'Шахзода', 'Виктория', 'Лола', 'Наргиза', 'Ксения', 'Феруза', 'Дарья', 'Малика', 'Айгерим', 'Полина'],
      m: ['Тимур', 'Азиз', 'Артём', 'Бобур', 'Рустам', 'Данияр', 'Иван', 'Жасур', 'Максим', 'Шерзод', 'Алексей', 'Санжар', 'Олег', 'Улугбек', 'Дмитрий', 'Фаррух', 'Сардор', 'Никита', 'Акмаль', 'Михаил', 'Ержан', 'Кирилл'],
      walls: ['#f1e4d1', '#e8d5c4', '#dbeafe', '#fde68a', '#e2e8f0', '#fecaca', '#d9f99d', '#fbcfe8', '#ffffff'], wms: ['plaster', 'brick', 'wood', 'plaster', 'stone'], roofs: ['#8b3a2f', '#334155', '#7c2d12', '#166534', '#1e3a8a', '#57534e'],
      cafe: 'Кофейня «Утро»', cafeIcon: '☕', faith: { muslim: 0.4, christian: 0.4 }, mosque: 'Мечеть «Нур»', church: 'Храм Успения', churchStyle: 'onion' },
  };
  const prof = (c) => COUNTRY[c] || COUNTRY.mix;
  // страна по названию (из поиска города) или по часовому поясу
  function countryOf(name = '', tz = '') {
    const n = String(name).toLowerCase(), t = String(tz);
    if (/узбек|uzbek|o'zbek/.test(n) || /Tashkent|Samarkand/.test(t)) return 'uz';
    if (/казах|kazakh|qazaq|кыргыз|kyrgyz/.test(n) || /Almaty|Aqtobe|Qostanay|Bishkek/.test(t)) return 'kz';
    if (/росси|russia|беларус|belarus|украин|ukrain/.test(n) || /Moscow|Minsk|Kiev|Kyiv|Yekaterinburg|Novosibirsk|Samara|Volgograd|Omsk|Krasnoyarsk|Irkutsk|Vladivostok/.test(t)) return 'ru';
    if (/турц|turk|türk|азербайдж|azerbaijan|таджик|tajik/.test(n) || /Istanbul|Baku|Dushanbe/.test(t)) return /таджик|tajik/.test(n) || /Dushanbe/.test(t) ? 'uz' : 'tr';
    if (/герман|german|франц|franc|итал|ital|испан|spain|британ|kingdom|сша|united states|америк|канад|canad|польш|poland|нидерл|netherl/.test(n) || /^(Europe|America)\//.test(t)) return 'west';
    return 'mix';
  }
  const WALLS = COUNTRY.mix.walls, WMS = COUNTRY.mix.wms, ROOFS = COUNTRY.mix.roofs;
  // жилой дом 8×8 м с мебелью; перед дома (дверь) — сторона front
  function house(id, x0, z0, front, variant, title = 'Жилой дом', pr = COUNTRY.mix) {
    const R = rng(hash(`house${variant}`));
    const b = { id, kind: 'home', title, icon: '🏠', x0, z0, x1: x0 + 8, z1: z0 + 8, front, parts: [] };
    const cx = x0 + 4, cz = z0 + 4, flip = front === 'n';
    const L = (lx, lz) => (flip ? P(cx - lx, cz - lz) : P(cx + lx, cz + lz)); // в своих координатах перед дома — +z
    entrance(b, L(-1, 4).x);
    shell(b, { wall: pick(R, pr.walls), wm: pick(R, pr.wms), roof: pick(R, pr.roofs), floor: pick(R, ['#c8a27a', '#a8794f', '#d6c2a8']), fm: 'wood', doors: [b.door.x], win: 1 });
    const put = (t, lx, lz, r = 0, ex = {}) => { const p = L(lx, lz); b.parts.push({ t, x: p.x, z: p.z, r: flip ? (r + 2) % 4 : r, l: 0, c: null, m: null, b: id, ...ex }); };
    put('sofa', 2.2, 2.6, 2, { c: pick(R, ['#4f6d7a', '#7c3aed', '#b45309', '#0f766e', '#475569']) });
    put('rug', 2.2, 1.4, 0, { c: pick(R, ['#b45360', '#1e40af', '#a16207', '#166534']) });
    put('tv', 2.2, 0.2, 0);
    put('kitchen', -2.8, -3.5, 0); put('fridge', -0.9, -3.5, 0);
    put('table', -2.6, -1.4); put('chair', -2.6, -2.1, 0); put('chair', -2.6, -0.7, 2);
    put('bed', 2.6, -2.7, 0, { c: pick(R, ['#5b7bd5', '#be185d', '#0f766e', '#a16207']) });
    put('lamp', 3.5, -0.9); put('plant', -3.5, 3.4);
    b.spots = { home: [L(-1, 1.8), L(-2.6, -0.2), L(1, 1.4), L(0.6, -2)] };
    return b;
  }

  function market() {
    const b = { id: 'market', kind: 'market', title: 'Мега Маркет', icon: '🛒', x0: -14, z0: -58, x1: 14, z1: -36, front: 's', parts: [] };
    entrance(b, 1);
    shell(b, { wall: '#1f2937', floor: '#e5e7eb', fm: 'tile', roof: '#334155', rm: 'metal', doors: [-3, -1, 1, 3], glass: true, win: 0 });
    const put = placer(b);
    for (const x of [-11, -8, -5]) put('checkout', x, -40.5);
    for (const z of [-46, -50, -54]) for (const x of [-12, -10, -8, -6, -4]) put('store_shelf', x, z, 0, { c: '#f1f5f9' });
    for (const x of [-12, -10, -8, -6, -4, -2]) put('fridge_case', x, -57.4);
    for (const x of [-12, -9.5, -7]) put('produce', x, -43.5);
    for (const z of [-46, -50, -54]) for (const x of [5.5, 8, 10.5]) put('clothes_rack', x, z);
    ['#be123c', '#1d4ed8', '#111827'].forEach((c, i) => put('mannequin', 13, -47 - i * 4, 3, { c }));
    put('sofa', 6.5, -42.5, 0, { c: '#0f766e' }); put('armchair', 9, -42.5, 0, { c: '#b45309' }); put('lamp', 10.2, -43.3);
    put('bed', 12.3, -39.8, 0, { c: '#6366f1' }); put('rug', 7, -40.2, 0, { c: '#a16207' }); put('tv', 7, -38.4, 0); put('plant', 13.3, -43);
    b.spots = { cashier: [P(-10.1, -40.8), P(-7.1, -40.8), P(-4.1, -40.8)], seller: [P(7, -48), P(9.5, -52), P(8, -41)] };
    b.tour = [P(1, -39), P(1, -48), P(-13.4, -48), P(-13.4, -52), P(-2.5, -52), P(-2.5, -56), P(12, -56), P(12, -52), P(3.5, -52), P(3.5, -48), P(12, -48), P(12, -44.6), P(3, -44.6), P(3, -42.3), P(-9.2, -42.3), P(-9.2, -38.5)];
    b.signs = [{ x: 0, y: 3.55, z: -35.85, text: '🛒 МЕГА МАРКЕТ', w: 9, ry: 0 }, { x: -8, y: 2.45, z: -48, text: '🥫 Продукты', ry: 0 }, { x: 8.2, y: 2.45, z: -48, text: '👗 Одежда', ry: 0 },
      { x: 8.5, y: 2.45, z: -41.2, text: '🛋 Для дома', ry: 0 }, { x: -8, y: 2.45, z: -39.2, text: '🧾 Кассы', ry: 0 }];
    return b;
  }
  function cafe(pr = COUNTRY.mix) {
    const b = { id: 'cafe', kind: 'cafe', title: pr.cafe, icon: pr.cafeIcon, x0: 32, z0: -42, x1: 44, z1: -32, front: 's', parts: [] };
    entrance(b, 37);
    shell(b, { wall: '#d6a77a', wm: 'brick', floor: '#b08968', fm: 'wood', roof: '#7c2d12', doors: [37], win: 1 });
    const put = placer(b);
    put('kitchen', 35, -41.4, 0, { c: '#3f2a1d' }); put('kitchen', 39, -41.4, 0, { c: '#3f2a1d' }); put('fridge_case', 42.4, -41.5);
    for (const x of [34.2, 40.5]) for (const z of [-35.5, -38.8]) { put('table', x, z, 0, { c: '#7c4a2a' }); put('chair', x, z - 1, 0); put('chair', x, z + 1, 2); }
    put('plant', 43.3, -33.3); put('plant', 32.7, -33.3); put('lamp', 43.4, -37.2, 0, { c: '#fbbf24' });
    b.spots = { work: [P(35, -40.5), P(39, -40.5)], eat: [P(35.4, -35.5), P(39.3, -35.5), P(35.4, -38.8), P(39.3, -38.8)] };
    b.signs = [{ x: 37, y: 3.45, z: -31.85, text: `${pr.cafeIcon} ${pr.cafe}`, w: 6, ry: 0 }];
    return b;
  }
  function office() {
    const b = { id: 'office', kind: 'office', title: 'Бизнес-центр «Сити»', icon: '🏢', x0: 48, z0: -62, x1: 64, z1: -44, front: 'e', levels: 2, parts: [] };
    entrance(b, -53);
    shell(b, { levels: 2, wall: '#94a3b8', wm: 'stone', floor: '#e5e7eb', fm: 'tile', roof: '#475569', rm: 'metal', doors: [-53], glass: true, win: 1, hole: { x0: 48, z0: -52, x1: 52, z1: -48 } });
    const put = placer(b);
    put('stairs', 50, -50, 0, { c: '#64748b', m: 'metal' });
    const work = [];
    for (const z of [-57, -49]) for (const x of [54, 57.5, 61]) { put('desk', x, z, 0); put('chair', x, z + (z < -53 ? 0.75 : 0.75), 2); work.push(P(x - 0.85, z + 0.85)); }
    put('shelf', 48.3, -58, 1); put('shelf', 48.3, -60, 1); put('plant', 63.3, -61.3); put('plant', 63.3, -44.7);
    put('table', 56, -56, 0, { l: 1 }); for (const x of [55.3, 56.7]) { put('chair', x, -56.8, 0, { l: 1 }); put('chair', x, -55.2, 2, { l: 1 }); }
    put('sofa', 58, -45, 2, { l: 1, c: '#334155' }); put('plant', 62.5, -61, 0, { l: 1 }); put('tv', 56, -61.5, 0, { l: 1 });
    b.spots = { work };
    b.signs = [{ x: 64.15, y: 6.35, z: -53, text: '🏢 Бизнес-центр «Сити»', w: 8, ry: Math.PI / 2 }];
    return b;
  }
  // банк: окна кассиров, зона ожидания, банкомат
  function bank(pr) {
    const b = { id: 'bank', kind: 'bank', title: pr.bank || 'Банк «Доверие»', icon: '🏦', x0: 32, z0: -62, x1: 44, z1: -50, front: 'w', parts: [] };
    entrance(b, -55);
    shell(b, { wall: '#e2e8f0', wm: 'stone', floor: '#f1f5f9', fm: 'tile', roof: '#1e3a8a', rm: 'metal', doors: [-55], win: 1 });
    const put = placer(b);
    for (const z of [-60, -57.6, -52.4]) { put('desk', 41.6, z, 3, { c: '#1e3a8a' }); put('chair', 42.6, z, 3); }
    put('sofa', 35.5, -61.2, 0, { c: '#334155' }); put('armchair', 37.8, -61.2, 0, { c: '#334155' }); put('plant', 32.7, -61.3); put('plant', 43.3, -50.7);
    put('tv', 32.6, -51.4, 1, { c: '#0f172a' }); put('rug', 37, -55, 1, { c: '#1e40af' }); put('shelf', 43.6, -61.4, 3, { c: '#475569' });
    b.spots = { work: [P(43, -60), P(43, -57.6), P(43, -52.4)] };
    b.signs = [{ x: 31.85, y: 3.45, z: -55, text: `🏦 ${pr.bank || 'Банк «Доверие»'}`, w: 6, ry: -Math.PI / 2 }];
    return b;
  }
  function showroom() {
    const b = { id: 'cars', kind: 'cars', title: 'Автосалон «Драйв»', icon: '🚗', x0: -64, z0: -46, x1: -44, z1: -32, front: 's', parts: [] };
    entrance(b, -55);
    shell(b, { wall: '#e5e7eb', floor: '#f1f5f9', fm: 'tile', roof: '#1e293b', rm: 'metal', doors: [-55], glass: true, win: 1 });
    const put = placer(b);
    put('sedan', -60.5, -36.5, 1); put('sports', -49.5, -36.5, 1); put('suv', -60.5, -42, 1); put('taxi', -49.5, -42, 1);
    put('desk', -55, -44.6, 0); put('chair', -55, -43.8, 2); put('plant', -63.2, -45.2); put('plant', -44.8, -45.2);
    b.spots = { work: [P(-55, -43.2), P(-52.5, -39.6)] };
    b.tour = [P(-55, -34), P(-55, -39.3), P(-62.8, -39.3), P(-46, -39.3), P(-55, -39.3)];
    b.signs = [{ x: -55, y: 3.45, z: -31.85, text: '🚗 Автосалон «Драйв»', w: 7, ry: 0 }];
    return b;
  }
  function boutique() {
    const b = { id: 'boutique', kind: 'boutique', title: 'Бутик «Мода»', icon: '👗', x0: -10, z0: 32, x1: 10, z1: 44, front: 'n', parts: [] };
    entrance(b, 1);
    shell(b, { wall: '#18181b', floor: '#f5f5f4', fm: 'stone', roof: '#111827', rm: 'metal', doors: [-1, 1], glass: true, win: 0 });
    const put = placer(b);
    for (const x of [-6.5, 6.5]) for (const z of [36.5, 40]) put('clothes_rack', x, z, 0, { c: '#d4af37' });
    [[-8.6, '#be185d'], [-3.2, '#111827'], [3.4, '#f8fafc'], [8.6, '#1d4ed8']].forEach(([x, c]) => put('mannequin', x, 33.6, 2, { c }));
    put('kitchen', -5, 43.4, 2, { c: '#be185d' }); put('sofa', 5, 43.3, 2, { c: '#f9a8d4' }); put('rug', 1, 38.5, 0, { c: '#fbcfe8' });
    put('plant', 9.3, 43.3); put('plant', -9.3, 43.3); put('lamp', -1.5, 43.4, 0, { c: '#f9a8d4' });
    b.spots = { work: [P(-5, 42.6), P(4, 38.2)] };
    b.tour = [P(1, 34), P(1, 38.2), P(-8.8, 38.2), P(-8.8, 41.8), P(8.8, 41.8), P(8.8, 38.2), P(1, 38.2)];
    b.signs = [{ x: 0, y: 3.45, z: 31.85, text: '👗 Бутик «Мода»', w: 6, ry: Math.PI }];
    return b;
  }
  // центральный парк: фонтан (рисует мир), дорожки, скамейки, деревья, клумбы, фонари
  function park() {
    const b = { id: 'park', kind: 'park', title: 'Центральный парк', icon: '🌳', x0: -18, z0: -18, x1: 18, z1: 18, parts: [], open: true };
    const put = placer(b), rest = [];
    for (const [x, z, r] of [[-2.4, -10, 1], [2.4, -10, 3], [-2.4, 10, 1], [2.4, 10, 3], [-10, -2.4, 0], [10, -2.4, 0], [-10, 2.4, 2], [10, 2.4, 2]]) {
      put('bench', x, z, r, { c: '#7c4a2a' });
      rest.push(r % 2 ? P(x + (x < 0 ? 0.8 : -0.8), z) : P(x, z + (z < 0 ? 0.8 : -0.8)));
    }
    const trees = ['tree_oak', 'tree_autumn', 'tree_pine', 'tree_oak'];
    [[-8, -8], [8, -8], [-8, 8], [8, 8], [-14, -6], [14, -6], [-14, 6], [14, 6], [-6, -14], [6, -14], [-6, 14], [6, 14], [-14, -14], [14, -14], [-14, 14], [14, 14]].forEach(([x, z], i) => put(trees[i % 4], x, z));
    for (const [x, z] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) put('flowerbed', x, z, 0, { c: '#a8a29e' });
    for (const [x, z] of [[2.2, 6.5], [-2.2, -6.5], [6.5, -2.2], [-6.5, 2.2], [-16.5, -16.5], [16.5, -16.5], [-16.5, 16.5], [16.5, 16.5]]) put('lamp_post', x, z, 0, { c: '#fde68a' });
    b.gates = [[0, 18], [0, -18], [18, 0], [-18, 0]].map(([x, z]) => ({ door: P(x, z), inside: P(x * 0.83, z * 0.83), out: P(x ? Math.sign(x) * 19 : 0, z ? Math.sign(z) * 19 : 0), front: z > 0 ? 's' : z < 0 ? 'n' : x > 0 ? 'e' : 'w' }));
    const ring = (r) => Array.from({ length: 8 }, (_, i) => P(+(Math.sin((i * Math.PI) / 4) * r).toFixed(2), +(Math.cos((i * Math.PI) / 4) * r).toFixed(2)));
    b.spots = { rest, work: [P(-11, -12.2), P(11, -12.2), P(11, 12.2), P(-11, 12.2)] };
    b.tour = [P(0, 14), P(0, 5.5), P(3.9, 3.9), P(5.5, 0), P(3.9, -3.9), P(0, -5.5), P(0, -14), P(0, -5.5), P(-3.9, -3.9), P(-5.5, 0), P(-14, 0), P(-5.5, 0), P(-3.9, 3.9), P(0, 5.5)];
    b.play = ring(7.2);
    b.signs = [{ x: -9, y: 2.4, z: 18.4, text: '🌳 Центральный парк', w: 5, ry: 0, post: true }];
    return b;
  }
  // стройка: дом на участке пригорода растёт по ходу рабочего дня; вокруг — ограждение с воротами
  function site(lotIdx, progress, pr = COUNTRY.mix) {
    const lot = LOT(lotIdx), h = house('site', lot.x0, lot.z0, lot.front, 100 + lotIdx, 'Стройка', pr);
    const rank = (t) => (t === 'floor' ? 0 : t === 'roof' ? 2 : ['wall', 'window', 'door'].includes(t) ? 1 : 3);
    const parts = h.parts.map((p, i) => ({ ...p, i })).sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i).map(({ i, ...p }, k) => ({ ...p, seq: k }));
    const shown = Math.floor(parts.length * clamp(progress, 0, 1));
    const b = { id: 'site', kind: 'site', title: 'Стройка', icon: '🏗', x0: lot.x0 - 2, z0: lot.z0 - 2, x1: lot.x0 + 10, z1: lot.z0 + 10, front: lot.front, parts: [], open: true, lot: lotIdx, total: parts.length, shown };
    b.parts = parts.map((p) => ({ ...p, b: 'site', site: true, hidden: p.seq >= shown }));
    const gate = h.door.x, add = adder(b);
    for (const [line, horiz] of [[b.z0, true], [b.z1, true], [b.x0, false], [b.x1, false]]) {
      for (let a = (horiz ? b.x0 : b.z0) + 1; a < (horiz ? b.x1 : b.z1); a += 2) {
        const front = horiz && line === (lot.front === 'n' ? b.z0 : b.z1);
        if (front && Math.abs(a - gate) < 1.5) continue;
        add('railing', horiz ? a : line, horiz ? line : a, horiz ? 0 : 1, 0, { c: '#f59e0b' });
      }
    }
    add('crate', b.x1 - 1, b.z0 + 1); add('barrels', b.x0 + 1, b.z1 - 1); add('crate', b.x0 + 1.2, b.z0 + 1.1); add('lamp_post', b.x1 - 1, b.z1 - 1, 0, 0, { c: '#fde68a' });
    entrance(b, gate);
    b.inside = lot.front === 'n' ? P(gate, b.z0 + 1) : P(gate, b.z1 - 1);
    b.spots = { work: [P(lot.x0 - 1, lot.z0 + 1.5), P(lot.x0 + 9, lot.z0 + 1.5), P(lot.x0 + 9, lot.z0 + 6.5), P(lot.x0 - 1, lot.z0 + 6.5)] };
    b.tour = [b.inside, ...b.spots.work];
    b.signs = [{ x: gate + 3, y: 1.8, z: lot.front === 'n' ? b.z0 - 0.1 : b.z1 + 0.1, text: `🏗 Строим дом №${lotIdx + 1}`, w: 4, ry: lot.front === 'n' ? Math.PI : 0, post: true }];
    return b;
  }
  // мечеть: зал с коврами и михрабом, бирюзовый купол, минарет, двор с бассейном
  function mosque(pr) {
    const b = { id: 'mosque', kind: 'mosque', title: pr.mosque, icon: '🕌', x0: 40, z0: 40, x1: 56, z1: 54, front: 'n', parts: [] };
    entrance(b, 47);
    shell(b, { wall: '#e7c9a0', wm: 'brick', floor: '#f5f0e6', fm: 'stone', roof: '#d6b48a', rm: 'stone', doors: [47, 49], win: 2 });
    const put = placer(b);
    put('dome', 48, 47, 0, { w: 9, d: 9, c: '#0e9fb3', m: 'tile' });
    put('minaret', 59.5, 37.5, 0, { c: '#d6a46a', m: 'brick' });
    let k = 0;
    for (const z of [45.5, 47.4, 49.3, 51.2]) for (const x of [41.6, 43.7, 45.8, 50.2, 52.3, 54.4]) put('rug', x, z, 0, { c: ['#7f1d1d', '#14532d', '#1e3a8a'][k++ % 3] });
    put('shelf', 48, 53.6, 2, { c: '#7c4a2a' }); put('lamp', 43, 53.4, 0, { c: '#fde68a' }); put('lamp', 53, 53.4, 0, { c: '#fde68a' });
    put('plant', 40.8, 40.8); put('plant', 55.2, 40.8);
    // двор
    put('pool', 53, 34.5, 0, { c: '#e7c9a0' });
    for (const [x, z] of [[41, 34], [62, 46], [62, 52], [34, 46]]) put('tree_oak', x, z);
    put('flowerbed', 42, 37.5, 0, { c: '#d6b48a' }); put('flowerbed', 53, 37.8, 0, { c: '#d6b48a' }); put('bench', 34.5, 36, 1, { c: '#7c4a2a' });
    const yaw = Math.atan2(Math.sin((pr.qibla * Math.PI) / 180), -Math.cos((pr.qibla * Math.PI) / 180));
    const pray = [];
    for (const z of [46, 47.9, 49.8, 51.7]) for (const x of [42, 43.3, 44.6, 51.3, 52.6, 53.9]) pray.push({ ...P(x, z), yaw });
    b.spots = { pray };
    b.signs = [{ x: 48, y: 3.45, z: 39.85, text: `🕌 ${pr.mosque}`, w: 6, ry: Math.PI }];
    return b;
  }
  // храм: скамьи, алтарь со свечами, колокольня (луковица с крестом или шпиль)
  function church(pr) {
    const b = { id: 'church', kind: 'church', title: pr.church, icon: '⛪', x0: -64, z0: 34, x1: -56, z1: 48, front: 'n', parts: [] };
    entrance(b, -59);
    shell(b, { wall: '#f8fafc', wm: 'plaster', floor: '#e7e5e4', fm: 'stone', roof: pr.churchStyle === 'spire' ? '#334155' : '#1e3a8a', rm: 'metal', doors: [-59], win: 1 });
    const put = placer(b);
    put('bell_tower', -60, 46.4, 0, { c: '#f8fafc', m: pr.churchStyle === 'spire' ? 'stone' : 'metal' });
    for (const z of [37.5, 39.3, 41.1]) { put('bench', -61.6, z, 0, { c: '#7c4a2a' }); put('bench', -57.1, z, 0, { c: '#7c4a2a' }); }
    put('table', -59, 43.7, 0, { c: '#f8fafc' }); put('lamp', -61.8, 43.6, 0, { c: '#fbbf24' }); put('lamp', -56.6, 43.6, 0, { c: '#fbbf24' });
    put('rug', -59, 41.5, 1, { c: '#991b1b' });
    const pray = [];
    for (const z of [38.2, 40, 41.8]) for (const x of [-62.2, -61.2, -57.6, -56.7]) pray.push({ ...P(x, z), yaw: 0 });
    b.spots = { pray };
    b.signs = [{ x: -60, y: 3.45, z: 33.85, text: `⛪ ${pr.church}`, w: 5.5, ry: Math.PI }];
    return b;
  }

  // участки пригорода: ряд к югу и ряд к северу от внешней улицы, от центра к краям
  const LOT_X = [-4, 10, -18, 24, -32, 38, -46, 52, -60, 66].map((c) => c - 4);
  function LOT(k) { const x0 = LOT_X[Math.floor(k / 2)]; return k % 2 === 0 ? { x0, z0: 80, front: 'n' } : { x0, z0: -88, front: 's' }; }
  const lotHouse = (k, pr) => { const l = LOT(k); return house('lot' + k, l.x0, l.z0, l.front, 100 + k, `Новый дом №${k + 1}`, pr); };

  // школа и дома без входа (кварталы для плотности; модели Kenney)
  const SCHOOL = { id: 'school', kind: 'school', title: 'Школа №1', icon: '🏫', shell: true, door: P(-48, 39.6), inside: P(-48, 39.6), out: P(-48, 29), spots: {} };
  const SHELLS = [
    { model: 'building_c', x: -48, z: 46, h: 10, ry: Math.PI },
    ...[['building_e', -58, -6], ['building_f', -40, -6], ['building_a', 40, -6], ['building_b', 58, -6], ['building_g', -36, -40], ['building_h', -52, -58], ['building_d', -38, -58],
      ['building_d', -9, 56], ['building_e', 9, 56], ['building_f', -60, 60], ['building_b', -36, 60], ['building_g', 40, 42], ['building_h', 56, 42], ['building_c', 40, 58], ['building_e', 56, 58]]
      .map(([model, x, z], i) => ({ model, x, z, h: 9 + (i % 4) * 2, ry: z > 0 ? Math.PI : 0 })),
  ];
  const SKYSCRAPERS = [[-104, -50], [-104, 0], [-104, 50], [104, -50], [104, 0], [104, 46], [-50, -112], [30, -114], [-24, 114], [60, 112]]
    .map(([x, z], i) => ({ model: ['skyscraper_a', 'skyscraper_b', 'skyscraper_c'][i % 3], x, z, h: 26 + (i % 4) * 7 }));
  // фонари вдоль улиц (по краю тротуара у кварталов)
  function lamps() {
    const out = [];
    for (const c of STREETS) for (const side of [-5.8, 5.8]) for (let a = -76; a <= 76; a += 16) {
      if (STREETS.some((s) => Math.abs(a - s) < 7)) continue;
      out.push({ t: 'lamp_post', x: a, z: c + side, r: 0, l: 0, c: '#fde68a', m: null }, { t: 'lamp_post', x: c + side, z: a, r: 0, l: 0, c: '#fde68a', m: null });
    }
    return out;
  }

  // город на сегодня (с учётом построенных домов) — пересчитывается только когда стройка продвинулась
  const cityCache = new Map();
  function cityAt(now = new Date(), country = 'mix') {
    if (!COUNTRY[country]) country = 'mix';
    const pr = COUNTRY[country], st = building(now), key = `${country}:${st.built}:${Math.floor(st.progress * 100)}`;
    if (cityCache.get(country)?.key === key) return cityCache.get(country);
    const homes = [['home0', -64], ['home1', -52], ['home2', -40], ['home3', 32], ['home4', 44], ['home5', 56]].map(([id, x], i) => house(id, x, 8, 's', i + 1, 'Жилой дом', pr));
    for (let k = 0; k < st.built; k++) homes.push(lotHouse(k, pr));
    const holy = [pr.mosque && mosque(pr), pr.church && church(pr)].filter(Boolean);
    const list = [market(), cafe(pr), office(), bank(pr), showroom(), boutique(), ...holy, ...homes];
    const pk = park(), sitePlace = st.lot != null ? site(st.lot, st.progress, pr) : null;
    const places = Object.fromEntries([...list, pk, SCHOOL, ...(sitePlace ? [sitePlace] : [])].map((b) => [b.id, b]));
    const parts = [...list.flatMap((b) => b.parts), ...pk.parts, ...(sitePlace?.parts || []), ...lamps()];
    const signs = [...list, pk, sitePlace].filter(Boolean).flatMap((b) => b.signs || []).concat([{ x: -48, y: 4.2, z: 39.3, text: '🏫 Школа №1', w: 5, ry: Math.PI }]);
    // на месте мечети — дома без входа, если мечети в этой стране нет
    const shells = SHELLS.filter((s2) => !(pr.mosque && s2.x >= 38 && s2.z >= 40));
    const city = { key, country, profile: { title: pr.title, flag: pr.flag, qibla: pr.qibla }, buildings: list, park: pk, site: sitePlace, places, parts, signs, shells, skyscrapers: SKYSCRAPERS,
      homes: homes.map((h) => ({ id: h.id, title: h.title })), holy: holy.map((h) => ({ id: h.id, kind: h.kind, title: h.title, x: (h.x0 + h.x1) / 2, z: (h.z0 + h.z1) / 2 })), built: st.built, progress: st.progress };
    cityCache.set(country, city);
    return city;
  }

  // ---------- маршруты: по тротуарам и переходам ----------
  // граф: перекрёстки линий тротуаров + начало и конец пути на своих линиях
  const routeCache = new Map();
  function laneRoute(A, B) {
    const key = `${A.x},${A.z}|${B.x},${B.z}`;
    if (routeCache.has(key)) return routeCache.get(key);
    const pts = [A, B];
    for (const x of LANES) for (const z of LANES) pts.push(P(x, z));
    const edges = pts.map(() => []);
    const link = (onLine, coord) => {
      for (const v of LANES) {
        const ids = pts.map((p, i) => i).filter((i) => onLine(pts[i], v)).sort((i, j) => coord(pts[i]) - coord(pts[j]));
        for (let k = 1; k < ids.length; k++) { const a = ids[k - 1], b = ids[k], d = Math.abs(coord(pts[a]) - coord(pts[b])); edges[a].push([b, d]); edges[b].push([a, d]); }
      }
    };
    link((p, v) => p.x === v, (p) => p.z);
    link((p, v) => p.z === v, (p) => p.x);
    const D = pts.map(() => Infinity), prev = pts.map(() => -1), done = pts.map(() => false);
    D[0] = 0;
    for (;;) {
      let u = -1; for (let i = 0; i < pts.length; i++) if (!done[i] && D[i] < Infinity && (u < 0 || D[i] < D[u])) u = i;
      if (u < 0 || u === 1) break;
      done[u] = true;
      for (const [v, d] of edges[u]) if (D[u] + d < D[v]) { D[v] = D[u] + d; prev[v] = u; }
    }
    const path = [];
    if (prev[1] < 0 && !(A.x === B.x && A.z === B.z)) { path.push(A, B); } // запасной вариант: напрямую
    else { for (let i = 1; i >= 0; i = prev[i]) { path.unshift(pts[i]); if (i === 0) break; } }
    if (routeCache.size > 3000) routeCache.clear();
    routeCache.set(key, path);
    return path;
  }
  // выход из здания: от места внутри к тротуару (через «коридор» напротив двери)
  function gateFor(pl, pt) {
    if (pl.gates) return pl.gates.reduce((a, g) => (dist(g.door, pt) < dist(a.door, pt) ? g : a));
    return pl;
  }
  function legOut(pl, pt) {
    if (pl.shell) return [pl.door, pl.out];
    const g = gateFor(pl, pt), f = g.front, ins = g.inside;
    const mid = f === 's' || f === 'n' ? P(ins.x, pt.z) : P(pt.x, ins.z);
    return [pt, mid, ins, g.door, g.out];
  }
  function route(A, ptA, B, ptB) {
    if (A === B) {
      if (A.shell) return [ptA, ptB];
      if (A.gates) return [ptA, ptB];
      const f = A.front, ins = A.inside, m1 = f === 's' || f === 'n' ? P(ins.x, ptA.z) : P(ptA.x, ins.z), m2 = f === 's' || f === 'n' ? P(ins.x, ptB.z) : P(ptB.x, ins.z);
      return [ptA, m1, m2, ptB];
    }
    const a = legOut(A, ptA), b = legOut(B, ptB).reverse();
    return dedupe([...a, ...laneRoute(a[a.length - 1], b[0]), ...b]);
  }
  const dedupe = (pts) => pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 0.01);
  const polyLen = (pts) => pts.reduce((s, p, i) => (i ? s + dist(p, pts[i - 1]) : 0), 0);
  function along(pts, s) { // точка и направление на расстоянии s от начала ломаной
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = dist(a, b);
      if (s <= d || i === pts.length - 1) { const k = d ? clamp(s / d, 0, 1) : 1; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(b.x - a.x, b.z - a.z) }; }
      s -= d;
    }
    const p = pts[pts.length - 1]; return { x: p.x, z: p.z, yaw: 0 };
  }

  // ---------- жители ----------
  const ADULT = { f: ['w_casual', 'w_formal', 'w_suit', 'w_punk', 'w_adventurer', 'w_worker'], m: ['m_casual', 'm_hoodie', 'm_beach', 'm_adventurer', 'm_farmer', 'worker'] }; // без «rogue»: у него игрушечные пропорции (большая голова), в городе он выделялся
  // свой житель может носить любой взрослый образ
  const ANY = { f: ['w_casual', 'w_formal', 'w_suit', 'w_punk', 'w_adventurer', 'w_medieval', 'w_worker', 'w_scifi', 'w_soldier', 'w_witch'], m: ['m_casual', 'm_hoodie', 'm_beach', 'm_adventurer', 'm_farmer', 'worker', 'rogue'] };
  // дети — обычные фигуры с детским ростом (без большеголовых «мини»-персонажей), в повседневной одежде
  const KIDS = { f: ['w_casual', 'w_adventurer', 'w_punk'], m: ['m_casual', 'm_hoodie', 'm_beach'] };
  const SKINS = ['#f5d0b5', '#e8b796', '#c98f6b', '#a86b4a', '#7a4a30'];
  const HAIRS = ['#111111', '#3b2416', '#7a4a1e', '#c08a3e', '#2b1a10', '#5a3a22'];
  const TOPS = ['#2563eb', '#dc2626', '#16a34a', '#f59e0b', '#7c3aed', '#0891b2', '#db2777', '#f8fafc', '#111827', '#65a30d'];
  const JOBS = {
    cashier: { title: 'Кассир', at: 'market', spot: 'cashier', look: { f: 'w_casual', m: 'm_hoodie' }, top: '#16a34a' },
    seller: { title: 'Продавец', at: 'market', spot: 'seller', look: { f: 'w_casual', m: 'm_hoodie' }, top: '#2563eb' },
    barista: { title: 'Бариста', at: 'cafe', spot: 'work', look: { f: 'w_casual', m: 'm_casual' }, top: '#78350f' },
    office: { title: 'Менеджер в офисе', at: 'office', spot: 'work', look: { f: 'w_suit', m: 'm_casual' } },
    dealer: { title: 'Консультант автосалона', at: 'cars', spot: 'work', look: { f: 'w_suit', m: 'm_casual' } },
    stylist: { title: 'Стилист в бутике', at: 'boutique', spot: 'work', look: { f: 'w_formal', m: 'm_casual' }, top: '#be185d' },
    builder: { title: 'Строитель', at: 'site', spot: 'work', look: { f: 'w_worker', m: 'worker' }, top: '#f97316', tour: true },
    gardener: { title: 'Садовник', at: 'park', spot: 'work', look: { f: 'w_adventurer', m: 'm_farmer' }, tour: true },
    teacher: { title: 'Учитель', at: 'school', spot: null, look: { f: 'w_formal', m: 'm_casual' } },
    banker: { title: 'Банкир', at: 'bank', spot: 'work', look: { f: 'w_suit', m: 'm_casual' } },
  };
  const JOB_SLOTS = ['cashier', 'cashier', 'cashier', 'seller', 'seller', 'barista', 'barista', 'office', 'office', 'office', 'office', 'office', 'office', 'dealer', 'dealer',
    'stylist', 'stylist', 'builder', 'builder', 'builder', 'builder', 'gardener', 'teacher', 'teacher', 'banker', 'banker', null, null, null, null];
  const BASE = JOB_SLOTS.length;
  const ACTS = { pray: 'на молитве', sleep: 'спит', home: 'дома', work: 'на работе', eat: 'обедает в кофейне', shop: 'за покупками', rest: 'отдыхает в парке', stroll: 'гуляет в парке', play: 'играет в парке', school: 'в школе', build: 'строит дом', garden: 'ухаживает за парком' };

  function stageOf(age) { return age < 7 ? 'baby' : age < 18 ? 'kid' : age < 65 ? 'adult' : 'senior'; }
  // облик и роль по возрасту: дети — мини-персонажи, на работе — рабочая одежда, пожилые — седые
  function resolve(r, city) {
    const stage = stageOf(r.age);
    let job = stage === 'adult' ? r.job || null : null;
    if (job === 'builder' && !city.site) job = 'gardener';
    const J = job && JOBS[job];
    const calm = { f: ['w_casual', 'w_formal', 'w_suit', 'w_adventurer'], m: ['m_casual', 'm_hoodie', 'm_farmer', 'm_adventurer'] }[r.gender];
    const body = stage === 'kid' || stage === 'baby' ? r.kid : r.user ? r.look : J ? J.look[r.gender] : stage === 'senior' && !calm.includes(r.look) ? calm[r.slot % calm.length] : r.look;
    const cfg = { skin: r.skin, hairColor: stage === 'senior' ? '#d4d4d4' : r.hair, top: !r.user && J?.top ? J.top : r.top, height: r.height, build: r.build };
    const role = stage === 'baby' ? 'малыш' : stage === 'kid' ? (r.gender === 'f' ? 'школьница' : 'школьник') : stage === 'senior' ? (r.gender === 'f' ? 'пенсионерка' : 'пенсионер') : J ? J.title : 'фрилансер';
    const scale = stage === 'kid' ? 0.66 + (r.age - 7) * 0.027 : stage === 'baby' ? 0.45 + r.age * 0.03 : 1;
    return { ...r, country: city.country, stage, job, body, cfg, role, scale, speed: stage === 'senior' ? 0.85 : stage === 'kid' ? 1.5 : 1.3 };
  }
  function person(slot, gen, pr = COUNTRY.mix) {
    const R = rng(hash(`p${slot}.${gen}`)), gender = R() < 0.5 ? 'f' : 'm', f = rng(hash(`faith${slot}.${gen}`))();
    const faith = f < (pr.faith.muslim || 0) ? 'muslim' : f < (pr.faith.muslim || 0) + (pr.faith.christian || 0) ? 'christian' : null;
    return { gender, faith, name: pick(R, pr[gender]), skin: pick(R, SKINS), hair: pick(R, HAIRS), top: pick(R, TOPS), look: pick(R, ADULT[gender]), kid: pick(R, KIDS[gender]),
      height: gender === 'f' ? 156 + Math.floor(R() * 18) : 166 + Math.floor(R() * 20), build: pick(R, ['slim', 'normal', 'normal', 'athletic', 'heavy']) };
  }
  // все жители на этот момент: 30 горожан + по 3 в каждом новом доме + созданные игроками (extra)
  function residents(now = new Date(), extra = [], country = 'mix') {
    const city = cityAt(now, country), pr = prof(city.country), day = localDay(now), out = [];
    for (let s = 0; s < BASE + 3 * city.built; s++) {
      const home = s < BASE ? 'home' + (s % 6) : 'lot' + Math.floor((s - BASE) / 3);
      const job = s < BASE ? JOB_SLOTS[s] : [null, 'office', 'builder'][(s - BASE) % 3];
      const off = (hash(`age${s}`) % LIFE) + (s >= BASE ? 20 : 0);
      const life = day + off, gen = Math.floor(life / LIFE);
      out.push(resolve({ id: `n${s}.${gen}`, slot: s, gen, age: life % LIFE, home, job, ...person(s, gen, pr) }, city));
    }
    for (const u of extra) {
      const age = u.age != null ? Math.round(u.age) : 18 + Math.max(0, Math.floor((now - new Date(u.born)) / DAY)); // «Персонаж = я» — возраст из профиля
      const n = Number(u.id) || hash(u.id) % 100000; // свои жители — число, персонажи «Персонаж = я» — 'life-ник'
      out.push(resolve({ id: Number(u.id) ? 'u' + u.id : String(u.id), slot: 1000 + n, gen: 0, age: Math.min(age, LIFE + 20), home: city.places[u.home] ? u.home : 'home' + (n % 6), job: JOBS[u.job] ? u.job : null,
        name: u.name, gender: u.gender, faith: u.faith || null, skin: u.cfg?.skin, hair: u.cfg?.hairColor, top: u.cfg?.top, look: u.body, kid: KIDS[u.gender][0], height: u.cfg?.height || 172, build: u.cfg?.build || 'normal', user: true, owner: u.owner, hours: u.hours || null, life: !!u.life, car: u.car || null, activity: u.activity || null }, city));
    }
    return out;
  }

  // ---------- распорядок дня ----------
  function plan(r, day, wd) {
    const R = rng(hash(`${r.id}|${day}`)), S = [];
    const at = (place, act, end) => S.push({ place, act, end: Math.min(23.95, end) });
    const weekend = wd === 0 || wd === 6;
    if (r.stage === 'baby') { at(r.home, 'sleep', 24); return S; }
    // вера: пятничный намаз в мечети, воскресная служба в храме; пожилые ходят и в будни
    const grown = r.stage === 'adult' || r.stage === 'senior';
    const toMosque = grown && r.faith === 'muslim' && (wd === 5 ? R() < 0.75 : r.stage === 'senior' && R() < 0.35);
    const toChurch = grown && r.faith === 'christian' && (wd === 0 ? R() < 0.6 : r.stage === 'senior' && R() < 0.2);
    const wake = (r.stage === 'senior' ? 6.6 : r.stage === 'kid' ? 7 : 6.3) + R() * 1.1 + (weekend ? 1.3 : 0);
    const sleep = (r.stage === 'kid' ? 21.2 : 22.3) + R() * 1.2;
    at(r.home, 'sleep', wake);
    if (r.stage === 'kid') {
      if (!weekend) { at(r.home, 'home', 7.6 + R() * 0.3); at('school', 'school', 14 + R() * 0.5); at(r.home, 'home', 15 + R() * 0.5); at('park', 'play', 17.4 + R() * 0.8); }
      else { at(r.home, 'home', 10.5 + R()); at('park', 'play', 13 + R()); at(r.home, 'home', 16); at('park', 'play', 18.3); }
    } else if (r.stage === 'senior') {
      if (toChurch) { at(r.home, 'home', 8.7 + R() * 0.3); at('church', 'pray', 10.6 + R() * 0.3); }
      else at(r.home, 'home', 9 + R() * 0.5);
      at('park', R() < 0.5 ? 'rest' : 'stroll', 11.3 + R() * 0.4); at('market', 'shop', 12.2);
      if (toMosque) at('mosque', 'pray', 13.4 + R() * 0.3);
      at(r.home, 'home', 16 + R()); at('park', 'rest', 18.2 + R() * 0.5);
    } else if (r.job && (r.hours ? r.hours.days.includes(wd) : !weekend)) {
      const J = JOBS[r.job], end = r.hours ? r.hours.end : 17 + R() * 1.4, act = r.job === 'builder' ? 'build' : r.job === 'gardener' ? 'garden' : r.job === 'teacher' ? 'school' : 'work';
      at(r.home, 'home', r.hours ? Math.max(wake + 0.2, r.hours.start - 0.4) : wake + 0.55 + R() * 0.3);
      if (toMosque && J.at !== 'mosque') { at(J.at, act, 12.45); at('mosque', 'pray', 13.4 + R() * 0.2); }
      else if (R() < 0.45 && J.at !== 'cafe') { at(J.at, act, 12.3 + R() * 0.4); at('cafe', 'eat', 13.15 + R() * 0.3); }
      at(J.at, act, end);
      if (R() < 0.5) at('market', 'shop', end + 0.7);
      if (R() < 0.55) at('park', R() < 0.5 ? 'rest' : 'stroll', end + 1.7 + R());
    } else {
      if (toChurch) { at(r.home, 'home', 8.7 + R() * 0.3); at('church', 'pray', 10.6 + R() * 0.3); }
      else at(r.home, 'home', 9 + R() * 1.5);
      if (R() < 0.6) at('cafe', 'eat', 11.9 + R() * 0.5);
      if (toMosque) at('mosque', 'pray', 13.3 + R() * 0.2);
      at('market', 'shop', 13 + R() * 0.6);
      if (R() < 0.4) at('boutique', 'shop', 14.2 + R() * 0.3);
      at(r.home, 'home', 15.8 + R());
      at('park', R() < 0.5 ? 'rest' : 'stroll', 18.6 + R() * 1.2);
    }
    at(r.home, 'home', sleep); at(r.home, 'sleep', 24);
    return S;
  }
  // прогулочные «маршруты» внутри места: скорость, сколько секунд идти и сколько стоять
  const TOURS = { shop: { v: 0.7, walk: 8, pause: 6 }, stroll: { v: 1, walk: 30, pause: 5 }, play: { v: 2.4, walk: 1, pause: 0, run: true }, build: { v: 1, walk: 6, pause: 22 }, garden: { v: 0.8, walk: 10, pause: 25 } };
  const HIDDEN = { sleep: 1, school: 1 };
  function spotFor(r, pl, act) {
    const h = hash(r.id);
    if (act === 'shop' || act === 'stroll' || act === 'build' || act === 'garden') {
      const t = act === 'build' || act === 'garden' ? [pl.inside || pl.spots.work[0], ...pl.spots.work] : pl.tour;
      return { tour: t };
    }
    if (act === 'play') return { tour: pl.play };
    if (pl.shell) return { pt: pl.door };
    const list = act === 'work' ? pl.spots[JOBS[r.job]?.spot] || pl.spots.work : act === 'eat' ? pl.spots.eat : act === 'rest' ? pl.spots.rest : act === 'pray' ? pl.spots.pray : pl.spots.home;
    const pt = (list || [pl.inside])[(r.slot + h) % (list || [1]).length] || pl.inside;
    if (act === 'work' || act === 'pray') return { pt }; // на молитве — ровно на своём месте, лицом куда нужно
    // чуть в стороне, чтобы двое на одном месте не стояли друг в друге
    return { pt: P(+(pt.x + ((h % 7) - 3) * 0.14).toFixed(2), +(pt.z + (((h >> 3) % 7) - 3) * 0.14).toFixed(2)) };
  }
  // день жителя по часам: пребывания и переходы между ними
  const tlCache = new Map();
  function timeline(r, now, city) {
    const day = localDay(now), key = `${r.id}|${day}|${city.key}|${r.home}|${r.job}`;
    if (tlCache.has(key)) return tlCache.get(key);
    const wd = new Date(day * DAY).getUTCDay(), stays = plan(r, day, wd), segs = [];
    let t = 0, curPl = city.places[r.home] || city.places.home0, curPt = spotFor(r, curPl, 'home').pt;
    for (const st of stays) {
      const pl = city.places[st.place] || city.places[r.home] || city.places.home0;
      const sp = spotFor(r, pl, st.act), target = sp.tour ? sp.tour[0] : sp.pt;
      if (pl !== curPl || dist(target, curPt) > 0.05) {
        const pts = route(curPl, curPt, pl, target), len = polyLen(pts), dur = len / r.speed / 3600;
        if (len > 0.05) { segs.push({ type: 'walk', t0: t, t1: t + dur, pts, len, to: pl.id }); t += dur; }
      }
      let end = Math.max(st.end, t + 0.1);
      if (sp.tour) {
        const T0 = TOURS[st.act], T = { ...T0, v: T0.v * (0.85 + (hash(r.id) % 31) / 100) }; // у каждого свой шаг — не ходят «в ногу»
        const loop = [...sp.tour, sp.tour[0]], L = polyLen(loop), loopTime = L / (T.v * (T.walk / (T.walk + T.pause))) / 3600;
        // ровно целое число кругов: заканчиваем там же, где начали (иначе — «прыжок» к выходу)
        const W = (Math.max(1, Math.round((end - t) / loopTime)) * L) / T.v, nf = Math.floor(W / T.walk);
        end = t + (nf * (T.walk + T.pause) + (W - nf * T.walk)) / 3600;
        segs.push({ type: 'tour', t0: t, t1: end, pts: loop, len: L, T, act: st.act, place: pl.id });
      } else segs.push({ type: 'stay', t0: t, t1: st.act === 'sleep' && st.end >= 23.9 ? 48 : end, pt: target, act: st.act, place: pl.id });
      t = end; curPl = pl; curPt = target;
    }
    const out = { segs };
    if (tlCache.size > 4000) tlCache.clear();
    tlCache.set(key, out);
    return out;
  }
  // где житель сейчас и что делает
  function lifeAt(r, now = new Date(), city = cityAt(now, r.country)) {
    const h = hourOf(now), { segs } = timeline(r, now, city);
    const s = segs.find((x) => h < x.t1) || segs[segs.length - 1];
    const place = city.places[s.place || s.to];
    if (s.type === 'walk') {
      const p = along(s.pts, ((h - s.t0) / Math.max(1e-9, s.t1 - s.t0)) * s.len);
      return { x: p.x, z: p.z, yaw: p.yaw, anim: 'walk', hidden: false, act: 'walk', place: s.to, what: `идёт: ${city.places[s.to]?.title || ''}`.trim() };
    }
    if (s.type === 'tour') {
      const e = (h - s.t0) * 3600, T = s.T, cyc = T.walk + T.pause, n = Math.floor(e / cyc), w = e % cyc;
      const d = ((n * T.walk + Math.min(w, T.walk)) * T.v) % s.len, p = along(s.pts, d);
      return { x: p.x, z: p.z, yaw: p.yaw, anim: w < T.walk ? (T.run ? 'run' : 'walk') : s.act === 'build' && w > T.walk + 4 && w < T.walk + 7 ? 'wave' : 'idle', hidden: false, act: s.act, place: s.place, what: `${ACTS[s.act]}${place && s.act !== 'build' && s.act !== 'garden' && s.act !== 'stroll' && s.act !== 'play' ? ': ' + place.title : ''}` };
    }
    const prev = segs[segs.indexOf(s) - 1];
    const yaw = s.pt.yaw ?? (prev?.type === 'walk' ? along(prev.pts, prev.len).yaw : 0);
    return { x: s.pt.x, z: s.pt.z, yaw, anim: 'idle', hidden: !!HIDDEN[s.act] || r.stage === 'baby', act: s.act, place: s.place, what: `${ACTS[s.act]}${(s.act === 'work' || s.act === 'pray') && place ? ': ' + place.title : s.act === 'home' || s.act === 'sleep' ? '' : place && s.act !== 'rest' && s.act !== 'eat' && s.act !== 'school' ? ': ' + place.title : ''}` };
  }

  // машины: кольцевые маршруты по своим полосам (правостороннее движение)
  const ring = (k, cw) => { const p = [P(-k, -k), P(k, -k), P(k, k), P(-k, k)]; return cw ? p : p.reverse(); };
  const CAR_LOOPS = [ring(22, true), ring(26, false), ring(70, true), ring(74, false)];
  const CARS = [['sedan', 0, 0], ['taxi', 0, 0.5], ['suv', 1, 0.2], ['van', 1, 0.7], ['police_car', 2, 0.1], ['hatchback_sports', 2, 0.45], ['taxi', 2, 0.8], ['sedan', 3, 0.3], ['suv', 3, 0.65]]
    .map(([model, loop, phase]) => ({ model, loop, phase }));

  // ---------- свой житель: проверка ----------
  function validateResident(input, now = new Date()) {
    const country = COUNTRY[input?.country] ? input.country : 'mix';
    const name = String(input?.name || '').trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 20 || !/^\p{L}[\p{L} '\-]*$/u.test(name)) return { error: 'Имя — от 2 до 20 букв' };
    const gender = input.gender === 'm' ? 'm' : input.gender === 'f' ? 'f' : null;
    if (!gender) return { error: 'Выберите: женщина или мужчина' };
    if (!ANY[gender].includes(input.body)) return { error: 'Неизвестный образ' };
    const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : d);
    const c = input.cfg || {};
    const cfg = { skin: hex(c.skin, '#e8b796'), hairColor: hex(c.hairColor, '#3b2416'), top: hex(c.top, '#2563eb'), height: clamp(Math.round(Number(c.height) || 172), 150, 200), build: ['slim', 'normal', 'athletic', 'heavy'].includes(c.build) ? c.build : 'normal' };
    const job = input.job ? String(input.job) : null;
    if (job && !JOBS[job]) return { error: 'Неизвестная работа' };
    const homes = cityAt(now, country).homes.map((h) => h.id);
    if (!homes.includes(input.home)) return { error: 'Выберите дом' };
    const faith = ['muslim', 'christian'].includes(input.faith) ? input.faith : null;
    return { resident: { name, gender, body: input.body, cfg, job, home: input.home, country, faith } };
  }

  return { COUNTRY: Object.fromEntries(Object.entries(COUNTRY).map(([k, v]) => [k, { title: v.title, flag: v.flag }])), countryOf, STREETS, LANES, EXTENT, FOUNDED, BUILD_DAYS, LIFE, LOTS, JOBS, ACTS, ADULT: ANY, CAR_LOOPS, CARS, cityAt, building, residents, lifeAt, timeline, route, laneRoute, along, polyLen, validateResident, localDay, hourOf, stageOf };
});
