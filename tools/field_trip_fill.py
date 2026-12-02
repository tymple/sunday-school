"""Patch fills for the Field Trip plates (used by tools/prepare_field_trip.py).

fill() copies masked pixels from shifted source pixels that lie wholly in an allowed region, chunk by chunk,
choosing the shift whose surroundings best match. It keeps horizontal structure (brick courses, walls, kerbs).
"""
import cv2, numpy as np
def fill(im, mask, allowed, slope=0.0, band=4, chunk=70, dxs=None, margin=6, lam=4.0, seed=None, cands=None):
    """Fill `mask` in small chunks from source pixels at (x+dx, y+dx*slope) that lie wholly inside `allowed`.
    Each chunk picks the dx whose surroundings best match (left edge, band above), staying near its neighbour's dx."""
    f = (seed if seed is not None else im).astype(np.float32).copy()
    H, W = mask.shape
    src = im.astype(np.float32)
    dxs = dxs if dxs is not None else list(range(-600, 601, 3))
    cands = cands if cands is not None else [(dx, int(round(dx * slope))) for dx in dxs]
    ys = np.where(mask.any(1))[0]
    prevrow = {}
    for y0 in range(ys.min(), ys.max() + 1, band):
        y1 = min(H, y0 + band)
        cols = np.where(mask[y0:y1].any(0))[0]
        if not len(cols): continue
        for seg in np.split(cols, np.where(np.diff(cols) > 1)[0] + 1):
            a0, b0 = seg[0], seg[-1]
            last = None
            for a in range(a0, b0 + 1, chunk):
                b = min(b0, a + chunk - 1)
                best = None
                for dx, dy in cands:
                    sa, sb, sy0, sy1 = a + dx - margin, b + dx + margin, y0 + dy - 1, y1 + dy
                    if sa < 0 or sb >= W or sy0 < 0 or sy1 > H: continue
                    if not allowed[sy0:sy1, sa:sb + 1].all(): continue
                    c, n = 0.0, 0
                    if a - margin >= 0:
                        c += np.abs(f[y0:y1, a - margin:a] - src[y0 + dy:y1 + dy, a - margin + dx:a + dx]).mean(); n += 1
                    if y0 > 0:
                        c += np.abs(f[y0 - 1, a:b + 1] - src[y0 - 1 + dy, a + dx:b + 1 + dx]).mean(); n += 1
                    if b + margin < W and not mask[y0:y1, b + 1:b + 1 + margin].any():
                        c += np.abs(f[y0:y1, b + 1:b + 1 + margin] - src[y0 + dy:y1 + dy, b + 1 + dx:b + 1 + margin + dx]).mean(); n += 1
                    c /= max(n, 1)
                    ref = last if last is not None else prevrow.get(a // chunk)
                    if ref is not None: c += lam * abs(dx - ref) / 100
                    c += abs(dy) * 0.02
                    if best is None or c < best[0]: best = (c, (dx, dy))
                if best is None: continue
                dx, dy = best[1]; last = dx; prevrow[a // chunk] = dx
                sub = mask[y0:y1, a:b + 1] > 0
                f[y0:y1, a:b + 1][sub] = src[y0 + dy:y1 + dy, a + dx:b + 1 + dx][sub]
    return f

def finish(im, f, mask):
    fm = cv2.GaussianBlur((mask > 0).astype(np.float32), (0, 0), 1.2)[..., None]
    soft = cv2.GaussianBlur(f, (0, 0), 0.7)
    inside = (mask > 0)[..., None]
    f = np.where(inside, f * 0.6 + soft * 0.4, f)
    return np.clip(im.astype(np.float32) * (1 - fm) + f * fm, 0, 255).astype(np.uint8)
