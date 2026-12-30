#!/usr/bin/env python3
"""Трассы «Формулы X» на «Большой карте» → public/big/tracks.json.gz.

Берёт круги из public/formula/*.json и ставит на их настоящее место: у большинства широта и долгота записаны в файле, у старых
ташкентских трасс начало координат найдено по совпадению домов с картой OpenStreetMap (75 и больше из 80 крупнейших домов).
Автодром «Шёлковый путь» — выдуманный проект, настоящего места у него нет, поэтому на карту он не попадает. Запуск: python3 tools/build-big-tracks.py
"""
import gzip, json, math, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RE = 6371000.0; LON0, LAT0, P1, P2 = map(math.radians, (64.6, 41.4, 38.5, 44.0)); _t = lambda p: math.tan(math.pi / 4 + p / 2)
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1)); F = RE * math.cos(P1) * _t(P1) ** N / N; RHO0 = F / _t(LAT0) ** N
def fwd(lat, lon): r = F / _t(math.radians(lat)) ** N; a = N * (math.radians(lon) - LON0); return r * math.sin(a), r * math.cos(a) - RHO0
CENTER, HAZRATI = (41.315, 69.285), (41.3355, 69.2372)
# id на странице Формулы, файл, название, город, начало координат (None — из файла), вид: park | street
T = [
    ('street', 'data', 'Городская трасса', 'Ташкент', CENTER, 'street'), ('hz', 'hz', 'Хазрати Имам', 'Ташкент', HAZRATI, 'street'), ('tcity', 'p_tcity', 'Парк «Ташкент-Сити»', 'Ташкент', None, 'park'),
    ('eco', 'eco', 'Экопарк им. Бабура', 'Ташкент', CENTER, 'park'), ('cen', 'cen', 'Центральный парк', 'Ташкент', CENTER, 'park'), ('ash', 'ash', 'Парк «Ашхабад»', 'Ташкент', CENTER, 'park'),
    ('yangi', 'p_yangi', 'Парк «Янги Узбекистан»', 'Ташкент', None, 'park'), ('navoi', 'p_navoi', 'Национальный парк им. Навои', 'Ташкент', None, 'park'), ('gulyam', 'p_gulyam', 'Парк им. Гафура Гуляма', 'Ташкент', None, 'park'), ('pobeda', 'p_pobeda', 'Парк Победы', 'Ташкент', None, 'park'), ('kadiri', 'p_kadiri', 'Парк им. Кадыри', 'Ташкент', None, 'park'),
    ('reg', 'c_reg', 'Регистан', 'Самарканд', None, 'street'), ('silk', 'c_silk', 'Гребной канал', 'Самарканд', None, 'street'), ('sam', 'p_sam', 'Парк им. Навои', 'Самарканд', None, 'park'), ('bukh', 'c_bukh', 'Арк и Калон', 'Бухара', None, 'street'), ('buh', 'p_buh', 'Парк Саманидов', 'Бухара', None, 'park'), ('khiva', 'c_khiva', 'Ичан-Кала', 'Хива', None, 'street'),
    ('shah', 'p_shah', 'Парк Ак-Сарай', 'Шахрисабз', None, 'park'), ('and', 'p_and', 'Парк им. Бабура', 'Андижан', None, 'park'), ('nam', 'p_nam', 'Парк «Афсона»', 'Наманган', None, 'park'), ('fer', 'p_fer', 'Центральный парк', 'Фергана', None, 'park'), ('kok', 'p_kok', 'Парк им. Мукими', 'Коканд', None, 'park'),
    ('kar', 'p_kar', 'Парк им. Алишера Навои', 'Карши', None, 'park'), ('ter', 'p_ter', 'Парк «Дустлик»', 'Термез', None, 'park'), ('nav', 'p_nav', 'Парк города Навои', 'Навои', None, 'park'), ('jiz', 'p_jiz', 'Урда парк', 'Джизак', None, 'park'), ('urg', 'p_urg', 'Парк им. аль-Хорезми', 'Ургенч', None, 'park'), ('nuk', 'p_nuk', 'Парк им. Амира Темура', 'Нукус', None, 'park'),
]
out = []
for tid, f, title, city, org, kind in T:
    d = json.load(open(f'{ROOT}/public/formula/{f}.json', encoding='utf8')); la, lo = org or d['origin']; kx = 111320 * math.cos(math.radians(la)); s = d.get('start') or 0; hw = d['hw']
    P = d['track']; P = P[:-1] if math.dist(P[0], P[-1]) < 0.5 else P; hw = [hw] * len(P) if isinstance(hw, (int, float)) else [min(h) if isinstance(h, list) else h for h in hw[:len(P)]] # слева и справа бывает по-разному — берём меньшее; s %= len(P)
    P, hw = P[s:] + P[:s], hw[s:] + hw[:s]; W = [fwd(la - y / 111320, lo + x / kx) for x, y in P]; L = sum(math.dist(W[i - 1], W[i]) for i in range(len(W)))
    q = []; px = pz = 0; ox, oz = round(W[0][0]), round(W[0][1])
    for x, z in W: a, b = round((x - ox) * 10), round((z - oz) * 10); q += [a - px, b - pz]; px, pz = a, b
    out.append({'id': tid, 'n': title, 'c': city, 'k': kind, 'x': ox, 'z': oz, 'L': round(L), 'w': [round(h * 10) for h in hw] if max(hw) - min(hw) > 0.05 else round(hw[0] * 10), 'p': q}); print(tid, title, city, round(L), 'м', len(W))
with open(f'{ROOT}/public/big/tracks.json.gz', 'wb') as g: g.write(gzip.compress(json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0))
print(os.path.getsize(f'{ROOT}/public/big/tracks.json.gz') // 1024, 'КБ')
