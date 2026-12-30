"""Every character in Last Train, modelled from scratch. Run: python3 tools/make_models.py [name ...]"""
import os, sys
import numpy as np
from sculpt import Cap, Ell, Group, build, mirror, noise, V

OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "models")
os.makedirs(OUT, exist_ok=True)
only = sys.argv[1:]


def make(name, *args, **kw):
    if not only or name in only:
        build(os.path.join(OUT, name + ".glb"), *args, **kw)


def both(name, parent, at):
    """A left bone and its right twin."""
    up = parent[:-1] + "R" if parent.endswith("L") else parent
    return {name + "L": (parent, at), name + "R": (up, (-at[0], at[1], at[2]))}


# People ---------------------------------------------------------------------------------------
# Chunky and simple on purpose: a toy-like look of our own, nothing realistic.

HUMAN = {
    "hips": (None, (0, 0.86, 0)), "belly": ("hips", (0, 1.0, 0.02)), "chest": ("hips", (0, 1.1, 0)),
    "neck": ("chest", (0, 1.36, 0)), "head": ("neck", (0, 1.42, 0.01)),
    **both("arm", "chest", (0.2, 1.29, 0)), **both("fore", "armL", (0.3, 1.04, 0)),
    **both("hand", "foreL", (0.37, 0.8, 0.04)), **both("leg", "hips", (0.1, 0.84, 0)),
    **both("shin", "legL", (0.115, 0.47, 0.01)), **both("foot", "shinL", (0.12, 0.1, 0)),
}
REGIONS = ["skin", "top", "bottom", "shoes", "accent", "mouth"]


def human_skin(bare_legs=False, bare_arms=False):
    b = [
        Cap("neck", (0, 1.3, 0), (0, 1.44, 0.01), 0.062, 0.058, k=0.04),
        Ell("head", (0, 1.585, 0.01), (0.148, 0.165, 0.152), k=0.05),
        Ell("head", (0, 1.5, 0.045), (0.112, 0.095, 0.112), k=0.07),
        Ell("head", (0, 1.555, 0.168), (0.021, 0.03, 0.03), k=0.025),
    ] + mirror([
        Ell("head", (0.148, 1.555, 0.0), (0.02, 0.04, 0.028), k=0.015),
        Ell("head", (0.058, 1.62, 0.135), (0.045, 0.014, 0.024), k=0.03),
        Ell("head", (0.055, 1.583, 0.158), (0.034, 0.027, 0.02), k=0.02, sub=True),
        Ell("handL", (0.383, 0.755, 0.05), (0.036, 0.062, 0.046), k=0.02, rot=(0, 0, 14)),
        Cap("handL", (0.36, 0.775, 0.075), (0.358, 0.735, 0.105), 0.016, 0.014, k=0.015),
        Cap("handL", (0.392, 0.72, 0.05), (0.4, 0.672, 0.055), 0.03, 0.022, k=0.02),
    ])
    if bare_arms:
        b += mirror([Cap("armL", (0.2, 1.28, 0), (0.3, 1.04, 0), 0.055, 0.045), Cap("foreL", (0.3, 1.04, 0), (0.37, 0.81, 0.04), 0.045, 0.033)])
    else:
        b += mirror([Cap("foreL", (0.35, 0.87, 0.03), (0.372, 0.79, 0.045), 0.033, 0.03)])
    if bare_legs:
        b += mirror([Cap("legL", (0.1, 0.8, 0), (0.115, 0.47, 0.01), 0.075, 0.055), Cap("shinL", (0.115, 0.47, 0.005), (0.12, 0.1, -0.005), 0.056, 0.036)])
    return Group("skin", None, b, gloss=0.35, res=0.0095, tris=5200)


MOUTH = Group("mouth", None, [Ell("head", (0, 1.482, 0.153), (0.034, 0.006, 0.02), k=0.01)], gloss=0.1, res=0.004, tris=300, cull=False)
SHOES = mirror([Cap("footL", (0.12, 0.05, -0.04), (0.13, 0.045, 0.13), 0.052, 0.046, k=0.02), Cap("footL", (0.12, 0.13, -0.01), (0.12, 0.06, -0.02), 0.05, 0.055, k=0.03)])
SOLES = [Group("shoes", None, SHOES, gloss=0.5, tris=1400)]


def trousers(r=0.0):
    return Group("bottom", None, [Ell("hips", (0, 0.87, 0), (0.165 + r, 0.11, 0.115 + r), k=0.05)] + mirror([
        Cap("legL", (0.095, 0.82, 0), (0.115, 0.47, 0.012), 0.09 + r, 0.072 + r, k=0.045),
        Cap("shinL", (0.115, 0.47, 0.008), (0.12, 0.115, -0.004), 0.072 + r, 0.066 + r, k=0.03),
        Ell("shinL", (0.12, 0.14, 0.02), (0.074, 0.025, 0.074), k=0.03)]), gloss=0.1, tris=2600, bump=(0.004, 14))


def sleeves(r=0.0, end=(0.36, 0.84, 0.035)):
    return mirror([
        Ell("armL", (0.175, 1.28, 0), (0.085 + r, 0.07 + r, 0.08 + r), k=0.06),
        Cap("armL", (0.2, 1.27, 0), (0.3, 1.04, 0), 0.07 + r, 0.058 + r, k=0.04),
        Cap("foreL", (0.3, 1.04, 0), end, 0.058 + r, 0.05 + r, k=0.03)])


def torso(r=0.0, belly=0.0):
    return [
        Ell("chest", (0, 1.2, -0.005), (0.185 + r, 0.165, 0.118 + r), k=0.06),
        Ell("belly", (0, 1.02, 0.01 + belly * 0.5), (0.16 + r + belly * 0.7, 0.15, 0.115 + r + belly), k=0.08)]


