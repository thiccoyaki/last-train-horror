// Runs the shift. All the deciding is in rules.js; this feeds it button presses and turns
// its events into things you can see and hear.
import * as THREE from "three";
import { Config } from "./config.js";
import * as Rules from "./rules.js";
import { loadCast, makeCreature, poseCreature, dispose } from "./cast.js";
import { texturesReady } from "./kit.js";
import { makeWorld, CAMERAS } from "./world.js";
import { makeVisitors } from "./visitors.js";
import { makeView } from "./view.js";
import { makeFire } from "./fire.js";
import * as Sound from "./sound.js";
import { STATIONS, MOODS, RADIO, FATES, newName } from "./lore.js";

const $ = (id) => document.getElementById(id);
const body = document.body;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a, b, k) => a + (b - a) * Math.min(1, k);
const VIEWS = ["Cockpit", "Platform", "Car1", "Car2"];
const LABEL = { Cockpit: "Cockpit", Platform: "Cam 1  Platform", Car1: "Cam 2  Car 1", Car2: "Cam 3  Car 2" };
const seen = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* fine without it */ } };
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020303);
const view = makeView($("picture"), $("stage"));
let world, visitors, fire;

let mode = "loading";
let state = null;
let names = {};
let cam = "Platform";
let picked = null;
let armed = 0;
let now = 0;
let ending = 0, outcome = null;
let scare = null; // the thing in your face
let paused = false;
let held = false; // tests only: they step time themselves
const burn = { 1: 0, 2: 0 };
const hurt = { 1: 0, 2: 0 }; // lights stutter where something has just eaten
let burstAt = 0, burstEnd = 0; // interference near a monster comes in short bursts, with a clear picture between
let lights = 1, glitch = 0, red = 0, danger = 0, knockAt = 0, stepAt = 0, runAt = 0, clackAt = 0, speed = 0, signFor = 0, monitor = 0, monitorAt = 0;

const setMode = (m) => { mode = m; body.dataset.mode = m; };

// Messages -------------------------------------------------------------------------------------
const queue = [];
let sayUntil = 0;
function say(words, tone = "info", urgent = false) {
  if (urgent) { queue.length = 0; sayUntil = 0; }
  queue.push([words, tone]);
}
function runMessages() {
  if (now < sayUntil) return;
  const next = queue.shift();
  if (!next) { $("say").classList.remove("on"); return; }
  $("say").textContent = next[0];
  $("say").className = "on " + next[1];
  sayUntil = now + 2 + next[0].length * 0.045;
  if (next[1] === "radio") Sound.play("radio");
}

// Buttons ----------------------------------------------------------------------------------------
function setCam(to) {
  if (mode !== "play" || scare) return;
  if (cam !== to) { Sound.play(to === "Cockpit" ? "click" : "camera"); glitch = Math.max(glitch, 0.4); }
  cam = to;
  picked = null; armed = 0;
  body.dataset.view = to;
}
const working = () => mode === "play" && state && !ending && !paused;
function pressDoors() {
  if (!working() || state.phase !== "Stopped") return;
  if (Rules.setDoors(state, !state.doorsWanted)) Sound.play("slide");
  else say("No power. Nothing shuts.", "bad", true);
}
function pressCabin() {
  if (!working()) return;
  if (Rules.setCockpit(state, !state.cockpitShut)) Sound.play("bolt");
  else say("No power. Nothing shuts.", "bad", true);
}
function pressBurn() {
  if (!working()) return;
  const car = cam === "Car1" ? 1 : cam === "Car2" ? 2 : 0;
  if (state.burning) handle(Rules.burn(state, state.burning.car));
  else if (!car || state.fires <= 0 || state.blackout) return;
  else if (now < armed) { armed = 0; handle(Rules.burn(state, car)); }
  else { armed = now + 2.6; Sound.play("click"); }
}
function pressMove() {
  if (!working() || picked === null) return;
  const events = Rules.move(state, picked);
  if (events) { handle(events); Sound.play("good"); }
  else say("They won't move, or there's no room.", "info", true);
  picked = null;
}
for (const b of $("views").children) b.onclick = () => setCam(b.dataset.view);
$("doors").onclick = pressDoors;
$("cabin").onclick = pressCabin;
$("burn").onclick = pressBurn;
$("mute").onclick = () => { Sound.setMuted(!Sound.muted); $("mute").textContent = Sound.muted ? "Sound off" : "Sound on"; $("mute").setAttribute("aria-pressed", Sound.muted); };
const setPaused = (p) => {
  if (mode !== "play") return;
  paused = p;
  $("paused").hidden = !p;
  Sound.pauseSound(p);
};
$("pause").onclick = () => setPaused(true);
$("resume").onclick = () => setPaused(false);
$("quit").onclick = () => { setPaused(false); toTitle(); };
$("again").onclick = () => toTitle();
document.addEventListener("visibilitychange", () => { if (document.hidden) setPaused(true); });
addEventListener("keydown", (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "escape" || k === "p") setPaused(!paused);
  if (paused || mode !== "play") return;
  if ("1234".includes(k)) setCam(VIEWS[k - 1]);
  else if (k === "d" || k === " ") { e.preventDefault(); pressDoors(); }
  else if (k === "c") pressCabin();
  else if (k === "f") pressBurn();
  else if (k === "m") pressMove();
});

