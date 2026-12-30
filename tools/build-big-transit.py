#!/usr/bin/env python3
"""Метро и автобусы «Большой карты» → public/big/transit-<город>.json.gz

  BIG_SRC=/папка python3 tools/build-big-transit.py

Настоящие линии, станции, входы и маршруты OpenStreetMap (ODbL, tools/fetch-big.py transit). Координаты — дециметры от угла города.
{ lines: [{ id, n, c, h, P, up, S: [[станция, метр]] }], stations: [{ n, x, z, up, L: [линии], E: [[x, z]] }], walk: [[станция, станция]],
  buses: [{ r, a, b, h, f, P, S: [[остановка, метр]] }], stops: [[x, z, [рус, узб]]] }
P — точки приращениями; up — доля открытого пути: [[от, до]] в метрах.
"""
import collections, glob, gzip, json, math, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.environ.get('BIG_SRC') or sys.exit('задайте BIG_SRC')
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0)); _t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N
def fwd(lat, lon): r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
TRAM = {'samarkand'} # в Ташкенте трамваев больше нет, хотя в карте они остались
hyp = math.hypot; COL = {'1': '#d6262b', '2': '#2166c0', '3': '#2b9a47', '4': '#8e44ad'}
TITLE = {'1': ['Чиланзарская линия', "Chilonzor yo'li", 'Chilonzor line'], '2': ['Узбекистанская линия', "O'zbekiston yo'li", "O'zbekiston line"], '3': ['Юнусабадская линия', "Yunusobod yo'li", 'Yunusobod line'], '4': ['Кольцевая линия', "Halqa yo'li", 'Circle line']}
apo = lambda s: re.sub(r"[ʻʼ’‘`´]", "'", s or '').strip()
LAT = str.maketrans('yceopaxCEOPAXTHKBM', 'усеорахСЕОРАХТНКВМ')
def ru(s): return re.sub(r'[А-Яа-яЁё]*[A-Za-z][А-Яа-яЁёA-Za-z]*', lambda m: m[0].translate(LAT) if re.search('[А-Яа-я]', m[0]) else m[0], s) # латинские буквы внутри русского слова
def names(t):
    a = t.get('name', ''); cyr = bool(re.search('[А-Яа-яЁё]', a)); u = apo(t.get('name:uz') or t.get('name:uz-Latn') or ('' if cyr else a)); r = ru(t.get('name:ru') or (a if cyr else '')); e = apo(t.get('name:en') or u)
    if re.search('[А-Яа-я]', u): u = ''
    return [r or u or e, u or e or r, e or u or r]
def chain(ways): # отрезки маршрута по порядку → одна линия; разрыв больше 400 м — новая
    out, best = [], []
    for i, w in enumerate(ways):
        if len(w) < 2: continue
        if not out:
            n = next((q for q in ways[i + 1:] if len(q) > 1), None)
            if n and min(hyp(w[0][0] - p[0], w[0][1] - p[1]) for p in (n[0], n[-1])) < min(hyp(w[-1][0] - p[0], w[-1][1] - p[1]) for p in (n[0], n[-1])): w = w[::-1]
            out = list(w); continue
        e = out[-1]; d0, d1 = (hyp(w[0][0] - e[0], w[0][1] - e[1]), hyp(w[-1][0] - e[0], w[-1][1] - e[1]))
        if w[0] == w[-1] or min(d0, d1) > 30: # кольцевая развязка: войти в ближайшей точке, выйти к следующему отрезку
            k = min(range(len(w)), key=lambda q: hyp(w[q][0] - e[0], w[q][1] - e[1]))
            if hyp(w[k][0] - e[0], w[k][1] - e[1]) < 30:
                n = next((q for q in ways[i + 1:] if len(q) > 1), None); R = (w[:-1] if w[0] == w[-1] else w); ring = R[k:] + R[:k] if w[0] == w[-1] else w[k:]
                if n: j = min(range(len(ring)), key=lambda q: min(hyp(ring[q][0] - p[0], ring[q][1] - p[1]) for p in n)); ring = ring[:j + 1]
                out += ring[1:]; continue
        if min(d0, d1) > 400:
            if len(out) > len(best): best = out
            out = list(w); continue
        out += (w if d0 <= d1 else w[::-1])[1 if min(d0, d1) < 0.5 else 0:]
    return out if len(out) >= len(best) else best
