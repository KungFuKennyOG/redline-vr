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
- Commits end with the session's Co-Authored-By / Claude-Session trailer lines.
