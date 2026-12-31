#!/usr/bin/env python3
"""Аэропорты страны → public/big/air.json.gz

  BIG_SRC=/папка python3 tools/build-big-air.py      # берёт $BIG_SRC/airports.json (tools/fetch-big.py air)

Настоящие полосы, рулёжки, перроны, терминалы и площадки OpenStreetMap (ODbL). Стоянки расставлены нами: свободное место перрона ближе к терминалу.
[{ id, n:[рус, узб, англ], c: код, x, z, R: [[ширина, обозначение, x, z, приращения…]], T: [[ширина, x, z, …]], A: [[x, z, …]], B: [[x, z, …]] терминалы, H: [[x, z]] вертолётные площадки, S: [[x, z, курс×100, класс]] стоянки (0 — лёгкие, 1 — средние, 2 — лайнеры), D: [x, z] у входа }]
Координаты — дециметры.
"""
import gzip, json, math, os, sys
from shapely.geometry import Polygon, Point, LineString, box
from shapely.ops import unary_union
from shapely import affinity
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.environ.get('BIG_SRC') or sys.exit('задайте BIG_SRC'); OUT = os.environ.get('AIR_OUT') or f'{ROOT}/public/big/air.json.gz'
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0)); _t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N
def fwd(lat, lon): r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
LIST = {'tashkent': ('Ташкент', 'Toshkent', 'Tashkent', 'TAS', 41.2579, 69.2812), 'samarkand': ('Самарканд', 'Samarqand', 'Samarkand', 'SKD', 39.7018, 66.9815), 'bukhara': ('Бухара', 'Buxoro', 'Bukhara', 'BHK', 39.7753, 64.4823), 'urgench': ('Ургенч', 'Urganch', 'Urgench', 'UGC', 41.5827, 60.6434),
        'nukus': ('Нукус', 'Nukus', 'Nukus', 'NCU', 42.4884, 59.6233), 'termez': ('Термез', 'Termiz', 'Termez', 'TMJ', 37.2873, 67.3119), 'karshi': ('Карши', 'Qarshi', 'Karshi', 'KSQ', 38.8022, 65.7731), 'fergana': ('Фергана', "Farg'ona", 'Fergana', 'FEG', 40.3588, 71.745), 'andijan': ('Андижан', 'Andijon', 'Andijan', 'AZN', 40.7277, 72.294),
        'namangan': ('Наманган', 'Namangan', 'Namangan', 'NMA', 40.9846, 71.5578), 'kokand': ('Коканд', "Qo'qon", 'Kokand', 'OQN', 40.447, 70.995), 'navoi': ('Навои', 'Navoiy', 'Navoi', 'NVI', 40.1176, 65.1727), 'zaamin': ('Заамин', 'Zomin', 'Zaamin', 'OMN', 40.014, 68.411), 'muynak': ('Муйнак', "Mo'ynoq", 'Muynak', 'MOK', 43.755, 59.03), 'shahrisabz': ('Шахрисабз', 'Shahrisabz', 'Shahrisabz', '', 39.033, 66.763)}
E = json.load(open(f'{SRC}/airports.json', encoding='utf8'))['elements']
def rings(e): return [[fwd(p['lat'], p['lon']) for p in g if p] for g in ([e['geometry']] if e.get('geometry') else [m['geometry'] for m in e.get('members', []) if m.get('geometry') and m.get('role') != 'inner'])]
def num(v):
    try: return float(str(v).split()[0])
    except (ValueError, IndexError): return 0
def dl(P): # вторая координата fwd — уже z: север — это −z
    o = []; a = b = 0
    for x, y in P: q, w = round(x * 10), round(y * 10); o += [q - a, w - b]; a, b = q, w
    return o
