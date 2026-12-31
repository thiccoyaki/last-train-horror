// Everything the dispatcher and passengers say out loud, by id. Captions use the same words.
import { RADIO, LINES } from "./lore.js";

export const LESSONS = [
  [2, "lesson1", "First stop coming up. Watch the platform camera."],
  [11, "lesson2", "Let people in. If it isn't people, shut the doors."],
  [21, "lesson3", "Shut doors drain your power, so don't hold them all night."],
  [33, "lesson4", "Something eats aboard? Move people out, then burn that car."],
  [45, "lesson5", "Shut your cockpit before you burn. Fire makes the rest of them run."],
];
export const DISPATCH = {
  start_Normal: "Four fires tonight, conductor. Get seven people to the last stop.",
  start_Hard: "Three fires tonight, conductor. I need eight people at the last stop.",
  start_Nightmare: "Two fires. Eight people. I'm sorry it had to be you tonight.",
  terminal: "That's the last stop. Everybody off.",
  sprint: "It's running! Doors, now!",
  blackout: "You've lost power. Every door just opened.",
  power: "Power's back.",
  burn: "Shut your cockpit. Anything in the other car will run for you.",
  rush: "It's coming for you! Shut your door!",
  hunting: "There's nobody left back there. It's coming to the cockpit. Shut your door!",
  transform: "Something back there just stopped pretending.",
  left: "You left someone on the platform.",
  fed: "I heard screaming. Check your cars.",
  won: "That's enough of them. Go home, conductor.",
  lost: "That's not enough of them. We'll find somebody else for tomorrow.",
  eaten: "Conductor? ... Conductor, come in.",
  ...Object.fromEntries(Object.entries(RADIO).map(([k, v]) => ["radio_" + k, v])),
  ...Object.fromEntries(LESSONS.map(([, id, words]) => [id, words])),
};
export const BOARDING = ["Evening.", "Is this the last one?", "Long night.", "I thought I'd missed it.", "Did you hear that, back there?", "Don't stop for anyone else.", "It's cold down there.", "Are you the only one working?"];
export const paxId = (kind, words) => `pax_${kind}_${(LINES[kind] || BOARDING).indexOf(words)}`;