// Drag to look around the cockpit. Tap a monitor to use it, or a passenger to pick them.
let drag = null;
const pic = $("picture");
pic.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, far: 0 }; pic.setPointerCapture(e.pointerId); });
pic.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.far += Math.abs(dx) + Math.abs(dy);
  drag.x = e.clientX; drag.y = e.clientY;
  if (cam === "Cockpit" && !scare) { view.yaw -= dx * 0.006; view.pitch = clamp(view.pitch + dy * 0.005, -0.9, 0.7); }
});
const ray = new THREE.Raycaster();
pic.addEventListener("pointerup", (e) => {
  const tap = drag && drag.far < 12;
  drag = null;
  if (!tap || !working()) return;
  const r = pic.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (cam === "Cockpit") {
    ray.setFromCamera(new THREE.Vector2((x / r.width) * 2 - 1, 1 - (y / r.height) * 2), view.camera);
    const hit = ray.intersectObjects(world.screens.map((s) => s.mesh), false)[0];
    if (hit) setCam(hit.object.userData.view);
  } else if (cam !== "Platform") {
    let best = 85, id = null;
    for (const p of state.people) {
      const who = visitors.figures.get(p.id);
      if (!who || "Car" + p.car !== cam || p.monster || p.turned) continue;
      const h = visitors.headOf(who, view.camera);
      const d = Math.hypot((h.x * 0.5 + 0.5) * r.width - x, (0.5 - h.y * 0.5) * r.height + 25 - y);
      if (h.z < 1 && d < best) { best = d; id = p.id; }
    }
    picked = id === picked ? null : id;
  }
});
pic.addEventListener("pointercancel", () => { drag = null; });

// The shift ----------------------------------------------------------------------------------------
const first = [
  [2, "Dispatch: First stop coming up. Watch the PLATFORM camera."],
  [11, "Dispatch: Let people in. If it isn't people, shut the doors."],
  [21, "Dispatch: Shut doors drain power, so don't hold them all night."],
  [33, "Dispatch: Something eats aboard? Move people out, then burn that car."],
  [45, "Dispatch: Shut your cockpit before you burn. Fire makes the rest of them run."],
];
let lessons = [];
function begin(level) {
  Sound.startSound();
  state = Rules.create(level);
  names = {};
  visitors.begin(level);
  lessons = seen("last-train-taught") ? [] : [...first];
  queue.length = 0; sayUntil = 0; $("say").className = "";
  burstAt = burstEnd = 0;
  ending = 0; outcome = null; danger = red = glitch = 0; signFor = 1; lights = 1;
  burn[1] = burn[2] = hurt[1] = hurt[2] = 0;
  world.setSign(STATIONS[0], MOODS[0]);
  view.yaw = 0; view.pitch = -0.19;
  cam = "Cockpit"; body.dataset.view = cam; picked = null;
  $("report").hidden = true;
  setMode("play");
  if (!lessons.length) say(`Dispatch: ${Config.Difficulty[level].fires} fires. Get ${Config.Difficulty[level].quota} people to the last stop.`, "radio");
}
function toTitle() {
  state = null;
  if (scare) { dispose(scare.who); scare = null; delete body.dataset.scare; }
  visitors.clear();
  $("report").hidden = true;
  cam = "Platform"; danger = red = 0; burn[1] = burn[2] = 0;
  world.setSign("Last Light", "Bright");
  setMode("title");
}
const nameOf = (id) => (names[id] ||= newName());

