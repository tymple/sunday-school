"""Build the Field Trip's served images from the handoff reference images.

The references (Sunday_School_Field_Trip_Claude_Handoff.zip › references/) are flattened concept renders,
so everything here is a TEMPORARY DERIVATIVE: patched plates and cut-out sprites to build and test with
until clean production art exists. Masters are only read, never written.

    python3 tools/prepare_field_trip.py /path/to/Field_Trip_Handoff/references "/path/to/Dropbox/Sunday School/Game redesign"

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
NEW = sys.argv[2] if len(sys.argv) > 2 else None  # Dropbox › Sunday School › Game redesign (replacements, 1 Dec)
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


# ------------------------------------------------------------------ school: exterior, hallway, lockers (closed/open, hinged door)
def new(name):
    return os.path.join(NEW, name)


def school():
    if not NEW:
        print("school: skipped (pass the Dropbox 'Game redesign' folder as the second argument)")
        return
    ext = cv2.imread(new("outside of school.PNG"))
    save_webp(ext, "school/exterior.webp", quality=86, id="school.exterior", role="Sunday School building, across the road from the church",
              source="Dropbox Game redesign/outside of school.PNG (= 14_school_exterior.png)")
    hall = cv2.imread(new("school hallway.PNG"))
    save_webp(hall, "school/hallway.webp", quality=86, id="school.hallway", role="hallway; inscription reads TO GOD BE THE GLORY",
              source="Dropbox Game redesign/school hallway.PNG (corrected inscription)")

    closed = cv2.imread(new("front of lockers.PNG"))
    opened = cv2.imread(new("inside of locker.png"))
    H, W = opened.shape[:2]
    # line the closed shot up with the open one (they differ by ~1% scale and a few px)
    orb = cv2.ORB_create(6000)
    ka, da = orb.detectAndCompute(cv2.cvtColor(closed, cv2.COLOR_BGR2GRAY), None)
    kb, db = orb.detectAndCompute(cv2.cvtColor(opened, cv2.COLOR_BGR2GRAY), None)
    m = sorted(cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(da, db), key=lambda x: x.distance)[:800]
    M, _ = cv2.estimateAffinePartial2D(np.float32([ka[x.queryIdx].pt for x in m]), np.float32([kb[x.trainIdx].pt for x in m]), ransacReprojThreshold=3)
    closed = cv2.warpAffine(closed, M, (W, H), borderMode=cv2.BORDER_REPLICATE)
    save_webp(closed, "school/lockers-closed.webp", quality=88, id="school.lockersClosed", role="five lockers, closed (aligned to the open shot)",
              source="Dropbox Game redesign/front of lockers.PNG")

    # merch: put the official logo on the backpack and lunchbox (the art has an approximate one)
    f = opened.astype(np.float32)
    logo = cv2.imread(os.path.join(ROOT, "brand", "logo.png"), cv2.IMREAD_UNCHANGED)
    ly = np.where(logo[..., 3] > 10)
    logo = logo[ly[0].min():ly[0].max() + 1, ly[1].min():ly[1].max() + 1]
    b, g, r = f[..., 0], f[..., 1], f[..., 2]
    fabric = (g > r + 40) & (g > b + 20)
    for (x0, y0, x1, y1) in [(741, 676, 801, 716), (786, 740, 843, 781)]:
        hole = np.zeros((H, W), np.uint8)
        hole[y0:y1, x0:x1] = 255
        fill_c = nc_fill(f, hole, fabric, [4, 8, 16])
        grain = np.random.default_rng(7).normal(0, 3.0, (y1 - y0, x1 - x0, 1)).astype(np.float32)
        f[y0:y1, x0:x1] = fill_c[y0:y1, x0:x1] + grain  # smooth fabric colour plus a little grain
        w = x1 - x0 - 4
        h = round(w * logo.shape[0] / logo.shape[1])
        lg = cv2.resize(logo, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
        a = lg[..., 3:] / 255
        cy = (y0 + y1) // 2 - h // 2
        roi = f[cy:cy + h, x0 + 2:x0 + 2 + w]
        f[cy:cy + h, x0 + 2:x0 + 2 + w] = roi * (1 - a) + lg[..., :3] * a
    opened = np.clip(f, 0, 255).astype(np.uint8)
    save_webp(opened, "school/locker-open.webp", quality=88, id="school.lockerOpen",
              role="yellow locker open: boombox, tapes/CDs, letterman jacket, backpack, lunchbox, pencils; #10 and Tenny stickers on the door. "
                   "Backpack and lunchbox carry the official logo (brand/logo.png) pasted over the approximate one",
              source="Dropbox Game redesign/inside of locker.png")

    # the closed yellow door as its own layer (it swings open on its right-hand hinge), and the strip of the closed
    # shot that hides the painted open door until the swing finishes
    hsv = cv2.cvtColor(closed, cv2.COLOR_BGR2HSV)
    yel = ((hsv[..., 0] > 20) & (hsv[..., 0] < 32) & (hsv[..., 1] > 150) & (hsv[..., 2] > 170)).astype(np.uint8)
    yel[:200] = 0
    yel[860:] = 0
    n, lab, st, _ = cv2.connectedComponentsWithStats(yel, 8)
    k = 1 + np.argmax(st[1:, 4])
    x, y, w, h = st[k][:4]
    door = closed[y:y + h, x:x + w]
    save_webp(door, "school/locker-door.webp", quality=90, id="school.lockerDoor", role="closed yellow locker door (hinge on its right edge)",
              source="front of lockers.PNG", anchor={"x": int(x), "y": int(y), "w": int(w), "h": int(h)})
    cover = closed[190:850, x + w - 8:1025]
    save_webp(cover, "school/locker-swingcover.webp", quality=90, id="school.lockerSwingCover",
              role="closed-shot strip covering the painted open door until the hinge animation ends", source="front of lockers.PNG",
              anchor={"x": int(x + w - 8), "y": 190})
    print("door", x, y, w, h)


# ------------------------------------------------------------------ Halo: corkboard with an empty cork (stickers removed)
def corkboard():
    im = cv2.imread(ref("18_halo_stickers.png"), cv2.IMREAD_UNCHANGED)
    x0, y0, x1, y1 = 40, 585, 1082, 1332
    board = im[y0:y1, x0:x1].copy()
    H, W = board.shape[:2]
    inner = np.zeros((H, W), np.uint8)
    cv2.rectangle(inner, (100 - x0 + 60, 693 - y0), (1026 - x0 - 60, 1268 - y0), 255, -1)
    cv2.rectangle(inner, (100 - x0, 693 - y0 + 60), (1026 - x0, 1268 - y0 - 60), 255, -1)
    for cx, cy in [(160, 753), (966, 753), (160, 1208), (966, 1208)]:
        cv2.circle(inner, (cx - x0, cy - y0), 60, 255, -1)
    # keep the gold MY STICKERS plaque
    bgr = board[..., :3].astype(np.int32)
    hsv = cv2.cvtColor(board[..., :3], cv2.COLOR_BGR2HSV)
    plaque = np.zeros((H, W), np.uint8)
    plaque[0:735 - y0, 235 - x0:875 - x0] = 255
    gold = ((hsv[..., 0] > 15) & (hsv[..., 0] < 35) & (hsv[..., 1] > 120) & (hsv[..., 2] > 150)) | (bgr.sum(2) < 200)
    plaque = ((plaque > 0) & gold).astype(np.uint8)
    plaque = cv2.morphologyEx(plaque, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(plaque)
    plaque = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
    plaque = cv2.morphologyEx(plaque, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    # cork texture from the clean strip along the bottom, mirror-tiled
    strip = im[1200:1258, 300:900, :3].astype(np.float32)
    strip = strip - cv2.GaussianBlur(strip, (0, 0), 15) + strip.mean((0, 1))
    # random overlapping patches (raised-cosine weights) so the cork has no visible repeat
    rng = np.random.default_rng(3)
    P = 52
    win = np.outer(np.hanning(P), np.hanning(P)).astype(np.float32)[..., None] + 1e-3
    acc = np.zeros((H + P, W + P, 3), np.float32)
    wsum = np.zeros((H + P, W + P, 1), np.float32)
    for yy in range(0, H + 1, P // 2):
        for xx in range(0, W + 1, P // 2):
            sx = rng.integers(0, strip.shape[1] - P)
            sy = rng.integers(0, strip.shape[0] - P)
            patch = strip[sy:sy + P, sx:sx + P]
            if rng.random() < 0.5: patch = patch[:, ::-1]
            if rng.random() < 0.5: patch = patch[::-1]
            acc[yy:yy + P, xx:xx + P] += patch * win
            wsum[yy:yy + P, xx:xx + P] += win
    tile = (acc / wsum)[:H, :W]
    # averaging overlaps softens the grain; restore its contrast
    tile = (tile - tile.mean((0, 1))) * 1.35 + strip.mean((0, 1))
    # a soft inner shadow under the frame
    d = cv2.distanceTransform((inner > 0).astype(np.uint8), cv2.DIST_L2, 5)
    shade = (1 - 0.35 * np.exp(-d / 14))[..., None]
    out = board[..., :3].astype(np.float32)
    m = ((inner > 0) & (plaque == 0)).astype(np.float32)
    m = cv2.GaussianBlur(m, (0, 0), 1.0)[..., None]
    out = out * (1 - m) + tile * shade * m
    res = np.dstack([np.clip(out, 0, 255).astype(np.uint8), board[..., 3]])
    save_webp(res, "halo/corkboard.webp", quality=88, id="halo.corkboard",
              role="sticker corkboard: real wood frame, gold MY STICKERS plaque, empty cork (stickers placed live)",
              source="18_halo_stickers.png", inner={"x": 100 - x0, "y": 735 - y0, "w": 926, "h": 1268 - 735})


if __name__ == "__main__":
    world_map()
    bus_sheet()
    cloud()
    scenes()
    school()
    corkboard()
    with open(os.path.join(OUT, "assets.json"), "w") as fh:
        json.dump({"note": "Generated by tools/prepare_field_trip.py from the Field Trip handoff references. "
                           "Every file is a temporary derivative of flattened concept art until production art exists.",
                   "assets": manifest}, fh, indent=2)