def simplify(P, tol):
    if len(P) < 3: return P
    keep = {0, len(P) - 1}; st = [(0, len(P) - 1)]
    while st:
        a, b = st.pop(); ax, az = P[a]; dx, dz = P[b][0] - ax, P[b][1] - az; L = hyp(dx, dz) or 1e-9; m, k = 0, -1
        for i in range(a + 1, b):
            d = abs((P[i][0] - ax) * dz - (P[i][1] - az) * dx) / L if L > 0.01 else hyp(P[i][0] - ax, P[i][1] - az)
            if d > m: m, k = d, i
        if m > tol: keep.add(k); st += [(a, k), (k, b)]
    return [P[i] for i in sorted(keep)]
def cum(P): S = [0.0]; [S.append(S[-1] + hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])) for i in range(1, len(P))]; return S
def proj(P, S, x, z, lo=0.0): # ближайшая точка линии не раньше lo → (метр, расстояние)
    b = (1e9, 0)
    for i in range(1, len(P)):
        if S[i] < lo: continue
        ax, az = P[i - 1]; dx, dz = P[i][0] - ax, P[i][1] - az; l = S[i] - S[i - 1] or 1e-9; t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (l * l))); s = max(lo, S[i - 1] + t * l); d = hyp(ax + dx * t - x, az + dz * t - z) + max(0, s - lo - 6000) * 0.05
        if d < b[0] - 1: b = (d, s)
    return b[1], b[0]
