#!/usr/bin/env python3
"""Настоящие кварталы для городов карты страны.

Берёт контуры зданий с высотами, улицы, газоны, воду и деревья из public/formula/*.json
(данные © участники OpenStreetMap, ODbL), для каждого города выбирает самый плотный
круг застройки рядом с парком и пишет облегчённый public/country/osm-districts.json.
Координаты в файлах формулы — метры: x на восток, z на юг от точки origin.
"""
import json, math, os

ROOT = os.path.join(os.path.dirname(__file__), '..')
F = os.path.join(ROOT, 'public', 'formula')
OUT = os.environ.get('OUT') or os.path.join(ROOT, 'public', 'country', 'osm-districts.json')

# город карты → файл трассы. У hz.json нет origin: его рамка совпадает с p_kadiri со сдвигом (найдено по общим зданиям)
SRC = {
    'Ташкент': 'hz', 'Самарканд': 'p_sam', 'Бухара': 'p_buh', 'Фергана': 'p_fer', 'Наманган': 'p_nam',
    'Андижан': 'p_and', 'Карши': 'p_kar', 'Коканд': 'p_kok', 'Шахрисабз': 'p_shah', 'Джизак': 'p_jiz',
    'Навои': 'p_nav', 'Нукус': 'p_nuk', 'Термез': 'p_ter', 'Ургенч': 'p_urg',
}
HZ_FROM_KADIRI = (-488.0, -836.0)  # точка (0,0) hz в рамке p_kadiri
OSM = os.path.join(ROOT, 'tools', 'osm-src')  # центры городов, скачанные tools/fetch-uz-osm.py (лучше, чем районы у парков)
HIST = {'Самарканд', 'Бухара', 'Хива', 'Шахрисабз', 'Коканд'}  # настоящий исторический центр заменяет условный ансамбль


def osm_src():
    out = {}
    for fn in sorted(os.listdir(OSM)) if os.path.isdir(OSM) else []:
        d = json.load(open(os.path.join(OSM, fn)))
        if len(d['buildings']) >= 30:
            out[d['city']] = (fn[:-5], d)
    return out


def radius(pop):
    return round(50 + math.sqrt(pop) * 0.25)


def cen(p):
    xs, zs = p[0::2], p[1::2]
    return sum(xs) / len(xs), sum(zs) / len(zs)


def inside(p, cx, cz, R):
    return all(math.hypot(p[i] - cx, p[i + 1] - cz) < R for i in range(0, len(p), 2))


def in_poly(x, z, p):
    c, n = False, len(p) // 2
    for i in range(n):
        j = (i - 1) % n
        xi, zi, xj, zj = p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            c = not c
    return c


def rel(p, cx, cz):
    out = []
    for i in range(0, len(p), 2):
        out += [round(p[i] - cx, 1), round(p[i + 1] - cz, 1)]
    return out


def clip_line(p, cx, cz, R):
    """Полилиния → куски внутри круга."""
    parts, cur = [], []
    for i in range(0, len(p), 2):
        if math.hypot(p[i] - cx, p[i + 1] - cz) < R:
            cur += [p[i], p[i + 1]]
        else:
            if len(cur) >= 4:
                parts.append(cur)
            cur = []
    if len(cur) >= 4:
        parts.append(cur)
    return parts


