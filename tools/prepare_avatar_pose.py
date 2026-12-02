"""Pose B ("hold controller + wave") layers for the landing-page puppet, cut from the Outfit Pose Board.

    python3 tools/prepare_avatar_pose.py "<Baby Junebug Outfit Pose Board.png>" "<Baby Junebug Controller Shot Board.png>" [checks-dir]

The board has 8 outfits (same order as the Outfit Board) in two poses; this takes the Pose B column. Each figure
loses its beanie head; the app draws the child's own head, hair and glasses (field-trip/avatar/, made by
tools/prepare_avatar_boards.py) on top. Pose layers sit on a wider canvas (POSE_W x 1100) shifted OFFSET px left of
the head canvas, so the controller arm fits. The pose board's figures are small (a 4-5x upscale), so the waving hand
is swapped for the sharp one from the Controller Shot Board (Pose B), fitted onto each figure's hand. Writes, per outfit:

  pose-<outfit>.webp            clothes, shoes and the controller (skin cut out)
  pose-skin-<outfit>-<tone>.webp  hands, arms and legs in that skin tone
  pose-still-<outfit>.png       grey mask: everything but the waving hand (drawn under the head)
  pose-ctl-<outfit>.png         grey mask: the controller hand, drawn again above the hair
  pose-wave-<outfit>.png        grey mask: the waving forearm and hand, above the hair, rocked gently about "pivot"

and adds "pose" to avatar.json.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

from avatar_tint import bleed, tint_skin

BOARD = cv2.imread(sys.argv[1])
SHOT = cv2.imread(sys.argv[2])
CHECK = sys.argv[3] if len(sys.argv) > 3 else None
AV = os.environ.get("AVATAR_OUT") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "field-trip", "avatar")
man = json.load(open(os.path.join(AV, "avatar.json")))
CW, CH = man["canvas"]
OFFSET = 160
POSE_W = CW + 2 * OFFSET
ANCHOR = np.float32([300 + OFFSET, 420])  # head canvas mouth-bottom centre, in pose canvas px

IDS = [o["id"] for o in man["outfits"]]
ROWS = [(141, 366), (370, 571), (575, 773), (777, 968), (971, 1166), (1170, 1339), (1343, 1508), (1510, 1667)]
X0, X1 = 548, 900  # Pose B column (stops short of the panel outline round the Good Vibes row)


def hsv_of(im):
    h = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    return h[..., 0].astype(int), h[..., 1].astype(int), h[..., 2].astype(int)


def skin_of(im):
    h, s, v = hsv_of(im)
    return (h >= 3) & (h <= 19) & (s >= 95) & (v >= 55) & (v <= 235)


def red_of(im):
    h, s, v = hsv_of(im)
    return ((h <= 5) | (h >= 172)) & (s > 150) & (v > 110)


def comp_at(mask, pt):
    nl, lab = cv2.connectedComponents(mask.astype(np.uint8))
    v = lab[int(pt[1]), int(pt[0])]
    return (lab == v) if v else np.zeros_like(mask, bool)


def big_parts(mask, frac=0.04):
    """The largest piece and any other sizeable one (a waving arm the white sleeve's peeled edge cut loose)."""
    nl, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    if nl < 2:
        return mask & False
    top = st[1:, 4].max()
    return np.isin(lab, [i for i in range(1, nl) if st[i, 4] >= frac * top])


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


def mouth_of(im):
    m = largest(red_of(im))
    ys, xs = np.nonzero(m)
    return np.float32([xs.mean(), ys.max(), xs.max() - xs.min()])


def save(name, bgr, mask, soften=0.8, edge=4):
    if edge:
        bgr = bleed(bgr, mask, edge)  # the 4x upscale smears board-white into the edge
    a = cv2.GaussianBlur(mask.astype(np.uint8) * 255, (0, 0), soften)
    out = np.dstack([np.clip(bgr, 0, 255).astype(np.uint8), a])
    Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGRA2RGBA)).save(os.path.join(AV, f"{name}.webp"), "WEBP", quality=88, method=6, alpha_quality=90)


def save_mask(name, m, soften=1.2):
    a = cv2.GaussianBlur(m.astype(np.uint8) * 255, (0, 0), soften)
    Image.fromarray(a, "L").save(os.path.join(AV, f"{name}.png"), "PNG", optimize=True)


# the canvas mouth width, from the bald head layer
head = cv2.imread(os.path.join(AV, "head-warm.webp"), cv2.IMREAD_UNCHANGED)
hm = largest(red_of(head[..., :3]) & (head[..., 3] > 128))
xs = np.nonzero(hm)[1]
HEAD_MOUTH_W = float(xs.max() - xs.min())

