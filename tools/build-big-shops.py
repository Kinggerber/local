#!/usr/bin/env python3
"""Бутики, магазины одежды, фастфуд и магазины внутри моллов → дописывает public/big/doors-<город>.json.gz

  SHOP_SRC=/папка python3 tools/build-big-shops.py

Настоящие места OpenStreetMap (ODbL): shop.json — магазины страны, fast.json и cafe.json — фастфуд и кафе (Overpass, `out tags center`). Чем торгует место, пишется в седьмое поле,
у молла восьмое поле — его магазины [[вид, название], …], девятое — откуда список. Списки шести моллов — из опубликованных статей (tools/malls.json, там источник и дата).
Запускать после build-big-doors.py и build-big-life.py; повторный запуск ничего не портит.
"""
import collections, glob, gzip, json, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from big_street import title, category, WORD
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.environ.get('SHOP_SRC') or sys.exit('задайте SHOP_SRC')
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0)); _t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N
def fwd(lat, lon): r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
G = {'wear': 'clothes boutique fashion leather', 'shoes': 'shoes', 'bags': 'bag fashion_accessories', 'jewel': 'jewelry watches', 'cosm': 'cosmetics perfumery', 'tech': 'electronics computer', 'phone': 'mobile_phone', 'sport': 'sports outdoor', 'kids': 'toys baby_goods', 'home': 'furniture interior_decoration houseware', 'carpet': 'carpet', 'tailor': 'tailor fabric', 'optic': 'optician', 'books': 'books stationery', 'gift': 'gift art', 'florist': 'florist', 'sweets': 'confectionery pastry ice_cream', 'bakery': 'bakery'}
OF = {s: g for g, L in G.items() for s in L.split()}; OLD = set(G) | {'toys', 'fast', 'pizza', 'coffee', 'osh', 'wed'}
def eat(n, t):
    c = (t.get('cuisine') or '').lower(); s = n.lower()
    if 'pizza' in c or re.search(r'pizz|пицц', s): return 'pizza'
    if 'coffee' in c or re.search(r'coffee|кофе|qahva|cofe\b', s): return 'coffee'
    if re.search(r'чайхан|чойхон|choyxona|choy xona|choyhona|\bosh\b|\bош\b|плов|osh marka|oshxona|ошхона', s): return 'osh'
    if t.get('amenity') == 'ice_cream' or re.search(r'морож|muzqaymoq|торт|tort|кондитер', s): return 'sweets'
    if t.get('amenity') in ('fast_food', 'food_court') or re.search(r'burger|бургер|lavash|лаваш|\bkfc\b|evos|эвос|max ?way|fast|фаст|хот.?дог|hot.?dog|donar|doner|донер|шаурм|shaurma|wendy|les ailes|feed up|fri\b|chicken', s): return 'fast'
    return 0
def load(f):
    p = f'{SRC}/{f}.json'
    return json.loads(open(p, 'rb').read().decode('utf8', 'ignore'), strict=False)['elements'] if os.path.exists(p) else []
E = []
for e in load('shop') + load('fast') + load('cafe'):
    t = e.get('tags') or {}; c = e.get('center') or e; s = t.get('shop', '')
    if 'lat' not in c or re.search(r'бывш|закрыт|снес', t.get('name', ''), re.I): continue
    d = OF.get(s) or eat(t.get('name', ''), t); x, z = fwd(c['lat'], c['lon'])
    if not d: continue
    food = d in ('sweets', 'bakery'); k = 'cafe' if not s else 'food' if food else 'shop'
    w = category(t)[0] or 'shop'; n = title(t, w, s or t.get('amenity', '')) if t.get('name') else ''
    if WORD.get(n) or n in ("Do'kon", 'Ofis', WORD.get(s)): n = ''
    if n and n == title({}, w, s or t.get('amenity', '')): n = ''
    if d == 'wear' and re.search(r'свадеб|to.y lib|kelin|wedding|свадь', t.get('name', ''), re.I): d = 'wed'
    h = t.get('opening_hours', ''); E.append((k, x, z, n, h if len(h) < 70 else '', d))
MALLS = json.load(open(f'{ROOT}/tools/malls.json', encoding='utf8')); tot = collections.Counter()
for a in json.load(gzip.open(f'{ROOT}/public/big/index.json.gz'))['areas']:
    p = f"{ROOT}/public/big/doors-{a['id']}.json.gz"
    if not os.path.exists(p): continue
    R = [(q + [0] * 4)[:7] for q in json.load(gzip.open(p)) if not (len(q) > 8 and q[8] == 'osm+')]; grid = collections.defaultdict(list); c = collections.Counter()
    for q in R: q[4] = q[4] or 0; grid[(q[1] // 500, q[2] // 500)].append(q)
    mine = []
    for k, x, z, n, h, d in E:
        if not (a['x0'] <= x <= a['x1'] and a['z0'] <= z <= a['z1']): continue
        X, Z = round((x - a['x0']) * 10), round((z - a['z0']) * 10); mine.append((X, Z, n, d, k)); near = [q for u in (-1, 0, 1) for v in (-1, 0, 1) for q in grid[(X // 500 + u, Z // 500 + v)]]
        same = sorted((q for q in near if q[0] in (('cafe',) if k == 'cafe' else ('shop', 'beauty', 'food', 'med', 'mall'))), key=lambda q: math.hypot(q[1] - X, q[2] - Z)); hit = next((q for q in same if math.hypot(q[1] - X, q[2] - Z) < (25 if not n or q[3] != n else 250)), None)
        if hit:
            if hit[0] != 'mall': hit[6] = d if d != 'kids' or hit[6] != 'toys' else 'kids'; hit[0] = 'shop' if d == 'cosm' or (d == 'optic') else hit[0]; hit[3] = hit[3] or n
        elif n or d in ('wear', 'shoes', 'fast', 'jewel'): q = [k, X, Z, n, h or 0, 0, d]; R.append(q); grid[(X // 500, Z // 500)].append(q); c['новых'] += 1
    for q in R:
        if q[0] == 'cafe' and not q[6]: q[6] = eat(q[3], {})
        if q[6]: c[q[6]] += 1
        if q[0] == 'mall':
            M = next((m for m in MALLS.values() if re.search(m['re'], q[3], re.I)), None)
            if M: q += [[[d, n] for d, L in M['t'].items() for n in L], f"{M['src']}, {M['date']}"]
            else:
                T = []; seen = set()
                for X, Z, n, d, k in mine:
                    if n and n != q[3] and n.lower() not in seen and math.hypot(X - q[1], Z - q[2]) < max(350, min(q[5], 90) * 10): seen.add(n.lower()); T.append([d, n])
                if len(T) > 1: q += [T[:40], 'OpenStreetMap']
            if len(q) > 7: c['моллов со списком'] += 1; c['в них магазинов'] += len(q[7])
        while len(q) > 4 and not q[-1]: q.pop()
    open(p, 'wb').write(gzip.compress(json.dumps(R, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0)); tot += c; print(a['id'], len(R), dict(c.most_common(9)))
print(dict(tot))
