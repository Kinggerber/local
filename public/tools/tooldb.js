// Связь встроенного инструмента с сервером Local: те же вызовы, что у страниц-артефактов
// (window.claude.use('db') и use('user')), но данные лежат на вашем сервере Local, в tool_docs.
// Изменения забираются раз в 2 секунды (и сразу после своей записи); правила записи проверяет сервер.
// Вложенные пути вида evals/<участник>/links/<id> хранятся в коллекции «evlinks» под id «<участник>_<id>».
(function () {
  'use strict';
  const tool = document.currentScript?.dataset.tool;
  if (!tool) return;
  const API = '/api/tooldb/' + tool;
  const cache = new Map(); // coll -> Map(id -> data)
  const subs = new Set();
  let seq = 0, info = null, timer = 0, ready = null;

  const coll = (c) => { if (!cache.has(c)) cache.set(c, new Map()); return cache.get(c); };
  const val = (o, f) => o?.[f];
  const OPS = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '<=': (a, b) => a <= b };
  // путь документа → [коллекция на сервере, id на сервере, id на странице]
  function where2(path) {
    const p = String(path).split('/');
    if (p.length === 4 && p[2] === 'links') return ['evlinks', p[1] + '_' + p[3], p[3]];
    return [p[0], p[1], p[1]];
  }
  // коллекция на странице → [коллекция на сервере, фильтр, как показать id]
  function coll2(c) {
    const p = String(c).split('/');
    if (p.length === 3 && p[2] === 'links') return ['evlinks', [['uid', '==', p[1]]], (id) => id.slice(p[1].length + 1)];
    return [c, [], (id) => id];
  }
  function run(q) {
    const [c, w0, show] = coll2(q.c);
    let rows = [...coll(c).entries()].map(([id, d]) => ({ id: show(id), d }));
    for (const [f, op, v] of [...w0, ...q.w]) rows = rows.filter((r) => (OPS[op] ? OPS[op](val(r.d, f), v) : true));
    if (q.o) { const [f, dir] = q.o; rows.sort((a, b) => ((val(a.d, f) > val(b.d, f)) - (val(a.d, f) < val(b.d, f))) * (dir === 'desc' ? -1 : 1)); }
    if (q.l) rows = rows.slice(0, q.l);
    return { docs: rows.map((r) => ({ id: r.id, data: () => ({ ...r.d }) })), size: rows.length, empty: !rows.length };
  }
  function emit(changedColls) { for (const s of subs) if (!changedColls || changedColls.has(coll2(s.q.c)[0])) { try { s.cb(run(s.q)); } catch (e) { console.error(e); } } }

  async function poll() {
    clearTimeout(timer);
    try {
      let more = true; const ch = new Set();
      while (more) {
        const r = await fetch(`${API}?since=${seq}`, { credentials: 'same-origin' });
        if (!r.ok) throw Object.assign(new Error('http ' + r.status), { status: r.status });
        const j = await r.json();
        info = j;
        for (const d of j.docs) { if (d.data && d.data._del) coll(d.coll).delete(d.id); else coll(d.coll).set(d.id, d.data); ch.add(d.coll); }
        seq = j.seq; more = j.more;
      }
      if (ch.size) emit(ch);
    } catch (e) {
      if (e.status === 401) { for (const s of subs) s.err?.(e); return; }
    }
    timer = setTimeout(poll, document.hidden ? 10000 : 2000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

  function query(c, w = [], o = null, l = 0) {
    const q = { c, w, o, l };
    return {
      where: (f, op, v) => query(c, [...w, [f, op, v]], o, l),
      orderBy: (f, dir = 'asc') => query(c, w, [f, dir], l),
      limit: (n) => query(c, w, o, n),
      get: async () => { await ready; return run(q); },
      onSnapshot(cb, err) {
        const s = { q, cb, err };
        subs.add(s);
        ready.then(() => { if (info) cb(run(q)); else err?.(new Error('нет доступа')); });
        return () => subs.delete(s);
      },
    };
  }
  async function write(path, op, data) {
    const [c, id] = where2(path);
    if (c === 'evlinks' && data) data = { ...data, uid: String(path).split('/')[1] };
    const r = await fetch(API + '/doc', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ coll: c, id, op, data: data || {} }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Запись не прошла');
    if (op === 'delete') coll(c).delete(id); else coll(c).set(id, j.doc);
    emit(new Set([c]));
    poll();
  }
  const db = {
    collection: (c) => query(c),
    doc: (path) => ({ set: (d) => write(path, 'set', d), update: (d) => write(path, 'update', d), delete: () => write(path, 'delete', null), get: async () => { await ready; const [c, id, show] = where2(path); const d = coll(c).get(id); return { id: show, exists: !!d, data: () => d && { ...d } }; } }),
  };
  const names = new Map();
  const user = {
    id: async () => (await ready, info?.me || null),
    name: async () => (await ready, info?.handle || null),
    isOwner: async () => (await ready, !!info?.admin),
    canEdit: async () => (await ready, !!info?.admin),
    async profiles(ids) {
      const need = ids.filter((x) => !names.has(x));
      if (need.length) {
        const r = await fetch(`${API}/profiles?ids=${encodeURIComponent(need.join(','))}`, { credentials: 'same-origin' });
        const j = await r.json();
        for (const id of need) names.set(id, j.profiles?.[id] || { name: 'участник' });
      }
      return Object.fromEntries(ids.map((x) => [x, names.get(x)]));
    },
  };
  ready = poll().then(() => info);
  window.claude = { use: async (name) => { await ready; if (!info) return null; return name === 'db' ? db : name === 'user' ? user : null; /* загрузки файлов и ИИ-разбор в Local не подключены */ } };
})();
