// Ночь и знания «Большой карты»: клубы и бары (взрослым, без ставок), вузы, школы, технопарки, цифры экономики.
// После бокала за руль нельзя — вызывайте такси. Всё игровое и только в этом браузере (pb_big_rules → life).
import { som } from './money.mjs';
import * as E from './big-econ.mjs';
import { upcoming } from './big-days.mjs';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const BAR = [['🍋', 'Лимонад', 15, 0], ['🧉', 'Безалкогольный мохито', 30, 0], ['🍸', 'Коктейль', 55, 1], ['🍺', 'Бокал пива', 35, 1]], SOBER = 2 * 36e5;
// w: { rules, t, say, beep, local(), rooms, power(мин), dance(сек), volume() }
export function createLife(w) {
  const { t, rules } = w, S = rules.data, L = (S.life = E.cleanLife(S.life)), m = (n) => som(n, t), now = () => Date.now(), T = (s) => esc(t(s)), save = () => rules.save(); let quiz = null, note = '', wait = 0, ac = null, beat = 0, step = 0, seen = new Set();
  const pay = (n) => !n || rules.spend(n) || (w.say('💸 ' + t('Не хватает денег')), false), free = () => now() - L.t >= E.BREAK, left = (a) => `${Math.max(1, Math.ceil(a / 6e4))} ${t('мин')}`;
  function ask(kind) { let P = E.QUIZ.filter((q) => !seen.has(q[0])); if (!P.length) { seen.clear(); P = E.QUIZ; } const q = P[Math.floor(Math.random() * P.length)]; seen.add(q[0]); quiz = { kind, q: q[0], ok: q[1], all: q.slice(1).sort(() => Math.random() - 0.5) }; }
  const quizHtml = (b) => `<p><b>${T(quiz.q)}</b></p><div class="chipset">${quiz.all.map((a, i) => b('ans:' + i, T(a))).join('')}</div>`;
  function html(B, kind) {
    const out = [], b = (c, x, k = '', off = false) => B('l:' + c, x, k, off), row = (A) => out.push(`<div class="chipset">${A.filter(Boolean).join('')}</div>`), p = (x) => out.push(`<p>${x}</p>`); if (note) p(T(note));
    if (kind === 'club' || kind === 'bar') { row(BAR.map(([ic, n, c], i) => b('drink:' + i, `${ic} ${T(n)} · ${m(c)}`))); if (w.rooms?.on) row([kind === 'club' ? b('dance', '🕺 ' + T('Танцевать'), 'go') : b('chat', '💬 ' + T('Поболтать у стойки'), 'go')]); out.push(`<small>${T('Только для взрослых. После алкоголя за руль нельзя: вызовите такси в телефоне.')}</small>`); if (tipsy()) p(`🚕 ${T('Вы пили: за руль можно через')} ${left(L.tipsy - now())}`); }
    if (kind === 'uni' || kind === 'college') {
      if (L.dip.length) p(`🎓 ${T('Дипломы')}: ${L.dip.map((k) => T(E.FACS[k][1])).join(', ')}`); if (quiz) out.push(quizHtml(b)); else if (!L.f) { p(T('Выберите направление. Восемь семестров, в каждом две лекции и экзамен. Диплом повышает заработок.')); row(Object.entries(E.FACS).filter(([k]) => !L.dip.includes(k)).map(([k, [ic, n, g]]) => b('enrol:' + k, `${ic} ${T(n)} · +${g * 100}%`))); }
      else { p(`${E.FACS[L.f][0]} ${T(E.FACS[L.f][1])} · ${T('семестр')} ${L.term + 1} / ${E.TERMS} · ${T('лекции')} ${L.lec} / ${E.LECTURES}`); row([L.lec < E.LECTURES ? b('lecture', `📚 ${T('Пойти на лекцию')}${L.lec || L.term ? '' : ` · ${m(E.TERM_COST)}`}`, 'go', !free()) : b('exam', '📝 ' + T('Сдать экзамен'), 'go', !free()), b('quit', T('Забрать документы'))]); if (!free()) out.push(`<small>${T('Перерыв до следующего занятия:')} ${left(E.BREAK - now() + L.t)}</small>`); }
      out.push(`<small>${T('Контракт за семестр')}: ${m(E.TERM_COST)}. ${T('Факультеты и цены игровые.')}</small>`);
    }
    if (kind === 'school' || kind === 'edu') { if (quiz) out.push(quizHtml(b)); else row([b('lesson', '✏️ ' + T('Открытый урок: вопрос о стране'), 'go', now() - L.school < 6e5)]); }
    if (kind === 'tech') { const a = E.STEPS[L.step]; if (a) { p(`💡 ${T('Ваш проект')}: ${L.step} / ${E.STEPS.length}`); row([b('step', `🚀 ${T(a[0])} · +${m(a[1])}`, 'go', now() - L.st < E.BREAK)]); if (now() - L.st < E.BREAK) out.push(`<small>${T('Команда работает. Приходите через')} ${left(E.BREAK - now() + L.st)}</small>`); } else p(`🚀 ${T('Продукт запущен и приносит доход')}: ${L.got} / ${E.DAYS} ${T('дней')}`); }
    return out.join('');
  }
  const tipsy = () => L.tipsy > now(), gradeOf = () => Math.max(0, ...L.dip.map((k) => E.FACS[k][2]));
  function answer(i) { const q = quiz; quiz = null; const ok = q.all[i] === q.ok; w.beep(0.2, ok ? 880 : 220); if (q.kind === 'lesson') { L.school = now(); note = ok ? 'Верно! Урок окончен.' : 'Не совсем. Загляните в библиотеку и приходите ещё.'; if (ok) { rules.earn(10); w.power(8); } save(); return; }
    if (!ok) { L.t = now(); L.lec = Math.max(0, L.lec - 1); note = 'Экзамен не сдан. Повторите одну лекцию и попробуйте снова.'; save(); return; } L.term++; L.lec = 0; L.t = now(); if (L.term >= E.TERMS) { L.dip.push(L.f); w.say(`🎓 ${t('Диплом получен')}: ${t(E.FACS[L.f][1])}`); w.salute?.(10); L.f = ''; L.term = 0; note = 'Поздравляем с дипломом! Заработок в поездках вырос.'; } else note = 'Экзамен сдан! Начинается новый семестр.'; save(); }
  function act(cmd) {
    const [a, x] = cmd.split(':'); note = ''; if (a === 'ans' && quiz) { answer(+x); return true; }
    if (a === 'drink') { const d = BAR[+x]; if (!d || !pay(d[2])) return false; w.power(5); if (d[3]) { L.tipsy = Math.max(now(), L.tipsy) + SOBER; w.say(`${d[0]} ${t('За руль сегодня не садитесь')}`); } else w.say(`${d[0]} ${t(d[1])}`); save(); return true; }
    if (a === 'dance') { w.dance(20); w.power(6); return 'close'; } if (a === 'chat') { note = ['Бармен советует съездить в горы на рассвете', 'Говорят, в Самарканде новый поезд', 'Сегодня здесь живая музыка', 'Лучший плов — утром, до одиннадцати'][Math.floor(Math.random() * 4)]; return true; }
    if (a === 'enrol' && E.FACS[x] && !L.f) { L.f = x; L.term = L.lec = 0; L.t = 0; save(); w.say('🎓 ' + t('Вы зачислены')); return true; } if (a === 'quit' && L.f) { L.f = ''; save(); return true; }
    if (a === 'lecture' && L.f && free() && L.lec < E.LECTURES) { if (!L.lec && !L.paid && !pay(E.TERM_COST)) return false; L.lec++; L.paid = L.lec < E.LECTURES; L.t = L.lec < E.LECTURES ? now() : now() - E.BREAK + 6e4; note = 'Лекция прослушана, конспект записан'; save(); return true; }
    if (a === 'exam' && L.f && free() && L.lec >= E.LECTURES) { ask('exam'); return true; } if (a === 'lesson') { ask('lesson'); return true; }
    if (a === 'step' && E.STEPS[L.step] && now() - L.st >= E.BREAK) { const g = E.STEPS[L.step]; L.step++; L.st = now(); rules.earn(g[1]); w.say(`🚀 ${t(g[0])} · +${m(g[1])}`); if (L.step === E.STEPS.length) { L.inc = now(); note = 'Продукт запущен! Тридцать дней он будет приносить доход.'; } save(); return true; }
    return false;
  }
  // ритм в клубе: бас и тарелка, тихо и только внутри
  function music() { const v = w.volume(); if (!(v > 0)) return; try { ac ??= new AudioContext(); } catch { return; } if (ac.state === 'suspended') ac.resume().catch(() => {}); if (beat < ac.currentTime) beat = ac.currentTime + 0.05; while (beat < ac.currentTime + 0.5) { const T0 = beat, k = step++ % 8, tone = (f, to, d, g, type) => { const o = ac.createOscillator(), q = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, T0); o.frequency.exponentialRampToValueAtTime(to, T0 + d); q.gain.setValueAtTime(g * v, T0); q.gain.exponentialRampToValueAtTime(0.0004, T0 + d); o.connect(q).connect(ac.destination); o.start(T0); o.stop(T0 + d); }; if (k % 2 === 0) tone(130, 42, 0.18, 0.16, 'sine'); else tone([110, 131, 98, 147][Math.floor(step / 8) % 4], 105, 0.16, 0.05, 'triangle'); if (k % 4 === 2) tone(5200, 3800, 0.05, 0.015, 'square'); if (k === 3 || k === 6) tone([440, 523, 392, 587][Math.floor(step / 8) % 4], 430, 0.22, 0.03, 'triangle'); beat += 60 / 122 / 2; } }
  return {
    html, act, tipsy, grade: gradeOf, data: L, get quiz() { return quiz; }, reset() { quiz = null; note = ''; },
    /** экран «Страна» в телефоне */
    country() { const d = w.local(), H = upcoming(d, 6), day = (q) => q.toISOString().slice(8, 10) + '.' + q.toISOString().slice(5, 7); return `<h4>${T('Ближайшие праздники')}</h4>${H.map((h) => `<div class="bankrow"><span>${h.icon} ${T(h.name)}${h.off ? ` <small>${T('выходной')}</small>` : ''}</span><b>${h.in ? day(h.date) : T('сегодня')}</b></div>`).join('')}<small>${T('Дни хайитов рассчитаны по луне: точную дату объявляют ближе к празднику.')}</small><h4>${T('Экономика в цифрах')}</h4>${E.ECON.map(([ic, n, v, when, src]) => `<div class="bankrow"><span>${ic} ${T(n)}<br><small>${T(when)} · ${src}</small></span><b>${esc(v)}</b></div>`).join('')}`; },
    tick(dt) { if (w.rooms?.on && w.rooms.place?.k === 'club') music(); if ((wait -= dt) > 0) return; wait = 5; if (L.inc && L.got < E.DAYS) { const k = Math.min(E.DAYS, Math.floor((now() - L.inc) / 864e5)); if (k > L.got) { const n = (k - L.got) * E.INCOME; L.got = k; rules.earn(n); save(); w.say(`🚀 ${t('Доход проекта')} · +${m(n)}`); } } },
    dispose() { ac?.close?.().catch(() => {}); ac = null; },
  };
}
