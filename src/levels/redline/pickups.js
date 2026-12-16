import * as THREE from 'three';
import { buildPistol, buildUzi, buildLauncher } from '../../weapons.js';
import { RigidBox } from '../../physics.js';
import { CELL } from '../../particles.js';
import { range, rand, clamp } from '../../rng.js';

// =====================================================================================
//  Things on the floor you can grab: guns (no reloads: empty it, throw it, take the next one)
//  and adrenaline shots (jab it into your chest/neck). Physics: one RigidBox each against the
//  deck + the collision world. Guns you throw are weapons too (see game.thrownHit).
// =====================================================================================
export const GUN = {
  pistol: { mag: 15, rpm: 420, auto: false, dmg: 1.6, spread: 0.004, half: [0.016, 0.07, 0.1], label: 'PISTOL' },
  uzi: { mag: 32, rpm: 950, auto: true, dmg: 0.85, spread: 0.011, half: [0.02, 0.09, 0.14], label: 'UZI' },
  launcher: { mag: 4, rpm: 110, auto: false, dmg: 0, spread: 0, half: [0.05, 0.1, 0.3], label: 'LAUNCHER' },
};
const POOL = { pistol: 10, uzi: 10, launcher: 4 };
const BUILD = { pistol: buildPistol, uzi: buildUzi, launcher: buildLauncher };
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _hit = { hit: false, nx: 0, ny: 0, nz: 0 };

function syringeModel() {
  const g = new THREE.Group();
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.12, 12), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0, transparent: true, opacity: 0.55, roughness: 0.05, envMapIntensity: 2 }));
  barrel.rotation.x = Math.PI / 2; g.add(barrel);
  const fluid = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.09, 10), new THREE.MeshStandardMaterial({ color: 0xff1a1a, emissive: 0xff1010, emissiveIntensity: 1.6, roughness: 0.3 }));
  fluid.rotation.x = Math.PI / 2; fluid.position.z = 0.012; g.add(fluid);
  const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.06, 6), new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.4 }));
  plunger.rotation.x = Math.PI / 2; plunger.position.z = 0.085; g.add(plunger);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.006, 12), new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.4 }));
  cap.rotation.x = Math.PI / 2; cap.position.z = 0.115; g.add(cap);
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.05, 4), new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 1, roughness: 0.2 }));
  needle.rotation.x = Math.PI / 2; needle.position.z = -0.085; g.add(needle);
  g.userData.fluid = fluid;
  return g;
}

let _glowTex = null;
function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return (_glowTex = new THREE.CanvasTexture(c));
}
export class Pickups {
  constructor(game) {
    this.g = game; this.scene = game.scene;
    this.list = [];
    this.free = { pistol: [], uzi: [], launcher: [] };
    for (const type of Object.keys(POOL)) for (let i = 0; i < POOL[type]; i++) {
      const m = BUILD[type]({ noHand: true });
      m.setMode?.('vr');
      m.group.traverse(o => { if (o.isMesh) o.castShadow = true; });
      if (m.hud) m.hud.visible = false;
      this.free[type].push(m);
    }
    // grab highlight: a soft additive glow sprite the hand's target gets
    this.glowMat = new THREE.SpriteMaterial({ color: 0xffb070, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: game.E.atlas?.glowTex || glowTexture() });
    this.glow = new THREE.Sprite(this.glowMat); this.glow.scale.setScalar(0.5); this.glow.renderOrder = 6; this.scene.add(this.glow);
    this.syrFree = [];
    for (let i = 0; i < 6; i++) this.syrFree.push(syringeModel());
  }
  warm(group) { for (const t of Object.keys(POOL)) group.add(this.free[t][0].group.clone()); group.add(syringeModel()); }

  // spawn: { type: 'pistol' | 'uzi' | 'launcher' | 'syringe', pos, vel, ammo, quat }
  spawn(o) {
    let model;
    if (o.type === 'syringe') { model = this.syrFree.pop(); if (!model) return null; }
    else {
      model = this.free[o.type].pop();
      if (!model) { // recycle the oldest free-lying gun of that type that nobody is looking at
        const old = this.list.find(p => p.type === o.type && p.state === 'rest');
        if (!old) return null;
        this.remove(old); model = this.free[o.type].pop();
      }
    }
    const root = model.group || model;
    root.position.copy(o.pos); if (o.quat) root.quaternion.copy(o.quat);
    this.scene.add(root);
    const h = o.type === 'syringe' ? [0.02, 0.02, 0.1] : GUN[o.type].half;
    const rb = new RigidBox(h[0], h[1], h[2], o.type === 'syringe' ? 0.1 : 3);
    rb.pos.copy(o.pos); if (o.quat) rb.quat.copy(o.quat);
    if (o.vel) rb.vel.copy(o.vel);
    rb.ang.set(range(-6, 6), range(-6, 6), range(-6, 6)).multiplyScalar(o.spin ?? 1);
    rb.restitution = 0.25; rb.friction = 0.7; rb.angDamp = 0.6;
    const ammo = o.ammo ?? (o.type === 'syringe' ? 1 : GUN[o.type].mag);
    const p = { type: o.type, model, root, rb, ammo, state: 'air', age: 0, thrown: !!o.thrown, thrower: o.thrower || null, rest: 0, hitSet: new Set(), empty: o.type !== 'syringe' && ammo <= 0 };
    this.list.push(p);
    return p;
  }
  remove(p) {
    p.root.removeFromParent();
    if (p.type === 'syringe') this.syrFree.push(p.model); else this.free[p.type].push(p.model);
    p.dead = true;
    this.list = this.list.filter(x => x !== p);
  }
  // taken into a hand: the floor model goes back to the pool, the hand shows its own gun
  take(p) { this.remove(p); }

