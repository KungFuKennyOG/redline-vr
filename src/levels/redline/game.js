import * as THREE from 'three';
import { rand, range, pick, chance, clamp, damp } from '../../rng.js';
import { Ragdoll } from '../../characters.js';
import { RigidBox } from '../../physics.js';
import { CELL } from '../../particles.js';
import { bulletHoleTexture } from '../../textures.js';
import { applyDusk } from '../../atmosphere.js';
import { Soldier, buildCoverPoints } from './ai.js';
import { Heart, BAND } from './heart.js';
import { Pickups, GUN } from './pickups.js';
import { DECK } from './arena.js';
import { Gore } from './gore.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const _hitOut = { hit: false, nx: 0, ny: 0, nz: 0 };
function raySphere(o, d, c, r) {
  _v3.subVectors(o, c);
  const b = _v3.dot(d), cc = _v3.lengthSq() - r * r, h = b * b - cc;
  if (h < 0) return -1;
  const t = -b - Math.sqrt(h);
  return t > 0 ? t : -1;
}
function segSphere(a, b, c, r) { // distance from c to segment ab < r
  _v.subVectors(b, a); const L2 = _v.lengthSq() || 1e-9;
  const t = clamp(_v2.subVectors(c, a).dot(_v) / L2, 0, 1);
  return _v2.copy(a).addScaledVector(_v, t).distanceToSquared(c) < r * r;
}

// =====================================================================================
//  REDLINE combat: soldiers, the heart, hands-on violence (punch, grab, throw), guns that
//  drop when their owner does, fuel drums and parked cars that go up, slow-mo, overdrive.
// =====================================================================================
export class RedGame {
  constructor(E, world) {
    Object.assign(this, { scene: E.scene, fx: E.fx, hud: E.hud, audio: E.audio, rig: E.rig, camera: E.camera, params: E.params, world, E });
    this.col = world.col;
    this.trailer = E.params.has('trailer');
    this.soldiers = []; this.grenades = []; this.nades = []; this.ragdolls = []; this.flyers = []; this.targets = [];
    this.time = 0; this.timeScale = 1; this.slowT = 0; this.slowCool = 0; this.slowScale = 1;
    this.score = 0; this.kills = 0; this.headshots = 0; this.melee = 0; this.throwKills = 0; this.skydives = 0; this.carsBlown = 0; this.drumsBlown = 0; this.combo = 0; this.comboT = 0;
    this.headPos = new THREE.Vector3(0, 1.65, 0);
    this.playerFwd = new THREE.Vector3(0, 0, -1);
    this.playerVel = new THREE.Vector3(); this.playerSpeed = 0;
    this.lastExplosionT = -10; this.lastExplosionShake = 0.8; this.recentExplosions = [];
    this.nadeCool = 6; this.dusk = 0.1; this.events = []; this.bossInfo = null;
    this.heart = new Heart(this);
    this.fx.onSound = (n, p) => this.audio.play(n, p ? { x: p.x, y: p.y, z: p.z } : {});
    this.fx.setGround((x, z) => world.fastGround(x, z));
    Ragdoll.world = this.col;
    this.pickups = new Pickups(this);
    this.gore = new Gore(this);
    this.punchChain = 0; this.punchChainT = 0;
    this._initHoles();
    this._initDrums();
    this.cover = buildCoverPoints(this.col, world.nav, { y: 0 });
  }
  get hp() { return this.heart.hp; }
  get boss() { return this.bossInfo; }

  // ---------------------------------------------------------------- endless mode: a new room replaces the world
  rebind(world) {
    for (const s of this.soldiers) { if (s.alive) { s.alive = false; s.root?.removeFromParent(); s.gm.dispose?.(); } }
    this.soldiers = [];
    for (const r of this.ragdolls) if (!r.rd.disposed) r.rd.dispose();
    this.ragdolls = [];
    for (const f of this.flyers) this.scene.remove(f.mesh);
    this.flyers = []; this.grenades = []; this.nades = []; this.dangerNade = null;
    for (const p of [...this.pickups.list]) this.pickups.remove(p);
    this.holes.count = 0; this.holeN = 0;
    this.gore.clear();
    this.world = world; this.col = world.col; Ragdoll.world = this.col;
    this.scene.remove(this.drumMesh); this.drumMesh.dispose?.();
    this._initDrums();
    this.cover = buildCoverPoints(this.col, world.nav, { y: 0 });
    this.bossInfo = null;
  }

