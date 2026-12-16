import * as THREE from 'three';
import { box, tint } from '../../geom.js';
import { makeCanvas, canvasTex } from '../../textures.js';
import { Kit, VEST, cached, stdMat, metalMat, glowMat, signMat } from './kit.js';
import { signBoard, palm, hills, ridge } from './landmarks.js';
import { car, alcoveZs, finishAlcoves } from './worlds.js';

// =====================================================================================
//  TIJUANA, a market street late in the afternoon.
//  Sun-faded stucco shopfronts painted bay by bay (roller shutters, open shops, grilles,
//  hand-lettered fascias), half-built top floors in raw block, tarp stalls with real goods,
//  timber power poles and a tangle of wires, papel picado, the arch at the end of the avenue.
// =====================================================================================
export const lcg = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
export const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const c = (v) => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`; };
const _c = new THREE.Color();
export const vc = (g, hex) => { _c.set(hex); return tint(g, _c.r, _c.g, _c.b); };

// ---- facade sheet: 12 m wide (three 4 m bays), 10.4 m tall (ground 3.6, two floors of 3.2, parapet 0.4)
const FW = 12, FH = 10.4, G0 = 3.6, FL = 3.2;
const WALLS = ['#c79076', '#6f9690', '#c8a662', '#d4c8b0', '#8094a8', '#b27870'];
const SHOPS = [['TAQUERÍA EL PAISA', '#fff4d8', '#a8241a'], ['FARMACIA', '#ffffff', '#1c6a3a'], ['ABARROTES LUPITA', '#a8241a', '#ead9a8'], ['MARISCOS', '#f4f0e6', '#2a6f9c'], ['LICORES', '#f2d24a', '#1a1a1c'], ['CASA DE CAMBIO', '#16171a', '#d8ac28'],
  ['DENTISTA', '#1c4f8c', '#ece8dc'], ['CURIOS', '#f6e7c0', '#6a2f7a'], ['LLANTERA', '#f2d24a', '#20324a'], ['TORTILLERÍA', '#5a2a14', '#e8c878'], ['CARNICERÍA', '#ffffff', '#8a1c1c'], ['FERRETERÍA', '#f0f0e8', '#30506a'],
  ['ESTÉTICA ROSY', '#ffffff', '#b8487a'], ['PALETERÍA', '#b8286a', '#f4e8d8'], ['ZAPATERÍA', '#f6e7c0', '#4a3020'], ['PANADERÍA', '#4a2a10', '#e8b860'], ['HERRERÍA', '#e8e4da', '#3a3c40'], ['FRUTERÍA', '#fff4d8', '#3a7a2a']];
const GOODS = ['#c8382a', '#e0a020', '#2f7fb8', '#e8e0d0', '#3f8a3a', '#d86a98', '#f0d040', '#7a4aa0', '#e07028'];
function facadeTex(i) {
  return cached('tj:fac' + i, () => {
    const S = 1024, c = makeCanvas(S, S), g = c.getContext('2d'), R = lcg(101 + i * 17);
    const wall = WALLS[i % WALLS.length], raw = i === 1 || i === 4, two = i % 3 === 0;
    g.scale(S / FW, S / FH);
    const rect = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, FH - y - h, w, h); };
    const vgrad = (x, y, w, h, top, bot) => { const gr = g.createLinearGradient(0, FH - y - h, 0, FH - y); gr.addColorStop(0, top); gr.addColorStop(1, bot); g.fillStyle = gr; g.fillRect(x, FH - y - h, w, h); };
    const text = (str, x, y, size, col, { maxW = 0, rot = 0, font = 'Anton, Impact, sans-serif', align = 'center' } = {}) => {
      g.save(); g.translate(x, FH - y); g.rotate(rot); g.scale(0.01, 0.01); let fs = size * 100; g.font = `${fs}px ${font}`;
      while (maxW && g.measureText(str).width > maxW * 100 && fs > 14) { fs -= 3; g.font = `${fs}px ${font}`; }
      g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(str, 0, 0); g.restore();
    };
    // ---- the wall: faded paint, repaint patches, a different colour downstairs, raw block upstairs
    rect(wall, 0, 0, FW, FH);
    if (two) rect(shade(WALLS[(i + 3) % WALLS.length], 0.96), 0, 0, FW, G0);
    for (let n = 0; n < 900; n++) { g.fillStyle = `rgba(${R() < 0.5 ? '30,20,10' : '255,250,235'},${0.015 + R() * 0.04})`; g.beginPath(); g.ellipse(R() * FW, R() * FH, 0.1 + R() * 0.7, 0.08 + R() * 0.4, R() * 3, 0, 6.3); g.fill(); }
    for (let n = 0; n < 7; n++) rect(`rgba(${R() < 0.5 ? '255,245,225' : '60,45,30'},${0.05 + R() * 0.06})`, R() * FW, G0 + R() * 5, 0.6 + R() * 1.8, 0.4 + R() * 1.2);
    if (raw) {
      const y0 = G0 + FL; rect('#8f8b84', 0, y0, FW, FH - y0);
      for (let r = 0, y = y0; y < FH; y += 0.2, r++) { rect('rgba(40,36,32,0.35)', 0, y, FW, 0.018); for (let x = (r % 2) * 0.2; x < FW; x += 0.4) { rect('rgba(40,36,32,0.3)', x, y, 0.018, 0.2); if (R() < 0.18) rect(`rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},0.06)`, x, y, 0.4, 0.2); } }
      for (let x = 0; x < FW; x += 4) rect('#9c9890', x + 3.82, y0, 0.36, FH - y0); // poured columns between the block panels
    }
    // floor slabs and the parapet
    for (const y of [G0, G0 + FL]) { rect(shade(wall, 1.12), 0, y - 0.1, FW, 0.2); rect('rgba(0,0,0,0.28)', 0, y - 0.17, FW, 0.07); }
    if (!raw) { rect(shade(wall, 1.1), 0, FH - 0.4, FW, 0.4); rect('rgba(0,0,0,0.25)', 0, FH - 0.47, FW, 0.07); }
    // rain streaks off every ledge
    for (const [y, n] of [[FH - 0.45, 46], [G0 + FL - 0.15, 30], [G0 - 0.15, 22]]) for (let j = 0; j < n; j++) { const x = R() * FW, len = 0.3 + R() * R() * 2.6, w = 0.03 + R() * 0.12, gr = g.createLinearGradient(0, FH - y, 0, FH - y + len); gr.addColorStop(0, `rgba(45,34,24,${0.1 + R() * 0.16})`); gr.addColorStop(1, 'rgba(45,34,24,0)'); g.fillStyle = gr; g.fillRect(x, FH - y, w, len); }
    // painted dado, chipped, with street dust thrown up it
    { const dc = shade(two ? WALLS[(i + 3) % WALLS.length] : wall, 0.62); rect(dc, 0, 0, FW, 0.95); for (let n = 0; n < 60; n++) rect(shade(wall, 0.9 + R() * 0.2), R() * FW, 0.8 + R() * 0.2, 0.05 + R() * 0.3, 0.03 + R() * 0.1); }
    // cracks
    g.strokeStyle = 'rgba(40,30,22,0.4)'; g.lineWidth = 0.012;
    for (let n = 0; n < 9; n++) { let x = R() * FW, y = R() * FH; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 7; s++) { x += (R() - 0.5) * 0.5; y += 0.1 + R() * 0.3; g.lineTo(x, y); } g.stroke(); }

    // ---- upstairs windows
    const win = (x, y, w, h, bars) => {
      const frame = ['#e4e0d6', '#35383b', '#6a4a30', '#8a9296'][Math.floor(R() * 4)];
      rect('rgba(0,0,0,0.35)', x - 0.07, y - 0.07, w + 0.14, h + 0.14); rect(frame, x, y, w, h);
      vgrad(x + 0.06, y + 0.06, w - 0.12, h - 0.12, '#6c8492', '#161b20');
      if (R() < 0.6) rect(`rgba(${R() < 0.5 ? '226,214,188' : '150,170,160'},0.8)`, x + 0.06 + (R() < 0.5 ? 0 : w * 0.5), y + 0.06, w * 0.44, h - 0.12);
      rect(frame, x + w / 2 - 0.025, y, 0.05, h); if (h > 1.6) rect(frame, x, y + h * 0.62, w, 0.05);
      if (bars) { for (let bx = x + 0.1; bx < x + w - 0.02; bx += 0.13) rect('#17181a', bx, y, 0.022, h); rect('#17181a', x, y + h * 0.25, w, 0.03); rect('#17181a', x, y + h * 0.75, w, 0.03); }
      rect(shade(wall, 1.18), x - 0.14, y - 0.15, w + 0.28, 0.09); rect('rgba(0,0,0,0.3)', x - 0.14, y - 0.21, w + 0.28, 0.06);
      for (let n = 0; n < 4; n++) { const len = 0.3 + R() * 0.9, sx = x + R() * w, gr = g.createLinearGradient(0, FH - y + 0.2, 0, FH - y + 0.2 + len); gr.addColorStop(0, 'rgba(40,30,20,0.22)'); gr.addColorStop(1, 'rgba(40,30,20,0)'); g.fillStyle = gr; g.fillRect(sx, FH - y + 0.2, 0.05 + R() * 0.08, len); }
    };
    const ac = (x, y) => { rect('rgba(0,0,0,0.3)', x - 0.02, y - 0.08, 0.74, 0.08); rect('#d2d0c8', x, y, 0.7, 0.46); rect('#a8a6a0', x + 0.04, y + 0.05, 0.62, 0.3); for (let n = 0; n < 6; n++) rect('#6a6864', x + 0.05, y + 0.07 + n * 0.045, 0.6, 0.012); vgrad(x + 0.3, y - 1.0, 0.07, 0.92, 'rgba(40,30,20,0.3)', 'rgba(40,30,20,0)'); };
    for (let f = 0; f < 2; f++) for (let b = 0; b < 3; b++) {
      const x0 = b * 4, y0 = G0 + f * FL, t = R();
      if (raw && f === 1) { if (t < 0.7) { const w = 1.2 + R() * 0.8; rect('#14110e', x0 + 1.9 - w / 2, y0 + 0.95, w, 1.4); if (R() < 0.5) rect('rgba(52,96,150,0.85)', x0 + 1.9 - w / 2, y0 + 0.95, w, 0.9 + R() * 0.5); } continue; }
      if (t < 0.45) { win(x0 + 0.55, y0 + 1.0, 1.05, 1.35, R() < 0.5); win(x0 + 2.4, y0 + 1.0, 1.05, 1.35, R() < 0.5); if (R() < 0.4) ac(x0 + 1.65, y0 + 0.5); }
      else if (t < 0.75) { win(x0 + 1.1, y0 + 1.0, 1.8, 1.35, R() < 0.3); if (R() < 0.6) ac(x0 + 3.1, y0 + 1.5); }
      else { win(x0 + 1.5, y0 + 0.12, 1.0, 2.2, false); win(x0 + 2.85, y0 + 1.1, 0.75, 1.0, true); }
    }
    // ---- shopfronts
    const names = SHOPS.slice().sort(() => R() - 0.5);
    for (let b = 0; b < 3; b++) {
      const x0 = b * 4, t = (b + i) % 3 === 0 ? 'open' : R() < 0.55 ? 'shutter' : 'door', [name, fg, bg] = names[b];
      // fascia, lettered by hand
      rect('rgba(0,0,0,0.3)', x0 + 0.2, 2.64, 3.6, 0.1); rect(bg, x0 + 0.2, 2.74, 3.6, 0.66); rect(fg, x0 + 0.26, 2.79, 3.48, 0.025); rect(fg, x0 + 0.26, 3.33, 3.48, 0.025);
      text(name, x0 + 2.02, 3.045, 0.44, 'rgba(0,0,0,0.45)', { maxW: 3.2 }); text(name, x0 + 2, 3.065, 0.44, fg, { maxW: 3.2 });
      for (let n = 0; n < 14; n++) rect('rgba(60,45,30,0.12)', x0 + 0.2 + R() * 3.5, 2.74 + R() * 0.3, 0.04 + R() * 0.06, 0.3);
      if (t === 'shutter') {
        const sx = x0 + 0.4, w = 3.2, h = 2.58, col = ['#7c8488', '#56707e', '#6a7a62', '#8a7a68', '#9aa0a2'][Math.floor(R() * 5)];
        rect('#1c1b1a', sx - 0.08, 0, w + 0.16, h + 0.1); rect(col, sx, 0.04, w, h);
        for (let y = 0.04; y < h; y += 0.09) { rect('rgba(0,0,0,0.26)', sx, y, w, 0.022); rect('rgba(255,255,255,0.12)', sx, y + 0.03, w, 0.02); }
        vgrad(sx, 0.04, w, 0.6, 'rgba(110,60,25,0)', 'rgba(110,60,25,0.5)');
        for (let n = 0; n < 10; n++) rect(`rgba(110,60,25,${0.15 + R() * 0.2})`, sx + R() * w, 0.04 + R() * h * 0.8, 0.04 + R() * 0.15, 0.1 + R() * 0.5);
        rect('#2a2a2c', sx + w / 2 - 0.08, 0.1, 0.16, 0.14);
        if (R() < 0.45) { text('SE RENTA', sx + w / 2, 1.75, 0.46, 'rgba(240,236,224,0.88)', { maxW: w - 0.4 }); text('TEL. 555 01 42', sx + w / 2, 1.2, 0.26, 'rgba(240,236,224,0.8)', { maxW: w - 0.4 }); }
        else { g.lineCap = 'round'; for (let n = 0; n < 3; n++) { g.strokeStyle = ['rgba(20,20,22,0.85)', 'rgba(230,228,220,0.8)', 'rgba(160,30,30,0.8)', 'rgba(30,60,130,0.8)'][Math.floor(R() * 4)]; g.lineWidth = 0.05 + R() * 0.05; let x = sx + 0.3 + R() * 1.2, y = FH - (0.7 + R() * 1.2); g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 5; s++) { g.bezierCurveTo(x + R() * 0.5, y - 0.5 + R() * 0.2, x + 0.1 + R() * 0.4, y + 0.5 - R() * 0.2, x + 0.3 + R() * 0.25, y + (R() - 0.5) * 0.3); x += 0.3 + R() * 0.2; } g.stroke(); } }
      } else if (t === 'open') {
        const ox = x0 + 0.3, w = 3.4, h = 2.6;
        rect('#151210', ox - 0.06, 0, w + 0.12, h + 0.06); vgrad(ox, 0, w, h, '#0c0a08', '#2c2018');
        { const cx = ox + w / 2, cy = FH - 2.2, gr = g.createRadialGradient(cx, cy, 0.02, cx, cy, 1.7); gr.addColorStop(0, 'rgba(255,214,150,0.75)'); gr.addColorStop(0.15, 'rgba(255,190,110,0.32)'); gr.addColorStop(1, 'rgba(255,180,100,0)'); g.fillStyle = gr; g.fillRect(ox, FH - h, w, h); }
        for (const sy of [1.12, 1.58, 2.04]) { rect('#4a3826', ox + 0.15, sy, w - 0.3, 0.04); for (let x = ox + 0.2; x < ox + w - 0.3;) { const iw = 0.1 + R() * 0.16, ih = 0.16 + R() * 0.2; rect(shade(GOODS[Math.floor(R() * GOODS.length)], 0.55 + R() * 0.3), x, sy + 0.04, iw, ih); x += iw + 0.02; } }
        for (let x = ox + 0.25; x < ox + w - 0.2; x += 0.3 + R() * 0.15) { rect('#2a2420', x + 0.04, 2.3, 0.012, 0.3); rect(shade(GOODS[Math.floor(R() * GOODS.length)], 0.8), x - 0.05, 2.08 + R() * 0.08, 0.2, 0.26); }
        rect(shade(GOODS[(i + b) % GOODS.length], 0.75), ox + 0.2, 0.02, w - 0.4, 0.86); for (let x = ox + 0.2; x < ox + w - 0.25; x += 0.22) rect('rgba(255,255,255,0.14)', x, 0.02, 0.08, 0.86);
        rect('rgba(0,0,0,0.35)', ox + 0.2, 0.86, w - 0.4, 0.05);
        for (let x = ox + 0.35; x < ox + w - 0.5; x += 0.3 + R() * 0.25) rect(GOODS[Math.floor(R() * GOODS.length)], x, 0.9, 0.16 + R() * 0.12, 0.12 + R() * 0.16);
      } else {
        const dc = ['#3f5a4c', '#6c3c2a', '#2f4b66', '#8a8478', '#7a2a24'][Math.floor(R() * 5)], dx = x0 + 0.5;
        rect('rgba(0,0,0,0.4)', dx - 0.08, 0, 1.16, 2.34); rect(dc, dx, 0.08, 1.0, 2.2); for (const py of [0.25, 1.25]) { rect('rgba(0,0,0,0.22)', dx + 0.12, py, 0.76, 0.85); rect(dc, dx + 0.15, py + 0.03, 0.7, 0.79); }
        rect('#c8b070', dx + 0.84, 1.1, 0.06, 0.14); rect('#a8a298', dx - 0.1, 0, 1.2, 0.08);
        const wx = x0 + 1.95, wy = 0.95, ww = 1.55, wh = 1.3; rect('rgba(0,0,0,0.35)', wx - 0.06, wy - 0.06, ww + 0.12, wh + 0.12); vgrad(wx, wy, ww, wh, '#5a7080', '#14181c');
        g.save(); g.beginPath(); g.rect(wx, FH - wy - wh, ww, wh); g.clip(); g.strokeStyle = '#15161a'; g.lineWidth = 0.028; for (let d = -wh; d < ww + wh; d += 0.2) { g.beginPath(); g.moveTo(wx + d, FH - wy); g.lineTo(wx + d + wh, FH - wy - wh); g.stroke(); g.beginPath(); g.moveTo(wx + d, FH - wy - wh); g.lineTo(wx + d + wh, FH - wy); g.stroke(); } g.restore();
        rect(shade(wall, 1.15), wx - 0.12, wy - 0.15, ww + 0.24, 0.09);
        rect('#8a8c8c', x0 + 3.62, 1.3, 0.26, 0.4); rect('#5a5c5c', x0 + 3.66, 1.42, 0.18, 0.16); rect('#3a3a3a', x0 + 3.74, 1.7, 0.03, 0.95);
      }
    }
    // loose cable along the first-floor line, dust at the foot of the wall
    g.strokeStyle = 'rgba(18,18,20,0.85)'; g.lineWidth = 0.022; for (let n = 0; n < 2; n++) { g.beginPath(); for (let x = 0; x <= FW; x += 0.25) { const y = FH - (G0 + 0.32 + n * 0.09 + Math.sin(x * 1.57 + n) * 0.06 - Math.abs(Math.sin(x * Math.PI / 4)) * 0.1); x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    vgrad(0, 0, FW, 0.45, 'rgba(150,128,100,0)', 'rgba(150,128,100,0.5)');
    const t = canvasTex(c); t.anisotropy = 8; return t;
  });
}
const facadeMat = (i) => stdMat('tj:facade' + i, { map: facadeTex(i), roughness: 0.9 });
function plainTex(key, base, S = 256, extra = null) {
  return cached('tj:t:' + key, () => { const c = makeCanvas(S, S), g = c.getContext('2d'), R = lcg(key.length * 31 + 7); g.fillStyle = base; g.fillRect(0, 0, S, S);
    for (let n = 0; n < S * 3; n++) { g.fillStyle = `rgba(${R() < 0.5 ? '30,20,10' : '255,250,235'},${0.02 + R() * 0.05})`; g.beginPath(); g.ellipse(R() * S, R() * S, 2 + R() * 16, 2 + R() * 9, R() * 3, 0, 6.3); g.fill(); }
    if (extra) extra(g, S, R); return canvasTex(c); });
}
const wallMat = (i) => stdMat('tj:wall' + i, { map: plainTex('wall' + i, WALLS[i % WALLS.length], 256, (g, S, R) => { for (let n = 0; n < 16; n++) { g.fillStyle = `rgba(45,34,24,${0.05 + R() * 0.1})`; g.fillRect(R() * S, 0, 2 + R() * 6, S * (0.2 + R() * 0.6)); } }), roughness: 0.92 });

// ---- the street: cracked asphalt with patches and a faded line, dusty gutters, painted kerbs, slab sidewalks. 24 x 12 m.
function groundMat() {
  return stdMat('tj:street', { map: cached('tj:streetT', () => {
    const SW = 2048, SH = 1024, c = makeCanvas(SW, SH), g = c.getContext('2d'), R = lcg(77), m = SW / 24;
    g.fillStyle = '#6b6863'; g.fillRect(0, 0, SW, SH);
    for (let n = 0; n < 60000; n++) { const v = 66 + R() * 70; g.fillStyle = `rgba(${v + 6},${v + 3},${v},${0.25 + R() * 0.3})`; g.fillRect(R() * SW, R() * SH, 1 + R() * 2, 1 + R() * 2); }
    for (let n = 0; n < 9; n++) { const x = (6 + R() * 10) * m, y = (0.8 + R() * 8.5) * m, w = (0.8 + R() * 2.4) * m, h = (0.6 + R() * 1.6) * m; g.fillStyle = `rgba(${R() < 0.5 ? '30,30,32' : '92,88,82'},${0.35 + R() * 0.25})`; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(18,18,20,0.6)'; g.lineWidth = 3; g.strokeRect(x, y, w, h); }
    g.lineCap = 'round';
    for (let n = 0; n < 26; n++) { let x = (5 + R() * 14) * m, y = (0.5 + R() * 10) * m; g.strokeStyle = `rgba(16,16,18,${0.5 + R() * 0.3})`; g.lineWidth = 1.5 + R() * 2.5; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 8; s++) { x += (R() - 0.5) * 70; y += (R() - 0.3) * 40; g.lineTo(x, Math.min(SH - 6, Math.max(6, y))); } g.stroke(); }
    for (let n = 0; n < 16; n++) { const x = (6 + R() * 12) * m, y = (0.6 + R() * 10.6) * m, r = 14 + R() * 38, gr = g.createRadialGradient(x, y, 1, x, y, r); gr.addColorStop(0, `rgba(14,14,16,${0.35 + R() * 0.3})`); gr.addColorStop(1, 'rgba(14,14,16,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    // two long tyre-polished lanes and the faded centre line
    for (const lx of [9.2, 10.8, 13.2, 14.8]) { const gr = g.createLinearGradient((lx - 0.35) * m, 0, (lx + 0.35) * m, 0); gr.addColorStop(0, 'rgba(25,25,27,0)'); gr.addColorStop(0.5, 'rgba(25,25,27,0.22)'); gr.addColorStop(1, 'rgba(25,25,27,0)'); g.fillStyle = gr; g.fillRect((lx - 0.35) * m, 0, 0.7 * m, SH); }
    for (let y = 0; y < 12; y += 4) { g.fillStyle = 'rgba(214,180,60,0.5)'; g.fillRect(11.93 * m, (y + 0.5) * m, 0.14 * m, 2.2 * m); for (let n = 0; n < 40; n++) { g.fillStyle = 'rgba(85,82,78,0.8)'; g.fillRect(11.9 * m + R() * 0.2 * m, (y + 0.5 + R() * 2.2) * m, 2 + R() * 8, 2 + R() * 10); } }
    // sidewalks (x 3..6.3 and 17.7..21), gutters, kerbs; plain dirt-grey concrete outside
    for (const [a, b, kerb, dir] of [[0, 6.3, 6.3, 1], [17.7, 24, 17.7, -1]]) {
      g.fillStyle = '#a39c90'; g.fillRect(a * m, 0, (b - a) * m, SH);
      for (let n = 0; n < 9000; n++) { g.fillStyle = `rgba(${R() < 0.5 ? '50,44,36' : '255,250,240'},${0.04 + R() * 0.1})`; g.fillRect(a * m + R() * (b - a) * m, R() * SH, 1 + R() * 3, 1 + R() * 3); }
      g.strokeStyle = 'rgba(60,54,46,0.6)'; g.lineWidth = 2.5; for (let y = 0; y <= 12; y += 1.5) { g.beginPath(); g.moveTo(a * m, y * m); g.lineTo(b * m, y * m); g.stroke(); } for (let x = a; x <= b; x += 1.65) { g.beginPath(); g.moveTo(x * m, 0); g.lineTo(x * m, SH); g.stroke(); }
      for (let n = 0; n < 26; n++) { const x = (a + R() * (b - a)) * m, y = (0.5 + R() * 11) * m, r = 8 + R() * 44, gr = g.createRadialGradient(x, y, 1, x, y, r); gr.addColorStop(0, `rgba(48,40,32,${0.18 + R() * 0.22})`); gr.addColorStop(1, 'rgba(48,40,32,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
      for (let n = 0; n < 60; n++) { g.fillStyle = 'rgba(30,28,26,0.5)'; g.beginPath(); g.arc((a + R() * (b - a)) * m, R() * SH, 1.5 + R() * 2.5, 0, 6.3); g.fill(); }
      // kerb: faded yellow, chipped; gutter: dust and a damp line
      const kx = (kerb - (dir > 0 ? 0.2 : 0)) * m; g.fillStyle = '#b89a3a'; g.fillRect(kx, 0, 0.2 * m, SH); for (let n = 0; n < 90; n++) { g.fillStyle = R() < 0.6 ? '#8f8a80' : '#6e6a62'; g.fillRect(kx + R() * 0.2 * m - 3, R() * SH, 4 + R() * 12, 6 + R() * 40); }
      g.fillStyle = 'rgba(20,18,16,0.5)'; g.fillRect((kerb + (dir > 0 ? 0 : -0.035)) * m, 0, 0.035 * m, SH);
      const gx = kerb + (dir > 0 ? 0 : -1.5), gr = g.createLinearGradient(kerb * m, 0, (kerb + dir * 1.5) * m, 0); gr.addColorStop(0, 'rgba(170,146,112,0.75)'); gr.addColorStop(1, 'rgba(170,146,112,0)'); g.fillStyle = gr; g.fillRect(gx * m, 0, 1.5 * m, SH);
      for (let n = 0; n < 70; n++) { g.fillStyle = ['rgba(230,226,214,0.8)', 'rgba(60,50,40,0.7)', 'rgba(170,60,50,0.7)', 'rgba(60,90,140,0.7)'][Math.floor(R() * 4)]; g.save(); g.translate((kerb + dir * R() * R() * 1.6) * m, R() * SH); g.rotate(R() * 3); g.fillRect(0, 0, 3 + R() * 9, 2 + R() * 6); g.restore(); }
    }
    { const x = 14.2 * m, y = 7 * m; g.fillStyle = '#3a3836'; g.beginPath(); g.arc(x, y, 0.36 * m, 0, 6.3); g.fill(); g.strokeStyle = '#242322'; g.lineWidth = 3; for (const r of [0.34, 0.24, 0.12]) { g.beginPath(); g.arc(x, y, r * m, 0, 6.3); g.stroke(); } }
    const t = canvasTex(c); t.anisotropy = 8; return t;
  }), roughness: 0.93 });
}

function stripes(key, cols, { n = 8, dirt = 0.5 } = {}) {
  return cached('tj:str:' + key, () => { const S = 256, c = makeCanvas(S, S), g = c.getContext('2d'), R = lcg(key.length * 53 + 11);
    for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.fillRect(Math.round(i * S / n), 0, Math.ceil(S / n), S); }
    for (let i = 0; i < 500 * dirt; i++) { g.fillStyle = `rgba(${R() < 0.6 ? '50,40,30' : '255,250,240'},${0.03 + R() * 0.06})`; g.beginPath(); g.ellipse(R() * S, R() * S, 3 + R() * 22, 2 + R() * 10, R() * 3, 0, 6.3); g.fill(); }
    for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(0, R() * S, S, 1 + R() * 2); }
    return canvasTex(c); });
}
// papel picado: one long strip of cut tissue flags on a string
function papelMat(v) {
  return cached('tj:papel' + v, () => {
    const W = 2048, H = 128, c = makeCanvas(W, H), g = c.getContext('2d'), R = lcg(900 + v), COL = ['#d8407e', '#e8a81c', '#1f9f98', '#ece6d6', '#7440a0', '#de5a22', '#3f963a', '#2c68c4'], N = 30, fw = W / N;
    g.fillStyle = '#2a2622'; g.fillRect(0, 2, W, 3);
    for (let i = 0; i < N; i++) {
      const x = i * fw + 4, w = fw - 8, h = H - 14, col = COL[(i * 3 + v * 2 + Math.floor(R() * 2)) % COL.length];
      g.globalCompositeOperation = 'source-over'; g.fillStyle = col; g.fillRect(x, 4, w, h - 8);
      for (let s = 0; s < 4; s++) { g.beginPath(); g.arc(x + (s + 0.5) * w / 4, h - 4, w / 8, 0, Math.PI); g.fill(); }
      g.globalCompositeOperation = 'destination-out'; const p = Math.floor(R() * 3);
      const hole = (hx, hy, r, sh) => { g.beginPath(); if (sh === 0) g.arc(hx, hy, r, 0, 6.3); else { g.moveTo(hx, hy - r * 1.3); g.lineTo(hx + r, hy); g.lineTo(hx, hy + r * 1.3); g.lineTo(hx - r, hy); } g.fill(); };
      const cx = x + w / 2, cy = 4 + h * 0.46;
      if (p === 0) { for (let a = 0; a < 8; a++) hole(cx + Math.cos(a * 0.785) * w * 0.26, cy + Math.sin(a * 0.785) * h * 0.26, 4.5, 1); hole(cx, cy, 8, 0); }
      else if (p === 1) { for (let r = 0; r < 4; r++) for (let q = 0; q < 3; q++) hole(x + (q + 0.5 + (r % 2) * 0.25) * w / 3.3 + 2, 18 + r * h * 0.2, 4.5, (r + q) % 2); }
      else { hole(cx, cy, 10, 1); for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { hole(cx + dx * w * 0.28, cy + dy * h * 0.27, 5, 0); hole(cx + dx * w * 0.12, cy + dy * h * 0.36, 3, 1); } }
      for (let q = 0; q < 5; q++) hole(x + (q + 0.5) * w / 5, 12, 2.5, 0);
    }
    g.globalCompositeOperation = 'source-over';
    const t = canvasTex(c, { repeat: false }), m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }); m.userData.noShadow = true; return m;
  });
}

// shared dressing tools for a Kit: vertex-painted props, rods between two points, sagging lines
export function tools(k) {
  const paintM = cached('tj:paint', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const P = (geo, hex, x, y, z, ry = 0) => k.prop(paintM, vc(geo, hex), x, y, z, ry);
  const rod = (mat, p0, p1, r = 0.02, seg = 4) => { a.set(...p0); b.set(...p1); d.subVectors(b, a); const len = d.length(), g = new THREE.CylinderGeometry(r, r, len, seg, 1, true); q.setFromUnitVectors(UP, d.normalize()); g.applyQuaternion(q); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); k.add(mat, g); };
  const sagLine = (mat, p0, p1, sag, r = 0.014, n = 7, each = null) => { let p = p0; for (let i = 1; i <= n; i++) { const t = i / n, nx = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t - sag * 4 * t * (1 - t), p0[2] + (p1[2] - p0[2]) * t]; rod(mat, p, nx, r, 3); if (each && i < n) each(nx); p = nx; } };
  return { P, rod, sagLine, paintM };
}

export function tijuana(scene, seed, depth) {
  const k = new Kit(scene, { L: 44, W: 18, seed }), HW = k.W / 2;
  const paintM = cached('tj:paint', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const steel = metalMat('tj', 0x8a8e92, 0.55, 0.6), dark = stdMat('tj:dark', { color: 0x1b1a19, roughness: 0.8 });
  const poleM = stdMat('tj:pole', { map: plainTex('pole', '#4c3b2c', 128, (g, S, R) => { for (let n = 0; n < 40; n++) { g.fillStyle = `rgba(20,14,10,${0.1 + R() * 0.2})`; g.fillRect(R() * S, 0, 1 + R() * 3, S); } }), roughness: 0.95 });
  const trim = stdMat('tj:trim', { map: plainTex('trim', '#b9b0a0'), roughness: 0.9 });
  const lamina = stdMat('tj:lamina', { map: cached('tj:laminaT', () => { const S = 256, c = makeCanvas(S, S), g = c.getContext('2d'), R = lcg(5); for (let x = 0; x < S; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, '#6e7274'); gr.addColorStop(0.5, '#a9adae'); gr.addColorStop(1, '#6e7274'); g.fillStyle = gr; g.fillRect(x, 0, 16, S); } for (let n = 0; n < 70; n++) { g.fillStyle = `rgba(122,66,30,${0.12 + R() * 0.3})`; g.beginPath(); g.ellipse(R() * S, R() * S, 3 + R() * 22, 6 + R() * 40, 0, 0, 6.3); g.fill(); } return canvasTex(c); }), roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide });
  const TARP = [['#2c5c96', '#e6e1d4'], ['#b0342a', '#e6e1d4'], ['#2e6d8c', '#2a6686', '#33748f'], ['#d6a424', '#e6e1d4', '#3a7a48', '#e6e1d4'], ['#c8642a', '#e2d9c4']].map((c, i) => stdMat('tj:tarp' + i, { map: stripes('tarp' + i, c), roughness: 0.75, side: THREE.DoubleSide }));
  const CLOTH = [['#b8322c', '#e8e2d2', '#b8322c', '#d8cdb8'], ['#2f6a8a', '#e8e2d2', '#d8a826', '#e8e2d2'], ['#3f7a44', '#e8dcc0']].map((c, i) => stdMat('tj:cloth' + i, { map: stripes('cloth' + i, c, { n: 16 }), roughness: 0.85 }));
  const sarape = stdMat('tj:sarape', { map: stripes('sarape', ['#b8282a', '#e8a020', '#1f8f8a', '#f0e8d8', '#5a2f8a', '#2a2a2a', '#d8407e', '#3f963a', '#e8a020', '#b8282a', '#f0e8d8', '#2c68c4'], { n: 24, dirt: 0.2 }), roughness: 0.9, side: THREE.DoubleSide });
  const crateM = stdMat('tj:crate', { map: cached('tj:crateT', () => { const S = 256, c = makeCanvas(S, S), g = c.getContext('2d'), R = lcg(9); g.fillStyle = '#3a2a1c'; g.fillRect(0, 0, S, S); for (let y = 0; y < S; y += 43) { g.fillStyle = shade('#a8845a', 0.8 + R() * 0.3); g.fillRect(0, y + 3, S, 36); for (let n = 0; n < 30; n++) { g.fillStyle = `rgba(60,40,20,${0.08 + R() * 0.12})`; g.fillRect(R() * S, y + 3 + R() * 34, 10 + R() * 60, 1); } } g.fillStyle = '#8f6e48'; g.fillRect(0, 0, 26, S); g.fillRect(S - 26, 0, 26, S); return canvasTex(c); }), roughness: 0.9 });
  const bulb = glowMat('tjbulb', 0xffc470, 2.2), wire = dark;
  const P = (geo, hex, x, y, z, ry = 0) => k.prop(paintM, vc(geo, hex), x, y, z, ry);
  // a rod between two points
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const rod = (mat, a, b, r = 0.02, seg = 4) => { _a.set(...a); _b.set(...b); _d.subVectors(_b, _a); const len = _d.length(), g = new THREE.CylinderGeometry(r, r, len, seg, 1, true); _q.setFromUnitVectors(UP, _d.normalize()); g.applyQuaternion(_q); g.translate((_a.x + _b.x) / 2, (_a.y + _b.y) / 2, (_a.z + _b.z) / 2); k.add(mat, g); };
  const sagLine = (mat, a, b, sag, r = 0.014, n = 7, each = null) => { let p = a; for (let i = 1; i <= n; i++) { const t = i / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; rod(mat, p, q, r, 3); if (each && i < n) each(q); p = q; } };

  // ---- street
  { const g = new THREE.PlaneGeometry(24, k.L + 0.4); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * k.L / 12); k.prop(groundMat(), g, 0, 0, -k.L / 2); }

  // ---- buildings: a body block plus a painted shopfront sheet, cornice, slab ledges, awnings, AC, roof clutter
  let bi = seed % 6;
  // face: 'x' wall at x = X looking along -side; 'z' wall at z = Z looking along dirZ
  const sheet = (mi, len, H, off, place, v0 = 0) => { const g = new THREE.PlaneGeometry(len, H), uv = g.attributes.uv, nb = Math.max(1, Math.round(len / 4)); for (let i = 0; i < uv.count; i++) uv.setXY(i, (off + uv.getX(i) * nb) / 3, (v0 + uv.getY(i) * H) / FH); place(g); k.add(facadeMat(mi), g); };
  const awning = (side, z, w) => { const m = k.r() < 0.3 ? lamina : k.pick(TARP), g = new THREE.PlaneGeometry(1.35, w, 1, 1); g.rotateX(-Math.PI / 2); g.rotateZ(side * 0.3); k.prop(m, g, side * (HW - 0.66), 2.5, z); for (const dz of [-w / 2 + 0.05, w / 2 - 0.05]) rod(steel, [side * (HW - 0.02), 2.05, z + dz], [side * (HW - 1.28), 2.31, z + dz], 0.015); };
  const roofClutter = (x, y, z) => {
    const t = k.r();
    if (t < 0.5) { P(new THREE.CylinderGeometry(0.55, 0.6, 1.25, 12), '#1c1c1e', x, y + 1.0, z); P(new THREE.CylinderGeometry(0.2, 0.55, 0.18, 12), '#1c1c1e', x, y + 1.71, z); k.block(trim, x, y + 0.19, z, 1.3, 0.38, 1.3, { col: false }); }
    else if (t < 0.75) { const g = new THREE.SphereGeometry(0.45, 10, 5, 0, 6.283, 0, 1.1); g.rotateX(-0.9); P(g, '#b8b8b4', x, y + 0.9, z, k.r() * 6); rod(steel, [x, y, z], [x, y + 0.9, z], 0.03); }
    else for (let i = 0; i < 5; i++) rod(dark, [x + (i - 2) * 0.5, y, z], [x + (i - 2) * 0.5 + k.range(-0.06, 0.06), y + k.range(0.7, 1.3), z], 0.012, 3);
  };
  const building = (side, z0, len, floors, frontRow = true, xIn = HW, y0 = 0) => {
    const mi = bi++ % 6, H = G0 + FL * (floors - 1) + (floors === 3 ? 0.4 : 0), raw = (mi === 1 || mi === 4) && floors === 3, top = y0 + H + (floors === 3 ? 0 : 0.45), zc = z0 + len / 2, dep = frontRow ? 5 : 8;
    k.block(wallMat(mi), side * (xIn + dep / 2), top / 2, zc, dep, top, len, { kind: 'bound', uv: 4, col: frontRow });
    sheet(mi, len, H, Math.floor(k.r() * 3), (g) => { g.rotateY(-side * Math.PI / 2); g.translate(side * (xIn - 0.02), y0 + H / 2, zc); });
    if (!raw) k.block(trim, side * (xIn - 0.07), top - 0.14, zc, 0.3, 0.28, len + 0.04, { col: false });
    for (let f = 1; f < floors; f++) k.block(trim, side * (xIn - 0.06), y0 + G0 + (f - 1) * FL, zc, 0.24, 0.16, len, { col: false });
    if (raw) for (let z = z0 + 0.2; z < z0 + len; z += 4) for (let j = 0; j < 4; j++) rod(dark, [side * (xIn + 0.1 + (j % 2) * 0.2), top, z + (j > 1 ? 0.2 : 0)], [side * (xIn + 0.1 + (j % 2) * 0.2) + k.range(-0.05, 0.05), top + k.range(0.6, 1.2), z + (j > 1 ? 0.2 : 0)], 0.012, 3);
    else if (k.r() < 0.75) roofClutter(side * (xIn + k.range(1, 2.4)), top, zc + k.range(-len / 3, len / 3));
    if (!frontRow) return;
    for (let z = z0; z < z0 + len - 3.9; z += 4) if (k.r() < 0.62) awning(side, z + 2, 3.5);
    // a balcony, AC boxes and a blade sign hung off the wall
    if (floors > 1 && k.r() < 0.6) { const bz = z0 + 2 + 4 * Math.floor(k.r() * Math.round(len / 4)), by = G0 + 0.02; if (bz < z0 + len - 1) { k.block(trim, side * (HW - 0.4), by, bz, 0.8, 0.12, 2.6, { col: false }); rod(dark, [side * (HW - 0.78), by + 0.95, bz - 1.28], [side * (HW - 0.78), by + 0.95, bz + 1.28], 0.02); for (let j = 0; j <= 12; j++) rod(dark, [side * (HW - 0.78), by, bz - 1.28 + j * 0.2133], [side * (HW - 0.78), by + 0.95, bz - 1.28 + j * 0.2133], 0.01, 3); for (const e of [-1.28, 1.28]) rod(dark, [side * (HW - 0.78), by + 0.95, bz + e], [side * HW, by + 0.95, bz + e], 0.02); if (k.r() < 0.6) { const lg = new THREE.PlaneGeometry(1.3, 0.8); lg.rotateY(side * Math.PI / 2); k.prop(sarape, lg, side * (HW - 0.82), by + 0.6, bz + k.range(-0.5, 0.5)); } } }
    if (floors > 1) for (let n = 0; n < 2; n++) if (k.r() < 0.5) { const az = z0 + k.range(0.6, len - 0.6), ay = G0 + 0.5 + Math.floor(k.r() * (floors - 1)) * FL; P(box(0.4, 0.46, 0.72), '#cfcdc5', side * (HW - 0.2), ay, az); P(box(0.02, 0.34, 0.56), '#5a5a58', side * (HW - 0.41), ay, az); }
    if (k.r() < 0.55) { const s = SHOPS[Math.floor(k.r() * SHOPS.length)], sz = z0 + k.range(0.5, len - 0.5); signBoard(k, s[0], side * (HW - 0.85), 4.2 + k.range(0, 0.8), sz, 1.5, 0.62, 0, { fg: s[1], bg: s[2], font: '400 96px Anton, Impact, sans-serif', both: true }); rod(steel, [side * HW, 4.9, sz], [side * (HW - 1.5), 4.9, sz], 0.02); }
  };
  const fence = (side, z0, len) => { const h = k.range(2.5, 3.0); k.block(lamina, side * (HW + 0.15), h / 2, z0 + len / 2, 0.3, h, len, { kind: 'bound', cmat: 'metal', uv: 2 }); k.block(dark, side * (HW + 0.6), 0.5, z0 + len / 2, 0.6, 1, len, { kind: 'bound' }); };
  const run = (side, z0, z1) => {
    let z = z0;
    while (z1 - z >= 4) { const fit = Math.floor((z1 - z) / 4), n = Math.min(fit, k.pick([1, 2, 2, 3])); building(side, z, n * 4, k.pick([1, 2, 2, 2, 3])); z += n * 4; }
    if (z1 - z > 0.05) fence(side, z, z1 - z);
  };
  for (const side of [-1, 1]) {
    k.sideWall(side, alcoveZs(k, 2), (z0, z1) => run(side, z0, z1), { dark: stdMat('tj:alc', { color: 0x0f0d0b, roughness: 1 }) });
    // the row behind, stepping up the hill
    for (let z = -k.L - 14; z < 12;) { const len = k.pick([8, 12, 12]); building(side, z, len, 3, false, HW + 5.2, k.range(0.5, 5)); z += len + k.range(0, 3); }
  }
  // lintel beams over the spawn doorways, with a rolled-up shutter box
  for (const a of k.alcoves) { k.block(trim, a.X + a.side * 0.1, 2.75, a.zc, 0.5, 0.7, 2.6, { col: false }); k.block(lamina, a.X - a.side * 0.12, 2.52, a.zc, 0.24, 0.3, 2.2, { col: false, uv: 1 }); }
  // the two ends: buildings across the street with the stair door in the middle
  for (const z of [0, -k.L]) {
    const dir = z === 0 ? 1 : -1, floors = z === 0 ? 2 : 1, mi0 = bi; bi += 2;
    const H = G0 + FL * (floors - 1), top = H + 0.45;
    k.endWall(z, (x0, x1) => {
      const mi = (mi0 + (x0 < 0 ? 0 : 1)) % 6, len = x1 - x0, xc = (x0 + x1) / 2;
      k.block(wallMat(mi), xc, top / 2, z + dir * 2.5, len, top, 5, { kind: 'bound', uv: 4 });
      sheet(mi, len, H, x0 < 0 ? 0 : 1, (g) => { if (dir > 0) g.rotateY(Math.PI); g.translate(xc, H / 2, z - dir * 0.02); });
      k.block(trim, xc, top - 0.14, z - dir * 0.07, len + 0.04, 0.28, 0.3, { col: false });
      for (let f = 1; f < floors; f++) k.block(trim, xc, G0 + (f - 1) * FL, z - dir * 0.06, len, 0.16, 0.24, { col: false });
      roofClutter(xc + k.range(-2, 2), top, z + dir * k.range(1, 2.5));
    }, () => { k.block(trim, 0, (top + VEST.h) / 2 + 0.2, z + dir * 2.5, VEST.door, top - VEST.h - 0.4, 5, { col: false }); });
    signBoard(k, z === 0 ? 'ESTACIONAMIENTO' : 'HOTEL  ·  CUARTOS', 0, VEST.h + 0.42, z - dir * 0.05, 3.4, 0.6, dir > 0 ? Math.PI : 0, { fg: z === 0 ? '#f2d24a' : '#fff4d8', bg: z === 0 ? '#20324a' : '#7a1c1c', font: '400 96px Anton, Impact, sans-serif', glow: 0.25 });
  }
  k.vestibule('in'); k.vestibule('out');

  // ---- timber power poles down both kerbs, three conductors and a mess of drops
  const poles = { [-1]: [], 1: [] };
  for (const side of [-1, 1]) for (let z = side < 0 ? -5 : -12; z > -k.L + 2; z -= 14) {
    let pz = z; for (let t = 0; t < 6 && !k.clearOf(side * (HW - 0.55), pz, 0.5); t++) pz -= 1.2;
    const x = side * (HW - 0.55), h = 9.2 + k.range(-0.4, 0.4), lean = k.range(-0.03, 0.03);
    const g = new THREE.CylinderGeometry(0.1, 0.15, h, 7); g.translate(0, h / 2, 0); g.rotateX(lean); k.prop(poleM, g, x, 0, pz);
    k.col.add([x - 0.15, 0, pz - 0.15], [x + 0.15, 4, pz + 0.15], { kind: 'pole', mat: 'wood', small: true }); k.claim(x, pz, 0.5);
    k.block(poleM, x, h - 0.5, pz, 1.9, 0.11, 0.11, { col: false }); k.block(poleM, x, h - 1.3, pz, 1.3, 0.09, 0.09, { col: false });
    if (k.r() < 0.5) { P(new THREE.CylinderGeometry(0.28, 0.28, 0.8, 10), '#7c8286', x - side * 0.42, h - 2.0, pz); }
    { const lg = new THREE.SphereGeometry(0.16, 8, 6); k.prop(bulb, lg, x - side * 1.15, h - 2.9, pz); rod(steel, [x, h - 2.6, pz], [x - side * 1.15, h - 2.75, pz], 0.025); }
    poles[side].push([x, h, pz]);
  }
  for (const side of [-1, 1]) {
    const list = [[side * (HW - 0.55), 9.2, 16], ...poles[side], [side * (HW - 0.55), 9.2, -k.L - 34]];
    for (let i = 0; i < list.length - 1; i++) { const [x0, h0, z0] = list[i], [x1, h1, z1] = list[i + 1]; for (const dx of [-0.9, 0, 0.9]) sagLine(wire, [x0 + dx, h0 - 0.42, z0], [x1 + dx, h1 - 0.42, z1], 0.55 + k.r() * 0.3, 0.012, 6); sagLine(wire, [x0 - 0.5, h0 - 1.25, z0], [x1 + 0.5, h1 - 1.25, z1], 0.9, 0.018, 6); }
    for (const [x, h, z] of poles[side]) for (let n = 0; n < 3; n++) sagLine(wire, [x, h - 1.3 - n * 0.3, z], [-side * (HW + 0.2), k.range(4.5, 8.5), z + k.range(-9, 9)], k.range(0.5, 1.1), 0.01, 6);
  }
  // strings of bare bulbs and papel picado across the street
  for (const z of [-8.5, -21.5, -34.5]) sagLine(wire, [-HW, 6.1, z], [HW, 6.1, z + 1.5], 0.9, 0.008, 18, (q) => k.prop(bulb, new THREE.SphereGeometry(0.055, 6, 4), q[0], q[1] - 0.07, q[2]));
  [-4.5, -12, -16.5, -25.5, -29.5, -38, -41.5].forEach((z, i) => { const w = k.W + 0.4, g = new THREE.PlaneGeometry(w, 0.58, 20, 1), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const u = p.getX(j) / w + 0.5; p.setY(j, p.getY(j) - 0.55 * 4 * u * (1 - u)); p.setZ(j, Math.sin(u * 9 + i) * 0.06); } if (i % 2) { const uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setX(j, 1 - uv.getX(j)); } g.computeVertexNormals(); k.prop(papelMat(i % 2), g, 0, 5.35 + (i % 3) * 0.25, z); });

  // ---- market stalls: pipe frame, sagging tarp, clothed table you can vault, goods, a hand-lettered board
  const FRUIT = ['#de8a1c', '#6c9a2a', '#b42a1c', '#dcae30', '#39491f', '#c8d048', '#7a2a5a'];
  const pile = (cx, y, cz, w, d, hex, r = 0.075) => { for (let ly = 0; ly < 2; ly++) for (let ix = 0; ix < Math.floor(w / (r * 2)) - ly; ix++) for (let iz = 0; iz < Math.floor(d / (r * 2)) - ly; iz++) { const g = new THREE.IcosahedronGeometry(r * k.range(0.9, 1.08), 1); P(g, hex, cx - w / 2 + r + ix * r * 2 + ly * r + k.range(-0.01, 0.01), y + r + ly * r * 1.5, cz - d / 2 + r + iz * r * 2 + ly * r); } };
  const pot = (x, y, z, s, hex) => { const g = new THREE.SphereGeometry(0.16 * s, 10, 7); g.scale(1, 0.95, 1); P(g, hex, x, y + 0.14 * s, z); P(new THREE.CylinderGeometry(0.1 * s, 0.075 * s, 0.09 * s, 10, 1, true), hex, x, y + 0.3 * s, z); };
  const pinata = (x, y, z, hex, hex2) => { P(new THREE.SphereGeometry(0.19, 10, 8), hex, x, y, z); for (let j = 0; j < 6; j++) { const g = new THREE.ConeGeometry(0.085, 0.36, 8); g.translate(0, 0.33, 0); if (j < 5) { g.rotateZ(j * 1.2566); } else g.rotateX(Math.PI / 2); P(g, j % 2 ? hex2 : hex, x, y, z, k.r() * 0.6); } rod(dark, [x, y + 0.2, z], [x, y + 0.55, z], 0.006, 3); };
  const BOARD = [['FRUTA FRESCA', '#fff4d8', '#3a7a2a'], ['ARTESANÍAS', '#f6e7c0', '#7a3a1c'], ['SARAPES', '#f2d24a', '#1f4f7a'], ['PIÑATAS', '#ffffff', '#b8286a'], ['TACOS AL PASTOR', '#fff4d8', '#a8241a']];
  k.scatter(7, 2.0, (x, z, i) => {
    const type = (i + seed) % 5, hb = 2.55, hf = 2.3, tm = TARP[(i + seed) % TARP.length];
    for (const [dx, dz, h] of [[-1.45, -1.1, hb], [1.45, -1.1, hb], [-1.45, 1.1, hf], [1.45, 1.1, hf]]) { rod(steel, [x + dx, 0, z + dz], [x + dx, h, z + dz], 0.025, 6); k.col.add([x + dx - 0.04, 0, z + dz - 0.04], [x + dx + 0.04, h, z + dz + 0.04], { kind: 'pole', mat: 'metal', small: true }); }
    for (const dz of [-1.1, 1.1]) rod(steel, [x - 1.45, dz < 0 ? hb : hf, z + dz], [x + 1.45, dz < 0 ? hb : hf, z + dz], 0.02); for (const dx of [-1.45, 1.45]) rod(steel, [x + dx, hb, z - 1.1], [x + dx, hf, z + 1.1], 0.02);
    { const g = new THREE.PlaneGeometry(3.3, 2.6, 6, 5); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let j = 0; j < p.count; j++) { const u = p.getX(j) / 1.65, v = p.getZ(j) / 1.3; p.setY(j, (hb + hf) / 2 + 0.03 - v * (hb - hf) / 2 - 0.16 * (1 - u * u) * (1 - v * v)); } g.computeVertexNormals(); k.prop(tm, g, x, 0, z); const vg = new THREE.PlaneGeometry(3.3, 0.24); k.prop(tm, vg, x, hf - 0.1, z + 1.3); }
    k.block(CLOTH[i % CLOTH.length], x, 0.42, z, 2.4, 0.84, 1.1, { kind: 'cover', cmat: 'wood', uv: 1.1 });
    k.prop(bulb, new THREE.SphereGeometry(0.06, 6, 4), x, 2.0, z); rod(dark, [x, 2.06, z], [x, 2.3, z], 0.006, 3);
    const b = BOARD[type]; signBoard(k, b[0], x, hf - 0.36, z + 1.13, 2.0, 0.36, 0, { fg: b[1], bg: b[2], font: '400 96px Anton, Impact, sans-serif', both: true });
    const ty = 0.84;
    if (type === 0) { for (let j = 0; j < 3; j++) { const cx = x - 0.8 + j * 0.8; k.block(crateM, cx, ty + 0.07, z, 0.7, 0.14, 0.82, { col: false, uv: 0.7 }); pile(cx, ty + 0.13, z, 0.62, 0.74, FRUIT[(i + j * 2 + seed) % FRUIT.length]); } k.block(crateM, x + 1.75, 0.2, z + 0.3, 0.6, 0.4, 0.45, { col: false, uv: 0.6 }); pile(x + 1.75, 0.38, z + 0.3, 0.5, 0.36, FRUIT[(i + 3) % FRUIT.length], 0.085); }
    else if (type === 1) { const PC = ['#a4562c', '#2a4c94', '#e4dece', '#b8642e', '#d0a028', '#8a4020']; for (let j = 0; j < 9; j++) pot(x - 1.0 + (j % 5) * 0.5 + k.range(-0.05, 0.05), ty, z + (j < 5 ? -0.22 : 0.24), k.range(0.75, 1.25), PC[j % PC.length]); for (let j = 0; j < 3; j++) pot(x - 1.9 - (j % 2) * 0.1, 0, z - 0.5 + j * 0.55, 2.1 + j * 0.3, PC[(j * 3) % PC.length]); }
    else if (type === 2) { for (let j = 0; j < 4; j++) { const g = new THREE.PlaneGeometry(0.62, 1.35); const uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setX(q, uv.getX(q) * 0.5 + j * 0.23); k.prop(sarape, g, x - 1.05 + j * 0.7, hb - 0.72, z - 1.06); } for (let j = 0; j < 4; j++) for (let s = 0; s < 2 + (j % 2); s++) { const g = box(0.48, 0.07, 0.36, 0.9); k.prop(sarape, g, x - 0.9 + j * 0.6, ty + 0.04 + s * 0.072, z + 0.05, k.range(-0.1, 0.1) + (s % 2) * Math.PI / 2 * 0); } }
    else if (type === 3) { const PN = [['#d8407e', '#e8a81c'], ['#1f9f98', '#ece6d6'], ['#e8a81c', '#2c68c4'], ['#7440a0', '#de5a22'], ['#3f963a', '#d8407e']]; for (let j = 0; j < 5; j++) { const c = PN[(j + i) % PN.length]; pinata(x - 1.1 + j * 0.55, hf - 0.62 - (j % 2) * 0.2, z + (j % 2 ? 0.75 : -0.5), c[0], c[1]); } for (let j = 0; j < 7; j++) P(new THREE.SphereGeometry(k.range(0.07, 0.11), 8, 6), GOODS[(j + i) % GOODS.length], x - 0.95 + j * 0.32, ty + 0.1, z + k.range(-0.3, 0.3)); }
    else { P(box(1.1, 0.05, 0.8), '#232326', x - 0.5, ty + 0.03, z); const sx = x + 0.7; rod(steel, [sx, ty, z], [sx, ty + 0.95, z], 0.012); P(new THREE.CylinderGeometry(0.2, 0.11, 0.52, 10), '#8f3a1c', sx, ty + 0.44, z); P(new THREE.CylinderGeometry(0.09, 0.11, 0.1, 8), '#d8b030', sx, ty + 0.76, z); P(box(0.34, 0.5, 0.04), '#b8b8b8', sx + 0.02, ty + 0.4, z - 0.3); for (let j = 0; j < 4; j++) { P(new THREE.CylinderGeometry(0.1, 0.075, 0.08, 10), '#d8d4c8', x - 0.9 + j * 0.27, ty + 0.1, z + 0.36); P(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 10), ['#a8281c', '#4f8a2a', '#e8e0d0', '#6a3a1c'][j], x - 0.9 + j * 0.27, ty + 0.14, z + 0.36); } for (let j = 0; j < 6; j++) P(new THREE.CylinderGeometry(0.07, 0.07, 0.012, 8), '#d8b070', x - 0.85 + (j % 3) * 0.22, ty + 0.07, z - 0.2 + Math.floor(j / 3) * 0.2); }
  });
  car(k, -HW + 3.3, -k.L * 0.72, 0, 0); car(k, HW - 3.3, -k.L * 0.28, Math.PI, 2);
  // cover: slat crates, beer crates, tyres stacked outside the llantera
  k.scatter(6, 0.7, (x, z, i) => {
    const t = (i + seed) % 3;
    if (t === 0) { k.block(crateM, x, 0.3, z, 0.9, 0.6, 0.9, { col: false, uv: 0.9 }); const g = box(0.7, 0.3, 0.7, 0.9); k.prop(crateM, g, x, 0.75, z, k.range(-0.4, 0.4)); }
    else if (t === 1) { for (let j = 0; j < 3; j++) for (const [dx, dz] of [[-0.23, -0.23], [0.23, -0.23], [-0.23, 0.23], [0.23, 0.23]]) { P(box(0.43, 0.25, 0.43), (j + (dx > 0 ? 1 : 0)) % 2 ? '#c8a020' : '#a8261c', x + dx, 0.13 + j * 0.265, z + dz); } }
    else for (const dx of [-0.24, 0.24]) for (let j = 0; j < (dx < 0 ? 4 : 3); j++) { const g = new THREE.TorusGeometry(0.3, 0.115, 6, 14); g.rotateX(Math.PI / 2); P(g, '#161617', x + dx + k.range(-0.03, 0.03), 0.115 + j * 0.225, z + (dx < 0 ? -0.1 : 0.12)); }
    k.col.add([x - 0.45, 0, z - 0.45], [x + 0.45, 0.8, z + 0.45], { kind: 'cover', mat: t === 0 ? 'wood' : 'metal' });
  });
  // kerbside clutter: sacks, buckets, a hand truck, crushed boxes (no colliders, all under knee height against the walls)
  for (let n = 0; n < 16; n++) { const side = n % 2 ? 1 : -1, x = side * (HW - k.range(0.3, 0.7)), z = -k.range(2, k.L - 2); if (!k.clearOf(x, z, 0.3)) continue; const t = k.r(); if (t < 0.4) { const g = new THREE.SphereGeometry(0.3, 8, 6); g.scale(1, 0.55, 0.7); P(g, k.pick(['#c8b890', '#b0a078', '#d8d0b8']), x, 0.16, z, k.r() * 3); } else if (t < 0.7) P(new THREE.CylinderGeometry(0.17, 0.14, 0.34, 10), k.pick(['#2c5c96', '#b0342a', '#e6e1d4', '#3a7a48']), x, 0.17, z); else { const g = box(0.5, 0.06, 0.4); P(g, '#a88a5a', x, 0.03, z, k.r() * 3); } }

  // ---- the fireworks stall: the set piece
  const fz = -k.L * 0.58, fx = k.r() < 0.5 ? -3.5 : 3.5;
  k.drumCluster(fx, fz, 6); k.drumCluster(-fx, -k.L * 0.3, 2);
  { for (const [dx, dz] of [[-1.6, -0.9], [1.6, -0.9], [-1.6, 1.6], [1.6, 1.6]]) rod(steel, [fx + dx, 0, fz + dz], [fx + dx, 2.6, fz + dz], 0.025, 6);
    const g = new THREE.PlaneGeometry(3.5, 2.8, 6, 5); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let j = 0; j < p.count; j++) { const u = p.getX(j) / 1.75, v = p.getZ(j) / 1.4; p.setY(j, 2.62 - 0.14 * (1 - u * u) * (1 - v * v)); } g.computeVertexNormals(); k.prop(TARP[1], g, fx, 0, fz + 0.35);
    signBoard(k, 'COHETES', fx, 2.3, fz + 1.62, 2.8, 0.6, 0, { fg: '#f2d24a', bg: '#8a1414', font: '400 96px Anton, Impact, sans-serif', sub: 'FUEGOS ARTIFICIALES', glow: 0.35, both: true });
    for (let j = 0; j < 12; j++) { const rx = fx - 1.3 + (j % 6) * 0.52, rz = fz - 0.75 - Math.floor(j / 6) * 0.25; P(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6), GOODS[j % GOODS.length], rx, 1.5, rz); const cg = new THREE.ConeGeometry(0.05, 0.14, 6); P(cg, '#e8e0d0', rx, 1.82, rz); rod(crateM, [rx, 0.6, rz], [rx, 1.3, rz], 0.008, 3); }
    k.block(crateM, fx, 0.3, fz - 0.85, 3.0, 0.6, 0.5, { col: false, uv: 0.9 }); }

  // ---- beyond the street: the steel arch over the avenue, house-covered hills, the big flag, palms
  { const TF = '400 96px Anton, Impact, sans-serif';
    const arch = cached('tj:arch', () => new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.85, roughness: 0.3 })), az = -k.L - 52, pts = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24 * 2 - 1; pts.push(new THREE.Vector3(t * 30, 60 * (1 - t * t), 0)); }
    k.prop(arch, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.7, 8), 0, 0, az);
    for (let i = 2; i < 23; i++) { const p = pts[i]; if (p.y < 22) continue; k.prop(arch, new THREE.CylinderGeometry(0.035, 0.035, p.y - 20.6, 4), p.x * 0.42, 20.6 + (p.y - 20.6) / 2, az); }
    signBoard(k, 'TIJUANA', 0, 17.6, az, 15, 3.6, 0, { fg: '#f4f0e6', bg: '#14161a', font: TF, sub: 'BIENVENIDOS', glow: 0.5 });
    hills(k, 'tj2', { cz: -k.L / 2, y0: -6, r: 520, h: 170, seed: 3, a0: 0, a1: Math.PI * 2, paint: (g, W, H, R) => {
      const f = ridge(R), f2 = ridge(R);
      for (const [fn, col, off] of [[f, 'rgba(176,150,120,0.95)', 0.02], [f2, 'rgba(150,122,94,1)', 0.26]]) { g.fillStyle = col; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 8) g.lineTo(x, H * (0.2 + off + fn(x / W) * 0.45)); g.lineTo(W, H); g.fill(); }
      for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(86,96,62,${0.2 + R() * 0.3})`; g.beginPath(); g.ellipse(R() * W, H * (0.5 + R() * 0.5), 4 + R() * 14, 2 + R() * 5, 0, 0, 6.3); g.fill(); }
      const PAL = ['#ddd2bc', '#c8927a', '#8fa8b4', '#d4b870', '#b8c4a0', '#e6e4dc', '#c07a80', '#a8a0b8', '#9a9690'];
      for (let i = 0; i < 4200; i++) { const x = R() * W, y = H * (0.46 + R() * 0.54); if (y < H * (0.48 + f2(x / W) * 0.45)) continue; g.fillStyle = PAL[R() * PAL.length | 0]; const w = 2.5 + R() * 4.5, h = 2 + R() * 3; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(40,30,24,0.55)'; g.fillRect(x + 1, y + 1, 1.3, 1.3); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y + h, w, 1); }
    } });
    { const px = 44, pz = -k.L - 30; k.prop(arch, new THREE.CylinderGeometry(0.3, 0.55, 58, 8), px, 29, pz);
      const flagM = cached('tj:flag', () => { const c = makeCanvas(512, 288), g = c.getContext('2d'); ['#0f6a3c', '#f0eee6', '#b8241c'].forEach((col, i) => { g.fillStyle = col; g.fillRect(i * 171, 0, 171, 288); }); g.fillStyle = '#7a5a2a'; g.beginPath(); g.ellipse(256, 144, 34, 30, 0, 0, 6.3); g.fill(); g.fillStyle = '#4a6a2a'; g.beginPath(); g.ellipse(256, 168, 40, 12, 0, 0, 3.15); g.fill(); for (let x = 0; x < 512; x += 64) { const gr = g.createLinearGradient(x, 0, x + 64, 0); gr.addColorStop(0, 'rgba(0,0,0,0.18)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.06)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)'); g.fillStyle = gr; g.fillRect(x, 0, 64, 288); } const m = new THREE.MeshStandardMaterial({ map: canvasTex(c, { repeat: false }), roughness: 0.8, side: THREE.DoubleSide }); m.userData.noShadow = true; return m; });
      const fg = new THREE.PlaneGeometry(15, 8.4, 14, 4), p = fg.attributes.position; for (let j = 0; j < p.count; j++) { const u = p.getX(j) / 15 + 0.5; p.setZ(j, Math.sin(u * 7) * 0.7 * u); p.setY(j, p.getY(j) - u * u * 1.6); } fg.computeVertexNormals(); k.prop(flagM, fg, px + 7.8, 53, pz); }
    // the avenue carries on past the end: more blocks either side of the arch
    for (const side of [-1, 1]) for (let j = 0; j < 4; j++) building(side, -k.L - 16 - j * 13 - 12, 12, 3, false, 11 + j * 2.5, k.range(0, 3));
    for (const [x, z] of [[-HW - 15, -8], [HW + 15.5, -19], [-HW - 16, -31], [HW + 15, -40], [-7, -k.L - 9], [8, -k.L - 12], [-13, -k.L - 24], [14, -k.L - 22]]) palm(k, x, 0, z, k.range(15, 19), (x * 31 + z) | 0);
  }
  finishAlcoves(k);
  k.meta = { id: 'tijuana', title: 'TIJUANA', sub: '15:40  ·  MERCADO', look: 'noon', dusk: 0.05, sunElev: 44, sunAz: [-0.62, 0.78], light: { hemi: 1.15, fogNear: 60, fogFar: 520 }, setpiece: { kind: 'fireworks', x: fx, z: fz }, music: 0.95 };
  return k.finish();
}