make("jacket", HUMAN, [
    human_skin(), MOUTH, *SOLES, trousers(),
    Group("top", None, torso(0.012) + sleeves(0.006) + [Ell("hips", (0, 0.9, 0), (0.18, 0.055, 0.135), k=0.05),
          Cap("chest", (0.045, 1.30, 0.075), (0.02, 1.08, 0.135), 0.016, 0.02, k=0.015), Cap("chest", (-0.045, 1.30, 0.075), (-0.02, 1.08, 0.135), 0.016, 0.02, k=0.015),
          Cap("neck", (0.05, 1.35, -0.03), (0.075, 1.32, 0.04), 0.022, k=0.02), Cap("neck", (-0.05, 1.35, -0.03), (-0.075, 1.32, 0.04), 0.022, k=0.02)],
          gloss=0.15, tris=4200, bump=(0.005, 11)),
    Group("accent", None, [Ell("chest", (0, 1.25, 0.092), (0.05, 0.1, 0.034), k=0.02), Cap("chest", (0, 1.31, 0.095), (0, 1.12, 0.137), 0.014, 0.022, k=0.01)], gloss=0.3, res=0.008, tris=700),
], regions=REGIONS)

make("hoodie", HUMAN, [
    human_skin(), MOUTH, *SOLES, trousers(0.008),
    Group("top", None, torso(0.026, 0.02) + sleeves(0.016) + [Ell("hips", (0, 0.9, 0), (0.175, 0.04, 0.135), k=0.03),
          Ell("neck", (0, 1.36, -0.085), (0.115, 0.075, 0.075), k=0.05), Cap("neck", (0.075, 1.36, -0.04), (0.04, 1.31, 0.09), 0.036, 0.026, k=0.03),
          Cap("neck", (-0.075, 1.36, -0.04), (-0.04, 1.31, 0.09), 0.036, 0.026, k=0.03),
          Ell("belly", (0, 0.985, 0.135), (0.105, 0.065, 0.03), k=0.015)], gloss=0.05, tris=4200, bump=(0.006, 9)),
    Group("accent", None, [Cap("chest", (0.03, 1.29, 0.125), (0.034, 1.16, 0.153), 0.007, k=0.005), Cap("chest", (-0.03, 1.29, 0.125), (-0.036, 1.18, 0.153), 0.007, k=0.005)], gloss=0.2, res=0.006, tris=400),
], regions=REGIONS)

make("dress", HUMAN, [
    human_skin(True, True), MOUTH, *SOLES,
    Group("top", None, [
        Ell("chest", (0, 1.2, 0), (0.165, 0.15, 0.115), k=0.05), Ell("belly", (0, 1.04, 0.005), (0.135, 0.12, 0.105), k=0.06),
        *mirror([Ell("armL", (0.185, 1.275, 0), (0.078, 0.068, 0.075), k=0.04)])], gloss=0.15, tris=2200, bump=(0.003, 12)),
    Group("bottom", None, [
        Ell("hips", (0, 0.9, 0), (0.17, 0.1, 0.13), k=0.06), Cap("hips", (0, 0.9, 0), (0, 0.6, 0.0), 0.16, 0.235, k=0.08, flat=0.85),
        *mirror([Cap("legL", (0.09, 0.8, 0.0), (0.13, 0.52, 0.02), 0.11, 0.15, k=0.07)]),
        Ell("hips", (0, 0.32, 0), (0.42, 0.17, 0.42), k=0.02, sub=True)], gloss=0.12, tris=2600, bump=(0.008, 10)),
    Group("accent", None, [Cap("belly", (0.1, 0.985, 0.04), (-0.1, 0.985, 0.04), 0.09, k=0.02), Cap("belly", (0.07, 0.985, -0.02), (-0.07, 0.985, -0.02), 0.098, k=0.02)], gloss=0.3, res=0.009, tris=700),
], regions=REGIONS)

make("coat", HUMAN, [
    human_skin(), MOUTH, *SOLES, trousers(),
    Group("top", None, torso(0.045, 0.01) + sleeves(0.028) + [
        Cap("hips", (0, 0.95, 0), (0, 0.5, 0), 0.19, 0.25, k=0.08, flat=0.8), *mirror([Cap("legL", (0.1, 0.8, 0), (0.13, 0.46, 0.02), 0.13, 0.15, k=0.07),
        Cap("chest", (0.08, 1.33, 0.07), (0.05, 1.12, 0.165), 0.03, 0.026, k=0.02)]),
        Ell("hips", (0, 0.2, 0), (0.45, 0.17, 0.45), k=0.02, sub=True)], gloss=0.03, tris=5200, bump=(0.009, 8)),
    Group("accent", None, [Cap("neck", (0.07, 1.375, -0.045), (0.06, 1.36, 0.07), 0.05, k=0.03), Cap("neck", (-0.07, 1.375, -0.045), (-0.06, 1.36, 0.07), 0.05, k=0.03),
          Cap("neck", (0.06, 1.365, 0.08), (-0.06, 1.36, 0.08), 0.047, k=0.03), Cap("chest", (0.05, 1.34, 0.11), (0.075, 1.05, 0.2), 0.042, 0.05, k=0.03, flat=0.6)], gloss=0.02, tris=1600, bump=(0.006, 30)),
], regions=REGIONS)

# Hair, hats and the mascot head, placed on the same head bone.
HEAD = {"head": (None, (0, 1.42, 0.01))}
H = ["hair", "band"]


def topper(name, *groups):
    make("head_" + name, HEAD, list(groups), regions=H)


def hair(*b, tris=1700, bump=(0.007, 24)):
    return Group("hair", None, list(b), gloss=0.35, res=0.0095, tris=tris, bump=bump)


