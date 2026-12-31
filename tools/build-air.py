#!/usr/bin/env python3
"""Вертолёты и самолёты: открытые модели (CC BY 4.0, авторы — public/air/NOTICE.md), настоящие размеры, чужие ливреи и эмблемы сняты, окраска своя.
Вход: папка с 76cf31c2.glb … Выход: public/air/<id>.bin, <id>-c.webp (цвет), <id>-m.webp (R — где краска, G — шероховатость, B — металл), air.json.
Запуск: python3 tools/build-air.py ПАПКА_С_GLB public/air [id…]"""
import json, struct, sys, io, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
import fast_simplification
SRC, OUT = sys.argv[1], sys.argv[2]; ONLY = sys.argv[3:]; os.makedirs(OUT, exist_ok=True)
CT = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}; CN = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
class Glb:
    def __init__(s, f):
        b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; s.j = json.loads(b[20:20 + n]); s.b = b[28 + n:]
    def acc(s, i):
        a = s.j['accessors'][i]; v = s.j['bufferViews'][a['bufferView']]; d = np.dtype('<' + CT[a['componentType']]); c = CN[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride') or d.itemsize * c
        r = np.ndarray((a['count'], c), d, s.b, o, (st, d.itemsize)).copy(); return r
    def image(s, tex): v = s.j['bufferViews'][s.j['images'][s.j['textures'][tex]['source']]['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(s.b[o:o + v['byteLength']]))
    def meshes(s):
        out = []
        def mat(q):
            if 'matrix' in q: return np.array(q['matrix'], float).reshape(4, 4).T
            M = np.eye(4); x, y, z, w = q.get('rotation', [0, 0, 0, 1]); R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]); M[:3, :3] = R * np.array(q.get('scale', [1, 1, 1])); M[:3, 3] = q.get('translation', [0, 0, 0]); return M
        def go(i, W):
            q = s.j['nodes'][i]; W = W @ mat(q)
            if 'mesh' in q:
                for p in s.j['meshes'][q['mesh']]['primitives']:
                    if p.get('mode', 4) != 4: continue
                    P = s.acc(p['attributes']['POSITION']).astype(float); I = s.acc(p['indices']).reshape(-1, 3).astype(int); P = P @ W[:3, :3].T + W[:3, 3]
                    if np.linalg.det(W[:3, :3]) < 0: I = I[:, ::-1]
                    if 'NORMAL' in p['attributes']: N = s.acc(p['attributes']['NORMAL']).astype(float) @ np.linalg.inv(W[:3, :3]); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
                    else: N = None
                    uv = s.acc(p['attributes']['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in p['attributes'] else np.zeros((len(P), 2)); out.append(dict(node=q.get('name', ''), mat=p.get('material', 0), P=P, N=N, uv=uv, I=I))
            for c in q.get('children', []): go(c, W)
        for r in s.j['scenes'][0]['nodes']: go(r, np.eye(4))
        return out
def smooth(P, I, ang=40): # нормали со сглаживанием: рёбра острее ang остаются острыми
    u, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True); W = inv.reshape(-1)[I]; F = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); U = F / (np.linalg.norm(F, axis=1, keepdims=True) + 1e-12); at = [[] for _ in range(len(u))]
    for t, q in enumerate(W):
        for v in q: at[v].append(t)
    C = np.cos(np.radians(ang)); N = np.zeros((len(I), 3, 3))
    for t, q in enumerate(W):
        for k, v in enumerate(q): s = np.array(at[v]); ok = U[s] @ U[t] > C; n = F[s][ok].sum(0); N[t, k] = n / (np.linalg.norm(n) + 1e-12)
    return N
def comps(P, I): # связные куски
    u, inv = np.unique(np.round(P, 4), axis=0, return_inverse=True); W = inv.reshape(-1)[I]
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    e = np.concatenate([W[:, [0, 1]], W[:, [1, 2]]]); return connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(u), len(u))), False)[1][W[:, 0]]
def fill(a, hole): # закрасить дыру соседним цветом
    a = a.copy(); w = (~hole).astype(float)
    for s in (2, 5, 12, 30, 80):
        if not hole.any(): break
        W = nd.gaussian_filter(w, s); v = np.dstack([nd.gaussian_filter(a[..., k] * w, s) for k in range(3)]) / (W[..., None] + 1e-9); ok = hole & (W > .02); a[ok] = v[ok]; w[ok] = 1; hole = hole & ~ok
    return a
