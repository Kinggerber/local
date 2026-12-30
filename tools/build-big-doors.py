#!/usr/bin/env python3
"""Куда можно зайти на «Большой карте» → public/big/doors-<город>.json.gz

  BIG_SRC=/папка python3 tools/build-big-doors.py

Настоящие места OpenStreetMap (ODbL, tools/fetch-big.py): банки, магазины, рынки, торговые центры, кафе, аптеки, парки, мечети, церкви,
кино, театры, музеи, спорт. Часы работы — из карты, где их указали люди. Названия, похожие на имя человека, заменяются общим словом.
Строка: [вид, x·10, z·10, название, часы или 0, радиус м или 0, уточнение или 0] — координаты от угла города.
"""
import collections, glob, gzip, json, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from big_street import category, title, WORD, HUMAN
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.environ.get('BIG_SRC') or sys.exit('задайте BIG_SRC')
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0)); _t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N
def fwd(lat, lon): r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
def kind(t):
    a, s, l, u, o = (t.get(k, '') for k in ('amenity', 'shop', 'leisure', 'tourism', 'office'))
    if s in ('alcohol', 'tobacco', 'e-cigarette', 'erotic', 'weapons', 'bookmaker', 'lottery', 'vacant') or a in ('bar', 'pub', 'nightclub', 'casino', 'gambling', 'stripclub', 'brothel', 'prison'): return None
    if l == 'adult_gaming_centre': return None
    if a == 'place_of_worship' or t.get('building') in ('mosque', 'church', 'cathedral'): r = t.get('religion', ''); return 'mosque' if r == 'muslim' or (not r and t.get('building') == 'mosque') else 'church' if r == 'christian' or (not r and t.get('building') in ('church', 'cathedral')) else 'temple' if r else None
    if a in ('bank', 'bureau_de_change'): return 'bank'
    if a == 'atm': return 'atm'
    if a == 'marketplace': return 'bazaar'
    if s in ('mall', 'department_store'): return 'mall'
    if a in ('cinema', 'theatre', 'arts_centre', 'library'): return {'arts_centre': 'theatre'}.get(a, a)
    if u in ('museum', 'gallery'): return 'museum'
    if u in ('theme_park', 'zoo', 'aquarium') or l in ('amusement_arcade', 'water_park', 'bowling_alley', 'ice_rink', 'trampoline_park', 'escape_game') or t.get('attraction') or a == 'internet_cafe': return 'fun'
    if l in ('stadium', 'sports_centre', 'fitness_centre', 'sports_hall', 'swimming_pool') and (l != 'swimming_pool' or t.get('name')): return 'sport'
    if l == 'park': return 'park'
    if a in ('hospital', 'clinic', 'doctors', 'dentist'): return 'hospital'
    if a == 'pharmacy': return 'med'
    if a in ('post_office', 'police', 'fuel', 'car_wash', 'driving_school'): return {'post_office': 'post', 'car_wash': 'wash', 'driving_school': 'drive'}.get(a, a)
    if a in ('townhall', 'courthouse', 'public_building'): return 'gov'
    if a in ('school', 'university', 'college', 'language_school', 'music_school'): return 'edu'
    c, _ = category(t); return {'food': 'food', 'cafe': 'cafe', 'hotel': 'hotel', 'auto': 'auto', 'beauty': 'beauty'}.get(c) or ('shop' if s and c in ('wear', 'tech', 'home', 'shop', 'med') else 'office' if o in ('company', 'it', 'telecommunication', 'insurance', 'estate_agent', 'coworking', 'travel_agent') else None)
A = {a['id']: a for a in json.load(gzip.open(f'{ROOT}/public/big/index.json.gz'))['areas']}; CFG = json.load(open(f'{ROOT}/tools/big-areas.json', encoding='utf8')); tot = collections.Counter()
for aid, a in A.items():
    src = CFG[aid].get('src', aid); seen = set(); R = []; grid = collections.defaultdict(list)
    files = glob.glob(f'{SRC}/poi-{src}.json') + glob.glob(f'{SRC}/d-{src}-*.json') + (glob.glob(f'{SRC}/d-{aid}-*.json') if src != aid else [])
    big = lambda e: e['type'] != 'node'
    E = [];
    for f in files:
        for e in json.load(open(f, encoding='utf8'))['elements']:
            t = e.get('tags') or {}
            if (e['type'], e['id']) in seen or not t: continue
            k = kind(t)
            if k: seen.add((e['type'], e['id'])); E.append((k, e, t))
    for k, e, t in sorted(E, key=lambda q: not big(q[1])):
        if big(e):
            g = [q for q in (e.get('geometry') or [q for m in e.get('members', []) if m.get('role') != 'inner' for q in (m.get('geometry') or [])]) if q]
            if len(g) < 3: continue
            P = [fwd(q['lat'], q['lon']) for q in g]; xs, zs = [p[0] for p in P], [p[1] for p in P]; x, z = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2; r = (max(xs) - min(xs) + max(zs) - min(zs)) / 4
        else: x, z = fwd(e['lat'], e['lon']); r = 0
        if not (a['x0'] <= x <= a['x1'] and a['z0'] <= z <= a['z1']): continue
        if re.search(r'бывш|закрыт|снес[её]н|незакон', t.get('name', ''), re.I): continue
        if k == 'park' and (r < 25 or not t.get('name')): continue
        nm = (t.get('name') or '').strip()
        if k in ('mosque', 'church', 'temple', 'park', 'bazaar', 'mall', 'cinema', 'theatre', 'library', 'museum', 'fun', 'sport', 'atm', 'gov'): nm = re.sub(r'\s+', ' ', nm.replace('"', ''))[:44] # у мест культуры и веры имя — часть названия
        else: nm = title(t, category(t)[0] or 'shop', next((t[q] for q in ('shop', 'amenity', 'tourism', 'leisure') if t.get(q)), '')) if nm else ''
        if WORD.get(nm) or nm in ("Do'kon", 'Ofis'): nm = ''
        if any(q[0] == k and (q[3] == nm or not nm or not q[3]) and math.hypot(q[1] - x, q[2] - z) < (60 if k in ('park', 'mosque', 'mall', 'bazaar', 'sport', 'fun') else 25) for u in range(-1, 2) for v in range(-1, 2) for q in grid[(int(x // 64) + u, int(z // 64) + v)]): continue
        h = re.sub(r'\s+', ' ', t.get('opening_hours', '')).strip(); h = h if 0 < len(h) < 70 else 0; det = t.get('shop') or 0; det = det if det in ('florist', 'gift', 'books', 'toys', 'bakery') else 0
        q = (k, x, z, nm, h, round(r) if k in ('park', 'mall', 'bazaar', 'sport', 'fun', 'mosque', 'church', 'museum') else 0, det); grid[(int(x // 64), int(z // 64))].append(q); R.append(q)
    out = [[k, round((x - a['x0']) * 10), round((z - a['z0']) * 10), n, h, r, d] for k, x, z, n, h, r, d in R]
    for q in out:
        while len(q) > 4 and not q[-1]: q.pop()
    with open(f'{ROOT}/public/big/doors-{aid}.json.gz', 'wb') as f: f.write(gzip.compress(json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0))
    c = collections.Counter(q[0] for q in R); tot += c; print(aid, len(R), 'с часами', sum(1 for q in R if q[4]), dict(c.most_common(8)), os.path.getsize(f'{ROOT}/public/big/doors-{aid}.json.gz') // 1024, 'КБ')
print(sum(tot.values()), dict(tot))
