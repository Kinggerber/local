// Магазины «Большой карты»: примерка и покупка одежды, гардероб героя, товары, магазины внутри моллов. Деньги игровые, всё хранится в этом браузере (pb_big_rules → wear).
import { som } from './money.mjs';
import { PHONES, phoneSvg, spec } from './big-phone-apps.mjs';
import { ITEMS, GOODS, SHOPS, SPORTY, slot, wearing, cleanWear, packWear } from './big-wear.mjs';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// w: { rules, t, say, beep, me() → человек, rooms }
export function createShops(w) {
  const { t, rules } = w, S = rules.data, W = (S.wear = cleanWear(S.wear)), T = (s) => esc(t(s)), m = (n) => som(n, t), save = () => rules.save(), sex = () => w.me()?.sex || 'm'; let gad = null, sel = null, wait = 0, seaside = false, worn = false;
  const show = (on = W.on) => { const c = w.me(); if (!c?.dress) return; seaside = !!w.beach?.(); c.dress(wearing(on, seaside || !!sel)); c.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); };
  const put = (on, id, col) => { const o = { ...on }, k = slot(id); if (k === 'suit') { delete o.top; delete o.low; } if (k === 'top' || k === 'low') delete o.suit; o[k] = [id, col || ITEMS[id].cols?.[0] || '']; return o; };
  const colors = (b, id, col) => (ITEMS[id].cols ? `<div class="chipset" role="group" aria-label="${T('Цвет')}">${ITEMS[id].cols.map((c, i) => b(`col:${id}:${i}`, `<i style="display:inline-block;width:18px;height:18px;border-radius:50%;background:${c};border:2px solid ${c === col ? '#7ee0a6' : '#ffffff66'};vertical-align:middle"></i>`, c === col ? 'on' : '', false, `${t('Цвет')} ${i + 1}`)).join('')}</div>` : '');
  // что продают: одежда этого места и товары
  function html(B, p) {
    const at = p.k === 'shop' ? p.d || '' : p.k, b = (c, x, k, off, l) => B('s:' + c, x, k, off, l), out = [], L = Object.entries(ITEMS).filter(([id, q]) => q.at.includes(at) && (!q.sex || q.sex === sex()) && (!['gym', 'swim', 'trunks', 'tank'].includes(id) || SPORTY.has(w.me()?.id)));
    if (p.k === 'mall' && p.T) { const by = {}; p.T.forEach(([d, n], i) => (by[d] ||= []).push([n, i])); out.push(`<h4>🏬 ${T('Магазины этого центра')}: ${p.T.length}</h4>${Object.entries(by).map(([d, A]) => `<p><b>${SHOPS[d]?.[0] || '🛍'} ${T(SHOPS[d]?.[1] || 'Магазин')}</b></p><div class="chipset">${A.map(([n, i]) => b('go:' + i, esc(n))).join('')}</div>`).join('')}<small>${T('Список')}: ${esc(p.src || '')}. ${T('Состав магазинов со временем меняется.')}</small>`); }
    if (L.length) { out.push(`<h4>👕 ${T('Одежда')}</h4>`); if (sel) { const q = ITEMS[sel.id], own = W.own.includes(sel.id); out.push(`<p>${q.i} <b>${T(q.n)}</b> · ${own ? T('уже ваше') : m(q.c)}<br><small>${T('Примерено: посмотрите на себя')}</small></p>${colors(b, sel.id, sel.col)}<div class="chipset">${b('buy', own ? '✓ ' + T('Надеть') : `🛍 ${T('Купить')} · ${m(q.c)}`, 'go', !own && S.coins < q.c)}${b('off', T('Снять примерку'))}</div>`); } out.push(`<div class="chipset">${L.map(([id, q]) => b('try:' + id, `${q.i} ${T(q.n)} · ${W.own.includes(id) ? '✓' : m(q.c)}`)).join('')}</div>`); }
    if (p.k === 'shop' && (p.d === 'phone' || p.d === 'tech') && w.phone?.()) {
      const F = w.phone(), L3 = (a) => a[w.lang() === 'uz' ? 1 : w.lang() === 'en' ? 2 : 0]; out.push(`<h4>📱 ${T('Смартфоны')}</h4>`);
      if (gad) { const q = PHONES[gad.id], own = F.owns(gad.id); out.push(`<div class="phsale">${phoneSvg(gad.id, gad.col, 170)}<div><b>${esc(q.n)}</b><p>${esc(spec(q, L3))}</p><small>${q.w} × ${q.h} × ${q.d} мм</small><div class="chipset" role="group" aria-label="${T('Цвет')}">${q.cols.map((c, i) => b(`phc:${i}`, `<i style="display:inline-block;width:18px;height:18px;border-radius:50%;background:${c};border:2px solid ${c === gad.col ? '#7ee0a6' : '#ffffff66'};vertical-align:middle"></i>`, c === gad.col ? 'on' : '', false, `${t('Цвет')} ${i + 1}`)).join('')}</div><div class="chipset">${b('phb', own ? '✓ ' + T('Взять в руку') : `🛍 ${T('Купить')} · ${m(q.c)}`, 'go', !own && S.coins < q.c)}</div></div></div>`); }
      out.push(`<div class="chipset">${Object.entries(PHONES).map(([id, q]) => b('ph:' + id, `${esc(q.n)} · ${F.owns(id) ? '✓' : m(q.c)}`, gad?.id === id ? 'on' : '')).join('')}</div><small>${T('Марки вымышленные. Размеры, экран, камера и цена — как у настоящих телефонов такого класса.')}</small>`);
    }
    const G = p.k === 'shop' ? GOODS[p.d] || [] : []; if (G.length) out.push(`<div class="chipset">${G.map(([i, n, c], k) => b(`good:${p.d}:${k}`, `${i} ${T(n)} · ${m(c)}${W.things[n] ? ` · ${T('у вас')} ${W.things[n]}` : ''}`, '', S.coins < c)).join('')}</div>`);
    return out.join('');
  }
  function act(cmd, p) {
    const [a, x, y] = cmd.split(':');
    if (a === 'go' && p.T?.[+x]) { const [d, n] = p.T[+x]; return { enter: { ...p, k: ['fast', 'pizza', 'coffee', 'sweets', 'osh'].includes(d) ? 'cafe' : 'shop', d, n, T: null, r: 0, mall: p.n } }; }
    if (a === 'ph' && Object.hasOwn(PHONES, x)) { gad = { id: x, col: PHONES[x].cols[0] }; return true; } if (a === 'phc' && gad && PHONES[gad.id].cols[+x]) { gad.col = PHONES[gad.id].cols[+x]; return true; }
    if (a === 'phb' && gad) { const F = w.phone(), q = PHONES[gad.id], own = F.owns(gad.id); if (!own && !rules.spend(q.c)) { w.say('💸 ' + t('Не хватает денег')); return true; } F.give(gad.id, gad.col); if (!own) w.beep(0.2, 990); w.say(`📱 ${q.n} — ${t(own ? 'теперь в руке' : 'куплено')}`); return true; }
    if (a === 'try' && ITEMS[x]) { sel = { id: x, col: ITEMS[x].cols?.[0] || '' }; show(put(W.on, x, sel.col)); return true; } if (a === 'off') { sel = null; show(); return true; }
    if (a === 'col' && ITEMS[x]?.cols?.[+y]) { const c = ITEMS[x].cols[+y]; if (sel?.id === x) { sel.col = c; show(put(W.on, x, c)); } else if (W.own.includes(x)) { W.on = put(W.on, x, c); save(); show(); } return true; }
    if (a === 'buy' && sel) { const q = ITEMS[sel.id], own = W.own.includes(sel.id); if (!own) { if (!rules.spend(q.c)) { w.say('💸 ' + t('Не хватает денег')); return true; } W.own.push(sel.id); } W.on = put(W.on, sel.id, sel.col); sel = null; save(); show(); w.beep(0.2, 990); w.say(`${q.i} ${t(q.n)} — ${t('вам идёт!')}`); return true; }
    if (a === 'wear' && W.own.includes(x)) { const k = slot(x); if (W.on[k]?.[0] === x) delete W.on[k]; else W.on = put(W.on, x); save(); show(); return true; }
    if (a === 'good') { const g = GOODS[x]?.[+y]; if (g && rules.spend(g[2])) { W.things[g[1]] = (W.things[g[1]] || 0) + 1; save(); w.beep(0.2, 990); w.say(`${g[0]} ${t(g[1])} — ${t('куплено')}`); } return true; } return false;
  }
  return {
    html, act, show, data: W, get hero() { return w.me(); }, get trying() { return sel; }, pack: () => packWear(W.on, seaside), undo() { if (sel) { sel = null; show(); } },
    /** экран «Гардероб» в телефоне */
    closet(B) { const b = (c, x, k, off, l) => B('s:' + c, x, k, off, l), K = Object.entries(W.things); return `<h4>${T('Мои вещи')}</h4>${W.own.length ? W.own.map((id) => { const q = ITEMS[id], on = W.on[slot(id)]?.[0] === id; return `<div class="bankbox">${q.i} <b>${T(q.n)}</b>${q.beach ? `<br><small>${T('Надевается только на пляже')}</small>` : ''}<div class="chipset">${b('wear:' + id, on ? '✓ ' + T('Снять') : T('Надеть'), on ? 'on' : '')}</div>${on ? colors(b, id, W.on[slot(id)][1]) : ''}</div>`; }).join('') : `<p>${T('Пока пусто. Зайдите в магазин одежды, молл или на базар: вещи можно примерить.')}</p>`}${K.length ? `<h4>${T('Покупки')}</h4>${K.map(([n, k]) => `<div class="bankrow"><span>${T(n)}</span><b>${k}</b></div>`).join('')}` : ''}<small>${T('Друзья на карте видят вас в этой одежде.')}</small>`; },
    tick(dt) { if (!worn) { worn = true; show(); } if ((wait -= dt) > 0) return; wait = 1; if (ITEMS[W.on.suit?.[0]]?.beach && !sel && !!w.beach?.() !== seaside) show(); if (sel && !w.rooms?.on && !w.card()) this.undo(); },
  };
}
