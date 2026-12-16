import * as THREE from 'three';
import { buildHeli } from '../../heli.js';
import { buildSUV, MAT } from '../../vehicles.js';
import { RigidBox } from '../../physics.js';
import { CELL } from '../../particles.js';
import { rand, range, chance, clamp, damp } from '../../rng.js';
import { BRIDGE, DECK, RAMP, ROOF } from './arena.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion();
const lerp = (a, b, t) => a + (b - a) * t;
function raySphere(o, d, c, r) {
  _v3.subVectors(o, c);
  const b = _v3.dot(d), cc = _v3.lengthSq() - r * r, h = b * b - cc;
  if (h < 0) return -1;
  const t = -b - Math.sqrt(h);
  return t > 0 ? t : -1;
}
// is the player looking at P (within ~cos)?
function looking(g, P, cosMin = 0.8) { g.camera.getWorldDirection(_v3); return _v3.dot(_v2.subVectors(P, g.headPos).normalize()) > cosMin; }

// =====================================================================================
//  CODE BLUE set pieces:
//    gunship  - rises beside the glass skybridge and chews it up behind you; later comes back
//               over the deck, rockets the parked cars, gets shot down over the north parapet
//    suv      - comes up the ramp flat out, launches off the barrier, flips into the parked rows
//    zipline  - grab the trolley on the south parapet and ride the cable down to the roof across
//    glass    - bridge panes shatter one by one (gun runs, bodies, bullets)
//  Every one of them waits until you're looking (or a few seconds) before the money shot.
// =====================================================================================
export class SetPieces {
  constructor(game) {
    this.g = game; this.world = game.world;
    this.heli = null; this.rockets = []; this.suv = null; this.zip = { state: 'idle', s: 0, v: 0 };
    this.shards = [];
    const g = game;
    this.heliTarget = {
      active: () => !!this.heli && this.heli.alive && this.heli.phase !== 'dying' && this.heli.mode === 'deck',
      ray: (o, d) => { const H = this.heli; let best = -1; for (const [pt, r] of H.hit) { pt.getWorldPosition(_v); const t = raySphere(o, d, _v, r); if (t > 0 && (best < 0 || t < best)) best = t; } return best; },
      hit: (P, dir) => { g.fx.impact(P, _v.copy(dir).negate(), 'metal'); g.audio.play('impact_metal', { x: P.x, y: P.y, z: P.z, volume: 0.8, pitch: 0.75 }); this.damageHeli(0.6, P); g.hitMarker(false); },
      near: (p) => this.heli.pos.distanceTo(p) < 4.5,
      blast: (p) => { this.damageHeli(24, p); g.hitMarker(true); g.callout('DIRECT HIT', p.clone().setY(p.y + 3), 'small'); },
      aim: () => this.heli.pos,
      auto: (head, A) => {
        const H = this.heli; if (H.phase === 'enter') return null;
        const d = H.pos.distanceTo(head); if (d > 110) return null;
        return { kind: 'target', p: H.pos.clone(), score: 80 + (A.target?.ref === this.heliTarget ? 25 : 0), ref: this.heliTarget, heavy: true, tol: 0.07 };
      },
    };
    g.targets.push(this.heliTarget);
  }

  update(dt) {
    this._updHeli(dt);
    this._updRockets(dt);
    this._updSUV(dt);
    this._updShards(dt);
    this._updZip(dt);
  }

  // ================================================================== GLASS
  shatter(p, from = null) {
    if (!this.world.breakPane(p)) return;
    const g = this.g, P = p.mesh.position, n = _v.set(0, 0, from ? Math.sign(P.z - from.z) || p.side : p.side);
    g.audio.play('glass_break', { x: P.x, y: P.y, z: P.z, volume: 0.9, pitch: range(0.9, 1.15) });
    g.fx.impact(P.clone(), n.clone(), 'glass');
    // big glittering shards that fall out and down to the street
    for (let i = 0; i < 9; i++) {
      this.shards.push({ p: new THREE.Vector3(P.x + range(-0.7, 0.7), range(0.3, BRIDGE.h - 0.2), P.z), v: new THREE.Vector3(range(-1, 1), range(-1, 1.5), n.z * range(1, 4)), life: range(1.4, 2.4), s: range(0.1, 0.3), r: rand() * 6 });
    }
  }
  _updShards(dt) {
    const fx = this.g.fx;
    for (const s of this.shards) {
      s.life -= dt; s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.r += dt * 9;
      fx.main.spawn({ x: s.p.x, y: s.p.y, z: s.p.z, frame: CELL.SPARK, s0: s.s, life: 0.03, r: 1.1, g: 1.25, b: 1.4, a: 0.5 + 0.4 * Math.abs(Math.sin(s.r)) });
    }
    this.shards = this.shards.filter(s => s.life > 0);
  }

