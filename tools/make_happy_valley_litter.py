"""Happy Valley's litter (Dec 2026): the ten pieces cut from one painted sheet (tools/art/happy-valley-litter-sheet.webp,
transparent background), replacing the earlier set (its water bottle had an opening at both ends).

Each piece keeps its slot in places.json (litter-1..10, same id, same width, same spot on the ground): only the height
follows the new picture's shape, with the piece's bottom edge left where it was so it still lies on the grass.

    python3 tools/make_happy_valley_litter.py
"""
import json, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHEET = os.path.join(ROOT, "tools/art/happy-valley-litter-sheet.webp")
OUT = os.path.join(ROOT, "field-trip/places/happy-valley")
JSON = os.path.join(ROOT, "field-trip/places/places.json")

# which piece of the sheet (by a point inside it) is which slot
PIECES = {
    "litter-1": (1325, 540),  # small napkin
    "litter-2": (1085, 700),  # soda can
    "litter-3": (1200, 150),  # napkin
    "litter-4": (680, 700),  # napkin
    "litter-5": (290, 630),  # plastic cup
    "litter-6": (950, 400),  # crumpled notebook paper
    "litter-7": (370, 400),  # banana peel
    "litter-8": (1225, 920),  # napkin
    "litter-9": (530, 170),  # water bottle
    "litter-10": (460, 920),  # flat notebook paper
}

a = np.array(Image.open(SHEET).convert("RGBA"))
lab, _ = nd.label(a[..., 3] > 20)
aspect = {}
for key, (x, y) in PIECES.items():
    i = lab[y, x]
    assert i, key
    ys, xs = np.where(nd.binary_dilation(lab == i, iterations=3))
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    piece = a[y0:y1, x0:x1].copy()
    piece[..., 3] = np.where(nd.binary_dilation(lab[y0:y1, x0:x1] == i, iterations=3), piece[..., 3], 0)  # neighbours out
    im = Image.fromarray(piece, "RGBA")
    im = im.crop(im.getbbox())
    # about three times its largest width on screen, like the rest of the places' sprites
    w = min(im.width, 620)
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    im.save(os.path.join(OUT, f"{key}.webp"), "WEBP", quality=88, method=6, alpha_quality=95)
    aspect[key] = im.height / im.width
    print(key, im.size)

data = json.load(open(JSON))
hv = data["happy-valley"]
for lst in (hv["litter"], hv["tall"]["litter"]):
    for s in lst:
        h = round(s["w"] * aspect[s["id"]])
        s["y"] += s["h"] - h  # same bottom edge
        s["h"] = h
json.dump(data, open(JSON, "w"), indent=1, ensure_ascii=False)
