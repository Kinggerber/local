// Панель «Вместе» на «Большой карте»: кто играет, реплики, позвать друга, ехать следом, уличные гонки. Сообщения сервера — onMsg.
import { thin } from './big-peers.mjs';
const MODES = { all: 'Со всеми игроками', friends: 'Только с друзьями', solo: 'Одному (меня не видно)' };
const PHRASES = ['Ассалому алайкум!', 'Поехали!', 'Догоняй!', 'Давай наперегонки?', 'Спасибо!', 'Подвезу!'];
const RACE_ST = { lobby: 'ждут старта', count: 'старт!', run: 'едут', done: 'закончили' };
// k: { game, el(), send(obj): bool, esc, t, toast(icon, title, text), store: {get,set}, me() }
export function createTogether(k) {
  const g = k.game, esc = k.esc, t = k.t, km = (d) => (d < 1000 ? `${d} ${t('м')}` : `${(d / 1000).toFixed(1)} ${t('км')}`);
  let duoId = null, friends = null, total = 0, log = [], races = [], meId = null, meet = null, joinRace = null, on = false;
  const mode = () => (MODES[k.store.get('pb_big_mp')] ? k.store.get('pb_big_mp') : 'all'), mine = () => races.find((r) => r.state !== 'done' && r.players.some((p) => p.id === meId && !p.out)), here = () => g.peers().map((p) => p.handle);
  const duo = (op, d) => k.send({ type: 'world_duo', op, ...(op === 'join' ? { id: d } : { d }) });
  const race = (d) => k.send({ type: 'world_race', ...d });
  g.onMove((d) => { if (on) k.send({ type: 'world_move', ...d }); }); g.visits.onSend((d) => on && k.send(d)); let homeId = null; g.onEmote((e) => { if (on) k.send({ type: 'world_emote', k: e }); });
  function join() { on = false; endDuo(); if (mode() === 'solo') { k.send({ type: 'world_leave' }); g.clearPeers(); g.raceEnd(); races = []; return draw(true); } const s = g.state(); k.send({ type: 'world_join', place: 'big', mode: mode(), x: s.x, y: s.y, z: s.z }); }
  function endDuo(text) { if (!g.story.duo) return; g.story.unpair(); if (text) k.toast('🎬', t('Сюжет вдвоём'), t(text)); }
  function tryMeet() { const p = meet && g.peers().find((q) => q.handle === meet); if (p) { meet = null; g.meet(p.id); } }
  async function openRace(q) {
    if (!on) return k.toast('🏁', t('Гонка'), t('Чтобы гоняться, выберите «Со всеми» или «Только с друзьями».')); const r = q.boat ? g.boatRace(q.boat) : await g.planRace(q.x, q.z); if (r.error) return k.toast('🏁', t('Гонка'), t(r.error)); race(q.boat ? { op: 'open', pts: r.pts.map((p) => p.map((v) => Math.round(v * 10) / 10)), title: r.title, boat: q.boat } : { op: 'open', pts: thin(r.pts), title: q.title || '' });
  }
  async function openCircuit(id, laps) { // гонка на трассе «Формулы X»: сервер ждёт хозяина у старта
    if (!on) { k.toast('🏁', t('Гонка'), t('Чтобы гоняться, выберите «Со всеми» или «Только с друзьями».')); return false; } const q = g.formula.path(id, laps); if (!q || !(await g.teleport(q.x, q.z, 1e9))) return false; g.debug.crew.tick(0.2); await new Promise((r) => setTimeout(r, 500)); if (!on) return false; race({ op: 'open', pts: thin(q.pts), title: q.title, circuit: id, rounds: q.laps }); return true;
  }
  function setRace(r, closed) {
    const i = races.findIndex((q) => q.id === r.id), me = r.players.find((p) => p.id === meId);
    if (closed) { races = races.filter((q) => q.id !== r.id); if (g.race()?.id === r.id) { g.raceEnd(); if (me && me.slot !== 0) k.toast('🏁', t('Гонка'), t('Хозяин закрыл заезд')); } return; }
    if (i >= 0) races[i] = { ...races[i], ...r }; else races.push(r);
    if (me) g.raceSet(r, me.slot, (n) => race({ op: 'cp', n }));
    if (r.state === 'done') setTimeout(() => { races = races.filter((q) => q.id !== r.id); draw(); }, 20000);
  }
  function draw(force) {
    const el = k.el(); if (!el) return; if (!force && ['bigSayText', 'bigMode'].includes(document.activeElement?.id)) return; if (friends === null) { friends = []; fetch('/api/friends').then((r) => r.json()).then((d) => { friends = d.friends || []; draw(); }).catch(() => {}); }
    const m = mode(), solo = m === 'solo', L = g.peers().sort((a, b) => a.dist - b.dist), my = mine(), D = g.story.duo, H = here(), spots = g.raceSpots(), others = races.filter((r) => r.state !== 'done' && r !== my), fol = g.following(), rt = (r) => esc(r.title || t('по улицам')) + (r.km ? ` · ${r.km} km` : '');
    const inv = (label, act = 'invite', ic = '') => `<p class="muted" style="font-size:12px;margin:8px 0 4px">${label}</p><div class="chipset">${friends.length ? friends.map((f) => `<button type="button" class="secondary" data-bt="${act}" data-v="${esc(f.handle)}" data-noi18n>${ic}${H.includes(f.handle) ? '✓ ' : ''}${esc(f.handle)}</button>`).join('') : '<span class="muted" style="font-size:13px">Добавьте друзей в «Сообществе».</span>'}</div>`;
    const html = `<select id="bigMode" aria-label="С кем играть">${Object.entries(MODES).map(([q, n]) => `<option value="${q}"${q === m ? ' selected' : ''}>${n}</option>`).join('')}</select>
      ${solo ? '<p class="muted" style="font-size:13px">Вы играете одни: другие вас не видят, и вы их тоже.</p>' : `
      ${L.length ? L.slice(0, 20).map((p) => `<div class="bigpeer"><b data-noi18n>${p.ride ? '💺' : p.bt ? '🚤' : p.car ? '🚗' : '🚶'} ${esc(p.handle)} ${p.ins ? '🏠 ' : ''}· ${km(p.dist)}</b>${g.visits.doors.some((d) => d.id === p.id) && g.visits.at?.id !== p.id ? `<button type="button" class="secondary" data-bt="ring" data-v="${esc(p.id)}">🔔 В гости</button>` : ''}<button type="button" class="secondary" data-bt="meet" data-v="${esc(p.id)}">🚀 К нему</button><button type="button" class="secondary" data-bt="follow" data-v="${esc(p.id)}">${fol === p.id ? '✕ Не следовать' : '🧭 Ехать следом'}</button></div>`).join('') : '<p class="muted" style="font-size:13px">Пока никого — позовите друга.</p>'}
      ${L.length > 20 ? `<p class="muted" style="font-size:12px" data-noi18n>+${L.length - 20}</p>` : ''}
      <p class="muted" style="font-size:12px">Подойдите пешком к машине или лодке друга и нажмите G — поедете пассажиром. H — сигнал, E — помахать.</p>
      ${inv('Позвать друга')}
      ${g.visits.hosting ? `<p class="block-title" style="margin-top:12px">Гости дома</p>${g.visits.knock ? `<div class="bigpeer"><b data-noi18n>🔔 ${esc(g.visits.knock.handle)}</b><button type="button" data-bt="let">Впустить</button><button type="button" class="secondary" data-bt="nolet">Не сейчас</button></div>` : ''}${g.visits.list().map((p) => `<div class="bigpeer"><b data-noi18n>🏠 ${esc(p.handle)}</b><button type="button" class="secondary" data-bt="bye" data-v="${esc(p.id)}">👋 Проводить</button></div>`).join('')}${inv('Позвать к себе домой:', 'homeinv', '🏠 ')}` : g.visits.at ? `<p class="muted" style="font-size:13px"><span>Вы в гостях у</span> <b data-noi18n>${esc(g.visits.at.handle)}</b></p>` : '<p class="muted" style="font-size:12px">Чтобы позвать друзей в гости, войдите к себе домой. Входят только те, кого вы впустили.</p>'}
      <p class="block-title" style="margin-top:12px">Сюжет вдвоём</p>
      ${D ? `<div class="uzracecard"><b><span>Вы в паре с</span> <span data-noi18n>${esc(D.mate.handle)}</span></b><p class="muted" style="font-size:12px">${D.role === 'host' ? 'Начните любое задание в «Сюжете» — оно пойдёт у обоих.' : 'Задание выбирает друг. Разговоры, поиск и гонки у вас общие, награду получат оба.'}</p><div class="btools"><button type="button" class="secondary" data-bt="duoend">Выйти из пары</button></div></div>` : inv('Пройти задания вместе с другом:', 'duo', '🎬 ')}
      <div class="wlog" id="bigLog" style="margin-top:8px">${log.map((l) => `<div data-noi18n><b>${esc(l.h)}:</b> ${esc(l.x)}</div>`).join('') || '<span class="muted">Реплики слышат только те, кто рядом (до 80 м); они нигде не сохраняются.</span>'}</div>
      <form id="bigSay" class="row" style="margin:6px 0 0;flex-wrap:nowrap"><input id="bigSayText" maxlength="140" placeholder="Сказать тем, кто рядом…" aria-label="Сказать" autocomplete="off"><button aria-label="Отправить">💬</button></form>
      <div class="chipset" style="margin-top:6px">${PHRASES.map((p) => `<button type="button" class="secondary" data-bt="say" data-v="${esc(p)}">${esc(p)}</button>`).join('')}</div>
      <p class="block-title" style="margin-top:12px">Гонки по улицам</p>
      ${my ? `<div class="uzracecard"><b data-noi18n>🏁 ${rt(my)}</b> · <span>${RACE_ST[my.state]}</span><ol data-noi18n>${my.players.slice().sort((a, b) => (a.place || 99) - (b.place || 99) || b.cp - a.cp).map((p) => `<li>${esc(p.handle)}${p.fin ? ` — ${p.fin.toFixed(1)} s` : p.out ? ' — ✕' : my.state === 'lobby' ? '' : ` — ${p.cp}/${my.cps}`}</li>`).join('')}</ol>
        <div class="btools">${my.state === 'lobby' && my.players.find((p) => p.id === meId)?.slot === 0 ? '<button type="button" data-bt="start">🚦 Старт</button>' : ''}<button type="button" class="secondary" data-bt="quit">Выйти из заезда</button></div>${my.state === 'lobby' ? '<p class="muted" style="font-size:12px">Друзья жмут «🏁» в своём списке гонок или принимают приглашение ниже.</p>' + inv('Позвать на гонку') : ''}</div>`
      : `${others.length ? `<div class="chipset">${others.map((r) => `<button type="button" class="secondary" data-bt="rjoin" data-v="${esc(r.id)}"${r.state === 'lobby' ? '' : ' disabled'} data-noi18n>${r.boat ? '🚤' : '🏁'} ${esc(r.host)} · ${rt(r)} · ${r.players.length}/8</button>`).join('')}</div>` : ''}
        ${g.canBoatRace() ? '<button type="button" data-bt="bopen">🚤 Гонка по буям</button>' : ''}<p class="muted" style="font-size:12px;margin:8px 0 4px">Устроить гонку отсюда до места (или нажмите 🏁 на карте):</p><div class="chipset">${spots.length ? spots.map((s, i) => `<button type="button" class="secondary" data-bt="ropen" data-v="${i}" data-noi18n>🏁 ${esc(s.title)} · ${km(Math.round(s.d))}</button>`).join('') : '<span class="muted" style="font-size:13px">Рядом нет известных мест — выберите точку на карте.</span>'}</div>`}
      <p class="muted" style="font-size:12px;margin-top:8px">На гонке улицы пустые и без камер. Уличные машины и прохожие у каждого игрока свои.</p>`}`;
    if (el._html !== html) { el._html = html; el.innerHTML = html; const l = el.querySelector('#bigLog'); if (l) l.scrollTop = l.scrollHeight; }
  }
  function onMsg(m) {
    if (m.type === 'world_duo') { if (m.op === 'state') return g.story.apply(m.s); if (m.op === 'act') return g.story.act(m.a); if (m.op === 'on') { g.raceEnd(); g.story.pair({ role: m.role, mate: m.mate, send: duo, leave: () => duo('leave') }); k.toast('🎬', t('Сюжет вдвоём'), `${t('Вы в паре с')} ${m.mate.handle}`); } else endDuo(m.mine ? 'Вы вышли из пары' : 'Друг вышел из сюжета'); return draw(); }
    if (m.type === 'world_home') { g.visits.onMsg(m); return ['pos'].includes(m.op) ? undefined : draw(); }
    if (m.type === 'world_joined') { endDuo(); on = true; meId = m.me; g.setMe(m.me); g.clearPeers(); m.peers.forEach((p) => g.peerJoin(p)); race({ op: 'list' }); g.visits.reset(); k.send({ type: 'world_home', op: 'list' }); if (homeId) { k.send({ type: 'world_home', op: 'knock', id: homeId }); homeId = null; } if (joinRace) { race({ op: 'join', id: joinRace }); joinRace = null; } if (duoId) { duo('join', duoId); duoId = null; } setTimeout(tryMeet, 400); }
    else if (m.type === 'world_peer' && m.action === 'join') { g.peerJoin(m.peer); if (meet === m.peer.handle) setTimeout(tryMeet, 400); }
    else if (m.type === 'world_peer') g.peerLeave(m.id);
    else if (m.type === 'world_peer_move') return g.peerMove(m.id, m);
    else if (m.type === 'world_say') { g.peerSay(m.id === meId ? 'me' : m.id, m.text); total++; log = [...log, { h: m.handle, x: m.text, me: m.id === meId }].slice(-30); }
    else if (m.type === 'world_emote') return g.peerEmote(m.id, m.k);
    else if (m.type === 'world_kicked') { on = false; endDuo(); g.clearPeers(); g.raceEnd(); k.toast('🗺', t('Большая карта'), t(m.message)); }
    else if (m.type === 'world_race') { if (m.op === 'list') { const keep = mine(); races = m.races; const now = mine(); if (now) setRace(now); else if (keep || g.race()) g.raceEnd(); } else setRace(m.race, m.closed); }
    draw(m.type === 'world_say' ? document.activeElement?.id !== 'bigSayText' : false);
  }
  const click = (e) => {
    const b = e.target.closest('[data-bt]'); if (!b || !k.el()?.contains(b)) return; const a = b.dataset.bt, v = b.dataset.v;
    if (['meet', 'rjoin', 'ropen', 'start'].includes(a)) document.getElementById('worldView')?.scrollIntoView({ block: 'nearest' });
    if (a === 'meet') g.meet(v); else if (a === 'follow') { if (g.following() === v) { g.unfollow(); g.stopNav(); } else g.follow(v); } else if (a === 'say') k.send({ type: 'world_say', text: v }); else if (a === 'duo') k.send({ type: 'world_invite', place: 'big', handle: v, duo: true }); else if (a === 'homeinv') k.send({ type: 'world_invite', place: 'big', handle: v, home: true }); else if (a === 'ring') g.visits.ring(v); else if (a === 'let' || a === 'nolet') g.visits.answer(a === 'let'); else if (a === 'bye') g.visits.out(v); else if (a === 'duoend') duo('leave'); else if (a === 'invite') k.send({ type: 'world_invite', place: 'big', handle: v });
    else if (a === 'rjoin') race({ op: 'join', id: v }); else if (a === 'ropen') { const s = g.raceSpots()[+v]; if (s) openRace(s); } else if (a === 'bopen') openRace({ boat: 'motor' }); else if (a === 'start') race({ op: 'start' }); else if (a === 'quit') { race({ op: 'leave' }); const r = mine(); races = races.filter((q) => q !== r); g.raceEnd(); }
    draw();
  }, change = (e) => { if (e.target.id === 'bigMode') { k.store.set('pb_big_mp', e.target.value); g.clearPeers(); g.raceEnd(); races = []; e.target.blur(); join(); } }, submit = (e) => { if (e.target.id !== 'bigSay') return; e.preventDefault(); const i = e.target.querySelector('input'), x = i.value.trim(); if (x) k.send({ type: 'world_say', text: x }); i.value = ''; };
  const root = k.root; root.addEventListener('click', click); root.addEventListener('change', change); root.addEventListener('submit', submit); const timer = setInterval(() => { if (!document.hidden) draw(); }, 3000);
  return { chat: () => ({ list: log, total }), online: () => on, sayNear: (text) => k.send({ type: 'world_say', text }), join, onMsg, draw, openRace, openCircuit, quit: () => root.querySelector('[data-bt="quit"]')?.click(), invite(from, id, pairId, home) { if (home) { if (mode() === 'solo') { k.store.set('pb_big_mp', 'friends'); homeId = home; return join(); } if (on) return void g.visits.ring(home); homeId = home; return; } meet = id ? null : from; duoId = pairId || null; if (mode() === 'solo') k.store.set('pb_big_mp', 'friends'); if (id) joinRace = id; if (on && id) { race({ op: 'join', id }); joinRace = null; } else if (on) { if (duoId) { duo('join', duoId); duoId = null; } tryMeet(); } else join(); }, dispose() { clearInterval(timer); root.removeEventListener('click', click); root.removeEventListener('change', change); root.removeEventListener('submit', submit); } };
}
