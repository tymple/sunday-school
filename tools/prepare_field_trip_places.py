"""Build the international destinations' plates and draggable sprites from the handoff storyboards.

Each storyboard is four small panels (~800x440) with labels, PLAY clouds, pointer hands and arrows painted in.
For each place we take one panel, patch out the baked UI and the objects that become live sprites, upscale 2x,
and cut those objects out as transparent sprites. Everything here is a TEMPORARY DERIVATIVE until clean
production art exists. Masters are only read.

    python3 tools/prepare_field_trip_places.py /path/to/Field_Trip_Handoff/references [checks-dir]

Writes field-trip/places/<place>/... and field-trip/places/places.json (sprite boxes in plate px).
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from field_trip_fill import fill, finish  # noqa: E402

REF = sys.argv[1]
CHECK = sys.argv[2] if len(sys.argv) > 2 else None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "field-trip", "places")
UP = 2  # plates and sprites are upscaled 2x from the panel
data = {}


def panel(name, box):
    return cv2.imread(os.path.join(REF, name))[box[1]:box[3], box[0]:box[2]].copy()


def save(arr, rel, q=88):
    p = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    if arr.shape[2] == 4:
        Image.fromarray(cv2.cvtColor(arr, cv2.COLOR_BGRA2RGBA)).save(p, "WEBP", quality=q, method=6, alpha_quality=95)
    else:
        Image.fromarray(cv2.cvtColor(arr, cv2.COLOR_BGR2RGB)).save(p, "WEBP", quality=q, method=6)
    print(f"{rel:38s} {arr.shape[1]}x{arr.shape[0]} {os.path.getsize(p) // 1024} KB")


def upscale(im):
    big = cv2.resize(im, None, fx=UP, fy=UP, interpolation=cv2.INTER_LANCZOS4)
    blur = cv2.GaussianBlur(big, (0, 0), 1.2)
    return cv2.addWeighted(big, 1.35, blur, -0.35, 0)  # gentle unsharp so the 2x isn't mushy


def fill_holes(a):
    h, w = a.shape
    ff = a.copy()
    cv2.floodFill(ff, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 255)
    return a | (255 - ff)


def grassy(f):
    hsv = cv2.cvtColor(f.astype(np.uint8), cv2.COLOR_BGR2HSV)
    return (hsv[..., 0] > 26) & (hsv[..., 0] < 95) & (hsv[..., 1] > 70)


def grab(im, box, legs=False, pad=5, drop_grass=True, iters=6):
    """GrabCut an object inside box (x0,y0,x1,y1) of `im`. Returns (mask full-size, rgba crop, (x, y) of the crop)."""
    H, W = im.shape[:2]
    x0, y0, x1, y1 = max(0, box[0] - pad), max(0, box[1] - pad), min(W, box[2] + pad), min(H, box[3] + pad)
    m = np.zeros((H, W), np.uint8)
    cv2.grabCut(im, m, (x0, y0, x1 - x0, y1 - y0), np.zeros((1, 65)), np.zeros((1, 65)), iters, cv2.GC_INIT_WITH_RECT)
    a = np.where((m == 1) | (m == 3), 255, 0).astype(np.uint8)
    f = im.astype(int)
    green = grassy(f)
    if legs:
        ys, _ = np.where(a > 0)
        bottom = int(np.percentile(ys, 85)) if len(ys) else y1
        zone = np.zeros_like(a)
        zone[bottom - 6:y1, x0:x1] = 1
        a = np.where((zone > 0) & (f.max(2) < 95) & ~green, 255, a).astype(np.uint8)
    if drop_grass:
        a[green] = 0
    a = cv2.morphologyEx(a, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(a)
    keep = np.zeros_like(a)
    if n > 1:
        big = 1 + np.argmax(st[1:, 4])
        keep[lab == big] = 255
        near = cv2.dilate(keep, np.ones((9, 9), np.uint8))
        for i in range(1, n):
            if i != big and st[i, 4] > 8 and (near[lab == i] > 0).any():
                keep[lab == i] = 255
    keep[y0:y1, x0:x1] = fill_holes(keep[y0:y1, x0:x1])
    keep[:y0] = 0
    keep[y1:] = 0
    keep[:, :x0] = 0
    keep[:, x1:] = 0
    soft = cv2.GaussianBlur(keep, (0, 0), 0.7)
    ys, xs = np.where(soft > 8)
    X0, Y0, X1, Y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    return keep, np.dstack([im, soft])[Y0:Y1, X0:X1], (int(X0), int(Y0))


def pop_cut(im, box, pad=8):
    """Cut litter off the road: GrabCut seeded with 'bright or colourful' as probable object, the box border as ground."""
    H, W = im.shape[:2]
    x0, y0, x1, y1 = max(0, box[0] - pad), max(0, box[1] - pad), min(W, box[2] + pad), min(H, box[3] + pad)
    f = im.astype(int)
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    pop = (((hsv[..., 2] > 222) | (hsv[..., 1] > 120)) & ~grassy(f))
    m = np.full((H, W), cv2.GC_BGD, np.uint8)
    m[y0:y1, x0:x1] = cv2.GC_PR_BGD
    inner = np.zeros((H, W), bool)
    inner[box[1]:box[3], box[0]:box[2]] = True
    m[inner & pop] = cv2.GC_PR_FGD
    m[y0:y0 + 3, x0:x1] = m[y1 - 3:y1, x0:x1] = cv2.GC_BGD
    m[y0:y1, x0:x0 + 3] = m[y0:y1, x1 - 3:x1] = cv2.GC_BGD
    cv2.grabCut(im, m, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    a = np.where((m == 1) | (m == 3), 255, 0).astype(np.uint8)
    a = cv2.morphologyEx(a, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    if a.sum() == 0:  # GrabCut gave up: fall back to the colour seed
        print("  pop_cut fallback", box)
        a = (inner & pop).astype(np.uint8) * 255
        a = cv2.morphologyEx(a, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(a)
    a = np.where(lab == 1 + np.argmax(st[1:, 4]), 255, 0).astype(np.uint8)
    a[y0:y1, x0:x1] = fill_holes(a[y0:y1, x0:x1])
    soft = cv2.GaussianBlur(a, (0, 0), 0.7)
    ys, xs = np.where(soft > 8)
    return a, np.dstack([im, soft])[ys.min():ys.max() + 1, xs.min():xs.max() + 1], (int(xs.min()), int(ys.min()))


def nc(f, mask, valid, sigmas):
    v = (valid & (mask == 0)).astype(np.float32)
    out = got = None
    for sg in sigmas:
        num = cv2.GaussianBlur(f * v[..., None], (0, 0), sg)
        den = cv2.GaussianBlur(v, (0, 0), sg)[..., None]
        est = num / np.maximum(den, 1e-6)
        ok = (den > 0.03).astype(np.float32)
        out, got = (est * ok, ok) if out is None else (out + est * ok * (1 - got), np.maximum(got, ok))
    return out


def texture_from(sample, H, W, P=16, seed=1, gain=1.0):
    """Random overlapping patches of a sample's fine detail (no visible repeat)."""
    s = sample.astype(np.float32)
    s = s - cv2.GaussianBlur(s, (0, 0), 6)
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


