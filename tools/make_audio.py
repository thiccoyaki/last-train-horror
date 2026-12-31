"""Makes Last Train's voices and sound effects with ElevenLabs, on your own PC with your own key.

The key is read from story-forge's .env and only ever sent to ElevenLabs. It isn't printed,
copied or saved. Run it again any time: clips that already exist are skipped, so to redo one,
delete its mp3 from the raw folder first.
"""
import json, os, sys, time, urllib.error, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
API = "https://api.elevenlabs.io/v1/"
ENV_PLACES = [HERE / ".env", Path.home() / "Documents" / "Hydra LLC" / "GIT Repos" / "story-forge" / ".env"]
# First name found in your voices wins. Change these, or put a voice id in voices.json.
WANT = {
    "dispatcher": ["Bill", "Brian", "George", "Daniel", "Adam"],
    "oldman": ["Bill", "George", "Callum", "Clyde"],
    "man": ["Chris", "Will", "Liam", "Eric", "Adam"],
    "woman": ["Sarah", "Alice", "Matilda", "Rachel"],
    "girlish": ["Jessica", "Laura", "Lily", "Aria"],
}
STYLE = {  # stability, similarity, style, speed
    "tired": (0.42, 0.75, 0.3, 0.95), "urgent": (0.28, 0.75, 0.6, 1.1),
    "mumble": (0.3, 0.7, 0.45, 0.85), "plain": (0.45, 0.75, 0.25, 0.95),
}


def key():
    if os.environ.get("ELEVENLABS_API_KEY"):
        return os.environ["ELEVENLABS_API_KEY"].strip()
    for p in ENV_PLACES:
        if p.exists():
            for line in p.read_text(encoding="utf-8").splitlines():
                if line.strip().startswith("ELEVENLABS_API_KEY="):
                    k = line.split("=", 1)[1].strip().strip("\"'")
                    if k and k != "sk_...":
                        print(f"Using the key in {p}")
                        return k
    sys.exit("No ElevenLabs key found. It should be in story-forge's .env as ELEVENLABS_API_KEY=...")


def call(path, k, body=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None)
    req.add_header("xi-api-key", k)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    for wait in (4, 12, 30, None):
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")[:300]
            if e.code in (429, 500, 502, 503) and wait:
                time.sleep(wait)
                continue
            raise RuntimeError(f"{e.code}: {msg}") from None
        except (urllib.error.URLError, TimeoutError) as e:
            if not wait:
                raise RuntimeError(f"couldn't reach ElevenLabs: {e}") from None
            time.sleep(wait)


def choose(voices):
    mine = HERE / "voices.json"
    fixed = json.loads(mine.read_text(encoding="utf-8")) if mine.exists() else {}
    out = {}
    for role, names in WANT.items():
        if fixed.get(role):
            out[role] = (fixed[role], "from voices.json")
            continue
        hit = next((v for n in names for v in voices if v["name"].split(" ")[0].strip(",-").lower() == n.lower()), None)
        hit = hit or (voices[len(out) % len(voices)] if voices else None)
        if not hit:
            sys.exit("Your ElevenLabs account has no voices to use.")
        out[role] = (hit["voice_id"], hit["name"])
    return out


def main():
    clips = json.loads((HERE / "audio_manifest.json").read_text(encoding="utf-8"))
    RAW.mkdir(exist_ok=True)
    todo = [c for c in clips if not (RAW / (c["id"] + ".mp3")).exists()]
    if not todo:
        print("Everything's already made. Tell Claude it's done.")
        return
    k = key()
    cost = sum(len(c["text"]) if c["type"] == "tts" else round(c["seconds"] * 40) for c in todo)
    print(f"\n{len(todo)} clips to make, up to about {cost:,} credits.")
    try:
        sub = json.loads(call("user/subscription", k))
        print(f"You have {sub['character_limit'] - sub['character_count']:,} credits left this month ({sub.get('tier', '?')} plan).")
    except Exception as e:
        print("(Couldn't check your balance:", e, ")")
    voices = choose(json.loads(call("voices", k)).get("voices", [])) if any(c["type"] == "tts" for c in todo) else {}
    for role, (_, name) in voices.items():
        print(f"  {role:11} {name}")
    if input("\nMake them? Type y and press Enter: ").strip().lower() != "y":
        print("Nothing made, nothing spent.")
        return
    failed = []
    for i, c in enumerate(todo, 1):
        print(f"[{i}/{len(todo)}] {c['id']} ", end="", flush=True)
        try:
            if c["type"] == "tts":
                st, sim, style, speed = STYLE[c["style"]]
                data = call(f"text-to-speech/{voices[c['voice']][0]}?output_format=mp3_44100_128", k, {
                    "text": c["text"], "model_id": "eleven_multilingual_v2",
                    "voice_settings": {"stability": st, "similarity_boost": sim, "style": style, "speed": speed, "use_speaker_boost": True}})
            else:
                body = {"text": c["text"], "duration_seconds": c["seconds"], "prompt_influence": 0.45, "model_id": "eleven_text_to_sound_v3"}
                if c.get("loop"):
                    body["loop"] = True
                try:
                    data = call("sound-generation?output_format=mp3_44100_128", k, body)
                except RuntimeError as e:
                    if not str(e).startswith(("400", "404", "422")):
                        raise
                    body["model_id"] = "eleven_text_to_sound_v2"  # some options only work on the older model
                    data = call("sound-generation?output_format=mp3_44100_128", k, body)
            part = RAW / (c["id"] + ".part")
            part.write_bytes(data)
            part.replace(RAW / (c["id"] + ".mp3"))
            print("ok")
        except Exception as e:
            print("FAILED", e)
            failed.append(c["id"])
            if str(e).startswith("401") or "quota" in str(e).lower():
                break
    print(f"\nDone. {len(todo) - len(failed)} made" + (f", {len(failed)} failed: run this again to retry." if failed else ". Tell Claude it's done."))


if __name__ == "__main__":
    main()
