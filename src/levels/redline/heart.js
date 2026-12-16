import { heartShared } from '../../atmosphere.js';
import { clamp, damp } from '../../rng.js';

// =====================================================================================
//  THE HEART. The implant runs on your heart rate: under 60 it starts shutting you down,
//  at 0 you're dead. Everything violent you do pushes it up; it always drains.
//    < 60   FLATLINING  colour drains, the world muffles, the monitor screams
//    60-120 ALIVE       no health regen
//    >= 120 REDLINE     health regenerates, hits land harder, the grade goes hot
//    200    OVERDRIVE   automatic: 6 s of bullet time (you move at full speed), then back to 150
//  Health is separate (getting shot), and only comes back while you're in the redline.
// =====================================================================================
export const BAND = { FLAT: 60, RED: 120, MAX: 200 };

export class Heart {
  constructor(game, { start = 132 } = {}) {
    this.g = game;
    this.bpm = start; this.shown = start;
    this.hp = 100; this.hurtT = 9;
    this.phase = 0; this.dubDone = true; this.pulse = 0;
    this.overT = 0; this.overCool = 0;
    this.flatT = 0; this.dead = false; this.deathCause = null;
    this.elapsed = 0;
    this.enabled = false;          // the director switches the drain on after the intro
    this.drainMul = 1;
    this.log = [];                 // recent gains for the HUD ticker: { n, label, t }
    this.peak = start; this.redT = 0;
  }
  get band() { return this.overT > 0 ? 'over' : this.bpm < BAND.FLAT ? 'flat' : this.bpm >= BAND.RED ? 'red' : 'ok'; }
  get overdrive() { return this.overT > 0; }

  // something violent happened: push the heart
  add(n, label = null) {
    if (this.dead || !(n > 0)) return;
    if (this.overT > 0) n *= 0.3; // overdrive burns it down anyway
    this.bpm = Math.min(BAND.MAX, this.bpm + n);
    this.peak = Math.max(this.peak, this.bpm);
    if (label) this.log.push({ n: Math.round(n), label, t: this.elapsed });
    if (this.log.length > 6) this.log.shift();
    if (this.bpm >= BAND.MAX && this.overT <= 0 && this.overCool <= 0 && this.enabled) this.startOverdrive();
  }
  hurt(amount) {
    if (this.dead) return;
    this.hp -= amount; this.hurtT = 0;
    this.add(amount * 0.25); // getting shot is a hell of a stimulant
    if (this.hp <= 0) this.die('shot');
  }
  startOverdrive() {
    this.overT = 6; this.overCool = 14;
    this.g.onOverdrive?.(true);
  }
  die(cause) { if (this.dead) return; this.dead = true; this.deathCause = cause; this.hp = 0; this.g.onDeath?.(cause); }

  update(rdt) {
    if (this.dead) { this.bpm = damp(this.bpm, 0, 3, rdt); this._grade(rdt); return; }
    this.elapsed += rdt;
    this.overCool -= rdt;
    if (this.overT > 0) {
      this.overT -= rdt;
      this.bpm = Math.max(150, this.bpm - 6 * rdt);
      if (this.overT <= 0) { this.bpm = Math.min(this.bpm, 165); this.g.onOverdrive?.(false); }
    } else if (this.enabled) {
      // drain: harder the higher you are (a racing heart wants to come down), and a little harder as the level goes on
      const base = 3.0 + Math.min(1.6, this.elapsed * 0.004);
      const hi = Math.max(0, this.bpm - 140) * 0.045;
      this.bpm = Math.max(0, this.bpm - (base + hi) * this.drainMul * rdt);
    }
    // flatline: at 0 you're dead; under 60 a warning grace builds up
    if (this.bpm < BAND.FLAT) this.flatT += rdt; else this.flatT = 0;
    if (this.bpm <= 0.5 && this.enabled) this.die('flatline');
    if (this.bpm >= BAND.RED) this.redT += rdt;
    // health: regenerates only in the redline (and in overdrive)
    this.hurtT += rdt;
    if (this.hurtT > 1.2 && this.hp < 100 && (this.bpm >= BAND.RED || this.overT > 0)) this.hp = Math.min(100, this.hp + 16 * rdt);
    // beat: lub ... dub
    this.shown = damp(this.shown, this.bpm, 6, rdt);
    const hz = Math.max(0.5, this.shown) / 60;
    this.phase += hz * rdt;
    if (this.phase >= 1) { this.phase -= 1; this.dubDone = false; this._beat(true); }
    if (!this.dubDone && this.phase > 0.18 + 0.12 * (1 - clamp(hz / 3, 0, 1))) { this.dubDone = true; this._beat(false); }
    this.pulse = Math.max(0, this.pulse - rdt * 7);
    this._grade(rdt);
  }
  _beat(lub) {
    const a = this.g.audio, low = this.bpm < BAND.FLAT, over = this.overT > 0;
    // loud when it matters (flatlining or flying), a felt thump otherwise
    const vol = low ? 1.0 : over ? 0.9 : this.bpm > 165 ? 0.55 : 0.32;
    a.play(lub ? 'heart_lub' : 'heart_dub', { volume: vol });
    if (lub) {
      this.pulse = 1;
      this.g.onBeat?.(this);
      if (low) a.play('monitor_beep', { volume: 0.9 });
    }
  }
  _grade(rdt) {
    const b = this.bpm;
    const desat = this.dead ? 1 : clamp((BAND.FLAT + 8 - b) / 45, 0, 0.92);
    const red = this.overT > 0 ? 0.55 : clamp((b - BAND.RED) / 80, 0, 0.42);
    heartShared.x = damp(heartShared.x, desat, 4, rdt);
    heartShared.y = damp(heartShared.y, red, 4, rdt);
    heartShared.z = this.pulse * (b < BAND.FLAT ? 1 : b > 165 ? 0.7 : 0.35);
  }
}
