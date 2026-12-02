"""Move the sparrow and its nest off the branch over the sea and into the cherry tree on Bird Island (Dec 2026).

    python3 tools/move_map_birds.py

The map art had the birds on a long branch reaching in from the right edge, over open sea. This cuts the sparrow,
the nest and a stub of their branch out of both map plates, sets them into the cherry tree beside the pagoda at
about 60%, paints sea back where the branch was (texture from map/ocean-tile.webp, colour from the sea around it;
the few land pixels under the blossoms are inpainted), and moves the hopping sparrow sprite in ambient.json to match.
Run once: it edits the plates in place (git has the originals).
"""
import json
import os

import cv2
import numpy as np
from PIL import Image

MAP = os.environ.get("MAP_DIR") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "field-trip", "map")
PLATES = ["world-map.webp", "world-map-live.webp"]

GROUP_BOX = (1466, 286, 1641, 419)  # sparrow, nest and the branch under them (x0, y0, x1, y1)
CLEAR_BOX = (1463, 262, 1671, 500)  # the branch and trunk over the sea (its blossom tip on the coast stays, a bush)
KEEP_OUT = [(1540, 430, 1600, 500)]  # the lighthouse
SCALE = 0.5
DEST = (1462, 262)
SHORE_X = 1474  # right of this the branch was over water
EXTRA = [(1490, 363, 9), (1478, 310, 13)]  # a faint twig, and the ghost of the old sparrow's head by the shore (x, y, r)  # where the group's centre goes: the cherry tree's crown, right of the pagoda


def hsv(im):
    h = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    return h[..., 0].astype(int), h[..., 1].astype(int), h[..., 2].astype(int)


def sea_of(im):
    h, s, v = hsv(im)
    return (h >= 92) & (h <= 128) & (s > 60)


def land_of(im):
    h, s, v = hsv(im)
    return (h >= 20) & (h <= 85) & (s > 50)


def box_mask(shape, b):
    m = np.zeros(shape, bool)
    m[b[1]:b[3], b[0]:b[2]] = True
    return m


def masked_blur(x, m, sigma):
    w = cv2.GaussianBlur(m.astype(np.float32), (0, 0), sigma)
    return cv2.GaussianBlur(x * m[..., None], (0, 0), sigma) / np.maximum(w, 1e-4)[..., None]


def cut_group(im):
    """the birds' RGBA cut-out (sea gaps between them stay see-through)"""
    x0, y0, x1, y1 = GROUP_BOX
    roi = im[y0:y1, x0:x1]
    fg = ~sea_of(roi)
    fg = cv2.morphologyEx(fg.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    nl, lab, st, _ = cv2.connectedComponentsWithStats(fg)
    keep = np.isin(lab, [i for i in range(1, nl) if st[i, 4] > 150])
    a = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 0.8)
    # fade the branch stub's two cut ends into the blossoms
    xs = np.arange(x1 - x0, dtype=np.float32)
    ends = np.clip(np.minimum(xs, xs[::-1]) / 14, 0, 1)[None, :]
    low = (np.arange(y1 - y0)[:, None] > 0.82 * (y1 - y0))
    a = np.where(low, a * ends, a)
    return roi, a


