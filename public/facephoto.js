// Аватар по своему фото: выбор снимка, кадрирование по овалу, подбор цветов кожи, волос и глаз.
// Всё считается в браузере. Наружу отдаётся только обрезанный снимок 384×384 (JPEG, без метаданных — canvas их не переносит),
// и то лишь если человек сам решит показывать фото.
(function (root) {
  const OUT = 384, VIEW = 320;
  const css = `
  .fp-modal { position: fixed; inset: 0; z-index: 70; background: #000b; display: grid; place-items: center; padding: 12px; }
  .fp-box { background: var(--panel, #fff); color: var(--text, #111); border-radius: 18px; padding: 16px; width: min(420px, 100%); max-height: calc(100vh - 24px); overflow: auto; display: grid; gap: 10px; }
  .fp-box h3 { margin: 0; font-size: 18px; }
  .fp-stage { position: relative; width: ${VIEW}px; height: ${VIEW}px; max-width: 100%; margin: 0 auto; border-radius: 14px; overflow: hidden; background: #111; touch-action: none; cursor: grab; }
  .fp-stage canvas { width: 100%; height: 100%; display: block; }
  .fp-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .fp-row input[type=range] { flex: 1; }
  .fp-sw { display: flex; gap: 12px; flex-wrap: wrap; } .fp-sw label { display: grid; gap: 2px; font-size: 12px; justify-items: center; }
  .fp-sw input[type=color] { width: 46px; height: 34px; padding: 2px; }
  .fp-box .muted { font-size: 12px; color: var(--muted, #666); margin: 0; }
  .fp-opt { display: flex; gap: 8px; align-items: flex-start; font-size: 14px; } .fp-opt input { margin-top: 3px; }`;
  let styled = false;
  const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
  const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;

  // ---------- цвета по снимку (снимок уже выровнен по овалу) ----------
  function region(data, cx, cy, rad) {
    const px = [];
    const x0 = Math.floor((cx - rad) * OUT), x1 = Math.ceil((cx + rad) * OUT), y0 = Math.floor((cy - rad) * OUT), y1 = Math.ceil((cy + rad) * OUT);
    for (let y = Math.max(0, y0); y < Math.min(OUT, y1); y++) for (let x = Math.max(0, x0); x < Math.min(OUT, x1); x++) {
      const i = (y * OUT + x) * 4; px.push([data[i], data[i + 1], data[i + 2]]);
    }
    return px;
  }
  // средний цвет средней по яркости половины: без бликов и теней
  function midColor(px, from = 0.25, to = 0.75) {
    if (!px.length) return null;
    const s = [...px].sort((a, b) => lum(a) - lum(b)).slice(Math.floor(px.length * from), Math.max(Math.floor(px.length * to), Math.floor(px.length * from) + 1));
    const m = s.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]).map((v) => v / s.length);
    return m;
  }
  function analyze(canvas) {
    const data = canvas.getContext('2d').getImageData(0, 0, OUT, OUT).data;
    const skin = midColor([...region(data, 0.36, 0.6, 0.045), ...region(data, 0.64, 0.6, 0.045), ...region(data, 0.5, 0.3, 0.05)]);
    // волосы: над лбом; если там то же, что кожа (лысина, фон похожего цвета) — по бокам
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let hair = midColor([...region(data, 0.44, 0.065, 0.04), ...region(data, 0.56, 0.065, 0.04)], 0.15, 0.6); // полоса над овалом
    const side = midColor([...region(data, 0.2, 0.32, 0.05), ...region(data, 0.8, 0.32, 0.05)], 0.15, 0.6);
    if (side && (!hair || dist(hair, skin) < 45)) hair = side;
    // глаза: самые тёмные пиксели в зоне глаз — радужка и зрачок; чуть светлее, чтобы цвет читался
    const eyesRaw = midColor([...region(data, 0.4, 0.46, 0.028), ...region(data, 0.6, 0.46, 0.028)], 0.05, 0.3);
    const eyes = eyesRaw && eyesRaw.map((v) => v * 1.25 + 8);
    return { skin: hex(...skin), hair: hair ? hex(...hair) : '#3b2416', eyes: eyes ? hex(...eyes) : '#3b2a1e' };
  }

  // ---------- окно ----------
  function pick({ hasPhoto = false } = {}) {
    if (!styled) { const s = document.createElement('style'); s.textContent = css; document.head.append(s); styled = true; }
    return new Promise((resolve) => {
      const inp = el('<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/*" hidden>');
      document.body.append(inp);
      inp.onchange = async () => {
        const f = inp.files?.[0]; inp.remove();
        if (!f) return resolve(null);
        let img;
        try { img = await createImageBitmap(f); } catch { // createImageBitmap учитывает поворот из EXIF
          try { img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(f); }); }
          catch { alert('Не получилось открыть этот файл. Подойдёт JPEG, PNG или WebP.'); return resolve(null); }
        }
        resolve(await crop(img, { hasPhoto }));
      };
      inp.click();
    });
  }
  // для автотестов и «взять другой снимок»: картинка уже есть
  function fromImage(img, opts) { if (!styled) { const s = document.createElement('style'); s.textContent = css; document.head.append(s); styled = true; } return crop(img, opts || {}); }

  function crop(img, { hasPhoto }) {
    return new Promise((resolve) => {
      const iw = img.width, ih = img.height;
      let rot = 0, zoom = 1, ox = 0, oy = 0; // сдвиг в долях кадра
      const m = el(`<div class="fp-modal" role="dialog" aria-label="Аватар по фото"><div class="fp-box">
        <h3>📷 Аватар по своему фото</h3>
        <p class="muted">Совместите лицо с овалом: передвиньте снимок пальцем или мышью, приблизьте ползунком. Лучше всего — фото анфас при дневном свете.</p>
        <div class="fp-stage"><canvas width="${VIEW * 2}" height="${VIEW * 2}"></canvas></div>
        <div class="fp-row">🔍<input type="range" min="1" max="4" step="0.01" value="1" data-fp="zoom" aria-label="Приблизить"><button type="button" class="secondary" data-fp="rot" title="Повернуть">⟳</button></div>
        <div data-fp="step2" hidden>
          <p style="margin:6px 0"><b>Цвета с фото</b> — поправьте, если нужно:</p>
          <div class="fp-sw"><label>Кожа<input type="color" data-c="skin"></label><label>Волосы<input type="color" data-c="hair"></label><label>Глаза<input type="color" data-c="eyes"></label></div>
          <p style="margin:12px 0 6px"><b>Показывать фото другим?</b> По умолчанию — нет: берутся только цвета, снимок не покидает ваш телефон.</p>
          <label class="fp-opt"><input type="checkbox" data-o="portrait"> <span>Фото профиля — вместо эмодзи и 3D-портрета в чате, рейтинге и списках</span></label>
          <label class="fp-opt"><input type="checkbox" data-o="face3d"> <span>Лицо с фото на 3D-аватаре</span></label>
          <label class="fp-opt" data-fp="mineRow" hidden><input type="checkbox" data-o="mine"> <span>На фото я сам(а). Чужие фото загружать нельзя.</span></label>
          <p class="muted">Снимок хранится на сервере, только если включено одно из двух. Его видят вошедшие участники. Удалить можно в любой момент — и он удаляется вместе с аккаунтом.</p>
        </div>
        <div class="fp-row"><button type="button" data-fp="next">Дальше</button><button type="button" class="secondary" data-fp="cancel">Отмена</button><span class="muted" data-fp="err" style="color:var(--bad,#c00)"></span></div>
      </div></div>`);
      document.body.append(m);
      const cv = m.querySelector('canvas'), g = cv.getContext('2d'), stage = m.querySelector('.fp-stage');
      const q = (s) => m.querySelector(`[data-fp="${s}"]`);
      // кадр: квадрат стороной min(w,h)/zoom вокруг центра со сдвигом
      function draw(ctx, size, guide) {
        ctx.save();
        ctx.fillStyle = '#111'; ctx.fillRect(0, 0, size, size);
        ctx.translate(size / 2, size / 2);
        ctx.rotate((rot * Math.PI) / 2);
        const sw = rot % 2 ? ih : iw, sh = rot % 2 ? iw : ih;
        const scale = (size / Math.min(sw, sh)) * zoom;
        ctx.translate(ox * size, oy * size);
        ctx.drawImage(img, (-iw * scale) / 2, (-ih * scale) / 2, iw * scale, ih * scale);
        ctx.restore();
        if (guide) {
          ctx.save();
          ctx.fillStyle = '#000a';
          ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.ellipse(size / 2, size * 0.5, size * 0.3, size * 0.4, 0, 0, Math.PI * 2); ctx.fill('evenodd');
          ctx.strokeStyle = '#fff'; ctx.lineWidth = size / 160; ctx.setLineDash([size / 40, size / 60]);
          ctx.beginPath(); ctx.ellipse(size / 2, size * 0.5, size * 0.3, size * 0.4, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]); ctx.fillStyle = '#fff8';
          for (const x of [0.4, 0.6]) { ctx.beginPath(); ctx.arc(size * x, size * 0.46, size / 70, 0, Math.PI * 2); ctx.fill(); } // где глаза
          ctx.restore();
        }
      }
      const redraw = () => draw(g, cv.width, true);
      redraw();
      // перетаскивание
      let drag = null;
      stage.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY, ox, oy]; stage.setPointerCapture(e.pointerId); });
      stage.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const k = stage.clientWidth;
        // сдвиг в повёрнутой системе: поворачиваем вектор обратно
        let dx = (e.clientX - drag[0]) / k, dy = (e.clientY - drag[1]) / k;
        for (let i = 0; i < rot; i++) [dx, dy] = [dy, -dx];
        ox = drag[2] + dx; oy = drag[3] + dy; redraw();
      });
      stage.addEventListener('pointerup', () => { drag = null; });
      stage.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.max(1, Math.min(4, zoom * (e.deltaY < 0 ? 1.08 : 0.93))); q('zoom').value = zoom; redraw(); }, { passive: false });
      q('zoom').oninput = (e) => { zoom = Number(e.target.value); redraw(); };
      q('rot').onclick = () => { rot = (rot + 1) % 4; redraw(); };
      let out = null, colors = null;
      const close = (v) => { m.remove(); resolve(v); };
      q('cancel').onclick = () => close(null);
      m.addEventListener('click', (e) => { if (e.target === m) close(null); });
      const opts = () => Object.fromEntries([...m.querySelectorAll('[data-o]')].map((c) => [c.dataset.o, c.checked]));
      m.addEventListener('change', (e) => { if (e.target.dataset.o) { const o = opts(); q('mineRow').hidden = !(o.portrait || o.face3d); } });
      q('next').onclick = () => {
        if (!out) {
          out = document.createElement('canvas'); out.width = out.height = OUT;
          draw(out.getContext('2d'), OUT, false);
          colors = analyze(out);
          for (const [k, v] of Object.entries(colors)) m.querySelector(`[data-c="${k}"]`).value = v;
          q('step2').hidden = false; q('next').textContent = 'Применить';
          stage.style.pointerEvents = 'none'; stage.style.opacity = '.85';
          q('zoom').disabled = true; q('rot').disabled = true;
          if (hasPhoto) m.querySelector('[data-o="face3d"]').checked = true;
          return;
        }
        const o = opts();
        if ((o.portrait || o.face3d) && !o.mine) { q('err').textContent = 'Подтвердите, что на фото вы'; return; }
        for (const k of Object.keys(colors)) colors[k] = m.querySelector(`[data-c="${k}"]`).value;
        out.toBlob((blob) => close({ blob, url: out.toDataURL('image/jpeg', 0.9), colors, portrait: o.portrait, face3d: o.face3d }), 'image/jpeg', 0.9);
      };
    });
  }

  root.FacePhoto = { pick, fromImage, analyze, OUT };
})(window);