# the sharp waving hand (Pose B on the Controller Shot Board), down to where it meets the cuff
_r = SHOT[270:440, 1190:1360]
_h, _s, _v = hsv_of(_r)
HAND_A = largest((_h >= 3) & (_h <= 22) & (_s >= 70) & (_v >= 60))
HAND_A = fill_holes(cv2.morphologyEx(HAND_A.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool))
HAND_RGB = bleed(_r, HAND_A, 2)


def shape_of(m):
    """centroid, sqrt(area) and principal-axis angle of a mask"""
    mo_ = cv2.moments(m.astype(np.uint8), binaryImage=True)
    c = np.float32([mo_["m10"] / mo_["m00"], mo_["m01"] / mo_["m00"]])
    ang = 0.5 * np.arctan2(2 * mo_["mu11"], mo_["mu20"] - mo_["mu02"])
    return c, np.sqrt(mo_["m00"]), ang


def top_part(m, frac):
    """the top of a raised hand: rows down to `frac` x its widest row near the top (fingers and palm, no wrist)"""
    ly, lx = np.nonzero(m)
    top = ly.min()
    wid = max(np.ptp(lx[ly == y]) for y in range(top, top + int(0.5 * np.ptp(ly)) + 1) if (ly == y).any())
    return largest(m & (np.arange(m.shape[0])[:, None] < top + frac * wid))


HAND_TOP = top_part(HAND_A, 0.75)


