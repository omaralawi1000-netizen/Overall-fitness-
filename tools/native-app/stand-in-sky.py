"""Makes the stand-in wallpapers for the phone app's home: a calm mountain view at morning, day and evening, each with
a blurred copy.

A stand-in only, until Omar's own wallpaper is ready (his yes, 3 Dec: "Yes, you can use a wallpaper"). Drawn here from
maths, so there is nothing to license. The sky stays empty in the top half so the brief reads over it. The blurred copy
is what the page fades to as the widgets scroll up ("that wallpaper blurs and moves back a little"): fading between two
pictures costs nothing per frame, where blurring live while the picture moves would. Soft gradients band on phone
screens, so a little noise is mixed in.

Second pass (3 Dec, after "it doesn't look great at all"): drawn at the phone's own size (1440 x 3120, the S26 Ultra),
with depth: far ridges fade into the sky, mist lies in the valleys, ridge lines are rougher and catch the light on
their crests, and the sun has a soft bloom instead of a flat disc.

Run: python tools/native-app/stand-in-sky.py  (writes src/native/assets/sky-*.jpg)
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

W, H = 1440, 3120
OUT = Path(__file__).resolve().parents[2] / "src" / "native" / "assets"

# stops: sky gradient (0 top .. 1 bottom); sun: (x, y as shares, radius px, core colour, glow colour);
# ridges: far to near, (base height as share of H, colour); haze: the colour the far ridges and the mist fade towards;
# rim: the light on the crests.
SKIES = {
    "morning": {
        "stops": [(0.0, "#8EA8D8"), (0.42, "#C9C6E2"), (0.62, "#EECFC0"), (0.8, "#F6D6BC"), (1.0, "#F2CDB4")],
        "sun": (0.74, 0.585, 54, "#FFF6E8", "#FFD9B4"),
        "ridges": [(0.6, "#B9B3D2"), (0.665, "#9C97C0"), (0.735, "#7774A3"), (0.81, "#55537F"), (0.9, "#3A385E")],
        "haze": "#EBD3D0",
        "rim": "#FFE6CC",
    },
    "day": {
        "stops": [(0.0, "#5E93D8"), (0.4, "#93B9E8"), (0.7, "#C9DDF3"), (1.0, "#E6EFF8")],
        "sun": (0.8, 0.13, 40, "#FFFFFF", "#EEF5FF"),  # top right, clear of the brief
        "ridges": [(0.58, "#AFC6DF"), (0.65, "#8FA9CB"), (0.725, "#6C8BB2"), (0.8, "#4E6C93"), (0.89, "#344E70")],
        "haze": "#D9E6F4",
        "rim": "#F4F9FF",
    },
    "evening": {
        "stops": [(0.0, "#17204A"), (0.36, "#3F3F80"), (0.56, "#8C6A9C"), (0.72, "#E09A88"), (0.86, "#F4B48E"), (1.0, "#F2BC98")],
        "sun": (0.34, 0.632, 62, "#FFEFD2", "#FFB283"),
        "ridges": [(0.62, "#93739C"), (0.685, "#73598A"), (0.755, "#523F70"), (0.83, "#352B55"), (0.91, "#211B3C")],
        "haze": "#D79A95",
        "rim": "#FFC99E",
    },
}


def rgb(h: str) -> np.ndarray:
    return np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)


def ridge(rng: np.random.Generator, base: float, rough: float) -> np.ndarray:
    """A mountain line: the height (in px from the top) at every column. Big swells plus finer, rockier detail."""
    x = np.linspace(0, 1, W)
    y = np.zeros(W)
    for k, amp in [(1.1, 0.038), (2.3, 0.024), (4.9, 0.014), (9.7, 0.007), (21.0, 0.003 * rough), (47.0, 0.0014 * rough)]:
        y += amp * np.sin(2 * np.pi * (k * x + rng.random()))
    # sharpen the peaks a little: mountains are pointed on top and wide at the foot
    y = y - 0.35 * np.abs(y - y.mean())
    return (base + y) * H


def soft_noise(rng: np.random.Generator, scale: int) -> np.ndarray:
    """Smooth low-frequency noise in 0..1 at full size, for mist and slope texture."""
    small = rng.random((H // scale + 2, W // scale + 2))
    im = Image.fromarray((small * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)
    return np.asarray(im, dtype=np.float64) / 255.0


def sky(spec: dict, seed: int) -> Image.Image:
    rng = np.random.default_rng(seed)
    y = np.linspace(0, 1, H)
    pos = [p for p, _ in spec["stops"]]
    cols = np.stack([rgb(c) for _, c in spec["stops"]])
    grad = np.stack([np.interp(y, pos, cols[:, k]) for k in range(3)], axis=1)
    img = np.repeat(grad[:, None, :], W, axis=1)
    yy, xx = np.mgrid[0:H, 0:W]

    # the sun: a wide bloom, a closer glow and a soft-edged core
    sx, sy, r, core, glow = spec["sun"]
    d = np.sqrt((xx - sx * W) ** 2 + (yy - sy * H) ** 2)
    for spread, strength in [(r * 14, 0.28), (r * 5, 0.42)]:
        g = (strength * np.exp(-((d / spread) ** 2)))[..., None]
        img = img * (1 - g) + rgb(glow) * g
    disc = np.clip((r - d) / 3.0 + 0.5, 0, 1)[..., None]
    img = img * (1 - disc) + rgb(core) * disc

    haze, rim = rgb(spec["haze"]), rgb(spec["rim"])
    mist_tex = soft_noise(rng, 90)
    slope_tex = soft_noise(rng, 40)
    n = len(spec["ridges"])
    for i, (base, col) in enumerate(spec["ridges"]):
        depth = i / (n - 1)  # 0 far .. 1 near
        top = ridge(rng, base, rough=0.6 + depth)[None, :]
        below = yy - top
        cover = np.clip(below + 0.5, 0, 1)[..., None]  # anti-aliased ridge line
        c = rgb(col)
        # far ridges fade into the haze; every slope darkens lower down and carries a faint rock texture
        c_top = c * (1 - 0.35 * (1 - depth)) + haze * 0.35 * (1 - depth)
        fall = np.clip(below / (H * 0.22), 0, 1)[..., None]
        face = c_top[None, None, :] * (1 - 0.16 * fall) * (0.985 + 0.03 * slope_tex[..., None])
        # the crest catches the light: a thin bright line that fades within a few px, stronger far away
        crest = (np.exp(-np.clip(below, 0, None) / 5.0) * (0.22 * (1 - 0.6 * depth)))[..., None] * cover
        face = face * (1 - crest) + rim * crest
        img = img * (1 - cover) + face * cover
        # mist settles in the valley just in front of this ridge, patchy along its length
        if i < n - 1:
            next_base = spec["ridges"][i + 1][0] * H
            m = np.exp(-(((yy - next_base) / (H * 0.03)) ** 2)) * (0.25 + 0.5 * mist_tex) * 0.55 * (1 - 0.5 * depth)
            m = m[..., None]
            img = img * (1 - m) + haze * m

    img += rng.normal(0, 1.5, img.shape)
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for i, (name, spec) in enumerate(SKIES.items()):
        im = sky(spec, i + 3)
        im.save(OUT / f"sky-{name}.jpg", quality=86, optimize=True, progressive=True)
        # The blurred copy is shown over a whole screen, so it can be smaller: 720 px wide, blurred, then noise.
        small = im.resize((W // 2, H // 2), Image.LANCZOS).filter(ImageFilter.GaussianBlur(26))
        noise = np.random.default_rng(i).normal(0, 1.6, (H // 2, W // 2, 3))
        small = Image.fromarray(np.clip(np.asarray(small, dtype=np.float64) + noise, 0, 255).astype(np.uint8))
        small.save(OUT / f"sky-{name}-blur.jpg", quality=88, optimize=True)
        print(name, (OUT / f"sky-{name}.jpg").stat().st_size // 1024, "KB,", (OUT / f"sky-{name}-blur.jpg").stat().st_size // 1024, "KB blurred")
