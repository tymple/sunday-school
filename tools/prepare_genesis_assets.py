"""Build the web assets for the GENESIS landing scene from the master PNGs in Dropbox.

Reads the masters (never writes to them) and writes WebP derivatives plus
manifest.json into genesis/ in this repo.

    python3 tools/prepare_genesis_assets.py "<path to 'landing page changes'>"
"""
import json
import os
import sys
from collections import deque

from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser(
    "~/Library/CloudStorage/Dropbox/landing page changes")
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "genesis")
Q = 88  # WebP quality: keeps cloud edges soft and label text sharp

TAPES = [
    # id, title, YouTube id, angled master, thumbnail master
    ("shout-day", "Shout Day", "K_gXAp4LovQ", "18CE1DDA-9CD7-4650-8C7C-8CA3506CED48.PNG", "shout day.jpg"),
    ("books-of-the-bible", "Books of the Bible", "LrtTx0xbIIc", "9BF2658E-4149-4A6F-948A-F0531E4C94A8.PNG", "books of bible.webp"),
    ("jesus-loves-me", "Jesus Loves Me", "fJ5Vmat13fI", "FFF7F60D-77D7-404F-B8EF-5538986902D2.PNG", "jesus loves me.jpg"),
    ("his-eye-is-on-the-sparrow", "His Eye Is On the Sparrow", "GOVnHdawP5g", "B7E465C5-2817-4A30-A131-C9832CCB96FC.PNG", "his eye is on the sparrow.jpg"),
    ("be-a-good-neighbor", "Be A Good Neighbor", "MheHPCtmi7g", "DAD5E96E-A7E8-426C-B02F-E885DCFA7F29.PNG", "Be A Good Neighbor.jpg"),
    # Ten Commandments plays the Good Neighbor video until the real one is on YouTube
    ("ten-commandments", "Ten Commandments", "MheHPCtmi7g", "18806683-4EFB-4D3F-9D8C-9F4BE4DE3EA9.PNG", "IMG_7596.PNG"),
]
STACK = "vhs tapes/26A1E56F-C29C-450F-B67E-65A029182E36.PNG"
STACK_X = (146, 1392)
STACK_TOP = (0, 50)  # the top face of the stack, reused on whichever tape is on top
STACK_ROWS = [(50, 210), (210, 372), (372, 535), (535, 696), (696, 858), (858, 1022)]  # same order as TAPES

TV = "television/D318AC20-7E0C-4FA1-A176-B115AB707819.PNG"
# Measured on the 1330x1182 master
TV_GEOMETRY = {
    "size": [1330, 1182],
    "screen": [167, 140, 1134, 715],      # transparent hole: left, top, right, bottom
    "slot": [315, 820, 995, 922],         # VHS flap
    "power": [163, 938, 263, 1038],
    "led": [286, 982, 314, 1010],
    "volDown": [342, 957, 418, 1033],
    "volUp": [442, 957, 518, 1033],
    "play": [570, 958, 688, 1032],
    "pause": [715, 958, 826, 1032],
    "eject": [853, 958, 968, 1032],
    "fullscreen": [1002, 958, 1108, 1032],
}


def src(*p):
    return os.path.join(SRC, *p)


def save(im, rel, max_w=None):
    if max_w and im.width > max_w:
        im = im.resize((max_w, round(im.height * max_w / im.width)), Image.LANCZOS)
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "WEBP", quality=Q, method=6, alpha_quality=100)
    return {"src": rel, "w": im.width, "h": im.height}


def trim(im):
    box = im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    return im.crop(box)


def knock_out_white(im, tol=28):
    """Make the white studio background around a cut-out transparent (flood fill from the edges)."""
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    seen = bytearray(w * h)
    q = deque((x, y) for x in range(w) for y in (0, h - 1))
    q.extend((x, y) for y in range(h) for x in (0, w - 1))
    while q:
        x, y = q.popleft()
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        r, g, b, a = px[x, y]
        if min(r, g, b) < 255 - tol:
            continue
        px[x, y] = (r, g, b, 0)
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx]:
                q.append((nx, ny))
    return im


