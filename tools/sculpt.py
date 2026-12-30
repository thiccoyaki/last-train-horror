"""A tiny sculpting kit: describe a body as blended blobs on a skeleton, get a rigged .glb.

Each group (skin, coat, teeth...) is a signed-distance field turned into its own mesh with
marching cubes, so clothes have real edges. Skin weights come from which bone each blob is on,
shading (ambient occlusion) is measured from the field and stored in the vertex colours.
"""
import json, struct
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification

V = lambda *a: np.array(a, dtype=np.float64)


class Blob:
    def __init__(s, bone, k, sub=False):
        s.bone, s.k, s.sub = bone, k, sub


class Cap(Blob):
    """Tapered capsule. ridge=(count, depth, twist) cuts strands along it."""
    def __init__(s, bone, a, b, ra, rb=None, k=0.03, sub=False, ridge=None, flat=1.0):
        super().__init__(bone, k, sub)
        s.a, s.b, s.ra, s.rb, s.ridge, s.flat = V(*a), V(*b), ra, ra if rb is None else rb, ridge, flat
    def box(s):
        r = max(s.ra, s.rb)
        return np.minimum(s.a, s.b) - r, np.maximum(s.a, s.b) + r
    def d(s, p):
        ab = s.b - s.a
        q = p - s.a
        t = np.clip(q @ ab / (ab @ ab), 0, 1)
        off = q - t[:, None] * ab
        r = s.ra + (s.rb - s.ra) * t
        if s.ridge:
            n, depth, twist = s.ridge
            u = ab / np.linalg.norm(ab)
            e = np.cross(u, V(0, 0, 1) if abs(u[2]) < 0.8 else V(1, 0, 0)); e /= np.linalg.norm(e)
            f = np.cross(u, e)
            th = np.arctan2(off @ f, off @ e)
            r = r - depth * (0.5 + 0.5 * np.cos(n * th + twist * t)) ** 3
        if s.flat != 1.0:
            off = off * V(1, 1, 1 / s.flat)
        return np.linalg.norm(off, axis=1) - r


