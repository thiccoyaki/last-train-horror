// Every number a designer might want to change for Last Train.
//
// THE RULE THE WHOLE GAME RESTS ON: people can act wrong, creatures ARE wrong.
//   Weird human   odd behaviour or clothes, normal body, normal eyes. Always safe.
//   Monster       a monster from the moment you see it.
//   Disguised     looks human, but its eyes light up every few seconds. No human's do.
// Never add a creature without a body tell, and never give a human one.

export const Config = {
  Difficulty: {
    // fires: how many times a car can be cleansed    quota: people needed at the last stop
    // penalty: added to the quota per human burned   creatures: how many of the 11 stops after the first have one
    // humans: people waiting in a whole shift, dealt separately so creatures never use up their places
    // double: chance a second creature comes with it   runner: chance a monster is a sprinter
    // feed: seconds between meals                    flash: seconds between eye flashes
    Normal: { fires: 4, quota: 7, penalty: 1, creatures: 9, humans: 11, feed: 40, flash: 3, double: 0.3, runner: 0.4 },
    Hard: { fires: 3, quota: 8, penalty: 2, creatures: 10, humans: 10, feed: 32, flash: 4.5, double: 0.4, runner: 0.55 },
    Nightmare: { fires: 2, quota: 8, penalty: 3, creatures: 11, humans: 9, feed: 26, flash: 6, double: 0.5, runner: 0.7 },
  },
  Shift: {
    stops: 12,
    stopSeconds: 24,
    rideSeconds: 14,
    gap: 5, // seconds between them
    behind: 0.14, // a creature stays this far behind the last human still on the platform
    // Sprinters wait until every human is aboard, freeze for a moment, then run flat out.
    sprint: 0.25, // share of the hallway, a second. Four seconds end to end
    windup: 0.6,
    runnerBehind: 0.3, // they hang back further, so there's still time to hit the doors
    runnersFrom: 3, // first stop with a sprinter
    doublesFrom: 5, // first stop with two creatures
    together: 0.35, // seconds between two creatures
    walk: 0.068, // share of the walk down the hallway, a second
    seats: 8, // per car
    weird: 0.4, // share of humans who are odd
    patience: [4, 8], // how long a creature stands at shut doors before giving up
  },
  Power: {
    full: 100,
    doors: 5, // per second, holding the train doors shut at a stop
    cockpit: 4, // per second, cockpit door shut
    camera: 0.6, // per second, while on a camera
    charge: 4, // per second, while the train is moving
    back: 25, // after a blackout, everything returns at this much
    blackoutCharge: 3, // during a blackout, moving or not
  },
  Doors: { closeSeconds: 0.55, blockAt: 0.65 },
  Feeding: {
    monster: 0.7, // monsters eat this much faster
    shy: 9, // how long it will hold off while its car is being watched
    transformAt: 2, // meals before a disguised creature stops pretending and is fully formed
    // Fully formed creatures want you. They charge the cockpit as soon as they're aboard or formed,
    // again every two meals, and whenever their own car has nothing left to eat.
    charge: 2.5, // seconds of warning before one runs
    grace: 7, // seconds from the last passenger to it reaching the cockpit
  },
  Burn: {
    seconds: 3, // warning before it fires; press again to cancel
    // Fire in one car sends every creature in the other one running for the cockpit.
    reach: { 1: 2.2, 2: 3.4 }, // seconds to get there, by the car it starts in
    pound: 4, // how long it beats on a shut door before giving up
  },

  Disguised: ["Glutton", "Starer", "Shifter", "Twitcher", "Carrier"],
  Monsters: ["Lurker", "Doll", "Scarecrow", "Hunch", "Spider", "Wendigo", "Spiny", "Roach", "Flesh", "Reptile", "Gurgle"],
  Oddities: ["Mutter", "Laugh", "Hum", "Wall", "Dance", "Rock", "Coat", "Umbrella", "Costume"],
  // The first stop each creature can turn up at.
  Unlock: {
    Lurker: 2, Doll: 2, Twitcher: 2, Hunch: 3, Scarecrow: 3, Glutton: 3, Spider: 4, Starer: 4,
    Wendigo: 5, Shifter: 6, Spiny: 6, Flesh: 7, Roach: 7, Carrier: 7, Reptile: 8, Gurgle: 8,
  },
};
