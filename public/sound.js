// Звук: щелчки интерфейса (6 наборов), дождь и ветер, колокол, птицы, 6 музыкальных станций — всё синтезируется в браузере.
// Свои файлы (плейлист, азан, петух, колокол) хранятся только в этом браузере (IndexedDB) и никуда не отправляются.
(function (root) {
  let ctx = null, master = null;
  const prefs = Object.assign({ ui: true, weather: true, volume: 0.6 }, (() => { try { return JSON.parse(localStorage.getItem('pb_sound')) || {}; } catch { return {}; } })());
  const save = () => { try { localStorage.setItem('pb_sound', JSON.stringify(prefs)); } catch {} };
  const pending = []; // что хотели сыграть до первого нажатия (браузер не даёт звук без действия пользователя)

  function audio() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = prefs.volume;
    master.connect(ctx.destination);
    return ctx;
  }
  const ready = () => ctx && ctx.state === 'running';
  const embedded = !!root.PB_EMBED; // раздел в плавающем окне: звук играет только основная страница
  function unlock() {
    if (embedded || !audio()) return;
    ctx.resume().then(() => { while (pending.length) pending.shift()(); });
  }
  if (root.addEventListener) for (const ev of ['pointerdown', 'keydown']) root.addEventListener(ev, unlock, { capture: true });
  const whenReady = (fn) => (ready() ? fn() : pending.push(fn));

  function noiseBuffer(seconds = 2, brown = false) {
    const len = ctx.sampleRate * seconds, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }
  function tone(freq, { type = 'sine', at = 0, dur = 0.1, gain = 0.1, to = null, attack = 0.005, out = master } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // ---- наборы системных звуков: щелчок, всплытие, успех, уведомление ----
  const THEMES = {
    classic: { title: 'Классика', click: () => tone(1500, { to: 900, dur: 0.06, gain: 0.05, type: 'triangle' }), pop: () => tone(500, { to: 1100, dur: 0.09, gain: 0.06 }),
      success: () => [523, 659, 784].forEach((f, i) => tone(f, { at: i * 0.08, dur: 0.25, gain: 0.06, type: 'triangle' })), notify: () => [880, 1175].forEach((f, i) => tone(f, { at: i * 0.12, dur: 0.4, gain: 0.06 })) },
    soft: { title: 'Мягкий (маримба)', click: () => mallet(880, 0.05), pop: () => mallet(660, 0.06),
      success: () => [523, 659, 784, 1047].forEach((f, i) => mallet(f, 0.05, i * 0.07)), notify: () => [784, 988].forEach((f, i) => mallet(f, 0.07, i * 0.14)) },
    glass: { title: 'Стекло', click: () => tone(2637, { dur: 0.12, gain: 0.025 }), pop: () => tone(1976, { dur: 0.25, gain: 0.035 }),
      success: () => [1568, 2093, 2637].forEach((f, i) => tone(f, { at: i * 0.09, dur: 0.6, gain: 0.03 })), notify: () => [2093, 2637, 3136].forEach((f, i) => tone(f, { at: i * 0.07, dur: 0.8, gain: 0.025 })) },
    retro: { title: 'Ретро 8-бит', click: () => tone(880, { dur: 0.03, gain: 0.03, type: 'square' }), pop: () => tone(440, { to: 880, dur: 0.07, gain: 0.03, type: 'square' }),
      success: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.06, dur: 0.08, gain: 0.03, type: 'square' })), notify: () => [988, 1319].forEach((f, i) => tone(f, { at: i * 0.09, dur: 0.1, gain: 0.03, type: 'square' })) },
    drop: { title: 'Капли', click: () => tone(1200, { to: 500, dur: 0.05, gain: 0.05 }), pop: () => tone(900, { to: 300, dur: 0.12, gain: 0.07 }),
      success: () => [1400, 1000, 1800].forEach((f, i) => tone(f, { to: f * 0.45, at: i * 0.1, dur: 0.12, gain: 0.05 })), notify: () => [1600, 1100].forEach((f, i) => tone(f, { to: f * 0.5, at: i * 0.15, dur: 0.14, gain: 0.06 })) },
    space: { title: 'Космос', click: () => tone(300, { to: 1200, dur: 0.08, gain: 0.03, type: 'sawtooth' }), pop: () => tone(200, { to: 1600, dur: 0.18, gain: 0.025, type: 'sawtooth' }),
      success: () => [392, 523, 784].forEach((f, i) => tone(f, { at: i * 0.1, dur: 0.5, gain: 0.03, type: 'sawtooth' })), notify: () => tone(1800, { to: 600, dur: 0.4, gain: 0.03, type: 'sawtooth' }) },
  };
  // «деревянный» удар: основной тон + быстрый высокий обертон
  function mallet(f, gain, at = 0, out = master) { tone(f, { at, dur: 0.35, gain, attack: 0.002, out }); tone(f * 3.98, { at, dur: 0.08, gain: gain * 0.35, attack: 0.001, out }); }
  const theme = () => THEMES[prefs.theme] || THEMES.classic;

  // шум с фильтром (ударные, шелест пластинки)
  let noiseCache = null;
  function hit({ at = 0, dur = 0.1, gain = 0.2, type = 'highpass', freq = 6000, out = master } = {}) {
    noiseCache ??= noiseBuffer(1);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + at;
    s.buffer = noiseCache; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  const kick = (at, out, gain = 0.5) => tone(150, { at, to: 42, dur: 0.32, gain, attack: 0.002, out });
  const snare = (at, out, gain = 0.16) => { hit({ at, dur: 0.16, gain, freq: 1800, out }); tone(190, { at, dur: 0.08, gain: gain * 0.6, out }); };
  const hat = (at, out, gain = 0.05) => hit({ at, dur: 0.04, gain, freq: 8000, out });
  const N = (semi) => 440 * 2 ** ((semi - 9) / 12); // номер полутона от C4: 0 = до
  // ---- музыкальные станции: музыку сочиняет сам браузер, каждый раз по-новому ----
  const STATIONS = {
    lofi: { title: 'Lo-fi: учёба и работа', icon: '🎧', bpm: 76, bars: [[5, 9, 12, 16], [4, 7, 11, 14], [2, 5, 9, 12], [0, 4, 7, 11]],
      bar(b, at, out, beat, R) {
        const ch = this.bars[b % 4];
        ch.forEach((s) => { tone(N(s), { at, dur: beat * 3.8, gain: 0.03, attack: 0.03, type: 'triangle', out }); tone(N(s) * 1.004, { at, dur: beat * 3.6, gain: 0.015, attack: 0.03, out }); });
        tone(N(ch[0] - 12), { at, dur: beat * 1.8, gain: 0.08, out }); tone(N(ch[0] - 12), { at: at + beat * 2.5, dur: beat, gain: 0.06, out });
        kick(at, out); kick(at + beat * 2.5, out, 0.35); snare(at + beat, out); snare(at + beat * 3, out);
        for (let i = 0; i < 8; i++) hat(at + i * beat * 0.5 + (i % 2 ? beat * 0.08 : 0), out, i % 2 ? 0.025 : 0.04);
        for (let i = 0; i < 3; i++) if (R() < 0.5) tone(N(ch[Math.floor(R() * 4)] + 12), { at: at + Math.floor(R() * 8) * beat * 0.5, dur: beat * 0.9, gain: 0.025, out });
        hit({ at, dur: beat * 4, gain: 0.006, freq: 3000, out }); // шорох пластинки
      } },
    piano: { title: 'Фортепиано: вечер', icon: '🎹', bpm: 68, bars: [[-3, 0, 4], [-7, -3, 0], [0, 4, 7], [-5, -1, 2]],
      bar(b, at, out, beat, R) {
        const ch = this.bars[b % 4], scale = [0, 2, 4, 7, 9, 12, 14, 16];
        ch.forEach((s, i) => [0, 2].forEach((k) => mallet(N(s - 12), 0.03, at + (i + k * 2) * beat * 0.5 + k * beat, out)));
        for (let i = 0; i < 4; i++) if (R() < 0.75) mallet(N(scale[Math.floor(R() * scale.length)] + 12), 0.035, at + i * beat + (R() < 0.3 ? beat * 0.5 : 0), out);
      } },
    synthwave: { title: 'Synthwave: ночной город', icon: '🌆', bpm: 100, bars: [[-3, 0, 4], [-7, -3, 0], [-11, -7, -4], [-5, -1, 2]],
      bar(b, at, out, beat, R) {
        const ch = this.bars[b % 4];
        for (let i = 0; i < 8; i++) tone(N(ch[0] - 24), { at: at + i * beat * 0.5, dur: beat * 0.45, gain: 0.05, type: 'sawtooth', out });
        for (let i = 0; i < 16; i++) tone(N(ch[i % 3] + 12 + (i % 6 === 5 ? 12 : 0)), { at: at + i * beat * 0.25, dur: beat * 0.22, gain: 0.018, type: 'square', out });
        ch.forEach((s) => tone(N(s), { at, dur: beat * 4, gain: 0.02, attack: 0.4, type: 'sawtooth', out }));
        for (let i = 0; i < 4; i++) kick(at + i * beat, out, 0.4);
        snare(at + beat, out, 0.12); snare(at + beat * 3, out, 0.12);
        for (let i = 0; i < 8; i++) hat(at + i * beat * 0.5 + beat * 0.25, out, 0.03);
      } },
    oriental: { title: 'Восточные мотивы', icon: '🪕', bpm: 92, scale: [2, 3, 6, 7, 9, 10, 12, 14],
      bar(b, at, out, beat, R) {
        tone(N(2 - 12), { at, dur: beat * 4.2, gain: 0.035, attack: 0.3, type: 'triangle', out }); // бурдон
        [[0, 'dum'], [1.5, 'tek'], [2, 'dum'], [3, 'tek'], [3.5, 'tek']].forEach(([k, s]) => (s === 'dum' ? tone(95, { at: at + k * beat, to: 60, dur: 0.3, gain: 0.35, out }) : hit({ at: at + k * beat, dur: 0.07, gain: 0.08, freq: 3500, type: 'bandpass', out })));
        let i = Math.floor(R() * 4);
        for (let k = 0; k < 8; k++) { if (R() < 0.25) continue; i = Math.max(0, Math.min(this.scale.length - 1, i + Math.floor(R() * 3) - 1)); tone(N(this.scale[i] + 12), { at: at + k * beat * 0.5, dur: beat * 0.6, gain: 0.04, attack: 0.01, out }); tone(N(this.scale[i] + 24), { at: at + k * beat * 0.5, dur: beat * 0.3, gain: 0.008, out }); }
      } },
    jazz: { title: 'Джаз-кафе', icon: '🎷', bpm: 116, bars: [[2, 5, 9, 12], [7, 11, 14, 17], [0, 4, 7, 11], [9, 13, 16, 19]],
      bar(b, at, out, beat, R) {
        const ch = this.bars[b % 4], sw = beat * 0.66;
        for (let i = 0; i < 4; i++) tone(N(ch[0] - 24 + [0, 4, 7, 5][(i + b) % 4]), { at: at + i * beat, dur: beat * 0.9, gain: 0.07, type: 'triangle', out }); // шагающий бас
        [0.5, 2.5].forEach((k) => ch.forEach((s) => mallet(N(s), 0.016, at + k * beat, out)));
        for (let i = 0; i < 4; i++) { hit({ at: at + i * beat, dur: 0.25, gain: 0.035, freq: 7000, out }); if (i % 2) hit({ at: at + i * beat + sw, dur: 0.15, gain: 0.025, freq: 7000, out }); }
        if (R() < 0.6) for (let k = 0; k < 3; k++) mallet(N(ch[Math.floor(R() * 4)] + 12), 0.025, at + beat * (1 + k) + (k % 2 ? sw : 0), out);
      } },
    ambient: { title: 'Эмбиент: спокойствие', icon: '🌙', bpm: 40, bars: [[-3, 1, 4], [-5, -1, 2], [-7, -3, 0], [-5, -1, 4]],
      bar(b, at, out, beat, R) {
        const ch = this.bars[b % 4];
        ch.forEach((s) => { tone(N(s), { at, dur: beat * 4.6, gain: 0.045, attack: 2, type: 'triangle', out }); tone(N(s) * 2.003, { at, dur: beat * 4.2, gain: 0.01, attack: 2.5, out }); });
        for (let i = 0; i < 4; i++) if (R() < 0.6) tone(N(ch[Math.floor(R() * 3)] + 24), { at: at + 1 + i * beat, dur: beat, gain: 0.018, attack: 0.02, out });
      } },
  };
  // проигрыватель станции: такт за тактом, чуть заранее
  function station(id) {
    const st = STATIONS[id] || STATIONS.lofi, beat = 60 / st.bpm, barLen = beat * 4;
    const bus = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = id === 'synthwave' ? 5000 : 2600; bus.gain.value = 0.55;
    bus.connect(lp).connect(master);
    let b = 0, next = ctx.currentTime + 0.1, R = Math.random;
    const tick = () => { while (next < ctx.currentTime + 1.2) { st.bar(b++, next - ctx.currentTime, bus, beat, R); next += barLen; } };
    tick();
    const timer = setInterval(tick, 300);
    return { stop: () => { clearInterval(timer); bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.4); setTimeout(() => bus.disconnect(), 3000); } };
  }

  // ---- короткие звуки ----
  const fx = {
    click() { if (prefs.ui) whenReady(() => theme().click()); },
    pop() { if (prefs.ui) whenReady(() => theme().pop()); },
    success() { if (prefs.ui) whenReady(() => theme().success()); },
    notify() { if (prefs.ui) whenReady(() => theme().notify()); },
    preview(k) { whenReady(() => { const t = THEMES[k] || THEMES.classic; t.click(); setTimeout(() => t.pop(), 250); setTimeout(() => t.success(), 550); setTimeout(() => t.notify(), 1250); }); },
    // колокол: неравномерные обертоны с долгим затуханием
    bell(times = 3, mul = 1) { // mul — громкость 0…1 (например, тише вдали от храма)
      whenReady(() => {
        const f = 220;
        for (let k = 0; k < times; k++) {
          [[0.5, 0.25, 6], [1, 0.35, 5], [1.183, 0.2, 4], [1.506, 0.15, 3.5], [2, 0.18, 3], [2.5, 0.08, 2.5], [2.662, 0.06, 2], [3.011, 0.05, 1.6], [4.166, 0.04, 1.2]]
            .forEach(([m, g, d]) => tone(f * m, { at: k * 2.2, dur: d, gain: Math.max(0.0002, g * 0.5 * mul), attack: 0.002 }));
        }
      });
    },
    // птицы на рассвете: быстрые свисты с переливом
    birds(count = 9) {
      whenReady(() => {
        for (let i = 0; i < count; i++) {
          const at = Math.random() * 4, base = 2500 + Math.random() * 1800;
          for (let j = 0; j < 3; j++) tone(base, { at: at + j * 0.09, dur: 0.07, to: base * (1.25 + Math.random() * 0.3), gain: 0.03 });
        }
      });
    },
    chime(mul = 1) { whenReady(() => { [659, 880, 1319].forEach((f, i) => tone(f, { at: i * 0.35, dur: 2.2, gain: Math.max(0.0002, 0.08 * mul), attack: 0.01 })); }); },
    thunder() {
      whenReady(() => {
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
        s.buffer = noiseBuffer(3, true); f.type = 'lowpass'; f.frequency.value = 180;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
        s.connect(f).connect(g).connect(master); s.start(t);
      });
    },
  };

  // ---- фон погоды: дождь и ветер ----
  let ambient = null;
  function stopAmbient() {
    if (!ambient) return;
    const a = ambient; ambient = null;
    if (ctx) { a.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.6); setTimeout(() => a.stop(), 2500); } else a.stop();
  }
  function weather(kind) {
    stopAmbient();
    if (!prefs.weather || !['rain', 'storm', 'wind'].includes(kind)) return;
    whenReady(() => {
      if (ambient) return;
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), timers = [];
      src.buffer = noiseBuffer(4, kind === 'wind'); src.loop = true;
      if (kind === 'wind') {
        f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.8;
        const lfo = ctx.createOscillator(), lg = ctx.createGain();
        lfo.frequency.value = 0.15; lg.gain.value = 300; lfo.connect(lg).connect(f.frequency); lfo.start();
        timers.push({ stop: () => lfo.stop() });
      } else { f.type = 'highpass'; f.frequency.value = 900; }
      g.gain.value = 0.0001;
      g.gain.setTargetAtTime(kind === 'wind' ? 0.5 : 0.22, ctx.currentTime, 1);
      src.connect(f).connect(g).connect(master); src.start();
      if (kind !== 'wind') { // отдельные капли
        const drip = setInterval(() => tone(2000 + Math.random() * 2500, { dur: 0.03, gain: 0.015 + Math.random() * 0.02, to: 900 }), 140);
        timers.push({ stop: () => clearInterval(drip) });
      }
      if (kind === 'storm') { const th = setInterval(() => Math.random() < 0.5 && fx.thunder(), 7000); timers.push({ stop: () => clearInterval(th) }); }
      ambient = { kind, gain: g, stop: () => { try { src.stop(); } catch {} timers.forEach((t) => t.stop()); } };
    });
  }

  // ---- своя медиатека в браузере ----
  function db() {
    return new Promise((ok, fail) => {
      const r = indexedDB.open('pb_media', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fail(r.error);
    });
  }
  async function tx(mode, fn) {
    const d = await db();
    return new Promise((ok, fail) => {
      const t = d.transaction('files', mode), s = t.objectStore('files');
      const res = fn(s);
      t.oncomplete = () => ok(res && 'result' in res ? res.result : undefined); // запрос IndexedDB: только его результат
      t.onerror = () => fail(t.error);
    });
  }
  const media = {
    async add(file, kind) { // kind: track | slot:azan | slot:rooster | slot:bell
      if (!/^audio\//.test(file.type)) throw new Error('Нужен звуковой файл (mp3, ogg, wav, m4a)');
      if (file.size > 40 * 1024 * 1024) throw new Error('Файл больше 40 МБ');
      const item = { id: kind.startsWith('slot:') ? kind : 'track:' + Date.now() + ':' + Math.random().toString(36).slice(2, 7), kind, name: file.name.replace(/\.[^.]+$/, '').slice(0, 80), type: file.type, blob: file, added: Date.now() };
      await tx('readwrite', (s) => s.put(item));
      return item;
    },
    async list(kind) { const all = await tx('readonly', (s) => s.getAll()); return (all || []).filter((x) => !kind || x.kind === kind).sort((a, b) => a.added - b.added); },
    async get(id) { return tx('readonly', (s) => s.get(id)); },
    async remove(id) { return tx('readwrite', (s) => s.delete(id)); },
  };

  // ---- музыка: встроенная спокойная мелодия или свой плейлист ----
  const el = root.document ? root.document.createElement('audio') : null;
  let gen = null, queue = [], index = 0, onChange = () => {};
  const music = { playing: false, title: '' };
  async function playIndex(i) {
    if (embedded) return;
    stopMusic(true);
    const items = queue;
    if (!items.length) {
      const id = STATIONS[prefs.station] ? prefs.station : 'lofi';
      whenReady(() => { gen = station(id); music.playing = true; music.station = id; music.title = `${STATIONS[id].icon} ${STATIONS[id].title}`; onChange(music); });
      return;
    }
    music.station = null;
    index = ((i % items.length) + items.length) % items.length;
    const item = await media.get(items[index].id);
    if (!item?.blob) return;
    el.src = URL.createObjectURL(item.blob);
    el.volume = prefs.volume;
    music.title = item.name;
    try { await el.play(); music.playing = true; } catch { music.playing = false; pending.push(() => playIndex(index)); }
    onChange(music);
  }
  function stopMusic(silent) {
    if (gen) { gen.stop(); gen = null; }
    if (el && !el.paused) el.pause();
    if (el?.src) { URL.revokeObjectURL(el.src); el.removeAttribute('src'); }
    music.playing = false;
    if (!silent) onChange(music);
  }
  if (el) el.addEventListener('ended', () => playIndex(index + 1));
  Object.assign(music, {
    stations: Object.fromEntries(Object.entries(STATIONS).map(([k, v]) => [k, { title: v.title, icon: v.icon }])),
    // станция: 'lofi', 'piano', 'synthwave', 'oriental', 'jazz', 'ambient'
    async play(source = 'playlist', shuffle = false) {
      if (STATIONS[source]) { prefs.station = source; save(); source = 'builtin'; }
      queue = source === 'builtin' ? [] : await media.list('track');
      if (shuffle) queue.sort(() => Math.random() - 0.5);
      return playIndex(0);
    },
    next: () => { if (gen && music.station) { const ks = Object.keys(STATIONS); return music.play(ks[(ks.indexOf(music.station) + 1) % ks.length]); } return playIndex(index + 1); },
    prev: () => playIndex(index - 1),
    stop: () => stopMusic(),
    onChange: (fn) => { onChange = fn; },
  });

  // свой звук для слота (азан, петух, колокол); если файла нет — замена синтезом или ничего
  async function slot(name, fallback, mul = 1) { // mul — громкость 0…1 относительно общей
    if (embedded) return false;
    let item = null;
    try { item = await media.get('slot:' + name); } catch {}
    if (!item?.blob) return fallback ? fallback() : false;
    const a = new Audio(URL.createObjectURL(item.blob));
    a.volume = Math.max(0, Math.min(1, prefs.volume * mul));
    a.play().catch(() => pending.push(() => a.play()));
    return true;
  }

  function setVolume(v) {
    prefs.volume = Math.max(0, Math.min(1, v)); save();
    if (master) master.gain.value = prefs.volume;
    if (el) el.volume = prefs.volume;
  }
  const api = { prefs, save, ...fx, themes: Object.fromEntries(Object.entries(THEMES).map(([k, v]) => [k, v.title])), weather, stopAmbient, media, music, slot, setVolume, unlock, state: () => (ctx ? ctx.state : 'none'), ambientKind: () => ambient?.kind || null };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Sound = api;
})(typeof window !== 'undefined' ? window : globalThis);
