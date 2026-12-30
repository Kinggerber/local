#!/usr/bin/env python3
"""Настоящие новостройки и стройки → public/big/new.json.gz

  BIG_SRC=/папка python3 tools/build-big-new.py

Высотные дома последних лет и строящиеся здания OpenStreetMap (ODbL, tools/fetch-big.py). Названия — как на карте; фасады в мире свои, без знаков и логотипов.
[[вид, этажи, высота м, название, x, z, контур…]] координаты — дециметры. вид: 0 — готовая новостройка, 1 — стройка, 2 — ошибка карты (этажность убрать), 3 — жилая новостройка
"""
import glob, gzip, json, math, os, re, sys
from concurrent.futures import ProcessPoolExecutor
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.environ.get('BIG_SRC') or sys.exit('задайте BIG_SRC')
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0)); _t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N
def fwd(lat, lon): r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
num = lambda v: float((re.findall(r'\d+(?:\.\d+)?', v or '') or ['0'])[0])
KW = re.compile(r'(\bЖК\b|\bTJM\b|жилой комплекс|residence|резиден|turar majmua|\bcity\b|towers?\b|plaza|avenue|авеню|\bpremium\b|\bgarden\b|golden house|yangi hayot|it park|finance center|office tower|\bikat\b|lotus)', re.I)
OLD = re.compile(r'институт|диспансер|врачей|telekom|телеком|markaziy bank|yotoqxona|talabalar|hokim|турист|\bУзА\b|hotel|мечеть|meshit|mosque|arena|stadion', re.I)
def clean(n): # «Modera Towers TJM» → «Modera Towers»; кавычки и «ЖК» — в один вид
    n = re.sub(r'\b(TJM|ЖК|OAO|LLC)\b|жилой комплекс|turar majmuasi|turar joy binosi|turar-joy majmuasi|БЦ|Бизнес центр', '', n, flags=re.I); return re.sub(r'["«»“”]|(?<!\w)\'|\'(?!\w)', '', re.sub(r'\s+', ' ', n)).strip(' ,-')
AREA = re.compile(r'majmua|\bЖК\b|plaza|city|residen|резиден(?!ция хок)|novastroy', re.I)
def inside(x, z, P): return sum((P[i - 1][1] > z) != (P[i][1] > z) and x < (P[i][0] - P[i - 1][0]) * (z - P[i - 1][1]) / (P[i][1] - P[i - 1][1]) + P[i - 1][0] for i in range(len(P))) % 2 == 1
def one(f):
    out = {}
    for e in json.load(open(f))['elements']:
        t = e.get('tags') or {}; b = t.get('building')
        if t.get('landuse') in ('residential', 'construction') and t.get('name') and AREA.search(t['name']) and len(e.get('geometry') or []) > 3: out[f"area{e['id']}"] = [9, [fwd(p['lat'], p['lon']) for p in e['geometry']], clean(t['name'])]; continue
        if not b or b in ('no', 'entrance'): continue
        g = e.get('geometry') or max((m.get('geometry') or [] for m in e.get('members', []) if m.get('role') != 'inner'), key=len, default=[])
        if len(g) < 4: continue
        l, h, n = num(t.get('building:levels')), num(t.get('height')), t.get('name') or ''; P = [fwd(p['lat'], p['lon']) for p in g if p]
        if P[0] == P[-1]: P.pop()
        A = abs(sum(P[i - 1][0] * P[i][1] - P[i][0] * P[i - 1][1] for i in range(len(P)))) / 2; kind = None
        if b == 'construction':
            if A > 260 and not re.search(r'мечеть|masjid|mosque', n, re.I): kind = 1
        elif b in ('house', 'detached', 'residential', 'terrace', 'hut') and l > 9: kind = 2; l = 2; h = 0
        elif not OLD.search(n) and ((n and KW.search(n) and (l >= 6 or h >= 40)) or (l >= 14 and b in ('apartments', 'yes', 'commercial', 'office')) or h >= 95): kind = 0
        elif not OLD.search(n) and not n and b in ('apartments', 'yes', 'residential', 'commercial') and 230 < A < 4200:
            if l in (10, 11, 13): kind = 0 # в советских сериях таких высот почти нет
            elif l == 12 or 5 <= l <= 9: kind = 5 if l == 12 else 6 # решим по соседям
        if kind is None: continue
        if kind == 0 and b not in ('commercial', 'office', 'retail', 'hotel') and not re.search(r'plaza|office|finance|it park|bank|\bNBU\b|mall|hilton|tower', n, re.I): kind = 3 # жилой дом: окна и балконы, а не стеклянный фасад
        o = []; px = pz = 0
        for x, z in P: a, c = round(x * 10), round(z * 10); o += [a - px, c - pz]; px, pz = a, c
        out[f"{e['type']}{e['id']}"] = [kind, int(l), round(h), '' if kind == 2 or n.isdigit() else clean(n), round(A), f.split('/')[-1].split('-')[1], o, sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P)]
    return out
if __name__ == '__main__':
    A = {}
    with ProcessPoolExecutor(3) as ex:
        for o in ex.map(one, sorted(glob.glob(f'{SRC}/d-*.json')), chunksize=8): A.update(o)
    AR = [A.pop(k) for k in list(A) if k.startswith('area')]; G = {}
    for q in A.values():
        if q[0] in (0, 3) and q[1] >= 10: G.setdefault((q[7] // 200, q[8] // 200), []).append((q[7], q[8]))
    near = lambda x, z, r: sum(math.hypot(x - a, z - b) < r for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b in G.get((x // 200 + i, z // 200 + j), []))
    for k in list(A):
        q = A[k]
        if q[0] < 5: continue
        ar = next((a for a in AR if inside(q[7], q[8], a[1])), None)
        if ar: q[0] = 3; q[3] = ar[2]
        elif q[0] == 5 and near(q[7], q[8], 160) >= 2: q[0] = 3 # двенадцатиэтажка среди новых домов
        else: del A[k]
    L = []; cnt = {}
    for k in sorted(A):
        kind, l, h, n, a, city, o = A[k][:7]
        if kind == 1 and city in ('namangan', 'andijan', 'fergana', 'nukus') and a < 700: continue # там так отмечены тысячи обычных дворов
        cnt[(kind, city)] = cnt.get((kind, city), 0) + 1; L.append([kind, l, h, n, *o])
    with open(f'{ROOT}/public/big/new.json.gz', 'wb') as f: f.write(gzip.compress(json.dumps(L, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0))
    print(len(L), cnt); print(sorted({q[3] for q in L if q[3]}))
