import * as THREE from 'three';
import { rand, range, pick, chance, clamp, damp } from '../../rng.js';
import { CELL } from '../../particles.js';
import { buildHeli } from '../../heli.js';
import { buildSUV } from '../../vehicles.js';
import { setLook, setSunElevation, skyGainShared } from '../../atmosphere.js';
import { box } from '../../geom.js';
import { VEST } from './kit.js';
import { buildWorld, WORLD_IDS } from './worlds.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
function raySphere(o, d, c, r) { _v3.subVectors(o, c); const b = _v3.dot(d), cc = _v3.lengthSq() - r * r, h = b * b - cc; if (h < 0) return -1; const t = -b - Math.sqrt(h); return t > 0 ? t : -1; }

// =====================================================================================
//  The endless run. One room at a time: come in through the stair door, fight across it,
//  see its set piece, leave through the far door. While both doors of the stairwell are
//  shut the room behind you is swapped for the next country. Rooms get meaner with depth.
//  Reaching the door always works (never gated on kills); the heart is what punishes running.
// =====================================================================================
export class Run {
  constructor(E, seed, first = null) {
    this.E = E; this.seed0 = seed; this.first = first;
    this.depth = 0; this.runs = 0; this.phase = 'enter'; this.t = 0; this.time = 0;
    this.kit = null; this.next = null; this.sp = null; this.bag = [];
    this.zip = { state: 'idle' }; // the hands ask the set pieces about a zipline; there is none here
    this.best = { rooms: 0, score: 0 };
    try { this.best = JSON.parse(localStorage.getItem('redline.best') || 'null') || this.best; } catch { /* private mode */ }
    this.shards = [];
  }
  zipGrabPoint() { return V(0, -999, 0); }
  update() {} // the combat code ticks 'setpieces'; ours run from step()
  // world order: a shuffled bag of every world, refilled when empty, never the same one twice in a row
  _nextId() {
    if (this.depth === 0 && this.first && !this._usedFirst) { this._usedFirst = true; this.bag = WORLD_IDS.filter(w => w !== this.first); for (let i = this.bag.length - 1; i > 0; i--) { const j = Math.floor(this._r() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; } return (this.lastId = this.first); }
    if (!this.bag.length) {
      this.bag = [...WORLD_IDS];
      for (let i = this.bag.length - 1; i > 0; i--) { const j = Math.floor(this._r() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; }
      if (this.bag[this.bag.length - 1] === this.lastId) this.bag.unshift(this.bag.pop());
    }
    return (this.lastId = this.bag.pop());
  }
  _r() { this._s = ((this._s ?? (this.seed0 * 2654435761 >>> 0)) * 1664525 + 1013904223) >>> 0; return this._s / 4294967296; }
  _build(depth) { return buildWorld(this._nextId(), this.E.scene, Math.floor(this._r() * 1e6) + 1, depth); }
  buildFirst() { this.kit = this._build(0); this.kit.root.visible = true; return this.kit; }
  attach({ game, player, loco, auto, monitor }) {
    Object.assign(this, { game, player, loco, auto, monitor });
    game.onPane = (p, dir) => this.breakPane(p, dir);
    this._applyWorld();
    // what the autopilot can shoot besides goons: the gunship, the hanging container
    game.targets.push(this.target = {
      active: () => !!this.sp && !!this.sp.shootable?.(),
      ray: (o, d) => this.sp.ray(o, d),
      hit: (P, dir) => this.sp.hit(P, dir),
      aim: () => this.sp.aimPoint(),
      auto: (head) => { const p = this.sp.aimPoint(); return p.distanceTo(head) < 70 ? { kind: 'target', p: p.clone(), score: 60, ref: this.target, tol: 0.06 } : null; },
    });
  }
  start() {
    const g = this.game;
    g.heart.enabled = true;
    for (const h of [this.player.right, this.player.left]) h.receive(g.pickups.spawn({ type: 'pistol', pos: g.headPos.clone(), vel: V(0, 0, 0), ammo: 15 }));
    this._enterRoom(true);
  }

  // ---------------------------------------------------------------- per-world light, sky, fog
  _applyWorld() {
    const m = this.kit.meta, E = this.E, g = this.game, l = m.light || {};
    setLook(m.look); skyGainShared.value = l.sky ?? 1;
    g.dusk = m.dusk;
    const az = m.sunAz || [-0.5, 0.8];
    setSunElevation(m.sunElev ?? 40, _v.set(az[0], 0, az[1]));
    E.flare.visible = !!m.flare;
    E.scene.fog.near = l.fogNear ?? 30; E.scene.fog.far = l.fogFar ?? 400;
    g.afterLight = () => {
      E.sun.intensity *= l.sun ?? 1; E.hemi.intensity *= l.hemi ?? 1;
      if (l.fog) E.scene.fog.color.setRGB(l.fog[0], l.fog[1], l.fog[2]);
      E.renderer.toneMappingExposure *= l.exposure ?? 1;
    };
    g.fx.setGround((x, z) => this.kit.fastGround(x, z));
    g.fx.fireHue = m.look === 'steel' ? 1 : 0.6;
  }

  // ---------------------------------------------------------------- difficulty: a little worse every door
  get diff() {
    const d = this.depth;
    return { start: Math.min(2 + Math.floor(d * 0.5), 5), budget: Math.min(3 + d, 14), maxAlive: Math.min(3 + Math.floor(d / 2), 7), every: Math.max(1.5, 3.0 - d * 0.14), hp: 2.2 + Math.min(1.6, d * 0.09), launcher: d >= 3 && chance(0.5), drain: Math.min(1.7, 1 + d * 0.05) };
  }
  _spawn(o) { const D = this.diff; return this.game.spawnSoldier({ hp: D.hp, ...o }); }
  _spawnFromAlcove(prefAhead = true) {
    const k = this.kit, pz = this.game.headPos.z;
    let list = k.alcoves.filter(a => Math.abs(a.zc - pz) > 5 && Math.abs(a.zc - pz) < 34);
    const ahead = list.filter(a => a.zc < pz - 3);
    if (prefAhead && ahead.length) list = ahead;
    if (!list.length) list = k.alcoves;
    if (!list.length) return null;
    const a = pick(list);
    return this._spawn({ x: a.spawn[0], z: a.spawn[1], entry: V(a.out[0], 0, a.out[1]), delay: 0.25 });
  }
  _freeSpot(z0, z1) {
    const k = this.kit;
    for (let i = 0; i < 30; i++) { const x = range(-k.W / 2 + 1.5, k.W / 2 - 1.5), z = range(z0, z1); if (k.nav.free(x, z)) return [x, z]; }
    return [0, (z0 + z1) / 2];
  }

  // ---------------------------------------------------------------- a room begins: you are in the stairwell, the door is about to open
  _enterRoom(first = false) {
    const g = this.game, k = this.kit, m = k.meta, D = this.diff;
    this.phase = 'enter'; this.t = 0; this.budget = D.budget; this.feedT = 2.5; this.midDone = false; this.exitOpen = false;
    g.heart.drainMul = (this.auto ? 0.5 : 1) * D.drain;
    g.syringeChance = 0.2;
    // who is already in there
    for (let i = 0; i < D.start; i++) { const [x, z] = this._freeSpot(-k.L + 5, -k.L * 0.38); this._spawn({ x, z, delay: 0.6 + i * 0.25, gunType: i === 0 && D.launcher ? 'launcher' : undefined, hp: i === 0 && D.launcher ? 1.5 : undefined }); }
    // something to pick up early, and a shot of adrenaline deeper in
    const [lx, lz] = this._freeSpot(-9, -4); { const uzi = chance(0.5); g.pickups.spawn({ type: uzi ? 'uzi' : 'pistol', pos: V(lx, k.hAt(lx, lz) + 0.6, lz), vel: V(0, 0, 0), ammo: uzi ? 32 : 15 }); }
    const [sx, sz] = this._freeSpot(-k.L * 0.7, -k.L * 0.45); g.pickups.spawn({ type: 'syringe', pos: V(sx, 0.6, sz), vel: V(0, 0, 0) });
    this._setpiece();
    this.E.audio.setMusicIntensity(m.music ?? 0.9);
    this.E.hud.setWaypoint(V(0, 1.6, -k.L));
    if (this.auto) {
      const goals = [{ p: V(0, 0, -5), nav: 'ground' }];
      for (const gp of [...k.gaps].sort((a, b) => b.z1 - a.z1)) goals.push({ p: V(0, 0, gp.z1 + 1.6), nav: 'ground', tol: 1.2 }, { p: V(0, 0, gp.z0 - 2.4), nav: null, sprint: true, tol: 1.2 });
      goals.push({ p: V(0, 0, -k.L + 1.2), nav: 'ground' }, { p: V(0, 0, -k.L - VEST.len + 0.7), nav: null });
      this.auto.hunt = false; this.auto.go(goals);
    }
    this.leap = null; this.player.rail = false;
    // the room after this one is built now, while you stand in a closed stairwell
    if (!this.next) this.next = this._build(this.depth + 1);
    this.E.renderer.compile?.(this.E.scene, this.E.camera);
  }
  _openIn() {
    const k = this.kit, m = k.meta, hud = this.E.hud;
    k.setDoor(k.doorIn, true);
    this.E.audio.play('container_doors', { x: 0, y: 1.2, z: 0, volume: 0.7, pitch: 1.7 });
    hud.showTitle(V(0, 2.5, -9), m.title, `DOOR ${String(this.depth + 1).padStart(2, "0")}  ·  ${m.sub}`, 3.0);

    this.phase = 'fight'; this.t = 0;
  }

  // ---------------------------------------------------------------- frame
  step(dt, rdt) {
    const g = this.game, k = this.kit, head = g.headPos;
    this.time += dt; this.t += dt;
    k.update(dt, this.time);
    if (g.heart.dead) { this._dead(rdt); return; }
    if (this.phase === 'enter') { if (this.t > (this.depth === 0 && this.runs === 0 ? 1.2 : 0.45)) this._openIn(); return; }
    if (this.phase === 'fight') {
      // reinforcements: out of the doors and alleys, a few at a time, until this room's budget is spent
      this.feedT -= dt;
      if (this.feedT <= 0 && this.budget > 0 && head.z < -3) {
        this.feedT = this.diff.every;
        if (g.enemiesAlive() < this.diff.maxAlive && this._spawnFromAlcove()) this.budget--;
      }
      // half way: a push from both sides
      if (!this.midDone && head.z < -k.L * 0.45) { this.midDone = true; for (let i = 0; i < Math.min(2 + Math.floor(this.depth / 3), 4) && this.budget > 0; i++) { if (this._spawnFromAlcove()) this.budget--; } }
      this._updLeap(dt, rdt);
      this._updSetpiece(dt);
      // the way out opens when you get there. Always.
      const dExit = head.z + k.L;
      if (!this.exitOpen && dExit < 5 && Math.abs(head.x) < 4) { this.exitOpen = true; k.setDoor(k.doorOut, true); this.E.audio.play('container_doors', { x: 0, y: 1.2, z: -k.L, volume: 0.7, pitch: 1.7 }); }
      if (head.z < -k.L - 1.3 && Math.abs(head.x) < VEST.hw) { this.phase = 'leave'; this.t = 0; k.setDoor(k.doorOut, false); this.E.audio.play('container_slam', { x: 0, y: 1.2, z: -k.L, volume: 0.5, pitch: 1.5 }); }
      // run-through glass (dash, slide, sprint)
      if (g.playerSpeed > 3.6) for (const p of k.panes) if (!p.broken && Math.abs(head.x - p.c.x) < p.w / 2 + 0.75 && Math.abs(head.z - p.c.z) < p.d / 2 + 0.75) this.breakPane(p, g.playerVel.clone().normalize());
    } else if (this.phase === 'leave') {
      this._updSetpiece(dt);
      if (head.z > -k.L - 0.4) { this.phase = 'fight'; k.setDoor(k.doorOut, true); return; } // you backed out before it shut
      if (k.doorOut.open < 0.06 || this.t > 1.2) this._swap();
    }
    this._ambient(dt);
    this._updShards(dt);
  }
  frame(rdt) {
    // blink after a swap
    if (this.blink > 0) { this.blink -= rdt; this.E.hud.black.material.opacity = clamp(this.blink / 0.22, 0, 1); }
  }

  // ---------------------------------------------------------------- the leap: run at the edge of an alley and you go over it
  //  (the rig flies an arc; your head is never turned. A window on the far side does not survive you.)
  _updLeap(dt, rdt) {
    const g = this.game, k = this.kit, rig = this.E.rig, head = g.headPos, p = this.player;
    if (!this.leap) {
      if (!k.gaps.length || p.vault || g.heart.dead) return;
      const vz = g.playerVel.z, sp = g.playerSpeed;
      for (const gp of k.gaps) {
        const fwd = head.z > gp.z1 - 0.2 && head.z < gp.z1 + 1.25 && vz < -1.4, back = head.z < gp.z0 + 0.2 && head.z > gp.z0 - 1.25 && vz > 1.4 && !gp.window;
        if (!fwd && !back) continue;
        const w = gp.z1 - gp.z0, dist = w + 2.6 + Math.min(1.2, sp * 0.15);
        const xTo = gp.xMax ? clamp(head.x + g.playerVel.x * 0.5, -gp.xMax + 0.6, gp.xMax - 0.6) : clamp(head.x + g.playerVel.x * 0.6, -k.W / 2 + 0.8, k.W / 2 - 0.8);
        this.leap = { t: 0, dur: 0.78, x0: rig.position.x, z0: rig.position.z, dx: xTo - head.x, dz: (fwd ? -1 : 1) * dist, gp, fwd, hit: false };
        p.rail = true; p.dashT = 0; p.slideT = 0;
        g.audio.play('whoosh', { volume: 1, pitch: 0.6 }); g.audio.play('dash', { volume: 0.8 });
        g.slowmo(gp.window ? 1.1 : 0.7, gp.window ? 0.3 : 0.45, true);
        g.heart.add(12, 'LEAP');
        g.callout(gp.window ? 'THROUGH THE GLASS' : pick(['LEAP', 'AIR TIME', 'MIND THE GAP']), V(head.x, head.y + 1.2, head.z - 9), 'big');
        break;
      }
      return;
    }
    const L = this.leap;
    // the jump runs on a clock between real time and slow-mo: long enough to look down, short enough not to drag
    L.t += (rdt * 0.5 + dt * 0.5) / L.dur;
    const t = Math.min(1, L.t), e = t; // constant horizontal speed: no lurch for VR
    rig.position.x = L.x0 + L.dx * e; rig.position.z = L.z0 + L.dz * e; rig.position.y = Math.sin(t * Math.PI) * 1.45;
    this.E.hud.setComfort?.(p.mode === 'vr' ? 0.75 : 0);
    if (L.gp.window && !L.hit && t > 0.62) { L.hit = true; for (const pn of k.panes) if (!pn.broken && Math.abs(pn.c.z - (L.gp.z0 - 0.15)) < 0.5 && Math.abs(pn.c.x - g.headPos.x) < pn.w / 2 + 0.9) this.breakPane(pn, V(0, 0, -1)); this.E.hud.white.material.opacity = 0.25; p.shake = Math.max(p.shake, 0.8); p.pulse(1, 120); }
    if (t >= 1) {
      rig.position.y = 0; this.leap = null; p.rail = false; p._rigPrev.copy(rig.position);
      g.audio.play('body_fall', { x: head.x, y: 0, z: head.z, volume: 1 }); g.audio.play('step_run', { volume: 1 });
      p.shake = Math.max(p.shake, 0.6); p.camDip = 0.35; p.camDipRate = 1.6; p.pulse(0.8, 90);
      g.addScore(250, null);
      // anyone standing where you land gets landed on
      for (const s of g.soldiers) if (s.alive && s.pos.distanceTo(_v.set(g.headPos.x, 0, g.headPos.z)) < 1.6) g.killSoldier(s, V(0, 0.4, L.fwd ? -1 : 1).normalize(), 3, 'punch', 'DEATH FROM ABOVE');
    }
  }

  // ---------------------------------------------------------------- the swap: same stairwell, different country outside
  _swap() {
    const g = this.game, old = this.kit, E = this.E;
    const dz = old.L + VEST.len;
    this._endSetpiece();
    for (const h of this.player.hands) if (h.held?.kind === 'body') { h.held = null; h._show(); }
    g.addScore(500 * (this.depth + 1), null);
    this.depth++;
    this.kit = this.next; this.next = null;
    this.kit.root.visible = true;
    g.rebind(this.kit);
    this.loco.world = this.kit.col;
    old.dispose();
    E.rig.position.z += dz; E.rig.position.y -= old.hEnd || 0; g.headPos.y -= old.hEnd || 0; this.player._rigPrev.copy(E.rig.position); if (g._lastHead) g._lastHead.z += dz;
    g.headPos.z += dz;
    this._applyWorld();
    this.blink = 0.22; E.hud.black.material.opacity = 1;
    g.heart.add(10, 'NEXT DOOR');
    if (this.depth > this.best.rooms) this.best.rooms = this.depth;
    this._enterRoom();
  }

  // ---------------------------------------------------------------- death: one card, then door one again. No menu, no reload.
  onDeath(cause) {
    const g = this.game, hud = this.E.hud;
    this.E.audio.play('flatline', { volume: 1 });
    this.deadT = 0; this.cardUp = false; this.deathCause = cause;
    if (g.score > this.best.score) this.best.score = g.score;
    if (this.depth > this.best.rooms) this.best.rooms = this.depth;
    try { localStorage.setItem('redline.best', JSON.stringify(this.best)); } catch { /* private mode */ }
    hud.setWaypoint(null);
  }
  _dead(rdt) {
    const g = this.game, hud = this.E.hud, p = this.player;
    this.deadT += rdt;
    hud.black.material.opacity = clamp((this.deadT - 0.6) / 1.2, 0, 0.82);
    if (!this.cardUp && this.deadT > 1.4) {
      this.cardUp = true;
      const pos = g.headPos.clone().addScaledVector(g.playerFwd, 6).setY(g.headPos.y + 0.3);
      hud.showTitle(pos, this.deathCause === 'flatline' ? 'FLATLINED' : 'CODE BLUE', `DOOR ${String(this.depth + 1).padStart(2, '0')}  ·  ${g.score.toLocaleString('en-US')} PTS  ·  BEST DOOR ${String(this.best.rooms + 1).padStart(2, '0')}\n${this.E.hud.vr ? 'PULL A TRIGGER' : 'PRESS R'} TO GO AGAIN`, 600);
    }
    const trig = p.inputs.R.trigger > 0.5 || p.inputs.L.trigger > 0.5 || p.keys?.KeyR || p.keys?.Space || p.keys?.Enter;
    if (this.deadT > 2.0 && (trig || (this.auto && this.deadT > 3.5))) this._restart();
  }
  _restart() {
    const g = this.game, E = this.E, hud = E.hud;
    this.runs++;
    this._endSetpiece();
    if (hud.title) { hud.title.life = 0.01; hud.title.t = 1; }
    for (const h of this.player.hands) { if (h.held) { if (h.held.kind === 'gun') { h.held = null; } else h.held = null; h._show(); } }
    g.heart = g.newHeart();
    g.score = 0; g.kills = 0; g.headshots = 0; g.melee = 0; g.throwKills = 0; g.combo = 0; g.timeScale = 1; g.slowT = 0;
    this.depth = 0; this.bag = []; this._s = ((this.seed0 + this.runs * 7919) * 2654435761) >>> 0;
    const old = this.kit; if (this.next) { this.next.dispose(); this.next = null; }
    this.kit = this._build(0); this.kit.root.visible = true;
    g.rebind(this.kit); this.loco.world = this.kit.col; old.dispose();
    E.rig.position.set(0, 0, 2.0); this.player._rigPrev.copy(E.rig.position);
    this._applyWorld();
    hud.black.material.opacity = 1; this.blink = 0.4;
    for (const h of [this.player.right, this.player.left]) if (!h.held) h.receive(g.pickups.spawn({ type: 'pistol', pos: V(0, 1.2, 1.5), vel: V(0, 0, 0), ammo: 15 }));
    this._enterRoom(true);
  }

  // ---------------------------------------------------------------- glass
  breakPane(p, dir) {
    if (p.broken) return;
    p.broken = true; p.mesh.visible = false; this.kit.col.remove(p.box);
    const g = this.game, P = p.c;
    g.audio.play('glass_break', { x: P.x, y: P.y, z: P.z, volume: 0.9, pitch: range(0.9, 1.15) });
    const n = dir ? dir.clone().setY(0).normalize() : V(1, 0, 0);
    g.fx.impact(P.clone(), n, 'glass');
    const horizX = p.w > p.d;
    for (let i = 0; i < 12; i++) this.shards.push({ p: V(P.x + (horizX ? range(-p.w / 2, p.w / 2) : 0), P.y + range(-p.h / 2, p.h / 2), P.z + (horizX ? 0 : range(-p.d / 2, p.d / 2))), v: V(n.x * range(1, 5) + range(-1, 1), range(-1, 2), n.z * range(1, 5) + range(-1, 1)), life: range(1.0, 1.8), s: range(0.08, 0.26), r: rand() * 6 });
  }
  _updShards(dt) {
    const fx = this.game.fx;
    for (const s of this.shards) {
      s.life -= dt; s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.r += dt * 9;
      if (s.p.y < 0.03 && this.kit.walkable(s.p.x, s.p.z)) { s.p.y = 0.03; s.v.set(0, 0, 0); }
      fx.main.spawn({ x: s.p.x, y: s.p.y, z: s.p.z, frame: CELL.SPARK, s0: s.s, life: 0.03, r: 1.1, g: 1.25, b: 1.4, a: 0.5 + 0.4 * Math.abs(Math.sin(s.r)) });
    }
    this.shards = this.shards.filter(s => s.life > 0);
  }
  // snow in Norilsk, steam in Tokyo: a little air in every room
  _ambient(dt) {
    const m = this.kit.meta, g = this.game, h = g.headPos;
    if (m.snow && rand() < dt * 70) g.fx.main.spawn({ x: h.x + range(-9, 9), y: h.y + range(1, 5), z: h.z + range(-12, 4), vx: range(-1.6, -0.6), vy: range(-1.6, -0.9), vz: range(-0.3, 0.3), frame: CELL.GLOW, s0: 0.035, s1: 0.035, life: 3.2, r: 1.5, g: 1.55, b: 1.6, a: 0.8, fadeIn: 0.1, fadeOut: 0.2 });
    if (m.id === 'tokyo' && rand() < dt * 3) g.fx.smoke(V(range(-5, 5), 0.2, h.z - range(4, 22)), 0.7, 0.5, 4, 0.8, 0.22);
  }
  looking(P, cosMin = 0.8) { const g = this.game; g.camera.getWorldDirection(_v3); return _v3.dot(_v2.subVectors(P, g.headPos).normalize()) > cosMin; }

  // ================================================================== SET PIECES (one per world; all wait until you are looking)
  _setpiece() {
    const s = this.kit.meta.setpiece, k = this.kit, g = this.game;
    this.sp = null; if (!s) return;
    const make = { gunship: () => this._mkGunship(s), ram: () => this._mkRam(s), fireworks: () => this._mkFireworks(s), breach: () => this._mkBreach(s), drop: () => this._mkDrop(s), chain: () => this._mkChain(s) }[s.kind];
    this.sp = make ? make() : null;
    if (this.sp) { this.sp.phase = 'wait'; this.sp.t = 0; this.sp.look = 0; }
  }
  _updSetpiece(dt) { const s = this.sp; if (!s || s.phase === 'done') return; s.t += dt; s.update(dt); }
  _endSetpiece() { if (this.sp?.dispose) this.sp.dispose(); this.sp = null; this.game.bossInfo = null; this.E.audio.stopLoop?.('heli'); this.E.audio.stopLoop?.('suv'); }
  // gaze gate: true once you have looked at P for a moment, or after `max` seconds armed
  _gate(s, P, dt, armed, max = 4, cos = 0.78) {
    if (!armed) return false;
    s.armT = (s.armT || 0) + dt;
    if (this.looking(P, cos)) s.look += dt;
    return s.look > 0.3 || s.armT > (this.auto ? Math.min(max, 2) : max);
  }

  // ---- MOSCOW: a gunship comes up over the parapet and rakes the roof. Shoot it down, or outlast it.
  _mkGunship(o) {
    const g = this.game, k = this.kit, m = buildHeli();
    m.root.scale.setScalar(1.15); m.root.visible = false; g.scene.add(m.root);
    const mk = (x, y, z) => { const p = new THREE.Object3D(); p.position.set(x, y, z); m.tilt.add(p); return p; };
    const hitPts = [[mk(0, 0.2, -0.8), 1.9], [mk(0, 0.4, -3.4), 1.3], [mk(0, 0.4, 3.0), 1.1]];
    const hx = o.side * (k.W / 2 + 12);
    const H = { m, pos: V(hx, o.y0 ?? -18, o.z), yaw: o.side > 0 ? Math.PI / 2 : -Math.PI / 2, hp: 22 + this.depth * 2, max: 22 + this.depth * 2, burst: 0, gunT: 1.5, walk: 0, vy: 0 };
    return {
      H,
      shootable: () => (H.phase === 'fight'),
      ray: (ro, rd) => { let best = -1; for (const [pt, r] of hitPts) { pt.getWorldPosition(_v); const t = raySphere(ro, rd, _v, r); if (t > 0 && (best < 0 || t < best)) best = t; } return best; },
      hit: (P, dir) => { g.fx.impact(P, _v.copy(dir).negate(), 'metal'); g.audio.play('impact_metal', { x: P.x, y: P.y, z: P.z, volume: 0.8, pitch: 0.75 }); g.hitMarker(false); H.hp -= 1; m.setDamage?.(clamp(1 - H.hp / H.max, 0, 1)); if (H.hp <= 0 && H.phase === 'fight') { H.phase = 'dying'; H.t = 0; g.fx.explosion(H.pos.clone(), 1.3, { noRing: true }); g.slowmo(2.2, 0.25, true); g.heart.add(40, 'BIRD DOWN'); g.addScore(5000, 'BIRD DOWN!', H.pos.clone().lerp(g.headPos, 0.5), 'big'); g.audio.play('metal_crash', { x: H.pos.x, y: H.pos.y, z: H.pos.z }); g.bossInfo = null; } },
      aimPoint: () => H.pos,
      update: (dt) => {
        const s = this.sp, head = g.headPos;
        if (s.phase === 'wait') {
          if (head.z < o.z + 15) { s.phase = 'rise'; s.t = 0; m.root.visible = true; H.phase = 'rise'; g.audio.play('heli_flyby', { x: H.pos.x, y: 0, z: H.pos.z }); }
          return;
        }
        H.t = (H.t || 0) + dt;
        let ty = 4.2, tx = hx, tz = clamp(head.z - 4, -k.L + 4, -6);
        if (H.phase === 'rise') { if (H.pos.y > 2.5 && this._gate(s, H.pos, dt, true, 3.5)) { H.phase = 'fight'; H.t = 0; g.callout('GUNSHIP', H.pos.clone().lerp(head, 0.6), 'big'); } }
        else if (H.phase === 'fight') {
          g.bossInfo = { frac: Math.max(0, H.hp / H.max), name: 'GUNSHIP' };
          tx = hx - o.side * 4 + Math.sin(H.t * 0.7) * 3; ty = 4.5 + Math.sin(H.t * 1.1) * 0.8;
          // bursts that walk across the roof toward you: you can hear and see them coming
          H.gunT -= dt;
          if (H.burst <= 0 && H.gunT <= 0) { H.burst = 1.3; H.walk = 6; H.gunT = 2.1; }
          if (H.burst > 0) {
            H.burst -= dt; H.walk = Math.max(0, H.walk - dt * 5.2); H.rT = (H.rT || 0) - dt;
            if (H.rT <= 0) { H.rT = 0.07; const mz = m.gun.getWorldPosition(V(0, 0, 0)); const d = _v.subVectors(head, mz).setY(0).normalize(); const tgt = V(head.x - d.x * H.walk + range(-0.5, 0.5), 0.1, head.z - d.z * H.walk + range(-0.5, 0.5)); this._round(mz, tgt); }
          }
          if (H.t > 16) { H.phase = 'leave'; H.t = 0; g.bossInfo = null; }
        } else if (H.phase === 'leave') { ty = 40; tx = hx + o.side * 60; if (H.t > 5) { s.phase = 'done'; m.root.visible = false; this.E.audio.stopLoop?.('heli'); return; } }
        else if (H.phase === 'dying') { H.vy -= 9 * dt; H.pos.y += H.vy * dt; H.pos.x += o.side * 5 * dt; H.yaw += dt * 5; if (rand() < dt * 30) g.fx.flame(H.pos.clone(), 1.2); if (rand() < dt * 20) g.fx.smoke(H.pos.clone(), 1.6, 0.1, 4, 2, 0.8); if (H.pos.y < -30) { g.fx.explosion(H.pos.clone().setY(-28), 2.2, {}); g.audio.play('explosion_big', { x: H.pos.x, y: -20, z: H.pos.z }); s.phase = 'done'; m.root.visible = false; this.E.audio.stopLoop?.('heli'); return; } }
        if (H.phase !== 'dying') {
          H.pos.x = damp(H.pos.x, tx, 1.4, dt); H.pos.y = damp(H.pos.y, ty, 1.6, dt); H.pos.z = damp(H.pos.z, tz, 0.9, dt);
          const fy = Math.atan2(-(head.x - H.pos.x), -(head.z - H.pos.z)); let dy = fy - H.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; H.yaw += dy * (1 - Math.exp(-dt * 2.4));
          m.aimGun?.(head, dt, H.burst > 0);
        }
        m.root.position.copy(H.pos); m.root.rotation.set(0, H.yaw, 0); m.tilt.rotation.set(-0.08, 0, H.phase === 'dying' ? Math.sin(H.t * 3) * 0.4 : Math.sin(H.t * 0.7) * 0.06);
        m.rotor.rotation.y += dt * 38; m.tailRotor.rotation.x += dt * 60; m.root.updateMatrixWorld();
        g.audio.setLoop('heli', { x: H.pos.x, y: H.pos.y, z: H.pos.z, volume: 1 });
        if (H.pos.y > 0 && rand() < dt * 14) { const a = rand() * 6.28, r = range(2, 7); const px = clamp(H.pos.x + Math.cos(a) * r, -k.W / 2, k.W / 2); g.fx.main.spawn({ x: px, y: 0.3, z: H.pos.z + Math.sin(a) * r, vx: Math.cos(a) * range(5, 9), vz: Math.sin(a) * range(5, 9), vy: range(0.3, 1.2), drag: 1.1, frame: CELL.DUST, s0: 0.4, s1: 1.8, life: 0.9, rot: rand() * 6, r: 0.5, g: 0.5, b: 0.5, a: 0.3, fadeOut: 0.5 }); }
      },
      dispose: () => { m.root.removeFromParent(); },
    };
  }
  _round(mz, tgt) {
    const g = this.game, d = mz.distanceTo(tgt);
    g.fx.tracer(mz, tgt, { speed: 380, color: [2.2, 0.9, 0.3], width: 0.09, len: 6 });
    g.fx.muzzle?.(mz, _v.subVectors(tgt, mz).normalize(), 'enemy', false);
    g.audio.play('enemy_gun', { x: mz.x, y: mz.y, z: mz.z, volume: 0.9, pitch: 0.55 });
    g.fx.later(d / 380, () => {
      if (!this.kit.walkable(tgt.x, tgt.z)) return;
      g.fx.impact(tgt, UP, 'ground');
      const dh = Math.hypot(tgt.x - g.headPos.x, tgt.z - g.headPos.z);
      if (dh < 0.9) g.hurt(7, mz); else if (dh < 3) g.heart.add(1.5, null);
      for (const s of g.soldiers) if (s.alive && s.pos.distanceTo(tgt) < 0.9) g.killSoldier(s, _v.subVectors(tgt, mz).normalize().clone(), 1.6, 'boom', 'FRIENDLY FIRE');
    });
  }

  // ---- TOKYO: headlights at the far end of the alley. It does not brake.
  _mkRam(o) {
    const g = this.game, k = this.kit, v = buildSUV();
    v.root.traverse(q => { if (q.isMesh) q.castShadow = q !== v.blob; });
    const x = -2.6, S = { z: -k.L + 3.5, sp: 0 };
    v.root.position.set(x, k.hAt(x, S.z), S.z); v.root.rotation.y = Math.PI; g.scene.add(v.root);
    const beam = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0.9, fog: false })); beam.scale.set(2.2, 0.5, 0.3); beam.position.set(0, 0.85, -2.5); v.root.add(beam);
    return {
      update: (dt) => {
        const s = this.sp, head = g.headPos;
        if (s.phase === 'wait') {
          g.audio.setLoop('suv', { x, y: 0.5, z: S.z, volume: 0.6 });
          if (this._gate(s, v.root.position, dt, head.z < -4, 3.5, 0.85)) { s.phase = 'go'; s.t = 0; g.audio.play('tire_screech', { x, y: 0.5, z: S.z, volume: 1 }); g.callout('LOOK OUT', V(x, 2.6, head.z - 8), 'big'); }
          return;
        }
        if (s.phase === 'go') {
          S.sp = Math.min(23, S.sp + dt * 20); S.z += S.sp * dt;
          v.root.position.z = S.z; v.root.position.y = k.hAt(x, S.z); v.root.rotation.x = Math.atan2(k.hAt(x, S.z - 1.5) - k.hAt(x, S.z + 1.5), 3); for (const w of v.wheels || []) w.rotation.x -= S.sp * dt / 0.4;
          g.audio.setLoop('suv', { x, y: 0.5, z: S.z, volume: 1 });
          for (const so of g.soldiers) if (so.alive && Math.abs(so.pos.x - x) < 1.5 && Math.abs(so.pos.z - S.z - 1) < 2.6) g.killSoldier(so, V(range(-0.5, 0.5), 0.8, 1).normalize(), 4, 'boom', 'ROAD KILL');
          for (const d of g.drums) if (d.state !== 'gone' && Math.abs(d.pos.x - x) < 1.4 && Math.abs(d.pos.z - S.z - 2) < 1.5) g.igniteDrum(d, 0);
          if (Math.abs(head.x - x) < 1.3 && Math.abs(head.z - S.z - 1.5) < 2.2) { g.hurt(45, v.root.position); g.callout('ROAD RASH', head.clone().setY(head.y + 0.5), 'small'); S.hitYou = true; }
          let crash = S.z > -5.5 || S.hitYou;
          for (const c of k.cars) if (c.state !== 'gone' && Math.abs(c.pos.x - x) < 1.6 && c.pos.z - S.z < 4.2 && c.pos.z - S.z > 0) { crash = true; g.explodeCar(c, V(0, 0, 7)); }
          if (crash) {
            s.phase = 'done'; this.E.audio.stopLoop?.('suv');
            const P = V(x, 1, S.z + 1); g.audio.play('explosion_big', { x: P.x, y: P.y, z: P.z }); g.boom(P, 1.6, { radius: 7, dmg: 60 });
            g.addScore(400, 'TOTALED', P.clone().setY(3.2), 'big');
            beam.visible = false;
            v.root.traverse(q => { if (q.isMesh && q !== beam) q.material = (this._char ||= new THREE.MeshStandardMaterial({ color: 0x0e0b09, metalness: 0.3, roughness: 0.85, emissive: 0x2a0a00, emissiveIntensity: 0.6 })); });
            v.root.rotation.z = 0.12; v.root.rotation.y = Math.PI + 0.35;
            S.box = k.col.add([x - 1.2, 0, S.z - 2.4], [x + 1.2, 1.5, S.z + 2.4], { kind: 'wreck', mat: 'metal' }); k.nav.blockBox(S.box.min, S.box.max);
            k.anim.push((d2) => { if (rand() < d2 * 10) g.fx.flame(V(x + range(-0.6, 0.6), 0.9, S.z + range(-1.2, 1.2)), 0.6); if (rand() < d2 * 4) g.fx.smoke(V(x, 1.6, S.z), 1.3, 0.1, 5, 2.4, 0.6); });
          }
        }
      },
      dispose: () => { v.root.removeFromParent(); },
    };
  }

  // ---- TIJUANA: the fireworks stall. Somebody was always going to shoot it.
  _mkFireworks(o) {
    const g = this.game, P = V(o.x, 1.2 + this.kit.hAt(o.x, o.z), o.z);
    const COL = [[3, 0.4, 0.3], [0.4, 2.6, 0.6], [0.5, 0.9, 3], [3, 2.4, 0.4], [2.6, 0.5, 2.6]];
    const rockets = [];
    const burst = (p, c) => { for (let i = 0; i < 26; i++) { _v.set(range(-1, 1), range(-1, 1), range(-1, 1)).normalize().multiplyScalar(range(5, 11)); g.fx.sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: _v.x, vy: _v.y, vz: _v.z, grav: -4, drag: 1.6, frame: CELL.SPARK, s0: 1, w: 0.05, life: range(0.6, 1.3), r: c[0], g: c[1], b: c[2], a: 1, fadeOut: 0.5 }); } g.fx.main.spawn({ x: p.x, y: p.y, z: p.z, frame: CELL.GLOW, s0: 2.5, s1: 5, life: 0.25, r: c[0], g: c[1], b: c[2], a: 0.9, fadeOut: 0.7 }); g.audio.play('explosion_small', { x: p.x, y: p.y, z: p.z, volume: 0.6, pitch: range(1.3, 1.9) }); };
    return {
      update: (dt) => {
        const s = this.sp, head = g.headPos;
        const near = g.drums.filter(d => Math.hypot(d.pos.x - o.x, d.pos.z - o.z) < 2.5);
        if (s.phase === 'wait') {
          const lit = near.some(d => d.state !== 'ok');
          if (lit || this._gate(s, P, dt, head.z < o.z + 15 && head.z > o.z + 6, 5)) { s.phase = 'show'; s.t = 0; near.forEach((d, i) => g.igniteDrum(d, 0.5 + i * 0.22)); g.callout('FIESTA', P.clone().setY(4), 'big'); g.slowmo(1.2, 0.4); }
          return;
        }
        // rockets screaming out of the stall for a few seconds: straight up, into the walls, down the street
        s.rT = (s.rT || 0) - dt;
        if (s.t < 4.5 && s.rT <= 0) { s.rT = range(0.08, 0.22); const up = chance(0.6); rockets.push({ p: V(o.x + range(-1, 1), 1, o.z + range(-1, 1)), v: up ? V(range(-3, 3), range(13, 20), range(-3, 3)) : V(range(-14, 14), range(2, 6), range(-14, 14)), life: range(0.5, 1.1), c: pick(COL) }); g.audio.play('rocket_launch', { x: o.x, y: 1, z: o.z, volume: 0.35, pitch: range(1.6, 2.4) }); }
        for (const r of rockets) {
          r.life -= dt; r.v.y -= 5 * dt; r.p.addScaledVector(r.v, dt);
          g.fx.sparks.spawn({ x: r.p.x, y: r.p.y, z: r.p.z, vx: -r.v.x * 0.2, vy: -r.v.y * 0.2, vz: -r.v.z * 0.2, grav: -3, drag: 2, frame: CELL.SPARK, s0: 1, w: 0.04, life: 0.3, r: r.c[0], g: r.c[1], b: r.c[2], a: 1, fadeOut: 0.6 });
          if (r.life <= 0 || r.p.y < 0.1) { r.dead = true; burst(r.p, r.c); for (const so of g.soldiers) if (so.alive && so.pos.distanceTo(r.p) < 1.8) g.killSoldier(so, V(0, 1, 0), 2, 'boom', 'OLÉ'); }
        }
        for (let i = rockets.length - 1; i >= 0; i--) if (rockets[i].dead) rockets.splice(i, 1);
        if (s.t > 4.5 && !rockets.length) s.phase = 'done';
      },
    };
  }

  // ---- HONG KONG: ropes drop past the windows. Then the windows come in.
  _mkBreach(o) {
    const g = this.game, k = this.kit;
    const wins = [...k.windows].sort((a, b) => Math.abs(a.c.z - o.z) - Math.abs(b.c.z - o.z)).slice(0, 3);
    const ropes = [];
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
    return {
      update: (dt) => {
        const s = this.sp, head = g.headPos;
        if (s.phase === 'wait') {
          if (this._gate(s, wins[0].c, dt, head.z < o.z + 10, 3)) {
            s.phase = 'ropes'; s.t = 0;
            for (const w of wins) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 6, 5), ropeMat); r.position.set(w.c.x - 0.5, 8, w.c.z); k.root.add(r); ropes.push(r); }
            g.audio.play('whoosh', { volume: 1, pitch: 0.6 });
          }
          return;
        }
        if (s.phase === 'ropes') {
          for (const r of ropes) r.position.y = Math.max(2.2, r.position.y - dt * 14);
          if (s.t > 0.7) {
            s.phase = 'in'; s.t = 0;
            g.slowmo(1.3, 0.3, true); this.E.hud.white.material.opacity = 0.3;
            wins.forEach((w, i) => { g.fx.later(i * 0.12, () => { this.breakPane(w, V(1, 0, 0)); const so = this._spawn({ x: w.c.x + 1.0, z: w.c.z, entry: V(w.c.x + range(3.5, 6), 0, w.c.z + range(-2, 2)), delay: 0.1 }); so.vel?.set(6, 0, 0); }); });
            g.callout('BREACH', wins[1].c.clone().setX(wins[1].c.x + 3).setY(2.6), 'big');
          }
          return;
        }
        if (s.t > 2) s.phase = 'done';
      },
      dispose: () => { for (const r of ropes) r.removeFromParent(); },
    };
  }

  // ---- NORILSK: forty feet of steel on a frozen hook, over the two men guarding the aisle.
  _mkDrop(o) {
    const g = this.game, k = this.kit;
    const grp = new THREE.Group(); grp.position.set(o.x, 6.6, o.z); k.root.add(grp);
    const REST = o.rest ?? 1.3;
    if (o.y) grp.position.y = o.y;
    const body = o.body || new THREE.Mesh(box(6.06, 2.59, 2.44, 2.6), pick(o.mats)); body.castShadow = !o.body; grp.add(body);
    const cables = [];
    for (const sx of o.body ? [] : [-2.6, 2.6]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 5), o.steel); c.position.set(sx, 2.45, 0); grp.add(c); cables.push(c); }
    const D = { y: o.y ?? 6.6, vy: 0 };
    for (const dx of [-1.4, 1.3]) this._spawn({ x: o.x + dx, z: o.z + range(-0.6, 0.6), delay: 0.5, noNade: true, state: 'cover' });
    const hook = V(o.x, o.y ?? 6.6, o.z);
    const go = (s) => { if (s.phase !== 'wait') return; s.phase = 'fall'; s.t = 0; for (const c of cables) c.visible = false; g.audio.play('crane_release', { x: o.x, y: 9, z: o.z, volume: 1 }); g.audio.play('metal_crash', { x: o.x, y: 9, z: o.z, volume: 0.6, pitch: 1.6 }); };
    return {
      shootable: () => this.sp.phase === 'wait' && g.headPos.z < o.z + 26,
      ray: (ro, rd) => raySphere(ro, rd, hook, 1.7),
      hit: (P) => { g.fx.impact(P, UP, 'metal'); g.hitMarker(true); go(this.sp); },
      aimPoint: () => hook,
      update: (dt) => {
        const s = this.sp, head = g.headPos;
        if (s.phase === 'wait') { grp.rotation.z = Math.sin(this.time * 0.9) * 0.02; if (this._gate(s, hook, dt, head.z < o.z + 13 && head.z > o.z + 4.5, 6)) go(s); return; }
        if (s.phase === 'fall') {
          D.vy -= 22 * dt; D.y += D.vy * dt; grp.rotation.z = damp(grp.rotation.z, 0.06, 4, dt);
          if (D.y <= REST) {
            D.y = REST; s.phase = 'done'; grp.rotation.z = 0.02;
            const P = V(o.x, 0.3, o.z);
            g.audio.play('container_slam', { x: P.x, y: 1, z: P.z, volume: 1 });
            g.lastExplosionT = g.time; g.lastExplosionShake = 1.3; g.haptic(1, 200); g.slowmo(0.9, 0.35, true);
            for (let i = 0; i < 26; i++) { const a = rand() * 6.28; g.fx.main.spawn({ x: P.x + Math.cos(a) * range(1, 3.4), y: 0.3, z: P.z + Math.sin(a) * range(0.6, 1.6), vx: Math.cos(a) * range(3, 8), vy: range(0.5, 2.5), vz: Math.sin(a) * range(3, 8), drag: 1.6, frame: CELL.DUST, s0: 0.6, s1: 2.6, life: 1.4, rot: rand() * 6, r: 0.95, g: 0.97, b: 1.0, a: 0.6, fadeOut: 0.5 }); }
            let n = 0;
            for (const so of g.soldiers) if (so.alive && Math.abs(so.pos.x - o.x) < 3.4 && Math.abs(so.pos.z - o.z) < 1.9) { g.gore.gib(so.pos, 1.5); g.killSoldier(so, V(range(-1, 1), 0.3, range(-1, 1)).normalize(), 3, 'boom', n++ ? 'PANCAKE' : 'SPECIAL DELIVERY'); }
            if (Math.abs(head.x - o.x) < 3.2 && Math.abs(head.z - o.z) < 1.6) g.hurt(70, P);
            if (n) g.addScore(600 * n, n > 1 ? 'TWO FOR ONE' : null, P.clone().setY(4), 'big');
            D.box = k.col.add([o.x - 3.03, 0, o.z - 1.22], [o.x + 3.03, o.h ?? 2.6, o.z + 1.22], { kind: 'cover', mat: 'metal' }); k.nav.blockBox(D.box.min, D.box.max);
          }
          grp.position.y = D.y;
        }
      },
    };
  }

  // ---- LOS ANGELES: one alarm, then the whole centre row goes, car by car, toward you.
  _mkChain() {
    const g = this.game, k = this.kit;
    const cars = [...(k.chain || [])].sort((a, b) => a.pos.z - b.pos.z);
    return {
      update: (dt) => {
        const s = this.sp, head = g.headPos;
        if (!cars.length) { s.phase = 'done'; return; }
        if (s.phase === 'wait') { if (this._gate(s, cars[0].pos, dt, head.z < -7, 3.5, 0.8)) { s.phase = 'chain'; s.t = 0; s.i = 0; g.audio.play('car_alarm', { x: cars[0].pos.x, y: 1, z: cars[0].pos.z, volume: 1 }); g.callout('RUN', V(0, 2.4, head.z - 7), 'big'); } return; }
        if (s.t > 0.9 + s.i * 0.5) {
          const c = cars[s.i++];
          if (c && c.state !== 'gone' && c.pos.distanceTo(head) > 10) g.explodeCar(c, V(range(-2, 2), 0, 5));
          if (s.i >= cars.length) s.phase = 'done';
        }
      },
    };
  }
}
