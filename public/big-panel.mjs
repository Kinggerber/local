// Панель под «Большой картой»: гараж, права и штрафы, экзамен по теории.
import { CARS, PAINTS } from './autos.mjs';
import { FINES, LIMIT, QUESTIONS, PASS } from './big-rules.mjs';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mixUp = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function mountPanel(root, g) {
  const gar = root.querySelector('#bigGarage'), rul = root.querySelector('#bigRules'); if (!gar || !rul) return; let quiz = null;
  const garage = () => { const me = g.myCar(); gar.innerHTML = `<div class="bigcars">${CARS.map((c) => `<button type="button" class="secondary${c.id === me.id ? ' on' : ''}" data-car="${c.id}" aria-pressed="${c.id === me.id}"><b data-noi18n>${esc(c.name)}</b><small>${esc(c.body)}</small><small><span data-noi18n>${Math.round(c.vmax * 3.6)}</span> <span>км/ч</span></small></button>`).join('')}</div><div class="bigpaints" role="group" aria-label="Цвет машины">${PAINTS.map((p) => `<button type="button" data-paint="${p}" style="background:${p}" aria-label="Цвет ${p}" aria-pressed="${p === me.color}"${p === me.color ? ' class="on"' : ''}></button>`).join('')}</div>`; };
  const rules = () => {
    if (quiz) return drawQuiz(); const S = g.rules.data, ex = g.rules.exam, open = S.fines.map((f, i) => ({ ...f, i })).filter((f) => !f.paid).reverse();
    rul.innerHTML = `<div class="bigstat"><span>${S.practice ? '✅' : '⛔'} <b>${S.practice ? 'Права есть' : 'Прав нет'}</b></span><span>🪙 <b data-noi18n>${S.coins}</b></span><span><span>Штрафные баллы:</span> <b data-noi18n>${S.points} / ${LIMIT}</b></span></div>
      ${ex ? `<p><b>Идёт экзамен.</b> <span>Ошибок:</span> <b data-noi18n>${ex.errors.length}</b></p><button type="button" class="secondary" data-rule="stop">Закончить экзамен</button>` : S.practice ? '' : `<div class="chipset"><button type="button" data-rule="theory"${S.theory ? ' class="secondary"' : ''}>${S.theory ? '✅ Теория сдана' : '📝 Сдать теорию'}</button><button type="button" ${S.theory ? '' : 'disabled class="secondary"'} data-rule="drive">🚗 Экзамен в городе</button></div>`}
      ${open.length ? `<p class="block-title" style="margin-top:10px">Неоплаченные штрафы</p>${open.slice(0, 8).map((f) => `<div class="bigfine"><span><span>${esc(FINES[f.kind]?.[0])}</span></span><b data-noi18n>${f.sum} 🪙</b><button type="button" class="secondary" data-pay="${f.i}">Оплатить</button></div>`).join('')}` : '<p class="muted" style="font-size:13px">Неоплаченных штрафов нет.</p>'}
      <p class="muted" style="font-size:12px">Монеты игровые, купить или вывести их нельзя. Километр без нарушений даёт 10 монет. Суммы, баллы и вопросы — для игры, это не официальный экзамен.</p>`;
  };
  function drawQuiz() {
    const q = quiz.list[quiz.i];
    if (!q) { const ok = quiz.miss <= PASS.miss; rul.innerHTML = `<p><b>${ok ? 'Теория сдана!' : 'Теория не сдана.'}</b> <span>Ошибок:</span> <b data-noi18n>${quiz.miss}</b></p><button type="button" data-rule="done">${ok ? 'Дальше — экзамен в городе' : 'Понятно'}</button>`; if (ok) { const m = quiz; quiz = null; g.rules.theory(true); void m; rules(); } return; }
    rul.innerHTML = `<div class="bigquiz"><p class="muted"><span>Вопрос</span> <span data-noi18n>${quiz.i + 1} / ${quiz.list.length}</span></p>${q.sign ? `<svg viewBox="0 0 48 48" width="84" height="84" role="img" aria-label="Дорожный знак">${q.sign}</svg>` : ''}<p><b>${esc(q.text)}</b></p>${q.opts.map((o, k) => `<button type="button" class="secondary${quiz.done ? (o === q.right ? ' ok' : k === quiz.pick ? ' bad' : '') : ''}" data-opt="${k}"${quiz.done ? ' disabled' : ''}>${esc(o)}</button>`).join('')}${quiz.done ? '<button type="button" data-rule="next">Дальше</button>' : ''}</div>`;
  }
  root.onbig?.abort(); const ac = (root.onbig = new AbortController());
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-car],[data-paint],[data-rule],[data-pay],[data-opt]'); if (!b || !gar.isConnected) return; const d = b.dataset, me = g.myCar();
    if (d.car) { g.setCar(d.car, me.color); garage(); } else if (d.paint) { g.setCar(me.id, d.paint); garage(); } else if (d.pay) g.rules.pay(Number(d.pay));
    else if (d.opt) { const q = quiz.list[quiz.i]; quiz.done = true; quiz.pick = Number(d.opt); if (q.opts[quiz.pick] !== q.right) quiz.miss++; drawQuiz(); }
    else if (d.rule === 'theory' && !g.rules.data.theory) { quiz = { i: 0, miss: 0, done: false, list: mixUp(QUESTIONS).slice(0, PASS.n).map(([text, opts, sign]) => ({ text, sign, right: opts[0], opts: mixUp(opts) })) }; drawQuiz(); }
    else if (d.rule === 'next') { quiz.i++; quiz.done = false; drawQuiz(); } else if (d.rule === 'done') { quiz = null; rules(); }
    else if (d.rule === 'drive') g.rules.startExam().then((ok) => { if (ok) document.getElementById('worldView')?.scrollIntoView({ block: 'nearest' }); }); else if (d.rule === 'stop') g.rules.stopExam();
  }, { signal: ac.signal });
  garage(); rules(); return { refresh: () => { if (gar.isConnected && !quiz) rules(); } };
}