def delta(P, x0, z0): out = []; px = pz = 0; [(out.extend((round((x - x0) * 10) - px, round((z - z0) * 10) - pz)), (px := round((x - x0) * 10)), (pz := round((z - z0) * 10))) for x, z in P]; return out
AREAS = {a['id']: a for a in json.load(gzip.open(f'{ROOT}/public/big/index.json.gz'))['areas']}; CFG = json.load(open(f'{ROOT}/tools/big-areas.json', encoding='utf8'))
for aid, a in AREAS.items():
    src = CFG[aid].get('src', aid); f = f'{SRC}/routes-{src}.json'; path = f'{ROOT}/public/big/transit-{aid}.json.gz'
    if not os.path.exists(f): print(aid, 'нет данных'); continue
    R = json.load(open(f, encoding='utf8'))['elements']; T = {}
    for q in glob.glob(f'{SRC}/rstops-{src}-*.json'):
        for e in json.load(open(q, encoding='utf8'))['elements']: T[e['type'], e['id']] = e
    rail = json.load(open(f'{SRC}/rail-{src}.json', encoding='utf8'))['elements'] if os.path.exists(f'{SRC}/rail-{src}.json') else []
    inside = lambda x, z, m=0: a['x0'] - m <= x <= a['x1'] + m and a['z0'] - m <= z <= a['z1'] + m
    xy = lambda m: fwd(m['lat'], m['lon']) if 'lat' in m else (lambda g: fwd(sum(q['lat'] for q in g) / len(g), sum(q['lon'] for q in g) / len(g)))([q for q in m.get('geometry') or [] if q]) if m.get('geometry') else None
    geo = lambda r: chain([[fwd(q['lat'], q['lon']) for q in m['geometry'] if q] for m in r['members'] if m['type'] == 'way' and not m['role'].startswith('platform') and m.get('geometry')])
    # ---- метро ----
    lines, stations = [], []; tun = [([fwd(q['lat'], q['lon']) for q in e['geometry'] if q], e.get('tags') or {}) for e in rail if e['type'] == 'way']
    for r in R:
        t = r['tags']
        if t['route'] != 'subway' or any(l['id'] == t.get('ref') for l in lines): continue
        P = geo(r)
        if len(P) < 2: continue
        S = cum(P); st = []
        for m in r['members']:
            e = T.get((m['type'], m['ref'])); q = xy(m)
            if not m['role'].startswith('stop') or not e or not e.get('tags') or not q: continue
            st.append((proj(P, S, *q)[0], names(e['tags'])))
        if len(st) > 1 and st[0][0] > st[-1][0]: P = P[::-1]; S = cum(P); st = [(S[-1] - s, n) for s, n in st]
        st.sort(key=lambda q: q[0]); P2 = simplify(P, 0.35); S2 = cum(P2); k = S2[-1] / S[-1]; l = {'id': t['ref'], 'n': TITLE.get(t['ref'], names(t)), 'c': COL.get(t['ref'], '#666666'), 'h': '05:00-24:00', 'P': delta(P2, a['x0'], a['z0']), 'S': []}
        # открытый путь: эстакада или земля, если у рельсов рядом нет пометки «тоннель»
        up = []; at = lambda s: next(((P2[i - 1][0] + (P2[i][0] - P2[i - 1][0]) * (s - S2[i - 1]) / (S2[i] - S2[i - 1] or 1), P2[i - 1][1] + (P2[i][1] - P2[i - 1][1]) * (s - S2[i - 1]) / (S2[i] - S2[i - 1] or 1)) for i in range(1, len(P2)) if S2[i] >= s), P2[-1])
        def open_at(s):
            x, z = at(s); b = (60, None)
            for w, wt in tun:
                for i in range(1, len(w)):
                    ax, az = w[i - 1]; dx, dz = w[i][0] - ax, w[i][1] - az; L = dx * dx + dz * dz or 1e-9; u = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / L)); d = hyp(ax + dx * u - x, az + dz * u - z)
                    if d < b[0]: b = (d, wt)
            return b[1] is not None and b[1].get('tunnel', 'no') == 'no' and b[1].get('location') != 'underground' and not b[1].get('layer', '0').startswith('-')
        s = 0.0
        while s <= S2[-1]:
            if open_at(s):
                if up and s - up[-1][1] < 90: up[-1][1] = s
                else: up.append([s, s])
            s += 40
        l['up'] = [[round(p), round(q)] for p, q in up if q - p > 500]
        for s, n in st:
            s *= k; x, z = at(s); i = next((i for i, q in enumerate(stations) if q['_l'] == t['ref'] and q['n'][1] == n[1]), None)
            if i is None: i = len(stations); stations.append({'_l': t['ref'], 'n': n, 'x': x, 'z': z, 'up': int(any(p - 30 <= s <= q + 30 for p, q in l['up'])), 'E': []})
            l['S'].append([i, round(s)])
        lines.append(l); print(' ', aid, 'метро', l['id'], len(l['S']), 'станций', round(S2[-1] / 1000, 1), 'км, открыто', l['up'], [stations[i]['n'][0] for i, _ in l['S']])
    for e in rail:
        if e['type'] != 'node' or (e.get('tags') or {}).get('railway') != 'subway_entrance' or not stations: continue
        x, z = fwd(e['lat'], e['lon']); q = min(stations, key=lambda s: hyp(s['x'] - x, s['z'] - z))
        if hyp(q['x'] - x, q['z'] - z) < 330 and len(q['E']) < 8 and all(hyp(x - u, z - v) > 9 for u, v in q['E']): q['E'].append((x, z))
    walk = [[i, j] for i in range(len(stations)) for j in range(i) if stations[i]['_l'] != stations[j]['_l'] and hyp(stations[i]['x'] - stations[j]['x'], stations[i]['z'] - stations[j]['z']) < 420]
    # ---- автобусы ----
    stops, sgrid, buses = [], {}, []
    def stop(x, z, n): # рядом с тем же именем — та же остановка
        for i in (i for u in (-1, 0, 1) for v in (-1, 0, 1) for i in sgrid.get((int(x // 40) + u, int(z // 40) + v), [])):
            if hyp(stops[i][0] - x, stops[i][1] - z) < 32: 
                if n and not stops[i][2]: stops[i][2] = n
                return i
        stops.append([x, z, n]); sgrid.setdefault((int(x // 40), int(z // 40)), []).append(len(stops) - 1); return len(stops) - 1
    cand = [r for r in R if r['tags']['route'] != 'subway' and (r['tags']['route'] != 'tram' or aid in TRAM) and r['tags'].get('ref')]; raw = []
    for r in cand:
        P = geo(r); 
        if len(P) < 2: continue
        P = simplify(P, 0.5); S = cum(P)
        if S[-1] < 1500 or sum(inside(*p) for p in P) < len(P) * 0.35: continue
        A = []; lo = 0.0; ms = [(m, xy(m)) for m in r['members'] if m['role'].startswith('stop')]; pl = [(m, xy(m)) for m in r['members'] if m['role'].startswith('platform')]
        for m, q in (ms if len(ms) >= len(pl) * 0.7 else pl):
            if not q: continue
            s, d = proj(P, S, *q, lo)
            if d > 45: continue
            e = T.get((m['type'], m['ref']), {}).get('tags') or {}; nm = names(e) if e.get('name') else None
            if not nm and pl: # у точки остановки нет имени — оно у площадки рядом
                w = [(hyp(p[0] - q[0], p[1] - q[1]), (T.get((n['type'], n['ref']), {}).get('tags') or {})) for n, p in pl if p]; w = [c for c in w if c[0] < 45 and c[1].get('name')]
                if w: nm = names(min(w, key=lambda c: c[0])[1])
            if A and s - A[-1][0] < 60: continue
            A.append((s, q, nm)); lo = s
        raw.append((r, P, S, A))
    for r, P, S, A in raw:
        for s, q, n in A: stop(*q, n)
    for r, P, S, A in raw:
        t = r['tags']; full = len(A) >= max(4, S[-1] / 2600)
        if full: L = [(stop(*q, n), s) for s, q, n in A]
        else: # остановки в маршруте не указаны: берём известные вдоль него, по правой стороне
            L = []
            for i, (x, z, n) in enumerate(stops):
                s, d = proj(P, S, x, z)
                if d > 16: continue
                k = next((k for k in range(1, len(S)) if S[k] >= s), len(S) - 1); dx, dz = P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]
                if d > 4 and dx * (z - P[k - 1][1]) - dz * (x - P[k - 1][0]) < 0: continue
                L.append((i, s))
            L.sort(key=lambda q: q[1]); L = [q for i, q in enumerate(L) if not i or q[1] - L[i - 1][1] > 120]
        L = [q for q in L if inside(stops[q[0]][0], stops[q[0]][1])]
        if len(L) < 4: continue
        a0, b0 = stops[L[0][0]][2], stops[L[-1][0]][2]; fee = re.match(r'(\d+)', t.get('charge', '')); h = t.get('opening_hours', ''); h = re.search(r'(\d{1,2}:\d\d)-(\d{1,2}:\d\d)', h)
        if any(b['r'] == t['ref'] and b['_e'] == (L[0][0], L[-1][0]) for b in buses): continue
        buses.append({'r': t['ref'], **({'k': 'tram'} if t['route'] == 'tram' else {}), '_e': (L[0][0], L[-1][0]), 'h': f'{h[1]}-{h[2]}' if h else '06:00-22:00', 'f': int(fee[1]) if fee and 500 <= int(fee[1]) <= 20000 else 3000, 'P': delta(P, a['x0'], a['z0']), 'S': [[i, round(s)] for i, s in L]})
    used = sorted({i for b in buses for i, _ in b['S']}); ix = {i: k for k, i in enumerate(used)}
    for b in buses: b['S'] = [[ix[i], s] for i, s in b['S']]; del b['_e']
    d10 = lambda x, z: [round((x - a['x0']) * 10), round((z - a['z0']) * 10)]
    out = {'lines': lines, 'stations': [{'n': s['n'], 'p': d10(s['x'], s['z']), 'up': s['up'], 'E': [d10(*e) for e in s['E']]} for s in stations], 'walk': walk, 'buses': buses, 'stops': [d10(stops[i][0], stops[i][1]) + ([stops[i][2][:2]] if stops[i][2] else []) for i in used]}
    if not lines and not buses:
        if os.path.exists(path): os.remove(path)
        print(aid, 'маршрутов нет'); continue
    with open(path, 'wb') as g: g.write(gzip.compress(json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0))
    print(aid, len(lines), 'линий', len(stations), 'станций', sum(len(s['E']) for s in stations), 'входов, без входа', [s['n'][0] for s in stations if not s['E']], 'переходов', [(stations[i]['n'][0], stations[j]['n'][0]) for i, j in walk], len(buses), 'автобусов', len(used), 'остановок, без имени', sum(1 for i in used if not stops[i][2]), os.path.getsize(path) // 1024, 'КБ')
