import * as THREE from 'three';
import { buildRifle, buildLauncher, buildGlove, Gun, VR_HOLD } from '../../weapons.js';
import { rand, range, clamp, damp } from '../../rng.js';
import { rotateRigAboutHead } from '../../locomotion.js';
import { settings, setSetting } from '../../settings.js';
import { GUN } from './pickups.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

// =====================================================================================
//  REDLINE player: two hands, no inventory. Each hand is a glove that grabs whatever is
//  in reach: a gun off the floor (or flicked to you from across the deck), a goon by the
//  collar, a body, an adrenaline shot. Guns never reload: empty -> throw it at someone ->
//  grab the next. An empty hand that moves fast is a punch.
//
//  VR:      grip = grab / hold (let go = drop, or throw if you swing), trigger = fire,
//           A / X = dash, left stick = move, right stick = snap turn, right stick click = comfort.
//  Desktop: LMB / RMB = right / left trigger, E = grab (pull the gun you look at), Q = throw,
//           F = punch, Space = dash, Shift = sprint, WASD = move.
// =====================================================================================
class Hand {
  constructor(player, side) {
    this.p = player; this.side = side; this.g = player.g;
    const L = side === 'left';
    this.holder = new THREE.Group(); this.holder.name = side + 'Hand';
    this.glove = buildGlove(); this.glove.group.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.rifle = new Gun(buildRifle({ supportHand: false }), { rpm: GUN.rifle.rpm, mag: GUN.rifle.mag, reload: 999, auto: true });
    this.launcher = new Gun(buildLauncher(), { rpm: GUN.launcher.rpm, mag: GUN.launcher.mag, reload: 999, auto: false });
    for (const gn of [this.rifle, this.launcher]) gn.model.setMode?.('vr');
    // the rifle (and the glove) are modelled right-handed, the launcher left-handed: mirror the other side
    this.gloveRoot = new THREE.Group(); this.gloveRoot.add(this.glove.group);
    if (L) this.gloveRoot.scale.x = -1;
    if (L) this.rifle.holder.scale.x = -1; else this.launcher.holder.scale.x = -1;
    // a mirrored gun mirrors its ammo counter too: flip that texture back so the digits read
    const unmirror = (gn) => gn.model.group?.traverse?.(o => { const m = o.material; if (m && m.name === 'weaponHud' && m.map) { m.map.wrapS = THREE.RepeatWrapping; m.map.repeat.x = -1; m.map.offset.x = 1; m.map.needsUpdate = true; } });
    unmirror(L ? this.rifle : this.launcher);
    this.holder.add(this.gloveRoot, this.rifle.holder, this.launcher.holder);
    this.palm = new THREE.Object3D(); this.palm.position.set(L ? -0.02 : 0.02, 0.0, 0.01); this.holder.add(this.palm);
    this.knuckles = new THREE.Object3D(); this.knuckles.position.set(0, 0.0, -0.05); this.holder.add(this.knuckles);
    this.held = null;              // { kind: 'gun', type, gun } | { kind: 'body', r } | { kind: 'syringe', model }
    this.worldPos = new THREE.Vector3(); this.prevPos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.velHist = [];
    this.grip = 0; this.trigger = 0; this.gripWas = false; this.trigWas = false;
    this.punchCool = 0; this.curl = 0; this.emptyWarned = false;
    this.bodyPin = new THREE.Vector3();
    this._show();
  }
  get gun() { return this.held?.kind === 'gun' ? this.held.gun : null; }
  _show() {
    const k = this.held?.kind, t = this.held?.type;
    this.gloveRoot.visible = k !== 'gun';
    this.rifle.holder.visible = k === 'gun' && t === 'rifle';
    this.launcher.holder.visible = k === 'gun' && t === 'launcher';
  }
  haptic(i, ms) { this.p.pulse(i, ms, this.side); }

