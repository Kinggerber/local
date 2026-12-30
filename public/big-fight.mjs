// Драка на «Большой карте»: удары, ногой, блок, здоровье. Без крови и без увечий: упавший встаёт и уходит.
// Женщин, пожилых, врачей и милицию бить нельзя; у мечетей, церквей и больниц драк нет. Начали первым на улице — приедет милиция и будет штраф;
// защищались или разняли чужую ссору — штрафа нет. В спортзале — честный спарринг с тренером и призом.
import { som } from './money.mjs';
const hyp = Math.hypot, rnd = () => Math.random(), pick = (a) => a[Math.floor(rnd() * a.length)], turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export const DMG = { jab: 8, cross: 13, hook: 16, body: 11, kick: 18 }, REACH = { jab: 1.25, cross: 1.3, hook: 1.1, body: 1.15, kick: 1.5 }, HITAT = { jab: 0.15, cross: 0.21, hook: 0.26, body: 0.22, kick: 0.33 };
export const LEVELS = [{ hp: 60, dmg: 0.6, gap: 1.7, block: 0.15, prize: 60 }, { hp: 85, dmg: 0.9, gap: 1.25, block: 0.32, prize: 150 }, { hp: 110, dmg: 1.2, gap: 0.95, block: 0.48, prize: 350 }];
const SAY = { hit: ['Эй, ты чего?!', 'Ах так!', 'Ну всё!'], flee: ['Не надо, я ухожу!', 'Помогите!', 'Отстаньте от меня!'], down: ['Всё, всё, хватит…', 'Сдаюсь'], quarrel: ['Это моё место!', 'Сам начал!', 'Повтори, что сказал!', 'Да успокойся ты!'], calm: ['Ладно, погорячился', 'Извини, брат', 'Хорошо, расходимся'], police: ['Стоять! Милиция!', 'Прекратите немедленно!'], angry: ['Не лезь!', 'А ты кто такой?'] };

