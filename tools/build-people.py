#!/usr/bin/env python3
"""Картинки жителей: python3 tools/build-people.py /путь/microsoft-rocketbox (после build-people.mjs). Тело, лицо и волосы — на одном листе 1280×768."""
import glob, json, os, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'folk')
def one(p):
    W = Image.new('RGBA', (1280, 768), (90, 80, 70, 255))
    for k, x, y, w, h in (('body', 0, 0, 768, 768), ('head', 768, 0, 512, 512), ('opacity', 768, 512, 512, 256)):
        f = sorted(glob.glob(f'{sys.argv[1]}/Assets/Avatars/{p["src"]}/Textures/*_{k}_color*.tga'))
        if not f: print(p['id'], 'нет', k); continue
        im = Image.open(f[0]); im = im.convert('RGBA') if k == 'opacity' else im.convert('RGB').convert('RGBA'); W.paste(im.resize((w, h), Image.LANCZOS), (x, y))
    W.save(f'{OUT}/{p["id"]}.webp', quality=82, alpha_quality=80, method=6); return p['id'], os.path.getsize(f'{OUT}/{p["id"]}.webp') // 1024
if __name__ == '__main__':
    with ProcessPoolExecutor(3) as ex: r = list(ex.map(one, json.load(open(f'{OUT}/folk.json'))['people']))
    print(r, sum(q[1] for q in r), 'КБ')
