// Разбор GPX-файла из часов или телефона прямо в браузере: на сервер уходят только итоги (дистанция, время, дата), не маршрут.
(function (root) {
  const R = 6371.0088;
  function haversine(a, b) {
    const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function parse(xml) {
    const pts = [];
    const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>|<trkpt\b([^>]*)\/>/g;
    let m;
    while ((m = re.exec(xml))) {
      const attrs = m[1] || m[3] || '', body = m[2] || '';
      const lat = Number((attrs.match(/lat="([-\d.]+)"/) || [])[1]), lon = Number((attrs.match(/lon="([-\d.]+)"/) || [])[1]);
      const time = (body.match(/<time>([^<]+)<\/time>/) || [])[1];
      if (Number.isFinite(lat) && Number.isFinite(lon)) pts.push({ lat, lon, t: time ? Date.parse(time) : NaN });
    }
    if (pts.length < 2) throw new Error('В файле нет трека (точек trkpt)');
    let km = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = haversine(pts[i - 1], pts[i]);
      if (d < 1) km += d; // скачки GPS больше километра между точками пропускаем
    }
    const times = pts.map((p) => p.t).filter(Number.isFinite);
    if (times.length < 2) throw new Error('В треке нет времени точек');
    const start = new Date(Math.min(...times)), end = new Date(Math.max(...times));
    const name = (xml.match(/<trk>[\s\S]*?<name>([^<]{1,100})<\/name>/) || [])[1] || null;
    return { distance_km: Math.round(km * 100) / 100, duration_sec: Math.round((end - start) / 1000), date: start.toISOString().slice(0, 10), points: pts.length, name };
  }
  const api = { parse, haversine };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Gpx = api;
})(typeof window !== 'undefined' ? window : globalThis);
