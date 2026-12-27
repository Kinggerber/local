// Плавающие окна: разделы сайта, видеоплееры, заметки и ссылки поверх страницы.
// Окно перетаскивается за заголовок, меняет размер за угол, сворачивается в док, разворачивается на весь экран.
// У окна своя подпись-заметка, цвет рамки с подсветкой и точка состояния:
//   зелёная пульсирует — окно живое (раздел на связи с сервером, плеер открыт), зелёная — открыто,
//   жёлтая — загружается или свёрнуто, красная — нет сети, серая — внешний сайт (открывается во вкладке).
// Положение и настройки окон хранятся только в этом браузере (localStorage).
(function (root) {
  const KEY = 'pb_windows', MAX = 6, MIN_W = 240, MIN_H = 150;
  const COLORS = { blue: '#2b5cff', green: '#12a150', violet: '#7c3aed', pink: '#db2777', orange: '#f2542d', gold: '#d9a100' };
  const STATUS = {
    live: ['#22c55e', 'на связи', true], open: ['#22c55e', 'открыто', false], loading: ['#f59e0b', 'загружается', false],
    min: ['#f59e0b', 'свёрнуто, работает', false], offline: ['#ef4444', 'нет сети', false], external: ['#94a3b8', 'внешний сайт', false],
  };
  let wins = [], z = 0, opts = {}, dock, menu;
  const store = { get() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} } };
  const vw = () => root.innerWidth, vh = () => root.innerHeight;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Math.random().toString(36).slice(2, 10);

  // ---------- что можно открыть ----------
  // Видеоплееры — только официальные адреса встраивания (их разрешает политика страницы)
  function videoEmbed(raw) {
    let u; try { u = new URL(raw); } catch { return null; }
    const host = u.hostname.replace(/^(www\.|m\.)/, ''), seg = u.pathname.split('/').filter(Boolean);
    let id;
    if (host === 'youtu.be') id = seg[0];
    else if (host === 'youtube.com') id = seg[0] === 'watch' ? u.searchParams.get('v') : ['shorts', 'embed', 'live'].includes(seg[0]) ? seg[1] : null;
    if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
    if (host === 'youtube-nocookie.com' && seg[0] === 'embed') return u.href;
    if (host === 'vimeo.com') { const n = seg.find((x) => /^\d+$/.test(x)); if (n) return `https://player.vimeo.com/video/${n}`; }
    if (host === 'player.vimeo.com' || (host === 'tiktok.com' && seg[0] === 'player') || (host === 'instagram.com' && seg[2] === 'embed')) return u.href;
    return null;
  }
  const noAutoplay = (src) => src.replace(/([?&])autoplay=1/, '$1autoplay=0');

  // ---------- оформление ----------
  const css = `
  .fw { position: fixed; z-index: 45; display: flex; flex-direction: column; background: var(--panel, #fff); color: var(--text, #111); border-radius: 14px;
    border: 2px solid var(--fwc); box-shadow: 0 18px 50px #0005; overflow: hidden; min-width: ${MIN_W}px; min-height: ${MIN_H}px; }
  .fw-side .fw-side-btns { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
  .fw-side .fw-side-btns button { min-height: 32px; padding: 4px 10px; font-size: 13px; }
  .fw.glow { box-shadow: 0 0 0 3px color-mix(in srgb, var(--fwc) 35%, transparent), 0 0 26px color-mix(in srgb, var(--fwc) 55%, transparent), 0 18px 50px #0005; }
  .fw.glow.live { animation: fwglow 2.4s ease-in-out infinite; }
  @keyframes fwglow { 50% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--fwc) 45%, transparent), 0 0 38px color-mix(in srgb, var(--fwc) 70%, transparent), 0 18px 50px #0005; } }
  .fw.max { left: 8px !important; top: 8px !important; width: calc(100vw - 16px) !important; height: calc(100vh - 16px) !important; }
  .fw[hidden] { display: none; }
  .fw-bar { display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 10px; cursor: grab; user-select: none; touch-action: none;
    background: linear-gradient(90deg, color-mix(in srgb, var(--fwc) 22%, var(--panel, #fff)), var(--panel, #fff)); border-bottom: 1px solid var(--line, #ddd); }
  .fw-bar:active { cursor: grabbing; }
  .fw-dot { flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--dot); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dot) 25%, transparent); }
  .fw-dot.pulse { animation: fwpulse 1.6s ease-out infinite; }
  @keyframes fwpulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--dot) 70%, transparent); } 100% { box-shadow: 0 0 0 9px transparent; } }
  .fw-titles { flex: 1; min-width: 0; line-height: 1.15; }
  .fw-title { font-weight: 700; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; outline: none; border-radius: 4px; }
  .fw-note { font-size: 12px; color: var(--muted, #666); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; outline: none; border-radius: 4px; min-height: 14px; }
  .fw-title[contenteditable="true"], .fw-note[contenteditable="true"] { background: var(--panel2, #f3f3f3); padding: 0 4px; white-space: normal; cursor: text; user-select: text; }
  .fw-note:empty::before { content: attr(data-ph); opacity: .6; }
  .fw-btn { flex: none; width: 28px; height: 28px; min-height: 0; padding: 0; border-radius: 8px; border: 1px solid transparent; background: transparent; color: inherit; font-size: 14px; line-height: 1; cursor: pointer; }
  .fw-btn:hover { background: var(--panel2, #eee); border-color: var(--line, #ddd); }
  .fw-body { position: relative; flex: 1; min-height: 0; background: var(--bg, #f4f5f8); }
  .fw-body iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: var(--bg, #fff); }
  .fw-body textarea { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; resize: none; padding: 12px; font: 15px/1.5 inherit; background: color-mix(in srgb, var(--fwc) 8%, var(--panel, #fff)); color: inherit; box-sizing: border-box; }
  .fw-ext { padding: 16px; display: grid; gap: 10px; align-content: start; font-size: 14px; }
  .fw-ext b { font-size: 16px; overflow-wrap: anywhere; } .fw-ext a { justify-self: start; }
  .fw-status { position: absolute; right: 8px; bottom: 6px; font-size: 11px; color: var(--muted, #666); background: var(--panel, #fff); padding: 1px 6px; border-radius: 99px; opacity: .9; pointer-events: none; }
  .fw-resize { position: absolute; right: 0; bottom: 0; width: 18px; height: 18px; cursor: nwse-resize; touch-action: none;
    background: linear-gradient(135deg, transparent 50%, var(--fwc) 50%, var(--fwc) 60%, transparent 60%, transparent 70%, var(--fwc) 70%, var(--fwc) 80%, transparent 80%); }
  .fw.max .fw-resize { display: none; }
  .fw-menu { position: absolute; top: 40px; right: 8px; z-index: 2; background: var(--panel, #fff); border: 1px solid var(--line, #ddd); border-radius: 12px; padding: 10px; box-shadow: 0 10px 30px #0004; display: grid; gap: 8px; font-size: 13px; }
  .fw-swatches { display: flex; gap: 6px; } .fw-swatches button { width: 24px; height: 24px; min-height: 0; padding: 0; border-radius: 50%; border: 2px solid transparent; cursor: pointer; }
  .fw-swatches button.on { border-color: var(--text, #111); }
  .fw-dock { position: fixed; right: 18px; bottom: 76px; z-index: 46; display: flex; flex-direction: column-reverse; gap: 6px; align-items: flex-end; max-height: calc(100vh - 160px); }
  .fw-chip { display: flex; align-items: center; gap: 6px; min-height: 34px; padding: 0 12px; border-radius: 99px; border: 2px solid var(--fwc); background: var(--panel, #fff); color: var(--text, #111); font-size: 13px; font-weight: 600; box-shadow: 0 4px 14px #0003; cursor: pointer; max-width: 200px; }
  .fw-chip span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fw-add { width: 40px; height: 40px; min-height: 0; padding: 0; border-radius: 50%; border: 1px solid var(--line, #ddd); background: var(--panel, #fff); color: var(--text, #111); font-size: 18px; box-shadow: 0 4px 14px #0003; cursor: pointer; }
  .fw-pick { position: fixed; right: 70px; bottom: 76px; z-index: 47; width: min(320px, calc(100vw - 24px)); max-height: 70vh; overflow: auto; background: var(--panel, #fff); color: var(--text, #111); border: 1px solid var(--line, #ddd); border-radius: 16px; padding: 12px; box-shadow: 0 18px 50px #0005; }
  .fw-pick h4 { margin: 4px 0 8px; font-size: 13px; color: var(--muted, #666); text-transform: uppercase; letter-spacing: .04em; }
  .fw-pick .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 10px; }
  .fw-pick .grid button { min-height: 36px; font-size: 13px; padding: 0 8px; text-align: left; }
  .fw-pick form { display: flex; gap: 6px; } .fw-pick input { flex: 1; min-width: 0; }
  @media (max-width: 600px) { .fw-dock { right: 12px; bottom: 70px; } .fw-pick { right: 12px; bottom: 124px; } }
  `;

  // ---------- окна ----------
  function save() {
    store.set(wins.map((w) => ({ id: w.id, type: w.type, src: w.src, title: w.title, note: w.note, color: w.color, glow: w.glow, text: w.text,
      x: w.x, y: w.y, w: w.w, h: w.h, min: w.min, max: w.max, camera: !!w.camera })));
  }
  function clampBox(w) {
    w.w = Math.max(MIN_W, Math.min(w.w, vw() - 8)); w.h = Math.max(MIN_H, Math.min(w.h, vh() - 8));
    w.x = Math.max(4 - w.w + 80, Math.min(w.x, vw() - 80)); w.y = Math.max(4, Math.min(w.y, vh() - 40));
  }
  function place(w) {
    clampBox(w);
    Object.assign(w.node.style, { left: w.x + 'px', top: w.y + 'px', width: w.w + 'px', height: w.h + 'px' });
  }
  function front(w) { w.node.style.zIndex = 45; for (const o of wins) if (o !== w) o.node.style.zIndex = 44; z++; }

  function status(w) {
    if (!navigator.onLine && w.type !== 'note') return 'offline';
    if (w.type === 'link') return 'external';
    if (w.type === 'side') return root.Services?.sideState(w.src) === 'open' ? 'live' : 'external'; // окно сервиса рядом: открыто или закрыто
    if (w.min) return w.type === 'note' ? 'open' : 'min';
    if (w.type === 'note') return 'open';
    if (!w.loaded) return 'loading';
    if (w.type === 'section') { try { return w.frame.contentWindow.pbOnline?.() ? 'live' : 'open'; } catch { return 'open'; } }
    return 'live'; // плеер открыт
  }
  function paint(w) {
    const s = status(w), [color, label, pulse] = STATUS[s];
    w.state = s;
    for (const d of [w.dot, w.chipDot]) { if (!d) continue; d.style.setProperty('--dot', color); d.classList.toggle('pulse', pulse); d.title = label; }
    w.node.classList.toggle('live', s === 'live');
    w.node.dataset.state = s;
    if (w.statusEl) w.statusEl.textContent = label;
  }

  function build(w) {
    const n = el('section', 'fw' + (w.glow ? ' glow' : '') + (w.max ? ' max' : ''));
    n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', w.title); n.dataset.fw = w.id;
    n.style.setProperty('--fwc', COLORS[w.color] || COLORS.blue);
    const bar = el('div', 'fw-bar'), dot = el('span', 'fw-dot'), titles = el('div', 'fw-titles');
    const title = el('div', 'fw-title', w.title), note = el('div', 'fw-note', w.note || '');
    note.dataset.ph = 'двойной щелчок — подпись';
    titles.append(title, note);
    const btn = (icon, label, fn) => { const b = el('button', 'fw-btn', icon); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.onclick = (e) => { e.stopPropagation(); fn(); }; return b; };
    bar.append(dot, titles,
      btn('⚙', 'Цвет и подсветка', () => toggleMenu(w)),
      ...(w.type === 'section' ? [btn('↗', 'Открыть раздел на странице', () => opts.onSection?.(w.src))] : []),
      btn('–', 'Свернуть', () => minimize(w, true)),
      btn('▢', 'На весь экран', () => { w.max = !w.max; n.classList.toggle('max', w.max); save(); }),
      btn('✕', 'Закрыть', () => close(w)));
    const body = el('div', 'fw-body'), statusEl = el('span', 'fw-status'), rs = el('div', 'fw-resize');
    rs.title = 'Потяните, чтобы изменить размер';
    if (w.type === 'note') {
      const ta = el('textarea'); ta.value = w.text || ''; ta.placeholder = 'Заметка… сохраняется сама';
      ta.oninput = () => { w.text = ta.value.slice(0, 5000); save(); };
      body.append(ta);
    } else if (w.type === 'side') {
      // сервис, который запрещает встраивание: своё окно браузера справа от Local, здесь — пульт
      const S = root.Services, svc = S?.byId[w.src], box = el('div', 'fw-ext fw-side');
      const line = el('span', 'muted'), row = el('div', 'fw-side-btns');
      const mk = (t, fn, cls = 'secondary') => { const b = el('button', cls, t); b.type = 'button'; b.onclick = (e) => { e.stopPropagation(); fn(); setTimeout(() => { paint(w); draw(); }, 300); }; return b; };
      const draw = () => {
        const st = S?.sideState(w.src) || 'none';
        line.textContent = st === 'open' ? 'Открыт в своём окне справа. Вход и переписка — на самом сервисе; закрыть — как обычное окно, Local это заметит.' : 'Окно закрыто. Сервис запрещает показывать себя внутри других сайтов, поэтому открывается рядом.';
        row.replaceChildren(...(st === 'open'
          ? [mk('👁 Показать', () => S.sideFocus(w.src), '')]
          : [mk('↗ Открыть рядом', () => { if (!S.openSide(w.src)) opts.toast?.('🪟', 'Браузер не дал открыть окно', 'Разрешите всплывающие окна для этого сайта'); }, '')]));
      };
      box.append(el('b', '', `${svc?.icon || '🔗'} ${svc?.title || w.title}`), line, row);
      w.redraw = draw; draw();
      body.append(box);
    } else if (w.type === 'link') {
      const box = el('div', 'fw-ext');
      let host = ''; try { host = new URL(w.src).hostname; } catch {}
      const a = el('a', '', 'Открыть в новой вкладке ↗'); a.href = w.src; a.target = '_blank'; a.rel = 'noopener noreferrer';
      box.append(el('b', '', host), el('span', 'muted', 'Большинство сайтов (соцсети, магазины, мессенджеры) запрещают показывать себя внутри других сайтов, поэтому здесь — закладка с заметкой. Открыть сайт рядом можно в отдельной вкладке.'), a);
      body.append(box);
    } else {
      const f = el('iframe');
      f.title = w.title;
      if (w.type === 'video') {
        f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true;
        f.referrerPolicy = 'strict-origin-when-cross-origin';
        f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-popups');
      }
      if (w.type === 'svc') { // встроенный сервис: только адреса из списка разрешённых; камера и микрофон — только видеовстрече
        if (!root.Services?.embedOk(w.src)) w.src = 'about:blank';
        f.allow = `autoplay; encrypted-media; fullscreen; clipboard-write${w.camera ? '; camera; microphone; display-capture' : ''}`; f.allowFullscreen = true;
        f.referrerPolicy = 'strict-origin-when-cross-origin';
        f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals');
      }
      f.onload = () => { w.loaded = true; paint(w); };
      f.src = w.type === 'section' ? `/?w=1#${encodeURIComponent(w.src)}` : w.src;
      w.frame = f;
      body.append(f);
    }
    body.append(statusEl);
    n.append(bar, body, rs);
    Object.assign(w, { node: n, dot, titleEl: title, noteEl: note, statusEl });

    // перетаскивание за заголовок
    bar.addEventListener('pointerdown', (e) => {
      front(w);
      if (e.target.closest('button') || e.target.isContentEditable || w.max) return;
      // перетаскивание начинается, только когда указатель сдвинулся: щелчки и двойной щелчок по названию работают как обычно
      const sx = e.clientX, sy = e.clientY, ox = w.x, oy = w.y;
      let dragging = false;
      const move = (ev) => {
        if (!dragging) {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
          dragging = true;
          for (const o of wins) if (o.frame) o.frame.style.pointerEvents = 'none'; // iframe не перехватывает мышь
        }
        w.x = ox + ev.clientX - sx; w.y = oy + ev.clientY - sy; place(w);
      };
      const up = () => {
        root.removeEventListener('pointermove', move); root.removeEventListener('pointerup', up); root.removeEventListener('pointercancel', up);
        if (dragging) { for (const o of wins) if (o.frame) o.frame.style.pointerEvents = ''; save(); }
      };
      root.addEventListener('pointermove', move);
      root.addEventListener('pointerup', up);
      root.addEventListener('pointercancel', up);
    });
    n.addEventListener('pointerdown', () => front(w));
    // размер за угол
    rs.addEventListener('pointerdown', (e) => {
      e.preventDefault(); front(w);
      const sx = e.clientX, sy = e.clientY, ow = w.w, oh = w.h;
      rs.setPointerCapture(e.pointerId);
      for (const o of wins) if (o.frame) o.frame.style.pointerEvents = 'none';
      const move = (ev) => { w.w = ow + ev.clientX - sx; w.h = oh + ev.clientY - sy; place(w); };
      const up = () => { rs.removeEventListener('pointermove', move); for (const o of wins) if (o.frame) o.frame.style.pointerEvents = ''; save(); };
      rs.addEventListener('pointermove', move);
      rs.addEventListener('pointerup', up, { once: true });
      rs.addEventListener('pointercancel', up, { once: true });
    });
    // заголовок и подпись правятся двойным щелчком, Enter — сохранить
    for (const [elx, key, max] of [[title, 'title', 60], [note, 'note', 140]]) {
      elx.addEventListener('dblclick', () => { elx.contentEditable = 'true'; elx.focus(); document.getSelection()?.selectAllChildren(elx); });
      elx.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); elx.blur(); } if (e.key === 'Escape') { elx.textContent = w[key] || ''; elx.blur(); } });
      elx.addEventListener('blur', () => {
        elx.contentEditable = 'false';
        w[key] = elx.textContent.replace(/\s+/g, ' ').trim().slice(0, max) || (key === 'title' ? w.title : '');
        elx.textContent = w[key]; if (key === 'title') { n.setAttribute('aria-label', w.title); if (w.chipText) w.chipText.textContent = w.title; }
        save();
      });
    }
    document.body.append(n);
    place(w);
    paint(w);
  }

  function toggleMenu(w) {
    const old = w.node.querySelector('.fw-menu');
    if (old) return old.remove();
    const m = el('div', 'fw-menu');
    const sw = el('div', 'fw-swatches');
    for (const [k, c] of Object.entries(COLORS)) {
      const b = el('button'); b.type = 'button'; b.style.background = c; b.title = k; b.setAttribute('aria-label', 'Цвет ' + k);
      if (w.color === k) b.classList.add('on');
      b.onclick = () => { w.color = k; w.node.style.setProperty('--fwc', c); sw.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); if (w.chip) w.chip.style.setProperty('--fwc', c); save(); };
      sw.append(b);
    }
    const glow = el('label'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!w.glow;
    cb.onchange = () => { w.glow = cb.checked; w.node.classList.toggle('glow', w.glow); save(); };
    glow.append(cb, document.createTextNode(' Подсветка по краям'));
    const rename = el('button', 'secondary', '✎ Название и подпись'); rename.type = 'button';
    rename.onclick = () => { m.remove(); w.noteEl.dispatchEvent(new MouseEvent('dblclick')); };
    m.append(el('b', '', 'Окно'), sw, glow, rename);
    w.node.querySelector('.fw-body').append(m);
  }

  function minimize(w, on) {
    w.min = on;
    w.node.hidden = on;
    renderDock();
    if (!on) front(w);
    paint(w); save();
  }
  function close(w) {
    w.node.remove();
    wins = wins.filter((x) => x !== w);
    renderDock(); save();
  }
  function renderDock() {
    dock.querySelectorAll('.fw-chip').forEach((c) => c.remove());
    for (const w of wins.filter((x) => x.min)) {
      const c = el('button', 'fw-chip'); c.type = 'button'; c.dataset.fwchip = w.id;
      c.style.setProperty('--fwc', COLORS[w.color] || COLORS.blue);
      const d = el('span', 'fw-dot'), t = el('span', '', w.title);
      c.append(d, t); c.title = 'Развернуть: ' + w.title + (w.note ? ' — ' + w.note : '');
      c.onclick = () => minimize(w, false);
      Object.assign(w, { chip: c, chipDot: d, chipText: t });
      dock.append(c); // над кнопкой ⧉, у кнопки чата
      paint(w);
    }
  }

  function open(spec) {
    if (wins.length >= MAX) { opts.toast?.('⧉', 'Окон уже ' + MAX, 'Закройте одно, чтобы открыть новое'); return null; }
    // один раздел или одно видео — одно окно: повторное открытие показывает уже открытое
    const same = wins.find((x) => x.type === spec.type && x.src === spec.src && spec.type !== 'note');
    if (same) { if (same.min) minimize(same, false); front(same); return same; }
    const n = wins.length, small = vw() < 600;
    const W = spec.type === 'video' ? 480 : spec.type === 'side' ? 320 : spec.type === 'svc' ? 460 : 420, H = spec.type === 'video' ? 310 : spec.type === 'side' ? 200 : spec.type === 'svc' ? 560 : 480;
    const w = Object.assign({ id: uid(), color: 'blue', glow: true, note: '', text: '', min: false, max: false,
      w: small ? vw() - 16 : W, h: small ? Math.round(vh() * 0.45) : H,
      x: small ? 8 : vw() - W - 24 - n * 28, y: small ? vh() * 0.4 : 90 + n * 28 }, spec);
    wins.push(w);
    build(w); front(w); save();
    return w;
  }

  // ---------- меню «новое окно» ----------
  function buildPicker() {
    const p = el('div', 'fw-pick'); p.hidden = true; p.id = 'fwPick';
    p.append(el('h4', '', 'Раздел в окне'));
    const grid = el('div', 'grid');
    for (const [k, t] of Object.entries(opts.sections || {})) {
      const b = el('button', 'secondary', t); b.type = 'button'; b.dataset.fwsec = k;
      b.onclick = () => { p.hidden = true; open({ type: 'section', src: k, title: t }); };
      grid.append(b);
    }
    p.append(grid, el('h4', '', 'Заметка или ссылка'));
    const nb = el('button', 'secondary', '📝 Заметка'); nb.type = 'button'; nb.style.marginBottom = '8px';
    nb.onclick = () => { p.hidden = true; open({ type: 'note', src: uid(), title: 'Заметка', color: 'gold' }); };
    const f = el('form'); const inp = el('input'); inp.placeholder = 'https://… видео или сайт'; inp.name = 'url'; inp.setAttribute('aria-label', 'Ссылка');
    const go = el('button', '', 'Открыть'); f.append(inp, go);
    f.noValidate = true; inp.oninput = () => inp.setCustomValidity(''); // ошибка прошлой ссылки не блокирует следующую
    f.onsubmit = (e) => {
      e.preventDefault();
      let u; try { u = new URL(inp.value.trim()); } catch { inp.setCustomValidity('Нужна ссылка https://…'); inp.reportValidity(); return; }
      if (!/^https?:$/.test(u.protocol)) { inp.setCustomValidity('Нужна ссылка https://…'); inp.reportValidity(); return; }
      inp.setCustomValidity('');
      const emb = videoEmbed(u.href);
      open(emb ? { type: 'video', src: emb, title: '🎬 Видео' } : { type: 'link', src: u.href, title: '🔗 ' + u.hostname.replace(/^www\./, '') });
      inp.value = ''; p.hidden = true;
    };
    p.append(nb, f);
    return p;
  }

  function init(o) {
    opts = o || {};
    const st = el('style'); st.textContent = css; document.head.append(st);
    dock = el('div', 'fw-dock'); dock.id = 'fwDock';
    const add = el('button', 'fw-add', '⧉'); add.type = 'button'; add.id = 'fwAdd'; add.title = 'Плавающие окна'; add.setAttribute('aria-label', 'Открыть плавающее окно');
    const picker = buildPicker();
    add.onclick = () => { picker.hidden = !picker.hidden; };
    document.addEventListener('pointerdown', (e) => { if (!picker.hidden && !picker.contains(e.target) && e.target !== add) picker.hidden = true; });
    menu = { btn: add };
    dock.append(add);
    document.body.append(dock, picker);
    for (const s of store.get()) {
      if (wins.length >= MAX) break;
      if (s.type === 'video') s.src = noAutoplay(s.src); // после перезахода плеер не играет сам
      if (s.type === 'section' && !(s.src in (opts.sections || {}))) continue;
      const w = { ...s }; wins.push(w); build(w); if (w.min) w.node.hidden = true;
    }
    renderDock();
    setInterval(() => wins.forEach((w) => { paint(w); if (w.type === 'side') w.redraw?.(); }), 2000);
    for (const ev of ['online', 'offline']) root.addEventListener(ev, () => wins.forEach(paint));
    root.addEventListener('resize', () => wins.forEach(place));
  }

  root.FloatWin = { init, open, videoEmbed, list: () => wins.map((w) => ({ id: w.id, type: w.type, src: w.src, title: w.title, note: w.note, state: w.state, min: w.min, max: w.max, color: w.color, glow: w.glow })) };
})(window);
