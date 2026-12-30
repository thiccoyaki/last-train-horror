"""Packs assets/models/*.glb into one models.json, which every web host will serve."""
import base64, glob, json, os
here = os.path.join(os.path.dirname(__file__), "..", "assets")
rows = [{"name": os.path.basename(f)[:-4], "glb": base64.b64encode(open(f, "rb").read()).decode()} for f in sorted(glob.glob(here + "/models/*.glb"))]
with open(here + "/models.json", "w") as out:
    out.write("[\n" + ",\n".join(json.dumps(r) for r in rows) + "\n]\n")
print(len(rows), "models,", os.path.getsize(here + "/models.json") // 1024, "KB")
