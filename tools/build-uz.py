#!/usr/bin/env python3
"""Карта Узбекистана для режима «Страна»: public/country/uz.json и public/country/uz-height.png.

Источники (скачиваются заранее, вручную):
  --ne   папка с GeoJSON Natural Earth 10m (общественное достояние): ne_10m_admin_0_countries,
         ne_10m_admin_1_states_provinces, ne_10m_rivers_lake_centerlines, ne_10m_lakes,
         ne_10m_populated_places_simple, ne_10m_roads
         https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
  --dem  папка с тайлами высот Terrarium, зум 7, имена 7_<x>_<y>.png (x 83–90, y 45–51)
         https://s3.amazonaws.com/elevation-tiles-prod/terrarium/7/<x>/<y>.png (Mapzen / AWS Terrain Tiles)

Масштаб: по горизонтали 1:100 (1 км → 10 м игрового мира), высоты — отдельно, в клиенте (1:25).
Высоты пишутся в PNG: R*256+G — метры над морем (0–65535), B — признаки клетки (см. MASK).
"""
import argparse, json, math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

LON0, LAT0 = 64.6, 41.4
KX = 111320 * math.cos(math.radians(LAT0)) / 100  # метров игрового мира на градус долготы
KZ = 110570 / 100
BBOX = (55.8, 37.0, 73.4, 45.8)
CELL = 10  # метров мира между соседними высотами
X0 = (BBOX[0] - LON0) * KX
Z0 = -(BBOX[3] - LAT0) * KZ
W = int(math.ceil(((BBOX[2] - LON0) * KX - X0) / CELL)) + 1
H = int(math.ceil((-(BBOX[1] - LAT0) * KZ - Z0) / CELL)) + 1
MASK = {'uz': 1, 'green': 2, 'lake': 4, 'sand': 8, 'stone': 16}

def xz(lon, lat):
    return (lon - LON0) * KX, -(lat - LAT0) * KZ

def px(lon, lat):  # пиксель карты высот
    x, z = xz(lon, lat)
    return ((x - X0) / CELL, (z - Z0) / CELL)

def dp(pts, tol):  # упрощение линии (Дуглас — Пекер)
    if len(pts) < 3: return pts
    a, b = np.array(pts[0]), np.array(pts[-1]); ab = b - a; L = np.hypot(*ab)
    best, idx = -1, 0
    for i in range(1, len(pts) - 1):
        p = np.array(pts[i])
        d = abs(ab[0] * (a[1] - p[1]) - ab[1] * (a[0] - p[0])) / L if L else np.hypot(*(p - a))
        if d > best: best, idx = d, i
    if best <= tol: return [pts[0], pts[-1]]
    return dp(pts[: idx + 1], tol)[:-1] + dp(pts[idx:], tol)

def wline(coords, tol):  # в координаты мира, упростить, округлить до метра
    pts = [xz(c[0], c[1]) for c in coords]
    return [[round(x), round(z)] for x, z in dp(pts, tol)]

def lines(g):
    if not g: return []
    t = g['type']
    if t == 'LineString': return [g['coordinates']]
    if t == 'MultiLineString': return g['coordinates']
    if t == 'Polygon': return g['coordinates'][:1]
    if t == 'MultiPolygon': return [p[0] for p in g['coordinates']]
    return []

def inb(c, m=0.0):
    return BBOX[0] - m <= c[0] <= BBOX[2] + m and BBOX[1] - m <= c[1] <= BBOX[3] + m

def load(ne, name):
    return json.load(open(os.path.join(ne, name + '.geojson'), encoding='utf-8'))['features']

CITY_RU = {
    'Tashkent': 'Ташкент', 'Fargona': 'Фергана', 'Namangan': 'Наманган', 'Samarkand': 'Самарканд', 'Andijan': 'Андижан',
    'Shahrisabz': 'Шахрисабз', 'Qarshi': 'Карши', 'Qoqon': 'Коканд', 'Bukhara': 'Бухара', 'Kattaqorgon': 'Каттакурган',
    'Jizzax': 'Джизак', 'Nukus': 'Нукус', 'Denow': 'Денау', 'Navoi': 'Навои', 'Angren': 'Ангрен', 'Iskandar': 'Искандар',
    'Termiz': 'Термез', 'Chirchiq': 'Чирчик', 'Urgentch': 'Ургенч', 'Khiwa': 'Хива', 'Olmaliq': 'Алмалык', 'Kogon': 'Каган',
    'Urgut': 'Ургут', 'Guliston': 'Гулистан', 'Zarafshon': 'Зарафшан', 'Khujayli': 'Ходжейли', 'Qunghirot': 'Кунград',
    'Chimboy': 'Чимбай', 'Muynoq': 'Муйнак',
}
# исторические города: в центре — ансамбль с куполами и минаретами
OLD = {'Самарканд', 'Бухара', 'Хива', 'Шахрисабз', 'Коканд', 'Ташкент', 'Термез'}
RIVER_RU = {'Amu  Darya': 'Амударья', 'Syr  Darya': 'Сырдарья', 'Zarafshon': 'Зарафшан', 'Naryn': 'Нарын', 'Panj': 'Пяндж'}

