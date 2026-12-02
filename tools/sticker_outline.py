"""Give the lesson stickers an even white die-cut border (the old ones had a patchy, broken outline).
The border is grown from the art's own shape, rounded, and the canvas is padded so nothing is clipped.

    python3 tools/sticker_outline.py <src.webp> <out.webp> [border-px]
"""
import sys

from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGBA")
b = int(sys.argv[3]) if len(sys.argv) > 3 else max(6, round(min(im.size) * 0.045))
pad = b + 4
W, H = im.width + 2 * pad, im.height + 2 * pad
art = Image.new("RGBA", (W, H), (0, 0, 0, 0))
art.paste(im, (pad, pad))
a = art.getchannel("A").point(lambda v: 255 if v > 40 else 0)
# grow by b px with a round brush, then smooth the edge
grown = a.filter(ImageFilter.GaussianBlur(b * 0.55)).point(lambda v: 255 if v > 8 else 0)
edge = grown.filter(ImageFilter.GaussianBlur(1.1))
sticker = Image.new("RGBA", (W, H), (255, 255, 255, 0))
sticker.putalpha(edge)
sticker.alpha_composite(art)
sticker.save(out, "WEBP", quality=92, method=6, alpha_quality=100)
print(f"{out}: {im.size} -> {sticker.size}, border {b}px")
