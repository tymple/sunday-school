"""Palmas, Brazil ("Praise on the Beat") plate and instrument sprites, from the approved four-panel storyboard.

    python3 tools/prepare_field_trip_palmas.py /path/to/palmas_storyboard.webp [checks-dir]

Plate: panel 1 (sign, plaza, woven mat) with the panel label cropped off and the instruments patched off the mat.
Sprites: bongos, shakers, claves from panel 4 (the larger, cleaner versions), cut off their lane glow.
Writes field-trip/places/palmas/ and adds "palmas" to field-trip/places/places.json. TEMPORARY DERIVATIVES.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from field_trip_fill import fill, finish  # noqa: E402

SRC = sys.argv[1]
CHECK = sys.argv[2] if len(sys.argv) > 2 else None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "field-trip", "places", "palmas")
os.makedirs(OUT, exist_ok=True)
sheet = cv2.imread(SRC)
UP = 2


def save(arr, name, q=88):
    p = os.path.join(OUT, name)
    if arr.shape[2] == 4:
        Image.fromarray(cv2.cvtColor(arr, cv2.COLOR_BGRA2RGBA)).save(p, "WEBP", quality=q, method=6, alpha_quality=95)
    else:
        Image.fromarray(cv2.cvtColor(arr, cv2.COLOR_BGR2RGB)).save(p, "WEBP", quality=q, method=6)
    print(f"palmas/{name:20s} {arr.shape[1]}x{arr.shape[0]} {os.path.getsize(p) // 1024} KB")


def fill_holes(a):
    h, w = a.shape
    ff = a.copy()
    cv2.floodFill(ff, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 255)
    return a | (255 - ff)


def grab(im, box, hint=None, iters=8, pad=6):
    H, W = im.shape[:2]
    x0, y0, x1, y1 = max(0, box[0] - pad), max(0, box[1] - pad), min(W, box[2] + pad), min(H, box[3] + pad)
    m = np.full((H, W), cv2.GC_BGD, np.uint8)
    m[y0:y1, x0:x1] = cv2.GC_PR_BGD
    if hint is not None:
        m[(hint > 0)] = cv2.GC_PR_FGD
        cv2.grabCut(im, m, None, np.zeros((1, 65)), np.zeros((1, 65)), iters, cv2.GC_INIT_WITH_MASK)
    else:
        m = np.zeros((H, W), np.uint8)
        cv2.grabCut(im, m, (x0, y0, x1 - x0, y1 - y0), np.zeros((1, 65)), np.zeros((1, 65)), iters, cv2.GC_INIT_WITH_RECT)
    a = np.where((m == 1) | (m == 3), 255, 0).astype(np.uint8)
    a = cv2.morphologyEx(a, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(a)
    keep = np.zeros_like(a)
    if n > 1:
        big = 1 + np.argmax(st[1:, 4])
        keep[lab == big] = 255
        near = cv2.dilate(keep, np.ones((15, 15), np.uint8))
        for i in range(1, n):
            if i != big and st[i, 4] > 200 and (near[lab == i] > 0).any():
                keep[lab == i] = 255
    keep[y0:y1, x0:x1] = fill_holes(keep[y0:y1, x0:x1])
    return keep


# ------------------------------------------------------------------ instruments from panel 4 (on the coloured lanes)
p4 = sheet[440:1024, 770:1536].copy()
big4 = cv2.resize(p4, None, fx=UP, fy=UP, interpolation=cv2.INTER_LANCZOS4)
hsv4 = cv2.cvtColor(big4, cv2.COLOR_BGR2HSV)
f4 = big4.astype(int)
data = {"sprites": {}}
boxes = {  # panel-4 px (x0, y0, x1, y1); the instrument only, not its glow
    "bongos": (58, 410, 250, 556),
    "shakers": (298, 412, 452, 558),
    "claves": (515, 418, 703, 548),
}
lane_glow = {
    "bongos": (hsv4[..., 0] > 38) & (hsv4[..., 0] < 90) & (hsv4[..., 1] > 80),  # green lane
    "shakers": (hsv4[..., 0] > 18) & (hsv4[..., 0] < 34) & (hsv4[..., 1] > 120) & (hsv4[..., 2] > 200),  # yellow lane
    "claves": (hsv4[..., 0] > 92) & (hsv4[..., 0] < 125) & (hsv4[..., 1] > 60),  # blue lane
}
white_rim = (f4.min(2) > 215) & (hsv4[..., 1] < 50)
outs = []
for name, b in boxes.items():
    B = tuple(v * UP for v in b)
    zone = np.zeros(big4.shape[:2], bool)
    zone[B[1]:B[3], B[0]:B[2]] = True
    hint = (zone & ~lane_glow[name] & ~white_rim).astype(np.uint8) * 255
    hint = cv2.erode(hint, np.ones((5, 5), np.uint8))
    m = grab(big4, B, hint=hint, pad=10)
    m[lane_glow[name] & ~cv2.erode(m, np.ones((11, 11), np.uint8)).astype(bool)] = 0  # trim glow left on the edge
    m[white_rim & ~cv2.erode(m, np.ones((9, 9), np.uint8)).astype(bool)] = 0
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    m = fill_holes(m)
    soft = cv2.GaussianBlur(m, (0, 0), 0.8)
    ys, xs = np.where(soft > 8)
    crop = np.dstack([big4, soft])[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    save(crop, f"{name}.webp")
    outs.append(crop)
    data["sprites"][name] = {"src": f"places/palmas/{name}.webp", "w": int(crop.shape[1]), "h": int(crop.shape[0])}

# ------------------------------------------------------------------ plate: panel 1 without its label or instruments
p1 = sheet[0:440, 0:768].copy()
H, W = p1.shape[:2]
hsv = cv2.cvtColor(p1, cv2.COLOR_BGR2HSV)
inst = np.zeros((H, W), np.uint8)
cv2.ellipse(inst, (562, 330), (98, 52), 0, 0, 360, 255, -1)  # bongos
cv2.rectangle(inst, (473, 275), (652, 380), 255, -1)
cv2.ellipse(inst, (432, 372), (74, 48), -20, 0, 360, 255, -1)  # shakers
cv2.ellipse(inst, (640, 383), (80, 30), -12, 0, 360, 255, -1)  # claves
inst = cv2.dilate(inst, np.ones((7, 7), np.uint8))
mat = np.zeros((H, W), np.uint8)
cv2.ellipse(mat, (528, 388), (218, 56), 0, 0, 360, 255, -1)
band = np.zeros((H, W), bool)
band[:356] = True  # the mat's thin far edge can't feed the fill: treat it as plaza
on_mat = (inst > 0) & (mat > 0) & ~band
off_mat = (inst > 0) & ((mat == 0) | band)
allowed_mat = (mat > 0) & (inst == 0)
allowed_mat = cv2.erode(allowed_mat.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
cands = [(dx, dy) for dy in range(-30, 31, 3) for dx in range(-220, 221, 3) if abs(dx) > 10 or abs(dy) > 10]
f = fill(p1, on_mat.astype(np.uint8) * 255, allowed_mat, chunk=28, cands=cands)
plaza = np.zeros((H, W), bool)
plaza[240:345, 300:760] = True
plaza &= (mat == 0) & (inst == 0)
f = fill(p1, off_mat.astype(np.uint8) * 255, plaza, chunk=28, seed=f, cands=[(dx, dy) for dy in range(-30, 31, 3) for dx in range(-260, 261, 3) if abs(dx) > 10])
out = finish(p1, f, inst)
dy = 66  # the "1 Ground-Level Destination" label
out = out[dy:, :760]  # and the white panel border on the right
plate = cv2.resize(out, None, fx=UP, fy=UP, interpolation=cv2.INTER_LANCZOS4)
plate = cv2.addWeighted(plate, 1.35, cv2.GaussianBlur(plate, (0, 0), 1.2), -0.35, 0)
save(plate, "plate.webp", q=86)
data.update({"plate": "places/palmas/plate.webp", "w": int(plate.shape[1]), "h": int(plate.shape[0]),
             # where each instrument sits on the mat at the start (plate px: centre x, base y, width)
             "mat": {"bongos": [562 * UP, (382 - dy) * UP, 190 * UP], "shakers": [432 * UP, (412 - dy) * UP, 132 * UP], "claves": [615 * UP, (420 - dy) * UP, 120 * UP]}})
if CHECK:
    cv2.imwrite(os.path.join(CHECK, "palmas_plate.jpg"), plate, [cv2.IMWRITE_JPEG_QUALITY, 85])
    Hs = max(o.shape[0] for o in outs)
    s = np.full((Hs, sum(o.shape[1] + 10 for o in outs), 3), (60, 60, 200), np.uint8)
    x = 0
    for o in outs:
        a = o[..., 3:] / 255
        s[:o.shape[0], x:x + o.shape[1]] = (o[..., :3] * a + s[:o.shape[0], x:x + o.shape[1]] * (1 - a)).astype(np.uint8)
        x += o.shape[1] + 10
    cv2.imwrite(os.path.join(CHECK, "palmas_sprites.png"), s)

path = os.path.join(ROOT, "field-trip", "places", "places.json")
allp = json.load(open(path))
allp["palmas"] = data
json.dump(allp, open(path, "w"), indent=1, default=int)
