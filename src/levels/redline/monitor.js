import { BAND } from './heart.js';
import { FD, FB, FM, RED, INK } from '../../hud.js';

// =====================================================================================
//  The heart monitor: replaces Bayhem's score panel (same canvas, so on desktop it sits
//  top-left and in VR it rides the inside of the left wrist). A scrolling ECG trace drawn
//  from the heart's real phase, the BPM big, the band name, health, both hands' rounds.
// =====================================================================================
const W = 430, N = 120;
// [number colour, trace/accent colour, plate colour]
const COL = { flat: ['#9fe8ff', '#4fd0ff', INK], ok: ['#ffffff', '#ffffff', INK], red: ['#ffffff', RED, INK], over: [INK, INK, '#ffe11a'] };
const NAME = { flat: 'FLATLINING', ok: 'ALIVE', red: 'REDLINE', over: 'OVERDRIVE' };

// one beat of a stylised ECG as a function of phase 0..1 (P wave, QRS, T wave)
function ecg(p) {
  const g = (c, w, a) => a * Math.exp(-((p - c) * (p - c)) / (2 * w * w));
  return g(0.1, 0.025, 0.12) - g(0.17, 0.008, 0.15) + g(0.2, 0.01, 1.0) - g(0.23, 0.01, 0.3) + g(0.42, 0.045, 0.22);
}

export class Monitor {
  constructor(hud) {
    this.hud = hud; this.trace = new Float32Array(N); this.head = 0; this.acc = 0; this.t = 0; this.blink = 0;
  }
  update(rdt, heart, player, score) {
    this.t += rdt;
    // sample the trace at 60 Hz of real time (the beat itself is real-time too: slow-mo doesn't slow your heart)
    this.acc += rdt;
    while (this.acc > 1 / 60) {
      this.acc -= 1 / 60;
      const v = heart.dead ? 0 : ecg(heart.phase) * (heart.bpm < BAND.FLAT ? 0.55 : 1);
      this.trace[this.head] = v; this.head = (this.head + 1) % N;
    }
    this.drawT = (this.drawT || 0) - rdt;
    if (this.drawT > 0) return;
    this.drawT = 1 / 24;
    const hud = this.hud, c = hud.scoreCanvas, x = c.getContext('2d');
    const band = heart.dead ? 'flat' : heart.band, col = COL[band];
    x.clearRect(0, 0, c.width, c.height);
    const H = c.height, over = band === 'over';
    // plate: hard-edged, slanted right end, a red spine down the left. OVERDRIVE flips it to hazard yellow.
    x.globalAlpha = over ? 0.94 : 0.8; x.fillStyle = col[2];
    x.beginPath(); x.moveTo(0, 2); x.lineTo(W, 2); x.lineTo(W - 22, H - 2); x.lineTo(0, H - 2); x.closePath(); x.fill();
    x.globalAlpha = 1; x.fillStyle = over ? INK : RED; x.fillRect(0, 2, 8, H - 4);
    // trace (newest at the right)
    x.save(); x.strokeStyle = col[1]; x.lineWidth = 3; x.lineJoin = 'miter';
    x.beginPath();
    for (let i = 0; i < N; i++) {
      const v = this.trace[(this.head + i) % N], px = 196 + (i / (N - 1)) * (W - 232), py = 72 - v * 50;
      if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.stroke(); x.restore();
    // the number
    const flash = band === 'flat' ? (Math.sin(this.t * 10) > 0 ? 1 : 0.35) : 1;
    x.globalAlpha = flash;
    x.save();
    x.fillStyle = col[0]; x.font = FD(96); x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    const bpm = String(Math.max(0, Math.round(heart.shown))).padStart(3, '0');
    const pk = 1 + heart.pulse * 0.06;
    x.translate(20, 86); x.scale(pk, pk); x.fillText(bpm, 0, 0);
    x.restore();
    x.globalAlpha = 1;
    x.fillStyle = col[1]; x.font = FM(17, 700); x.textBaseline = 'top'; x.textAlign = 'left';
    x.fillText('BPM', 200, 12);
    x.textAlign = 'right'; x.fillText(NAME[band], W - 22, 12); x.textAlign = 'left';
    // rev bar: how far to 200, ticks at the flatline and redline marks
    const k = Math.min(1, heart.bpm / BAND.MAX), bw = W - 60;
    x.fillStyle = over ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.16)'; x.fillRect(20, 98, bw, 7);
    x.fillStyle = col[1]; x.fillRect(20, 98, bw * k, 7);
    x.fillStyle = over ? INK : '#fff'; x.fillRect(20 + bw * (BAND.FLAT / BAND.MAX), 94, 2, 15); x.fillRect(20 + bw * (BAND.RED / BAND.MAX), 94, 2, 15);
    // health: ten blocks
    const hp = Math.max(0, heart.hp), hc = over ? INK : hp > 50 ? '#ffffff' : hp > 25 ? '#ffd21a' : RED;
    for (let i = 0; i < 10; i++) { x.fillStyle = hp > i * 10 ? hc : (over ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.14)'); x.fillRect(20 + i * 21, 116, 17, 10); }
    // rounds in each hand (no reloads: the number IS the gun)
    const txt = (h) => { const k = h.held?.kind; if (k === 'gun') return h.held.gun.ammo > 0 ? String(h.held.gun.ammo).padStart(2, '0') + (h.held.type === 'launcher' ? 'GL' : '') : '--'; if (k === 'body') return 'BODY'; if (k === 'syringe') return 'SHOT'; return 'FIST'; };
    x.fillStyle = over ? INK : '#fff'; x.font = FM(24, 700); x.textBaseline = 'middle';
    x.fillText(`L:${txt(player.left)} R:${txt(player.right)}`, 20, 154);
    x.textAlign = 'right'; x.fillText(String(score).padStart(6, '0'), W - 40, 154);
    x.textAlign = 'left';
    hud.scoreTex.needsUpdate = true;
  }
}
