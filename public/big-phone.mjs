// Телефон на «Большой карте»: чаты героев и тех, кто рядом, звонки, места, такси, гараж, кошелёк, камера, задания.
// Прочитанное и «Не беспокоить» — только в этом браузере (pb_big_phone). Снимки живут в памяти страницы.
import { som } from './money.mjs';
import { CARS } from './autos.mjs';
import { FINES } from './big-rules.mjs';
import { WHO } from './big-story-data.mjs';
import { CALLS, MSGS, IDLE, CAR, BUSY, P } from './big-phone-data.mjs';
const KEY = 'pb_big_phone', APPS = [['chats', '💬', '#16a34a'], ['calls', '📞', '#0ea5e9'], ['map', '🧭', '#f59e0b'], ['transit', '🚇', '#1d4fa3'], ['flat', '🏠', '#b45309'], ['taxi', '🚕', '#ca8a04'], ['friends', '👥', '#9333ea'], ['garage', '🚗', '#475569'], ['wallet', '💵', '#0f766e'], ['camera', '📷', '#be185d'], ['story', '🎬', '#b45309']];
export const taxiFare = (m) => Math.round(20 + (m / 1000) * 8);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// w: { el, btn, lang(), t, say, beep, story, work, rules, places(), cities(), route, teleport, taxiBusy(), bringCar(), snapshot, setCar, myCar, peers(), meet, follow, unfollow, following(), openMap, focus(), inCar(), moving(), riding(), chat(), send(text), online(), quiet(), view() }
export function createPhone(w) {
  const L = (a) => a[w.lang() === 'uz' ? 1 : w.lang() === 'en' ? 2 : 0], T = (k) => L(P[k]), el = w.el;
  let S = { read: {}, dnd: false, missed: [] }; try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.read) S = { read: { ...s.read }, dnd: !!s.dnd, missed: (Array.isArray(s.missed) ? s.missed : []).filter((x) => CALLS[x]) }; } catch { /* нет записи */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* хранилище закрыто */ } };
  let open = false, app = '', arg = '', call = null, idle = 0, ring = 0, uiT = 0, html = '', photos = [], seenNear = 0, note = '', offered = new Set(), going = false, spoke = '';
  const done = () => w.story.data.done, flag = (v) => { if (v === undefined) return true; const [k, x] = Array.isArray(v) ? v : ['help', v]; return !!w.story.data.flags[k] === x; };
  const mails = (who) => MSGS.filter((m) => m[1] === who && (!m[0] || done().includes(m[0])) && flag(m[5])), people = () => Object.keys(IDLE).filter((k) => mails(k).length), unread = (who) => Math.max(0, mails(who).length - (S.read[who] || 0));
  const next = () => w.story.list().find((m) => m.open && !m.done), nearNew = () => Math.max(0, w.chat().total - seenNear), badge = (a) => (a === 'chats' ? people().reduce((n, k) => n + unread(k), 0) + nearNew() : a === 'calls' ? S.missed.length : a === 'wallet' ? w.rules.data.fines.filter((f) => !f.paid).length : 0);
  const km = (d) => (d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(d < 20000 ? 1 : 0)} km`), dist = (q) => { const c = w.focus(); return Math.hypot(q.x - c.x, q.z - c.z); };
  const face = (k, c = '') => `<i class="face ${c}" style="background:${WHO[k].c}">${esc(L(WHO[k].n)[0])}</i>`, B = (a, v, x, c = '', off = false) => `<button type="button" data-ph="${a}" data-v="${esc(v)}"${c ? ` class="${c}"` : ''}${off ? ' disabled' : ''}>${x}</button>`;
  function spots() { const L0 = w.places().map((q) => ({ ...q, d: dist(q) })).sort((a, b) => a.d - b.d); return L0; }
  const SCREENS = {
    chats() {
      if (arg === 'near') { const C = w.chat(); seenNear = C.total; return !w.online() ? `<p>${esc(T('solo'))}</p>` : `<div class="msgs">${C.list.map((m) => `<p class="${m.me ? 'my' : ''}">${m.me ? '' : `<b>${esc(m.h)}</b>`}${esc(m.x)}</p>`).join('') || `<small>${esc(T('nearNote'))}</small>`}</div><form data-phsay><input maxlength="140" placeholder="${esc(T('write'))}" aria-label="${esc(T('write'))}" autocomplete="off"><button aria-label="${esc(T('send'))}">➤</button></form>`; }
      if (arg) { const M = mails(arg); if (S.read[arg] !== M.length) { S.read[arg] = M.length; save(); } const n = next(), c = n && CALLS[n.id]; return `<div class="msgs">${M.map((m) => `<p>${esc(L(m.slice(2, 5)))}</p>`).join('')}</div>${c && c[0] === arg && !w.story.on ? B('mission', n.id, `🎬 ${esc(T('go'))}: ${esc(n.title)}`, 'wide') : ''}${B('dial', arg, `📞 ${esc(T('call'))}`, 'wide alt')}`; }
      const C = w.chat(); return `${people().map((k) => { const m = mails(k).at(-1), u = unread(k); return B('chat', k, `${face(k)}<span><b>${esc(L(WHO[k].n))}</b><small>${esc(L(m.slice(2, 5)))}</small></span>${u ? `<em>${u}</em>` : ''}`, 'row'); }).join('')}${B('chat', 'near', `<i class="face" style="background:#9333ea">👥</i><span><b>${esc(T('near'))}</b><small>${esc(C.list.at(-1) ? `${C.list.at(-1).h}: ${C.list.at(-1).x}` : T('empty'))}</small></span>${nearNew() ? `<em>${nearNew()}</em>` : ''}`, 'row')}`;
    },
    calls() { return `${S.missed.map((id) => B('dial', CALLS[id][0], `${face(CALLS[id][0])}<span><b>${esc(L(WHO[CALLS[id][0]].n))}</b><small class="red">${esc(T('missed'))}</small></span>📞`, 'row')).join('')}${people().map((k) => B('dial', k, `${face(k)}<span><b>${esc(L(WHO[k].n))}</b><small>${esc(L(WHO[k].role))}</small></span>📞`, 'row')).join('')}${B('dnd', '', `${S.dnd ? '🔕 ✓' : '🔔'} ${esc(T('dnd'))}`, 'wide alt')}`; },
    map() { const A = spots(), c = w.cities().map((q) => ({ ...q, d: dist(q) })).sort((a, b) => a.d - b.d); return `${B('bigmap', '', `🗺 ${esc(T('open'))}`, 'wide')}<h4>${esc(T('here'))}</h4>${A.filter((q) => q.d < 30000).slice(0, 12).map((q) => B('route', q.key, `<span><b>${esc(q.title)}</b></span><small>${km(q.d)}</small>`, 'row')).join('') || `<p>${esc(T('empty'))}</p>`}<h4>${esc(T('cities'))}</h4>${c.slice(0, 14).map((q) => B('city', q.key, `<span><b>${esc(q.name)}</b></span><small>${km(q.d)}</small>`, 'row')).join('')}`; },
    taxi() {
      const W = w.work, lic = w.rules.data.practice, A = spots().filter((q) => q.d > 500 && q.d < 30000).slice(0, 12); return `<h4>${esc(T('order'))}</h4><p>${esc(T('orderNote'))}</p>${A.map((q) => B('taxi', q.key, `<span><b>${esc(q.title)}</b><small>${km(q.d)}</small></span><b>${som(taxiFare(q.d), w.t)}</b>`, 'row', going)).join('') || `<p>${esc(T('empty'))}</p>`}
      <h4>${esc(T('work'))}</h4>${W.kind ? `<p>${esc(W.line() || '…')}</p>${B('shift', 'stop', esc(T('wStop')), 'wide alt')}` : lic ? B('shift', 'taxi', `🚕 ${esc(T('wTaxi'))}`, 'wide') + B('shift', 'cargo', `📦 ${esc(T('wCargo'))}`, 'wide alt') : `<p>${esc(T('noLic'))}</p>`}`;
    },
    transit() {
      const X = w.transit(), N = X.near(), tr = X.trip, RL = (w.rail?.()?.stations() || []).slice(0, N ? 3 : 8), rl = RL.length ? `<h4>${esc(T('trRail'))}</h4>${RL.map((q) => B('tr', `rl:${q.i}`, `<i class="face" style="background:#7a2430">🚉</i><span><b>${esc(q.name)}</b><small>${esc(T('trBoard'))}</small></span><small>${km(q.d)}</small>`, 'row')).join('')}` : ''; if (!N) return `${rl}<p>${esc(T('trNone'))}</p>`; if (N === 'wait') return `${rl}<p>${esc(T('trWait'))}</p>`;
      return `${tr ? B('tr', 'end', `✕ ${esc(T('trEnd'))}: ${esc(tr.title)}`, 'wide alt') : ''}${N.metro ? B('tr', 'scheme', `🗺 ${esc(T('trScheme'))}`, 'wide') : ''}<h4>${esc(T('here'))}</h4>${N.stations.map((s) => B('tr', `st:${s.i}`, `<i class="face" style="background:${s.c}">М</i><span><b>${esc(s.name)}</b><small>${esc(T('trLine'))} ${esc(s.id)}</small></span><small>${km(s.d)}</small>`, 'row')).join('')}${N.stops.map((s) => B('tr', `sp:${s.i}`, `<i class="face" style="background:#1f8a4c">🚏</i><span><b>${esc(s.name)}</b><small>🚌 ${esc(s.routes)}</small></span><small>${km(s.d)}</small>`, 'row')).join('')}<h4>${esc(T('trWhere'))}</h4>${spots().filter((q) => q.d > 700 && q.d < 40000).slice(0, 14).map((q) => B('tr', `to:${q.key}`, `<span><b>${esc(q.title)}</b></span><small>${km(q.d)}</small>`, 'row')).join('')}${rl}<small>${esc(T('trNote'))}</small>`;
    },
    flat() { return w.home().screen(B, km); },
    friends() { if (!w.online()) return `<p>${esc(T('solo'))}</p>`; const A = w.peers().sort((a, b) => a.dist - b.dist).slice(0, 20), f = w.following(); return A.map((p) => `<div class="card"><b>${p.ride ? '💺' : p.car ? '🚗' : '🚶'} ${esc(p.handle)}</b> <small>${km(p.dist)}</small><div>${B('meet', p.id, esc(T('meet')))}${B('follow', p.id, esc(T(f === p.id ? 'unfollow' : 'follow')), 'alt')}</div></div>`).join('') || `<p>${esc(T('empty'))}</p>`; },
    garage() { const me = w.myCar(); return `${w.inCar() ? '' : B('bring', '', `🔧 ${esc(T('bring'))}`, 'wide')}${CARS.map((c) => B('car', c.id, `<span><b>${esc(c.name)}</b><small>${Math.round(c.vmax * (c.vmax < 100 ? 3.6 : 1))} km/h</small></span>${c.id === me.id ? '✓' : ''}`, `row${c.id === me.id ? ' on' : ''}`)).join('')}`; },
    wallet() { const D = w.rules.data, F = D.fines.map((f, i) => ({ ...f, i })).filter((f) => !f.paid).reverse(); return `<div class="big">${som(D.coins, w.t)}</div><p>${esc(T('trips'))}: <b>${D.work?.trips || 0}</b> · ${esc(T('km'))}: <b>${D.km.toFixed(1)} km</b></p><h4>${esc(T('fines'))}</h4>${F.slice(0, 20).map((f) => `<div class="card"><b>${esc(w.t(FINES[f.kind]?.[0] || ''))}</b> <small>${som(f.sum, w.t)}</small><div>${B('pay', f.i, esc(T('pay')))}</div></div>`).join('') || `<p>${esc(T('noFines'))}</p>`}<small>${esc(T('game'))}</small>`; },
    camera() { return `${B('shoot', '', `📷 ${esc(T('shoot'))}`, 'wide')}<small>${esc(T('photoNote'))}</small>${photos.map((p, i) => `<figure><img src="${p}" alt=""><a href="${p}" download="local-photo-${i + 1}.jpg">⬇ ${esc(T('save'))}</a></figure>`).join('')}`; },
    story() { return w.story.list().map((m) => `${m.chapter ? `<h4>${esc(m.chapter)}</h4>` : ''}<div class="card${m.now ? ' on' : ''}"><b>${m.done ? '✓ ' : m.open ? '' : '🔒 '}${esc(m.title)}</b>${m.now ? `<p>${esc(w.story.goal())}</p><div>${B('mission', 'stop', esc(T('stop')), 'alt')}</div>` : m.open ? `<div>${B('mission', m.id, esc(T(m.done ? 'again' : 'start')), m.done ? 'alt' : '')}</div>` : ''}</div>`).join(''); },
  };
  const clock = () => { const d = new Date(); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function draw(force) {
    const line = call?.state === 'talk' ? `${call.who}|${call.text}` : ''; if (line !== spoke) { spoke = line; if (line) w.voice.say(call.who, call.text, 'phone'); else w.voice.stop('phone'); }
    paint(force); // экран может отметить сообщения прочитанными, поэтому счётчик — после него
    const n = APPS.reduce((s, a) => s + badge(a[0]), 0), b = w.btn.querySelector('em'), bt = n ? String(n > 99 ? '99+' : n) : ''; if (b.textContent !== bt) b.textContent = bt; b.hidden = !n; w.btn.setAttribute('aria-label', T('phone'));
  }
  function paint(force) {
    const show = open || !!call; if (el.hidden === show) el.hidden = !show; el.classList.toggle('peek', !open && !!call); if (!show) { if (html) { html = ''; el.replaceChildren(); } return; }
    if (!force && el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.value) return;
    let x; if (call) { const c = call; x = `<div class="ring ${c.state}">${face(c.who, 'xl')}<b>${esc(L(WHO[c.who].n))}</b><small>${esc(c.state === 'in' ? T('rings') : L(WHO[c.who].role))}</small>${c.state === 'talk' ? `<p>${esc(c.text)}</p>` : ''}<div>${c.state === 'in' ? B('take', '', `📞 ${esc(T('take'))}`, 'ok') + B('drop', '', `✕ ${esc(T('no'))}`, 'bad') : (c.bring ? B('bring', '', `🔧 ${esc(T('bring'))}`, 'ok') : '') + (c.id ? B('mission', c.id, `🎬 ${esc(T('go'))}`, 'ok') : '') + B('hang', '', esc(T('end')), 'bad')}</div></div>`; }
    else if (!app) x = `<div class="apps">${APPS.map(([a, i, c]) => { const k = badge(a); return B('app', a, `<i style="background:${c}">${i}</i><span>${esc(T(a))}</span>${k ? `<em>${k}</em>` : ''}`); }).join('')}</div>`; else x = `<div class="scr">${note ? `<p class="note">${esc(note)}</p>` : ''}${SCREENS[app]()}</div>`;
    const title = app && !call ? (arg === 'near' ? T('near') : arg && app === 'chats' ? L(WHO[arg].n) : T(app)) : ''; x = `<header><span>${clock()}</span><span>${som(w.rules.data.coins, w.t)}</span>${open ? B('close', '', '✕', 'x') : ''}</header>${title ? `<div class="bar">${B('back', '', '‹', 'x')}<b>${esc(title)}</b></div>` : ''}${x}`;
    x = x.replace(/data-ph="close" data-v=""/, `$& aria-label="${esc(T('close'))}"`).replace(/data-ph="back" data-v=""/, `$& aria-label="${esc(T('back'))}"`);
    if (x === html) return; html = x; const sc = el.querySelector('.scr')?.scrollTop || 0, key = `${app}/${arg}`, same = el.dataset.at === key, act = el.contains(document.activeElement) ? document.activeElement : null, foc = act?.tagName === 'INPUT' ? 'input' : act?.dataset.ph ? `[data-ph="${act.dataset.ph}"][data-v="${CSS.escape(act.dataset.v)}"]` : ''; el.dataset.at = key; el.innerHTML = x; // перерисовка не теряет прокрутку и выбранную кнопку
    const s2 = el.querySelector('.scr'); if (s2) s2.scrollTop = same ? sc : 0; const m = el.querySelector('.msgs'); if (m) m.scrollTop = m.scrollHeight; if (foc && (same || foc === 'input')) el.querySelector(foc)?.focus({ preventScroll: true });
  }
  const tell = (x) => { note = x; draw(true); };
  function toggle(on = !open) { if (on && w.story.talking) return; open = on; app = arg = note = ''; if (on) w.beep(0.15, 660); else if (el.contains(document.activeElement)) w.view().focus({ preventScroll: true }); draw(true); }
  function go(a, v = '') { open = true; app = a; arg = v; note = ''; draw(true); }
  function talkTo(who) { // звоните вы: по делу, если оно есть
    const n = next(), c = n && CALLS[n.id], ok = c && c[0] === who && !w.story.on; if (ok) S.missed = S.missed.filter((x) => x !== n.id); else S.missed = S.missed.filter((x) => CALLS[x][0] !== who); save();
    const bring = who === 'usto' && !w.inCar(); call = { who, state: 'talk', id: ok ? n.id : null, bring, text: w.story.on ? `${L(BUSY)} ${w.story.goal()}` : ok ? L(c.slice(1)) : L(IDLE[who]) }; open = true; w.beep(0.2, 700); draw(true);
  }
  function hang(missed) { if (!call) return; if (missed && call.id && !S.missed.includes(call.id)) { S.missed.push(call.id); save(); } call = null; idle = 0; draw(true); }
  function mission(id) { call = null; if (id === 'stop') w.story.stop(); else { S.missed = S.missed.filter((x) => x !== id); save(); if (w.story.start(id)) toggle(false); } draw(true); }
  async function taxi(q) {
    if (going) return; if (w.taxiBusy()) return tell(T('busy')); if (w.riding()) return tell(T('ride')); if (w.moving()) return tell(T('stopFirst')); const c = taxiFare(dist(q)); if (!w.rules.spend(c)) return tell(T('poor')); going = true; draw(true); let ok = false; try { ok = await w.teleport(q.x, q.z); } catch (e) { console.warn('такси:', e.message); }
    going = false; if (!ok) w.rules.earn(c); else { w.say(`🚕 ${q.title} · −${som(c, w.t)}`); toggle(false); } draw(true);
  }
  function bring() { const r = w.riding() ? 'ride' : w.bringCar(); if (r === true) { call = null; w.beep(0.4, 420); w.say('🔧 ' + L(CAR)); toggle(false); } else if (call) { call.text = T(r); draw(true); } else tell(T(r)); }
  function click(e) {
    const b = e.target.closest('[data-ph]'); if (!b) return; const a = b.dataset.ph, v = b.dataset.v; note = ''; const spot = () => w.places().find((q) => q.key === v);
    if (a === 'app') go(v); else if (a === 'close') { if (call) hang(call.state === 'in'); toggle(false); } else if (a === 'back') { if (arg) go(app); else toggle(true); } else if (a === 'chat') go('chats', v); else if (a === 'dial') talkTo(v); else if (a === 'dnd') { S.dnd = !S.dnd; save(); draw(true); }
    else if (a === 'take') { if (call) { call.state = 'talk'; open = true; draw(true); } } else if (a === 'drop') hang(true); else if (a === 'hang') hang(); else if (a === 'mission') mission(v); else if (a === 'bring') bring(); else if (a === 'bigmap') { toggle(false); w.openMap(); }
    else if (a === 'route') { const q = spot(); if (q) { w.route(q.x, q.z, q.title); toggle(false); } } else if (a === 'city') { const q = w.cities().find((c) => c.key === v); if (q) { w.route(q.x, q.z, q.name); toggle(false); } } else if (a === 'taxi') { const q = spot(); if (q) taxi(q); }
    else if (a === 'tr') { const X = w.transit(), i = v.indexOf(':'); toggle(false); if (v === 'scheme') X.scheme(); else if (v === 'end') X.endTrip(); else if (v.startsWith('rl:')) w.rail().goTo(+v.slice(3)); else if (v.startsWith('to:')) { const q = w.places().find((z) => z.key === v.slice(3)); if (q) X.planTo(q.x, q.z, q.title); } else if (i > 0) X.goTo(v); } else if (a === 'hm') { const r = w.home().phone(v); if (r === 'car') bring(); else if (r) toggle(false); else draw(true); } else if (a === 'shift') { if (v === 'stop') w.work.stop(); else if (w.work.start(v)) toggle(false); draw(true); } else if (a === 'meet') { toggle(false); w.meet(v); } else if (a === 'follow') { if (w.following() === v) w.unfollow(); else w.follow(v); draw(true); }
    else if (a === 'car') { if (w.riding()) return tell(T('ride')); if (w.moving()) return tell(T('stopFirst')); w.setCar(v); draw(true); } else if (a === 'pay') { if (!w.rules.pay(+v)) return tell(T('poor')); draw(true); } else if (a === 'shoot') { photos = [w.snapshot(), ...photos].slice(0, 6); w.beep(0.12, 1200); draw(true); }
  }
  const submit = (e) => { const f = e.target.closest('[data-phsay]'); if (!f) return; e.preventDefault(); const i = f.querySelector('input'), x = i.value.trim(); if (x) w.send(x); i.value = ''; }, keyd = (e) => { if (e.key === 'Escape') { e.stopPropagation(); toggle(false); } };
  el.addEventListener('click', click); el.addEventListener('submit', submit); el.addEventListener('keydown', keyd);
  function tick(dt) {
    if (w.story.talking && open) { call = null; toggle(false); }
    const free = !w.story.on && w.quiet(); if (call?.state === 'in') { call.t -= dt; if (!free) hang(true); else if (call.t < 0) hang(true); else if ((ring -= dt) < 0) { ring = 2.2; w.beep(0.25, 740); setTimeout(() => call?.state === 'in' && w.beep(0.25, 880), 260); } }
    if (!free || call || open || S.dnd) idle = 0; else if ((idle += dt) > 25) { idle = 0; const n = next(); if (n && CALLS[n.id] && !offered.has(n.id)) { offered.add(n.id); ring = 0; call = { who: CALLS[n.id][0], id: n.id, state: 'in', t: 20, text: L(CALLS[n.id].slice(1)) }; draw(true); } }
    if ((uiT -= dt) < 0) { uiT = 1; draw(); }
  }
  draw(true);
  return { tick, toggle, go, dial: talkTo, answer() { if (call?.state !== 'in') return false; call.state = 'talk'; open = true; draw(true); return true; }, get open() { return open; }, get call() { return call && { ...call }; }, get data() { return S; }, unread: () => badge('chats'), esc() { if (!open && !call) return false; if (call) hang(call.state === 'in'); if (open) toggle(false); return true; }, dispose() { photos = []; el.removeEventListener('click', click); el.removeEventListener('submit', submit); el.removeEventListener('keydown', keyd); } };
}
