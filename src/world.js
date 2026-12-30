// The train and everywhere it goes. The train sits still at the origin, pointing along +x;
// stations, tunnel and city slide past it.
import * as THREE from "three";
import { Kit, surface, plain, box, slab, rod, framed, sweep, arc, roundRect, painted } from "./kit.js";
import { halo } from "./cast.js";

export const CARS = { 1: 0, 2: -13.3 }; // middle of each car
export const HALL = { near: 2.15, far: 29.5 };
export const SEATS = [1.8, -1.85, 3.15, -3.2].flatMap((x) => [{ x, z: 1.02 }, { x: x + 0.1, z: -1.02 }]);
const HALF = 6, SIDE = 1.35, SILL = 2.0;
const PI = Math.PI;
const TYPE = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif';

export function makeWorld(scene) {
  const M = {
    tile: surface("tile", 1.25, { roughness: 0.38, bump: 1.1 }),
    concrete: surface("concrete", 2.4, { roughness: 0.72 }),
    hallFloor: surface("concrete", 2.4, { roughness: 0.34, color: 0xb8b4ac }),
    panel: surface("panel", 1.6, { roughness: 0.46, metalness: 0.15 }),
    panelDark: surface("panel", 1.3, { roughness: 0.5, metalness: 0.3, color: 0x4d5a58 }),
    floor: surface("floor", 1.1, { roughness: 0.55, bump: 1.4 }),
    cloth: surface("cloth", 0.85, { roughness: 0.95 }),
    tunnel: surface("tunnel", 4, { roughness: 0.75 }),
    chrome: plain(0xb9bcc0, 0.22, 0.95),
    brass: plain(0xb08a45, 0.35, 0.9),
    dark: plain(0x15171a, 0.55, 0.3),
    rubber: plain(0x0b0b0c, 0.85),
    red: plain(0x8f1714, 0.42, 0.1),
    yellow: plain(0xb98a14, 0.6),
    strap: plain(0xc7a14a, 0.45),
    glass: new THREE.MeshStandardMaterial({ color: 0x0c1412, roughness: 0.06, metalness: 0.4, transparent: true, opacity: 0.2, depthWrite: false }),
  };
  M.chrome.userData.noCast = M.strap.userData.noCast = true;
  const lit = (color, power) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const glow = { 1: lit(0xeaf4e4, 1.7), 2: lit(0xeaf4e4, 1.7) };
  for (const k in glow) glow[k].userData = { base: glow[k].color.clone(), noCast: true };
  const world = { M, cars: {}, doors: [], lamps: [], group: {} };

  // Adverts and notices -------------------------------------------------------------------------
  const ADS = [
    ["LAST LIGHT", "LOZENGES", "For throats that scream", "#7c1f1b", "#f0dfb4"], ["ODD BEHAVIOUR?", "It's probably fine.", "Check the eyes", "#123c3a", "#e9e2c6"],
    ["WIDOW'S WALK", "DENTAL", "We count them twice", "#d8d0b4", "#28324a"], ["LOST", "One conductor", "Answers to knocking", "#c99a2a", "#1c1610"],
    ["DON'T FEED", "THE PASSENGERS", "to anything", "#1b1b1f", "#d8533c"], ["EMBER STREET", "HEATING CO.", "One car at a time", "#b3431d", "#f6e4bd"],
    ["TRAVEL ALONE", "Tell no one", "Night line, stops 1-12", "#22304f", "#e4d9ba"], ["THISTLE END", "HOTEL", "Rooms mostly empty", "#3f5a38", "#efe6c4"],
  ];
  const adTex = painted(1024, 512, (x) => ADS.forEach(([a, b, c, bg, fg], i) => {
    const px = (i % 4) * 256, py = Math.floor(i / 4) * 256;
    x.fillStyle = bg; x.fillRect(px, py, 256, 256);
    x.fillStyle = fg; x.textAlign = "center";
    x.globalAlpha = 0.16; x.beginPath(); x.arc(px + 128 + (i % 3 - 1) * 60, py + 150, 92, 0, 7); x.fill(); x.globalAlpha = 1;
    x.strokeStyle = fg; x.lineWidth = 4; x.strokeRect(px + 12, py + 12, 232, 232);
    x.font = `800 41px ${TYPE}`; x.fillText(a, px + 128, py + 84, 214);
    x.font = `700 33px ${TYPE}`; x.fillText(b, px + 128, py + 138, 214);
    x.font = `500 21px ${TYPE}`; x.fillText(c, px + 128, py + 206, 208);
    for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(20,14,8,${Math.random() * 0.14})`; x.beginPath(); x.arc(px + Math.random() * 256, py + Math.random() * 256, Math.random() * 24, 0, 7); x.fill(); }
  }));
  M.ads = new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.5 });
  const ad = (i, w, h) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, cut = (1 - Math.min(1, h / w)) / 2;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 4) + uv.getX(k)) / 4, ((i < 4 ? 1 : 0) + cut + uv.getY(k) * (1 - cut * 2)) / 2);
    return g;
  };

  // Passenger cars --------------------------------------------------------------------------------
  function car(number) {
    const g = new THREE.Group(), kit = new Kit(), lights = new Kit();
    const windows = [1.68, 3.35, 5.02];
    for (const s of [1, -1]) for (const e of [1, -1]) {
      const wall = new THREE.Shape();
      wall.moveTo(0.74, 0); wall.lineTo(HALF, 0); wall.lineTo(HALF, SILL); wall.lineTo(0.74, SILL); wall.lineTo(0.74, 0);
      for (const w of windows) wall.holes.push(roundRect(1.34, 0.82, 0.12, w, 1.36, new THREE.Path()));
      kit.add(M.panel, slab(wall, 0.07, 0.018), [0, 0, s * (SIDE + 0.035)], [0, e > 0 ? 0 : PI, 0]);
      for (const w of windows) {
        kit.add(M.rubber, framed(1.36, 0.84, [[0, 0, 1.24, 0.72, 0.1]], 0.035, 0.008, 0.13), [e * w, 1.36, s * (SIDE + 0.02)]);
        kit.add(M.chrome, box(1.26, 0.022, 0.03, 0.006), [e * w, 1.56, s * (SIDE + 0.01)]);
        kit.add(M.glass, new THREE.PlaneGeometry(1.26, 0.74), [e * w, 1.36, s * (SIDE + 0.03)], [0, s > 0 ? PI : 0, 0]);
      }
      // Bench: a rounded cushion and back, drawn from the side and pulled along the car.
      const seat = new THREE.Shape();
      seat.moveTo(0, 0.3); seat.lineTo(0.47, 0.31); seat.quadraticCurveTo(0.53, 0.33, 0.52, 0.385); seat.quadraticCurveTo(0.5, 0.435, 0.42, 0.435);
      seat.lineTo(0.17, 0.41); seat.quadraticCurveTo(0.13, 0.42, 0.13, 0.48); seat.lineTo(0.09, 0.84); seat.quadraticCurveTo(0.07, 0.91, 0.02, 0.9); seat.lineTo(0, 0.3);
      for (const k of [0, 1, 2, 3]) kit.add(M.cloth, slab(seat, 1.06, 0.022, 6), [e * (1.62 + k * 1.09), 0, s * SIDE], [0, s > 0 ? PI / 2 : -PI / 2, 0]);
      kit.add(M.panelDark, box(4.36, 0.3, 0.36, 0.02), [e * 3.25, 0.15, s * (SIDE - 0.2)]);
      kit.add(M.dark, box(4.1, 0.09, 0.02, 0.005), [e * 3.25, 0.17, s * (SIDE - 0.39)]);
      // Draught screen and poles by the doors.
      kit.add(M.panelDark, box(0.04, 0.9, 0.5, 0.012), [e * 1.0, 0.47, s * (SIDE - 0.26)]);
      kit.add(M.glass, new THREE.PlaneGeometry(0.46, 0.62), [e * 1.0, 1.24, s * (SIDE - 0.26)], [0, PI / 2, 0]);
      kit.add(M.chrome, rod(0.019, 2.2), [e * 1.0, 1.1, s * (SIDE - 0.53)]);
      kit.add(M.chrome, rod(0.016, 0.5), [e * 1.0, 1.57, s * (SIDE - 0.27)], [PI / 2, 0, 0]);
      kit.add(M.chrome, rod(0.016, 5.1), [e * 3.4, 2.02, s * 0.72], [0, 0, PI / 2]);
      for (const x of [1.4, 3.4, 5.4]) kit.add(M.chrome, rod(0.01, 0.25, 6), [e * x, 2.14, s * 0.72]);
      for (let k = 0; k < 8; k++) {
        const x = e * (1.6 + k * 0.52), sway = ((k * 37) % 7 - 3) * 0.03;
        kit.add(M.rubber, box(0.028, 0.15, 0.008, 0.003), [x, 1.95, s * 0.72], [0, 0, sway]);
        kit.add(M.strap, new THREE.TorusGeometry(0.056, 0.011, 6, 14), [x + sway * 0.12, 1.825, s * 0.72], [0, PI / 2 + sway, 0]);
      }
      for (let k = 0; k < 4; k++) kit.add(M.ads, ad((k * 3 + (s > 0 ? 1 : 0) + (e > 0 ? 4 : 0) + number) % 8, 0.86, 0.28), [e * (1.35 + k * 1.2), 2.115, s * 1.2], [s * 0.62, s > 0 ? PI : 0, 0], true);
      for (const x of [1.7, 3.9]) {
        lights.add(glow[number], box(1.7, 0.035, 0.12, 0.015), [e * x, 2.362, s * 0.36]);
        kit.add(M.chrome, box(1.82, 0.03, 0.2, 0.012), [e * x, 2.385, s * 0.36]);
      }
    }
    const shell = [[SIDE + 0.02, SILL - 0.02], ...arc(0, SILL, SIDE, 0.42, 0.02, PI - 0.02, 18), [-SIDE - 0.02, SILL - 0.02]];
    kit.add(M.panel, sweep(shell, -HALF, HALF), [0, 0, 0], [0, PI / 2, 0]);
    kit.add(M.floor, new THREE.PlaneGeometry(HALF * 2, SIDE * 2.1), [0, 0, 0], [-PI / 2, 0, 0]);
    kit.add(M.panelDark, box(HALF * 2, 0.12, 0.03, 0.01), [0, 0.06, -SIDE + 0.0]);
    for (const s of [1, -1]) { // tread plate and header at each door
      kit.add(M.chrome, box(1.46, 0.02, 0.16, 0.006), [0, 0.008, s * (SIDE - 0.02)]);
      kit.add(M.panelDark, box(1.5, 0.2, 0.2, 0.03), [0, 2.06, s * (SIDE - 0.06)]);
      kit.add(M.red, box(0.16, 0.2, 0.05, 0.015), [0.9, 1.72, s * (SIDE - 0.02)]);
      kit.add(M.yellow, box(0.07, 0.03, 0.05, 0.008), [0.9, 1.71, s * (SIDE - 0.05)]);
    }
    for (const x of [-2.8, 2.8]) { // fire nozzles
      kit.add(M.red, new THREE.CylinderGeometry(0.05, 0.075, 0.07, 14), [x, 2.38, 0]);
      kit.add(M.brass, new THREE.CylinderGeometry(0.028, 0.05, 0.06, 12), [x, 2.32, 0]);
    }
    for (const e of [1, -1]) { // ends
      const end = new THREE.Shape();
      end.moveTo(-SIDE, 0); end.lineTo(-0.42, 0); end.lineTo(-0.42, 1.98); end.lineTo(0.42, 1.98); end.lineTo(0.42, 0); end.lineTo(SIDE, 0); end.lineTo(SIDE, SILL);
      end.absellipse(0, SILL, SIDE, 0.44, 0, PI, false); end.lineTo(-SIDE, 0);
      kit.add(M.panel, slab(end, 0.07, 0.015), [e * (HALF + 0.03), 0, 0], [0, PI / 2, 0]);
      kit.add(M.ads, ad((number * 2 + e + 3) % 8, 0.62, 0.62), [e * (HALF - 0.01), 1.35, e * 0.9], [0, -e * PI / 2, 0], true);
      kit.add(M.red, box(0.03, 0.5, 0.2, 0.02), [e * (HALF - 0.015), 0.7, -e * 0.75]);
      if (!(number === 1 && e === 1)) { // inner door, always shut
        kit.add(M.panelDark, framed(0.84, 1.98, [[0, 0.35, 0.5, 0.8]], 0.05, 0.012), [e * (HALF + 0.05), 0.99, 0], [0, PI / 2, 0]);
        kit.add(M.glass, new THREE.PlaneGeometry(0.5, 0.8), [e * (HALF + 0.03), 1.34, 0], [0, -e * PI / 2, 0]);
        kit.add(M.chrome, rod(0.012, 0.3), [e * (HALF - 0.0), 1.0, 0.31]);
      }
    }
    kit.build(g);
    lights.build(g, false);
    // Sliding doors on both sides. Only the platform side ever opens.
    const leaf = new Kit();
    leaf.add(M.panel, framed(0.74, 1.97, [[0, 0.32, 0.46, 0.92, 0.1]], 0.05, 0.014), [0, 0.985, 0]);
    leaf.add(M.rubber, framed(0.5, 0.96, [[0, 0, 0.44, 0.9, 0.09]], 0.056, 0.008, 0.11), [0, 1.305, 0]);
    leaf.add(M.glass, new THREE.PlaneGeometry(0.46, 0.92), [0, 1.305, 0], [0, PI, 0]);
    leaf.add(M.yellow, box(0.62, 0.05, 0.056, 0.006), [0, 0.62, 0]);
    for (const s of [1, -1]) for (const e of [1, -1]) {
      const d = leaf.build(new THREE.Group());
      const seal = new THREE.Mesh(box(0.024, 1.95, 0.06, 0.008), M.rubber);
      seal.position.set(-e * 0.362, 0.985, 0);
      d.add(seal);
      d.position.set(e * 0.37, 0, s * (SIDE + 0.035));
      g.add(d);
      if (s > 0) world.doors.push({ node: d, side: e });
    }
    g.position.x = CARS[number];
    scene.add(g);
    world.cars[number] = g;
  }
  car(1);
  car(2);

  // Cockpit -----------------------------------------------------------------------------------------
  const cab = new THREE.Group(), kit = new Kit();
  const X0 = 6.62, X1 = 9.25;
  kit.add(M.floor, new THREE.PlaneGeometry(X1 - 6, SIDE * 2), [(X1 + 6) / 2, 0, 0], [-PI / 2, 0, 0]);
  kit.add(M.panelDark, sweep([[SIDE, SILL - 0.02], ...arc(0, SILL, SIDE, 0.36, 0.02, PI - 0.02, 14), [-SIDE, SILL - 0.02]], X0, X1), [0, 0, 0], [0, PI / 2, 0]);
  for (const s of [1, -1]) {
    const wall = new THREE.Shape();
    wall.moveTo(X0, 0); wall.lineTo(X1, 0); wall.lineTo(X1, SILL); wall.lineTo(X0, SILL); wall.lineTo(X0, 0);
    wall.holes.push(roundRect(1.1, 0.75, 0.12, 8.2, 1.45, new THREE.Path()));
    kit.add(M.panelDark, slab(wall, 0.07, 0.015), [0, 0, s * (SIDE + 0.035)]);
    kit.add(M.rubber, framed(1.12, 0.77, [[0, 0, 1.0, 0.65, 0.1]], 0.04, 0.01, 0.13), [8.2, 1.45, s * (SIDE + 0.01)]);
    kit.add(M.glass, new THREE.PlaneGeometry(1.02, 0.68), [8.2, 1.45, s * (SIDE + 0.03)], [0, s > 0 ? PI : 0, 0]);
    // The short passage back to car 1.
    kit.add(M.rubber, box(0.62, 2.0, 0.05, 0.02), [6.33, 1.0, s * 0.47]);
  }
  kit.add(M.rubber, box(0.62, 0.05, 1.0, 0.02), [6.33, 2.0, 0]);
  const back = new THREE.Shape();
  back.moveTo(-SIDE, 0); back.lineTo(-0.42, 0); back.lineTo(-0.42, 1.96); back.lineTo(0.42, 1.96); back.lineTo(0.42, 0); back.lineTo(SIDE, 0); back.lineTo(SIDE, SILL);
  back.absellipse(0, SILL, SIDE, 0.38, 0, PI, false); back.lineTo(-SIDE, 0);
  kit.add(M.panelDark, slab(back, 0.06, 0.012), [X0 + 0.02, 0, 0], [0, PI / 2, 0]);
  // Front: two windscreens in a heavy frame.
  const front = new THREE.Shape();
  front.moveTo(-SIDE, 0); front.lineTo(SIDE, 0); front.lineTo(SIDE, SILL); front.absellipse(0, SILL, SIDE, 0.38, 0, PI, false); front.lineTo(-SIDE, 0);
  for (const s of [1, -1]) front.holes.push(roundRect(1.12, 0.86, 0.14, s * 0.63, 1.62, new THREE.Path()));
  kit.add(M.panelDark, slab(front, 0.09, 0.02), [X1, 0, 0], [0, PI / 2, 0]);
  for (const s of [1, -1]) {
    kit.add(M.rubber, framed(1.15, 0.89, [[0, 0, 1.04, 0.78, 0.12]], 0.05, 0.012, 0.15), [X1 - 0.04, 1.62, s * 0.63], [0, PI / 2, 0]);
    kit.add(M.glass, new THREE.PlaneGeometry(1.08, 0.82), [X1 - 0.02, 1.62, s * 0.63], [0, -PI / 2, 0]);
    kit.add(M.dark, box(0.012, 0.6, 0.02, 0.004), [X1 - 0.07, 1.46, s * 0.55], [s * 0.5, 0, 0]);
    kit.add(M.dark, box(0.5, 0.02, 0.4, 0.01), [X1 - 0.3, 2.08, s * 0.6], [0, 0, -0.35]); // sun visors
  }
  // The desk, drawn from the side.
  const desk = new THREE.Shape();
  desk.moveTo(8.52, 0); desk.lineTo(9.22, 0); desk.lineTo(9.22, 1.08); desk.lineTo(8.95, 1.08); desk.lineTo(8.28, 0.86); desk.quadraticCurveTo(8.22, 0.82, 8.27, 0.78); desk.lineTo(8.52, 0.72); desk.lineTo(8.52, 0);
  kit.add(M.panelDark, slab(desk, SIDE * 2 - 0.02, 0.02, 6), [0, 0, 0]);
  kit.add(M.chrome, rod(0.018, 2.5), [8.27, 0.8, 0], [PI / 2, 0, 0]);
  const slope = 0.318, onDesk = (x, z, lift = 0) => [x, 0.86 + (x - 8.28) * 0.328 + lift, z];
  const deck = (mat, geo, x, z, lift, turnY = 0) => kit.add(mat, geo, onDesk(x, z, lift), [0, turnY, slope]);
  deck(M.dark, box(0.34, 0.02, 2.3, 0.008), 8.5, 0, 0.012);
  // Levers, buttons and switches.
  for (const [z, mat] of [[-0.95, M.red], [-0.78, M.dark]]) {
    deck(M.dark, box(0.26, 0.05, 0.1, 0.015), 8.5, z, 0.03);
    kit.add(M.chrome, rod(0.012, 0.22), [8.47, 1.05, z], [0, 0, 0.35]);
    kit.add(mat, new THREE.SphereGeometry(0.034, 16, 12), [8.43, 1.165, z]);
  }
  for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) deck([M.red, M.yellow, M.chrome][(i * 2 + j) % 3], new THREE.CylinderGeometry(0.015, 0.018, 0.022, 14), 8.41 + i * 0.08, 0.62 + j * 0.085, 0.034);
  deck(M.brass, new THREE.CylinderGeometry(0.075, 0.08, 0.03, 26), 8.5, 0.42, 0.03);
  deck(M.red, new THREE.CylinderGeometry(0.055, 0.06, 0.05, 26), 8.5, 0.42, 0.055);
  // A mug, a radio handset on a coiled lead, and a stool.
  kit.add(plain(0xd9d2c0, 0.35), new THREE.LatheGeometry([[0, 0], [0.04, 0], [0.043, 0.01], [0.043, 0.1], [0.037, 0.1], [0.037, 0.015], [0, 0.015]].map((p) => new THREE.Vector2(...p)), 22), [9.05, 1.085, -1.12]);
  kit.add(plain(0xd9d2c0, 0.35), new THREE.TorusGeometry(0.028, 0.007, 8, 16), [9.05, 1.14, -1.065], [0, PI / 2, 0]);
  kit.add(M.dark, box(0.06, 0.2, 0.055, 0.018), [8.95, 1.5, 1.27]);
  const coil = new THREE.CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => new THREE.Vector3(8.95 + 0.012 * Math.cos(i * 1.6), 1.4 - i * 0.0055, 1.26 + 0.012 * Math.sin(i * 1.6))));
  kit.add(M.rubber, new THREE.TubeGeometry(coil, 150, 0.003, 5));
  kit.add(M.cloth, new THREE.CylinderGeometry(0.2, 0.19, 0.09, 24), [7.3, 0.6, -0.72]);
  kit.add(M.chrome, rod(0.03, 0.56), [7.3, 0.28, -0.72]);
  kit.add(M.dark, new THREE.CylinderGeometry(0.2, 0.22, 0.03, 24), [7.3, 0.02, -0.72]);
  kit.add(M.red, new THREE.CylinderGeometry(0.065, 0.065, 0.36, 18), [6.86, 0.55, 1.18]);
  // Overhead pipes and breaker box.
  for (const z of [-1.05, -0.96, 1.05]) kit.add(M.dark, rod(0.022, X1 - X0), [(X0 + X1) / 2, 2.13, z], [0, 0, PI / 2]);
  kit.add(M.dark, box(0.4, 0.5, 0.1, 0.02), [7.25, 1.4, SIDE - 0.05]);
  // The rule, taped where the conductor can't miss it.
  M.note = new THREE.MeshStandardMaterial({ roughness: 0.9, map: painted(256, 320, (x) => {
    x.fillStyle = "#e6dcbc"; x.fillRect(0, 0, 256, 320);
    x.fillStyle = "#2a211a"; x.textAlign = "center"; x.font = `800 36px ${TYPE}`; x.fillText("REMEMBER", 128, 52);
    x.font = `600 28px ${TYPE}`;
    ["People can", "ACT wrong.", "", "Creatures", "LOOK wrong."].forEach((l, i) => x.fillText(l, 128, 104 + i * 32));
    x.fillStyle = "#a01e18"; x.font = `800 30px ${TYPE}`; x.fillText("WATCH THE EYES", 128, 294);
  }) });
  kit.add(M.note, new THREE.PlaneGeometry(0.13, 0.163), [X1 - 0.052, 1.66, 0], [0, -PI / 2, 0], true);
  kit.build(cab);

  // Three monitors showing what the cameras see.
  world.screens = [];
  ["Platform", "Car1", "Car2"].forEach((view, i) => {
    const z = (i - 1) * 0.47, at = [8.93, 1.235, z];
    const m = new THREE.Group(), casing = new Kit();
    casing.add(M.dark, framed(0.44, 0.31, [[0, 0.008, 0.38, 0.235, 0.03]], 0.05, 0.012, 0.03));
    casing.add(M.dark, box(0.4, 0.27, 0.16, 0.04), [0, 0, -0.1]);
    casing.add(M.dark, box(0.12, 0.08, 0.1, 0.01), [0, -0.17, -0.08]);
    casing.build(m);
    const target = new THREE.WebGLRenderTarget(256, 160, { type: THREE.HalfFloatType });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.39, 0.245), new THREE.ShaderMaterial({
      uniforms: { map: { value: target.texture }, time: { value: 0 }, dead: { value: 0 } },
      vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
      fragmentShader: `varying vec2 u; uniform sampler2D map; uniform float time, dead;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.98,78.23))) * 43758.5); }
        void main(){ vec3 c = texture2D(map, u).rgb; float l = dot(c, vec3(.3,.6,.1));
          c = mix(vec3(l) * vec3(.75,1.1,.85), c, .45) * 1.5 + .012;
          c *= .75 + .25 * sin(u.y * 500.); c += .05 * h(floor(u * vec2(200.,130.)) + floor(time * 12.));
          c = mix(c, vec3(.012), dead);
          vec2 v = u - .5; c *= 1. - 1.4 * dot(v, v); gl_FragColor = vec4(c, 1.); }`,
    }));
    glass.position.set(0, 0.008, 0.008);
    glass.userData.view = view;
    m.add(glass);
    m.position.set(...at);
    m.lookAt(7.6, 1.62, z * 0.35);
    cab.add(m);
    world.screens.push({ view, target, mesh: glass });
  });
  // Dials with real needles.
  const dial = (label, z, ticks) => {
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.066, 32), new THREE.MeshStandardMaterial({ roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.22, map: painted(256, 256, (x) => {
      x.fillStyle = "#efe6cb"; x.fillRect(0, 0, 256, 256);
      x.translate(128, 128); x.strokeStyle = x.fillStyle = "#1d1814"; x.textAlign = "center";
      for (let i = 0; i <= ticks; i++) { const a = -2.2 + (4.4 * i) / ticks; x.save(); x.rotate(a); x.fillRect(i % 5 ? -2 : -4, -116, i % 5 ? 4 : 8, i % 5 ? 14 : 26); x.restore(); }
      x.strokeStyle = "#a51d17"; x.lineWidth = 12; x.beginPath(); x.arc(0, 0, 92, -2.2 - PI / 2, -1.2 - PI / 2); if (label === "POWER") x.stroke();
      x.font = `800 30px ${TYPE}`; x.fillText(label, 0, 62);
      x.setTransform(1, 0, 0, 1, 0, 0);
    }) }));
    face.material.emissiveMap = face.material.map;
    const g = new THREE.Group();
    const needle = new THREE.Mesh(new THREE.PlaneGeometry(0.005, 0.066).translate(0, 0.022, 0), new THREE.MeshBasicMaterial({ color: 0x9c1510 }));
    needle.position.z = 0.004;
    g.add(face, new THREE.Mesh(new THREE.TorusGeometry(0.069, 0.009, 10, 36), M.brass), needle);
    g.position.set(...onDesk(8.52, z, 0.05));
    g.lookAt(7.6, 1.7, z);
    cab.add(g);
    return needle;
  };
  world.needles = { power: dial("POWER", -0.36, 10), speed: dial("SPEED", -0.12, 12) };
  // Warning lamps on the desk.
  world.bulbs = ["doors", "cockpit", "fire", "blackout"].map((name, i) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.019, 14, 10), new THREE.MeshBasicMaterial());
    b.position.set(...onDesk(8.5, 0.09 + i * 0.065, 0.03));
    cab.add(b);
    return { name, mesh: b, on: new THREE.Color([0x3f8cff, 0xffb02a, 0xff5a1c, 0xff2018][i]).multiplyScalar(2.4), off: new THREE.Color(0x1a1512) };
  });
  const cabDoor = new THREE.Group();
  new Kit().add(M.red, framed(0.86, 1.94, [[0, 0.42, 0.36, 0.42, 0.06]], 0.07, 0.016), [0, 0.98, 0], [0, PI / 2, 0])
    .add(M.glass, new THREE.PlaneGeometry(0.38, 0.44), [0.01, 1.4, 0], [0, PI / 2, 0])
    .add(M.chrome, rod(0.016, 0.42), [0.075, 0.98, -0.3])
    .add(M.dark, box(0.1, 0.5, 0.03, 0.01), [0.0, 0.45, 0], [0, PI / 2, 0]).build(cabDoor);
  cabDoor.position.set(X0 + 0.1, 0, 0);
  cab.add(cabDoor);
  world.cabDoor = cabDoor;
  scene.add(cab);
  world.group.cab = cab;

  // Station ------------------------------------------------------------------------------------------
  const station = new THREE.Group(), st = new Kit();
  const EDGE = SIDE + 0.14, DEEP = 5.4, WIDE = 13, TOP = 3.3, W = 1.75;
  st.add(M.hallFloor, new THREE.PlaneGeometry(WIDE * 2, DEEP - EDGE), [0, -0.03, (DEEP + EDGE) / 2], [-PI / 2, 0, 0]);
  st.add(M.yellow, box(WIDE * 2, 0.012, 0.32, 0.003), [0, -0.025, EDGE + 0.34]);
  st.add(M.concrete, box(WIDE * 2, 0.9, 0.12, 0.02), [0, -0.48, EDGE + 0.05]);
  const archway = (w, wall, r) => [[w, 0], [w, wall], ...arc(0, wall, w, r, 0.12, PI - 0.12, 14), [-w, wall], [-w, 0]];
  const wall = new THREE.Shape();
  wall.moveTo(-WIDE, -0.05); wall.lineTo(-W, -0.05);
  for (const [x, y] of archway(W, 1.8, 0.95).reverse()) wall.lineTo(x, y);
  wall.lineTo(W, -0.05); wall.lineTo(WIDE, -0.05); wall.lineTo(WIDE, TOP); wall.lineTo(-WIDE, TOP); wall.lineTo(-WIDE, -0.05);
  st.add(M.tile, slab(wall, 0.2, 0.02), [0, 0, DEEP + 0.1]);
  st.add(M.concrete, new THREE.PlaneGeometry(WIDE * 2, DEEP - 0.2), [0, TOP, (DEEP + 0.2) / 2], [PI / 2, 0, 0]);
  for (const s of [1, -1]) {
    st.add(M.tile, box(0.25, TOP, DEEP - EDGE, 0.02), [s * WIDE, TOP / 2, (DEEP + EDGE) / 2]);
    for (const x of [3.6, 8.4]) {
      st.add(M.tile, box(0.46, TOP, 0.46, 0.03), [s * x, TOP / 2, 2.55]);
      st.add(M.dark, box(0.54, 0.18, 0.54, 0.02), [s * x, 0.06, 2.55]);
    }
    st.add(M.dark, rod(0.05, WIDE * 2), [0, TOP - 0.12, 4.1 + s * 0.12], [0, 0, PI / 2]);
    st.add(M.ads, ad(s > 0 ? 1 : 6, 1.15, 1.15), [s * 2.75, 1.55, DEEP - 0.025], [0, PI, 0], true);
    st.add(M.dark, framed(1.27, 1.27, [[0, 0, 1.14, 1.14, 0.01]], 0.05, 0.012), [s * 2.75, 1.55, DEEP - 0.02]);
    // Slatted bench and a bin.
    for (let k = 0; k < 5; k++) st.add(M.brass, box(1.5, 0.028, 0.075, 0.008), [s * 5.8, 0.44, DEEP - 0.62 + k * 0.095]);
    for (let k = 0; k < 3; k++) st.add(M.brass, box(1.5, 0.075, 0.028, 0.008), [s * 5.8, 0.58 + k * 0.12, DEEP - 0.12]);
    for (const x of [5.2, 6.4]) st.add(M.dark, box(0.05, 0.86, 0.48, 0.015), [s * x, 0.42, DEEP - 0.38]);
    st.add(M.dark, new THREE.CylinderGeometry(0.2, 0.17, 0.62, 20), [s * 2.15, 0.29, DEEP - 0.36]);
    st.add(M.chrome, new THREE.TorusGeometry(0.2, 0.018, 8, 26), [s * 2.15, 0.6, DEEP - 0.36], [PI / 2, 0, 0]);
  }
  // The hallway people come down.
  const FAR = HALL.far + 3.5, L = FAR - DEEP;
  st.add(M.tile, sweep(archway(W, 1.8, 0.95), DEEP, FAR));
  st.add(M.hallFloor, new THREE.PlaneGeometry(W * 2, L), [0, -0.03, DEEP + L / 2], [-PI / 2, 0, 0]);
  for (const s of [1, -1]) {
    st.add(M.dark, box(0.05, 0.16, L, 0.01), [s * (W - 0.02), 0.05, DEEP + L / 2]);
    st.add(M.brass, rod(0.02, L), [s * (W - 0.08), 0.95, DEEP + L / 2], [PI / 2, 0, 0]);
    st.add(M.dark, rod(0.045, L), [s * (W - 0.12), 2.12, DEEP + L / 2], [PI / 2, 0, 0]);
    st.add(M.red, rod(0.028, L), [s * (W - 0.1), 2.0, DEEP + L / 2], [PI / 2, 0, 0]);
    for (let k = 0; k < 5; k++) {
      const z = 8.4 + k * 4.4;
      st.add(M.ads, ad((k * 2 + (s > 0 ? 0 : 5)) % 8, 0.8, 0.8), [s * (W - 0.035), 1.42, z], [0, -s * PI / 2, 0], true);
      st.add(M.dark, framed(0.9, 0.9, [[0, 0, 0.79, 0.79, 0.01]], 0.04, 0.01), [s * (W - 0.03), 1.42, z], [0, PI / 2, 0]);
    }
  }
  for (let z = DEEP + 0.15; z < FAR; z += 4.4) { // ribs
    const outer = archway(W, 1.8, 0.95), inner = archway(W - 0.09, 1.78, 0.88), rib = new THREE.Shape();
    outer.forEach(([x, y], i) => (i ? rib.lineTo(x, y) : rib.moveTo(x, y)));
    inner.reverse().forEach(([x, y]) => rib.lineTo(x, y));
    st.add(M.concrete, slab(rib, 0.2, 0.012), [0, 0, z]);
  }
  for (let k = 0; k < 7; k++) st.add(M.concrete, box(W * 2, 0.17, 0.34, 0.015), [0, 0.05 + k * 0.17, FAR - 2.2 + k * 0.3]); // stairs up into the dark
  st.build(station);
  const puddle = plain(0x090b0c, 0.05, 0.2, { transparent: true, opacity: 0.72 });
  for (const [x, z, r] of [[0.7, 7.6, 0.6], [-0.8, 12.6, 0.75], [0.5, 18.5, 0.9], [-0.4, 3.6, 0.5]]) {
    const shape = new THREE.Shape(Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * PI * 2, k = r * (0.72 + 0.25 * Math.sin(a * 2 + x * 9) + 0.12 * Math.sin(a * 5 + z)); return new THREE.Vector2(k * Math.cos(a), k * 1.5 * Math.sin(a)); }));
    const p = new THREE.Mesh(new THREE.ShapeGeometry(shape), puddle);
    p.rotation.x = -PI / 2;
    p.position.set(x, -0.022, z);
    p.receiveShadow = true;
    station.add(p);
  }
  for (const z of [3.4, 7.6, 12, 16.4, 20.8, 25.2, 29.6]) { // lamps, each its own so it can die alone
    const material = lit(0xf2efd0, 1);
    const y = z < DEEP ? TOP - 0.1 : 2.56, g = new THREE.Group();
    const tube = new THREE.Mesh(box(z < DEEP ? 1.5 : 0.8, 0.05, 0.1, 0.02), material);
    const shade = new THREE.Mesh(box(z < DEEP ? 1.62 : 0.92, 0.06, 0.2, 0.02), M.dark);
    shade.position.y = 0.05;
    const h = halo(0xe8e6c4, 1.5);
    h.position.y = -0.06;
    g.add(tube, shade, h);
    g.position.set(0, y, z);
    station.add(g);
    world.lamps.push({ z, material, halo: h, level: 1, seed: Math.random() * 99 });
  }
  const signTex = painted(1024, 160, () => {});
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.42), new THREE.MeshBasicMaterial({ map: signTex, color: 0xb8b8b0 }));
  sign.position.set(0, 3.0, DEEP - 0.03);
  sign.rotation.y = PI;
  station.add(sign);
  const exit = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.2), new THREE.MeshBasicMaterial({ map: painted(256, 72, (x) => {
    x.fillStyle = "#0c5a37"; x.fillRect(0, 0, 256, 72); x.fillStyle = "#e9ffe9"; x.font = `800 48px ${TYPE}`; x.textAlign = "center"; x.fillText("WAY OUT", 128, 53);
  }) }));
  exit.position.set(0, 2.3, FAR - 2.6);
  exit.rotation.y = PI;
  station.add(exit);
  // Tunnel wall either side of the platform, so the station slides in as one piece.
  const wing = new Kit();
  for (const s of [1, -1]) wing.add(M.tunnel, new THREE.PlaneGeometry(60, 5), [s * (WIDE + 30), 1.4, SIDE + 0.75], [0, PI, 0]);
  wing.build(station);
  scene.add(station);
  world.group.station = station;
  world.setSign = (name, mood) => {
    signTex.redraw((x, w, h) => {
      x.fillStyle = "#0f2c2a"; x.fillRect(0, 0, w, h);
      x.strokeStyle = "#d9cfa8"; x.lineWidth = 6; x.strokeRect(12, 12, w - 24, h - 24);
      x.fillStyle = "#efe7c6"; x.textAlign = "center"; x.font = `800 98px ${TYPE}`; x.fillText(name.toUpperCase(), w / 2, 115, w - 90);
    });
    world.mood = mood;
  };
  world.setSign("Last Light", "Bright");

  // Tunnel --------------------------------------------------------------------------------------------
  const tunnel = new THREE.Group();
  const scroll = [];
  const tunnelWall = (len, h, at, turn) => {
    const m = M.tunnel.clone();
    m.map = M.tunnel.map.clone(); m.normalMap = M.tunnel.normalMap.clone();
    m.map.repeat.set(len / 4, h / 5); m.normalMap.repeat.copy(m.map.repeat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, h), m);
    mesh.position.set(...at); mesh.rotation.set(...turn);
    scroll.push([m, turn[1] === PI ? -1 : 1]);
    return mesh;
  };
  const leftWall = tunnelWall(150, 5, [40, 1.4, -SIDE - 0.75], [0, 0, 0]);
  const rightWall = tunnelWall(150, 5, [40, 1.4, SIDE + 0.75], [0, PI, 0]);
  const roof = tunnelWall(150, 4.4, [40, 3.55, 0], [PI / 2, 0, 0]);
  tunnel.add(leftWall, rightWall, roof);
  const ringGeo = new Kit();
  ringGeo.add(M.concrete, sweep([[2.1, -1.1], [2.1, 2.4], ...arc(0, 2.4, 2.1, 1.1, 0.1, PI - 0.1, 10), [-2.1, 2.4], [-2.1, -1.1]], 0, 0.35), [0, 0, 0], [0, PI / 2, 0]);
  const rings = [], lampGlow = lit(0xffb765, 3);
  for (let i = 0; i < 12; i++) {
    const r = ringGeo.build(new THREE.Group(), false);
    for (const s of [1, -1]) {
      const bulb = new THREE.Mesh(box(0.34, 0.11, 0.05, 0.02), lampGlow), h = halo(0xffa14a, 1.3);
      bulb.position.set(0, 2.0, s * (SIDE + 0.7)); h.position.set(0, 2.0, s * (SIDE + 0.55));
      r.add(bulb, h);
    }
    tunnel.add(r);
    rings.push(r);
  }
  // Track ahead of the cab.
  const track = new THREE.Group(), rail = new Kit(), sleepers = [];
  rail.add(M.concrete, new THREE.PlaneGeometry(150, 9), [75 + X1 - 4, -1.1, 0], [-PI / 2, 0, 0]);
  for (const s of [1, -1]) rail.add(M.chrome, box(140, 0.12, 0.07, 0.015), [70 + X1, -0.94, s * 0.72]);
  rail.build(track);
  const beam = new THREE.InstancedMesh(box(0.24, 0.1, 2.3, 0.02), plain(0x2b221b, 0.9), 70);
  track.add(beam);
  scene.add(tunnel, track);

  // Night city -------------------------------------------------------------------------------------------
  const city = new THREE.Group();
  const winTex = painted(256, 512, (x) => {
    x.fillStyle = "#05070c"; x.fillRect(0, 0, 256, 512);
    for (let r = 0; r < 32; r++) for (let c = 0; c < 12; c++) {
      const k = Math.random();
      x.fillStyle = k < 0.13 ? "#ffd58a" : k < 0.18 ? "#a9d4ff" : k < 0.34 ? "#5b4524" : "#0c1018";
      x.fillRect(c * 21.3 + 5, r * 16 + 4, 12, 8);
    }
  });
  winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
  winTex.repeat.set(1.5, 1.7);
  const COUNT = 90, blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ map: winTex, fog: false }), COUNT);
  blocks.frustumCulled = false;
  const lots = Array.from({ length: COUNT }, (_, i) => {
    const s = i % 2 ? 1 : -1, near = Math.random();
    return { x: Math.random() * 260 - 90, z: s * (16 + near * near * 75), w: 7 + Math.random() * 9, h: 8 + Math.random() * 30 + near * 16, shade: 1.5 - near };
  });
  lots.forEach((b, i) => blocks.setColorAt(i, new THREE.Color().setScalar(b.shade)));
  const sky = new THREE.Mesh(new THREE.SphereGeometry(190, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
    vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: `varying vec3 d; float h(vec3 p){ return fract(sin(dot(p, vec3(12.98,78.2,37.7))) * 43758.5); }
      void main(){ float y = max(d.y, 0.); vec3 c = mix(vec3(.085,.05,.06), vec3(.006,.009,.022), smoothstep(0., .45, y));
        c += step(.9985, h(floor(d * 130.))) * .5 * smoothstep(.1, .4, y);
        float m = distance(normalize(d), normalize(vec3(.75,.34,-.55))); c += smoothstep(.05,.045,m) * vec3(.95,.88,.7) + .05 * exp(-m * 5.) * vec3(1.,.8,.6);
        gl_FragColor = vec4(c, 1.); }` }));
  const rails = new Kit();
  for (const s of [1, -1]) { rails.add(M.dark, box(200, 0.06, 0.06, 0.01), [45, 0.15, s * 2.5]); rails.add(M.concrete, box(200, 0.7, 0.2, 0.02), [45, -0.6, s * 2.5]); }
  rails.build(city, false);
  const posts = Array.from({ length: 16 }, () => { const p = new THREE.Mesh(box(0.09, 4.6, 0.09, 0.01), M.dark); city.add(p); return p; });
  city.add(blocks, sky);
  city.visible = false;
  scene.add(city);
  world.group.tunnel = tunnel;
  world.group.city = city;

  // Lights. A fixed handful, moved to wherever is being looked at, so shaders never recompile.
  const hemi = new THREE.HemisphereLight(0xbfd0d8, 0x2a211a, 0.35);
  const spot = new THREE.SpotLight(0xffffff, 0, 14, 1.15, 0.7, 1.4);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0006;
  spot.shadow.normalBias = 0.02;
  spot.shadow.camera.near = 0.2;
  const points = Array.from({ length: 4 }, () => new THREE.PointLight(0xffffff, 0, 12, 1.6));
  scene.add(hemi, spot, spot.target, ...points);
  const env = painted(256, 128, (x) => {
    x.fillStyle = "#101312"; x.fillRect(0, 0, 256, 128);
    x.fillStyle = "#cfd8cc"; for (const c of [30, 94, 158, 222]) x.fillRect(c - 18, 18, 36, 7);
    x.fillStyle = "#2a2420"; x.fillRect(0, 84, 256, 44);
  });
  env.mapping = THREE.EquirectangularReflectionMapping;
  world.env = env;
  scene.fog = new THREE.FogExp2(0x070a0a, 0.03);
  const set = (l, x, y, z, color, power, range = 12) => { l.position.set(x, y, z); l.color.set(color); l.intensity = Math.max(0, power); l.distance = range; };

  const MOOD = { Bright: ["#e6ecd2", 1], Dim: ["#e8b878", 0.62], Emergency: ["#ff5a3c", 0.7] };
  // ctx: { power 0..1 (lights), t, burn {1,2}, flash (passing tunnel lamp 0..1), scare }
  world.light = (view, ctx) => {
    const { t, power, burn, flash } = ctx;
    const dead = 1 - power, flick = Math.sin(t * 31) * Math.sin(t * 17) > 0.86 ? 0.55 : 1;
    const strength = power * flick;
    const warm = "#ff9c4a";
    for (const n of [1, 2]) glow[n].color.copy(glow[n].userData.base).multiplyScalar(0.03 + 0.97 * strength);
    if (view === "Car1" || view === "Car2") {
      const n = view === "Car1" ? 1 : 2, x = CARS[n], f = burn[n];
      const fire = f * (0.75 + 0.25 * Math.sin(t * 23) * Math.sin(t * 13));
      hemi.intensity = 0.32 * strength + 0.05 + fire * 0.4;
      scene.fog.density = 0.02;
      spot.position.set(x + 0.4, 2.3, 0); spot.target.position.set(x - 2.4, 0, 0.05);
      spot.color.set(fire > 0.05 ? warm : dead > 0.5 ? "#ff2a1a" : "#f2f5e0"); spot.intensity = 32 * strength + fire * 80 + dead * 3; spot.angle = 1.3; spot.distance = 14;
      set(points[0], x - 4, 2.15, 0, fire > 0.05 ? warm : "#eef4e4", 7 * strength + fire * 40, 8);
      set(points[1], x + 3.4, 2.15, 0, fire > 0.05 ? warm : "#eef4e4", 7 * strength + fire * 40, 8);
      set(points[2], x + 1.5, 1.6, 2.1, "#ffa85a", flash * 14, 7);
      set(points[3], x - 1.5, 1.6, -2.1, dead > 0.5 ? "#ff2010" : "#ffa85a", flash * 14 + dead * 1.5, 7);
    } else if (view === "Platform") {
      const [color, level] = MOOD[world.mood];
      hemi.intensity = 0.2 + 0.2 * level;
      scene.fog.density = 0.045;
      const L = world.lamps;
      spot.position.set(0.5, 3.1, 1.75); spot.target.position.set(-0.1, 0, 4.2);
      spot.color.set(color); spot.intensity = 44 * level * L[0].level; spot.angle = 1.2; spot.distance = 14;
      set(points[0], 0, 2.35, 7.6, color, 22 * level * L[1].level, 9);
      set(points[1], 0, 2.35, 14, color, 26 * level * (L[2].level + L[3].level) / 2, 11);
      set(points[2], 0, 2.3, 23, color, 34 * level * (L[4].level + L[5].level) / 2, 13);
      set(points[3], 0.1, 1.9, 0.35, dead > 0.5 ? "#ff2414" : "#e8f0dc", 10 * strength + dead * 2 + flash * 6, 9);
      for (const l of L) { l.material.color.set(color).multiplyScalar(0.03 + 1.9 * l.level * level); l.halo.material.opacity = 0.8 * l.level * level; l.halo.material.color.set(color); }
    } else {
      hemi.intensity = 0.16 + 0.12 * strength;
      scene.fog.density = 0.026;
      spot.position.set(7.35, 2.15, 0.25); spot.target.position.set(8.7, 0.8, 0);
      spot.color.set(dead > 0.5 ? "#ff2a1a" : "#ffcf98"); spot.intensity = 7 * strength + dead * 3; spot.angle = 1.25; spot.distance = 8;
      const f = burn[1];
      set(points[0], 4.2, 2.05, 0, f > 0.05 ? warm : "#eaf2e0", 8 * strength + f * 60, 9);
      set(points[1], 8.6, 1.5, 0, dead > 0.5 ? "#ff3018" : "#9fd8bc", 0.55 * strength + dead * 0.5, 3);
      set(points[2], 14, 1.2, 0, "#fff0cf", 46, 26); // headlamps
      set(points[3], 8.2, 2.0, 2.2, "#ffa85a", flash * 6, 5);
    }
  };

  // Moves everything outside. `phase`: how the ride is going.
  let travelled = 0;
  const M4 = new THREE.Matrix4();
  world.travel = (dt, speed, offset, inCity) => {
    travelled += speed * dt;
    station.visible = Math.abs(offset) < 44 && !inCity;
    station.position.x = offset;
    rightWall.visible = !station.visible;
    tunnel.visible = !inCity;
    city.visible = inCity;
    if (tunnel.visible) {
      for (const [m, s] of scroll) { m.map.offset.x = m.normalMap.offset.x = (s * travelled) / 4 % 1; }
      rings.forEach((r, i) => {
        const x = (((i * 9 - travelled) % 108) + 108) % 108 - 24;
        r.position.x = x;
        r.visible = !(station.visible && Math.abs(x - offset) < 14.5);
      });
    }
    if (inCity) {
      lots.forEach((b, i) => {
        const x = (((b.x - travelled) % 260) + 260) % 260 - 90;
        M4.makeScale(b.w, b.h, b.w).setPosition(x, b.h / 2 - 12, b.z);
        blocks.setMatrixAt(i, M4);
      });
      blocks.instanceMatrix.needsUpdate = true;
      posts.forEach((p, i) => p.position.set((((i * 12 - travelled) % 96) + 96) % 96 - 24, 1.4, i % 2 ? 2.9 : -2.9));
    }
    for (let i = 0; i < 70; i++) beam.setMatrixAt(i, M4.makeTranslation((((i * 0.75 - travelled) % 52.5) + 52.5) % 52.5 + X1, -1.04, 0));
    beam.instanceMatrix.needsUpdate = true;
    // How close the nearest tunnel lamp is to the window, for light sweeping through the car.
    const near = (((travelled + 4) % 9) + 9) % 9;
    return speed < 0.5 || inCity ? 0 : Math.max(0, 1 - Math.abs(near - 4.5) / 1.6) * Math.min(1, speed / 6);
  };
  world.setDoors = (shut) => { for (const d of world.doors) d.node.position.x = d.side * (0.37 + 0.7 * (1 - shut)); };
  // Only the platform camera needs the station lit; only cars being looked at need drawing.
  world.show = (view) => {
    world.cars[1].visible = view !== "Car2";
    world.cars[2].visible = view === "Car2";
    cab.visible = view === "Cockpit";
    track.visible = view === "Cockpit";
  };
  return world;
}

export const CAMERAS = {
  Platform: { at: [0.3, 1.74, -1.2], to: [-0.04, 1.2, 6], fov: 54 },
  Car1: { at: [5.8, 2.12, 0.1], to: [-0.6, 0.42, -0.02], fov: 62 },
  Car2: { at: [CARS[2] + 5.8, 2.12, 0.1], to: [CARS[2] - 0.6, 0.42, -0.02], fov: 62 },
  Cockpit: { at: [7.62, 1.56, 0], fov: 62 },
};
