// Правила «Большой карты»: камеры, штрафы, баллы и права. Всё игровое: монеты не настоящие, вопросы — учебные,
// записи хранятся только в этом браузере. Нарушение засчитывается по месту машины: пересёк стоп-линию на красный,
// проехал камеру быстрее знака, едешь по встречной, сильно ударился.
import { som } from './money.mjs';
export const LIMIT = 12;
export const FINES = { red: ['Проезд на красный', 300, 3], speed1: ['Превышение скорости до 20 км/ч', 100, 1], speed2: ['Превышение на 20–40 км/ч', 200, 2], speed3: ['Превышение больше чем на 40 км/ч', 400, 4], wrong: ['Езда по встречной', 400, 4], crash: ['Авария', 150, 1], fight: ['Драка в общественном месте', 300, 0] };
const sg = { yield: '<path d="M4 7h40L24 42z" fill="#fff" stroke="#d22" stroke-width="5" stroke-linejoin="round"/>', main: '<path d="M24 3l21 21-21 21L3 24z" fill="#fff" stroke="#222"/><path d="M24 10l14 14-14 14-14-14z" fill="#f6c21c"/>', noentry: '<circle cx="24" cy="24" r="21" fill="#d22"/><path d="M11 20h26v8H11z" fill="#fff"/>', stop: '<path d="M15 3h18l12 12v18L33 45H15L3 33V15z" fill="#d22"/><text x="24" y="29" font-size="13" font-weight="700" fill="#fff" text-anchor="middle">STOP</text>', cross: '<path d="M3 3h42v42H3z" fill="#1d5fc4"/><path d="M24 9l15 27H9z" fill="#fff"/><path d="M24 17v7m0 0l-5 9m5-9l5 9m-9-12h9" stroke="#111" stroke-width="2.4" fill="none"/><circle cx="24" cy="15" r="2" fill="#111"/>', lim: '<circle cx="24" cy="24" r="19" fill="#fff" stroke="#d22" stroke-width="5"/><text x="24" y="31" font-size="19" font-weight="700" fill="#111" text-anchor="middle">60</text>' };
// вопрос, варианты (первый — верный, на экране перемешиваются), знак
export const QUESTIONS = [
  ['Что означает этот знак?', ['Уступи дорогу', 'Главная дорога', 'Въезд запрещён'], sg.yield], ['Что означает этот знак?', ['Главная дорога', 'Уступи дорогу', 'Конец всех ограничений'], sg.main],
  ['Что означает этот знак?', ['Въезд запрещён', 'Остановка запрещена', 'Тупик'], sg.noentry], ['Что нужно сделать у этого знака?', ['Полностью остановиться и пропустить других', 'Только сбавить скорость', 'Посигналить и ехать'], sg.stop],
  ['Что означает этот знак?', ['Пешеходный переход', 'Дети', 'Пешеходная зона'], sg.cross], ['Что означает этот знак?', ['Не быстрее 60 км/ч', 'Не медленнее 60 км/ч', 'До города 60 км'], sg.lim],
  ['Горит красный сигнал, машин рядом нет. Ваши действия?', ['Ждать зелёного у стоп-линии', 'Осторожно проехать', 'Проехать, если спешу']], ['Загорелся жёлтый, до стоп-линии далеко. Что делать?', ['Плавно остановиться', 'Прибавить газу', 'Остановиться на перекрёстке']],
  ['Пешеход вышел на переход без светофора. Что делать?', ['Остановиться и пропустить', 'Посигналить и проехать', 'Объехать его']], ['Можно ли обгонять, если посередине сплошная линия?', ['Нет, пересекать её нельзя', 'Да, если встречных нет', 'Да, но только днём']],
  ['Сзади едет скорая с сиреной и маячком. Ваши действия?', ['Уступить ей дорогу', 'Ехать как ехал', 'Поехать следом за ней']], ['Когда нужно пристёгиваться?', ['Всегда, и всем в машине', 'Только на трассе', 'Только водителю']],
  ['Пошёл дождь, дорога мокрая. Как изменится тормозной путь?', ['Станет длиннее', 'Станет короче', 'Не изменится']], ['Можно ли держать телефон в руке за рулём?', ['Нет, только громкая связь', 'Да, если ехать медленно', 'Да, на пустой дороге']],
  ['Перекрёсток равнозначных дорог. Кого пропустить?', ['Того, кто приближается справа', 'Того, кто приближается слева', 'Никого']], ['Куда включить поворотник перед поворотом налево?', ['Налево и заранее', 'Не нужно, если нет машин', 'Уже во время поворота']],
];
export const PASS = { n: 10, miss: 1 };
const KEY = 'pb_big_rules', fresh = () => ({ coins: 1000, points: 0, theory: false, practice: false, fines: [], km: 0, clean: 0 });
export function loadRules() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.fines) && Number.isFinite(s.coins)) return { ...fresh(), ...s }; } catch { /* нет записи */ } return fresh(); }