  // nearest grabbable to a point (hand), within r; or along a pointing ray (force grab), within the cone
  nearest(P, r) {
    let best = null, bd = r * r;
    for (const p of this.list) { if (p.empty || p.state === 'pull') continue; const d = p.rb.pos.distanceToSquared(P); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  pointed(origin, dir, maxD = 9, cos = Math.cos(0.2)) {
    let best = null, bs = -1;
    for (const p of this.list) {
      if (p.empty || p.state === 'pull') continue;
      _v.subVectors(p.rb.pos, origin); const d = _v.length(); if (d > maxD || d < 0.2) continue;
      const c = _v.dot(dir) / d; if (c < cos) continue;
      const s = c * 2 - d * 0.04;
      if (s > bs && this.g.col.visible(origin, p.rb.pos, b => b.data.noBullet || b.data.small)) { bs = s; best = p; }
    }
    return best;
  }
  // force grab: the gun leaps out of the dirt into the reaching hand (Alyx-style flick, but automatic)
  pull(p, hand) { p.state = 'pull'; p.pullHand = hand; p.pullT = 0; p.pull0 = p.rb.pos.clone(); this.g.audio.play('whoosh', { volume: 0.5, pitch: 1.3 }); }

  update(dt, target) {
    const g = this.g;
    for (const p of [...this.list]) {
      p.age += dt;
      if (p.state === 'pull') {
        p.pullT += dt / 0.22;
        const H = p.pullHand.worldPos;
        const t = Math.min(1, p.pullT), arc = Math.sin(t * Math.PI) * 0.35;
        p.rb.pos.lerpVectors(p.pull0, H, t * t * (3 - 2 * t)); p.rb.pos.y += arc;
        p.root.position.copy(p.rb.pos);
        p.root.rotateY(dt * 14);
        if (t >= 1) { p.pullHand.receive(p); }
        continue;
      }
      if (p.state === 'rest') {
        // floor guns breathe a little so you notice them
        if (p.type === 'syringe' && p.model.userData.fluid) p.model.userData.fluid.material.emissiveIntensity = 1.2 + Math.sin(g.time * 6) * 0.6;
        if (p.empty && p.age > 12) { this.remove(p); continue; }
        continue;
      }
      const rb = p.rb;
      rb.floorY = g.world.fastGround(rb.pos.x, rb.pos.z);
      const prev = _v2.copy(rb.pos);
      rb.step(dt, 0);
      // walls / cars / parapets
      g.col.collidePoint(rb.pos, 0.08, _hit);
      if (_hit.hit) {
        const vn = rb.vel.x * _hit.nx + rb.vel.y * _hit.ny + rb.vel.z * _hit.nz;
        if (vn < 0) { rb.vel.x -= 1.4 * vn * _hit.nx; rb.vel.y -= 1.4 * vn * _hit.ny; rb.vel.z -= 1.4 * vn * _hit.nz; rb.vel.multiplyScalar(0.55); if (vn < -2) g.audio.play('gun_clatter', { x: rb.pos.x, y: rb.pos.y, z: rb.pos.z, volume: Math.min(1, -vn / 8) }); }
      }
      if (rb.onGround && rb.contactSpeed > 1.2 && p.type !== 'syringe') g.audio.play('gun_clatter', { x: rb.pos.x, y: rb.pos.y, z: rb.pos.z, volume: Math.min(1, rb.contactSpeed / 6) });
      // a thrown gun is a missile: it hits whoever it passes through
      if (p.thrown && rb.vel.lengthSq() > 16) g.thrownHit(p, prev, rb.pos);
      p.root.position.copy(rb.pos); p.root.quaternion.copy(rb.quat);
      if (rb.onGround && rb.vel.lengthSq() < 0.05 && rb.ang.lengthSq() < 0.2) { p.rest += dt; if (p.rest > 0.4) { p.state = 'rest'; p.thrown = false; } } else p.rest = 0;
      if (rb.pos.y < -27 || p.age > 40) this.remove(p);
    }
    // highlight what the hand would grab
    if (target) {
      this.glow.position.copy(target.rb.pos);
      this.glowMat.opacity = 0.55 + Math.sin(g.time * 10) * 0.2;
      this.glow.scale.setScalar(target.type === 'syringe' ? 0.35 : 0.7);
      this.glowMat.color.setHex(target.type === 'syringe' ? 0xff3030 : 0xffb070);
    } else this.glowMat.opacity = 0;
    // a faint spark marks every live pickup on the floor (readable from across the deck)
    this._sp = (this._sp || 0) - dt;
    if (this._sp <= 0) {
      this._sp = 0.5;
      for (const p of this.list) if (p.state === 'rest' && !p.empty && p.rb.pos.distanceTo(g.headPos) < 25) {
        const red = p.type === 'syringe';
        g.fx.main.spawn({ x: p.rb.pos.x, y: p.rb.pos.y + 0.06, z: p.rb.pos.z, frame: CELL.GLOW, s0: red ? 0.5 : 0.6, s1: 0.2, life: 0.45, r: red ? 3 : 2.2, g: red ? 0.25 : 1.1, b: red ? 0.2 : 0.4, a: 0.7, fadeOut: 0.8 });
      }
    }
  }
}