  // ---------------------------------------------------------------- grabbing
  receive(p) { // a pickup arrives in this hand (touched or flicked across the deck)
    const g = this.g;
    g.pickups.take(p);
    if (p.type === 'syringe') {
      this.held = { kind: 'syringe', model: p.model, p };
      this.syr = p.model; this.syr.position.set(0, 0.02, -0.03); this.syr.rotation.set(0, 0, 0);
      this.holder.add(this.syr);
      if (this.p.mode === 'desktop' || this.p.auto) this.p.jab(this); // desktop: straight into the chest
    } else {
      const gun = p.type === 'rifle' ? this.rifle : this.launcher;
      gun.ammo = p.ammo; gun.reloading = 0; gun.cool = 0.1; gun.shotsFired = 0;
      this.held = { kind: 'gun', type: p.type, gun };
      this.emptyWarned = false;
    }
    g.audio.play('grab', { volume: 0.8 });
    this.haptic(0.6, 40);
    this._show();
  }
  tryGrab() {
    const g = this.g, P = this.worldPos;
    // 0) the zipline trolley (finale)
    const sp = g.setpieces;
    if (sp?.zip.state === 'ready' && sp.zipGrabPoint().distanceTo(P) < 0.35) { sp.zipRide(this); this.held = { kind: 'zip' }; this._show(); return true; }
    // 1) something in reach of the palm
    const near = g.pickups.nearest(P, this.p.mode === 'vr' ? 0.2 : 2.2);
    if (near) { this.receive(near); return true; }
    // 2) a goon or a body by the collar
    const r = g.grabBody(this.p.mode === 'vr' ? P : this.p.reachPoint());
    if (r) { this.holdBody(r); return true; }
    // 3) the thing you're pointing at flies into your hand
    const t = this.p.pointTarget(this);
    if (t) { g.pickups.pull(t, this); return true; }
    return false;
  }
  holdBody(r) {
    this.held = { kind: 'body', r };
    r.held = this; r.thrown = false;
    this.bodyPin.copy(this.worldPos);
    r.rd.pin(3, this.bodyPin);
    this.g.audio.play('grab', { volume: 1, pitch: 0.8 }); this.g.audio.play('body_fall', { volume: 0.5 });
    this.haptic(0.9, 80);
    this._show();
  }
  release(throwVel = null) {
    const g = this.g, h = this.held; if (!h) return;
    if (h.kind === 'gun') {
      const gun = h.gun;
      gun.holder.getWorldPosition(_v); gun.holder.getWorldQuaternion(_q);
      if (this.side === 'left' ? h.type === 'rifle' : h.type === 'launcher') { /* mirrored model: the floor gun is not, fine at throw speed */ }
      const vel = throwVel ? throwVel.clone() : this.vel.clone().multiplyScalar(0.8);
      const fast = vel.length() > 3;
      g.pickups.spawn({ type: h.type, pos: _v.clone(), quat: _q.clone(), vel, ammo: gun.ammo, thrown: fast, spin: fast ? 2.2 : 0.5 });
      if (fast) { g.audio.play('whoosh', { volume: 0.9 }); this.g.heart.add(2, null); }
    } else if (h.kind === 'body') {
      const vel = throwVel ? throwVel.clone() : this.vel.clone();
      h.r.rd.unpin(vel.multiplyScalar(1.15));
      h.r.held = null; h.r.thrown = vel.length() > 3;
      if (h.r.thrown) { g.audio.play('whoosh', { volume: 1, pitch: 0.7 }); g.heart.add(6, null); }
    } else if (h.kind === 'zip') {
      // letting go of the trolley mid-ride is not an option we offer: the hand stays on until you land
      if (g.setpieces?.zip.state === 'ride') return;
    } else if (h.kind === 'syringe') {
      this.syr.removeFromParent();
      g.pickups.spawn({ type: 'syringe', pos: this.worldPos.clone(), vel: this.vel.clone() });
      g.pickups.syrFree.pop(); // spawn took a fresh model; give back ours
      g.pickups.syrFree.push(this.syr);
    }
    this.held = null;
    this._show();
  }

