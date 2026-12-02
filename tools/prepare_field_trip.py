"""Build the Field Trip's served images from the handoff reference images.

The references (Sunday_School_Field_Trip_Claude_Handoff.zip › references/) are flattened concept renders,
so everything here is a TEMPORARY DERIVATIVE: patched plates and cut-out sprites to build and test with
until clean production art exists. Masters are only read, never written.

    python3 tools/prepare_field_trip.py /path/to/Field_Trip_Handoff/references

Writes into field-trip/ (see field-trip/assets.json for what each file is and where it came from).
Needs numpy, Pillow and opencv-python-headless.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

REF = sys.argv[1]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "field-trip")
manifest = []


def ref(name):
    return os.path.join(REF, name)


def save_webp(arr_bgr_or_bgra, rel, quality=88, **meta):
    """Save a cv2 (BGR/BGRA) image as WebP and record it in the manifest."""
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if arr_bgr_or_bgra.shape[2] == 4:
        im = Image.fromarray(cv2.cvtColor(arr_bgr_or_bgra, cv2.COLOR_BGRA2RGBA))
        im.save(path, "WEBP", quality=quality, method=6, exact=False, alpha_quality=95)
    else:
        im = Image.fromarray(cv2.cvtColor(arr_bgr_or_bgra, cv2.COLOR_BGR2RGB))
        im.save(path, "WEBP", quality=quality, method=6)
    h, w = arr_bgr_or_bgra.shape[:2]
    manifest.append({"id": meta.pop("id"), "file": rel, "w": w, "h": h, "alpha": arr_bgr_or_bgra.shape[2] == 4,
                     "kb": round(os.path.getsize(path) / 1024), "status": "temporary derivative", **meta})
    print(f"{rel:42s} {w}x{h}  {os.path.getsize(path) // 1024} KB")


def nc_fill(f, mask, valid, sigmas):
    """Smooth colour field inside `mask`, estimated only from `valid` pixels outside it (normalised convolution,
    widening the kernel where nothing valid is near)."""
    v = (valid & (mask == 0)).astype(np.float32)
    out = got = None
    for s in sigmas:
        num = cv2.GaussianBlur(f * v[..., None], (0, 0), s)
        den = cv2.GaussianBlur(v, (0, 0), s)[..., None]
        est = num / np.maximum(den, 1e-6)
        ok = (den > 0.02).astype(np.float32)
        if out is None:
            out, got = est * ok, ok
        else:
            out = out + est * ok * (1 - got)
            got = np.maximum(got, ok)
    return out


def mirror_tile(sample, H, W):
    row = np.concatenate([sample, sample[:, ::-1]], 1)
    blk = np.concatenate([row, row[::-1]], 0)
    return np.tile(blk, (H // blk.shape[0] + 2, W // blk.shape[1] + 2, 1))[:H, :W]


# ------------------------------------------------------------------ world map plate (bus + UI buttons removed)
def world_map():
    im = cv2.imread(ref("01_world_map.webp"))
    f = im.astype(np.float32)
    H, W = im.shape[:2]
    b, g, r = f[..., 0], f[..., 1], f[..., 2]
    # the bus (with its exhaust puff and shadow), traced on a 3x enlargement whose origin is (400, 380)
    z = lambda p: (int(p[0] / 3 + 400), int(p[1] / 3 + 380))
    bus = [(295, 85), (615, 80), (665, 165), (745, 330), (745, 370), (700, 415), (640, 420), (470, 430), (410, 462),
           (360, 458), (300, 420), (200, 400), (195, 270), (220, 200), (280, 145)]
    puff = [(70, 262), (140, 258), (225, 330), (225, 378), (150, 384), (70, 335)]
    shadow = [(170, 395), (340, 420), (345, 470), (180, 472)]
    mb = np.zeros((H, W), np.uint8)
    for poly in (bus, puff, shadow):
        cv2.fillPoly(mb, [np.array([z(p) for p in poly])], 255)
    mb = cv2.dilate(mb, np.ones((7, 7), np.uint8))

    # 1) cut the baked bus out first: it's a usable map-view sprite (rear three-quarter, passenger side, heading right)
    body = [(290, 80), (620, 75), (668, 160), (748, 330), (745, 368), (700, 412), (640, 415), (470, 425), (410, 455),
            (360, 452), (300, 415), (205, 395), (200, 270), (222, 198), (280, 142)]
    poly = np.zeros((H, W), np.uint8)
    cv2.fillPoly(poly, [np.array([z(p) for p in body])], 255)
    ocean = ((b > r + 45) & (b > g + 10) & (f.sum(2) > 170)).astype(np.uint8)
    sand = ((r > 150) & (g > 100) & (b > 85) & (r - b > 45) & (r - g > 20)).astype(np.uint8)
    bg = ((ocean | sand) & (poly > 0)).astype(np.uint8)
    n, lab = cv2.connectedComponents(bg, 8)
    edge = cv2.dilate(poly, np.ones((3, 3), np.uint8)) - cv2.erode(poly, np.ones((9, 9), np.uint8))
    rm = np.zeros_like(bg)
    for i in range(1, n):
        c = lab == i
        if (c & (edge > 0)).any():
            rm[c] = 1
    a = ((poly > 0) & (rm == 0)).astype(np.uint8) * 255
    a = cv2.morphologyEx(a, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats((a > 0).astype(np.uint8))
    a = np.where(lab == 1 + np.argmax(st[1:, 4]), 255, 0).astype(np.uint8)
    a = cv2.GaussianBlur(a, (0, 0), 0.7)
    x, y, w, h = cv2.boundingRect((a > 8).astype(np.uint8))
    save_webp(np.dstack([im, a])[y:y + h, x:x + w], "bus/map-rear34-right.webp", id="bus.map.rear34Right",
              role="map bus heading right (rear three-quarter, passenger side)", source="01_world_map.webp (baked bus)",
              anchor={"x": x, "y": y, "note": "position on the 1671x941 map"})

    # 2) fill the hole: smooth colour from clean ocean around it + texture from a clean ocean sample
    ocean_v = (b > r + 60) & (b > g + 20)
    ring = cv2.dilate(mb, np.ones((21, 21), np.uint8)) > 0
    near = f[ring & ocean_v & (mb == 0)].sum(-1)
    ocean_v = ocean_v & ~(ring & (f.sum(2) < np.percentile(near, 35)))  # ignore the bus's shadow on the water
    low = nc_fill(f, mb, ocean_v, [10, 20, 40, 80])
    sample = f[530:620, 10:120]  # open water west of South America
    tex = mirror_tile(sample - cv2.GaussianBlur(sample, (0, 0), 5), H, W)
    fb = cv2.GaussianBlur((mb > 0).astype(np.float32), (0, 0), 2.5)[..., None]
    out = f * (1 - fb) + (low + tex * 0.9) * fb

    # sound + settings buttons baked into the sky (top right)
    ms = np.zeros((H, W), np.uint8)
    cv2.circle(ms, (1527, 51), 47, 255, -1)
    cv2.circle(ms, (1616, 51), 47, 255, -1)
    sky = nc_fill(f, ms, (b > r + 40) & (r < 170), [12, 25, 50])
    fs = cv2.GaussianBlur((ms > 0).astype(np.float32), (0, 0), 2.5)[..., None]
    out = np.clip(out * (1 - fs) + sky * fs, 0, 255).astype(np.uint8)
    save_webp(out, "map/world-map.webp", quality=90, id="map.plate",
              role="world map environment (bus and UI buttons removed; landmarks, routes and stops still baked in)",
              source="01_world_map.webp")


# ------------------------------------------------------------------ sprites on white reference sheets
def white_cut(img, box, tol=26, soften=0.8):
    """Cut an object off a near-white sheet background by flood-filling the white from the crop's border."""
    x0, y0, x1, y1 = box
    c = img[y0:y1, x0:x1].copy()
    h, w = c.shape[:2]
    f = c.astype(np.int32)
    white = ((f.min(2) > 255 - tol * 3) & (f.max(2) - f.min(2) < tol)).astype(np.uint8)
    n, lab = cv2.connectedComponents(white, 4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    bgm = np.isin(lab, [k for k in border if k != 0]) & (white > 0)
    a = (~bgm).astype(np.uint8) * 255
    a = cv2.morphologyEx(a, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats((a > 0).astype(np.uint8))
    a = np.where(lab == 1 + np.argmax(st[1:, 4]), 255, 0).astype(np.uint8)
    a = cv2.GaussianBlur(cv2.erode(a, np.ones((2, 2), np.uint8)), (0, 0), soften)
    x, y, ww, hh = cv2.boundingRect((a > 8).astype(np.uint8))
    return np.dstack([c, a])[y:y + hh, x:x + ww]


def bus_sheet():
    im = cv2.imread(ref("03_bus.webp"))
    views = {
        "bus/side-left.webp": ((232, 322, 568, 538), "bus.side.left", "driver-side profile, heading left"),
        "bus/side-right.webp": ((585, 322, 915, 538), "bus.side.right", "passenger-side profile, heading right"),
        "bus/front.webp": ((8, 318, 228, 538), "bus.front", "front view, Big Mama at the wheel (viewer right)"),
        "bus/back.webp": ((925, 315, 1110, 538), "bus.back", "rear view"),
        "bus/front34-left.webp": ((1128, 310, 1385, 538), "bus.front34.left", "front three-quarter (left), Big Mama driving"),
        "bus/rear34-right.webp": ((1390, 315, 1665, 538), "bus.rear34.right", "rear three-quarter (right)"),
    }
    for rel, (box, sid, role) in views.items():
        save_webp(white_cut(im, box), rel, id=sid, role=role, source="03_bus.webp")


# ------------------------------------------------------------------ cotton cloud (already transparent)
def cloud():
    im = cv2.imread(ref("20_cotton_cloud.png"), cv2.IMREAD_UNCHANGED)
    a = im[..., 3]
    x, y, w, h = cv2.boundingRect((a > 4).astype(np.uint8))
    c = im[y:y + h, x:x + w]
    c = cv2.resize(c, (1000, round(1000 * h / w)), interpolation=cv2.INTER_AREA)
    save_webp(c, "ui/cotton-cloud.webp", quality=86, id="ui.cottonCloud",
              role="cotton-ball cloud behind PLAY, instructions, counters and questions; also the travel cloud bank",
              source="20_cotton_cloud.png (approved)")


# ------------------------------------------------------------------ destination plates (flattened, as supplied)
def scenes():
    chicago()


# ------------------------------------------------------------------ Chicago courtyard: Tenny and the (mirrored) bus removed
def chicago():
    from field_trip_fill import fill, finish
    im = cv2.imread(ref("04_chicago_courtyard.jpeg")); H, W = im.shape[:2]
    # Tenny traced on a 2x enlargement from (540, 360); the bus on a 2x enlargement from (0, 380)
    T=lambda p:(int(540+p[0]/2),int(360+p[1]/2))
    B=lambda p:(int(p[0]/2),int(380+p[1]/2))
    tenny=[T(p) for p in [(200,40),(450,50),(470,190),(610,200),(612,292),(470,305),(455,420),(452,548),(300,548),(288,604),(140,608),(148,540),(180,420),(170,362),(72,348),(78,298),(190,280),(195,100)]]
    bus=[B(p) for p in [(150,20),(420,55),(600,105),(648,200),(655,280),(740,405),(762,540),(725,605),(645,662),(320,662),(150,575),(55,575),(0,490),(0,30)]]
    m=np.zeros((H,W),np.uint8)
    cv2.fillPoly(m,[np.array(tenny)],255); cv2.fillPoly(m,[np.array(bus)],255)
    cv2.fillPoly(m,[np.array([T(p) for p in [(50,270),(210,260),(215,400),(50,370)]])],255)
    m=cv2.dilate(m,np.ones((9,9),np.uint8))
    fi = im.astype(int); b, g, r = fi[..., 0], fi[..., 1], fi[..., 2]
    tenny = m.copy(); tenny[:, :450] = 0
    bus = m.copy(); bus[:, 450:] = 0
    brick = (r > g + 30) & (r > b + 30) & (g < 175) & (b < g + 25)
    floor = np.zeros((H, W), np.uint8); floor[425:725, 300:1210] = 1
    for x0, y0, x1, y1 in [(300, 470, 555, 650), (455, 395, 570, 470), (1100, 515, 1280, 640), (1040, 280, 1290, 470), (1255, 430, 1340, 525)]:
        floor[y0:y1, x0:x1] = 0
    paint = ((np.abs(r - g) < 45) & (fi.min(2) > 160)) | (b > r + 15) | (g > r + 5) | (fi.max(2) < 60)
    okp = (floor > 0) & brick & ~paint & (m == 0)
    okp = cv2.erode(okp.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    low = tenny.copy(); low[:428] = 0
    up = tenny.copy(); up[428:] = 0
    cands = [(dx, dy) for dy in range(-90, 91, 6) for dx in range(-420, 421, 4) if abs(dx) > 30 or abs(dy) > 30]
    f = fill(im, low, okp, chunk=40, cands=cands)
    band = np.zeros((H, W), bool); band[360:440, 300:820] = True; band[390:475, 450:575] = False
    f = fill(im, up, band & (m == 0), chunk=40, seed=f, cands=[(dx, dy) for dy in (-4, 0, 4) for dx in range(-400, 401, 3)])
    # bus, upper: wall and flowers from the right (bench excluded); fence strip by copying the fence from above
    bu = bus.copy(); bu[505:] = 0; bu[:, :46] = 0
    okb = np.zeros((H, W), bool); okb[370:520, 300:700] = True; okb[385:480, 450:580] = False; okb[:, 255:300] = False; okb &= (m == 0)
    f = fill(im, bu, okb, chunk=40, seed=f, cands=[(dx, dy) for dy in (-6, 0, 6) for dx in range(60, 650, 3)])
    fence = bus.copy(); fence[:, 46:] = 0; fence[505:] = 0
    okf = np.zeros((H, W), bool); okf[250:400, 0:64] = True; okf &= (m == 0)
    f = fill(im, fence, okf, chunk=62, band=6, seed=f, cands=[(dx, dy) for dx in (6, 8, 10) for dy in range(-200, -40, 2)])
    # bus, lower: along the kerb from the right
    bl = bus.copy(); bl[:505] = 0
    okl = np.zeros((H, W), bool); okl[480:800, 360:900] = True; okl &= (m == 0)
    pd = cv2.dilate((paint & (np.arange(W)[None, :] > 560)).astype(np.uint8), np.ones((31, 31), np.uint8)) > 0
    okl &= ~pd
    f = fill(im, bl, okl, slope=0.0865, chunk=50, seed=f, dxs=list(range(60, 700, 3)))
    # lamp post: carry the pole straight down to the pavement
    pole = im[383:393, 268:290].astype(np.float32).mean(0)
    dark = pole.sum(1) < 330
    for y in range(393, 600):
        if m[y, 268:290].any():
            f[y, 268:290][dark] = pole[dark]
    out = finish(im, f, m)
    save_webp(out, "scenes/chicago-courtyard.webp", quality=88, id="scene.chicago",
              role="Chicago courtyard with Tenny and the bus patched out (the live Tenny and the approved bus go on top). "
                   "The patch under the parked bus is rough; it is hidden once the bus has pulled in.",
              source="04_chicago_courtyard.jpeg")


if __name__ == "__main__":
    world_map()
    bus_sheet()
    cloud()
    scenes()
    with open(os.path.join(OUT, "assets.json"), "w") as fh:
        json.dump({"note": "Generated by tools/prepare_field_trip.py from the Field Trip handoff references. "
                           "Every file is a temporary derivative of flattened concept art until production art exists.",
                   "assets": manifest}, fh, indent=2)
