import { BAND } from './heart.js';

// =====================================================================================
//  The heart monitor: replaces Bayhem's score panel (same canvas, so on desktop it sits
//  top-left and in VR it rides the inside of the left wrist). A scrolling ECG trace drawn
//  from the heart's real phase, the BPM big, the band name, health, both hands' rounds.
// =====================================================================================
const W = 430, N = 120;
const COL = { flat: ['#bff6ff', '#6fd8ff'], ok: ['#fff1ec', '#ff8a7a'], red: ['#ffe0d8', '#ff2a1a'], over: ['#fff6c8', '#ffc21a'] };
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
    x.fillStyle = band === 'red' || band === 'over' ? 'rgba(40,4,2,0.62)' : 'rgba(6,8,10,0.55)';
    x.beginPath(); x.roundRect(2, 2, W, c.height - 4, 18); x.fill();
    // grid
    x.strokeStyle = 'rgba(255,255,255,0.06)'; x.lineWidth = 1;
    for (let gx = 200; gx < W; gx += 20) { x.beginPath(); x.moveTo(gx, 14); x.lineTo(gx, 92); x.stroke(); }
    for (let gy = 14; gy <= 92; gy += 20) { x.beginPath(); x.moveTo(200, gy); x.lineTo(W - 8, gy); x.stroke(); }
    // trace (newest at the right), with a bright head
    x.save(); x.shadowColor = col[1]; x.shadowBlur = 10; x.strokeStyle = col[1]; x.lineWidth = 3.2; x.lineJoin = 'round';
    x.beginPath();
    for (let i = 0; i < N; i++) {
      const v = this.trace[(this.head + i) % N], px = 200 + (i / (N - 1)) * (W - 210), py = 70 - v * 52;
      if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.stroke(); x.restore();
    // the number
    const flash = band === 'flat' ? (Math.sin(this.t * 10) > 0 ? 1 : 0.35) : 1;
    x.globalAlpha = flash;
    x.save(); x.shadowColor = 'rgba(0,0,0,0.85)'; x.shadowBlur = 8;
    const gr = x.createLinearGradient(0, 8, 0, 90); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]);
    x.fillStyle = gr; x.font = '400 84px Anton, Impact, sans-serif'; x.textBaseline = 'top'; x.textAlign = 'left';
    const bpm = String(Math.max(0, Math.round(heart.shown))).padStart(3, '0');
    const pk = 1 + heart.pulse * 0.06;
    x.translate(14, 6); x.scale(pk, pk); x.fillText(bpm, 0, 0);
    x.restore();
    x.globalAlpha = 1;
    x.fillStyle = col[1]; x.font = '700 18px Oswald, sans-serif'; x.textBaseline = 'top';
    x.fillText('BPM', 150, 14);
    x.fillStyle = col[0]; x.font = '700 22px Oswald, sans-serif';
    x.fillText(NAME[band], 202, 92 - 2);
    // red-line tick: how far to 120 / 200
    const k = Math.min(1, heart.bpm / BAND.MAX);
    x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(14, 96, 176, 8);
    x.fillStyle = col[1]; x.fillRect(14, 96, 176 * k, 8);
    x.fillStyle = 'rgba(255,255,255,0.75)'; x.fillRect(14 + 176 * (BAND.FLAT / BAND.MAX), 93, 2, 14); x.fillRect(14 + 176 * (BAND.RED / BAND.MAX), 93, 2, 14);
    // health
    x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(14, 120, 300, 10);
    const hp = Math.max(0, heart.hp);
    x.fillStyle = hp > 50 ? '#f4e3c4' : hp > 25 ? '#ffae3a' : '#ff3a1a'; x.fillRect(15, 121, 298 * hp / 100, 8);
    // rounds in each hand (no reloads: the number IS the gun)
    const txt = (h) => { const k = h.held?.kind; if (k === 'gun') return h.held.gun.ammo > 0 ? String(h.held.gun.ammo) + (h.held.type === 'launcher' ? ' GL' : '') : 'EMPTY'; if (k === 'body') return 'BODY'; if (k === 'syringe') return 'SHOT'; return 'FIST'; };
    x.fillStyle = '#fff1dc'; x.font = '700 30px Oswald, sans-serif'; x.textBaseline = 'middle';
    x.shadowColor = 'rgba(0,0,0,0.9)'; x.shadowBlur = 6;
    x.fillText(`L ${txt(player.left)}   R ${txt(player.right)}`, 14, 155);
    x.textAlign = 'right'; x.fillStyle = '#ffb09a'; x.font = '400 30px Anton, Impact'; x.fillText(String(score).padStart(6, '0'), W - 10, 155);
    x.shadowBlur = 0; x.textAlign = 'left';
    hud.scoreTex.needsUpdate = true;
  }
}