def clear(im):
    """paint sea (and a little land) back where the branch, blossoms and birds were"""
    H, W = im.shape[:2]
    region = box_mask((H, W), CLEAR_BOX)
    for b in KEEP_OUT:
        region &= ~box_mask((H, W), b)
    sea = sea_of(im)
    land = land_of(im) & (np.arange(W)[None, :] < 1500)  # the coast (the yellow nest further out is not land)
    obj = region & ~sea & ~land
    obj = cv2.morphologyEx(obj.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    nl, lab, st, _ = cv2.connectedComponentsWithStats(obj)
    # the trunk (it runs off the right edge) and every crumb of the branch or birds left on the water
    core = np.isin(lab, [i for i in range(1, nl) if st[i, 4] >= 6])
    for (cx, cy, r) in EXTRA:
        cm = np.zeros((H, W), np.uint8)
        cv2.circle(cm, (cx, cy), r, 1, -1)
        core |= (cm > 0) & ~(land & (cv2.distanceTransform((~land).astype(np.uint8), cv2.DIST_L2, 5) == 0) & (np.arange(W)[None, :] < 1470))
    # and its shadow on the water, but never the coast
    obj = core | (cv2.dilate(core.astype(np.uint8), np.ones((13, 13), np.uint8)).astype(bool) & region & ~land)
    # sea or land? the nearest untouched pixel decides
    out = ~obj
    _, lbl = cv2.distanceTransformWithLabels((obj).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(out)
    kind = np.zeros(lbl.max() + 1, np.uint8)
    kind[lbl[ys, xs]] = np.where(sea[ys, xs], 1, 2)
    near = kind[lbl]
    # land only right at the shore (what the blossoms hid); everything further out was water
    d_land = cv2.distanceTransform((~(land & ~obj)).astype(np.uint8), cv2.DIST_L2, 5)
    fill_land = obj & (near != 1) & (d_land < 6) & (np.arange(W)[None, :] < SHORE_X)
    fill_sea = obj & ~fill_land
    res = im.astype(np.float32).copy()
    # sea: the tile's ripples on the colour of the surrounding water
    ok = sea & ~obj & box_mask((H, W), (CLEAR_BOX[0] - 60, CLEAR_BOX[1] - 60, W, CLEAR_BOX[3] + 60))
    base = masked_blur(im.astype(np.float32), ok, 18)
    tile = cv2.imread(os.path.join(MAP, "ocean-tile.webp")).astype(np.float32)
    reps = (H // tile.shape[0] + 2, W // tile.shape[1] + 2, 1)
    tex = np.tile(tile, reps)[:H, :W]
    hp = tex - cv2.GaussianBlur(tex, (0, 0), 6)
    gain = np.std((im.astype(np.float32) - cv2.GaussianBlur(im.astype(np.float32), (0, 0), 6))[ok]) / max(np.std(hp), 1e-3)
    sea_px = base + hp * gain
    res[fill_sea] = sea_px[fill_sea]
    # land under the blossoms: inpaint from around
    if fill_land.any():
        inp = cv2.inpaint(im, (fill_land | fill_sea).astype(np.uint8) * 255, 6, cv2.INPAINT_TELEA).astype(np.float32)
        res[fill_land] = inp[fill_land]
    # soften the seam
    a = cv2.GaussianBlur(cv2.erode(obj.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 2.5)[..., None]
    a = np.maximum(a, cv2.erode(obj.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32)[..., None])
    # the blossom tip left on the shore fades out instead of ending in a straight cut
    ramp = np.clip((np.arange(W, dtype=np.float32) - CLEAR_BOX[0]) / 9, 0, 1)[None, :, None]
    a = a * ramp + (1 - ramp) * a * 0.5
    res = res * a + im.astype(np.float32) * (1 - a)
    return np.clip(res, 0, 255).astype(np.uint8), obj


def paste(im, roi, a):
    h, w = roi.shape[:2]
    nw, nh = int(round(w * SCALE)), int(round(h * SCALE))
    r = cv2.resize(roi, (nw, nh), interpolation=cv2.INTER_AREA).astype(np.float32)
    aa = cv2.resize(a, (nw, nh), interpolation=cv2.INTER_AREA)[..., None]
    x0, y0 = DEST[0] - nw // 2, DEST[1] - nh // 2
    sub = im[y0:y0 + nh, x0:x0 + nw].astype(np.float32)
    # a soft contact shadow so they sit in the tree rather than on it
    sh = cv2.GaussianBlur(aa[..., 0], (0, 0), 3)[..., None] * 0.28
    sh = np.roll(sh, (3, 2), axis=(0, 1))
    sub = sub * (1 - sh)
    im[y0:y0 + nh, x0:x0 + nw] = np.clip(r * aa + sub * (1 - aa), 0, 255).astype(np.uint8)
    return x0, y0


def main():
    roi_a = None
    for name in PLATES:
        p = os.path.join(MAP, name)
        im = cv2.cvtColor(np.asarray(Image.open(p).convert("RGB")), cv2.COLOR_RGB2BGR)
        roi, a = cut_group(im)
        im, _ = clear(im)
        x0, y0 = paste(im, roi, a)
        Image.fromarray(cv2.cvtColor(im, cv2.COLOR_BGR2RGB)).save(p, "WEBP", quality=90, method=6)
        print(name, "birds at", x0, y0)
    # the hopping sparrow sprite rides along
    ap = os.path.join(MAP, "ambient.json")
    amb = json.load(open(ap))
    s = amb["sparrow"]
    gx0, gy0 = GROUP_BOX[0], GROUP_BOX[1]
    s["x"] = int(round(x0 + (s["x"] - gx0) * SCALE))
    s["y"] = int(round(y0 + (s["y"] - gy0) * SCALE))
    s["w"], s["h"] = int(round(s["w"] * SCALE)), int(round(s["h"] * SCALE))
    json.dump(amb, open(ap, "w"), indent=1)
    print("sparrow sprite", s)


if __name__ == "__main__":
    main()