  // ---------------------------------------------------------------- decals
  _initHoles() {
    const g = new THREE.PlaneGeometry(0.11, 0.11);
    const m = new THREE.MeshBasicMaterial({ map: bulletHoleTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.holes = new THREE.InstancedMesh(g, m, 400); this.holes.count = 0; this.holes.frustumCulled = false; this.holes.renderOrder = 4;
    this.scene.add(this.holes); this.holeN = 0;
  }
  addHole(p, n) {
    _q.setFromUnitVectors(_v.set(0, 0, 1), n);
    _m.compose(_v2.copy(p).addScaledVector(n, 0.012), _q, _v3.setScalar(0.7 + rand() * 0.7));
    this.holes.setMatrixAt(this.holeN % 400, _m); this.holeN++;
    this.holes.count = Math.min(400, this.holeN); this.holes.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- fuel drums (red, they chain)
  _initDrums() {
    const geo = new THREE.CylinderGeometry(0.29, 0.29, 0.88, 16); geo.translate(0, 0.44, 0);
    // painted steel with a hazard band, baked into vertex colours
    const p = geo.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); const band = (y > 0.52 && y < 0.62) ? 1 : 0; const rib = Math.abs(y - 0.29) < 0.02 || Math.abs(y - 0.59) < 0.02 ? 0.7 : 1; const k = (0.75 + 0.25 * Math.min(1, y / 0.3)) * rib; c[i * 3] = band ? 0.95 * k : 0.62 * k; c[i * 3 + 1] = band ? 0.8 * k : 0.07 * k; c[i * 3 + 2] = band ? 0.1 * k : 0.05 * k; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.drumGeo = geo;
    this.drumMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.45, roughness: 0.48 });
    this.drumBurnt = new THREE.MeshStandardMaterial({ color: 0x1a1612, metalness: 0.3, roughness: 0.8, emissive: 0x3a0e02, emissiveIntensity: 0.5 });
    this.drums = this.world.drums;
    for (const d of this.drums) d.box = this.col.add([d.pos.x - 0.3, 0, d.pos.z - 0.3], [d.pos.x + 0.3, 0.88, d.pos.z + 0.3], { kind: 'drum', mat: 'drum', ref: d, small: true });
    this.drumMesh = new THREE.InstancedMesh(geo, this.drumMat, this.drums.length + 4);
    this.drumMesh.castShadow = true; this.drumMesh.receiveShadow = true; this.drumMesh.frustumCulled = false;
    this.scene.add(this.drumMesh); this._drumsDirty = true;
  }
  _writeDrums() {
    this.drums.forEach((d, i) => {
      if (d.state === 'gone') _m.makeScale(0, 0, 0);
      else { _q.setFromEuler(new THREE.Euler(d.tilt, d.yaw, 0)); _m.compose(d.pos, _q, _v.set(1, 1, 1)); }
      this.drumMesh.setMatrixAt(i, _m);
    });
    this.drumMesh.count = this.drums.length; this.drumMesh.instanceMatrix.needsUpdate = true;
  }
  hitDrum(d, P, n) {
    if (d.state === 'gone' || d.state === 'burning') return;
    d.hp -= 1;
    this.audio.play('barrel_hit', { x: P.x, y: P.y, z: P.z, volume: 0.9 });
    if (d.state === 'ok') { d.state = 'leak'; d.leakN = n.clone(); d.leakP = P.clone(); d.leakT = 0; this.audio.play('barrel_hiss', { x: P.x, y: P.y, z: P.z, volume: 0.8 }); }
    if (d.hp <= 0) this.igniteDrum(d, range(0.05, 0.2));
  }
  igniteDrum(d, delay = 0) { if (d.state === 'gone' || d.state === 'burning') return; d.state = 'burning'; d.fuse = delay; }
  _updateDrums(dt) {
    let dirty = this._drumsDirty; this._drumsDirty = false;
    for (const d of this.drums) {
      if (d.state === 'leak') {
        d.leakT += dt;
        if (rand() < dt * 30) this.fx.main.spawn({ x: d.leakP.x, y: d.leakP.y, z: d.leakP.z, vx: d.leakN.x * 2 + range(-0.3, 0.3), vy: range(-0.5, 0.6), vz: d.leakN.z * 2 + range(-0.3, 0.3), grav: -9, drag: 0.5, frame: CELL.WISP, s0: 0.06, s1: 0.18, life: 0.5, r: 0.55, g: 0.48, b: 0.3, a: 0.6, fadeOut: 0.5 });
        if (d.leakT > 3.5) this.igniteDrum(d, 0);
      }
      if (d.state === 'burning') {
        d.fuse -= dt;
        if (d.fuse > 0 && rand() < dt * 25) this.fx.flame(_v.set(d.pos.x, d.pos.y + 0.95, d.pos.z), 0.45);
        if (d.fuse <= 0) this.explodeDrum(d);
      }
    }
    for (const f of this.flyers) {
      f.rb.floorY = this.world.fastGround(f.rb.pos.x, f.rb.pos.z);
      f.rb.step(dt, 0); f.mesh.position.copy(f.rb.pos); f.mesh.quaternion.copy(f.rb.quat); f.life -= dt; f.age += dt;
      this.fx.trailEmit(f, f.rb.pos, 0.35, (q) => { this.fx.flame(q, 0.55); if (rand() < 0.5) this.fx.smoke(q, 0.8, 0.14, 2.4, 0.6, 0.7); }, 0);
      let hit = f.age > (f.kicked ? 0.3 : 0) && this.col.collidePoint(_v.copy(f.rb.pos), 0.45, _hitOut).hit;
      if (f.kicked) for (const s of this.soldiers) if (s.alive && s.pos.distanceToSquared(_v.set(f.rb.pos.x, s.pos.y, f.rb.pos.z)) < 1.2 && Math.abs(f.rb.pos.y - s.pos.y - 1) < 1.2) hit = true;
      if ((f.rb.onGround && f.age > 0.4) || hit || f.life <= 0) { f.dead = true; this.scene.remove(f.mesh); if (f.boom) this.boom(f.rb.pos.clone().setY(Math.max(f.rb.pos.y, f.rb.floorY + 0.5)), 0.8, { radius: 5, dmg: 40 }); }
    }
    this.flyers = this.flyers.filter(f => !f.dead);
    if (dirty || this.drums.some(d => d.state !== 'ok')) this._writeDrums();
  }
  explodeDrum(d) {
    if (d.state === 'gone') return;
    d.state = 'gone'; this._drumsDirty = true;
    if (d.box) this.col.remove(d.box);
    this.drumsBlown++;
    const P = d.pos.clone(); P.y += 0.5;
    this.audio.play('barrel_explode', { x: P.x, y: P.y, z: P.z });
    this.boom(P, 1.05, { radius: 6.5, dmg: 60, src: d });
    if (chance(0.45) && this.flyers.length < 6) {
      const mesh = new THREE.Mesh(this.drumGeo, this.drumBurnt); mesh.castShadow = true; this.scene.add(mesh);
      const rb = new RigidBox(0.29, 0.44, 0.29, 1);
      rb.pos.copy(P); rb.vel.set(range(-5, 5), range(11, 16), range(-5, 5)); rb.ang.set(range(-9, 9), range(-6, 6), range(-9, 9)); rb.restitution = 0.3;
      this.flyers.push({ mesh, rb, life: 4, age: 0, boom: chance(0.6) });
    }
    this.addScore(150, this.drumsBlown % 3 === 0 ? 'CHAIN REACTION!' : null, P.clone().setY(P.y + 2), 'big');
    this.heart.add(10, 'BOOM');
  }