FONT = next((f for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf') if os.path.exists(f)), None)
NAVY = (18, 44, 92)
def rects(shape, R): # прямоугольники в долях → маска
    H, W = shape[:2]; m = np.zeros((H, W), bool)
    for a, b, c, d in R: m[int(b * H):int(d * H) + 1, int(a * W):int(c * W) + 1] = 1
    return m
def neutral(a, paint, K): # краску — в белый с тенями и швами; цвет даёт шейдер
    ref = a.max(2); sm = nd.gaussian_filter(ref * paint, K.get('blur', 9)) / (nd.gaussian_filter(paint.astype(float), K.get('blur', 9)) + 1e-6); g = np.clip(ref / np.maximum(sm, .08), .25, 1.05) * .93; o = a.copy(); M = nd.gaussian_filter(paint.astype(float), .6) * paint; o = o * (1 - M[..., None]) + (g * np.clip(.55 + .45 * sm / max(.3, np.percentile(ref[paint], 80)) if K.get('keep_shade') else g, 0, 1))[..., None] * M[..., None]; return o, M
hsv = lambda a: ((a.max(2) - a.min(2)) / (a.max(2) + 1e-6), a.max(2))
def star(d, x, y, r, col, w=0): # восьмиконечная звезда — узор местных мастеров
    for t in (0, np.pi / 4): d.polygon([(x + r * np.cos(t + k * np.pi / 2 + np.pi / 4), y + r * np.sin(t + k * np.pi / 2 + np.pi / 4)) for k in range(4)], fill=col)
def marks(img, mk, K): # своя надпись и звезда на чистом месте: рисунок в текстуре перевёрнут
    W, H = img.size
    for q in K:
        L = Image.new('L', (W, H), 0); d = ImageDraw.Draw(L)
        if q[0] == 'text':
            _, x, y, h, s, flip = q; f = ImageFont.truetype(FONT, int(h * H)); w = d.textlength(s, font=f); T = Image.new('L', (int(w) + 8, int(h * H * 1.3)), 0); ImageDraw.Draw(T).text((4, 0), s, font=f, fill=255); T = T.transpose(Image.FLIP_TOP_BOTTOM) if 'v' in flip else T; T = T.transpose(Image.FLIP_LEFT_RIGHT) if 'h' in flip else T; L.paste(T, (int(x * W), int(y * H))); col = NAVY
        else: _, x, y, r = q; star(d, x * W, y * H, r * W, 255); star(d, x * W, y * H, r * W * .62, 0); star(d, x * W, y * H, r * W * .4, 255); col = (250, 250, 248)
        img.paste(col, (0, 0), L); mk.paste(0, (0, 0), L)
ALL = [(0, 0, 1, 1)]
# src, author; ax — куда смотрит нос; L — настоящая длина или W — размах (м); tex: номер материала → как чистить; spin — вращающиеся части
CRAFT = {
    'kaptar': dict(src='76cf31c2', ax='-z', body=('cabine', 10.93), tex={0: dict(fn='kaptar')}, spin=[('rotor_pales', 'y'), ('moyeu', 'y'), ('rotor_anti', 'x')]),
    'bahodir': dict(src='ab981d28', ax='z', body=('body', 18.4), tex={0: dict(fn='rust', erase=[(0, .1, .07, .32), (.25, .25, .3, .46), (.62, .02, .7, .2), (.52, .42, .56, .6)]), 1: dict(fn='grime'), 4: dict(fn='rotor')}, spin=[('Rotor_Hub', 'y'), ('rotor_q', 'x')], glass=['Glass'], dec={'Rotor_Hub': 5000, 'rotor_q': 1600}),
    'qaldirgoch': dict(src='e104f0a6', ax='z', span=11.0, tex={2: dict(fn='blue'), 5: dict(fn='blue'), 17: dict(fn='blue'), 18: dict(fn='blue'), 21: dict(fn='blue'), 22: dict(fn='blue')}, spin=[(('spinner', 'prop.'), 'z')], glass=['glass'], small=128),
    'polvon': dict(src='8f62ab4e', ax='?', span=18.18, tex={k: dict(fn='orange') for k in range(10)} | {27: dict(fn='orange'), 28: dict(fn='orange'), 29: dict(fn='orange')} | {0: dict(fn='orange', erase=[(.1, .06, .22, .14), (.1, .41, .22, .49), (.86, .39, 1, .5), (.86, .09, 1, .16), (.5, .04, .58, .16)]), 1: dict(fn='orange', erase=[(.29, .26, .45, .42), (.29, .57, .45, .74)], marks=[('star', .37, .34, .055), ('star', .37, .655, .055)])}, spin='prop', glass=['ILL_1']),
    'torgay': dict(src='38c3aaea', ax='-x', span=19.98, tex={57: dict(fn='let', erase=[(.42, .32, .56, .37), (.41, .56, .71, .64), (.32, .71, .59, .78), (.72, .72, .81, .81)], marks=[('text', .42, .585, .024, 'LOCAL AIR', 'v'), ('text', .4, .735, .024, 'LOCAL AIR', 'v')]), 49: dict(fn='tips'), 0: dict(fn='tips')}, spin='prop', glass=['transparent', 'glass-white', 'TransparentRed', 'TransparentGreen', 'glass-red'], cabin=1, drop=['marques.png', 'clock.png', 'switch.png', 'deic.png', 'map.png', 'pitot.png', 'canvasTex.png', 'heating.png'], small=256),
    'semurg': dict(src='259de41b', ax='-x', body=('fuselage01', 32.3), tex={15: dict(fn='jet', erase=[(.17, .05, .4, .092), (.17, .404, .4, .435), (.17, .462, .4, .5), (.17, .545, .4, .585), (.055, .107, .083, .136), (.055, .355, .083, .383), (.1, .082, .135, .118), (.1, .372, .135, .41), (.17, .108, .24, .13), (.17, .358, .24, .382), (.7, .07, .79, .085), (.7, .403, .79, .42), (.7, .105, .79, .125), (.7, .365, .79, .385)], marks=[('text', .175, .0625, .023, 'LOCAL AIR', 'h'), ('text', .175, .396, .023, 'LOCAL AIR', 'v')]), 4: dict(fn='navy', erase=[(.62, .16, .84, .4), (.22, .64, .44, .88), (.75, .44, .84, .5), (.24, .93, .34, .99)], marks=[('star', .735, .285, .085), ('star', .33, .765, .085)]), **{k: dict(fn='jet') for k in (0, 1, 2, 3, 5, 6, 7)}}),
    'alpomish': dict(src='b6984cf3', ax='-x', body=('Cylinder01', 55.9), tex={0: dict(fn='jet', erase=[(.12, .18, .28, .218), (.12, .508, .28, .545), (.64, .19, .76, .22), (.64, .508, .76, .53), (.77, .2, .83, .216), (.77, .51, .83, .526), (.35, .8, .48, .85)], marks=[('text', .13, .182, .03, 'LOCAL AIR', 'v'), ('text', .13, .513, .03, 'LOCAL AIR', 'h')]), 1: dict(fn='navy'), **{k: dict(fn='jet') for k in (2, 3, 4, 9, 10)}}),
}
def clean(a, K): # → цвет, маска краски
    s, v = hsv(a); fn = K['fn']; er = rects(a.shape, K.get('erase', []))
    if er.any(): a = np.where(er[..., None], np.median(a[v > .7], 0), a) if fn == 'jet' else fill(a, er); s, v = hsv(a)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    if fn == 'jet': bad = (s > .3) & (v > .35); a = fill(a, nd.binary_dilation(bad, iterations=2)); s, v = hsv(a); p = v > .62; a = np.where((v < .5)[..., None], a * .35, a); return neutral(a, nd.binary_opening(p | (nd.grey_closing(v, 5) > .7)), K)
    if fn == 'grey': a = fill(a, nd.binary_dilation((s > .25) & (v > .12), iterations=2)); return a.mean(2, keepdims=True).repeat(3, 2), np.zeros(v.shape)
    if fn == 'navy': p = (b > r * 1.25) & (b > .2) | (v > .7); p = nd.binary_closing(np.pad(p, 4, mode='edge'), iterations=2)[4:-4, 4:-4]; q = nd.grey_closing(v, 5); return neutral(np.dstack([q * 0 + .9 - .25 * (v < q * .75)] * 3), p, K)
    if fn == 'orange': p = (r > b * 1.8) & (r > .25); return neutral(np.dstack([r / max(.5, np.percentile(r, 90))] * 3), p, K) if p.any() else (a, np.zeros(a.shape[:2]))
    if fn == 'blue': bad = (b > r * 1.6) & (b > .3); a = np.where(bad[..., None], .78 * np.clip(b / .73, 0, 1)[..., None], a); s, v = hsv(a); return neutral(a, v > .4, K)
    if fn == 'let':
        H, W = v.shape; top = np.zeros_like(er); top[:int(.13 * H)] = 1; eng = (s > .5) & (np.mgrid[0:H, 0:W][1] < .28 * W) & (np.mgrid[0:H, 0:W][0] < .57 * H) & ~top; a = np.where(eng[..., None], np.clip(r / .8, 0, 1)[..., None] * .92, a); s, v = hsv(a); bad = (s > .22) & (v > .3) & ~top; a = fill(a, nd.binary_dilation(bad, iterations=4) & ~top); s, v = hsv(a); return neutral(a, (v > .45) & (s < .2) & ~top, dict(K, keep_shade=1, blur=14))
    if fn == 'tips': return np.where(((s > .5) & (r > .5))[..., None], np.array([.06, .5, .53]), a), np.zeros(v.shape)
    if fn == 'kaptar': gl = (b > r * 1.4); red = (r > g * 1.8) & (r > .4); wh = (v > .72) & (s < .15); p = nd.binary_opening(red | wh, iterations=1); p = nd.binary_closing(np.pad(p, 5, mode='edge'), iterations=2)[5:-5, 5:-5] & ~gl; o, M = neutral(np.dstack([np.where(red, r / .8, v)] * 3), p, dict(K, blur=4)); o = np.where(p[..., None], o, np.where(gl[..., None], np.array([.05, .075, .095]), np.where((red | wh)[..., None], .93, a))); return o, M
    if fn == 'rust':
        m = np.dstack([nd.median_filter(a[..., k], 9) for k in range(3)]); lum = m.mean(2); band = (m[..., 2] > m[..., 0] * 1.25); hole = (a.mean(2) < .22) & rects(a.shape, [(.066, 0, .114, .36), (.303, .18, .35, .55)]); m = np.where(((lum < .5) & ~band & ~hole)[..., None], .66, m); lum = m.mean(2); p = ~hole; L = np.where(band, lum + .42, lum); L = np.maximum(L, .6); q = a.mean(2); md = nd.median_filter(q, 17); d = np.where(md > .6, np.clip(q / md, .8, 1.02), 1); d = np.where((a[..., 0] > a[..., 2] * 1.25), 1, d); o, M = neutral(np.dstack([.9 * nd.gaussian_filter(d, .6)] * 3), p, dict(K, blur=22)); return np.where(hole[..., None], np.array([.05, .06, .07]), o), M
    if fn == 'grime': rust = (r > b * 1.35); g2 = a.mean(2, keepdims=True); return np.where(rust[..., None], np.clip(.42 + (g2 - .3) * .4, .2, .75), g2 * np.array([1, 1, 1.02])), np.zeros(v.shape)
    if fn == 'rotor': return a.mean(2, keepdims=True).repeat(3, 2) * .8, np.zeros(v.shape)
AX = {'-x': np.array([[0, 0, 1.], [0, 1, 0], [-1, 0, 0]]), 'x': np.array([[0, 0, -1.], [0, 1, 0], [1, 0, 0]]), 'z': np.eye(3), '-z': np.diag([-1., 1, -1])}
JS = f'{OUT}/air.json'; INFO = json.load(open(JS)) if os.path.exists(JS) else {}
for cid, K in CRAFT.items():
    if ONLY and cid not in ONLY: continue
    g = Glb(f"{SRC}/{K['src']}.glb"); mats = g.j['materials']; R = g.meshes(); nm = lambda m: mats[m['mat']]['name']; short = lambda s: s.replace('DefaultWhite_', '').replace('-FACES', '')
    R = [m for m in R if short(nm(m)) not in K.get('drop', [])]; ax = K['ax']
    if ax == '?': # нос там, где винт: кабина ближе к нему
        gl = np.concatenate([m['P'] for m in R if short(nm(m)) in K['glass']]).mean(0); al = np.concatenate([m['P'] for m in R]); mid = (al.min(0) + al.max(0)) / 2; e = al.max(0) - al.min(0); k = 0 if e[0] < e[2] else 2; ax = ('' if gl[k] > mid[k] else '-') + 'xyz'[k]
    for m in R: m['P'] = m['P'] @ AX[ax].T; m['N'] = None if m['N'] is None else m['N'] @ AX[ax].T
    al = np.concatenate([m['P'][np.unique(m['I'])] for m in R]); ref = np.concatenate([m['P'] for m in R if m['node'].startswith(K['body'][0])]) if 'body' in K else al; e = ref.max(0) - ref.min(0); S = K['body'][1] / e[2] if 'body' in K else K['span'] / e[0]; o = np.array([(ref[:, 0].min() + ref[:, 0].max()) / 2, al[:, 1].min(), (ref[:, 2].min() + ref[:, 2].max()) / 2])
    for m in R: m['P'] = (m['P'] - o) * S
    if cid == 'torgay': # задняя дверь на модели открыта: створку убираем, проём закрываем таким же бортом с другой стороны
        for m in R[:]:
            if short(nm(m)) != 'texture.png': continue
            c = comps(m['P'], m['I']); keep = np.ones(len(c), bool); T = m['P'][m['I']]; q = T.mean(1)
            for k in np.unique(c):
                p = m['P'][np.unique(m['I'][c == k])]; lo, hi = p.min(0), p.max(0)
                if lo[0] > .8 and lo[1] > 2.5 and hi[0] > 2.3 and hi[2] < 0 and lo[2] > -1.4: keep &= c != k
            s = (q[:, 0] < -.6) & (q[:, 2] > -1.5) & (q[:, 2] < .1) & (q[:, 1] > .8) & (q[:, 1] < 2.75) & keep; F = np.array([-.996, 1, 1]); n0 = m['N'][m['I'][s]].reshape(-1, 3) * [-1, 1, 1]; J = np.arange(s.sum() * 3).reshape(-1, 3)[:, ::-1]; R.append(dict(m, P=T[s].reshape(-1, 3) * F, N=n0, uv=m['uv'][m['I'][s]].reshape(-1, 2), I=J)); m['I'] = m['I'][keep]
    # вращающиеся части
    out = []; SP = K.get('spin', [])
    if SP == 'prop': # тонкий по z диск из лопастей перед мотором: ищем связные куски
        for m in R:
            c = comps(m['P'], m['I']); sel = np.zeros(len(c), bool)
            for k in np.unique(c):
                q = m['P'][np.unique(m['I'][c == k])]; d = q.max(0) - q.min(0)
                if d[2] < .9 and max(d[0], d[1]) > .9 and q[:, 1].min() > .35 and (short(nm(m)) in ('propellers.png', 'DefaultWhite', 'prop.png') if cid == 'torgay' else d[2] < .9 and q[:, 2].mean() > 5.2): sel |= c == k
            if cid == 'torgay' and short(nm(m)) == 'propellers.png': sel[:] = 1
            if sel.any():
                X = m['P'][m['I'][sel]].mean(1)[:, 0]
                for s in ((-1, 1) if cid == 'torgay' else (0,)):
                    t = sel.copy(); t[sel] = (np.sign(X) == s) if s else True
                    if t.any(): out.append(dict(m, I=m['I'][t], role=f'spin{s}', axis='z'))
            m['I'] = m['I'][~sel]
    else:
        for n, (keys, axis) in enumerate(SP):
            for m in R:
                if m['node'].startswith(keys): m['role'] = 'spinY' if axis == 'y' else 'spin' + axis; m['axis'] = axis
    EXT = {'DefaultWhite', 'texture.png', 'propellers.png', 'nozzles.png', 'lights.png', 'marques.png', 'prop.png'}
    for m in R: m.setdefault('role', 'glass' if short(nm(m)) in K.get('glass', []) else 'cabin' if K.get('cabin') and short(nm(m)) not in EXT else 'body')
    R = [m for m in R + out if len(m['I'])]
    for m in R: # тяжёлые части — проще; нормали; uv по граням
        t = next((v for k, v in K.get('dec', {}).items() if m['node'].startswith(k)), None); I, P = m['I'], m['P']; ok = np.linalg.norm(np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]), axis=1) > 1e-9; I = I[ok]
        if t and len(I) > t:
            u, inv = np.unique(np.round(P, 4), axis=0, return_inverse=True); W = inv.reshape(-1)[I]; W = W[(W[:, 0] != W[:, 1]) & (W[:, 1] != W[:, 2]) & (W[:, 0] != W[:, 2])]; p2, i2 = fast_simplification.simplify(u.astype('f4'), W.astype('i4'), 1 - t / len(W)); from scipy.spatial import cKDTree; ctr = P[I].mean(1); near = cKDTree(ctr).query(np.asarray(p2)[i2].mean(1))[1]; m['uv'] = np.repeat(m['uv'][I[near]].mean(1), 3, 0); P = np.asarray(p2, float)[i2].reshape(-1, 3); I = np.arange(len(P)).reshape(-1, 3); m['N'] = None
        n = smooth(P, I).reshape(-1, 3) if m['N'] is None else m['N'][I].reshape(-1, 3); m['V'] = [P[I].reshape(-1, 3), n, m['uv'][I if len(m['uv']) != len(P) or True else I].reshape(-1, 2)]
    # атлас
    use = []; [use.append(m['mat']) for m in R if m['mat'] not in use]; tiles = {}
    for k in use:
        tx = mats[k].get('pbrMetallicRoughness', {}).get('baseColorTexture')
        if tx is None or short(mats[k]['name']) in K.get('glass', []): continue
        im = g.image(tx['index']).convert('RGB'); lim = 1024 if k in K['tex'] else K.get('small', 256); im = im.resize((min(lim, im.size[0]), min(lim, im.size[1])), Image.LANCZOS); a = np.asarray(im).astype(float) / 255
        if cid in ('semurg', 'alpomish') and k in K['tex'] and im.size[0] >= 512 and k in (0, 15): im = im.resize((2048 if k in (15,) or cid == 'alpomish' else 1024, 1024), Image.LANCZOS); a = np.asarray(im).astype(float) / 255
        a, M = clean(a, K['tex'].get(k, dict(fn='grey'))) if k in K['tex'] or cid in ('semurg', 'alpomish') else (a, np.zeros(a.shape[:2])); c = Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')); mk = Image.fromarray((M * 255).astype('u1'))
        if k in K['tex']: marks(c, mk, K['tex'][k].get('marks', []))
        tiles[k] = (c, mk)
    order = sorted(tiles, key=lambda k: (-tiles[k][0].size[1], -tiles[k][0].size[0])); AW = 2048 if sum(t[0].size[0] * t[0].size[1] for t in tiles.values()) > 700000 else 1024; x = y = h = 0; at = {}
    for k in order:
        w, hh = tiles[k][0].size
        if x + w > AW: x, y, h = 0, y + h, 0
        at[k] = (x, y, w, hh); x += w; h = max(h, hh)
    flat = [k for k in use if k not in tiles]; sy = y + h; ny = -(-len(flat) // (AW // 32)) * 32; AH = -(-(sy + ny) // 256) * 256; C = Image.new('RGB', (AW, AH), '#888'); X = Image.new('RGB', (AW, AH), (0, 150, 0)); sw = {}
    for k, (c, mk) in tiles.items(): px, py, w, hh = at[k]; C.paste(c, (px, py)); m0 = np.asarray(mk).astype(float) / 255; rg = np.where(m0 > .5, .34, .62); X.paste(Image.fromarray((np.dstack([m0, rg, m0 * 0]) * 255).astype('u1')), (px, py))
    for n, k in enumerate(flat): f = mats[k].get('pbrMetallicRoughness', {}).get('baseColorFactor', [.8, .8, .8, 1]); px, py = n % (AW // 32) * 32, sy + n // (AW // 32) * 32; f = np.array(f[:3]); f = np.array([.05, .05, .055]) if cid == 'semurg' and f.max() < .5 else f; C.paste(tuple(int(max(0, min(1, v)) ** (1 / 2.2) * 255) for v in f), (px, py, px + 32, py + 32)); sw[k] = ((px + 16) / AW, (py + 16) / AH)
    G = {}
    for m in R:
        P, N, uv = m['V']; k = m['mat']
        if k in at: px, py, w, hh = at[k]; T = uv.reshape(-1, 3, 2); T = np.clip(T - np.floor(T.mean(1, keepdims=True)), .5 / w, 1 - .5 / w).reshape(-1, 2); uv = (np.array([px, py]) + T * [w, hh]) / [AW, AH]
        else: uv = np.tile(sw[k], (len(P), 1))
        G.setdefault((m['role'], m.get('axis')), []).append((P, N, uv))
    groups = []; BP, BN, BU, BI = [], [], [], []; v0 = i0 = 0
    for (role, axis), L in sorted(G.items(), key=lambda q: q[0][0]):
        P, N, uv = (np.concatenate([q[i] for q in L]) for i in range(3)); piv = [0, 0, 0]
        if role.startswith('spin'):
            piv = (P.min(0) + P.max(0)) / 2; k = 'xyz'.index(axis); r = P - piv
            import cv2; c2, rad = cv2.minEnclosingCircle(np.delete(P, k, 1).astype('f4')); piv[[i for i in range(3) if i != k]] = c2 # втулка — середина круга, который описывают концы лопастей
            P = P - piv
        Q = np.concatenate([np.round(P, 4), np.round(N, 2), np.round(uv, 5)], 1); u, inv = np.unique(Q, axis=0, return_inverse=True); inv = inv.reshape(-1); groups.append(dict(k=role, ax=axis, r=round(float(rad), 2) if axis else 0, p=[round(float(v), 3) for v in piv], v=[v0, len(u)], i=[i0, len(inv)])); BP.append(u[:, :3]); BN.append(u[:, 3:6]); BU.append(u[:, 6:]); BI.append(inv); v0 += len(u); i0 += len(inv)
    BP, BN, BU, BI = map(np.concatenate, (BP, BN, BU, BI)); n8 = np.zeros((len(BN), 4), 'i1'); n8[:, :3] = np.clip(np.round(BN * 127), -127, 127)
    open(f'{OUT}/{cid}.bin', 'wb').write(BP.astype('<f4').tobytes() + n8.tobytes() + np.clip(np.round(BU * 65535), 0, 65535).astype('<u2').tobytes() + BI.astype('<u4').tobytes()); C.save(f'{OUT}/{cid}-c.webp', quality=88, method=6); X.save(f'{OUT}/{cid}-m.webp', quality=80, method=6)
    al = np.concatenate([m['V'][0] for m in R]); INFO[cid] = dict(nv=v0, ni=i0, g=groups, lo=[round(float(v), 2) for v in al.min(0)], hi=[round(float(v), 2) for v in al.max(0)]); print(cid, ax, 'верш', v0, 'треуг', i0 // 3, 'габариты', (al.max(0) - al.min(0)).round(2), 'атлас', AW, AH, [(q['k'], q['p'], q['i'][1] // 3) for q in groups], os.path.getsize(f'{OUT}/{cid}.bin') // 1024, 'КБ', flush=True)
    json.dump(INFO, open(JS, 'w'), separators=(',', ':'))
