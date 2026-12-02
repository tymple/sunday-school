"""Follow-up to prepare_field_trip_ambient.py (2 Dec 2026): fixes the blurry patches on the live map.

- Dolphin and Ferris wheel: their patched-out areas smeared when the sprite faded or spun. The live plate gets the
  painted dolphin and wheel back; the dolphin now rocks gently in place and the wheel stays still (a spinning wheel
  needs new art: a wheel with see-through gaps between the spokes).
- Sailboat: cut out of the live plate (open water copied in from beside it) so it can sail a loop in the Pacific.

    python3 tools/fix_field_trip_ambient.py     (run once, after prepare_field_trip_ambient.py)
"""
import json
import os

from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP = os.path.join(ROOT, "field-trip", "map")
paint = Image.open(os.path.join(MAP, "world-map.webp")).convert("RGB")
live = Image.open(os.path.join(MAP, "world-map-live.webp")).convert("RGB")


def soft_box(box, feather=8):
    m = Image.new("L", paint.size, 0)
    x0, y0, x1, y1 = box
    ImageDraw.Draw(m).rounded_rectangle((x0 + feather, y0 + feather, x1 - feather, y1 - feather), radius=feather * 2, fill=255)
    return m.filter(ImageFilter.GaussianBlur(feather / 2))


# 1. the painted dolphin and wheel go back on the live plate
for box in ((1122, 548, 1284, 652), (252, 198, 438, 384)):
    live = Image.composite(paint, live, soft_box(box))

# 2. the sailboat leaves the live plate: open water from its left, mirrored, fills its place (boat + wake)
bx0, by0, bx1, by1 = 74, 560, 234, 708
src = paint.crop((0, by0, 72, by1))
water = Image.new("RGB", (bx1 - bx0, by1 - by0))
for i, x in enumerate(range(0, bx1 - bx0, 72)):
    water.paste(ImageOps.mirror(src) if i % 2 == 0 else src, (x, 0))
filled = live.copy()
filled.paste(water, (bx0, by0))
live = Image.composite(filled, live, soft_box((bx0 - 6, by0 - 6, bx1 + 6, by1 + 6), 10))
live.save(os.path.join(MAP, "world-map-live.webp"), "WEBP", quality=90, method=6)

# 3. motions
p = os.path.join(MAP, "ambient.json")
amb = json.load(open(p))
amb.pop("ferris-wheel", None)
amb["dolphin"]["motion"] = "rock"
amb["sailboat"]["motion"] = "circle"
amb["ripples"]["at"] = [r for r in amb["ripples"]["at"] if not (100 < r[0] < 200 and 640 < r[1] < 700)]  # its wake rode with it
json.dump(amb, open(p, "w"), indent=1)
print("live plate and ambient.json updated")
