// One shift on the last train, as plain logic: no three.js, no DOM, so it runs under node.
// The game feeds in button presses and acts on the events that come back.
// Ported from ShiftRules.luau, then given sprinting monsters and stops with two creatures.
//
// person: { id, kind, oddity, car (0 = platform, 1, 2), at (1 = at the doors), delay, patience,
//           runner, windup, sprinting, charge (seconds until it runs), rush (running for the cockpit), due, eaten, monster (visibly not human), turned (a Carrier's zombie), fate }

import { Config } from "./config.js";

const SHIFT = Config.Shift;
export const isCreature = (kind) => kind !== "Human";
export const living = (p) => p.kind === "Human" && !p.turned;
const pick = (list, roll) => list[Math.floor(roll() * list.length)];
const running = (s) => s.phase === "Riding" || s.phase === "Stopped";
export const count = (s, car) => s.people.reduce((n, p) => n + (p.car === car ? 1 : 0), 0);
// Fully formed creatures don't sit, so they never fill a car or get kept out of a full one.
export const seated = (s, car) => s.people.reduce((n, p) => n + (p.car === car && !p.monster ? 1 : 0), 0);
export const find = (s, id) => s.people.find((p) => p.id === id);
export const score = (s) => s.delivered - s.burned * Config.Difficulty[s.difficulty].penalty;

// Lays out who waits where. The first stop is all human, so there is someone to protect and
// a chance to learn what people look like.
export function plan(difficulty, roll) {
  const { creatures, double, runner } = Config.Difficulty[difficulty];
  // Which stops get a creature is dealt from a deck rather than rolled, so no shift is a freak one.
  const deck = [];
  for (let i = 1; i <= SHIFT.stops - 1; i++) deck[i] = i <= creatures;
  for (let i = deck.length - 1; i >= 2; i--) {
    const swap = 1 + Math.floor(roll() * i);
    [deck[i], deck[swap]] = [deck[swap], deck[i]];
  }
  // People: two at the first stop, at least one anywhere without a creature, and the rest dealt
  // out one at a time. A stop with a creature gets one person at most, or there'd be no time.
  const people = [];
  let left = Config.Difficulty[difficulty].humans - 2;
  people[1] = 2;
  for (let stop = 2; stop <= SHIFT.stops; stop++) { people[stop] = deck[stop - 1] ? 0 : 1; left -= people[stop]; }
  while (left > 0) {
    const room = [];
    for (let stop = 2; stop <= SHIFT.stops; stop++) if (people[stop] < (deck[stop - 1] ? 1 : 2)) room.push(stop);
    if (!room.length) break;
    people[pick(room, roll)]++;
    left--;
  }
  const out = [];
  for (let stop = 1; stop <= SHIFT.stops; stop++) {
    const queue = [];
    // Humans walk first. Creatures always come last.
    for (let i = 0; i < people[stop]; i++) queue.push({ kind: "Human", oddity: roll() < SHIFT.weird ? pick(Config.Oddities, roll) : undefined });
    if (stop > 1 && deck[stop - 1]) {
      const many = stop >= SHIFT.doublesFrom && roll() < double ? 2 : 1;
      for (let k = 0; k < many; k++) {
        const from = roll() < 0.5 ? Config.Disguised : Config.Monsters;
        const kind = pick(from.filter((c) => Config.Unlock[c] <= stop && !queue.some((q) => q.kind === c)), roll);
        // Only monsters sprint. Something still pretending to be a person would give itself away.
        queue.push({ kind, runner: from === Config.Monsters && stop >= SHIFT.runnersFrom && roll() < runner });
      }
    }
    out.push(queue);
  }
  return out;
}

export function create(difficulty, roll = Math.random) {
  return {
    phase: "Riding",
    difficulty,
    stop: 1, // the stop we're at, or heading to
    clock: 6, // seconds left in this phase
    power: Config.Power.full,
    blackout: false,
    doorsWanted: false,
    doors: 1, // 0 open, 1 shut
    cockpitShut: false,
    fires: Config.Difficulty[difficulty].fires,
    burning: null, // { car, left }
    delivered: 0,
    burned: 0,
    eaten: 0,
    hunting: false,
    hunt: 0,
    watched: {},
    camera: false,
    people: [],
    log: [], // everyone who ever boarded, for the report
    plan: plan(difficulty, roll),
    nextId: 1,
    roll,
  };
}

