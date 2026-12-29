"""Большая карта: улица вблизи — вывески, двери, ворота, остановки, дувалы. Вызывается из build-big.py.

Заведения, остановки, входы и ворота — настоящие точки OpenStreetMap (ODbL, tools/fetch-big.py poi). Каждая ставится на
ближайшую стену, которая смотрит на улицу. Дувалы вдоль узких улиц махалли на карте почти не отмечены — они примерные.
Вывески, где записано имя человека, а не заведения, заменяются общим словом.
"""
import collections, json, math, os, re
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

DT = 512
# вид заведения → цвет вывески (номер) и слово, если названия нет
CAT = {'food': (1, "Oziq-ovqat"), 'cafe': (2, 'Kafe'), 'med': (3, 'Dorixona'), 'bank': (4, 'Bank'), 'beauty': (5, "Go'zallik saloni"), 'auto': (6, 'Avto servis'), 'wear': (7, 'Kiyim'), 'hotel': (8, 'Mehmonxona'),
       'edu': (9, "O'quv markazi"), 'gov': (10, ''), 'office': (11, 'Ofis'), 'tech': (12, 'Elektronika'), 'home': (13, "Qurilish mollari"), 'shop': (0, "Do'kon"), 'culture': (14, '')}
WORD = {'restaurant': 'Restoran', 'fast_food': 'Tez ovqat', 'bakery': 'Non', 'butcher': "Go'sht", 'supermarket': 'Supermarket', 'hairdresser': 'Sartaroshxona', 'clinic': 'Klinika', 'hospital': 'Shifoxona', 'dentist': 'Stomatologiya', 'doctors': 'Shifokor',
        'car_wash': 'Moyka', 'car_parts': 'Avto ehtiyot qismlar', 'tyres': 'Shinomontaj', 'fuel': 'AYoQSh', 'kindergarten': "Bolalar bog'chasi", 'school': 'Maktab', 'university': 'Universitet', 'college': 'Kollej', 'post_office': 'Pochta', 'police': 'Militsiya', 'library': 'Kutubxona',
        'theatre': 'Teatr', 'cinema': 'Kinoteatr', 'museum': 'Muzey', 'townhall': 'Hokimiyat', 'marketplace': 'Bozor', 'furniture': 'Mebel', 'florist': 'Gullar', 'shoes': 'Poyabzal', 'mobile_phone': 'Telefonlar', 'jewelry': 'Zargarlik', 'books': 'Kitoblar', 'confectionery': 'Shirinliklar',
        'greengrocer': 'Meva-sabzavot', 'carpet': 'Gilamlar', 'optician': 'Optika', 'stationery': 'Kanstovar', 'toys': "O'yinchoqlar", 'mall': 'Savdo markazi', 'hostel': 'Hostel', 'guest_house': 'Mehmon uyi', 'photo': 'Foto', 'tailor': 'Atelye', 'laundry': 'Kir yuvish', 'dry_cleaning': 'Kimyoviy tozalash', 'gym': 'Sport zal', 'fitness_centre': 'Fitnes'}
