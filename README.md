# REDLINE

A first-person WebXR action game for Quest 3 (and desktop). Your heart runs the implant in your chest:
under 60 BPM it shuts you down, so you keep it up the only way that works. Punch, grab, throw, shoot,
and never stop moving.

Built on the BAYHEM engine (three.js r170 + Vite, all procedural: no asset files).

## ∞ EVERY DOOR (the main mode)
An endless run. Every stairwell door opens in another country at another hour: Moscow rooftops at dawn
(leap the alleys, crash through a window), a Tokyo back street at midnight, a Tijuana market at sunset,
a Hong Kong office floor at blue hour, a Norilsk freight yard in the snow, a Los Angeles parking level,
a Chicago bank lobby. Tokyo, Norilsk and Chicago are built from BAYHEM's art (Tokyo Scramble, Port of Victory,
Downtown Haven).
Each room is a short scripted beat with its own set piece (gunship, ramming van, fireworks stall, window
breach, container drop, car-bomb chain). The exit door always opens when you reach it; the draining heart
is what keeps you killing. Die and you are back at door one in a second (trigger / R).

`?level=endless&world=tokyo&seed=7` starts in a given world. Code: `src/levels/endless/`.

## Level 1: CODE BLUE (`?level=redline`)
Meridian Medical, golden hour. A scripted run with set pieces, BAYHEM-style:

1. **Wake**: flatline on a gurney in the glass skybridge. CLEAR. CLEAR. You're back.
2. **Fists**: one of theirs walks down the bridge. Hit him, take his gun.
3. **Bridge**: a gunship rises beside the glass and walks its cannon down the bridge behind you. Run.
4. **Deck**: the top deck of the parking structure. Goons from the far stairs and the ramp. Red drums.
5. **SUV**: something comes up the ramp flat out, launches off the barrier and flips into the rows.
6. **Gunship**: it comes back. Launcher on the barrier. It goes over the north parapet.
7. **Zip**: sirens. Grab the hoist-cable trolley on the south parapet and ride it across the street.
8. **Roof**: finish it.

## The heart
| BPM | Band | What happens |
|---|---|---|
| < 60 | FLATLINING | colour drains, the monitor screams; at 0 you die |
| 60–119 | ALIVE | no health regen |
| 120+ | REDLINE | health regenerates, hits land harder |
| 200 | OVERDRIVE | 6 s of bullet time, you move at full speed |

Kills, punches, throws, near misses, explosions, adrenaline shots and sprinting push it up. It always drains.

## Controls
- **VR**: grip = grab (point at a gun and grip to pull it to you; grab a goon by the collar), let go mid-swing = throw,
  trigger = fire, swing an empty fist = punch, A/X = dash,
  duck while running = slide, run at low cover = vault, left stick = move, right stick = snap turn,
  right stick click = comfort vignette. Bring a syringe to your chest to inject.
- **Desktop**: mouse = aim, left / right click = right / left hand fire, E = grab, Q = throw, F = punch (lunges at a goon in reach),
  C / Ctrl = slide, Space = dash, Shift = sprint, run at a barrier or bonnet = vault.
- Guns never reload. Empty it, throw it at someone, take the next one.

## Run
```
npm install
npm run dev          # http://localhost:5173  (Quest: open the Network URL over https or adb reverse)
npm run build        # dist/  (GitHub Pages workflow deploys it on push to main)
```
URL options: `?beat=<name>` jumps to a beat (fists, bridge, deck, suv, gunship, zip, ride, roof, outro),
`?demo` plays it on autopilot, `?capture` is the deterministic screenshot mode used by `tools/shot.cjs`.