// Buttons ----------------------------------------------------------------------------------

export function setDoors(s, shut) {
  if (s.phase !== "Stopped" || (shut && s.blackout)) return false;
  s.doorsWanted = shut;
  return true;
}

export function setCockpit(s, shut) {
  if (!running(s) || (shut && s.blackout)) return false;
  s.cockpitShut = shut;
  return true;
}

// Sends someone to the other car. Only people who still look human will do as they're told.
export function move(s, id) {
  const p = find(s, id);
  if (!running(s) || !p || p.car === 0 || p.monster || p.turned || p.rush) return null;
  const to = p.car === 1 ? 2 : 1;
  if (seated(s, to) >= SHIFT.seats) return null;
  p.car = to;
  return [{ type: "Moved", id, car: to }];
}

// Arms the fire in one car. Pressing again before it goes off calls it back.
export function burn(s, car) {
  if (!running(s) || (car !== 1 && car !== 2)) return [];
  if (s.burning) {
    s.burning = null;
    return [{ type: "BurnCancelled" }];
  }
  if (s.fires <= 0 || s.blackout) return [];
  s.burning = { car, left: Config.Burn.seconds };
  return [{ type: "BurnStarted", car }];
}

// The shift itself -------------------------------------------------------------------------

function remove(s, p, fate) {
  p.fate = fate;
  const i = s.people.indexOf(p);
  if (i >= 0) s.people.splice(i, 1);
}

function arrive(s, events) {
  if (s.stop > SHIFT.stops) {
    events.push({ type: "Terminal" });
    for (const p of [...s.people]) {
      if (living(p)) {
        s.delivered++;
        remove(s, p, "Home");
        events.push({ type: "Home", id: p.id });
      }
    }
    const total = score(s);
    const won = total >= Config.Difficulty[s.difficulty].quota;
    s.phase = won ? "Won" : "Lost";
    events.push(won ? { type: "Won", score: total } : { type: "Lost", reason: "quota", score: total });
    return;
  }
  s.phase = "Stopped";
  s.clock = SHIFT.stopSeconds;
  s.doorsWanted = false;
  s.doors = 0;
  events.push({ type: "Arrived", stop: s.stop });
  const feed = Config.Difficulty[s.difficulty].feed;
  let delay = 0.8;
  s.plan[s.stop - 1].forEach((planned, i, queue) => {
    if (i) delay += queue[i - 1].kind === "Human" ? SHIFT.gap : SHIFT.together;
    const monster = Config.Monsters.includes(planned.kind);
    const [low, high] = SHIFT.patience;
    s.people.push({
      id: s.nextId++,
      kind: planned.kind,
      oddity: planned.oddity,
      car: 0,
      at: 0,
      delay,
      runner: !!planned.runner,
      windup: SHIFT.windup,
      sprinting: false,
      patience: low + s.roll() * (high - low),
      due: feed * (0.8 + s.roll() * 0.4) * (monster ? Config.Feeding.monster : 1),
      eaten: 0,
      monster,
      turned: false,
      fate: "Refused",
    });
  });
}

function depart(s, events) {
  for (const p of [...s.people]) {
    if (p.car === 0) {
      remove(s, p, "Refused");
      events.push({ type: "Refused", id: p.id, human: p.kind === "Human" });
    }
  }
  events.push({ type: "Departed", stop: s.stop });
  s.stop++;
  s.phase = "Riding";
  s.clock = SHIFT.rideSeconds;
  s.doorsWanted = false;
  s.doors = 1;
  // The dispatcher passes on whatever the next station reported, true or just odd.
  const worth = (s.plan[s.stop - 1] || []).filter((q) => q.kind !== "Human" || q.oddity);
  if (worth.length && s.roll() < 0.7) {
    const c = pick(worth, s.roll);
    events.push({ type: "Radio", kind: c.kind, oddity: c.oddity });
  }
}

