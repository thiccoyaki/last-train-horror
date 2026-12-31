// Puts everyone in the rules on screen: walking up the hallway, taking seats, being odd.
import * as THREE from "three";
import { Config } from "./config.js";
import * as Cast from "./cast.js";
import { CARS, HALL, SEATS } from "./world.js";
import { speak } from "./lore.js";

const PI = Math.PI;
const mix = (a, b, t) => a + (b - a) * t;
const WALK_IN = 1.7;

export function makeVisitors(scene, world) {
  const figures = new Map();
  const leaving = []; // people on their way out who the rules have already forgotten
  let flash = 3;
  const v = { figures, haunted: [], growls: [], spoke: [] };

  const place = (who, x, z, face) => { who.root.position.set(x, who.lift || 0, z); who.root.rotation.y = face; };
  const free = (car) => {
    const taken = new Set([...figures.values()].filter((f) => f.car === car && !f.creature).map((f) => f.seat));
    for (let i = 0; i < SEATS.length; i++) if (!taken.has(i)) return i;
    return 0;
  };
  function build(p, salt = 0) {
    if (p.turned) return Object.assign(Cast.makeCreature("turned"), { zombie: true });
    if (p.monster) return Cast.makeCreature(p.kind);
    return Cast.makePerson(p.id * 31 + v.seed + salt * 977, { oddity: p.oddity, disguised: p.kind !== "Human" });
  }
  function put(p, who) {
    const old = figures.get(p.id);
    if (old) {
      for (const k of ["car", "seat", "since", "fromX", "fromZ"]) who[k] = old[k];
      who.root.position.copy(old.root.position);
      Cast.dispose(old);
    } else Object.assign(who, { car: 0, seat: 0, since: -9, fromX: 0, fromZ: 0 });
    who.id = p.id;
    who.nextLine = 0; who.nextShift = v.now + 8; who.twitchAt = v.now + 1; who.line = "";
    (who.car ? scene : world.group.station).add(who.root);
    figures.set(p.id, who);
    return who;
  }

  v.begin = (difficulty) => { v.clear(); v.taken = null; v.seed = Math.floor(Math.random() * 1e6); flash = Config.Difficulty[difficulty].flash; };
  v.clear = () => {
    for (const f of figures.values()) Cast.dispose(f);
    for (const l of leaving) Cast.dispose(l.who);
    figures.clear();
    leaving.length = 0;
  };
  v.remove = (id, how) => {
    const who = figures.get(id);
    if (!who) return;
    figures.delete(id);
    if (how) leaving.push({ who, how, t: 0, x: who.root.position.x, z: who.root.position.z, wait: how === "home" ? (id % 6) * 0.55 : 0 });
    else Cast.dispose(who);
  };
  v.home = (id) => {
    const who = figures.get(id);
    if (!who) return;
    world.group.station.add(who.root);
    who.root.position.set((id % 2 ? 0.35 : -0.35), 0, 1.2);
    v.remove(id, "home");
  };
  v.turn = (p) => put(p, build(p));
  v.transform = (p) => put(p, build(p));

  function onPlatform(who, p, t, dt) {
    let at = Math.min(1, Math.max(0, p.at)), moving = p.at < 1;
    if (who.creature && p.sprinting) who.rushing = moving;
    else if (who.creature) {
      if (p.runner && p.windup < Config.Shift.windup) moving = false; // dead still, just before it runs
      // Monsters come in rushes: dead still, then suddenly closer. Never ahead of the rules.
      const steps = at * 9, rush = Math.min(1, Math.max(0, ((steps % 1) - 0.5) / 0.5));
      moving = moving && rush > 0;
      at = at >= 1 ? 1 : Math.min(at, (Math.floor(steps) + rush * rush * (3 - 2 * rush)) / 9);
      if (moving && !who.rushing) v.growls.push({ kind: who.creature, near: at });
      who.rushing = moving;
    }
    if (who.creature) { // glide between the two ways of moving, and never get ahead of the rules
      who.shown = who.shown === undefined ? at : Math.min(Math.max(0, p.at), who.shown + Math.max(0, at - who.shown) * Math.min(1, dt * 14));
      at = who.shown;
    }
    const z = mix(HALL.far, HALL.near + (who.creature === "spider" ? 0.45 : who.creature === "reptile" ? 0.35 : 0), at);
    const lane = ["spider", "scarecrow", "roach"].includes(who.creature) && !v.crowded ? 0 : (p.id % 2 ? 1 : -1) * (who.creature && v.crowded ? 0.56 : 0.36);
    place(who, lane, z, PI);
    if (who.creature) { Cast.poseCreature(who, moving, t * (p.sprinting ? 1.7 : 1)); v.haunted.push(z); }
    else {
      Cast.posePerson(who, moving ? "walk" : p.oddity === "Dance" ? "dance" : "idle", t * (moving ? 1.35 : 1));
      if (p.oddity === "Wall" && !moving) who.root.rotation.y = 0;
      if (p.oddity) Cast.quirk(who, p.oddity, t);
      twitch(who, p, t);
    }
    return z;
  }
  function twitch(who, p, t) {
    if (p.kind !== "Twitcher") return;
    if (t > who.twitchAt) who.twitchAt = t + 1.4 + Math.random() * 1.6;
    if (who.twitchAt - t < 0.6) Cast.quirk(who, "Twitch", t);
  }
  function inCar(who, p, t, hunt) {
    const seat = SEATS[who.seat], cx = CARS[who.car], side = Math.sign(seat.z);
    const aisle = who.creature ? 0 : side * 0.28;
    if (p.rush) { // the other car's on fire, and it wants yours
      if (who.rushX === undefined) { who.rushX = p.rush.from === 2 ? -5.8 : who.root.position.x; who.rushZ = p.rush.from === 2 ? 0 : who.root.position.z; if (p.rush.from === 2) Cast.unsettle(who); }
      const go = Math.min(1, p.rush.time / Config.Burn.reach[p.rush.from]), beat = go >= 1;
      const row = (p.id % 3) - 1;
      who.step = "rush";
      place(who, mix(who.rushX, 5.72 - Math.abs(row) * 0.3 + (beat ? 0.07 * Math.sin(t * 17 + p.id) : 0), go), mix(who.rushZ, row * 0.24, Math.min(1, go * 3)), PI / 2);
      who.creature ? Cast.poseCreature(who, true, t * 1.7) : Cast.posePerson(who, "run", t * (beat ? 0.6 : 1));
      return;
    }
    if (who.rushX !== undefined) { // gave up on the door: back down the car
      who.rushX = undefined;
      who.since = t; who.fromX = who.root.position.x; who.fromZ = who.root.position.z;
    }
    const k = (t - who.since) / WALK_IN;
    who.step = k < 1 ? "in" : "seat";
    if (k < 1) {
      const x = mix(who.fromX, cx + seat.x, k), z = mix(who.fromZ, aisle, Math.min(1, k * 2.2));
      place(who, x, z, Math.atan2(cx + seat.x - who.fromX, k < 0.4 ? aisle - who.fromZ : 0));
      who.creature ? Cast.poseCreature(who, true, t) : Cast.posePerson(who, "walk", t * 1.35);
      return;
    }
    if (who.zombie) { place(who, cx + seat.x, seat.z, side > 0 ? PI : 0); Cast.poseTurned(who, t); return; }
    if (who.creature) {
      if (hunt >= 0) { // coming for the cockpit
        who.step = "hunt";
        const close = Math.min(1, hunt / (Config.Feeding.grace - 0.6));
        place(who, mix(1, 5.75 + 0.06 * Math.sin(t * 9), close), 0.05 * Math.sin(t * 3), PI / 2);
        Cast.poseCreature(who, close < 1 || Math.sin(t * 5) > 0.2, t);
        return;
      }
      // Monsters don't sit. They pace the aisle, facing whoever's watching.
      const x = cx + seat.x + Math.sin(t * 0.5 + p.id) * 0.9;
      place(who, x, 0, PI / 2 + 0.25 * Math.sin(t * 0.7));
      Cast.poseCreature(who, Math.abs(Math.cos(t * 0.5 + p.id)) > 0.45, t);
      return;
    }
    const o = p.oddity;
    if (p.kind === "Starer") {
      const s = who.size * (1 + p.eaten * 0.14);
      who.root.scale.setScalar(s);
      place(who, cx + seat.x, aisle, 0);
      who.root.rotation.y = Math.atan2(cx + 5.8 - who.root.position.x, 0.1 - aisle);
      Cast.posePerson(who, "idle", 0);
      who.bones.head.rotation.set(0.1, 0, 0);
    } else if (o === "Dance") { place(who, cx + seat.x, aisle, PI / 2 - 0.3 * side); Cast.posePerson(who, "dance", t); }
    else if (o === "Wall") { place(who, cx + seat.x - 0.42, side * 0.68, side > 0 ? 0 : PI); Cast.posePerson(who, "idle", t); who.bones.head.rotation.set(0.1, 0, 0); }
    else if (o === "Umbrella") { place(who, cx + seat.x, side * 0.4, PI / 2); Cast.posePerson(who, "idle", t); Cast.quirk(who, o, t); }
    else {
      place(who, cx + seat.x, seat.z, side > 0 ? PI : 0);
      Cast.posePerson(who, "sit", t);
      if (o) Cast.quirk(who, o, t);
      twitch(who, p, t);
    }
    if (p.kind === "Glutton") { const s = 1 + p.eaten * 0.75; who.bones.belly.scale.set(s, 1 + p.eaten * 0.25, s); }
  }

  v.update = (state, t, dt) => {
    v.now = t;
    v.haunted.length = 0;
    v.growls.length = 0;
    v.spoke.length = 0;
    v.crowded = state.people.filter((p) => p.car === 0 && p.kind !== "Human").length > 1;
    let hunter = null;
    if (state.hunting) hunter = state.people.find((p) => p.car && p.monster) || state.people.find((p) => p.car && p.kind !== "Human");
    v.hunter = hunter;
    for (const p of state.people) {
      if (p.id === v.taken) continue; // it's in the cockpit now
      let who = figures.get(p.id);
      if (!who && p.car === 0 && p.delay > 0) continue;
      if (!who) who = put(p, build(p));
      if (p.kind === "Shifter" && !p.monster && p.car && t > who.nextShift) {
        who = put(p, build(p, Math.ceil(Math.random() * 900)));
        who.nextShift = t + 9 + Math.random() * 5;
      }
      if (hunter === p && !p.rush && !who.creature) who = put({ ...p, monster: true }, build({ ...p, monster: true }));
      if (p.car !== who.car) {
        const boarding = who.car === 0;
        who.seat = free(p.car);
        who.car = p.car;
        who.since = t;
        who.fromX = boarding ? CARS[p.car] + who.root.position.x : CARS[p.car] + (p.car === 1 ? -5.6 : 5.6);
        who.fromZ = boarding ? who.root.position.z : 0;
        if (boarding && p.car === 2) { who.fromX = CARS[2] + 5.6; who.fromZ = 0; }
        scene.add(who.root);
        if (!boarding) Cast.unsettle(who);
      }
      who.step = "";
      if (p.car === 0) onPlatform(who, p, t, dt);
      else inCar(who, p, t, hunter === p ? state.hunt : -1);
      Cast.settle(who, who.step, dt, p.car !== 0);
      // The disguised can't keep it up for long. Same rhythm for all of them.
      if (who.glow.length) { const lit = !!p.rush || (t + p.id * 0.7) % flash < 0.8; // no pretending while it's running at you
        for (const g of who.glow) g.visible = lit; }
      if (["Mutter", "Laugh", "Hum"].includes(p.oddity) && !p.turned && t > who.nextLine) {
        who.line = who.line ? "" : speak(p.oddity);
        if (who.line) v.spoke.push(p.id);
        who.nextLine = t + 2 + Math.random() * 2;
      }
      else if (who.line && t > who.nextLine && !p.oddity) who.line = "";
      who.shownIn = hunter === p ? 1 : p.car;
    }
    for (let i = leaving.length - 1; i >= 0; i--) {
      const l = leaving[i], w = l.who;
      l.t += dt;
      const k = Math.max(0, l.t - l.wait);
      w.shownIn = 0;
      if (l.how === "gone") { // a monster backing off down the hall
        place(w, l.x, l.z + k * k * 5, k < 0.3 ? PI : 0);
        Cast.poseCreature(w, true, t);
        Cast.settle(w, "gone", dt);
        v.haunted.push(w.root.position.z);
      } else if (l.how === "home") {
        w.root.visible = k > 0;
        place(w, l.x, l.z + k * 1.9, 0);
        Cast.posePerson(w, "walk", t * 1.35);
        Cast.settle(w, "home", dt);
      } else if (w.creature) Cast.poseCreature(w, false, t);
      else Cast.posePerson(w, "idle", t);
      if (k > (l.how === "home" ? 11 : l.how === "gone" ? 2.4 : 5)) { Cast.dispose(w); leaving.splice(i, 1); }
    }
  };

  // Which figures a given camera should draw.
  v.show = (view) => {
    for (const w of figures.values()) {
      w.root.visible = view === "Platform" ? w.car === 0 || v.now - w.since < 0.8 && w.shownIn === 1
        : view === "Car2" ? w.shownIn === 2 : w.shownIn === 1 || w.car === 0;
    }
  };
  const at = new THREE.Vector3();
  v.headOf = (who, camera) => {
    (who.bones.head || who.root).getWorldPosition(at);
    at.y += 0.16;
    return at.project(camera);
  };
  return v;
}
