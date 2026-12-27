#!/usr/bin/env python3
"""Трассы «Формулы UZ» для карты страны: берёт осевые линии из public/formula/*.json
(данные © участники OpenStreetMap, ODbL) и пишет облегчённый public/country/tracks.json.

Трасса уменьшается так, чтобы поместиться в квадрат 380 м у своего города, и
перекладывается точками через ~6 м. Запуск: python3 tools/build-uz-tracks.py
"""
import json, math, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'public', 'formula')
OUT = os.path.join(ROOT, 'public', 'country', 'tracks.json')
FIT = 380.0
STEP = 6.0

# ключ в «Формуле UZ» → (файл, город на карте страны, название)
PICK = [
    ('tcity', 'p_tcity.json', 'Ташкент', 'Ташкент-Сити'),
    ('avt', 'avt.json', 'Ташкент', 'Автодром «Шёлковый путь»'),
    ('sam', 'p_sam.json', 'Самарканд', 'Парк им. Алишера Навои'),
    ('buh', 'p_buh.json', 'Бухара', 'Парк Саманидов'),
    ('shah', 'p_shah.json', 'Шахрисабз', 'Парк Ак-Сарай'),
    ('and', 'p_and.json', 'Андижан', 'Парк им. Бабура'),
    ('nam', 'p_nam.json', 'Наманган', 'Парк «Афсона»'),
    ('fer', 'p_fer.json', 'Фергана', 'Центральный парк'),
    ('kok', 'p_kok.json', 'Коканд', 'Парк им. Мукими'),
    ('kar', 'p_kar.json', 'Карши', 'Парк им. Алишера Навои'),
    ('ter', 'p_ter.json', 'Термез', 'Парк «Дустлик»'),
    ('nav', 'p_nav.json', 'Навои', 'Парк города Навои'),
    ('jiz', 'p_jiz.json', 'Джизак', 'Урда парк'),
    ('urg', 'p_urg.json', 'Ургенч', 'Парк им. аль-Хорезми'),
    ('nuk', 'p_nuk.json', 'Нукус', 'Парк им. Амира Темура'),
]


def resample(pts, step):
    pts = pts + [pts[0]]
    out, carry = [pts[0]], 0.0
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b)
        s = step - carry
        while s <= L:
            t = s / L
            out.append([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
            s += step
        carry = (carry + L) % step
    if math.dist(out[-1], out[0]) < step * 0.5:
        out.pop()
    return out


def main():
    res = []
    for key, f, city, name in PICK:
        d = json.load(open(os.path.join(SRC, f), encoding='utf-8'))
        t = d['track']
        if math.dist(t[0], t[-1]) < 8:
            t = t[:-1]
        xs, ys = [p[0] for p in t], [p[1] for p in t]
        cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
        ext = max(max(xs) - min(xs), max(ys) - min(ys))
        k = min(1.0, FIT / ext)
        pts = [[(x - cx) * k, (y - cy) * k] for x, y in t]
        real = sum(math.dist(t[i], t[(i + 1) % len(t)]) for i in range(len(t)))
        pts = resample(pts, STEP)
        L = sum(math.dist(pts[i], pts[(i + 1) % len(pts)]) for i in range(len(pts)))
        res.append({'id': key, 'name': name, 'city': city, 'real': round(real), 'len': round(L), 'scale': round(k, 3),
                    'pts': [[round(x, 1), round(y, 1)] for x, y in pts]})
        print(f'{key:6} {city:10} {len(pts):4} точек, {round(L)} м (на деле {round(real)} м, ×{k:.2f})')
    about = 'Осевые линии трасс «Формулы UZ» (public/formula), уменьшены для карты страны. Данные © участники OpenStreetMap, ODbL.'
    json.dump({'about': about, 'tracks': res}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('→', OUT, os.path.getsize(OUT), 'байт')


if __name__ == '__main__':
    main()
