// Голоса героев «Большой карты». Читает только голос самого устройства: текст никуда не отправляется, записей живых людей нет.
const KEY = 'pb_big_voice';
// g — чей голос искать; n — который из подходящих, чтобы герои не звучали одинаково; pitch и rate — характер
export const CAST = {
  dil: { g: 'f', n: 0, pitch: 1.15, rate: 1.08 }, zar: { g: 'f', n: 1, pitch: 1.0, rate: 0.98 }, oz: { g: 'f', n: 2, pitch: 1.28, rate: 1.05 }, mad: { g: 'f', n: 3, pitch: 0.92, rate: 1.02 }, zuh: { g: 'f', n: 4, pitch: 0.8, rate: 0.86 },
  tim: { g: 'm', n: 0, pitch: 1.05, rate: 1.12 }, sar: { g: 'm', n: 1, pitch: 1.22, rate: 1.1 }, bah: { g: 'm', n: 2, pitch: 0.75, rate: 0.95 }, salim: { g: 'm', n: 3, pitch: 0.88, rate: 0.88 }, usto: { g: 'm', n: 4, pitch: 0.7, rate: 0.9 },
  me: { g: '', n: 0, pitch: 1, rate: 1 },
};
const F = /irina|elena|milena|katya|svetlana|dariya|tatyana|alena|zira|hazel|susan|samantha|karen|moira|tessa|fiona|victoria|kate|serena|catherine|linda|heera|madina|female|\bf\d/i, M = /pavel|yuri|dmitry|maxim|artemiy|david|mark|george|james|daniel|alex|fred|oliver|thomas|ravi|sean|sardor|\bmale|\bm\d/i;
export const sexOf = (name) => (F.test(name) ? 'f' : M.test(name) ? 'm' : '');
// список голосов → чем и как говорит герой
export function pick(list, lang, who) {
  const c = CAST[who] || CAST.me, all = list.filter((v) => v.localService && v.lang.toLowerCase().replace('_', '-').split('-')[0] === lang); if (!all.length) return null;
  const same = c.g ? all.filter((v) => sexOf(v.name) === c.g) : [], unsure = c.g ? all.filter((v) => !sexOf(v.name)) : all, from = same.length ? same : unsure.length ? unsure : all, v = from[c.n % from.length];
  const wrong = c.g && sexOf(v.name) && sexOf(v.name) !== c.g; // нужного голоса на устройстве нет — сдвигаем высоту сильнее
  return { voice: v, rate: c.rate, pitch: Math.max(0.3, Math.min(1.9, wrong ? (c.g === 'm' ? c.pitch * 0.6 : c.pitch * 1.4) : c.pitch)) };
}
// что произнести: без кавычек и значков; узбекские буквы в русском тексте русский голос не знает
export const clean = (t, lang) => { let s = String(t).replace(/[«»“”"]/g, '').replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/ · /g, ', '); if (lang === 'ru') s = s.replace(/Ў/g, 'У').replace(/ў/g, 'у').replace(/Қ/g, 'К').replace(/қ/g, 'к').replace(/Ғ/g, 'Г').replace(/ғ/g, 'г').replace(/Ҳ/g, 'Х').replace(/ҳ/g, 'х'); return s.replace(/\s+/g, ' ').trim(); };
// w: { lang(), volume(), change(говорит ли, кто) }
export function createVoices(w) {
  const syn = globalThis.speechSynthesis; let on = true, turn = 0, owner = '', now = null, timer = 0; try { on = localStorage.getItem(KEY) !== '0'; } catch { /* хранилище закрыто */ }
  const voices = () => { try { return syn?.getVoices() || []; } catch { return []; } };
  function stop(who) { if (who && who !== owner) return; turn++; clearTimeout(timer); const was = !!owner; owner = ''; if (now) { now = null; syn.cancel(); } if (was) w.change?.(false); }
  function say(who, text, from) {
    stop(); if (!on || !syn || !text || !(w.volume() > 0)) return; owner = from; const my = turn, t0 = Date.now();
    const go = () => {
      if (my !== turn) return; const list = voices(); if (!list.length && Date.now() - t0 < 2000) { timer = setTimeout(go, 150); return; } // список голосов браузер отдаёт не сразу
      const l = w.lang(), p = pick(list, l, who); if (!p) { owner = ''; return; }
      const u = new SpeechSynthesisUtterance(clean(text, l)), end = () => { if (my !== turn) return; now = null; owner = ''; w.change?.(false); }; Object.assign(u, { voice: p.voice, lang: p.voice.lang, pitch: p.pitch, rate: p.rate, volume: Math.min(1, w.volume()) });
      u.onend = u.onerror = end; now = u; w.change?.(true); syn.speak(u);
    };
    if (syn.speaking || syn.pending) syn.cancel(); timer = setTimeout(go, 40); // сразу после cancel() часть браузеров теряет фразу
  }
  return { say, stop, get busy() { return !!now; }, get on() { return on; }, set on(v) { on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* хранилище закрыто */ } if (!on) stop(); }, has: () => !!pick(voices(), w.lang(), 'me'), ready: () => voices().length > 0 };
}
