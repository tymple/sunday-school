"""The expanded master world painting (Dec 2026): more sky and ocean round the same islands.

    python3 tools/prepare_world_map_v2.py "<world map wide.png>" "<world map wide clean plate.png>"

The new painting is the old 1671x941 map scaled to ~80% with sky and sea added round it. Rather than re-anchor every
stop, route and sprite to a new scale, both plates are enlarged back to the old map's scale: on the new canvas the old
map sits at exactly 1:1, shifted by OFFSET, so every old coordinate just moves by OFFSET. The transform is measured
(SIFT matches against the current world-map.webp), not assumed, and the clean plate (a separate render, ~1.5 px off)
is aligned onto the full one.

Writes field-trip/map/world-map.webp (full: calm mode) and world-map-live.webp (clean: the animated map), shifts
ambient.json by OFFSET, and prints the new canvas size and offset for FieldTrip.tsx.
The clean plate has no Ferris wheel at all (not even its stand): until the new wheel art comes, Chicago keeps the
full plate's wheel, patched in.
"""
import json
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image

FULL, CLEAN = sys.argv[1], sys.argv[2]
MAP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "field-trip", "map")
OLD_W, OLD_H = 1671, 941
WHEEL = (488, 360, 82)  # the Ferris wheel on the full painting (hub x, y and a radius taking in its cars and stand), painting px

sift = cv2.SIFT_create(6000)


def affine(a, b):
    """the similarity taking a's pixels to b's"""
    ka, da = sift.detectAndCompute(cv2.cvtColor(a, cv2.COLOR_BGR2GRAY), None)
    kb, db = sift.detectAndCompute(cv2.cvtColor(b, cv2.COLOR_BGR2GRAY), None)
    good = [m for m, n in cv2.BFMatcher().knnMatch(da, db, k=2) if m.distance < 0.7 * n.distance]
    pa = np.float32([ka[m.queryIdx].pt for m in good])
    pb = np.float32([kb[m.trainIdx].pt for m in good])
    M, inl = cv2.estimateAffinePartial2D(pa, pb, ransacReprojThreshold=4, maxIters=5000)
    res = np.linalg.norm(pa @ M[:, :2].T + M[:, 2] - pb, axis=1)[inl.ravel() > 0]
    print(f"  {int(inl.sum())} matches, median error {np.median(res):.2f} px")
    return M.astype(np.float64)


def compose(A, B):
    """A after B (2x3 affines)"""
    A3, B3 = np.vstack([A, [0, 0, 1]]), np.vstack([B, [0, 0, 1]])
    return (A3 @ B3)[:2]


old = cv2.imread(os.path.join(MAP, "world-map.webp"))
full = cv2.imread(FULL)
clean = cv2.imread(CLEAN)
print("old map -> new painting")
M = affine(old, full)  # old map px -> painting px
print("painting -> clean plate")
Mc = affine(full, clean)  # painting px -> clean plate px
s = math.hypot(M[0, 0], M[1, 0])
print(f"  scale {s:.4f}, turn {math.degrees(math.atan2(M[1, 0], M[0, 0])):.3f} deg")

# the painting's corners in old-map px: the new canvas covers them all, the old map at OFFSET
Mi = cv2.invertAffineTransform(M)
H0, W0 = full.shape[:2]
corners = np.float64([[0, 0], [W0, 0], [0, H0], [W0, H0]]) @ Mi[:, :2].T + Mi[:, 2]
OX, OY = int(math.ceil(-corners[:, 0].min())), int(math.ceil(-corners[:, 1].min()))
W = int(math.floor(corners[:, 0].max())) + OX
H = int(math.floor(corners[:, 1].max())) + OY
print(f"canvas {W}x{H}, old map at offset ({OX}, {OY})")

# canvas px -> painting px: back by the offset into old-map px, then M
toFull = compose(M, np.float64([[1, 0, -OX], [0, 1, -OY]]))
toClean = compose(Mc, toFull)
flags = cv2.INTER_LANCZOS4 | cv2.WARP_INVERSE_MAP
F = cv2.warpAffine(full, toFull, (W, H), flags=flags, borderMode=cv2.BORDER_REFLECT)
C = cv2.warpAffine(clean, toClean, (W, H), flags=flags, borderMode=cv2.BORDER_REFLECT)

# Chicago keeps a Ferris wheel (stand and all) from the full painting
fromFull = cv2.invertAffineTransform(toFull)
hub = fromFull[:, :2] @ np.float64(WHEEL[:2]) + fromFull[:, 2]
r = WHEEL[2] / s
m = np.zeros((H, W), np.float32)
cv2.ellipse(m, (int(hub[0]), int(hub[1] + 0.25 * r)), (int(r), int(1.3 * r)), 0, 0, 360, 1, -1)
m = cv2.GaussianBlur(m, (0, 0), 6)[..., None]
C = (F * m + C * (1 - m)).astype(np.uint8)
print(f"Ferris wheel hub on the canvas ({hub[0]:.0f}, {hub[1]:.0f})")


def save(im, name):
    p = os.path.join(MAP, name)
    Image.fromarray(cv2.cvtColor(im, cv2.COLOR_BGR2RGB)).save(p, "WEBP", quality=88, method=6)
    print(name, os.path.getsize(p) // 1024, "KB")


save(F, "world-map.webp")
save(C, "world-map-live.webp")

# the painted sea meets the sky at y ~402 at both edges (HORIZON in FieldTrip.tsx; measured by eye)

# the ambient sprites ride along
ap = os.path.join(MAP, "ambient.json")
amb = json.load(open(ap))
for k, v in amb.items():
    if "x" in v:
        v["x"] += OX
        v["y"] += OY
    if "at" in v:
        v["at"] = [[a[0] + OX, a[1] + OY, *a[2:]] for a in v["at"]]
json.dump(amb, open(ap, "w"), indent=1)
print("ambient.json shifted")

# The sea beyond the painting's left and right edges (wide screens): a strip of open sea from each edge, next to its
# own mirror image, repeated outward. Mirrored, it meets the painting's edge with no seam and keeps the painting's own
# horizon, darkening and wave size; the pair repeats seamlessly too. Strips start a little above the horizon.
SEA_TOP, STRIP = 360, 220
for side, strip in (("l", C[SEA_TOP:, :STRIP]), ("r", C[SEA_TOP:, W - STRIP:])):
    pair = np.hstack([strip, strip[:, ::-1]]) if side == "l" else np.hstack([strip[:, ::-1], strip])
    save(pair, f"sea-{side}.webp")
print("sea strips from y", SEA_TOP)