function handle(events) {
  for (const e of events) {
    const who = e.id && Rules.find(state, e.id);
    if (e.type === "Arrived") { Sound.play("chime"); setTimeout(() => Sound.play("slide"), 350); }
    else if (e.type === "Terminal") { Sound.play("chime"); say("Dispatch: That's the last stop. Everybody off.", "radio", true); cam = "Platform"; body.dataset.view = cam; }
    else if (e.type === "Home") visitors.home(e.id);
    else if (e.type === "Departed") Sound.play("slide");
    else if (e.type === "Boarded") Sound.play("step");
    else if (e.type === "Refused") { visitors.remove(e.id, "left"); if (e.human) { say("You left someone on the platform.", "bad"); Sound.play("bad"); } }
    else if (e.type === "Sprint") { const f = visitors.figures.get(e.id); Sound.play(f?.creature || "lurker", 1); glitch = Math.max(glitch, 0.35); say("It's running!", "bad", true); }
    else if (e.type === "GaveUp") { visitors.remove(e.id, "gone"); say("It gave up on the doors.", "good", true); Sound.play("good"); }
    else if (e.type === "Fed") {
      if (e.turned) { const v = Rules.find(state, e.victim); if (v) visitors.turn(v); } else visitors.remove(e.victim);
      if (who) hurt[who.car] = 1.6;
      glitch = 1;
      Sound.play("fed");
      say("A scream from the cars.", "bad");
    } else if (e.type === "Transformed") { if (who) { visitors.transform(who); hurt[who.car] = 2.2; } Sound.play("transform"); say("Something back there has stopped pretending.", "bad", true); }
    else if (e.type === "Blackout") { Sound.play("blackout"); glitch = 1; say("Power's gone. Every door just opened.", "bad", true); }
    else if (e.type === "PowerBack") { Sound.play("good"); say("Power's back.", "good", true); }
    else if (e.type === "BurnStarted") { Sound.play("arm"); say(`Burning car ${e.car}. Shut your cockpit: anything in the other car will run for you.`, "bad", true); }
    else if (e.type === "BurnCancelled") { Sound.play("click"); say("Fire called off.", "info", true); }
    else if (e.type === "Burned") {
      burn[e.car] = 1; view.shake = 1;
      Sound.play("burn");
      const ids = e.ids;
      setTimeout(() => ids.forEach((id) => visitors.remove(id)), 900);
      say(e.humans ? `Car ${e.car} is clean. ${e.humans} of them ${e.humans === 1 ? "was" : "were"} human.` : `Car ${e.car} is clean. Nobody human in there.`, e.humans ? "bad" : "good", true);
    } else if (e.type === "Hunting") { knockAt = now + 3; say("Nobody left back there. It's coming to the cockpit. SHUT YOUR DOOR.", "bad", true); Sound.play("transform"); }
    else if (e.type === "Rush") { knockAt = 0; glitch = 1; Sound.play("transform"); say(e.ids.length > 1 ? "They're running for the cockpit!" : "It's running for the cockpit!", "bad", true); }
    else if (e.type === "RushOver") { say("It gave up on your door. It's in car 1.", "good", true); Sound.play("good"); }
    else if (e.type === "HuntOver") say("It went back for the passengers.", "info", true);
    else if (e.type === "Radio") say("Dispatch: " + RADIO[e.oddity || e.kind], "radio");
    else if (e.type === "Won") finish(true, "You got enough of them to the last stop.", 6);
    else if (e.type === "Lost") {
      if (e.reason === "eaten") { jump(e.id); finish(false, "It got into the cockpit.", 3.4); }
      else finish(false, "Not enough of them made it to the last stop.", 6);
    }
  }
}
function finish(won, why, wait) { outcome = { won, why }; ending = now + wait; keep("last-train-taught", "1"); }

