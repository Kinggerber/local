// Local: онлайн-гонка «Формулы UZ» через сервер Local вместо комнат claude.ai.
// Игра просит window.claude.use('room'): здесь это комнаты на нашем WebSocket (/ws, сообщения fr_*).
// Участники видят только то, что игра кладёт в присутствие (ник в игре, команда, трасса, болид, круги, чат).
// Сохранение файлов — обычной загрузкой браузера. Общей таблицы рекордов claude.ai в Local нет.
(() => {
  if (window.claude && window.claude.use) return;
  let ws = null, open = false, retry = 0;
  const rooms = new Map(); // имя → состояние комнаты
  const url = () => (location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host + '/ws';
  const out = (m) => { if (open) ws.send(JSON.stringify(m)); };

  function connect() {
    if (ws && ws.readyState < 2) return;
    ws = new WebSocket(url());
    ws.onopen = () => { open = true; retry = 0; for (const r of rooms.values()) { r.peers.clear(); out({ type: 'fr_join', room: r.name }); } };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m.type === 'string' && m.type.startsWith('fr_')) onMsg(m); };
    ws.onclose = () => {
      open = false;
      for (const r of [...rooms.values()]) if (r.wait) { r.wait.no(Object.assign(new Error('offline'), { code: 'offline' })); r.wait = null; rooms.delete(r.name); }
      if (rooms.size) setTimeout(connect, Math.min(8000, 800 * 2 ** retry++));
    };
  }

  function emit(r, left = []) {
    const peers = [...r.peers].map(([peer, x]) => ({ peer, kind: 'viewer', presence: x.p, updatedAt: x.at, sameTab: peer === r.me }));
    for (const f of r.subs) try { f.ok({ peers, left: left.map((peer) => ({ peer })) }); } catch (e) { console.warn(e); }
  }

  function onMsg(m) {
    const r = rooms.get(m.room); if (!r) return;
    if (m.type === 'fr_error') {
      if (r.wait) { r.wait.no(Object.assign(new Error(m.code), { code: m.code })); r.wait = null; rooms.delete(r.name); }
      return;
    }
    if (m.type === 'fr_joined') {
      const old = r.me; r.me = m.me; const gone = old && old !== m.me ? [old] : [];
      const now = Date.now();
      r.peers = new Map(m.peers.map((p) => [p.peer, { p: p.presence || {}, at: now }]));
      r.peers.set(r.me, { p: { ...r.mine }, at: now });
      if (Object.keys(r.mine).length) out({ type: 'fr_pres', room: r.name, p: r.mine }); // после переподключения — своё присутствие заново
      if (r.wait) { r.wait.ok(r.api); r.wait = null; }
      return emit(r, gone);
    }
    if (m.type === 'fr_peer') { if (m.peer === r.me) return; r.peers.set(m.peer, { p: m.presence || {}, at: Date.now() }); return emit(r); } // своё — уже показано сразу
    if (m.type === 'fr_left') { r.peers.delete(m.peer); return emit(r, [m.peer]); }
  }

  function join(name) {
    return new Promise((ok, no) => {
      const r = { name, me: null, mine: {}, peers: new Map(), subs: new Set(), wait: { ok, no } };
      r.api = {
        presence(patch) {
          if (!rooms.has(name)) return Promise.reject(new Error('left'));
          for (const [k, v] of Object.entries(patch || {})) { if (v === undefined) delete r.mine[k]; else r.mine[k] = v; }
          if (r.me) { r.peers.set(r.me, { p: { ...r.mine }, at: Date.now() }); emit(r); }
          out({ type: 'fr_pres', room: name, p: patch });
          return Promise.resolve();
        },
        onPeers(fn, err) { const s = { ok: fn, err }; r.subs.add(s); if (r.me) setTimeout(() => emit(r), 0); return () => r.subs.delete(s); },
        leave() { rooms.delete(name); out({ type: 'fr_leave', room: name }); return Promise.resolve(); },
      };
      rooms.set(name, r);
      connect();
      if (open) out({ type: 'fr_join', room: name });
    });
  }

  // сохранение файлов (фото, видео, телеметрия CSV) — обычной загрузкой браузера, без сервера
  const downloads = {
    save({ filename, data, mimeType } = {}) {
      const name = String(filename || 'formula-uz').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120);
      const blob = data instanceof Blob ? data : new Blob([data == null ? '' : data], { type: mimeType || (/\.csv$/i.test(name) ? 'text/csv;charset=utf-8' : 'application/octet-stream') });
      if (blob.size > 512 * 1024 * 1024) return Promise.reject(Object.assign(new Error('too large'), { code: 'too_large' }));
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name; a.style.display = 'none';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return Promise.resolve();
    },
  };

  window.claude = {
    local: true,
    use(what) {
      if (what === 'room') return Promise.resolve({ join });
      if (what === 'downloads') return Promise.resolve(downloads);
      return Promise.reject(Object.assign(new Error('not in Local'), { code: 'not_available' }));
    },
  };
})();
