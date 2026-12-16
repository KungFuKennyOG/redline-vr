# REDLINE: notes for Claude sessions

- Engine is forked from github.com/KungFuKennyOG/bayhem-vr (src/*.js). Level code lives in src/levels/redline/.
- Kenny's rules (docs/BAYHEM-QUALITY.md): every set piece must be SEEN (gaze-gate the money shot); reaching the
  marker always moves the beat on (never gate on enemies); never move the head from code in VR (moving the rig is ok);
  judge polish with independent screenshot reviews; Quest budget: no post, fixed light pool, watch overdraw.
- Scripted beats, not arena/waves (Kenny, 2026-12-16).
- Files: arena.js (the whole location: skybridge, NW tower, deck, ramp, roof across the street, zipline cable),
  game.js (combat + heart hooks), heart.js (BPM system), player.js (two hands, grab/throw/punch, desktop + VR),
  pickups.js (guns/syringes on the floor), setpieces.js (gunship, SUV, glass, zipline), director.js (beats),
  monitor.js (heart-monitor HUD on the score canvas / VR wrist), auto.js (autopilot).
- Screenshots: `npm run dev`, then `node tools/shot.cjs "beat=deck" /tmp/shots/x 30,300 960 540`
  (in the cloud container: `PW=/home/user/tooling/node_modules/playwright-core CHROME=/usr/bin/google-chrome`).
  `?capture` turns on the autopilot and god mode; add `&mortal` to allow dying, `&noauto` to stand still.
- Endless mode (default level, `src/levels/endless/`): kit.js (room kit: walls, alcoves, vestibule doors, gaps, panes,
  shopfront facade), worlds.js (world builders, each sets `k.meta`), run.js (room chain, door swap, leaps,
  set pieces, death + in-place restart), index.js (level entry). Every room is x in [-W/2, W/2], z in [-L, 0].
  Test one world: `node tools/shot.cjs "level=endless&world=moscow&seed=3" /tmp/shots/x 60,300`.
- Worlds reuse BAYHEM art where it exists (Kenny, 2026-12-16: "there's tokyo assets already in bayhem"): copy the art
  modules into `src/levels/endless/<name>/` and feed them our own layout. Done: `tokyo/` (tokyo-scramble city, signs,
  facade, vending), `port/` (containers, cranes: Norilsk), `lobby/` (downtown-haven lobby: Chicago, an interior world).
  Not yet used: iron-lady (Paris quays + tower), lights-out (Chinese signs, simplified script), whiteout (alpine station,
  cabin), airport terminal, downtown-haven subway. `landmarks.js` holds our own location kit (panel blocks, chimneys,
  Stalinist tower, sign boards in any script, palms, painted hills). CJK signs use system fonts (Quest has them).
- UI identity (Kenny, 2026-12-16: must NOT look like Bayhem): white / black / one red (#ff1e2d), hard slanted slabs,
  no chrome gradients, no glow, no rounded pills. Barlow Condensed italic 900 for callouts and titles, IBM Plex Mono
  for data. Helpers `FD/FB/FM/RED/INK` are exported from src/hud.js. Anton/Oswald remain for in-world signage only.
- Commits end with the session's Co-Authored-By / Claude-Session trailer lines.
