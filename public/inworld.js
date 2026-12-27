// Страница Local, открытая внутри мира (биржа Rocket, гараж «Формулы UZ» из ворот «Страны»):
// ссылка «← В Local» становится «← На улицу» и возвращает персонажа к воротам, а не открывает сайт в рамке.
(function () {
  if (window.top === window) return;
  try { if (window.parent.location.origin !== location.origin) return; } catch { return; }
  document.documentElement.classList.add('inworld');
  const leave = (e) => { if (e) e.preventDefault(); window.parent.postMessage({ type: 'local-leave' }, location.origin); };
  const fix = () => {
    const b = document.getElementById('bLocal');
    if (b) { b.textContent = '← На улицу'; b.title = 'Вернуться в мир'; b.addEventListener('click', leave); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fix); else fix();
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !/input|textarea|select/i.test(e.target?.tagName || '')) leave(e); });
})();