CROWN = Ell("head", (0, 1.61, -0.012), (0.162, 0.162, 0.162), k=0.03)
FACE = Ell("head", (0, 1.52, 0.17), (0.125, 0.135, 0.13), k=0.03, sub=True)
topper("short", hair(CROWN, Ell("head", (0.03, 1.735, 0.075), (0.11, 0.045, 0.08), k=0.04), FACE, Ell("head", (0, 1.40, 0.0), (0.2, 0.12, 0.2), k=0.02, sub=True)))
topper("bob", hair(CROWN, *mirror([Cap("head", (0.135, 1.6, -0.01), (0.15, 1.44, 0.01), 0.055, 0.05, k=0.04)]), Ell("head", (0, 1.5, -0.09), (0.15, 0.13, 0.09), k=0.05), Ell("head", (0, 1.69, 0.12), (0.11, 0.035, 0.045), k=0.03), Ell("head", (0, 1.515, 0.175), (0.112, 0.13, 0.12), k=0.02, sub=True)))
topper("long", hair(CROWN, *mirror([Cap("head", (0.13, 1.6, -0.02), (0.135, 1.27, 0.0), 0.055, 0.04, k=0.05)]), Cap("head", (0.05, 1.55, -0.1), (0.06, 1.18, -0.135), 0.085, 0.05, k=0.06), Cap("head", (-0.05, 1.55, -0.1), (-0.06, 1.18, -0.135), 0.085, 0.05, k=0.06), Ell("head", (0, 1.515, 0.175), (0.11, 0.15, 0.12), k=0.02, sub=True), tris=2200))
topper("bun", hair(CROWN, Ell("head", (0, 1.79, -0.07), (0.075, 0.068, 0.075), k=0.02), FACE, Ell("head", (0, 1.38, 0), (0.2, 0.12, 0.2), k=0.02, sub=True)), Group("band", None, [Ell("head", (0, 1.745, -0.055), (0.056, 0.016, 0.056), k=0.01)], gloss=0.4, res=0.007, tris=300))
topper("curly", hair(*[Ell("head", (0.13 * np.cos(a) * np.sin(b), 1.62 + 0.135 * np.cos(b), -0.03 + 0.13 * np.sin(a) * np.sin(b)), (0.062,) * 3, k=0.02) for b in (0.3, 0.85, 1.45) for a in np.arange(0, 6.2, 0.9)], CROWN, FACE, tris=2400))
topper("beanie", Group("hair", None, [Ell("head", (0, 1.65, -0.01), (0.17, 0.155, 0.17), k=0.03), Ell("head", (0, 1.49, 0.02), (0.3, 0.125, 0.3), k=0.01, sub=True)], gloss=0.02, res=0.0095, tris=1300, bump=(0.005, 34)),
       Group("band", None, [Ell("head", (0, 1.645, -0.005), (0.181, 0.034, 0.181), k=0.01), Ell("head", (0, 1.82, -0.01), (0.036,) * 3, k=0.01)], gloss=0.02, res=0.0095, tris=900, bump=(0.005, 40)))
topper("cap", Group("hair", None, [Ell("head", (0, 1.65, -0.01), (0.166, 0.13, 0.17), k=0.02), Ell("head", (0, 1.652, 0.18), (0.11, 0.014, 0.1), k=0.02, rot=(10, 0, 0)), Ell("head", (0, 1.49, 0), (0.3, 0.13, 0.3), k=0.01, sub=True)], gloss=0.12, res=0.0095, tris=1500),
       Group("band", None, [Ell("head", (0, 1.70, 0.135), (0.042, 0.032, 0.03), k=0.01)], gloss=0.4, res=0.007, tris=250))
topper("brim", Group("hair", None, [Ell("head", (0, 1.7, -0.005), (0.15, 0.13, 0.16), k=0.02), Ell("head", (0, 1.815, -0.005), (0.045, 0.03, 0.12), k=0.04, sub=True), Ell("head", (0, 1.665, 0.0), (0.245, 0.016, 0.265), k=0.025), Ell("head", (0, 1.52, 0), (0.18, 0.13, 0.18), k=0.01, sub=True)], gloss=0.08, res=0.0095, tris=1900),
       Group("band", None, [Ell("head", (0, 1.692, -0.005), (0.158, 0.022, 0.168), k=0.01)], gloss=0.3, res=0.0095, tris=500))
topper("mascot", Group("hair", None, [Ell("head", (0, 1.62, 0.02), (0.255, 0.25, 0.235), k=0.05), Ell("head", (0, 1.54, 0.2), (0.12, 0.085, 0.09), k=0.05),
        *mirror([Cap("head", (0.1, 1.82, -0.02), (0.16, 2.14, -0.05), 0.06, 0.062, k=0.04, flat=0.55)])], gloss=0.02, res=0.012, tris=3600, bump=(0.007, 36)),
       Group("band", None, [Ell("head", (0, 1.575, 0.285), (0.035, 0.026, 0.02), k=0.01), *mirror([Ell("head", (0.095, 1.67, 0.222), (0.036, 0.05, 0.022), k=0.01)])], gloss=0.9, res=0.008, tris=900, cull=False))

# Creatures ------------------------------------------------------------------------------------

BONE = (0.62, 0.56, 0.43)
TOOTH = (0.72, 0.66, 0.5)
DARK = (0.012, 0.008, 0.008)


def mottle(a, b, freq=7.0, bias=0.0):
    a, b = V(*a), V(*b)
    def f(v, n):
        t = np.clip(0.5 + bias + 0.9 * noise(v * freq) + 0.4 * noise(v * freq * 3.1), 0, 1)[:, None]
        return a * (1 - t) + b * t
    return f


def claws(bone, palm, down, spread, length, r, side):
    """Four long fingers from a palm, in the group's own material."""
    out = []
    palm, down, spread = V(*palm), V(*down) / np.linalg.norm(down), V(*spread) / np.linalg.norm(spread)
    fwd = np.cross(down, spread)
    for i, s in enumerate((-1.2, -0.4, 0.4, 1.2)):
        a = palm + spread * s * r * 1.7
        m = a + down * length * 0.5 + spread * s * length * 0.1 + fwd * side * length * 0.14
        e = m + down * length * (0.52 - 0.05 * abs(s)) - fwd * side * length * 0.05
        out += [Cap(bone, a, m, r, r * 0.75, k=0.012), Cap(bone, m, e, r * 0.75, r * 0.18, k=0.008)]
    return out


def grin(bone, c, w, h, d, n, r, curve=0.0, teeth=None, open_=0.0):
    """Two rows of uneven teeth along a curved mouth."""
    rng = np.random.default_rng(int(w * 1e5) + n)
    out = []
    for i in range(n):
        t = (i + 0.5) / n * 2 - 1
        x = c[0] + w * np.sin(t * 1.25) / np.sin(1.25)
        z = c[2] - d * (1 - np.cos(t * 1.25))
        y = c[1] + curve * t * t
        gap = open_ * (1 - t * t)
        s = 0.75 + 0.5 * rng.random()
        out += [Cap(bone, (x, y + gap + h * 0.9, z), (x + rng.normal(0, r * 0.3), y + gap - h * 0.1 * s, z + r * 0.4), r, r * 0.35, k=0.002),
                Cap(bone, (x + r, y - gap - h * 0.9, z), (x + r + rng.normal(0, r * 0.3), y - gap + h * 0.1 * s, z + r * 0.4), r * 0.9, r * 0.35, k=0.002)]
    return out


