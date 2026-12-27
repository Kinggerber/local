// Открытки: рисует открытку на canvas (8 дизайнов) — для просмотра, скачивания и отправки.
(function (root) {
  const T = {
    confetti: { bg: ['#7c3aed', '#db2777'], fg: '#ffffff', deco: ['🎉', '🎊', '✨'], scatter: 'confetti' },
    balloons: { bg: ['#38bdf8', '#a78bfa'], fg: '#ffffff', deco: ['🎈', '🎂', '🎁'], scatter: 'balloons' },
    flowers: { bg: ['#fda4af', '#fde68a'], fg: '#4c0519', deco: ['🌸', '🌷', '💐'], scatter: 'emoji' },
    stars: { bg: ['#0f172a', '#312e81'], fg: '#fef3c7', deco: ['✨', '⭐', '🌟'], scatter: 'stars' },
    winter: { bg: ['#0c4a6e', '#1e3a8a'], fg: '#e0f2fe', deco: ['❄️', '🎄', '⛄'], scatter: 'snow' },
    spring: { bg: ['#bbf7d0', '#fef9c3'], fg: '#14532d', deco: ['🌱', '🌼', '🦋'], scatter: 'emoji' },
    crescent: { bg: ['#064e3b', '#0f766e'], fg: '#fef3c7', deco: ['🌙', '✨', '🕌'], scatter: 'stars' },
    minimal: { bg: ['#fafaf9', '#f5f5f4'], fg: '#1c1917', deco: ['🤍'], scatter: 'none' },
  };
  function wrap(g, text, maxW) {
    const out = [];
    for (const para of String(text).split('\n')) {
      if (!para.trim()) { out.push(''); continue; }
      let line = '';
      for (const w of para.split(' ')) {
        const t = line ? line + ' ' + w : w;
        if (g.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
      }
      out.push(line);
    }
    return out;
  }
  // seed — чтобы одна и та же открытка рисовалась одинаково
  function draw(canvas, { template = 'confetti', heading = '', text = '', seed = 1 } = {}) {
    const t = T[template] || T.confetti, W = 900, H = 600;
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d');
    let s = seed >>> 0 || 1;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, t.bg[0]); gr.addColorStop(1, t.bg[1]);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // украшения
    if (t.scatter === 'confetti') for (let i = 0; i < 90; i++) { g.save(); g.translate(rnd() * W, rnd() * H); g.rotate(rnd() * 6); g.fillStyle = `hsl(${rnd() * 360},90%,65%)`; g.fillRect(-6, -3, 12, 6); g.restore(); }
    if (t.scatter === 'stars' || t.scatter === 'snow') for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.7})`; g.beginPath(); g.arc(rnd() * W, rnd() * H, rnd() * (t.scatter === 'snow' ? 4 : 2), 0, 7); g.fill(); }
    if (t.scatter === 'balloons') for (let i = 0; i < 7; i++) { const x = 60 + rnd() * (W - 120), y = 60 + rnd() * 140; g.fillStyle = `hsla(${rnd() * 360},85%,65%,.85)`; g.beginPath(); g.ellipse(x, y, 34, 44, 0, 0, 7); g.fill(); g.strokeStyle = '#ffffff99'; g.beginPath(); g.moveTo(x, y + 44); g.quadraticCurveTo(x + 14, y + 90, x, y + 140); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '64px serif';
    if (t.scatter === 'emoji') for (let i = 0; i < 14; i++) { g.globalAlpha = 0.55; g.fillText(t.deco[i % t.deco.length], rnd() * W, rnd() * H); }
    g.globalAlpha = 1;
    // окно с текстом
    const pad = 70, boxW = W - pad * 2;
    g.fillStyle = template === 'minimal' ? '#ffffff' : 'rgba(0,0,0,.18)';
    if (template === 'flowers' || template === 'spring') g.fillStyle = 'rgba(255,255,255,.55)';
    g.beginPath(); g.roundRect(pad - 20, 120, boxW + 40, H - 170, 28); g.fill();
    g.fillStyle = t.fg;
    g.font = '72px serif';
    g.fillText(t.deco[0], W / 2, 80);
    g.font = 'bold 44px system-ui, sans-serif';
    g.fillText(heading, W / 2, 175, boxW);
    g.font = '28px system-ui, sans-serif';
    let lines = wrap(g, text, boxW - 20);
    if (lines.length > 9) { g.font = '23px system-ui, sans-serif'; lines = wrap(g, text, boxW - 20).slice(0, 12); }
    const lh = parseInt(g.font, 10) * 1.35, top = 230 + Math.max(0, (H - 300 - lines.length * lh) / 2);
    lines.forEach((ln, i) => g.fillText(ln, W / 2, top + i * lh, boxW - 20));
    g.font = '18px system-ui, sans-serif'; g.globalAlpha = 0.7; g.fillText('Local · открытка', W / 2, H - 22); g.globalAlpha = 1;
    return canvas;
  }
  root.Cards = { draw, TEMPLATES: T };
})(window);
