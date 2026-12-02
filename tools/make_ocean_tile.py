"""A seamless ocean tile for the water beyond the world map's left and right edges, matched to the
painting's sea: blue with soft horizontal ripples and small light glints. Noise is filtered in the
frequency domain, so the tile wraps without seams. python3 tools/make_ocean_tile.py"""
import numpy as np
from PIL import Image

N = 320
rng = np.random.default_rng(7)
fy = np.fft.fftfreq(N)[:, None]
fx = np.fft.fftfreq(N)[None, :]

def band(sx, sy, seed):
    n = np.random.default_rng(seed).standard_normal((N, N))
    g = np.exp(-((fx / sx) ** 2 + (fy / sy) ** 2))
    f = np.real(np.fft.ifft2(np.fft.fft2(n) * g))
    return (f - f.mean()) / f.std()

ripples = band(0.018, 0.09, 1)       # long, thin horizontal ripples
swell = band(0.01, 0.02, 2)          # slow light/dark patches
glint = np.clip(band(0.06, 0.25, 3) - 2.1, 0, None)  # rare bright crests

base = np.array([22, 106, 176], float)   # the painting's open sea
light = np.array([62, 148, 214], float)
dark = np.array([14, 80, 146], float)
t = 0.5 + 0.24 * ripples + 0.1 * swell
img = dark[None, None] * (1 - t[..., None]) + light[None, None] * t[..., None]
img = 0.55 * img + 0.45 * base
img += (glint[..., None] * 60) * np.array([1, 1, 0.9])
Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save("field-trip/map/ocean-tile.webp", "WEBP", quality=88)