# Lurker: a tar-black thing squatting on its haunches, arms too long, face mostly teeth.
B = {"hips": (None, (0, 0.38, -0.12)), "chest": ("hips", (0, 0.62, -0.02)), "head": ("chest", (0, 0.9, 0.14)),
     **both("arm", "chest", (0.2, 0.8, 0.02)), **both("fore", "armL", (0.5, 0.62, 0.12)), **both("hand", "foreL", (0.4, 0.1, 0.38)),
     **both("leg", "hips", (0.13, 0.36, -0.1)), **both("shin", "legL", (0.36, 0.66, 0.16)), **both("foot", "shinL", (0.27, 0.08, -0.02))}
make("lurker", B, [
    Group("skin", mottle((0.018, 0.018, 0.022), (0.05, 0.045, 0.05)), [
        Ell("hips", (0, 0.4, -0.12), (0.15, 0.13, 0.15), k=0.07), Cap("hips", (0, 0.42, -0.14), (0, 0.68, -0.05), 0.12, 0.12, k=0.08),
        Ell("chest", (0, 0.76, 0.0), (0.2, 0.16, 0.16), k=0.08), Cap("chest", (0, 0.84, 0.03), (0, 0.94, 0.12), 0.07, 0.06, k=0.05),
        *[Ell("chest", (0, 0.5 + i * 0.065, -0.235 + i * 0.022), (0.022, 0.026, 0.035), k=0.03) for i in range(6)],
        Ell("head", (0, 1.05, 0.16), (0.185, 0.2, 0.18), k=0.05), Ell("head", (0, 0.985, 0.27), (0.155, 0.052, 0.09), k=0.02, sub=True),
        *mirror([Ell("head", (0.075, 1.11, 0.32), (0.038, 0.034, 0.05), k=0.02, sub=True),
            Cap("armL", (0.19, 0.8, 0.02), (0.5, 0.62, 0.12), 0.058, 0.04), Cap("foreL", (0.5, 0.62, 0.12), (0.41, 0.14, 0.37), 0.042, 0.027),
            Ell("handL", (0.4, 0.09, 0.39), (0.042, 0.028, 0.05), k=0.02), *claws("handL", (0.4, 0.075, 0.42), (0.0, -0.12, 1), (1, 0, 0), 0.24, 0.014, 1),
            Cap("legL", (0.13, 0.36, -0.1), (0.36, 0.67, 0.16), 0.078, 0.05), Cap("shinL", (0.36, 0.67, 0.16), (0.27, 0.1, -0.03), 0.05, 0.03),
            Cap("footL", (0.27, 0.06, -0.05), (0.3, 0.03, 0.16), 0.036, 0.024)])], gloss=0.85, res=0.012, tris=8200, bump=(0.006, 22)),
    Group("maw", (0.16, 0.01, 0.012), [Ell("head", (0, 0.985, 0.2), (0.14, 0.045, 0.08), k=0.01)], gloss=0.9, tris=500),
    Group("teeth", TOOTH, grin("head", (0, 0.985, 0.327), 0.135, 0.034, 0.1, 15, 0.0105, 0.03, open_=0.012), gloss=0.7, res=0.0055, tris=3200, cull=False),
], extras={"eyes": [[0.075, 1.11, 0.3, 0.017], [-0.075, 1.11, 0.3, 0.017]], "eyeColor": [1, 1, 0.92], "height": 1.25})

# Hunch: folded in half, spine pushing through, knuckles on the floor, hair hanging.
B = {"hips": (None, (0, 0.86, -0.12)), "chest": ("hips", (0, 1.22, 0.06)), "neck": ("chest", (0, 1.24, 0.36)), "head": ("neck", (0, 1.08, 0.5)),
     **both("arm", "chest", (0.2, 1.2, 0.24)), **both("fore", "armL", (0.3, 0.7, 0.3)), **both("hand", "foreL", (0.27, 0.22, 0.42)),
     **both("leg", "hips", (0.1, 0.82, -0.12)), **both("shin", "legL", (0.15, 0.46, 0.06)), **both("foot", "shinL", (0.13, 0.09, -0.12))}
