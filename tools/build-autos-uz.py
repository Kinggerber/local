#!/usr/bin/env python3
"""Машины с улиц Узбекистана: открытые модели без марок (CC BY 4.0, авторы — public/autos/NOTICE.md), подогнанные под настоящие размеры своего класса.
Вход: папка с 055ff8a2.glb … (список в CARS). Выход: public/autos/<id>.bin, <id>-c.webp, <id>-m.webp; записи добавляются в cars.json.
Запуск: python3 tools/build-autos-uz.py ПАПКА_С_GLB public/autos [id…]"""
import json, struct, sys, io, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
import fast_simplification
SRC, OUT = sys.argv[1], sys.argv[2]; ONLY = sys.argv[3:]
HERE = os.path.dirname(os.path.abspath(__file__)); old = open(HERE + '/build-autos.py').read() # чтение glb, дальний вид и поиск связных кусков — общие с build-autos.py
exec(old[old.index('CT = {'):old.index("G = {k: Glb")]); exec(old[old.index('def coarse('):old.index('lin = lambda')])
# размеры в метрах: длина, ширина без зеркал, высота, радиус колеса, база — как у настоящих машин этого класса
W5 = ('Material.001', 'Material.002', 'Material.005', 'Material.003', 'Material.004')
CARS = {
    'lochin': dict(src='7fd6e157', dim=(4.48, 1.735, 1.50, .31, 2.62), wheel='wheels', paint=['solar_body'], glass=['solar_glass'], optics=['solar_headlights']),
    'uchqun': dict(src='055ff8a2', dim=(3.64, 1.60, 1.52, .285, 2.375), wheel='wheel_', glass=['GLASS'], white={'MODERNHATCH_body': (.45, [(.67, 0, 1, .23)])}, lamp={'MODERNHATCH_body': [(.02, .72, .1, .84), (.18, .96, .33, 1)]}),
    'nafis': dict(src='5c17c582', dim=(4.48, 1.66, 1.39, .285, 2.52), wheel='Wheel_', paint=['Bodycolor'], glass=['UCB_GLASS_CLEAN'], optics=['krmlgtbdy85_headlights'], skip=['GENERIC_BADGES', 'Numberplates_dif', 'Material_26']),
    'tulpor': dict(src='2866efdf', dim=(4.27, 1.79, 1.63, .335, 2.57), wheel='wheels_', paint=['dust_body'], glass=['dust_glass'], optics=['dust_headlights']),
    'moychechak': dict(src='122a22d2', dim=(3.495, 1.495, 1.485, .265, 2.34), wheel='Wheel_', paint=['body'], glass=['UCB_GLASS_CLEAN'], optics=['krmlgtbdy85_headlights'], skip=['GENERIC_BADGES', 'Numberplates']),
    'bobo': dict(src='7129af29', dim=(3.765, 1.57, 1.40, .295, 2.16), wheel='wheel_', paint=['body', 'chrome_0'], glass=['glass'], optics=['lights'], lampuv={'lights': [(.5, .5, 1, 1)]}, chrome=['chrome']),
    'yulduz': dict(src='95f32d0d', dim=(4.98, 1.91, 1.495, .355, 2.92), wheelm=W5, paint=['Material.018'], glass=['Material.019'], optics=['Material.062', 'Material.061', 'material_0', 'Material.057'], red=['material_0', 'Material.057'], skip=['Material.072', 'Material.071', 'Material.069', 'Material.070', 'Material.064', 'Material.066', 'Material.063', 'Material.065', 'Material.067', 'Material.068', 'Material.052'], keep={'Material.018': 9000, 'Material.020': 1500, 'Material.021': 700, 'Material.022': 900, 'Material.038': 900, 'Material.056': 1100, 'Material.060': 900, 'Material.059': 600, 'Material.019': 700, 'material_0': 700, 'Material.057': 400, 'Material.062': 700, 'Material.073': 300, 'Material.058': 400, 'Material.001': 200, 'Material.002': 300, 'Material.005': 420, 'Material.003': 160, 'Material.004': 60}),
    'yukcha': dict(src='d5d93879', dim=(3.49, 1.40, 1.80, .265, 1.84), axis='z', ground=1, white={'initialShadingGroup': (.42, [])}, one='initialShadingGroup', glassuv=[(.31, .71, .62, .8)], lamp={'initialShadingGroup': [(.535, .44, .585, .475), (.585, .44, .64, .465), (.595, .795, .66, .835)]}, dropuv=[(.655, .44, .745, .525)]),
    'arava': dict(src='d5d93879', dim=(3.49, 1.40, 1.80, .265, 1.84), axis='z', ground=1, white={'initialShadingGroup': (.42, [])}, one='initialShadingGroup', glassuv=[(.31, .71, .62, .8)], lamp={'initialShadingGroup': [(.535, .44, .585, .475), (.585, .44, .64, .465), (.595, .795, .66, .835)]}, dropuv=[(.655, .44, .745, .525)], van=1),
}
def inside(uv, rects):
    s = np.zeros(len(uv), bool)
    for a, b, c, d in rects: s |= (uv[:, 0] >= a) & (uv[:, 0] <= c) & (uv[:, 1] >= b) & (uv[:, 1] <= d)
    return s
