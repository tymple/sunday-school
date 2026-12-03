"""Pose B ("hold controller + wave") layers for the landing-page puppet, from the transparent outfit renders.

    python3 tools/prepare_avatar_pose.py "<outfits with controller transparent backgrounds>" [checks-dir]

Each file in the folder shows one outfit twice: arm down on the left, waving on the right; this takes the waving
one. The figure loses its beanie head; the app draws the child's own head, hair and glasses (field-trip/avatar/,
made by tools/prepare_avatar_boards.py) on top, its chin resting on the collar. Pose layers sit on a wider canvas
(POSE_W x 1100) shifted OFFSET px left of the head canvas, so the controller arm fits. Writes, per outfit:

  pose-<outfit>.webp              clothes, shoes and the controller (skin cut out)
  pose-skin-<outfit>-<tone>.webp  hands, arms and legs in that skin tone
  pose-still-<outfit>.png         grey mask: everything but the waving forearm (drawn under the head)
  pose-ctl-<outfit>.png           grey mask: the controller hand, drawn again above the hair
  pose-wave-<outfit>.png          grey mask: the waving forearm and hand, above the hair, turned as one piece about
                                  "pivot" (it fades in along the arm over BAND px; the still mask lets go of the arm
                                  half a band later, so the joint never turns see-through and nothing lies behind the
                                  arm further out)

and adds "pose" to avatar.json.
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
OFFSET = 160
POSE_W = CW + 2 * OFFSET
ANCHOR = np.float32([300 + OFFSET, 420])  # head canvas mouth-bottom centre, in pose canvas px
BAND = 45  # the waving forearm fades in over this many px above the pivot

# the renders, by outfit (the two varsity jackets differ only in their trousers)
FILES = {
    "varsity-s": "Matching Baby Junebug Gamer Puppets.png",  # lime cargo trousers
    "christian-tee": "Twin Christian Beanie Puppets Waving.png",
    "john316-tee": "Baby Junebug Puppet Duo.png",
    "varsity-b": "Twin Puppet Gamers in Varsity Jackets.png",  # cream track trousers
    "good-vibes": "Baby Junebug Puppet Pair.png",
    "smiley-tee": "Twin Puppet Boys with Controllers.png",
    "flannel": "Twin Puppet Gamers Waving and Smiling.png",
    "utility-skirt": "Twin Puppet Gamers Waving.png",
}
IDS = [o["id"] for o in man["outfits"]]
assert set(IDS) == set(FILES), (IDS, list(FILES))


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


def save_mask(name, m):
    Image.fromarray(np.clip(m * 255, 0, 255).astype(np.uint8), "L").save(os.path.join(AV, f"{name}.png"), "PNG", optimize=True)


# the canvas mouth width, from the bald head layer
head = cv2.imread(os.path.join(AV, "head-warm.webp"), cv2.IMREAD_UNCHANGED)
hm = largest(red_of(head[..., :3]) & (head[..., 3] > 128))
xs = np.nonzero(hm)[1]
HEAD_MOUTH_W = float(xs.max() - xs.min())

HDX = 24  # the app draws the head (and neck) this far right of the head canvas: the renders' necks sit there
HEAD_IN = np.zeros((CH, POSE_W), bool)  # the head layer's silhouette on the pose canvas, a little inset
HEAD_IN[:, OFFSET + HDX:OFFSET + HDX + CW] = cv2.erode((head[..., 3] > 128).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
HEAD_FULL = np.zeros((CH, POSE_W), bool)
HEAD_FULL[:, OFFSET + HDX:OFFSET + HDX + CW] = head[..., 3] > 128


NECK_SHOW = 18  # felt neck (neck-<tone>.webp, drawn under the clothes) between the chin and the collar


def seat_head(B, SK, keep, big):
    """The new head sits NECK_SHOW px above the collar (the app moves it by `drop` px), the felt neck showing
    between; felt left round the chin from the old neck goes, and anything above the neckline in front of the neck
    (the back of the collar, old neck). `keep` (the raised arms) is never touched. Returns body and skin masks and
    the drop."""
    cx = int(ANCHOR[0]) + HDX
    y_hb = int(np.nonzero(HEAD_FULL[:, cx])[0].max())  # chin bottom, mid-face
    jaw = np.nonzero(HEAD_FULL[y_hb - 40])[0]
    hw = 0.25 * (jaw.max() - jaw.min())
    bh, bs, bv = hsv_of(np.clip(big, 0, 255).astype(np.uint8))
    feltc = (bh >= 2) & (bh <= 26) & ((bs >= 75) | ((bs >= 35) & (bv < 205)))
    cloth = cv2.erode((B & ~SK & ~keep & ~feltc).astype(np.uint8), np.ones((9, 1), np.uint8)).astype(bool)
    ys = []
    for x in range(int(cx - hw), int(cx + hw) + 1):  # the collar: the first cloth under the chin, across the neck
        c = np.nonzero(cloth[y_hb - 30:, x])[0]
        if c.size:
            ys.append(y_hb - 30 + c.min())
    y_c = int(np.median(ys)) if ys else y_hb
    drop = int(np.clip(y_c - y_hb - NECK_SHOW, -30, 50))
    hd = np.roll(HEAD_FULL, drop, axis=0)
    yy, xx = np.mgrid[0:CH, 0:POSE_W]
    slab = SK & ~keep & ~hd & (yy < y_c + 6) & (yy > y_hb - 120) & (xx > jaw.min() - 50) & (xx < jaw.max() + 50)
    slab = cv2.dilate(slab.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & SK & ~keep & ~hd
    front = cv2.erode((B & ~SK & ~feltc & ~keep).astype(np.uint8), np.ones((7, 1), np.uint8)).astype(bool)
    jw = jaw.max() - jaw.min()
    for x in range(int(cx - 0.36 * jw), int(cx + 0.36 * jw) + 1):
        c = np.nonzero(front[y_hb - 20:, x])[0]
        top = y_hb - 20 + (c.min() if c.size else 60)
        slab[y_hb - 140:max(y_hb - 140, top - 1), x] = True
    slab &= ~keep
    zone = np.zeros_like(slab)
    for x in range(int(cx - 0.36 * jw), int(cx + 0.36 * jw) + 1):
        zone[:, x] = slab[:, x]
    return B & ~slab, SK & ~slab, drop, zone


def waving_figure(path):
    """the right-hand (waving) figure of the pair, cropped, as bgr + alpha (0..1)"""
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    a = im[..., 3]
    cols = (a > 8).sum(0)
    w = im.shape[1]
    cut = w // 3 + int(np.argmin(cols[w // 3:2 * w // 3]))
    im = im[:, cut:]
    ys, xs = np.nonzero(im[..., 3] > 8)
    p = 24
    im = im[max(0, ys.min() - p):ys.max() + p, max(0, xs.min() - p):xs.max() + p]
    return im[..., :3].copy(), im[..., 3].astype(np.float32) / 255


TONES = {s["id"]: tuple(int(s["swatch"][i:i + 2], 16) for i in (1, 3, 5)) for s in man["skin"]}

pose = {"canvas": [POSE_W, CH], "offset": OFFSET, "headDx": HDX, "outfits": {}}  # headDx: the renders' necks sit 24 px right of the head canvas's chin
checks = []
for oid in IDS:
    cell, A = waving_figure(os.path.join(SRC, FILES[oid]))
    h, w = cell.shape[:2]
    fig = A > 0.5
    # the soft edge: its colour from just inside, so no pale fringe is left from the render's background
    core = A > 0.96
    _, idx = cv2.distanceTransformWithLabels((~core).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    cy_, cx_ = np.nonzero(core)
    lut = np.zeros((idx.max() + 1, 3), np.uint8)
    lut[idx[cy_, cx_]] = cell[cy_, cx_]
    rim = (A > 0) & ~core
    cell[rim] = lut[idx[rim]]
    hh, ss, vv = hsv_of(cell)
    yy, xx = np.mgrid[0:h, 0:w]
    ys = np.nonzero(fig)[0]
    yb = ys.max()
    m_ = largest(red_of(cell) & fig)
    my, mx = np.nonzero(m_)
    mo = np.float32([mx.mean(), my.max(), mx.max() - mx.min()])
    # old head: the beanie + the felt face around the mouth + ears and hair, above the chin
    chin = mo[1] + 0.10 * mo[2]
    beanie = (hh >= 105) & (hh <= 145) & (ss > 30) & (yy < mo[1])
    felt = (skin_of(cell) | red_of(cell) | (vv < 70)) & (yy < chin) & fig
    felt = cv2.morphologyEx(felt.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)).astype(bool)
    nl, lab = cv2.connectedComponents((felt | (beanie & fig)).astype(np.uint8))
    hits = np.bincount(lab[m_], minlength=nl)
    hits[0] = 0
    oldhead = lab == int(np.argmax(hits))  # the piece holding the mouth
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
    # lit rims and shaded felt against the body are still felt; never into the shoes, where only a close match counts
    feet = yy > yb - 0.2 * (yb - mo[1])
    shaded = body & legs_end & ~feet & (dist < 90) & (hh >= 2) & (hh <= 22) & (ss > 70) & (vv < 225)
    for _ in range(6):
        sk |= cv2.dilate(sk.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & shaded
    sk &= ~(feet & ((ss < 130) | (dist > 6)))  # tan shoes
    sk &= ~((yy > mo[1] + 0.4 * (yb - mo[1])) & (ss < 125) & (vv > 195))  # sand-coloured shorts
    # the raised hands: lit felt along the fingertips (against the controller, against the sky) is still felt
    near_hand = above & (dist < 160) & (hh <= 24) & (ss > 40)
    for _ in range(3):
        sk |= cv2.dilate(sk.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & near_hand
    # highlights the match missed, fully enclosed by felt (pale specks on a deep tone otherwise)
    nl, lab, st, _ = cv2.connectedComponentsWithStats((body & ~sk).astype(np.uint8), connectivity=4)
    for i in range(1, nl):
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
    # the waving arm: the raised part right of the face; it turns about the middle of where it crosses the chin line
    wave = largest(above & (xx > mo[0] + 0.9 * mo[2]))
    wy, wx = np.nonzero(wave)
    low = wy > wy.max() - 6
    pivot = np.float32([wx[low].mean(), wy.max()])
    # to the pose canvas
    K = HEAD_MOUTH_W / mo[2]
    rows = fig[int(mo[1]) + 8:int(mo[1]) + 16]
    cx = 0.5 * (np.nonzero(rows)[1].mean() + mo[0]) if rows.any() else mo[0]
    T = np.float32([[K, 0, ANCHOR[0] - K * cx], [0, K, ANCHOR[1] - K * mo[1]]])
    interp = cv2.INTER_AREA if K < 1 else cv2.INTER_LANCZOS4
    pre = cell.astype(np.float32) * A[..., None]  # premultiplied, so the edge never darkens or pales
    bigp = cv2.warpAffine(pre, T, (POSE_W, CH), flags=interp, borderValue=0)
    Aw = np.clip(cv2.warpAffine(A, T, (POSE_W, CH), flags=interp, borderValue=0), 0, 1)
    big = np.clip(bigp / np.maximum(Aw, 1e-3)[..., None], 0, 255)
    wm = lambda m: cv2.warpAffine(m.astype(np.float32), T, (POSE_W, CH), flags=cv2.INTER_LINEAR) > 0.5
    B, SK, AB, WV = wm(body), wm(sk), wm(above), wm(wave)
    B, SK, drop, NECKZ = seat_head(B, SK, AB | WV, big)
    WV &= ~np.roll(HEAD_IN, drop, axis=0)
    AB &= ~np.roll(HEAD_IN, drop, axis=0)
    # every visible pixel, soft edge included, belongs to the nearest part: clothes (1) or skin (2); the old head
    # (and anything else outside the body) is 0 and stays out
    gone = cv2.dilate(wm(oldhead & ~body).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) | NECKZ
    part = np.zeros((CH, POSE_W), np.uint8)
    part[B & ~SK] = 1
    part[SK] = 2
    vis = (Aw > 0.004) & ~gone & ~np.roll(HEAD_IN, drop, axis=0)
    part = nearest(part, vis & (part == 0) & cv2.dilate(B.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool))
    # felt-coloured pixels touching the skin are skin, whichever part was nearer (fingertips against the controller)
    bh, bs, bv = hsv_of(big.astype(np.uint8))
    dw = cv2.warpAffine(dist.astype(np.float32), T, (POSE_W, CH), flags=cv2.INTER_LINEAR, borderValue=1e6)
    feltish = (bh <= 26) & ((bs >= 75) | ((bs >= 35) & (bv < 205))) & (bv >= 40) & (dw < 160)
    for _ in range(6):
        grow = cv2.dilate((part == 2).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & (part == 1) & feltish
        part[grow] = 2
    # each foot: the shoe starts where the figure widens out from the leg (a tan suede shoe is felt-coloured, so
    # colour can't tell); nothing from there down is skin
    feet_c = int(T[1, 1] * (yb - 0.2 * (yb - mo[1])) + T[1, 2])
    sx = int(ANCHOR[0])
    for xs_ in (slice(0, sx), slice(sx, POSE_W)):
        side = part[:, xs_]
        wid = (side > 0).sum(1)
        w0 = np.median(wid[feet_c - 40:feet_c])
        rows = np.nonzero(wid[feet_c:] > 1.12 * max(w0, 1))[0]
        if rows.size:
            sub = side[max(feet_c, feet_c + rows[0] - 2):]
            sub[sub == 2] = 1
    # shadow on the controller the fill gave to skin (grey, not felt-coloured) goes back with the clothes, or a tint turns it blue
    part[(part == 2) & ~SK & ~((bh <= 26) & (bs >= 35))] = 1
    soft = lambda m: cv2.GaussianBlur(m.astype(np.float32), (0, 0), 0.7)
    save(f"pose-{oid}", big, Aw * soft(part == 1))
    skins = {}
    # tint all the skin layer can show (pixels given to skin after the match, and its soft edge), or they keep the render's peach
    tm = cv2.dilate((part == 2).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    sb = big.copy()  # the edge past the skin takes the nearest skin colour, so no controller grey or cloth is tinted
    good = (part == 2) & (bh <= 26) & (bs >= 35)  # felt-coloured; shadow on the controller would tint blue
    _, sidx = cv2.distanceTransformWithLabels((~good).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    py_, px_ = np.nonzero(good)
    slut = np.zeros((sidx.max() + 1, 3), np.float32)
    slut[sidx[py_, px_]] = big[py_, px_]
    ring = tm & ~good
    sb[ring] = slut[sidx[ring]]
    # the skin runs a little under the clothes, which are drawn over it, so the two soft edges never leave a see-through seam
    under = soft(cv2.dilate((part == 2).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & (part > 0))
    for tid, rgb in TONES.items():
        save(f"pose-skin-{oid}-{tid}", tint_skin(sb, tm, rgb), Aw * under)
        skins[tid] = f"avatar/pose-skin-{oid}-{tid}.webp"
    # the waving forearm: one piece, fading in along the arm just above the pivot
    P = T[:, :2] @ pivot + T[:, 2]
    WVx = cv2.dilate(WV.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & (part > 0)
    # The still body lets go of the arm half a band later than the moving arm takes it up: through the overlap the
    # moving arm (drawn on top) covers it, so mid-wave the joint never turns see-through, and past it nothing is
    # left behind the arm to show round it.
    up = P[1] - np.arange(CH, dtype=np.float32)[:, None] - 4
    arm = cv2.GaussianBlur(WVx.astype(np.float32), (0, 0), 0.8)
    save_mask(f"pose-wave-{oid}", arm * np.clip(up / BAND, 0, 1))
    save_mask(f"pose-still-{oid}", 1 - arm * np.clip((up - 0.5 * BAND) / BAND, 0, 1))
    ctl = cv2.dilate((AB & ~WV).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & (part > 0) & ~WVx
    save_mask(f"pose-ctl-{oid}", cv2.GaussianBlur(ctl.astype(np.float32), (0, 0), 0.8))
    # the orange play button on the controller (for the pulse ring)
    oh, os_, ov = hsv_of(big.astype(np.uint8))
    org = largest((oh >= 6) & (oh <= 18) & (os_ > 170) & (ov > 180) & AB)
    oy, ox = np.nonzero(org)
    play = [round(float(ox.mean()), 1), round(float(oy.mean()), 1), round(float((ox.max() - ox.min()) / 2), 1)]
    pose["outfits"][oid] = {"src": f"avatar/pose-{oid}.webp", "skin": skins, "still": f"avatar/pose-still-{oid}.png", "ctl": f"avatar/pose-ctl-{oid}.png",
                            "wave": f"avatar/pose-wave-{oid}.png", "pivot": [round(float(P[0]), 1), round(float(P[1]), 1)], "play": play, "drop": drop}
    print(oid, "scale", round(float(K), 2), "pivot", pose["outfits"][oid]["pivot"], "head drop", drop)
    checks.append(oid)

man["pose"] = pose
json.dump(man, open(os.path.join(AV, "avatar.json"), "w"), indent=1)

if CHECK:
    # full composites on a dark and a light ground: pose skin + clothes, head, a big hairstyle, glasses, then the
    # controller hand and the waving arm (turned to the far end of the wave) on top
    def rgba(p):
        return Image.open(os.path.join(AV, "..", p)).convert("RGBA")

    hair = next(x for x in man["hair"] if x["id"] == "afro-puffs")["colors"]["black"]
    glasses = next(x for x in man["glasses"] if x["id"] == "round")["src"]
    tiles = []
    for i, oid in enumerate(checks):
        po = man["pose"]["outfits"][oid]
        tone = list(TONES)[i % len(TONES)]
        body = Image.new("RGBA", (POSE_W, CH))
        body.alpha_composite(rgba(po["skin"][tone]))
        body.alpha_composite(rgba(po["src"]))
        bl = np.asarray(body).astype(np.float32)
        mk = lambda p: np.asarray(Image.open(os.path.join(AV, "..", p))).astype(np.float32) / 255
        layer = lambda m: Image.fromarray(np.dstack([bl[..., :3], bl[..., 3] * m]).astype(np.uint8), "RGBA")
        for ground in ((40, 60, 90, 255), (200, 225, 245, 255)):
            c = Image.new("RGBA", (POSE_W, CH), ground)
            c.alpha_composite(layer(mk(po["still"])))
            for p in [f"avatar/head-{tone}.webp", hair, glasses]:
                lyr = Image.new("RGBA", (POSE_W, CH))
                lyr.paste(rgba(p), (OFFSET + man["pose"]["headDx"], po["drop"]))
                c.alpha_composite(lyr)
            c.alpha_composite(layer(mk(po["ctl"])))
            c.alpha_composite(layer(mk(po["wave"])).rotate(-9, center=tuple(po["pivot"]), resample=Image.BICUBIC))
            tiles.append(c.convert("RGB").resize((POSE_W // 3, CH // 3)))
    sheet = Image.new("RGB", (4 * POSE_W // 3, 4 * CH // 3))
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i % 4) * POSE_W // 3, (i // 4) * CH // 3))
    sheet.save(os.path.join(CHECK, "pose.jpg"), quality=88)
