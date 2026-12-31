// The player's own settings, kept in this browser. Also menus: one stack of panels, where only
// the top one can be used, with something always focused so a controller or keyboard works.
import * as Sound from "./sound.js";

const $ = (id) => document.getElementById(id);
const DEFAULTS = { radio: 80, world: 80, people: 80, beds: 80, shake: 100, size: 100, flash: matchMedia("(prefers-reduced-motion: reduce)").matches };
let saved = {};
try { saved = JSON.parse(localStorage.getItem("last-train-settings")) || {}; } catch { /* first visit, or storage is off */ }
export const settings = { ...DEFAULTS, ...saved };

function apply() {
  for (const bus of ["radio", "world", "people", "beds"]) Sound.setVolume(bus, settings[bus] / 80);
  const big = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--big")) || 1;
  document.documentElement.style.setProperty("--ui", (settings.size / 100) * big);
  document.body.toggleAttribute("data-calm", settings.flash);
}
for (const key of Object.keys(DEFAULTS)) {
  const input = $("set-" + key), tick = input.type === "checkbox";
  if (tick) input.checked = settings[key]; else input.value = settings[key];
  input.addEventListener("input", () => {
    settings[key] = tick ? input.checked : +input.value;
    apply();
    try { localStorage.setItem("last-train-settings", JSON.stringify(settings)); } catch { /* not kept, still works */ }
  });
  input.addEventListener("change", () => { // let them hear what they just changed
    if (key === "radio") Sound.radio("sprint", true); else if (key === "world") Sound.play("knock"); else if (key === "people") Sound.passenger("pax_Board_0", { gain: 1, cut: 9000 });
  });
}
addEventListener("resize", apply);
apply();

const stack = [];
export const openPanel = () => stack.at(-1)?.panel;
const behind = () => [$("desk"), $("title"), $("report"), $("corner"), ...stack.slice(0, -1).map((s) => s.panel)];
function refresh() {
  for (const el of [$("desk"), $("title"), $("report"), $("corner"), $("paused"), $("settings")]) el.inert = stack.length > 0 && behind().includes(el);
}
export function push(id, focus) {
  const panel = $(id);
  if (stack.some((s) => s.panel === panel)) return;
  stack.push({ panel, back: document.activeElement });
  panel.hidden = false;
  refresh();
  $(focus).focus({ preventScroll: true });
}
export function pop() {
  const top = stack.pop();
  if (!top) return false;
  top.panel.hidden = true;
  if (openPanel()?.id === "paused") Sound.pauseSound(true); // settings turned it on so you could hear the sliders
  refresh();
  if (top.back?.isConnected && top.back !== document.body) top.back.focus({ preventScroll: true });
  return true;
}
for (const b of document.querySelectorAll("[data-open]")) b.addEventListener("click", () => { Sound.startSound(); push(b.dataset.open, "set-radio"); });
$("settings-done").addEventListener("click", pop);

// Controller. In a menu it moves the focus; on shift it works the train.
const was = {};
const targets = () => {
  const root = openPanel() || (document.body.dataset.mode === "report" ? $("report") : $("title"));
  return [...root.querySelectorAll("button, input")].filter((e) => !e.disabled && e.offsetParent);
};
export function pollPad(game, dt) {
  const pad = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected);
  if (!pad) return;
  const down = (i) => { const now = !!pad.buttons[i]?.pressed, hit = now && !was[i]; was[i] = now; return hit; };
  const hits = Array.from({ length: 16 }, (_, i) => down(i));
  const [A, B, X, Y, L, R] = hits, [up, dn, lf, rt] = hits.slice(12), start = hits[9];
  if (document.body.dataset.mode !== "play" || openPanel()) {
    const list = targets(), i = list.indexOf(document.activeElement), at = list[i];
    const range = at?.type === "range";
    if (range && (lf || rt)) { rt ? at.stepUp() : at.stepDown(); at.dispatchEvent(new Event("input")); }
    else if (up || dn || lf || rt) list[(i + (up || lf ? -1 : 1) + list.length) % list.length]?.focus();
    else if (A) at && !range ? at.click() : list[0]?.focus();
    else if ((B || start) && openPanel()) openPanel().id === "paused" ? game.resume() : pop();
    return;
  }
  if (A) game.doors();
  if (B) game.cabin();
  if (X) game.burn();
  if (Y) game.move();
  if (L || lf) game.cycle(-1);
  if (R || rt) game.cycle(1);
  if (up || dn) game.choose(dn ? 1 : -1);
  if (start) game.pause();
  const soft = (v) => (Math.abs(v) < 0.18 ? 0 : v);
  game.look(soft(pad.axes[2] || 0) + soft(pad.axes[0] || 0), soft(pad.axes[3] || 0) + soft(pad.axes[1] || 0), dt);
}
export const rumble = (strong, ms) => {
  if (!settings.shake) return;
  try {
    const pad = [...(navigator.getGamepads?.() || [])].find((p) => p?.vibrationActuator);
    if (pad) pad.vibrationActuator.playEffect("dual-rumble", { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 });
    else navigator.vibrate?.(ms);
  } catch { /* no motors, no matter */ }
};
