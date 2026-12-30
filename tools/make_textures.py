"""Every surface in Last Train, made from noise. Colour maps and matching normal maps, all tileable."""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "textures")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(13)
N = 512
Y, X = np.mgrid[0:N, 0:N] / N


def fog(power, seed=None, n=N):
    """Tileable cloud noise, 0 to 1. Higher power is softer."""
    r = np.random.default_rng(seed) if seed is not None else rng
    f = np.fft.fft2(r.normal(size=(n, n)))
    k = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n))
    k[0, 0] = 1
    f /= k ** power
    f[0, 0] = 0
    a = np.fft.ifft2(f).real
    lo, hi = np.percentile(a, [1, 99])
    return np.clip((a - lo) / (hi - lo), 0, 1)


def blur(a, s): return gaussian_filter(a, s, mode="wrap")
def mix(a, b, t): return np.array(a) * (1 - t[..., None]) + np.array(b) * t[..., None]


def save(name, color, height, strength, q=82):
    Image.fromarray((np.clip(color, 0, 1) * 255).astype("u1")).save(f"{OUT}/{name}.jpg", quality=q, optimize=True)
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    Image.fromarray(((n * 0.5 + 0.5) * 255).astype("u1")).save(f"{OUT}/{name}_n.jpg", quality=86, optimize=True)


# Station wall tile: 4 x 8 brick-laid glazed tiles, chipped, streaked and grubby.
rows, cols = 8, 4
row = np.floor(Y * rows).astype(int)
sx = (X * cols + (row % 2) * 0.5) % cols
col = np.floor(sx).astype(int)
ex = np.minimum(sx % 1, 1 - sx % 1) / cols
ey = np.minimum(Y * rows % 1, 1 - Y * rows % 1) / rows
edge = np.clip(np.minimum(ex, ey) * N / 5.5 - 0.45, 0, 1)
tint = rng.random((rows, cols))[row, col]
tilt = (rng.random((rows, cols)) - 0.5)[row, col]
dirt, streak = fog(1.7), fog(1.1)
streak = blur(np.repeat(streak[:1], N, 0), (0, 2)) * fog(1.5)
chip = (fog(1.4) > 0.86) & (np.minimum(ex, ey) * N < 13)
c = mix((0.60, 0.62, 0.55), (0.74, 0.74, 0.65), tint)
c = np.where((row == 5)[..., None], mix((0.08, 0.25, 0.22), (0.11, 0.33, 0.29), tint), c)
c = mix(c, (0.33, 0.31, 0.27), chip.astype(float))
c = mix((0.16, 0.15, 0.13), c, edge)
c *= (0.62 + 0.38 * np.clip(1.5 - 1.3 * dirt, 0, 1))[..., None]
c = mix(c, (0.24, 0.17, 0.10), np.clip(streak * 1.8 - 0.55, 0, 0.7))
save("tile", c, edge * 1.0 - chip * 0.5 + tilt * (sx % 1) * 0.35 + 0.04 * fog(1.5), 2.6)

# Concrete: stained, cracked, pitted.
a, b2, fine = fog(1.8), fog(1.2), fog(0.5)
crack = np.clip(1 - np.abs(blur(fog(1.55), 1.5) - 0.5) * 60, 0, 1) * (fog(1.9) > 0.5)
c = mix((0.21, 0.205, 0.195), (0.40, 0.385, 0.36), 0.6 * a + 0.4 * b2) * (0.85 + 0.3 * fine)[..., None]
c = mix(c, (0.07, 0.065, 0.06), crack * 0.8)
c = mix(c, (0.15, 0.12, 0.09), np.clip(fog(1.8) * 2 - 1.3, 0, 0.6))
save("concrete", c, 0.6 * b2 + 0.35 * fine - crack * 0.5, 2.2)

# Train wall: painted sheet metal with scuffs and scratches.
sc = np.zeros((N, N))
for _ in range(120):
    x0, y0, l, an = rng.integers(N), rng.integers(N), rng.integers(12, 90), rng.normal(0, 0.5)
    t = np.arange(l)
    sc[(y0 + t * np.sin(an)).astype(int) % N, (x0 + t * np.cos(an)).astype(int) % N] = rng.random()
sc = blur(sc, 0.7) * 2
c = mix((0.60, 0.585, 0.53), (0.70, 0.68, 0.62), fog(1.6)) * (0.95 + 0.1 * fog(0.4))[..., None]
c = mix(c, (0.30, 0.28, 0.25), np.clip(sc, 0, 0.7))
c = mix(c, (0.34, 0.27, 0.19), np.clip(fog(1.9) * 1.7 - 1.05, 0, 0.55))
save("panel", c, 0.25 * fog(1.8) - sc * 0.35 + 0.05 * fog(0.3), 1.8)

# Floor: studded rubber, trodden and gritty.
u, v = X * 14 % 1 - 0.5, Y * 14 % 1 - 0.5
stud = np.clip((0.30 - np.hypot(u, v)) * 9, 0, 1)
wear = fog(1.7)
c = mix((0.075, 0.08, 0.085), (0.155, 0.155, 0.15), 0.7 * stud * wear + 0.3 * fog(0.6))
c = mix(c, (0.20, 0.165, 0.12), np.clip(fog(1.6) * 1.8 - 1.1, 0, 0.5))
save("floor", c, stud * 0.9 + 0.12 * fog(0.5), 1.8)

# Seat cloth: worn moquette in a pattern of our own.
gx, gy = X * 8, Y * 8
d = np.abs(gx % 1 - 0.5) + np.abs(gy % 1 - 0.5)
ring = ((d * 6) % 1 > 0.55).astype(float)
check = ((np.floor(gx) + np.floor(gy)) % 2)
weave = 0.5 + 0.25 * np.sin(X * 2 * np.pi * 128) + 0.25 * np.sin(Y * 2 * np.pi * 128)
c = mix((0.27, 0.045, 0.05), (0.09, 0.10, 0.17), check)
c = mix(c, (0.52, 0.33, 0.12), ring * 0.55 * (d < 0.33))
c *= (0.72 + 0.4 * weave)[..., None] * (0.7 + 0.45 * fog(1.6))[..., None]
save("cloth", c, weave * 0.35 + 0.25 * fog(1.2), 1.4)

# Tunnel wall: poured concrete, soot, a seam and a cable run.
seam = np.clip(1 - np.abs(X - 0.5) * N / 3, 0, 1)
soot = np.clip(fog(1.8) * 0.8 + 0.4 * np.abs(Y - 0.5), 0, 1)
c = mix((0.24, 0.225, 0.20), (0.07, 0.066, 0.062), soot) * (0.8 + 0.4 * fog(0.7))[..., None]
c = mix(c, (0.03, 0.03, 0.03), seam)
cable = np.zeros((N, N))
for y0, r in ((0.36, 7), (0.40, 5), (0.44, 9)):
    sag = y0 + 0.012 * np.cos(2 * np.pi * X)
    cable = np.maximum(cable, np.clip(1 - (np.abs(Y - sag) * N / r) ** 2, 0, 1))
c = mix(c, (0.055, 0.05, 0.048), np.clip(cable * 3, 0, 1))
save("tunnel", c, cable * 2.2 + 0.4 * fog(1.3) - seam, 2.0)
for f in sorted(os.listdir(OUT)): print(f, os.path.getsize(f"{OUT}/{f}") // 1024, "KB")