function jump(id) {
  const h = (id && Rules.find(state, id)) || visitors.hunter;
  if (h) { const f = visitors.figures.get(h.id); if (f) f.root.visible = false; visitors.remove(h.id); visitors.taken = h.id; }
  cam = "Cockpit"; body.dataset.view = cam; picked = null;
  scare = { who: makeCreature(h ? h.kind : "Lurker"), at: now };
  for (const h of scare.who.halos) h.scale.multiplyScalar(0.45);
  scene.add(scare.who.root);
  Sound.play("scream");
  queue.length = 0; sayUntil = 0;
  body.dataset.scare = "";
}

function showReport() {
  const s = state, level = Config.Difficulty[s.difficulty], { won, why } = outcome;
  $("verdict").textContent = won ? "Shift complete" : "Shift lost";
  $("report").className = won ? "won" : "lost";
  $("why").textContent = why;
  const cost = s.burned * level.penalty;
  const rows = [["Brought home", s.delivered], ["Humans burned", s.burned ? `${s.burned} (−${cost})` : 0], ["Eaten", s.eaten], ["Total, " + level.quota + " needed", s.delivered - cost]];
  $("sums").tBodies[0].replaceChildren(...rows.map((r) => { const tr = document.createElement("tr"); for (const c of r) tr.insertCell().textContent = c; return tr; }));
  $("roll").replaceChildren(...s.log.map((p) => {
    const li = document.createElement("li");
    const cells = [nameOf(p.id), p.kind === "Human" ? "human" : p.kind, FATES[p.fate] || p.fate];
    cells.forEach((c, i) => { const span = document.createElement("span"); span.textContent = c; if (i === 1 && p.kind !== "Human") span.className = "beast"; li.append(span); });
    return li;
  }));
  if (!s.log.length) { const li = document.createElement("li"); li.textContent = "Nobody ever got on."; $("roll").append(li); }
  setMode("report");
  $("report").hidden = false;
  $("report").scrollTop = 0;
  $("again").focus({ preventScroll: true });
}