  // ---------------------------------------------------------------- parked cars: shoot them enough and they go up
  hitCar(c, P, n, power = 1) {
    if (c.state === 'gone') return;
    c.hp -= power;
    if (c.state === 'ok' && c.hp < 5) { c.state = 'smoke'; this.audio.play('car_alarm', {}); }
    if (c.hp <= 0 && c.state !== 'burning') { c.state = 'burning'; c.fuse = range(1.2, 2.2); }
  }
  _updateCars(dt) {
    for (const c of this.world.cars) {
      if (c.state === 'ok' || c.state === 'gone' && !c.rb) continue;
      const P = _v.copy(c.v.root.position).setY(c.v.root.position.y + 0.9);
      if (c.state === 'smoke' || c.state === 'burning') {
        if (rand() < dt * (c.state === 'burning' ? 20 : 8)) this.fx.smoke(_v2.copy(P).add(_v3.set(range(-0.4, 0.4), 0.2, range(-0.6, 0.6))), 0.7, c.state === 'burning' ? 0.12 : 0.4, 3.5, 1.6, 0.6);
        if (c.state === 'burning' && rand() < dt * 30) this.fx.flame(_v2.copy(P).add(_v3.set(range(-0.5, 0.5), -0.1, range(-1.2, 1.2))), 0.55);
        if (c.state === 'burning') { c.fuse -= dt; if (c.fuse <= 0) this.explodeCar(c); }
        if (c.state === 'smoke' || c.state === 'burning') { this.audio.setLoop('fire', { x: P.x, y: P.y, z: P.z, volume: 0.4, intensity: 0.5 }); }
      }
      if (c.rb) { // flipping wreck
        const rb = c.rb;
        rb.floorY = this.world.fastGround(rb.pos.x, rb.pos.z);
        rb.step(dt, 0);
        c.v.root.position.copy(rb.pos).addScaledVector(_v3.set(0, -0.7, 0).applyQuaternion(rb.quat), 1);
        c.v.root.quaternion.copy(rb.quat);
        if (rand() < dt * 14) this.fx.flame(_v2.copy(rb.pos).add(_v3.set(range(-0.4, 0.4), 0.3, range(-0.8, 0.8))), 0.6);
        if (rand() < dt * 6) this.fx.smoke(_v2.copy(rb.pos).setY(rb.pos.y + 0.8), 1.2, 0.1, 5, 2.4, 0.7);
        if (rb.onGround && rb.vel.lengthSq() < 0.2 && rb.ang.lengthSq() < 0.2) { c.settle = (c.settle || 0) + dt; if (c.settle > 0.6) { c.rb = null; this._wreckBox(c); } }
        if (rb.pos.y < (this.world.streetY ?? DECK.street) + 2) { c.rb = null; this.boom(rb.pos.clone(), 1.5, { radius: 3, dmg: 0, player: false }); }
      } else if (c.state === 'gone' && rand() < dt * 8) {
        this.fx.flame(_v2.copy(c.v.root.position).add(_v3.set(range(-0.6, 0.6), 0.5, range(-1, 1))), 0.6);
        if (rand() < 0.4) this.fx.smoke(_v2.copy(c.v.root.position).setY(1.4), 1.4, 0.1, 6, 2.6, 0.6);
      }
    }
  }
  _wreckBox(c) {
    const p = c.v.root.position, hx = c.v.half.x, hz = c.v.half.z;
    if (c.box) this.col.remove(c.box);
    const r = Math.max(hx, hz) * 0.8;
    if (p.y > -1) { c.box = this.col.add([p.x - r, 0, p.z - r], [p.x + r, 1.2, p.z + r], { kind: 'wreck', mat: 'metal', ref: c }); this.world.nav.blockBox(c.box.min, c.box.max); }
  }
  explodeCar(c, kick = null) {
    if (c.state === 'gone') return;
    c.state = 'gone';
    this.carsBlown++;
    const P = c.v.root.position.clone().setY(1.0);
    this.audio.play('explosion_big', { x: P.x, y: P.y, z: P.z });
    this.boom(P, 1.7, { radius: 8, dmg: 70, car: c });
    // char the body, flip it
    for (const k of [0, 3, 7, 8]) if (Array.isArray(c.v.mesh.material) && c.v.mesh.material[k]) c.v.mesh.material[k] = this.world.charMat ||= new THREE.MeshStandardMaterial({ color: 0x0e0b09, metalness: 0.3, roughness: 0.85, emissive: 0x2a0a00, emissiveIntensity: 0.6 });
    if (c.box) { this.col.remove(c.box); c.box = null; }
    const rb = new RigidBox(c.v.half.x, 0.7, c.v.half.z, 6);
    rb.pos.copy(c.v.root.position).setY(0.75); rb.quat.copy(c.v.root.quaternion);
    const k = kick || _v3.set(range(-1, 1), 0, range(-1, 1)).normalize().multiplyScalar(range(2, 4));
    rb.vel.set(k.x, range(7, 10), k.z); rb.ang.set(range(-2, 2), range(-1.5, 1.5), range(-3.5, 3.5)); rb.restitution = 0.15; rb.friction = 0.8; rb.angDamp = 0.4;
    c.rb = rb;
    this.addScore(300, pick(['CAR BOMB', 'TOTALED', 'NO PARKING']), P.clone().setY(3.5), 'big');
    this.heart.add(14, 'CAR');
  }

  // ---------------------------------------------------------------- soldiers
  spawnSoldier(o) { const s = new Soldier(this, o); s.gunType = o.gunType || (chance(0.5) ? 'uzi' : 'pistol'); s.medic = !!o.medic; this.soldiers.push(s); return s; }
  enemiesAlive(f) { return this.soldiers.filter(s => s.alive && (!f || f(s))).length; }
  _gunDrop(s) {
    // the rifle in the corpse's hands vanishes; a real one (grabbable, 20-30 rounds) tumbles out
    const gm = s.gm;
    gm.bones[19].scale.setScalar(1e-4); gm.bones[20].scale.setScalar(1e-4);
    gm.muzzle.getWorldPosition(_v); gm.bones[19].getWorldPosition(_v2);
    const pos = _v2.clone().lerp(_v, 0.5);
    const vel = new THREE.Vector3(range(-1.5, 1.5), range(1.5, 3), range(-1.5, 1.5)).add(_v3.copy(s.vel).multiplyScalar(0.6));
    gm.bones[19].getWorldQuaternion(_q);
    this.pickups.spawn({ type: s.gunType, pos, vel, ammo: s.gunType === 'uzi' ? Math.floor(range(20, 33)) : s.gunType === 'pistol' ? Math.floor(range(9, 16)) : 3, quat: _q.clone() });
    if (s.medic || chance(this.syringeChance ?? 0.18)) this.pickups.spawn({ type: 'syringe', pos: pos.clone().setY(pos.y + 0.2), vel: new THREE.Vector3(range(-1, 1), 2.5, range(-1, 1)) });
  }
  killSoldier(s, dir, power = 1, how = 'shot', label = null) {
    if (!s.alive) return null;
    this.kills++;
    if (how === 'head') this.headshots++;
    if (how === 'punch' || how === 'grab' || how === 'slide') this.melee++;
    if (how === 'throw' || how === 'body') this.throwKills++;
    this.audio.play('kill_confirm', {});
    s.gm.chestCenter.getWorldPosition(_v); const P = _v.clone();
    const pts = { shot: 100, head: 150, punch: 250, grab: 200, throw: 300, body: 300, boom: 120, kick: 250, slide: 250 }[how] ?? 100;
    const bpm = { shot: 14, head: 20, punch: 28, grab: 22, throw: 30, body: 30, boom: 12, kick: 26, slide: 24 }[how] ?? 14;
    const lab = label || { head: pick(['HEADSHOT', 'HEADSHOT', 'NO HEAD', 'POP']), slide: pick(['SLIDE TACKLE', 'LEG SWEEP', 'TAKEDOWN']), punch: pick(['KNOCKOUT', 'LIGHTS OUT', 'FACE PLANT']), throw: pick(['RETURN TO SENDER', 'CATCH!', 'GUN TOSS']), body: 'BOWLING' }[how] || null;
    this.addScore(pts, lab, P.clone().setY(P.y + 1.1), how === 'shot' ? 'small' : 'big');
    this.heart.add(bpm, lab || 'KILL');
    this._gunDrop(s);
    const rd = s.die(dir, power, this.scene);
    const r = { rd, thud: 0, s, fell: false };
    this.ragdolls.push(r);
    this.gore.bleed(rd);
    if (how === 'boom' && label) this.gore.gib(s.pos, 1);
    this.events.push({ type: 'kill', s, how });
    if (this.ragdolls.length > 24) { const old = this.ragdolls.find(x => !x.held); if (old) { old.rd.dispose(); this.ragdolls.splice(this.ragdolls.indexOf(old), 1); } }
    return r;
  }