def letterbox_crop_16x9(im):
    im = im.convert("RGB")
    w, h = im.size
    px = im.load()

    def dark(y):
        return sum(sum(px[x, y]) for x in range(0, w, 8)) / (len(range(0, w, 8)) * 3) < 24

    top, bot = 0, h - 1
    while top < h // 4 and dark(top):
        top += 1
    while bot > 3 * h // 4 and dark(bot):
        bot -= 1
    im = im.crop((0, top, w, bot + 1))
    w, h = im.size
    tw, th = (w, round(w * 9 / 16)) if w * 9 / 16 <= h else (round(h * 16 / 9), h)
    l, t = (w - tw) // 2, (h - th) // 2
    return im.crop((l, t, l + tw, t + th)).resize((960, 540), Image.LANCZOS)


def split_columns(im):
    """Split a strip of separate cut-outs (the three pins) at the fully clear columns."""
    a = im.getchannel("A")
    w, h = im.size
    col = [any(a.getpixel((x, y)) > 8 for y in range(0, h, 2)) for x in range(w)]
    parts, start = [], None
    for x, on in enumerate(col + [False]):
        if on and start is None:
            start = x
        elif not on and start is not None:
            if x - start > 40:
                parts.append(trim(im.crop((start, 0, x, h))))
            start = None
    return parts


def main():
    m = {"source": "Dropbox/landing page changes (masters untouched)", "tv": {}, "tapes": [], "pins": {}, "environment": {}}

    tv = Image.open(src(TV)).convert("RGBA")
    m["tv"]["body"] = save(tv, "tv/genesis-tv.webp") | {"master": TV}
    sx0, sy0, sx1, sy1 = TV_GEOMETRY["slot"]
    m["tv"]["flap"] = save(tv.crop((sx0, sy0, sx1, sy1)), "tv/flap.webp") | {"master": TV, "crop": TV_GEOMETRY["slot"]}
    m["tv"]["geometry"] = TV_GEOMETRY

    stack = Image.open(src(STACK)).convert("RGB")
    x0, x1 = STACK_X
    top = knock_out_white(stack.crop((x0, STACK_TOP[0], x1, STACK_TOP[1] + 6)))
    m["stackTop"] = save(top, "tapes/stack-top.webp", 640) | {"master": STACK}
    for (tid, title, yt, angled, thumb), (y0, y1) in zip(TAPES, STACK_ROWS):
        spine = knock_out_white(stack.crop((x0, y0, x1, y1)))
        ang = trim(Image.open(src("vhs tapes", angled)).convert("RGBA"))
        th = letterbox_crop_16x9(Image.open(src("thumbnails", thumb)))
        m["tapes"].append({
            "id": tid, "title": title, "youtubeId": yt,
            "placeholderVideo": tid == "ten-commandments",
            "spine": save(spine, f"tapes/{tid}-spine.webp", 640) | {"master": STACK, "rows": [y0, y1]},
            "angled": save(ang, f"tapes/{tid}-angled.webp", 900) | {"master": f"vhs tapes/{angled}"},
            "thumbnail": save(th, f"thumbs/{tid}.webp") | {"master": f"thumbnails/{thumb}"},
        })

    pins_master = "navigation/6D801F89-7ACC-47AC-BFFA-A7041E371858.PNG"
    pins = split_columns(Image.open(src(pins_master)).convert("RGBA"))
    assert len(pins) == 3, f"expected 3 pins, found {len(pins)}"
    for name, im in zip(["hop", "lesson", "watch"], pins):
        m["pins"][name] = save(im, f"pins/{name}.webp", 360) | {"master": pins_master}

    env = {
        "cloudBig": "environment/798F3240-AA4D-4115-87F0-1194340FCEC0.PNG",
        "cloudLong": "environment/F645757E-CE70-408C-8760-CDD815721D7F.PNG",
        "cloudTufts": "environment/AABE8926-A0AF-4757-B2E6-D15A8FB67EAC.PNG",
        "star": "environment/DC618D12-04E6-420A-921E-0880CC0CBFB9.PNG",
    }
    widths = {"cloudBig": 1400, "cloudLong": 1800, "cloudTufts": 1800, "star": 400}
    for k, rel in env.items():
        m["environment"][k] = save(trim(Image.open(src(rel)).convert("RGBA")), f"env/{k}.webp", widths[k]) | {"master": rel}

    with open(os.path.join(OUT, "manifest.json"), "w") as f:
        json.dump(m, f, indent=2)
    total = sum(os.path.getsize(os.path.join(d, x)) for d, _, fs in os.walk(OUT) for x in fs)
    print(f"wrote {OUT} ({total / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
