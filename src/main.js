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
import { settings, push, pop, openPanel, pollPad, rumble } from "./settings.js";
import { STATIONS, MOODS, FATES, newName } from "./lore.js";
import { DISPATCH, LESSONS, BOARDING, paxId } from "./voices.js";

const $ = (id) => document.getElementById(id);
const body = document.body;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a, b, k) => a + (b - a) * Math.min(1, k);
const VIEWS = ["Cockpit", "Car1", "Car2", "Platform"]; // front to back, like the tabs
const LABEL = { Cockpit: "Cockpit", Platform: "Cam 1  Platform", Car1: "Cam 2  Car 1", Car2: "Cam 3  Car 2" };
const seen = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* fine without it */ } };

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
let lights = 1, glitch = 0, red = 0, danger = 0, knockAt = 0, bangAt = 0, stepAt = 0, restless = 0, fedAt = 0, runAt = 0, clackAt = 0, speed = 0, signFor = 0, monitor = 0, monitorAt = 0;

const setMode = (m) => { mode = m; body.dataset.mode = m; };

// Messages -------------------------------------------------------------------------------------
const queue = [];
let sayUntil = 0;
function say(words, tone = "info", urgent = false, voice = "") {
  if (urgent) { queue.length = 0; sayUntil = 0; }
  queue.push([words, tone, voice, urgent]);
}
// The dispatcher, out loud. `caption` replaces the words on screen where the game knows more.
const dispatch = (id, urgent = false, tone = "radio", caption = "") => say(caption || "Dispatch: " + DISPATCH[id], tone, urgent, id);
function runMessages() {
  if (now < sayUntil) return;
  const next = queue.shift();
  if (!next) { $("say").classList.remove("on"); return; }
  $("say").textContent = next[0];
  $("say").className = "on " + next[1];
  const spoken = next[2] ? Sound.radio(next[2], next[3]) : 0;
  sayUntil = now + Math.max(2 + next[0].length * 0.045, spoken + 0.4);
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
for (const b of $("views").children) {
  b.onclick = () => setCam(b.dataset.view);
  b.querySelector(".seats")?.replaceChildren(...Array.from({ length: Config.Shift.seats }, () => document.createElement("i")));
}
// A held key on a focused button clicks it over and over. Once is enough.
addEventListener("keydown", (e) => { if (e.repeat && e.target.tagName === "BUTTON" && (e.key === "Enter" || e.key === " ")) e.preventDefault(); }, true);
$("doors").onclick = pressDoors;
$("cabin").onclick = pressCabin;
$("burn").onclick = pressBurn;
$("mute").onclick = () => { Sound.setMuted(!Sound.muted); $("mute").textContent = Sound.muted ? "Sound off" : "Sound on"; $("mute").setAttribute("aria-pressed", Sound.muted); };
const setPaused = (p) => {
  if (mode !== "play" || paused === p) return;
  paused = p;
  if (p) push("paused", "resume"); else while (openPanel()) pop();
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
  if (k === "escape" && openPanel() && openPanel().id !== "paused") { pop(); return; }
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
let lessons = [];
function begin(level) {
  Sound.startSound();
  state = Rules.create(level);
  names = {};
  visitors.begin(level);
  lessons = seen("last-train-taught") ? [] : [...LESSONS];
  queue.length = 0; sayUntil = 0; $("say").className = "";
  burstAt = burstEnd = 0;
  ending = 0; outcome = null; danger = red = glitch = 0; signFor = 1; lights = 1;
  burn[1] = burn[2] = hurt[1] = hurt[2] = 0;
  world.setSign(STATIONS[0], MOODS[0]);
  view.yaw = 0; view.pitch = -0.19;
  cam = "Cockpit"; body.dataset.view = cam; picked = null;
  $("report").hidden = true;
  setMode("play");
  if (!lessons.length) dispatch("start_" + level);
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
// How a sound reaches you from the platform (near: 0 far end, 1 at the doors) or from a car.
const hallway = (near) => Sound.place({ view: cam, where: "platform", metres: 27 * (1 - near) + 1.5, doors: state ? state.doors : 0 });
const inCar = (car, metres = 3) => Sound.place({ view: cam, where: "Car" + car, metres, cabin: !!state?.cockpitShut });
function speakUp(p, lines) { // a passenger says something, quietly
  const f = visitors.figures.get(p.id);
  if (!f) return;
  const i = Math.floor(Math.random() * lines.length);
  f.line = lines[i]; f.nextLine = now + 2.6;
  Sound.passenger(`pax_Board_${i}`, p.at < 1 || cam === "Platform" ? hallway(1) : inCar(p.car));
}
const nameOf = (id) => (names[id] ||= newName());

function handle(events) {
  for (const e of events) {
    const who = e.id && Rules.find(state, e.id);
    if (e.type === "Arrived") { Sound.play("chime", { gain: 0.6, cut: 6000 }); setTimeout(() => Sound.play("slide"), 350); }
    else if (e.type === "Terminal") { Sound.play("chime"); dispatch("terminal", true); cam = "Platform"; body.dataset.view = cam; }
    else if (e.type === "Home") visitors.home(e.id);
    else if (e.type === "Departed") Sound.play("slide");
    else if (e.type === "Boarded") {
      Sound.play("step", hallway(1));
      if (who && who.kind === "Human" && !who.oddity && Math.random() < 0.55) speakUp(who, BOARDING);
    }
    else if (e.type === "Refused") { visitors.remove(e.id, "left"); if (e.human) { dispatch("left"); Sound.play("bad"); } }
    else if (e.type === "Sprint") { const f = visitors.figures.get(e.id); Sound.monster(f?.creature || "lurker", "attack", hallway(0.35)); glitch = Math.max(glitch, 0.35); dispatch("sprint", true, "bad"); }
    else if (e.type === "GaveUp") { visitors.remove(e.id, "gone"); say("It gave up on the doors.", "good", true); Sound.play("good"); }
    else if (e.type === "Fed") {
      if (e.turned) { const v = Rules.find(state, e.victim); if (v) visitors.turn(v); } else visitors.remove(e.victim);
      if (who) hurt[who.car] = 1.6;
      glitch = 1;
      Sound.play("fed", inCar(who ? who.car : 1));
      if (now > fedAt) { fedAt = now + 25; dispatch("fed", false, "bad"); } else say("A scream from the cars.", "bad");
    } else if (e.type === "Transformed") { if (who) { visitors.transform(who); hurt[who.car] = 2.2; } Sound.play("transform", inCar(who ? who.car : 1)); dispatch("transform", true, "bad", "Something back there just stopped pretending. Shut your cockpit!"); }
    else if (e.type === "Charging") {
      Sound.monster(visitors.figures.get(e.id)?.creature || "flesh", "attack", inCar(who.car));
      if (e.why !== "formed") say(e.why === "boarded" ? "It's aboard, and it wants you. Shut your cockpit!" : e.why === "starving" ? "Nothing left to eat in there. It's coming for you. Shut your cockpit!" : "It's still hungry. It's turning towards your door.", "bad", true);
    }
    else if (e.type === "Blackout") { Sound.play("blackout"); glitch = 1; dispatch("blackout", true, "bad"); }
    else if (e.type === "PowerBack") { Sound.play("good"); dispatch("power", true, "good"); }
    else if (e.type === "BurnStarted") { Sound.play("arm"); dispatch("burn", true, "bad", `Burning car ${e.car}. Shut your cockpit: anything in the other car will run for you.`); }
    else if (e.type === "BurnCancelled") { Sound.play("click"); say("Fire called off.", "info", true); }
    else if (e.type === "Burned") {
      burn[e.car] = 1; view.shake = 1;
      Sound.play("burn", inCar(e.car));
      const ids = e.ids;
      setTimeout(() => ids.forEach((id) => visitors.remove(id)), 900);
      say(e.humans ? `Car ${e.car} is clean. ${e.humans} of them ${e.humans === 1 ? "was" : "were"} human.` : `Car ${e.car} is clean. Nobody human in there.`, e.humans ? "bad" : "good", true);
    } else if (e.type === "Hunting") { knockAt = now + 3; if (!state.people.some((p) => p.rush)) dispatch("hunting", true, "bad", "Nobody left back there. It's coming to the cockpit. SHUT YOUR DOOR."); }
    else if (e.type === "Rush") { knockAt = 0; glitch = 1; for (const id of e.ids) { const f = visitors.figures.get(id); Sound.monster(f?.creature || "flesh", "attack", inCar(1)); } dispatch("rush", true, "bad", e.ids.length > 1 ? "They're running for the cockpit! SHUT YOUR DOOR." : "It's running for the cockpit! SHUT YOUR DOOR."); }
    else if (e.type === "RushOver") { say(e.cars.length === 1 ? `It gave up on your door. It's in car ${e.cars[0]}.` : "They gave up on your door.", "good", true); Sound.play("good"); }
    else if (e.type === "HuntOver") say("It went back for the passengers.", "info", true);
    else if (e.type === "Radio") dispatch("radio_" + (e.oddity || e.kind));
    else if (e.type === "Won") finish(true, "You got enough of them to the last stop.", 6);
    else if (e.type === "Lost") {
      if (e.reason === "eaten") { jump(e.id); finish(false, "It got into the cockpit.", 3.7); }
      else finish(false, "Not enough of them made it to the last stop.", 6);
    }
  }
}
function finish(won, why, wait) { outcome = { won, why }; ending = now + wait; keep("last-train-taught", "1"); }

const BEAT = 0.35;
function jump(id) {
  const h = (id && Rules.find(state, id)) || visitors.hunter;
  if (h) { const f = visitors.figures.get(h.id); if (f) f.root.visible = false; visitors.remove(h.id); visitors.taken = h.id; }
  cam = "Cockpit"; body.dataset.view = cam; picked = null;
  scare = { who: makeCreature(h ? h.kind : "Lurker"), at: now + BEAT, loud: false };
  for (const h of scare.who.halos) h.scale.multiplyScalar(0.45);
  scene.add(scare.who.root);
  Sound.hush(BEAT); // one beat of nothing, then all of it at once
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
  if (outcome.why.includes("cockpit")) Sound.radio("eaten", true); else Sound.radio(won ? "won" : "lost", true);
  setMode("report");
  $("report").hidden = false;
  $("report").scrollTop = 0;
  $("again").focus({ preventScroll: true });
}

// What the screen says -----------------------------------------------------------------------------
$("line").replaceChildren(...STATIONS.map(() => document.createElement("li")));
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
// Numbers jump when they change, so you notice from the corner of your eye.
function count(el, text, upIsBad = false) {
  if (el.textContent === text) return;
  const worse = upIsBad ? +text > +el.textContent : +text < +el.textContent;
  el.textContent = text;
  el.className = "";
  void el.offsetWidth;
  el.className = worse ? "pop worse" : "pop";
}
let riderKey = "";
function hud() {
  const s = state, level = Config.Difficulty[s.difficulty], stops = Config.Shift.stops, riding = s.phase === "Riding", left = Math.max(0, Math.ceil(s.clock));
  put($("station"), STATIONS[Math.min(s.stop, stops + 1) - 1]);
  put($("clock"), s.phase === "Stopped" ? `leaving in ${left}s` : riding ? `arriving in ${left}s` : "end of the line");
  $("clock").className = s.phase === "Stopped" && left <= 6 ? "late" : "";
  [...$("line").children].forEach((li, i) => { li.className = i + 1 < s.stop ? "done" : i + 1 === s.stop ? "here" : ""; });
  // Everyone aboard who still looks human, disguised creatures included: saying how many
  // really are would give the game away.
  count($("people"), String(s.people.filter((p) => p.car && !p.monster && !p.turned).length + s.delivered));
  count($("quota"), String(level.quota + s.burned * level.penalty), true);
  count($("fires"), String(s.fires));
  const drain = !s.blackout && ((s.doorsWanted && !riding) || s.cockpitShut);
  $("power").className = (s.power < 30 || s.blackout ? "low " : "") + (drain ? "drain" : "");
  $("power").firstElementChild.style.transform = `scaleX(${s.power / 100})`;
  $("power").setAttribute("aria-valuenow", Math.round(s.power));
  put($("power").lastElementChild, s.blackout ? `No power ${Math.floor(s.power)}%` : `${s.power < 30 ? "LOW POWER" : "Power"} ${Math.round(s.power)}%${drain ? " (draining)" : ""}`);
  for (const b of $("views").children) {
    const v = b.dataset.view;
    b.setAttribute("aria-selected", v === cam);
    if (v.startsWith("Car")) {
      // Fully formed creatures don't take a seat, so each gets a mark of its own after the eight.
      const inside = s.people.filter((p) => p.car === +v[3]), loose = inside.filter((p) => p.monster), row = b.querySelector(".seats"), seats = row.children;
      const order = [...inside.filter((p) => !p.monster), ...Array(Config.Shift.seats)].slice(0, Config.Shift.seats).concat(loose);
      while (seats.length < order.length) row.append(document.createElement("i"));
      while (seats.length > order.length) row.lastChild.remove();
      for (let i = 0; i < seats.length; i++) { const p = order[i], c = !p ? "" : p.monster || p.turned ? "bad" : "on"; if (seats[i].className !== c) seats[i].className = c; }
      const words = `Car ${v[3]}, ${inside.length} aboard`;
      if (b.ariaLabel !== words) b.ariaLabel = words;
    }
    b.classList.toggle("alert", v === "Platform" && cam !== v && s.people.some((p) => p.car === 0 && p.delay <= 0));
  }
  const btn = (el, big, small, off, cls = "") => { put(el.children[1], big); put(el.children[2], small); el.disabled = off; el.className = cls; };
  btn($("doors"), riding ? "Doors shut" : s.doorsWanted ? "Open doors" : "Shut doors", riding ? "moving" : s.doorsWanted ? "draining power" : "they're open", s.phase !== "Stopped" || s.blackout, s.doorsWanted ? "held" : "");
  const brace = s.hunting || !!s.burning || s.people.some((p) => p.rush || p.charge > 0); // something is, or is about to be, coming
  btn($("cabin"), s.cockpitShut ? "Open cockpit" : "Shut cockpit", s.cockpitShut ? (brace ? "keep it shut" : "draining power") : brace ? "do it now" : "your door", s.blackout, s.cockpitShut ? "held" : brace && !s.blackout ? "now" : "");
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
    while (lessons.length && now - lessons.start > lessons[0][0]) dispatch(lessons.shift()[1]);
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
  for (const g of visitors.growls) if (Math.random() < 0.7) Sound.monster(g.kind, "near", hallway(g.near));
  if (s && !ending && now > restless) { // one already aboard, pacing about
    restless = now + 4 + Math.random() * 5;
    const loose = s.people.filter((p) => p.car && p.monster && !p.rush);
    const p = loose[Math.floor(Math.random() * loose.length)], f = p && visitors.figures.get(p.id);
    if (f?.creature) Sound.monster(f.creature, "near", inCar(p.car, 5));
  }
  for (const id of visitors.spoke) { // someone talking to themselves
    const p = s && Rules.find(s, id), f = visitors.figures.get(id);
    if (!p || !f) continue;
    const at = p.car ? inCar(p.car) : hallway(p.at), n = 1 + (id % 2);
    if (p.oddity === "Mutter") Sound.passenger(paxId("Mutter", f.line), at);
    else Sound.passenger((p.oddity === "Laugh" ? "laugh_" : "hum_") + n, at);
  }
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
  if (s && !ending && now > knockAt && s.cockpitShut && s.people.some((p) => p.rush && p.rush.pound > 0)) { knockAt = now + 0.8; Sound.play("knock"); view.shake = 1; rumble(0.8, 120); }
  if (s && !ending && now > runAt && s.people.some((p) => p.rush && !p.rush.pound)) { runAt = now + 0.13; Sound.play("run", inCar(1)); }
  if (speed > 3) { clackAt -= dt * speed; if (clackAt < 0) { clackAt = 26; Sound.play("clack"); } }
  if (s && s.phase === "Stopped" && now > stepAt && cam === "Platform" && s.people.some((p) => p.car === 0 && !p.monster && p.delay <= 0 && p.at < 1)) { stepAt = now + 0.43; Sound.play("step", hallway(Math.max(...s.people.filter((p) => p.car === 0 && !p.monster).map((p) => p.at)))); }
  if (s && now > runAt && s.people.some((p) => p.sprinting && p.car === 0 && p.at < 1)) { runAt = now + 0.15; Sound.play("run", hallway(Math.max(...s.people.filter((p) => p.sprinting && p.car === 0).map((p) => p.at)))); }
  // Whatever's stuck outside shut doors hammers on them.
  if (s && s.phase === "Stopped" && s.doors > 0.9 && now > bangAt) {
    const p = s.people.find((q) => q.car === 0 && q.kind !== "Human" && q.at > 0.97);
    if (p) { bangAt = now + 1 + Math.random() * 1.3; Sound.play("knock", hallway(1)); if (cam === "Platform") view.shake = Math.max(view.shake, 0.55); }
  }
  view.shake = Math.max(0, view.shake - dt * 1.6);
  glitch = Math.max(0, glitch - dt * 1.5);

  if (scare) {
    const t = Math.max(0, now - scare.at), w = scare.who, [cx, cy] = CAMERAS.Cockpit.at;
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
    const dark = now < scare.at;
    if (!dark && !scare.loud) { scare.loud = true; Sound.play("scream"); Sound.monster(w.creature, "attack", { gain: 1, cut: 20000 }); rumble(1, 700); }
    w.root.visible = !dark && t < 1.75;
    view.shake = dark || settings.flash ? 0 : 0.6;
    red = !dark && t < 1.75 ? 0.75 : 0;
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
  world.light(which, { t: now, power: lights * (which === "Platform" ? 1 : stutter), burn, flash: settings.flash ? sweep * 0.4 : sweep });
  fire.points.visible = burn[n] > 0.02 && which !== "Platform";
  fire.points.position.x = n === 2 ? -13.3 : 0;
  fire.uniforms.time.value = now;
  fire.uniforms.power.value = Math.min(1, burn[n] * 2.2);
  fire.uniforms.tall.value = screen ? 150 : view.renderer.domElement.height * 0.75;
  if (screen) { view.aim(which, 1.6, now); view.drawTo(scene, screen); return; }
  view.strength = settings.shake / 100;
  view.aim(which, view.w / view.h, now, clamp(speed / TOP));
  view.draw(scene);
}

const pad = {
  doors: pressDoors, cabin: pressCabin, burn: pressBurn, move: pressMove,
  pause: () => setPaused(true), resume: () => setPaused(false),
  cycle: (by) => setCam(VIEWS[(VIEWS.indexOf(cam) + by + 4) % 4]),
  choose: (by) => { // step through whoever's in this car
    const list = state.people.filter((p) => "Car" + p.car === cam && !p.monster && !p.turned);
    if (list.length) picked = list[(list.findIndex((p) => p.id === picked) + by + list.length + (picked === null && by < 0 ? 1 : 0)) % list.length].id;
  },
  look: (x, y, dt) => { if (cam === "Cockpit" && !scare) { view.yaw += x * dt * 2.6; view.pitch = clamp(view.pitch - y * dt * 1.8, -0.9, 0.7); } },
};
let last = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  const raw = ms - last;
  last = ms;
  pollPad(pad, Math.min(0.05, raw / 1000));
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
  u.glitch.value = settings.flash ? glitch * 0.3 : Math.max(glitch, cam === "Cockpit" ? 0 : buzz);
  u.red.value = red;
  u.fade.value = scare && (now < scare.at || now - scare.at > 1.75) ? 1 : 0;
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
  Sound.loadClips();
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