// What the screen says -----------------------------------------------------------------------------
$("line").replaceChildren(...STATIONS.map(() => document.createElement("li")));
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
let riderKey = "";
function hud() {
  const s = state, level = Config.Difficulty[s.difficulty], stops = Config.Shift.stops, riding = s.phase === "Riding", left = Math.max(0, Math.ceil(s.clock));
  put($("station"), STATIONS[Math.min(s.stop, stops + 1) - 1]);
  put($("clock"), s.phase === "Stopped" ? `leaving in ${left}s` : riding ? `arriving in ${left}s` : "end of the line");
  $("clock").className = s.phase === "Stopped" && left <= 6 ? "late" : "";
  [...$("line").children].forEach((li, i) => { li.className = i + 1 < s.stop ? "done" : i + 1 === s.stop ? "here" : ""; });
  // Everyone aboard who still looks human, disguised creatures included: saying how many
  // really are would give the game away.
  put($("people"), String(s.people.filter((p) => p.car && !p.monster && !p.turned).length + s.delivered));
  put($("quota"), String(level.quota + s.burned * level.penalty));
  put($("fires"), String(s.fires));
  const drain = !s.blackout && ((s.doorsWanted && !riding) || s.cockpitShut);
  $("power").className = (s.power < 30 || s.blackout ? "low " : "") + (drain ? "drain" : "");
  $("power").firstElementChild.style.transform = `scaleX(${s.power / 100})`;
  $("power").setAttribute("aria-valuenow", Math.round(s.power));
  put($("power").lastElementChild, s.blackout ? `No power ${Math.floor(s.power)}%` : `Power ${Math.round(s.power)}%`);
  for (const b of $("views").children) {
    const v = b.dataset.view;
    b.setAttribute("aria-selected", v === cam);
    if (v.startsWith("Car")) put(b.lastElementChild, String(Rules.count(s, +v[3]) || ""));
    b.classList.toggle("alert", v === "Platform" && cam !== v && s.people.some((p) => p.car === 0 && p.delay <= 0));
  }
  const btn = (el, big, small, off, cls = "") => { put(el.firstElementChild, big); put(el.lastElementChild, small); el.disabled = off; el.className = cls; };
  btn($("doors"), riding ? "Doors shut" : s.doorsWanted ? "Open doors" : "Shut doors", riding ? "moving" : s.doorsWanted ? "draining power" : "they're open", s.phase !== "Stopped" || s.blackout, s.doorsWanted ? "held" : "");
  btn($("cabin"), s.cockpitShut ? "Open cockpit" : "Shut cockpit", s.cockpitShut ? "draining power" : "your door", s.blackout, s.cockpitShut ? "held" : "");
  const car = cam === "Car1" ? 1 : cam === "Car2" ? 2 : 0;
  if (s.burning) btn($("burn"), `Stop! ${Math.ceil(s.burning.left)}`, `burning car ${s.burning.car}`, false, "sure");
  else if (!car) btn($("burn"), "Burn car", "pick a car camera", true);
  else if (s.fires <= 0) btn($("burn"), "Burn car", "no fires left", true);
  else if (now < armed) btn($("burn"), "Sure?", `press again: car ${car}`, false, "sure");
  else btn($("burn"), `Burn car ${car}`, `everyone in it`, s.blackout);
  // Passengers in the car you're looking at.
  const list = car ? s.people.filter((p) => p.car === car) : [];
  if (picked !== null && !list.some((p) => p.id === picked && !p.monster && !p.turned)) picked = null;
  const key = cam + picked + list.map((p) => p.id + (p.monster || p.turned ? "x" : "")).join();
  if (key !== riderKey) {
    riderKey = key;
    const kids = [];
    const label = (t) => { const p = document.createElement("p"); p.textContent = t; return p; };
    if (car) {
      if (picked !== null) { const m = document.createElement("button"); m.type = "button"; m.className = "move"; m.textContent = `Move to car ${3 - car}`; m.onclick = pressMove; kids.push(m); }
      for (const p of list) {
        const b = document.createElement("button"), beast = p.monster || p.turned;
        b.type = "button";
        b.textContent = beast ? "???" : nameOf(p.id);
        b.disabled = beast;
        b.setAttribute("aria-pressed", p.id === picked);
        b.onclick = () => { picked = picked === p.id ? null : p.id; };
        kids.push(b);
      }
      if (!list.length) kids.push(label("Nobody in here."));
    } else if (innerHeight > innerWidth) kids.push(label(cam === "Cockpit" ? "Drag to look around. Tap a monitor to use it." : "Eyes that light up? Shut the doors."));
    $("riders").replaceChildren(...kids);
  }
  put($("tag"), cam === "Cockpit" ? "" : LABEL[cam]);
}

const labels = new Map();
function floaters() {
  const live = new Set();
  const spot = (key, who, text, cls) => {
    const h = visitors.headOf(who, view.camera);
    if (h.z > 1 || Math.abs(h.x) > 1.1) return;
    let el = labels.get(key);
    if (!el) { el = document.createElement("span"); labels.set(key, el); $("labels").append(el); }
    put(el, text);
    el.className = cls;
    el.style.transform = `translate(${(h.x * 0.5 + 0.5) * view.w}px, ${(0.5 - h.y * 0.5) * view.h}px) translate(-50%, -100%)`;
    live.add(key);
  };
  if (cam !== "Cockpit") for (const w of visitors.figures.values()) {
    if (!w.root.visible) continue;
    if (w.line && (cam !== "Platform" || w.root.position.z < 15)) spot("l" + w.id, w, w.line, "");
    if (w.id === picked) spot("p" + w.id, w, nameOf(w.id), "pick");
  }
  for (const [k, el] of labels) if (!live.has(k)) { el.remove(); labels.delete(k); }
}

