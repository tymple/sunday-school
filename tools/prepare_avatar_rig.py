"""Arm rig for the waving My Profile puppet (landing page avatar with the controller, field-trip entrance).

    python3 tools/prepare_avatar_rig.py [checks-dir]

The puppet layers (field-trip/avatar/, tools/prepare_avatar_boards.py) are flat; this cuts each arm into an
upper arm and a forearm so the app can turn them about the shoulder and elbow. Joints are placed by hand per
outfit (viewer-left arm; the right arm mirrors it). Two kinds of outfit:

  long   long sleeves (varsity jackets, flannel): the sleeve moves with the arm, so the clothes layer is cut too
  short  tees and the vest: only the felt arm moves, drawn under the clothes so the sleeve hem covers its top

Writes avatar/rig-<outfit>-<piece>.png (grey masks, white = piece; pieces lu, lf, ru, rf, body) and adds
"rig" to avatar.json: {outfit: {"kind", "l": {"shoulder", "elbow", "hand"}, "r": {...}}}.
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
AV = os.path.join(HERE, "..", "field-trip", "avatar")
CHECK = sys.argv[1] if len(sys.argv) > 1 else None
man = json.load(open(os.path.join(AV, "avatar.json")))
W, H = man["canvas"]
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

# viewer-left arm: shoulder pivot, hand centre; long sleeves also give the inner edge (armpit A -> below-hand B)
RIG = {
    "varsity-s": dict(kind="long", S=(150, 505), Hn=(58, 705), A=(168, 560), B=(118, 750), Ar=(452, 560), Br=(486, 750)),
    "varsity-b": dict(kind="long", S=(150, 508), Hn=(58, 710), A=(160, 565), B=(118, 755), Ar=(456, 565), Br=(486, 755)),
    "flannel": dict(kind="long", S=(150, 512), Hn=(60, 712), A=(158, 560), B=(120, 755), Ar=(446, 560), Br=(480, 755)),
    "christian-tee": dict(kind="short", S=(122, 565), Hn=(72, 705)),
    "john316-tee": dict(kind="short", S=(118, 568), Hn=(66, 712)),
    "good-vibes": dict(kind="short", S=(122, 562), Hn=(70, 706)),
    "smiley-tee": dict(kind="short", S=(112, 598), Hn=(70, 716)),
    "utility-skirt": dict(kind="short", S=(150, 515), Hn=(62, 708)),
}


def alpha(p):
    return np.asarray(Image.open(os.path.join(AV, "..", p)).convert("RGBA"))[..., 3] > 60


def flood(mask, seed):
    out = np.zeros_like(mask)
    st = [seed]
    while st:
        y, x = st.pop()
        if 0 <= y < H and 0 <= x < W and mask[y, x] and not out[y, x]:
            out[y, x] = True
            st += [(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)]
    return out


def arm_masks(o, p):
    S, Hn = np.float32(p["S"]), np.float32(p["Hn"])
    skin = alpha(o["skin"]["warm"])
    cloth = alpha(o["src"])
    if p["kind"] == "long":
        A, B = np.float32(p["A"]), np.float32(p["B"])
        n = np.float32([B[1] - A[1], A[0] - B[0]])  # normal of A->B pointing outward (left)
        n /= np.linalg.norm(n)
        if n[0] > 0:
            n = -n
        out = ((xx - A[0]) * n[0] + (yy - A[1]) * n[1]) > 0
        disc = (xx - S[0]) ** 2 + (yy - S[1]) ** 2 <= 48 ** 2
        region = ((out & (yy > S[1] - 10)) | disc) & (yy < Hn[1] + 70) & (xx < S[0] + 60)
        arm = region & (skin | cloth)
        arm = flood(arm, (int(Hn[1]), int(Hn[0])))
        arm |= disc & (skin | cloth)
    else:
        near = (xx < S[0] + 28) & (yy > S[1] - 40) & (yy < Hn[1] + 70)
        arm = flood(skin & near, (int(Hn[1]), int(Hn[0])))
    d = Hn - S
    L = float(np.linalg.norm(d))
    d /= L
    proj = (xx - S[0]) * d[0] + (yy - S[1]) * d[1]
    E = S + d * L * 0.5
    edisc = (xx - E[0]) ** 2 + (yy - E[1]) ** 2 <= 30 ** 2
    fore = arm & ((proj > L * 0.5) | edisc)
    upper = arm & ~fore
    return upper, fore, {"shoulder": [float(S[0]), float(S[1])], "elbow": [round(float(E[0]), 1), round(float(E[1]), 1)], "hand": [float(Hn[0]), float(Hn[1])]}


def save_mask(m, name):
    im = Image.fromarray(m.astype(np.uint8) * 255, "L").filter(ImageFilter.GaussianBlur(0.7))
    im.save(os.path.join(AV, name), "PNG", optimize=True)


rig = {}
checks = []
for o in man["outfits"]:
    p = RIG[o["id"]]
    lu, lf, lj = arm_masks(o, p)
    # mirror the viewer-left params onto the right arm, then cut it from the real right side
    q = dict(p)
    for k in ("S", "Hn", "A", "B"):
        if k in q:
            q[k] = (W - 1 - q[k][0], q[k][1])
    om = {"skin": {"warm": o["skin"]["warm"]}, "src": o["src"]}
    # cut on the mirrored canvas so the same code (which assumes a left arm) works
    flipped = {}
    for key in ("skin", "src"):
        pass
    sk = np.asarray(Image.open(os.path.join(AV, "..", o["skin"]["warm"])).convert("RGBA"))[:, ::-1]
    cl = np.asarray(Image.open(os.path.join(AV, "..", o["src"])).convert("RGBA"))[:, ::-1]
    tmp = os.path.join(AV, "_tmp")
    os.makedirs(tmp, exist_ok=True)
    Image.fromarray(sk.copy(), "RGBA").save(os.path.join(tmp, "s.png"))
    Image.fromarray(cl.copy(), "RGBA").save(os.path.join(tmp, "c.png"))
    pr = dict(p)
    if "Ar" in p:  # the right arm's own inner edge, given in canvas coordinates; mirror it like the image
        pr["A"] = (W - 1 - p["Ar"][0], p["Ar"][1])
        pr["B"] = (W - 1 - p["Br"][0], p["Br"][1])
    ru, rf, rjm = arm_masks({"skin": {"warm": "avatar/_tmp/s.png"}, "src": "avatar/_tmp/c.png"}, pr)
    ru, rf = ru[:, ::-1], rf[:, ::-1]
    mirror = lambda v: [round(W - 1 - v[0], 1), v[1]]
    rj = {k: mirror(v) for k, v in rjm.items()}
    # the body loses a little more than the arms, so no anti-aliased outline of the old arm stays behind
    arms = Image.fromarray((lu | lf | ru | rf).astype(np.uint8) * 255, "L").filter(ImageFilter.MaxFilter(5))
    body = ~(np.asarray(arms) > 0)
    for name, m in (("lu", lu), ("lf", lf), ("ru", ru), ("rf", rf), ("body", body)):
        save_mask(m, f"rig-{o['id']}-{name}.png")
    rig[o["id"]] = {"kind": p["kind"], "l": lj, "r": rj}
    if CHECK:
        base = Image.new("RGBA", (W, H), (230, 238, 246, 255))
        for src in [o["skin"]["warm"], o["src"]]:
            base.alpha_composite(Image.open(os.path.join(AV, "..", src)).convert("RGBA"))
        ov = np.zeros((H, W, 4), np.uint8)
        for msk, col in [(lu, (255, 0, 0)), (lf, (255, 170, 0)), (ru, (0, 90, 255)), (rf, (0, 210, 210))]:
            ov[msk] = (*col, 120)
        base.alpha_composite(Image.fromarray(ov, "RGBA"))
        checks.append(base.crop((0, 420, 600, 860)).convert("RGB").resize((300, 220)))
for f in os.listdir(os.path.join(AV, "_tmp")):
    os.remove(os.path.join(AV, "_tmp", f))
os.rmdir(os.path.join(AV, "_tmp"))

man["rig"] = rig
json.dump(man, open(os.path.join(AV, "avatar.json"), "w"), indent=1)
print(json.dumps(rig)[:300])
if CHECK:
    sheet = Image.new("RGB", (1200, 440))
    for i, c in enumerate(checks):
        sheet.paste(c, (300 * (i % 4), 220 * (i // 4)))
    sheet.save(os.path.join(CHECK, "rig.jpg"), quality=88)
