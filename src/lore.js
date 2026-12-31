// Names, places and everything the dispatcher says. Carried over from the Roblox version.
export const STATIONS = ["Last Light", "Thistle End", "North Reservoir", "Widow's Walk", "Salt Cellar", "Quiet Junction",
  "Ember Street", "Fennel Row", "Dusk Avenue", "Under Chapel", "Vesper Hill", "Harbor Road", "Terminal"];
export const MOODS = ["Bright", "Bright", "Dim", "Bright", "Emergency", "Dim"];
const FIRST = "Mara Theo Inez Rufus Dot Silas Wren Otto Pearl Hugo Nell Amos Iris Gus Cleo Ned Faye Abel Ruth Milo Edie Jonah Vera Cass".split(" ");
const LAST = "Pike Lund Marsh Vane Holt Quill Bram Sorrel Finch Crane Dell Rook Thorne Wick Yates Moss".split(" ");
const any = (l) => l[Math.floor(Math.random() * l.length)];
export const newName = () => `${any(FIRST)} ${any(LAST)}`;
// True, but never the whole truth.
export const RADIO = {
  Lurker: "Something black is crouching at the next stop. It isn't a bag.",
  Hunch: "Caller says it walks bent over. Says it saw him.",
  Spider: "It's got a skull and far too many legs. Doors, please.",
  Wendigo: "Antlers. On the platform. Shut the doors.",
  Flesh: "Next one's got no skin. He's asking for the train.",
  Gurgle: "If you hear gargling up ahead, keep those doors shut.",
  Doll: "There's a little girl on her own up ahead. Don't.",
  Scarecrow: "A scarecrow's been left at the next stop. It wasn't there an hour ago.",
  Spiny: "Cleaner found spines in the tiles at the next one.",
  Roach: "It came out of the drains ahead. It's as tall as a man.",
  Reptile: "Claw marks all the way down the next hallway.",
  Glutton: "Passengers went missing on the earlier train. One man looked very full.",
  Starer: "If one of them won't stop looking at your camera, look back.",
  Shifter: "Witness gave us three descriptions of the same person.",
  Twitcher: "Someone ahead keeps jerking about. Check the eyes.",
  Carrier: "Earlier train arrived full. Nobody aboard was alive. Count carefully.",
  Mutter: "Somebody ahead is talking to themselves. Probably harmless.",
  Laugh: "Reports of laughing on the next platform. Could be nothing.",
  Hum: "You'll hear humming at the next one. Long night for everybody.",
  Wall: "One up ahead won't turn round. Some people are shy.",
  Dance: "There's dancing on the next platform. Don't ask me.",
  Rock: "Somebody ahead can't sit still. Nerves, maybe.",
  Coat: "Man in a winter coat ahead. In this heat.",
  Umbrella: "Open umbrella, indoors, next stop. Takes all sorts.",
  Costume: "Fancy dress party let out near the next stop.",
};
export const LINES = {
  Mutter: ["...fourteen, fifteen, fourteen...", "she said Tuesday", "not my coat", "did I lock it"],
  Laugh: ["ha ha ha", "oh, that's good", "hee hee", "stop it, stop"],
  Hum: ["hmm hm hmmm", "la da dum", "mm-hm-hmm"],
};
export const speak = (kind) => any(LINES[kind]);
export const WHAT = {
  Human: "human", Glutton: "Glutton", Starer: "Starer", Shifter: "Shifter", Twitcher: "Twitcher", Carrier: "Carrier",
};
export const FATES = { Home: "home safe", Burned: "burned", Eaten: "eaten", Turned: "turned", Aboard: "still aboard" };