spine = [(0, 0.99 + 0.365 * np.sin(t * 1.62), -0.215 + 0.5 * t ** 1.35) for t in np.linspace(0.02, 0.95, 11)]
make("hunch", B, [
    Group("skin", mottle((0.33, 0.3, 0.27), (0.22, 0.15, 0.16)), [
        Ell("hips", (0, 0.86, -0.12), (0.13, 0.11, 0.11), k=0.06), Cap("hips", (0, 0.92, -0.12), (0, 1.16, 0.02), 0.09, 0.12, k=0.07),
        Ell("chest", (0, 1.23, 0.16), (0.19, 0.135, 0.2), k=0.07, rot=(-10, 0, 0)), *[Ell("chest" if i > 3 else "hips", p, (0.022, 0.034, 0.024), k=0.018) for i, p in enumerate(spine)],
        *[b for i in range(5) for b in mirror([Cap("chest", (0.05, 1.33 - i * 0.01, 0.02 + i * 0.066), (0.182, 1.2, 0.05 + i * 0.066), 0.013, 0.012, k=0.016)])],
        Cap("neck", (0, 1.24, 0.34), (0, 1.1, 0.49), 0.052, 0.045, k=0.05),
        Ell("head", (0, 1.03, 0.55), (0.105, 0.14, 0.115), k=0.04, rot=(35, 0, 14)), Ell("head", (0.01, 0.9, 0.63), (0.07, 0.085, 0.065), k=0.04),
        Ell("head", (0.012, 0.9, 0.69), (0.042, 0.062, 0.05), k=0.015, sub=True),
        *mirror([Ell("head", (0.045, 1.03, 0.655), (0.03, 0.03, 0.035), k=0.015, sub=True),
            Cap("armL", (0.19, 1.2, 0.24), (0.3, 0.7, 0.3), 0.055, 0.034), Cap("foreL", (0.3, 0.7, 0.3), (0.27, 0.24, 0.42), 0.038, 0.024),
            Ell("handL", (0.27, 0.2, 0.43), (0.034, 0.05, 0.028), k=0.02), *claws("handL", (0.27, 0.17, 0.44), (0, -1, 0.5), (1, 0, 0), 0.21, 0.0125, 1),
            Cap("legL", (0.1, 0.83, -0.12), (0.15, 0.46, 0.06), 0.072, 0.042), Cap("shinL", (0.15, 0.46, 0.06), (0.13, 0.1, -0.12), 0.042, 0.028),
            Cap("footL", (0.13, 0.05, -0.15), (0.15, 0.03, 0.06), 0.034, 0.026)])], gloss=0.55, res=0.012, tris=9000, bump=(0.005, 20)),
    Group("hair", (0.02, 0.016, 0.014), [Cap("head", (0.085 * np.cos(a), 1.09 + 0.05 * np.sin(a * 2), 0.52 + 0.075 * np.sin(a)), (0.12 * np.cos(a), 0.66 + 0.12 * np.sin(a * 5), 0.55 + 0.1 * np.sin(a)), 0.018, 0.005, k=0.012) for a in np.arange(2.0, 7.6, 0.3)]
          + [Ell("head", (0, 1.11, 0.5), (0.1, 0.075, 0.095), k=0.03)], gloss=0.6, res=0.009, tris=3000, cull=False),
    Group("maw", (0.05, 0.005, 0.006), [Ell("head", (0.012, 0.9, 0.655), (0.038, 0.055, 0.03), k=0.01)], gloss=0.8, tris=300),
    Group("teeth", TOOTH, grin("head", (0.012, 0.9, 0.692), 0.036, 0.02, 0.02, 7, 0.0062, 0, open_=0.03), gloss=0.6, res=0.0045, tris=1300, cull=False),
], extras={"eyes": [[0.045, 1.03, 0.65, 0.013], [-0.045, 1.03, 0.65, 0.013]], "eyeColor": [1, 0.75, 0.3], "height": 1.45})

# Spider: a human skull carried on eight jointed legs.
B = {"hips": (None, (0, 0.8, -0.12)), "head": ("hips", (0, 0.92, 0.1))}
LEGS = []
for i, (ang, reach) in enumerate(((35, 0.72), (68, 0.78), (105, 0.8), (142, 0.82))):
    a = np.radians(ang)
    dx, dz = np.sin(a), np.cos(a)
    root, knee, tip = (0.11 * dx, 0.8, -0.08 + 0.11 * dz), (reach * 0.55 * dx, 1.22 - i * 0.05, -0.08 + reach * 0.55 * dz), (reach * dx, 0.02, -0.08 + reach * dz)
    B.update(both(f"leg{i}", "hips", root)); B.update(both(f"shin{i}", f"leg{i}L", knee))
    LEGS += [Cap(f"leg{i}L", root, knee, 0.045, 0.026, k=0.03), Cap(f"shin{i}L", knee, tip, 0.03, 0.006, k=0.015), Ell(f"shin{i}L", knee, (0.036,) * 3, k=0.02),
             *[Cap(f"shin{i}L", V(*knee) + (V(*tip) - V(*knee)) * t, V(*knee) + (V(*tip) - V(*knee)) * t + V(dx * 0.055, 0.02, dz * 0.055), 0.007, 0.002, k=0.006) for t in (0.12, 0.28, 0.44, 0.6)]]
make("spider", B, [
    Group("skin", mottle((0.05, 0.03, 0.028), (0.13, 0.06, 0.045), 9), [
        Ell("hips", (0, 0.86, -0.36), (0.22, 0.2, 0.27), k=0.05), Ell("hips", (0, 0.8, -0.08), (0.13, 0.095, 0.15), k=0.06), Cap("head", (0, 0.84, 0.0), (0, 0.95, 0.1), 0.06, 0.05, k=0.04), *mirror(LEGS)],
        gloss=0.75, res=0.0125, tris=9500, bump=(0.007, 17)),
    Group("bone", mottle(BONE, (0.36, 0.27, 0.17), 11, -0.2), [
        Ell("head", (0, 1.1, 0.1), (0.15, 0.155, 0.17), k=0.04), Ell("head", (0, 0.985, 0.2), (0.09, 0.07, 0.085), k=0.04), Ell("head", (0, 1.12, 0.25), (0.115, 0.03, 0.035), k=0.03),
        Ell("head", (0, 1.012, 0.29), (0.02, 0.032, 0.05), k=0.012, sub=True),
        *mirror([Ell("head", (0.062, 1.07, 0.265), (0.043, 0.042, 0.075), k=0.014, sub=True), Cap("head", (0.115, 1.03, 0.12), (0.085, 1.01, 0.235), 0.018, 0.02, k=0.02)]),
        Cap("head", (0.085, 0.9, 0.09), (0.05, 0.835, 0.22), 0.022, k=0.02), Cap("head", (-0.085, 0.9, 0.09), (-0.05, 0.835, 0.22), 0.022, k=0.02), Cap("head", (-0.05, 0.835, 0.22), (0.05, 0.835, 0.22), 0.024, k=0.03)],
        gloss=0.45, res=0.0095, tris=4200, bump=(0.003, 28)),
    Group("socket", DARK, [*mirror([Ell("head", (0.062, 1.07, 0.2), (0.042, 0.042, 0.045), k=0.01)]), Ell("head", (0, 0.92, 0.12), (0.075, 0.06, 0.08), k=0.01)], gloss=0.1, tris=700),
    Group("teeth", TOOTH, grin("head", (0, 0.897, 0.27), 0.07, 0.03, 0.055, 9, 0.0095, 0, open_=0.012), gloss=0.6, res=0.0055, tris=2200, cull=False),
], extras={"eyes": [[0.062, 1.07, 0.222, 0.016], [-0.062, 1.07, 0.222, 0.016]], "eyeColor": [1, 0.18, 0.06], "height": 1.3})

# Wendigo: starved, stooping, a deer's skull and antlers for a head.
B = {"hips": (None, (0, 1.05, -0.06)), "chest": ("hips", (0, 1.42, -0.02)), "neck": ("chest", (0, 1.68, 0.1)), "head": ("neck", (0, 1.78, 0.24)),
     **both("arm", "chest", (0.23, 1.6, 0.04)), **both("fore", "armL", (0.37, 1.14, -0.02)), **both("hand", "foreL", (0.36, 0.68, 0.16)),
     **both("leg", "hips", (0.11, 1.02, -0.06)), **both("shin", "legL", (0.15, 0.6, 0.12)), **both("foot", "shinL", (0.13, 0.14, -0.1))}