// камера на отрезке улицы: одна и та же у всех, выбирается по месту
export function cameraOn(e) { if (e.cls > 2 || e.L < 90 || !e.sp) return null; const m = e.P[e.P.length >> 1], h = Math.abs(Math.imul(Math.round(m[0] / 4), 73856093) ^ Math.imul(Math.round(m[1] / 4), 19349663)); return h % 6 ? null : { s: e.L * 0.5, dir: e.one || h % 2 ? 1 : -1 }; }

// w: { car, inCar(), edges(), pointOn, nearestEdge, signal, clock, say, flash, route(x,z,title), stopNav, t(ru) }
export function createRules(w) {
  const S = loadRules(), items = new Map(), passed = new Map(); let count = 0, ref = 0, wrongT = 0, last = {}, time = 0, exam = null, bumps = 0, px = null, pz = null, cam = null, lineX = 0;
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...S, fines: S.fines.slice(-40) })); } catch { /* нет места */ } w.changed?.(); };
  function refresh() {
    const c = w.car, seen = new Set(), o = {}, add = (key, e, s, dir, kind, st) => { w.pointOn(e, s, o); if (Math.hypot(o.x - c.x, o.z - c.z) > (kind === 'cam' ? 420 : 90)) return; seen.add(key); if (items.has(key)) return; const dx = o.dx * dir, dz = o.dz * dir; items.set(key, { kind, e, st, dir, x: o.x, z: o.z, dx, dz, up: o.e, lo: e.one ? -e.hw - 0.5 : -0.2, hi: e.hw + 1.2, f: null }); };
    for (const e of w.edges()) { if (e.x1 < c.x - 430 || e.x0 > c.x + 430 || e.z1 < c.z - 430 || e.z0 > c.z + 430) continue; const id = Math.round(e.P[0][0] * 2) + '_' + Math.round(e.P[0][1] * 2) + '_' + Math.round(e.L); for (const st of e.stops) add(`r${id}_${st.dir}_${Math.round(st.s)}`, e, st.s, st.dir, 'red', st); const q = cameraOn(e); if (q) add('c' + id, e, q.s, q.dir, 'cam'); }
    for (const k of items.keys()) if (!seen.has(k)) items.delete(k); api.cams = [...items.values()].filter((q) => q.kind === 'cam');
  }
  function fine(kind, extra) {
    if (time - (last[kind] ?? -99) < 8) return; last[kind] = time; const [title, sum0, pts] = FINES[kind], sum = kind === 'crash' && S.fin?.ins > Date.now() ? 0 : sum0; if (kind !== 'crash') w.flash?.();
    if (exam) { exam.errors.push(kind); w.say(`${w.t('Ошибка на экзамене')}: ${w.t(title)}`); if (kind === 'red' || kind === 'wrong' || kind === 'speed3' || exam.errors.length > 2) end(false); else w.changed?.(); return; } // на экзамене штрафов нет — только ошибки
    count++; if (sum) S.fines.push({ kind, sum, pts, t: Date.now(), at: extra || '', paid: false }); S.points += pts; S.clean = 0; w.say(`${kind === 'crash' ? '💥' : '📸'} ${w.t(title)} · ${sum ? '−' + som(sum, w.t) : w.t('оплатит страховка')} · +${pts} ${w.t('балл.')}`);
    if (S.points >= LIMIT && (S.theory || S.practice)) { S.theory = S.practice = false; S.points = 0; setTimeout(() => w.say(w.t('Набрано 12 баллов — права забрали. Сдайте экзамен заново.')), 2500); } save();
  }
  function end(ok) { const x = exam; if (!x) return; exam = null; w.stopNav(); if (ok) { S.practice = true; S.points = 0; S.coins += 500; } w.say(w.t(ok ? 'Экзамен сдан! Права ваши, в подарок 500 000 сумов.' : 'Экзамен не сдан. Попробуйте ещё раз.')); save(); }
  const api = {
    cams: [], get count() { return count; }, save, earn(n) { S.coins = r3(S.coins + Math.max(0, r3(n))); save(); }, spend(n) { if (!(n > 0) || S.coins < n) return false; S.coins = r3(S.coins - n); save(); return true; }, get data() { return S; }, get exam() { return exam && { title: exam.title, errors: [...exam.errors] }; }, get camera() { return cam; },
    tick(dt) {
      time += dt; const c = w.car; if (!w.inCar()) { px = null; wrongT = 0; cam = null; return; } if ((ref -= dt) <= 0) { ref = 0.5; refresh(); }
      const v = Math.abs(c.v), kmh = v * 3.6, hx = Math.sin(c.yaw), hz = Math.cos(c.yaw); cam = null; if (px != null) { const d = Math.hypot(c.x - px, c.z - pz); if (d < 5) { S.km += d / 1000; S.clean += d / 1000; if (S.clean >= 1) { S.clean -= 1; S.coins += 10; lineX++; if (S.points > 0 && lineX % 10 === 0) S.points--; save(); } } } px = c.x; pz = c.z;
      for (const q of items.values()) {
        const rx = c.x - q.x, rz = c.z - q.z, f = rx * q.dx + rz * q.dz, lat = -rx * q.dz + rz * q.dx, was = q.f; q.f = f; const along = hx * q.dx + hz * q.dz;
        if (q.kind === 'cam' && along > 0.7 && f < 0 && f > -300 && lat > q.lo - 4 && lat < q.hi + 4 && (!cam || -f < cam.d)) cam = { d: -f, limit: q.e.sp };
        if (was == null || was >= 0 || was < -6 || f < 0 || lat < q.lo || lat > q.hi || along < 0.8 || c.v <= 0) continue;
        if (q.kind === 'red') { const g = w.signal(q.st.id, q.st.ph, w.clock()); const seen = passed.get(q.st.id); if (g.c === 'r' && kmh > 4 && !(time - seen < 10)) fine('red', q.e.name); passed.set(q.st.id, time); } // вторая линия того же перекрёстка — не новое нарушение
        else { const over = kmh - q.e.sp; if (over > 10) fine(over > 40 ? 'speed3' : over > 20 ? 'speed2' : 'speed1', q.e.name); }
      }
      if (c.bumps > bumps) { if ((c.hitV || 0) > 7) fine('crash'); } bumps = c.bumps;
      const n = kmh > 15 ? w.nearestEdge(c.x, c.z, 14, 3) : null; let bad = false; if (n && n.s > 14 && n.s < n.e.L - 14 && n.d < n.e.hw) { const o = {}; w.pointOn(n.e, n.s, o); const al = hx * o.dx + hz * o.dz, lat = (-(c.x - o.x) * o.dz + (c.z - o.z) * o.dx) * Math.sign(al); bad = Math.abs(al) > 0.9 && (n.e.one ? al < 0 && !w.twin?.(n.e, c) : lat < -1.2); } wrongT = bad ? wrongT + dt : Math.max(0, wrongT - dt * 3); if (wrongT > 2.5) { wrongT = 0; fine('wrong', n.e.name); }
      if (exam && Math.hypot(c.x - exam.x, c.z - exam.z) < 45) end(true);
    },
    pay(i) { const f = S.fines[i]; if (!f || f.paid) return false; if (S.coins < f.sum) { w.say(w.t('Не хватает денег: аккуратная езда приносит 10 000 сумов за километр.')); return false; } S.coins -= f.sum; f.paid = true; save(); return true; },
    theory(ok) { S.theory = !!ok; save(); }, stopExam() { if (exam) end(false); },
    async startExam() { // маршрут 1–2 км от места, где стоит машина
      if (!S.theory || exam) return false; w.busy?.(); if (!w.inCar()) { w.say(w.t('Сначала сядьте в машину')); return false; } const c = w.car, L = [...w.edges()].filter((e) => e.cls <= 3 && e.L > 40 && e.name).map((e) => [e, e.P[e.P.length >> 1]]).filter(([, p]) => { const d = Math.hypot(p[0] - c.x, p[1] - c.z); return d > 450 && d < 1300; });
      for (let k = 0; k < 5 && L.length; k++) { const [e, p] = L.splice(Math.floor(Math.random() * L.length), 1)[0], title = w.t('Экзамен'), r = await w.route(p[0], p[1], title); if (r && r.dist > 600 && r.dist < 4500) { exam = { x: p[0], z: p[1], title, errors: [], e }; w.say(w.t('Экзамен начался: доедьте по навигатору. Красный, встречная или три ошибки — не сдан.')); w.changed?.(); return true; } }
      w.stopNav(); w.say(w.t('Здесь негде проводить экзамен. Перенеситесь в большой город: Ташкент, Самарканд, Андижан.')); return false;
    },
  };
  return api;
}
