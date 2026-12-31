#!/usr/bin/env python3
"""Адреса домов → public/big/a/<клетка>.json.gz и index.json.gz

  BIG_SRC=/папка python3 tools/build-big-addr.py

Улица и номер дома — как их записали люди в OpenStreetMap (ODbL, tools/fetch-big.py). Табличка ставится на ту стену дома, что смотрит на его улицу.
Клетка 1 км: {"s": [улицы], "a": [x дм, z дм, поворот °, улица или -1, номер, …]} — от угла клетки. Имён жильцов в данных нет.
"""
import collections, glob, gzip, json, math, os, re, sys
from concurrent.futures import ProcessPoolExecutor
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.environ.get('BIG_SRC') or sys.exit('задайте BIG_SRC'); CELL = 1000
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0)); _t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N
def fwd(lat, lon): r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
norm = lambda s: re.sub(r"[^\w]", '', (s or '').lower())
def one(f):
    E = json.load(open(f, encoding='utf8'))['elements']; grid = collections.defaultdict(list); out = {}
    for e in E: # точки дорог через каждые 12 м
        t = e.get('tags') or {}; g = e.get('geometry') or []
        if not t.get('highway') or t['highway'] in ('footway', 'steps', 'path', 'cycleway', 'proposed', 'construction', 'platform'): continue
        P = [fwd(p['lat'], p['lon']) for p in g if p]; n = norm(t.get('name'))
        for a, b in zip(P, P[1:]):
            k = max(1, int(math.dist(a, b) / 12))
            for i in range(k + 1): x = a[0] + (b[0] - a[0]) * i / k; z = a[1] + (b[1] - a[1]) * i / k; grid[int(x // 60), int(z // 60)].append((x, z, n))
    for e in E:
        t = e.get('tags') or {}; no = re.sub(r'\s+', '', t.get('addr:housenumber') or '').upper()
        if not t.get('building') or not re.fullmatch(r'\d{1,4}[A-ZА-ЯЁ]?([/-]\d{0,3}[A-ZА-ЯЁ]?)?', no): continue
        g = e.get('geometry') or max((m.get('geometry') or [] for m in e.get('members', []) if m.get('role') != 'inner'), key=len, default=[]); P = [fwd(p['lat'], p['lon']) for p in g if p]
        if len(P) < 4: continue
        if P[0] == P[-1]: P.pop()
        st = re.sub(r'\s+', ' ', t.get('addr:street') or t.get('addr:place') or '').strip()[:46]; want = norm(st); cx = sum(p[0] for p in P) / len(P); cz = sum(p[1] for p in P) / len(P); near = []
        for i in (-1, 0, 1):
            for j in (-1, 0, 1): near += grid.get((int(cx // 60) + i, int(cz // 60) + j), [])
        ar = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1])); s = 1 if ar > 0 else -1; best = None
        for a, b in zip(P, P[1:] + P[:1]):
            L = math.dist(a, b)
            if L < 1.4: continue
            nx, nz = (b[1] - a[1]) / L * s, -(b[0] - a[0]) / L * s; u = min(1.3, L / 2) / L; mx, mz = a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u
            d = min((math.dist((mx + nx * 2, mz + nz * 2), (x, z)) + (0 if want and n == want else 25) + (0 if (x - mx) * nx + (z - mz) * nz > 0 else 60) for x, z, n in near), default=200 - L)
            if best is None or d < best[0]: best = (d, mx, mz, math.degrees(math.atan2(nx, nz)))
        if best: out[f"{e['type']}{e['id']}"] = (round(best[1], 1), round(best[2], 1), round(best[3]) % 360, st, no)
    return out
if __name__ == '__main__':
    A = {}
    with ProcessPoolExecutor(3) as p:
        for q in p.map(one, sorted(glob.glob(f'{SRC}/d-*.json')), chunksize=6): A.update(q)
    C = collections.defaultdict(lambda: ({}, []))
    for x, z, a, st, no in sorted(set(A.values())):
        i, j = int(x // CELL), int(z // CELL); S, L = C[i, j]; L += [round((x - i * CELL) * 10), round((z - j * CELL) * 10), a, S.setdefault(st, len(S)) if st else -1, no]
    D = f'{ROOT}/public/big/a'; os.makedirs(D, exist_ok=True)
    def put(n, o): open(f'{D}/{n}.json.gz', 'wb').write(gzip.compress(json.dumps(o, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0))
    for (i, j), (S, L) in C.items(): put(f'{i}_{j}', {'s': list(S), 'a': L})
    put('index', sorted(f'{i}_{j}' for i, j in C)); print('адресов:', len(A), 'клеток:', len(C), 'с улицей:', sum(1 for q in A.values() if q[3]))