antler = [Cap("head", (0.06, 1.87, 0.2), (0.2, 1.98, 0.1), 0.021, 0.018, k=0.015), Cap("head", (0.2, 1.98, 0.1), (0.36, 2.02, 0.12), 0.018, 0.015, k=0.012), Cap("head", (0.36, 2.02, 0.12), (0.45, 2.2, 0.2), 0.015, 0.005, k=0.01),
          Cap("head", (0.2, 1.98, 0.1), (0.22, 2.2, 0.12), 0.015, 0.005, k=0.01), Cap("head", (0.29, 2.0, 0.11), (0.33, 2.19, 0.15), 0.014, 0.004, k=0.01), Cap("head", (0.12, 1.92, 0.16), (0.14, 2.05, 0.28), 0.014, 0.005, k=0.01), Cap("head", (0.36, 2.02, 0.12), (0.48, 2.06, 0.05), 0.012, 0.004, k=0.01)]
make("wendigo", B, [
    Group("skin", mottle((0.15, 0.13, 0.12), (0.07, 0.05, 0.045), 6), [
        Ell("hips", (0, 1.05, -0.06), (0.125, 0.09, 0.09), k=0.05), Cap("hips", (0, 1.08, -0.06), (0, 1.4, -0.03), 0.062, 0.075, k=0.06),
        Ell("chest", (0, 1.5, -0.01), (0.172, 0.215, 0.122), k=0.05), *mirror([Ell("chest", (0.17, 1.61, 0.03), (0.09, 0.05, 0.06), k=0.05)]),
        *[b for i in range(6) for b in mirror([Cap("chest", (0.018, 1.6 - i * 0.045, 0.128 - i * 0.006), (0.168 - i * 0.012 - 0.002 * i * i, 1.565 - i * 0.045, 0.03), 0.0135, 0.012, k=0.016)])],
        *[Ell("chest" if i > 4 else "hips", (0, 1.08 + i * 0.058, -0.125 - 0.01 * np.sin(i)), (0.017, 0.022, 0.035), k=0.018) for i in range(10)],
        Cap("neck", (0, 1.66, 0.06), (0, 1.8, 0.22), 0.06, 0.05, k=0.05, ridge=(7, 0.012, 1)),
        *mirror([Cap("armL", (0.22, 1.6, 0.04), (0.37, 1.14, -0.02), 0.046, 0.03, ridge=(5, 0.009, 2)), Cap("foreL", (0.37, 1.14, -0.02), (0.36, 0.7, 0.15), 0.034, 0.022, ridge=(5, 0.007, 2)), Ell("foreL", (0.37, 1.14, -0.03), (0.037,) * 3, k=0.02),
            Ell("handL", (0.36, 0.66, 0.17), (0.034, 0.055, 0.026), k=0.02), *claws("handL", (0.36, 0.62, 0.18), (0, -1, 0.18), (1, 0, 0), 0.34, 0.0135, 1),
            Cap("legL", (0.11, 1.02, -0.06), (0.15, 0.6, 0.12), 0.066, 0.036, ridge=(5, 0.01, 2)), Cap("shinL", (0.15, 0.6, 0.12), (0.13, 0.16, -0.1), 0.038, 0.023), Ell("shinL", (0.15, 0.6, 0.125), (0.043,) * 3, k=0.02),
            Cap("footL", (0.13, 0.15, -0.1), (0.14, 0.04, 0.06), 0.028, 0.036, k=0.02), Cap("footL", (0.12, 0.035, 0.05), (0.1, 0.02, 0.15), 0.024, 0.012, k=0.01), Cap("footL", (0.155, 0.035, 0.05), (0.18, 0.02, 0.15), 0.024, 0.012, k=0.01)])],
        gloss=0.35, res=0.0125, tris=10500, bump=(0.006, 19)),
    Group("bone", mottle(BONE, (0.3, 0.2, 0.12), 12, -0.15), [
        Ell("head", (0, 1.82, 0.26), (0.092, 0.085, 0.11), k=0.03), Cap("head", (0, 1.8, 0.33), (0, 1.7, 0.57), 0.066, 0.036, k=0.04, flat=1.0), Ell("head", (0, 1.71, 0.6), (0.02, 0.018, 0.045), k=0.012, sub=True),
        *mirror([Ell("head", (0.078, 1.815, 0.335), (0.03, 0.032, 0.036), k=0.012, sub=True), Cap("head", (0.068, 1.765, 0.28), (0.02, 1.625, 0.53), 0.02, 0.017, k=0.03), *antler])],
        gloss=0.4, res=0.0095, tris=5600, bump=(0.003, 30)),
    Group("socket", DARK, [*mirror([Ell("head", (0.055, 1.815, 0.33), (0.03, 0.03, 0.034), k=0.01)])], gloss=0.1, tris=400),
    Group("mane", (0.035, 0.026, 0.022), [Cap("neck" if i % 2 else "chest", (0.12 * np.cos(a), 1.7 + 0.04 * np.sin(i * 2.4), 0.03 + 0.08 * np.sin(a)), (0.2 * np.cos(a), 1.46 + 0.05 * np.sin(i * 1.7), -0.03 + 0.15 * np.sin(a)), 0.028, 0.006, k=0.014) for i, a in enumerate(np.arange(2.6, 6.9, 0.24))], gloss=0.15, res=0.01, tris=2600, cull=False),
    Group("teeth", TOOTH, [*mirror([Cap("head", (0.03 + 0.012 * i, 1.715 + 0.011 * i, 0.53 - 0.045 * i), (0.03 + 0.012 * i, 1.68 + 0.011 * i, 0.535 - 0.045 * i), 0.009, 0.003, k=0.002) for i in range(5)])], gloss=0.6, res=0.005, tris=900, cull=False),
], extras={"eyes": [[0.07, 1.815, 0.345, 0.014], [-0.07, 1.815, 0.345, 0.014]], "eyeColor": [1, 0.5, 0.12], "height": 2.2})

