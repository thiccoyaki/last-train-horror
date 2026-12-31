// The Roblox version's eleven tests, plus sprinters, pairs of creatures, and the rush for the cockpit.
import assert from "node:assert/strict";
import { Config } from "../src/config.js";
import * as Rules from "../src/rules.js";

const DT = 0.1;
let passed = 0;
const test = (name, body) => { body(); passed++; console.log("ok  " + name); };
const seeded = (seed) => {
  let v = seed * 7919 + 13;
  return () => (v = (v * 1103515245 + 12345) % 2147483648) / 2147483648;
};
const has = (events, type) => events.some((e) => e.type === type);
const at = (kinds) => {
  const s = Rules.create("Normal", seeded(4));
  s.plan[0] = kinds.map((kind) => ({ kind }));
  do Rules.step(s, DT); while (s.phase !== "Stopped");
  for (const p of s.people) p.at = 0.6;
  return s;
};
const run = (s, seconds) => {
  const all = [];
  for (let i = 0; i < Math.floor(seconds / DT + 0.5); i++) all.push(...Rules.step(s, DT));
  return all;
};
const aboard = (s) => Rules.count(s, 1) + Rules.count(s, 2);

test("people board through open doors, and nobody gets off before the last stop", () => {
  const s = at(["Human", "Human"]);
  run(s, 23);
  assert.equal(aboard(s), 2);
  for (let i = 1; i < Config.Shift.stops; i++) s.plan[i] = [];
  run(s, 200);
  assert(s.delivered === 0 && aboard(s) === 2);
  run(s, 600);
  assert.equal(s.delivered, 2);
});
test("shut doors keep a creature out until it gives up", () => {
  const s = at(["Lurker"]);
  run(s, 5);
  assert(Rules.setDoors(s, true));
  assert(has(run(s, 12), "GaveUp") && aboard(s) === 0);
});
test("doors stop a sprinter from the moment you press, even at the last step", () => {
  const s = at(["Lurker"]);
  Object.assign(s.people[0], { at: 0.99, delay: 0, runner: true, sprinting: true });
  assert(Rules.setDoors(s, true));
  assert(!has(run(s, 3), "Boarded") && aboard(s) === 0);
});
test("shutting too early runs the power out and lets it in", () => {
  const s = at(["Human", "Human", "Lurker"]);
  s.power = 40;
  Rules.setDoors(s, true);
  const seen = run(s, 23);
  assert(has(seen, "Blackout") && has(seen, "Boarded"));
  assert(!Rules.setDoors(s, true) || !s.blackout);
});
test("a creature eats, and holds off while its car is watched", () => {
  const s = at(["Human", "Human", "Twitcher"]);
  run(s, 20);
  assert.equal(aboard(s), 3);
  for (const p of s.people) p.due = 1;
  s.watched[1] = true;
  assert(!has(run(s, 6), "Fed"));
  s.watched[1] = false;
  assert(has(run(s, 1), "Fed") && s.eaten === 1 && aboard(s) === 2);
});
test("two meals and it stops pretending; then it can't be moved", () => {
  const s = at(["Human", "Human", "Glutton"]);
  run(s, 20);
  const g = s.people.find((p) => p.kind === "Glutton");
  g.due = 0;
  assert(Rules.move(s, g.id));
  run(s, 1);
  assert.equal(g.car, 1);
  g.due = 0;
  run(s, 0.2);
  g.due = 0;
  assert(has(run(s, 0.2), "Transformed") && g.monster && !Rules.move(s, g.id));
});
test("a Carrier leaves zombies: same head count, fewer humans", () => {
  const s = at(["Human", "Human", "Carrier"]);
  run(s, 20);
  for (const p of s.people) p.due = 0;
  const before = aboard(s);
  run(s, 0.2);
  assert(aboard(s) === before && s.eaten === 1);
  for (const p of s.people) assert(!p.turned || !Rules.move(s, p.id));
});
test("fire empties one car, can be called back, and humans burned cost you", () => {
  const s = at(["Human", "Human", "Twitcher"]);
  run(s, 20);
  assert(has(Rules.burn(s, 1), "BurnStarted") && has(Rules.burn(s, 1), "BurnCancelled") && s.fires === 4);
  Rules.move(s, s.people[0].id);
  Rules.burn(s, 1);
  assert(has(run(s, 3.2), "Burned") && Rules.count(s, 1) === 0 && Rules.count(s, 2) === 1);
  assert(s.fires === 3 && s.burned === 1 && Rules.score(s) === -1);
});
test("with no one left to eat it comes for the cockpit; the door holds while power does", () => {
  const s = at(["Twitcher"]);
  assert(has(run(s, 8), "Hunting"));
  Rules.setCockpit(s, true);
  run(s, 8);
  assert.notEqual(s.phase, "Lost");
  Rules.setCockpit(s, false);
  assert(has(run(s, 1), "Lost") && s.phase === "Lost");
});
test("plans: first stop all human, nothing before its unlock, two creatures a stop at most, humans first", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const plan = Rules.plan("Hard", seeded(seed));
    assert.equal(plan.length, Config.Shift.stops);
    let stops = 0;
    plan.forEach((queue, i) => {
      const here = queue.filter((q) => Rules.isCreature(q.kind));
      stops += here.length > 0;
      assert(here.length <= (i + 1 >= Config.Shift.doublesFrom ? 2 : 1));
      assert(queue.slice(-here.length || queue.length).every((q) => !here.length || Rules.isCreature(q.kind)));
      for (const q of here) assert(!(q.runner && Config.Disguised.includes(q.kind)));
      for (const q of here) assert(i > 0 && Config.Unlock[q.kind] <= i + 1 && !q.oddity);
    });
    assert.equal(stops, Config.Difficulty.Hard.creatures);
  }
});
test("a creature never gets ahead of a human, doors open or shut", () => {
  for (let seed = 1; seed <= 120; seed++) {
    const random = seeded(seed + 900);
    const s = Rules.create("Nightmare", seeded(seed));
    for (let tick = 1; tick <= 5200; tick++) {
      if (tick % 15 === 0 && s.phase === "Stopped") Rules.setDoors(s, random() < 0.4);
      s.hunt = 0;
      const waiting = (o) => o.car === 0 && o.kind === "Human";
      for (const e of Rules.step(s, DT)) {
        const who = e.type === "Boarded" && Rules.find(s, e.id);
        if (who && who.kind !== "Human") assert(!s.people.some(waiting));
      }
      for (const c of s.people) if (c.car === 0 && c.kind !== "Human") for (const h of s.people) assert(!waiting(h) || c.at <= h.at);
    }
  }
});

