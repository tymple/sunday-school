"""Layered "My Profile" puppet built from the Baby Junebug front view.

    python3 tools/prepare_avatar.py "/path/to/Baby Junebug Puppet Character Reference Sheet.png" [checks-dir]

Every layer is a transparent WebP on the same canvas, so the app just stacks them:
  skin-<tone>     felt body: head (with a rebuilt felt scalp under the hat and hair), ears, nose, hands, re-tinted
  face            eyes, brows, mouth (never re-tinted)
  outfit-<id>     Junebug's real shirt, overalls and shoes in different colourways (corduroy and knit texture kept)
  hair-<id>       Junebug's short hair, a short afro and afro puffs made from his real hair texture ("No hair" = none)
  hair-<id>-<colour>  the same hair in brown, red and blonde (black is Junebug's own)
Glasses are drawn by the app over the eye positions in avatar.json.
TEMPORARY DERIVATIVES: new outfits and hairstyles need real felt-puppet renders on this same pose (see profiles/PLAN.md).
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

SRC = sys.argv[1]
CHECK = sys.argv[2] if len(sys.argv) > 2 else None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "field-trip", "avatar")
os.makedirs(OUT, exist_ok=True)
X0, Y0, X1, Y1 = 10, 30, 450, 600  # front view on the sheet (room above the head for puffs)
UP = 2
rng = np.random.default_rng(11)

sheet = cv2.imread(SRC)
c = sheet[Y0:Y1, X0:X1].copy()
H, W = c.shape[:2]
f = c.astype(np.float32)
hsv = cv2.cvtColor(c, cv2.COLOR_BGR2HSV).astype(int)
h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
yy = np.arange(H)[:, None] + Y0
xx = np.arange(W)[None, :] + X0


def comps(mask):
    n, lab, st, cen = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    return n, lab, st, cen


def fill_holes(a):
    ff = a.copy()
    cv2.floodFill(ff, np.zeros((a.shape[0] + 2, a.shape[1] + 2), np.uint8), (0, 0), 255)
    return a | (255 - ff)


# ------------------------------------------------------------------ foreground
near_white = (f.min(2) > 246) & (s < 20)
low = yy > 520
near_white |= (f.min(2) > 232) & (s < 25) & ~low  # above the feet the background is a cleaner white
n, lab, st, _ = comps(near_white)
border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
bg = np.isin(lab, list(border)) & near_white
shadow = low & (s < 14) & (v > 200) & (v <= 246) & ~((xx > 120) & (xx < 400) & (yy < 590) & (f.min(2) > 236))
fg = (~bg & ~shadow).astype(np.uint8) * 255
fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
n, lab, st, _ = comps(fg > 0)
fg = np.where(lab == 1 + np.argmax(st[1:, 4]), 255, 0).astype(np.uint8)
fg = fill_holes(fg) > 0

# ------------------------------------------------------------------ parts
skin = fg & (h >= 4) & (h <= 20) & (s >= 60) & (s <= 200) & (v >= 55)
mouth = fg & ((h < 5) | (h > 168)) & (s > 140) & (yy < 250)
dark = fg & (v < 95) & (s < 100) & (yy < 255)
hat = fg & (h >= 98) & (h <= 135) & (s >= 12) & (yy < 182)

# the head (no ears): a slightly tilted ellipse fitted by eye to the reference
HC = (212 - X0, 180 - Y0)
HR = (90, 88)
head = np.zeros((H, W), np.uint8)
cv2.ellipse(head, HC, HR, -8, 0, 360, 255, -1)
head = head > 0

# eyes and brows: small dark islands well inside the face; everything else dark up top is hair
n, lab, st, cen = comps(dark)
inner = np.zeros((H, W), np.uint8)
cv2.ellipse(inner, HC, (HR[0] - 22, HR[1] - 26), -8, 0, 360, 255, -1)
feat = np.zeros((H, W), bool)
for i in range(1, n):
    cx, cy = cen[i]
    if st[i, 4] < 600 and inner[int(cy), int(cx)] and cy + Y0 > 135:
        feat |= lab == i
hair = dark & ~feat
# blue hat fibres caught in the hair edge
hair |= fg & (yy < 182) & (v < 140) & ~hat & ~skin & ~mouth & ~feat & (s < 120)
eyes = []
for i in range(1, n):
    cx, cy = cen[i]
    if (lab == i).any() and feat[lab == i].any() and st[i, 4] > 120 and st[i, 3] > 12:  # the eyes are the taller blobs
        eyes.append([float((cx + X0 - X0) * UP), float(cy * UP)])
eyes = [[(180 - X0) * UP, (164 - Y0) * UP], [(236 - X0) * UP, (145 - Y0) * UP]]  # measured on the sheet
# eye highlights / brows that came out magenta-ish: everything unclassified inside the face goes to features
face_feat = feat | mouth | (fg & inner.astype(bool) & ~skin & ~hair & ~hat & (yy < 250))
hands = fg & (yy > 360) & ((xx < 105) | (xx > 345)) & (((h <= 25) | (h >= 170)) & (s >= 35) & (s <= 230))
skin |= hands
buttons = skin & (yy > 330) & (yy < 380) & (xx > 160) & (xx < 300)
skin &= ~buttons
cloth = fg & ~skin & ~face_feat & ~hair & ~hat & (yy >= 230)
cloth |= buttons
n_, lab_, st_, _ = comps(cloth)
if n_ > 1:
    keep = np.zeros_like(cloth)
    for i in range(1, n_):
        if st_[i, 4] > 300:
            keep |= lab_ == i
    cloth = keep

# ------------------------------------------------------------------ textures
def patch_texture(src_mask, shape, P=14, seed=1):
    """Random overlapping patches of real pixels taken from inside src_mask (no visible repeat)."""
    ys, xs = np.where(cv2.erode(src_mask.astype(np.uint8), np.ones((P, P), np.uint8)) > 0)
    r = np.random.default_rng(seed)
    Hh, Ww = shape
    win = np.outer(np.hanning(P), np.hanning(P)).astype(np.float32)[..., None] + 1e-3
    acc = np.zeros((Hh + P, Ww + P, 3), np.float32)
    ws = np.zeros((Hh + P, Ww + P, 1), np.float32)
    for y in range(0, Hh + 1, P // 2):
        for x in range(0, Ww + 1, P // 2):
            k = r.integers(0, len(ys))
            cy, cx = ys[k] - P // 2, xs[k] - P // 2
            acc[y:y + P, x:x + P] += f[cy:cy + P, cx:cx + P] * win
            ws[y:y + P, x:x + P] += win
    return (acc / ws)[:Hh, :Ww]


felt_src = skin & head & (yy < 200) & ~cv2.dilate(face_feat.astype(np.uint8), np.ones((11, 11), np.uint8)).astype(bool)
felt = patch_texture(felt_src, (H, W), P=12, seed=2)
hair_src = cv2.erode(hair.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & (yy > 100)
hair_tex = patch_texture(hair_src, (H, W), P=10, seed=3)


def shade(mask, strength=0.35, blur=9):
    """Darken towards the edge of a shape, like a rounded felt or hair volume lit from the front."""
    d = cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 5)
    k = np.clip(d / (blur * 2.0), 0, 1)
    return (1 - strength * (1 - k))[..., None]


# ------------------------------------------------------------------ skin layer (with a felt scalp under the hat/hair)
head_plus = cv2.dilate(head.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
scalp = head_plus & (hair | hat | (fg & (yy < 182) & ~skin & ~face_feat)) & ~face_feat
skin_full = skin | scalp
skin_rgb = f.copy()
skin_rgb[scalp] = (felt * shade(head_plus, 0.25, 14))[scalp]
skin_rgb = cv2.GaussianBlur(skin_rgb, (0, 0), 0.4) * 0.3 + skin_rgb * 0.7

lab_skin = cv2.cvtColor(np.clip(skin_rgb, 0, 255).astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
L0 = lab_skin[..., 0][skin].mean()
a0 = lab_skin[..., 1][skin].mean()
b0 = lab_skin[..., 2][skin].mean()
TONES = {  # id: (label, sRGB) — mid-felt colour; texture and shading come from Junebug
    "porcelain": ("Porcelain", (243, 211, 179)), "peach": ("Peach", (230, 181, 138)), "honey": ("Honey", (213, 161, 109)),
    "golden": ("Golden brown", (196, 138, 94)), "warm": ("Warm brown", (186, 128, 92)), "chestnut": ("Chestnut", (150, 96, 62)),
    "cocoa": ("Cocoa", (112, 70, 48)), "deep": ("Deep cocoa", (78, 50, 37)),
}
manifest = {"canvas": [W * UP, H * UP], "eyes": eyes, "head": {"cx": HC[0] * UP, "cy": HC[1] * UP, "rx": HR[0] * UP, "ry": HR[1] * UP},
            "skin": [], "outfits": [], "hair": [], "hats": [], "note": "Built from the Baby Junebug front view by tools/prepare_avatar.py. Temporary derivatives."}


def save(name, rgb, mask, soften=0.7):
    a = cv2.GaussianBlur((mask.astype(np.uint8) * 255), (0, 0), soften)
    out = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), a])
    out = cv2.resize(out, (W * UP, H * UP), interpolation=cv2.INTER_LANCZOS4)
    p = os.path.join(OUT, f"{name}.webp")
    Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGRA2RGBA)).save(p, "WEBP", quality=88, method=6, alpha_quality=95)
    return os.path.getsize(p) // 1024


for tid, (label, rgb) in TONES.items():
    t = cv2.cvtColor(np.uint8([[rgb[::-1]]]), cv2.COLOR_BGR2LAB).astype(np.float32)[0, 0]
    k = 0.55 + 0.45 * (t[0] / L0)  # darker tones keep a little less contrast, like dark felt
    out = lab_skin.copy()
    out[..., 0] = t[0] + (lab_skin[..., 0] - L0) * k
    out[..., 1] = t[1] + (lab_skin[..., 1] - a0) * 0.85
    out[..., 2] = t[2] + (lab_skin[..., 2] - b0) * 0.85
    bgr = cv2.cvtColor(np.clip(out, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
    kb = save(f"skin-{tid}", bgr, skin_full)
    manifest["skin"].append({"id": tid, "label": label, "src": f"avatar/skin-{tid}.webp", "swatch": "#%02x%02x%02x" % rgb})
    print(f"skin-{tid:10s} {kb} KB")

print("face", save("face", f, face_feat & fg), "KB")

# ------------------------------------------------------------------ clothes colourways
over = cloth & (h >= 95) & (h <= 125) & (s < 108) & (yy > 330)
shirt_zone = yy < 400
shirt_blue = cloth & (h >= 95) & (h <= 125) & ~over & shirt_zone
shirt_pink = cloth & ((h < 8) | (h > 168)) & (s > 80) & shirt_zone
over &= yy < 545  # above the shoes
OUTFITS = [  # id, label, overalls hue/sat, shirt stripe A, shirt stripe B   (OpenCV hue 0-180)
    ("junebug", "Junebug overalls", None, None, None),
    ("green-gold", "Green & gold", (62, 120), (62, 150), (24, 170)),
    ("denim-red", "Denim & red", (112, 120, 0.72), (112, 150), (178, 170)),
    ("lavender", "Lavender & yellow", (135, 70), (140, 90), (26, 150)),
    ("sunday-navy", "Sunday navy", (115, 140, 0.55), (115, 60), (0, 0, 1.15)),
    ("mustard", "Mustard & teal", (22, 150), (88, 140), (22, 150)),
]


def recolor(base, mask, target):
    if target is None:
        return base
    out = base.copy()
    hh = cv2.cvtColor(np.clip(base, 0, 255).astype(np.uint8), cv2.COLOR_BGR2HSV).astype(np.float32)
    hue, sat = target[0], target[1]
    vk = target[2] if len(target) > 2 else 1.0
    m = mask
    hh[..., 0][m] = hue
    if sat == 0:
        hh[..., 1][m] = hh[..., 1][m] * 0.08
    else:
        hh[..., 1][m] = np.clip(sat * (hh[..., 1][m] / max(1, hh[..., 1][m].mean())), 0, 255)
    hh[..., 2][m] = np.clip(hh[..., 2][m] * vk, 0, 255)
    rec = cv2.cvtColor(hh.astype(np.uint8), cv2.COLOR_HSV2BGR).astype(np.float32)
    out[m] = rec[m]
    return out


for oid, label, o_t, a_t, b_t in OUTFITS:
    rgb = recolor(f, over, o_t)
    rgb = recolor(rgb, shirt_blue, a_t)
    rgb = recolor(rgb, shirt_pink, b_t)
    kb = save(f"outfit-{oid}", rgb, cloth)
    manifest["outfits"].append({"id": oid, "label": label, "src": f"avatar/outfit-{oid}.webp", "temp": oid != "junebug"})
    print(f"outfit-{oid:12s} {kb} KB")

# ------------------------------------------------------------------ hair
dome = np.zeros((H, W), np.uint8)
cv2.ellipse(dome, HC, HR, -8, 180, 360, 255, -1)  # upper half of the head
dome = dome > 0
hairline = dome & (scalp | hair)
short = (hair | scalp) & fg
short_rgb = f.copy()
fill_in = short & ~hair
short_rgb[fill_in] = (hair_tex * shade(short, 0.3, 6))[fill_in]


def bumpy_ellipse(c0, r, ang, jitter, seed):
    r_ = np.random.default_rng(seed)
    pts = []
    for t in np.linspace(0, 2 * np.pi, 72, endpoint=False):
        k = 1 + jitter * (r_.random() - 0.5)
        x = c0[0] + r[0] * k * np.cos(t)
        y = c0[1] + r[1] * k * np.sin(t)
        ca, sa = np.cos(np.radians(ang)), np.sin(np.radians(ang))
        pts.append([c0[0] + (x - c0[0]) * ca - (y - c0[1]) * sa, c0[1] + (x - c0[0]) * sa + (y - c0[1]) * ca])
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [np.int32(pts)], 255)
    return m > 0


afro = bumpy_ellipse((HC[0] + 2, HC[1] - 12), (HR[0] + 16, HR[1] + 12), -8, 0.12, 5)
brow_line = 140 - 0.29 * (xx - 160)  # just above both brows (the face is tilted)
afro &= (yy < brow_line) | (~head & (yy < 160))
afro &= ~face_feat
afro = afro | hair
puff_l = bumpy_ellipse((HC[0] - 62, HC[1] - 86), (36, 34), 0, 0.16, 7)
puff_r = bumpy_ellipse((HC[0] + 52, HC[1] - 98), (36, 34), 0, 0.16, 8)
puffs_base = short.copy()
styles = {
    "short": ("Short hair", short, short_rgb),
    "afro": ("Short afro", afro, None),
    "puffs": ("Afro puffs", short | puff_l | puff_r, None),
}
# hair colours: a gradient map over the hair's own light and shade, so the felt/fibre texture survives
HAIR_COLORS = {  # id: (label, darkest RGB, lightest RGB, swatch)
    "black": ("Black", None, None, "#24201e"),
    "brown": ("Brown", (46, 27, 16), (150, 98, 60), "#6b4428"),
    "red": ("Red", (92, 28, 12), (226, 108, 52), "#b4482a"),
    "blonde": ("Blonde", (128, 92, 44), (246, 214, 138), "#dfb969"),
}


def tint_hair(rgb, m, lo, hi):
    out = rgb.astype(np.float32).copy()
    lum = out[..., :3].mean(axis=2)
    v = lum[m]
    a, b = np.percentile(v, 2), np.percentile(v, 98)
    t = np.clip((lum - a) / max(1.0, b - a), 0, 1) ** 0.8
    lo_bgr, hi_bgr = np.float32(lo[::-1]), np.float32(hi[::-1])
    g = lo_bgr + t[..., None] * (hi_bgr - lo_bgr)
    out[m] = g[m]
    return out


for sid, (label, m, rgb) in styles.items():
    if rgb is None:
        rgb = f.copy()
        add = m & ~hair
        rgb[add] = (hair_tex * shade(m, 0.32, 7))[add]
        if sid == "puffs":
            for pm in (puff_l, puff_r):
                rgb[pm] = (hair_tex * shade(pm, 0.45, 9))[pm]
    kb = save(f"hair-{sid}", rgb, m)
    colors = {"black": f"avatar/hair-{sid}.webp"}
    for cid, (_, lo, hi, _) in HAIR_COLORS.items():
        if lo is None:
            continue
        save(f"hair-{sid}-{cid}", tint_hair(rgb, m, lo, hi), m)
        colors[cid] = f"avatar/hair-{sid}-{cid}.webp"
    manifest["hair"].append({"id": sid, "label": label, "src": f"avatar/hair-{sid}.webp", "colors": colors, "temp": sid != "short"})
    print(f"hair-{sid:8s} {kb} KB (+{len(colors) - 1} colours)")
manifest["hair"].append({"id": "none", "label": "No hair", "src": None})

manifest["hairColors"] = [{"id": k, "label": v[0], "swatch": v[3]} for k, v in HAIR_COLORS.items()]
del manifest["hats"]  # the hat option was taken out (2 Dec 2026)
json.dump(manifest, open(os.path.join(OUT, "avatar.json"), "w"), indent=1)

if CHECK:
    def comp(layers):
        bgc = np.full((H * UP, W * UP, 3), 235, np.float32)
        for name in layers:
            if not name:
                continue
            im = np.asarray(Image.open(os.path.join(OUT, name + ".webp")).convert("RGBA")).astype(np.float32)
            a = im[..., 3:] / 255
            bgc = bgc * (1 - a) + im[..., [2, 1, 0]] * a
        return bgc.astype(np.uint8)
    combos = [
        ["skin-warm", "face", "outfit-junebug", "hair-short"],
        ["skin-porcelain", "face", "outfit-junebug", "hair-short-blonde"],
        ["skin-peach", "face", "outfit-lavender", "hair-puffs-red"],
        ["skin-honey", "face", "outfit-green-gold", "hair-afro-brown"],
        ["skin-deep", "face", "outfit-green-gold", "hair-afro"],
        ["skin-cocoa", "face", "outfit-lavender", "hair-puffs"],
        ["skin-porcelain", "face", "outfit-denim-red", None],
        ["skin-chestnut", "face", "outfit-mustard", "hair-afro"],
    ]
    tiles = [cv2.resize(comp(cb), (W, H)) for cb in combos]
    cv2.imwrite(os.path.join(CHECK, "avatar_combos.jpg"), np.hstack(tiles))