def smooth(P, I, ang=38): # нормали: рёбра острее ang градусов остаются острыми
    F = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); A = np.linalg.norm(F, axis=1, keepdims=True) + 1e-12; U = F / A; at = [[] for _ in range(len(P))]
    for t, q in enumerate(I):
        for v in q: at[v].append(t)
    C = np.cos(np.radians(ang)); N = np.zeros((len(I), 3, 3))
    for t, q in enumerate(I):
        for k, v in enumerate(q): s = at[v]; ok = U[s] @ U[t] > C; n = F[s][ok].sum(0); N[t, k] = n / (np.linalg.norm(n) + 1e-12)
    Q = np.concatenate([P[I].reshape(-1, 3), np.round(N.reshape(-1, 3), 2)], 1); u, ix, inv = np.unique(np.round(Q, 5), axis=0, return_index=True, return_inverse=True); return P[I].reshape(-1, 3)[ix], N.reshape(-1, 3)[ix], inv.reshape(-1, 3)
def weld(P, I): u, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True); I = inv.reshape(-1)[I]; return u, I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]
cat = lambda L: [np.concatenate([m[0] for m in L]), np.concatenate([m[1] for m in L]), np.concatenate([m[2] for m in L]), np.concatenate([m[3] + sum(len(q[0]) for q in L[:n]) for n, m in enumerate(L)])]
def van_box(sw, zc, dim, wz, R): # кузов микровэна за кабиной: борта с окнами, крыша, задняя дверь; sw — цвета атласа
    L, W, H = dim[:3]; ze = -L / 2 + .02; hw = W / 2; H -= .02; sec = [(hw - .02, 0), (hw, .5), (hw, .92), (hw - .012, 1.04), (hw - .062, 1.56), (hw - .11, H - .09), (hw - .2, H - .025), (hw - .42, H), (0, H + .012)]; out = {k: [] for k in ('paint', 'glass', 'dark', 'red', 'amber', 'line')}
    def quad(kind, a, b, c, d, n): # против часовой, если смотреть снаружи
        q = np.array([a, b, c, d], float); f = np.cross(q[1] - q[0], q[2] - q[0]); I = np.array([[0, 1, 2], [0, 2, 3]]); I = I if f @ np.array(n, float) > 0 else I[:, ::-1]; f = f / (np.linalg.norm(f) + 1e-12) * (1 if f @ np.array(n, float) > 0 else -1); out[kind].append([q, np.tile(f, (4, 1)), np.tile(sw[kind], (4, 1)), I])
    zs = np.unique(np.concatenate([np.linspace(ze + .1, zc, 26), wz + np.linspace(-R - .06, R + .06, 17)])); zs = zs[(zs >= ze + .1) & (zs <= zc)]; bot = lambda z: max(.36, R + np.sqrt(max(0, (R + .055) ** 2 - (z - wz) ** 2)) if abs(z - wz) < R + .055 else 0)
    x_at = lambda y: np.interp(y, [q[1] for q in sec], [q[0] for q in sec])
    rf = lambda x, y, z: (x * (1 - .035 * max(0, 1 - (zc - z) / .3)), y - .07 * max(0, 1 - (zc - z) / .3) ** 1.6 if y > 1.6 else y, z)
    for s in (1, -1):
        for a, b in zip(zs[:-1], zs[1:]):
            ya, yb = bot(a), bot(b); quad('paint', (s * x_at(ya), ya, a), (s * x_at(yb), yb, b), (s * hw, .92, b), (s * hw, .92, a), (s, 0, 0))
            for (x0, y0), (x1, y1) in zip(sec[2:-1], sec[3:]): quad('paint', rf(s * x0, y0, a), rf(s * x0, y0, b), rf(s * x1, y1, b), rf(s * x1, y1, a), (s * 1, .6 if y0 > 1.4 else 0, 0) if x1 else (0, 1, 0))
        c = (zc + ze + .1) / 2 # два боковых окна и сдвижная дверь
        for a, b in ((ze + .2, c - .05), (c + .05, zc - .1)): y0, y1 = 1.06, 1.53; e = .006; quad('glass', (s * (x_at(y0) + e), y0, a), (s * (x_at(y0) + e), y0, b), (s * (x_at(y1) + e), y1, b), (s * (x_at(y1) + e), y1, a), (s, 0, 0)); quad('dark', (s * (x_at(y0) + e / 2), y0 - .025, a - .025), (s * (x_at(y0) + e / 2), y0 - .025, b + .025), (s * (x_at(y1) + e / 2), y1 + .025, b + .025), (s * (x_at(y1) + e / 2), y1 + .025, a - .025), (s, 0, 0))
        for z in (c, zc - .015): quad('line', (s * (hw + .003), .42, z - .004), (s * (hw + .003), .42, z + .004), (s * (hw + .003), .92, z + .004), (s * (hw + .003), .92, z - .004), (s, 0, 0)); quad('line', (s * (hw + .003), .92, z - .004), (s * (hw + .003), .92, z + .004), (s * (x_at(1.56) + .004), 1.56, z + .004), (s * (x_at(1.56) + .004), 1.56, z - .004), (s, 0, 0))
        quad('line', (s * (hw + .003), .8, ze + .25), (s * (hw + .003), .8, c), (s * (hw + .003), .812, c), (s * (hw + .003), .812, ze + .25), (s, 0, 0)); quad('dark', (s * (hw + .012), .86, c + .06), (s * (hw + .012), .86, c + .19), (s * (hw + .012), .895, c + .19), (s * (hw + .012), .895, c + .06), (s, 0, 0))
    # корма: скруглённые углы и прямая дверь
    back = [(hw, .42), (hw, .92), (hw - .012, 1.04), (hw - .062, 1.56), (hw - .11, H - .09), (hw - .2, H - .03)]; g = .05; zz = lambda y: ze + .1 * max(0, (y - .95) / .85) ** 1.5
    for s in (1, -1):
        for (x0, y0), (x1, y1) in zip(back[:-1], back[1:]):
            for u, v in ((0, .5), (.5, 1)): # угол в два шага
                f = lambda x, y, t: (s * (x - g * (1 - np.cos(t * np.pi / 2))), y, ze + .1 - (ze + .1 - zz(y)) * np.sin(t * np.pi / 2)); quad('paint', f(x0, y0, u), f(x0, y0, v), f(x1, y1, v), f(x1, y1, u), (s, 0, -1))
        for y0, y1, k in ((.62, .8, 'red'), (.8, .87, 'amber')): quad(k, (s * (hw - .035), y0, ze - .008), (s * (hw - .15), y0, ze - .008), (s * (hw - .15), y1, ze - .008), (s * (hw - .035), y1, ze - .008), (0, 0, -1)); quad(k, (s * (hw - .035), y0, ze - .008), (s * (hw + .002), y0, ze + .07), (s * (hw + .002), y1, ze + .07), (s * (hw - .035), y1, ze - .008), (s, 0, -.5))
    for (x0, y0), (x1, y1) in zip(back[:-1], back[1:]): quad('paint', (x0 - g, y0, zz(y0)), (-x0 + g, y0, zz(y0)), (-x1 + g, y1, zz(y1)), (x1 - g, y1, zz(y1)), (0, 0, -1))
    quad('paint', (hw - .25, H - .03, zz(H - .03)), (-hw + .25, H - .03, zz(H - .03)), (-hw + .25, H + .002, ze + .1), (hw - .25, H + .002, ze + .1), (0, .5, -1))
    for s in (1, -1): quad('paint', (s * (hw - .25), H - .03, zz(H - .03)), (s * (hw - .2), H - .025, ze + .1), (s * (hw - .42), H, ze + .1), (s * (hw - .3), H - .01, zz(H - .03) + .01), (s * .3, 1, -.6))
    quad('dark', (hw - .13, 1.05, zz(1.05) - .004), (-hw + .13, 1.05, zz(1.05) - .004), (-hw + .2, 1.55, zz(1.55) - .004), (hw - .2, 1.55, zz(1.55) - .004), (0, 0, -1)); quad('glass', (hw - .155, 1.075, zz(1.075) - .007), (-hw + .155, 1.075, zz(1.075) - .007), (-hw + .215, 1.53, zz(1.53) - .007), (hw - .215, 1.53, zz(1.53) - .007), (0, 0, -1))
    for y0, y1, z in ((.34, .5, ze - .05),): quad('dark', (hw - .01, y0, z), (-hw + .01, y0, z), (-hw + .01, y1, z), (hw - .01, y1, z), (0, 0, -1)); quad('dark', (hw - .01, y1, z), (-hw + .01, y1, z), (-hw + .01, y1, ze + .1), (hw - .01, y1, ze + .1), (0, 1, 0)); [quad('dark', (s * (hw - .01), y0, z), (s * (hw - .01), y0, ze + .16), (s * (hw - .01), y1, ze + .16), (s * (hw - .01), y1, z), (s, 0, 0)) for s in (1, -1)]
    quad('dark', (hw - .02, .36, ze + .1), (-hw + .02, .36, ze + .1), (-hw + .02, .36, zc), (hw - .02, .36, zc), (0, -1, 0))
    return out
