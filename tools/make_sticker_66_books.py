"""The "All 66 Books" sticker (Timbuktu, Dec 2026), cut from the Timbuktu painting itself so it matches the art:
the Old Testament bookcase with its sign re-lettered, its top shelf packed (the New Testament shelf's last books fill
the gap) and its base brought up under that shelf. The pot and plant in front of its left side are replaced by the
right side, mirrored (the case is symmetric about x = 442).

    python3 tools/make_sticker_66_books.py  →  field-trip/halo/sticker-all-66-books.webp (+ a check png with --check)
"""
import os, sys
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLATE = os.path.join(ROOT, "field-trip/places/timbuktu/plate.webp")
OUT = os.path.join(ROOT, "field-trip/halo/sticker-all-66-books.webp")
FONT = "/System/Library/Fonts/Supplemental/Rockwell.ttc"

AXIS = 442  # the case's centre line
X0, X1 = 226, 658  # the case, a little margin each side
TOP = (398, 664)  # arch, sign, the top shelf of books and its plank
BASE = (736, 797)  # the bottom plank and the plinth
SIGN = (300, 425, 584, 524)  # the cream panel's lettering area
SHELF_IN = (305, 547, 615, 645)  # inside the top shelf (books stand on y = 645)

im = np.array(Image.open(PLATE).convert("RGB"))
# the base is painted in a little perspective (its right end ~1 px higher every 20 px): level it first
LEVEL = 0.05
mx, my = np.meshgrid(np.arange(im.shape[1], dtype=np.float32), np.arange(im.shape[0], dtype=np.float32))
lev = cv2.remap(im, mx, my - LEVEL * (mx - AXIS), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
im[BASE[0]:BASE[1]] = lev[BASE[0]:BASE[1]]
mir = im[:, ::-1].copy()
shift = im.shape[1] - 1 - 2 * AXIS  # column c of the mirror shows column (2*AXIS - c) of the painting
def mirrored(y0, y1, x0, x1):
    return mir[y0:y1, x0 + shift:x1 + shift]

src = im.copy()
# the case is symmetric: its left half (behind the plant and the pot) is the right half, mirrored; the books stay
for y0, y1 in (TOP, BASE):
    src[y0:y1, X0:AXIS] = mirrored(y0, y1, X0, AXIS)
src[SHELF_IN[1]:SHELF_IN[3], SHELF_IN[0]:AXIS] = im[SHELF_IN[1]:SHELF_IN[3], SHELF_IN[0]:AXIS]

# a full shelf: the New Testament shelf's last books (x 1038..1172) fill the gap after the five Old Testament books
nt = im[547:645, 1038:1172]
src[547:645, 474:474 + nt.shape[1]] = nt

# the sign: lift the old lettering (dark ink on cream) and letter it again
x0, y0, x1, y1 = SIGN
panel = src[y0:y1, x0:x1]
ink = (panel.astype(int).sum(2) < 380).astype(np.uint8) * 255
ink = cv2.dilate(ink, np.ones((5, 5), np.uint8))
src[y0:y1, x0:x1] = cv2.inpaint(panel, ink, 6, cv2.INPAINT_TELEA)

# stack: the top part, then the base right under the shelf
top = src[TOP[0]:TOP[1], X0:X1]
base = src[BASE[0]:BASE[1], X0:X1]
art = np.vstack([top, base])
H, W = art.shape[:2]

# cut out along the case's measured outline (right half; the left is its mirror)
def right_edge(y):  # the case's right-hand edge on painting row y, or None above the arch
    e = []
    dy = (530 - y) / 118
    if dy <= 1:
        e.append(AXIS + 198 * (1 - max(0, dy) ** 2) ** 0.5)  # the arch
    if 476 <= y < 528:
        e.append(642 - max(0, 15 - (y - 476)) * 0.6)  # the post's rounded cap
    if 528 <= y < 547:
        e.append(649)  # the cornice
    if 547 <= y < 736:
        e.append(642)  # the posts
    if 736 <= y < 772:
        e.append(649)  # the bottom plank
    if 772 <= y < 797:
        e.append(646)  # the plinth
    return max(e) if e else None
rows = list(range(*TOP)) + list(range(*BASE))
H, W = art.shape[:2]
keep = np.zeros((H, W), np.float32)
for i, y in enumerate(rows):
    r = right_edge(y)
    if r is None:
        continue
    half = r - AXIS
    xs = np.arange(W) + X0 - AXIS
    keep[i] = np.clip(half - np.abs(xs) + 0.5, 0, 1)
alpha = cv2.GaussianBlur(keep, (3, 3), 0)

out = Image.fromarray(np.dstack([art, (alpha * 255).astype(np.uint8)]), "RGBA")

# the new lettering, in the sign's own dark brown and slab serif
d = ImageDraw.Draw(out)
ink_c = (58, 33, 20, 255)
sx = AXIS - X0
for text, size, y in (("ALL 66", 31, 435 - TOP[0]), ("BOOKS", 40, 474 - TOP[0])):
    f = ImageFont.truetype(FONT, size, index=2)
    w = d.textlength(text, font=f)
    d.text((sx - w / 2, y), text, font=f, fill=ink_c)

# trimmed, a little larger (like the other stickers, ~470 px across)
bb = out.getbbox()
out = out.crop(bb)
out = out.resize((round(out.width * 1.15), round(out.height * 1.15)), Image.LANCZOS)
out.save(OUT, "WEBP", quality=90, method=6, alpha_quality=95)
print(OUT, out.size)
if "--check" in sys.argv:
    chk = Image.new("RGBA", (out.width + 40, out.height + 40), (85, 173, 231, 255))
    chk.alpha_composite(out, (20, 20))
    chk.save(sys.argv[sys.argv.index("--check") + 1])