// w: { me (человек игрока), people, focus() → игрок, actor() → {x,z,yaw} в тех же координатах, что и противники, onFoot(), solid(x,z), calm() → null | причина, t, say, beep, rules, hud(state), hospital(), emote(k), keys, police(x,z) }
export function createFight(w) {
  const { t } = w, me = { hp: 100, block: false, t: 0, combo: 0, comboT: 0, on: 0, down: 0, stun: 0 }, foes = new Set(); let crime = 0, cops = [], simT = 0, quarrel = null, qT = 70 + rnd() * 80, sp = null, hudKey = '', warnT = 0;
  const say = (q, k) => q.q && w.people.talk(q.q, t(pick(SAY[k])));
  const wake = () => { me.on = 6; w.me.guard?.(true); };
  // ---- удар игрока ----
  function strike(kind) {
    if (me.down || me.stun > 0 || !w.onFoot() || w.me.striking) return false; const c = w.calm(); if (c && !sp) { if (warnT < simT) { warnT = simT + 4; w.say(t(c)); } return false; }
    if (kind === 'punch') { me.combo = simT < me.comboT ? (me.combo + 1) % 4 : 0; kind = ['jab', 'cross', 'body', 'hook'][me.combo]; me.comboT = simT + 1.1; } if (!w.me.strike?.(kind)) return false; wake(); me.pend = { kind, at: simT + HITAT[kind] }; w.emote(kind === 'kick' ? 'kick' : 'punch');
    const a = aimAt(2.6); if (a) w.actor().yaw = Math.atan2(a.x - w.actor().x, a.z - w.actor().z); return true;
  }
  const all = () => [...foes].filter((f) => !f.down); // те, кто уже дерётся
  function aimAt(r) { const A = w.actor(); let b = null, bd = r; for (const f of all()) { const d = hyp(f.x - A.x, f.z - A.z); if (d < bd) { bd = d; b = f; } } if (b || sp) return b; for (const q of w.people.list) { if (!q.c || q.ctl) continue; const d = hyp(q.x - A.x, q.z - A.z), a = Math.abs(turn(Math.atan2(q.x - A.x, q.z - A.z), A.yaw)); const e = d + (w.people.canFight(q.c) ? 0 : 0.7); if (d < r && e < bd + 0.7 && a < 1.2) { bd = e - 0.7; b = q; } } return b; }
  function land(kind) {
    const A = w.actor(), T = aimAt(REACH[kind] + 0.35); if (!T) return; const d = hyp(T.x - A.x, T.z - A.z), a = Math.abs(turn(Math.atan2(T.x - A.x, T.z - A.z), A.yaw)); if (d > REACH[kind] + 0.2 || a > 0.9) return;
    if (T.vs) assault(); if (T.foe) return hit(T, kind, DMG[kind] * (w.fed?.() ? 1.15 : 1)); if (!w.people.canFight(T.c)) { if (warnT < simT) { warnT = simT + 4; const cop = /police|security/.test(T.c.id); w.say(t(cop ? 'На милицию и охрану не нападают' : 'Женщин, пожилых и врачей не трогаем')); } T.eye = 3; T.run = 0.6; T.fx = (T.x - A.x) / (d || 1); T.fz = (T.z - A.z) / (d || 1); return; }
    const brave = rnd() < 0.62, f = enlist(T, brave ? LEVELS[pick([0, 0, 1])] : LEVELS[0]); f.flee = !brave; hit(f, kind, DMG[kind]); say(f, brave ? 'hit' : 'flee'); assault();
  }
  function assault() { if (crime <= 0) { crime = 9 + rnd() * 6; w.say('👀 ' + t('Прохожие вызвали милицию. Уходите или ждите штрафа.')); } }
  // прохожий становится противником: дальше его ведёт драка
  function enlist(q, L) { const f = { foe: true, q, c: q.c, x: q.x, z: q.z, yaw: q.yaw, hp: L.hp, max: L.hp, L, cd: 0.6, block: 0, down: 0, side: rnd() < 0.5 ? 1 : -1, vs: null }; foes.add(f); q.ctl = (o, dt) => { if (!foes.has(f)) return false; o.x = f.x; o.z = f.z; o.yaw = f.yaw; return true; }; return f; }
  function hit(f, kind, dmg, by = null) {
    const B = by || w.actor(), blocked = f.block > 0 && kind !== 'kick' && rnd() < 0.85; if (blocked) dmg *= 0.2; f.hp -= dmg; f.calmT = 0; w.beep(blocked ? 0.08 : 0.16, blocked ? 150 : 95); const l = hyp(f.x - B.x, f.z - B.z) || 1, k = blocked ? 0.1 : 0.22; push(f, ((f.x - B.x) / l) * k, ((f.z - B.z) / l) * k); if (!blocked) { f.c.hurt?.(rnd() < 0.5 ? 1 : -1); f.cd = Math.max(f.cd, 0.35 + dmg * 0.012); }
    if (f.hp <= 0 && !f.down) { f.down = 5 + rnd() * 2; f.c.knock?.(true); f.c.block?.(false); w.beep(0.25, 60); if (f === sp?.foe) return over(true); if (!by) { say(f, 'down'); S().won = (S().won || 0) + 1; w.rules.save(); } } if (!sp) w.people.alarm(f.x, f.z);
  }
  const S = () => (w.rules.data.fight ||= { won: 0, lost: 0, peace: 0, spar: 0 });
  function push(o, dx, dz) { const x = o.x + dx, z = o.z + dz; if (!w.solid(x, z)) { o.x = x; o.z = z; } else if (!w.solid(x, o.z)) o.x = x; else if (!w.solid(o.x, z)) o.z = z; }
  function hurtMe(f, kind) { // удар по игроку
    if (me.down) return; const A = w.actor(), d = hyp(f.x - A.x, f.z - A.z); if (d > REACH[kind] + 0.3) return; const facing = Math.abs(turn(Math.atan2(f.x - A.x, f.z - A.z), A.yaw)) < 1.3, bl = me.block && facing; let dmg = DMG[kind] * f.L.dmg * (bl ? 0.18 : 1); me.hp -= dmg; me.t = simT; wake(); w.beep(bl ? 0.08 : 0.18, bl ? 160 : 80); if (!bl) { w.me.hurt?.(rnd() < 0.5 ? 1 : -1); me.stun = 0.22; const l = d || 1; push(A, ((A.x - f.x) / l) * 0.18, ((A.z - f.z) / l) * 0.18); w.shake?.(0.5); }
    if (me.hp <= 0) { me.hp = 0; me.down = 3.4; me.block = false; w.me.block?.(false); w.me.knock?.(true); if (sp) over(false); else { S().lost++; w.fade?.(true); } }
  }
  function release(f, flee = true) { foes.delete(f); if (!f.q) return; const q = f.q, A = w.actor(); f.c.guard?.(false); f.c.block?.(false); q.ctl = null; q.x = f.x; q.z = f.z; q.away = 1; if (flee) { const l = hyp(q.x - A.x, q.z - A.z) || 1; q.run = 2.5 + rnd() * 2; q.fx = (q.x - A.x) / l; q.fz = (q.z - A.z) / l; } }
  // ---- противник ----
  function think(f, dt) {
    const c = f.c; if (f.down) { f.down -= dt; if (f.down < 1.6 && c.lying > 0 && !f.up) { f.up = true; if (!(sp && sp.foe === f)) c.knock(false); } if (f.down <= 0 && !(sp && sp.foe === f)) release(f); return; }
    const A = f.vs || w.actor(), dx = A.x - f.x, dz = A.z - f.z, d = hyp(dx, dz) || 1; f.yaw += turn(Math.atan2(dx, dz), f.yaw) * Math.min(1, dt * 9); f.cd -= dt; f.block -= dt; f.calmT = (f.calmT || 0) + dt; c.look?.(null);
    if (f.flee) { f.yaw = Math.atan2(-dx, -dz); push(f, (-dx / d) * 4.8 * dt, (-dz / d) * 4.8 * dt); c.guard?.(false); c.play('run', 0.15); if (d > 22) release(f, false); return; }
    const downed = f.vs ? f.vs.down : me.down; if (!sp && (d > 26 || (downed && !f.vs) || f.calmT > 22)) return release(f, false);
    c.guard?.(true); c.block?.(f.block > 0); const want = 1.02; let v = 0, s = 0; if (d > 3.2) { v = 4.2; c.legs?.(0); c.play('run', 0.2); } else if (d > want + 0.12) { v = 1.6; c.legs?.(0.15); c.play('walk', 0.2); } else { if (d < want - 0.22) v = -1.1; s = Math.sin(simT * 0.7 + f.side * 2) * 0.35; c.legs?.(1); c.play('idle', 0.2); }
    push(f, ((dx / d) * v + (dz / d) * s) * dt, ((dz / d) * v - (dx / d) * s) * dt); for (const o of foes) if (o !== f && !o.down) { const e = hyp(f.x - o.x, f.z - o.z); if (e < 0.7 && e > 1e-3) push(f, ((f.x - o.x) / e) * (0.7 - e), ((f.z - o.z) / e) * (0.7 - e)); }
    const his = f.vs ? f.vs.c : w.me; if (f.block <= 0 && his.striking && d < 1.7 && !f.saw) { f.saw = true; if (rnd() < f.L.block) f.block = 0.55; } if (!his.striking) f.saw = false;
    if (f.pend && simT > f.pend.at) { const k = f.pend.kind; f.pend = null; if (f.vs) { if (!f.vs.down && d < REACH[k] + 0.25) { f.vs.hp = Math.max(f.vs.hp, 30); hit(f.vs, k, 2, f); } } else hurtMe(f, k); }
    if (f.cd <= 0 && f.block <= 0 && d < 1.3 && !downed) { const k = pick(['jab', 'jab', 'cross', 'hook', 'body', 'kick']); if (c.strike?.(k)) { f.pend = { kind: k, at: simT + HITAT[k] }; f.cd = f.L.gap * (0.7 + rnd() * 0.7) * (f.vs ? 1.6 : 1); f.calmT = f.vs ? 0 : f.calmT; } }
  }
  // ---- милиция ----
  const blockedWay = (x, z, A) => { const d = hyp(A.x - x, A.z - z); for (let s = 1; s < d; s += 0.8) if (w.solid(x + ((A.x - x) / d) * s, z + ((A.z - z) / d) * s)) return true; return false; }; // приходят с той стороны, откуда есть проход
  async function callCops() {
    crime = 0; const A = w.actor(), a = rnd() * 6.28; for (const strict of [true, false]) for (let r = 34; r > 5; r -= 3) for (let k = 0; k < 8; k++) { const x = A.x + Math.sin(a + k * 0.8) * r, z = A.z + Math.cos(a + k * 0.8) * r; if (w.solid(x, z) || strict && blockedWay(x, z, A)) continue; for (let i = 0; i < 2; i++) { const q = await w.people.put({ gx: x + i * 0.9, gz: z, gy: 0, stay: 'idle', home: [x + i * 0.9, z, 0], run: 0, job: 'police', off: 0 }); if (q) { const f = { q, c: q.c, x: q.x, z: q.z, yaw: 0, t: 0 }; q.ctl = (o) => { if (!cops.includes(f)) return false; o.x = f.x; o.z = f.z; o.yaw = f.yaw; return true; }; cops.push(f); } } if (cops.length) { w.people.talk(cops[0].q, t(pick(SAY.police)), 4); w.say('🚔 ' + t('Едет милиция')); } return; }
  }
  function cop(f, dt) {
    const A = w.actor(), foot = w.onFoot(), P = w.focus(), dx = P.x - f.x, dz = P.z - f.z, d = hyp(dx, dz) || 1; f.t += dt; f.yaw += turn(Math.atan2(dx, dz), f.yaw) * Math.min(1, dt * 7); const ox = f.x, oz = f.z; const v = d > 6 ? 5.6 : d > 1.6 ? 2.6 : 0; push(f, (dx / d) * v * dt, (dz / d) * v * dt); if (v && hyp(f.x - ox, f.z - oz) < v * dt * 0.3) push(f, (dz / d) * v * dt * f_side(f), (-dx / d) * v * dt * f_side(f)); f.c.play(v > 4 ? 'run' : v ? 'walk' : 'idle', 0.2); f.c.look?.(null);
    // упёрся в дом: обходит, а если пути нет — выходит с другой стороны
    if (d < (f.best ?? 1e9) - 0.3) { f.best = d; f.lag = 0; } else f.lag = (f.lag || 0) + dt; /* ближе хотя бы на 0,3 м — значит, идёт, а не топчется у забора */ if (f.lag > 1.6) { f.sd = -f_side(f); f.lag = 0; f.best = d; f.miss = (f.miss || 0) + 1; }
    if (f.miss > 1 && d > 1.9) { f.miss = 0; const a0 = rnd() * 6.28; for (let r = 22; r > 1.2; r -= 2) { let ok = false; for (let k = 0; k < 10 && !ok; k++) { const x = P.x + Math.sin(a0 + k * 0.63) * r, z = P.z + Math.cos(a0 + k * 0.63) * r; if (!w.solid(x, z) && !blockedWay(x, z, P)) { f.x = x; f.z = z; f.best = r; ok = true; } } if (ok) break; } }
    if (d < 1.9 && foot && !me.down && A) { const sum = 300, F = w.rules.data; F.fines.push({ kind: 'fight', sum, pts: 0, t: Date.now(), at: '', paid: false }); w.rules.save(); w.say(`👮 ${t('Штраф за драку')}: ${som(sum, t)}. ${t('Оплатить можно в телефоне или в отделении.')}`); stop(); w.me.guard?.(false); me.on = 0; endCops(); } else if (d > 90 || f.t > 45) { if (cops.length) w.say('👮 ' + t('Милиция вас потеряла')); endCops(); }
  }
  const f_side = (f) => (f.sd ||= rnd() < 0.5 ? 1 : -1);
  function endCops() { for (const f of cops) { f.q.ctl = null; f.q.stay = 'idle'; f.q.home = [f.x, f.z, f.yaw]; f.q.x = f.x; f.q.z = f.z; } cops = []; }
  function stop() { for (const f of [...foes]) { if (f.down) continue; release(f, true); } }
  // ---- чужая ссора: можно разнять ----
  function startQuarrel() {
    const A = w.focus(), L = w.people.list.filter((q) => q.c && !q.ctl && !q.mate && w.people.canFight(q.c) && hyp(q.x - A.x, q.z - A.z) < 55 && hyp(q.x - A.x, q.z - A.z) > 9); let a = null, b = null, bd = 30; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const d = hyp(L[i].x - L[j].x, L[i].z - L[j].z); if (d < bd) { bd = d; a = L[i]; b = L[j]; } } if (!a) return false;
    const f = enlist(a, LEVELS[0]), g = enlist(b, LEVELS[0]); f.vs = g; g.vs = f; f.hp = g.hp = 200; quarrel = { f, g, t: 0, st: 2 }; w.people.talk(f.q, t(pick(SAY.quarrel)), 4); if (hyp(a.x - A.x, a.z - A.z) < 40) w.say('⚡ ' + t('Рядом ссорятся двое. Подойдите и разнимите их.')); return true;
  }
  function part() {
    if (!quarrel) return false; const { f, g } = quarrel; quarrel = null; f.vs = g.vs = null; if (rnd() < 0.7) { w.people.talk(f.q, t(pick(SAY.calm)), 3.5); f.c.guard(false); g.c.guard(false); release(f, false); release(g, false); f.q.wave = 0; S().peace++; w.rules.earn(40); w.say(`🤝 ${t('Вы разняли ссору. Спасибо!')} +${som(40, t)}`); } else { say(f, 'angry'); f.hp = f.max = LEVELS[0].hp; f.L = LEVELS[0]; f.calmT = 0; release(g, true); w.say(t('Один не успокоился! Защищайтесь: штрафа за это не будет.')); wake(); } return true;
  }
  // ---- спарринг в спортзале ----
  function over(win) { const s = sp; if (!s || s.done) return; s.done = true; S().spar++; if (win) { S().won++; const L = LEVELS[s.level]; w.rules.earn(L.prize); w.say(`🏆 ${t('Победа в спарринге')}: +${som(L.prize, t)}`); } else { S().lost++; w.say(t('Соперник сильнее. Отдохните и попробуйте ещё раз.')); } w.rules.save(); s.endT = 4; s.win = win; }
  const api = {
    me, foes, strike, part, S, startQuarrel, get cops() { return cops; }, get crime() { return crime; }, get quarrel() { return quarrel; }, get active() { return me.on > 0 || foes.size > 0; }, get spar() { return sp; }, hitAll: hit,
    block(v) { if (me.down || !w.onFoot()) v = false; if (v && w.calm() && !sp) v = false; if (me.block === !!v) return; me.block = !!v; w.me.block?.(me.block); if (v) { wake(); w.me.guard?.(true); } },
    // foe: {x,z,yaw,c}; level 0–2; done(win)
    sparring(foe, level, done) { stop(); Object.assign(foe, { foe: true, L: LEVELS[level], hp: LEVELS[level].hp, max: LEVELS[level].hp, cd: 2, block: 0, down: 0, side: 1, vs: null, q: null, up: false, pend: null }); foes.clear(); foes.add(foe); sp = { foe, level, end: done }; me.hp = 100; me.down = 0; wake(); w.say(t('Спарринг! Q — удар, X — ногой, R — блок.')); },
    // выйти из драки: сели в машину, вошли в дом, переехали
    reset() { stop(); foes.clear(); if (quarrel) { for (const f of [quarrel.f, quarrel.g]) { f.q.ctl = null; f.c.guard?.(false); } quarrel = null; } endCops(); crime = 0; sp = null; me.on = 0; me.block = false; me.pend = null; me.stun = 0; if (me.down) { me.down = 0; me.hp = 40; w.me.knock?.(false); w.fade?.(false); } w.me.guard?.(false); w.me.block?.(false); },
    tick(dt, street) {
      simT += dt; me.stun = Math.max(0, me.stun - dt); if (me.on > 0 && !foes.size && !sp) { me.on -= dt; if (me.on <= 0) w.me.guard?.(false); } if (simT - me.t > 5 && !me.down) me.hp = Math.min(100, me.hp + dt * 4);
      if (me.pend && simT > me.pend.at) { const k = me.pend.kind; me.pend = null; land(k); } for (const f of [...foes]) if (f.q?.gone) foes.delete(f); else think(f, dt); if (foes.size && !sp && w.onFoot()) wake();
      if (me.down) { me.down -= dt; if (me.down <= 0) { me.down = 0; w.me.knock?.(false); if (!sp) { me.hp = 60; const c = Math.min(w.rules.data.coins, 50); if (c > 0) w.rules.spend(c); stop(); foes.clear(); endCops(); crime = 0; w.me.guard?.(false); me.on = 0; w.hospital(c); } } }
      if (sp?.done && (sp.endT -= dt) <= 0) { const s = sp; sp = null; foes.clear(); s.foe.c.knock?.(false); s.foe.c.guard?.(false); w.me.guard?.(false); me.on = 0; me.hp = Math.max(me.hp, 50); s.end?.(s.win); }
      if (street) { if (crime > 0 && (crime -= dt) <= 0) callCops().catch(() => {}); for (const f of [...cops]) if (f.q.gone) cops.splice(cops.indexOf(f), 1); else cop(f, dt); if ((qT -= dt) < 0) { qT = 25; if (!foes.size && !cops.length && w.onFoot() && !w.calm() && !w.busy() && startQuarrel()) qT = 200 + rnd() * 160; } if (quarrel) { quarrel.t += dt; const q = quarrel; if (q.t > 55 || !foes.has(q.f) || !foes.has(q.g)) { quarrel = null; for (const f of [q.f, q.g]) { f.vs = null; if (foes.has(f)) { f.c.guard?.(false); release(f, false); } } } } }
      const near = quarrel && w.onFoot() && Math.min(hyp(quarrel.f.x - w.actor().x, quarrel.f.z - w.actor().z), hyp(quarrel.g.x - w.actor().x, quarrel.g.z - w.actor().z)) < 3.4; api.nearQuarrel = !!near;
      const F = sp?.foe || [...foes].filter((f) => !f.vs && !f.flee).sort((a, b) => a.hp - b.hp)[0], k = me.on > 0 || F || me.down ? `${Math.ceil(me.hp)}|${F ? Math.max(0, Math.ceil((F.hp / F.max) * 100)) : ''}` : ''; if (k !== hudKey) { hudKey = k; w.hud(k ? { me: me.hp, foe: F ? Math.max(0, (F.hp / F.max) * 100) : null } : null); }
    },
  }; return api;
}