test("fire sends creatures in the other car to the cockpit: a shut door holds, an open one doesn't", () => {
  for (const shut of [true, false]) for (const car of [1, 2]) {
    const s = at(["Human", "Human", "Twitcher"]);
    run(s, 20);
    const t = s.people.find((p) => p.kind === "Twitcher");
    for (const p of s.people) p.due = 99;
    if (car === 2) Rules.move(s, t.id);
    else for (const p of [...s.people]) if (p !== t) Rules.move(s, p.id);
    Rules.setCockpit(s, shut);
    Rules.burn(s, 3 - car);
    const seen = run(s, 3.1);
    assert(has(seen, "Rush") && t.rush && !Rules.move(s, t.id));
    const after = run(s, 9);
    if (shut) assert(has(after, "RushOver") && !t.rush && t.car === car && s.phase !== "Lost");
    else assert(after.some((e) => e.type === "Lost" && e.id === t.id));
  }
});
test("nearly every stop has a creature, and there are always enough people to win", () => {
  for (const [name, d] of Object.entries(Config.Difficulty)) for (let seed = 1; seed <= 200; seed++) {
    const plan = Rules.plan(name, seeded(seed));
    const humans = plan.flat().filter((q) => q.kind === "Human").length;
    assert.equal(humans, d.humans);
    assert(plan.every((q) => q.length > 0) && plan.slice(1).filter((q) => q.some((c) => c.kind !== "Human")).length === d.creatures);
  }
});
test("a fully formed creature charges the cockpit: a shut door holds, an open one doesn't", () => {
  for (const kind of ["Glutton", "Lurker"]) for (const car of [1, 2]) for (const shut of [true, false]) {
    const s = at(["Human", "Human", "Human", "Human", kind]);
    for (const p of s.people) Object.assign(p, { car, at: 1, delay: 0 });
    const t = s.people[4];
    Object.assign(t, { eaten: 1, due: 0.1 });
    s.people.slice(0, 2).forEach((p) => { p.car = 3 - car; });
    assert(has(run(s, 0.3), "Charging") && t.monster && !t.rush);
    if (shut) Rules.setCockpit(s, true);
    const seen = run(s, 11);
    assert(has(seen, "Rush"));
    if (shut) assert(has(seen, "RushOver") && s.phase !== "Lost"); else assert(seen.some((e) => e.type === "Lost" && e.id === t.id));
  }
});
test("fully formed creatures charge as they board, need no seat, and stay in their own car", () => {
  const s = at(["Lurker"]);
  for (let i = 0; i < 8; i++) s.people.push({ id: 50 + i, kind: "Human", car: 1, at: 1, delay: 0, due: 99, eaten: 0, monster: false, turned: false });
  const m = s.people[0];
  Object.assign(m, { at: 0.99, delay: 0 });
  Rules.setCockpit(s, true);
  assert(run(s, 1).some((e) => e.type === "Charging" && e.why === "boarded") && m.car === 1 && Rules.count(s, 1) === 9 && Rules.seated(s, 1) === 8);
  s.power = 100;
  assert(has(run(s, 9), "RushOver") && m.car === 1);
  // Everyone leaves its car: it doesn't follow them, it comes for you.
  for (const p of s.people) if (p !== m) p.car = 2;
  m.due = 0;
  const seen = run(s, 0.2);
  assert(!has(seen, "Crossed") && seen.some((e) => e.type === "Charging" && e.why === "starving") && m.car === 1);
  assert(Rules.move(s, s.people[1].id), "a car with only a creature in it has room");
});
test("a sprinter waits for the humans to board, then outruns everything, but doors still stop it", () => {
  const s = Rules.create("Normal", seeded(4));
  s.plan[0] = [{ kind: "Human" }, { kind: "Lurker", runner: true }];
  do Rules.step(s, DT); while (s.phase !== "Stopped");
  s.people[0].at = 0.6;
  s.people[1].delay = 0;
  s.people[1].at = 0.3;
  let boarded = 0, ran = 0, reached = 0;
  for (let i = 1; i < 200 && !reached; i++) for (const e of Rules.step(s, DT)) {
    if (e.type === "Boarded" && e.id === 1) boarded = i;
    if (e.type === "Sprint") ran = i;
    if (e.type === "Boarded" && e.id === 2) reached = i;
  }
  assert(boarded && ran > boarded && reached > ran);
  const gap = (reached - boarded) * DT;
  assert(gap > 1.4 && gap < 2.4, "time to shut the doors behind the last human: " + gap);
  const alone = at([]);
  alone.people.push({ id: 9, kind: "Roach", car: 0, at: 0, delay: 0, runner: true, windup: 0.6, patience: 4, monster: true, eaten: 0, due: 99 });
  run(alone, 2);
  Rules.setDoors(alone, true);
  assert(has(run(alone, 12), "GaveUp"));
});

