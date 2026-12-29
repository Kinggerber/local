#!/usr/bin/env python3
"""Фотоматериалы для «Большой карты»: небо, асфальт, плитка, трава, земля, бетон, кирпич, листва.
Источники — Poly Haven и ambientCG, лицензия CC0 (см. public/photo/NOTICE.md). Нужны: pip install opencv-python-headless pillow
Запуск: python3 tools/build-photo.py [папка для скачанного]"""
import io, os, sys, urllib.request, zipfile
import cv2, numpy as np
from PIL import Image
SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/local-photo'; OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'photo'); os.makedirs(SRC, exist_ok=True); os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)
def get(url, name):
    p = os.path.join(SRC, name)
    if not os.path.exists(p):
        r = urllib.request.Request(url, headers={'User-Agent': 'Local-map-builder/1.0'})
        with urllib.request.urlopen(r, timeout=180) as f: d = f.read()
        open(p, 'wb').write(d)
    return p
def ph(a, m): return cv2.imread(get(f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{a}/{a}_{m}_1k.jpg', f'{a}_{m}.jpg'))[:, :, ::-1].astype(np.float32) / 255
def save(name, a, q=86, **k):
    p = os.path.join(OUT, name + '.webp'); Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(p, quality=q, method=6, **k); print(name, a.shape, os.path.getsize(p) // 1024, 'КБ')
def wrapblur(a, s): # размытие без шва: картинка повторяется
    n = int(s * 3); b = cv2.GaussianBlur(np.pad(a, ((n, n), (n, n)) + ((0, 0),) * (a.ndim - 2), 'wrap'), (0, 0), s); return b[n:-n, n:-n]
def even(a, s=140): return a / np.maximum(1e-3, wrapblur(a, s)) # крупные пятна убраны — повтор не бросается в глаза
# рисунок поверхности: красный — светлота (0,5 = средняя), зелёный и синий — наклон
for name, a, k in [('asphalt', 'asphalt_04', 0.9), ('pavers', 'concrete_pavers_02', 0.9), ('concrete', 'concrete_wall_006', 0.8), ('brick', 'brick_wall_13', 1.0), ('soil', 'park_dirt', 0.8), ('grass', 'leafy_grass', 0.8)]:
    d, n = ph(a, 'diff'), ph(a, 'nor_gl'); l = even(d.mean(2)); l = 0.5 * (1 + (l - 1) * k)
    save(name, np.dstack([l, n[:, :, 0], n[:, :, 1]]), 88)
# цвет травы: сухие листья приглушены, зелень на месте
g = ph('leafy_grass', 'diff'); g = even(g, 200) * g.mean((0, 1)); h = cv2.cvtColor(np.clip(g, 0, 1).astype(np.float32), cv2.COLOR_RGB2HSV); r = (h[:, :, 0] < 48) | (h[:, :, 0] > 200); h[:, :, 0] = np.where(r, 52, h[:, :, 0]); h[:, :, 1] = np.where(r, h[:, :, 1] * 0.8 + 0.12, h[:, :, 1])
save('grassc', cv2.cvtColor(h, cv2.COLOR_HSV2RGB), 84)
# небо: верхняя половина панорамы, корень от яркости / 4; солнце повёрнуто к середине
for name, a in [('day', 'kloofendal_48d_partly_cloudy_puresky'), ('eve', 'qwantani_sunset_puresky')]:
    s = cv2.imread(get(f'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/{a}_4k.hdr', a + '.hdr'), -1)[:, :, ::-1]; H, W = s.shape[:2]
    y, x = np.unravel_index(cv2.GaussianBlur(s.mean(2), (0, 0), 6).argmax(), (H, W)); s = np.roll(s, W // 2 - x, 1)[:H // 2]; m = np.median(s[: H // 3])
    print(name, 'солнце на высоте', round(90 - 180 * y / H, 1), 'средняя яркость', round(float(m), 3)); s = s / m * 0.3
    save('sky-' + name, np.sqrt(np.clip(s, 0, 4) / 4), 93)
    e = s[int(H * 0.485):H // 2]; print('  горизонт', e.mean((0, 1)).round(3), 'верх', s[:H // 8].mean((0, 1)).round(3))
# листва: гроздья из настоящих листьев (чинара, тут, мелкий лист, хвоя) и две коры
def leaves(a):
    p = get(f'https://ambientcg.com/get?file={a}_1K-PNG.zip', a + '.zip'); z = zipfile.ZipFile(p); c, o = (np.asarray(Image.open(io.BytesIO(z.read(f'{a}_1K-PNG_{k}.png'))).convert('RGB')) for k in ('Color', 'Opacity')); o = o[:, :, 0]
    n, L, st, _ = cv2.connectedComponentsWithStats((o > 100).astype(np.uint8)); out = []
    for i in range(1, n):
        x, y, w, h, s = st[i]
        if s > 4000: out.append(Image.fromarray(np.dstack([c, np.where(L == i, o, 0)])[y:y + h, x:x + w].astype(np.uint8)))
    print(a, 'листьев', len(out)); return out
def cluster(L, n, size, S=512, spread=0.40, need=None):
    im = Image.new('RGBA', (S * 2, S * 2), (0, 0, 0, 0))
    for i in range(n):
        t = i / n; r = np.sqrt(rng.random()) * spread * S * 2 * (1 - 0.12 * t); a = rng.random() * 6.283; x, y = S + np.cos(a) * r, S + np.sin(a) * r; l = L[rng.integers(len(L))]; k = size * 2 * (0.7 + 0.5 * rng.random()) / l.height
        q = l.resize((max(4, int(l.width * k * (0.55 + 0.45 * rng.random()))), max(4, int(l.height * k))), Image.LANCZOS).rotate(rng.random() * 360, expand=True, resample=Image.BICUBIC); v = (0.42 + 0.58 * t) * (0.85 + 0.3 * rng.random())
        q = Image.fromarray(np.dstack([np.clip(np.asarray(q)[:, :, :3] * v, 0, 255), np.asarray(q)[:, :, 3]]).astype(np.uint8)); im.alpha_composite(q, (int(np.clip(x - q.width / 2, 0, S * 2 - q.width)), int(np.clip(y - q.height / 2, 0, S * 2 - q.height))))
    return np.asarray(im.resize((S, S), Image.LANCZOS)).astype(np.float32) / 255
def needles(S=512):
    im = np.zeros((S * 2, S * 2, 4), np.uint8)
    for b in range(30):
        a = rng.random() * 6.283; r = rng.random() * S * 0.5; x0, y0 = S + np.cos(a) * r * 0.5, S + np.sin(a) * r * 0.5; a += rng.normal() * 0.5; l = S * (0.4 + 0.3 * rng.random()); v = 0.45 + 0.55 * b / 30
        for t in np.linspace(0, 1, 60):
            x, y = x0 + np.cos(a) * l * t, y0 + np.sin(a) * l * t
            for s in (-1, 1):
                q = a + s * (0.75 + 0.3 * rng.random()); k = 46 * (1 - 0.5 * t); c = (np.array([112, 132, 96]) * v * (0.8 + 0.4 * rng.random())).astype(int); cv2.line(im, (int(x), int(y)), (int(x + np.cos(q) * k), int(y + np.sin(q) * k)), (*map(int, c), 255), 5, cv2.LINE_AA)
        cv2.line(im, (int(x0), int(y0)), (int(x0 + np.cos(a) * l), int(y0 + np.sin(a) * l)), (92, 74, 56, 255), 6)
    return np.asarray(Image.fromarray(im).resize((S, S), Image.LANCZOS)).astype(np.float32) / 255
M, T = leaves('LeafSet010'), leaves('LeafSet009'); cells = [cluster(M, 100, 84), cluster(T, 150, 62), cluster(T, 290, 38), needles()]
def solid(c, grey=True): # цвет под прозрачным — от соседей, края без ореола; у листвы оттенок задаёт порода, фото даёт рисунок
    a = c[:, :, 3:]; m = (c[:, :, :3] * a).sum((0, 1)) / a.sum(); w = cv2.GaussianBlur(c[:, :, :3] * a, (0, 0), 6); d = cv2.GaussianBlur(a[:, :, 0], (0, 0), 6)[..., None]; f = np.where(d > 0.02, w / np.maximum(d, 0.02), m); r = c[:, :, :3] * a + f * (1 - a); 
    if grey: l = r.mean(2, keepdims=True) / m.mean() * 0.62; r = l * (0.8 + 0.2 * (r / r.mean(2, keepdims=True).clip(0.02)) / (m / m.mean()))
    return np.dstack([r, a])
A = np.ones((1024, 2048, 4), np.float32)
for i, c in enumerate(cells): A[(i // 2) * 512:(i // 2) * 512 + 512, (i % 2) * 512:(i % 2) * 512 + 512] = solid(c)
for i, b in enumerate(['bark_platanus', 'chinese_hackberry_bark']):
    d = even(ph(b, 'diff'), 200); d = 0.62 * (0.35 * d + 0.65 * d.mean(2, keepdims=True)); A[:, 1024 + i * 512:1536 + i * 512, :3] = cv2.resize(d, (512, 1024), interpolation=cv2.INTER_AREA)
save('leaves', A, 84, exact=True)
# пучки травы: настоящие стебли, четыре пучка в ряд
B = [b.rotate(180) if False else b for b in leaves('Foliage006')]; G = np.zeros((512, 2048, 4), np.float32)
for c in range(4):
    im = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
    for i in range(46):
        t = i / 46; l = B[rng.integers(len(B))]; h = 1000 * (0.4 + 0.55 * rng.random()) * (1 - 0.35 * t); k = h / l.height; q = l.resize((max(9, int(l.width * k * 0.75)), int(h)), Image.LANCZOS); an = rng.normal() * 17; q = q.rotate(an, expand=True, resample=Image.BICUBIC, center=None); v = (0.5 + 0.5 * t) * (0.85 + 0.3 * rng.random())
        a = np.asarray(q).astype(np.float32); f = np.linspace(1.05, 0.5, a.shape[0])[:, None, None]; a = np.dstack([np.clip(a[:, :, :3] * v * f, 0, 255), a[:, :, 3]]).astype(np.uint8); q = Image.fromarray(a); foot = 512 + rng.normal() * 150; x = int(foot - q.width / 2 - np.sin(np.radians(an)) * h / 2); im.alpha_composite(q, (int(np.clip(x, 0, max(0, 1024 - q.width))), 1024 - q.height)) if q.width < 1024 else None
    G[:, c * 512:c * 512 + 512] = solid(np.asarray(im.resize((512, 512), Image.LANCZOS)).astype(np.float32) / 255, False)
save('tufts', G, 82, exact=True)
