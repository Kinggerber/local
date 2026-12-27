#!/usr/bin/env python3
"""Скачивает настоящую застройку центров городов из OpenStreetMap (Overpass API) и пишет
компактные файлы tools/osm-src/<id>.json в формате «Формулы UZ»: метры, x на восток, z на юг от origin.
Данные © участники OpenStreetMap, ODbL. Запрос на город — один, с паузой между запросами.

  python3 tools/fetch-uz-osm.py            # все города из списка (уже скачанные пропускаются)
  python3 tools/fetch-uz-osm.py sam buh    # только эти
"""
import json, math, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.join(os.path.dirname(__file__), '..')
OUT = os.path.join(ROOT, 'tools', 'osm-src')
MIRRORS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
RADIUS = 330
ROUNDS = int(os.environ.get('ROUNDS', '8'))

# id: (город на карте, место, lat, lon) — точки в центре, где плотная застройка
PLACES = {
    'tash': ('Ташкент', 'сквер Амира Темура', 41.3111, 69.2797),
    'sam': ('Самарканд', 'Регистан', 39.6548, 66.9757),
    'buh': ('Бухара', 'Ляби-хауз', 39.7737, 64.4226),
    'khiva': ('Хива', 'Ичан-Кала', 41.3783, 60.3639),
    'shah': ('Шахрисабз', 'Ак-Сарай', 39.0580, 66.8285),
    'kok': ('Коканд', 'дворец Худояр-хана', 40.5297, 70.9425),
    'and': ('Андижан', 'центр', 40.7829, 72.3442),
    'fer': ('Фергана', 'центр', 40.3864, 71.7864),
    'nam': ('Наманган', 'центр', 40.9983, 71.6726),
    'kar': ('Карши', 'центр', 38.8606, 65.7891),
    'nav': ('Навои', 'центр', 40.1030, 65.3739),
    'ter': ('Термез', 'центр', 37.2242, 67.2783),
    'nuk': ('Нукус', 'центр', 42.4619, 59.6166),
    'urg': ('Ургенч', 'центр', 41.5534, 60.6206),
    'jiz': ('Джизак', 'центр', 40.1158, 67.8422),
    'chir': ('Чирчик', 'центр', 41.4689, 69.5822),
    'ang': ('Ангрен', 'центр', 41.0167, 70.1436),
    'alm': ('Алмалык', 'центр', 40.8447, 69.5983),
    'gul': ('Гулистан', 'центр', 40.4897, 68.7842),
    'den': ('Денау', 'центр', 38.2667, 67.8989),
    'katt': ('Каттакурган', 'центр', 39.8989, 66.2561),
}
ROAD_W = {'trunk': 14, 'primary': 12, 'secondary': 10, 'tertiary': 8, 'residential': 6, 'unclassified': 6, 'living_street': 5, 'service': 4, 'pedestrian': 5, 'footway': 2.5, 'path': 2}
FOOT = {'pedestrian', 'footway', 'path'}
KIND_H = {'house': 4.5, 'detached': 4.5, 'residential': 6, 'apartments': 15, 'commercial': 10, 'retail': 6, 'office': 14, 'hotel': 18, 'school': 10, 'university': 14,
          'hospital': 14, 'mosque': 11, 'madrasa': 10, 'church': 12, 'garage': 3, 'garages': 3, 'shed': 3, 'roof': 4, 'kiosk': 3, 'industrial': 8, 'warehouse': 7, 'public': 10, 'civic': 10, 'government': 14}


def num(v):
    try:
        return float(str(v).split(';')[0].replace(',', '.').replace('m', '').strip())
    except (TypeError, ValueError):
        return None


def height(tags):
    h = num(tags.get('height'))
    if h and 2 < h < 400:
        return round(h, 1)
    lv = num(tags.get('building:levels'))
    if lv and 0 < lv < 120:
        return round(lv * 3.2 + 1, 1)
    return KIND_H.get(tags.get('building'), 6.0)


def rings_of(rel):
    """Склеивает наружные части отношения в замкнутые кольца."""
    segs = [[(p['lat'], p['lon']) for p in m.get('geometry') or []] for m in rel.get('members', []) if m.get('role', 'outer') in ('outer', '') and m.get('type') == 'way']
    segs = [s for s in segs if len(s) >= 2]
    rings = []
    while segs:
        cur = segs.pop(0)
        changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == cur[-1]: cur += s[1:]
                elif s[-1] == cur[-1]: cur += s[::-1][1:]
                elif s[-1] == cur[0]: cur = s[:-1] + cur
                elif s[0] == cur[0]: cur = s[::-1][:-1] + cur
                else: continue
                segs.pop(i); changed = True; break
        if cur[0] == cur[-1] and len(cur) >= 4:
            rings.append([{'lat': a, 'lon': b} for a, b in cur[:-1]])
    return rings


MONUMENT = {'mosque', 'madrasa', 'religious', 'mausoleum', 'minaret', 'shrine', 'castle', 'fort'}
ROOF = {'dome': 1, 'onion': 1, 'round': 1, 'pyramidal': 2, 'gabled': 3, 'hipped': 3}