// Every frame ----------------------------------------------------------------------------------------
const TOP = 22, UP = 3.5, DOWN = 4.5;
function ride(s) { // speed and how far off the platform is, from the clock alone
  if (s.phase !== "Riding") return [0, 0];
  const left = Math.max(0, s.clock), gone = s.stop === 1 ? 99 : Config.Shift.rideSeconds - left;
  const v = TOP * Math.min(1, gone / UP, left / DOWN);
  const ahead = left < DOWN ? (TOP * left * left) / (2 * DOWN) : (TOP * DOWN) / 2 + TOP * (left - DOWN);
  const behind = gone < UP ? (TOP * gone * gone) / (2 * UP) : (TOP * UP) / 2 + TOP * (gone - UP);
  return [v, behind < ahead ? -behind : ahead];
}

function tick(dt) {
  now += dt;
  const s = state;
  let offset = 0, inCity = false;
  speed = 0;
  if (s) {
    if (!ending || s.phase !== "Lost") {
      s.camera = cam !== "Cockpit";
      s.watched = { 1: cam === "Car1", 2: cam === "Car2" };
      const before = s.clock;
      if (!ending) handle(Rules.step(s, dt));
      if (s.phase === "Riding" && before > 4.4 && s.clock <= 4.4) Sound.play("brake");
    }
    while (lessons.length && now - lessons.start > lessons[0][0]) say(lessons.shift()[1], "radio");
    [speed, offset] = ride(s);
    if (s.phase === "Riding" && offset > 0 && signFor !== s.stop) { signFor = s.stop; world.setSign(STATIONS[s.stop - 1], MOODS[(s.stop - 1) % MOODS.length]); }
    inCity = s.phase === "Riding" && s.stop % 2 === 1 && s.stop > 1 && s.clock < Config.Shift.rideSeconds - 4.3 && s.clock > 5.4;
    visitors.update(s, now, dt);
  } else visitors.now = now;

  const sweep = world.travel(dt, speed, offset, inCity);
  const dark = s && s.blackout;
  lights = ease(lights, dark ? 0 : 1, dt * (dark ? 14 : 3));
  for (const n of [1, 2]) { burn[n] = Math.max(0, burn[n] - dt / 3.4); hurt[n] = Math.max(0, hurt[n] - dt); }
  world.setDoors(s ? s.doors : 0);
  const shut = s && s.cockpitShut;
  world.cabDoor.position.z = ease(world.cabDoor.position.z, shut ? 0 : 0.86, dt * 11);

  // Danger is only ever what the player could already see. It never gives a disguise away.
  let threat = 0;
  if (s) for (const p of s.people) if (p.monster) threat = Math.max(threat, p.car ? 0.55 : 0.2 + 0.6 * p.at);
  if (s && (s.hunting || s.people.some((p) => p.rush))) threat = 1;
  if (dark) threat = Math.max(threat, 0.6);
  danger = ease(danger, ending ? 0 : threat, dt * 1.4);
  for (const g of visitors.growls) if (Math.random() < 0.6) Sound.play(g.kind, 0.15 + 0.85 * g.near * (cam === "Platform" ? 1 : 0.4));
  for (const l of world.lamps) { // lamps go out around anything that shouldn't be there
    const near = Math.min(99, ...visitors.haunted.map((z) => Math.abs(z - l.z)));
    const flick = Math.sin(now * 40 + l.seed) * Math.sin(now * 23 + l.seed * 3);
    // They dim, never quite to nothing: a monster has to be plain to see.
    const want = near < 2.6 ? (l.z < 5 ? 0.75 : 0.22) : near < 5.5 ? (flick > 0 ? 1 : 0.3) : Math.sin(now * 0.9 + l.seed) > 0.985 ? 0.3 : 1;
    l.level = ease(l.level, want, dt * 22);
  }
  if (s && s.hunting && now > knockAt && s.hunt > Config.Feeding.grace - 1) {
    knockAt = now + 1.7;
    if (s.cockpitShut) { Sound.play("knock"); view.shake = 0.8; }
  }
  if (s && !ending && now > knockAt && s.cockpitShut && s.people.some((p) => p.rush && p.rush.pound > 0)) { knockAt = now + 0.8; Sound.play("knock"); view.shake = 1; }
  if (s && !ending && now > runAt && s.people.some((p) => p.rush && !p.rush.pound)) { runAt = now + 0.13; Sound.play("run"); }
  if (speed > 3) { clackAt -= dt * speed; if (clackAt < 0) { clackAt = 26; Sound.play("clack"); } }
  if (s && s.phase === "Stopped" && now > stepAt && cam === "Platform" && s.people.some((p) => p.car === 0 && !p.monster && p.delay <= 0 && p.at < 1)) { stepAt = now + 0.43; Sound.play("step"); }
  if (s && now > runAt && s.people.some((p) => p.sprinting && p.car === 0 && p.at < 1)) { runAt = now + 0.15; Sound.play("run"); }
  view.shake = Math.max(0, view.shake - dt * 1.6);
  glitch = Math.max(0, glitch - dt * 1.5);

  if (scare) {
    const t = now - scare.at, w = scare.who, [cx, cy] = CAMERAS.Cockpit.at;
    view.yaw = ease(view.yaw, Math.PI, 0.5); view.pitch = ease(view.pitch, 0, 0.5);
    const d = t < 0.4 ? 1.9 - 3.6 * t : 0.6 + 0.05 * Math.sin(now * 47);
    w.root.position.set(cx - d - w.eyeZ - (w.creature === "reptile" ? 0.34 : 0), // room for the snout
       cy - w.eyeY - 0.06 + 0.03 * Math.sin(now * 53), 0.03 * Math.sin(now * 41));
    w.root.rotation.set(0.03 * Math.sin(now * 27), Math.PI / 2 + 0.05 * Math.sin(now * 33), 0);
    poseCreature(w, true, now * 1.6);
    w.bones.hips.position.copy(w.bones.hips.userData.home); w.bones.hips.rotation.set(0, 0, 0);
    if (w.bones.chest) w.bones.chest.rotation.set(0, 0, 0);
    if (w.bones.neck) w.bones.neck.rotation.set(0, 0, 0);
    w.bones.head.rotation.set(0.05 * Math.sin(now * 61), 0.08 * Math.sin(now * 43), 0.16 * Math.sin(now * 37));
    w.root.visible = t < 1.75;
    view.shake = calm ? 0 : 0.6;
    red = t < 1.75 ? 0.75 : 0;
  } else red = 0;
  if (ending && now > ending) { ending = 0; if (scare) { dispose(scare.who); scare = null; delete body.dataset.scare; } showReport(); }

  // Dials and desk lamps.
  const pw = s ? s.power / 100 : 1;
  world.needles.power.rotation.z = 2.2 - 4.4 * pw;
  world.needles.speed.rotation.z = 2.2 - 4.4 * clamp(speed / 26) + (speed > 1 ? 0.03 * Math.sin(now * 20) : 0);
  for (const b of world.bulbs) {
    const on = s && { doors: s.phase === "Stopped" && s.doorsWanted, cockpit: s.cockpitShut, fire: s.burning && Math.sin(now * 14) > 0, blackout: s.blackout && Math.sin(now * 8) > 0 }[b.name];
    b.mesh.material.color.copy(on ? b.on : b.off);
  }
  Sound.mix({ speed, view: cam, danger, power: lights, fire: Math.max(burn[1], burn[2]), camera: cam !== "Cockpit" && !!s });
  if (s) { hud(); runMessages(); }
  return sweep;
}

