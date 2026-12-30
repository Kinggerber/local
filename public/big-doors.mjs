// Куда можно зайти на «Большой карте»: настоящие банки, магазины, рынки, парки, мечети, церкви, кино, музеи (tools/build-big-doors.py, OSM).
// Места открыты и закрыты по настоящим часам. Деньги игровые, а курс валют в банках — настоящий, Центробанка (cbu.uz). У мечетей и церквей — только сведения и тишина: никаких игр и денег.
import { som, group, CUR, quote, loadRates, rates } from './money.mjs';
const hyp = Math.hypot, DAY = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
// вид → [значок, название, обычные часы, если в карте они не указаны]
export const KINDS = {
  bank: ['🏦', 'Банк', 'Mo-Fr 09:00-17:00'], atm: ['🏧', 'Банкомат', '24/7'], food: ['🛒', 'Продукты', 'Mo-Su 08:00-22:00'], cafe: ['🍽', 'Кафе', 'Mo-Su 09:00-23:00'], shop: ['🛍', 'Магазин', 'Mo-Su 09:00-20:00'], mall: ['🏬', 'Торговый центр', 'Mo-Su 10:00-22:00'], bazaar: ['🧺', 'Базар', 'Mo-Su 07:00-19:00'],
  med: ['💊', 'Аптека', 'Mo-Su 08:00-22:00'], hospital: ['🏥', 'Больница или клиника', '24/7'], hotel: ['🏨', 'Гостиница', '24/7'], beauty: ['💇', 'Салон красоты', 'Mo-Su 10:00-20:00'], auto: ['🔧', 'Автосервис', 'Mo-Su 09:00-19:00'], wash: ['🚿', 'Автомойка', '24/7'], fuel: ['⛽', 'Заправка', '24/7'], drive: ['🎓', 'Автошкола', 'Mo-Sa 09:00-18:00'],
  cinema: ['🎬', 'Кинотеатр', 'Mo-Su 10:00-24:00'], theatre: ['🎭', 'Театр или концертный зал', 'Tu-Su 10:00-20:00'], museum: ['🏛', 'Музей', 'Tu-Su 09:00-17:00'], library: ['📚', 'Библиотека', 'Mo-Sa 09:00-18:00'], fun: ['🎡', 'Развлечения', 'Mo-Su 10:00-23:00'], sport: ['🏟', 'Спорт', 'Mo-Su 07:00-22:00'], park: ['🌳', 'Парк', 'Mo-Su 06:00-23:00'],
  mosque: ['🕌', 'Мечеть', 'Mo-Su 05:00-22:00'], church: ['⛪', 'Церковь', 'Mo-Su 08:00-19:00'], temple: ['🛕', 'Храм', 'Mo-Su 09:00-18:00'], edu: ['🏫', 'Учёба', 'Mo-Sa 08:00-18:00'], gov: ['🏛', 'Госучреждение', 'Mo-Fr 09:00-18:00'], post: ['📮', 'Почта', 'Mo-Sa 09:00-18:00'], police: ['👮', 'Милиция', '24/7'], office: ['🏢', 'Офис', 'Mo-Fr 09:00-18:00'],
};
// «Mo-Fr 09:00-18:00; Sa 10:00-14:00» → для каждого дня недели список [начало, конец] в минутах; непонятное → null
export function parseHours(str) {
  if (!str) return null; const s = String(str).replace(/\s*[–—]\s*/g, '-').replace(/,\s*(?=(Mo|Tu|We|Th|Fr|Sa|Su)\b[^,;]*\d\d?:)/g, ';').trim(), W = Array.from({ length: 7 }, () => []); if (/^24\/7$|^00:00-24:00$/.test(s)) return W.map(() => [[0, 1440]]); let any = false;
  for (let r of s.split(';')) {
    r = r.trim(); if (!r || /^(PH|SH)\b/.test(r)) continue; const m = /^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:\s*-\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:\s*,\s*)?)*)\s*(.*)$/.exec(r), days = new Set(), rest = m[2].trim(); if (/[A-Za-z]/.test(rest.replace(/\b(off|closed)\b/g, ''))) return null;
    for (const q of m[1].split(',')) { const d = /(Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(Mo|Tu|We|Th|Fr|Sa|Su))?/.exec(q); if (!d) continue; let a = DAY.indexOf(d[1]); const b = d[2] ? DAY.indexOf(d[2]) : a; for (let k = 0; k < 7; k++) { days.add(a); if (a === b) break; a = (a + 1) % 7; } } if (!m[1].trim()) for (let d = 0; d < 7; d++) days.add(d);
    if (/off|closed/.test(rest)) { for (const d of days) W[d] = []; any = true; continue; } if (/^24\/7$/.test(rest) || (!rest && days.size)) { for (const d of days) W[d] = [[0, 1440]]; any = true; continue; }
    const T = [...rest.matchAll(/(\d{1,2}):(\d\d)\s*-\s*(\d{1,2}):(\d\d)/g)].map((q) => { const a = +q[1] * 60 + +q[2]; let b = +q[3] * 60 + +q[4]; if (b <= a) b += 1440; return [a, b]; }); if (!T.length) return null; any = true; for (const d of days) W[d] = T;
  }
  return any ? W : null;
}
const hm = (m) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// открыто ли сейчас. d — местное время в полях UTC. → { open, till | from, day: через сколько дней, all: круглосуточно }
export function openAt(W, d) {
  const w = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes(); if (W.every((q) => q.length && q[0][0] === 0 && q[0][1] >= 1440)) return { open: true, all: true };
  for (const [a, b] of W[(w + 6) % 7]) if (m + 1440 < b && m + 1440 >= a) return { open: true, till: hm(b) }; for (const [a, b] of W[w]) if (m >= a && m < b) return { open: true, till: hm(b) };
  for (let k = 0; k < 8; k++) for (const [a] of W[(w + k) % 7]) if (k || a > m) return { open: false, from: hm(a), day: k }; return { open: false, never: true };
}
const MENU = { food: [['💧', 'Вода', 3, 8], ['🫓', 'Лепёшка', 5, 12], ['🍇', 'Фрукты', 12, 25]], cafe: [['🍵', 'Чай', 4, 10], ['🥟', 'Самса', 9, 22], ['🍛', 'Плов', 25, 60]], fun: [['🍿', 'Попкорн', 8, 10]], cinema: [['🍿', 'Попкорн', 8, 10]] }; // значок, что, цена, на сколько минут сил
const RATE = 0.003; // вклад в игровом банке: 0,3 % в день

