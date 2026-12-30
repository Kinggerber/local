#!/usr/bin/env python3
"""Железные дороги страны → public/big/rail.json.gz

  BIG_SRC=/папка python3 tools/build-big-rail.py

Настоящие пути и вокзалы OpenStreetMap (ODbL, tools/fetch-big.py rail). Путь поезда ищется по графу рельсов от вокзала к вокзалу.
{ tracks: [[вид, x, z, приращения…]], stations: [{ n:[рус, узб, англ], x, z }], trains: [{ id, n, fast, S: [[станция, метр]], V: [[от, км/ч]], T: [[от, до]], P: [x, z, приращения…] }] }
Координаты — дециметры. вид: 1 — главный, 0 — станционный, +2 — мост, +4 — тоннель, +8 — контактная сеть. T — тоннели.
"""
import glob, gzip, heapq, json, math, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.environ.get('BIG_SRC') or sys.exit('задайте BIG_SRC')
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0)); _t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N
def fwd(lat, lon): r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
hyp = math.hypot
def simplify(P, tol):
    keep = {0, len(P) - 1}; st = [(0, len(P) - 1)]
    while st:
        a, b = st.pop(); ax, az = P[a]; dx, dz = P[b][0] - ax, P[b][1] - az; L = hyp(dx, dz) or 1e-9; m, k = 0, -1
        for i in range(a + 1, b):
            d = abs((P[i][0] - ax) * dz - (P[i][1] - az) * dx) / L if L > .01 else hyp(P[i][0] - ax, P[i][1] - az)
            if d > m: m, k = d, i
        if m > tol: keep.add(k); st += [(a, k), (k, b)]
    return sorted(keep)
def delta(P):
    o = []; px = pz = 0
    for x, z in P: a, b = round(x * 10), round(z * 10); o += [a - px, b - pz]; px, pz = a, b
    return o
# вокзалы: где выйти в город. Точка — у пассажирских путей
ST = {'tashkent': ('Ташкент', 'Toshkent', 'Tashkent', 41.2918, 69.2873), 'guliston': ('Гулистан', 'Guliston', 'Guliston', 40.4962, 68.7649), 'jizzakh': ('Джизак', 'Jizzax', 'Jizzakh', 40.0982, 67.8425), 'samarkand': ('Самарканд', 'Samarqand', 'Samarkand', 39.686, 66.929),
      'navoi': ('Навои', 'Navoiy', 'Navoi', 40.073, 65.3963), 'bukhara': ('Бухара', 'Buxoro', 'Bukhara', 39.7225, 64.5484), 'karshi': ('Карши', 'Qarshi', 'Karshi', 38.8214, 65.777), 'termez': ('Термез', 'Termiz', 'Termez', 37.2511, 67.2861),
      'miskin': ('Мискин', 'Miskin', 'Miskin', 41.3801, 61.2641), 'urgench': ('Ургенч', 'Urganch', 'Urgench', 41.5365, 60.6321), 'khiva': ('Хива', 'Xiva', 'Khiva', 41.3772, 60.3766), 'nukus': ('Нукус', 'Nukus', 'Nukus', 42.4378, 59.6427),
      'pop': ('Пап', 'Pop', 'Pop', 40.8573, 71.1494), 'kokand': ('Коканд', "Qo'qon", 'Kokand', 40.519, 70.9285), 'margilan': ('Маргилан', "Marg'ilon", 'Margilan', 40.4426, 71.7231), 'andijan': ('Андижан', 'Andijon', 'Andijan', 40.763, 72.3506), 'namangan': ('Наманган', 'Namangan', 'Namangan', 40.9996, 71.644)}
RUN = [('800', 1, 'tashkent samarkand navoi bukhara'), ('54', 0, 'tashkent guliston jizzakh samarkand karshi termez'), ('56', 0, 'tashkent guliston samarkand navoi bukhara miskin urgench khiva'), ('54N', 0, 'tashkent jizzakh samarkand navoi miskin nukus'), ('60', 0, 'tashkent pop kokand margilan andijan'), ('62', 0, 'tashkent pop namangan andijan')]
W = {}
for f in sorted(glob.glob(f'{SRC}/track-*.json')):
    for e in json.load(open(f, encoding='utf8'))['elements']: W[e['id']] = e
XY, G, NEW = {}, {}, {}
num = lambda v: next((float(q) for q in str(v or '').replace(';', ' ').split() if q.replace('.', '').isdigit()), 0)
for e in W.values():
    t = e['tags']; nd = e['nodes']
    for n, g in zip(nd, e['geometry']): XY.setdefault(n, fwd(g['lat'], g['lon']))
    u = t.get('usage'); cost = 1 if u == 'main' else 1.35 if u == 'branch' or not u else 4; sp = num(t.get('maxspeed')); tun = t.get('tunnel') not in (None, 'no')
    fine = [nd[0]] # длинные прямые делим через 40 м: вокзал бывает посреди перегона
    for a, b in zip(nd, nd[1:]):
        k = max(1, math.ceil(hyp(XY[a][0] - XY[b][0], XY[a][1] - XY[b][1]) / 40))
        for i in range(1, k):
            n = NEW.setdefault((min(a, b), max(a, b), i if a < b else k - i), -1 - len(NEW)); XY[n] = tuple(XY[a][q] + (XY[b][q] - XY[a][q]) * i / k for q in (0, 1)); fine.append(n)
        fine.append(b)
    for a, b in zip(fine, fine[1:]):
        l = hyp(XY[a][0] - XY[b][0], XY[a][1] - XY[b][1])
        for p, q in ((a, b), (b, a)): G.setdefault(p, []).append((q, l * cost, sp, tun))