INFO = json.load(open(f'{OUT}/cars.json'))
for cid, K in CARS.items():
    if ONLY and cid not in ONLY: continue
    g = Glb(f"{SRC}/{K['src']}.glb"); L0, W0, H0, R0, B0 = K['dim']; raw = []
    for i in g.world:
        q = g.j['nodes'][i]
        if 'mesh' not in q: continue
        ch = q.pop('children', None)
        for name, mi, P, N, uv, I in g.under(i): raw.append([q.get('name', ''), K.get('one') or name, mi, P.astype(float), N.astype(float), uv.astype(float), I])
        if ch: q['children'] = ch
    raw = [m for m in raw if m[1] not in K.get('skip', [])]; isw = lambda m: m[0].startswith(K['wheel']) if 'wheel' in K else m[1] in K.get('wheelm', ())
    # ось: нос смотрит в −x (набор Zhabotinsky) или вдоль z; приводим к «нос +z»
    body = np.concatenate([m[3][np.unique(m[6])] for m in raw if not isw(m)]); mid = (body.min(0) + body.max(0)) / 2
    A = np.array([[0, 0, 1.], [0, 1, 0], [-1, 0, 0]]) if K.get('axis') != 'z' else np.eye(3) * [1, 1, 1]
    for m in raw: m[3] = (m[3] - mid) @ A.T; m[4] = m[4] @ A.T
    if K.get('ground'): # колёса — отдельные куски, что стоят на земле
        new = []; allp = np.concatenate([m[3][np.unique(m[6])] for m in raw]); y0 = allp[:, 1].min(); h = allp[:, 1].max() - y0; T = []; pts = []
        for m in raw: p = parts(m[6], m[3]); pts.append(p); T += [(m[3][np.unique(m[6][p == k])].min(0), m[3][np.unique(m[6][p == k])].max(0)) for k in np.unique(p)]
        T = [t for t in T if t[0][1] < y0 + .03 * h and .2 * h < t[1][1] - t[0][1] < .5 * h]
        for m, p in zip(raw, pts):
            sel = np.zeros(len(p), bool)
            for k in np.unique(p):
                q = m[3][np.unique(m[6][p == k])]; a, b = q.min(0), q.max(0)
                if any((a >= t[0] - .02 * h).all() and (b <= t[1] + .02 * h).all() for t in T): sel |= p == k
            new += [[m[0], m[1], m[2], m[3], m[4], m[5], m[6][~sel]], ['WH', m[1], m[2], m[3], m[4], m[5], m[6][sel]]]
        raw = [m for m in new if len(m[6])]; isw = lambda m: m[0] == 'WH'
    if K['src'] == 'd5d93879': # антенна и номер — лишние
        for m in raw:
            p = parts(m[6], m[3]); keep = np.ones(len(p), bool)
            for k in np.unique(p):
                q = m[3][np.unique(m[6][p == k])]; e = q.max(0) - q.min(0)
                if q[:, 1].max() > 5.0 and np.sort(e)[1] < .9 and e[1] > .8: keep &= p != k
            m[6] = m[6][keep]
    if 'keep' in K:
        for m in raw:
            P, I = weld(m[3], m[6]); want = K['keep'].get(m[1]);
            if want and len(I) > want: P, I = fast_simplification.simplify(P.astype('f4'), I.astype('i4'), 1 - want / len(I)); P, I = weld(np.asarray(P, float), np.asarray(I))
            m[3], m[4], m[6] = smooth(P, I); m[5] = np.zeros((len(m[3]), 2))
    # размеры: растягиваем кузов под настоящие длину, ширину и высоту; колёса остаются круглыми
    bp = np.concatenate([m[3][np.unique(m[6])] for m in raw if not isw(m)]); wp = np.concatenate([m[3][np.unique(m[6])] for m in raw if isw(m)]); y0 = wp[:, 1].min(); h = bp[:, 1].max() - y0; low = bp[(bp[:, 1] - y0 < .42 * h) & (bp[:, 1] - y0 > .25 * h)]; w = np.percentile(abs(low[:, 0]), 99.5) * 2; l = bp[:, 2].max() - bp[:, 2].min(); zc = (bp[:, 2].max() + bp[:, 2].min()) / 2; S = np.array([W0 / w, H0 / h, L0 / l]); o = np.array([0, y0, zc])
    for m in raw: m[3] = (m[3] - o) * S; m[4] = m[4] / S; m[4] /= np.linalg.norm(m[4], axis=1, keepdims=True) + 1e-9
    # атлас: по плитке на текстуру, цвета без текстур — клетки в последней плитке
    names = []; [names.append(m[1]) for m in raw if m[1] not in names]; mat = {m[1]: g.j['materials'][m[2]] for m in raw}; mi = {m[1]: m[2] for m in raw}; tiles = [n for n in names if g.img(mi[n], 'c') is not None and n not in K.get('glass', []) and n not in (K.get('paint', []) if cid != 'bobo' else ['chrome_0'])]; T = 1024 if len(tiles) == 1 else 512
    n = len(tiles) + 1 + (K['src'] == 'd5d93879'); cols = 2 if n <= 4 else 3; rows = -(-n // cols); AW, AH = cols * T, rows * T; C = Image.new('RGB', (AW, AH), '#000'); X = Image.new('RGB', (AW, AH), (0, 190, 0)); at = {}
    for k, name in enumerate(tiles):
        t = g.img(mi[name], 'c').convert('RGB').resize((T, T), Image.LANCZOS); a = np.asarray(t).astype(float) / 255; mr = g.img(mi[name], 'm'); p = mat[name].get('pbrMetallicRoughness', {}); r = np.asarray(mr.convert('RGB').resize((T, T))).astype(float) / 255 if mr is not None else np.dstack([a[..., 0] * 0, a[..., 0] * 0 + p.get('roughnessFactor', 1), a[..., 0] * 0 + p.get('metallicFactor', 0)]); M = np.zeros((T, T)); bf = np.array(p.get('baseColorFactor', [1, 1, 1, 1])[:3])
        if bf.max() < .99 and bf.max() < .05: a = a * .12
        if name in K.get('white', {}):
            lim, ex = K['white'][name]; mx, mn = a.max(2), a.min(2); sat = (mx - mn) / (mx + 1e-6); rust = (a[..., 0] > a[..., 2] * 1.12) & (sat < .72) & (mx > .3) if cid in ('yukcha', 'arava') else mn > 9; M = ((mn > lim) & (sat < .16) | rust).astype(float)
            yy, xx = np.mgrid[0:T, 0:T] / T; [M.__setitem__((xx >= q[0]) & (xx <= q[2]) & (yy >= q[1]) & (yy <= q[3]), 0) for q in ex + K.get('lamp', {}).get(name, []) + K.get('glassuv', [])]; M = nd.median_filter(M, 5 if rust.any() else 3)
            lum = a.mean(2); sm = nd.gaussian_filter(lum * M, 10) / (nd.gaussian_filter(M, 10) + 1e-6); d = np.clip(nd.gaussian_filter(lum, .6) / np.maximum(sm, .05), .9 if rust.any() else .3, 1.05); sh = .93 * d; a = a * (1 - M[..., None]) + np.clip(sh, 0, 1)[..., None] * M[..., None]; r[..., 1] = np.where(M > .5, .3, r[..., 1]); r[..., 2] = np.where(M > .5, 0, r[..., 2])
            if rust.any(): r[..., 1] = np.where(M > .5, .3, .55); r[..., 2] = 0; dk = (M < .5) & (sat < .5); a = np.where(dk[..., None], a.mean(2, keepdims=True) * .8, a)
        if name in K.get('paint', []): M[:] = 1; a = np.clip(a * .97 + .02, 0, 1) / max(.6, np.percentile(a, 90)) * .95; r[..., 1] = .3; r[..., 2] = 0
        if K['src'] == 'd5d93879': # мутные фары — в чистое стекло, красные боковые огни — в оранжевые; у колёс своя плитка, без краски
            yy, xx = np.mgrid[0:T, 0:T] / T; a[(xx > .595) & (xx < .66) & (yy > .795) & (yy < .835)] = (.86, .88, .86); a[(xx > .535) & (xx < .585) & (yy > .44) & (yy < .475)] = (.8, .36, .05)
            wx, wy = T, 0; z = np.asarray(t).astype(float).mean(2, keepdims=True).repeat(3, 2) * .85; C.paste(Image.fromarray(z.astype('u1')), (wx, wy)); X.paste((0, 150, 40), (wx, wy, wx + T, wy + T)); at['колёса'] = (wx, wy)
        x, y = k % cols * T, k // cols * T; C.paste(Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')), (x, y)); X.paste(Image.fromarray((np.clip(np.dstack([M, np.clip(r[..., 1], .1, .95), r[..., 2]]), 0, 1) * 255).astype('u1')), (x, y)); at[name] = (x, y)
    sx, sy = (n - 1) % cols * T, (n - 1) // cols * T; q8 = T // 8; ns = 0; sw = {}
    def swatch(key, col, rme):
        global ns
        a, b = sx + ns % 8 * q8, sy + ns // 8 * q8; ns += 1; C.paste(col, (a, b, a + q8, b + q8)); X.paste(rme, (a, b, a + q8, b + q8)); sw[key] = ((a + q8 / 2) / AW, (b + q8 / 2) / AH); return sw[key]
    B, GL, OP, WH = [], [], [], []; to8 = lambda c: tuple(int(max(.012, min(1, v)) ** (1 / 2.2) * 255) for v in c)
    for node, name, _, P, N, uv, I in raw:
        ctr = uv[I].mean(1) if len(uv) else None; p = mat[name].get('pbrMetallicRoughness', {}); role = 'W' if isw([node, name]) else 'G' if name in K.get('glass', []) else 'O' if name in K.get('optics', []) else 'B'
        if name in at:
            f = np.floor(ctr); u = np.clip(uv[I] - f[:, None], .001, .999); c = u.mean(1); fl = (np.array(at['колёса'] if role == 'W' and 'колёса' in at else at[name]) + u.reshape(-1, 2) * T) / [AW, AH]; P, N = P[I].reshape(-1, 3), N[I].reshape(-1, 3); J = np.arange(len(P)).reshape(-1, 3); sel = {'W': np.zeros(len(J), bool)}
            lampR = K.get('lamp', {}).get(name) or K.get('lampuv', {}).get(name); isl = inside(c, lampR) if lampR else np.full(len(J), role == 'O'); isg = inside(c, K['glassuv']) if 'glassuv' in K and role != 'W' else np.zeros(len(J), bool); bad = inside(c, K['dropuv']) if 'dropuv' in K else np.zeros(len(J), bool)
            if role == 'W': WH.append([P, N, fl, J])
            else:
                for lst, s in ((OP, isl & ~isg & ~bad), (GL, isg & ~bad), (B, ~isl & ~isg & ~bad)):
                    if s.any(): lst.append([P, N, fl, J[s]])
            continue
        if name not in sw:
            c = p.get('baseColorFactor', [1, 1, 1, 1])[:3]
            if name in K.get('paint', []): swatch(name, (242, 242, 242), (255, 76, 0))
            elif name in K.get('red', []): swatch(name, (170, 14, 16), (0, 40, 0))
            elif role == 'O': swatch(name, (225, 230, 235), (0, 30, 0))
            elif name in K.get('chrome', []): swatch(name, (205, 208, 212), (0, 45, 240))
            elif role == 'W' and name == 'Material.005': swatch(name, (176, 180, 186), (0, 70, 230))
            elif role == 'W' and name in ('Material.001',): swatch(name, (110, 114, 120), (0, 90, 200))
            else: swatch(name, to8([v * .25 if role == 'B' and max(c) > .5 else v for v in c]) if role != 'W' else (24, 24, 25), (0, 215 if role == 'W' else 130, 0))
        (WH if role == 'W' else GL if role == 'G' else OP if role == 'O' else B).append([P, N, np.tile(sw[name], (len(P), 1)), I])
    wh = cat(WH); c = wh[0][wh[3]].mean(1); wm = (c[:, 2].min() + c[:, 2].max()) / 2; wheels = []
    for zf in (1, 0):
        for xl in (1, 0):
            s = ((c[:, 2] > wm) == bool(zf)) & ((c[:, 0] > 0) == bool(xl)); ii = wh[3][s]; q = wh[0][np.unique(ii)]; ct = (q.min(0) + q.max(0)) / 2; r = (q.max(0) - q.min(0))[[1, 2]] / 2; P = wh[0].copy(); P[:, 0] = (P[:, 0] - ct[0]); P[:, 1] = (P[:, 1] - ct[1]) * R0 / r[0]; P[:, 2] = (P[:, 2] - ct[2]) * R0 / r[1]; ct[1] = R0; wheels.append((ct, [P, wh[1], wh[2], ii]))
    if K['src'] == 'd5d93879': # боковые стёкла кабины и задние огни
        for key, col, rme in (('glass', (12, 14, 16), (0, 20, 0)), ('red', (176, 16, 18), (0, 40, 0))): swatch(key, col, rme)
        for s in (1, -1):
            q = np.array([(s * .635, 1.08, .43), (s * .635, 1.08, 1.33), (s * .575, 1.6, .98), (s * .585, 1.6, .43)]); GL.append([q, np.tile([s, .1, 0.], (4, 1)), np.tile(sw['glass'], (4, 1)), np.array([[0, 1, 2], [0, 2, 3]])])
            if not K.get('van'): q = np.array([(s * .42, .5, -L0 / 2 + .01), (s * .58, .5, -L0 / 2 + .01), (s * .58, .58, -L0 / 2 + .01), (s * .42, .58, -L0 / 2 + .01)]); OP.append([q, np.tile([0, 0, -1.], (4, 1)), np.tile(sw['red'], (4, 1)), np.array([[0, 1, 2], [0, 2, 3]])])
    if K.get('van'): # кузов вместо открытого борта
        for key, col, rme in (('paint', (240, 240, 240), (255, 76, 0)), ('dark', (26, 27, 29), (0, 150, 0)), ('amber', (214, 110, 14), (0, 40, 0)), ('line', (58, 60, 63), (0, 150, 0))): swatch(key, col, rme)
        b = cat(B); z = b[0][b[3]]; hi = z[..., 1].max(1); cabz = z[..., 2].min(1)[hi > 1.45].min(); behind = (z[..., 2].mean(1) < cabz - .005) & (z[..., 1].min(1) > .4); b[3] = b[3][~behind]; B = [b]; wz = wheels[2][0][2]; v = van_box(sw, cabz + .03, K['dim'], wz, R0); B += v['paint'] + v['dark'] + v['line']; GL += v['glass']; OP += v['red'] + v['amber']; print('кабина до', cabz, 'ось', wz)
    BB, GG, OO = cat(B), cat(GL), cat(OP); blob = b''; mesh = []
    def put(kind, ms, at=(0, 0, 0)):
        global blob
        P, N, V, I = cat(ms); u, inv = np.unique(np.round(np.concatenate([P, N * .05, V], 1), 5), axis=0, return_inverse=True); ix = np.zeros(len(u), int); ix[inv.reshape(-1)] = np.arange(len(P)); used = np.unique(inv.reshape(-1)[I]); mp = np.zeros(len(u), int); mp[used] = np.arange(len(used)); I = mp[inv.reshape(-1)[I]]; ix = ix[used]; P, N, V = P[ix] - at, N[ix], V[ix]
        a = P.min(0); e = (P.max(0) - a).max() + 1e-6; pk = np.round((P - a) / e * 65535).astype('<u2'); nk = np.round(np.clip(N, -1, 1) * 127).astype('i1'); va = V.min(0); ve = (V.max(0) - va).max() + 1e-6; vk = np.round((V - va) / ve * 65535).astype('<u2'); assert len(P) < 65536
        mesh.append(dict(k=kind, n=len(P), i=I.size, a=[round(float(x), 5) for x in a], e=round(float(e), 6), va=[round(float(x), 6) for x in va], ve=round(float(ve), 6), at=[round(float(x), 4) for x in (0, 0, 0)])); r = pk.tobytes() + vk.tobytes() + nk.tobytes(); r += b'\0' * (-len(r) % 2) + I.astype('<u2').tobytes(); r += b'\0' * (-len(r) % 4); blob += r
    put('body', [BB]); put('glass', [GG]); put('optics', [OO])
    for ct, m in wheels: put('wheel', [m]); mesh[-1]['at'] = [round(float(x), 4) for x in ct]
    put('lo', [coarse([BB], .085)]); put('wlo', [coarse([[m[0] + ct, m[1], m[2], m[3]] for ct, m in wheels], .11)])
    tri = BB[0][BB[3]]; used = BB[0][np.unique(BB[3])]; allp = np.concatenate([used, OO[0][np.unique(OO[3])]])
    def ray(x, y, sgn):
        a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]; d = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1]); d = np.where(abs(d) < 1e-9, 1e9, d); u = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / d; v = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / d; ok = (u >= 0) & (v >= 0) & (u + v <= 1); z = (u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c[:, 2])[ok]; return float((z * sgn).max() * sgn) if len(z) else 0.
    prof = []
    for z in np.arange(used[:, 2].min() + .02, used[:, 2].max(), .1):
        ys = [0]
        for T3 in (tri, GG[0][GG[3]]):
            a, b, c = T3[:, 0], T3[:, 1], T3[:, 2]; x = .05; d = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2]); d = np.where(abs(d) < 1e-9, 1e9, d); u = ((b[:, 2] - c[:, 2]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (z - c[:, 2])) / d; v = ((c[:, 2] - a[:, 2]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (z - c[:, 2])) / d; ok = (u >= 0) & (v >= 0) & (u + v <= 1); ys += list((u * a[:, 1] + v * b[:, 1] + (1 - u - v) * c[:, 1])[ok])
        prof.append([round(float(z), 2), round(float(max(ys)), 3)])
    op = OO[0][np.unique(OO[3])]; gp = GG[0][np.unique(GG[3])]; tl = op[op[:, 2] < op[:, 2].min() + .5]; hd = op[op[:, 2] > op[:, 2].max() - .45]; e = hd[abs(hd[:, 0]) > .55 * abs(hd[:, 0]).max()]; e = e[e[:, 1] >= np.median(e[:, 1]) - .06]; r3 = lambda q: [round(float(v), 3) for v in q]
    INFO[cid] = dict(L=round(float(np.ptp(allp[:, 2])), 3), W=W0, H=round(float(used[:, 1].max()), 3), R=R0, base=round(float(wheels[0][0][2] - wheels[2][0][2]), 3), glass=[round(float(x), 2) for x in (gp[:, 2].min(), gp[:, 2].max(), gp[:, 1].min(), gp[:, 1].max())], prof=prof, mesh=mesh, plate={y: [round(min((ray(x, y, 1) for x in (-.22, 0, .22)), key=lambda v: -v), 3), round(min(ray(x, y, -1) for x in (-.22, 0, .22)), 3)] for y in (.35, .42, .5, .6, .7, .8, .9)}, tail=r3((abs(tl[:, 0]).max(), tl[:, 1].mean(), tl[:, 2].min())), head=r3((abs(e[:, 0]).mean(), e[:, 1].mean(), e[:, 2].max())), tris=int(sum(m['i'] for m in mesh if 'lo' not in m['k']) / 3), lo=int(sum(m['i'] for m in mesh if 'lo' in m['k']) / 3))
    open(f'{OUT}/{cid}.bin', 'wb').write(blob); C.save(f'{OUT}/{cid}-c.webp', quality=88, method=6); X.save(f'{OUT}/{cid}-m.webp', quality=80, method=6); i = INFO[cid]; print(cid, 'растяжение', np.round(S / S.mean(), 3), 'база', i['base'], 'нужно', B0, 'L', i['L'], 'H', i['H'], 'tris', i['tris'], i['lo'], 'tail', i['tail'], 'head', i['head'], (AW, AH), len(blob))
json.dump(INFO, open(f'{OUT}/cars.json', 'w'), separators=(',', ':'))