function shoot(which, screen, sweep) {
  world.show(which);
  visitors.show(which);
  const n = which === "Car2" ? 2 : 1;
  const stutter = hurt[n] > 0 && Math.sin(now * 46) * Math.sin(now * 19) > -0.1 ? 0.12 : 1;
  world.light(which, { t: now, power: lights * (which === "Platform" ? 1 : stutter), burn, flash: calm ? sweep * 0.4 : sweep });
  fire.points.visible = burn[n] > 0.02 && which !== "Platform";
  fire.points.position.x = n === 2 ? -13.3 : 0;
  fire.uniforms.time.value = now;
  fire.uniforms.power.value = Math.min(1, burn[n] * 2.2);
  fire.uniforms.tall.value = screen ? 150 : view.renderer.domElement.height * 0.75;
  if (screen) { view.aim(which, 1.6, now); view.drawTo(scene, screen); return; }
  view.aim(which, view.w / view.h, now, clamp(speed / TOP));
  view.draw(scene);
}

let last = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  const raw = ms - last;
  last = ms;
  if (paused || held || mode === "loading" || (mode === "report" && Math.round(ms / 16) % 4)) return;
  const dt = Math.min(0.05, raw / 1000);
  const sweep = tick(dt);
  if (cam === "Cockpit" && now > monitorAt) { // one monitor refreshes at a time
    monitorAt = now + 0.45;
    monitor = (monitor + 1) % 3;
    if (lights > 0.3) shoot(world.screens[monitor].view, world.screens[monitor].target, sweep);
  }
  for (const m of world.screens) { m.mesh.material.uniforms.time.value = now; m.mesh.material.uniforms.dead.value = 1 - lights; }
  if (now > burstAt) { burstEnd = now + 0.12 + Math.random() * 0.2; burstAt = now + 2.2 + Math.random() * 3.5 - danger * 1.2; }
  const buzz = danger * (now < burstEnd ? 0.4 : 0.03);
  const u = view.post;
  u.time.value = now % 100;
  u.cctv.value = cam === "Cockpit" ? 0.12 : 1;
  u.dead.value = state && cam !== "Cockpit" ? clamp(1 - lights) * 0.93 : 0;
  u.glitch.value = calm ? glitch * 0.3 : Math.max(glitch, cam === "Cockpit" ? 0 : buzz);
  u.red.value = red;
  u.fade.value = scare && now - scare.at > 1.75 ? 1 : 0;
  shoot(cam, null, sweep);
  if (state) floaters();
  view.pace(raw);
}

