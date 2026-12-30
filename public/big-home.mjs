// Свой дом на «Большой карте»: настоящие жилые здания рядом, аренда или покупка за игровые деньги, комнаты, мебель, сон, готовка, гости.
// Всё хранится только в этом браузере (pb_big_home). Долгов не бывает: не заплатили за сутки — дверь откроется после оплаты.
import { som } from './money.mjs';
import { SIZES, SHOP, WALLS, FLOORS, itemOf } from './big-home-plan.mjs';
const KEY = 'pb_big_home', DAY = 864e5, REPAINT = 200, BACK = 0.8, TEA = 5, hyp = Math.hypot;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COOK = [['🍵', 'Чай', 1, 8, 0], ['🍳', 'Яичница', 4, 20, 1], ['🍛', 'Плов', 14, 60, 1]]; // значок, что, продукты, минут сил, нужен ли холодильник
const num = (v) => Number.isFinite(v);
/** запись из браузера: лишнее и испорченное отбрасываем */
export function clean(s) {
  const D = { home: null, items: {}, own: [], wall: WALLS[0][0], floor: 'wood' }; if (!s || typeof s !== 'object') return D; const h = s.home;
  if (h && SIZES[h.kind] && [h.x, h.z, h.yaw].every(num) && ['rent', 'own'].includes(h.mode)) D.home = { kind: h.kind, x: h.x, z: h.z, yaw: h.yaw, mode: h.mode, paid: num(h.paid) ? h.paid : 0, city: String(h.city || '').slice(0, 60) };
  D.own = [...new Set((Array.isArray(s.own) ? s.own : []).filter((id) => itemOf(id)))]; for (const [k, id] of Object.entries(s.items || {})) if (itemOf(id)?.slot === k && D.own.includes(id)) D.items[k] = id;
  if (WALLS.some((q) => q[0] === s.wall)) D.wall = s.wall; if (FLOORS.some((q) => q[0] === s.floor)) D.floor = s.floor; return D;
}
// w: { scene, O, H, grid, cell, solidAt, nearestEdge, pointOn, area, player, inCar(), rooms, goHome(q, own), goOut(), rules, t, say, beep, el, btn, tag, free(), fade, heal(), power(min), route, bringCar(), go(section), focusGame(), me }
export function createHome(w) {
  const { t, O, H, player } = w; let D = clean(null); try { D = clean(JSON.parse(localStorage.getItem(KEY))); } catch { /* нет записи */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { /* хранилище закрыто */ } }, own = () => D.home, late = () => D.home?.mode === 'rent' && D.home.paid < Date.now(), at = (a, b) => hyp(a.x - b.x, a.z - b.z);
  const doors = new WeakMap(), signs = new Map(), tp = {}; let offers = [], scanT = 0, uiT = 0, card = '', cur = null, tour = null, spot = null, sit = null, busy = false, running = true;
  // ---- жильё на карте ----
  function doorOf(s) { // дверь: середина стены, которая ближе к дороге; к ней должно быть можно подойти
    if (doors.has(s)) return doors.get(s); let best = null; const e = w.nearestEdge((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 90); if (e) { w.pointOn(e.e, e.s, tp); const rx = tp.x, rz = tp.z; let bd = 1e9; const P = s.P; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], l = hyp(b[0] - a[0], b[1] - a[1]); if (l < 2.4) continue; const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, d = hyp(mx - rx, mz - rz); if (d >= bd) continue; let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; if (w.solidAt(mx + nx * 0.6, mz + nz * 0.6)) { nx = -nx; nz = -nz; } const x = mx + nx * 1.4, z = mz + nz * 1.4; if (w.solidAt(x, z)) continue; let ok = true; const q = w.nearestEdge(x, z, 80); if (!q) continue; w.pointOn(q.e, q.s, tp); const L = hyp(tp.x - x, tp.z - z), n = Math.ceil(L / 0.8); for (let k = 1; k <= n && ok; k++) ok = !w.solidAt(x + ((tp.x - x) * k) / n, z + ((tp.z - z) * k) / n); if (ok) { bd = d; best = { x, z, yaw: Math.atan2(nx, nz) }; } } }
    doors.set(s, best); return best;
  }
  const hash = (s) => { const h = Math.sin(Math.round(s.x0) * 12.9898 + Math.round(s.z0) * 78.233) * 43758.5453; return h - Math.floor(h); };
  const kindOf = (s, h) => { const a = (s.x1 - s.x0) * (s.z1 - s.z0); return s.h >= 8 ? (a < 130 ? null : h * 97 % 1 < 0.45 ? 'home1' : 'home2') : s.t === 1 || s.t === 0 ? (a > 80 && a < 700 ? 'home3' : null) : null; };
  function scan() {
    const p = player, seen = new Set(), L = []; const R = 11, ci = Math.floor(p.x / 32), cj = Math.floor(p.z / 32); for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) for (const s of w.grid.get(i + ',' + j) || []) { if (seen.has(s)) continue; seen.add(s); if (s.t !== 1 && s.t !== 0) continue; if (s.name) continue; const h = hash(s); if (h > (s.t === 1 ? 0.35 : 0.08)) continue; const k = kindOf(s, h); if (k) L.push([hyp((s.x0 + s.x1) / 2 - p.x, (s.z0 + s.z1) / 2 - p.z), s, k]); }
    L.sort((a, b) => a[0] - b[0]); const out = [], cnt = {}; for (const [, s, k] of L.slice(0, 60)) { if (out.length >= 9) break; if ((cnt[k] || 0) >= 3) continue; const d = doorOf(s); if (!d) continue; if (own() && at(d, own()) < 3) continue; cnt[k] = (cnt[k] || 0) + 1; out.push({ ...d, kind: k, city: w.area(d.x, d.z)?.title || '' }); }
    for (const q of [cur, tour]) if (q && !out.some((o) => at(o, q) < 1)) out.push(q); offers = out;
  }
  function boards() { // таблички над дверями
    const need = new Map(); if (!w.rooms.on) { if (own() && at(own(), player) < 160) need.set('own', [own(), '🏠 ' + t('Мой дом')]); for (const q of offers) if (at(q, player) < 90) need.set(`${q.x | 0},${q.z | 0}`, [q, '🔑 ' + t('Сдаётся и продаётся')]); }
    for (const [k, s] of signs) if (!need.has(k)) { w.scene.remove(s); s.material.map?.dispose(); s.material.dispose(); signs.delete(k); } for (const [k, [q, x]] of need) if (!signs.has(k)) { const s = w.tag(x); s.scale.multiplyScalar(1.5); s.userData.q = q; s.userData.y = H.at(q.x, q.z) + 2.75; w.scene.add(s); signs.set(k, s); }
  }
  // ---- деньги ----
  const price = (k, m) => SIZES[k][m === 'own' ? 'buy' : 'rent'], refund = () => (own()?.mode === 'own' ? Math.round(SIZES[own().kind].buy * BACK) : 0);
  function take(q, mode) { // снять или купить; прежнее жильё сдаётся, мебель переезжает
    const c = price(q.kind, mode), back = refund(); if (w.rules.data.coins + back < c) { w.say(`${t('Не хватает денег')}: ${som(c, t)}`); return false; } if (back) w.rules.earn(back); if (!w.rules.spend(c)) return false; w.rules.save();
    D.home = { kind: q.kind, x: q.x, z: q.z, yaw: q.yaw, mode, paid: mode === 'rent' ? Date.now() + DAY : 0, city: q.city }; save(); tour = cur = null; close(); scan(); boards(); w.beep(0.3, 880); w.say(`🏠 ${t(mode === 'own' ? 'Жильё ваше! Нажмите Enter у двери' : 'Вы сняли жильё на сутки. Нажмите Enter у двери')}`); return true;
  }
  function pay() { const h = own(); if (h?.mode !== 'rent') return false; const c = SIZES[h.kind].rent, from = Math.max(Date.now(), h.paid); if (from + DAY > Date.now() + 7.1 * DAY) { w.say(t('Оплачено на неделю вперёд')); return false; } if (!w.rules.spend(c)) { w.say(`${t('Не хватает денег')}: ${som(c, t)}`); return false; } w.rules.save(); h.paid = from + DAY; save(); w.say(`🏠 ${t('Аренда оплачена')} · −${som(c, t)}`); return true; }
  function giveUp() { const h = own(); if (!h) return false; if (w.rooms.own) w.goOut(); const b = refund(); if (b) { w.rules.earn(b); w.rules.save(); } D.home = null; save(); close(); w.say(b ? `🏠 ${t('Жильё продано')} · +${som(b, t)}` : `🏠 ${t('Вы съехали. Мебель сохранена до нового дома')}`); return true; }
  // ---- внутри ----
  const look = () => ({ items: tour ? {} : D.items, wall: tour ? WALLS[0][0] : D.wall, floor: tour ? 'wood' : D.floor });
  function enterHome(q, asTour) { if (busy) return false; if (!asTour && late()) { show('door', q); return true; } tour = asTour ? q : null; close(); const ok = w.goHome(q, look(), asTour ? t('Осмотр жилья') : t('Мой дом')); if (!ok) tour = null; return ok; }
  function rebuild() { if (!w.rooms.own) return; const A = w.rooms.A, k = { x: A.x, z: A.z, yaw: A.yaw }, h = own(); w.rooms.leave(); w.rooms.enter({ k: h.kind, title: t('Мой дом'), icon: '🏠', own: look() }, t('Мой дом')); if (!w.rooms.hits(k.x, k.z)) Object.assign(A, k); }
  function buyItem(id) { const q = itemOf(id); if (!q) return false; if (w.rooms.folk.length) { w.say(t('Сначала проводите гостей')); return false; } if (!D.own.includes(id)) { if (!w.rules.spend(q.c)) { w.say(`${t('Не хватает денег')}: ${som(q.c, t)}`); return false; } w.rules.save(); D.own.push(id); w.beep(0.25, 760); } if (D.items[q.slot] === id) delete D.items[q.slot]; else D.items[q.slot] = id; save(); rebuild(); return true; }
  function paint(k, v) { const L = k === 'wall' ? WALLS : FLOORS; if (D[k] === v || !L.some((q) => q[0] === v)) return false; if (w.rooms.folk.length) { w.say(t('Сначала проводите гостей')); return false; } if (!w.rules.spend(REPAINT)) { w.say(`${t('Не хватает денег')}: ${som(REPAINT, t)}`); return false; } w.rules.save(); D[k] = v; save(); rebuild(); return true; }
  async function sleep() { if (busy) return false; busy = true; close(); w.fade(true); await new Promise((r) => setTimeout(r, 1300)); if (running) { w.heal(); if (D.items.bed) w.power(45); w.fade(false); w.say(`😴 ${t(D.items.bed ? 'Вы выспались: здоровье полное, сил больше' : 'Вы отдохнули на матрасе: здоровье полное')}`); } busy = false; return true; }
  function cook(i) { const q = COOK[i]; if (!q || (q[4] && !D.items.fridge)) return false; if (!w.rules.spend(q[2])) { w.say(`${t('Не хватает денег')}: ${som(q[2], t)}`); return false; } w.rules.save(); w.power(q[3]); w.beep(0.2, 560); w.say(`${q[0]} ${t(q[1])} — ${t('приятного аппетита!')}`); close(); return true; }
  async function guests() { if (busy || w.rooms.folk.length) return false; if (!D.items.sofa && !D.items.table) { w.say(t('Гостям негде сесть: нужен диван или стол')); return false; } if (!w.rules.spend(TEA)) return false; w.rules.save(); close(); busy = true; try { const n = await w.rooms.invite(3); w.say(`🍵 ${t('Соседи пришли на чай')}`); return n; } finally { busy = false; } }
  function rest() { const S = w.rooms.room.S.seats, A = w.rooms.A, s = [...S].filter((q) => !w.rooms.folk.some((f) => f.at === q)).sort((a, b) => hyp(a.x - A.x, a.z - A.z) - hyp(b.x - A.x, b.z - A.z))[0]; if (!s) return false; close(); sit = { x: A.x, z: A.z, s }; Object.assign(A, { x: s.x, z: s.z, yaw: s.yaw }); w.pose(s.yaw); w.heal(); return true; }
  function stand() { if (!sit) return; Object.assign(w.rooms.A, { x: sit.x, z: sit.z }); sit = null; w.pose(null); }
  // ---- карточка ----
  const B = (a, v, x, c = 'secondary', off) => `<button type="button" class="${c}" data-hm="${a}" data-v="${esc(v)}"${off ? ' disabled' : ''}>${x}</button>`, days = (h) => { const ms = h.paid - Date.now(); return ms <= 0 ? t('аренда закончилась') : `${t('оплачено ещё')} ${ms > DAY ? `${Math.floor(ms / DAY)} ${t('дн')} ` : ''}${Math.floor((ms % DAY) / 36e5)} ${t('ч')}`; };
  const facts = (k) => `${t(SIZES[k].n)} · ${SIZES[k].m2} ${t('м²')}`;
  function show(k, q = null) { card = k; cur = q; draw(); return true; }
  function close() { if (!card) return false; card = ''; cur = null; w.el.hidden = true; w.el.replaceChildren(); return true; }
  function draw() {
    if (!card) return; let h = '', b = ''; const h0 = own();
    if (card === 'offer' && cur) { const k = cur.kind, back = refund(); h = '🔑 ' + t('Жильё'); b = `<p><b>${esc(facts(k))}</b><br><small>${esc(t(cur.city))}</small></p><div class="chipset">${w.rooms.on ? '' : B('tour', '', '👀 ' + esc(t('Посмотреть внутри')))}${B('rent', '', `${esc(t('Снять'))} · ${som(SIZES[k].rent, t)} ${esc(t('в сутки'))}`, '')}${B('buy', '', `${esc(t('Купить'))} · ${som(SIZES[k].buy, t)}`)}</div>${h0 ? `<small>${esc(t('Вы переедете из прежнего дома, мебель поедет с вами.'))}${back ? ` ${esc(t('Прежнее жильё продастся за'))} ${som(back, t)}.` : ''}</small><br>` : ''}<small>${esc(t('Деньги и цены игровые.'))}</small>`; }
    else if (card === 'door' && h0) { h = '🏠 ' + t('Мой дом'); b = `<p class="no">${esc(t('Аренда закончилась. Оплатите сутки, чтобы войти. Мебель на месте.'))}</p><div class="chipset">${B('pay', '', `${esc(t('Оплатить сутки'))} · ${som(SIZES[h0.kind].rent, t)}`, '')}${B('leave', '', esc(t('Съехать')))}</div>`; }
    else if (card === 'decor') { h = '🛋 ' + t('Обстановка'); b = Object.entries(SHOP).map(([s, [ic, n, L]]) => `<div class="bigtrrow"><span>${ic} <b>${esc(t(n))}</b></span></div><div class="bigtrlist">${L.map(([id, x, c]) => B('item', id, `${D.items[s] === id ? '✓ ' : ''}${esc(t(x))}${D.own.includes(id) ? '' : ` · ${som(c, t)}`}`, D.items[s] === id ? '' : 'secondary')).join('')}</div>`).join('') + [['wall', 'Стены', WALLS], ['floor', 'Пол', FLOORS]].map(([k, n, L]) => `<div class="bigtrrow"><span><b>${esc(t(n))}</b></span><small>${som(REPAINT, t)}</small></div><div class="bigtrlist">${L.map(([v, x]) => B(k, v, `${D[k] === v ? '✓ ' : ''}${esc(t(x))}`, D[k] === v ? '' : 'secondary')).join('')}</div>`).join(''); }
    else if (card === 'kitchen') { h = '🍳 ' + t('Кухня'); b = `<div class="chipset">${COOK.map(([ic, n, c, , f], i) => B('cook', i, `${ic} ${esc(t(n))} · ${som(c, t)}`, 'secondary', f && !D.items.fridge)).join('')}</div>${D.items.fridge ? '' : `<small>${esc(t('Для готовки нужен холодильник'))}</small>`}`; }
    else if (card === 'table' || card === 'sofa') { h = card === 'sofa' ? '🛋 ' + t('Диван') : '🍽 ' + t('Стол'); b = `<div class="chipset">${D.items.sofa || D.items.table === 'table1' ? B('rest', '', '🪑 ' + esc(t('Сесть')), '') : ''}${B('guests', '', `🍵 ${esc(t('Позвать соседей на чай'))} · ${som(TEA, t)}`)}</div>`; }
    else if (card === 'pc') { h = '🖥 ' + t('Компьютер'); b = `<div class="chipset">${[['messages', '💬 ', 'Сообщения'], ['news', '📰 ', 'Читать новости'], ['video', '🎬 ', 'Смотреть видео в Local'], ['creative', '🎨 ', 'Творчество в Local']].map(([k, i, n]) => B('go', k, i + esc(t(n)))).join('')}</div>`; }
    else return close(); const f = w.el.contains(document.activeElement) ? document.activeElement.dataset : null, top = w.el.scrollTop;
    w.el.innerHTML = `<div class="bigdoorhead"><div><b>${esc(h)}</b></div><button type="button" data-hm="close" aria-label="${esc(t('Закрыть'))}">✕</button></div>${b}`; w.el.hidden = false; w.el.scrollTop = top; if (f?.hm) w.el.querySelector(`[data-hm="${f.hm}"][data-v="${CSS.escape(f.v || '')}"]`)?.focus({ preventScroll: true });
  }
  function act(a, v = '') { const q = cur; if (a === 'close') close(); else if (a === 'tour') enterHome(q, true); else if (a === 'rent' || a === 'buy') { if (w.rooms.own) w.goOut(); take(q, a === 'buy' ? 'own' : 'rent'); } else if (a === 'pay') { if (pay()) { close(); if (!w.rooms.on && at(own(), player) < 6) enterHome(own()); } } else if (a === 'leave') giveUp(); else if (a === 'item') { buyItem(v); draw(); } else if (a === 'wall' || a === 'floor') { paint(a, v); draw(); } else if (a === 'cook') cook(+v); else if (a === 'rest') rest(); else if (a === 'guests') guests(); else if (a === 'go') { close(); w.go(v); } }
  function click(e) { const b = e.target.closest('[data-hm]'); if (!b) return; act(b.dataset.hm, b.dataset.v); if (!card) w.focusGame(); }
  w.el.addEventListener('click', click);
  // ---- подсказка и Enter ----
  const DESK = { kitchen: ['🍳', 'Кухня'], bath: ['🚿', 'Принять душ'], bed: ['🛏', 'Лечь спать'], sofa: ['🛋', 'Диван'], table: ['🍽', 'Стол'], pc: ['🖥', 'Компьютер'] };
  function find() {
    if (busy) return null; if (w.rooms.on) { if (!w.rooms.own) return null; if (sit) return { h: `🚶 ${t('Встать')} · Enter`, act: () => (stand(), true) }; const s = w.rooms.spot; if (s === 'exit') return { h: `🚪 ${t('Выйти на улицу')} · Enter`, act: () => (w.goOut(), true) }; if (tour) return { h: `🔑 ${t('Снять или купить')} · Enter`, act: () => show('offer', tour) }; const k = s === 'desk' && DESK[w.rooms.deskId]; if (k) return { h: `${k[0]} ${t(k[1])} · Enter`, act: () => { const id = w.rooms.deskId; if (id === 'bed') sleep(); else if (id === 'bath') { w.heal(); w.beep(0.15, 300); w.say(`🚿 ${t('Освежились: здоровье полное')}`); } else show(id); return true; } }; return { h: `🛋 ${t('Обставить дом')} · Enter`, act: () => show('decor') }; }
    if (w.inCar() || !w.free()) return null; const h = own(); if (h && at(h, player) < 3.4) return { h: `🏠 ${t(late() ? 'Оплатить аренду' : 'Войти домой')} · Enter`, act: () => (enterHome(h, false), true) }; let q = null, d = 3.4; for (const o of offers) { const l = at(o, player); if (l < d) { d = l; q = o; } } return q ? { h: `🔑 ${t(SIZES[q.kind].n)} · Enter`, act: () => show('offer', q) } : null;
  }
  const api = {
    get data() { return D; }, get offers() { return offers; }, get spot() { return spot; }, get card() { return card; }, get tour() { return tour; }, get sitting() { return !!sit; }, scan, take, pay, giveUp, late, buyItem, paint, act, show, close, guests, sleep, cook, enterHome,
    enter() { if (w.rooms.metro || (card && (w.rooms.own || cur))) return !!card; const s = find(); return s ? !!s.act() || true : false; },
    left() { sit = null; tour = null; close(); w.pose(null); }, // вышли из дома
    tick(dt) {
      if (!w.rooms.on && (scanT -= dt) < 0) { scanT = 2.5; if (!w.inCar() || w.slow()) scan(); boards(); } for (const s of signs.values()) { const q = s.userData.q; s.position.set(q.x - O.x, s.userData.y, q.z - O.z); }
      if ((uiT -= dt) < 0) { uiT = 0.25; if (card) { const q = cur || own(); if (w.rooms.own ? card === 'door' : (card !== 'offer' && card !== 'door') || at(q, player) > 8) close(); else if (w.rooms.own && ['kitchen', 'table', 'sofa', 'pc'].includes(card) && w.rooms.deskId !== card && w.rooms.spot !== 'desk') close(); } spot = find(); const s = spot && !card ? spot.h : ''; w.btn.hidden = !s; if (w.btn.textContent !== s) w.btn.textContent = s; }
    },
    moved() { if (sit) { stand(); } },
    map(g, X, Y, big) { const h = own(); if (!h) return; const x = X(h.x), y = Y(h.z); g.font = `${big ? 20 : 15}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🏠', x, y); g.textAlign = 'left'; },
    /** экран «Дом» в телефоне: P — кнопка телефона, km — расстояние */
    screen(P, km) {
      const h = own(), row = (q, i) => P('hm', `go:${i}`, `<i class="face" style="background:#b45309">🔑</i><span><b>${esc(t(SIZES[q.kind].n))}</b><small>${som(SIZES[q.kind].rent, t)} ${esc(t('в сутки'))} · ${som(SIZES[q.kind].buy, t)}</small></span><small>${km(at(q, player))}</small>`, 'row'); let x = '';
      if (h) x += `<div class="card on"><b>🏠 ${esc(facts(h.kind))}</b><p>${esc(t(h.city))} · ${esc(h.mode === 'own' ? t('своё') : days(h))}</p></div>${P('hm', 'route', `🧭 ${esc(t('Маршрут домой'))} · ${km(at(h, player))}`, 'wide')}${P('hm', 'transit', `🚇 ${esc(t('Домой на транспорте'))}`, 'wide alt')}${h.mode === 'rent' ? P('hm', 'pay', `${esc(t('Оплатить сутки'))} · ${som(SIZES[h.kind].rent, t)}`, 'wide alt') : ''}${at(h, player) < 60 ? P('hm', 'car', `🚗 ${esc(t('Машину к дому'))}`, 'wide alt') : ''}`; else x += `<p>${esc(t('Своего дома пока нет. Снимите или купите жильё рядом, деньги игровые.'))}</p>`;
      const L = w.rooms.on ? [] : [...offers].sort((a, b) => at(a, player) - at(b, player)); x += `<h4>${esc(t('Жильё рядом'))}</h4>${L.map((q) => row(q, `${Math.round(q.x)},${Math.round(q.z)}`)).join('') || `<p>${esc(t(w.rooms.on ? 'Выйдите на улицу, чтобы искать жильё' : 'Рядом ничего нет: поезжайте к жилым домам'))}</p>`}`; if (h) x += P('hm', 'quit', `${esc(t(h.mode === 'own' ? 'Продать жильё' : 'Съехать'))}${h.mode === 'own' ? ` · +${som(refund(), t)}` : ''}`, 'wide alt'); return x;
    },
    phone(v) { const h = own(); if (v.startsWith('go:')) { const q = offers.find((o) => `${Math.round(o.x)},${Math.round(o.z)}` === v.slice(3)); if (q) w.route(q.x, q.z, t(SIZES[q.kind].n)); return true; } if (!h) return false; if (v === 'route') { w.route(h.x, h.z, t('Мой дом')); return true; } if (v === 'transit') { w.transit(h.x, h.z, t('Мой дом')); return true; } if (v === 'pay') { pay(); return false; } if (v === 'quit') { giveUp(); return false; } if (v === 'car') return 'car'; return false; },
    refresh() { if (card) draw(); for (const [k, s] of signs) { w.scene.remove(s); s.material.map?.dispose(); s.material.dispose(); signs.delete(k); } },
    dispose() { running = false; for (const s of signs.values()) { w.scene.remove(s); s.material.map?.dispose(); s.material.dispose(); } signs.clear(); w.el.removeEventListener('click', click); },
  }; return api;
}
