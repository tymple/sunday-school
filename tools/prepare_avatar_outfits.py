"""Builder / entrance puppet outfits from the transparent neutral-pose renders (Dec 2026), and the felt neck.

    python3 tools/prepare_avatar_outfits.py "<outfits base position transparent>" [checks-dir]

Each file shows one figure standing, arms down, in its beanie. Replaces:

  outfit-<id>.webp        the clothes and shoes (the old head, beanie and neck removed)
  skin-<id>-<tone>.webp   arms, hands and legs in that skin tone (under the clothes)
                          (these two on the body canvas: the head canvas plus BODY_PAD px each side, so the hands of
                          the widest arms are never cut off; avatar.json "body" says so)
  neck-<tone>.webp        a felt neck, drawn under the clothes and the head: it shows between the chin and the
                          collar (NECK_SHOW px), so the head is always joined to the body

The figure is scaled so its mouth matches the head layer's, and placed so its collar sits NECK_SHOW px below the
chin. Run tools/prepare_avatar_pose.py after this (it reads avatar.json and keeps the neck).
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

from avatar_tint import tint_skin

SRC = sys.argv[1]
CHECK = sys.argv[2] if len(sys.argv) > 2 else None
AV = os.environ.get("AVATAR_OUT") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "field-trip", "avatar")
man = json.load(open(os.path.join(AV, "avatar.json")))
CW, CH = man["canvas"]
ANCHOR = np.float32([300, 420])  # mouth-bottom centre on the head canvas
NECK_SHOW = 18  # felt neck between the chin and the collar, canvas px
BODY_PAD = 100  # the body canvas: this much wider than the head canvas on each side
BW = CW + 2 * BODY_PAD

FILES = {
    "varsity-s": "Cheerful Varsity Puppet Portrait.png",  # lime cargo trousers
    "christian-tee": "Colorful Christian Puppet Character.png",
    "john316-tee": "Friendly Puppet in Lime Shirt.png",
    "varsity-b": "Standing Felt Puppet in Varsity Jacket.png",  # cream track trousers
    "good-vibes": "Cheerful Good Vibes Puppet.png",
    "smiley-tee": "Cheerful Felt Puppet Boy Cutout.png",
    "flannel": "Full-Body Smiling Puppet in Streetwear.png",
    "utility-skirt": "Cheerful Puppet in Utility Outfit.png",
}
IDS = [o["id"] for o in man["outfits"]]
assert set(IDS) == set(FILES), (IDS, list(FILES))
TONES = {s["id"]: tuple(int(s["swatch"][i:i + 2], 16) for i in (1, 3, 5)) for s in man["skin"]}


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
    return mask & False if nl < 2 else lab == 1 + np.argmax(st[1:, 4])


def fill_holes(m):
    m = m.astype(np.uint8)
    nl, lab = cv2.connectedComponents(1 - m)
    border = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    out = m.astype(bool).copy()
    for i in range(1, nl):
        if i not in border:
            out[lab == i] = True
    return out


def nearest(labels, where):
    """each pixel of `where` takes the label of the nearest labelled (non-zero) pixel"""
    _, idx = cv2.distanceTransformWithLabels((labels == 0).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(labels)
    lut = np.zeros(idx.max() + 1, labels.dtype)
    lut[idx[ys, xs]] = labels[ys, xs]
    out = labels.copy()
    out[where] = lut[idx[where]]
    return out


def save(name, bgr, alpha):
    a = np.clip(alpha * 255, 0, 255).astype(np.uint8)
    out = np.dstack([np.clip(bgr, 0, 255).astype(np.uint8), a])
    Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGRA2RGBA)).save(os.path.join(AV, f"{name}.webp"), "WEBP", quality=88, method=6, alpha_quality=92)


# the head layer: its mouth width (the scale) and its chin
head = cv2.imread(os.path.join(AV, "head-warm.webp"), cv2.IMREAD_UNCHANGED)
HEAD_A = head[..., 3] > 128
hm = largest(red_of(head[..., :3]) & HEAD_A)
xs = np.nonzero(hm)[1]
HEAD_MOUTH_W = float(xs.max() - xs.min())
CX = int(ANCHOR[0])
CHIN_Y = int(np.nonzero(HEAD_A[:, CX])[0].max())  # chin bottom, mid-face
jaw = np.nonzero(HEAD_A[CHIN_Y - 30])[0]
JAW = (int(jaw.min()), int(jaw.max()))
print("head mouth", round(HEAD_MOUTH_W, 1), "chin", CHIN_Y, "jaw at chin-30", JAW)

checks = []
for oid in IDS:
    im = cv2.imread(os.path.join(SRC, FILES[oid]), cv2.IMREAD_UNCHANGED)
    ys, xs = np.nonzero(im[..., 3] > 8)
    p = 24
    im = cv2.copyMakeBorder(im, p, p, p, p, cv2.BORDER_CONSTANT, value=0)
    im = im[ys.min():ys.max() + 2 * p, xs.min():xs.max() + 2 * p]
    cell, A = im[..., :3].copy(), im[..., 3].astype(np.float32) / 255
    h, w = cell.shape[:2]
    fig = largest(A > 0.5)
    # the soft edge: its colour from just inside, so no pale (or dark) fringe from the render's background is left
    core = A > 0.96
    _, idx = cv2.distanceTransformWithLabels((~core).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    cy_, cx_ = np.nonzero(core)
    lut = np.zeros((idx.max() + 1, 3), np.uint8)
    lut[idx[cy_, cx_]] = cell[cy_, cx_]
    rim = (A > 0) & ~core
    cell[rim] = lut[idx[rim]]
    A = A * fig  # stray specks off the figure go
    hh, ss, vv = hsv_of(cell)
    yy, xx = np.mgrid[0:h, 0:w]
    yb = np.nonzero(fig)[0].max()
    m_ = largest(red_of(cell) & fig)
    my, mx = np.nonzero(m_)
    mo = np.float32([mx.mean(), my.max(), mx.max() - mx.min()])
    # old head: the beanie + the felt face round the mouth + ears and hair, above the chin
    chin = mo[1] + 0.10 * mo[2]
    beanie = (hh >= 105) & (hh <= 150) & (ss > 25) & (yy < mo[1])
    felt = (skin_of(cell) | red_of(cell) | (vv < 70)) & (yy < chin) & fig
    felt = cv2.morphologyEx(felt.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)).astype(bool)
    nl, lab = cv2.connectedComponents((felt | (beanie & fig)).astype(np.uint8))
    hits = np.bincount(lab[m_], minlength=nl)
    hits[0] = 0
    oldhead = lab == int(np.argmax(hits))
    oldhead = fill_holes(cv2.dilate(oldhead.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)) & fig
    above = fig & (yy < chin) & ~oldhead
    above = cv2.morphologyEx(above.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
    body = (fig & (yy >= chin)) | above
    # skin: like the face
    lab_ = cv2.cvtColor(cv2.GaussianBlur(cell, (3, 3), 0), cv2.COLOR_BGR2LAB).astype(np.float32)
    face = skin_of(cell) & (yy < mo[1]) & (yy > mo[1] - 0.9 * mo[2]) & oldhead
    px = lab_[face]
    Ci = np.linalg.inv(np.cov(px.T) + np.eye(3) * 4)
    d = lab_ - px.mean(0)
    dist = np.einsum("...i,ij,...j", d, Ci, d)
    legs_end = yy < yb - 0.06 * (yb - mo[1])
    sk = body & (dist < 10) & legs_end
    sk = cv2.morphologyEx(sk.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)).astype(bool)
    feet = yy > yb - 0.2 * (yb - mo[1])
    shaded = body & legs_end & ~feet & (dist < 90) & (hh >= 2) & (hh <= 22) & (ss > 70) & (vv < 225)
    for _ in range(6):
        sk |= cv2.dilate(sk.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & shaded
    sk &= ~(feet & ((ss < 130) | (dist > 6)))  # tan shoes
    sk &= ~((yy > mo[1] + 0.4 * (yb - mo[1])) & (ss < 125) & (vv > 195))  # sand-coloured shorts
    nl, lab, st, _ = cv2.connectedComponentsWithStats((body & ~sk).astype(np.uint8), connectivity=4)
    for i in range(1, nl):  # highlights the match missed, fully enclosed by felt
        if st[i, 4] < 400:
            comp = lab == i
            edge = cv2.dilate(comp.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & ~comp
            if (sk[edge] | ~body[edge]).mean() > 0.97 and sk[edge].mean() > 0.6:
                sk |= comp
    nl, lab, st, _ = cv2.connectedComponentsWithStats(sk.astype(np.uint8))
    outside = cv2.dilate((~fig).astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool)
    total = sk.sum()
    for i in range(1, nl):
        comp = lab == i
        # limbs reach the figure's edge; a patch inside the clothes (shadow on a cream vest) is cloth
        if st[i, 4] < 60 or (not (comp & outside).any() and st[i, 4] < 0.12 * total):
            sk[comp] = False

    # to the canvas: mouth on the head's mouth, then down (or up) so the collar sits NECK_SHOW px under the chin
    K = HEAD_MOUTH_W / mo[2]
    rows = fig[int(mo[1]) + 8:int(mo[1]) + 16]
    cx = 0.5 * (np.nonzero(rows)[1].mean() + mo[0]) if rows.any() else mo[0]
    T = np.float32([[K, 0, ANCHOR[0] - K * cx], [0, K, ANCHOR[1] - K * mo[1]]])
    wm0 = lambda m: cv2.warpAffine(m.astype(np.float32), T, (CW, CH), flags=cv2.INTER_LINEAR) > 0.5
    B0, SK0 = wm0(body), wm0(sk)
    h0, s0, _ = hsv_of(cv2.warpAffine(cell, T, (CW, CH), flags=cv2.INTER_LINEAR))
    feltc = (h0 >= 2) & (h0 <= 26) & (s0 >= 75)
    cloth = cv2.erode((B0 & ~SK0 & ~feltc).astype(np.uint8), np.ones((9, 1), np.uint8)).astype(bool)
    hw = 0.25 * (JAW[1] - JAW[0])
    cys = []
    for x in range(int(CX - hw), int(CX + hw) + 1):  # the collar: the first cloth under the chin, across the neck
        c = np.nonzero(cloth[CHIN_Y - 40:, x])[0]
        if c.size:
            cys.append(CHIN_Y - 40 + c.min())
    y_c = int(np.median(cys)) if cys else CHIN_Y
    T[1, 2] += CHIN_Y + NECK_SHOW - y_c
    yb_c = float((T[1, 0] * 0 + T[1, 1]) * yb + T[1, 2])  # the shoes' bottom on the canvas
    FOOT = CH - 22
    if yb_c > FOOT:
        f = (FOOT - (CHIN_Y + NECK_SHOW)) / (yb_c - (CHIN_Y + NECK_SHOW))
        pc = np.float32([CX, CHIN_Y + NECK_SHOW])
        T[:, :2] *= f
        T[:, 2] = pc + f * (T[:, 2] - pc)
        K *= f
        # the collar moved in x by the centring: keep it under the chin
    T[0, 2] += BODY_PAD  # onto the body canvas
    PCX, PJAW = CX + BODY_PAD, (JAW[0] + BODY_PAD, JAW[1] + BODY_PAD)
    interp = cv2.INTER_AREA if K < 1 else cv2.INTER_LANCZOS4
    pre = cell.astype(np.float32) * A[..., None]  # premultiplied, so the edge never darkens or pales
    bigp = cv2.warpAffine(pre, T, (BW, CH), flags=interp, borderValue=0)
    Aw = np.clip(cv2.warpAffine(A, T, (BW, CH), flags=interp, borderValue=0), 0, 1)
    big = np.clip(bigp / np.maximum(Aw, 1e-3)[..., None], 0, 255)
    wm = lambda m: cv2.warpAffine(m.astype(np.float32), T, (BW, CH), flags=cv2.INTER_LINEAR) > 0.5
    B, SK = wm(body), wm(sk)
    y_col = CHIN_Y + NECK_SHOW
    # the old neck: any felt above the collar round the neck goes (the neck layer takes its place)
    cyy, cxx = np.mgrid[0:CH, 0:BW]
    slab = SK & (cyy < y_col + 8) & (cyy > CHIN_Y - 140) & (cxx > PJAW[0] - 40) & (cxx < PJAW[1] + 40)
    slab = cv2.dilate(slab.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & SK
    B &= ~slab
    SK &= ~slab
    hb_, sb_, _ = hsv_of(np.clip(big, 0, 255).astype(np.uint8))
    feltw = (hb_ >= 2) & (hb_ <= 26) & (sb_ >= 75)
    front = cv2.erode((B & ~SK & ~feltw).astype(np.uint8), np.ones((7, 1), np.uint8)).astype(bool)
    nx0, nx1 = int(PCX - 0.36 * (JAW[1] - JAW[0])), int(PCX + 0.36 * (JAW[1] - JAW[0]))
    for x in range(nx0, nx1 + 1):
        c = np.nonzero(front[CHIN_Y - 20:, x])[0]
        top = CHIN_Y - 20 + (c.min() if c.size else 60)
        slab[CHIN_Y - 140:max(CHIN_Y - 140, top - 1), x] = True
    B &= ~slab
    SK &= ~slab
    gone = cv2.dilate(wm(oldhead & ~body).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) | slab
    part = np.zeros((CH, BW), np.uint8)
    part[B & ~SK] = 1
    part[SK] = 2
    vis = (Aw > 0.004) & ~gone
    part = nearest(part, vis & (part == 0) & cv2.dilate(B.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool))
    part[~vis] = 0
    bh, bs, bv = hsv_of(big.astype(np.uint8))
    dw = cv2.warpAffine(dist.astype(np.float32), T, (BW, CH), flags=cv2.INTER_LINEAR, borderValue=1e6)
    feltish = (bh <= 26) & ((bs >= 75) | ((bs >= 35) & (bv < 205))) & (bv >= 40) & (dw < 160)
    for _ in range(6):
        grow = cv2.dilate((part == 2).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & (part == 1) & feltish
        part[grow] = 2
    # the shoes (tan suede, cream clogs) are never skin, whatever their colour
    feet_c = int(T[1, 1] * (yb - 0.2 * (yb - mo[1])) + T[1, 2])
    # each foot: the shoe starts where the figure widens out from the leg (a tan suede shoe is felt-coloured, so
    # colour can't tell); nothing from there down is skin
    for xs_ in (slice(0, PCX), slice(PCX, BW)):
        side = part[:, xs_]
        wid = (side > 0).sum(1)
        w0 = np.median(wid[feet_c - 40:feet_c]) if feet_c > 40 else 0
        rows = np.nonzero(wid[feet_c:] > 1.12 * max(w0, 1))[0]
        if rows.size:
            sub = side[max(feet_c, feet_c + rows[0] - 2):]
            sub[sub == 2] = 1
    # crumbs of felt colour left on the clothes beside an arm (tan specks on a deep tone): skin
    cand = ((part == 1) & (bh >= 2) & (bh <= 24) & (bs >= 60) & (cyy <= feet_c)).astype(np.uint8)
    nearsk = cv2.dilate((part == 2).astype(np.uint8), np.ones((11, 11), np.uint8)).astype(bool)
    nl, lab, st, _ = cv2.connectedComponentsWithStats(cand)
    for i in range(1, nl):
        if st[i, 4] < 1500:
            comp = lab == i
            if (comp & nearsk).any():
                part[comp] = 2
    # specks off the figure (bits of the old beanie) go
    nl, lab, st, _ = cv2.connectedComponentsWithStats((part > 0).astype(np.uint8))
    if nl > 2:
        big_i = 1 + int(np.argmax(st[1:, 4]))
        for i in range(1, nl):
            if i != big_i and st[i, 4] < 400:
                part[lab == i] = 0
    soft = lambda m: cv2.GaussianBlur(m.astype(np.float32), (0, 0), 0.7)
    save(f"outfit-{oid}", big, Aw * soft(part == 1))
    tm = cv2.dilate((part == 2).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    sb = big.copy()
    good = (part == 2) & (bh <= 26) & (bs >= 35)
    _, sidx = cv2.distanceTransformWithLabels((~good).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    py_, px_ = np.nonzero(good)
    slut = np.zeros((sidx.max() + 1, 3), np.float32)
    slut[sidx[py_, px_]] = big[py_, px_]
    ring = tm & ~good
    sb[ring] = slut[sidx[ring]]
    under = soft(cv2.dilate((part == 2).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & (part > 0))
    skins = {}
    for tid, rgb in TONES.items():
        save(f"skin-{oid}-{tid}", tint_skin(sb, tm, rgb), Aw * under)
        skins[tid] = f"avatar/skin-{oid}-{tid}.webp"
    o = next(x for x in man["outfits"] if x["id"] == oid)
    o["src"] = f"avatar/outfit-{oid}.webp"
    o["skin"] = skins
    by, bx = np.nonzero(Aw > 0.5)
    print(oid, "scale", round(float(K), 3), "collar moved", CHIN_Y + NECK_SHOW - y_c, "px; body y", int(by.min()), "..", int(by.max()), "x", int(bx.min()) - BODY_PAD, "..", int(bx.max()) - BODY_PAD)
    checks.append(oid)

# ---- the neck: felt from the head's own cheeks (so it matches each tone), a short column under the chin that
# narrows a touch at the top, shaded where the chin overhangs it
NW = 0.62 * (JAW[1] - JAW[0])  # as wide as the chin
NT, NB = CHIN_Y - 60, CHIN_Y + NECK_SHOW + 70  # hidden under the chin above, under the collar below
nyy, nxx = np.mgrid[0:CH, 0:CW].astype(np.float32)
half = NW / 2 * (0.92 + 0.08 * np.clip((nyy - NT) / (NB - NT), 0, 1))
shape = (np.abs(nxx - CX) <= half) & (nyy >= NT) & (nyy <= NB)
alpha = cv2.GaussianBlur(shape.astype(np.float32), (0, 0), 1.2)
# round shading across the column, darker just under the chin
across = np.clip(np.abs(nxx - CX) / np.maximum(half, 1), 0, 1)
shade = 1 - 0.28 * across ** 2.2
under_chin = np.clip((nyy - CHIN_Y) / 14, 0, 1)
shade *= 0.62 + 0.38 * under_chin
def flattest(hd):
    best = None
    g = cv2.cvtColor(hd[..., :3], cv2.COLOR_BGR2GRAY).astype(np.float32)
    for y in range(160, 420, 8):
        for x in range(120, 480, 8):
            if (hd[y:y + 48, x:x + 48, 3] < 250).any() or not skin_of(hd[y:y + 48, x:x + 48, :3]).all():
                continue
            blk = g[y:y + 48, x:x + 48]
            # flat: little change in lighting from one side to the other (texture is fine)
            sc = abs(blk[:, :24].mean() - blk[:, 24:].mean()) + abs(blk[:24].mean() - blk[24:].mean())
            if best is None or sc < best[0]:
                best = (sc, y, x)
    return best[1], best[2]


PATCH = flattest(head)
print("neck felt from", PATCH)
for s in man["skin"]:
    hd = cv2.imread(os.path.join(AV, os.path.basename(s["src"])), cv2.IMREAD_UNCHANGED)
    # a patch of plain felt (the flattest fully opaque 48 px square of the face), tiled with mirroring so no seams show
    py0, px0 = PATCH
    patch = hd[py0:py0 + 48, px0:px0 + 48, :3].astype(np.float32)
    tile = np.concatenate([patch, patch[:, ::-1]], 1)
    tile = np.concatenate([tile, tile[::-1]], 0)
    reps = (CH // tile.shape[0] + 1, CW // tile.shape[1] + 1, 1)
    tex = np.tile(tile, reps)[:CH, :CW]
    save(f"neck-{s['id']}", tex * shade[..., None], alpha)
    s["neck"] = f"avatar/neck-{s['id']}.webp"

man["body"] = {"canvas": [BW, CH], "offset": BODY_PAD}  # outfit and skin layers: this canvas, offset px left of the head canvas
man["source_outfits"] = "transparent neutral-pose renders (tools/prepare_avatar_outfits.py)"
json.dump(man, open(os.path.join(AV, "avatar.json"), "w"), indent=1)

if CHECK:
    def rgba(p):
        return Image.open(os.path.join(AV, "..", p)).convert("RGBA")

    hair = next(x for x in man["hair"] if x["id"] == "short-afro")["colors"]["black"]
    tiles = []
    for i, oid in enumerate(checks):
        o = next(x for x in man["outfits"] if x["id"] == oid)
        tone = list(TONES)[i % len(TONES)]
        for ground in ((40, 40, 40, 255), (255, 255, 255, 255)):
            c = Image.new("RGBA", (BW, CH), ground)
            for p in [o["skin"][tone], f"avatar/neck-{tone}.webp", o["src"], f"avatar/head-{tone}.webp", hair]:
                im_ = rgba(p)
                c.alpha_composite(im_, (0 if im_.width == BW else BODY_PAD, 0))
            tiles.append(c.convert("RGB").resize((BW // 2, CH // 2)))
    sheet = Image.new("RGB", (8 * BW // 2, 2 * CH // 2))
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i // 2) * BW // 2, (i % 2) * CH // 2))
    sheet.save(os.path.join(CHECK, "outfits.jpg"), quality=88)
