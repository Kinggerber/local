// Общие данные встроенных инструментов Local. Сейчас — биржа Rocket (бывшая «Мена», /tools/mena/).
// Страница пишет документы по коллекциям, а сервер проверяет каждую запись по правилам инструмента:
// кто вы, чей это документ и какие поля вам можно менять. Деньги биржи — внутренние кредиты, не настоящие:
// режим реальных денег, приём оплаты и закрытый раздел долей в Local не включаются.
const catalog = require('./mena-catalog'); // машины и продукты биржи: их цену считает и сервер, и страница
const DEMO = 'demo';
const TOOLS = {
  mena: {
    start: 10000,
    colls: ['instruments', 'orders', 'trades', 'deals', 'grants', 'config', 'news', 'resell', 'payouts', 'managed', 'waitlist', 'reports', 'prefs', 'views', 'evals', 'evlinks'],
    maxDocs: 50000,
    big: { instruments: 600_000, payouts: 60_000, evlinks: 20_000 }, // остальное — до 8000 байт
  },
};
const CATS = ['Малый бизнес', 'Предприятия', 'Мода', 'Развлечения', 'Блогеры и UGC', 'Ювелирные изделия', 'Медиаконтент', 'Медийные лица', 'Картины', 'Аукцион', 'Товары', 'Услуги'];
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const num = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x > lo && x < hi;
const str = (x, max, min = 0) => typeof x === 'string' && x.length >= min && x.length <= max;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const changed = (old, next) => [...new Set([...Object.keys(old || {}), ...Object.keys(next)])].filter((k) => !same(old?.[k], next[k]));
const size = (x) => JSON.stringify(x).length;
const limitOf = (T, coll) => T.big?.[coll] || 8000;

// Кошелёк участника — как на странице биржи: старт + пополнения + выплаты держателям − выплаты от себя
// + продажи за вычетом комиссии − покупки ± права перепродажи; сделки, по которым сделан возврат, не считаются.
async function wallet(ctx, tool, uid) {
  const T = TOOLS[tool];
  const all = await ctx.repo.all(tool, ['grants', 'payouts', 'trades', 'deals', 'resell', 'orders']);
  const refunded = new Set(all.deals.filter((d) => d.arb === 'ref').map((d) => d.id));
  let c = T.start;
  for (const g of all.grants) if (g.to === uid) c += +g.amt || 0;
  for (const p of all.payouts) { c += (+(p.snap || {})[uid] || 0) * (+p.per || 0); if (p.by === uid) c -= +p.tot || 0; }
  for (const t of all.trades) {
    if (refunded.has(t.id)) continue;
    const a = t.qty * t.price;
    if (t.seller === uid) c += a * (1 - (+t.fee || 0) - (t.rs ? +t.rsc || 0 : 0));
    if (t.buyer === uid) c -= a;
    if (t.rs && t.rs === uid) c += a * (+t.rsc || 0);
  }
  for (const l of all.resell) { if (l.by === uid) c -= +l.lic || 0; if (l.to === uid) c += (+l.lic || 0) * (1 - (+l.fee || 0)); }
  const reserved = all.orders.filter((o) => o.by === uid && o.st === 'open' && o.side === 'buy').reduce((a, o) => a + o.left * o.price, 0);
  return { cash: c, free: c - reserved };
}