function walkers(s, dt, events) {
  // Pressing the button is what counts. The slide is only for show, or things slip through doors you shut in time.
  const open = !s.doorsWanted && s.doors < Config.Doors.blockAt;
  const giveUp = (p) => {
    p.patience -= dt;
    if (p.patience <= 0) {
      remove(s, p, "Refused");
      events.push({ type: "GaveUp", id: p.id });
    }
  };
  for (const p of [...s.people]) {
    if (p.car !== 0) continue;
    // A creature never gets ahead of a human, even when the humans are stuck.
    let limit = 1;
    let stuck = false;
    const behind = p.runner ? SHIFT.runnerBehind : SHIFT.behind;
    if (p.kind !== "Human") {
      for (const o of s.people)
        if (o.car === 0 && o.kind === "Human") limit = Math.min(limit, o.at - behind);
      stuck = limit < 1 && p.at >= limit && limit >= 1 - behind;
    }
    if (p.delay > 0) p.delay -= dt;
    else if (p.runner && limit === 1 && p.at < 1 && !p.sprinting) {
      p.windup -= dt;
      if (p.windup <= 0) {
        p.sprinting = true;
        events.push({ type: "Sprint", id: p.id });
      }
    } else if (p.at < limit) p.at = Math.min(limit, p.at + (p.sprinting ? SHIFT.sprint : SHIFT.walk) * dt);
    if (stuck && !open) giveUp(p);
    else if (p.at >= 1) {
      if (open) {
        const car = p.monster || seated(s, 1) < SHIFT.seats ? 1 : 2;
        if (p.monster || seated(s, car) < SHIFT.seats) {
          p.car = car;
          p.fate = "Aboard";
          s.log.push(p);
          events.push({ type: "Boarded", id: p.id, car });
          if (p.monster) charge(p, "boarded", events);
        }
      } else if (p.kind !== "Human") giveUp(p);
    }
  }
}

function power(s, dt, events) {
  const c = Config.Power;
  let change = 0;
  if (s.blackout) change = c.blackoutCharge;
  else {
    if (s.phase === "Riding") change += c.charge;
    else if (s.doorsWanted) change -= c.doors;
    if (s.cockpitShut) change -= c.cockpit;
    if (s.camera) change -= c.camera;
  }
  s.power = Math.max(0, Math.min(c.full, s.power + change * dt));
  if (!s.blackout && s.power <= 0) {
    s.blackout = true;
    s.doorsWanted = false;
    s.cockpitShut = false;
    events.push({ type: "Blackout" });
  } else if (s.blackout && s.power >= c.back) {
    s.blackout = false;
    events.push({ type: "PowerBack" });
  }
}

function feeding(s, dt, events) {
  const rules = Config.Feeding;
  const feed = Config.Difficulty[s.difficulty].feed;
  for (const e of [...s.people]) {
    if (e.car === 0 || e.rush || e.kind === "Human" || !s.people.includes(e)) continue;
    e.due -= dt;
    if (e.due > 0) continue;
    const food = s.people.filter((p) => p.car !== 0 && living(p));
    const near = food.filter((p) => p.car === e.car);
    const seen = s.watched[e.car] === true && !s.blackout;
    if (near.length) {
      if (seen && e.due > -rules.shy) continue;
      const victim = pick(near, s.roll);
      const turned = e.kind === "Carrier";
      if (turned) {
        victim.turned = true;
        victim.fate = "Turned";
      } else remove(s, victim, "Eaten");
      s.eaten++;
      e.eaten++;
      e.due = feed * (e.monster ? rules.monster : 1);
      events.push({ type: "Fed", id: e.id, victim: victim.id, turned });
      if (!e.monster && e.eaten >= rules.transformAt) {
        e.monster = true;
        events.push({ type: "Transformed", id: e.id });
      }
      if (e.eaten % rules.transformAt === 0) {
        charge(e, e.eaten === rules.transformAt && !Config.Monsters.includes(e.kind) ? "formed" : "fed", events);
      }
    } else if (food.length && e.monster) {
      // Fully formed ones stay in their own car. With nothing left to eat there, they try you.
      e.due = feed * rules.monster;
      charge(e, "starving", events);
    } else if (food.length) {
      // Nothing left in here. It goes looking next door.
      e.car = e.car === 1 ? 2 : 1;
      e.due = feed * 0.4;
      events.push({ type: "Crossed", id: e.id, car: e.car });
    }
  }
}