// Start -----------------------------------------------------------------------------------------------
async function boot() {
  try {
    await Promise.race([Promise.all(["800 40px", "600 20px"].map((f) => document.fonts.load(`${f} "Barlow Condensed"`))), new Promise((r) => setTimeout(r, 2500))]);
  } catch { /* the fallback font is fine */ }
  world = makeWorld(scene);
  const pm = new THREE.PMREMGenerator(view.renderer);
  scene.environment = pm.fromEquirectangular(world.env).texture;
  scene.environmentIntensity = 0.32;
  pm.dispose();
  visitors = makeVisitors(scene, world);
  fire = makeFire(scene);
  await Promise.all([loadCast((k) => { $("loading").firstElementChild.style.transform = `scaleX(${k})`; }), texturesReady()]);
  $("loading").hidden = true;
  for (const b of $("levels").children) { b.disabled = false; b.onclick = () => { begin(b.dataset.level); lessons.start = now; }; }
  setMode("title");
  requestAnimationFrame(frame);

  // If the page is updated mid-shift, pick up where the player was.
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => (state && mode === "play" && !ending ? { shift: { ...state, roll: undefined, log: state.log.map((p) => p.id), gone: state.log.filter((p) => !state.people.includes(p)) }, names } : {}));
  hot?.ready?.((d) => {
    if (!d?.shift) return;
    begin(d.shift.difficulty);
    const { log, gone, ...rest } = d.shift;
    Object.assign(state, rest);
    state.log = log.map((id) => state.people.find((p) => p.id === id) || gone.find((p) => p.id === id)).filter(Boolean);
    names = d.names;
    lessons = [];
    setPaused(true);
  });
  if (location.hash === "#debug") view.fixed = window.game = { get state() { return state; }, get now() { return now; }, begin: (l) => { begin(l); lessons = []; }, setCam, handle, tick, Rules, visitors, view, world, press: { doors: pressDoors, cabin: pressCabin, burn: pressBurn, move: pressMove }, pick: (id) => { picked = id; }, shoot: () => shoot(cam, null, 0), Sound, freeze: (p) => { held = p; }, get mode() { return mode; }, get scare() { return scare && { age: now - scare.at, x: scare.who.root.position.x, kind: scare.who.creature }; } };
}
boot().catch((e) => { console.error(e); $("loading").hidden = false; $("loading").lastElementChild.textContent = "Couldn't load. Refresh to try again."; });
