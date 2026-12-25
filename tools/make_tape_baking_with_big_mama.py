#!/usr/bin/env python3
"""Baking with Big Mama: the tape's spine and its TV thumbnail.

The spine is the "Be A Good Neighbor" tape from the stack master with its writing cleaned off, relettered with the
letters already handwritten on the other tapes (all of them are in the master), red + green marker, and a new
picture sticker made from the wordless episode photo and the logo.

usage: make_tape_baking_with_big_mama.py THUMBNAIL.png LOGO.png PHOTO.jpg [tapes-master-dir]
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
THUMB, LOGO, PHOTO = sys.argv[1:4]
sys.argv = sys.argv[:1] + sys.argv[4:]
import prepare_genesis_assets as G

ID, TITLE, YT = "baking-with-big-mama", "Baking with Big Mama", "rIIUExKAZHA"
Z = 2  # work at twice the master's size
X0, X1 = G.STACK_X
ROW = G.STACK_ROWS[4]
stack = Image.open(G.src(G.STACK)).convert("RGB")
big = stack.crop((560, 40, 1392, 1022)).resize((1664, 1964), Image.LANCZOS)  # the letters, measured at 2x
B = np.asarray(big).astype(float)

spine = np.asarray(stack.crop((X0, ROW[0], X1, ROW[1])).resize(((X1 - X0) * Z, (ROW[1] - ROW[0]) * Z), Image.LANCZOS)).astype(float)
H, W = spine.shape[:2]
ox, oy = (560 - X0) * Z, (40 - ROW[0]) * Z  # letter-sheet coordinates -> spine coordinates


def blur(a, r):
    return np.asarray(Image.fromarray(np.uint8(np.clip(a, 0, 255))).filter(ImageFilter.GaussianBlur(r))).astype(float)


# ---- clean the old title off the paper
ink = np.zeros((H, W), bool)
ys, xs = slice(1365 + oy, 1548 + oy), slice(235 + ox, 1440 + ox)
ink[ys, xs] = spine[ys, xs].max(2) < 175
green = (spine[..., 1] > spine[..., 0] + 25) & (spine[..., 1] > spine[..., 2] + 25)
ink &= ~green
ink = np.asarray(Image.fromarray(np.uint8(ink) * 255).filter(ImageFilter.MaxFilter(9))) > 0
ink &= ~(np.asarray(Image.fromarray(np.uint8(green) * 255).filter(ImageFilter.MaxFilter(3))) > 0)
known = (~ink) & ~(np.asarray(Image.fromarray(np.uint8(green) * 255).filter(ImageFilter.MaxFilter(9))) > 0)
fill, wt = np.zeros_like(spine), np.zeros((H, W))
for r in (6, 12, 24, 48):  # the nearest clean paper wins, wider rings only where there is none
    k = blur(known * 255.0, r) / 255
    c = blur(spine * known[..., None], r)
    use = (wt == 0) & (k > 0.12)
    fill[use] = (c / np.maximum(k, 1e-3)[..., None])[use]
    wt[use] = 1
fill = blur(fill, 3)
patch = spine[1343 + oy : 1366 + oy, 300 + ox : 1300 + ox]  # clean paper above the title: its grain
grain = patch - blur(patch, 4)
grain = np.tile(np.concatenate([grain, grain[::-1]]), (H // 46 + 1, W // 1000 + 1, 1))[:H, :W]
soft = blur(ink * 255.0, 1.2)[..., None] / 255
spine = spine * (1 - soft) + (fill + grain) * soft

# ---- the two yellow stripes become red
sx = slice(95 + ox, 212 + ox)
reg = spine[:, sx]
a = np.clip((reg[..., 0] - reg[..., 2] - 70) / 120, 0, 1) * (reg[..., 0] > 150)
a[: 1338 + oy] = 0
a[1602 + oy :] = 0
red = np.stack([reg[..., 0] * 0.92, reg[..., 1] * 0.13, reg[..., 1] * 0.17], -1)
spine[:, sx] = reg * (1 - a[..., None]) + red * a[..., None]

# ---- letters: (boxes on the sheet, scale, height of the writing line on the sheet)
def glyph(boxes, s=1.0):
    x0, y0 = min(b[0] for b in boxes) - 4, min(b[1] for b in boxes) - 4
    x1, y1 = max(b[2] for b in boxes) + 5, max(b[3] for b in boxes) + 5
    m = np.zeros((y1 - y0, x1 - x0), bool)
    for b in boxes:
        m[b[1] - 4 - y0 : b[3] + 5 - y0, b[0] - 4 - x0 : b[2] + 5 - x0] = True
    c = B[y0:y1, x0:x1]
    al = np.clip((205 - c.max(2)) / 150, 0, 1) * m
    # drop slivers of the neighbouring letters: keep only what connects to this letter's solid ink
    solid = np.zeros_like(m)
    for b in boxes:
        sub = c[b[1] - y0 : b[3] + 1 - y0, b[0] - x0 : b[2] + 1 - x0].max(2) < 120
        seed = largest(sub)
        solid[b[1] - y0 : b[3] + 1 - y0, b[0] - x0 : b[2] + 1 - x0] |= seed
    near = np.asarray(Image.fromarray(np.uint8(solid) * 255).filter(ImageFilter.MaxFilter(7))) > 0
    al = al * near
    im = Image.fromarray(np.uint8(np.dstack([np.minimum(c, 60), al * 255])))
    return im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS), y0


def largest(m):
    m, best = m.copy(), []
    h, w = m.shape
    while m.any():
        y, x = np.argwhere(m)[0]
        todo, got = [(y, x)], []
        m[y, x] = False
        while todo:
            y, x = todo.pop()
            got.append((y, x))
            for Y in range(max(0, y - 1), min(h, y + 2)):
                for X in range(max(0, x - 1), min(w, x + 2)):
                    if m[Y, X]:
                        m[Y, X] = False
                        todo.append((Y, X))
        if len(got) > len(best):
            best = got
    out = np.zeros((h, w), bool)
    out[tuple(np.array(best).T)] = True
    return out


L = {  # boxes, scale, writing line, extra gap before
    "B1": ([(256, 420, 362, 587)], 0.92, 566), "a1": ([(876, 1757, 942, 1830)], 1, 1829), "k": ([(497, 425, 567, 561)], 1, 554),
    "i1": ([(1051, 1398, 1067, 1416), (1040, 1433, 1059, 1494)], 1, 1494), "n": ([(951, 1756, 1010, 1827)], 1, 1827),
    "g1": ([(1058, 1423, 1129, 1541)], 0.97, 1494), "w": ([(1373, 1111, 1450, 1177)], 1.14, 1176),
    "i2": ([(310, 1099, 325, 1116), (293, 1131, 317, 1197)], 1.12, 1195), "t": ([(846, 427, 913, 539)], 1, 536), "h": ([(909, 413, 967, 531)], 1, 531),
    "B2": ([(1078, 414, 1167, 551)], 1.04, 546), "i3": ([(1189, 430, 1205, 447), (1175, 470, 1197, 539)], 1, 539),
    "g2": ([(1058, 1423, 1129, 1541)], 0.94, 1494), "M": ([(1050, 748, 1167, 889)], 1, 882),
    "a2": ([(1180, 1114, 1231, 1172)], 1.22, 1171), "m": ([(690, 1758, 773, 1835)], 1, 1833), "a3": ([(976, 123, 1076, 209)], 0.86, 207),
}
TEXT = [["B1", "a1", "k", "i1", "n", "g1"], ["w", "i2", "t", "h"], ["B2", "i3", "g2"], ["M", "a2", "m", "a3"]]
GAP, SPACE, S = 5, 42, 0.86
layer = Image.new("RGBA", (W, H))
x, line = 238 + ox, 1492 + oy
for wi, word in enumerate(TEXT):
    for li, k in enumerate(word):
        boxes, s, base = L[k]
        im, top = glyph(boxes, s * S)
        # the writing drifts a touch, like the other labels
        y = line - (base - top) * s * S - 3 * wi + (2 if li % 2 else 0)
        layer.alpha_composite(im, (round(x), round(y)))
        x += im.width - 8 * s * S + (GAP - (5 if k == "t" else 0)) * S
    x += SPACE * S
print("title ends at", round(x - ox - SPACE * S), "of 1450")
out = Image.fromarray(np.uint8(np.clip(spine, 0, 255))).convert("RGBA")
out.alpha_composite(layer)

# ---- the picture sticker: Big Mama with the show's logo beside her
bx0, by0, bx1, by1 = 294, 27, 886, 291  # inside the sticker's white edge
w, h = bx1 - bx0, by1 - by0
t = Image.open(PHOTO).convert("RGB")
k = t.width / 640
cw, cx, cy = 506, 112, 14  # in the photo at 640 wide: her whole face, with open kitchen on the left for the logo
crop = t.crop((round(cx * k), round(cy * k), round((cx + cw) * k), round((cy + cw * h / w) * k))).resize((w * 2, h * 2), Image.LANCZOS)
crop = ImageEnhance.Color(ImageEnhance.Brightness(crop).enhance(1.22)).enhance(1.15)  # the photo is darker than the thumbnail
logo = Image.open(LOGO).convert("RGBA")
logo = logo.crop(logo.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox())
lw = round(w * 2 * 0.37)
logo = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
crop = crop.convert("RGBA")
crop.alpha_composite(logo, (round(w * 2 * 0.015), (h * 2 - logo.height) // 2))
crop = crop.resize((w, h), Image.LANCZOS)
mask = Image.new("L", (w * 4, h * 4))
ImageDraw.Draw(mask).rounded_rectangle([0, 0, w * 4 - 1, h * 4 - 1], 30 * 4, fill=255)
out.paste(crop, (bx0, by0), mask.resize((w, h), Image.LANCZOS))

if os.environ.get("DEBUG"):
    out.convert("RGB").save(os.environ["DEBUG"])
final = G.knock_out_white(out.convert("RGB").resize((X1 - X0, ROW[1] - ROW[0]), Image.LANCZOS))
sp = G.save(final, f"tapes/{ID}-spine.webp", 640) | {"master": G.STACK, "made_by": os.path.basename(__file__)}
th = G.letterbox_crop_16x9(Image.open(THUMB).convert("RGB"))
th = G.save(th, f"thumbs/{ID}.webp", 960) | {"master": os.path.basename(THUMB)}

mf = os.path.join(G.OUT, "manifest.json")
m = json.load(open(mf))
m["tapes"] = [{"id": ID, "title": TITLE, "youtubeId": YT, "placeholderVideo": False, "spine": sp, "thumbnail": th}] + [x for x in m["tapes"] if x["id"] != ID]
with open(mf, "w") as f:
    json.dump(m, f, indent=2)
print(sp, th)