  // ---------------------------------------------------------------- shooting
  fireRay(origin, dir) {
    let best = { t: 220, kind: 'none' };
    for (const s of this.soldiers) {
      if (!s.alive || s.pos.distanceToSquared(origin) > 250 * 250) continue;
      const gm = s.gm;
      gm.headCenter.getWorldPosition(_v); let t = raySphere(origin, dir, _v, 0.17); if (t > 0 && t < best.t) best = { t, kind: 'head', s };
      gm.chestCenter.getWorldPosition(_v); t = raySphere(origin, dir, _v, 0.3); if (t > 0 && t < best.t) best = { t, kind: 'body', s };
      gm.bones[0].getWorldPosition(_v); _v.y -= 0.05; t = raySphere(origin, dir, _v, 0.24); if (t > 0 && t < best.t) best = { t, kind: 'body', s };
      gm.bones[14].getWorldPosition(_v); t = raySphere(origin, dir, _v, 0.14); if (t > 0 && t < best.t) best = { t, kind: 'leg', s };
      gm.bones[17].getWorldPosition(_v); t = raySphere(origin, dir, _v, 0.14); if (t > 0 && t < best.t) best = { t, kind: 'leg', s };
    }
    for (const tg of this.targets) { if (!tg.active()) continue; const t = tg.ray(origin, dir); if (t > 0 && t < best.t) best = { t, kind: 'target', target: tg }; }
    const hit = this.col.raycast(origin, dir, best.t, (b) => b.data.noBullet);
    if (hit) { const d = hit.box.data; best = { t: hit.t, kind: d.kind === 'drum' ? 'drum' : (d.kind === 'car' || d.kind === 'wreck') ? 'car' : 'world', box: hit.box, normal: hit.normal, mat: d.mat }; }
    if (best.kind === 'none' && dir.y < 0) {
      let t = (0 - origin.y) / dir.y;
      const px = origin.x + dir.x * t, pz = origin.z + dir.z * t, gy = this.world.fastGround(px, pz);
      if (gy !== 0) t = (gy - origin.y) / dir.y;
      if (t > 0 && t < best.t) best = { t, kind: 'ground', normal: UP };
    }
    best.point = origin.clone().addScaledVector(dir, best.t);
    return best;
  }
  playerShot(origin, dir, dmg = 1) {
    const hit = this.fireRay(origin, dir), P = hit.point;
    this.fx.tracer(origin, P, { speed: 520, width: 0.04, len: 5 });
    const red = this.heart.bpm >= BAND.RED ? 1.35 : 1;
    switch (hit.kind) {
      case 'head': case 'body': case 'leg': {
        const s = hit.s;
        this.fx.impact(P, _v.copy(dir).negate(), 'body');
        this.gore.spray(P, dir, hit.kind === 'head' ? 1.3 : hit.kind === 'leg' ? 0.5 : 0.8);
        this.audio.play('impact_flesh', { x: P.x, y: P.y, z: P.z, volume: 0.8 });
        this.hitMarker(hit.kind === 'head');
        if (s.hit(dir, hit.kind, dmg * red)) { this.killSoldier(s, dir, hit.kind === 'head' ? 1.3 : 1, hit.kind === 'head' ? 'head' : 'shot'); if (hit.kind === 'head') this.gore.popHead(s, dir); }
        break;
      }
      case 'drum': this.fx.impact(P, hit.normal, 'metal'); this.addHole(P, hit.normal); this.hitDrum(hit.box.data.ref, P, hit.normal); this.hitMarker(false); break;
      case 'car': { this.fx.impact(P, hit.normal, 'metal'); this.audio.play('impact_metal', { x: P.x, y: P.y, z: P.z, volume: 0.6 }); const c = hit.box.data.ref; if (c) this.hitCar(c, P, hit.normal, 0.5); break; }
      case 'world': if (hit.box.data.pane && this.onPane) { this.onPane(hit.box.data.pane, dir); break; } this.fx.impact(P, hit.normal, hit.mat === 'concrete' ? 'ground' : 'metal'); this.addHole(P, hit.normal); this.audio.play('impact_metal', { x: P.x, y: P.y, z: P.z, volume: 0.5, pitch: hit.mat === 'concrete' ? 0.7 : 1 }); break;
      case 'target': hit.target.hit(P, dir); break;
      case 'ground': this.fx.impact(P, UP, 'ground'); break;
    }
    return hit;
  }
  launchGrenade(origin, dir) { const g = { pos: origin.clone(), vel: dir.clone().multiplyScalar(55), life: 4 }; g.vel.y += 1.2; this.grenades.push(g); }
  hitMarker(big) { this.hud.hitMarker(big); this.audio.play('hit_marker', { volume: big ? 1 : 0.6 }); }
  addScore(n, label, pos, style) {
    this.combo = this.comboT > 0 ? this.combo + 1 : 1; this.comboT = 3.5;
    const mult = Math.min(5, this.combo); this.score += n * mult;
    if (label && pos) this.hud.callout(label, pos, style || 'big', mult > 1 ? `+${n * mult}  x${mult}` : `+${n}`);
  }
  callout(text, pos, style = 'big', sub = null) { this.hud.callout(text, pos, style, sub); }