out = []
for aid, (ru, uz, en, code, la, lo) in LIST.items():
    X, Y = fwd(la, lo); Rw, Tx, Ap, Bl, He = [], [], [], [], []
    for e in E:
        k = e['tags']['aeroway']
        for g in rings(e):
            if len(g) < 2 or math.hypot(g[0][0] - X, g[0][1] - Y) > 5200: continue
            closed = len(g) > 3 and math.hypot(g[0][0] - g[-1][0], g[0][1] - g[-1][1]) < .5; t = e['tags']
            if k == 'runway' and not closed: Rw.append([g, num(t.get('width')) or 45, t.get('ref', '')])
            elif k == 'taxiway' and not closed: Tx.append([g, num(t.get('width')) or (14 if t.get('taxiway') in ('apron', 'taxilane') else 20)])
            elif k == 'apron' and closed: Ap.append(Polygon(g).buffer(0))
            elif k == 'terminal' and closed: Bl.append(Polygon(g).buffer(0))
            elif k == 'helipad': c = Polygon(g).centroid if closed else Point(*g[0]); He.append((c.x, c.y))
    rl = lambda r: LineString(r[0]).length; Rw = [r for r in Rw if rl(r) > 900]; Rw.sort(key=lambda r: -rl(r)); run = unary_union([LineString(r[0]).buffer(r[1] / 2 + 45, cap_style=2) for r in Rw]); main = LineString(Rw[0][0]); W = Rw[0]
    # терминал для пассажиров: самый большой, у правительственного и грузового вход свой
    term = max(Bl, key=lambda p: p.area) if Bl else None
    if aid == 'tashkent': term = sorted(Bl, key=lambda p: -p.area)[0]
    tax = unary_union([LineString(g).buffer(w / 2 + 3) for g, w in Tx if len(g) > 1]) if Tx else Polygon(); (ax, ay), (bx, by) = W[0][0], W[0][-1]; ang = math.degrees(math.atan2(by - ay, bx - ax)); mid = main.interpolate(.5, normalized=True)
    ap = unary_union(Ap) if Ap else Polygon(); near = [p for p in (ap.geoms if hasattr(ap, 'geoms') else [ap]) if p.area > 9000]
    if not near: # перрон на карте не нарисован: ставим площадку между терминалом и полосой
        c = term.centroid if term else affinity.translate(mid, -math.sin(math.radians(ang)) * 260, math.cos(math.radians(ang)) * 260); q = main.interpolate(main.project(c)); d = math.hypot(q.x - c.x, q.y - c.y) or 1; ux, uy = (q.x - c.x) / d, (q.y - c.y) / d; r = 115 if term else 0
        pad = affinity.rotate(box(-150, -70, 150, 70), ang, origin=(0, 0)); pad = affinity.translate(pad, c.x + ux * r, c.y + uy * r); pad = pad.difference(unary_union([b.buffer(8) for b in Bl])) if Bl else pad; pad = max(pad.geoms, key=lambda p: p.area) if hasattr(pad, 'geoms') else pad; near = [pad]; Ap.append(pad); ap = pad; a = (c.x + ux * (r + 60), c.y + uy * (r + 60)); hit = main.interpolate(main.project(Point(a))); Tx.append([[a, (hit.x, hit.y)], 20])
    tc = term.centroid if term else ap.representative_point(); area = max(near, key=lambda p: p.area / (200 + p.distance(tc)) ** 1.5); blk = unary_union([b.buffer(4) for b in Bl]) if Bl else Polygon()
    S = []; free = area.difference(run).difference(blk); taken = []
    for cls, rad, cnt in ((2, 33, 3), (1, 15, 2), (0, 11, 5)):
        z = free.buffer(-rad * (.82 if cls == 2 else .9)); best = []
        if z.is_empty: continue
        x0, y0, x1, y1 = z.bounds; st = 9 if cls else 6; x = x0
        while x <= x1:
            y = y0
            while y <= y1:
                p = Point(x, y)
                if z.contains(p): best.append((p.distance(term) if term else p.distance(tc), x, y))
                y += st
            x += st
        best.sort(); n = 0
        for _, x, y in best:
            if n >= cnt: break
            if all(math.hypot(x - a, y - b) > rad + r + 3 for a, b, r in taken): taken.append((x, y, rad)); q = main.interpolate(main.project(Point(x, y))); S.append((x, y, math.atan2(q.x - x, q.y - y), cls)); n += 1 # носом к полосе; курс: x = sin, z = cos
    # у входа: граница терминала со стороны от полосы
    if term: q = main.interpolate(main.project(tc)); d = math.hypot(tc.x - q.x, tc.y - q.y) or 1; ray = LineString([(tc.x, tc.y), (tc.x + (tc.x - q.x) / d * 400, tc.y + (tc.y - q.y) / d * 400)]); h = ray.intersection(term.exterior); h = max((h.geoms if hasattr(h, 'geoms') else [h]), key=lambda p: Point(p.coords[0]).distance(tc)) if not h.is_empty else tc; D = (h.coords[0][0] + (tc.x - q.x) / d * 14, h.coords[0][1] + (tc.y - q.y) / d * 14)
    else: D = (S[-1][0], S[-1][1])
    sm = lambda p, t=.4: list(p.simplify(t).exterior.coords)[:-1]; f = lambda P: dl(P)
    out.append({'id': aid, 'n': [ru, uz, en], 'c': code, 'x': round(tc.x * 10), 'z': round(tc.y * 10), 'R': [[round(w), ref] + f(LineString(g).simplify(.3).coords) for g, w, ref in Rw], 'T': [[round(w)] + f(LineString(g).simplify(.3).coords) for g, w in Tx if len(g) > 1], 'A': [f(sm(p)) for q in Ap for p in (q.geoms if hasattr(q, 'geoms') else [q]) if p.area > 60], 'B': [f(sm(p)) for q in Bl for p in (q.geoms if hasattr(q, 'geoms') else [q])], 'H': [[round(x * 10), round(y * 10)] for x, y in He], 'S': [[round(x * 10), round(y * 10), round(a * 100), c] for x, y, a, c in S], 'D': [round(D[0] * 10), round(D[1] * 10)]})
    print(aid, 'полос', [(round(rl(r)), r[1], r[2]) for r in Rw], 'рулёжек', len(Tx), 'перронов', len(Ap), 'стоянок', [sum(s[3] == k for s in S) for k in (0, 1, 2)], 'площадок', len(He), 'терминал', term and round(term.area))
b = gzip.compress(json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0); open(OUT, 'wb').write(b); print(len(b) // 1024, 'КБ')
