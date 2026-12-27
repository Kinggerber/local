// Языки интерфейса Local: русский (исходный), узбекский (латиница), английский.
// Интерфейс написан по-русски; здесь он переводится на лету по словарю «русская строка → перевод»
// (public/i18n/uz.json, public/i18n/en.json). Чего нет в словаре — остаётся по-русски.
// Переводятся только надписи интерфейса: текст, placeholder, title, aria-label, alt.
// Сообщения, посты, имена и всё, что пишут люди, не трогаем: точное совпадение со строкой
// словаря и пропуск полей ввода и блоков с data-noi18n. Выбор хранится только на этом устройстве.
(function () {
  const LANGS = { ru: 'Русский', uz: "O'zbekcha", en: 'English' };
  const KEY = 'pb_lang';
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'CANVAS', 'NOSCRIPT']);
  const CYR = /[А-Яа-яЁё]/;
  let lang = 'ru';
  try { lang = localStorage.getItem(KEY) || 'ru'; } catch { /* без хранилища — по-русски */ }
  if (!LANGS[lang]) lang = 'ru';
  let dict = null, rev = null, pats = [], months = {}, obs = null;
  const textOrig = new WeakMap(); // текстовый узел → { ru, shown }
  const attrOrig = new WeakMap(); // элемент → { attr: { ru, shown } }
  const listeners = [];

  // «⚔️ Арена» → префикс «⚔️ », ядро «Арена», хвост «». Пробелы, эмодзи и знаки по краям сохраняются.
  const SPLIT = /^([^A-Za-zА-Яа-яЁё0-9«(„"]*)([\s\S]*?)([\s:.…!?·,;—–-]*)$/;
  function lookup(core) {
    if (!core) return null;
    const hit = dict[core];
    if (hit) return hit;
    for (const [re, out] of pats) { const m = core.match(re); if (m) return out.replace(/\{(\d)\}/g, (_, i) => { const g = m[Number(i) + 1] ?? ''; return months[g] || tr(g); }); /* подстановки — тоже по словарю и шаблонам («ул. Чинор, Ташкент») */ }
    return null;
  }
  const memo = new Map(), cyrN = (x) => (x.match(/[А-Яа-яЁё]/g) || []).length;
  function tr(s) {
    if (!dict || !s || !CYR.test(s)) return s;
    if (memo.has(s)) return memo.get(s);
    const r = tr0(s);
    if (memo.size > 5000) memo.clear(); /* табло и счётчики меняются постоянно — кэш не растёт без предела */
    memo.set(s, r);
    return r;
  }
  function tr0(s) {
    const m0 = s.match(SPLIT), c0 = m0 && m0[2].replace(/\s+/g, ' '); /* точное совпадение со словарём важнее шаблонов */
    if (c0 && dict[c0]) return m0[1] + dict[c0] + m0[3];
    const direct = lookup(s.trim());
    if (direct) return s.replace(s.trim(), direct);
    const m = s.match(SPLIT);
    if (!m) return s;
    const out = lookup(m[2].replace(/\s+/g, ' '));
    if (out) return m[1] + out + m[3];
    /* составная строка «А · Б · В», «А → Б» или из нескольких предложений — по частям;
       из нескольких способов разбить берём тот, после которого меньше всего осталось по-русски */
    let best = s, left = cyrN(s);
    for (const sep of [' · ', '. ', ' → ', ', ', ' — ', '; ', ' / ', ' и ']) {
      if (!s.includes(sep)) continue;
      const join = sep === ' и ' ? ' ' + (dict['и'] || 'и') + ' ' : sep; /* «А и Б» → «A and B» */
      const done = s.split(sep).map(tr).join(join), n = cyrN(done);
      if (n < left) { best = done; left = n; if (!n) break; }
    }
    return best;
  }
  // уже переведённый текст (узел пересоздал другой скрипт, например иконки) → обратно к русскому исходнику
  function untr(s) {
    if (!rev || !s || CYR.test(s)) return s;
    const t = s.trim();
    if (rev[t]) return s.replace(t, rev[t]);
    const m = s.match(SPLIT);
    const k = m && rev[m[2].replace(/\s+/g, ' ')];
    return k ? m[1] + k + m[3] : s;
  }
  function skipEl(el) {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (SKIP.has(e.tagName.toUpperCase()) || e.isContentEditable || e.hasAttribute('data-noi18n')) return true;
    }
    return false;
  }
  function doText(n) {
    const p = n.parentElement; if (!p || skipEl(p)) return;
    let rec = textOrig.get(n);
    if (!rec || n.data !== rec.shown) { rec = { ru: untr(n.data), shown: n.data }; textOrig.set(n, rec); }
    const want = lang === 'ru' ? rec.ru : tr(rec.ru);
    if (want !== n.data) { rec.shown = want; n.data = want; } else rec.shown = n.data;
  }
  // у поля ввода текст человека не трогаем, а подсказку (placeholder) — переводим
  const attrSkip = (el) => (el.tagName === 'TEXTAREA' ? el.hasAttribute('data-noi18n') || (!!el.parentElement && skipEl(el.parentElement)) : skipEl(el));
  function doAttrs(el) {
    if (attrSkip(el)) return;
    let recs = attrOrig.get(el);
    for (const a of ATTRS) {
      const v = el.getAttribute(a); if (v == null) continue;
      if (!recs) { recs = {}; attrOrig.set(el, recs); }
      let r = recs[a];
      if (!r || v !== r.shown) { r = recs[a] = { ru: untr(v), shown: v }; }
      const want = lang === 'ru' ? r.ru : tr(r.ru);
      if (want !== v) { r.shown = want; el.setAttribute(a, want); }
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { doAttrs(root); if (skipEl(root)) return; }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => { if (n.nodeType === 1 && (SKIP.has(n.tagName.toUpperCase()) || n.hasAttribute('data-noi18n'))) { if (n.tagName === 'TEXTAREA') doAttrs(n); return NodeFilter.FILTER_REJECT; } return NodeFilter.FILTER_ACCEPT; },
    });
    for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }
  function observe() {
    if (obs || lang === 'ru') return;
    obs = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
        else m.addedNodes.forEach(walk);
      }
    });
    obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function compile(d) {
    dict = {}; rev = {}; pats = []; months = d.months || {}; memo.clear();
    for (const [k, v] of Object.entries(d)) {
      if (k === 'months') continue;
      if (k.startsWith('re:')) pats.push([new RegExp('^' + k.slice(3) + '$'), v]);
      else { dict[k] = v; if (!(v in rev)) rev[v] = k; }
    }
  }
  async function load(l) {
    if (l === 'ru') { dict = null; return; } /* rev остаётся: вернуть русский тем узлам, что пересоздали уже переведёнными */
    const r = await fetch('/i18n/' + l + '.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('нет словаря ' + l);
    compile(await r.json());
  }
  function applyDoc() {
    document.documentElement.lang = lang;
    walk(document.body);
  }
  async function set(l) {
    if (!LANGS[l]) return;
    lang = l;
    try { if (l === 'ru') localStorage.removeItem(KEY); else localStorage.setItem(KEY, l); } catch { /* только на этот раз */ }
    try { await load(l); } catch { lang = 'ru'; dict = null; }
    if (lang === 'ru') { if (obs) { obs.disconnect(); obs = null; } }
    applyDoc();
    if (lang !== 'ru') observe();
    listeners.forEach((f) => { try { f(lang); } catch { /* слушатель сам по себе */ } });
  }
  window.I18N = {
    LANGS,
    get lang() { return lang; },
    t: (s) => (lang === 'ru' ? s : tr(s)), // для prompt()/confirm()/alert() и canvas
    set,
    onChange: (f) => listeners.push(f),
    _size: () => (dict ? Object.keys(dict).length + pats.length : 0),
  };
  if (lang !== 'ru') {
    const go = () => { load(lang).then(() => { applyDoc(); observe(); listeners.forEach((f) => f(lang)); }).catch(() => { lang = 'ru'; }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  }
})();