// Simulated players: `sharp` never misreads anyone, `human` misses some and cleans up after.
function play(style, difficulty, seed) {
  const random = seeded(seed + 500);
  const s = Rules.create(difficulty, seeded(seed));
  const fooled = {}, found = {};
  for (let tick = 1; tick <= 12000; tick++) {
    if (tick % 3 === 0) {
      let shut = style === "shut";
      if (style === "counter") {
        const left = s.people.filter((p) => p.car === 0).length;
        shut = s.stop <= Config.Shift.stops && s.plan[s.stop - 1].length - left >= 1;
      } else if (style === "sharp" || style === "human") {
        for (const p of s.people) {
          if (p.car !== 0 || p.kind === "Human") continue;
          if (fooled[p.id] === undefined) fooled[p.id] = random() < (style === "sharp" ? 0 : p.runner ? 0.2 : p.monster ? 0.08 : 0.4);
          if (!fooled[p.id] && p.at > (p.sprinting ? 0.5 : 0.8)) shut = true; // about a second and a half of warning for a sprinter
        }
      }
      if (s.phase === "Stopped" && s.doorsWanted !== shut) Rules.setDoors(s, shut);
      if (style === "human") {
        s.camera = true;
        s.watched = { [1 + (Math.floor(tick / 60) % 2)]: true };
        let worst = null;
        for (const p of s.people) {
          if (p.car === 0 || Rules.living(p)) continue;
          found[p.id] = (found[p.id] || 0) + 0.3;
          if (found[p.id] > 14) worst = p;
        }
        if (worst && !s.burning && s.fires > 0) {
          let moved = false;
          for (const p of s.people) if (p.car === worst.car && Rules.living(p) && !moved) moved = !!Rules.move(s, p.id);
          if (!moved) Rules.burn(s, worst.car);
        }
        const brace = s.hunting || !!s.burning || s.people.some((p) => p.rush || p.charge > 0);
        if (brace !== s.cockpitShut) Rules.setCockpit(s, brace);
      } else if (style === "burner" && !s.burning && s.fires > 0 && Rules.count(s, 1) >= 4) Rules.burn(s, 1);
    }
    Rules.step(s, DT);
    if (s.phase === "Won" || s.phase === "Lost") break;
  }
  return s;
}
test("reading people wins; doing nothing, shutting everything or burning everything loses", () => {
  for (const difficulty of Object.keys(Config.Difficulty)) {
    const rates = {};
    for (const style of ["sharp", "human", "lazy", "shut", "burner", "counter"]) {
      let wins = 0;
      for (let seed = 1; seed <= 150; seed++) if (play(style, difficulty, seed).phase === "Won") wins++;
      rates[style] = wins / 150;
    }
    console.log("      " + difficulty, Object.entries(rates).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join("  "));
    assert(rates.sharp > 0.9, "a sharp player should win");
    assert(rates.lazy < 0.05 && rates.shut < 0.05 && rates.burner < 0.05 && rates.counter < 0.1, "a dumb plan wins");
  }
});
console.log(`\n${passed} tests passed`);