def smooth_patch(im, mask, valid, sample, sigmas=(6, 12, 24, 48, 96, 192), gain=1.0):
    f = im.astype(np.float32)
    low = nc(f, mask, valid, sigmas)
    tex = cv2.GaussianBlur(texture_from(sample, *mask.shape, gain=gain), (0, 0), 0.6)
    fm = cv2.GaussianBlur((mask > 0).astype(np.float32), (0, 0), 1.5)[..., None]
    return np.clip(f * (1 - fm) + (low + tex) * fm, 0, 255).astype(np.uint8)


def white_cut(im, box, tol=24):
    """Cut an icon off a white cloud: flood the near-white from the crop border."""
    x0, y0, x1, y1 = box
    c = im[y0:y1, x0:x1]
    f = c.astype(int)
    white = ((f.min(2) > 255 - tol * 3) & (f.max(2) - f.min(2) < tol + 10)).astype(np.uint8)
    n, lab = cv2.connectedComponents(white, 4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    a = (~(np.isin(lab, list(border)) & (white > 0))).astype(np.uint8) * 255
    a = cv2.morphologyEx(a, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats((a > 0).astype(np.uint8))
    a = np.where(lab == 1 + np.argmax(st[1:, 4]), 255, 0).astype(np.uint8)
    a = cv2.GaussianBlur(a, (0, 0), 0.6)
    ys, xs = np.where(a > 8)
    return np.dstack([c, a])[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def patch(im, mask, allowed, reach=(260, 70), step=(4, 6), chunk=36):
    cands = [(dx, dy) for dy in range(-reach[1], reach[1] + 1, step[1]) for dx in range(-reach[0], reach[0] + 1, step[0]) if abs(dx) > 12 or abs(dy) > 12]
    f = fill(im, mask, allowed & (mask == 0), chunk=chunk, cands=cands)
    return finish(im, f, mask)


def thin(im, mask):
    return cv2.inpaint(im, mask, 4, cv2.INPAINT_TELEA)


def check(name, img):
    if CHECK:
        cv2.imwrite(os.path.join(CHECK, f"chk_{name}.jpg"), img, [cv2.IMWRITE_JPEG_QUALITY, 85])


def sheet(outs, name):
    if not CHECK:
        return
    H = max(o.shape[0] for o in outs)
    W = sum(o.shape[1] + 10 for o in outs)
    s = np.full((H, W, 3), (60, 60, 200), np.uint8)
    x = 0
    for o in outs:
        a = o[..., 3:] / 255
        s[:o.shape[0], x:x + o.shape[1]] = (o[..., :3] * a + s[:o.shape[0], x:x + o.shape[1]] * (1 - a)).astype(np.uint8)
        x += o.shape[1] + 10
    cv2.imwrite(os.path.join(CHECK, f"chk_{name}_sprites.png"), s)


def boxes_up(b, dy):
    return [b[0] * UP, (b[1] - dy) * UP, b[2] * UP, (b[3] - dy) * UP]


# ------------------------------------------------------------------ Baa, England: sheep into the pen
def baa():
    im = panel("08_baa.png", (14, 488, 822, 930))  # panel 3 (start screen)
    H, W = im.shape[:2]
    big = cv2.resize(im, None, fx=UP, fy=UP, interpolation=cv2.INTER_LANCZOS4)
    boxes = [(80, 210, 190, 300), (222, 200, 290, 250), (195, 270, 305, 355), (338, 235, 420, 305), (450, 205, 530, 265), (555, 290, 650, 355)]
    mask = np.zeros((H, W), np.uint8)
    sheep = []
    for i, b in enumerate(boxes):
        km, rgba, (x, y) = grab(big, tuple(v * UP for v in b), legs=True)
        save(rgba, f"baa/sheep-{i + 1}.webp")
        sheep.append({"id": f"sheep-{i + 1}", "src": f"places/baa/sheep-{i + 1}.webp", "x": x, "y": y - 58 * UP, "w": rgba.shape[1], "h": rgba.shape[0]})
        mask |= cv2.resize(km, (W, H), interpolation=cv2.INTER_AREA)
        cv2.ellipse(mask, ((b[0] + b[2]) // 2, b[3] - 2), ((b[2] - b[0]) // 2, 7), 0, 0, 360, 255, -1)  # shadow
    sheet([cv2.imread(os.path.join(OUT, f"baa/sheep-{i + 1}.webp"), cv2.IMREAD_UNCHANGED) for i in range(6)], "baa")
    cv2.rectangle(mask, (283, 282), (575, 442), 255, -1)  # PLAY cloud
    mask = cv2.dilate((mask > 0).astype(np.uint8) * 255, np.ones((7, 7), np.uint8))
    f = im.astype(int)
    allowed = np.zeros((H, W), bool)
    allowed[175:442, :] = True
    allowed[170:305, 540:] = False  # keep the pen out of the patches
    out = patch(im, mask, allowed)
    out = out[58:]  # drop the storyboard label strip
    plate = upscale(out)
    save(plate, "baa/plate.webp", q=86)
    check("baa", plate)
    data["baa"] = {"plate": "places/baa/plate.webp", "w": plate.shape[1], "h": plate.shape[0], "sheep": sheep,
                   "pen": [[600 * UP, (190 - 58) * UP], [800 * UP, (180 - 58) * UP], [800 * UP, (290 - 58) * UP], [615 * UP, (290 - 58) * UP]],
                   "gate": [622 * UP, (252 - 58) * UP, 690 * UP, (292 - 58) * UP]}


# ------------------------------------------------------------------ Salt, Jordan: fish and bread to ten baskets
def salt():
    im = panel("09_salt.png", (744, 418, 1432, 880))  # panel 4 (gameplay layout: wall of doors, 2 supply, 10 empty)
    H, W = im.shape[:2]
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    f = im.astype(int)
    # basket 6 is highlighted: the ten baskets are identical, so copy its right-hand neighbour over it
    tpl = im[388:440, 420:476]
    r = cv2.matchTemplate(im[380:450, :], tpl, cv2.TM_CCOEFF_NORMED)[0 if False else slice(None)]
    xs = sorted(np.argsort(r.max(0))[::-1][:40])
    peaks = []
    for x in xs:
        if not peaks or x - peaks[-1] > 30:
            peaks.append(x)
    step = int(round(np.median(np.diff(peaks)))) if len(peaks) > 2 else 66
    out = im.copy()
    # baskets start at x 15, 83, 150, 217, 285, [352], 419, 487, 555, 623 (step 67); basket 6's glow spans 331-416
    out[370:454, 326:352] = im[370:454, 259:285]  # the gap before it, from the gap before basket 5
    out[370:454, 352:418] = im[370:454, 419:485]  # the basket itself, from basket 7
    print("  salt basket spacing", step)
    # the dashed arrow (white with a dark edge) over the cobbles
    wht = ((f.min(2) > 200) & (f.max(2) - f.min(2) < 45)).astype(np.uint8) * 255
    az = np.zeros((H, W), np.uint8)
    cv2.rectangle(az, (212, 305), (392, 398), 255, -1)
    arrow = cv2.dilate(wht & az, np.ones((11, 11), np.uint8)) & az
    cob = np.zeros((H, W), bool)
    cob[255:385, :] = True
    out = smooth_patch(out, arrow, cob, im[312:350, 560:640], sigmas=(4, 8, 16, 32), gain=1.0)
    # the supply baskets never move: clean ones from the start-screen panel go on top (covering the glow)
    p3 = cv2.resize(panel("09_salt.png", (14, 418, 722, 880)), None, fx=UP, fy=UP, interpolation=cv2.INTER_LANCZOS4)
    _, fb, _ = grab(p3, (2 * UP, 274 * UP, 230 * UP, 427 * UP), drop_grass=True, pad=3, iters=8)
    _, bb, _ = grab(p3, (472 * UP, 279 * UP, 696 * UP, 427 * UP), drop_grass=True, pad=3, iters=8)
    # take the supply baskets (and the fish basket's glow) out of the plate; the clean ones go on top at run time
    sup = np.zeros((H, W), np.uint8)
    cv2.rectangle(sup, (84, 258), (228, 378), 255, -1)
    cv2.rectangle(sup, (334, 266), (492, 386), 255, -1)
    cob2 = np.zeros((H, W), bool)
    cob2[245:382, 50:640] = True
    out = patch(out, sup, cob2 & (sup == 0), reach=(260, 40), step=(3, 3), chunk=30)
    save(fb, "salt/basket-fish.webp")
    save(bb, "salt/basket-bread.webp")
    fish = white_cut(im, (488, 30, 570, 75))
    bread = white_cut(im, (510, 60, 575, 95))
    dy = 132
    out = out[dy:]
    plate = upscale(out)
    save(plate, "salt/plate.webp", q=86)
    fish_b = cv2.resize(fish, None, fx=UP, fy=UP, interpolation=cv2.INTER_LANCZOS4)
    bread_b = cv2.resize(bread, None, fx=UP, fy=UP, interpolation=cv2.INTER_LANCZOS4)
    save(fish_b, "salt/fish.webp")
    save(bread_b, "salt/bread.webp")
    sheet([fish_b, bread_b, fb, bb], "salt")
    check("salt", plate)
    x_first, step = 15, 67.5
    targets = [[(x_first + i * step) * UP, (385 - dy) * UP, (x_first + 58 + i * step) * UP, (440 - dy) * UP] for i in range(10)]
    data["salt"] = {"plate": "places/salt/plate.webp", "w": plate.shape[1], "h": plate.shape[0],
                    "fish": {"src": "places/salt/fish.webp", "w": fish_b.shape[1], "h": fish_b.shape[0]},
                    "bread": {"src": "places/salt/bread.webp", "w": bread_b.shape[1], "h": bread_b.shape[0]},
                    "supplyFish": boxes_up((88, 264, 224, 374), dy), "supplyBread": boxes_up((338, 272, 486, 384), dy),
                    "basketFish": {"src": "places/salt/basket-fish.webp", "w": fb.shape[1], "h": fb.shape[0]},
                    "basketBread": {"src": "places/salt/basket-bread.webp", "w": bb.shape[1], "h": bb.shape[0]},
                    "baskets": targets}


# ------------------------------------------------------------------ Timbuktu: books onto the Old / New Testament shelves
def timbuktu():
    im = panel("10_timbuktu.png", (744, 505, 1432, 1020))  # panel 4
    H, W = im.shape[:2]
    f = im.astype(int)
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    # the instruction cloud's lower edge (white) and its purple lettering, just above the arch tops
    cl = ((f.min(2) > 195) & (hsv[..., 1] < 50)) | ((hsv[..., 0] > 120) & (hsv[..., 0] < 160) & (hsv[..., 1] > 80))
    cz = np.zeros((H, W), np.uint8)
    cz[118:172, 60:530] = 255
    cloud = cv2.dilate(cl.astype(np.uint8) * 255 & cz, np.ones((5, 5), np.uint8)) & cz
    out = cv2.inpaint(im, cloud, 6, cv2.INPAINT_TELEA)
    # the dashed arrow (white, dark edge) over the left bookcase's planks and the floor: copy along the rows
    az = np.zeros((H, W), np.uint8)
    cv2.rectangle(az, (180, 268), (335, 408), 255, -1)
    wht = ((f.min(2) > 200) & (f.max(2) - f.min(2) < 45)).astype(np.uint8) * 255
    arrow = cv2.dilate(wht & az, np.ones((11, 11), np.uint8)) & az
    out = smooth_patch(out, arrow, np.ones((H, W), bool), im[330:380, 600:640], sigmas=(3, 6, 12, 24), gain=0.4)
    # the three book stacks on the floor: copy floor tiles from the clear floor around them
    stacks = np.zeros((H, W), np.uint8)
    for x0, y0, x1, y1 in [(76, 398, 214, 515), (253, 393, 398, 515), (443, 403, 592, 515)]:
        cv2.rectangle(stacks, (x0, y0), (x1, y1), 255, -1)
    stacks = cv2.dilate(stacks, np.ones((15, 15), np.uint8))  # and the glow around the middle one
    floor = np.zeros((H, W), bool)
    floor[400:, 40:640] = True
    floor &= (hsv[..., 1] < 140) & (hsv[..., 2] > 120)
    f2 = out.astype(np.float32)
    low = nc(f2, stacks, floor, (6, 12, 24, 48, 96))
    tex = texture_from(im[415:487, 596:628], H, W, P=14, gain=1.0)
    fm = cv2.GaussianBlur((stacks > 0).astype(np.float32), (0, 0), 4)[..., None]
    out = np.clip(f2 * (1 - fm) + (low + tex) * fm, 0, 255).astype(np.uint8)
    dy = 158
    out = out[dy:]
    plate = upscale(out)
    save(plate, "timbuktu/plate.webp", q=86)
    check("timbuktu", plate)
    data["timbuktu"] = {"plate": "places/timbuktu/plate.webp", "w": plate.shape[1], "h": plate.shape[0],
                        "old": boxes_up((48, 300, 262, 385), dy), "new": boxes_up((418, 300, 638, 385), dy),
                        "pile": boxes_up((80, 410, 600, 512), dy)}


# ------------------------------------------------------------------ Bird Island: baby birds from the birdbath to their nests
def bird_island():
    im = panel("11_bird_island.png", (856, 488, 1660, 930))  # panel 4: three nests, the birdbath
    H, W = im.shape[:2]
    f = im.astype(int)
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    # dashed arrow over the soft background: smooth fill (it's out-of-focus there anyway)
    az = np.zeros((H, W), np.uint8)
    cv2.rectangle(az, (265, 150), (540, 298), 255, -1)
    wht = ((f.min(2) > 200) & (f.max(2) - f.min(2) < 45)).astype(np.uint8) * 255
    arrow = cv2.dilate(wht & az, np.ones((11, 11), np.uint8)) & az
    out = smooth_patch(im, arrow, np.ones((H, W), bool), im[150:200, 380:440], sigmas=(4, 8, 16, 32), gain=0.4)
    # the glowing bird above the rim: smooth background
    up = np.zeros((H, W), np.uint8)
    cv2.ellipse(up, (222, 268), (70, 58), 0, 0, 360, 255, -1)
    up[300:] = 0
    out = smooth_patch(out, up, np.ones((H, W), bool), im[200:250, 20:80], sigmas=(4, 8, 16, 32, 64), gain=0.3)
    # the bird's lower half in the water and the pointing hand over the basin wall: copy along the basin's rows
    low = np.zeros((H, W), np.uint8)
    cv2.ellipse(low, (222, 268), (70, 58), 0, 0, 360, 255, -1)
    low[:300] = 0
    cv2.rectangle(low, (210, 292), (292, 378), 255, -1)
    ok = np.zeros((H, W), bool)
    ok[288:385, 20:450] = True
    out = patch(out, low, ok, reach=(190, 8), step=(2, 2), chunk=24)
    # counter cloud top right (only its lower part survives the crop): smooth leaves; the HUD buttons sit there
    cc = np.zeros((H, W), np.uint8)
    cc[50:96, 568:804] = 255
    leaves = np.ones((H, W), bool)
    leaves[:100, 560:] = False
    out = smooth_patch(out, cc, leaves, im[150:200, 480:540], sigmas=(6, 12, 24, 48), gain=0.3)
    out = out[94:]
    plate = upscale(out)
    save(plate, "bird-island/plate.webp", q=86)
    check("bird", plate)
    # baby birds from panel 3 (start screen: three on the birdbath)
    p3 = cv2.resize(panel("11_bird_island.png", (14, 488, 822, 930)), None, fx=UP, fy=UP, interpolation=cv2.INTER_LANCZOS4)
    birds = []
    outs = []
    for i, b in enumerate([(155, 78, 278, 190), (335, 120, 462, 232), (515, 138, 635, 238)]):
        _, rgba, _ = grab(p3, tuple(v * UP for v in b), drop_grass=False)
        save(rgba, f"bird-island/bird-{i + 1}.webp")
        outs.append(rgba)
        birds.append({"id": f"bird-{i + 1}", "src": f"places/bird-island/bird-{i + 1}.webp", "w": rgba.shape[1], "h": rgba.shape[0]})
    sheet(outs, "bird")
    dy = 94
    data["bird-island"] = {"plate": "places/bird-island/plate.webp", "w": plate.shape[1], "h": plate.shape[0], "birds": birds,
                           "bath": boxes_up((80, 290, 400, 345), dy),
                           "nests": [boxes_up((42, 100, 170, 168), dy), boxes_up((538, 108, 712, 198), dy), boxes_up((608, 258, 768, 340), dy)]}


# ------------------------------------------------------------------ Happy Valley: litter into the green bin
def happy_valley():
    im = panel("12_happy_valley.png", (14, 488, 822, 930))  # panel 3
    H, W = im.shape[:2]
    big = cv2.resize(im, None, fx=UP, fy=UP, interpolation=cv2.INTER_LANCZOS4)
    litter = [(375, 255, 400, 268), (415, 268, 450, 287), (285, 275, 312, 291), (192, 292, 228, 312), (206, 316, 255, 348),
              (133, 351, 200, 385), (497, 293, 530, 305), (538, 315, 583, 342), (575, 350, 658, 386), (722, 314, 752, 328)]
    mask = np.zeros((H, W), np.uint8)
    items = []
    outs = []
    for i, b in enumerate(litter):
        km, rgba, (x, y) = pop_cut(big, tuple(v * UP for v in b))
        save(rgba, f"happy-valley/litter-{i + 1}.webp")
        outs.append(rgba)
        items.append({"id": f"litter-{i + 1}", "src": f"places/happy-valley/litter-{i + 1}.webp", "x": x, "y": y - 58 * UP, "w": rgba.shape[1], "h": rgba.shape[0]})
        cv2.rectangle(mask, (b[0] - 3, b[1] - 3), (b[2] + 3, b[3] + 4), 255, -1)
    sheet(outs, "hv")
    cv2.ellipse(mask, (388, 362), (155, 82), 0, 0, 360, 255, -1)  # PLAY cloud
    cv2.rectangle(mask, (240, 300), (540, 442), 255, -1)
    f = im.astype(int)
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    road = (hsv[..., 1] < 92) & (hsv[..., 2] > 105) & (hsv[..., 2] < 210)
    allowed = np.zeros((H, W), bool)
    allowed[235:442, 110:700] = True
    allowed &= road
    # pieces sitting on the road get road; pieces on the kerb or verge get a plain inpaint
    road_m = np.zeros_like(mask)
    for b in litter:
        ring = np.zeros_like(mask)
        cv2.rectangle(ring, (b[0] - 8, b[1] - 8), (b[2] + 8, b[3] + 8), 255, -1)
        cv2.rectangle(ring, (b[0] - 3, b[1] - 3), (b[2] + 3, b[3] + 4), 0, -1)
        if road[ring > 0].mean() > 0.7:
            cv2.rectangle(road_m, (b[0] - 3, b[1] - 3), (b[2] + 3, b[3] + 4), 255, -1)
    road_m |= mask & cv2.dilate(((np.arange(W)[None, :] > 230) & (np.arange(W)[None, :] < 550) & (np.arange(H)[:, None] > 280)).astype(np.uint8) * 255, None)
    grass_m = mask & ~road_m
    out = smooth_patch(im, road_m, road, im[238:262, 420:470], gain=0.55)
    out = cv2.inpaint(out, grass_m, 5, cv2.INPAINT_TELEA)
    out = out[58:]
    plate = upscale(out)
    save(plate, "happy-valley/plate.webp", q=86)
    check("hv", plate)
    data["happy-valley"] = {"plate": "places/happy-valley/plate.webp", "w": plate.shape[1], "h": plate.shape[0], "litter": items,
                            "bin": boxes_up((55, 205, 172, 338), 58)}


if __name__ == "__main__":
    only = os.environ.get("ONLY")
    for name, fn in [("baa", baa), ("salt", salt), ("timbuktu", timbuktu), ("bird-island", bird_island), ("happy-valley", happy_valley)]:
        if not only or only == name:
            fn()
    path = os.path.join(OUT, "places.json")
    old = json.load(open(path)) if os.path.exists(path) else {}
    old.update(data)
    json.dump(old, open(path, "w"), indent=1, default=int)
