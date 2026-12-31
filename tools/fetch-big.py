#!/usr/bin/env python3
"""Большая карта 1:1 — скачивание исходных данных (в папку BIG_SRC, в репозиторий она не попадает).

  BIG_SRC=/путь python3 tools/fetch-big.py roads            # главные дороги и вода всей страны
  BIG_SRC=/путь python3 tools/fetch-big.py places           # города, посёлки, кишлаки с названиями
  BIG_SRC=/путь python3 tools/fetch-big.py terrain          # рельеф (Terrain Tiles, z9)
  BIG_SRC=/путь python3 tools/fetch-big.py transit          # метро, автобусы, остановки
  BIG_SRC=/путь python3 tools/fetch-big.py rail             # железные дороги и вокзалы страны
  BIG_SRC=/путь python3 tools/fetch-big.py resort chimgan   # горы: канатные дороги, склоны, точный рельеф
  BIG_SRC=/путь python3 tools/fetch-big.py detail tashkent  # улицы, дома, парки, деревья участка из tools/big-areas.json

Дороги, вода, дома © участники OpenStreetMap, ODbL. Запросы идут по одному, с паузой; скачанное не запрашивается снова.
"""
import json, math, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

SRC = os.environ.get('BIG_SRC') or sys.exit('задайте BIG_SRC — папку для исходных данных')
HERE = os.path.dirname(os.path.abspath(__file__))
UA = {'User-Agent': 'Local-map-builder/1.0'}
MIRRORS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
BOX = (37.1, 55.9, 45.7, 73.3)  # юг, запад, север, восток

