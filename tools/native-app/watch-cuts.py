"""The watch's bottom button on its way from one into two, as paths for src/watch (res/raw/cuts.txt). Needs shapely.
   python3 tools/native-app/watch-cuts.py > src/watch/app/src/main/res/raw/cuts.txt"""
from shapely.geometry import Point, box

DISC = Point(240, 240).buffer(231, quad_segs=96)
STEPS = 16


def soft(g, r):
    return g.buffer(-r, quad_segs=16).buffer(r, quad_segs=16) if r > .5 else g


def path(name, g):
    print(name, 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in g.simplify(.08).exterior.coords) + 'Z')


path('top', soft(Point(240, 240).buffer(222, quad_segs=96) & box(0, 0, 480, 98), 30))
for i in range(STEPS + 1):
    h = i / STEPS
    whole = soft(DISC & box(0, 366 - 7 * h, 480, 480), 30)
    if i == 0:
        path('full', whole)
    path(f'left{i}', soft(whole & box(0, 0, 240.6 - 5.6 * h, 480), 26 * h))
    path(f'right{i}', soft(whole & box(239.4 + 5.6 * h, 0, 480, 480), 26 * h))
