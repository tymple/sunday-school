"""Make the ground under the two map buses transparent (the side view had a white ground patch, the
map-cut rear view a navy water shadow). Run once: python3 tools/clean_bus.py"""
import colorsys
from PIL import Image, ImageFilter

def clean(path, kill):
    im = Image.open(path).convert("RGBA")
    W, H = im.size
    px = im.load()
    for y in range(H):
        for x in range(W):
            r, g, b, a = px[x, y]
            if a and kill(x, y, r, g, b, W, H):
                px[x, y] = (r, g, b, 0)
    # soften the new edge a touch
    a = im.getchannel("A").filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    im.putalpha(Image.eval(a, lambda v: 0 if v < 24 else v))
    im.save(path, "WEBP", quality=92, method=6)

def side_left(x, y, r, g, b, W, H):
    if y < H * 0.84:
        return False
    for cx, cy in ((W * 0.214, H * 0.85), (W * 0.783, H * 0.85)):  # silver hubcaps stay
        if (x - cx) ** 2 + (y - cy) ** 2 < (W * 0.062) ** 2:
            return False
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    return v > 0.62 and s < 0.22

def rear34(x, y, r, g, b, W, H):
    if y < H * 0.66:
        return False
    if W * 0.66 < x < W * 0.76 and y < H * 0.78:  # door glass
        return False
    if b - r > 22 and b > 60:  # navy water shadow
        return True
    for cx, cy, rr in ((W * 0.365, H * 0.87, W * 0.075), (W * 0.865, H * 0.74, W * 0.07)):  # the two near wheels stay
        if (x - cx) ** 2 + (y - cy) ** 2 < rr ** 2:
            return False
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    return y > H * 0.76 and x > W * 0.22 and v < 0.42 and b >= r - 4  # dark ground shadow between the wheels

clean("field-trip/bus/side-left.webp", side_left)
clean("field-trip/bus/map-rear34-right.webp", rear34)