def overpass(q, path, tries=9):
    if os.path.exists(path): return True
    for k in range(tries):
        url = MIRRORS[k % len(MIRRORS)]
        try:
            t = time.time()
            r = urllib.request.urlopen(urllib.request.Request(url, urllib.parse.urlencode({'data': q}).encode(), UA), timeout=280).read()
            d = json.loads(r)
            if 'runtime error' in d.get('remark', ''): raise RuntimeError(d['remark'][:120])
            with open(path + '.part', 'wb') as f: f.write(r)
            os.replace(path + '.part', path)
            print(os.path.basename(path), len(d['elements']), 'объектов', len(r) // 1024, 'КБ', round(time.time() - t), 'с', flush=True)
            time.sleep(1.5); return True
        except Exception as e:
            print('  повтор', os.path.basename(path), url.split('/')[2], str(e)[:120], flush=True); time.sleep(3 + 3 * k)
    if tries < 9: return False
    raise SystemExit('не скачалось: ' + path)

def cells(n, m):
    s, w, nn, e = BOX
    for i in range(n):
        for j in range(m):
            yield i, j, (s + (nn - s) * i / n, w + (e - w) * j / m, s + (nn - s) * (i + 1) / n, w + (e - w) * (j + 1) / m)

def roads():
    for i, j, b in cells(4, 6):
        bb = ','.join(f'{v:.4f}' for v in b)
        overpass(f'[out:json][timeout:250][bbox:{bb}];(way[highway~"^(motorway|trunk|primary|secondary)(_link)?$"];);out body geom qt;', f'{SRC}/roads-{i}-{j}.json')
        overpass(f'[out:json][timeout:250][bbox:{bb}];(way[waterway~"^(river|canal)$"][name];way[natural=water](if:length()>3000);relation[natural=water](if:length()>5000););out body geom qt;', f'{SRC}/water-{i}-{j}.json')

def places():
    bb = ','.join(map(str, BOX))
    overpass(f'[out:json][timeout:250];area["ISO3166-1"="UZ"][admin_level=2]->.a;node[place~"^(city|town|village)$"](area.a);out body qt;', f'{SRC}/places.json')

def terrain():
    z, n = 9, 512
    tx = lambda lon: int((lon + 180) / 360 * n)
    ty = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    os.makedirs(f'{SRC}/terrain', exist_ok=True)
    todo = [(x, y) for x in range(tx(BOX[1]) - 1, tx(BOX[3]) + 2) for y in range(ty(BOX[2]) - 1, ty(BOX[0]) + 2) if not os.path.exists(f'{SRC}/terrain/{x}_{y}.png')]
    def one(t):
        for k in range(5):
            try:
                r = urllib.request.urlopen(urllib.request.Request(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{t[0]}/{t[1]}.png', headers=UA), timeout=60).read()
                open(f'{SRC}/terrain/{t[0]}_{t[1]}.png', 'wb').write(r); return 1
            except Exception as e: time.sleep(1 + k)
        raise SystemExit(f'рельеф не скачался: {t}')
    with ThreadPoolExecutor(6) as p: print('рельеф, новых тайлов:', sum(p.map(one, todo)))

def detail(name):
    a = json.load(open(f'{HERE}/big-areas.json', encoding='utf8'))[name]
    s, w, n, e = a['box']; k = a.get('split', 3); name = a.get('src', name)
    def cell(tag, s, w, n, e, tries): # не отдали целиком — четырьмя частями
        bb = ','.join(f'{v:.5f}' for v in (s, w, n, e))
        if overpass(f'[out:json][timeout:250][bbox:{bb}];(way[highway];way[building];relation[building];way["building:part"];way[natural~"^(water|wood)$"];relation[natural=water];way[waterway~"^(river|canal|stream)$"];'
                    f'way[leisure~"^(park|garden|pitch|playground|stadium)$"];relation[leisure=park];way[landuse~"^(grass|forest|cemetery)$"];way[railway~"^(rail|tram)$"];way[natural=tree_row];node[natural=tree];node[highway~"^(traffic_signals|crossing|bus_stop)$"];'
                    f'way[barrier~"^(wall|fence)$"];node[amenity=fountain];);out body geom qt;', f'{SRC}/d-{name}-{tag}.json', tries): return
        cs, cw = (s + n) / 2, (w + e) / 2
        for q, b in (('a', (s, w, cs, cw)), ('b', (s, cw, cs, e)), ('c', (cs, w, n, cw)), ('d', (cs, cw, n, e))): cell(tag + q, *b, 5 if len(tag) < 6 else 9)
    for i in range(k):
        for j in range(k): cell(f'{i}-{j}', s + (n - s) * i / k, w + (e - w) * j / k, s + (n - s) * (i + 1) / k, w + (e - w) * (j + 1) / k, 5)

def poi(name): # заведения, остановки, входы и ворота — точками: по ним вывески, навесы и двери
    a = json.load(open(f'{HERE}/big-areas.json', encoding='utf8'))[name]; bb = ','.join(f'{v:.5f}' for v in a['box']); name = a.get('src', name)
    overpass(f'[out:json][timeout:250][bbox:{bb}];(node[shop];node[amenity];node[office];node[tourism];node[craft];node[leisure][name];node[entrance];node["addr:housenumber"];node[barrier~"^(gate|lift_gate|bollard)$"];node[highway~"^(bus_stop|street_lamp)$"];node[advertising];node[man_made];node[historic];way[barrier=hedge];);out body geom qt;', f'{SRC}/poi-{name}.json')

def transit(name): # метро, трамвай, автобусы: маршруты с остановками, станции и входы
    a = json.load(open(f'{HERE}/big-areas.json', encoding='utf8'))[name]; bb = ','.join(f'{v:.5f}' for v in a['box']); name = a.get('src', name)
    overpass(f'[out:json][timeout:250][bbox:{bb}];(relation[route~"^(subway|light_rail|tram|bus|trolleybus|share_taxi|minibus)$"];);out body geom qt;', f'{SRC}/routes-{name}.json')
    R = json.load(open(f'{SRC}/routes-{name}.json', encoding='utf8'))['elements']; ids = {k: sorted({m['ref'] for r in R for m in r['members'] if m['type'] == k and m['role'].startswith(('stop', 'platform'))}) for k in ('node', 'way')}
    for k, L in ids.items(): # по номерам — запрос лёгкий, серверу не тяжело
        for i in range(0, len(L), 900): overpass(f'[out:json][timeout:60];{k}(id:{",".join(map(str, L[i:i + 900]))});out tags center qt;', f'{SRC}/rstops-{name}-{k}-{i}.json')
    overpass(f'[out:json][timeout:120][bbox:{bb}];(node[railway=subway_entrance];node[railway=station];way[railway=subway];);out body geom qt;', f'{SRC}/rail-{name}.json')

def rail(): # пути страны (главные ходы) и станции с названиями
    for i, j, b in cells(2, 3):
        bb = ','.join(f'{v:.4f}' for v in b)
        overpass(f'[out:json][timeout:250][bbox:{bb}];(way[railway=rail][!service];);out body geom qt;', f'{SRC}/track-{i}-{j}.json')
    bb = ','.join(map(str, BOX))
    overpass(f'[out:json][timeout:250][bbox:{bb}];(node[railway~"^(station|halt)$"];way[railway=station];way[building=train_station];);out tags center qt;', f'{SRC}/stations.json')

def resort(name): # канатки, склоны, вершины, гостиницы и рельеф z13 (≈15 м)
    s, w, n, e = json.load(open(f'{HERE}/big-areas.json', encoding='utf8'))[name]['box']; bb = f'{s},{w},{n},{e}'
    overpass(f'[out:json][timeout:120][bbox:{bb}];(way[aerialway];node[aerialway];way["piste:type"];relation["piste:type"];node[natural~"^(peak|saddle|spring|cave_entrance)$"];node[tourism];way[tourism];relation[tourism];way[natural~"^(bare_rock|scree|cliff|beach|scrub|grassland)$"];way[amenity=parking];node[waterway=waterfall];way[waterway=dam];);out body geom qt;', f'{SRC}/resort-{name}.json')
    z, k = 13, 8192; tx = lambda lon: int((lon + 180) / 360 * k); ty = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * k); os.makedirs(f'{SRC}/terrain13', exist_ok=True)
    todo = [(x, y) for x in range(tx(w) - 1, tx(e) + 2) for y in range(ty(n) - 1, ty(s) + 2) if not os.path.exists(f'{SRC}/terrain13/{x}_{y}.png')]
    def one(t):
        for q in range(5):
            try:
                r = urllib.request.urlopen(urllib.request.Request(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{t[0]}/{t[1]}.png', headers=UA), timeout=60).read(); open(f'{SRC}/terrain13/{t[0]}_{t[1]}.png', 'wb').write(r); return 1
            except Exception: time.sleep(1 + q)
        raise SystemExit(f'рельеф не скачался: {t}')
    with ThreadPoolExecutor(6) as p: print(name, 'рельеф z13, новых тайлов:', sum(p.map(one, todo)), flush=True)

os.makedirs(SRC, exist_ok=True)
cmd = sys.argv[1] if len(sys.argv) > 1 else ''
if cmd == 'roads': roads()
elif cmd == 'places': places()
elif cmd == 'terrain': terrain()
elif cmd == 'poi': [poi(n) for n in sys.argv[2:] or json.load(open(f'{HERE}/big-areas.json', encoding='utf8'))]
elif cmd == 'transit': [transit(n) for n in sys.argv[2:] or json.load(open(f'{HERE}/big-areas.json', encoding='utf8'))]
elif cmd == 'rail': rail()
elif cmd == 'air': overpass('[out:json][timeout:250];(way["aeroway"~"^(runway|taxiway|apron|terminal|helipad|hangar|aerodrome)$"](37.1,55.9,45.7,73.3);relation["aeroway"~"^(apron|terminal|aerodrome)$"](37.1,55.9,45.7,73.3);node["aeroway"="helipad"](37.1,55.9,45.7,73.3););out tags geom;', f'{SRC}/airports.json')
elif cmd == 'resort': [resort(n) for n in sys.argv[2:]]
elif cmd == 'detail': [detail(n) for n in sys.argv[2:]]
else: sys.exit(__doc__)
