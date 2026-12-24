"""Draws the app's own glass (assets/glass/glass.agsl) on a computer, with the very compiler and renderer Android uses (Skia),
over a picture of the land from "pictures" (-Dfrost), and lays it beside the same glass drawn by the land itself.
  python glass.py <folder of pictures> <folder of the sketch's told values> <name> ...      (needs skia-python, pillow, numpy)"""
import json, os, re, sys
import numpy as np, skia
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '../../../src/native/modules/aven-home/android/src/main/assets/glass/glass.agsl')
common, *parts = open(SRC).read().split('//# ')
TEXT = {p.split(':')[0]: common + p.split('\n', 1)[1] for p in parts}; FX = {k: skia.RuntimeEffect.MakeForShader(v) for k, v in TEXT.items()}

def shader(name, values, behind):
    data = []   # as the source declares them, one after the other
    for kind, names in re.findall(r'^\s*uniform (float[234]?) ([^;]+);', TEXT[name].replace('; uniform', ';\nuniform'), re.M):
        for n in names.split(','):
            data.append(np.float32(values[n.strip().split('[')[0]]).ravel())
    return FX[name].makeShader(skia.Data.MakeWithCopy(np.concatenate(data).tobytes()), behind, 1)

def draw(folder, told, name):
    T = json.load(open(os.path.join(told, name + '.json')))['told']
    land = Image.open(os.path.join(folder, name + '.land.png')).convert('RGBA'); w, h = land.size
    sheet = skia.Image.open(os.path.join(folder, name + '.sheet.png')); behind = sheet.makeShader(skia.TileMode.kClamp, skia.TileMode.kClamp, skia.SamplingOptions(skia.FilterMode.kLinear))
    sw, sh, rw, rh = (w + 7) // 8, (h + 7) // 8, (w + 3) // 4, (h + 3) // 4; H = sheet.height()
    px = T['uGx'][1]; n = int(T['uHn'][0]); hb = np.array(T['uHb']).reshape(-1, 4)[:n]; hm = np.array(T['uHm']).reshape(-1, 4)[:n]; ht = np.array(T['uHt']).reshape(-1, 4)[:n]
    wide = [i for i in range(n) if ht[i][3] >= .5]; many = lambda a: np.concatenate([a[wide], np.zeros((12 - len(wide), 4))]).ravel()
    tint = np.concatenate([ht[:, :3], hm[:, 3:]], 1); state = np.stack([hm[:, 0], hm[:, 1], hm[:, 2], np.maximum(-ht[:, 3], 0)], 1); gl, gr, ga, gw = (T[k] for k in ('uGl', 'uGr', 'uGa', 'uGw'))
    common = dict(uSoft=[sw / w, sh / h, 0, sw], uRim=[rw / w, rh / h, sw + 2, rw], uDeep=[H - sh, sh, H - rh, rh], uPx=px, uDay=T['uGx'][0], uLamp=T['uGx'][2:], uCross=[0, 1, 0, 0],
                  uGlass=[T['uHz2'][1], T['uHz2'][2], T['uHz3'][0], T['uTop'][0]], uAir=T['uGlassSky'], uFinger=[*T['uTch'], 62 * px], uEdge=T['uHe'][0], uGrit=3 / 255)
    group = dict(uB=many(hb), uM=many(state), uT=many(tint), uN=float(len(wide)), uPill=T['uPl'], uPillM=T['uPm'], uBar=gl[:4], uCoach=gl[4:8], uLens=gl[12:16], uBarR=[gr[0], gr[1], gr[3], ga[3]], uBarA=[ga[0], ga[1], gw[0], gw[1]], uDark=.13)
    s = skia.Surface(w, h); c = s.getCanvas(); c.drawImage(skia.Image.fromarray(np.array(land), colorType=skia.kRGBA_8888_ColorType), 0, 0)
    full = skia.Rect.MakeWH(w, h); paint = lambda sh: skia.Paint(Shader=sh)
    c.save(); pad = lambda a: np.concatenate([a, np.zeros((12 - n, 4))]).ravel(); every = np.concatenate([state[:, :3], np.minimum(np.maximum(ht[:, 3:], 0), 1)], 1)
    c.drawRect(full, paint(shader('shade', {**common, **group, 'uB': pad(hb), 'uM': pad(every), 'uN': float(n)}, behind)))
    if T['uPm'][1] > .5: c.drawRect(full, paint(shader('many', {**common, **group}, behind)))
    for i in range(n):
        if T['uPm'][1] > .5 and i in wide: continue
        c.drawRect(full, paint(shader('one', {**common, 'uBox': hb[i], 'uIs': state[i], 'uTint': tint[i], 'uKind': 0. if i in wide else 1.}, behind)))
    c.drawRect(full, paint(shader('bar', {**common, **group}, behind))); c.restore()
    return Image.fromarray(s.makeImageSnapshot().toarray(colorType=skia.kRGBA_8888_ColorType)).convert('RGB')

if __name__ == '__main__':
    folder, told, *names = sys.argv[1:]
    for name in names:
        a = draw(folder, told, name); a.save(os.path.join(folder, name + '.agsl.png')); b = Image.open(os.path.join(folder, name + '.png')).convert('RGB')
        d = np.abs(np.asarray(a).astype(np.int16) - np.asarray(b)); m = d.max(2); print(name, 'mean', d.mean((0, 1)).round(2), 'p99', np.percentile(m, 99), 'over 12:', round(float((m > 12).mean() * 100), 3), '%')
