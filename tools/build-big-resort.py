#!/usr/bin/env python3
"""Горные курорты: точный рельеф и канатные дороги → public/big/relief-*.json.gz, public/big/resorts.json.gz

  BIG_SRC=/папка python3 tools/build-big-resort.py        (данные: tools/fetch-big.py resort <участок>, detail <участок>)

Участки с "resort": 1 из tools/big-areas.json. Рельеф — Terrain Tiles z13 (Mapzen/AWS), сетка 32 м, под дорогами выровнена полка, у озёр — берег.
Канатки, склоны, вершины, водопады, пляжи — OpenStreetMap (ODbL). Координаты — дециметры, высоты — дециметры, строками: первая высота и приращения.
"""
import glob, gzip, json, math, os, re, sys
import numpy as np
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.environ.get('BIG_SRC') or sys.exit('задайте BIG_SRC'); OUT = f'{ROOT}/public/big'
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0)); _t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N; DT, RT, ST = 512, 16384, 32
def fwd(lat, lon): r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
def inv_np(x, z): q = RHO0 + z; r = np.hypot(x, q); return np.degrees(2 * np.arctan((F / r) ** (1 / N)) - math.pi / 2), np.degrees(LON0 + np.arctan2(x, q) / N)
def load(p):
    seen = set()
    for f in sorted(glob.glob(f'{SRC}/{p}')):
        for e in json.load(open(f))['elements']:
            if (e['type'], e['id']) not in seen: seen.add((e['type'], e['id'])); yield e
geom = lambda e: [fwd(g['lat'], g['lon']) for g in e.get('geometry', []) if g]
def delta(P):
    o = []; px = pz = 0
    for x, z in P: a, b = round(x * 10), round(z * 10); o += [a - px, b - pz]; px, pz = a, b
    return o
def undelta(d, ox, oz, k):
    P = []; x = z = 0
    for i in range(0, len(d), 2): x += d[i]; z += d[i + 1]; P.append((ox + x / k, oz + z / k))
    return P