function hunting(s, dt, events) {
  const aboard = s.people.filter((p) => p.car !== 0);
  const humans = aboard.filter(living).length;
  if (aboard.length > humans && humans === 0) {
    if (!s.hunting) {
      s.hunting = true;
      s.hunt = 0;
      events.push({ type: "Hunting" });
    }
    s.hunt += dt;
    if (s.hunt >= Config.Feeding.grace && !s.cockpitShut) {
      s.phase = "Lost";
      events.push({ type: "Lost", reason: "eaten", score: score(s) });
    }
  } else if (s.hunting) {
    s.hunting = false;
    events.push({ type: "HuntOver" });
  }
}

function charge(p, why, events) {
  if (p.rush || p.charge > 0) return;
  p.charge = Config.Feeding.charge;
  events.push({ type: "Charging", id: p.id, why });
}

function startRush(p) {
  p.charge = 0;
  if (p.rush) return;
  p.rush = { from: p.car, time: 0, pound: 0 };
  p.car = 1;
}

function fire(s, dt, events) {
  const b = s.burning;
  if (!b) return;
  b.left -= dt;
  if (b.left > 0) return;
  s.burning = null;
  s.fires--;
  const inside = s.people.filter((p) => p.car === b.car);
  const humans = inside.filter(living).length;
  for (const p of inside) remove(s, p, "Burned");
  s.burned += humans;
  events.push({ type: "Burned", car: b.car, ids: inside.map((p) => p.id), humans, creatures: inside.length - humans });
  // Whatever's in the other car smells the smoke and runs for the cockpit, straight through the
  // flames if it has to.
  const ids = [];
  for (const p of s.people) {
    if (p.car === 0 || p.kind === "Human") continue;
    startRush(p);
    ids.push(p.id);
  }
  if (ids.length) events.push({ type: "Rush", ids });
}

function rushing(s, dt, events) {
  let over = false;
  for (const p of s.people) {
    if (p.charge > 0 && (p.charge -= dt) <= 0) {
      startRush(p);
      events.push({ type: "Rush", ids: [p.id] });
    }
    if (!p.rush) continue;
    p.rush.time += dt;
    if (p.rush.time < Config.Burn.reach[p.rush.from]) continue;
    if (!s.cockpitShut) {
      s.phase = "Lost";
      events.push({ type: "Lost", reason: "eaten", id: p.id, score: score(s) });
      return;
    }
    p.rush.pound += dt;
    if (p.rush.pound >= Config.Burn.pound) { p.car = p.rush.from; p.rush = null; over = true; }
  }
  if (over && !s.people.some((p) => p.rush)) events.push({ type: "RushOver", cars: [...new Set(s.people.filter((p) => p.car && p.monster).map((p) => p.car))] });
}

export function step(s, dt) {
  const events = [];
  if (!running(s)) return events;
  const target = s.phase === "Riding" || s.doorsWanted ? 1 : 0;
  const slide = dt / Config.Doors.closeSeconds;
  s.doors = target > s.doors ? Math.min(target, s.doors + slide) : Math.max(target, s.doors - slide);
  power(s, dt, events);
  fire(s, dt, events);
  rushing(s, dt, events);
  if (!running(s)) return events;
  if (s.phase === "Stopped") walkers(s, dt, events);
  feeding(s, dt, events);
  hunting(s, dt, events);
  if (!running(s)) return events;
  s.clock -= dt;
  if (s.clock <= 0) {
    if (s.phase === "Riding") arrive(s, events);
    else depart(s, events);
  }
  return events;
}
