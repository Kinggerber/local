// GPS-пробежка в реальном времени. Координаты не покидают устройство: наружу (в onUpdate/onStep)
// отдаются только расстояние, время, темп и смещение в метрах от прошлой точки (для персонажа в игре).
// Маршрут можно сохранить файлом GPX на этом устройстве.
const R_EARTH = 6371008.8;
export function metersBetween(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}
// смещение b относительно a: east — на восток, north — на север, метры
export function offsetMeters(a, b) {
  const r = Math.PI / 180, k = Math.cos(((a.lat + b.lat) / 2) * r);
  return { east: (b.lon - a.lon) * r * R_EARTH * k, north: (b.lat - a.lat) * r * R_EARTH };
}
export const fmtPace = (sec) => (Number.isFinite(sec) && sec > 0 && sec < 3600 ? `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}` : '—');
export const fmtTime = (sec) => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };

/**
 * @param {{ onUpdate?: (s) => void, onStep?: (d: {east:number, north:number, dist:number}) => void, geo?: Geolocation, now?: () => number,
 *           maxAccuracy?: number, maxSpeed?: number }} o
 */
export function createGpsRun(o = {}) {
  const geo = o.geo || (typeof navigator !== 'undefined' ? navigator.geolocation : null);
  const now = o.now || (() => Date.now());
  const maxAcc = o.maxAccuracy ?? 40, maxSpeed = o.maxSpeed ?? 9; // быстрее ~9 м/с бегом не бывает — это скачок GPS
  let watch = null, state = 'idle', pts = [], last = null, dist = 0, moving = 0, tStart = 0, tMark = 0, splits = [], nextKm = 1000, skipped = 0, error = '', lock = null, recent = [];
  const stats = () => {
    const t = moving + (state === 'run' ? (now() - tMark) / 1000 : 0);
    while (recent.length > 1 && recent[recent.length - 1].t - recent[0].t > 30000) recent.shift(); // текущий темп — за последние 30 с
    let cur = NaN;
    if (recent.length > 1) { const a = recent[0], b = recent[recent.length - 1], d = b.d - a.d; if (d > 5) cur = (b.t - a.t) / 1000 / (d / 1000); }
    return { state, dist, km: Math.round(dist / 10) / 100, time: t, pace: dist > 20 ? t / (dist / 1000) : NaN, cur, splits: [...splits], points: pts.length, skipped, error, accuracy: last?.acc ?? null };
  };
  const emit = () => o.onUpdate?.(stats());
  function onPos(p) {
    if (state !== 'run') return;
    const c = p.coords, q = { lat: c.latitude, lon: c.longitude, acc: c.accuracy ?? 0, t: now(), ele: c.altitude ?? null };
    if (q.acc > maxAcc) { skipped++; error = `Слабый сигнал GPS (±${Math.round(q.acc)} м) — ждём точнее`; emit(); return; }
    error = '';
    if (!last) { last = q; pts.push(q); recent.push({ t: q.t, d: dist }); emit(); return; }
    const d = metersBetween(last, q), dt = Math.max(0.001, (q.t - last.t) / 1000);
    if (d < Math.max(2, q.acc * 0.25)) { emit(); return; } // стоим на месте: дрожание сигнала не считаем
    if (d / dt > maxSpeed && d > 25) { skipped++; emit(); return; } // скачок
    const off = offsetMeters(last, q);
    dist += d; last = q; pts.push(q); recent.push({ t: q.t, d: dist });
    while (dist >= nextKm) { const t = stats().time, prev = splits.reduce((a, s) => a + s.sec, 0); splits.push({ km: nextKm / 1000, sec: t - prev }); nextKm += 1000; } // отрезки по километру
    o.onStep?.({ east: off.east, north: off.north, dist: d });
    emit();
  }
  function onErr(e) { error = e.code === 1 ? 'Нет доступа к геопозиции: разрешите его для этого сайта' : 'GPS недоступен: ' + (e.message || 'ошибка'); emit(); }
  async function keepAwake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } }
  return {
    get state() { return state; },
    stats,
    start() {
      if (!geo) { error = 'Браузер не умеет определять место'; emit(); return false; }
      if (state === 'run') return true;
      if (state === 'idle') { pts = []; last = null; dist = 0; moving = 0; splits = []; nextKm = 1000; skipped = 0; recent = []; tStart = now(); }
      state = 'run'; tMark = now(); last = null; recent = []; // после паузы первая точка — новая опора, без «телепорта»
      watch = geo.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
      keepAwake(); emit(); return true;
    },
    pause() { if (state !== 'run') return; moving += (now() - tMark) / 1000; state = 'pause'; if (watch !== null) geo.clearWatch(watch); watch = null; lock?.release?.(); lock = null; emit(); },
    finish() {
      if (state === 'run') this.pause();
      const s = stats(); state = 'done'; emit();
      const d = new Date(tStart || now());
      return { distance_km: Math.round(s.dist / 10) / 100, duration_sec: Math.round(s.time), date: new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10), points: pts.length };
    },
    reset() { if (watch !== null) geo?.clearWatch(watch); watch = null; state = 'idle'; pts = []; last = null; dist = 0; moving = 0; splits = []; recent = []; error = ''; emit(); },
    // маршрут — только файлом на этом устройстве
    gpx() {
      const head = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Local" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Пробежка</name><trkseg>\n';
      return head + pts.map((p) => `<trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">${p.ele != null ? `<ele>${p.ele.toFixed(1)}</ele>` : ''}<time>${new Date(p.t).toISOString()}</time></trkpt>`).join('\n') + '\n</trkseg></trk></gpx>\n';
    },
  };
}