# Flesh: a man with no skin. Lidless eyes, every muscle showing.
RED = mottle((0.36, 0.035, 0.03), (0.17, 0.012, 0.016), 10)
B = {k: v for k, v in HUMAN.items()}
def big(p, s=1.12): return tuple(x * s for x in p)
B = {k: (p, big(at)) for k, (p, at) in HUMAN.items()}
f = lambda *p: big(p)
make("flesh", B, [
    Group("skin", RED, [
        Ell("hips", f(0, 0.88, 0), (0.15, 0.1, 0.105), k=0.04), Ell("chest", f(0, 1.21, 0), (0.185, 0.17, 0.115), k=0.05), Cap("belly", f(0, 0.95, 0), f(0, 1.12, 0), 0.115, 0.125, k=0.05, ridge=(9, 0.012, 0)),
        *mirror([Ell("chest", f(0.075, 1.235, 0.085), (0.092, 0.06, 0.04), k=0.018, rot=(0, 0, 14)), *[Ell("belly", f(0.037, 1.115 - i * 0.062, 0.108 - i * 0.004), (0.036, 0.028, 0.024), k=0.01) for i in range(4)],
            Ell("armL", f(0.2, 1.285, 0), (0.078, 0.072, 0.078), k=0.025), Cap("armL", f(0.21, 1.25, 0), f(0.3, 1.04, 0), 0.066, 0.042, k=0.025, ridge=(6, 0.013, 2)), Cap("foreL", f(0.3, 1.04, 0), f(0.37, 0.82, 0.04), 0.054, 0.027, k=0.02, ridge=(7, 0.011, 3)),
            Cap("legL", f(0.1, 0.82, 0), f(0.115, 0.49, 0.012), 0.098, 0.058, k=0.03, ridge=(7, 0.017, 1.5)), Cap("shinL", f(0.115, 0.45, -0.012), f(0.12, 0.12, -0.004), 0.066, 0.03, k=0.02, ridge=(6, 0.013, 1)),
            Ell("handL", f(0.383, 0.76, 0.05), (0.034, 0.055, 0.04), k=0.02), *claws("handL", f(0.392, 0.725, 0.05), (0.1, -1, 0.1), (0, 0, 1), 0.15, 0.0125, -1), Cap("footL", f(0.12, 0.05, -0.05), f(0.13, 0.035, 0.13), 0.042, 0.032, k=0.02, ridge=(5, 0.008, 0))]),
        Cap("neck", f(0, 1.31, 0), f(0, 1.45, 0.01), 0.074, 0.06, k=0.03, ridge=(8, 0.014, 1)),
        Ell("head", f(0, 1.585, 0.0), (0.135, 0.155, 0.15), k=0.04), Ell("head", f(0, 1.49, 0.05), (0.1, 0.085, 0.1), k=0.04), *mirror([Ell("head", f(0.085, 1.5, 0.05), (0.028, 0.07, 0.045), k=0.012), Ell("head", f(0.055, 1.6, 0.14), (0.046, 0.04, 0.05), k=0.012, sub=True)]),
        Ell("head", f(0, 1.548, 0.155), (0.017, 0.026, 0.03), k=0.008, sub=True), Ell("head", f(0, 1.475, 0.165), (0.072, 0.036, 0.05), k=0.01, sub=True)], gloss=0.95, res=0.0115, tris=11500, bump=(0.003, 30)),
    Group("bone", BONE, [Ell("belly", f(0, 1.05, -0.02), (0.05, 0.05, 0.05), k=0.01), *mirror([Ell("shinL", f(0.115, 0.48, 0.055), (0.03, 0.034, 0.02), k=0.01), Ell("foreL", f(0.312, 1.035, -0.045), (0.02, 0.028, 0.02), k=0.01), Cap("chest", f(0.03, 1.325, 0.075), f(0.13, 1.325, 0.058), 0.012, k=0.01)])], gloss=0.6, tris=1200, cull=False),
    Group("maw", (0.09, 0.004, 0.006), [Ell("head", f(0, 1.475, 0.12), (0.068, 0.036, 0.05), k=0.01), Ell("head", f(0, 1.548, 0.13), (0.016, 0.024, 0.02), k=0.01)], gloss=0.9, tris=500),
    Group("teeth", TOOTH, grin("head", f(0, 1.475, 0.168), 0.068, 0.026, 0.035, 10, 0.0088, 0.0, open_=0.004), gloss=0.7, res=0.005, tris=2400, cull=False),
], extras={"eyes": [[*f(0.055, 1.6, 0.118), 0.034], [*f(-0.055, 1.6, 0.118), 0.034]], "eyeball": True, "eyeColor": [1, 0.95, 0.85], "height": 1.95})

# Gurgle: drowned and swollen, with a second mouth down the whole of its front.
B = {"hips": (None, (0, 0.72, -0.02)), "belly": ("hips", (0, 1.0, 0.04)), "chest": ("hips", (0, 1.3, -0.04)), "head": ("chest", (0, 1.62, 0.04)),
     **both("arm", "chest", (0.3, 1.42, -0.02)), **both("fore", "armL", (0.48, 1.06, 0.0)), **both("hand", "foreL", (0.5, 0.68, 0.12)),
     **both("leg", "hips", (0.17, 0.66, -0.02)), **both("shin", "legL", (0.2, 0.38, 0.03)), **both("foot", "shinL", (0.2, 0.1, 0))}
rng = np.random.default_rng(3)
fang = []
for side in (1, -1):
    for i in range(12):
        t = (i + 0.5) / 12
        y = 0.72 + 0.66 * t
        w = 0.125 * np.sin(np.pi * t) ** 0.7 + 0.012
        z = 0.335 - 0.62 * (t - 0.42) ** 2
        fang.append(Cap("belly", (side * (w + 0.02), y, z - 0.03), (side * (w - 0.055 - 0.02 * rng.random()), y - 0.01, z + 0.03), 0.017, 0.004, k=0.003))
