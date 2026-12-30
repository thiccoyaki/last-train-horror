// Modelling helpers: bevelled shapes, swept profiles, and one merged mesh per material.
import * as THREE from "three";
import { mergeGeometries } from "../vendor/jsm/utils/BufferGeometryUtils.js";

const loader = new THREE.TextureLoader();
const waiting = [];
const load = (name, srgb) => {
  const url = new URL(`../assets/textures/${name}.jpg`, import.meta.url).href;
  let t;
  waiting.push(new Promise((ok, no) => { t = loader.load(url, ok, undefined, no); }));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
export const texturesReady = () => Promise.all(waiting);

// scale: how many metres one copy of the texture covers.
export function surface(name, scale, opts = {}) {
  const { bump = 1, own = false, ...rest } = opts;
  const m = new THREE.MeshStandardMaterial({ map: load(name, true), normalMap: load(name + "_n"), roughness: 0.8, ...rest });
  m.normalScale.set(bump, bump);
  m.userData.scale = scale;
  return m;
}
export const plain = (color, roughness = 0.6, metalness = 0, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...opts });

export function roundRect(w, h, r, x = 0, y = 0, into = new THREE.Shape()) {
  // Plain points with no doubled-up ends: triangulating holes goes wrong otherwise.
  const pts = [];
  for (const [cx, cy, from] of [[w / 2 - r, h / 2 - r, 0], [r - w / 2, h / 2 - r, 1], [r - w / 2, r - h / 2, 2], [w / 2 - r, r - h / 2, 3]])
    for (let i = 0; i <= 4; i++) { const t = ((from + i / 4) * Math.PI) / 2; pts.push(new THREE.Vector2(x + cx + r * Math.cos(t), y + cy + r * Math.sin(t))); }
  return into.setFromPoints(pts);
}
export function slab(shape, depth, bevel = 0.012, seg = 4) {
  return new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, depth - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: seg })
    .translate(0, 0, -depth / 2 + bevel);
}
export const box = (w, h, d, r = 0.02) => slab(roundRect(w, h, Math.min(r * 1.5, w / 2.1, h / 2.1)), d, Math.min(r, d / 2.2));
export const rod = (r, len, seg = 10) => new THREE.CylinderGeometry(r, r, len, seg);
export function framed(w, h, holes, depth, bevel = 0.012, r = 0.01) {
  const s = roundRect(w, h, Math.max(r, bevel * 1.7));
  for (const [x, y, hw, hh, hr = 0.08] of holes) s.holes.push(roundRect(hw, hh, hr, x, y, new THREE.Path()));
  return slab(s, depth, bevel);
}
// A cross-section [[across, up], ...] pulled along z from a to b.
export function sweep(profile, a, b, flip = false) {
  const pos = [], idx = [];
  for (const z of [a, b]) for (const [x, y] of profile) pos.push(x, y, z);
  const n = profile.length;
  for (let i = 0; i < n - 1; i++) idx.push(...(flip ? [i, i + 1, i + n, i + 1, i + n + 1, i + n] : [i, i + n, i + 1, i + 1, i + n, i + n + 1]));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
export const arc = (cx, cy, rx, ry, from, to, n) => Array.from({ length: n + 1 }, (_, i) => {
  const t = from + ((to - from) * i) / n;
  return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
});

export class Kit {
  constructor() { this.parts = new Map(); }
  // `keep` leaves the shape's own uv alone, for signs and pictures.
  add(material, geometry, at = [0, 0, 0], turn = [0, 0, 0], keep = false) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
    if (!keep) {
      const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, s = material.userData.scale || 1;
      for (let i = 0; i < p.count; i++) {
        const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
        if (ny > nx && ny > nz) uv.setXY(i, p.getX(i) / s, p.getZ(i) / s);
        else if (nx > nz) uv.setXY(i, p.getZ(i) / s, p.getY(i) / s);
        else uv.setXY(i, p.getX(i) / s, p.getY(i) / s);
      }
    }
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    g.clearGroups();
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(g);
    return this;
  }
  build(group = new THREE.Group(), shadow = true) {
    for (const [material, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material);
      mesh.receiveShadow = shadow;
      mesh.castShadow = shadow && !material.transparent && !material.userData.noCast;
      group.add(mesh);
    }
    return group;
  }
}

export function painted(w, h, draw, opts = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d");
  draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.redraw = (d) => { d(x, w, h); t.needsUpdate = true; };
  return Object.assign(t, opts);
}