  // ---------------------------------------------------------------- per frame
  track(rdt) {
    this.holder.updateWorldMatrix(true, true);
    this.prevPos.copy(this.worldPos);
    this.palm.getWorldPosition(this.worldPos);
    if (rdt > 0 && this.prevPos.lengthSq() > 0) {
      _v.subVectors(this.worldPos, this.prevPos).divideScalar(rdt);
      // the rig moved too (walking, dashing): that's not your arm
      _v.sub(this.p.rigVel);
      this.velHist.push(_v.clone()); if (this.velHist.length > 6) this.velHist.shift();
      this.vel.set(0, 0, 0); for (const h of this.velHist) this.vel.add(h); this.vel.divideScalar(this.velHist.length);
    }
  }
  // the best recent velocity for a throw (peak of the swing, not the stop at the end)
  throwVel() {
    let best = this.vel, bl = this.vel.lengthSq();
    for (const h of this.velHist) { const l = h.lengthSq(); if (l > bl) { bl = l; best = h; } }
    return best.clone().multiplyScalar(1.35).add(this.p.rigVel);
  }
  update(rdt, gdt, inp) {
    const g = this.g, gun = this.gun;
    // grip edge: grab / let go
    const gripOn = inp.grip > 0.6, gripEdge = gripOn && !this.gripWas, gripUp = !gripOn && this.gripWas;
    this.gripWas = gripOn;
    if (this.p.mode === 'vr') {
      if (gripEdge && !this.held) this.tryGrab();
      if (gripUp && this.held) this.release(this.vel.length() > 1.4 ? this.throwVel() : null);
    }
    // body: the pin follows the hand
    if (this.held?.kind === 'body') this.bodyPin.copy(this.p.mode === 'vr' ? this.worldPos : this.p.carryPoint(this));
    // syringe: bring it to your chest or neck
    if (this.held?.kind === 'syringe' && this.p.mode === 'vr') {
      const chest = _v.copy(g.headPos).add(_v2.set(0, -0.32, 0)); const neck = _v2.copy(g.headPos).add(_d.set(0, -0.14, 0));
      if (this.worldPos.distanceTo(chest) < 0.22 || this.worldPos.distanceTo(neck) < 0.16) this.p.inject(this);
    }
    // fire
    const trig = inp.trigger > 0.55, trigEdge = trig && !this.trigWas; this.trigWas = trig;
    const odt = g.heart.overdrive ? rdt : gdt; // in overdrive you move at full speed in a slowed world
    if (gun) {
      gun.update(odt);
      gun.cool -= odt;
      const cfg = GUN[this.held.type];
      if (trig && (cfg.auto || trigEdge) && gun.cool <= 0) {
        if (gun.ammo <= 0) {
          if (trigEdge) {
            g.audio.play('dry_fire', {}); this.haptic(0.2, 20); gun.kick = 0.2;
            if (!this.emptyWarned) { this.emptyWarned = true; g.hud.subtitle('EMPTY', this.p.mode === 'vr' ? 'Throw it at someone. Grab the next one.' : 'Q: throw it at someone. E: grab the next one.', 2.2); }
          }
        } else this._fire(gun, cfg);
      }
      gun.lastTrigger = trig;
    }
    // empty hand: fist + punch
    this.punchCool -= rdt;
    if (!this.held && this.p.mode === 'vr') {
      const sp = this.vel.length();
      if (sp > 2.2 && this.punchCool <= 0) {
        this.knuckles.getWorldPosition(_v);
        if (g.punch(_v.clone(), this.vel.clone(), this)) this.punchCool = 0.35;
      }
    }
    // glove pose
    const want = this.held?.kind === 'body' ? 0.95 : this.held?.kind === 'syringe' ? 0.8 : this.p.mode === 'vr' ? inp.grip : this.p.desktopCurl(this);
    this.curl = damp(this.curl, want, 22, rdt);
    this.glove.pose({ curl: this.curl, index: this.p.mode === 'vr' ? Math.max(this.curl * 0.85, inp.trigger * 0.6) : this.curl, thumb: this.curl, spread: 1 - this.curl });
    // exertion: swinging your arms around is cardio
    if (this.p.mode === 'vr' && g.heart.enabled) { const sp = this.vel.length(); if (sp > 1.8) g.heart.add(Math.min(2.5, (sp - 1.8) * 1.1) * rdt, null); }
  }
  _fire(gun, cfg) {
    const g = this.g, p = this.p;
    gun.ammo--; gun.shotsFired++; gun.sinceShot = 0; gun.cool = 60 / cfg.rpm; gun.kick = 1; gun.kickRot = 1;
    const mz = gun.model.muzzle.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3();
    let origin;
    if (p.mode === 'vr') { origin = mz.clone(); gun.model.muzzle.getWorldDirection(dir).negate(); if (this.side === 'left' ? this.held.type === 'rifle' : this.held.type === 'launcher') { /* mirrored: world dir is still -z of the muzzle */ } p.aimAssist(origin, dir); }
    else { origin = p.camera.getWorldPosition(new THREE.Vector3()); p.camera.getWorldDirection(dir); if (this.side === 'left') { dir.addScaledVector(_v.set(1, 0, 0).applyQuaternion(p.camera.getWorldQuaternion(_q)), 0.012); dir.normalize(); } }
    if (this.held.type === 'launcher') {
      g.launchGrenade(mz.clone().addScaledVector(dir, 0.3), dir);
      g.fx.muzzle(mz, dir, 'launcher', true);
      g.audio.play('rocket_launch', { volume: 0.55, pitch: 1.6 });
      this.haptic(0.9, 70); p.shake = Math.min(1, p.shake + 0.35);
      return;
    }
    const sp = cfg.spread + (p.auto ? 0.004 : 0) + (p.mode === 'desktop' && p.dual ? 0.006 : 0);
    dir.x += range(-sp, sp); dir.y += range(-sp, sp); dir.z += range(-sp, sp); dir.normalize();
    const hit = g.fireRay(origin, dir);
    g.hud?.setLastHit?.(hit.point);
    g.playerShot(p.mode === 'vr' ? origin : mz, hit.point.clone().sub(p.mode === 'vr' ? origin : mz).normalize(), cfg.dmg);
    g.fx.muzzle(mz, dir, 'rifle', true);
    g.fx.light(mz, 6, 0.05, 0xffb060, false, 6);
    g.audio.play('rifle', { pitch: this.side === 'left' ? 0.97 : 1 });
    const port = gun.model.port?.getWorldPosition(new THREE.Vector3());
    if (port) { const right = new THREE.Vector3(this.side === 'left' ? -1 : 1, 0, 0).applyQuaternion(gun.model.group.getWorldQuaternion(_q)); g.fx.casing(port, right.multiplyScalar(range(3.0, 4.2)).add(new THREE.Vector3(range(-0.3, 0.3), range(1.4, 2.2), range(0.2, 0.8)))); }
    this.haptic(0.35, 30);
    p.shake = Math.min(1, p.shake + 0.07);
  }
}