def fit_hand(lo):
    """the sharp hand moved, scaled and turned onto the figure's (blurry) hand `lo`: rgb and mask on the pose canvas.
    Fitted on the fingers and palm, which both hands share (the wrists don't: one is bare, one in a cuff)."""
    (c1, s1, a1), (c0, s0, a0) = shape_of(top_part(lo, 0.75)), shape_of(HAND_TOP)
    da = (a1 - a0 + np.pi / 2) % np.pi - np.pi / 2  # axes have no direction
    da = float(np.clip(da, -0.45, 0.45))
    k = s1 / s0 * 1.02
    R = k * np.float32([[np.cos(da), -np.sin(da)], [np.sin(da), np.cos(da)]])
    T = np.hstack([R, (c1 - R @ c0)[:, None]]).astype(np.float32)
    rgb = cv2.warpAffine(HAND_RGB, T, (POSE_W, CH), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    m = cv2.warpAffine(HAND_A.astype(np.float32), T, (POSE_W, CH), flags=cv2.INTER_LINEAR) > 0.5
    return rgb, m


HEAD_IN = np.zeros((CH, POSE_W), bool)  # the head layer's silhouette on the pose canvas, a little inset
HEAD_IN[:, OFFSET:OFFSET + CW] = cv2.erode((head[..., 3] > 128).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)

HEAD_FULL = np.zeros((CH, POSE_W), bool)
HEAD_FULL[:, OFFSET:OFFSET + CW] = head[..., 3] > 128


def seat_head(B, SK, keep):
    """The old head's chin and neck stub ended in a flat cut below the new, rounder chin: a felt slab that read as
    a neck come loose from the body. The new head sits lower instead, its chin resting on the collar as on the
    builder's puppet (the app drops it by `drop` px), and the felt left beside the chin goes. `keep` (the raised
    arms) is never touched. Returns the new body and skin masks and the drop."""
    cx = int(ANCHOR[0])
    y_hb = int(np.nonzero(HEAD_FULL[:, cx])[0].max())  # chin bottom, mid-face
    jaw = np.nonzero(HEAD_FULL[y_hb - 40])[0]
    hw = 0.25 * (jaw.max() - jaw.min())
    cloth = B & ~SK & ~keep
    # solid fabric, not the thin pale outline left along the top of the old neck slab
    cloth = cv2.erode(cloth.astype(np.uint8), np.ones((9, 1), np.uint8)).astype(bool)
    ys = []
    for x in range(int(cx - hw), int(cx + hw) + 1):  # the collar: the first cloth under the chin, across the neck
        c = np.nonzero(cloth[y_hb - 30:, x])[0]
        if c.size:
            ys.append(y_hb - 30 + c.min())
    y_c = int(np.median(ys)) if ys else y_hb
    drop = int(np.clip(y_c - 4 - y_hb + 10, 0, 50))  # the chin overlaps the collar by ~10 px
    head = np.roll(HEAD_FULL, drop, axis=0)
    yy, xx = np.mgrid[0:CH, 0:POSE_W]
    slab = SK & ~keep & ~head & (yy < y_c + 6) & (yy > y_hb - 120) & (xx > jaw.min() - 50) & (xx < jaw.max() + 50)
    slab = cv2.dilate(slab.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & SK & ~keep & ~head
    return B & ~slab, SK & ~slab, drop


TONES = {s["id"]: tuple(int(s["swatch"][i:i + 2], 16) for i in (1, 3, 5)) for s in man["skin"]}

pose = {"canvas": [POSE_W, CH], "offset": OFFSET, "outfits": {}}
checks = []
for oid, (y0, y1) in zip(IDS, ROWS):
    cell = BOARD[y0 + 4:y1 - 4, X0:X1].copy()
    h, w = cell.shape[:2]
    # background: flat, near the board colour (the board is smooth; felt and fabric are textured). The gap between
    # the legs is closed off by the floor shadow, so this is not a flood from the edges.
    hh, ss, vv = hsv_of(cell)
    g = cv2.cvtColor(cell, cv2.COLOR_BGR2GRAY).astype(np.float32)
    sd = np.sqrt(np.maximum(cv2.blur(g * g, (5, 5)) - cv2.blur(g, (5, 5)) ** 2, 0))
    corners = np.r_[cell[:6, :6].reshape(-1, 3), cell[:6, -6:].reshape(-1, 3), cell[-6:, :6].reshape(-1, 3), cell[-6:, -6:].reshape(-1, 3)]
    bgcol = np.median(corners, 0)
    dist = np.linalg.norm(cell.astype(np.float32) - bgcol, axis=2)
    bgish = (dist < 16) & (sd < 2.2) & (ss < 18)
    # 1) flood from the cell edges through near-white, with outlines as walls
    e = cv2.dilate(cv2.Canny(cv2.GaussianBlur(cell, (3, 3), 0), 6, 18), np.ones((2, 2), np.uint8))
    near = cell.min(axis=2) > 222
    nl, lab = cv2.connectedComponents(((e == 0) & near).astype(np.uint8), connectivity=4)
    border = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    bg = np.isin(lab, list(border))
    bg[:10] |= cell[:10].min(axis=2) > 196  # the panel outline's top edge
    ys = np.nonzero(~bg)[0]
    yt0, yb0 = ys.min(), ys.max()
    # 2) flat board-coloured patches low on the figure (between the legs, closed off by the shadow)
    nl, lab, st, _ = cv2.connectedComponentsWithStats(bgish.astype(np.uint8))
    low = np.arange(h)[:, None] > yt0 + 0.62 * (yb0 - yt0)
    for i in range(1, nl):
        if st[i, 4] > 30 and (lab == i)[low[:, 0]].any() and st[i, 1] > yt0 + 0.55 * (yb0 - yt0):
            bg |= lab == i
    # 3) peel the pale anti-aliased rim
    rim = (dist < 20) & (ss < 20) & (sd < 6)
    for _ in range(3):
        bg |= cv2.dilate(bg.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & rim
    fig = big_parts(~bg)
    light = (cell.min(axis=2) > 200) & (ss < 30)
    for _ in range(2):  # the last pale pixels on the outline
        edge = fig & ~cv2.erode(fig.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
        fig &= ~(edge & light)
    ys = np.nonzero(fig)[0]
    yb, yt = ys.max(), ys.min()
    yy, xx = np.mgrid[0:h, 0:w]
    # the floor shadow: soft, untextured grey around and below the shoes
    shadow = (ss < 30) & (vv > 120) & (sd < 3.5) & (yy > yb - 0.09 * (yb - yt))
    fig &= ~shadow
    fig = cv2.morphologyEx(fig.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
    fig = big_parts(fig)
    ys = np.nonzero(fig)[0]
    yb = ys.max()
    mo = mouth_of(cell)
    # old head: the beanie + the felt face around the mouth + ears, above the chin
    chin = mo[1] + 0.10 * mo[2]
    beanie = (hh >= 105) & (hh <= 140) & (ss > 35) & (yy < mo[1])
    felt = (skin_of(cell) | red_of(cell) | (vv < 70)) & (yy < chin)
    felt = cv2.morphologyEx(felt.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)).astype(bool)
    oldhead = comp_at(felt | beanie, (mo[0], mo[1] - 3))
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
    sk = body & (np.einsum("...i,ij,...j", d, Ci, d) < 10) & (yy < yb - 0.06 * (yb - mo[1]))
    sk = cv2.morphologyEx(sk.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)).astype(bool)
    # the lit rim of a hand or leg, and shaded felt against the body, are still felt (as in prepare_avatar_boards.py)
    dist = np.einsum("...i,ij,...j", d, Ci, d)
    legs_end = yy < yb - 0.06 * (yb - mo[1])
    nearbg = cv2.dilate(bg.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    loose = body & legs_end & (dist < 40) & (hh >= 2) & (hh <= 24) & (ss > 60)
    for _ in range(2):
        sk |= cv2.dilate(sk.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & loose & nearbg
    shaded = body & legs_end & (dist < 90) & (hh >= 3) & (hh <= 20) & (ss > 85) & (vv < 200)
    for _ in range(5):
        sk |= cv2.dilate(sk.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & shaded
    sk &= ~((yy > yb - 0.2 * (yb - mo[1])) & (ss < 122))  # tan shoes
    sk &= ~((yy > mo[1] + 0.4 * (yb - mo[1])) & (ss < 125) & (vv > 195))  # sand-coloured shorts
    nl, lab, st, _ = cv2.connectedComponentsWithStats(sk.astype(np.uint8))
    for i in range(1, nl):
        if st[i, 4] < 25:
            sk[lab == i] = False
    # front parts (raised hands / controller) and the waving one: the part right of the face
    wave = above & (xx > mo[0] + 0.9 * mo[2])
    wave = largest(wave) if wave.any() else wave
    # the waving forearm continues a little below the chin: take its sleeve cuff too
    wy, wx = np.nonzero(wave)
    pivot = np.float32([wx[np.argmax(wy)], wy.max()]) if wy.size else np.float32([w * 0.8, chin])
    # transform to the pose canvas
    K = HEAD_MOUTH_W / mo[2]
    rows = fig[int(mo[1]) + 8:int(mo[1]) + 16]
    cx = np.nonzero(rows)[1].mean() if rows.any() else mo[0]
    cx = 0.5 * (cx + mo[0])
    T = np.float32([[K, 0, ANCHOR[0] - K * cx], [0, K, ANCHOR[1] - K * mo[1]]])
    big = cv2.warpAffine(cell, T, (POSE_W, CH), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    bl = cv2.GaussianBlur(big, (0, 0), 1.6)
    big = cv2.addWeighted(big, 1.45, bl, -0.45, 0)  # a little crispness back after the 4x upscale
    wm = lambda m: cv2.warpAffine(m.astype(np.float32), T, (POSE_W, CH), flags=cv2.INTER_LINEAR) > 0.5
    B, SK, AB, WV = wm(body), wm(sk), wm(above), wm(wave)
    # the sharp hand in place of the blurry one; the sleeve cuff stays on top
    lo = largest(SK & WV)  # with short sleeves this is the forearm too; the fit only looks at the top
    hrgb, hi = fit_hand(lo)
    cloth = B & ~SK & ~cv2.dilate(lo.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    hi &= ~cloth  # the cuff stays on top
    # same felt colour as the figure's own hand, so it meets the forearm without a seam
    L_big = cv2.cvtColor(big, cv2.COLOR_BGR2LAB).astype(np.float32)
    L_h = cv2.cvtColor(np.clip(hrgb, 0, 255).astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
    lo_top = top_part(lo, 0.75)
    L_h += L_big[lo_top].mean(0) - L_h[hi].mean(0)
    hrgb = cv2.cvtColor(np.clip(L_h, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
    big[hi] = hrgb[hi]
    # the blurry hand (and its pale outline) where it shows round the sharp one: inside the sharp hand's outline,
    # above its wrist
    zone = np.zeros((CH, POSE_W), np.uint8)
    cv2.fillConvexPoly(zone, cv2.convexHull(np.argwhere(hi)[:, ::-1].astype(np.int32)), 1)
    zone = cv2.dilate(zone, np.ones((9, 9), np.uint8)).astype(bool)
    zy = np.nonzero(hi)[0]
    zone &= np.arange(CH)[:, None] < zy.min() + 0.62 * np.ptp(zy)
    gone = zone & B & ~hi & (SK | WV)
    B, SK, AB, WV = (B & ~gone) | hi, (SK & ~gone) | hi, AB | hi, (WV & ~gone) | hi
    # the shoulders also rise above the old chin line; the front layers are drawn over the new head, so they
    # must stay off it, or a patch of sleeve cuts into the jaw
    B, SK, drop = seat_head(B, SK, AB | WV)
    WV &= ~np.roll(HEAD_IN, drop, axis=0)
    AB &= ~np.roll(HEAD_IN, drop, axis=0)
    save(f"pose-{oid}", big, B & ~SK)
    grown = cv2.dilate(SK.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & B
    skins = {}
    for tid, rgb in TONES.items():
        save(f"pose-skin-{oid}-{tid}", tint_skin(big, SK, rgb), grown)
        skins[tid] = f"avatar/pose-skin-{oid}-{tid}.webp"
    k3 = np.ones((3, 3), np.uint8)
    WVd = cv2.dilate(WV.astype(np.uint8), k3, iterations=2).astype(bool)
    # the still layer keeps a sliver under the waving arm only at the cuff, where the bend starts and the two must
    # meet without a seam; round the hand it keeps none, or the hand's old outline shows as the hand sways
    P = T[:, :2] @ pivot + T[:, 2]
    near_cuff = np.hypot(np.arange(POSE_W)[None, :] - P[0], np.arange(CH)[:, None] - P[1]) < 60
    gone_wave = np.where(near_cuff, cv2.erode(WV.astype(np.uint8), k3, iterations=3).astype(bool), cv2.dilate(WVd.astype(np.uint8), k3, iterations=2).astype(bool))
    save_mask(f"pose-still-{oid}", ~gone_wave)
    save_mask(f"pose-ctl-{oid}", cv2.dilate(AB.astype(np.uint8), k3).astype(bool) & ~WVd)
    save_mask(f"pose-wave-{oid}", WVd)
    P = T[:, :2] @ pivot + T[:, 2]
    # how far the waving arm reaches from its pivot (the app bends it gradually over this length)
    wy_, wx_ = np.nonzero(WVd)
    reach = float(np.hypot(wx_ - P[0], wy_ - P[1]).max()) if wy_.size else 200.0
    # the orange play button on the controller (for the pulse ring)
    oh, os_, ov = hsv_of(big)
    org = largest((oh >= 6) & (oh <= 18) & (os_ > 170) & (ov > 180) & AB)
    oy, ox = np.nonzero(org)
    play = [round(float(ox.mean()), 1), round(float(oy.mean()), 1), round(float((ox.max() - ox.min()) / 2), 1)]
    pose["outfits"][oid] = {"src": f"avatar/pose-{oid}.webp", "skin": skins, "still": f"avatar/pose-still-{oid}.png", "ctl": f"avatar/pose-ctl-{oid}.png",
                            "wave": f"avatar/pose-wave-{oid}.png", "pivot": [round(float(P[0]), 1), round(float(P[1]), 1)], "play": play, "drop": drop, "reach": round(reach, 1)}
    print(oid, "scale", round(float(K), 2), "pivot", pose["outfits"][oid]["pivot"], "head drop", drop, "reach", round(reach))
    if CHECK:
        checks.append((oid, big, B, SK, AB, WV))

man["pose"] = pose
json.dump(man, open(os.path.join(AV, "avatar.json"), "w"), indent=1)

if CHECK:
    # full composites: pose skin + clothes, head, a big hairstyle, glasses, then the front again
    def rgba(p):
        return Image.open(os.path.join(AV, "..", p)).convert("RGBA")

    hair = next(x for x in man["hair"] if x["id"] == "afro-puffs")["colors"]["black"]
    glasses = next(x for x in man["glasses"] if x["id"] == "round")["src"]
    tiles = []
    for i, (oid, *_rest) in enumerate(checks):
        po = man["pose"]["outfits"][oid]
        tone = list(TONES)[i % len(TONES)]
        c = Image.new("RGBA", (POSE_W, CH), (200, 225, 245, 255))
        body = Image.new("RGBA", (POSE_W, CH))
        body.alpha_composite(rgba(po["skin"][tone]))
        body.alpha_composite(rgba(po["src"]))
        c.alpha_composite(body)
        for p in [f"avatar/head-{tone}.webp", hair, glasses]:
            layer = Image.new("RGBA", (POSE_W, CH))
            layer.paste(rgba(p), (OFFSET, 0))
            c.alpha_composite(layer)
        fm = np.maximum(np.asarray(Image.open(os.path.join(AV, "..", po["ctl"]))), np.asarray(Image.open(os.path.join(AV, "..", po["wave"]))))
        fr = body.copy()
        fr.putalpha(Image.fromarray(np.minimum(np.asarray(body)[..., 3], fm)))
        c.alpha_composite(fr)
        tiles.append(c.convert("RGB").resize((POSE_W // 3, CH // 3)))
    sheet = Image.new("RGB", (4 * POSE_W // 3, 2 * CH // 3))
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i % 4) * POSE_W // 3, (i // 4) * CH // 3))
    sheet.save(os.path.join(CHECK, "pose.jpg"), quality=88)