def part(tags):
    """Часть здания: высота, нижняя отметка, форма крыши (0 плоская, 1 купол, 2 шатёр, 3 скаты), высота крыши."""
    h = height(tags) if ('height' in tags or 'building:levels' in tags) else None
    mh = num(tags.get('min_height')) or ((num(tags.get('building:min_level')) or 0) * 3.2)
    rs = ROOF.get(tags.get('roof:shape'), 0)
    rh = num(tags.get('roof:height')) or 0
    return h, round(mh or 0, 1), rs, round(rh, 1)


def query(lat, lon):
    q = f"""[out:json][timeout:90];(
way["building"](around:{RADIUS},{lat},{lon});relation["building"](around:{RADIUS},{lat},{lon});way["building:part"](around:{RADIUS},{lat},{lon});relation["building:part"](around:{RADIUS},{lat},{lon});
way["highway"~"^({'|'.join(ROAD_W)})$"](around:{RADIUS},{lat},{lon});
way["leisure"="park"](around:{RADIUS},{lat},{lon});way["landuse"~"^(grass|recreation_ground)$"](around:{RADIUS},{lat},{lon});
way["natural"="water"](around:{RADIUS},{lat},{lon});relation["leisure"="park"](around:{RADIUS},{lat},{lon});
node["natural"="tree"](around:{RADIUS},{lat},{lon}););out geom;"""
    body = urllib.parse.urlencode({'data': q}).encode()
    last = None
    for rnd in range(ROUNDS):  # зеркала часто перегружены: несколько кругов с растущей паузой
        for url in MIRRORS:
            try:
                req = urllib.request.Request(url, data=body, headers={'User-Agent': 'Local-map-builder/1.0'})
                with urllib.request.urlopen(req, timeout=150) as r:
                    raw = r.read()
                if raw.lstrip()[:1] != b'{':
                    raise RuntimeError('ответ не JSON (ошибка сервера)')
                return json.loads(raw)
            except Exception as e:
                last = e
                time.sleep(3)
        time.sleep(min(90, 15 * (rnd + 1)))
    raise RuntimeError(f'Overpass недоступен: {last}')


def main():
    os.makedirs(OUT, exist_ok=True)
    ids = sys.argv[1:] or list(PLACES)
    for pid in ids:
        city, title, lat, lon = PLACES[pid]
        path = os.path.join(OUT, pid + '.json')
        if os.path.exists(path) and not sys.argv[1:]:
            continue
        try:
            data = query(lat, lon)
        except RuntimeError as e:
            print(f'{pid:6} {city:12} пропущен: {e}', flush=True)
            continue
        kx = 111320.0 * math.cos(math.radians(lat)); kz = 110574.0
        xy = lambda g: [v for p in g for v in (round((p['lon'] - lon) * kx, 1), round(-(p['lat'] - lat) * kz, 1))]
        out = {'city': city, 'title': title, 'origin': [lat, lon], 'buildings': [], 'parts': [], 'roads': [], 'green': [], 'water': [], 'trees': []}
        for e in data.get('elements', []):
            t = e.get('tags', {})
            if e['type'] == 'node':
                out['trees'].append([round((e['lon'] - lon) * kx, 1), round(-(e['lat'] - lat) * kz, 1)])
                continue
            if e['type'] == 'relation':  # мультиполигон: наружные кольца из частей
                rings = rings_of(e)
                for g in rings:
                    if 'building:part' in t:
                        h, mh, rs, rh = part(t)
                        if h: out['parts'].append([h, mh, rs, rh] + xy(g))
                    elif 'building' in t:
                        out['buildings'].append([height(t)] + xy(g))
                    elif len(g) >= 3:
                        out['green'].append({'k': 'grass', 'p': xy(g)})
                continue
            g = e.get('geometry') or []
            if len(g) < 2:
                continue
            if 'building:part' in t and len(g) >= 4:
                h, mh, rs, rh = part(t)
                if h: out['parts'].append([h, mh, rs, rh] + xy(g[:-1] if g[0] == g[-1] else g))
            elif 'building' in t and len(g) >= 4 and (t.get('historic') or t.get('building') in MONUMENT or t.get('amenity') == 'place_of_worship'):
                out['parts'].append([height(t), 0, ROOF.get(t.get('roof:shape'), 0), num(t.get('roof:height')) or 0] + xy(g[:-1] if g[0] == g[-1] else g))  # памятник — как часть: кирпич без окон
            elif 'building' in t and len(g) >= 4:
                out['buildings'].append([height(t)] + xy(g[:-1] if g[0] == g[-1] else g))
            elif 'highway' in t:
                hw = t['highway']
                out['roads'].append({'w': ROAD_W[hw], 'p': xy(g), 'f': 1 if hw in FOOT else 0})
            elif t.get('natural') == 'water' and len(g) >= 4:
                out['water'].append(xy(g[:-1]))
            elif len(g) >= 4:
                out['green'].append({'k': 'grass', 'p': xy(g[:-1])})
        json.dump(out, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
        print(f"{pid:6} {city:12} {title:22} зданий {len(out['buildings']):4} частей {len(out['parts']):4} улиц {len(out['roads']):3} деревьев {len(out['trees']):3}", flush=True)
        time.sleep(6)


if __name__ == '__main__':
    main()