export class Player {
  constructor(game, camera, rig, renderer, opts) {
    this.g = game; this.camera = camera; this.rig = rig; this.renderer = renderer;
    this.auto = opts.auto;
    this.yaw = opts.yaw ?? 0; this.pitch = -0.05; this.vyaw = 0; this.vpitch = 0;
    this.mode = 'desktop'; this.shake = 0;
    this.right = new Hand(this, 'right'); this.left = new Hand(this, 'left');
    this.hands = [this.right, this.left];
    camera.add(this.right.holder, this.left.holder);
    this.controllers = [];
    this.rigVel = new THREE.Vector3(); this._rigPrev = rig.position.clone();
    this.dashT = 0; this.dashCool = 0; this.dashDir = new THREE.Vector3();
    this.desk = { punch: [0, 0], punchHand: 0, throwT: [0, 0], jabT: 0, jabHand: null };
    this.inputs = { R: { grip: 0, trigger: 0 }, L: { grip: 0, trigger: 0 } };
    this.autoState = { target: null, retarget: 0, err: new THREE.Vector2(), lookAway: 0, aimPoint: new THREE.Vector3() };
    this.autoMove = new THREE.Vector3(); this._wish = new THREE.Vector3();
    this.snapArmed = true; this.stepDist = 0; this.bob = 0;
    this.setupDesktop();
  }
  get dual() { return !!(this.right.gun && this.left.gun); }

