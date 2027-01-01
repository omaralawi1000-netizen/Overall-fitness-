# squares.py <screenshot> [x,y,w,h ...] : is what lies behind the glass truly soft? Two numbers for every piece of glass WITHOUT words or drawings on it.
#   squares: straight little steps, up and down or side to side, in levels of 0 to 255. Soft glass has 0.2 to 0.7; a chip that reads the picture behind it
#            dot by dot has 0.8 to 2.5 (the OnePlus on 31 Dec: 1.39, drawn right 0.28).      detail: what is left of the sharp land, side to side.
# Without boxes: the free half of an opened page ("Your week"), at 1080x2412. For a card give the free box in it, in the picture's pixels, 60 wide and high at least.
import sys
import numpy as np
from PIL import Image


def mean(a, n, way):  # of every n dots in a row
    c = np.cumsum(np.insert(a, 0, 0, way), way)
    return (np.take(c, range(n, c.shape[way]), way) - np.take(c, range(0, c.shape[way] - n), way)) / n


def squares(a):
    out = []
    for b in (a, a.transpose(1, 0, 2)):
        s = mean(b, min(48, b.shape[0] // 2), 0)  # along the edge: the grain goes, a straight edge stays
        f = mean(s, 4, 1)
        near = f[:, 4:] - f[:, :-4]  # what changes from four dots to the next four
        g = mean(s, 16, 1)
        slope = (g[:, 16:] - g[:, :-16]) / 4  # what an even slope would give there
        o = (near.shape[1] - slope.shape[1]) // 2
        out.append(np.percentile(np.abs(near[:, o:o + slope.shape[1]] - slope).max(2), 99))
    return max(out)


def detail(a):
    g = a.mean(2)
    n = min(41, g.shape[1] // 3)
    k = np.ones(n) / n
    return (g - np.stack([np.convolve(r, k, 'same') for r in g]))[:, n // 2:-(n // 2)].std()


f, boxes = sys.argv[1], [tuple(map(int, b.split(','))) for b in sys.argv[2:]] or [(60, 1000, 960, 520), (60, 1560, 960, 520)]
im = np.asarray(Image.open(f).convert('RGB')).astype(float)
for x, y, w, h in boxes:
    a = im[y:y + h, x:x + w]
    print(f'{f.split("/")[-1]} {x},{y},{w},{h}: squares {squares(a):.2f}  detail {detail(a):.2f}')
