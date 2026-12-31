#!/usr/bin/env python3
"""Клубы, бары, вузы, колледжи, школы, технопарки → дописывает public/big/doors-<город>.json.gz

  LIFE_SRC=/папка python3 tools/build-big-life.py

Настоящие места OpenStreetMap (ODbL): Overpass, вся страна, `out tags center bb`. night.json — bar, pub, nightclub; edu.json — school, college, university,
research_institute; tech*.json — технопарки и коворкинги; zags.json. Запускать после build-big-doors.py; повторный запуск ничего не портит.
"""
import collections, glob, gzip, json, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from big_street import title, HUMAN
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.environ.get('LIFE_SRC') or sys.exit('задайте LIFE_SRC')
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0)); _t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N
def fwd(lat, lon): r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
NEW = ('club', 'bar', 'uni', 'college', 'school', 'tech'); BAD = re.compile(r'^магазин$|bowling|боулинг|bil+iard|бил+ь?ярд|казино|casino|букмек|стрип|strip|кальян|hookah|фито|бывш|закрыт|снес', re.I)
def kind(f, t):
    a = t.get('amenity', ''); n = t.get('name', '')
    if f == 'night': return None if BAD.search(n) else 'bar' if re.search(r'\bbar\b|\bбар\b|pub\b', n, re.I) else 'club' if a == 'nightclub' or re.search(r'club|клуб|disco|диско', n, re.I) else 'bar'
    if f == 'edu' and re.search(r'бывш|закрыт|авто.?школа|avto.?maktab', n, re.I): return None
    if f == 'edu': return 'uni' if a in ('university', 'research_institute') else a if a in ('college', 'school') else None
    if f == 'zags': return 'gov'
    return 'tech' if re.search(r'park|парк|hub|хаб|innov|иннов|техно|techno|cowork|ковор', n, re.I) or t.get('amenity') == 'coworking_space' or t.get('office') in ('coworking', 'research') else None
E = []
for p in sorted(glob.glob(f'{SRC}/*.json')):
    f = re.sub(r'\d', '', os.path.basename(p)[:-5])
    if f not in ('night', 'edu', 'tech', 'zags'): continue
    for e in json.load(open(p, encoding='utf8'))['elements']:
        t = e.get('tags') or {}; k = kind(f, t); c = e.get('center') or e
        if not k or 'lat' not in c: continue
        x, z = fwd(c['lat'], c['lon']); b = e.get('bounds'); r = 0
        if b: x0, z0 = fwd(b['minlat'], b['minlon']); x1, z1 = fwd(b['maxlat'], b['maxlon']); r = round((abs(x1 - x0) + abs(z1 - z0)) / 4)
        n = re.sub(r'\s+', ' ', t.get('name', '').replace('"', '')).strip()
        if k in ('club', 'bar'): n = title(t, 'cafe', 'bar') if n else ''; n = '' if n == title({}, 'cafe', 'bar') else n
        elif k == 'school': n = '' if HUMAN.search(n) else n[:44]
        elif len(n) > 60: n = n[:60].rsplit(' ', 1)[0]
        E.append((k, x, z, n, t.get('opening_hours', '') if len(t.get('opening_hours', '')) < 70 else '', min(r, 400), e['type']))
E.sort(key=lambda q: -q[5]); A = {a['id']: a for a in json.load(gzip.open(f'{ROOT}/public/big/index.json.gz'))['areas']}; tot = collections.Counter()
for aid, a in A.items():
    p = f'{ROOT}/public/big/doors-{aid}.json.gz'
    if not os.path.exists(p): continue
    R = [q for q in json.load(gzip.open(p)) if q[0] not in NEW]; mine = []
    for k, x, z, n, h, r, ty in E:
        if not (a['x0'] <= x <= a['x1'] and a['z0'] <= z <= a['z1']): continue
        X, Z = round((x - a['x0']) * 10), round((z - a['z0']) * 10); D = 10 * (90 if k in ('uni', 'college', 'school') else 30)
        if any(q[0] == k and (q[3] == n or not n or not q[3] or math.hypot(q[1] - X, q[2] - Z) < 150) and math.hypot(q[1] - X, q[2] - Z) < D for q in mine): continue
        mine.append([k, X, Z, n, h or 0, r if k in ('uni', 'college', 'school', 'tech') else 0])
    edu = [q for q in mine if q[0] in ('uni', 'college', 'school')]; R = [q for q in R if not (q[0] == 'edu' and any(math.hypot(q[1] - e[1], q[2] - e[2]) < 10 * max(70, e[5]) for e in edu))]
    have = {(q[1], q[2]) for q in R}; R += [q for q in mine if (q[1], q[2]) not in have or q[0] != 'gov']
    for q in R:
        while len(q) > 4 and not q[-1]: q.pop()
    with open(p, 'wb') as f: f.write(gzip.compress(json.dumps(R, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0))
    c = collections.Counter(q[0] for q in mine); tot += c; print(aid, dict(c))
print(dict(tot))
