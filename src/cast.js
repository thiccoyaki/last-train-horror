// Everyone who can turn up: loads the models, dresses people, and moves every bone in code.
import * as THREE from "three";
import { GLTFLoader } from "../vendor/jsm/loaders/GLTFLoader.js";
import { clone as cloneRig } from "../vendor/jsm/utils/SkeletonUtils.js";

// What a disguised creature turns out to be, once it stops pretending.
const TRUE_FORM = { Glutton: "gurgle", Starer: "flesh", Shifter: "lurker", Twitcher: "hunch", Carrier: "wendigo" };

const SKINS = ["#f0c4a0", "#e0a57c", "#c68657", "#9c6239", "#704126", "#4c2c1b", "#f5d3b8"];
const HAIRS = ["#1c1512", "#3a2418", "#6b4226", "#a8713a", "#c9a25c", "#8d8a86", "#7c2f1c", "#2b2c3a"];
const TOPS = ["#2f5d8a", "#8a2f36", "#3d6b4a", "#c78a2c", "#54407a", "#d9d2c0", "#30343c", "#b85a32", "#4c8a8a", "#a3476b"];
const BOTTOMS = ["#22283a", "#3b3a3a", "#5a4a38", "#1f2f45", "#4a3040", "#6b6a62"];
const SHOES = ["#17130f", "#e2ddd2", "#4a2a18", "#7a1f22"];
const ACCENTS = ["#efe9da", "#e0b23a", "#c4403a", "#7fb2c9", "#26262c"];

export const seeded = (seed) => {
  let v = (seed * 7919 + 13) >>> 0;
  return () => (v = (Math.imul(v, 1103515245) + 12345) >>> 0) / 4294967296;
};
const from = (list, roll) => list[Math.floor(roll() * list.length)];

const models = {};
export const time = { value: 0 };