def write(path, o):
    with open(path, 'wb') as f: f.write(gzip.compress(json.dumps(o, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0))
FIX = {'Амисор Экспресс': ['Амирсой Экспресс', 'Amirsoy Express', 'Amirsoy Express']} # опечатка на карте
def names(t):
    r = t.get('name:ru') or t.get('name') or ''
    return FIX.get(r) or _names(t)
def _names(t): r = t.get('name:ru') or t.get('name') or ''; return [r, t.get('name:uz') or t.get('name') or r, t.get('name:en') or t.get('int_name') or t.get('name') or r] if r else None
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (v - a) / (b - a))))
def heights(x0, z0, nx, nz):
    n = 8192; X, Z = np.meshgrid(x0 + np.arange(nx) * ST, z0 + np.arange(nz) * ST); lat, lon = inv_np(X, Z); u = (lon + 180) / 360 * n * 256 - .5; v = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n * 256 - .5
    a, b = int(u.min() // 256), int(v.min() // 256); w, h = int(u.max() // 256) - a + 2, int(v.max() // 256) - b + 2; big = np.zeros((h * 256, w * 256), np.float32); have = 0
    for i in range(w):
        for j in range(h):
            f = f'{SRC}/terrain13/{a + i}_{b + j}.png'
            if os.path.exists(f): q = np.asarray(Image.open(f).convert('RGB')).astype(np.float32); big[j * 256:j * 256 + 256, i * 256:i * 256 + 256] = q[..., 0] * 256 + q[..., 1] + q[..., 2] / 256 - 32768; have += 1
    big = (np.roll(big, 1, 0) + 2 * big + np.roll(big, -1, 0)) / 4; big = (np.roll(big, 1, 1) + 2 * big + np.roll(big, -1, 1)) / 4
    u -= a * 256; v -= b * 256; ui, vi = u.astype(int), v.astype(int); fu, fv = u - ui, v - vi; H = (big[vi, ui] * (1 - fu) + big[vi, ui + 1] * fu) * (1 - fv) + (big[vi + 1, ui] * (1 - fu) + big[vi + 1, ui + 1] * fu) * fv
    print('  плиток', have, 'высоты', round(float(H.min())), '…', round(float(H.max()))); return H
HW = {'motorway': 8, 'trunk': 7, 'primary': 5, 'secondary': 4.5, 'tertiary': 4, 'unclassified': 3, 'residential': 3, 'living_street': 3, 'service': 2.4, 'road': 3}
def bench(H, x0, z0, src, box=None): # полка под дорогой: узлы рядом получают высоту дороги
    nz, nx = H.shape; best = {}; at = lambda x, z: bil(H, (x - x0) / ST, (z - z0) / ST)
    for e in load(f'd-{src}-*.json'):
        t = e.get('tags', {}); hw = HW.get(t.get('highway', '').replace('_link', ''))
        if e['type'] != 'way' or not hw or t.get('tunnel') or t.get('bridge') in ('yes', 'viaduct') or t.get('area') == 'yes': continue
        g = geom(e); P = []
        if box and not any(box[0] < q[0] < box[2] and box[1] < q[1] < box[3] for q in g): continue
        for a, b in zip(g, g[1:]):
            L = math.dist(a, b); k = max(1, int(L // 8))
            for q in range(k): P.append((a[0] + (b[0] - a[0]) * q / k, a[1] + (b[1] - a[1]) * q / k))
        if len(P) < 3: continue
        y = np.array([at(*p) for p in P]); w = min(len(y) // 2 * 2 - 1, 13)
        if w >= 3: y = np.convolve(np.pad(y, w // 2, 'edge'), np.ones(w) / w, 'valid')
        for (x, z), h in zip(P, y):
            ci, cj = round((x - x0) / ST), round((z - z0) / ST)
            for i in range(ci - 1, ci + 2):
                for j in range(cj - 1, cj + 2):
                    if 0 <= i < nx and 0 <= j < nz:
                        d = math.hypot(x0 + i * ST - x, z0 + j * ST - z) - hw
                        if (o := best.get((i, j))) is None or d < o[0]: best[i, j] = (d, h)
    for (i, j), (d, h) in best.items():
        if not box or (box[0] < x0 + i * ST < box[2] and box[1] < z0 + j * ST < box[3]): H[j, i] += (h - H[j, i]) * (1 - smooth(20, 42, d))
    print('  полок под дорогами', len(best))
def bil(H, u, v): i, j = max(0, min(H.shape[1] - 2, int(u))), max(0, min(H.shape[0] - 2, int(v))); a, b = u - i, v - j; return float((H[j, i] * (1 - a) + H[j, i + 1] * a) * (1 - b) + (H[j + 1, i] * (1 - a) + H[j + 1, i + 1] * a) * b)
def shores(H, x0, z0):
    nz, nx = H.shape; S = {}
    for i in range(math.floor(x0 / RT), math.floor((x0 + nx * ST) / RT) + 1):
        for j in range(math.floor(z0 / RT), math.floor((z0 + nz * ST) / RT) + 1):
            f = f'{OUT}/r/{i}_{j}.json.gz'
            if not os.path.exists(f): continue
            for lv, d in json.load(gzip.open(f)).get('w', []):
                if lv is not None: S.setdefault(lv / 10, []).append(undelta(d, i * RT, j * RT, 1))
    found = []
    for lv, PP in S.items():
        m = Image.new('L', (nx, nz)); D = ImageDraw.Draw(m)
        for p in PP: D.polygon([((x - x0) / ST, (z - z0) / ST) for x, z in p], fill=1)
        m = np.array(m) > 0
        if m.sum() < 4: continue
        found.append(lv)
        near = m.copy()
        for _ in range(3): near[1:] |= near[:-1]; near[:-1] |= near[1:]; near[:, 1:] |= near[:, :-1]; near[:, :-1] |= near[:, 1:]
        ring = near & ~m; print('  озеро: уровень', lv, 'дно', round(float(np.median(H[m]))), 'берег', round(float(np.percentile(H[ring], 10))), '…', round(float(np.median(H[ring]))), 'узлов', int(m.sum()))
        core = m.copy(); core[1:] &= m[:-1]; core[:-1] &= m[1:]; core[:, 1:] &= m[:, :-1]; core[:, :-1] &= m[:, 1:]; H[m] = np.minimum(H[m], lv - 1.2); H[core] = np.minimum(H[core], lv - 4); H[ring] = np.maximum(H[ring], lv + 0.8)
    return sorted(found, reverse=True)
DAMS = {'chimgan': [dict(way=869138389, crest=(0, 1), lift=4.0, h=168)]} # насыпные плотины: контур OSM, номера точек гребня у воды, гребень выше воды, высота по карте
def dams(H, x0, z0, k): # насыпь: ровный гребень, откос до подошвы; сетка высот её «съела» — под водой рельеф снят при низкой воде
    nz, nx = H.shape; out = []
    for D in DAMS.get(k, []):
        e = next(q for q in load(f'resort-{k}.json') if q['id'] == D['way']); P = geom(e)[:-1]; a, b = P[D['crest'][0]], P[D['crest'][1]]; L = math.dist(a, b); u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); c = (sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P)); n = (-u[1], u[0]); sg = 1 if (c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1] > 0 else -1; n = (n[0] * sg, n[1] * sg) # n — вниз по течению
        loc = lambda x, z: ((x - a[0]) * u[0] + (z - a[1]) * u[1], (x - a[0]) * n[0] + (z - a[1]) * n[1]); Q = [loc(*p) for p in P]; toe = lambda t: max([q[1] + (r[1] - q[1]) * (t - q[0]) / (r[0] - q[0]) for q, r in zip(Q, Q[1:] + Q[:1]) if q[0] != r[0] and min(q[0], r[0]) <= t <= max(q[0], r[0])] or [0])
        lv = min(LK[k], key=lambda v: abs(v - bil(H, (a[0] - n[0] * 60 - x0) / ST, (a[1] - n[1] * 60 - z0) / ST))); top = lv + D['lift']; W = 58; O = H.copy(); at = lambda x, z: bil(O, (x - x0) / ST, (z - z0) / ST)
        for j in range(nz):
            for i in range(max(0, int((c[0] - 600 - x0) / ST)), min(nx, int((c[0] + 600 - x0) / ST))):
                x, z = x0 + i * ST, z0 + j * ST; t, d = loc(x, z)
                if not (-90 < t < L + 90 and -6 < d < 420): continue
                T = min(L - 1, max(1, t)); F = max(toe(T), 120); y1 = at(a[0] + u[0] * T + n[0] * F, a[1] + u[1] * T + n[1] * F); y = top if d < W else top + (y1 - top) * (d - W) / (F - W) if d < F else None
                if y is None: continue
                k2 = smooth(90, 0, -t if t < 0 else t - L if t > L else 0); H[j, i] = H[j, i] * (1 - k2) + y * k2
        out.append([names(e['tags']), D['h'], round(top, 1), delta([a, b]), delta(P)]); bench(H, x0, z0, 'chimgan', (min(p[0] for p in P) - 20, min(p[1] for p in P) - 20, max(p[0] for p in P) + 20, max(p[1] for p in P) + 20))
    return out
LK = {}
REST = {'camp_site': ['camp', ['Палаточный лагерь', 'Chodirli lager', 'Tent camp']], 'camp_pitch': ['camp', ['Палаточный лагерь', 'Chodirli lager', 'Tent camp']], 'picnic_site': ['picnic', ['Место для пикника', 'Piknik joyi', 'Picnic site']], 'viewpoint': ['view', ['Смотровая площадка', 'Tomosha maydonchasi', 'Viewpoint']]}
def features(k):
    R = dict(lifts=[], pistes=[], peaks=[], sights=[]); seen = set()
    for e in load(f'resort-{k}.json'):
        t = e.get('tags', {}); g = geom(e) if e['type'] == 'way' else [fwd(e['lat'], e['lon'])] if 'lat' in e else [fwd((e['bounds']['minlat'] + e['bounds']['maxlat']) / 2, (e['bounds']['minlon'] + e['bounds']['maxlon']) / 2)] if 'bounds' in e else []
        if not g: continue
        c = (sum(p[0] for p in g) / len(g), sum(p[1] for p in g) / len(g)); nm = names(t); a = t.get('aerialway')
        if e['type'] == 'way' and a in ('gondola', 'cable_car', 'chair_lift', 'mixed_lift', 'drag_lift', 't-bar', 'platter', 'magic_carpet', 'zip_line') and len(g) > 1: R['lifts'].append([{'gondola': 0, 'cable_car': 0, 'mixed_lift': 0, 'chair_lift': 1, 'magic_carpet': 3, 'zip_line': 4}.get(a, 2), nm, delta(g)])
        elif e['type'] == 'way' and t.get('piste:type') in ('downhill', 'yes', 'sled', 'playground') and len(g) > 1: R['pistes'].append([{'novice': 0, 'easy': 0, 'intermediate': 1, 'advanced': 2, 'expert': 2}.get(t.get('piste:difficulty'), 1), int(len(g) > 3 and math.dist(g[0], g[-1]) < 1), nm, delta(g)])
        elif t.get('natural') == 'peak' and nm: R['peaks'].append([nm, round(float((re.findall(r'\d+', t.get('ele', '')) or [0])[0])), round(c[0]), round(c[1])])
        elif t.get('tourism') in REST and not nm: # без названия: стоянки с палатками, столы, смотровые
            if all(math.dist(c, q[2:]) > 60 for q in R['sights']): R['sights'].append([REST[t['tourism']][0], REST[t['tourism']][1], round(c[0]), round(c[1])])
        elif nm and nm[0] not in seen:
            kind = 'waterfall' if t.get('waterway') == 'waterfall' else 'beach' if t.get('natural') == 'beach' else 'cave' if t.get('natural') == 'cave_entrance' else 'spring' if t.get('natural') == 'spring' else 'pass' if t.get('natural') == 'saddle' else 'dam' if t.get('waterway') == 'dam' else {'viewpoint': 'view', 'attraction': 'sight', 'hotel': 'hotel', 'motel': 'hotel', 'guest_house': 'hotel', 'chalet': 'hotel', 'camp_site': 'camp', 'picnic_site': 'picnic', 'alpine_hut': 'hotel'}.get(t.get('tourism')) or ('resort' if t.get('leisure') == 'resort' else None)
            if kind: seen.add(nm[0]); R['sights'].append([kind, nm, round(c[0]), round(c[1])])
    return R
if __name__ == '__main__':
    A = json.load(open(f'{ROOT}/tools/big-areas.json', encoding='utf8')); out = []
    for k, a in A.items():
        if not a.get('resort') or not os.path.exists(f'{SRC}/resort-{k}.json'): continue
        s, w, n, e = a['box']; c = [fwd(s, w), fwd(s, e), fwd(n, w), fwd(n, e)]; x0, x1 = math.ceil(max(c[0][0], c[2][0]) / DT) * DT, math.floor(min(c[1][0], c[3][0]) / DT) * DT; z0, z1 = math.ceil(max(c[2][1], c[3][1]) / DT) * DT, math.floor(min(c[0][1], c[1][1]) / DT) * DT; print(a['title'], x0, z0, x1, z1)
        nx, nz = (x1 - x0) // ST + 1, (z1 - z0) // ST + 1; H = heights(x0, z0, nx, nz); bench(H, x0, z0, a.get('src', k)); lk = LK[k] = shores(H, x0, z0); dm = dams(H, x0, z0, k); q = np.round(H * 10).astype(int)
        write(f'{OUT}/relief-{k}.json.gz', dict(x0=x0, z0=z0, nx=nx, nz=nz, st=ST, lakes=lk, h=[[int(r[0])] + [int(v) for v in np.diff(r)] for r in q])); R = features(k); R['dams'] = dm; out.append(dict(id=k, title=a['title'], x0=x0, z0=z0, x1=x1, z1=z1, **R)); print('  канаток', len(R['lifts']), 'склонов', len(R['pistes']), 'вершин', len(R['peaks']), 'мест', len(R['sights']), os.path.getsize(f'{OUT}/relief-{k}.json.gz') // 1024, 'КБ')
    write(f'{OUT}/resorts.json.gz', out); print(os.path.getsize(f'{OUT}/resorts.json.gz') // 1024, 'КБ')
