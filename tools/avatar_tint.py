"""Shared by prepare_avatar_boards.py and prepare_avatar_pose.py: re-tinting felt to a skin tone, and cleaning the
pale board-white rim off a cut-out's edge."""
import cv2
import numpy as np


def masked_blur(x, mask, sigma):
    m = mask.astype(np.float32)
    num = cv2.GaussianBlur(x * m, (0, 0), sigma)
    den = cv2.GaussianBlur(m, (0, 0), sigma)
    return num / np.maximum(den, 1e-3)


def tint_skin(bgr, mask, tone_rgb):
    """Re-colour felt to a tone, keeping its texture. The board's lighting (a bright nose, a lit cheek) is kept in
    full on light tones and flattened on dark ones, where it would read as pale patches."""
    lab = cv2.cvtColor(np.clip(bgr, 0, 255).astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
    L0, a0, b0 = [lab[..., i][mask].mean() for i in range(3)]
    t = cv2.cvtColor(np.uint8([[tone_rgb[::-1]]]), cv2.COLOR_BGR2LAB).astype(np.float32)[0, 0]
    dark = float(np.clip((150 - t[0]) / 70, 0, 1))  # 0 for light tones .. 1 for the deepest
    k = 0.55 + 0.45 * (t[0] / L0)
    out = lab.copy()
    low = masked_blur(lab[..., 0], mask, 9)  # broad lighting
    fine = lab[..., 0] - low  # felt texture
    shade = low - L0
    shade = np.where(shade > 0, shade * (1 - 0.65 * dark), shade * (1 - 0.3 * dark))  # tame highlights most
    out[..., 0] = t[0] + (fine * (1 - 0.25 * dark) + shade) * k
    ck = 0.85 - 0.45 * dark  # the board's orange in highlights would show on dark felt
    out[..., 1] = t[1] + (lab[..., 1] - a0) * ck
    out[..., 2] = t[2] + (lab[..., 2] - b0) * ck
    # shadow carries less colour than the mean; on a pale tone that offset would cross neutral into blue-green
    for i in (1, 2):
        out[..., i] = np.maximum(out[..., i], 128 + 0.45 * (t[i] - 128))
    res = bgr.astype(np.float32).copy()
    res[mask] = cv2.cvtColor(np.clip(out, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)[mask]
    return res


def bleed(bgr, mask, px=3):
    """Give the outer `px` pixels of a cut-out the colour of the nearest pixel inside it: edge pixels are part
    board-white, which shows as a pale rim on a dark tone or a coloured background."""
    core = cv2.erode(mask.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=px).astype(bool)
    if core.sum() < 20:
        return bgr
    _, lab = cv2.distanceTransformWithLabels((~core).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(core)
    src = np.zeros((lab.max() + 1, 3), np.float32)
    src[lab[ys, xs]] = bgr[ys, xs]
    out = bgr.astype(np.float32).copy()
    rim = mask & ~core
    out[rim] = src[lab[rim]]
    return out
