import * as THREE from 'three';
import { range, clamp, damp } from '../../rng.js';
import { arrivedAtMarker } from '../../beats.js';
import { BRIDGE, TOWER, DECK, RAMP, ROOF, ZIP } from './arena.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// =====================================================================================
//  CODE BLUE: the beats. You flatline on a gurney in the skybridge, get shocked back,
//  fight your way through the parking deck on a heart that won't stay up on its own, and
//  leave down a hoist cable to the roof across the street.
//    wake -> fists -> bridge (gunship strafe) -> deck -> suv -> gunship -> zip -> ride -> roof -> outro
//  Triggers are positional / event driven for real play; the autopilot walks the same route
//  for ?demo / ?capture. Reaching a marker always moves the beat on (docs/BAYHEM-QUALITY.md).
// =====================================================================================
export class Director {
  constructor(game, hud, audio, setp, auto, trailer, L) {
    Object.assign(this, { g: game, hud, audio, sp: setp, auto, trailer, L });
    this.stepIdx = -1; this.t = 0; this.total = 0; this.done = false;
    this.duskTarget = game.dusk;
    const g = game, H = game.heart;
    const T = trailer ? 0.7 : 1;
    const say = (line, d = 3) => { hud.subtitle('DOC', line, d); audio.play('radio_squelch', { volume: 0.35 }); };
    const later = (t, fn) => g.fx.later(t, fn);
    const alive = (f) => g.enemiesAlive(f);
    const hx = () => g.headPos.x, hz = () => g.headPos.z;
    const A = auto;
    const ground = (x, z, o = {}) => ({ p: V(x, 0, z), nav: 'ground', ...o });
    const line = (x, z, o = {}) => ({ p: V(x, 0, z), nav: null, ...o });
    const S = (o) => g.spawnSoldier(o);
    const holding = (k) => g.player && g.player.hands.some(h => h.held?.kind === k);
    const W = this.world = g.world;
    // keep the pressure on: top a fight up from the doors / ramp while the beat lasts
    this.feed = null;
    // pacing: Kenny wants it relentless, so every feed runs ~35% faster and two goons deeper than written
    const feedFrom = (spots, max, every = 3.5) => { this.feed = { spots, max: max + 2, every: every * 0.65, t: 1.0, i: 0 }; };
    this.steps = [
      // ---------------------------------------------------------------- 1. flatline, CLEAR, CLEAR, you're back
      { name: 'wake', wp: null, music: 0.0, dusk: 0.1, enter: () => {
          H.bpm = 0; H.shown = 0; H.enabled = false;
          hud.black.material.opacity = 1;
          if (g.player) { g.player.camDip = 1; g.player.camDipRate = 0.3; }
          audio.play('flatline', { volume: 0.9 });
          later(0.6, () => say('Charging. Three hundred.', 1.6));
          const shock = (k) => {
            audio.play('punch', { volume: 1, pitch: 0.5 }); audio.play('impact_metal', { volume: 0.6, pitch: 0.4 }); audio.play('ear_ring', { volume: 0.5 });
            hud.white.material.opacity = 0.95; hud.black.material.opacity = k ? 0.45 : 0.85;
            g.haptic(1, 220); if (g.player) g.player.shake = 1.2;
          };
          later(2.0, () => { say('CLEAR!', 0.9); });
          later(2.6, () => shock(0));
          later(3.6, () => say('Nothing. Again — CLEAR!', 1.2));
          later(4.6, () => { shock(1); H.bpm = 0; H.add(118, null); H.shown = 40; });
          later(5.0, () => audio.play('slowmo_out', { volume: 0.6 }));
          later(6.2, () => { hud.showTitle(V(-36, 2.2, -18.5), 'REDLINE', 'LEVEL 1  •  CODE BLUE', trailer ? 3.5 : 4.5); audio.startMusic(); });
          later(8.4, () => say('You\'re back. Don\'t thank me. The thing they put in your chest runs on adrenaline.', 3.8));
          later(12.4, () => say('Keep that heart over sixty or it shuts you down. So: hurt people. Fast.', 3.6));
          A?.go([line(-45.5, -18.4)]);
        }, update: (t) => {
          if (t > 4.6) hud.black.material.opacity = Math.max(0, hud.black.material.opacity - this.dt * 0.6);
          hud.white.material.opacity = Math.max(0, hud.white.material.opacity - this.dt * 2.5);
        }, until: (t) => t > (trailer ? 11 : 15.5) },

      // ---------------------------------------------------------------- 2. one of theirs comes down the bridge: hit him, take the gun
      { name: 'fists', wp: null, music: 0.35, dusk: 0.12, enter: () => {
          H.enabled = true; H.drainMul = 0.45;
          hud.objective('Hit him before he finds the safety');
          const s = S({ x: TOWER.x0 - 1.2, z: BRIDGE.z, role: 'rusher', hp: 2.4, noNade: true, delay: 0.2 });
          s.stunT = trailer ? 3.5 : 7; this.first = s;
          later(0.4, () => say('One of theirs! Fists up — swing, don\'t think!', 2.8));
          A?.go([line(-41, -18.5, { slow: 0.6 })]);
        }, update: (t) => {
          if (A && this.first.alive && t > 2 && (this.fT = (this.fT || 0) - this.dt) <= 0) { this.fT = 0.8; A.go([line(this.first.pos.x - 1.1, this.first.pos.z)]); }
          for (const e of g.events) if (e.type === 'kill' && e.s === this.first) {
            later(0.8, () => { say(e.how === 'punch' || e.how === 'grab' ? 'Feel that? That\'s the good stuff. Grab his gun.' : 'Grab his gun!', 3); hud.objective(g.player?.mode === 'vr' ? 'Grip to pick up the gun' : 'E to pick up the gun'); });
            later(2.5, () => { if (!this.second) this.second = S({ x: TOWER.x0 - 0.8, z: BRIDGE.z + 0.6, delay: 1.2, noNade: true }); });
          }
        }, until: (t) => (holding('gun') && t > 4) || t > 40 * T },

      // ---------------------------------------------------------------- 3. the gunship comes up beside the glass and walks its gun down the bridge behind you
      { name: 'bridge', wp: V(TOWER.x1 + 1.5, 1.6, BRIDGE.z), music: 0.7, dusk: 0.15, enter: () => {
          H.drainMul = 0.8;
          hud.objective('Get off the bridge');
          later(0.6, () => { audio.play('heli_flyby', { x: -40, y: -10, z: -45, volume: 0.8 }); say('...What is that noise.', 2); });
          later(1.4, () => { this.sp.spawnHeli('bridge'); if (A) { g.cinematicLook = this.sp.heli.pos; g.cinematicW = 3; } });
          A?.go([line(-38, -18.4, { slow: 0.5 })]);
        }, update: (t) => {
          for (const e of g.events) {
            if (e.type === 'strafe') { say('RUN! Stairs, end of the bridge — GO!', 2.4); W.bridgeDark = true; if (A) later(1.6, () => { g.cinematicLook = null; }); A?.go([line(-31.5, -18.5, { sprint: true }), line(-27.6, -18.5, { sprint: true }), line(-24, -17, { sprint: true })]); }
            if (e.type === 'heliLeave') later(0.5, () => say('It\'s pulling off. It\'ll be back. They always come back.', 3));
          }
        }, until: (t) => (t > 1 && hx() > TOWER.x1 + 0.6) || (t > 60 * T && !this.sp.heli) },

      // ---------------------------------------------------------------- 4. the deck: goons out of the far stairs and up the ramp; push east
      { name: 'deck', wp: V(10, 1.6, -11), arrive: true, hunt: true, music: 0.85, dusk: 0.2, enter: () => {
          H.drainMul = 1;
          hud.objective('Cross the deck');
          later(0.5, () => say('Top deck. They\'re coming up the far stairs. Red barrels go bang — it\'s good for your heart.', 3.8));
          later(6, () => say('Grab one by the collar and throw him off the edge. Trust me.', 3));
          W.openDoor('sw', 3);
          S({ x: -25.4, z: 18.5, delay: 0.4, entry: V(-21, 0, 15) });
          S({ x: -25.4, z: 18.5, delay: 1.6, entry: V(-17.5, 0, 11), flanker: true });
          S({ x: -6, z: -9.5, delay: 0.8 });
          S({ x: 3, z: -13.5, delay: 2.2, entry: V(-2, 0, -12) });
          S({ x: 14, z: 0, delay: 3.2, role: 'rusher' });
          feedFrom([[-25.4, 18.5, -21, 15, 'sw'], [RAMP.x1 + 2, -3, 26, -3]], 5, 4);
          A?.go([ground(-22, -13, { slow: 0.6 }), ground(-14, -10.5, { slow: 0.55 }), ground(-4, -11, { slow: 0.5 }), ground(6, -11, { slow: 0.5 })]);
        }, until: (t) => t > 90 * T },

      // ---------------------------------------------------------------- 5. something big comes up the ramp
      { name: 'suv', wp: null, music: 0.9, dusk: 0.24, enter: () => {
          this.feed = null;
          hud.objective('Incoming!');
          this.sp.startSUV();
          later(0.2, () => say('Engine on the ramp — something big. Look east!', 2.6));
          A?.go([ground(9, -11.5, { slow: 0.4 })]);
          if (A) { g.cinematicLook = V(RAMP.x0, 1, -3); g.cinematicW = 3; }
        }, update: (t) => {
          for (const e of g.events) {
            if (e.type === 'suvAir' && A) { g.cinematicLook = this.sp.suv.v.root.position; g.cinematicW = 5; }
            if (e.type === 'suvCrash') {
              later(1.8, () => { g.cinematicLook = null; say('...Okay. Their problem, not yours.', 2.4); });
              S({ x: RAMP.x1 + 2, z: -3, delay: 2.5, entry: V(27, 0, -1) });
              S({ x: RAMP.x1 + 3, z: -1.5, delay: 3.5, entry: V(22, 0, 8) });
              S({ x: -25.4, z: 18.5, delay: 3, entry: V(-14, 0, 14) });
              W.openDoor('sw', 4);
            }
          }
        }, until: (t) => (this.sp.suv && (this.sp.suv.phase === 'tumble' || this.sp.suv.phase === 'wreck') && this.sp.suv.t > 2.5) || t > 25 },

      // ---------------------------------------------------------------- 6. the gunship comes back over the deck: launcher, rockets, cars chain, it goes over the edge
      { name: 'gunship', wp: V(2, 1.4, -12), hunt: true, music: 1.0, dusk: 0.3, enter: () => {
          g.cinematicLook = null;
          hud.objective('Grab the launcher');
          this.sp.spawnHeli('deck');
          this.launcherAt = V(2, 0.9, -12.6);
          g.pickups.spawn({ type: 'launcher', pos: this.launcherAt.clone(), vel: V(0, 0, 0), ammo: 4 });
          later(1.2, () => say('Told you. Launcher — on the barrier, north side. Take it!', 3));
          this.reLaunch = 14;
          S({ x: RAMP.x1 + 2, z: -3, delay: 4, entry: V(25, 0, 4) });
          A?.go([ground(2.5, -11.4, { slow: 0.8 })]);
          if (A) A.p.autoState.noGrab = false;
        }, update: (t) => {
          const H2 = this.sp.heli;
          if (g.player.hands.some(h => h.held?.type === 'launcher') && !this.gotL) { this.gotL = true; hud.objective('Shoot down the gunship'); hud.setWaypoint(null); }
          // ran dry and it's still up: another launcher arrives (a goon on the ramp carries one)
          if (H2 && H2.alive && H2.phase !== 'dying') {
            this.reLaunch -= this.dt;
            const anyL = g.pickups.list.some(p => p.type === 'launcher') || g.player.hands.some(h => h.held?.type === 'launcher' && h.held.gun.ammo > 0);
            if (anyL) this.reLaunch = Math.max(this.reLaunch, 6);
            if (!anyL && this.reLaunch <= 0) {
              // dry and it's still up: a fresh launcher on the barrier (and a goon on the ramp carrying another)
              this.reLaunch = 14;
              g.pickups.spawn({ type: 'launcher', pos: this.launcherAt.clone(), vel: V(0, 0, 0), ammo: 4 });
              hud.setWaypoint(this.launcherAt.clone().setY(1.4)); this.gotL = false;
              if (alive(s => s.gunType === 'launcher') === 0) S({ x: RAMP.x1 + 2, z: -3, entry: V(24, 0, -6), gunType: 'launcher', hp: 1 });
              later(0.4, () => say('Another launcher on the barrier! Hurry!', 2.4));
            }
            if (t > 150 * T) this.sp.killHeli();
          }
          for (const e of g.events) {
            if (e.type === 'heliDying') later(0.4, () => say('You hit it! It\'s going over — WATCH IT GO!', 2.6));
            if (e.type === 'heliCrash') { this.crashT = t; later(1.5, () => say('...I\'m going to need a bigger implant.', 2.6)); }
          }
        }, until: (t) => this.crashT !== undefined && t > this.crashT + 3.5 },

      // ---------------------------------------------------------------- 7. cops on the ramp: leave by the cable
      { name: 'zip', wp: V(ZIP.a[0], 1.6, ZIP.a[2] - 1), music: 0.95, dusk: 0.36, enter: () => {
          hud.objective(g.player?.mode === 'vr' ? 'Grab the cable trolley (grip)' : 'Grab the cable trolley (E)');
          audio.play('alarm_klaxon', { x: 40, y: -4, z: 0, volume: 0.6 });
          later(0.8, () => say('Sirens. You\'re not taking the stairs. South side — the hoist cable. Grab the bar and GO.', 3.6));
          this.sp.zipReady();
          // one hand on the bar, one on a trigger: a full Uzi (and a shot) leaning on the davit
          g.pickups.spawn({ type: 'uzi', pos: V(ZIP.a[0] - 0.9, 0.5, ZIP.a[2] - 0.6), vel: V(0, 0, 0), ammo: 32 });
          g.pickups.spawn({ type: 'syringe', pos: V(ZIP.a[0] + 0.8, 0.4, ZIP.a[2] - 0.6), vel: V(0, 0, 0) });
          later(5, () => say('Uzi by the davit. One hand on the bar, one on the trigger.', 3));
          W.openDoor('sw', 4);
          S({ x: -25.4, z: 18.5, delay: 2, entry: V(-16, 0, 15) });
          S({ x: RAMP.x1 + 2, z: -3, delay: 3, entry: V(22, 0, 10) });
          feedFrom([[-25.4, 18.5, -18, 12, 'sw'], [RAMP.x1 + 2, -3, 20, 6]], 4, 5);
          A?.go([ground(ZIP.a[0], 20.2, { slow: 0.7 })]);
        }, update: (t) => {
          if (A && A.idle && this.sp.zip.state === 'ready' && Math.hypot(hx() - ZIP.a[0], hz() - ZIP.a[2]) < 2.6) this.sp.zipRide(g.player.right);
          if (t > 4 && !this.gate) { this.gate = true; hud.setWaypoint(this.sp.zipGrabPoint()); }
        }, until: () => this.sp.zip.state === 'ride' },

      // ---------------------------------------------------------------- 8. the ride: across the street, shooters on the roof, slow-mo once
      { name: 'ride', wp: null, music: 1.0, dusk: 0.42, enter: () => {
          this.feed = null;
          // the deck loses you: whoever's still up there stays up there
          for (const o of g.soldiers) if (o.alive && o.pos.y > -5) { o.alive = false; o.root.visible = false; }
          hud.objective('Hold on');
          hud.setWaypoint(null);
          const rn = W.roofNav;
          for (const [x, z, d] of [[ROOF.x - 6, 64, 0.2], [ROOF.x + 7, 70, 0.6], [ROOF.x - 1, 73, 1.0]]) S({ x, z, y: ROOF.y, nav: rn, delay: d, noNade: true, hp: 2 });
          later(0.3, () => say('Don\'t let go! Shooters on the roof — light them up on the way down!', 3));
          later(1.0, () => { g.slowmo(2.2, 0.3, true); });
          if (A) A.goals.length = 0;
        }, until: () => this.sp.zip.state === 'done' },

      // ---------------------------------------------------------------- 9. the roof: finish it
      { name: 'roof', wp: null, hunt: true, music: 1.0, dusk: 0.46, enter: () => {
          for (const h of g.player.hands) if (h.held?.kind === 'zip') { h.held = null; h._show(); }
          hud.objective('Finish it');
          later(0.4, () => say('Ha! You\'re alive! Well — your heart is. Finish them.', 2.8));
          if (alive(s => s.pos.y < -5) === 0) S({ x: ROOF.x + 4, z: 70, y: ROOF.y, nav: W.roofNav, noNade: true, hp: 2 });
          A?.go([{ p: V(ROOF.x, ROOF.y, 62), nav: 'roof', slow: 0.5 }]);
        }, until: (t) => (t > 2 && alive(s => s.pos.y < -5) === 0) || t > 45 * T },

      // ---------------------------------------------------------------- 10. out
      { name: 'outro', wp: null, music: 1.0, dusk: 0.52, enter: () => {
          H.enabled = false; H.drainMul = 0;
          audio.musicStinger?.('victory');
          later(0.6, () => say('Heart rate one-forty and holding. Get off the roof. I\'ll find you.', 3.2));
          later(trailer ? 2.4 : 3.2, () => {
            const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 'S'}`;
            const sub = `${pl(g.kills, 'GOON')}  •  ${pl(g.melee, 'KNOCKOUT')}  •  ${pl(g.throwKills, 'THROW')}  •  PEAK ${Math.round(H.peak)} BPM  •  SCORE ${g.score}`;
            hud.showTitle(V(ROOF.x, ROOF.y + 9, 30), 'CODE BLUE', sub, 999);
          });
          if (A) { g.cinematicLook = V(ROOF.x, ROOF.y + 8, 30); g.cinematicW = 2; }
        }, until: (t) => t > (trailer ? 9 : 12) },
    ];
    // ?beat=<name>: jump straight to a beat (screenshots / testing / checkpoints)
    const jump = game.params.get('beat');
    const START = {
      fists: [-46, 0, -18.5], bridge: [-40.5, 0, -18.5], deck: [-24.5, 0, -17.5], suv: [9, 0, -11.5],
      gunship: [6, 0, -11], zip: [ZIP.a[0] - 1, 0, 14], ride: [ZIP.a[0], 0, 20.6], roof: [ROOF.x, ROOF.y, ZIP.b[2] + 1.6], outro: [ROOF.x, ROOF.y, 60],
    };
    const ji = jump ? this.steps.findIndex(s => s.name === jump) : -1;
    if (ji > 0) {
      for (let i = 0; i < ji; i++) { const st = this.steps[i]; if (st.dusk !== undefined) this.duskTarget = game.dusk = st.dusk; }
      H.bpm = H.shown = 130; H.enabled = true;
      const p = START[jump]; if (p && !game.params.has('px')) game.rig.position.set(p[0], p[1], p[2]);
      if (g.player) { g.player.yaw = { fists: -Math.PI / 2, bridge: -Math.PI / 2, deck: -Math.PI * 0.6, suv: -Math.PI / 2, gunship: 0, zip: Math.PI, ride: Math.PI, roof: Math.PI, outro: 0 }[jump] ?? g.player.yaw; }
      // you arrive armed after the first beat
      if (ji >= 2 && g.player) { const p2 = g.pickups.spawn({ type: 'pistol', pos: g.headPos.clone(), vel: V(0, 0, 0), ammo: 15 }); g.player.right.receive(p2); }
      if (ji >= this.steps.findIndex(s => s.name === 'ride')) { this.sp.zipReady(); this.sp.zipRide(g.player.right); g.player.right.held = { kind: 'zip' }; g.player.right._show(); }
      W.bridgeDark = ji >= 2;
      this.stepIdx = ji - 1;
    }
    this.next();
  }
  next() {
    if (this.auto) this.auto.hunt = false;
    this.stepIdx++;
    this.t = 0;
    const s = this.steps[this.stepIdx];
    if (!s) { this.done = true; return; }
    this.cur = s;
    this.audio.setMusicIntensity(s.music);
    if (this.auto) this.auto.hunt = !!s.hunt;
    this.hud.setWaypoint(s.wp || null);
    if (s.dusk !== undefined) this.duskTarget = s.dusk;
    if (this.stepIdx >= 2 && this.stepIdx <= 7) this.L.checkpoint = s.name;
    s.enter();
  }
  _feed(dt) {
    const F = this.feed; if (!F) return;
    F.t -= dt;
    if (F.t > 0) return;
    F.t = F.every;
    if (this.g.enemiesAlive(s => s.pos.y > -5) >= F.max) return;
    const sp = F.spots[F.i++ % F.spots.length];
    if (sp[4]) this.world.openDoor(sp[4], 2.5);
    this.g.spawnSoldier({ x: sp[0], z: sp[1], entry: V(sp[2] + range(-2, 2), 0, sp[3] + range(-2, 2)), delay: 0.3 });
  }
  update(dt) {
    if (!this.done) {
      this.t += dt; this.total += dt;
      this.dt = dt; this.cur.update?.(this.t);
      this._feed(dt);
      if (this.cur.until(this.t) || arrivedAtMarker(this, dt)) this.next();
    }
    this.g.dusk = damp(this.g.dusk, this.duskTarget, 0.35, dt);
    this.g.events.length = 0;
  }
}