  setupDesktop() {
    const el = this.renderer.domElement;
    this.mouseDown = [false, false, false]; this.keys = {};
    el.addEventListener('mousedown', (e) => { if (this.mode !== 'desktop' || this.auto) return; if (document.pointerLockElement !== el) el.requestPointerLock?.(); this.mouseDown[e.button] = true; });
    addEventListener('mouseup', (e) => { this.mouseDown[e.button] = false; });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (this.mode !== 'desktop' || this.auto || document.pointerLockElement !== el) return; this.yaw -= e.movementX * 0.0022; this.pitch = clamp(this.pitch - e.movementY * 0.0022, -1.35, 1.35); });
    addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (this.mode !== 'desktop' || this.auto || e.repeat) return;
      if (e.code === 'KeyE') this.deskGrab();
      if (e.code === 'KeyQ') this.deskThrow();
      if (e.code === 'KeyF') this.deskPunch();
      if (e.code === 'Space') this.dash();
    });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; });
  }
  enableLocomotion(loco) { this.loco = loco; }

  // ---------------------------------------------------------------- desktop verbs
  reachPoint() { this.camera.getWorldPosition(_v); this.camera.getWorldDirection(_d); return _v.clone().addScaledVector(_d, 1.1).add(_v2.set(0, -0.35, 0)); }
  carryPoint(hand) { this.camera.getWorldPosition(_v); this.camera.getWorldDirection(_d); _d.y = Math.max(_d.y, -0.2); return _v.addScaledVector(_d, 0.75).add(_v2.set(hand.side === 'left' ? -0.25 : 0.25, -0.15, 0)); }
  pointTarget(hand) {
    if (this.mode === 'vr') {
      hand.holder.getWorldPosition(_v); _d.set(0, 0, -1).applyQuaternion(hand.holder.getWorldQuaternion(_q));
      return this.g.pickups.pointed(_v, _d, 9, Math.cos(0.22));
    }
    this.camera.getWorldPosition(_v); this.camera.getWorldDirection(_d);
    return this.g.pickups.pointed(_v, _d, 10, Math.cos(0.14));
  }
  freeHand() { return !this.right.held ? this.right : !this.left.held ? this.left : null; }
  deskGrab() {
    const sp = this.g.setpieces;
    if (sp?.zip.state === 'ready' && sp.zipGrabPoint().distanceTo(this.g.headPos) < 2.6) { sp.zipRide(this.right); return; }
    const h = this.freeHand(); if (!h) { this.g.hud.subtitle('HANDS FULL', 'Throw something first (Q).', 1.6); return; }
    // desktop reach: what you're looking at within a couple of metres, else the force-pull
    const t = this.pointTarget(h);
    if (t && t.rb.pos.distanceTo(this.g.headPos) < 2.6) { h.receive(t); return; }
    const r = this.g.grabBody(this.reachPoint());
    if (r) { h.holdBody(r); return; }
    if (t) { this.g.pickups.pull(t, h); return; }
  }
  deskThrow(hand = null) {
    const h = hand || (this.right.held ? this.right : this.left.held ? this.left : null); if (!h || !h.held) return;
    this.camera.getWorldDirection(_d);
    const v = _d.clone().multiplyScalar(h.held.kind === 'body' ? 11 : 17).add(_v.set(0, h.held.kind === 'body' ? 3 : 1.5, 0)).add(this.rigVel);
    this.desk.throwT[h === this.right ? 0 : 1] = 0.25;
    h.release(v);
  }
  deskPunch() {
    // the empty hand punches; if both are full, the right one pistol-whips
    const h = !this.right.held ? this.right : !this.left.held ? this.left : this.right, i = h === this.right ? 0 : 1;
    if (this.desk.punch[i] > 0) return;
    this.desk.punch[i] = 0.32;
    this.g.audio.play('whoosh', { volume: 0.6 });
    // generous desktop reach: the goon in front of you within ~1.9 m
    this.camera.getWorldPosition(_v); this.camera.getWorldDirection(_d);
    let best = null, bd = 1.9;
    for (const s of this.g.soldiers) { if (!s.alive) continue; const c = s.gm.chestCenter.getWorldPosition(_v2); const off = _v2.clone().sub(_v); const d = off.length(); if (d > bd || off.normalize().dot(_d) < 0.75) continue; bd = d; best = s; }
    if (best) this.g.fx.later(0.07, () => { if (!best.alive) return; const head = best.gm.headCenter.getWorldPosition(new THREE.Vector3()); this.g.punch(head, _d.clone().multiplyScalar(6).add(new THREE.Vector3(0, 0.6, 0)), h); });
  }
  desktopCurl(hand) { const i = hand === this.right ? 0 : 1; return this.desk.punch[i] > 0 ? 1 : 0.35; }
  jab(hand) { this.desk.jabT = 0.55; this.desk.jabHand = hand; }
  inject(hand) {
    const g = this.g;
    hand.syr.removeFromParent(); g.pickups.syrFree.push(hand.syr);
    hand.held = null; hand._show();
    g.audio.play('syringe', {}); g.audio.play('slowmo_in', { volume: 0.6 });
    g.heart.add(48, 'ADRENALINE');
    g.heart.hp = Math.min(100, g.heart.hp + 35);
    g.slowmo(1.0, 0.35, true);
    g.hud.white.material.opacity = 0.45; g.flashRed = 1;
    this.pulse(1, 200);
  }
  dash() {
    if (this.dashCool > 0 || !this.loco) return;
    const w = this._moveInput(0);
    if (w.lengthSq() < 0.01) { this.camera.getWorldDirection(_d); _d.y = 0; w.copy(_d.normalize()); }
    this.dashDir.copy(w.setY(0).normalize());
    this.dashT = 0.16; this.dashCool = 0.55;
    this.g.audio.play('dash', {});
    this.g.heart.add(3, null);
    this.pulse(0.5, 50);
  }

  // ---------------------------------------------------------------- VR
  setupVR() {
    this.mode = 'vr';
    const xr = this.renderer.xr;
    for (let i = 0; i < 2; i++) {
      const c = xr.getController(i);
      this.rig.add(c);
      const entry = { space: c, source: null, hand: null, h: null };
      c.addEventListener('connected', (e) => {
        entry.source = e.data; entry.hand = e.data.handedness;
        const h = entry.hand === 'left' ? this.left : this.right;
        entry.h = h;
        const hold = VR_HOLD.glove;
        h.holder.position.set(hold.position[0] * (entry.hand === 'left' ? -1 : 1), hold.position[1], hold.position[2]);
        h.holder.rotation.set(0, 0, 0); h.holder.scale.set(1, 1, 1);
        for (const gn of [h.rifle, h.launcher]) { gn.holder.position.set(0, 0, 0); gn.holder.rotation.set(0, 0, 0); }
        c.add(h.holder);
        if (entry.hand === 'left') this.g.hud.attachWrist?.(c);
        this.g.onWrist?.(entry.hand, c);
      });
      c.addEventListener('disconnected', () => { if (entry.h) entry.h.holder.removeFromParent(); entry.source = null; });
      this.controllers.push(entry);
    }
  }
  onExitVR() { this.mode = 'desktop'; for (const h of this.hands) { this.camera.add(h.holder); } }
  pulse(intensity, ms, hand) {
    for (const c of this.controllers) { if (hand && c.hand !== hand) continue; const h = c.source?.gamepad?.hapticActuators?.[0]; if (h && h.pulse) h.pulse(intensity, ms); }
  }
  aimAssist(origin, dir) {
    let best = null, bestA = 0.05;
    const tryP = (p) => { _v.subVectors(p, origin); const d = _v.length(); if (d > 80) return; _v.divideScalar(d); const a = Math.acos(Math.min(1, _v.dot(dir))); if (a < bestA) { bestA = a; best = _v.clone(); } };
    this.g.aimAssistPoints?.(tryP);
    if (best) dir.lerp(best, 0.6).normalize();
  }

  // ---------------------------------------------------------------- movement
  _moveInput(rdt) {
    const w = this._wish.set(0, 0, 0);
    if (this.auto) return w.copy(this.autoMove);
    if (this.mode === 'desktop') {
      const k = this.keys;
      const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), r = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      w.set(-sy * f + cy * r, 0, -cy * f - sy * r);
      if (w.lengthSq() > 1) w.normalize();
      if (k.ShiftLeft || k.ShiftRight) w.multiplyScalar(1.5);
      return w;
    }
    this.camera.getWorldDirection(_d); _d.y = 0; if (_d.lengthSq() < 1e-6) _d.set(0, 0, -1); _d.normalize();
    for (const c of this.controllers) {
      const gp = c.source?.gamepad; if (!gp || gp.axes.length < 4) continue;
      const ax = gp.axes[2], ay = gp.axes[3];
      if (c.hand === 'left') {
        const m = Math.hypot(ax, ay), dz = 0.15;
        if (m > dz) { const s = ((m - dz) / (1 - dz)) / m; w.set(_d.x * -ay * s - _d.z * -ax * s * -1, 0, _d.z * -ay * s + _d.x * ax * s); if (gp.buttons[3]?.pressed) w.multiplyScalar(1.5); }
      } else if (c.hand === 'right') {
        if (this.snapArmed && Math.abs(ax) > 0.7) { this.snapArmed = false; rotateRigAboutHead(this.rig, this.camera, -Math.sign(ax) * Math.PI / 4); this.loco.turnFX = 1; }
        else if (Math.abs(ax) < 0.3) this.snapArmed = true;
        const click = !!gp.buttons[3]?.pressed;
        if (click && !this.comfortClick) { setSetting('comfortVignette', !settings.comfortVignette); this.g.hud.subtitle('SETTINGS', `Comfort vignette ${settings.comfortVignette ? 'ON' : 'OFF'}`, 1.6); }
        this.comfortClick = click;
      }
    }
    return w;
  }

  // ---------------------------------------------------------------- autopilot (capture / demo): aims like Bayhem's, plus grabs and punches
  autopilot(rdt, dt) {
    const g = this.g, A = this.autoState;
    A.retarget -= dt;
    const head = g.headPos;
    const cands = g.autoTargets(A, head);
    if (A.retarget <= 0 || !A.target || g.autoTargetDead(A.target)) {
      cands.sort((a, b) => b.score - a.score);
      const nt = cands[0] || null;
      if (nt && (!A.target || nt.ref !== A.target.ref)) A.err.set(range(-0.07, 0.07), range(-0.04, 0.05));
      A.target = nt; A.retarget = 0.35;
    }
    let wantYaw = this.yaw, wantPitch = this.pitch, fire = false;
    if (A.target) {
      const p = g.autoAimPoint ? g.autoAimPoint(A.target, _v) : _v.copy(A.target.p);
      _d.subVectors(p, this.camera.getWorldPosition(new THREE.Vector3()));
      const dist = _d.length();
      wantYaw = Math.atan2(-_d.x, -_d.z) + A.err.x; wantPitch = Math.atan2(_d.y, Math.hypot(_d.x, _d.z)) + A.err.y;
      A.err.multiplyScalar(Math.exp(-dt * 3.5));
      let dy = wantYaw - this.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      const angErr = Math.hypot(dy, wantPitch - this.pitch);
      fire = angErr < (A.target.tol ?? 0.035) && dist < 70 && A.target.kind !== 'look' && !A.holdFire;
      if (A.target.kind === 'soldier' && dist < 1.9 && angErr < 0.4) { this.deskPunch(); fire = false; }
      wantYaw = this.yaw + dy;
    } else {
      const idle = g.autoIdleLook ? g.autoIdleLook(A, this) : null;
      if (idle) { wantYaw = idle.yaw; wantPitch = idle.pitch; }
    }
    const w = A.target ? (A.target.kind === 'look' ? (A.target.w ?? 4) : 9) : 2.4;
    this.vyaw += ((wantYaw - this.yaw) * w * w - 2 * w * this.vyaw) * rdt; this.vpitch += ((wantPitch - this.pitch) * w * w - 2 * w * this.vpitch) * rdt;
    this.vyaw = clamp(this.vyaw, -4.2, 4.2); this.vpitch = clamp(this.vpitch, -4.2, 4.2);
    this.yaw += this.vyaw * rdt; this.pitch += this.vpitch * rdt;
    // hands: shoot with whatever has ammo; grab a gun when a hand is empty; throw empties
    for (const h of this.hands) { const gn = h.gun; if (gn && gn.ammo <= 0 && (A.throwT = (A.throwT || 0) - dt) <= 0) { A.throwT = 0.6; this.deskThrow(h); } }
    A.grabT = (A.grabT || 0) - dt;
    if (A.grabT <= 0 && this.freeHand() && !A.noGrab) { A.grabT = 0.5; const t = this.pointTarget(this.freeHand()) || g.pickups.nearest(head, 16); if (t && t.state !== 'pull') g.pickups.pull(t, this.freeHand()); }
    this.autoFire = fire;
  }

  // ---------------------------------------------------------------- frame
  update(rdt, dt) {
    const g = this.g;
    if (g.heart.dead) dt = 0;
    const over = g.heart.overdrive;
    const mdt = over ? rdt * 0.85 : dt;   // you move at near full speed in overdrive
    if (this.auto) this.autopilot(rdt, dt);
    // inputs per hand
    const R = this.inputs.R, L = this.inputs.L;
    if (this.auto) { R.trigger = this.autoFire && this.right.gun ? 1 : 0; L.trigger = this.autoFire && this.left.gun && !this.right.gun ? 1 : this.autoFire && this.left.gun && rand() < 0.5 ? 1 : 0; }
    else if (this.mode === 'desktop') { R.trigger = this.mouseDown[0] ? 1 : 0; L.trigger = this.mouseDown[2] ? 1 : 0; }
    else {
      for (const c of this.controllers) {
        const gp = c.source?.gamepad; if (!gp) continue;
        const I = c.hand === 'left' ? L : R;
        I.trigger = gp.buttons[0]?.value ?? (gp.buttons[0]?.pressed ? 1 : 0);
        I.grip = gp.buttons[1]?.value ?? (gp.buttons[1]?.pressed ? 1 : 0);
        const a = !!gp.buttons[4]?.pressed; if (a && !c.aWas) this.dash(); c.aWas = a;
      }
    }
    // rig velocity (so throws carry your run, and the hand tracker ignores walking)
    this.rigVel.subVectors(this.rig.position, this._rigPrev).divideScalar(Math.max(rdt, 1e-4)); this._rigPrev.copy(this.rig.position);
    // movement + dash
    let bobY = 0, bobX = 0;
    if (this.loco && !this.rail) {
      this.camera.getWorldPosition(_v);
      const w = this._moveInput(rdt);
      this.dashCool -= rdt;
      if (this.dashT > 0) {
        this.dashT -= rdt;
        // the dash moves the rig through the collision world in small steps (no tunnelling through cars)
        const step = this.dashDir.clone().multiplyScalar(19 * Math.min(rdt, 0.05));
        const np = _v2.copy(_v).add(step); g.col.pushCircle(np, 0.3, this.rig.position.y + 0.45, this.rig.position.y + 1.85);
        const gy = g.col.groundAt(np.x, np.z, this.rig.position.y, 0.5);
        if (gy > this.rig.position.y - 1.2) { this.rig.position.x += np.x - _v.x; this.rig.position.z += np.z - _v.z; }
        g.hud.setComfort?.(this.mode === 'vr' && settings.comfortVignette ? 0.9 : 0);
      } else {
        this.loco.update(mdt, w, _v);
        const sp = this.loco.speed;
        this.bob += mdt * (sp > 0.3 ? 1.6 + sp * 0.55 : 0) * Math.PI * 2;
        const bk = clamp(sp / 4, 0, 1) * (this.mode === 'desktop' ? 1 : 0);
        bobY = -Math.abs(Math.sin(this.bob * 0.5)) * 0.045 * bk; bobX = Math.sin(this.bob * 0.5) * 0.02 * bk;
        if (this.loco.dist - this.stepDist > (sp > 4 ? 1.05 : 0.78)) { this.stepDist = this.loco.dist; g.audio.play(sp > 4 ? 'step_run' : 'step_concrete', { volume: 0.35 + Math.min(0.35, sp * 0.06) }); }
        if (sp > 4.2 && g.heart.enabled) g.heart.add(1.0 * rdt, null); // sprinting keeps it up a little
        g.hud.setComfort?.(this.mode === 'vr' && settings.comfortVignette ? Math.max(clamp((sp - 0.4) / 3, 0, 1) * 0.85, this.loco.turnFX) : 0);
      }
    }
    // desktop camera + viewmodels
    if (this.mode === 'desktop') {
      this.shake *= Math.exp(-rdt * 6);
      const sh = this.shake, dip = this.camDip || 0;
      if (dip > 0) this.camDip = Math.max(0, dip - rdt * (this.camDipRate || 0.6));
      const dk = dip > 0 ? dip * dip * (3 - 2 * dip) : 0;
      this.camera.rotation.set(this.pitch + (sh ? Math.sin(g.time * 47) * sh * 0.02 : 0) + bobY * 0.15 + dk * 0.25, this.yaw + (sh ? Math.sin(g.time * 39) * sh * 0.02 : 0), dk * 0.35 + (this.roll || 0), 'YXZ');
      this.camera.position.set(Math.cos(this.yaw) * bobX, 1.65 + bobY - dk * 1.2, -Math.sin(this.yaw) * bobX);
      this.camera.updateMatrixWorld();
      this._deskViewmodels(rdt);
    }
    for (const h of this.hands) h.track(rdt);
    for (const [h, I] of [[this.right, R], [this.left, L]]) h.update(rdt, dt, I);
    // what a free hand would grab right now (highlight)
    const fh = this.freeHand();
    g.grabTarget = fh && !this.auto ? (this.mode === 'vr' ? (g.pickups.nearest(fh.worldPos, 0.2) || this.pointTarget(fh)) : this.pointTarget(fh)) : null;
    if (this.mode === 'vr') { const other = fh === this.right ? this.left : this.right; if (!other.held && !g.grabTarget) g.grabTarget = g.pickups.nearest(other.worldPos, 0.2) || this.pointTarget(other); }
  }
  _deskViewmodels(rdt) {
    const D = this.desk;
    for (let i = 0; i < 2; i++) { D.punch[i] = Math.max(0, D.punch[i] - rdt); D.throwT[i] = Math.max(0, D.throwT[i] - rdt); }
    D.jabT = Math.max(0, D.jabT - rdt);
    if (D.jabHand && D.jabT <= 0.2 && D.jabHand.held?.kind === 'syringe') { this.inject(D.jabHand); }
    if (D.jabT <= 0) D.jabHand = null;
    const aimDist = 30;
    this.hands.forEach((h, i) => {
      const s = i === 0 ? 1 : -1, gun = h.gun, k = h.held?.kind;
      // base pose: guns sit like Bayhem's viewmodels; empty gloves low and loose; bodies held out in front
      let x = 0.2 * s, y = -0.27, z = -0.58;
      if (!h.held) { x = 0.23 * s; y = -0.33; z = -0.48; }
      if (k === 'body') { x = 0.22 * s; y = -0.2; z = -0.55; }
      if (this.dual && gun) { x = 0.22 * s; y = -0.28; }
      const pk = D.punch[i] > 0 ? Math.sin((1 - D.punch[i] / 0.32) * Math.PI) : 0;
      const tk = D.throwT[i] > 0 ? Math.sin((1 - D.throwT[i] / 0.25) * Math.PI) : 0;
      const jk = D.jabHand === h ? Math.sin((1 - D.jabT / 0.55) * Math.PI) : 0;
      x -= pk * 0.15 * s + jk * 0.14 * s; y += pk * 0.1 + tk * 0.18 - jk * 0.05; z -= pk * 0.34 + tk * 0.2 - jk * 0.25;
      h.holder.position.set(x - this.vyaw * 0.004, y + this.vpitch * 0.004 - Math.abs(Math.sin(this.g.time * 3)) * 0.002, z);
      if (gun) {
        _v.set(0, 0, -aimDist).applyMatrix4(this.camera.matrixWorld);
        h.holder.lookAt(_v); h.holder.rotateY(Math.PI);
      } else {
        // glove: knuckles forward, palm in; a punch rolls the fist flat
        h.holder.rotation.set(-0.15 + pk * 0.25 - jk * 1.2, 0.05 * s + jk * 0.9 * s, (0.2 + pk * 0.3) * -s * 0.4);
      }
    });
  }
}
