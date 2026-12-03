"""Makes the stand-in wallpapers for the phone app's home: a calm mountain view at morning, day and evening, each with
a blurred copy.

A stand-in only, until Omar's own wallpaper is ready (his yes, 3 Dec: "Yes, you can use a wallpaper"). Drawn here from
maths, so there is nothing to license. The sky stays empty in the top half so the brief reads over it. The blurred copy
is what the page fades to as the widgets scroll up ("that wallpaper blurs and moves back a little"): fading between two
pictures costs nothing per frame, where blurring live while the picture moves would. Soft gradients band on phone
screens, so a little noise is mixed in.

Run: python tools/native-app/stand-in-sky.py  (writes src/native/assets/sky-*.jpg)
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

W, H = 1080, 2400
OUT = Path(__file__).resolve().parents[2] / "src" / "native" / "assets"

# stops: sky gradient (0 top .. 1 bottom); sun: (x, y, radius px, colour, glow); ridges: far to near, (base height as
# share of H, colour); haze: colour the far ridges fade towards.
SKIES = {
    "morning": {
        "stops": [(0.0, "#93AEDA"), (0.5, "#D6D0E4"), (0.75, "#F4CDB2"), (1.0, "#F7DCC6")],
        "sun": (0.72, 0.6, 46, "#FFF1DC", "#FFD8B0"),
        "ridges": [(0.62, "#B8B4D0"), (0.69, "#8F8DB5"), (0.77, "#6B6A97"), (0.86, "#4A4A75")],
    },
    "day": {
        "stops": [(0.0, "#6F9FDC"), (0.55, "#B6D0EE"), (1.0, "#E4EDF7")],
        "sun": (0.78, 0.135, 36, "#FFFFFF", "#F4F8FF"),  # top right, clear of the brief
        "ridges": [(0.6, "#A9C0DA"), (0.68, "#7F9CBF"), (0.76, "#5B7BA0"), (0.86, "#3E5B7E")],
    },
    "evening": {
        "stops": [(0.0, "#1C2752"), (0.45, "#4F4A8A"), (0.66, "#B9809A"), (0.8, "#EFAA88"), (1.0, "#F4BE96")],
        "sun": (0.35, 0.645, 54, "#FFE2B8", "#FFB58A"),
        "ridges": [(0.64, "#8E6F98"), (0.71, "#634F80"), (0.79, "#3F3463"), (0.88, "#241E42")],
    },
}


def rgb(h: str) -> np.ndarray:
    return np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)


def ridge(seed: int, base: float) -> np.ndarray:
    """A mountain line: the height (in px from the top) at every column."""
    rng = np.random.default_rng(seed)
    x = np.linspace(0, 1, W)
    y = np.zeros(W)
    for k, amp in [(1.3, 0.05), (2.7, 0.025), (6.1, 0.012), (13.0, 0.005)]:
        y += amp * np.sin(2 * np.pi * (k * x + rng.random()))
    return (base + y) * H


def sky(spec: dict, seed: int) -> Image.Image:
    y = np.linspace(0, 1, H)
    pos = [p for p, _ in spec["stops"]]
    cols = np.stack([rgb(c) for _, c in spec["stops"]])
    grad = np.stack([np.interp(y, pos, cols[:, k]) for k in range(3)], axis=1)
    img = np.repeat(grad[:, None, :], W, axis=1)
    yy, xx = np.mgrid[0:H, 0:W]

    sx, sy, r, core, glow = spec["sun"]
    d = np.sqrt((xx - sx * W) ** 2 + (yy - sy * H) ** 2)
    g = (0.55 * np.exp(-((d / (r * 7)) ** 2)))[..., None]
    img = img * (1 - g) + rgb(glow) * g
    disc = np.clip((r - d) / 2.0 + 0.5, 0, 1)[..., None]  # a crisp, anti-aliased edge
    img = img * (1 - disc) + rgb(core) * disc

    for i, (base, col) in enumerate(spec["ridges"]):
        top = ridge(seed * 10 + i, base)[None, :]
        cover = np.clip(yy - top + 0.5, 0, 1)[..., None]  # anti-aliased ridge line
        shade = (np.clip((yy - top) / (H * 0.25), 0, 1) * 0.12)[..., None]  # darker lower down the slope
        img = img * (1 - cover) + (rgb(col) * (1 - shade)) * cover

    img += np.random.default_rng(seed).normal(0, 1.4, img.shape)
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for i, (name, spec) in enumerate(SKIES.items()):
        im = sky(spec, i + 3)
        im.save(OUT / f"sky-{name}.jpg", quality=90, optimize=True)
        blurred = im.filter(ImageFilter.GaussianBlur(40))
        noise = np.random.default_rng(i).normal(0, 1.4, (H, W, 3))
        blurred = Image.fromarray(np.clip(np.asarray(blurred, dtype=np.float64) + noise, 0, 255).astype(np.uint8))
        blurred.save(OUT / f"sky-{name}-blur.jpg", quality=90, optimize=True)
        print(name, (OUT / f"sky-{name}.jpg").stat().st_size // 1024, "KB")
