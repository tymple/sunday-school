"""Tidy the waving-puppet pose art after tools/prepare_avatar_pose.py (Dec 2026).

  · the old renders' neck left two square felt blocks at the ends of the collar (they show beside the felt neck, in
    one tan whatever the child's skin tone): felt-coloured pixels in the band round the collar are cleared;
  · stray specks above the shoulders (a dark one over the controller, an orange one by the waving hand) go: any
    small piece of the clothes layer that is not joined to the figure.

Rewrites field-trip/avatar/pose-<outfit>.webp in place; run it again after prepare_avatar_pose.py.
    python3 tools/clean_avatar_pose.py [--dry out.png]
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FT = os.path.join(ROOT, "field-trip")
man = json.load(open(os.path.join(FT, "avatar", "avatar.json")))
pose = man["pose"]

# the collar band on the pose canvas (the head and neck sit here in every outfit: offset 160 + headDx 24)
BAND = (370, 400, 610, 465)  # x0, y0, x1, y1
SPECK_MAX = 200  # px: anything smaller, cut off from the figure and above the shoulders, is a speck
SPECK_ABOVE = 400


def felt(rgb, s_min):
    hsv = np.array(Image.fromarray(rgb).convert("HSV")).astype(int)
    h, s = hsv[..., 0] * 360 // 255, hsv[..., 1]
    return (h >= 8) & (h <= 45) & (s >= s_min)


def clean(path):
    im = np.array(Image.open(path).convert("RGBA"))
    a = im[..., 3].copy()
    x0, y0, x1, y1 = BAND
    band = np.zeros(a.shape, bool)
    band[y0:y1, x0:x1] = True
    # strong felt colour (not the beige vest, not a stray pixel of a print): clumps of 40 px or more are the blocks
    f = felt(im[..., :3], 110) & (a > 0) & band
    lab, n = ndimage.label(f)
    blocks = np.zeros_like(f)
    for i in range(1, n + 1):
        if (lab == i).sum() >= 40:
            blocks |= lab == i
    # their soft rim goes with them, where it is felt-coloured too
    rim = ndimage.binary_dilation(blocks, iterations=3) & felt(im[..., :3], 45) & band
    a[blocks | rim] = 0
    lab, n = ndimage.label(a > 40)
    if n > 1:
        sizes = ndimage.sum(a > 40, lab, range(1, n + 1))
        for i, s in enumerate(sizes):
            if s < SPECK_MAX:
                ys = np.nonzero(lab == i + 1)[0]
                if ys.mean() < SPECK_ABOVE:
                    grow = ndimage.binary_dilation(lab == i + 1, iterations=2)
                    a[grow & (a < 255)] = 0
                    a[lab == i + 1] = 0
    changed = int((a != im[..., 3]).sum())
    im[..., 3] = a
    return Image.fromarray(im, "RGBA"), changed


if __name__ == "__main__":
    dry = sys.argv[2] if len(sys.argv) > 2 and sys.argv[1] == "--dry" else None
    for oid, P in pose["outfits"].items():
        p = os.path.join(FT, P["src"])
        out, changed = clean(p)
        print(f"{oid}: {changed} px cleared")
        if dry:
            out.save(os.path.join(dry, os.path.basename(p).replace(".webp", ".png")))
        elif changed:
            out.save(p, "WEBP", quality=88, method=6, alpha_quality=92)