make("gurgle", B, [
    Group("skin", mottle((0.17, 0.21, 0.155), (0.09, 0.1, 0.105), 5), [
        Ell("belly", (0, 0.98, 0.03), (0.35, 0.36, 0.31), k=0.1), Ell("chest", (0, 1.34, -0.04), (0.29, 0.2, 0.2), k=0.12), Ell("hips", (0, 0.72, -0.02), (0.27, 0.14, 0.2), k=0.1),
        Cap("chest", (0, 1.44, -0.01), (0, 1.58, 0.03), 0.13, 0.095, k=0.06), Ell("head", (0, 1.67, 0.05), (0.115, 0.125, 0.12), k=0.05), Ell("head", (0, 1.58, 0.1), (0.115, 0.06, 0.09), k=0.04),
        Ell("head", (0, 1.605, 0.19), (0.05, 0.024, 0.05), k=0.015, sub=True),
        *[Ell("belly", (0.3 * np.cos(a) * s, 0.95 + 0.25 * np.sin(a * 1.7), 0.2 * np.sin(a) - 0.02), (0.04, 0.035, 0.04), k=0.03) for a, s in ((0.3, 1), (0.9, 1.02), (2.4, 1), (2.9, 1.08), (3.6, 1.06), (5.4, 1.0))],
        Ell("belly", (0, 1.04, 0.36), (0.105, 0.33, 0.17), k=0.04, sub=True),
        *mirror([Ell("head", (0.045, 1.7, 0.155), (0.022, 0.02, 0.03), k=0.012, sub=True), Ell("armL", (0.29, 1.41, -0.02), (0.13, 0.11, 0.12), k=0.08), Cap("armL", (0.31, 1.4, -0.02), (0.48, 1.06, 0), 0.1, 0.075, k=0.05), Cap("foreL", (0.48, 1.06, 0), (0.5, 0.71, 0.11), 0.078, 0.052, k=0.04),
            Ell("handL", (0.5, 0.64, 0.13), (0.058, 0.07, 0.045), k=0.03), *claws("handL", (0.5, 0.6, 0.14), (0, -1, 0.2), (1, 0, 0), 0.17, 0.02, 1),
            Cap("legL", (0.17, 0.66, -0.02), (0.2, 0.38, 0.03), 0.145, 0.1, k=0.06), Cap("shinL", (0.2, 0.38, 0.03), (0.2, 0.12, 0), 0.1, 0.075, k=0.05), Cap("footL", (0.2, 0.05, -0.05), (0.22, 0.045, 0.15), 0.066, 0.058, k=0.03)])],
        gloss=1.0, res=0.0145, tris=9500, bump=(0.01, 12)),
    Group("maw", mottle((0.2, 0.012, 0.022), (0.07, 0.004, 0.012), 14), [Ell("belly", (0, 1.03, 0.2), (0.13, 0.335, 0.09), k=0.02), Cap("belly", (0.0, 1.0, 0.24), (0.03, 0.84, 0.4), 0.045, 0.034, k=0.03), Cap("belly", (0.03, 0.84, 0.4), (0.0, 0.66, 0.42), 0.034, 0.014, k=0.03)], gloss=1.0, tris=1800, bump=(0.006, 24)),
    Group("teeth", TOOTH, fang + grin("head", (0, 1.605, 0.205), 0.045, 0.014, 0.012, 7, 0.006, 0, open_=0.006), gloss=0.7, res=0.0068, tris=3200, cull=False),
], extras={"eyes": [[0.045, 1.7, 0.158, 0.011], [-0.045, 1.7, 0.158, 0.011]], "eyeColor": [0.75, 1, 0.8], "height": 1.8})

# Turned: what a Carrier leaves in the seat. Grey, slack-jawed, still in its clothes.
make("turned", HUMAN, [
    Group("skin", mottle((0.27, 0.3, 0.24), (0.12, 0.09, 0.09), 9), [
        Cap("neck", (0, 1.3, 0), (0, 1.44, 0.01), 0.05, 0.045, k=0.04, ridge=(7, 0.01, 1)), Ell("head", (0, 1.59, 0.0), (0.135, 0.155, 0.145), k=0.05), Ell("head", (0, 1.44, 0.06), (0.09, 0.06, 0.09), k=0.05),
        Ell("head", (0, 1.475, 0.15), (0.055, 0.048, 0.06), k=0.015, sub=True), *mirror([Ell("head", (0.055, 1.585, 0.14), (0.042, 0.038, 0.045), k=0.015, sub=True), Ell("head", (0.095, 1.51, 0.08), (0.03, 0.045, 0.045), k=0.02, sub=True),
        Cap("foreL", (0.3, 1.04, 0), (0.37, 0.81, 0.04), 0.036, 0.024), Ell("handL", (0.383, 0.76, 0.05), (0.03, 0.055, 0.04), k=0.02), *claws("handL", (0.392, 0.73, 0.05), (0.1, -1, 0.1), (0, 0, 1), 0.14, 0.012, -1)])], gloss=0.5, res=0.0105, tris=6000, bump=(0.006, 24)),
    Group("maw", DARK, [Ell("head", (0, 1.475, 0.1), (0.052, 0.048, 0.05), k=0.01), *mirror([Ell("head", (0.055, 1.585, 0.105), (0.04, 0.036, 0.035), k=0.01)])], gloss=0.3, tris=500),
    Group("teeth", TOOTH, grin("head", (0, 1.475, 0.143), 0.045, 0.016, 0.02, 7, 0.007, 0, open_=0.026), gloss=0.5, res=0.005, tris=1200, cull=False),
    Group("shirt", mottle((0.16, 0.15, 0.13), (0.13, 0.03, 0.025), 5, -0.1), torso(0.004) + sleeves(0.002, (0.325, 0.96, 0.015)) + [Ell("belly", (0.09, 0.98, 0.13), (0.06, 0.09, 0.05), k=0.01, sub=True), Ell("hips", (0, 0.9, 0), (0.17, 0.06, 0.125), k=0.04)], gloss=0.1, tris=3800, bump=(0.012, 13)),
    Group("trousers", (0.05, 0.052, 0.065), trousers().blobs, gloss=0.1, tris=2600, bump=(0.007, 14)), Group("shoes", (0.03, 0.025, 0.02), SHOES, gloss=0.4, tris=1200),
], extras={"eyes": [[0.055, 1.585, 0.128, 0.012], [-0.055, 1.585, 0.128, 0.012]], "eyeColor": [0.8, 1, 0.55], "height": 1.7})