def make(c, f, d, origin, title):
    name = c['name']
    r = radius(c['pop'])
    R = max(90, min(230, round(r * 0.55)))
    B = [(b[0], b[1:]) for b in d['buildings'] if len(b) >= 7]
    cs = [cen(p) for _, p in B]
    # самый плотный круг (по площади этажей) в пределах 600 м от парка; у скачанного центра — рядом с выбранной точкой
    best, bc, span = -1, (0.0, 0.0), (75 if f.startswith('osm:') else 600)
    for gx in range(-span, span + 1, 25):
        for gz in range(-span, span + 1, 25):
            if math.hypot(gx, gz) > span:
                continue
            s = 0.0
            for (h, p), (x, z) in zip(B, cs):
                if abs(x - gx) < R and abs(z - gz) < R and math.hypot(x - gx, z - gz) < R - 8:
                    s += 1 + min(h, 30) / 10
            if s > best:
                best, bc = s, (gx, gz)
    cx, cz = bc
    bl = [[round(h, 1)] + rel(p, cx, cz) for h, p in B if inside(p, cx, cz, R - 2)]
    roads = []
    for rd in d['roads']:
        for part in clip_line(rd['p'], cx, cz, R):
            roads.append([round(rd['w'], 1), 1 if rd.get('f') else 0] + rel(part, cx, cz))
    if f.startswith('osm:'):
        R = max(90, min(230, round(r * 0.62))) if name not in HIST else 230  # исторический центр — целиком, город под него подрастёт
        bl = [[round(h, 1)] + rel(p, cx, cz) for h, p in B if inside(p, cx, cz, R - 2)]
        roads = [[round(rd['w'], 1), 1 if rd.get('f') else 0] + rel(part, cx, cz) for rd in d['roads'] for part in clip_line(rd['p'], cx, cz, R)]
    parts = []
    if d.get('parts'):  # части зданий (купола, порталы, минареты): контур целого здания с частями не рисуем
        P = [q for q in d['parts'] if len(q) >= 10 and inside(q[4:], cx, cz, R - 2)]
        pc = [cen(q[4:]) for q in P]
        bl = [b for b in bl if not any(in_poly(x - cx, z - cz, b[1:]) for x, z in pc)]
        parts = [q[:4] + rel(q[4:], cx, cz) for q in P]
    green = [rel(g['p'], cx, cz) for g in d['green'] if inside(g['p'], cx, cz, R)]
    water = [rel(w, cx, cz) for w in d['water'] if inside(w, cx, cz, R)]
    trees = [[round(t[0] - cx, 1), round(t[1] - cz, 1)] for t in d['trees'] if math.hypot(t[0] - cx, t[1] - cz) < R - 3]
    # настоящее направление от точки города на карте к кварталу — чтобы поставить его с той же стороны центра
    lat = origin[0] - cz / 110574.0
    lon = origin[1] + cx / (111320.0 * math.cos(math.radians(origin[0])))
    clat, clon = proj['lat0'] - c['z'] / proj['kz'], proj['lon0'] + c['x'] / proj['kx']
    ex = (lon - clon) * 111320.0 * math.cos(math.radians(clat))
    nz = -(lat - clat) * 110574.0
    return {
        'city': name, 'near': title, 'src': f, 'R': R, 'lat': round(lat, 5), 'lon': round(lon, 5),
        'real': round(math.hypot(ex, nz)), 'dir': round(math.atan2(nz, ex), 3),
        'hist': f.startswith('osm:') and name in HIST, 'b': bl, 'parts': parts, 'roads': roads, 'green': green, 'water': water, 'trees': trees,
    }


def main():
    uz = json.load(open(os.path.join(ROOT, 'public', 'country', 'uz.json')))
    global proj
    proj = uz['proj']
    out = []
    fresh = osm_src()
    for c in uz['cities']:
        name = c['name']
        if name not in SRC and name not in fresh:
            continue
        cands = []
        if name in fresh:
            fd = fresh[name][1]
            cands.append(('osm:' + fresh[name][0], fd, fd['origin'], fd['title']))
        if name in SRC and not (name in fresh and name in HIST):  # исторический центр — всегда скачанный
            f = SRC[name]
            if f == 'hz':
                d = json.load(open(os.path.join(F, 'p_kadiri.json')))
                k = d
                lat0, lon0 = k['origin']
                ox, oz = HZ_FROM_KADIRI
                cands.append((f, d, [lat0 - oz / 110574.0, lon0 + ox / (111320.0 * math.cos(math.radians(lat0)))], 'Хазрати Имам'))
            else:
                d = json.load(open(os.path.join(F, f + '.json')))
                cands.append((f, d, d['origin'], d['title']))
        # из кандидатов берём тот, где в круге больше зданий и частей
        got = [make(c, *q) for q in cands]
        e = max(got, key=lambda e: len(e['b']) + len(e['parts']))
        if len(e['b']) + len(e['parts']) < 8:  # почти пустой круг — не ставим
            print(f'{name:12} пропущен: в круге почти нет зданий')
            continue
        out.append(e)
        print(f"{name:12} {e['src']:9} R={e['R']:3} зданий {len(e['b']):4} улиц {len(e['roads']):3} частей {len(e['parts']):3} "
              f"деревьев {len(e['trees']):3} до центра {e['real']} м  (кандидаты: " + ', '.join(f"{g['src']}={len(g['b']) + len(g['parts'])}" for g in got) + ')')

    about = ('Настоящие кварталы: контуры и высоты зданий, улицы, газоны, вода, деревья. '
             'Данные © участники OpenStreetMap, ODbL (Overpass API и «Формула UZ»).')
    json.dump({'about': about, 'list': out}, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
    print('->', OUT, os.path.getsize(OUT) // 1024, 'КБ')


if __name__ == '__main__':
    main()