def category(t):
    s, a, o, u, l = (t.get(k, '') for k in ('shop', 'amenity', 'office', 'tourism', 'leisure'))
    if s:
        return ('food' if s in ('convenience', 'supermarket', 'bakery', 'butcher', 'confectionery', 'greengrocer', 'dairy', 'pastry', 'deli', 'beverages', 'grocery', 'farm', 'tea', 'coffee', 'spices') else 'beauty' if s in ('beauty', 'hairdresser', 'cosmetics', 'perfumery', 'massage') else
                'auto' if s.startswith('car') or s in ('tyres', 'motorcycle') else 'wear' if s in ('clothes', 'shoes', 'boutique', 'jewelry', 'fabric', 'tailor', 'bag', 'watches', 'fashion') else 'tech' if s in ('electronics', 'computer', 'mobile_phone', 'hifi', 'appliance') else
                'home' if s in ('furniture', 'hardware', 'doityourself', 'carpet', 'interior_decoration', 'curtain', 'lighting', 'kitchen', 'bathroom_furnishing', 'tiles', 'paint') else 'med' if s in ('chemist', 'optician', 'medical_supply') else 'shop'), s
    if a in ('restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'food_court', 'ice_cream', 'teahouse'): return 'cafe', a
    if a in ('pharmacy', 'clinic', 'hospital', 'dentist', 'doctors', 'veterinary'): return 'med', a
    if a in ('bank', 'bureau_de_change', 'money_transfer'): return 'bank', a
    if a in ('car_wash', 'fuel', 'car_rental', 'driving_school'): return 'auto', a
    if a in ('school', 'university', 'college', 'kindergarten', 'language_school', 'training', 'music_school', 'library', 'childcare'): return 'edu', a
    if a in ('post_office', 'police', 'townhall', 'courthouse', 'public_building', 'fire_station', 'social_facility', 'community_centre'): return 'gov', a
    if a in ('theatre', 'cinema', 'arts_centre', 'nightclub', 'events_venue', 'internet_cafe', 'marketplace') or u in ('museum', 'gallery') or l in ('fitness_centre', 'sports_centre', 'bowling_alley'): return 'culture', a or u or l
    if u in ('hotel', 'hostel', 'guest_house', 'motel', 'apartment'): return 'hotel', u
    if o in ('government', 'diplomatic'): return 'gov', o
    if o and o not in ('lawyer', 'notary', 'accountant'): return 'office', o
    return None, ''
HUMAN = re.compile(r"(^|[\s.])\w{2,}(ов|ова|ев|ева|ёв|ёва|ович|евич|овна|евна|огли|угли|кизи|ский|ская|ov|ova|ev|eva|yev|yeva|ovich|ovna|o['`‘’ʻ]?g['`‘’ʻ]?li|qizi)\s*($|[\s.,])", re.I)
def title(t, kind, word):
    n = re.sub(r'\s+', ' ', (t.get('name') or t.get('brand') or '').replace('"', '').strip()); w = WORD.get(word) or CAT[kind][1]
    if not n or n.isdigit() or HUMAN.search(n) or re.search(r'\b(ЧП|ИП|YaTT|ЯТТ|[А-ЯA-Z]\.\s?[А-ЯA-Z]\.)', n) or '@' in n or re.search(r'\d{5}', n) or t.get('shop') in ('alcohol', 'tobacco', 'e-cigarette', 'erotic'): return w
    if re.search(r'незакон|снес[её]н|закрыт|скоро откр', n, re.I): return w
    if len(n) > 30: # длинное имя учреждения: короткое слово понятнее обрывка
        if WORD.get(word): return w
        n = re.sub(r'([\s,.«(–—-]+(им|имени|и|по|для|при|на|в|№|г)?\.?)+$', '', n[:30].rsplit(' ', 1)[0])
    return n

class Street:
    def __init__(s, A, ok, D, occ, od, edges):
        s.A, s.ok, s.D, s.occ, s.od = A, ok, D, occ, od; s.x0, s.z0 = A['x0'], A['z0']; s.W, s.H = occ.size; s.seg = collections.defaultdict(list); s.low = Image.new('L', (s.W // 4 + 1, s.H // 4 + 1)); s.ld = ImageDraw.Draw(s.low); s.used = collections.defaultdict(list); s.shops = []; s.edges = edges; s.n = collections.Counter()
    key = staticmethod(lambda x, z: (math.floor(x / DT), math.floor(z / DT)))
    def building(s, p, typ, h, t): # стены дома — в сетку 32 м; заведения, записанные прямо на доме, запоминаем
        ar = sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p))); sg = 1 if ar > 0 else -1; b = (p, typ, h)
        for i in range(len(p)):
            (ax, az), (bx, bz) = p[i - 1], p[i]; L = math.dist(p[i - 1], p[i])
            if L < 1.6: continue
            q = (ax, az, bx, bz, L, (bz - az) / L * sg, -(bx - ax) / L * sg, b, (id(p), i))
            for gi in {math.floor(ax / 32), math.floor((ax + bx) / 64), math.floor(bx / 32)}:
                for gj in {math.floor(az / 32), math.floor((az + bz) / 64), math.floor(bz / 32)}: s.seg[gi, gj].append(q)
        if typ in (0, 12) and h < 7: s.ld.polygon([((x - s.x0) / 4, (z - s.z0) / 4) for x, z in p], fill=1, outline=1)
        if category(t)[0] and typ not in (5, 8, 9, 10, 11): s.shops.append((b, t))
    def near(s, x, z, r):
        seen = set()
        for gi in range(math.floor((x - r) / 32), math.floor((x + r) / 32) + 1):
            for gj in range(math.floor((z - r) / 32), math.floor((z + r) / 32) + 1):
                for q in s.seg.get((gi, gj), ()):
                    if q[8] not in seen: seen.add(q[8]); yield q
    def at(s, x, z): i, j = int(x - s.x0), int(z - s.z0); return s.O[j, i] if 0 <= i < s.W and 0 <= j < s.H else 9
    def slot(s, q, u, w): # свободное место на стене шириной w, ближайшее к u
        L = q[4]; best = None
        if w > L - .3: return None
        for k in range(0, 40):
            for c in ((u + k * .5), (u - k * .5)):
                if c - w / 2 < .15 or c + w / 2 > L - .15: continue
                if all(c + w / 2 + .25 <= a or c - w / 2 - .25 >= b for a, b in s.used[q[8]]): best = c; break
            if best is not None: break
        if best is not None: s.used[q[8]].append((best - w / 2, best + w / 2))
        return best
    def put(s, k, q, u, extra, off=0):
        ax, az, bx, bz, L, nx, nz = q[:7]; x, z = ax + (bx - ax) * u / L + nx * off, az + (bz - az) * u / L + nz * off; t = s.key(x, z)
        if s.ok(t): s.D[t][k].append([round((x - t[0] * DT) * 10), round((z - t[1] * DT) * 10), round(nx * 100), round(nz * 100)] + extra); s.n[k] += 1
    def run(s, els, poi):
        s.O = np.array(s.occ); g = 4; R4 = Image.new('L', s.low.size); R5 = Image.new('L', s.low.size); d4, d5 = ImageDraw.Draw(R4), ImageDraw.Draw(R5)
        for w, P in s.edges:
            if w['c'] <= 5: (d4 if w['c'] <= 4 else d5).line([((x - s.x0) / g, (z - s.z0) / g) for x, z in P], fill=1)
        far = lambda im: np.minimum(ndimage.distance_transform_edt(np.array(im) == 0) * g, 250) if im.getbbox() else np.full(im.size[::-1], 250.); F = np.minimum(far(R4), far(R5) + 9)
        def road(x, z): i, j = int((x - s.x0) / g), int((z - s.z0) / g); return F[j, i] if 0 <= j < F.shape[0] and 0 <= i < F.shape[1] else 250
        fwd = s.fwd
        def wall(x, z, segs, near=1.0): # стена, что ближе к точке и смотрит на улицу; перед ней должно быть пусто
            best = None
            for q in segs:
                ax, az, bx, bz, L, nx, nz = q[:7]
                if L < 2.6: continue
                u = max(0, min(L, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L)); cx, cz = ax + (bx - ax) * u / L, az + (bz - az) * u / L; mx, mz = max(1.3, min(L - 1.3, u)) / L, 0
                px, pz = ax + (bx - ax) * mx, az + (bz - az) * mx
                if s.at(px + nx * 3, pz + nz * 3) == 1: continue
                v = math.hypot(cx - x, cz - z) * near + road(px + nx * 4, pz + nz * 4) * .8
                if best is None or v < best[0]: best = (v, q, u)
            return best
        # --- вывески
        same = collections.defaultdict(list)
        def sign(q, u, t, kind, word, big=False):
            n = title(t, kind, word); h = q[7][2]
            if not n or h < 2.6: return
            c0 = (q[0] + (q[2] - q[0]) * u / q[4], q[1] + (q[3] - q[1]) * u / q[4])
            if any(math.dist(c0, o) < (90 if big else 25) for o in same[n]): return # одно заведение — одна вывеска
            same[n].append(c0)
            w = max(3.2, min(11 if big else 7.5, 1.2 + len(n) * (.5 if big else .36)))
            for w in (w, w * .75, 3.0):
                c = s.slot(q, u, w)
                if c is not None: break
            if c is None: s.n['тесно'] += 1; return
            s.put('sg', q, c, [round(w * 10), CAT[kind][0], round(min(h - .55, 3.25 if h > 3.9 else h - .5) * 10), 1 if kind in ('food', 'cafe', 'med', 'bank', 'beauty', 'wear', 'tech', 'home', 'shop', 'auto') else 0, n])
        for b, t in sorted(s.shops, key=lambda o: -len(o[1].get('name', ''))):
            p = b[0]; kind, word = category(t); cx, cz = sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p); r = max(math.dist((cx, cz), q) for q in p)
            m = wall(cx, cz, [q for q in s.near(cx, cz, r + 2) if q[7][0] is p], .15)
            if m: sign(m[1], m[1][4] / 2, t, kind, word, True)
        doors = []; gates = []; stops = []
        for e in poi:
            t = e.get('tags', {})
            if e['type'] != 'node': continue
            x, z = fwd(e['lat'], e['lon'])
            if not (0 <= x - s.x0 < s.W and 0 <= z - s.z0 < s.H): continue
            if 'entrance' in t and t['entrance'] not in ('emergency', 'service', 'garage', 'exit'): doors.append((x, z, t)); continue
            if t.get('barrier') == 'gate': gates.append((x, z)); continue
            if t.get('highway') == 'bus_stop': stops.append((x, z, t)); continue
            a = t.get('amenity')
            if a in ('bench', 'waste_basket') and s.at(x, z) not in (1, 2): k = s.key(x, z); s.ok(k) and s.D[k]['s'].append([2 if a == 'bench' else 3, round((x - k[0] * DT) * 10), round((z - k[1] * DT) * 10)]); continue
            kind, word = category(t)
            if not kind: continue
            c = list(s.near(x, z, 14)); ins = [q for q in c if s.inside(x, z, q[7][0])]; m = wall(x, z, ins or [q for q in c if s.dist(x, z, q) < 12])
            if m: sign(m[1], m[2], t, kind, word)
            else: s.n['без стены'] += 1
        # --- двери: настоящие входы, а в панельных домах без отметок — подъезды через 16–20 м на стороне двора
        have = set()
        for x, z, t in doors:
            c = [q for q in s.near(x, z, 4) if s.dist(x, z, q) < 1.5]
            if not c: continue
            q = min(c, key=lambda q: s.dist(x, z, q)); u = max(1.0, min(q[4] - 1.0, ((x - q[0]) * (q[2] - q[0]) + (z - q[1]) * (q[3] - q[1])) / q[4])); have.add(id(q[7][0])); s.used[q[8]].append((u - .9, u + .9)); s.put('e', q, u, [1 if t['entrance'] == 'staircase' or q[7][1] == 1 else 2])
        best = {}
        for L in s.seg.values():
            for q in L:
                p, typ, h = q[7]
                if typ != 1 or h < 8 or id(p) in have or q[4] < 12: continue
                r = road((q[0] + q[2]) / 2 + q[5] * 5, (q[1] + q[3]) / 2 + q[6] * 5); v = q[4] - min(r, 0) + (6 if 6 < r < 45 else 0) - (8 if s.at((q[0] + q[2]) / 2 + q[5] * 3, (q[1] + q[3]) / 2 + q[6] * 3) == 1 else 0)
                if id(p) not in best or v > best[id(p)][0]: best[id(p)] = (v, q)
        for v, q in best.values():
            n = max(1, round(q[4] / 18))
            for i in range(n):
                u = q[4] * (i + .5) / n
                if all(u + 1 < a or u - 1 > b for a, b in s.used[q[8]]): s.used[q[8]].append((u - .9, u + .9)); s.put('e', q, u, [1])
        # --- заборы карты и дувалы вдоль улиц махалли
        fences = [e['g'] for e in els if e.get('g')]; s.od_f = Image.new('L', (s.W, s.H)); fd = ImageDraw.Draw(s.od_f)
        for g0 in fences: fd.line([(x - s.x0, z - s.z0) for x, z in g0], fill=1, width=5)
        FN = np.array(s.od_f); LOW = ndimage.binary_dilation(np.array(s.low) > 0, iterations=2); laid = Image.new('L', (s.W, s.H)); ld = ImageDraw.Draw(laid)
        def free(x, z, nx, nz):
            i, j = int(x - s.x0), int(z - s.z0)
            if not (2 <= i < s.W - 2 and 2 <= j < s.H - 2) or s.O[j, i] or FN[j, i] or laid.getpixel((i, j)): return False
            x, z = x + nx * 5, z + nz * 5; i, j = int((x - s.x0) / 4), int((z - s.z0) / 4); return 0 <= j < LOW.shape[0] and 0 <= i < LOW.shape[1] and LOW[j, i] and s.at(x, z) not in (2, 3)
        for w, P in s.edges:
            if w['c'] != 4 or w['br'] or w['tn'] or w['w'] > 9: continue
            for sd in (1, -1):
                run = []; off = w['w'] / 2 + 1.75
                def end():
                    L = sum(math.dist(a, b) for a, b in zip(run, run[1:]))
                    if L >= 5: s.fence(run, 2, L); ld.line([(x - s.x0, z - s.z0) for x, z in run], fill=1, width=3)
                    run.clear()
                for (ax, az), (bx, bz) in zip(P, P[1:]):
                    L = math.dist((ax, az), (bx, bz))
                    if L < .5: continue
                    nx, nz = -(bz - az) / L * sd, (bx - ax) / L * sd; n = max(1, round(L / 1.5))
                    for i in range(n):
                        t = (i + .5) / n; x, z = ax + (bx - ax) * t + nx * off, az + (bz - az) * t + nz * off
                        if free(x, z, nx, nz) and (not run or math.dist(run[-1], (x, z)) < 4): run.append((x, z))
                        else: end()
                end()
        s.occ.paste(5, (0, 0), laid.point(lambda v: 255 if v else 0)); s.occ.paste(6, (0, 0), s.od_f.point(lambda v: 255 if v else 0)) if s.od_f.getbbox() else None
        FN = None; s.od_f = None; laid = ld = fd = None
        # --- ворота с карты: на ближайшем заборе
        FG = collections.defaultdict(list)
        for g0 in fences:
            for a, b in zip(g0, g0[1:]):
                L = math.dist(a, b)
                for i in range(int(L / 16) + 1): m = (a[0] + (b[0] - a[0]) * min(1, i * 16 / max(L, .1)), a[1] + (b[1] - a[1]) * min(1, i * 16 / max(L, .1))); FG[math.floor(m[0] / 16), math.floor(m[1] / 16)].append((a, b, L))
        for x, z in gates:
            c = [f for i in (-1, 0, 1) for j in (-1, 0, 1) for f in FG.get((math.floor(x / 16) + i, math.floor(z / 16) + j), ()) if f[2] > .5]; bs = None
            for a, b, L in c:
                u = max(0, min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / L / L)); d = math.dist((x, z), (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u))
                if d < 2.5 and (bs is None or d < bs[0]): bs = (d, (b[0] - a[0]) / L, (b[1] - a[1]) / L)
            if bs: s.gate(x, z, bs[1], bs[2])
        # --- остановки: навес на тротуаре лицом к дороге
        EG = collections.defaultdict(list)
        for w, P in s.edges:
            if w['c'] > 4 or w['br'] or w['tn']: continue
            for a, b in zip(P, P[1:]):
                L = math.dist(a, b)
                if L < 1: continue
                for i in range(int(L / 32) + 2): t = min(1, i * 32 / L); EG[math.floor((a[0] + (b[0] - a[0]) * t) / 32), math.floor((a[1] + (b[1] - a[1]) * t) / 32)].append((a, b, L, w))
        done = []; cand = []
        for x, z, t in stops:
            bs = None
            for i in (-1, 0, 1):
                for j in (-1, 0, 1):
                    for a, b, L, w in EG.get((math.floor(x / 32) + i, math.floor(z / 32) + j), ()):
                        u = max(0, min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / L / L)); c = (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u); d = math.dist((x, z), c) - w['w'] / 2 + w['c'] * .7
                        if bs is None or d < bs[0]: bs = (d, c, ((b[0] - a[0]) / L, (b[1] - a[1]) / L), w, math.dist((x, z), c))
            if not bs or bs[4] > 26: continue
            _, c, (dx, dz), w, d = bs; on = d < w['w'] / 2 + .3; side = 1 if on else (1 if (x - c[0]) * -dz + (z - c[1]) * dx > 0 else -1); cand.append((on, not t.get('name'), x, z, c, dx * side, dz * side, w, t))
        for on, _, x, z, c, dx, dz, w, t in sorted(cand, key=lambda o: o[:4]):
            nm = t.get('name:uz') or t.get('name') or ''; nm = re.sub(r'\s+', ' ', nm.replace('`', "'")).strip()[:34]
            for sh in (0, 5, -5, 10, -10, 15, -15):
                off = w['w'] / 2 + (2.35 if w['c'] <= 3 else 1.9); px, pz = c[0] + dx * sh - dz * off, c[1] + dz * sh + dx * off
                if any(math.dist((px, pz), q[:2]) < 24 for q in done): 
                    for q in done:
                        if math.dist((px, pz), q[:2]) < 24 and nm and not q[2][4]: q[2][4] = nm
                    break
                if any(s.at(px + dx * f - dz * o, pz + dz * f + dx * o) in (1, 5, 6) for f in (-2.4, 0, 2.4) for o in (-.4, 1.1)) or any(s.at(px + dx * f - dz * 1.3, pz + dz * f + dx * 1.3) == 2 for f in (-2.2, 0, 2.2)): continue
                k = s.key(px, pz)
                if not s.ok(k): break
                r = [1, round((px - k[0] * DT) * 10), round((pz - k[1] * DT) * 10), round(math.atan2(dz, -dx) * 100), nm]; s.D[k]['s'].append(r); done.append((px, pz, r)); s.n['остановки'] += 1
                s.od.polygon([(px + dx * f - dz * o - s.x0, pz + dz * f + dx * o - s.z0) for f, o in ((-3, -1.5), (3, -1.5), (3, 1.5), (-3, 1.5))], fill=5); break
        s.O = F = R4 = R5 = d4 = d5 = None
        print(s.A['title'], 'улица:', dict(s.n))
    def gate(s, x, z, ux, uz, col=None):
        k = s.key(x, z)
        if s.ok(k): s.D[k]['e'].append([round((x - k[0] * DT) * 10), round((z - k[1] * DT) * 10), round(-uz * 100), round(ux * 100), 3]); s.n['ворота'] += 1
    def fence(s, g, kind, L):
        from __main__ import simplify, delta
        g = simplify(g, .35); acc = 9; k0 = s.key(*g[len(g) // 2]); s.n['дувал, м'] += round(L)
        if s.ok(k0): s.D[k0]['f'].append([kind, delta(g, k0[0] * DT, k0[1] * DT)])
        for a, b in zip(g, g[1:]):
            l = math.dist(a, b); u = 17 - acc
            while u < l - 1.8:
                if u > 1.8: s.gate(a[0] + (b[0] - a[0]) * u / l, a[1] + (b[1] - a[1]) * u / l, (b[0] - a[0]) / l, (b[1] - a[1]) / l); acc = -u
                u += 17
            acc = min(17, acc + l) if acc >= 0 else l + acc
    @staticmethod
    def inside(x, z, r):
        c = False; j = len(r) - 1
        for i in range(len(r)):
            (xi, zi), (xj, zj) = r[i], r[j]
            if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi: c = not c
            j = i
        return c
    @staticmethod
    def dist(x, z, q):
        ax, az, bx, bz, L = q[:5]; u = max(0, min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L / L)); return math.hypot(ax + (bx - ax) * u - x, az + (bz - az) * u - z)