// One material for every body. Vertex colours carry the paint and shading, alpha carries how wet
// or shiny it is, and the shader adds fine pores and weave so nothing looks like plain plastic.
export const bodyMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
bodyMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vRest;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>
      varying vec3 vRest;
      float h31(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
        return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1)),f.x),f.y),f.z); }`)
    .replace("#include <color_fragment>", `
      diffuseColor.rgb *= vColor.rgb;
      float grain = n3(vRest * 95.) * .6 + n3(vRest * 210.) * .4;
      diffuseColor.rgb *= .84 + .32 * grain;`)
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(mix(.95, .2, vColor.a) + (grain - .5) * .35, .08, 1.);")
    .replace("#include <normal_fragment_maps>", `
      vec3 dpx = dFdx(vViewPosition), dpy = dFdy(vViewPosition);
      vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
      float det = dot(dpx, r1);
      vec3 slope = sign(det) * (dFdx(grain) * r1 + dFdy(grain) * r2);
      normal = normalize(abs(det) * normal - .0022 * slope);`);
};

const eyeGeo = (() => {
  // Two eyes in one mesh: whites, then irises, coloured by vertex.
  const ball = new THREE.SphereGeometry(1, 12, 9);
  const pos = [], nor = [], col = [], idx = [];
  const add = (x, y, z, r, flat, c) => {
    const base = pos.length / 3;
    const p = ball.attributes.position, n = ball.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      pos.push(x + p.getX(i) * r, y + p.getY(i) * r, z + p.getZ(i) * r * flat);
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(...c, 0.9);
    }
    for (const i of ball.index.array) idx.push(base + i);
  };
  for (const s of [1, -1]) {
    add(s * 0.055, 1.583, 0.135, 0.026, 0.8, [0.8, 0.78, 0.72]);
    add(s * 0.054, 1.583, 0.15, 0.0135, 0.7, [0.02, 0.014, 0.012]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g.translate(0, -1.42, -0.01);
})();
const glowGeo = new THREE.SphereGeometry(1, 10, 8);
const redGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.5, 0.25), toneMapped: false });
const haloMap = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
export const halo = (color, size) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloMap, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  s.scale.setScalar(size);
  return s;
};

export async function loadCast(progress = () => {}) {
  const loader = new GLTFLoader();
  const res = await fetch(new URL("../assets/models.json", import.meta.url));
  if (!res.ok) throw new Error("models: " + res.status);
  // Almost all of the wait is this one file, so its bytes are the progress bar.
  const size = 4836544, chunks = [];
  let got = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    progress(Math.min(0.95, got / size));
  }
  const packed = JSON.parse(await new Blob(chunks).text());
  await Promise.all(packed.map(async ({ name, glb }) => {
    const bytes = Uint8Array.from(atob(glb), (c) => c.charCodeAt(0));
    const gltf = await loader.parseAsync(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(), "");
    let mesh;
    gltf.scene.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
    models[name] = { scene: gltf.scene, geometry: mesh.geometry, extras: mesh.userData };
  }));
  progress(1);
}

const linear = (hex) => new THREE.Color(hex);

// A copy of a body's paint job: region ids become this person's colours.
function dress(geometry, colors) {
  const g = new THREE.BufferGeometry();
  for (const k of ["position", "normal", "skinIndex", "skinWeight"]) if (geometry.attributes[k]) g.setAttribute(k, geometry.attributes[k]);
  g.setIndex(geometry.index);
  const src = geometry.attributes.color.array;
  const out = new Uint8Array(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const c = colors[src[i]] || colors[0];
    const shade = src[i + 1];
    out[i] = Math.min(255, c.r * shade); out[i + 1] = Math.min(255, c.g * shade); out[i + 2] = Math.min(255, c.b * shade);
    out[i + 3] = src[i + 3];
  }
  g.setAttribute("color", new THREE.BufferAttribute(out, 4, true));
  g.boundingSphere = geometry.boundingSphere;
  return g;
}

function rig(name) {
  const root = new THREE.Group();
  const scene = cloneRig(models[name].scene);
  root.add(scene);
  const bones = {};
  let body;
  scene.traverse((o) => {
    if (o.isBone) { bones[o.name] = o; o.userData.home = o.position.clone(); }
    if (o.isSkinnedMesh) body = o;
  });
  body.material = bodyMaterial;
  body.castShadow = true;
  body.frustumCulled = false;
  return { root, scene, bones, body, glow: [], halos: [], phase: Math.random() * 10, height: 1.7 };
}

export function makePerson(seed, { oddity, disguised } = {}) {
  const roll = seeded(seed);
  for (let i = 0; i < 4; i++) roll();
  const build = oddity === "Coat" ? "coat" : from(["jacket", "hoodie", "dress", "jacket", "hoodie"], roll);
  const colors = [SKINS, TOPS, BOTTOMS, SHOES, ACCENTS].map((l) => linear(from(l, roll)));
  if (oddity === "Coat") { colors[1] = linear("#6d5236"); colors[4] = linear("#a81f22"); }
  if (build === "dress") colors[2] = roll() < 0.5 ? colors[1] : linear(from(TOPS, roll));
  colors.push(linear("#3a1210"));
  const who = rig(build);
  who.body.geometry = dress(models[build].geometry, colors);
  who.person = true;
  const head = oddity === "Costume" ? "mascot"
    : build === "dress" ? from(["bob", "long", "bun", "curly", "long"], roll)
    : from(["short", "short", "curly", "beanie", "cap", "brim", "bob", "bun"], roll);
  const paint = head === "mascot" ? [linear("#d98fa4"), linear("#1b1216")]
    : head === "beanie" || head === "cap" || head === "brim" ? [linear(from(TOPS, roll)), linear(from(ACCENTS, roll))]
    : [linear(from(HAIRS, roll)), linear(from(ACCENTS, roll))];
  const hair = new THREE.Mesh(dress(models["head_" + head].geometry, paint), bodyMaterial);
  hair.position.set(0, -1.42, -0.01);
  hair.castShadow = true;
  who.bones.head.add(hair, new THREE.Mesh(eyeGeo, bodyMaterial));
  who.owned = [who.body.geometry, hair.geometry];
  who.size = 0.94 + roll() * 0.12;
  who.root.scale.setScalar(who.size);
  if (oddity === "Umbrella") who.root.add(umbrella());
  if (disguised) {
    for (const s of [1, -1]) {
      const e = new THREE.Mesh(glowGeo, redGlow);
      e.scale.setScalar(0.03);
      e.position.set(s * 0.055, 0.163, 0.132);
      const h = halo(0xff3018, 0.34);
      h.position.set(s * 0.055, 0.163, 0.19);
      e.visible = h.visible = false;
      who.bones.head.add(e, h);
      who.glow.push(e, h);
    }
  }
  return who;
}

let brolly;
function umbrella() {
  if (!brolly) {
    brolly = new THREE.Group();
    const ribs = 8;
    const pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.62 * Math.sin(t * 1.35) / Math.sin(1.35), 0.3 * (Math.cos(t * 1.35) - Math.cos(1.35)))); }
    const cloth = new THREE.LatheGeometry(pts, 48);
    const p = cloth.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2) + 0.5, r = Math.hypot(p.getX(i), p.getZ(i));
      const seam = Math.abs(((a * ribs) % 1) - 0.5) * 2;
      p.setY(i, p.getY(i) + (seam - 0.5) * 0.09 * r * r);
      const c = Math.floor(a * ribs + 0.001) % 2 ? [0.75, 0.5, 0.05] : [0.8, 0.76, 0.66];
      col.push(...c);
    }
    cloth.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    cloth.computeVertexNormals();
    const top = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 }));
    top.position.y = 1.78;
    top.castShadow = true;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.2, 8), new THREE.MeshStandardMaterial({ color: 0x8a8d92, metalness: 0.8, roughness: 0.35 }));
    pole.position.y = 1.5;
    brolly.add(top, pole);
    brolly.position.set(-0.27, 0, 0.2);
  }
  return brolly.clone();
}

export function makeCreature(name) {
  const key = TRUE_FORM[name] || name.toLowerCase();
  const who = rig(key);
  const { eyes, eyeColor, eyeball, height } = models[key].extras;
  who.creature = key;
  who.height = height;
  [, who.eyeY, who.eyeZ] = eyes[0];
  const head = who.bones.head;
  const at = new THREE.Vector3();
  who.scene.updateWorldMatrix(true, true);
  head.getWorldPosition(at);
  const [r, g, b] = eyeColor;
  for (const [x, y, z, size] of eyes) {
    let e;
    if (eyeball) {
      e = new THREE.Mesh(glowGeo, new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 0.15, emissive: 0x2a2420 }));
      const pupil = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ color: 0x050303 }));
      pupil.scale.set(0.34, 0.34, 0.3);
      pupil.position.z = 0.86;
      e.add(pupil);
    } else {
      e = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(r * 3, g * 3, b * 3), toneMapped: false }));
      const h = halo(new THREE.Color(r, g, b), size * 11);
      h.material.opacity = 0.7;
      h.position.set(x - at.x, y - at.y, z - at.z + size * 2.4);
      head.add(h);
      who.halos.push(h);
    }
    e.scale.setScalar(size);
    e.position.set(x - at.x, y - at.y, z - at.z);
    head.add(e);
  }
  return who;
}

export function dispose(who) {
  who.root.removeFromParent();
  for (const g of who.owned || []) g.dispose();
}

// Movement -----------------------------------------------------------------------------------
// Every pose is written from scratch each frame, so nothing drifts and poses can't fight.

const S = Math.sin, C = Math.cos, A = Math.abs;

function rest(b) {
  for (const k in b) { b[k].rotation.set(0, 0, 0); b[k].position.copy(b[k].userData.home); }
}

// Eases from the last pose into a new one, so nobody snaps between walking, sitting and standing.
// Call it after posing and placing someone. `stage` changes when they start doing something new.
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export function settle(who, stage, dt, moveRoot = false) {
  const bones = who.boneList ||= Object.values(who.bones);
  const key = stage + who.act, root = who.root;
  if (!who.pose) {
    who.pose = bones.map((b) => ({ q: b.quaternion.clone(), p: b.position.clone(), q0: b.quaternion.clone(), p0: b.position.clone() }));
    who.spot = root.position.clone(); who.spot0 = root.position.clone();
    who.face = root.rotation.y; who.blend = 1; who.stage = key;
    return;
  }
  if (key !== who.stage) {
    who.stage = key;
    who.blend = 0;
    who.blendTime = who.person ? 0.42 : 0.2;
    for (const s of who.pose) { s.q0.copy(s.q); s.p0.copy(s.p); }
    who.spot0.copy(who.spot);
  }
  who.blend = Math.min(1, who.blend + dt / (who.blendTime || 0.3));
  const k = who.blend * who.blend * (3 - 2 * who.blend);
  bones.forEach((b, i) => {
    const s = who.pose[i];
    if (k < 1) { b.quaternion.slerp(s.q0, 1 - k); b.position.lerpVectors(s.p0, b.position, k); }
    s.q.copy(b.quaternion); s.p.copy(b.position);
  });
  if (moveRoot && k < 1 && who.spot0.distanceTo(root.position) < 2) root.position.lerpVectors(who.spot0, root.position, k);
  who.spot.copy(root.position);
  who.face += turn(who.face, root.rotation.y) * Math.min(1, dt * 11);
  root.rotation.y = who.face;
}
// Forget the last pose, for when someone is somewhere else entirely.
export const unsettle = (who) => { who.pose = null; };

export function posePerson(who, action, t) {
  who.act = action;
  const b = who.bones;
  rest(b);
  t += who.phase;
  b.head.rotation.set(0.04 * S(t * 0.7), 0.16 * S(t * 0.43 + 1), 0.03 * S(t * 0.6));
  b.chest.rotation.x = 0.015 * S(t * 1.7);
  b.armL.rotation.z = -0.24; b.armR.rotation.z = 0.24;
  if (action === "walk") {
    const w = t * 5.4;
    b.hips.position.y += 0.022 * A(C(w)) - 0.015;
    b.hips.rotation.y = 0.09 * S(w);
    b.chest.rotation.y = -0.16 * S(w);
    b.legL.rotation.x = -0.52 * S(w); b.legR.rotation.x = 0.52 * S(w);
    b.shinL.rotation.x = 0.12 + 0.75 * Math.max(0, C(w)); b.shinR.rotation.x = 0.12 + 0.75 * Math.max(0, -C(w));
    b.armL.rotation.x = 0.5 * S(w); b.armR.rotation.x = -0.5 * S(w);
    b.foreL.rotation.x = -0.3; b.foreR.rotation.x = -0.3;
  } else if (action === "run") { // arms out, head still. Nothing human runs like this.
    const w = t * 15;
    b.hips.position.y += 0.05 * A(C(w)) - 0.05;
    b.hips.rotation.set(0.16, 0.12 * S(w), 0);
    b.legL.rotation.x = -0.95 * S(w); b.legR.rotation.x = 0.95 * S(w);
    b.shinL.rotation.x = 0.25 + 1.2 * Math.max(0, C(w)); b.shinR.rotation.x = 0.25 + 1.2 * Math.max(0, -C(w));
    b.armL.rotation.set(-1.5 + 0.12 * S(w), 0, 0.1); b.armR.rotation.set(-1.5 - 0.12 * S(w), 0, -0.1);
    b.head.rotation.set(-0.12, 0, 0);
  } else if (action === "sit") {
    b.hips.position.y -= 0.36;
    b.hips.position.z -= 0.02;
    b.legL.rotation.set(-1.5, 0.1, 0); b.legR.rotation.set(-1.5, -0.1, 0);
    b.shinL.rotation.x = 1.46; b.shinR.rotation.x = 1.46;
    b.armL.rotation.set(-0.42, 0, -0.2); b.armR.rotation.set(-0.42, 0, 0.2);
    b.foreL.rotation.set(-0.75, 0.0, -0.45); b.foreR.rotation.set(-0.75, 0.0, 0.45);
  } else if (action === "dance") {
    const w = t * 6;
    b.hips.position.y += 0.05 * A(S(w)) - 0.04;
    b.hips.position.x += 0.07 * S(w * 0.5);
    b.hips.rotation.set(0, 0.35 * S(w * 0.5), 0.1 * S(w));
    b.chest.rotation.z = -0.2 * S(w);
    b.legL.rotation.set(-0.35 * Math.max(0, S(w)), 0, 0.06); b.legR.rotation.set(-0.35 * Math.max(0, -S(w)), 0, -0.06);
    b.shinL.rotation.x = 0.6 * Math.max(0, S(w)); b.shinR.rotation.x = 0.6 * Math.max(0, -S(w));
    b.armL.rotation.set(-0.6 + 0.4 * S(w), 0, 1.5 + 0.7 * S(w)); b.armR.rotation.set(-0.6 - 0.4 * S(w), 0, -1.5 + 0.7 * S(w));
    b.foreL.rotation.z = 0.9; b.foreR.rotation.z = -0.9;
    b.head.rotation.z = 0.25 * S(w);
  } else {
    b.legL.rotation.x = -0.02; b.legR.rotation.x = 0.04;
    b.foreL.rotation.x = b.foreR.rotation.x = -0.14;
    b.hips.position.x += 0.012 * S(t * 0.8);
  }
}

// Small extras laid over a pose: what makes a quirk a quirk and a tell a tell.
export function quirk(who, name, t) {
  const b = who.bones;
  if (name === "Rock") { b.hips.rotation.x += 0.3 * S(t * 3.4); b.head.rotation.x += 0.2; }
  else if (name === "Laugh") { const k = Math.max(0, S(t * 0.9)); b.chest.rotation.x += -0.18 * k + 0.07 * k * S(t * 22); b.head.rotation.x -= 0.4 * k; }
  else if (name === "Mutter") { b.head.rotation.x += 0.24 + 0.05 * S(t * 11); b.head.rotation.y += 0.25 * S(t * 2.1); b.foreR.rotation.x -= 0.5 + 0.35 * S(t * 4); }
  else if (name === "Hum") { b.head.rotation.z += 0.22 * S(t * 1.9); b.chest.rotation.z += 0.06 * S(t * 1.9); }
  else if (name === "Umbrella") { b.armR.rotation.set(-0.75, 0, 0.18); b.foreR.rotation.set(-1.15, 0, 0); }
  else if (name === "Twitch") {
    const j = (n) => S(t * 61 + n * 5.3) * S(t * 37 + n);
    b.head.rotation.set(j(1) * 0.8, j(2) * 1.1, j(3) * 0.9);
    b.chest.rotation.set(j(4) * 0.35, j(5) * 0.5, j(6) * 0.3);
    b.armL.rotation.x += j(7) * 1.2; b.armR.rotation.x += j(8) * 1.2;
  }
}

export function poseCreature(who, moving, t) {
  who.act = moving ? "move" : "still";
  const b = who.bones;
  rest(b);
  t += who.phase;
  const w = t * (moving ? 11 : 1.5), m = moving ? 1 : 0.14;
  const snap = S(t * 0.9) > 0.93 ? S(t * 70) * 0.25 : 0; // now and then, a shudder
  b.head.rotation.set(0.08 * S(t * 1.3) + snap, 0.2 * S(t * 0.7), 0.14 * S(t * 0.9) + snap);
  const k = who.creature;
  if (k === "spider") {
    for (let i = 0; i < 4; i++) for (const s of ["L", "R"]) {
      const p = w + i * Math.PI * 0.5 + (s === "L" ? 0 : Math.PI), side = s === "L" ? 1 : -1;
      b[`leg${i}${s}`].rotation.set(0.1 * m * S(p), 0.32 * m * S(p) * side, side * 0.26 * m * Math.max(0, C(p)));
      b[`shin${i}${s}`].rotation.z = -side * 0.2 * m * Math.max(0, C(p));
    }
    b.hips.position.y += 0.03 * S(w * 2) * m + 0.02 * S(t * 1.7);
    return;
  }
  if (k === "lurker") {
    b.chest.rotation.set(0.12 * m * S(w * 2), 0.22 * m * S(w), 0);
    b.armL.rotation.set(-0.5 * m * S(w), 0.35 * m * C(w), 0); b.armR.rotation.set(0.5 * m * S(w), 0.35 * m * C(w), 0);
    b.legL.rotation.x = 0.4 * m * S(w); b.legR.rotation.x = -0.4 * m * S(w);
    b.hips.position.y += 0.05 * m * A(S(w));
    b.head.rotation.z += 0.3 * S(t * 0.5);
    return;
  }
  if (k === "doll") { // never moves a limb. Only the head, and only in jerks.
    const tick = Math.floor(t * (moving ? 5 : 0.8)), r = (n) => S(tick * 12.9898 + n * 4.1);
    b.head.rotation.set(0.1 * r(1), 0.5 * r(2), 0.42 * r(3));
    b.hips.rotation.set(moving ? 0.13 : 0, 0, 0.03 * r(4));
    b.hips.position.y += moving ? 0.03 : 0;
    b.armL.rotation.set(moving ? -1.1 : -0.06, 0, 0); b.armR.rotation.set(moving ? -1.1 : -0.06, 0, 0);
    return;
  }
  if (k === "roach") {
    for (const [n, o] of [["arm", 0], ["mid", 2.1]]) for (const s of ["L", "R"]) {
      const side = s === "L" ? 1 : -1, p = t * (moving ? 13 : 3) + o + (s === "L" ? 0 : Math.PI);
      b[n + s].rotation.set((moving ? 0.35 : 0.12) * S(p), 0.15 * C(p) * side, 0);
      b[(n === "arm" ? "fore" : "midf") + s].rotation.x = (moving ? 0.4 : 0.16) * S(p * 1.3);
    }
    b.feelL.rotation.set(0.22 * S(t * 3.1), 0.2 * S(t * 2.3), 0.18 * S(t * 4.7)); b.feelR.rotation.set(0.22 * S(t * 2.7 + 1), 0.2 * S(t * 3.3), 0.18 * S(t * 4.1 + 2));
    b.legL.rotation.x = -0.45 * m * S(w); b.legR.rotation.x = 0.45 * m * S(w);
    b.shinL.rotation.x = 0.5 * m * Math.max(0, C(w)); b.shinR.rotation.x = 0.5 * m * Math.max(0, -C(w));
    b.hips.rotation.set(0.06 * m, 0.06 * m * S(w), 0.09 * m * S(w));
    b.head.rotation.set(0.1 * S(t * 5), 0.25 * S(t * 1.7), 0.12 * S(t * 2.9));
    return;
  }
  // The rest walk on two legs, each badly.
  const drag = k === "hunch" ? 0.35 : k === "gurgle" ? 0.28 : 0.55;
  b.legL.rotation.x = -drag * m * S(w); b.legR.rotation.x = drag * m * S(w);
  b.shinL.rotation.x = 0.6 * m * Math.max(0, C(w)); b.shinR.rotation.x = 0.6 * m * Math.max(0, -C(w));
  b.hips.position.y += 0.03 * m * A(C(w));
  b.hips.rotation.z = 0.07 * m * S(w);
  if (b.chest) b.chest.rotation.set(0.03 * S(t * 2.2), -0.12 * m * S(w), 0.05 * S(t * 0.8));
  if (k === "hunch") { b.armL.rotation.x = 0.5 * m * S(w); b.armR.rotation.x = -0.5 * m * S(w); b.neck.rotation.z = 0.35 * S(t * 0.6); }
  else if (k === "scarecrow") { // still hanging from a pole that isn't there
    b.hips.rotation.set(0.1 * m, 0.05 * S(t * 0.9), 0.1 * S(moving ? w * 0.5 : t * 0.8));
    b.chest.rotation.set(0.06, 0, 0.1 * S(t * 1.1));
    b.head.rotation.set(0.12, 0.25 * S(t * 0.6), 0.45 + 0.1 * S(t * 1.3));
    b.armL.rotation.set(0, 0, -0.25 + 0.12 * S(t * 1.3)); b.armR.rotation.set(0, 0, 0.25 + 0.12 * S(t * 1.5));
    b.foreL.rotation.z = -0.35 + 0.25 * S(w * 0.5 + 1); b.foreR.rotation.z = 0.35 + 0.25 * S(w * 0.5);
  } else if (k === "spiny") {
    b.chest.rotation.x = 0.2 + 0.05 * S(t * 2.6);
    b.neck.rotation.set(-0.15, 0, 0.4 * S(t * 0.8)); b.head.rotation.set(-0.1 + snap, 0.3 * S(t * 1.9), snap);
    b.armL.rotation.set(-0.5 + 0.35 * m * S(w), 0, 0.1); b.armR.rotation.set(-0.5 - 0.35 * m * S(w), 0, -0.1);
    b.foreL.rotation.x = b.foreR.rotation.x = -0.45;
  } else if (k === "reptile") {
    b.hips.rotation.x = 0.16; b.chest.rotation.x += 0.12; b.neck.rotation.x = -0.18;
    b.jaw.rotation.x = 0.12 + 0.24 * Math.max(0, S(t * (moving ? 6 : 1.4)));
    b.tail1.rotation.y = 0.3 * S(w * 0.5); b.tail2.rotation.y = 0.35 * S(w * 0.5 - 0.8); b.tail3.rotation.y = 0.4 * S(w * 0.5 - 1.6);
    b.armL.rotation.x = 0.4 * m * S(w) - 0.15; b.armR.rotation.x = -0.4 * m * S(w) - 0.15;
  } else if (k === "wendigo") {
    b.armL.rotation.set(-0.25 + 0.3 * m * S(w), 0, 0.12); b.armR.rotation.set(-0.25 - 0.3 * m * S(w), 0, -0.12);
    b.foreL.rotation.x = b.foreR.rotation.x = -0.35 - 0.1 * S(t * 1.6);
  } else if (k === "gurgle") {
    const breathe = 1 + 0.05 * S(t * 2.4);
    b.belly.scale.set(breathe, 1, breathe);
    b.armL.rotation.z = 0.1 + 0.05 * S(t * 2.4); b.armR.rotation.z = -b.armL.rotation.z;
  } else if (k === "flesh") {
    b.armL.rotation.set(-0.7 + 0.2 * S(w), 0, 0); b.armR.rotation.set(-0.45 - 0.2 * S(w), 0, 0);
    b.foreL.rotation.x = b.foreR.rotation.x = -0.6;
  }
}

export function poseTurned(who, t) {
  posePerson(who, "sit", t * 0.3);
  const b = who.bones;
  b.head.rotation.set(0.35 + 0.06 * S(t), 0.1, 0.42 + 0.05 * S(t * 0.7));
  b.chest.rotation.z = 0.12;
  who.act = "turned";
}