  // ================================================================== GUNSHIP
  spawnHeli(mode) {
    const g = this.g;
    if (this.heli) this._removeHeli();
    const m = buildHeli();
    m.root.scale.setScalar(1.25);
    g.scene.add(m.root);
    const mk = (x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); m.tilt.add(o); return o; };
    const hit = [[mk(0, 0.2, -0.8), 1.9], [mk(0, 0.4, -3.4), 1.3], [mk(0, 0.4, 3.0), 1.1], [mk(0, 0.5, 6.5), 0.8]];
    const hp = mode === 'deck' ? (g.trailer ? 40 : 80) : 999;
    const H = this.heli = { m, hit, mode, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, hp, maxHp: hp, phase: 'enter', t: 0, rocketT: 3, gunT: 2, burst: 0, wp: new THREE.Vector3(), wpT: 0, spin: 0, alive: true, bank: 0, pitch: 0, look: 0 };
    if (mode === 'bridge') { H.pos.set(-28, -26, -32); H.yaw = Math.PI * 0.85; } // under the bridge line, north side, nose to the glass (south)
    else { H.pos.set(-30, 26, -120); H.yaw = 0; H.vel.set(0, 0, 30); }
    m.root.position.copy(H.pos);
    return H;
  }
  _removeHeli() { const H = this.heli; if (!H) return; H.m.root.removeFromParent(); this.g.audio.stopLoop('heli'); this.heli = null; this.g.bossInfo = null; }
  damageHeli(d, P) {
    const H = this.heli; if (!H || !H.alive || H.phase === 'dying' || H.mode !== 'deck') return;
    H.hp -= d; H.hitT = 1;
    if (H.m.setDamage?.(clamp(1 - H.hp / H.maxHp, 0, 1))) {
      const p = H.m.sparkPt.getWorldPosition(new THREE.Vector3());
      this.g.fx.smallExplosion(p, 0.7);
      for (let i = 0; i < 4; i++) this.g.fx.spawnDebris(p, H.vel.x + range(-5, 5), range(2, 6), H.vel.z + range(-5, 5), range(0.15, 0.35), true);
      this.g.audio.play('metal_crash', { x: p.x, y: p.y, z: p.z, volume: 0.7, pitch: 1.3 });
      this.g.callout('ENGINE HIT!', p.clone().setY(p.y + 3), 'small');
    }
    if (H.hp <= 0) this.killHeli();
  }
  killHeli() {
    const g = this.g, H = this.heli;
    if (H.phase === 'dying') return;
    H.phase = 'dying'; H.t = 0; H.spin = 0.8;
    g.fx.explosion(H.pos.clone(), 1.3, { noRing: true });
    g.slowmo(2.6, 0.25, true);
    g.heart.add(40, 'BIRD DOWN');
    const hp0 = H.pos.clone(); g.fx.later(1.2, () => g.addScore(5000, 'BIRD DOWN!', hp0.clone().lerp(g.headPos, 0.5), 'big'));
    g.audio.play('metal_crash', { x: H.pos.x, y: H.pos.y, z: H.pos.z });
    g.audio.musicStinger?.('boss');
    g.bossInfo = null;
    g.events.push({ type: 'heliDying' });
    if (g.auto) { g.cinematicLook = H.pos; g.cinematicW = 4; }
    // it goes down over the north parapet, into the street below
    H.crash = new THREE.Vector3(clamp(H.pos.x, -20, 20), DECK.street + 2, DECK.z0 - 11);
    H.commit = false; H.lookT = 0;
  }
  _gunRound(mz, tgt, hurt = true) {
    const g = this.g, d = mz.distanceTo(tgt);
    g.fx.tracer(mz, tgt, { speed: 380, color: [2.2, 0.9, 0.3], width: 0.09, len: 6 });
    g.fx.muzzle(mz, _v.subVectors(tgt, mz).normalize(), 'enemy', false);
    g.audio.play('enemy_gun', { x: mz.x, y: mz.y, z: mz.z, volume: 0.9, pitch: 0.55 });
    g.audio.setLoop('minigun', { x: mz.x, y: mz.y, z: mz.z, volume: 0.7 });
    g.fx.later(d / 380, () => {
      const gy = this.world.fastGround(tgt.x, tgt.z);
      g.fx.impact(tgt, _v.set(0, 1, 0), Math.abs(tgt.y - gy) < 0.4 ? 'ground' : 'metal');
      if (rand() < 0.3) g.fx.main.spawn({ x: tgt.x, y: gy + 0.2, z: tgt.z, vy: 1.5, drag: 1.5, frame: CELL.DUST, s0: 0.4, s1: 1.6, life: 0.8, rot: rand() * 6, r: 0.6, g: 0.56, b: 0.5, a: 0.45, fadeOut: 0.5 });
      const dh = Math.hypot(tgt.x - g.headPos.x, tgt.z - g.headPos.z);
      if (hurt && dh < 1.0) g.hurt(8, mz);
      else if (dh < 3) g.heart.add(1.5, null);
      for (const s of g.soldiers) if (s.alive && s.pos.distanceTo(tgt) < 0.9) g.killSoldier(s, _v.subVectors(tgt, mz).normalize().clone(), 1.6, 'boom', 'FRIENDLY FIRE');
      for (const c of this.world.cars) if (c.state !== 'gone' && c.v.root.position.distanceTo(tgt) < 2.2) g.hitCar(c, tgt, _v.set(0, 1, 0), 0.5);
    });
  }
  _rocket(from, aim) {
    const g = this.g, dir = aim.clone().sub(from).normalize();
    this.rockets.push({ pos: from.clone(), vel: dir.multiplyScalar(40), life: 5, id: Math.floor(rand() * 1e6) });
    g.audio.play('rocket_launch', { x: from.x, y: from.y, z: from.z });
    g.fx.muzzle(from, dir, 'launcher', false);
  }
  _updRockets(dt) {
    const g = this.g;
    for (const r of this.rockets) {
      r.life -= dt;
      const prev = _v2.copy(r.pos);
      r.pos.addScaledVector(r.vel, dt);
      g.fx.trailEmit(r, r.pos, 0.35, (q) => g.fx.smoke(q, 0.7, 0.5, 2, 0.4, 0.5), 0);
      g.fx.main.spawn({ x: r.pos.x, y: r.pos.y, z: r.pos.z, frame: CELL.GLOW, s0: 0.9, life: 0.04, r: 3.8, g: 1.8, b: 0.6, a: 1 });
      g.audio.setLoop('rocket:' + r.id, { x: r.pos.x, y: r.pos.y, z: r.pos.z, volume: 0.8 });
      _v.subVectors(r.pos, prev); const L = _v.length(); _v.divideScalar(L || 1);
      const hit = L > 0 ? g.col.raycast(prev, _v, L, b => b.data.noBullet) : null;
      const gy = this.world.fastGround(r.pos.x, r.pos.z);
      if (hit || r.pos.y < gy + 0.2 || r.life <= 0) {
        r.dead = true;
        const P = hit ? prev.clone().addScaledVector(_v, Math.max(0, hit.t - 0.2)) : r.pos.clone().setY(Math.max(r.pos.y, gy + 0.3));
        if (hit && hit.box.data.kind === 'car' && hit.box.data.ref) { const c = hit.box.data.ref; if (c.state !== 'gone') { c.state = 'burning'; c.fuse = 0.05; } }
        g.audio.stopLoop('rocket:' + r.id);
        g.boom(P, 1.0, { radius: 6, dmg: 35 });
      }
    }
    this.rockets = this.rockets.filter(r => !r.dead);
  }
  _updHeli(dt) {
    const g = this.g, H = this.heli;
    if (!H || H.phase === 'gone') return;
    H.t += dt;
    const m = H.m, head = g.headPos, target = _v;
    let speedK = 1.1, maxV = 30, faceHead = true;
    if (H.mode === 'bridge') {
      // rise up beside the glass, hang there until you've seen it, then walk the gun along the bridge behind you
      const B = BRIDGE;
      if (H.phase === 'enter') {
        target.set(clamp(head.x + 11, B.x0 + 4, B.x1 + 3), 1.0, -30.5); speedK = 1.8; maxV = 16; // ahead-left of you, in the north glass
        if (H.t > 1.5 && !H.flyby) { H.flyby = true; g.audio.play('heli_flyby', { x: H.pos.x, y: H.pos.y, z: H.pos.z }); }
        if (H.pos.y > -4) { H.look = looking(g, H.pos, 0.75) ? H.look + dt : H.look; if (H.look > 0.5 || H.t > 7 || g.auto && H.t > 4) { H.phase = 'strafe'; H.t = 0; H.sx = Math.max(B.x0 + 1, head.x - 7); g.events.push({ type: 'strafe' }); } }
      } else if (H.phase === 'strafe') {
        // the stream of rounds chases you down the bridge (a bit slower than a jog), every pane it crosses goes
        H.sx += dt * 4.2;
        target.set(clamp(H.sx + 8, B.x0, B.x1 + 6), 2.0, -31); speedK = 0.9; maxV = 6;
        H.aimAt = _v2.set(H.sx, 1.2, B.z).clone();
        H.gunT -= dt;
        if (H.gunT <= 0) {
          H.gunT = 0.06;
          const mz = m.gun.getWorldPosition(new THREE.Vector3());
          const tgt = new THREE.Vector3(H.sx + range(-0.6, 0.6), range(0.0, 0.3), B.z + range(-1.4, 1.4));
          this._gunRound(mz, tgt, true);
        }
        for (const p of this.world.panes) if (!p.broken && Math.abs(p.x - H.sx) < 0.9) this.g.fx.later(p.side < 0 ? 0 : 0.12, () => this.shatter(p, H.pos));
        if (H.sx > B.x1 + 2) { H.phase = 'leave'; H.t = 0; H.aimAt = null; g.events.push({ type: 'heliLeave' }); }
      } else if (H.phase === 'leave') {
        target.set(H.pos.x + 30, 40, -90); speedK = 1.2; maxV = 26; faceHead = false;
        if (H.t > 6) { this._removeHeli(); return; }
      }
    } else {
      if (H.alive && H.phase !== 'dying') g.bossInfo = { frac: Math.max(0, H.hp / H.maxHp), name: 'GUNSHIP  "MERIDIAN AIR 2"' };
      if (H.phase === 'enter') {
        target.set(-6, 12, -36); speedK = 1.3; maxV = 34;
        if (H.t > 1 && !H.flyby) { H.flyby = true; g.audio.play('heli_flyby', { x: H.pos.x, y: H.pos.y, z: H.pos.z }); }
        if (H.pos.distanceTo(target) < 8 || H.t > 7) { H.phase = 'fight'; H.wpT = 0; H.t = 0; }
      }
      if (H.phase === 'fight') {
        H.wpT -= dt;
        if (H.wpT <= 0) {
          // hold the north side of the deck, slide left and right, dip low enough to shoot (and be shot)
          H.wpT = range(3.5, 5.5);
          H.wp.set(clamp(head.x + range(-18, 18), -26, 26), range(7, 15), DECK.z0 - range(9, 16));
        }
        target.copy(H.wp);
        this._heliWeapons(dt);
        if (H.hp < H.maxHp * 0.5) g.fx.trailEmit(H, m.smokePt.getWorldPosition(_v2), 0.8, (q) => g.fx.smoke(q, 1.1, 0.13, 2.5, 0.5, 0.65), 0);
      }
      if (H.phase === 'dying') {
        H.spin = Math.min(5, H.spin + dt * 2.2); H.yaw += H.spin * dt;
        // the crash waits until you're looking (or 4 s): it limps along the north edge burning
        if (!H.commit) { H.lookT = looking(g, H.pos, 0.8) ? H.lookT + dt : 0; if (H.lookT > 0.3 || H.t > 4 || g.auto) H.commit = true; }
        if (H.commit && !H.scraped) { H.scrape ||= new THREE.Vector3(clamp(head.x, -24, 24), 1.6, DECK.z0 - 0.8); }
        const goal = H.commit ? (H.scraped ? H.crash : H.scrape) : _v.set(H.crash.x + Math.cos(H.t) * 8, 10, DECK.z0 - 12);
        if (H.commit && !H.scraped && H.pos.distanceTo(H.scrape) < 4) {
          // tail rotor through the parapet: sparks, concrete, a second of slow-mo, then it drops off the edge
          H.scraped = true;
          const P = H.scrape.clone();
          g.audio.play('metal_crash', { x: P.x, y: P.y, z: P.z, volume: 1 }); g.audio.play('collapse_impact', { x: P.x, y: P.y, z: P.z, volume: 0.8 });
          for (let i = 0; i < 60; i++) g.fx.sparks.spawn({ x: P.x + range(-3, 3), y: P.y + range(-0.3, 0.6), z: P.z + range(-0.3, 0.6), vx: range(-7, 7), vy: range(1, 7), vz: range(0, 8), grav: -9.8, drag: 0.4, frame: CELL.SPARK, s0: 1, w: 0.1, len: 0.4, life: range(0.6, 1.6), r: 2.6, g: 1.6, b: 0.6, a: 0.9, fadeOut: 0.5, ground: true });
          for (let i = 0; i < 8; i++) g.fx.spawnDebris(P, range(-4, 4), range(2, 6), range(1, 6), range(0.15, 0.4), false);
          g.fx.smallExplosion(P, 0.9);
          g.slowmo(1.1, 0.25, true);
          H.vel.y = -2; H.vel.z = -8;
        }
        const sp = H.commit ? (H.scraped ? 24 : 16) : 9;
        _v2.subVectors(goal, H.pos).normalize(); H.vel.lerp(_v2.multiplyScalar(sp), 1 - Math.exp(-dt * 2.5));
        g.fx.trailEmit(H, m.smokePt.getWorldPosition(_v3), 0.6, (q) => { g.fx.flame(q, 1.2); g.fx.smoke(q, 1.6, 0.1, 3.5, 1, 0.85); }, 0);
        if (H.t > 0.8 && !H.tail && m.breakTail) { const tb = m.breakTail(); if (tb) { H.tail = { o: tb.object, v: tb.velocityHint.clone().add(H.vel), w: tb.spinHint.clone() }; g.fx.smallExplosion(tb.object.getWorldPosition(new THREE.Vector3()), 0.9); } }
        if (H.tail) { const T = H.tail; T.v.y -= 9.8 * dt; T.o.position.addScaledVector(T.v, dt); T.o.rotation.x += T.w.x * dt; T.o.rotation.y += T.w.y * dt; T.o.rotation.z += T.w.z * dt; if (T.o.position.y < DECK.street) { g.boom(T.o.position.clone().setY(DECK.street + 0.5), 1.0, { radius: 4, dmg: 0, player: false }); T.o.removeFromParent(); H.tail = null; } }
        if (H.pos.y < DECK.street + 3 || H.t > 12) { this._heliCrash(); return; }
      }
      if (H.phase !== 'dying') faceHead = true;
    }
    if (H.phase !== 'dying') {
      _v2.subVectors(target, H.pos).multiplyScalar(speedK);
      if (_v2.length() > maxV) _v2.setLength(maxV);
      H.vel.lerp(_v2, 1 - Math.exp(-dt * 1.6));
    }
    H.pos.addScaledVector(H.vel, dt);
    if (H.phase !== 'dying') {
      const aim = H.aimAt || head;
      const faceYaw = faceHead ? Math.atan2(-(aim.x - H.pos.x), -(aim.z - H.pos.z)) : Math.atan2(-H.vel.x, -H.vel.z);
      let dy = faceYaw - H.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      H.yaw += dy * (1 - Math.exp(-dt * 2.4));
    }
    m.aimGun?.(H.aimAt || head, dt, H.phase === 'strafe' || H.burst > 0);
    const cy = Math.cos(H.yaw), sy = Math.sin(H.yaw);
    const fwd = H.vel.x * -sy + H.vel.z * -cy, side = H.vel.x * cy - H.vel.z * sy;
    H.pitch = damp(H.pitch, -clamp(fwd * 0.012, -0.35, 0.35), 3, dt);
    H.bank = damp(H.bank, -clamp(side * 0.02, -0.55, 0.55), 3, dt);
    m.root.position.copy(H.pos);
    m.root.rotation.set(0, H.yaw, 0);
    m.tilt.rotation.set(H.pitch, 0, H.bank + (H.phase === 'dying' ? Math.sin(H.t * 3) * 0.3 : 0));
    m.rotor.rotation.y += dt * 38; m.tailRotor.rotation.x += dt * 60;
    m.root.updateMatrixWorld();
    g.audio.setLoop('heli', { x: H.pos.x, y: H.pos.y, z: H.pos.z, volume: 1 });
    // rotor wash over the deck: dust and litter whipped up under it
    const gy = this.world.fastGround(H.pos.x, H.pos.z);
    if (H.pos.y - gy < 22 && gy > -1) {
      H.dustT = (H.dustT || 0) - dt;
      if (H.dustT <= 0) { H.dustT = 0.07; const ang = rand() * 6.28, r = range(2, 8); g.fx.main.spawn({ x: H.pos.x + Math.cos(ang) * r, y: gy + 0.3, z: H.pos.z + Math.sin(ang) * r, vx: Math.cos(ang) * range(6, 11), vz: Math.sin(ang) * range(6, 11), vy: range(0.3, 1.2), drag: 1.1, frame: CELL.DUST, s0: 2, s1: 6, life: 1.4, rot: rand() * 6, r: 0.62, g: 0.56, b: 0.48, a: 0.35, fadeOut: 0.35 }); }
    }
  }
  _heliWeapons(dt) {
    const g = this.g, H = this.heli, m = H.m, head = g.headPos;
    H.rocketT -= dt; H.gunT -= dt;
    if (H.rocketT <= 0) {
      // rockets go into the parked cars nearest you (they chain), else at your feet
      H.rocketT = range(3.4, 5.2) * (H.hp < H.maxHp * 0.5 ? 0.75 : 1);
      const cars = this.world.cars.filter(c => c.state !== 'gone' && c.v.root.position.distanceTo(head) < 14 && c.v.root.position.distanceTo(head) > 4).sort((a, b) => a.v.root.position.distanceTo(head) - b.v.root.position.distanceTo(head));
      const pod = m.pods[Math.floor(rand() * 2)];
      const p = pod.getWorldPosition(new THREE.Vector3());
      const aim = cars.length && chance(0.75) ? cars[0].v.root.position.clone().setY(0.8) : head.clone().add(_v.set(range(-4, 4), -1.4, range(-4, 4)));
      this._rocket(p, aim);
    }
    if (H.gunT <= 0) {
      if (H.burst <= 0) { H.burst = 18; H.walk0 = head.clone().add(_v.set(range(-7, 7), 0, range(-10, -6))); H.walk1 = head.clone(); }
      H.burst--;
      H.gunT = H.burst > 0 ? 0.07 : range(2.2, 3.4);
      const mz = m.gun.getWorldPosition(new THREE.Vector3());
      const tgt = _v2.lerpVectors(H.walk0, H.walk1, 1 - H.burst / 18);
      tgt.y = this.world.fastGround(tgt.x, tgt.z); tgt.x += range(-0.8, 0.8); tgt.z += range(-0.8, 0.8);
      this._gunRound(mz, tgt.clone());
    }
  }
  _heliCrash() {
    const g = this.g, H = this.heli, m = H.m;
    H.phase = 'gone'; H.alive = false;
    g.audio.stopLoop('heli');
    const I = H.pos.clone(); I.y = DECK.street + 1.5;
    m.root.position.copy(I); m.root.rotation.set(0.4, H.yaw, 0.9); m.tilt.rotation.set(0, 0, 0);
    if (MAT.charred) { m.body.material = [MAT.charred, MAT.charred, MAT.charred]; for (const b of m.burnables || []) b.material = MAT.charred; }
    m.rotorBlur?.(0, true); m.rotor.visible = false;
    m.root.updateMatrixWorld(true);
    // the fireball comes up past the parapet: that's the shot
    g.fx.explosion(I.clone(), 3.5, { noRing: true });
    for (let k = 1; k <= 8; k++) g.fx.later(0.12 * k, () => g.fx.explosion(I.clone().add(_v.set(range(-6, 6), k * 3.2, range(-4, 4))), range(1.8, 2.8), { noRing: true }));
    g.fx.light(I.clone().setY(2), 900, 1.8, 0xff9040, true, 120);
    g.lastExplosionT = g.time; g.lastExplosionShake = 0.9;
    g.audio.play('explosion_big', { x: I.x, y: I.y, z: I.z, volume: 1 });
    g.audio.play('metal_crash', { x: I.x, y: I.y, z: I.z, volume: 1 });
    for (let k = 0; k < 50; k++) g.fx.sparks.spawn({ x: I.x + range(-5, 5), y: I.y + range(0, 20), z: I.z + range(-5, 5), vx: range(-6, 6), vy: range(4, 16), vz: range(-6, 6), grav: -9.8, drag: 0.3, frame: CELL.SPARK, s0: 1, w: 0.16, len: 0.6, life: range(2, 4), r: 2.6, g: 1.6, b: 0.6, a: 0.9, fadeOut: 0.5, ground: true });
    g.slowmo(1.6, 0.35, true);
    g.heart.add(20, null);
    g.events.push({ type: 'heliCrash', P: I.clone() });
    this.crashFire = I.clone();
    if (g.auto) { g.cinematicLook = I.clone().setY(4); g.fx.later(3, () => { g.cinematicLook = null; }); }
  }

  // ================================================================== SUV: up the ramp, off the barrier, into the rows
  startSUV() {
    const g = this.g, v = buildSUV();
    v.root.traverse(o => { if (o.isMesh) o.castShadow = o !== v.blob; });
    g.scene.add(v.root);
    const S = this.suv = { v, phase: 'wait', t: 0, x: RAMP.x1 + 8, z: (RAMP.z0 + RAMP.z1) / 2, sp: 0, rb: null, look: 0 };
    v.root.position.set(S.x, RAMP.drop, S.z); v.root.rotation.y = Math.PI / 2; // nose west, up the ramp
    g.audio.setLoop('suv', { x: S.x, y: RAMP.drop, z: S.z, volume: 0.9 });
    return S;
  }
  _updSUV(dt) {
    const g = this.g, S = this.suv; if (!S) return;
    S.t += dt;
    const v = S.v;
    if (S.phase === 'wait') {
      // engine revving down in the dark; it goes once you look at the ramp (or after 5 s)
      S.look = looking(g, _v.set(RAMP.x0, 0, S.z), 0.7) ? S.look + dt : S.look;
      if (S.look > 0.35 || S.t > 5 || (g.auto && S.t > 2.5)) { S.phase = 'drive'; S.t = 0; g.audio.play('tire_screech', { x: S.x, y: RAMP.drop, z: S.z, volume: 1 }); g.events.push({ type: 'suvGo' }); }
    } else if (S.phase === 'drive') {
      S.sp = Math.min(24, S.sp + dt * 18);
      S.x -= S.sp * dt;
      const y = S.x > RAMP.x1 ? RAMP.drop : this.world.rampY(S.x);
      v.root.position.set(S.x, y, S.z); v.root.rotation.z = S.x < RAMP.x1 && S.x > RAMP.x0 ? Math.atan2(-RAMP.drop, RAMP.x1 - RAMP.x0) * 0 : 0;
      v.root.rotation.set(0, Math.PI / 2, 0); v.root.rotateX(S.x < RAMP.x1 && S.x > RAMP.x0 ? -Math.atan2(-RAMP.drop, RAMP.x1 - RAMP.x0) : 0);
      g.audio.setLoop('suv', { x: S.x, y, z: S.z, volume: 1 });
      for (const w of v.wheels || []) w.rotation.x -= S.sp * dt / 0.4;
      // the ramp head: it clips the barrier and takes off
      if (S.x < RAMP.x0 - 3.5) {
        S.phase = 'air'; S.t = 0;
        const rb = S.rb = new RigidBox(v.half.x, 0.9, v.half.z, 8);
        rb.pos.copy(v.root.position).setY(0.9); rb.quat.copy(v.root.quaternion);
        rb.vel.set(-S.sp * 0.85, 8.5, range(-1, 1)); rb.ang.set(range(-1, 1), range(-0.6, 0.6), 4.2); rb.restitution = 0.2; rb.friction = 0.7; rb.angDamp = 0.3;
        g.audio.play('metal_crash', { x: S.x, y: 1, z: S.z, volume: 1 });
        g.fx.impact(v.root.position.clone().setY(0.6), _v.set(1, 0.5, 0), 'metal');
        for (let i = 0; i < 18; i++) g.fx.sparks.spawn({ x: S.x, y: 0.4, z: S.z + range(-1, 1), vx: range(-12, -4), vy: range(1, 5), vz: range(-3, 3), grav: -9.8, drag: 0.4, frame: CELL.SPARK, s0: 1, w: 0.08, len: 0.3, life: range(0.5, 1.2), r: 2.6, g: 1.6, b: 0.6, a: 0.9, fadeOut: 0.5, ground: true });
        if (looking(g, v.root.position, 0.6) || g.auto) g.slowmo(1.8, 0.28, true);
        g.events.push({ type: 'suvAir' });
      }
    } else if (S.phase === 'air' || S.phase === 'tumble') {
      const rb = S.rb;
      rb.floorY = this.world.fastGround(rb.pos.x, rb.pos.z);
      rb.step(dt, 0);
      v.root.position.copy(rb.pos).addScaledVector(_v3.set(0, -0.9, 0).applyQuaternion(rb.quat), 1);
      v.root.quaternion.copy(rb.quat);
      g.audio.setLoop('suv', { x: rb.pos.x, y: rb.pos.y, z: rb.pos.z, volume: S.phase === 'air' ? 1 : 0 });
      if (S.phase === 'air' && rb.onGround && S.t > 0.3) {
        S.phase = 'tumble'; S.t = 0;
        g.audio.stopLoop('suv');
        const P = rb.pos.clone().setY(1);
        g.audio.play('explosion_big', { x: P.x, y: P.y, z: P.z });
        g.boom(P, 1.8, { radius: 8, dmg: 45 });
        g.addScore(800, 'SPECIAL DELIVERY', P.clone().setY(4), 'big');
        g.events.push({ type: 'suvCrash', P });
        if (MAT.charred) v.mesh.material = Array.isArray(v.mesh.material) ? v.mesh.material.map(() => MAT.charred) : MAT.charred;
        rb.vel.y = 5; rb.ang.z += 3;
      }
      if (S.phase === 'tumble') {
        if (rand() < dt * 25) g.fx.flame(_v2.copy(rb.pos).add(_v3.set(range(-0.6, 0.6), 0.4, range(-1, 1))), 0.7);
        if (rand() < dt * 8) g.fx.smoke(_v2.copy(rb.pos).setY(rb.pos.y + 1), 1.4, 0.1, 5, 2.6, 0.7);
        if ((rb.onGround && rb.vel.lengthSq() < 0.3) || S.t > 5) {
          S.phase = 'wreck';
          const p = rb.pos, h = Math.max(v.half.x, v.half.z) * 0.8;
          if (p.y > -1) { S.box = g.col.add([p.x - h, 0, p.z - h], [p.x + h, 1.3, p.z + h], { kind: 'wreck', mat: 'metal' }); this.world.nav.blockBox(S.box.min, S.box.max); }
        }
      }
    } else if (S.phase === 'wreck') {
      if (rand() < dt * 10) g.fx.flame(_v2.copy(v.root.position).add(_v3.set(range(-0.6, 0.6), 0.6, range(-1, 1))), 0.6);
      if (rand() < dt * 3) g.fx.smoke(_v2.copy(v.root.position).setY(1.6), 1.4, 0.1, 6, 2.6, 0.6);
      g.audio.setLoop('fire', { x: v.root.position.x, y: 1, z: v.root.position.z, volume: 0.5 });
    }
  }

  // ================================================================== ZIPLINE
  // ready: the trolley waits; ride(hand): you hang under it and go; at the bottom you drop onto the roof
  zipReady() { this.zip.state = 'ready'; }
  zipGrabPoint() { const Z = this.world.zip; return Z.trolley.localToWorld(new THREE.Vector3(0, Z.barY, 0)); }
  zipRide(hand) {
    const g = this.g, Z = this.world.zip, z = this.zip;
    if (z.state !== 'ready') return;
    z.state = 'ride'; z.s = 0.6; z.v = 2; z.hand = hand;
    // the hand that grabbed stays on the bar: keep the rig where it is relative to the bar
    const bar = this.zipGrabPoint();
    z.off = g.rig.position.clone().sub(bar);
    if (g.player?.mode !== 'vr') z.off.set(0, -2.0, 0.25);
    z.off.y = Math.min(z.off.y, -1.6);
    g.player.rail = true;
    g.audio.play('grab', { volume: 1 }); g.audio.play('whoosh', { volume: 1, pitch: 0.6 });
    g.heart.add(12, 'ZIPLINE');
    g.events.push({ type: 'zipGo' });
  }
  _updZip(dt) {
    const g = this.g, z = this.zip, Z = this.world.zip; if (!Z) return;
    if (z.state === 'ready') {
      // the bar sways a little and glints so you find it
      Z.trolley.rotation.z = Math.sin(g.time * 2.1) * 0.06;
      if (Math.sin(g.time * 5) > 0.6) { const p = this.zipGrabPoint(); g.fx.main.spawn({ x: p.x, y: p.y, z: p.z, frame: CELL.GLOW, s0: 0.25, life: 0.05, r: 2.2, g: 1.6, b: 0.4, a: 0.8 }); }
    }
    if (z.state !== 'ride') return;
    // gravity along the cable minus a little drag, capped (and the slow-mo slows you too: dt is game time)
    const slope = -Z.dir.y;
    z.v = Math.min(15, z.v + (9.8 * slope - 0.02 * z.v * z.v) * dt);
    z.s += z.v * dt;
    if (rand() < dt * 30) { const p = this.zipGrabPoint(); g.fx.sparks.spawn({ x: p.x, y: p.y + 0.46, z: p.z, vx: -Z.dir.x * 3 + range(-1, 1), vy: range(0, 2), vz: -Z.dir.z * 3 + range(-1, 1), grav: -9.8, drag: 0.4, frame: CELL.SPARK, s0: 1, w: 0.04, len: 0.15, life: range(0.3, 0.7), r: 2.6, g: 1.8, b: 0.8, a: 0.9, fadeOut: 0.5 }); }
    g.audio.setLoop('wind', { volume: clamp(z.v / 15, 0.2, 1) });
    const end = Z.len - 1.2;
    if (z.s >= end) {
      z.s = end; z.state = 'done';
      g.player.rail = false;
      g.rig.position.set(Z.B.x, ROOF.y, Z.B.z + 1.6);
      g.audio.play('body_fall', { volume: 1 }); g.audio.stopLoop('wind');
      g.haptic(1, 120);
      g.events.push({ type: 'zipLand' });
    }
    Z.trolley.position.copy(Z.A).addScaledVector(Z.dir, z.s);
    Z.trolley.updateMatrixWorld();
    if (z.state === 'ride') { const bar = this.zipGrabPoint(); g.rig.position.copy(bar).add(z.off); }
  }
}
