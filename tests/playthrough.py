"""Plays whole shifts through the real page in a headless browser, looking for errors.
Needs: pip install playwright, and `npm start` running. Usage: python3 tests/playthrough.py [folder for pictures]"""
import sys
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else None
BOT = """([level, seed]) => { const g = game; g.begin(level); g.freeze(true); const found = {}; let flash = 0;
  for (let i = 0; i < 30 * 900 && !(g.mode === 'report'); i++) { const s = g.state;
    if (i % 12 === 0 && s.phase !== 'Won' && s.phase !== 'Lost') {
      const bad = s.people.some(p => p.car === 0 && p.kind !== 'Human' && p.at > .78 && (p.id * 7 + seed) % 10 > (p.monster ? 0 : 3));
      if (s.phase === 'Stopped' && s.doorsWanted !== bad) g.press.doors();
      const cam = ['Car1', 'Car2', 'Platform', 'Cockpit'][Math.floor(i / 60) % 4]; g.setCam(cam);
      const brace = s.hunting || !!s.burning || s.people.some(p => p.rush || p.charge > 0); if (brace !== s.cockpitShut) g.press.cabin();
      let worst = null; for (const p of s.people) if (p.car && (p.kind !== 'Human' || p.turned)) { found[p.id] = (found[p.id] || 0) + .4; if (found[p.id] > 14) worst = p; }
      if (worst && !s.burning && s.fires) { const h = s.people.find(p => p.car === worst.car && p.kind === 'Human' && !p.turned);
        g.setCam('Car' + worst.car); if (h && g.Rules.seated(s, 3 - worst.car) < 8) { g.pick(h.id); g.press.move(); } else { g.press.burn(); g.press.burn(); } }
      if (i % 240 === 0) g.shoot(); }
    g.tick(1 / 30); }
  const r = { mode: g.mode, verdict: document.getElementById('verdict').textContent, delivered: g.state.delivered, burned: g.state.burned, eaten: g.state.eaten, boarded: g.state.log.length, figures: g.visitors.figures.size, geometries: g.view.renderer.info.memory.geometries };
  g.freeze(false); return r; }"""
bad = []
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"])
    page = b.new_page(viewport={"width": 640, "height": 360})
    page.on("pageerror", lambda e: bad.append(str(e)))
    page.on("console", lambda m: bad.append(m.text) if m.type == "error" and "ERR_" not in m.text else None)
    page.goto("http://127.0.0.1:5188/index.html#debug")
    page.wait_for_function("document.body.dataset.mode === 'title'", timeout=90000)
    for level in ("Normal", "Hard", "Nightmare"):
        for seed in range(2):
            print(level, page.evaluate(BOT, [level, seed]))
            if out and seed == 0:
                page.wait_for_timeout(300); page.screenshot(path=f"{out}/report_{level}.png")
    for name in "click camera chime slide bolt radio good bad brake step clack fed transform knock arm burn blackout scream lurker hunch spider wendigo flesh gurgle doll scarecrow spiny roach reptile".split():
        page.evaluate("n => game.Sound.play(n)", name)
    b.close()
print("errors:", bad or "none")
sys.exit(1 if bad else 0)
