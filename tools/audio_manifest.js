// Lists every clip to make: node tools/audio_manifest.js > tools/audio_manifest.json
import { DISPATCH, BOARDING } from "../src/voices.js";
import { LINES } from "../src/lore.js";

const out = [];
const urgent = new Set(["sprint", "blackout", "rush", "hunting"]);
for (const [id, text] of Object.entries(DISPATCH)) out.push({ id: "d_" + id, type: "tts", voice: "dispatcher", style: urgent.has(id) ? "urgent" : "tired", text });
LINES.Mutter.forEach((text, i) => out.push({ id: `pax_Mutter_${i}`, type: "tts", voice: "oldman", style: "mumble", text }));
BOARDING.forEach((text, i) => out.push({ id: `pax_Board_${i}`, type: "tts", voice: ["man", "woman", "oldman", "girlish"][i % 4], style: "plain", text }));

const sfx = (id, seconds, text, more = {}) => out.push({ id, type: "sfx", seconds, text, ...more });
const DRY = "Isolated close-up horror game sound effect, no music, no speech. ";
const HALL = "Horror game creature sound echoing down a long tiled subway corridor, no music, no speech. ";
const M = {
  lurker: ["wet deep throaty growl from something crouching, with clicking teeth", "vicious guttural shriek with gnashing teeth"],
  doll: ["broken antique music box playing three slow detuned notes over the scrape of porcelain sliding on tile", "high glassy porcelain screech, like a child's giggle played backwards and distorted"],
  scarecrow: ["dry straw rustling, creaking wood and a muffled moan through sackcloth", "hoarse ragged scream muffled by sackcloth, straw thrashing"],
  hunch: ["pained croaking wheeze with bones popping one by one", "long hoarse death-rattle scream"],
  spider: ["many hard sharp legs tapping fast over tile with a wet chitter", "piercing chittering screech, legs skittering"],
  wendigo: ["haunting hollow elk bugle bending into a low human moan", "distorted stag scream mixed with a roaring human voice"],
  spiny: ["quills rattling like a rattlesnake with a slow hissing inhale", "sharp hissing shriek, quills rattling violently"],
  roach: ["giant cockroach, dense chitinous clicking and dry wing flutter", "loud insect hiss and frantic buzzing wings"],
  flesh: ["wet raw flesh squelching with ragged pained breathing", "agonised raw-throated human scream"],
  reptile: ["deep rumbling crocodile bellow and slow hiss", "explosive crocodile roar with jaws snapping"],
  gurgle: ["drowned wet gurgling, water bubbling in a huge throat", "enormous wet gurgling roar"],
};
for (const [name, [near, attack]] of Object.entries(M)) {
  sfx(`${name}_1`, 3, HALL + near);
  sfx(`${name}_2`, 2.5, DRY + near + ", closer and more agitated");
  sfx(`${name}_attack`, 1.8, DRY + attack);
}
sfx("scream", 2.2, DRY + "sudden loud jumpscare: monstrous layered scream right in the face, instant attack");
sfx("knock", 1.2, DRY + "three huge desperate bangs of fists on a heavy steel door from the other side");
sfx("fed", 2.6, DRY + "a person's cut-off scream heard through a train wall, then wet tearing and crunching");
sfx("transform", 2.6, DRY + "human body violently transforming, bones cracking, skin tearing, a voice dropping into a growl");
sfx("burn", 3.2, DRY + "flamethrowers igniting inside a metal train car, a huge whoosh and roaring fire");
sfx("slide", 1.4, DRY + "old subway train doors sliding and thudding, pneumatic hiss");
sfx("bolt", 0.8, DRY + "heavy steel door slammed and bolted");
sfx("chime", 1.8, "Old subway station two-tone arrival chime from a worn-out speaker, no speech");
sfx("brake", 4, "Old subway train braking into a station, steel wheels squealing, heard from inside the cab, no music");
sfx("blackout", 2, DRY + "electrical breaker blowing and all machinery powering down");
sfx("run", 0.6, DRY + "two very fast heavy bare footsteps slapping on tile, with echo");
sfx("step", 0.5, DRY + "one shoe footstep on a tiled subway floor, quiet echo");
sfx("camera", 0.5, DRY + "old CCTV monitor switching channel, short static click");
sfx("arm", 2.8, DRY + "industrial warning buzzer pulsing with gas hissing");
sfx("laugh_1", 2.5, "One tired woman laughing quietly to herself on a train, no other people, no music");
sfx("laugh_2", 2.5, "One old man giggling nervously to himself, no other people, no music");
sfx("hum_1", 4, "One woman quietly humming an aimless tune to herself on a train, no words, no instruments");
sfx("hum_2", 4, "One man quietly humming low and tunelessly, no words, no instruments");
sfx("loop_train", 10, "Inside an old subway train running through a tunnel, steady rumble and rail clatter, seamless loop, no voices", { loop: true });
sfx("loop_hall", 10, "Empty underground subway station at night, faint electrical hum, distant drips and air, seamless loop, no voices", { loop: true });
sfx("loop_dread", 10, "Very low dark horror drone with slow breathing texture, seamless loop, no melody", { loop: true });
if (new Set(out.map((c) => c.id)).size !== out.length) throw new Error("two clips share an id");
console.log(JSON.stringify(out, null, 1));
