"""Ambient animation layers for the world map (Field Trip phase 6).

Reads field-trip/map/world-map.webp (made by prepare_field_trip.py) and writes:
  field-trip/map/world-map-live.webp   the plate with the travelling things removed (Ferris wheel, balloon, dolphin,
                                       big clouds) and the sky / sea / city patched behind them
  field-trip/map/amb/<name>.webp       cut-out sprites, at their exact place on the 1671x941 map
  field-trip/map/ambient.json          positions, pivots and the motion each one gets
Things that only sway (boat, whale tail, penguins, sheep, sparrow, kangaroo) are "overlays": an exact copy that sits on
the unchanged plate and rocks a few degrees, so nothing needs patching behind them.
Calm mode / reduced motion uses the untouched world-map.webp with no sprites.

    python3 tools/prepare_field_trip_ambient.py [checks-dir]
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP = os.path.join(ROOT, "field-trip", "map")
CHECK = sys.argv[1] if len(sys.argv) > 1 else None
im = cv2.imread(os.path.join(MAP, "world-map.webp"))
H, W = im.shape[:2]
f = im.astype(np.float32)
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
b, g, r = f[..., 0], f[..., 1], f[..., 2]
out = {}


def save(arr, rel, q=90):
    p = os.path.join(MAP, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    if arr.shape[2] == 4:
        Image.fromarray(cv2.cvtColor(arr, cv2.COLOR_BGRA2RGBA)).save(p, "WEBP", quality=q, method=6, alpha_quality=95)
    else:
        Image.fromarray(cv2.cvtColor(arr, cv2.COLOR_BGR2RGB)).save(p, "WEBP", quality=q, method=6)
    print(f"{rel:28s} {arr.shape[1]}x{arr.shape[0]} {os.path.getsize(p) // 1024} KB")


def fill_holes(a):
    h, w = a.shape
    ff = a.copy()
    cv2.floodFill(ff, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 255)
    return a | (255 - ff)


def grab(box, pad=6, iters=6, fg_hint=None):
    x0, y0, x1, y1 = max(0, box[0] - pad), max(0, box[1] - pad), min(W, box[2] + pad), min(H, box[3] + pad)
    m = np.zeros((H, W), np.uint8)
    if fg_hint is None:
        cv2.grabCut(im, m, (x0, y0, x1 - x0, y1 - y0), np.zeros((1, 65)), np.zeros((1, 65)), iters, cv2.GC_INIT_WITH_RECT)
    else:
        m[:] = cv2.GC_BGD
        m[y0:y1, x0:x1] = cv2.GC_PR_BGD
        m[(fg_hint > 0)] = cv2.GC_PR_FGD
        cv2.grabCut(im, m, None, np.zeros((1, 65)), np.zeros((1, 65)), iters, cv2.GC_INIT_WITH_MASK)
    a = np.where((m == 1) | (m == 3), 255, 0).astype(np.uint8)
    a = cv2.morphologyEx(a, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(a)
    if n > 1:
        a = np.where(lab == 1 + np.argmax(st[1:, 4]), 255, 0).astype(np.uint8)
    a[y0:y1, x0:x1] = fill_holes(a[y0:y1, x0:x1])
    return a


def sprite(name, mask, motion, pivot=(0.5, 1.0), extra=None, soften=0.8):
    soft = cv2.GaussianBlur(mask, (0, 0), soften)
    ys, xs = np.where(soft > 6)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    save(np.dstack([im, soft])[y0:y1, x0:x1], f"amb/{name}.webp")
    out[name] = {"src": f"map/amb/{name}.webp", "x": int(x0), "y": int(y0), "w": int(x1 - x0), "h": int(y1 - y0),
                 "pivot": list(pivot), "motion": motion, **(extra or {})}


def nc(mask, valid, sigmas):
    v = (valid & (mask == 0)).astype(np.float32)
    acc = got = None
    for s in sigmas:
        num = cv2.GaussianBlur(f * v[..., None], (0, 0), s)
        den = cv2.GaussianBlur(v, (0, 0), s)[..., None]
        est = num / np.maximum(den, 1e-6)
        ok = (den > 0.03).astype(np.float32)
        acc, got = (est * ok, ok) if acc is None else (acc + est * ok * (1 - got), np.maximum(got, ok))
    return acc


def tex(sample, gain=1.0, P=24, seed=2):
    s = sample.astype(np.float32)
    s = s - cv2.GaussianBlur(s, (0, 0), 5)
    rng = np.random.default_rng(seed)
    win = np.outer(np.hanning(P), np.hanning(P)).astype(np.float32)[..., None] + 1e-3
    acc = np.zeros((H + P, W + P, 3), np.float32)
    ws = np.zeros((H + P, W + P, 1), np.float32)
    for yy in range(0, H + 1, P // 2):
        for xx in range(0, W + 1, P // 2):
            sx, sy = rng.integers(0, s.shape[1] - P), rng.integers(0, s.shape[0] - P)
            acc[yy:yy + P, xx:xx + P] += s[sy:sy + P, sx:sx + P] * win
            ws[yy:yy + P, xx:xx + P] += win
    return (acc / ws)[:H, :W] * gain


live = f.copy()


def patch(mask, valid, sample=None, gain=1.0, sigmas=(4, 8, 16, 32, 64)):
    global live
    low = nc(mask, valid, sigmas)
    t = tex(sample, gain) if sample is not None else 0
    fm = cv2.GaussianBlur((mask > 0).astype(np.float32), (0, 0), 1.5)[..., None]
    live = live * (1 - fm) + (low + t) * fm


sky = (b > r + 40) & (b > 150) & (hsv[..., 1] > 60)
pure_sky = (hsv[..., 1] > 95) & (b > 190) & (b > r + 70)
pure_sky[300:] = False
sky_rows = np.zeros((H, 3), np.float32)
for y in range(0, 300):
    xs = np.where(pure_sky[y])[0]
    if len(xs) > 20:
        sky_rows[y] = np.median(f[y, xs], axis=0)
for y in range(1, 300):
    if not sky_rows[y].any():
        sky_rows[y] = sky_rows[y - 1]
for y in range(298, -1, -1):
    if not sky_rows[y].any():
        sky_rows[y] = sky_rows[y + 1]
sky_rows = cv2.GaussianBlur(sky_rows[:, None, :], (1, 0), sigmaX=0.1, sigmaY=4)[:, 0, :]


def sky_patch(mask):
    global live
    base = np.repeat(sky_rows[:, None, :], W, axis=1)
    # a gentle horizontal correction from the real sky on either side of the hole
    corr = nc(mask, pure_sky, (20, 40, 80)) - base
    corr = np.nan_to_num(cv2.GaussianBlur(corr, (0, 0), 20))
    grain = np.random.default_rng(5).normal(0, 1.2, (H, W, 1)).astype(np.float32)
    fm = cv2.GaussianBlur((mask > 0).astype(np.float32), (0, 0), 2.5)[..., None]
    live = live * (1 - fm) + (base + corr * 0.6 + grain) * fm
sea = (b > r + 50) & (b > g + 15) & (b < 230)
ocean_sample = im[530:620, 10:120]

# ---- big clouds drift: cut them, fill the sky behind
cloud_boxes = {"cloud-1": (8, 2, 322, 135), "cloud-2": (450, 2, 738, 102), "cloud-3": (1253, 52, 1545, 162), "cloud-4": (995, 38, 1125, 97)}
for name, (x0, y0, x1, y1) in cloud_boxes.items():
    zone = np.zeros((H, W), bool)
    zone[y0:y1, x0:x1] = True
    m = (zone & (((hsv[..., 1] < 70) & (f.min(2) > 150)) | ((hsv[..., 1] < 95) & (hsv[..., 2] > 215)) | ((hsv[..., 1] < 125) & (hsv[..., 2] > 175)))).astype(np.uint8) * 255
    m[(hsv[..., 1] > 110) & ~((b > r + 25))] = 0  # never take anything warm-coloured (the Eiffel Tower's tip)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    m = np.where(lab == 1 + np.argmax(st[1:, 4]), 255, 0).astype(np.uint8)
    m = fill_holes(m)
    sprite(name, cv2.dilate(m, np.ones((3, 3), np.uint8)), "drift", soften=1.2)
    sky_patch(cv2.dilate(m, np.ones((15, 15), np.uint8)))

# ---- hot-air balloon floats
bal = np.zeros((H, W), np.uint8)
bal[12:148, 1136:1238] = 255
bal[(hsv[..., 1] > 80) & (b > r + 35) & (hsv[..., 0] > 95)] = 0
bal = cv2.morphologyEx(bal, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
n_, lab_, st_, _ = cv2.connectedComponentsWithStats(bal)
keep = np.zeros_like(bal)
for i in range(1, n_):
    if st_[i, 4] > 15:
        keep[lab_ == i] = 255
bal = keep
sprite("balloon", bal, "float", pivot=(0.5, 0.5), soften=0.6)
sky_patch(cv2.dilate(bal, np.ones((11, 11), np.uint8)))

# ---- dolphin jumps (the splash ring stays in the sea)
dol = grab((1148, 562, 1252, 640), pad=5)
dol[630:, :] = 0  # leave the splash
sprite("dolphin", dol, "jump", pivot=(0.6, 0.9))
patch(cv2.dilate(dol, np.ones((9, 9), np.uint8)), sea, ocean_sample, gain=0.8)

# ---- Ferris wheel turns: the white rim, spokes and gondolas inside its circle
cx, cy, R = 343, 289, 76
circ = np.zeros((H, W), np.uint8)
cv2.circle(circ, (cx, cy), R, 255, -1)
white = (f.min(2) > 175) & (hsv[..., 1] < 70)
gond = (hsv[..., 1] > 120) & (hsv[..., 2] > 170) & (((hsv[..., 0] < 25) | (hsv[..., 0] > 165)))
wheel = ((white | gond) & (circ > 0)).astype(np.uint8) * 255
# keep the hub area, drop the pavilion roof below it and the support legs (they don't turn)
cv2.circle(wheel, (cx, cy), 9, 255, -1)
roof = np.zeros((H, W), bool)
roof[cy + 42:, cx - 52:cx + 52] = True
wheel[roof & ~white] = 0
wheel[cy + 52:, cx - 40:cx + 40] = 0  # pavilion and its roof under the rim
_unused = np.where(((wheel[cy + 55:, :] > 0) & (np.hypot(np.arange(W)[None, :] - cx, np.arange(cy + 55, H)[:, None] - cy) > R - 14)), 255, 0)
wheel = cv2.morphologyEx(wheel, cv2.MORPH_CLOSE, np.ones((2, 2), np.uint8))
# the sprite is the full disc square so it rotates about the hub; transparent away from the wheel
soft = cv2.GaussianBlur(wheel, (0, 0), 0.6)
x0, y0 = cx - R, cy - R
save(np.dstack([im, soft])[y0:y0 + 2 * R + 1, x0:x0 + 2 * R + 1], "amb/ferris-wheel.webp")
out["ferris-wheel"] = {"src": "map/amb/ferris-wheel.webp", "x": x0, "y": y0, "w": 2 * R + 1, "h": 2 * R + 1, "pivot": [0.5, 0.5], "motion": "spin"}
# behind the wheel: inpaint the thin spokes from the buildings around them
live_u8 = np.clip(live, 0, 255).astype(np.uint8)
live_u8 = cv2.inpaint(live_u8, cv2.dilate(wheel, np.ones((3, 3), np.uint8)), 3, cv2.INPAINT_TELEA)
live = live_u8.astype(np.float32)

# ---- things that sway in place (overlays on the unchanged plate)
def overlay(name, box, motion, pivot=(0.5, 1.0), pad=4, hint=None):
    m = grab(box, pad=pad, fg_hint=hint)
    sprite(name, m, motion, pivot=pivot)


def colour_sprite(name, box, keep, motion, pivot=(0.5, 1.0)):
    x0, y0, x1, y1 = box
    m = np.zeros((H, W), np.uint8)
    zone = np.zeros((H, W), bool)
    zone[y0:y1, x0:x1] = True
    m[zone & keep] = 255
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    n_, lab_, st_, _ = cv2.connectedComponentsWithStats(m)
    if n_ > 1:
        big = 1 + np.argmax(st_[1:, 4])
        near = cv2.dilate((lab_ == big).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
        m = np.where((lab_ == big) | ((lab_ > 0) & near), 255, 0).astype(np.uint8)
    m[y0:y1, x0:x1] = fill_holes(m[y0:y1, x0:x1])
    sprite(name, m, motion, pivot=pivot, soften=0.6)


seaish = (b > r + 30) & (hsv[..., 1] > 90)
foam = (f.min(2) > 185) & (hsv[..., 1] < 45)
not_sea = ~seaish
boat_keep = not_sea.copy()
boat_keep[674:, :] &= ~foam[674:, :]
colour_sprite("sailboat", (96, 566, 202, 684), boat_keep, "rock", pivot=(0.5, 0.95))
tail_keep = (hsv[..., 1] < 125) & ~((f.min(2) > 200))
colour_sprite("whale-tail", (66, 756, 234, 872), tail_keep, "sway")
ice = (b > r + 12) & (hsv[..., 1] > 18)
peng = ((hsv[..., 2] < 95) | ((np.abs(r - b) < 18) & (f.min(2) > 150) & ~ice) | ((hsv[..., 0] < 25) & (hsv[..., 1] > 120))) & ~seaish
def soft_crop(name, box, motion, pivot=(0.5, 1.0)):
    """A soft-edged crop for things that don't separate from the ground: they only 'breathe' (a 2% stretch from the
    feet), so the bit of ground inside the soft edge moves too little to notice."""
    x0, y0, x1, y1 = box
    m = np.zeros((H, W), np.float32)
    cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    yy, xx = np.mgrid[0:H, 0:W]
    d = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
    m = np.clip((1.15 - d) / 0.35, 0, 1)
    m[yy > y1 - 2] = 0  # flat at the feet so the base never moves
    m = (m * 255).astype(np.uint8)
    sprite(name, m, motion, pivot=pivot, soften=0.1)


soft_crop("penguins", (786, 776, 996, 892), "breathe", pivot=(0.5, 1.0))
soft_crop("kangaroo", (1232, 692, 1342, 816), "breathe", pivot=(0.5, 1.0))
overlay("sheep-1", (870, 248, 940, 300), "graze", pivot=(0.25, 1.0))
overlay("sparrow", (1470, 288, 1560, 370), "hop", pivot=(0.6, 1.0))
# the kangaroo is tan on tan ground: no clean cut, so it stays still (listed in AUDIT)

# ---- lighthouse beam and ripples are drawn live (SVG); record where
out["lighthouse"] = {"x": 1577, "y": 452, "motion": "beam"}
out["ripples"] = {"motion": "ripple", "at": [[84, 516, 64, 16], [150, 669, 66, 15], [1185, 792, 74, 18], [1494, 556, 74, 17], [1110, 742, 60, 14], [215, 880, 70, 16], [1213, 641, 44, 9]]}

live_u8 = np.clip(live, 0, 255).astype(np.uint8)
save(live_u8, "world-map-live.webp", q=90)
json.dump(out, open(os.path.join(MAP, "ambient.json"), "w"), indent=1)
if CHECK:
    cv2.imwrite(os.path.join(CHECK, "amb_live.jpg"), live_u8, [cv2.IMWRITE_JPEG_QUALITY, 85])