def dem_grid(dem):
    z = 7; n = 2 ** z; TX, TY = range(83, 91), range(45, 52)
    mos = np.zeros((len(TY) * 256, len(TX) * 256))
    for j, y in enumerate(TY):
        for i, x in enumerate(TX):
            p = os.path.join(dem, f'7_{x}_{y}.png')
            if os.path.exists(p):
                t = np.asarray(Image.open(p).convert('RGB'), dtype=np.float64)
                mos[j * 256:(j + 1) * 256, i * 256:(i + 1) * 256] = t[:, :, 0] * 256 + t[:, :, 1] + t[:, :, 2] / 256 - 32768
    xs = X0 + np.arange(W) * CELL; zs = Z0 + np.arange(H) * CELL
    lon = LON0 + xs / KX; lat = LAT0 - zs / KZ
    gx = (lon + 180) / 360 * n * 256 - TX[0] * 256 - 0.5
    r = np.radians(lat); gy = (1 - np.log(np.tan(r) + 1 / np.cos(r)) / math.pi) / 2 * n * 256 - TY[0] * 256 - 0.5
    GX, GY = np.meshgrid(gx, gy)
    x0 = np.clip(np.floor(GX).astype(int), 0, mos.shape[1] - 2); y0 = np.clip(np.floor(GY).astype(int), 0, mos.shape[0] - 2)
    tx = np.clip(GX - x0, 0, 1); ty = np.clip(GY - y0, 0, 1)
    return (mos[y0, x0] * (1 - tx) + mos[y0, x0 + 1] * tx) * (1 - ty) + (mos[y0 + 1, x0] * (1 - tx) + mos[y0 + 1, x0 + 1] * tx) * ty

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--ne', required=True); ap.add_argument('--dem', required=True)
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'public', 'country'))
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)

    uz = [f for f in load(a.ne, 'ne_10m_admin_0_countries') if f['properties']['ADM0_A3'] == 'UZB'][0]
    rings = lines(uz['geometry'])
    border = [wline(r, 4) for r in rings]

    regions = []
    for f in load(a.ne, 'ne_10m_admin_1_states_provinces'):
        p = f['properties']
        if p['adm0_a3'] != 'UZB': continue
        regions.append({'name': p.get('name_ru') or p['name'], 'rings': [wline(r, 15) for r in lines(f['geometry'])]})

    rivers = []
    for f in load(a.ne, 'ne_10m_rivers_lake_centerlines'):
        name = f['properties'].get('name')
        if name not in RIVER_RU: continue
        for l in lines(f['geometry']):
            l = [c for c in l if inb(c, 0.3)]
            if len(l) > 1: rivers.append({'name': RIVER_RU[name], 'pts': wline(l, 3)})

    lakes = []
    for f in load(a.ne, 'ne_10m_lakes'):
        for r in lines(f['geometry']):
            if any(inb(c) for c in r):
                lakes.append({'name': f['properties'].get('name_ru') or f['properties'].get('name'), 'ring': wline(r, 4)})

    roads = []
    for f in load(a.ne, 'ne_10m_roads'):
        p = f['properties']
        for l in lines(f['geometry']):
            if not any(inb(c) for c in l): continue
            kind = 'highway' if p.get('type') == 'Major Highway' or p.get('expressway') == 1 else 'road'
            pts = wline(l, 3)
            if len(pts) > 1: roads.append({'kind': kind, 'pts': pts})

    cities = []
    for f in load(a.ne, 'ne_10m_populated_places_simple'):
        p = f['properties']
        if p.get('adm0name') != 'Uzbekistan': continue
        name = CITY_RU.get(p['name'], p['name']); x, z = xz(*f['geometry']['coordinates'][:2])
        cities.append({'name': name, 'pop': int(p['pop_max']), 'x': round(x), 'z': round(z), 'capital': p['name'] == 'Tashkent', 'old': name in OLD})
    cities.sort(key=lambda c: -c['pop'])

    # высоты
    hm = dem_grid(a.dem)
    hm = np.clip(hm, 0, 65535)
    # признаки клеток
    def poly_mask(rs, fill=1):
        im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im)
        for r in rs: d.polygon([px(c[0], c[1]) for c in r], fill=fill)
        return np.asarray(im) > 0
    inside = poly_mask(rings)
    lake = np.zeros((H, W), bool)
    for f in load(a.ne, 'ne_10m_lakes'):
        for r in lines(f['geometry']):
            if any(inb(c) for c in r): lake |= poly_mask([r])
    # оазисы: вдоль рек полосой, Ферганская долина, Ташкентский оазис, долины юга
    gim = Image.new('L', (W, H), 0); d = ImageDraw.Draw(gim)
    widths = {'Амударья': 26, 'Сырдарья': 18, 'Зарафшан': 22, 'Нарын': 14, 'Пяндж': 8}
    for f in load(a.ne, 'ne_10m_rivers_lake_centerlines'):
        name = RIVER_RU.get(f['properties'].get('name'))
        if not name: continue
        for l in lines(f['geometry']):
            d.line([px(c[0], c[1]) for c in l], fill=255, width=widths[name])
    for lon, lat, rk in [(69.27, 41.30, 55), (66.95, 39.65, 30), (65.80, 38.87, 32), (67.89, 38.28, 34), (67.27, 37.30, 20), (68.79, 40.50, 40), (67.83, 40.10, 18), (60.6, 41.5, 45), (59.7, 42.5, 40)]:
        cx, cy = px(lon, lat); d.ellipse([cx - rk, cy - rk, cx + rk, cy + rk], fill=255)
    gim = gim.filter(ImageFilter.GaussianBlur(7))
    # плавный шум (одинаковый при каждой сборке): края оазисов и пустынь — неровные, как в природе
    def noise(cells, seed):
        rs = np.random.RandomState(seed); s = rs.rand(H // cells + 2, W // cells + 2) * 255
        return np.asarray(Image.fromarray(s.astype(np.uint8)).resize((W, H), Image.BICUBIC), dtype=np.float64) / 255 - 0.5
    n1 = noise(12, 7) + noise(40, 11) * 1.4
    green = (np.asarray(gim) + n1 * 70 > 100) & (np.asarray(gim) > 30) & (hm < 1100)
    yy, xx = np.mgrid[0:H, 0:W]
    lon = LON0 + (X0 + xx * CELL) / KX; lat = LAT0 - (Z0 + yy * CELL) / KZ
    lon_n = lon + n1 * 1.2
    green |= (lon > 70.4) & (lon < 73.3) & (lat > 40.15) & (lat < 41.25) & (hm < 1000)  # Ферганская долина
    # орошаемые степи: Голодная (Мирзачуль), Каршинская, Бухарский оазис — хлопок и пшеница
    for lo0, lo1, la0, la1, hmax in [(67.9, 69.1, 40.05, 40.9, 520), (65.2, 66.4, 38.55, 39.25, 600), (63.9, 64.95, 39.55, 40.15, 400)]:
        green |= (lon + n1 * 0.3 > lo0) & (lon + n1 * 0.3 < lo1) & (lat + n1 * 0.4 > la0) & (lat + n1 * 0.4 < la1) & (hm < hmax) & inside
    sand = ~green & (hm < 420 + n1 * 160) & (lon_n > 58.6) & (lon_n < 67.2) & ~lake
    stone = ~green & (lon_n <= 58.6) & (hm < 400) & ~lake  # плато Устюрт
    m = inside * MASK['uz'] + green * MASK['green'] + lake * MASK['lake'] + sand * MASK['sand'] + stone * MASK['stone']
    h16 = hm.round().astype(np.uint32)
    rgb = np.dstack([(h16 >> 8) & 255, h16 & 255, m]).astype(np.uint8)
    Image.fromarray(rgb, 'RGB').save(os.path.join(a.out, 'uz-height.png'), optimize=True)

    meta = {
        'about': 'Узбекистан: Natural Earth (общественное достояние), рельеф — Terrain Tiles (Mapzen / AWS: SRTM, GMTED и др.). Масштаб 1:100.',
        'proj': {'lon0': LON0, 'lat0': LAT0, 'kx': round(KX, 4), 'kz': round(KZ, 4)},
        'grid': {'x0': round(X0, 2), 'z0': round(Z0, 2), 'cell': CELL, 'w': W, 'h': H, 'mask': MASK},
        'border': border, 'regions': regions, 'rivers': rivers, 'lakes': lakes, 'roads': roads, 'cities': cities,
    }
    json.dump(meta, open(os.path.join(a.out, 'uz.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('grid', W, H, 'cities', len(cities), 'roads', len(roads), 'rivers', len(rivers), 'lakes', len(lakes), 'regions', len(regions), 'max h', hm.max())

if __name__ == '__main__':
    main()
