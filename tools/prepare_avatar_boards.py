"""My Profile puppet layers cut from the three Baby Junebug boards (Dec 2026).

    python3 tools/prepare_avatar_boards.py <boards-dir> [checks-dir]

<boards-dir> holds hair.png (Hair Style Board, 16 heads), glasses.png (Glasses Style Board) and outfit.png
(Outfit Board, 8 figures). Every layer is a transparent WebP on one canvas, stacked by the app:

  skin-<outfit>-<tone>  arms / hands / legs of that outfit's figure, re-tinted to the tone (under the clothes)
  outfit-<id>           that figure's clothes and shoes (its own beanie head removed)
  head-<tone>           the bald "No Hair" head (face, ears, eyes, mouth), re-tinted
  hair-<id>-<colour>    one hairstyle, lined up on the head by the eyes; black is the board's own
  glasses-<id>          glasses from the glasses board, lined up by the eyes

Alignment: every head on the boards is found by its eyes (black beads) and mouth (red felt); the bald head is the
reference. Outfit figures are placed so their mouth (the old head) sits where the new head's mouth goes.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

from avatar_tint import bleed, tint_skin

BOARDS = sys.argv[1]
CHECK = sys.argv[2] if len(sys.argv) > 2 else None
OUT = os.environ.get("AVATAR_OUT") or os.path.join(os.path.dirname(__file__), "..", "field-trip", "avatar")

hairb = cv2.imread(os.path.join(BOARDS, "hair.png"))
glassb = cv2.imread(os.path.join(BOARDS, "glasses.png"))
outb = cv2.imread(os.path.join(BOARDS, "outfit.png"))


def hsv_of(im):
    h = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    return h[..., 0].astype(int), h[..., 1].astype(int), h[..., 2].astype(int)


def skin_of(im):
    h, s, v = hsv_of(im)
    return (h >= 3) & (h <= 19) & (s >= 95) & (v >= 55) & (v <= 235)


def red_of(im):
    h, s, v = hsv_of(im)
    return ((h <= 5) | (h >= 172)) & (s > 150) & (v > 110)


def largest(mask):
    nl, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    if nl < 2:
        return mask & False
    return lab == 1 + np.argmax(st[1:, 4])


def fill_holes(m):
    m = m.astype(np.uint8)
    inv = 1 - m
    nl, lab = cv2.connectedComponents(inv)
    border = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    out = m.copy()
    for i in range(1, nl):
        if i not in border:
            out[lab == i] = 1
    return out.astype(bool)


def find_eyes(im, box):
    x0, y0, w, h = box
    roi = im[y0:y0 + h, x0:x0 + w]
    _, _, v = hsv_of(roi)
    dark = (v < 60).astype(np.uint8)
    sk = skin_of(roi).astype(np.uint8)
    nl, lab, st, cen = cv2.connectedComponentsWithStats(dark)
    c = []
    for i in range(1, nl):
        bx, by, bw, bh, a = st[i]
        if not (25 <= a <= 500) or not (0.6 < bw / bh < 1.6) or a / (bw * bh) < 0.55:
            continue
        one = (lab == i).astype(np.uint8)
        ring = cv2.dilate(one, np.ones((9, 9), np.uint8)) - cv2.dilate(one, np.ones((3, 3), np.uint8))
        frac = sk[ring > 0].mean()
        if frac >= 0.4:
            c.append((cen[i][0] + x0, cen[i][1] + y0, a, frac))
    best = None
    for a in c:
        for b in c:
            if a[0] >= b[0]:
                continue
            dx, dy = b[0] - a[0], abs(b[1] - a[1])
            if not (25 < dx < 110) or dy > 0.3 * dx or max(a[2], b[2]) > 2.2 * min(a[2], b[2]):
                continue
            score = a[3] + b[3] - dy / 50 - abs(a[2] - b[2]) / 300
            if best is None or score > best[0]:
                best = (score, a, b)
    return None if best is None else np.float32([best[1][:2], best[2][:2]])


def find_mouth(im, box):
    x0, y0, w, h = box
    m = largest(red_of(im[y0:y0 + h, x0:x0 + w]))
    ys, xs = np.nonzero(m)
    return np.float32([xs.mean() + x0, ys.max() + y0, xs.max() - xs.min()])  # centre x, bottom y, width


def sim_from_eyes(src, dst):
    """2x3 similarity transform taking eye pair src onto eye pair dst."""
    (a, b), (c, d) = src, dst
    vs, vd = b - a, d - c
    s = np.linalg.norm(vd) / np.linalg.norm(vs)
    ang = np.arctan2(vd[1], vd[0]) - np.arctan2(vs[1], vs[0])
    R = s * np.float32([[np.cos(ang), -np.sin(ang)], [np.sin(ang), np.cos(ang)]])
    t = c - R @ a
    return np.hstack([R, t[:, None]]).astype(np.float32)


# ------------------------------------------------------------------ the boards' layout
HAIR_ROWS = [[64, 369, 659, 949, 1235], [87, 378, 646, 939, 1224], [57, 303, 557, 814, 1053, 1290]]
HAIR_Y = [148, 449, 741]
HAIR_IDS = [("short-afro", "Short Afro"), ("low-fade", "Low Fade"), ("coils", "Coils"), ("twist-top", "Twist Top"), ("cornrows", "Cornrows"),
            ("short-locs", "Short Locs"), ("waves", "Waves"), ("afro-puffs", "Afro Puffs"), ("box-braids", "Box Braids"), ("long-twist", "Long Twist"),
            ("curly-bob", "Curly Bob"), ("ponytail", "Ponytail"), ("double-buns", "Double Buns"), ("straight-bob", "Straight Bob"), ("side-part", "Side Part"), ("none", "No Hair")]
hair_cells = [(x, HAIR_Y[r], 255, 230) for r, row in enumerate(HAIR_ROWS) for x in row]
EYE_FIX = {"short-afro": np.float32([[158, 240], [222, 234]])}  # the eye finder misses this one

GLASS_IDS = [("none", "No glasses"), ("round", "Round"), ("rectangle", "Rectangle"), ("blue", "Blue frames"), ("pink", "Pink frames"), ("sun", "Sunglasses")]
glass_cells = [(140 + c * 445, 100 + r * 440, 370, 320) for r in range(2) for c in range(3)]

OUTFIT_IDS = [("varsity-s", "Varsity jacket"), ("christian-tee", "Christian tee"), ("john316-tee", "John 3:16 tee"), ("varsity-b", "Varsity track suit"),
              ("good-vibes", "Good vibes"), ("smiley-tee", "Smiley tee"), ("flannel", "Flannel hoodie"), ("utility-skirt", "Utility vest & skirt")]
outfit_cells = [(c * 362, 70 + r * 480, 362, 480) for r in range(2) for c in range(4)]

# ------------------------------------------------------------------ canvas
K = 2.0                       # canvas px per outfit-board px
CW, CH = 600, 1100            # canvas
ANCHOR = np.float32([300, 420])  # where every figure's mouth-bottom centre lands (head mouth bottom too)

bald_box = hair_cells[-1]
bald_eyes = find_eyes(hairb, bald_box)
bald_mouth = find_mouth(hairb, bald_box)
out_mouth_w = np.mean([find_mouth(outb, (b[0], b[1], b[2], 300))[2] for b in outfit_cells])
HEAD_S = K * out_mouth_w / bald_mouth[2]  # hair-board px -> canvas px
# the bald head's transform onto the canvas (pure scale + shift: it is the reference)
T_head = np.float32([[HEAD_S, 0, ANCHOR[0] - HEAD_S * bald_mouth[0]], [0, HEAD_S, ANCHOR[1] - HEAD_S * bald_mouth[1]]])
EYES = (T_head[:, :2] @ bald_eyes.T).T + T_head[:, 2]
print("head scale", round(float(HEAD_S), 3), "eyes on canvas", EYES.round(1).tolist())


def warp(im, T):
    return cv2.warpAffine(im, T, (CW, CH), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=(255, 255, 255))


def warpm(m, T):
    return cv2.warpAffine(m.astype(np.float32), T, (CW, CH), flags=cv2.INTER_LINEAR) > 0.5


def head_mask(im, box, mouth):
    """Felt head + ears + face (no collar): skin/red/dark pixels connected to the face, above the chin."""
    x0, y0, w, h = box
    roi = im[y0:y0 + h, x0:x0 + w]
    hh, ss, vv = hsv_of(roi)
    yy = np.arange(h)[:, None] + y0
    felt = skin_of(roi) | red_of(roi) | (vv < 70)
    chin = mouth[1] + 0.13 * mouth[2]
    felt &= yy < chin
    felt = cv2.morphologyEx(felt.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)).astype(bool)
    m = fill_holes(largest(felt))
    full = np.zeros(im.shape[:2], bool)
    full[y0:y0 + h, x0:x0 + w] = m
    return full


def hair_mask(im, box, eyes, near=None):
    """Dark hair (and any felt scalp between rows) above / around the face, without eyes and brows."""
    x0, y0, w, h = box
    roi = im[y0:y0 + h, x0:x0 + w]
    lab = cv2.cvtColor(roi, cv2.COLOR_BGR2LAB).astype(np.float32)
    L, A, B = lab[..., 0] * 100 / 255, lab[..., 1] - 128, lab[..., 2] - 128
    chroma = np.hypot(A, B)
    dark = ((L < 32) | ((L < 48) & (chroma < 14))) & ~(B < -12)  # not the navy label text / collar lines
    dark = dark.astype(np.uint8)
    # eyes and brows: the dark islands around the eyes
    yy, xx = np.mgrid[0:h, 0:w]
    feat = np.zeros((h, w), bool)
    d = np.linalg.norm(eyes[1] - eyes[0])
    for e in eyes:
        ex, ey = e[0] - x0, e[1] - y0
        feat |= (xx - ex) ** 2 + (yy - ey) ** 2 < (0.2 * d) ** 2
        feat |= ((xx - ex) / (0.42 * d)) ** 2 + ((yy - (ey - 0.42 * d)) / (0.17 * d)) ** 2 < 1  # brow band
    nl, labs, st, _ = cv2.connectedComponentsWithStats(dark)
    keep = np.zeros((h, w), bool)
    for i in range(1, nl):
        comp = labs == i
        if st[i, 4] < 30:
            continue
        if near is not None and not (comp & near[y0:y0 + h, x0:x0 + w]).any():
            continue  # not attached to this head
        inside = (comp & feat).sum() / st[i, 4]
        if inside > 0.5 and st[i, 4] < 0.06 * d * d * 4:  # a brow or an eye
            continue
        keep |= comp
    # lighter strands inside the hair mass
    keep = cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)).astype(bool)
    for e in eyes:  # never cover the eyes
        ex, ey = e[0] - x0, e[1] - y0
        keep &= ~((xx - ex) ** 2 + (yy - ey) ** 2 < (0.16 * d) ** 2)
    full = np.zeros(im.shape[:2], bool)
    full[y0:y0 + h, x0:x0 + w] = keep
    return full


def cell_hair(hid, box, eyes):
    if hid == "none":
        return np.zeros(hairb.shape[:2], bool)
    mouth = find_mouth(hairb, box)
    near = cv2.dilate(head_mask(hairb, (box[0] - 20, box[1] - 20, box[2] + 40, box[3] + 20), mouth).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
    y0 = box[1] - 30
    m = hair_mask(hairb, (box[0] - 30, y0, box[2] + 60, min(box[3] + 110, hairb.shape[0] - y0)), eyes, near)
    # hair never covers the middle of the face below the eyes: the dark inside of the mouth and the shadow
    # under the chin look like hair to the mask, and took the hair colour
    d = np.linalg.norm(eyes[1] - eyes[0])
    yy, xx = np.mgrid[0:m.shape[0], 0:m.shape[1]]
    x0, y0, w, h = box
    face = np.zeros(m.shape, bool)
    face[y0:y0 + h, x0:x0 + w] = fill_holes(largest(skin_of(hairb[y0:y0 + h, x0:x0 + w]) | red_of(hairb[y0:y0 + h, x0:x0 + w])))
    face = cv2.erode(face.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool)
    below = yy > eyes[:, 1].mean() + 0.3 * d
    # the mouth (its red, and the dark rim inside it out to the corners), padded
    red = largest(red_of(hairb[y0:y0 + h, x0:x0 + w]))
    hull = np.zeros((h, w), np.uint8)
    cv2.fillConvexPoly(hull, cv2.convexHull(np.argwhere(red)[:, ::-1].astype(np.int32)), 1)
    r = max(3, int(0.2 * d))
    hull = cv2.dilate(hull, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
    mz = np.zeros(m.shape, bool)
    mz[y0:y0 + h, x0:x0 + w] = hull > 0
    mid = np.abs(xx - mouth[0]) < 0.5 * mouth[2]
    m &= ~(below & ((face & mid) | (face & mz) | (mid & (yy > mouth[1]))))
    nl, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8))
    for i in range(1, nl):  # crumbs left behind
        if st[i, 4] < 40:
            m[lab == i] = False
    return m


def glasses_eyes():
    found = [find_eyes(glassb, b) for b in glass_cells]
    # the sunglasses hide the eyes: take the frames cell above it, shifted by how far the mouth moved
    d = find_mouth(glassb, glass_cells[5])[:2] - find_mouth(glassb, glass_cells[2])[:2]
    d[1] = find_mouth(glassb, glass_cells[5])[1] - find_mouth(glassb, glass_cells[2])[1]
    found[5] = found[2] + d
    return found


def glasses_mask(gid, box, eyes):
    x0, y0, w, h = box
    roi = glassb[y0:y0 + h, x0:x0 + w]
    hh, ss, vv = hsv_of(roi)
    lab = cv2.cvtColor(roi, cv2.COLOR_BGR2LAB).astype(np.float32)
    L = lab[..., 0] * 100 / 255
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.linalg.norm(eyes[1] - eyes[0])
    c = (eyes[0] + eyes[1]) / 2 - [x0, y0]
    band = (np.abs(xx - c[0]) < 1.18 * d) & (np.abs(yy - c[1]) < 0.56 * d)
    if gid == "blue":
        m = (hh >= 95) & (hh <= 125) & (ss > 90) & (vv > 60)
    elif gid == "pink":
        m = (((hh >= 150) | (hh <= 3)) & (ss > 35) & (ss < 170) & (vv > 150)) & ~skin_of(roi)
    else:  # black frames and sunglasses
        m = L < 30
    m = largest(m & band)
    m = cv2.dilate(m.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & band
    if gid == "sun":
        m = fill_holes(m)
    full = np.zeros(glassb.shape[:2], bool)
    full[y0:y0 + h, x0:x0 + w] = m
    return full



TONES = {  # id: (label, sRGB mid-felt colour); texture and shading come from the boards
    "porcelain": ("Porcelain", (243, 211, 179)), "peach": ("Peach", (230, 181, 138)), "honey": ("Honey", (213, 161, 109)),
    "golden": ("Golden brown", (196, 138, 94)), "warm": ("Warm brown", (186, 128, 92)), "chestnut": ("Chestnut", (150, 96, 62)),
    "cocoa": ("Cocoa", (112, 70, 48)), "deep": ("Deep cocoa", (78, 50, 37)),
}
HAIR_COLORS = {  # id: (label, darkest RGB, lightest RGB, swatch); black is the board's own hair
    "black": ("Black", None, None, "#24201e"),
    "brown": ("Brown", (46, 27, 16), (150, 98, 60), "#6b4428"),
    "red": ("Red", (92, 28, 12), (226, 108, 52), "#b4482a"),
    "blonde": ("Blonde", (128, 92, 44), (246, 214, 138), "#dfb969"),
}


def tint_hair(bgr, m, lo, hi):
    out = bgr.astype(np.float32).copy()
    lum = out.mean(axis=2)
    a, b = np.percentile(lum[m], 2), np.percentile(lum[m], 98)
    t = np.clip((lum - a) / max(1.0, b - a), 0, 1) ** 0.8
    g = np.float32(lo[::-1]) + t[..., None] * (np.float32(hi[::-1]) - np.float32(lo[::-1]))
    out[m] = g[m]
    return out


def nearest_fill(bgr, src, dst):
    """paint the `dst` pixels the colour of the nearest `src` pixel"""
    _, lab = cv2.distanceTransformWithLabels((~src).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(src)
    col = np.zeros((lab.max() + 1, 3), np.float32)
    col[lab[ys, xs]] = bgr[ys, xs]
    out = bgr.astype(np.float32).copy()
    out[dst] = col[lab[dst]]
    return out


def save(name, bgr, mask, soften=0.6, edge=2):
    if edge:
        bgr = bleed(bgr, mask, edge)
    a = cv2.GaussianBlur(mask.astype(np.uint8) * 255, (0, 0), soften)
    out = np.dstack([np.clip(bgr, 0, 255).astype(np.uint8), a])
    p = os.path.join(OUT, f"{name}.webp")
    Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGRA2RGBA)).save(p, "WEBP", quality=86, method=6, alpha_quality=90)
    return os.path.getsize(p) // 1024


def outfit_bg():
    """Board background: flood from the edges through background-coloured pixels, with outlines as walls
    (the white tees and shoes are nearly the same colour as the board)."""
    g = cv2.cvtColor(outb, cv2.COLOR_BGR2GRAY)
    e = cv2.dilate(cv2.Canny(cv2.GaussianBlur(g, (3, 3), 0), 4, 12), np.ones((3, 3), np.uint8))
    near = outb.min(axis=2) > 228
    nl, lab = cv2.connectedComponents(((e == 0) & near).astype(np.uint8), connectivity=4)
    border = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    bg = np.isin(lab, list(border))
    # board showing through closed gaps (under the arms, between the legs): flat, board-coloured patches the
    # flood can't reach. Fabric, even a white tee, has weave and shading, so it is never this flat.
    gf = g.astype(np.float32)
    sd = np.sqrt(np.maximum(cv2.blur(gf * gf, (5, 5)) - cv2.blur(gf, (5, 5)) ** 2, 0))
    L = cv2.cvtColor(outb, cv2.COLOR_BGR2LAB).astype(np.float32)
    lc = np.median(L[bg], axis=0)
    flat = ((np.abs(L - lc).max(2) < 3.5) & (sd < 1.6)).astype(np.uint8)
    flat = cv2.morphologyEx(flat, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    nl, lab, st, _ = cv2.connectedComponentsWithStats(flat, connectivity=4)
    for i in range(1, nl):
        if st[i, 4] >= 25 and np.abs(L[lab == i].mean(0) - lc).max() < 1.6:
            bg |= lab == i
    for _ in range(3):
        bg |= cv2.dilate(bg.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & near & (e > 0)
    # the soft grey floor shadow round the shoes: colourless, smooth, light, and touching the board
    hh, ss, vv = hsv_of(outb)
    shadow = (ss < 26) & (vv > 150) & (sd < 3.5) & ~bg
    for (x0, y0, w, h) in outfit_cells:
        low = np.zeros(bg.shape, bool)
        low[y0 + int(0.86 * h):y0 + h, x0:x0 + w] = True
        sh = (shadow & low).astype(np.uint8)
        for _ in range(12):  # grow out from the board
            sh_bg = cv2.dilate(bg.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & sh.astype(bool)
            if not (sh_bg & ~bg).any():
                break
            bg |= sh_bg
    return bg


def build():
    os.makedirs(OUT, exist_ok=True)
    for fn in os.listdir(OUT):
        if fn.endswith(".webp"):
            os.remove(os.path.join(OUT, fn))
    man = {"canvas": [CW, CH], "eyes": EYES.round(1).tolist(), "source": "Baby Junebug hair, glasses and outfit boards (tools/prepare_avatar_boards.py)",
           "skin": [], "outfits": [], "hair": [], "hairColors": [], "glasses": []}
    # ---- head (bald) in every tone
    hm = head_mask(hairb, bald_box, bald_mouth)
    # a fleck of red felt below the chin (not the mouth) rode along: drop it, and any thin spur with it
    red = red_of(hairb) & hm
    hm &= ~(red & ~largest(red))
    hm = largest(cv2.morphologyEx(hm.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))).astype(bool))
    # the pale highlight along the upper lip fell outside the felt: it left see-through specks there. Close them
    # and paint them from the felt and mouth around them
    whole = fill_holes(cv2.morphologyEx(hm.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)).astype(bool))
    gaps = whole & ~hm
    hm = whole
    board = cv2.inpaint(hairb, gaps.astype(np.uint8) * 255, 4, cv2.INPAINT_TELEA) if gaps.any() else hairb
    # every felt pixel takes the tone (highlights included), only the eyes, brows and mouth keep their colour.
    # The mouth is red felt shading to deep maroon at the top, under the lip: by hue, at any brightness (by
    # brightness alone the maroon fell outside it, was tinted as skin, and turned pale tan on light tones)
    hh, ss, vv = hsv_of(board)
    reddish = ((hh <= 6) | (hh >= 168)) & (ss > 110) & (vv > 25)
    seed = red_of(board) & hm
    nl, lab = cv2.connectedComponents((reddish & hm).astype(np.uint8))
    mouth = np.isin(lab, np.unique(lab[seed & (lab > 0)]))
    mouth = fill_holes(cv2.morphologyEx(mouth.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)).astype(bool)) & hm
    # its rim pixels are half felt, half red: tinted, they made a light line round the mouth on dark tones
    rim = cv2.dilate(mouth.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & hm & ~mouth & ((hh <= 12) | (hh >= 168))
    core = cv2.erode(mouth.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=2).astype(bool)
    board = nearest_fill(board, core, rim | (mouth & ~core)).astype(np.uint8)  # the mouth's own edge is half felt too  # so they take the mouth's own red, not the board's tan
    mouth |= rim
    feat = fill_holes(mouth | (vv < 80)) & hm
    print("head: lip gaps", int(gaps.sum()), "mouth px", int(mouth.sum()))
    hrgb, ha = warp(board, T_head), warpm(hm, T_head)
    hskin = ha & warpm(hm & ~feat, T_head)
    for tid, (label, rgb) in TONES.items():
        save(f"head-{tid}", tint_skin(hrgb, hskin, rgb), ha)
        man["skin"].append({"id": tid, "label": label, "src": f"avatar/head-{tid}.webp", "swatch": "#%02x%02x%02x" % rgb})
    # ---- hair
    for (hid, label), box in zip(HAIR_IDS, hair_cells):
        if hid == "none":
            man["hair"].append({"id": "none", "label": label, "src": None})
            continue
        eyes = EYE_FIX.get(hid)
        if eyes is None:
            eyes = find_eyes(hairb, box)
        T = sim_from_eyes(eyes, EYES)
        m = warpm(cell_hair(hid, box, eyes), T)
        rgb = warp(hairb, T)
        # the board's pale seam between this hair and its own face would show as a white outline round the new
        # head: fill thin gaps between the hair and the head with the nearest hair
        seam = cv2.morphologyEx((m | ha).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))).astype(bool)
        seam &= ~m & ~cv2.erode(ha.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
        seam &= cv2.dilate(m.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
        if seam.any():
            # from the hair a few pixels in (its own edge is part board-white), a touch darker: it is in the
            # shadow behind the face
            core = cv2.erode(m.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=3).astype(bool)
            src = core if core.sum() > 50 else m
            # the hair's own pale edge along the seam goes too
            redo = seam | (m & ~src & cv2.dilate(seam.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool))
            rgb = nearest_fill(rgb, src, redo)
            rgb[redo] *= 0.82
            m = m | seam
        colors = {}
        for cid, (_, lo, hi, _) in HAIR_COLORS.items():
            src = rgb if lo is None else tint_hair(rgb, m, lo, hi)
            save(f"hair-{hid}-{cid}", src, m)
            colors[cid] = f"avatar/hair-{hid}-{cid}.webp"
        man["hair"].append({"id": hid, "label": label, "src": colors["black"], "colors": colors})
    man["hairColors"] = [{"id": k, "label": v[0], "swatch": v[3]} for k, v in HAIR_COLORS.items()]
    # ---- glasses
    for (gid, label), box, eyes in zip(GLASS_IDS, glass_cells, glasses_eyes()):
        if gid == "none":
            man["glasses"].append({"id": "none", "label": label, "src": None})
            continue
        T = sim_from_eyes(eyes, EYES)
        save(f"glasses-{gid}", warp(glassb, T), warpm(glasses_mask(gid, box, eyes), T), soften=0.5)
        man["glasses"].append({"id": gid, "label": label, "src": f"avatar/glasses-{gid}.webp"})
    # ---- outfits: the figure below its old head, its skin re-tinted underneath
    bg = outfit_bg()
    olab = cv2.cvtColor(cv2.GaussianBlur(outb, (5, 5), 0), cv2.COLOR_BGR2LAB).astype(np.float32)
    yy = np.arange(outb.shape[0])[:, None]
    for (oid, label), (x0, y0, w, h) in zip(OUTFIT_IDS, outfit_cells):
        cell = np.zeros(outb.shape[:2], bool)
        cell[y0:y0 + h, x0:x0 + w] = True
        mo = find_mouth(outb, (x0, y0, w, 300))
        cut = mo[1] + 0.07 * mo[2]
        fig = largest(cell & ~bg)
        body = fig & (yy > cut)
        yb = np.nonzero(fig)[0].max()
        face = cell & skin_of(outb) & (yy < mo[1]) & (yy > mo[1] - 60)
        px = olab[face]
        Ci = np.linalg.inv(np.cov(px.T) + np.eye(3) * 4)
        d = olab - px.mean(0)
        sk = body & (np.einsum("...i,ij,...j", d, Ci, d) < 9) & (yy < yb - 0.085 * (yb - mo[1] + 90))
        sk = cv2.morphologyEx(sk.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
        # the lit rim of an arm or leg falls outside the face colour: grow the skin a few pixels into felt-ish
        # pixels next to the board, so a dark tone has no pale outline
        dist = np.einsum("...i,ij,...j", d, Ci, d)
        hh, ss, vv = hsv_of(outb)
        legs_end = yy < yb - 0.085 * (yb - mo[1] + 90)  # not the shoes
        loose = body & legs_end & (dist < 40) & (hh >= 2) & (hh <= 24) & (ss > 60)
        nearbg = cv2.dilate(bg.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
        for _ in range(4):
            sk |= cv2.dilate(sk.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & loose & nearbg
        # shaded felt (the inside of an arm against the body) is darker than the face but still felt
        shaded = body & legs_end & (dist < 90) & (hh >= 3) & (hh <= 20) & (ss > 85) & (vv < 200)
        for _ in range(10):
            sk |= cv2.dilate(sk.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & shaded
        # near the feet, tan suede shoes match the felt's hue: only the saturated felt is leg
        feet = yy > yb - 0.2 * (yb - mo[1] + 90)
        sk &= ~(feet & (ss < 122))
        sk = cv2.morphologyEx(sk.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
        nl, lab, st, _ = cv2.connectedComponentsWithStats(sk.astype(np.uint8))
        for i in range(1, nl):  # crumbs of tan fabric, not limbs
            if st[i, 4] < 120:
                sk[lab == i] = False
        rows = fig[int(mo[1]) + 20:int(mo[1]) + 40]
        cx = np.nonzero(rows)[1].mean()  # torso centre just below the old head = where the new head's mouth sits
        T = np.float32([[K, 0, ANCHOR[0] - K * cx], [0, K, ANCHOR[1] - K * mo[1]]])
        rgb, b_a, s_a = warp(outb, T), warpm(body, T), warpm(sk, T)
        save(f"outfit-{oid}", rgb, b_a & ~s_a)
        skins = {}
        grown = cv2.dilate(s_a.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & b_a
        for tid, (_, trgb) in TONES.items():
            save(f"skin-{oid}-{tid}", tint_skin(rgb, s_a, trgb), grown)
            skins[tid] = f"avatar/skin-{oid}-{tid}.webp"
        man["outfits"].append({"id": oid, "label": label, "src": f"avatar/outfit-{oid}.webp", "skin": skins})
    json.dump(man, open(os.path.join(OUT, "avatar.json"), "w"), indent=1)
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) // 1024
    print("layers", len(os.listdir(OUT)) - 1, "total", total, "KB")
    return man


def compose(man, outfit, tone, hair, color, glasses):
    canvas = np.full((CH, CW, 3), 238, np.float32)
    o = next(x for x in man["outfits"] if x["id"] == outfit)
    srcs = [o["skin"][tone], o["src"], f"avatar/head-{tone}.webp"]
    hh = next(x for x in man["hair"] if x["id"] == hair)
    if hh["src"]:
        srcs.append(hh["colors"][color])
    g = next(x for x in man["glasses"] if x["id"] == glasses)
    if g["src"]:
        srcs.append(g["src"])
    for sp in srcs:
        im = np.asarray(Image.open(os.path.join(OUT, "..", sp)).convert("RGBA")).astype(np.float32)
        a = im[..., 3:] / 255
        canvas = canvas * (1 - a) + im[..., [2, 1, 0]] * a
    return canvas.astype(np.uint8)


if __name__ == "__main__":
    man = build()
    if CHECK:
        looks = [("varsity-s", "warm", "short-afro", "black", "none"), ("christian-tee", "porcelain", "side-part", "blonde", "round"),
                 ("john316-tee", "deep", "twist-top", "black", "none"), ("varsity-b", "chestnut", "waves", "brown", "rectangle"),
                 ("good-vibes", "peach", "straight-bob", "red", "pink"), ("smiley-tee", "cocoa", "afro-puffs", "black", "blue"),
                 ("flannel", "honey", "low-fade", "brown", "sun"), ("utility-skirt", "golden", "box-braids", "black", "none")]
        cv2.imwrite(os.path.join(CHECK, "looks.jpg"), np.hstack([cv2.resize(compose(man, *l), (300, 530)) for l in looks]))