// Проверка записи. ctx: { me, admin, old, repo }. Возвращает { doc } или { error }.
async function check(tool, w, ctx) {
  const T = TOOLS[tool];
  if (!T) return { error: 'Нет такого инструмента' };
  const { coll, id, op } = w;
  if (!T.colls.includes(coll)) return { error: 'Нет такой коллекции' };
  if (!ID.test(String(id || ''))) return { error: 'Неверный id' };
  if (!['set', 'update', 'delete'].includes(op)) return { error: 'Неверная операция' };
  const { me, admin, old } = ctx;
  const get = (c, x) => (ID.test(String(x || '')) ? ctx.repo.get(tool, c, String(x)) : null);
  const ins = async (sym) => (await get('instruments', sym)) || (tool === 'mena' ? catalog.item(String(sym || '')) : null);
  const managed = async (by) => /^m_/.test(String(by || '')) && !!(await get('managed', by));

  if (op === 'delete') {
    if (!old) return { error: 'Документа нет' };
    if (coll === 'reports' || coll === 'payouts') return admin ? { del: true } : { error: 'Удаляет только владелец биржи' };
    if (coll === 'news' || coll === 'evlinks') return admin || old.by === me ? { del: true } : { error: 'Удалить можно только своё' };
    return { error: 'Это нельзя удалить' };
  }
  if (!w.data || typeof w.data !== 'object' || Array.isArray(w.data)) return { error: 'Нет данных' };
  if (op === 'update' && !old) return { error: 'Документа нет' };
  const doc = op === 'update' ? { ...old, ...w.data } : { ...w.data };
  delete doc._del;
  if (coll !== 'evlinks') doc.id = id;
  if (size(doc) > limitOf(T, coll)) return { error: 'Слишком большой документ' };
  const ch = changed(old, doc);
  if (!ch.length) return { doc };
  const only = (keys) => ch.every((k) => keys.includes(k));

  if (coll === 'instruments') {
    if (old) {
      if (admin) return { doc }; // бот-маркетмейкер, правка карточек
      // продавец закрывает свой аукцион после окончания
      if (old.by === me && old.uniq && !old.sold && Date.now() >= +old.end && only(['sold']) && doc.sold && typeof doc.sold === 'object') return { doc };
      return { error: 'Позицию меняет только владелец биржи' };
    }
    if (doc.by !== me && !(admin && (await managed(doc.by)))) return { error: 'Чужое имя автора' };
    if (!/^[A-Z0-9]{2,12}$/.test(doc.sym || '') || doc.sym !== id) return { error: 'Тикер — 2–12 латинских букв или цифр' };
    if (catalog.item(doc.sym)) return { error: 'Такой тикер уже занят' };
    if (!str(doc.name, 80, 1) || !str(doc.unit, 30, 1) || !CATS.includes(doc.cat) || !num(doc.p0, 0, 1e9) || !str(doc.desc || '', 2000)) return { error: 'Заполните позицию правильно' };
    if (/доля|акция/i.test(doc.unit)) return { error: 'Доли и акции в Local не продаются' };
    if (doc.img != null && !(str(doc.img, 560_000) && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(doc.img))) return { error: 'Фото — только картинка до 400 КБ' };
    if (doc.rs != null && !(doc.rs && num(doc.rs.lic, -1e-9, 1e9) && num(doc.rs.pct, 0, 51))) return { error: 'Неверные условия перепродажи' };
    if (doc.uniq && !(num(doc.end, Date.now(), Date.now() + 400 * 864e5) && num(doc.step, 0, 1e9))) return { error: 'Неверный аукцион' };
    doc.hist = [];
    delete doc.cur; delete doc.sold;
    doc.stake = 0;
    return { doc };
  }
  if (coll === 'orders') {
    if (!old) {
      if (doc.by !== me && !(admin && (await managed(doc.by)))) return { error: 'Заявка только от своего имени' };
      if (!['buy', 'sell'].includes(doc.side) || !num(doc.price, 0, 1e9) || !num(doc.qty, 0, 1e9) || doc.left !== doc.qty || doc.st !== 'open') return { error: 'Неверная заявка' };
      const i = await ins(doc.sym);
      if (!i) return { error: 'Нет такой позиции' };
      if (i.uniq && (doc.side !== 'buy' || doc.qty !== 1 || i.by === doc.by || i.sold || Date.now() >= +i.end)) return { error: 'Ставка на аукционе — одна, на чужой лот и до окончания' };
      if (doc.via != null && !str(doc.via, 64, 1)) return { error: 'Неверный реселлер' };
      if (doc.side === 'buy' && doc.by === me && (await wallet(ctx, tool, me)).free - doc.qty * doc.price < -0.005) return { error: 'Не хватает денег' };
      return { doc };
    }
    if (only(['st', 'left']) && doc.st === 'cxl' && old.st === 'open' && doc.left === old.left) {
      if (old.by === me || admin) return { doc };
      const i = await ins(old.sym);
      if (i && i.uniq && i.by === me && Date.now() >= +i.end) return { doc }; // продавец закрывает аукцион: остальные ставки снимаются
    }
    // исполнение встречной заявки: остаток только уменьшается
    if (only(['left', 'st']) && old.st === 'open' && typeof doc.left === 'number' && doc.left >= 0 && doc.left < old.left && doc.st === (doc.left <= 0 ? 'done' : 'open')) return { doc };
    return { error: 'Эту заявку менять нельзя' };
  }
  if (coll === 'trades') {
    if (old) return { error: 'Сделку нельзя изменить' };
    if (doc.taker !== me || (doc.buyer !== me && doc.seller !== me) || doc.buyer === doc.seller || !str(doc.buyer, 64, 1) || !str(doc.seller, 64, 1)) return { error: 'Сделка только со своим участием' };
    if (!num(doc.price, 0, 1e9) || !num(doc.qty, 0, 1e9) || !num(doc.ts, Date.now() - 600_000, Date.now() + 600_000)) return { error: 'Неверная сделка' };
    if (doc.fee != null && !num(doc.fee, -1e-9, 0.2)) return { error: 'Неверная комиссия' };
    const i = await ins(doc.sym);
    if (!i) return { error: 'Нет такой позиции' };
    const other = doc.buyer === me ? doc.seller : doc.buyer;
    if (other === DEMO) {
      // виртуальная ликвидность маркетмейкера: цена — рядом с текущей
      if (i.uniq || doc.mo) return { error: 'Нет такой встречной заявки' };
      // у машин и продуктов курс идёт по часам, поэтому сверяемся с ним, а не с последней сделкой
      const ref = i.catalog ? i.p0 : +i.cur?.c || +(await ctx.repo.lastPrice(tool, doc.sym)) || +i.p0;
      if (Math.abs(doc.price / ref - 1) > (i.catalog ? 0.05 : 0.03)) return { error: 'Цена далеко от рынка' };
    } else {
      // сделка — только против открытой заявки второй стороны: та же позиция, цена и достаточный остаток
      const mo = await get('orders', doc.mo);
      if (!mo || mo.by !== other || mo.st !== 'open' || mo.sym !== doc.sym || mo.side !== (other === doc.seller ? 'sell' : 'buy') || mo.price !== doc.price || mo.left < doc.qty - 1e-9) return { error: 'Нет такой встречной заявки' };
      if (i.uniq && !(i.by === me && doc.seller === me && Date.now() >= +i.end && !i.sold)) return { error: 'Лот продаётся только через аукцион' };
    }
    if (doc.rs != null) {
      if (!(num(doc.rsc, 0, 0.51) && (await ctx.repo.all(tool, ['resell'])).resell.some((l) => l.by === doc.rs && l.sym === doc.sym))) return { error: 'Нет такого реселлера' };
    }
    if (doc.buyer !== DEMO && (await wallet(ctx, tool, doc.buyer)).cash - doc.qty * doc.price < -0.005) return { error: doc.buyer === me ? 'Не хватает денег' : 'У покупателя не хватает денег' };
    return { doc };
  }
  if (coll === 'deals') {
    const t = await get('trades', id);
    if (!t) return { error: 'Нет такой сделки' };
    if (doc.buyer !== t.buyer || doc.seller !== t.seller || doc.sym !== t.sym) return { error: 'Данные сделки не совпадают' };
    const role = [(t.seller === me || (admin && (await managed(t.seller)))) && 'seller', t.buyer === me && 'buyer', admin && 'admin'].filter(Boolean);
    if (!role.length) return { error: 'Это не ваша сделка' };
    const allow = ['id', 'sym', 'buyer', 'seller'];
    if (role.includes('seller')) allow.push('sent', 'sRe');
    if (role.includes('buyer')) allow.push('got', 'dis', 'why', 'rate', 'rev');
    if (role.includes('admin')) allow.push('arb', 'arbTs');
    if (!only(allow)) return { error: 'Это поле меняет другая сторона сделки или владелец биржи' };
    if (doc.rate != null && !(Number.isInteger(doc.rate) && doc.rate >= 1 && doc.rate <= 5)) return { error: 'Оценка от 1 до 5' };
    for (const k of ['why', 'sRe', 'rev']) if (doc[k] != null && !str(doc[k], 500)) return { error: 'Слишком длинный текст' };
    if (doc.arb != null && !['ref', 'sel'].includes(doc.arb)) return { error: 'Неверное решение' };
    return { doc };
  }
  if (coll === 'grants') {
    if (!admin) return { error: 'Пополняет кошельки только владелец биржи' };
    if (old || doc.by !== me || !str(doc.to, 64, 1) || !num(doc.amt, -1e9, 1e9) || !doc.amt || !str(doc.note || '', 120)) return { error: 'Неверное пополнение' };
    return { doc };
  }
  if (coll === 'config') {
    if (!admin) return { error: 'Курсы задаёт только владелец биржи' };
    if (id !== 'main' || !num(doc.RUB, 0, 1e6) || !num(doc.UZS, 0, 1e9)) return { error: 'Неверные курсы' };
    if (doc.fee != null && !(typeof doc.fee === 'object' && Object.values(doc.fee).every((v) => num(+v, 2.49, 15.01)))) return { error: 'Комиссия — от 2,5 до 15%' };
    if (doc.real === true || doc.pay === true || doc.eq === true) return { error: 'В Local деньги биржи — только внутренние кредиты' };
    return { doc };
  }
  if (coll === 'news') {
    if (old) return { error: 'Новость нельзя изменить' };
    const i = await ins(doc.sym);
    if (!i || doc.by !== me || !(admin || i.by === me)) return { error: 'Новости публикует продавец позиции' };
    if (!str(doc.title, 120, 1) || !str(doc.text || '', 500) || !Number.isInteger(doc.k) || doc.k < 0 || doc.k > 9 || !Number.isInteger(doc.d) || Math.abs(doc.d) > 20 || !doc.d) return { error: 'Неверная новость' };
    return { doc };
  }
  if (coll === 'resell') {
    if (old) return { error: 'Право перепродажи нельзя изменить' };
    const i = await ins(doc.sym);
    if (!i || doc.by !== me || doc.to !== i.by || i.by === me || id !== String(doc.sym + '_' + me).replace(/[^\w-]/g, '_')) return { error: 'Неверное право перепродажи' };
    if (!num(doc.lic, -1e-9, 1e9) || !num(doc.pct, 0, 51) || !num(doc.fee, -1e-9, 0.2)) return { error: 'Неверные условия' };
    if (i.rs && (doc.lic < +i.rs.lic - 0.005 || doc.pct !== +i.rs.pct)) return { error: 'Условия не совпадают с позицией' };
    if ((await wallet(ctx, tool, me)).free - doc.lic < -0.005) return { error: 'Не хватает денег' };
    return { doc };
  }
  if (coll === 'payouts') {
    if (old) return { error: 'Выплату нельзя изменить' };
    const i = await ins(doc.sym);
    if (!i || doc.dec !== me || !(admin || i.by === me) || doc.by !== i.by) return { error: 'Выплаты держателям начисляет продавец позиции' };
    if (!num(doc.per, 0, 1e9) || !doc.snap || typeof doc.snap !== 'object' || !Object.values(doc.snap).every((q) => num(q, 0, 1e9)) || !str(doc.note || '', 120)) return { error: 'Неверная выплата' };
    doc.n = Object.keys(doc.snap).length;
    doc.tot = Math.round(Object.values(doc.snap).reduce((a, q) => a + q, 0) * doc.per * 100) / 100;
    if (doc.by !== DEMO && (await wallet(ctx, tool, doc.by)).free - doc.tot < -0.005) return { error: 'Не хватает денег у продавца' };
    return { doc };
  }
  if (coll === 'managed') {
    if (!admin || old || doc.by !== me || !/^m_/.test(id) || !str(doc.name, 60, 2)) return { error: 'Продавцов на витрине заводит владелец биржи' };
    return { doc };
  }
  if (coll === 'waitlist') return { error: 'В Local деньги биржи — только внутренние кредиты' };
  if (coll === 'reports') {
    const i = await ins(doc.sym);
    if (!i || doc.by !== me || !(admin || i.by === me)) return { error: 'Отчёт публикует продавец позиции' };
    if (!/^\d{4}-\d{2}$/.test(doc.per || '') || !num(doc.rev, -1e-9, 1e12) || !num(doc.prof, -1e12, 1e12) || !str(doc.note || '', 160)) return { error: 'Неверный отчёт' };
    return { doc };
  }
  if (coll === 'prefs') {
    if (doc.id !== me || id !== me.replace(/[^\w-]/g, '_')) return { error: 'Только свои интересы' };
    if (!Array.isArray(doc.ind) || doc.ind.length > 20 || !Array.isArray(doc.goal) || doc.goal.length > 6 || !str(doc.bud || '', 20)) return { error: 'Неверные интересы' };
    return { doc };
  }
  if (coll === 'views') {
    if (old) return { doc: old };
    if (doc.by !== me || !(await ins(doc.sym)) || id !== String(doc.sym + '_' + me + '_' + Math.floor(Date.now() / 864e5)).replace(/[^\w-]/g, '_')) return { error: 'Неверный просмотр' };
    return { doc: { id, sym: doc.sym, by: me, ts: Date.now() } };
  }
  if (coll === 'evals') {
    if (id !== me) return { error: 'Только своя отметка' };
    return { doc: { id, ts: Date.now() } };
  }
  if (coll === 'evlinks') {
    if (doc.uid !== me || doc.by !== me || id !== me + '_' + doc.id || !/^[a-z0-9]{6,16}$/.test(doc.id || '')) return { error: 'Ссылку на оценку создаёт её автор' };
    if (old && old.by !== me) return { error: 'Чужую ссылку не изменить' };
    if (!str(doc.name || '', 80) || !str(doc.desc || '', 1200)) return { error: 'Слишком длинный текст' };
    return { doc };
  }
  return { error: 'Нет такой коллекции' };
}

module.exports = { TOOLS, check, DEMO };