// w: { O, focus(), player, car, inCar(), solidIn(x,z) → {P,...}|null, nearEdge(x,z,r), solidAt, area(x,z) → {id,x0,z0,title}, time() → Date местное, el (окно), btn, t, say, beep, rules, prayer(lat,lon) , ll(x,z), formula, open(kind, title), go(section), panel(id), orbit(x,z,sec), mark(x,z,title), closeOther() }
export function createDoors(w) {
  const { t } = w, areas = new Map(), S = w.rules.data; let near = null, cur = null, wait = 0;
  const fed = () => (S.fed || 0) > Date.now(), name = (p) => p.n || t(KINDS[p.k][1]), esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function load(a) { if (areas.has(a.id)) return areas.get(a.id); const A = { grid: new Map(), list: [], ready: false }; areas.set(a.id, A); A.job = fetch(`/big/doors-${a.id}.json`).then((r) => (r.ok ? r.json() : [])).catch(() => { areas.delete(a.id); return []; }).then((L) => { for (const [k, x, z, n, h, r, d] of L) { if (!KINDS[k]) continue; const p = { k, x: a.x0 + x / 10, z: a.z0 + z / 10, n: n || '', h: h || 0, r: r || 0, d: d || 0, city: a.title }; A.list.push(p); const R = Math.min(p.r, 500); for (let i = Math.floor((p.x - R) / 64); i <= Math.floor((p.x + R) / 64); i++) for (let j = Math.floor((p.z - R) / 64); j <= Math.floor((p.z + R) / 64); j++) { const c = i + ',' + j; if (!A.grid.has(c)) A.grid.set(c, []); A.grid.get(c).push(p); } } A.ready = true; return A; }); return A; }
  // дверь: точка у стены дома, ближе к улице — место в карте часто стоит посреди здания
  function doorOf(p) {
    if (p.door) return p.door; const s = w.solidIn(p.x, p.z); if (!s) return (p.door = [p.x, p.z]); const e = w.nearEdge(p.x, p.z, 120); let best = [p.x, p.z], bd = 1e9;
    for (let i = 0; i < s.P.length; i++) { const a = s.P[i], b = s.P[(i + 1) % s.P.length], L = hyp(b[0] - a[0], b[1] - a[1]); if (L < 1.5) continue; for (let u = 0.5; u < 1.01; u += 1) { const x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u; for (const k of [1, -1]) { const nx = (-(b[1] - a[1]) / L) * k, nz = ((b[0] - a[0]) / L) * k, ox = x + nx * 1.6, oz = z + nz * 1.6; if (w.solidAt(ox, oz)) continue; const d = hyp(ox - p.x, oz - p.z) + (e ? hyp(ox - e.x, oz - e.z) * 1.5 : 0); if (d < bd) { bd = d; best = [ox, oz]; } } } } return (p.door = best);
  }
  const status = (p) => { let W = parseHours(p.h), guess = false; if (!W) { W = parseHours(KINDS[p.k][2]); guess = true; } return { ...openAt(W, w.time()), guess }; };
  const say = (s) => { if (s.all) return t('Открыто круглосуточно'); if (s.open) return `${t('Открыто до')} ${s.till}`; if (s.never) return t('Закрыто'); return t(s.day === 0 ? 'Закрыто. Откроется сегодня в {h}' : s.day === 1 ? 'Закрыто. Откроется завтра в {h}' : 'Закрыто. Откроется через {n} дн. в {h}').replace('{h}', s.from).replace('{n}', s.day); };
  function find() {
    const f = w.focus(), a = w.area(f.x, f.z); if (!a) return null; const A = load(a); if (!A.ready) return null; const reach = w.inCar() ? 11 : 4.5; let b = null, bd = 1e9; const seen = new Set(); if (w.inCar() && Math.abs(w.car.v) > 4) return null;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const p of A.grid.get(Math.floor(f.x / 64) + i + ',' + (Math.floor(f.z / 64) + j)) || []) { if (seen.has(p)) continue; seen.add(p); if (hyp(p.x - f.x, p.z - f.z) > 90 + p.r) continue; let d; if (p.k === 'park' || p.k === 'bazaar' || (p.r && !w.solidIn(p.x, p.z))) { d = hyp(p.x - f.x, p.z - f.z); if (d > Math.max(reach, p.r * 0.8)) continue; d = 40 + d; } else { const q = doorOf(p); d = hyp(q[0] - f.x, q[1] - f.z); if (d > reach) continue; } if (d < bd) { bd = d; b = p; } } return b;
  }
  const act = (k, icon, text, extra = '') => `<button type="button" class="secondary" data-door="${k}">${icon} ${esc(t(text))}${extra}</button>`;
  function save() { const B = (S.bank ||= { sum: 0, t: Date.now() }), days = Math.min(60, (Date.now() - B.t) / 864e5); if (days > 0) { B.sum *= (1 + RATE) ** days; B.t = Date.now(); } return B; }
  // ---- обмен валюты: курс Центробанка настоящий, деньги игровые ----
  let fx = 'USD', fxN = null; const num = (v, d = 2) => v.toLocaleString('ru-RU', { minimumFractionDigits: v < 100 ? d : 0, maximumFractionDigits: v < 100 ? d : 0 });
  function exchange(p) {
    const R = rates(), F = (S.fx ||= {}); loadRates().then((q) => { if (q && q !== R && cur === p) draw(); else if (!q && cur === p) { const m = w.el.querySelector('[data-fxwait]'); if (m) m.textContent = t('Курс сейчас не пришёл. Откройте банк ещё раз чуть позже.'); } });
    if (!R) return `<h4>💱 ${esc(t('Обмен валюты'))}</h4><small data-fxwait>${esc(t('Узнаю курс Центробанка…'))}</small>`;
    const rows = R.rates.filter((r) => CUR[r.c]).map((r) => { const q = quote(r.rate, name(p)); return `<tr${r.c === fx ? ' class="on"' : ''}><th><button type="button" data-door="cur:${r.c}" aria-pressed="${r.c === fx}" aria-label="${esc(t(CUR[r.c][1]))}">${CUR[r.c][0]} ${r.c}</button></th><td>${num(q.buy)}</td><td>${num(q.sell)}</td><td><small class="${r.diff > 0 ? 'yes' : r.diff < 0 ? 'no' : ''}">${num(r.rate)}${r.diff ? (r.diff > 0 ? ' ▲' : ' ▼') + num(Math.abs(r.diff)) : ''}</small></td><td>${F[r.c] ? group(F[r.c]) : '—'}</td></tr>`; }).join('');
    const r = R.rates.find((q) => q.c === fx) || R.rates[0], q = quote(r.rate, name(p)), L = CUR[r.c][3], n = fxN ?? L[1]; const [y, m, d] = R.date.split('-');
    return `<h4>💱 ${esc(t('Обмен валюты'))}</h4><div class="bigfxwrap"><table class="bigfx"><thead><tr><td></td><td>${esc(t('Покупка'))}</td><td>${esc(t('Продажа'))}</td><td>${esc(t('Курс ЦБ'))}</td><td>${esc(t('У вас'))}</td></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="bigfxrow"><label>${esc(t('Сколько'))}, ${r.c} <input type="number" inputmode="numeric" min="1" step="1" value="${n}" data-fxn></label>${L.map((v) => `<button type="button" class="secondary" data-door="fxn:${v}">${group(v)}</button>`).join('')}</div><p data-fxsum>${fxText(r, q, n)}</p>
      <div class="chipset"><button type="button" data-door="fx:buy">${esc(t('Купить валюту'))}</button><button type="button" class="secondary" data-door="fx:sell">${esc(t('Продать валюту'))}</button></div><small>${esc(t('Курс Центробанка Узбекистана на'))} ${d}.${m}.${y} (cbu.uz). ${esc(t('Покупка — банк берёт валюту у вас, продажа — отдаёт вам. Деньги игровые.'))}</small>`;
  }
  const fxText = (r, q, n) => `${esc(t('Купить'))} ${group(n)} ${r.c}: <b>${som((n * q.sell) / 1000, t)}</b> · ${esc(t('Продать'))}: <b>${som((n * q.buy) / 1000, t)}</b>`;
  const fxCount = () => { const v = Math.floor(Number(w.el.querySelector('[data-fxn]')?.value)); return v > 0 && v <= 1e7 ? v : 0; };
  function trade(p, side) {
    const r = rates()?.rates.find((q) => q.c === fx), n = fxCount(); if (!r) return; if (!n) return w.say(t('Введите сумму целым числом')); fxN = n; const q = quote(r.rate, name(p)), F = (S.fx ||= {});
    if (side === 'buy') { const c = (n * q.sell) / 1000; if (!w.rules.spend(Math.ceil(c * 1000) / 1000)) return w.say(t('Не хватает денег')); F[fx] = (F[fx] || 0) + n; w.say(`💱 +${group(n)} ${fx} · −${som(c, t)}`); }
    else { if ((F[fx] || 0) < n) return w.say(t('У вас столько нет')); F[fx] -= n; const c = Math.floor(n * q.buy) / 1000; w.rules.earn(c); w.say(`💱 −${group(n)} ${fx} · +${som(c, t)}`); } w.rules.save(); w.beep(0.2, 990);
  }
  function inside(p) {
    const k = p.k, C = S.coins, out = [], menu = (id) => (MENU[id] || []).map(([ic, n, c], i) => `<button type="button" class="secondary" data-door="eat:${id}:${i}"${C < c ? ' disabled' : ''}>${ic} ${esc(t(n))} · ${som(c, t)}</button>`).join('');
    if (k === 'bank' || k === 'atm') { const B = save(), n = (x) => som(x, t); out.push(`<p>${esc(t('На вкладе'))}: <b data-m="bank">${n(B.sum)}</b><br>${esc(t('с собой'))}: <b data-m="cash">${n(C)}</b></p><div class="chipset">${[100, 500].map((q) => `<button type="button" class="secondary" data-door="put:${q}"${C < q ? ' disabled' : ''}>⬇ ${n(q)}</button>`).join('')}<button type="button" class="secondary" data-door="put:all"${C < 1 ? ' disabled' : ''}>⬇ ${esc(t('Всё'))}</button>${[100, 500].map((q) => `<button type="button" class="secondary" data-door="get:${q}"${B.sum < q ? ' disabled' : ''}>⬆ ${n(q)}</button>`).join('')}<button type="button" class="secondary" data-door="get:all"${B.sum < 1 ? ' disabled' : ''}>⬆ ${esc(t('Всё'))}</button></div><small>⬇ ${esc(t('положить'))} · ⬆ ${esc(t('снять'))} · ${esc(t('0,3 % в день, деньги игровые'))}</small>`); if (k === 'bank') out.push(exchange(p)); }
    if (MENU[k]) out.push(`<div class="chipset">${menu(k)}</div>${k === 'food' || k === 'cafe' ? `<small>${esc(t(fed() ? 'Вы сыты: бегаете быстрее' : 'Поешьте — будете бегать быстрее'))}</small>` : ''}`);
    if (['mall', 'bazaar', 'shop'].includes(k)) out.push(`<div class="chipset">${act('open:bazaar', '🚀', 'Торговые ряды Rocket')}</div>`);
    if (['mall', 'bazaar', 'museum'].includes(k) || p.d === 'gift') { const has = (S.gifts ||= []).includes(p.city); out.push(`<div class="chipset"><button type="button" class="secondary" data-door="gift"${has || C < 40 ? ' disabled' : ''}>🎁 ${esc(t('Сувенир из города'))} · ${has ? '✓' : som(40, t)}</button></div><small>${esc(t('Собрано сувениров'))}: ${S.gifts.length} / 15</small>`); }
    if (k === 'mall') out.push(`<div class="chipset">${menu('cafe')}</div>`);
    if (k === 'cinema') out.push(`<div class="chipset">${act('go:video', '🎬', 'Смотреть видео в Local')}</div>`);
    if (k === 'theatre') out.push(`<div class="chipset">${act('go:creative', '🎨', 'Творчество в Local')}${act('go:events', '📅', 'События')}</div>`);
    if (k === 'museum') out.push(`<div class="chipset">${act('go:creative', '🎨', 'Творчество в Local')}</div>`);
    if (k === 'library') out.push(`<div class="chipset">${act('go:news', '📰', 'Читать новости')}</div>`); if (k === 'edu') out.push(`<div class="chipset">${act('go:arena', '⚔️', 'Потренироваться на «Арене»')}</div>`);
    if (k === 'office') out.push(`<div class="chipset">${act('go:career', '💼', 'Карьера в Local')}</div>`); if (k === 'post') out.push(`<div class="chipset">${act('go:messages', '💬', 'Сообщения')}</div>`);
    if (k === 'fun') out.push(`<div class="chipset"><button type="button" class="secondary" data-door="orbit"${C < 15 ? ' disabled' : ''}>🎡 ${esc(t('Посмотреть город с высоты'))} · ${som(15, t)}</button>${act('go:arena', '⚔️', 'Сыграть на «Арене»')}</div>`);
    if (k === 'sport' && w.rooms?.on) out.push(`<p>🥊 ${esc(t('Спарринг на ринге: без взноса, с призом за победу'))}</p><div class="chipset">${[['Новичок', 60], ['Любитель', 150], ['Мастер', 350]].map(([n, c], i) => `<button type="button" class="secondary" data-door="spar:${i}">${esc(t(n))} · +${som(c, t)}</button>`).join('')}</div>`);
    if (k === 'sport') out.push(`<div class="chipset"><button type="button" class="secondary" data-door="train"${C < 10 ? ' disabled' : ''}>🏃 ${esc(t('Тренировка'))} · ${som(10, t)}</button></div>`);
    if (k === 'hotel') out.push(`<div class="chipset"><button type="button" class="secondary" data-door="rest"${C < 60 ? ' disabled' : ''}>🛏 ${esc(t('Отдохнуть'))} · ${som(60, t)}</button></div>`);
    if (k === 'park') { const F = w.formula.tracks.find((q) => q.P.some((c, i) => i % 6 === 0 && hyp(c[0] - p.x, c[1] - p.z) < p.r * 1.1)); out.push(`<div class="chipset">${act('sit', '🪑', 'Отдохнуть в тени')}${F ? `<button type="button" class="secondary" data-door="fx:${F.id}">🏎 ${esc(t('Трасса Formula X'))}</button>` : ''}</div>`); }
    if (k === 'mosque') { const T = w.prayer(p.x, p.z); if (T) out.push(`<p>${esc(t('Время намаза здесь сегодня'))}</p><div class="bigpray">${T.map(([n, v, nx]) => `<span${nx ? ' class="on"' : ''}><small>${esc(t(n))}</small><b>${v}</b></span>`).join('')}</div><small>${esc(t('Расчёт по солнцу. Точное время уточняйте в самой мечети.'))}</small>`); out.push(`<p>${esc(t('Перед входом снимите обувь, говорите тихо.'))}</p>`); }
    if (k === 'church' || k === 'temple') out.push(`<small>${esc(t('Говорите тихо и не мешайте тем, кто молится. Время служб узнавайте на месте.'))}</small>`);
    if (k === 'hospital' || k === 'med') out.push(`<p>🚑 ${esc(t('Скорая помощь'))}: <b>103</b></p><small>${esc(t('Это настоящий номер для Узбекистана.'))}</small>`);
    if (k === 'police' || k === 'gov') { const F = S.fines.filter((f) => !f.paid), sum = F.reduce((a, f) => a + f.sum, 0); if (k === 'police') out.push(`<p>👮 ${esc(t('Милиция'))}: <b>102</b></p>`); out.push(F.length ? `<div class="chipset"><button type="button" class="secondary" data-door="fines"${C < sum ? ' disabled' : ''}>📄 ${esc(t('Оплатить все игровые штрафы'))} · ${som(sum, t)}</button></div>` : `<small>${esc(t('Игровых штрафов у вас нет'))}</small>`); }
    if (['auto', 'wash', 'fuel'].includes(k)) out.push(`<div class="chipset">${act('panel:bigWork', '🔧', 'Улучшить машину')}${act('panel:bigGarage', '🚗', 'Гараж')}</div>`); if (k === 'drive') out.push(`<div class="chipset">${act('panel:bigRules', '🎓', 'Экзамен на права')}</div>`);
    if (k === 'beauty') out.push(`<div class="chipset">${act('go:world', '💇', 'Изменить облик')}</div>`);
    return out.join('');
  }
  function draw() { if (!cur) return; const p = cur, s = status(p), [ic, kn] = KINDS[p.k]; w.el.innerHTML = `<div class="bigdoorhead"><div><b>${ic} ${esc(name(p))}</b><small>${p.n ? esc(t(kn)) + ' · ' : ''}${esc(t(p.city))}</small></div><button type="button" data-door="close" aria-label="${esc(t('Закрыть'))}">✕</button></div><p class="${s.open ? 'yes' : 'no'}">${s.open ? '🟢' : '🔴'} ${esc(say(s))}${s.guess ? ` <small>(${esc(t('часы примерные'))})</small>` : ''}</p>${s.open && w.rooms?.has(p.k) && !w.rooms.on ? `<div class="chipset">${act('in', '🚪', 'Зайти внутрь')}</div>` : ''}${s.open || ['hospital', 'police'].includes(p.k) ? inside(p) : `<small>${esc(t('Приходите, когда откроется: здесь всё по настоящим часам.'))}</small>`}`; w.el.hidden = false; }
  function open(p = near) { if (!p) return false; w.closeOther(); cur = p; w.car.v = 0; draw(); return true; }
  function close() { if (!cur) return false; cur = null; w.el.hidden = true; w.el.innerHTML = ''; return true; }
  const power = (min) => { S.fed = Math.max(Date.now(), S.fed || 0) + min * 60e3; };
  function click(e) {
    const b = e.target.closest('[data-door]'); if (!b || !cur) return; const [a, v, i] = b.dataset.door.split(':'), p = cur; if (a === 'close') { close(); return w.focusGame(); } if (!status(p).open && a !== 'fines') return draw();
    if (a === 'in') { close(); return w.goIn(p); } if (a === 'spar') { close(); w.spar(+v); return w.focusGame(); }
    if (a === 'put' || a === 'get') { const B = save(), n = a === 'put' ? (v === 'all' ? S.coins : +v) : v === 'all' ? Math.floor(B.sum * 1000) / 1000 : +v; if (n > 0 && (a === 'put' ? w.rules.spend(n) : B.sum >= n)) { if (a === 'put') B.sum += n; else { B.sum -= n; w.rules.earn(n); } w.rules.save(); w.beep(0.2, 990); } }
    else if (a === 'cur') { fx = v; fxN = null; } else if (a === 'fxn') fxN = +v; else if (a === 'fx' && (v === 'buy' || v === 'sell')) trade(p, v);
    else if (a === 'eat') { const q = MENU[v]?.[+i]; if (q && w.rules.spend(q[2])) { power(q[3]); w.rules.save(); w.say(`${q[0]} ${t(q[1])} — ${t('приятного аппетита!')}`); } }
    else if (a === 'gift') { S.gifts ||= []; if (!S.gifts.includes(p.city) && w.rules.spend(40)) { S.gifts.push(p.city); w.rules.save(); w.say(`🎁 ${t('Сувенир из города')}: ${t(p.city)}`); if (S.gifts.length === 15) { w.rules.earn(2000); w.say('🏆 ' + t('Собраны сувениры всех 15 городов! +2 000 000 сумов')); } } }
    else if (a === 'train') { if (w.rules.spend(10)) { power(30); w.rules.save(); w.say('🏃 ' + t('Отличная тренировка: бегаете быстрее')); } } else if (a === 'rest') { if (w.rules.spend(60)) { power(120); w.rules.save(); w.say('🛏 ' + t('Вы отдохнули')); } } else if (a === 'sit') { power(5); w.say('🌳 ' + t('Вы отдохнули')); close(); return w.focusGame(); }
    else if (a === 'orbit') { if (w.rules.spend(15)) { close(); w.orbit(p.x, p.z, 24); return; } } else if (a === 'fines') { const F = S.fines.filter((f) => !f.paid); if (F.length && w.rules.spend(F.reduce((q, f) => q + f.sum, 0))) { for (const f of F) f.paid = true; w.rules.save(); w.say('✅ ' + t('Штрафы оплачены')); } }
    else if (a === 'fx') { close(); return w.formula.trial(v); } else if (a === 'open') { const n = name(p); close(); return w.open(v, n); } else if (a === 'go') { close(); return w.go(v); } else if (a === 'panel') { close(); return w.panel(v); }
    draw();
  }
  w.el.addEventListener('click', click); w.el.addEventListener('input', (e) => { const r = cur && e.target.matches('[data-fxn]') && rates()?.rates.find((q) => q.c === fx); if (r) { fxN = fxCount() || null; w.el.querySelector('[data-fxsum]').innerHTML = fxText(r, quote(r.rate, name(cur)), fxCount()); } });
  const api = {
    // тихие места: у мечети, церкви и больницы не дерутся
    calmNear(r = 80) { const f = w.focus(), a = w.area(f.x, f.z), A = a && load(a); if (!A?.ready) return false; for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) for (const p of A.grid.get(Math.floor(f.x / 64) + i + ',' + (Math.floor(f.z / 64) + j)) || []) if (['mosque', 'church', 'temple', 'hospital'].includes(p.k) && hyp(p.x - f.x, p.z - f.z) < r) return true; return false; },
    tick(dt) { if ((wait -= dt) > 0) return; wait = 0.3; if (w.rooms?.metro || w.rooms?.own) { if (cur) close(); w.btn.hidden = true; return; } if (w.rooms?.on) { const q = w.rooms.spot; if (cur && q !== 'desk') close(); const s = cur || w.fighting() ? '' : q === 'desk' ? `${KINDS[w.rooms.place.k][0]} ${t('Подойти')} · Enter` : q === 'exit' ? `🚪 ${t('Выйти на улицу')} · Enter` : ''; w.btn.hidden = !s; if (w.btn.textContent !== s) w.btn.textContent = s; return; } if (cur) { const f = w.focus(), q = cur.door || [cur.x, cur.z]; if (hyp(q[0] - f.x, q[1] - f.z) > 25 + cur.r * 1.1) close(); } const n = w.quiet() ? find() : null; if (n !== near || w.btn.hidden === !!n) { near = n; } const f = w.formula.on || cur ? null : w.formula.near(w.focus()); api.fx = f; const s = cur ? '' : f ? `🏎 ${t('Трасса Formula X')}: ${t(f.n)} · Enter` : near ? `${KINDS[near.k][0]} ${name(near)}${status(near).open ? '' : ' · ' + t('закрыто')} · Enter` : ''; w.btn.hidden = !s; if (w.btn.textContent !== s) w.btn.textContent = s; },
    enter() { if (cur || w.rooms?.metro || w.rooms?.own) return false; if (w.rooms?.on) { const q = w.rooms.spot; if (q === 'desk') return open(w.rooms.place); if (q === 'exit') { w.goOut(); return true; } return false; } if (api.fx) { w.formula.trial(api.fx.id); return true; } if (near && !w.inCar() && w.rooms?.has(near.k) && status(near).open) return w.goIn(near); return open(); }, close, kinds: KINDS, name, open, get near() { return near; }, get cur() { return cur; }, fed, power(min) { power(min); w.rules.save(); }, status, doorOf, draw,
    // ближайшее место нужного вида: для «Куда пойти»
    async nearest(k, n = 1, onlyOpen = true) { const f = w.focus(), a = w.area(f.x, f.z); if (!a) return []; const A = load(a); await A.job; return A.list.filter((p) => p.k === k && (!onlyOpen || status(p).open)).map((p) => ({ ...p, p, d: hyp(p.x - f.x, p.z - f.z) })).sort((x, y) => x.d - y.d).slice(0, n); },
  }; return api;
}
