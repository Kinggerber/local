#!/usr/bin/env python3
"""Машины Local из открытых наборов Comrade1280 и Daniel Zhabotinsky (CC BY 4.0, см. public/autos/NOTICE.md).
Вход: папка с pass.glb, civil.glb, 7fd6e157.glb, 3be03b6a.glb. Выход: public/autos/<id>.bin (сетки), <id>-c.webp (цвет), <id>-m.webp (краска, шероховатость, металл), cars.json (размеры).
Запуск: python3 tools/build-autos.py ПАПКА_С_GLB public/autos"""
import json, struct, sys, io, os, math
import numpy as np
from PIL import Image
from scipy import ndimage as nd
SRC, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
# id: файл, начало имени узла кузова, оттенок краски (None — серая краска, определяется по карте блеска), цвет не меняется — 'keep'
CARS = {
    'lochin': ('7fd6e157', None, 'atlas'), 'yukchi': ('3be03b6a', None, 'atlas'), 'turna': ('pass', 'Sedan Body', 'hue'), 'laylak': ('pass', 'Wagon Body', 'hue'), 'chaqqon': ('pass', 'Hatchback Body', 'hue'), 'chumchuq': ('pass', 'Compact Body', 'hue'), 'shunqor': ('pass', 'Coupe Body', 'hue'),
    'karvon': ('pass', 'minivan body', 'hue'), 'qarchigay': ('pass', 'Sport body', 'hue'), 'qoplon': ('pass', 'Pickup Body', 'hue'), 'burgut': ('pass', 'SUV Body', 'dark'), 'yolbars': ('pass', 'Offroad Body', 'hue'),
    'taxi': ('civil', 'taxi', 'hue'), 'police': ('civil', 'police_sedan', 'gray'), 'bus': ('civil', 'citybus', 'hue'), 'van': ('civil', 'postvan', 'hue2'), 'truck': ('civil', 'garbage_truck', 'hue'),
}
CT = {5121: ('u1', 1), 5123: ('<u2', 2), 5125: ('<u4', 4), 5126: ('<f4', 4), 5122: ('<i2', 2), 5120: ('i1', 1)}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
class Glb:
    def __init__(s, path):
        b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; s.j = json.loads(b[20:20 + n]); s.b = b[28 + n:]; s.world = {}
        def walk(i, M):
            q = s.j['nodes'][i]
            if 'matrix' in q: L = np.array(q['matrix'], float).reshape(4, 4).T
            else:
                L = np.eye(4); x, y, z, w = q.get('rotation', [0, 0, 0, 1]); sc = q.get('scale', [1, 1, 1])
                L[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * sc; L[:3, 3] = q.get('translation', [0, 0, 0])
            s.world[i] = M @ L
            for c in q.get('children', []): walk(c, s.world[i])
        for r in s.j['scenes'][s.j.get('scene', 0)]['nodes']: walk(r, np.eye(4))
    def acc(s, i):
        a = s.j['accessors'][i]; v = s.j['bufferViews'][a['bufferView']]; t, z = CT[a['componentType']]; n = NC[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', z * n)
        if st == z * n: return np.frombuffer(s.b, t, a['count'] * n, o).reshape(-1, n)
        return np.stack([np.frombuffer(s.b, t, n, o + k * st) for k in range(a['count'])])
    def img(s, m, key):
        q = s.j['materials'][m]; p = q.get('pbrMetallicRoughness', {}); t = p.get({'c': 'baseColorTexture', 'm': 'metallicRoughnessTexture'}[key])
        if not t: return None
        v = s.j['bufferViews'][s.j['images'][s.j['textures'][t['index']]['source']]['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(s.b[o:o + v['byteLength']]))
    def under(s, i): # все сетки под узлом: (имя материала, номер, точки, нормали, uv, треугольники)
        out = []; q = s.j['nodes'][i]
        if 'mesh' in q:
            M = s.world[i]; N = np.linalg.inv(M[:3, :3]).T
            for p in s.j['meshes'][q['mesh']]['primitives']:
                P = s.acc(p['attributes']['POSITION']) @ M[:3, :3].T + M[:3, 3]; n = s.acc(p['attributes']['NORMAL']) @ N.T; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; uv = s.acc(p['attributes']['TEXCOORD_0']) if 'TEXCOORD_0' in p['attributes'] else np.zeros((len(P), 2)); I = s.acc(p['indices']).reshape(-1, 3).astype(int)
                if np.linalg.det(M[:3, :3]) < 0: I = I[:, ::-1]
                out.append([s.j['materials'][p['material']]['name'], p['material'], P, n, uv, I])
        for c in q.get('children', []): out += s.under(c)
        return out
G = {k: Glb(f'{SRC}/{k}.glb') for k in ('pass', 'civil', '7fd6e157', '3be03b6a')}
# модели Daniel Zhabotinsky (CC BY 4.0): много материалов → один атлас. Масштаб в метры, поворот «нос вперёд», роли материалов
ATLAS = {'7fd6e157': (4.45 / 171.3, 'solar_body', ['solar_bottom', 'solar_headlights', 'solar_tier'], {'glass': ['solar_glass'], 'optics': ['solar_headlights']}, 'wheels'), '3be03b6a': (6.6 / 249, 'BODY', ['BOTTOM', 'LIGHT', 'TIRE', 'material'], {'glass': ['GLASS'], 'optics': ['LIGHT', 'LIGHTS_GLASS']}, 'wheel_')}
def atlas(g, src): # → список сеток в тех же полях, текстура цвета и карта (краска, шероховатость, металл)
    k, paint, tiles, roles, wh = ATLAS[src]; T = 512; W = T * 2 if len(tiles) < 4 else T * 3; C = Image.new('RGB', (W, T * 2), '#000'); X = Image.new('RGB', (W, T * 2), (0, 190, 0)); at = {}; swatch = {}
    for n, name in enumerate(tiles):
        m = next(i for i, q in enumerate(g.j['materials']) if q['name'] == name); C.paste(g.img(m, 'c').convert('RGB').resize((T, T), Image.LANCZOS), ((n % (W // T)) * T, n // (W // T) * T)); at[name] = (n % (W // T) * T, n // (W // T) * T); me = {'material': (0, 70, 230), 'TIRE': (0, 215, 0), 'solar_tier': (0, 215, 0)}.get(name, (0, 120, 40)); X.paste(me, (*at[name], at[name][0] + T, at[name][1] + T))
    at['LIGHTS_GLASS'] = at.get('LIGHT'); sx, sy = W - T, T; n = 0; out = {'B': [], 'glass': [], 'optics': [], 'W': []}
    nodes = {}
    def walk(i, top):
        q = g.j['nodes'][i]; nm = q.get('name', ''); here = top or ('W' if nm.startswith(wh) else None)
        if 'mesh' in q: nodes[i] = here
        for c in q.get('children', []): walk(c, here)
    for r in g.j['scenes'][0]['nodes']: walk(r, None)
    for i, wheel in nodes.items():
        ch = g.j['nodes'][i].pop('children', None)
        for name, mi, P, N, uv, I in g.under(i):
            P = P * k; q = g.j['materials'][mi]
            if wheel and name == 'solar_bottom': name = 'rim'
            if name in at and at[name]:
                f = np.floor(uv[I].mean(1)); u = np.clip(uv[I] - f[:, None], .004, .996).reshape(-1, 2); P, N, I = P[I].reshape(-1, 3), N[I].reshape(-1, 3), np.arange(I.size).reshape(-1, 3); uv = (np.array(at[name]) + u * T) / [W, T * 2]
            else:
                if name not in swatch:
                    c = q['pbrMetallicRoughness'].get('baseColorFactor', [1, 1, 1, 1])[:3]; a, b = sx + n % 4 * 128, sy + n // 4 * 128; n += 1; col = (242, 242, 242) if name == paint else (168, 172, 176) if name == 'rim' else tuple(int(max(.012, x) ** (1 / 2.2) * 255) for x in c); C.paste(col, (a, b, a + 128, b + 128)); X.paste((255, 76, 0) if name == paint else (0, 80, 225) if name == 'rim' else (0, 200 if name.endswith('VOID') or name.endswith('void') else 110, 180 if name == 'METALL' else 0), (a, b, a + 128, b + 128)); swatch[name] = ((a + 64) / W, (b + 64) / (T * 2))
                uv = np.tile(swatch[name], (len(P), 1))
            role = 'W' if wheel else next((r for r, l in roles.items() if name in l), 'B'); out[role].append([name, mi, P, N, uv, I])
    cat = lambda L: [L[0][0], L[0][1], np.concatenate([m[2] for m in L]), np.concatenate([m[3] for m in L]), np.concatenate([m[4] for m in L]), np.concatenate([m[5] + sum(len(q[2]) for q in L[:n]) for n, m in enumerate(L)])]
    w = cat(out['W']); c = w[2][w[5]].mean(1); mid = w[2].min(0) / 2 + w[2].max(0) / 2; W4 = [[w[:5] + [w[5][((c[:, 0] > mid[0]) == a) & ((c[:, 2] > mid[2]) == b)]]] for a in (0, 1) for b in (0, 1)]
    return cat(out['B']), [cat(out['glass'])], [cat(out['optics'])], W4, C, X
def coarse(ms, q): # дальний вид: вершины сливаются по ячейкам
    P, N, V, I, k = [], [], [], [], 0
    for a, b, c, i in ms: P.append(a); N.append(b); V.append(c); I.append(i + k); k += len(a)
    P, N, V, I = map(np.concatenate, (P, N, V, I)); _, w, n = np.unique(np.concatenate([np.round(P / q), np.round(V * 14), np.round(N * .8)], 1).astype(int), axis=0, return_inverse=True, return_counts=True); w = w.reshape(-1); f = lambda A: np.stack([np.bincount(w, A[:, j]) / n for j in range(A.shape[1])], 1)
    J = w[I]; pk = np.unique(np.round(P / q).astype(int), axis=0, return_inverse=True)[1].reshape(-1)[I]; ok = (pk[:, 0] != pk[:, 1]) & (pk[:, 1] != pk[:, 2]) & (pk[:, 0] != pk[:, 2]); return [f(P), f(N) / (np.linalg.norm(f(N), axis=1, keepdims=True) + 1e-9), f(V), J[ok]]
def parts(I, P): # связные куски сетки (по совпавшим точкам)
    _, w = np.unique(np.round(P * 2000).astype(int), axis=0, return_inverse=True); w = w.reshape(-1); T = w[I]; par = np.arange(w.max() + 1)
    def f(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for a, b, c in T: par[f(a)] = f(b); par[f(b)] = f(c)
    return np.array([f(a) for a in T[:, 0]])
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)
def skin(base, mr, how, size): # отделяем краску от чёрного пластика и хрома, тени оставляем
    C = np.asarray(base.convert('RGB')).astype(float) / 255; R = np.asarray(mr.convert('RGB').resize(base.size)).astype(float) / 255 if mr else np.dstack([C[..., 0] * 0, C[..., 0] * 0 + .4, C[..., 0] * 0]); mx = C.max(2); mn = C.min(2)
    if how[:3] == 'hue':
        import colorsys; S = (mx - mn) / (mx + 1e-6); hot = (S > .3) & (mx > .12); h = np.zeros_like(mx); d = mx - mn + 1e-9
        r, g, b = C[..., 0], C[..., 1], C[..., 2]; h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6
        H = np.histogram(h[hot], 72, (0, 1))[0]; k = (H.argmax() + .5) / 72; dh = np.abs((h - k + .5) % 1 - .5); M = np.clip((S - .14) / .14, 0, 1) * (dh < .075) * (mx > .03); two = None
        if how == 'hue2': H[max(0, H.argmax() - 6):H.argmax() + 7] = 0; k2 = (H.argmax() + .5) / 72; two = (np.abs((h - k2 + .5) % 1 - .5) < .06) & (S > .3) & (mx > .1); M = np.maximum(M, two)
    else: two = None; M = ((R[..., 1] < .2) & (R[..., 2] < .5) & (mn > (.02 if how == 'dark' else .045)) & (mx - mn < .1)).astype(float)
    M = nd.median_filter(M, 5); L = lin(C); hi = M > .5; ref = np.percentile(L[hi].mean(1), 97); v = np.clip(L.mean(2) / ref, 0, 1.4)
    if two is not None: v = np.where(two, np.clip(L.mean(2) / np.percentile(L[two].mean(1), 60), 0, 1.2), v)
    w = nd.gaussian_filter(hi.astype(float), 14) + 1e-6; low = nd.gaussian_filter(v * hi, 14) / w; near = nd.gaussian_filter(v * hi, 1) / (nd.gaussian_filter(hi.astype(float), 1) + 1e-6); sh = np.clip(near / np.maximum(low, 1e-3), 0, 1.12) * (np.clip(low, .004, 1) ** (.02 if how in ('gray', 'dark') else .16)) # крупные запечённые тени ослабляем — свет считает игра, швы и щели остаются
    O = C * (1 - M[..., None]) + srgb(np.clip(sh * .92, 0, 1))[..., None] * M[..., None]
    X = np.dstack([M, np.where(hi, .3, np.clip(R[..., 1], .12, .95)), np.where(hi, 0, R[..., 2] * (mx > .1))])
    to = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')).resize((size, size), Image.LANCZOS)
    return to(O), to(X)
optics = None; INFO = {}
for cid, (src, name, how) in CARS.items():
    g = G[src]
    if how == 'atlas': B, GL, OP, W0, AC, AX = atlas(g, src); L = []
    else: node = next(i for i, q in enumerate(g.j['nodes']) if q.get('name') == name and i in g.world); L = [m for m in g.under(node)]
    if how != 'atlas': B = [m for m in L if 'glass' not in m[0].lower() and 'optic' not in m[0].lower() and 'decal' not in m[0].lower()][0]; GL = [m for m in L if 'glass' in m[0].lower()]; OP = [m for m in L if 'optic' in m[0].lower()]
    W = []
    if how == 'atlas': W = W0
    elif src == 'pass':
        c = (B[2].min(0) + B[2].max(0)) / 2; ws = [i for i, q in enumerate(g.j['nodes']) if q.get('name', '').startswith('Wheel_') and 'children' in q and i in g.world]; ws.sort(key=lambda i: np.hypot(*(np.concatenate([m[2] for m in g.under(i)]).mean(0) - c)[[0, 2]])); ws = ws[:4]
        for i in ws: W.append(g.under(i))
    else: # колёса — куски кузова, которые стоят на земле, и всё, что внутри них
        p = parts(B[5], B[2]); y0 = B[2][:, 1].min(); box = {k: (B[2][np.unique(B[5][p == k])].min(0), B[2][np.unique(B[5][p == k])].max(0)) for k in np.unique(p)}
        T = [k for k, (a, b) in box.items() if a[1] < y0 + .03 and .5 < b[1] - a[1] < 1.3 and max(b[0] - a[0], b[2] - a[2]) < 1.5]; used = np.zeros(len(p), bool); cl = []
        for k in T:
            a, b = box[k]; m = (a + b) / 2; hit = [q for q in cl if np.hypot(*(q[0] - m)[[0, 2]]) < .55]
            if hit: hit[0][1].append(k)
            else: cl.append([m, [k]])
        for m, ks in cl:
            a = np.min([box[k][0] for k in ks], 0) - .03; b = np.max([box[k][1] for k in ks], 0) + .03; sel = np.isin(p, [k for k, (u, v) in box.items() if (u >= a).all() and (v <= b).all()]); used |= sel; W.append([[B[0], B[1], B[2], B[3], B[4], B[5][sel]]])
        B[5] = B[5][~used]
    wc = np.array([(lambda q: (q.min(0) + q.max(0)) / 2)(np.concatenate([m[2][np.unique(m[5])] for m in w])) for w in W]); assert len(wc) in (4, 6), (cid, len(wc))
    o = wc.mean(0); 
    # ось машины — вдоль длинной стороны кузова, перёд — где нет красных фонарей
    q = B[2][np.unique(B[5])] - o; ev = np.linalg.eigh(np.cov(q[:, [0, 2]].T))[1][:, 1]; f = np.array([ev[0], 0, ev[1]])
    d = min((wc[i] - wc[j] for i in range(len(wc)) for j in range(len(wc)) if i != j), key=lambda d: abs(abs(np.dot(d / np.linalg.norm(d) * [1, 0, 1], f)) - 1)); d = d * [1, 0, 1]; d /= np.linalg.norm(d); f = d * np.sign(np.dot(d, f))
    im = np.asarray((AC if how == 'atlas' else g.img(OP[0][1], 'c')).convert('RGB')).astype(float); s = 0
    for m in OP:
        uv = m[4][m[5]].mean(1) % 1; px = im[(uv[:, 1] * (im.shape[0] - 1)).astype(int), (uv[:, 0] * (im.shape[1] - 1)).astype(int)]; red = (px[:, 0] > 60) & (px[:, 0] > 3 * px[:, 1]) & (px[:, 0] > 3 * px[:, 2]); s += ((m[2][m[5]].mean(1) - o)[red] @ f).sum()
    if (s > 0) != (cid in ('taxi', 'police', 'bus')): f = -f # у этих красные огни есть и спереди
    up = np.array([0, 1., 0]); r = np.cross(up, f); A = np.stack([r, up, f]); y0 = min(m[2][np.unique(m[5])][:, 1].min() for w in W for m in w); o[1] = y0; P0 = B[2][np.unique(B[5])]; t = (P0 - o) @ A.T; o = o + f * (t[:, 2].min() + t[:, 2].max()) / 2 + r * ((np.concatenate([m[2] for m in GL]) - o) @ r).mean() * 0
    loc = lambda m: [(m[2] - o) @ A.T, m[3] @ A.T, m[4], m[5]]
    blob = b''; mesh = []
    def put(kind, ms, at=(0, 0, 0)):
        global blob
        P, N, V, I, k = [], [], [], [], 0
        for a, b, c, i in ms:
            u, inv = np.unique(i, return_inverse=True); P.append(a[u] - at); N.append(b[u]); V.append(c[u]); I.append(inv.reshape(-1, 3) + k); k += len(u)
        P, N, V, I = map(np.concatenate, (P, N, V, I)); a = P.min(0); e = (P.max(0) - a).max() + 1e-6; pk = np.round((P - a) / e * 65535).astype('<u2'); nk = np.round(np.clip(N, -1, 1) * 127).astype('i1'); va = V.min(0); ve = (V.max(0) - va).max() + 1e-6; vk = np.round((V - va) / ve * 65535).astype('<u2'); assert len(P) < 65536
        mesh.append(dict(k=kind, n=len(P), i=I.size, a=[round(float(x), 5) for x in a], e=round(float(e), 6), va=[round(float(x), 6) for x in va], ve=round(float(ve), 6), at=[round(float(x), 4) for x in at])); raw = pk.tobytes() + vk.tobytes() + nk.tobytes(); raw += b'\0' * (-len(raw) % 2) + I.astype('<u2').tobytes(); raw += b'\0' * (-len(raw) % 4); blob += raw
    put('body', [loc(B)]); put('glass', [loc(m) for m in GL]); put('optics', [loc(m) for m in OP]); wl = []
    for w in W:
        ms = [loc(m) for m in w]; q = np.concatenate([m[0][np.unique(m[3])] for m in ms]); c = (q.min(0) + q.max(0)) / 2; wl.append((c, (q.max(0) - q.min(0))[1] / 2, ms, w))
    wl.sort(key=lambda q: (-round(q[0][2], 1), -q[0][0]))
    for c, _, ms, _ in wl: put('wheel', ms if src != 'pass' or len(ms) == 1 else ms[:1], c)
    put('lo', [coarse([loc(B)], .085)]); put('wlo', [coarse([m for w in wl for m in (w[2] if src != 'pass' else w[2][:1])], .11)])
    BP = loc(B)[0]; tri = BP[B[5]]; allp = np.concatenate([BP[np.unique(B[5])]] + [loc(m)[0] for m in OP])
    def ray(x, y, sgn): # где борт на высоте y — для номера
        a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]; d = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1]); d = np.where(abs(d) < 1e-9, 1e9, d); u = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / d; v = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / d; ok = (u >= 0) & (v >= 0) & (u + v <= 1); z = (u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c[:, 2])[ok]; return float((z * sgn).max() * sgn) if len(z) else 0.
    prof = []; # профиль по оси: высота верха
    for z in np.arange(BP[:, 2].min() + .02, BP[:, 2].max(), .1):
        a, b, c = tri[..., [0, 2]][:, 0], tri[..., [0, 2]][:, 1], tri[..., [0, 2]][:, 2]; ys = []
        for T3 in [tri] + [loc(m)[0][m[5]] for m in GL]:
            a, b, c = T3[:, 0], T3[:, 1], T3[:, 2]; x = .05; d = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2]); d = np.where(abs(d) < 1e-9, 1e9, d); u = ((b[:, 2] - c[:, 2]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (z - c[:, 2])) / d; v = ((c[:, 2] - a[:, 2]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (z - c[:, 2])) / d; ok = (u >= 0) & (v >= 0) & (u + v <= 1); ys += list((u * a[:, 1] + v * b[:, 1] + (1 - u - v) * c[:, 1])[ok])
        prof.append([round(float(z), 2), round(max(ys), 3) if ys else 0])
    yw = [q[0] for q in wl]; mirror = np.percentile(abs(BP[np.unique(B[5])][abs(BP[np.unique(B[5])][:, 1] - .6) < .15][:, 0]), 99); gp = np.concatenate([loc(m)[0][np.unique(m[5])] for m in GL])
    INFO[cid] = dict(L=round(float(allp[:, 2].max() - allp[:, 2].min()), 3), W=round(float(mirror * 2), 3), H=round(float(BP[np.unique(B[5])][:, 1].max()), 3), R=round(float(np.mean([q[1] for q in wl])), 4), base=round(float(yw[0][2] - yw[-1][2]), 3), glass=[round(float(x), 2) for x in (gp[:, 2].min(), gp[:, 2].max(), gp[:, 1].min(), gp[:, 1].max())], prof=prof, mesh=mesh,
        plate={y: [round(min((ray(x, y, 1) for x in (-.22, 0, .22)), key=lambda v: -v), 3), round(min(ray(x, y, -1) for x in (-.22, 0, .22)), 3)] for y in (.35, .42, .5, .6, .7, .8, .9)}, tail=[round(float(v), 3) for v in (lambda q: (abs(q[:, 0]).max(), q[:, 1].mean(), q[:, 2].min()))((lambda q: q[q[:, 2] < q[:, 2].min() + .5])(np.concatenate([loc(m)[0][np.unique(m[5])] for m in OP])))], head=[round(float(v), 3) for v in (lambda q: (lambda e: (abs(e[:, 0]).mean(), e[:, 1].mean(), e[:, 2].max()))((lambda e: e[e[:, 1] >= np.median(e[:, 1]) - .06])(q[abs(q[:, 0]) > .55 * abs(q[:, 0]).max()])))((lambda q: q[q[:, 2] > q[:, 2].max() - .45])(np.concatenate([loc(m)[0][np.unique(m[5])] for m in OP])))], tris=int(sum(m['i'] for m in mesh if 'lo' not in m['k']) / 3), lo=int(sum(m['i'] for m in mesh if 'lo' in m['k']) / 3))
    open(f'{OUT}/{cid}.bin', 'wb').write(blob); a, b = (AC, AX) if how == 'atlas' else skin(g.img(B[1], 'c'), g.img(B[1], 'm'), how, 1024); a.save(f'{OUT}/{cid}-c.webp', quality=88, method=6); b.save(f'{OUT}/{cid}-m.webp', quality=80, method=6)
    if src == 'pass':
        m = W[0][0][1]; c = g.img(m, 'c').convert('RGB').resize((512, 512), Image.LANCZOS); R = g.img(m, 'm').convert('RGB').resize((512, 512), Image.LANCZOS); R = np.asarray(R).copy(); R[..., 0] = 0; c.save(f'{OUT}/{cid}-wc.webp', quality=86, method=6); Image.fromarray(R).save(f'{OUT}/{cid}-wm.webp', quality=75, method=6)
    if optics is None and src == 'pass': optics = g.img(OP[0][1], 'c').convert('RGB'); optics.save(f'{OUT}/optics.webp', quality=84, method=6)
    i = INFO[cid]; print(cid, 'L', i['L'], 'W', i['W'], 'H', i['H'], 'R', i['R'], 'base', i['base'], 'glass', i['glass'], 'tris', i['tris'], i['lo'], 'wheels', len(wl), 'tail', i['tail'])
json.dump(INFO, open(f'{OUT}/cars.json', 'w'), separators=(',', ':'))
