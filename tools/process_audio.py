"""Turns raw ElevenLabs clips into the game's audio: python3 tools/process_audio.py <raw folder>

Trims silence, evens out loudness, puts the dispatcher through a walkie-talkie, and packs it all
into assets/audio.json. Needs ffmpeg."""
import base64, json, re, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
raw = Path(sys.argv[1])
clips = json.loads((ROOT / "tools" / "audio_manifest.json").read_text())
TRIM = "silenceremove=start_periods=1:start_threshold=-48dB,areverse,silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.08,areverse"
# Small speaker: narrow band, crushed and overdriven, with hiss under the voice and a squelch click
# and tail either side.
RADIO = ("[0:a]{trim},aresample=44100,highpass=f=420:p=2,highpass=f=420,lowpass=f=2900:p=2,lowpass=f=3100,acompressor=threshold=-26dB:ratio=9:attack=2:release=60:makeup=8,"
         "equalizer=f=1700:t=q:w=1.1:g=6,volume=9dB,asoftclip=type=hard:threshold=0.7,acrusher=bits=9:mode=log:aa=1:mix=0.35,highpass=f=350,lowpass=f=3300,adelay=130[v];"
         "anoisesrc=color=white:amplitude=0.05:duration={hiss}:seed=5,highpass=f=700,lowpass=f=3600,afade=t=in:d=0.02[h];"
         "anoisesrc=color=white:amplitude=0.55:duration=0.055:seed=2,highpass=f=900,lowpass=f=3400[c1];"
         "anoisesrc=color=white:amplitude=0.5:duration=0.17:seed=3,highpass=f=800,lowpass=f=3200,afade=t=out:st=0.05:d=0.12,adelay={end}[c2];"
         "[v][h][c1][c2]amix=inputs=4:duration=longest:normalize=0")
LOUD = {"dispatcher": -17, "pax": -20, "sfx": -16, "loop": -22}


def run(*a):
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-y", *map(str, a)], capture_output=True, text=True)
    if p.returncode:
        raise SystemExit(p.stderr[-1500:])
    return p.stderr


def length(f):
    h, m, s = re.search(r"Duration: (\d+):(\d+):([\d.]+)", run("-i", f, "-f", "null", "-")).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)


def mean_loud(f):
    """Loudness of the loud part, so short and long clips match."""
    err = run("-i", f, "-af", "volumedetect", "-f", "null", "-")
    return float(re.search(r"mean_volume: ([-\d.]+)", err)[1]), float(re.search(r"max_volume: ([-\d.]+)", err)[1])


rows, missing = [], []
with tempfile.TemporaryDirectory() as t:
    t = Path(t)
    for c in clips:
        src = raw / (c["id"] + ".mp3")
        if not src.exists():
            missing.append(c["id"])
            continue
        a, b, out = t / "a.wav", t / "b.wav", t / "o.mp3"
        kind = "loop" if c.get("loop") else c["type"] if c["type"] == "sfx" else "dispatcher" if c["voice"] == "dispatcher" else "pax"
        if kind == "loop":  # keep the ends exactly as made, or the loop clicks
            run("-i", src, "-ac", 1, "-ar", 44100, a)
        else:
            run("-i", src, "-af", TRIM, "-ac", 1, "-ar", 44100, a)
        if kind == "dispatcher":
            end = length(a) + 0.2
            run("-i", a, "-filter_complex", RADIO.format(trim="anull", hiss=round(end + 0.02, 2), end=int(end * 1000)), "-ac", 1, "-ar", 44100, b)
        elif kind == "pax":  # across a train car, through a cheap microphone
            run("-i", a, "-af", "highpass=f=180,lowpass=f=5200,acompressor=threshold=-24dB:ratio=3", b)
        else:
            run("-i", a, "-af", "highpass=f=28" + ("" if kind == "loop" else ",afade=t=in:d=0.004"), b)
        mean, peak = mean_loud(b)
        gain = min(LOUD[kind] - mean, 14)
        fmt = ["-c:a", "libmp3lame", "-b:a", "48k" if kind in ("dispatcher", "pax") else "72k", "-ar", 24000 if kind == "dispatcher" else 32000]
        run("-i", b, "-af", f"volume={gain:.2f}dB,alimiter=limit=0.89:level=disabled", "-ac", 1, *fmt, out)
        rows.append({"name": c["id"], "loop": bool(c.get("loop")), "mp3": base64.b64encode(out.read_bytes()).decode()})
dest = ROOT / "assets" / "audio.json"
dest.write_text("[\n" + ",\n".join(json.dumps(r) for r in rows) + "\n]\n")
print(f"{len(rows)} clips, {dest.stat().st_size // 1024} KB" + (f", missing: {', '.join(missing)}" if missing else ""))
