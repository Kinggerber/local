#!/usr/bin/env python3
"""Большая карта Узбекистана в масштабе 1:1 → public/big/ (кусками, сжатый JSON и PNG).

  BIG_SRC=/папка python3 tools/build-big.py            # всё
  BIG_SRC=/папка python3 tools/build-big.py terrain    # только рельеф (меняется редко)

Исходники скачивает tools/fetch-big.py. Дороги, дома, вода © участники OpenStreetMap (ODbL); рельеф — Terrain Tiles.
Координаты: метры, x — на восток, z — на юг от точки (64.6° в. д., 41.4° с. ш.), равноугольная коническая проекция.
Куски: d/ — подробные 512 м (улицы, дома, деревья), r/ — 16 384 м (дороги и вода страны), h/ — 65 536 м (высоты через 512 м).
"""
import collections, concurrent.futures, gc, glob, gzip, hashlib, heapq, json, math, multiprocessing, os, random, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageColor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from big_street import Street

SRC = os.environ.get('BIG_SRC') or sys.exit('задайте BIG_SRC')
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); OUT = os.environ.get('BIG_OUT') or f'{ROOT}/public/big'
DT, RT, HT, HC = 512, 16384, 65536, 512

# ---------- проекция ----------
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0))
_t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N
def fwd(lat, lon):
    r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
def inv_np(x, z):
    q = RHO0 + z; r = np.hypot(x, q); a = np.arctan2(x, q); return np.degrees(2 * np.arctan((F / r) ** (1 / N)) - math.pi / 2), np.degrees(LON0 + a / N)

def write_json(path, d):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + '.gz', 'wb') as f: f.write(gzip.compress(json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0))
def clean(sub, ext):
    for f in glob.glob(f'{OUT}/{sub}/*{ext}'): os.remove(f)