  // ---------------------------------------------------------------- hands-on: punches, grabs, throws
  // a fist moving at speed (m/s) through point P: hits a head or a chest
  punch(P, vel, hand) {
    const sp = vel.length();
    if (sp < 2.0) return false;
    for (const s of this.soldiers) {
      if (!s.alive || s.pos.distanceToSquared(P) > 4) continue;
      const head = s.gm.headCenter.getWorldPosition(_v).clone(), chest = s.gm.chestCenter.getWorldPosition(_v2).clone();
      const hd = head.distanceTo(P), cd = chest.distanceTo(P);
      if (hd > 0.27 && cd > 0.38) continue;
      const dir = vel.clone().normalize();
      this.fx.impact(P, dir.clone().negate(), 'body');
      this.gore.spray(hd < 0.27 ? head : chest, dir, 0.6);
      this.audio.play('punch', { x: P.x, y: P.y, z: P.z, volume: Math.min(1, 0.5 + sp / 8) });
      // combos: punches landed within a second of each other hit harder and say so
      this.punchChain = this.punchChainT > 0 ? this.punchChain + 1 : 1; this.punchChainT = 1.1;
      const chainK = 1 + Math.min(4, this.punchChain - 1) * 0.35;
      if (this.punchChain >= 2) this.callout(this.punchChain === 2 ? 'ONE-TWO' : `COMBO x${this.punchChain}`, head.clone().setY(head.y + 0.5), 'small');
      this.hud.hitMarker(true);
      this.heart.add(6, null);
      this.hurtShake = 0.25;
      const red = this.heart.bpm >= BAND.RED ? 1.4 : 1, over = this.heart.overdrive ? 3 : 1;
      const dmg = (hd < 0.27 ? 2.2 : 1.4) * clamp(sp / 4, 0.7, 1.8) * red * over * chainK;
      s.hp -= dmg;
      if (s.hp <= 0) { const r = this.killSoldier(s, dir.clone().add(_v.set(0, 0.35, 0)).normalize(), clamp(sp / 3, 1.2, 3.5) * (this.heart.overdrive ? 1.8 : 1) * Math.min(1.6, chainK), 'punch'); if (r && (this.heart.overdrive || this.punchChain >= 3)) { r.thrown = true; if (hd < 0.27) this.gore.popHead(s, dir); } }
      else { s.gm.hit(dir); s.stunT = 0.9; if (s.state === 'peek') s.state = 'cover'; }
      hand?.haptic?.(1, 60);
      this.hitStop(0.07 + Math.min(0.08, this.punchChain * 0.02));
      return true;
    }
    return false;
  }
  // freeze-frame on a big hit (real time keeps running: the world stops for a few frames)
  hitStop(t) { this.hitStopT = Math.max(this.hitStopT || 0, t); }
  // a heavy hit that isn't on a goon: a punch into a fuel drum sends it flying as a bomb, bodies and guns
  // on the floor go skidding, cars rock. (fist = where the punch lands, fwd = its direction)
  punchProps(fist, fwd, reach = 1.6, soldiers = false) {
    const hip = _v3.copy(fist).setY(Math.max(fist.y - 0.5, this.world.fastGround(fist.x, fist.z) + 0.4));
    let n = 0;
    if (soldiers) for (const s of this.soldiers) {
      if (!s.alive) continue;
      const chest = s.gm.chestCenter.getWorldPosition(new THREE.Vector3());
      const off = _v.subVectors(chest, hip).setY(0); const d = off.length();
      if (d > reach || d < 1e-3 || off.divideScalar(d).dot(fwd) < 0.55 || Math.abs(chest.y - hip.y) > 1.3) continue;
      const dir = fwd.clone().add(_v2.set(0, 0.35, 0)).normalize();
      this.gore.spray(chest, fwd, 0.9);
      this.fx.impact(chest, fwd.clone().negate(), 'body');
      const r = this.killSoldier(s, dir, this.heart.overdrive ? 7 : 5, 'punch');
      if (r) r.thrown = true;
      n++;
    }
    for (const d of this.drums) {
      if (d.state === 'gone') continue;
      const off = _v.subVectors(d.pos, hip).setY(0), dd = off.length();
      if (dd > reach || off.divideScalar(dd).dot(fwd) < 0.45) continue;
      d.state = 'gone'; this._drumsDirty = true; if (d.box) this.col.remove(d.box);
      const mesh = new THREE.Mesh(this.drumGeo, this.drumMat); mesh.castShadow = true; this.scene.add(mesh);
      const rb = new RigidBox(0.29, 0.44, 0.29, 1);
      rb.pos.copy(d.pos).setY(d.pos.y + 0.5); rb.vel.copy(fwd).multiplyScalar(17).add(_v2.set(0, 3.5, 0)); rb.ang.set(range(-6, 6), range(-3, 3), range(-6, 6)); rb.restitution = 0.3;
      this.flyers.push({ mesh, rb, life: 3, age: 0, boom: true, kicked: true });
      this.audio.play('barrel_hit', { x: d.pos.x, y: d.pos.y, z: d.pos.z, volume: 1, pitch: 0.7 });
      this.callout('SPECIAL DELIVERY', d.pos.clone().setY(d.pos.y + 1.8), 'small');
      n++; break;
    }
    for (const r of this.ragdolls) {
      const rd = r.rd; if (rd.disposed || r.held) continue;
      const off = _v.subVectors(rd.position, hip).setY(0), dd = off.length();
      if (dd > reach || off.divideScalar(dd).dot(fwd) < 0.4) continue;
      rd.asleep = false; rd.still = 0; for (let i = 0; i < rd.np; i++) { const j = i * 3; rd.v[j] += fwd.x * 9; rd.v[j + 1] += 3.5; rd.v[j + 2] += fwd.z * 9; }
      r.thrown = true; n++;
    }
    for (const p of this.pickups.list) {
      if (p.state === 'pull') continue;
      const off = _v.subVectors(p.rb.pos, hip).setY(0), dd = off.length();
      if (dd > reach || off.divideScalar(dd).dot(fwd) < 0.4) continue;
      p.state = 'air'; p.rest = 0; p.thrown = true; p.hitSet = new Set(); p.rb.vel.copy(fwd).multiplyScalar(12).add(_v2.set(0, 2.5, 0));
    }
    for (const c of this.world.cars) {
      if (c.state === 'gone') continue;
      const cp = c.v.root.position; if (_v.subVectors(cp, hip).setY(0).length() < reach + 0.6) { this.hitCar(c, hip.clone().addScaledVector(fwd, 0.8), fwd.clone().negate(), 0.6); n++; break; }
    }
    if (n) { this.audio.play('punch', { x: hip.x, y: hip.y, z: hip.z, volume: 1, pitch: 0.8 }); this.audio.play('stomp', { x: hip.x, y: hip.y, z: hip.z, volume: 0.7 }); this.hitStop(0.09); this.hud.hitMarker(true); this.heart.add(5, null); this.hurtShake = 0.5; this.haptic(1, 90); }
    return n;
  }
  // a hand closing at P: grab a live goon by the collar (he's done), or a body, to throw
  grabBody(P) {
    let best = null, bd = 0.45 * 0.45;
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const c = s.gm.bones[3]?.getWorldPosition(_v) || s.gm.chestCenter.getWorldPosition(_v);
      const d = c.distanceToSquared(P); if (d < bd) { bd = d; best = { s }; }
    }
    if (best) {
      const s = best.s;
      const r = this.killSoldier(s, _v.set(0, 0.2, 0), 0.2, 'grab', pick(['MANHANDLED', 'GOT YOU', 'COLLARED']));
      return r;
    }
    for (const r of this.ragdolls) {
      if (r.held || r.rd.disposed) continue;
      const x = r.rd.x; for (const i of [2, 3, 4]) { _v.set(x[i * 3], x[i * 3 + 1], x[i * 3 + 2]); const d = _v.distanceToSquared(P); if (d < bd) { bd = d; best = r; } }
    }
    return best && best.rd ? best : null;
  }
  // a thrown gun sweeping prev->cur: whoever's in the way eats it
  thrownHit(p, prev, cur) {
    for (const s of this.soldiers) {
      if (!s.alive || p.hitSet.has(s)) continue;
      const head = s.gm.headCenter.getWorldPosition(_v3).clone();
      const hitHead = segSphere(prev, cur, head, 0.25), hitBody = !hitHead && segSphere(prev, cur, s.gm.chestCenter.getWorldPosition(_v3).clone(), 0.4);
      if (!hitHead && !hitBody) continue;
      p.hitSet.add(s);
      const dir = p.rb.vel.clone().normalize();
      this.audio.play('punch', { x: cur.x, y: cur.y, z: cur.z, volume: 1, pitch: 0.8 });
      this.audio.play('gun_clatter', { x: cur.x, y: cur.y, z: cur.z, volume: 1 });
      this.fx.impact(cur, dir.clone().negate(), 'metal');
      this.hud.hitMarker(true);
      s.hp -= hitHead ? 3 : 1.6;
      if (s.hp <= 0 || hitHead) this.killSoldier(s, dir.add(_v.set(0, 0.3, 0)).normalize(), 1.6, 'throw');
      else { s.gm.hit(dir); s.stunT = 1.4; this.heart.add(8, 'BONK'); this.callout('BONK', head.setY(head.y + 0.6), 'small'); }
      p.rb.vel.multiplyScalar(-0.25); p.rb.vel.y = 2;
      return;
    }
  }

  // ---------------------------------------------------------------- explosions
  boom(P, size = 1, { radius = 7, dmg = 60, src = null, car = null, noRing = false, shake = null, player = true } = {}) {
    this.fx.explosion(P, size, { noRing });
    this.recentExplosions.push(this.time); this.lastExplosionT = this.time;
    const dp = this.headPos.distanceTo(P);
    this.lastExplosionShake = shake ?? clamp(1.4 * size * (1 - dp / 60), 0.15, 1.6);
    this.haptic(Math.min(1, size * 0.8), 160);
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const d = s.pos.distanceTo(P);
      if (d < radius) { _v.subVectors(s.pos, P).setY(0).normalize().add(_v2.set(0, 0.9, 0)).normalize(); this.killSoldier(s, _v.clone(), 2.2 + (1 - d / radius) * 2.5, 'boom', d < radius * 0.6 ? pick(['KABOOM!', 'AIRBORNE!', 'YEET!']) : null); }
      else if (d < radius * 1.6) s.gm.hit(_v.subVectors(s.pos, P).normalize());
    }
    for (const d of this.drums) {
      if (d === src || d.state === 'gone') continue;
      const dd = d.pos.distanceTo(P);
      if (dd < radius * 0.85) this.igniteDrum(d, range(0.12, 0.32));
      else if (dd < radius * 1.3 && d.state === 'ok') { d.state = 'leak'; d.leakN = _v.subVectors(d.pos, P).normalize().clone(); d.leakP = d.pos.clone().setY(d.pos.y + 0.5); d.leakT = 2.5; }
    }
    for (const c of this.world.cars) {
      if (c === car || c.state === 'gone') continue;
      const dd = c.v.root.position.distanceTo(P);
      if (dd < radius * 0.7) { if (c.state !== 'burning') { c.state = 'burning'; c.fuse = range(0.35, 0.9); c.kick = _v.subVectors(c.v.root.position, P).setY(0).normalize().multiplyScalar(4).clone(); } }
      else if (dd < radius * 1.2) this.hitCar(c, P, UP, 3 * size);
    }
    for (const r of this.ragdolls) {
      const rd = r.rd; if (rd.disposed || r.held) continue;
      const d = rd.position.distanceTo(P);
      if (d < radius * 1.5) { rd.asleep = false; rd.still = 0; const k = (1 - d / (radius * 1.5)) * 9; const x = rd.x, v = rd.v; for (let i = 0; i < rd.np; i++) { const j = i * 3; _v.set(x[j] - P.x, x[j + 1] - P.y + 1.2, x[j + 2] - P.z).normalize(); v[j] += _v.x * k; v[j + 1] += _v.y * k + 2; v[j + 2] += _v.z * k; } }
    }
    for (const p of this.pickups.list) { const d = p.rb.pos.distanceTo(P); if (d < radius && p.state !== 'pull') { p.state = 'air'; p.rest = 0; p.rb.vel.addScaledVector(_v.subVectors(p.rb.pos, P).normalize().add(UP), 7 * (1 - d / radius)); } }
    if (player && dp < radius * 0.75) this.hurt(Math.min(40, dmg * (1 - dp / (radius * 0.75))), P);
    if (dp < 10) this.audio.play('ear_ring', { volume: 0.4 });
    if (dp < 25) this.heart.add(clamp(14 - dp * 0.5, 2, 12), dp < 12 ? 'CLOSE CALL' : null);
    const multi = this.recentExplosions.filter(t => this.time - t < 1.4).length >= 3;
    if (multi && this.slowCool <= 0) { this.slowmo(1.4, 0.3); this.callout('MULTI-KILL', P.clone().setY(P.y + 4), 'big'); }
    else if (dp < 14 && chance(0.4)) this.slowmo(0.9, 0.35);
    this.events.push({ type: 'boom', P: P.clone(), size });
  }
  hurt(amount, from) {
    if (this.god || this.heart.dead) return;
    if (this.trailer) amount *= 0.25;
    if (this.heart.overdrive) amount *= 0.35;
    this.heart.hurt(amount);
    this.hurtFlash = Math.min(1, (this.hurtFlash || 0) + amount / 25);
    this.audio.play('player_hurt', { volume: Math.min(1, amount / 20) });
    this.haptic(0.8, 80);
  }
  slowmo(dur, scale, force = false) {
    if (!force && this.slowCool > 0) return;
    if (this.slowT <= 0 && dur > 0.5) this.audio.play('slowmo_in', {});
    this.slowT = Math.max(this.slowT, dur); this.slowScale = scale; this.slowCool = dur + (dur > 0.5 ? 4 : 0.6);
  }
  haptic(intensity, ms) { this.onHaptic?.(intensity, ms); }

  // ---------------------------------------------------------------- enemy fire (near misses push the heart)
  enemyShot(s, dist) {
    if (s.stunT > 0) return;
    const mz = s.gm.muzzle.getWorldPosition(new THREE.Vector3());
    _v.subVectors(this.headPos, mz).normalize();
    this.fx.muzzle(mz, _v, 'enemy', false);
    if (this.fx.lights.some(l => l.userData.life <= 0)) this.fx.light(mz, 6, 0.05, 0xffb060, true, 7);
    this.audio.play('enemy_gun', { x: mz.x, y: mz.y, z: mz.z, volume: 0.85 });
    const moving = this.playerSpeed || 0;
    let hitChance = clamp(0.15 - dist * 0.0028, 0.03, 0.15) * (moving > 2 ? 0.55 : 1) * (this.trailer ? 0.55 : 1) * (s.role === 'rusher' ? 0.7 : 1) * (this.heart.overdrive ? 0.3 : 1);
    const target = this.headPos.clone();
    if (rand() < hitChance) {
      target.y -= 0.45;
      this.fx.tracer(mz, target, { speed: 330, color: [1.8, 0.5, 0.25], width: 0.05, len: 4 });
      this.fx.later(dist / 330, () => this.hurt(7, mz));
    } else {
      target.add(_v2.set(range(-1.3, 1.3), range(-0.9, 1.2), range(-1.3, 1.3)));
      _v3.subVectors(target, mz).normalize();
      const far = this.col.raycast(mz, _v3, dist + 40, b => b.data.noBullet);
      let tEnd = far ? far.t : dist + 40, gnd = false;
      if (_v3.y < 0) { const tg = (this.world.fastGround(target.x, target.z) - mz.y) / _v3.y; if (tg > 0 && tg < tEnd) { tEnd = tg; gnd = true; } }
      const end = mz.clone().addScaledVector(_v3, tEnd);
      this.fx.tracer(mz, end, { speed: 330, color: [1.8, 0.5, 0.25], width: 0.05, len: 4 });
      const n = far && !gnd ? far.normal.clone() : UP, kind = far && !gnd ? 'metal' : 'ground';
      this.fx.later(tEnd / 330, () => { this.fx.impact(end, n, kind); if (kind === 'metal') this.addHole(end, n); });
      const closest = _v2.subVectors(this.headPos, mz).dot(_v3);
      const cp = mz.clone().addScaledVector(_v3, closest);
      const miss = cp.distanceTo(this.headPos);
      if (closest < tEnd && miss < 1.8) this.fx.later(closest / 330, () => { if (rand() < 0.6) this.audio.play('whiz', { x: cp.x, y: cp.y, z: cp.z }); if (miss < 0.9) this.heart.add(3, 'NEAR MISS'); });
      if (far && far.box.data.kind === 'drum' && chance(0.25)) { const d = far.box.data.ref; this.fx.later(tEnd / 330, () => this.hitDrum(d, end, n)); }
      if (far && far.box.data.kind === 'car' && far.box.data.ref) { const c = far.box.data.ref; this.fx.later(tEnd / 330, () => this.hitCar(c, end, n, 0.25)); }
    }
  }
  enemyGrenade(s) {
    s.gm.bones[8].getWorldPosition(_v); const P = _v.clone();
    const T = this.headPos.clone(); T.y = this.world.fastGround(T.x, T.z);
    T.x += range(-1.8, 1.8) + this.playerVel.x * 0.8; T.z += range(-1.8, 1.8) + this.playerVel.z * 0.8;
    const flight = clamp(P.distanceTo(T) / 13, 0.9, 1.7);
    const vel = new THREE.Vector3((T.x - P.x) / flight, (T.y - P.y + 0.5 * 9.8 * flight * flight) / flight, (T.z - P.z) / flight);
    this.nades.push({ pos: P, vel, fuse: 2.7, bounces: 0 });
    this.audio.play('grenade_pin', { x: P.x, y: P.y, z: P.z });
    if (chance(0.7)) this.fx.later(0.3, () => this.callout('GRENADE!', T.clone().setY(T.y + 1.6), 'small'));
  }
  _updateNades(dt) {
    let nearest = null, nd = 1e9;
    for (const n of this.nades) {
      n.fuse -= dt; n.vel.y -= 9.8 * dt; n.pos.addScaledVector(n.vel, dt);
      const gy = this.world.fastGround(n.pos.x, n.pos.z), c = this.col.collidePoint(n.pos, 0.06, _hitOut);
      if (n.pos.y < gy + 0.06) { n.pos.y = gy + 0.06; if (n.vel.y < -1.5) { n.vel.y *= -0.35; n.vel.x *= 0.6; n.vel.z *= 0.6; if (n.bounces++ < 3) this.audio.play('grenade_bounce', { x: n.pos.x, y: n.pos.y, z: n.pos.z }); } else { n.vel.y = 0; n.vel.x *= Math.exp(-dt * 4); n.vel.z *= Math.exp(-dt * 4); } }
      else if (c.hit) { const vn = n.vel.x * c.nx + n.vel.y * c.ny + n.vel.z * c.nz; if (vn < 0) { n.vel.x -= 1.4 * vn * c.nx; n.vel.y -= 1.4 * vn * c.ny; n.vel.z -= 1.4 * vn * c.nz; n.vel.multiplyScalar(0.6); } }
      if (Math.sin(this.time * (14 + (2.7 - n.fuse) * 10)) > 0) this.fx.main.spawn({ x: n.pos.x, y: n.pos.y + 0.08, z: n.pos.z, frame: CELL.GLOW, s0: 0.35, life: 0.04, r: 3.5, g: 0.3, b: 0.1, a: 1 });
      const d = n.pos.distanceTo(this.headPos); if (d < nd) { nd = d; nearest = n; }
      if (n.fuse <= 0) { n.dead = true; this.boom(n.pos.clone().setY(n.pos.y + 0.2), 0.8, { radius: 6, dmg: 55 }); }
    }
    this.nades = this.nades.filter(n => !n.dead);
    this.dangerNade = nearest && nd < 12 ? nearest : null;
    for (const g of this.grenades) {
      g.life -= dt; g.vel.y -= 9.8 * dt;
      // the launcher's rounds steer onto a gunship inside ~14 degrees (in VR a moving helicopter at 30 m is a hard shot)
      for (const tg of this.targets) if (tg.active() && tg.aim) { const sp = g.vel.length(); _v.subVectors(tg.aim(), g.pos); const d = _v.length(); _v.divideScalar(d || 1); if (d < 90 && _v.dot(_v2.copy(g.vel).divideScalar(sp)) > 0.95) g.vel.lerp(_v.multiplyScalar(sp), 1 - Math.exp(-dt * 5)); }
      const prev = _v2.copy(g.pos); g.pos.addScaledVector(g.vel, dt);
      _v.subVectors(g.pos, prev); const L = _v.length(); _v.divideScalar(L || 1);
      let boom = g.life <= 0;
      const hit = L > 0 ? this.col.raycast(prev, _v, L, b => b.data.noBullet) : null;
      if (hit) { g.pos.copy(prev).addScaledVector(_v, Math.max(0, hit.t - 0.15)); boom = true; }
      if (g.pos.y <= this.world.fastGround(g.pos.x, g.pos.z) + 0.1) { g.pos.y = this.world.fastGround(g.pos.x, g.pos.z) + 0.25; boom = true; }
      for (const s of this.soldiers) if (s.alive && s.pos.distanceToSquared(g.pos) < 0.8 && Math.abs(g.pos.y - s.pos.y - 1) < 1.1) boom = true;
      for (const tg of this.targets) if (tg.active() && tg.near?.(g.pos)) { boom = true; tg.blast?.(g.pos); }
      this.fx.trailEmit(g, g.pos, 0.4, (q) => this.fx.main.spawn({ x: q.x, y: q.y, z: q.z, vy: 0.3, drag: 2, frame: CELL.WISP, s0: 0.12, s1: 0.6, life: 0.7, rot: rand() * 6, r: 0.8, g: 0.8, b: 0.8, a: 0.35, fadeOut: 0.3 }), 0);
      this.fx.main.spawn({ x: g.pos.x, y: g.pos.y, z: g.pos.z, frame: CELL.GLOW, s0: 0.35, life: 0.04, r: 3.6, g: 1.4, b: 0.5, a: 1 });
      if (boom) { g.dead = true; this.boom(g.pos.clone(), 0.95, { radius: 7, dmg: 45 }); }
    }
    this.grenades = this.grenades.filter(g => !g.dead);
  }

  // ---------------------------------------------------------------- bodies: thuds, bowling, skydiving
  _updateBodies(dt) {
    for (const r of this.ragdolls) {
      const rd = r.rd; if (rd.disposed) continue;
      rd.update(dt, 0);
      if (rd.impact > 3 && !r.held) { r.thud -= dt; if (r.thud <= 0) { r.thud = 0.25; this.audio.play('body_fall', { x: rd.position.x, y: rd.position.y, z: rd.position.z, volume: Math.min(1, rd.impact / 8) }); } }
      // a body flying fast knocks goons over
      if (!r.held && r.thrown) {
        const x = rd.x; _v.set(x[6], x[7], x[8]); const vx = rd.v[6], vy = rd.v[7], vz = rd.v[8], sp = Math.hypot(vx, vy, vz);
        if (sp > 4) for (const s of this.soldiers) {
          if (!s.alive || r.s === s) continue;
          if (s.gm.chestCenter.getWorldPosition(_v2).distanceTo(_v) < 0.75) { this.killSoldier(s, _v3.set(vx, vy + 2, vz).normalize(), 1.6, 'body'); }
        }
        if (sp < 1 && rd.age > 1) r.thrown = false;
      }
      if (!r.fell && rd.position.y < -4) {
        r.fell = true;
        if (r.thrown) { this.skydives++; this.addScore(400, pick(['SKYDIVE!', 'NO PARACHUTE', 'SPLAT']), rd.position.clone().setY(1.5), 'big'); this.heart.add(26, 'SKYDIVE'); }
      }
    }
  }

  // ---------------------------------------------------------------- frame
  update(rdt) {
    if (this.slowT > 0) { this.slowT -= rdt; if (this.slowT <= 0) this.audio.play('slowmo_out', {}); }
    this.slowCool -= rdt;
    let targetTS = this.slowT > 0 ? this.slowScale : 1;
    if (this.heart.overdrive) targetTS = Math.min(targetTS, 0.32);
    if (this.heart.dead) targetTS = 0.25;
    if (this.hitStopT > 0) { this.timeScale = 0.04; targetTS = 0.04; }
    this.timeScale = damp(this.timeScale, targetTS, this.slowT > 0 || this.heart.overdrive ? 14 : 4, rdt);
    this.audio.setTimeScale(this.timeScale);
    this.audio.setTempo?.(clamp(this.heart.shown / 128, 0.75, 1.45));
    const dt = rdt * this.timeScale;
    this.time += dt; this.comboT -= dt; this.nadeCool -= dt;
    this.recentExplosions = this.recentExplosions.filter(t => this.time - t < 2);
    this.hurtFlash = Math.max(0, (this.hurtFlash || 0) - rdt * 1.2);
    if (this._lastHead) { this.playerVel.subVectors(this.headPos, this._lastHead).divideScalar(Math.max(rdt, 1e-4)).setY(0); this.playerSpeed = this.playerVel.length(); }
    (this._lastHead ||= new THREE.Vector3()).copy(this.headPos);
    this.camera.getWorldDirection(this.playerFwd); this.playerFwd.y = 0; this.playerFwd.normalize();
    this.heart.update(rdt);
    for (const s of this.soldiers) { if (s.stunT > 0) { s.stunT -= dt; s.cool = Math.max(s.cool, 0.4); } s.update(dt); }
    this._updateNades(dt);
    this._updateDrums(dt);
    this._updateCars(dt);
    this.pickups.update(dt, this.grabTarget);
    this.setpieces?.update(dt);
    this._updateBodies(dt);
    this.gore.update(dt);
    this.punchChainT -= rdt; this.hitStopT = Math.max(0, (this.hitStopT || 0) - rdt);
    this.world.update(dt, this.dusk);
    applyDusk(this.dusk, { sun: this.E.sun, hemi: this.E.hemi, fog: this.scene.fog, renderer: this.E.renderer });
    this.afterLight?.();
    return dt;
  }

  // ---------------------------------------------------------------- autopilot hooks (capture / demo)
  aimAssistPoints(tryP) { for (const s of this.soldiers) if (s.alive) tryP(s.gm.chestCenter.getWorldPosition(new THREE.Vector3())); for (const tg of this.targets) if (tg.active() && tg.aim) tryP(tg.aim(), true); }
  autoTargets(A, head) {
    const out = [];
    for (const s of this.soldiers) {
      if (!s.alive || s.delay > 0) continue;
      const p = s.gm.chestCenter.getWorldPosition(new THREE.Vector3()), d = p.distanceTo(head);
      if (d > 60 || !this.col.visible(head, p, b => b.data.noBullet)) continue;
      out.push({ kind: 'soldier', p, score: 60 - d * 0.7 + (A.target?.ref === s ? 25 : 0) + (s.role === 'rusher' ? 10 : 0), ref: s });
    }
    for (const d of this.drums) {
      if (d.state !== 'ok' && d.state !== 'leak') continue;
      const dd = d.pos.distanceTo(head); if (dd < 8 || dd > 45) continue;
      const near = this.soldiers.filter(s => s.alive && s.delay <= 0 && s.pos.distanceTo(d.pos) < 4.5).length; if (!near) continue;
      const p = d.pos.clone().setY(0.45); if (!this.col.visible(head, p, b => b.data.noBullet || b === d.box)) continue;
      out.push({ kind: 'drum', p, score: 50 + near * 22 - dd * 0.5, ref: d, tol: 0.03 });
    }
    for (const tg of this.targets) if (tg.active() && tg.auto) { const t = tg.auto(head, A); if (t) out.push(t); }
    if (this.cinematicLook) { out.length = 0; out.push({ kind: 'look', p: this.cinematicLook, score: 999, ref: this.cinematicLook, w: this.cinematicW ?? 5 }); }
    return out;
  }
  autoTargetDead(t) {
    if (t.kind === 'soldier') return !t.ref.alive;
    if (t.kind === 'drum') return t.ref.state === 'gone' || t.ref.state === 'burning';
    if (t.kind === 'target') return !t.ref.active();
    return false;
  }
  autoAimPoint(t, out) {
    if (t.kind === 'soldier') return t.ref.gm.chestCenter.getWorldPosition(out);
    if (t.kind === 'target' && t.ref.aim) return out.copy(t.ref.aim());
    return out.copy(t.p);
  }
  autoIdleLook(A, player) { return this.auto ? this.auto.idleLook(A, player) : null; }
}