class Ell(Blob):
    """Ellipsoid, optionally turned (degrees about x, y, z)."""
    def __init__(s, bone, c, r, k=0.03, sub=False, rot=(0, 0, 0)):
        super().__init__(bone, k, sub)
        s.c, s.r = V(*c), V(*r)
        x, y, z = np.radians(rot)
        cx, sx, cy, sy, cz, sz = np.cos(x), np.sin(x), np.cos(y), np.sin(y), np.cos(z), np.sin(z)
        s.m = (np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
               @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]))
    def box(s):
        r = max(s.r)
        return s.c - r, s.c + r
    def d(s, p):
        q = (p - s.c) @ s.m
        k0 = np.linalg.norm(q / s.r, axis=1)
        k1 = np.linalg.norm(q / s.r ** 2, axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


class Group:
    def __init__(s, name, color, blobs, gloss=0.2, res=0.012, tris=4000, bump=None, cull=True):
        s.name, s.color, s.blobs, s.gloss, s.res, s.tris, s.bump, s.cull = name, color, blobs, gloss, res, tris, bump, cull
    def d(s, p):
        out = np.full(len(p), 1e3)
        for b in s.blobs:
            e = b.d(p)
            if b.sub:
                h = np.clip(0.5 - 0.5 * (out + e) / b.k, 0, 1)
                out = out * (1 - h) - e * h + b.k * h * (1 - h)
            else:
                h = np.clip(0.5 + 0.5 * (out - e) / b.k, 0, 1)
                out = np.where(out > 100, e, out * (1 - h) + e * h - b.k * h * (1 - h))
        if s.bump:
            amp, freq = s.bump
            out = out + amp * noise(p * freq)
        return out


def _hash(i):
    n = (i[:, 0] * 374761393 + i[:, 1] * 668265263 + i[:, 2] * 2147483647) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 32767.5 - 1


def noise(p):
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * (3 - 2 * f)
    out = 0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        out = out + np.prod(np.where(o, f, 1 - f), axis=1) * _hash(i + o)
    return out


def mirror(blobs):
    """Adds the right-hand twin of every left-hand blob."""
    import copy
    out = []
    for b in blobs:
        out.append(b)
        c = copy.deepcopy(b)
        c.bone = b.bone[:-1] + "R" if b.bone.endswith("L") else b.bone
        if isinstance(c, Cap):
            c.a[0] *= -1; c.b[0] *= -1
        else:
            c.c[0] *= -1
            f = np.diag([-1.0, 1, 1])
            c.m = f @ c.m @ f
        out.append(c)
    return out


def mesh_group(g, groups, bones, joint_pos):
    add = [b for b in g.blobs if not b.sub]
    lo = np.min([b.box()[0] for b in add], axis=0) - 0.05
    hi = np.max([b.box()[1] for b in add], axis=0) + 0.05
    n = np.ceil((hi - lo) / g.res).astype(int) + 1
    ax = [lo[i] + np.arange(n[i]) * g.res for i in range(3)]
    grid = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)
    field = np.concatenate([g.d(c) for c in np.array_split(grid, max(1, len(grid) // 200000))])
    v, f, _, _ = marching_cubes(field.reshape(n), 0, spacing=(g.res,) * 3)
    v = v + lo
    f = f[:, ::-1]
    others = [o for o in groups if o is not g]
    if g.cull and others:  # drop what's buried under clothes
        deep = np.min([o.d(v) for o in others], axis=0) < -g.res * 1.6
        f = f[~deep[f].all(axis=1)]
    if len(f) > g.tris:
        used = np.unique(f); m = np.zeros(len(v), int); m[used] = np.arange(len(used))
        v, f = fast_simplification.simplify(v[used].astype(np.float32), m[f].astype(np.int32), 1 - g.tris / len(f))
        v = v.astype(np.float64)
    used = np.unique(f); m = np.zeros(len(v), int); m[used] = np.arange(len(used))
    v, f = v[used], m[f]
    e = 0.004
    nrm = np.stack([g.d(v + e * V(*a)) - g.d(v - e * V(*a)) for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], -1)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    # Winding must agree with the normals.
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if (fn * nrm[f[:, 0]]).sum() < 0:
        f = f[:, ::-1]
    occ = np.zeros(len(v)); w = 1.0
    for h in (0.02, 0.05, 0.1, 0.17):
        q = v + nrm * h
        occ += w * np.maximum(0, h - np.min([o.d(q) for o in groups], axis=0)) / h
        w *= 0.7
    ao = np.clip(1 - 0.42 * occ, 0.18, 1)
    names = list(bones)
    near = np.full((len(v), len(names)), 9.0)
    for b in add:
        j = names.index(b.bone)
        near[:, j] = np.minimum(near[:, j], b.d(v))
    wt = np.exp(-(near - near.min(axis=1, keepdims=True)) / 0.022)
    top = np.argsort(-wt, axis=1)[:, :4]
    if top.shape[1] < 4:
        top = np.pad(top, ((0, 0), (0, 4 - top.shape[1])))
        ww = np.zeros((len(v), 4)); ww[:, :len(names)] = np.take_along_axis(wt, top[:, :len(names)], 1)
    else:
        ww = np.take_along_axis(wt, top, 1)
    ww[ww < 0.02] = 0
    ww /= ww.sum(axis=1, keepdims=True)
    return v, nrm, f, ao, top, ww


def build(path, bones, groups, extras=None, regions=None):
    """bones: {name: (parent, (x, y, z))}. With `regions`, colours hold (region id, shade) so
    the game can dress the same body in different colours."""
    pos, nor, idx, col, jnt, wgt, base = [], [], [], [], [], [], 0
    for g in groups:
        v, n, f, ao, j, w = mesh_group(g, groups, bones, None)
        tone = 1 + 0.10 * noise(v * 9) + 0.06 * noise(v * 31)
        c = np.zeros((len(v), 4))
        if regions:
            c[:, 0] = regions.index(g.name) / 255
            c[:, 1] = np.clip(ao * tone, 0, 1)
        else:
            base_c = g.color(v, n) if callable(g.color) else np.tile(V(*g.color), (len(v), 1))
            c[:, :3] = np.clip(base_c * (ao * tone)[:, None], 0, 1)
        c[:, 3] = g.gloss
        pos.append(v); nor.append(n); idx.append(f + base); col.append(c); jnt.append(j); wgt.append(w)
        base += len(v)
    pos, nor, idx = np.concatenate(pos).astype("<f4"), np.concatenate(nor), np.concatenate(idx)
    nor = np.round(np.pad(nor, ((0, 0), (0, 1))) * 127).astype("i1")
    col = np.round(np.concatenate(col) * 255).astype("u1")
    jnt = np.concatenate(jnt).astype("u1")
    wgt = np.concatenate(wgt)
    wgt = np.round(wgt * 255).astype(int)
    wgt[np.arange(len(wgt)), wgt.argmax(axis=1)] += 255 - wgt.sum(axis=1)
    wgt = wgt.astype("u1")
    names = list(bones)
    world = {b: V(*bones[b][1]) for b in names}
    nodes = []
    for b in names:
        parent = bones[b][0]
        t = world[b] - (world[parent] if parent else 0)
        node = {"name": b, "translation": [round(float(x), 5) for x in t]}
        kids = [names.index(c) for c in names if bones[c][0] == b]
        if kids: node["children"] = kids
        nodes.append(node)
    inv = np.tile(np.eye(4), (len(names), 1, 1))
    for i, b in enumerate(names):
        inv[i, 3, :3] = -world[b]
    blob, views, acc = b"", [], []
    def put(data, comp, kind, target=None, norm=False, stride=None, bounds=False):
        nonlocal blob
        raw = data.tobytes()
        view = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(raw)}
        if target: view["target"] = target
        if stride: view["byteStride"] = stride
        views.append(view)
        a = {"bufferView": len(views) - 1, "componentType": comp, "count": len(data), "type": kind}
        if norm: a["normalized"] = True
        if bounds: a["min"], a["max"] = data.min(0).tolist(), data.max(0).tolist()
        acc.append(a)
        blob += raw + b"\0" * (-len(raw) % 4)
        return len(acc) - 1
    prim = {"attributes": {
        "POSITION": put(pos, 5126, "VEC3", 34962, bounds=True),
        "NORMAL": put(nor, 5120, "VEC3", 34962, norm=True, stride=4),
        "COLOR_0": put(col, 5121, "VEC4", 34962, norm=True),
        "JOINTS_0": put(jnt, 5121, "VEC4", 34962),
        "WEIGHTS_0": put(wgt, 5121, "VEC4", 34962, norm=True)}}
    flat = idx.reshape(-1).astype("<u2" if len(pos) < 65535 else "<u4")
    prim["indices"] = put(flat, 5123 if len(pos) < 65535 else 5125, "SCALAR", 34963)
    acc[-1]["count"] = len(flat)
    ibm = put(inv.reshape(-1, 16).astype("<f4"), 5126, "MAT4")
    roots = [i for i, b in enumerate(names) if not bones[b][0]]
    nodes.append({"name": "body", "mesh": 0, "skin": 0, "extras": extras or {}})
    doc = {"asset": {"version": "2.0", "generator": "Last Train sculpt.py"},
           "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
           "scene": 0, "scenes": [{"nodes": roots + [len(names)]}], "nodes": nodes,
           "meshes": [{"primitives": [prim]}],
           "skins": [{"joints": list(range(len(names))), "inverseBindMatrices": ibm, "skeleton": roots[0]}],
           "buffers": [{"byteLength": len(blob)}], "bufferViews": views, "accessors": acc}
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as out:
        out.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)))
        out.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        out.write(struct.pack("<II", len(blob), 0x004E4942) + blob)
    print(f"{path}: {len(pos)} verts, {len(idx)} tris, {(28 + len(js) + len(blob)) // 1024} KB")