def nearest(x, z, k=12): return sorted((hyp(p[0] - x, p[1] - z), n) for n, p in XY.items())[:k]
SN = {}
for k, s in ST.items():
    x, z = fwd(s[3], s[4]); SN[k] = nearest(x, z)
    print(k, 'до путей', round(SN[k][0][0]), 'м')
# у вокзалов — съезды между соседними путями: в карте их рисуют не везде
cells = {}
for n, (x, z) in XY.items(): cells.setdefault((x // 60, z // 60), []).append(n)
cross = 0
for s in ST.values():
    x, z = fwd(s[3], s[4])
    for n, p in XY.items():
        if abs(p[0] - x) > 2500 or abs(p[1] - z) > 2500 or len(G[n]) != 2: continue
        a, b = (XY[q[0]] for q in G[n][:2]); L = hyp(a[0] - b[0], a[1] - b[1]) or 1; dx, dz = (a[0] - b[0]) / L, (a[1] - b[1]) / L
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                for m in cells.get((p[0] // 60 + i, p[1] // 60 + j), ()):
                    q = XY[m]; l = hyp(q[0] - p[0], q[1] - p[1])
                    if 30 < l < 60 and .985 < abs((q[0] - p[0]) * dx + (q[1] - p[1]) * dz) / l < .9999 and len(G[m]) == 2 and not any(w[0] == m for w in G[n]):
                        a2, b2 = (XY[w[0]] for w in G[m][:2]); l2 = hyp(a2[0] - b2[0], a2[1] - b2[1]) or 1
                        if abs((a2[0] - b2[0]) * dx + (a2[1] - b2[1]) * dz) / l2 > .99: G[n].append((m, l * 1.2 + 250, 0, False)); G[m].append((n, l * 1.2 + 250, 0, False)); cross += 1
print('съездов', cross)
def path(a, b):
    D = {n: d for d, n in SN[a]} if isinstance(a, str) else {a: 0}; Q = [(d, n) for n, d in D.items()]; heapq.heapify(Q); pr = {}; goal = {n: d for d, n in SN[b]}; seen = set()
    while Q:
        d, n = heapq.heappop(Q)
        if n in seen: continue
        seen.add(n)
        if n in goal: break
        for m, c, *_ in G[n]:
            if d + c < D.get(m, 1e18): D[m] = d + c; pr[m] = n; heapq.heappush(Q, (d + c, m))
    else: return None
    P = [n]
    while P[-1] in pr: P.append(pr[P[-1]])
    return P[::-1]
trains = []; keys = list(ST)
for rid, fast, stops in RUN:
    stops = stops.split(); P = []; S = []
    for a, b in zip(stops, stops[1:]):
        q = path(P[-1] if P else a, b)
        if not q: sys.exit(f'нет пути {a} → {b}')
        if not P: S.append((a, 0)); P = q
        else: P += q[1:]
        S.append((b, len(P) - 1))
    pts = [XY[n] for n in P]; cum = [0]
    for i in range(1, len(pts)): cum.append(cum[-1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    V, T = [], []
    for i in range(1, len(P)):
        _, _, sp, tun = next(q for q in G[P[i - 1]] if q[0] == P[i]); v = min(sp or (200 if fast else 100), 230 if fast else 120); v = max(v, 60)
        if not V or V[-1][1] != v:
            if V and cum[i - 1] - V[-1][0] < 1200: V[-1][1] = min(V[-1][1], v) # короткие участки — без рывков
            else: V.append([round(cum[i - 1]), round(v)])
        if tun:
            if T and cum[i - 1] - T[-1][1] < 60: T[-1][1] = round(cum[i])
            else: T.append([round(cum[i - 1]), round(cum[i])])
    for i in range(1, len(pts) - 1):
        a, b, c = pts[i - 1:i + 2]
        if (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0: print('   разворот', rid, round(cum[i] / 1000, 1), 'км')
    keep = set(simplify(pts, .6)) | {i for _, i in S}; keep = sorted(keep); Q = [pts[i] for i in keep]; c2 = [0]; mp = {}
    for i in range(len(Q)):
        if i: c2.append(c2[-1] + hyp(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]))
        mp[keep[i]] = c2[-1]
    trains.append(dict(id=rid, fast=fast, S=[[keys.index(k), round(mp[i], 1)] for k, i in S], V=V, T=[t for t in T if t[1] - t[0] > 80], P=delta(Q)))
    print(rid, stops, round(cum[-1] / 1000), 'км', len(Q), 'точек; тоннели', T, 'скорости', sorted({v for _, v in V}), [round(b[1] / 1000) for b in trains[-1]['S']])
tr = []
for e in W.values():
    t = e['tags']; p = [XY[n] for n in e['nodes']]; k = (1 if t.get('usage') in ('main', 'branch') else 0) + (2 if t.get('bridge') not in (None, 'no') else 0) + (4 if t.get('tunnel') not in (None, 'no') else 0) + (8 if t.get('electrified') in ('contact_line', 'yes') else 0)
    if len(p) > 1: tr.append([k] + delta([p[i] for i in simplify(p, .5)]))
out = dict(tracks=tr, stations=[dict(id=k, n=list(s[:3]), x=round(fwd(s[3], s[4])[0] * 10), z=round(fwd(s[3], s[4])[1] * 10)) for k, s in ST.items()], trains=trains)
b = gzip.compress(json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0); open(f'{ROOT}/public/big/rail.json.gz', 'wb').write(b); print('путей', len(tr), 'размер', len(b) // 1024, 'КБ')