def in_ring(x, z, r):
    c = False; j = len(r) - 1
    for i in range(len(r)):
        (xi, zi), (xj, zj) = r[i], r[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi: c = not c
        j = i
    return c
def area2(p): return sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p)))
def simplify(p, tol):
    if len(p) < 3: return p
    keep = [0, len(p) - 1]; st = [(0, len(p) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        (ax, az), (bx, bz) = p[a], p[b]; dx, dz = bx - ax, bz - az; L = math.hypot(dx, dz); m = -1; md = tol
        for i in range(a + 1, b):
            d = abs((p[i][0] - ax) * dz - (p[i][1] - az) * dx) / L if L > 1e-6 else math.hypot(p[i][0] - ax, p[i][1] - az)
            if d > md: md, m = d, i
        if m > 0: keep.append(m); st += [(a, m), (m, b)]
    return [p[i] for i in sorted(set(keep))]
def delta(pts, ox, oz, k=10):
    out = []; px = pz = 0
    for x, z in pts:
        a, b = round((x - ox) * k), round((z - oz) * k); out += [a - px, b - pz]; px, pz = a, b
    return out

UZ = json.load(open(f'{ROOT}/public/country/uz.json', encoding='utf8')); PJ = UZ['proj']
old_ll = lambda x, z: (PJ['lat0'] - z / PJ['kz'], PJ['lon0'] + x / PJ['kx'])
BORDER = [[fwd(*old_ll(x, z)) for x, z in r] for r in UZ['border']]
# «внутри страны» — растром 1 км с запасом 2 км: граница в данных обобщённая
BX = min(p[0] for r in BORDER for p in r) - 8000; BZ = min(p[1] for r in BORDER for p in r) - 8000
BW = int((max(p[0] for r in BORDER for p in r) + 8000 - BX) / 500); BH = int((max(p[1] for r in BORDER for p in r) + 8000 - BZ) / 500)
_im = Image.new('L', (BW, BH)); _d = ImageDraw.Draw(_im)
for r in BORDER: _d.polygon([((x - BX) / 500, (z - BZ) / 500) for x, z in r], fill=1)
_d2 = ImageDraw.Draw(_im)
for r in BORDER: _d2.line([((x - BX) / 500, (z - BZ) / 500) for x, z in r + r[:1]], fill=1, width=6)
INSIDE = np.array(_im)
def inside(x, z):
    i, j = int((x - BX) / 500), int((z - BZ) / 500); return 0 <= i < BW and 0 <= j < BH and INSIDE[j, i] > 0

def load(pattern):
    seen = {}
    late = tuple(k for k, a in json.load(open(f'{HERE}/big-areas.json', encoding='utf8')).items() if a.get('resort')) # новые участки — в конце: номера перекрёстков в старых кусках не меняются
    for f in sorted(glob.glob(f'{SRC}/{pattern}'), key=lambda f: (os.path.basename(f).split('-')[1] in late if '-' in os.path.basename(f) else False, f)):
        for e in json.load(open(f, encoding='utf8'))['elements']: seen.setdefault((e['type'], e['id']), e)
    return seen.values()
def geom(e): return [fwd(g['lat'], g['lon']) for g in e['geometry'] if g]
def rings(e):
    """Контуры way или relation: (внешние, внутренние)."""
    if e['type'] == 'way':
        p = geom(e); return ([p[:-1]] if len(p) > 3 and p[0] == p[-1] else []), []
    res = {'outer': [], 'inner': []}
    for role in res:
        segs = [geom(m) for m in e.get('members', []) if m['type'] == 'way' and m.get('geometry') and (m.get('role') or 'outer') == role]
        segs = [s for s in segs if len(s) > 1]
        while segs:
            c = segs.pop()
            while c[0] != c[-1]:
                for i, s in enumerate(segs):
                    if s[0] == c[-1]: c += s[1:]; break
                    if s[-1] == c[-1]: c += s[-2::-1]; break
                else: break
                segs.pop(i)
            if len(c) > 3 and c[0] == c[-1]: res[role].append(c[:-1])
    return res['outer'], res['inner']

# ---------- рельеф ----------
def lakes():
    out = []
    for e in load('water-*.json'):
        if e.get('tags', {}).get('natural') != 'water': continue
        for p in rings(e)[0]:
            a = abs(area2(p)) / 2; cx = sum(q[0] for q in p) / len(p); cz = sum(q[1] for q in p) / len(p)
            if a > 2.5e5 and any(inside(x, z) for x, z in p[::max(1, len(p) // 12)]): out.append((a, simplify(p, 25 if a < 5e7 else 60), e.get('tags', {}).get('water') == 'river', e.get('tags', {})))
    return out

def terrain():
    z, n = 9, 512; files = [tuple(map(int, os.path.basename(f)[:-4].split('_'))) for f in glob.glob(f'{SRC}/terrain/*.png')]
    x0, y0 = min(f[0] for f in files), min(f[1] for f in files); w = max(f[0] for f in files) - x0 + 1; h = max(f[1] for f in files) - y0 + 1
    big = np.zeros((h * 256, w * 256), np.float32)
    for x, y in files:
        a = np.asarray(Image.open(f'{SRC}/terrain/{x}_{y}.png').convert('RGB')).astype(np.float32)
        big[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    for ax in (0, 1): big = (np.roll(big, 1, ax) + 2 * big + np.roll(big, -1, ax)) / 4  # шаг источника ≈ 230 м, сетки — 512 м
    i0, i1 = math.floor(BX / HT), math.floor((BX + BW * 500) / HT); j0, j1 = math.floor(BZ / HT), math.floor((BZ + BH * 500) / HT)
    nc = HT // HC; NW = (i1 - i0 + 1) * nc + 3; NH = (j1 - j0 + 1) * nc + 3
    xs = i0 * HT + (np.arange(NW) - 1) * HC; zs = j0 * HT + (np.arange(NH) - 1) * HC; X, Z = np.meshgrid(xs, zs)
    lat, lon = inv_np(X, Z); u = (lon + 180) / 360 * n * 256 - x0 * 256 - .5; v = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n * 256 - y0 * 256 - .5
    u = np.clip(u, 0, big.shape[1] - 2); v = np.clip(v, 0, big.shape[0] - 2); ui, vi = u.astype(int), v.astype(int); fu, fv = u - ui, v - vi
    H = (big[vi, ui] * (1 - fu) + big[vi, ui + 1] * fu) * (1 - fv) + (big[vi + 1, ui] * (1 - fu) + big[vi + 1, ui + 1] * fu) * fv
    # природные зоны — из карты «Страны» (пески, оазисы, камень)
    g = UZ['grid']; im = np.asarray(Image.open(f'{ROOT}/public/country/uz-height.png').convert('RGB'))[..., 2]
    gi = np.clip(((lon - PJ['lon0']) * PJ['kx'] - g['x0']) / g['cell'], 0, g['w'] - 1).round().astype(int); gj = np.clip((-(lat - PJ['lat0']) * PJ['kz'] - g['z0']) / g['cell'], 0, g['h'] - 1).round().astype(int)
    M = im[gj, gi].copy(); mk = g['mask']; M &= 255 ^ mk['lake']
    levels = []
    for a, p, river, tg in LAKES:
        m = Image.new('L', (NW, NH)); ImageDraw.Draw(m).polygon([((x - xs[0]) / HC, (y - zs[0]) / HC) for x, y in p], fill=1); m = np.array(m) > 0
        ring = [H[min(NH - 1, max(0, round((y - zs[0]) / HC))), min(NW - 1, max(0, round((x - xs[0]) / HC)))] for x, y in p]
        lv = float(np.percentile(ring, 30)) if not river else None; levels.append(lv)
        if river: H[m] -= 1.5
        else: H[m] = np.minimum(H[m], lv - 2.5)
        M[m] |= mk['lake']
    os.makedirs(f'{OUT}/h', exist_ok=True); clean('h', '.png'); tiles = []
    q = np.clip((H + 100) * 4, 0, 65535).round().astype(np.uint16)
    for j in range(j1 - j0 + 1):
        for i in range(i1 - i0 + 1):
            a = q[j * nc:j * nc + nc + 3, i * nc:i * nc + nc + 3]; m = M[j * nc:j * nc + nc + 3, i * nc:i * nc + nc + 3]
            big_m = M[max(0, (j - 1) * nc):(j + 2) * nc, max(0, (i - 1) * nc):(i + 2) * nc]
            if not (big_m & mk['uz']).any(): continue
            Image.fromarray(np.dstack([(a >> 8).astype(np.uint8), (a & 255).astype(np.uint8), m])).save(f'{OUT}/h/{i + i0}_{j + j0}.png', optimize=True); tiles.append([i + i0, j + j0])
    np.save(f'{SRC}/lake-levels.npy', np.array([v if v is not None else 1e9 for v in levels]))
    json.dump({'tiles': tiles, 'mask': mk}, open(f'{SRC}/terrain.json', 'w')); print('рельеф:', len(tiles), 'кусков')

# ---------- дороги ----------
CLS = {'motorway': 0, 'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 3, 'residential': 4, 'unclassified': 4, 'living_street': 4, 'busway': 4, 'service': 5, 'footway': 6, 'path': 6, 'pedestrian': 6, 'cycleway': 6, 'steps': 6}
DEF_LANES = {0: (3, 4), 1: (3, 4), 2: (2, 4), 3: (2, 2), 4: (1, 2), 5: (1, 1), 6: (0, 0)}
KMH = [100, 70, 60, 60, 40, 20, 0]
numf = lambda s: float(re.match(r'\s*([\d.]+)', s or '').group(1)) if re.match(r'\s*\d', s or '') else None
def names(t):
    n = t.get('name') or t.get('name:uz') or t.get('name:ru')
    if not n: return None
    uz = t.get('name:uz') or t.get('name', ''); ru = t.get('name:ru') or (n if re.search('[а-яА-Я]', n) else '')
    return [ru or uz, uz or ru]

def turn_lanes(t, ln):
    """Стрелки по полосам слева направо: 1 налево, 2 прямо, 4 направо, 8 разворот."""
    v = t.get('turn:lanes') or t.get('turn:lanes:forward')
    if not v or not re.search('left|right|reverse', v.replace('merge_to_', 'm')): return None
    out = []
    for lane in v.split('|'):
        b = 0
        for q in lane.split(';'): b |= 1 if q in ('left', 'slight_left', 'sharp_left') else 4 if q in ('right', 'slight_right', 'sharp_right') else 8 if q == 'reverse' else 2
        out.append(b)
    return out if len(out) == ln else None

def signals(ways, H, dt, deg):
    """Светофоры OSM → перекрёстки: где стоп-линия на каждом подъезде и в какой фазе он едет.
    Возвращает {way id: [(расстояние от начала, направление ±1, номер перекрёстка, фаза)]}. Фазы 0 и 1 — поперечные дороги, 2 — пешеходный светофор."""
    pts = sorted({fwd(e['lat'], e['lon']) for e in load('d-*.json') if e['type'] == 'node' and e.get('tags', {}).get('highway') == 'traffic_signals'})
    pts = [p for p in pts if (math.floor(p[0] / DT), math.floor(p[1] / DT)) in dt]; par = list(range(len(pts)))
    def root(i):
        while par[i] != i: i = par[i]
        return i
    g = collections.defaultdict(list); C = 50
    for i, p in enumerate(pts): g[int(p[0] // C), int(p[1] // C)].append(i)
    near = lambda G, x, z, r: [i for a in range(int((x - r) // C), int((x + r) // C) + 1) for b in range(int((z - r) // C), int((z + r) // C) + 1) for i in G.get((a, b), ())]
    for i, p in enumerate(pts):
        for j in near(g, *p, 38):
            if j < i and math.dist(p, pts[j]) < 38: par[root(i)] = root(j)
    J = {}; Jg = collections.defaultdict(list); wg = collections.defaultdict(set)
    for k, w in ways.items():
        if w['c'] > 4: continue
        for q, c in zip(w['nd'], w['g']):
            if deg[q] > 2 and q not in J: J[q] = c; Jg[int(c[0] // C), int(c[1] // C)].append(q)
        for (ax, az), (bx, bz) in zip(w['g'], w['g'][1:]):
            for a in range(int(min(ax, bx) // C), int(max(ax, bx) // C) + 1):
                for b in range(int(min(az, bz) // C), int(max(az, bz) // C) + 1): wg[a, b].add(k)
    groups = collections.defaultdict(list); out = collections.defaultdict(list); n = [0, 0]
    for i in range(len(pts)): groups[root(i)].append(pts[i])
    for cid, G in enumerate(groups.values()):
        js = {q for p in G for q in near(Jg, *p, 30) if math.dist(J[q], p) < 30}; P = [J[q] for q in js] or G
        cx, cz = sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P); R = min(62, max(math.dist(p, (cx, cz)) for p in P) + 11) if js else 4 + max(math.dist(p, (cx, cz)) for p in P)
        lev = min([H.get(q, 0) for q in js] or [0]); key = P + G; ap = []
        for k in set(near(wg, cx, cz, R + 5)):
            w = ways[k]; Lw = [0]
            for a, b in zip(w['g'], w['g'][1:]): Lw.append(Lw[-1] + math.dist(a, b))
            for d in ((1,) if w['one'] else (1, -1)):
                pl = w['g'][::d]; hs = [H.get(q, 0) for q in w['nd'][::d]]; acc = 0
                for i in range(1, len(pl)):
                    (ax, az), (bx, bz) = pl[i - 1], pl[i]; L = math.dist(pl[i - 1], pl[i])
                    if L < .01: continue
                    fx, fz = ax - cx, az - cz; dx, dz = (bx - ax) / L, (bz - az) / L; b_ = fx * dx + fz * dz; q = b_ * b_ - (fx * fx + fz * fz - R * R)
                    if fx * fx + fz * fz > R * R and q > 0 and 0 <= -b_ - math.sqrt(q) <= L:
                        t = -b_ - math.sqrt(q); rest = [(ax + dx * t, az + dz * t)] + pl[i:]; ok = any(math.dist(rest[-1], (cx, cz)) < R for _ in (0,))
                        for (ux, uz), (vx, vz) in zip(rest, rest[1:]):
                            if ok or math.dist((ux, uz), (cx, cz)) > R + 1: break
                            for px, pz in key:
                                l2 = (vx - ux) ** 2 + (vz - uz) ** 2 or 1; s = max(0, min(1, ((px - ux) * (vx - ux) + (pz - uz) * (vz - uz)) / l2))
                                if math.hypot(ux + (vx - ux) * s - px, uz + (vz - uz) * s - pz) < 10: ok = True; break
                        if ok and abs(hs[i - 1] - lev) < 2.5: ap.append((k, acc + t if d > 0 else Lw[-1] - acc - t, d, math.atan2(dx, dz), w['ln'] * (2 if w['one'] else 1), w['c']))
                        break
                    acc += L
        if not ap: continue
        ax = min(ap, key=lambda a: (a[5], -a[4]))[3]; ph = [0 if abs(math.cos(a[3] - ax)) > .7071 else 1 for a in ap]
        if not js or len(set(ph)) < 2: ph = [2] * len(ap); n[1] += 1
        else: n[0] += 1
        for a, f in zip(ap, ph): out[a[0]].append((a[1], a[2], cid, f))
    print('перекрёстков со светофорами:', n[0], 'пешеходных:', n[1], 'стоп-линий:', sum(map(len, out.values()))); return out

def road_ways():
    out = {}
    for e in list(load('d-*.json')) + list(load('roads-*.json')):
        t = e.get('tags', {}); hw = t.get('highway', ''); link = hw.endswith('_link'); hw = hw.replace('_link', '')
        if e['type'] != 'way' or hw not in CLS or e['id'] in out or t.get('area') == 'yes' or len(e.get('nodes', [])) < 2 or not all(e['geometry']): continue
        if t.get('indoor') or (t.get('layer', '0').startswith('-') and CLS[hw] == 6) or (t.get('tunnel') and CLS[hw] == 6): continue
        c = CLS[hw]; one = t.get('oneway') in ('yes', '1', '-1') or hw == 'motorway' or t.get('junction') == 'roundabout'
        ln = int(numf(t.get('lanes')) or 0) or (1 if link else DEF_LANES[c][0 if one else 1]); ln = min(ln, 8)
        w = {5: 4.2, 6: 5 if hw == 'pedestrian' else 2.4}.get(c) or max(ln * 3.5 + (0.8 if c < 4 else 0), 6 if not one else 4)
        if c == 6 and t.get('footway') == 'crossing': c, w = 7, 3.6
        nd, g = e['nodes'], geom(e)
        if t.get('oneway') == '-1': nd, g = nd[::-1], g[::-1]
        out[e['id']] = dict(c=c, w=w, ln=ln, one=one, link=link, br=bool(t.get('bridge')) and t.get('bridge') != 'no', tn=bool(t.get('tunnel')), layer=int(numf(t.get('layer')) or 0), name=names(t), sp=int(numf(t.get('maxspeed')) or KMH[min(c, 6)]), nd=nd, g=g, steps=hw == 'steps', tl=turn_lanes(t, ln) if one and c <= 4 else None)
    return out

def elevations(ways):
    """Мосты над другими дорогами и железной дорогой: поднимаем на 6 м, съезды — уклоном 5%."""
    S = 60; grid = collections.defaultdict(list); high = {}
    under = [(w['nd'], w['g']) for w in ways.values() if w['c'] <= 5 and not w['br']] + [(e['nodes'], geom(e)) for e in load('d-*.json') if e.get('tags', {}).get('railway') in ('rail', 'tram') and e['type'] == 'way' and not e['tags'].get('tunnel')]
    br = [w for w in ways.values() if w['br'] and w['c'] <= 5]; cells = set()
    for w in br:
        for (ax, az), (bx, bz) in zip(w['g'], w['g'][1:]):
            for i in range(int(min(ax, bx) // S), int(max(ax, bx) // S) + 1):
                for j in range(int(min(az, bz) // S), int(max(az, bz) // S) + 1): cells.add((i, j))
    for nd, g in under:
        for k in range(len(g) - 1):
            (ax, az), (bx, bz) = g[k], g[k + 1]
            for i in range(int(min(ax, bx) // S), int(max(ax, bx) // S) + 1):
                for j in range(int(min(az, bz) // S), int(max(az, bz) // S) + 1):
                    if (i, j) in cells: grid[i, j].append((ax, az, bx, bz, nd[k], nd[k + 1]))
    n = 0
    for w in br:
        hit = False
        for k in range(len(w['g']) - 1):
            (ax, az), (bx, bz) = w['g'][k], w['g'][k + 1]
            for i in range(int(min(ax, bx) // S), int(max(ax, bx) // S) + 1):
                for j in range(int(min(az, bz) // S), int(max(az, bz) // S) + 1):
                    for cx, cz, dx, dz, n1, n2 in grid.get((i, j), ()):
                        if {n1, n2} & {w['nd'][k], w['nd'][k + 1]}: continue
                        d = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx)
                        if abs(d) < 1e-9: continue
                        s = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / d; t = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / d
                        if 0 < s < 1 and 0 < t < 1: hit = True
        if hit:
            n += 1
            for q in w['nd']: high[q] = (6.0, 11.0, 15.0)[max(1, min(3, w['layer'] or 1)) - 1]
    adj = collections.defaultdict(list)
    for w in ways.values():
        if w['c'] <= 5:
            for k in range(len(w['nd']) - 1):
                L = math.dist(w['g'][k], w['g'][k + 1]); adj[w['nd'][k]].append((w['nd'][k + 1], L)); adj[w['nd'][k + 1]].append((w['nd'][k], L))
    H = dict(high); pq = [(-h, q) for q, h in high.items()]; heapq.heapify(pq)
    while pq:
        h, q = heapq.heappop(pq); h = -h
        if h < H.get(q, 0): continue
        for m, L in adj[q]:
            v = h - 0.05 * L
            if v > 0.2 and v > H.get(m, 0): H[m] = v; heapq.heappush(pq, (-v, m))
    print('мостов-эстакад:', n, 'точек на подъёмах:', len(H)); return H

OLD = {"khiva": (41.3785, 60.3600, 1600), "bukhara": (39.7758, 64.4150, 1100)} # старые кварталы: центр и радиус, м
POI = collections.defaultdict(list)
def main():
    ways = road_ways(); H = elevations(ways); print('дорог:', len(ways))
    AREAS = json.load(open(f'{HERE}/big-areas.json', encoding='utf8')); dt = set(); areas = []
    for k, a in AREAS.items():
        if not glob.glob(f'{SRC}/d-{a.get("src", k)}-*.json'): continue
        s, w, n, e = a['box']; c = [fwd(s, w), fwd(s, e), fwd(n, w), fwd(n, e)]
        x0, x1 = math.ceil(max(c[0][0], c[2][0]) / DT), math.floor(min(c[1][0], c[3][0]) / DT); z0, z1 = math.ceil(max(c[2][1], c[3][1]) / DT), math.floor(min(c[0][1], c[1][1]) / DT)
        T = {(i, j) for i in range(x0, x1) for j in range(z0, z1) if any(inside((i + u) * DT, (j + v) * DT) for u in (0, 1) for v in (0, 1))}; dt |= T; areas.append(dict(id=k, src=a.get('src', k), spots=[[r, u] + [round(q) for q in fwd(la, lo)] for r, u, la, lo in a.get('spots', [])], title=a['title'], x0=x0 * DT, z0=z0 * DT, x1=x1 * DT, z1=z1 * DT, tiles=len(T), **({'resort': 1} if a.get('resort') else {})))
    # --- перекрёстки и рёбра
    use = collections.Counter()
    for w in ways.values():
        if w['c'] <= 5:
            for q in set(w['nd']): use[q] += 1
            use[w['nd'][0]] += 1; use[w['nd'][-1]] += 1
    deg = collections.Counter()
    for w in ways.values():
        if w['c'] <= 4:
            for a, b in zip(w['nd'], w['nd'][1:]): deg[a] += 1; deg[b] += 1
    D = collections.defaultdict(lambda: dict(r=[], b=[], g=[], w=[], t=[], l=[], s=[], f=[], n=[], sg=[], e=[], x={})); R = collections.defaultdict(lambda: dict(r=[], w=[], l=[], n=[]))
    def name_idx(T, nm):
        if not nm: return -1
        if nm not in T['n']: T['n'].append(nm)
        return T['n'].index(nm)
    SG = signals(ways, H, dt, deg); NAV = collections.defaultdict(lambda: dict(n=[], e=[])); NI = collections.defaultdict(dict); area_of = {(i, j): a['id'] for a in areas for i in range(a['x0'] // DT, a['x1'] // DT) for j in range(a['z0'] // DT, a['z1'] // DT)}
    ids = {}; nid = lambda q: ids.setdefault(q, len(ids)); extra = 0; over = []; edges_d = []
    for wid, w in ways.items():
        nd, g = w['nd'], w['g']; cut = [0]; L = 0; acc = 0; motor = w['c'] <= 5; run = [0]
        for a, b in zip(g, g[1:]): run.append(run[-1] + math.dist(a, b))
        for k in range(1, len(nd)):
            acc += math.dist(g[k - 1], g[k])
            if k == len(nd) - 1 or (motor and use[nd[k]] > 1) or acc > (350 if w['c'] > 2 or (math.floor(g[k][0] / DT), math.floor(g[k][1] / DT)) in dt else 2500): cut.append(k); acc = 0
        for a, b in zip(cut, cut[1:]):
            P = g[a:b + 1]; m = P[len(P) // 2] if len(P) > 2 else ((P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2)
            det = (math.floor(m[0] / DT), math.floor(m[1] / DT)) in dt
            if not det and (w['c'] > 2 or not inside(*m)): continue
            E = [round(H.get(q, 0) * 10) for q in nd[a:b + 1]]
            if not any(E) and not det: # подъёмов нет — лишние точки не нужны
                P = simplify(P, 0.6)
            fl = (1 if w['one'] else 0) | (2 if w['link'] else 0) | (4 if w['br'] else 0) | (8 if w['tn'] else 0) | (16 if w['steps'] else 0) | (32 if deg[nd[a]] > 2 else 0) | (64 if deg[nd[b]] > 2 else 0)
            if det: key = (math.floor(m[0] / DT), math.floor(m[1] / DT)); T = D[key]; S = DT
            else: key = (math.floor(m[0] / RT), math.floor(m[1] / RT)); T = R[key]; S = RT
            T['r'].append([w['c'], round(w['w'] * 10), w['ln'], fl, name_idx(T, w['name']), w['sp'], nid(nd[a]) if motor else -1, nid(nd[b]) if motor else -1, delta(P, key[0] * S, key[1] * S)] + ([E] if any(E) and w['c'] <= 5 else []))
            if det and w['c'] <= 4: # стоп-линии и стрелки полос — на самом отрезке дороги
                st = [[round((q - run[a]) * 10), d, cid, f] for q, d, cid, f in SG.get(wid, ()) if run[a] < q <= run[b] or (q == 0 and a == 0)]; tl = w['tl'] if deg[nd[b]] > 2 else None
                if st or tl:
                    r = T['r'][-1]; r += [None] * (10 - len(r)) + [st or None] + ([tl] if tl else [])
            if motor:
                X = area_of[key] if det else 'country'; nm = w['name']; ni = -1
                if nm: ni = NI[X].setdefault(tuple(nm), len(NI[X]))
                NAV[X]['e'].append([nid(nd[a]), nid(nd[b]), w['c'] + (8 if w['one'] else 0) + (16 if w['link'] else 0) + 32 * w['ln'], w['sp'], ni, delta(simplify(P, 1.5 if det else 8), 0, 0, 1)] + ([w['tl']] if w['tl'] else []))
            if det: edges_d.append((w, P))
        if w['c'] <= 1 and not w['link'] and any(inside(*p) for p in g[::max(1, len(g) // 4)]): over.append((w['c'], g))
    # --- вода страны
    lv = np.load(f'{SRC}/lake-levels.npy') if os.path.exists(f'{SRC}/lake-levels.npy') else [1e9] * len(LAKES)
    def clip(p, x0, z0, x1, z1):
        for ax, lim, sg in ((0, x0, 1), (0, x1, -1), (1, z0, 1), (1, z1, -1)):
            o = []
            for i in range(len(p)):
                a, b = p[i - 1], p[i]; ia, ib = (a[ax] - lim) * sg >= 0, (b[ax] - lim) * sg >= 0
                if ia != ib:
                    t = (lim - a[ax]) / (b[ax] - a[ax]); o.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
                if ib: o.append(b)
            p = o
            if len(p) < 3: return []
        return p
    ovl = []
    for (a, p, river, tg), L in zip(LAKES, lv):
        xs, zs = [q[0] for q in p], [q[1] for q in p]
        for i in range(math.floor(min(xs) / RT), math.floor(max(xs) / RT) + 1):
            for j in range(math.floor(min(zs) / RT), math.floor(max(zs) / RT) + 1):
                c = clip(p, i * RT, j * RT, (i + 1) * RT, (j + 1) * RT)
                if len(c) > 2: R[i, j]['w'].append([None if river else round(L * 10), delta(c, i * RT, j * RT, 1)])
        if a > 6e6: ovl.append(delta(simplify(p, 150), 0, 0, .05))
    ovr = []
    for e in load('water-*.json'):
        t = e.get('tags', {})
        if e['type'] != 'way' or t.get('waterway') not in ('river', 'canal') or t.get('tunnel'): continue
        g = simplify(geom(e), 4); 
        if not any(inside(*q) for q in g[::max(1, len(g) // 5)]): continue
        big = t['waterway'] == 'river'; W = numf(t.get('width')) or (26 if big else 12); cur = []; kc = None
        for q in g: # лента режется по кускам, чтобы не тянуть реку целиком
            k = (math.floor(q[0] / RT), math.floor(q[1] / RT)); cur.append(q)
            if kc is None: kc = k
            if k != kc:
                if (math.floor(cur[0][0] / DT), math.floor(cur[0][1] / DT)) not in dt: R[kc]['l'].append([round(W * 10), delta(cur, kc[0] * RT, kc[1] * RT, 1)])
                cur = [q]; kc = k
        if len(cur) > 1 and (math.floor(cur[0][0] / DT), math.floor(cur[0][1] / DT)) not in dt: R[kc]['l'].append([round(W * 10), delta(cur, kc[0] * RT, kc[1] * RT, 1)])
        if big and re.search('Амударья|Сырдарья|Зарафшан|Кашкадарья|Сурхандарья|Чирчик|Amudaryo|Sirdaryo|Zarafshon|Qashqadaryo|Surxondaryo|Chirchiq', ' '.join(names(t) or [])): ovr.append(delta(simplify(g, 150), 0, 0, .05))
    # --- подробные участки
    # города друг друга не касаются — каждый в своём процессе; Ташкенту нужно много памяти, он собирается один
    global _one
    def _one(n): A = areas[n]; detail(A, dt, D, edges_d, name_idx); sys.stdout.flush(); return A, {k: D[k] for k in list(D) if A['x0'] <= k[0] * DT < A['x1'] and A['z0'] <= k[1] * DT < A['z1']}, POI[A['id']]
    size = lambda n: (areas[n]['x1'] - areas[n]['x0']) * (areas[n]['z1'] - areas[n]['z0']); order = sorted(range(len(areas)), key=lambda n: -size(n)); gc.collect(); gc.freeze()
    for some, workers in ((order[:1], 1), (order[1:], 2)):
        with concurrent.futures.ProcessPoolExecutor(workers, multiprocessing.get_context('fork')) as pool: # упавший процесс — ошибка, а не вечное ожидание
            for n, (A, part, poi) in zip(some, pool.map(_run, some)): areas[n] = A; D.update(part); POI[A['id']] = poi
    for X, V in NAV.items(): # граф дорог для навигатора: узлы те же, что у отрезков в кусках
        V['n'] = [list(q) for q in NI[X]]; V['p'] = POI.get(X, []); write_json(f'{OUT}/nav-{X}.json', V); print('навигатор', X, len(V['e']), 'отрезков', len(V['p']), 'мест', os.path.getsize(f'{OUT}/nav-{X}.json.gz') // 1024, 'КБ')
    for sub, X in (('d', D), ('r', R)):
        clean(sub, '.json.gz'); tot = 0
        for (i, j), T in X.items():
            if sub == 'd' and (i, j) not in dt: continue
            for k in ('w', 'l', 'g', 'b', 't', 's', 'f', 'sg', 'e', 'x'):
                if k in T and not T[k]: del T[k]
            write_json(f'{OUT}/{sub}/{i}_{j}.json', T); tot += os.path.getsize(f'{OUT}/{sub}/{i}_{j}.json.gz')
        print(sub, len(X), 'кусков', tot // 1024, 'КБ')
    # --- города и посёлки, обзорная карта
    PL = []
    for e in load('places.json'):
        t = e['tags']; nm = names(t)
        if not nm: continue
        x, z = fwd(e['lat'], e['lon']); PL.append([{'city': 0, 'town': 1, 'village': 2}[t['place']], round(x), round(z), nm[0], nm[1], int(numf(t.get('population')) or 0)])
    PL.sort(key=lambda p: (p[0], -p[5], p[3]))
    lines = []
    for c, g in merge(over): 
        s = simplify(g, 40); 
        if len(s) > 1: lines.append([c, delta(s, 0, 0, .05)])
    te = json.load(open(f'{SRC}/terrain.json'))
    ver = hashlib.md5()
    for f in sorted(glob.glob(f'{OUT}/*/*') + glob.glob(f'{OUT}/sky-*') + glob.glob(f'{OUT}/nav-*')): ver.update(open(f, 'rb').read())
    idx = dict(v=ver.hexdigest()[:10], about='Узбекистан 1:1. Дороги, дома, вода © участники OpenStreetMap, ODbL; рельеф — Terrain Tiles (Mapzen/AWS); граница — Natural Earth. Собирает tools/build-big.py',
               proj=dict(lon0=64.6, lat0=41.4, p1=38.5, p2=44.0, R=RE), DT=DT, RT=RT, HT=HT, HC=HC, mask=te['mask'], h=te['tiles'], d=[list(k) for k in sorted(dt)], r=[list(k) for k in sorted(R)],
               areas=areas, border=[delta(r, 0, 0, .05) for r in BORDER], lakes=ovl, rivers=ovr, roads=lines, places=PL)
    write_json(f'{OUT}/index.json', idx); print('index', os.path.getsize(f'{OUT}/index.json.gz') // 1024, 'КБ; посёлков', len(PL), 'линий карты', len(lines))
    km = sum(math.dist(a, b) for w in ways.values() if w['c'] <= 2 and inside(*w['g'][0]) for a, b in zip(w['g'], w['g'][1:])) / 1000; print('главных дорог в стране, км:', round(km))

def merge(over):
    """Склеить куски дорог в длинные линии — карта меньше и рисуется быстрее."""
    out = []
    for c in (0, 1):
        st = collections.defaultdict(list); L = [list(g) for k, g in over if k == c]; used = [False] * len(L)
        for i, g in enumerate(L): st[g[0]].append(i)
        ends = {g[-1] for g in L}
        for i in sorted(range(len(L)), key=lambda i: L[i][0] in ends):
            if used[i]: continue
            used[i] = True; g = L[i]
            while True:
                nx = next((k for k in st.get(g[-1], ()) if not used[k]), None)
                if nx is None: break
                used[nx] = True; g = g + L[nx][1:]
            out.append((c, g))
    return out

# города, где на карте OSM отмечены почти только улицы: пустые места вдоль жилых улиц занимаем примерными домами
FILL = {'kokand', 'termez'}
def infill(A, els):
    x0, z0 = A['x0'], A['z0']; W, Hh = A['x1'] - x0, A['z1'] - z0; im = Image.new('L', (W, Hh)); d = ImageDraw.Draw(im); q = lambda p: [(x - x0, z - z0) for x, z in p]; rnd = random.Random(11); streets = []
    half = {'motorway': 13, 'trunk': 12, 'primary': 11, 'secondary': 9, 'tertiary': 6.5, 'unclassified': 5, 'residential': 4, 'living_street': 3.5, 'service': 3, 'track': 3}
    for e in els:
        t = e.get('tags', {})
        if e['type'] == 'node': continue
        if 'highway' in t:
            p = geom(e); hw = half.get(t['highway'].replace('_link', ''), 1.5); d.line(q(p), fill=1, width=round(hw * 2 + 3), joint='curve')
            if t['highway'] in ('residential', 'living_street', 'unclassified', 'tertiary') and t.get('bridge') is None: streets.append((p, hw))
        elif 'railway' in t or 'waterway' in t: d.line(q(geom(e)), fill=1, width=22)
        elif 'building' in t or 'building:part' in t or 'landuse' in t or 'leisure' in t or 'natural' in t:
            for r in rings(e)[0]:
                if len(r) > 2: d.polygon(q(r), fill=1); d.line(q(r + r[:1]), fill=1, width=7)
    M = np.array(im); out = []
    for p, hw in streets:
        for a, b in zip(p, p[1:]):
            L = math.dist(a, b)
            if L < 14: continue
            ux, uz = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            for side in (-1, 1):
                nx, nz = -uz * side, ux * side; s = rnd.uniform(1, 5)
                while True:
                    w = rnd.uniform(10, 17); dep = rnd.uniform(8, 11.5)
                    if s + w > L: break
                    o = hw + rnd.uniform(2.5, 5); c = [(a[0] + ux * u + nx * v, a[1] + uz * u + nz * v) for u, v in ((s, o), (s + w, o), (s + w, o + dep), (s, o + dep))]
                    U, V = np.meshgrid(np.arange(s - 1, s + w + 1.5, 1.5), np.arange(o, o + dep + 1.5, 1.5)); X = (a[0] + ux * U + nx * V - x0).astype(int); Z = (a[1] + uz * U + nz * V - z0).astype(int)
                    if X.min() >= 0 and Z.min() >= 0 and X.max() < W and Z.max() < Hh and not M[Z, X].any() and rnd.random() > .1:
                        M[Z, X] = 1; la, lo = inv_np(np.array([x for x, _ in c + c[:1]]), np.array([z for _, z in c + c[:1]])); out.append(dict(type='way', id=-1 - len(out), tags={'building': 'house'}, geometry=[dict(lat=float(i), lon=float(j)) for i, j in zip(la, lo)])); s += w + rnd.uniform(2, 6)
                    else: s += 4
    return out

def _run(n): return _one(n)
def paint(c):
    try: return list(ImageColor.getrgb(c.split(';')[0].strip().replace('grey', 'gray').replace('_', '')))[:3] if c else 0
    except ValueError: return 0
def detail(A, dt, D, edges, name_idx):
    x0, z0, x1, z1 = A['x0'], A['z0'], A['x1'], A['z1']; W, Hh = x1 - x0, z1 - z0; rnd = random.Random(7)
    occ = Image.new('L', (W, Hh)); od = ImageDraw.Draw(occ); px = lambda p: [(x - x0, z - z0) for x, z in p]
    key = lambda x, z: (math.floor(x / DT), math.floor(z / DT)); ok = lambda k: k in dt
    A['psrc'] = A['src']; els = list(load(f'd-{A.pop("src")}-*.json'))
    if A['id'] in FILL: made = infill(A, els); els += made; A['made'] = len(made); print(A['title'], 'примерных домов', len(made))
    cen = lambda p: (sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p))
    parts, outl = [], []
    for e in els:
        t = e.get('tags', {})
        if 'building:part' in t and t['building:part'] != 'no': parts += [(t, p, []) for p in rings(e)[0]]
        elif 'building' in t and t['building'] not in ('no', 'construction', 'entrance'):
            o, inn = rings(e); outl += [(t, p, [q for q in inn if in_ring(*q[0], p)]) for p in o]
    ph = collections.defaultdict(list)
    for i, (t, p, _) in enumerate(parts): c = cen(p); ph[int(c[0] // 100), int(c[1] // 100)].append((c, i))
    ST = Street(A, ok, D, occ, od, edges); ST.fwd = fwd; B = []; swap = 0; owner = {}
    for t, p, inn in outl:
        xs, zs = [q[0] for q in p], [q[1] for q in p]; got = 0; mine = []
        for i in range(int(min(xs) // 100), int(max(xs) // 100) + 1):
            for j in range(int(min(zs) // 100), int(max(zs) // 100) + 1):
                for c, k in ph.get((i, j), ()):
                    if in_ring(*c, p): got += abs(area2(parts[k][1])); mine.append(k)
        for k in mine: owner[k] = t
        if got > 0.6 * abs(area2(p)): swap += 1; continue
        B.append((t, p, inn, None))
    B += [({**{k: v for k, v in owner.get(i, {}).items() if k in ('name', 'name:ru', 'name:uz')}, **t}, p, [], owner.get(i, {})) for i, (t, p, _) in enumerate(parts)]
    cnt = collections.Counter(); lev = 0; SKY = []
    for t, p, inn, own in B:
        p = simplify(p + p[:1], 0.25)[:-1]; a = abs(area2(p)) / 2; c = cen(p); k = key(*c)
        if len(p) < 3 or a < 6 or not ok(k): continue
        kind = (own or t).get('building', 'yes'); am = (own or t).get('amenity', '') + (own or t).get('tourism', '') + (own or t).get('office', '') + (own or t).get('shop', '')
        # длина и ширина по самой длинной стене — узнаём панельные дома без указанной этажности
        L = max(range(len(p)), key=lambda i: math.dist(p[i - 1], p[i])); d = math.dist(p[L - 1], p[L]); ux, uz = (p[L][0] - p[L - 1][0]) / d, (p[L][1] - p[L - 1][1]) / d
        U = [q[0] * ux + q[1] * uz for q in p]; V = [-q[0] * uz + q[1] * ux for q in p]; ln, wd = sorted((max(U) - min(U), max(V) - min(V)), reverse=True)
        typ = 5 if kind in ('mosque', 'church', 'cathedral', 'temple') or 'place_of_worship' in am else 4 if kind in ('garage', 'garages', 'industrial', 'warehouse', 'service', 'shed', 'hangar') else 6 if kind in ('roof', 'carport') or t.get('building:part') == 'roof' else 1 if kind in ('apartments', 'residential', 'dormitory') else 3 if kind in ('school', 'university', 'kindergarten', 'hospital', 'civic', 'public', 'government', 'college') or re.search('school|univers|college|theatre|museum|hospital|clinic|kindergarten|library', am) else 2 if kind in ('commercial', 'office', 'hotel', 'retail', 'supermarket', 'mall') or am else 0
        src = own or t; hist = src.get('historic', '')
        if hist in ('building', 'monument', 'mausoleum', 'madrasa', 'tomb', 'mosque', 'castle', 'fort', 'caravanserai', 'minaret', 'city_gate') or kind in ('mosque', 'mausoleum', 'madrasa', 'minaret') or re.search('madrasa|мадраса|медресе|masjid|мечет|maqbara|мавзол|minor[ai]|минарет|xonaqo', (src.get('name', '') + ' ' + src.get('name:uz', '') + ' ' + src.get('name:ru', '')).lower()): typ = 8 # старинное: кирпич, арки, изразцы
        if hist in ('city_gate', 'castle', 'fort', 'citywalls') or src.get('barrier') == 'city_wall': typ = 8 if 'Xudoyorxon' in src.get('name', '') else 10 if 'Saodat' in src.get('name', '') else 9 # крепость: глина и кирпич без изразцов; дворец Худояр-хана — в изразцах
        elif hist and t.get('man_made') == 'tower' and 'brick' in t.get('building:material', ''): typ = 11 # кирпичный минарет ярусами, без куполов между ними
        elif typ == 8 and A['id'] in ('bukhara', 'khiva') and a < 1500 and t.get('man_made') != 'tower': typ = 10 # в Бухаре и Хиве старина почти вся из голого кирпича
        h, lv = numf(t.get('height')), numf(t.get('building:levels')); jit = int(hashlib.md5(f'{c[0]:.0f},{c[1]:.0f}'.encode()).hexdigest()[:4], 16) / 65535
        if h or lv: lev += 1
        if not h: h = lv * 3.1 + 1 if lv else {1: 15.5 if ln > 30 else 12.5, 2: 5 + (jit > .5) * 3.5 + (a > 900) * 3.5, 3: 9.5 + (a > 900) * 3, 4: 3.4 + (a > 400) * 3, 5: 8, 8: 7 + (a > 500) * 3 + (a > 1500) * 2, 9: 10, 10: 6 + (a > 500) * 3, 6: 4.5}.get(typ) or (13.5 if 9 <= wd <= 17 and ln > 34 else 3.6 + jit * 1.6 if a < 260 else 5 + jit * 5)
        if typ == 0 and own is None and 9 <= wd <= 17 and ln > 34 and h > 9: typ = 1
        if typ in (0, 3) and h > 28: typ = 1 if typ == 0 and h < 45 else 2
        mh = numf(t.get('min_height')) or (numf(t.get('building:min_level')) or 0) * 3.1; h = min(max(h, mh + .5), 300)
        rs = {'dome': 1, 'onion': 1, 'pyramidal': 2, 'cone': 2, 'conical': 2, 'hipped': 3, 'gabled': 3}.get(t.get('roof:shape'), 3 if typ == 0 and a < 260 and len(p) <= 6 and jit > .35 and own is None else 0)
        if 'Kalta Minor' in src.get('name', '') or t.get('roof:shape') == 'flat': rs = 4 # точно без купола
        old = OLD.get(A['id'])
        if typ == 2 and h < 20 and old: typ = 3 # стеклянных фасадов в старых городах почти нет
        if typ == 0 and h < 9 and old and math.dist(c, fwd(*old[:2])) < old[2]: typ, rs = 12, 0 # старые кварталы: глиняные дома с плоской крышей
        rh = numf(t.get('roof:height')) or 0; T = D[k]; ox, oz = k[0] * DT, k[1] * DT
        T['b'].append([round(h * 10), round(mh * 10), typ, rs, round(rh * 10), name_idx(T, names(t)) if t.get('name') else -1, delta(p, ox, oz)] + [delta(simplify(q + q[:1], .25)[:-1], ox, oz) for q in inn if len(q) > 3])
        cnt[typ] += 1
        X = [paint(t.get('building:colour') or src.get('building:colour')), paint(t.get('roof:colour') or src.get('roof:colour')), {'brick': 1, 'panel': 2, 'concrete': 2, 'plaster': 3, 'glass': 4, 'mirror': 4}.get(t.get('building:material') or src.get('building:material'), 0)] # настоящие цвет стен, крыши и материал
        if any(X): T['x'][len(T['b']) - 1] = X; cnt['с настоящим цветом'] += 1
        if mh < 3 and typ != 6: ST.building(p, typ, h, src)
        if t.get('name') and names(t) not in [q[:2] for q in POI[A['id']][-40:]]: POI[A['id']].append(names(t) + [round(c[0]), round(c[1])])
        if h > 32: SKY.append([round(h * 10), round(mh * 10), typ, rs, round(rh * 10), -1, delta(p, x0, z0)])
        if mh < 3: od.polygon(px(p), fill=1); od.line(px(p + p[:1]), fill=1, width=3)
    # дороги — в сетку занятости
    for w, P in edges: od.line(px(P), fill=2 if w['c'] <= 5 else 3, width=max(1, round(w['w'] + (5 if w['c'] <= 3 else 2 if w['c'] <= 5 else .6))))
    # канал рядом с дорогой уже: ширина на карте почти нигде не указана, а вода не должна заливать полосу
    rim = Image.new('L', (W, Hh)); rd = ImageDraw.Draw(rim)
    for w, P in edges:
        if w['c'] <= 5 and not w['br'] and not w['tn']: rd.line(px(P), fill=1, width=max(1, round(w['w'] + 1)))
    RM = np.array(rim)
    def ribbons(g, wd):
        out = []; cur = [g[0]]; cw = None
        for (ax, az), (bx, bz) in zip(g, g[1:]):
            L = math.dist((ax, az), (bx, bz)); n = max(1, math.ceil(L / 20))
            if L < .01: continue
            nx, nz = -(bz - az) / L, (bx - ax) / L
            for i in range(n):
                free = wd / 2; seen = 0
                for f in (.1, .3, .5, .7, .9):
                    q = (i + f) / n; x, z = ax + (bx - ax) * q - x0, az + (bz - az) * q - z0
                    hit = lambda o: 0 <= (X := int(x + nx * o)) < W and 0 <= (Z := int(z + nz * o)) < Hh and RM[Z, X]
                    if hit(0): continue # здесь дорога идёт поверх
                    o = 1; seen += 1
                    while o < free and not hit(o) and not hit(-o): o += 1
                    free = min(free, o)
                k = 0 if not seen else wd if free >= wd / 2 else max(1.5, round(free * 2 - 1)); e = (ax + (bx - ax) * (i + 1) / n, az + (bz - az) * (i + 1) / n)
                if cw is not None and k != cw: out.append((cw, cur)); cur = [cur[-1]] # ширина 0 — канал под дорогой, воду не рисуем
                cw = k; cur.append(e)
        if len(cur) > 1: out.append((cw, cur))
        return [q for q in out if q[0]]
    polys = []
    for e in els:
        t = e.get('tags', {}); lu, le, na = t.get('landuse'), t.get('leisure'), t.get('natural')
        kd = 2 if na == 'wood' or lu == 'forest' else 3 if le == 'pitch' or le == 'playground' else 1 if le in ('park', 'garden') or lu in ('grass', 'cemetery') else 0
        if na == 'water':
            for p in rings(e)[0]:
                p = simplify(p + p[:1], .4)[:-1]
                if len(p) < 3: continue
                k = key(*cen(p)); od.polygon(px(p), fill=4)
                if ok(k): D[k]['w'].append(delta(p, k[0] * DT, k[1] * DT))
        elif kd:
            for p in rings(e)[0]:
                p = simplify(p + p[:1], .4)[:-1]
                if len(p) < 3: continue
                k = key(*cen(p)); polys.append((kd, p))
                if ok(k): D[k]['g'].append([kd, delta(p, k[0] * DT, k[1] * DT)])
        elif t.get('waterway') and e['type'] == 'way' and not t.get('tunnel'):
            for wd, g in ribbons(geom(e), numf(t.get('width')) or {'river': 18, 'canal': 9}.get(t['waterway'], 3)):
                od.line(px(g), fill=4, width=round(wd + 1)); k = key(*g[len(g) // 2])
                if ok(k): D[k]['l'].append([round(wd * 10), delta(simplify(g, .4), k[0] * DT, k[1] * DT)])
        elif t.get('barrier') in ('wall', 'fence') and e['type'] == 'way':
            g = simplify(geom(e), .4); k = key(*g[len(g) // 2])
            if ok(k): D[k]['f'].append([0 if t['barrier'] == 'wall' else 1, delta(g, k[0] * DT, k[1] * DT)])
        elif t.get('highway') == 'traffic_signals' and e['type'] == 'node':
            x, z = fwd(e['lat'], e['lon']); k = key(x, z)
            if ok(k): D[k]['s'].append([0, round((x - k[0] * DT) * 10), round((z - k[1] * DT) * 10)])
    PF = f'{SRC}/poi-{A["psrc"]}.json'; ST.run([{'g': simplify(geom(e), .4)} for e in els if e.get('tags', {}).get('barrier') in ('wall', 'fence') and e['type'] == 'way'], json.load(open(PF, encoding='utf8'))['elements'] if os.path.exists(PF) else [])
    O = np.array(occ); taken = np.zeros((Hh // 3 + 1, W // 3 + 1), bool); nt = 0
    def tree(x, z, s, force=False):
        nonlocal nt
        i, j = int(x - x0), int(z - z0)
        if not (0 <= i < W and 0 <= j < Hh) or O[j, i] or taken[j // 3, i // 3]: return False
        k = key(x, z)
        if not ok(k): return False
        taken[j // 3, i // 3] = True; D[k]['t'] += [round((x - k[0] * DT) * 2), round((z - k[1] * DT) * 2), round(s * 10)]; nt += 1; return True
    for e in els:
        t = e.get('tags', {})
        if t.get('natural') == 'tree' and e['type'] == 'node': x, z = fwd(e['lat'], e['lon']); tree(x, z, rnd.uniform(.8, 1.3))
        elif t.get('natural') == 'tree_row' and e['type'] == 'way':
            for (ax, az), (bx, bz) in zip(geom(e), geom(e)[1:]):
                L = math.dist((ax, az), (bx, bz))
                for q in np.arange(0, L, 7): tree(ax + (bx - ax) * q / L, az + (bz - az) * q / L, rnd.uniform(.9, 1.3))
    for w, P in edges: # Ташкент — зелёный город: чинары и клёны вдоль улиц
        if w['c'] > 4 or w['br']: continue
        off = w['w'] / 2 + (3.8 if w['c'] <= 3 else 2.2); step = 9 if w['c'] <= 3 else 14; acc = 0
        for (ax, az), (bx, bz) in zip(P, P[1:]):
            L = math.dist((ax, az), (bx, bz)); q = step - acc
            while q < L:
                for s in (-1, 1):
                    if rnd.random() < .72: tree(ax + (bx - ax) * q / L - (bz - az) / L * off * s, az + (bz - az) * q / L + (bx - ax) / L * off * s, rnd.uniform(.9, 1.45))
                q += step
            acc = L - (q - step) if L > 0 else acc
    for kd, p in polys:
        a = abs(area2(p)) / 2; n = int(a / {1: 190, 2: 70, 3: 1e9}[kd]); xs, zs = [q[0] for q in p], [q[1] for q in p]
        for _ in range(min(n * 2, 9000)):
            x, z = rnd.uniform(min(xs), max(xs)), rnd.uniform(min(zs), max(zs))
            if in_ring(x, z, p): tree(x, z, rnd.uniform(.8, 1.4))
    for i, j in dt: # дворы
        if not (x0 <= i * DT < x1 and z0 <= j * DT < z1): continue
        for _ in range(min(420, 60 + 3 * len(D[i, j]['b']))): tree((i + rnd.random()) * DT, (j + rnd.random()) * DT, rnd.uniform(.6, 1.1))
    A.pop('psrc'); write_json(f'{OUT}/sky-{A["id"]}.json', SKY); A['buildings'] = sum(cnt.values()); A['tall'] = len(SKY); print(A['title'], 'домов', sum(cnt.values()), dict(cnt), 'с высотой/этажностью', lev, 'заменено частями', swap, 'деревьев', nt)

LAKES = lakes(); print('озёр и рек-полигонов:', len(LAKES))
if sys.argv[1:] == ['terrain'] or not os.path.exists(f'{SRC}/terrain.json') or not sys.argv[1:]: terrain()
if sys.argv[1:] != ['terrain']: main()
