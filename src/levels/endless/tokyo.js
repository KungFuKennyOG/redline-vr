import * as THREE from 'three';
import { box } from '../../geom.js';
import { makeCanvas, canvasTex } from '../../textures.js';
import { Kit, VEST, cached, stdMat, metalMat, glowMat } from './kit.js';
import { signBoard } from './landmarks.js';
import { car, alcoveZs, finishAlcoves, cityRing } from './worlds.js';
import { lcg, shade, tools } from './tijuana.js';

// =====================================================================================
//  TOKYO, a drinking alley under the railway at 23:40.
//  Mixed-tenant buildings painted bay by bay with their own light (izakaya slats and paper
//  doors, a bright all-night shop, shutters, tenant sign panels, lit and dark windows),
//  blade signs and paper lanterns hung off every wall, vending machines, concrete poles and
//  wires, and a steel viaduct across the roofs that a train crosses every few seconds.
// =====================================================================================
const TW = 12, TH = 12.4, TG = 3.4, TF = 3.0;
const JP = '"Noto Sans CJK JP", "Noto Sans JP", "Hiragino Sans", "Yu Gothic", "Noto Sans CJK SC", sans-serif';
const TENANTS = [['居酒屋', '#fff2d0', '#8a1a14'], ['ラーメン', '#ffe24a', '#b0201a'], ['焼鳥', '#1a1a1a', '#f2c230'], ['カラオケ', '#ffffff', '#c0287a'], ['麻雀', '#ffffff', '#1c6a3a'], ['スナック', '#ffd0e8', '#3a1c5a'],
  ['寿司', '#1a1a1a', '#f0ece0'], ['酒', '#f0ece0', '#1c2c5a'], ['バー', '#7ae0ff', '#10131c'], ['喫茶', '#f6e7c0', '#5a3418'], ['薬', '#ffffff', '#c8281c'], ['ホテル', '#ffffff', '#2a4a9a'],
  ['たばこ', '#ffffff', '#a8241a'], ['大衆酒場', '#ffe24a', '#16171a'], ['ゲーム', '#16171a', '#3ad0e0'], ['餃子', '#ffffff', '#d8601a'], ['串カツ', '#fff2d0', '#3a2a1a'], ['質', '#ffe24a', '#1c1c8a']];
const WALLT = ['#8a8478', '#4c3e36', '#6c6e70', '#9c9c96'];
const LITC = ['#ffd9a0', '#cfe6ff', '#c8ffd8', '#ffe8c0', '#ff9ac8', '#fff4dc'];
function sheet(i) {
  return cached('tk2:sheet' + i, () => {
    const S = 1024, ca = makeCanvas(S, S), A = ca.getContext('2d'), ce = makeCanvas(S, S), E = ce.getContext('2d'), R = lcg(301 + i * 23), wall = WALLT[i % WALLT.length];
    for (const g of [A, E]) g.scale(S / TW, S / TH);
    E.fillStyle = '#000'; E.fillRect(0, 0, TW, TH);
    const rect = (col, x, y, w, h) => { A.fillStyle = col; A.fillRect(x, TH - y - h, w, h); };
    const lit = (col, x, y, w, h, a = 1) => { A.fillStyle = col; A.fillRect(x, TH - y - h, w, h); E.globalAlpha = a; E.fillStyle = col; E.fillRect(x, TH - y - h, w, h); E.globalAlpha = 1; };
    const dim = (x, y, w, h, a) => { E.fillStyle = `rgba(0,0,0,${a})`; E.fillRect(x, TH - y - h, w, h); A.fillStyle = `rgba(0,0,0,${a * 0.8})`; A.fillRect(x, TH - y - h, w, h); };
    const text = (str, x, y, size, col, { maxW = 0, glow = 0, vertical = false } = {}) => {
      for (const g of glow ? [A, E] : [A]) { g.save(); g.translate(x, TH - y); g.scale(0.01, 0.01); let fs = size * 100; g.font = `900 ${fs}px ${JP}`; if (!vertical) while (maxW && g.measureText(str).width > maxW * 100 && fs > 14) { fs -= 3; g.font = `900 ${fs}px ${JP}`; }
        g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; if (g === E) g.globalAlpha = glow; if (vertical) [...str].forEach((ch, n, a) => g.fillText(ch, 0, (n - (a.length - 1) / 2) * fs * 1.05)); else g.fillText(str, 0, 0); g.restore(); }
    };
    // ---- wall: small tile, grime, the odd repaired patch
    rect(wall, 0, 0, TW, TH);
    for (let n = 0; n < 700; n++) { A.fillStyle = `rgba(${R() < 0.6 ? '10,10,14' : '255,250,240'},${0.02 + R() * 0.05})`; A.beginPath(); A.ellipse(R() * TW, R() * TH, 0.1 + R() * 0.8, 0.08 + R() * 0.5, R() * 3, 0, 6.3); A.fill(); }
    if (i !== 2) { A.fillStyle = 'rgba(20,18,16,0.22)'; for (let y = 0; y < TH; y += 0.075) A.fillRect(0, y, TW, 0.012); for (let x = 0; x < TW; x += 0.15) A.fillRect(x, 0, 0.012, TH); }
    else { A.fillStyle = 'rgba(20,18,16,0.3)'; for (let y = 0; y < TH; y += 1.0) A.fillRect(0, y, TW, 0.02); for (let x = 0; x < TW; x += 2) A.fillRect(x, 0, 0.02, TH); }
    for (let f = 0; f < 4; f++) { const y = TG + f * TF; rect(shade(wall, 0.7), 0, y - 0.12, TW, 0.24); rect('rgba(0,0,0,0.35)', 0, y - 0.18, TW, 0.06); }
    for (let n = 0; n < 60; n++) { const x = R() * TW, y0 = TG + Math.floor(R() * 4) * TF - 0.15, len = 0.3 + R() * R() * 2.4, gr = A.createLinearGradient(0, TH - y0, 0, TH - y0 + len); gr.addColorStop(0, `rgba(12,12,14,${0.15 + R() * 0.2})`); gr.addColorStop(1, 'rgba(12,12,14,0)'); A.fillStyle = gr; A.fillRect(x, TH - y0, 0.03 + R() * 0.1, len); }
    // ---- upper floors
    const windowBand = (x0, y0) => {
      const on = R() < 0.5, col = LITC[Math.floor(R() * LITC.length)], w = 3.3, h = 1.45, x = x0 + 0.35, y = y0 + 0.95;
      rect('#1a1b1e', x - 0.06, y - 0.06, w + 0.12, h + 0.12);
      if (on) { lit(col, x, y, w, h, 0.62); if (R() < 0.6) { for (let yy = y; yy < y + h * (0.3 + R() * 0.7); yy += 0.06) dim(x, y + h - (yy - y) - 0.03, w, 0.022, 0.35); } for (let n = 0; n < 5; n++) dim(x + R() * w * 0.9, y, 0.1 + R() * 0.3, 0.15 + R() * 0.5, 0.55); }
      else { const gr = A.createLinearGradient(0, TH - y - h, 0, TH - y); gr.addColorStop(0, '#2a323c'); gr.addColorStop(1, '#0c0e12'); A.fillStyle = gr; A.fillRect(x, TH - y - h, w, h); }
      for (const mx of [1.1, 2.2]) { rect('#1a1b1e', x + mx - 0.03, y, 0.06, h); E.fillStyle = '#000'; E.fillRect(x + mx - 0.03, TH - y - h, 0.06, h); }
      rect(shade(wall, 1.2), x - 0.12, y - 0.15, w + 0.24, 0.08);
    };
    const ac = (x, y) => { rect('rgba(0,0,0,0.4)', x - 0.02, y - 0.08, 0.84, 0.08); rect('#b8b8b2', x, y, 0.8, 0.56); rect('#7a7a76', x + 0.05, y + 0.06, 0.5, 0.44); A.strokeStyle = '#4a4a48'; A.lineWidth = 0.015; for (const r of [0.2, 0.13, 0.06]) { A.beginPath(); A.arc(x + 0.3, TH - y - 0.28, r, 0, 6.3); A.stroke(); } };
    for (let f = 0; f < 3; f++) for (let b = 0; b < 3; b++) {
      const x0 = b * 4, y0 = TG + f * TF, t = R();
      if (t < 0.5) windowBand(x0, y0);
      else if (t < 0.78) { const [name, fg, bg] = TENANTS[Math.floor(R() * TENANTS.length)]; rect('#111', x0 + 0.4, y0 + 0.5, 3.2, 2.0); lit(bg, x0 + 0.46, y0 + 0.56, 3.08, 1.88, 0.85); text(name, x0 + 2, y0 + 1.52, 1.15, fg, { maxW: 2.8, glow: 1 }); text(`${f + 2}F`, x0 + 3.2, y0 + 0.82, 0.3, fg, { glow: 0.9 }); }
      else { ac(x0 + 0.6, y0 + 0.3); if (R() < 0.6) ac(x0 + 2.3, y0 + 0.3); rect('#3a3a3c', x0 + 1.75, y0 - 0.1, 0.07, TF); rect('#4a4a4c', x0 + 3.5, y0 - 0.1, 0.1, TF); if (R() < 0.5) { rect('#16171a', x0 + 0.9, y0 + 1.3, 1.0, 1.1); if (R() < 0.5) lit('#ffe8c0', x0 + 0.96, y0 + 1.36, 0.88, 0.98, 0.8); } }
    }
    // ---- ground floor
    for (let b = 0; b < 3; b++) {
      const x0 = b * 4, type = ['izakaya', 'shop', 'shutter', 'izakaya', 'door'][(b * 2 + i * 3 + Math.floor(R() * 2)) % 5], [name, fg, bg] = TENANTS[(i * 5 + b * 7) % TENANTS.length];
      // lit fascia
      rect('#0c0c0e', x0 + 0.15, 2.52, 3.7, 0.78); lit(bg, x0 + 0.2, 2.57, 3.6, 0.68, 0.9); text(name, x0 + 2, 2.9, 0.52, fg, { maxW: 3.2, glow: 1 });
      if (type === 'izakaya') {
        rect('#2a1c12', x0 + 0.2, 0, 3.6, 2.5); for (let x = x0 + 0.22; x < x0 + 3.78; x += 0.09) rect(shade('#6a4628', 0.7 + R() * 0.5), x, 0.02, 0.06, 2.46);
        const dx = x0 + 1.1; rect('#1c120c', dx - 0.06, 0, 1.92, 2.16); lit('#f2d49c', dx, 0.06, 1.8, 2.04, 0.75);
        for (let x = dx; x <= dx + 1.8; x += 0.3) { rect('#2a1c12', x - 0.015, 0.06, 0.03, 2.04); E.fillStyle = '#000'; E.fillRect(x - 0.015, TH - 2.1, 0.03, 2.04); } for (let y = 0.06; y <= 2.1; y += 0.34) { rect('#2a1c12', dx, y - 0.012, 1.8, 0.025); E.fillStyle = '#000'; E.fillRect(dx, TH - y - 0.012, 1.8, 0.025); }
        rect('#2a1c12', dx + 0.87, 0.06, 0.06, 2.04); dim(dx, 0.06, 1.8, 0.7, 0.45);
        // noren: split cloth across the top of the door
        const nc = ['#1c2c5a', '#8a1a14', '#e8e2d2', '#2a2a2a'][Math.floor(R() * 4)]; for (let n = 0; n < 4; n++) { lit(nc, dx - 0.1 + n * 0.5, 1.5, 0.48, 0.72, 0.18); }
        text([...name][0], dx + 0.4, 1.86, 0.4, nc === '#e8e2d2' ? '#1a1a1a' : '#f0ece0'); text([...name][1] || '酒', dx + 1.4, 1.86, 0.4, nc === '#e8e2d2' ? '#1a1a1a' : '#f0ece0');
        // menu strips beside the door
        for (let n = 0; n < 5; n++) { lit('#f0e8d0', x0 + 0.3 + n * 0.14, 1.0, 0.11, 0.9, 0.35); rect('#2a2a2a', x0 + 0.34 + n * 0.14, 1.1, 0.03, 0.7); }
        lit('#f0e8d0', x0 + 3.15, 0.3, 0.5, 0.9, 0.5); for (let n = 0; n < 6; n++) rect('#3a2a2a', x0 + 3.2, 0.4 + n * 0.12, 0.4, 0.03);
      } else if (type === 'shop') {
        rect('#d8dcd8', x0 + 0.15, 0, 3.7, 2.5); lit('#dfe8df', x0 + 0.25, 0.3, 3.5, 2.1, 0.6);
        for (const sy of [0.5, 0.95, 1.4, 1.85]) { rect('#b8beb8', x0 + 0.3, sy, 2.2, 0.03); for (let x = x0 + 0.32; x < x0 + 2.45;) { const w = 0.07 + R() * 0.1, h = 0.14 + R() * 0.2; lit(['#e03a2a', '#f0c020', '#2a8ad0', '#3aa04a', '#f08030', '#f4f4f4', '#d060a0'][Math.floor(R() * 7)], x, sy + 0.03, w, h, 0.8); x += w + 0.015; } }
        // sliding glass door and a rack by it
        rect('#8a9094', x0 + 2.6, 0.02, 1.1, 2.3); lit('#e4ece4', x0 + 2.66, 0.08, 0.98, 2.18, 0.6); rect('#8a9094', x0 + 3.13, 0.08, 0.04, 2.18); E.fillStyle = '#000'; E.fillRect(x0 + 3.13, TH - 2.26, 0.04, 2.18);
        for (const c of [['#2f8f4a', 2.44], ['#f0f0f0', 2.37], ['#2a6ac0', 2.3]]) lit(c[0], x0 + 0.15, c[1], 3.7, 0.07, 0.9);
        for (let n = 0; n < 3; n++) { lit(['#fff', '#ffe24a', '#ff5a4a'][n], x0 + 0.4 + n * 0.75, 0.32, 0.6, 0.8, 0.7); for (let q = 0; q < 4; q++) rect('#222', x0 + 0.46 + n * 0.75, 0.45 + q * 0.16, 0.48, 0.04); }
      } else if (type === 'shutter') {
        rect('#17181a', x0 + 0.3, 0, 3.4, 2.5); rect('#6c7074', x0 + 0.38, 0.04, 3.24, 2.4); for (let y = 0.04; y < 2.44; y += 0.08) { rect('rgba(0,0,0,0.3)', x0 + 0.38, y, 3.24, 0.02); rect('rgba(255,255,255,0.1)', x0 + 0.38, y + 0.03, 3.24, 0.018); }
        for (let n = 0; n < 7; n++) { const c = ['#e8e2d2', '#e03a2a', '#f0c020', '#2a8ad0', '#111'][Math.floor(R() * 5)]; A.save(); A.translate(x0 + 0.7 + R() * 2.6, TH - (0.6 + R() * 1.5)); A.rotate((R() - 0.5) * 0.5); A.fillStyle = c; A.fillRect(0, 0, 0.14 + R() * 0.2, 0.1 + R() * 0.14); A.restore(); }
        text('本日休業', x0 + 2, 1.35, 0.3, 'rgba(240,236,224,0.8)');
      } else {
        // a narrow stair door up to the tenants, the directory board, a meter cupboard
        rect('#101114', x0 + 0.5, 0, 1.3, 2.4); lit('#c8ffd8', x0 + 0.58, 0.02, 1.14, 2.3, 0.35); for (let n = 0; n < 9; n++) dim(x0 + 0.58, 0.02 + n * 0.2, 1.14 - n * 0.02, 0.03, 0.5);
        rect('#1a1b1e', x0 + 2.1, 0.7, 1.5, 1.6); for (let n = 0; n < 5; n++) { const [nm, f2, b2] = TENANTS[(i + b + n * 3) % TENANTS.length]; lit(b2, x0 + 2.16, 0.78 + n * 0.3, 1.38, 0.26, 0.85); text(nm, x0 + 2.95, 0.91 + n * 0.3, 0.2, f2, { maxW: 1.0, glow: 1 }); text(`${5 - n}F`, x0 + 2.32, 0.91 + n * 0.3, 0.14, f2, { glow: 1 }); }
        rect('#7a7c7c', x0 + 0.1, 0.9, 0.3, 0.6);
      }
      // dirty skirting
      const gr = A.createLinearGradient(0, TH - 0.5, 0, TH); gr.addColorStop(0, 'rgba(10,10,12,0)'); gr.addColorStop(1, 'rgba(10,10,12,0.55)'); A.fillStyle = gr; A.fillRect(x0, TH - 0.5, 4, 0.5);
    }
    const map = canvasTex(ca), em = canvasTex(ce); map.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0.72, roughness: 0.6 }); m.userData.noShadow = true; return m;
  });
}
// far towers: dark slabs with a scatter of lit floors and red aircraft lights
function towerMat(i) {
  return cached('tk2:tower' + i, () => {
    const S = 256, ca = makeCanvas(S, S), A = ca.getContext('2d'), ce = makeCanvas(S, S), E = ce.getContext('2d'), R = lcg(700 + i * 9);
    A.fillStyle = ['#1c2026', '#22201e', '#181c22'][i % 3]; A.fillRect(0, 0, S, S); E.fillStyle = '#000'; E.fillRect(0, 0, S, S);
    for (let y = 4; y < S; y += 12) { const row = R(); for (let x = 3; x < S; x += 10) { const on = R() < (row < 0.2 ? 0.6 : 0.1), c = on ? LITC[Math.floor(R() * 4)] : '#0a0c10'; A.fillStyle = c; A.fillRect(x, y, 7, 7); if (on) { E.globalAlpha = 0.5 + R() * 0.5; E.fillStyle = c; E.fillRect(x, y, 7, 7); E.globalAlpha = 1; } } }
    return new THREE.MeshStandardMaterial({ map: canvasTex(ca), emissiveMap: canvasTex(ce), emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.5 });
  });
}
function vendMat(i) {
  return cached('tk2:vend' + i, () => {
    const c = makeCanvas(128, 256), g = c.getContext('2d'), R = lcg(40 + i), body = ['#e8e8e4', '#c8201c', '#1c4a9a'][i % 3];
    g.fillStyle = body; g.fillRect(0, 0, 128, 256); g.fillStyle = '#f8fbff'; g.fillRect(8, 10, 112, 132);
    for (let r = 0; r < 3; r++) for (let q = 0; q < 8; q++) { g.fillStyle = ['#e03a2a', '#f0c020', '#2a8ad0', '#3aa04a', '#f08030', '#6a3a1c', '#1a1a1a', '#e8e8e8'][Math.floor(R() * 8)]; g.fillRect(12 + q * 13.5, 16 + r * 43, 10, 28); g.fillStyle = r === 0 ? '#e03a2a' : '#2a6ac0'; g.fillRect(12 + q * 13.5, 47 + r * 43, 10, 4); }
    g.fillStyle = '#16171a'; g.fillRect(8, 150, 112, 30); g.fillStyle = '#3a3c40'; g.fillRect(20, 200, 88, 36); g.fillStyle = '#ffe24a'; g.fillRect(92, 156, 20, 8);
    const t = canvasTex(c, { repeat: false }); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.4 });
  });
}
function streetMat() {
  return stdMat('tk2:street', { map: cached('tk2:streetT', () => {
    const S = 1024, c = makeCanvas(S, S), g = c.getContext('2d'), R = lcg(55), m = S / 12;
    g.fillStyle = '#3c3d42'; g.fillRect(0, 0, S, S);
    for (let n = 0; n < 40000; n++) { const v = 44 + R() * 50; g.fillStyle = `rgba(${v},${v},${v + 4},0.5)`; g.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2); }
    for (let n = 0; n < 14; n++) { const x = R() * S, y = 80 + R() * (S - 160), r = 40 + R() * 110, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(4,6,10,0.6)'); gr.addColorStop(1, 'rgba(4,6,10,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let n = 0; n < 6; n++) { const x = (1.5 + R() * 9) * m, y = (1 + R() * 9) * m, w = (0.6 + R() * 1.6) * m, h = (0.5 + R() * 1.2) * m; g.fillStyle = 'rgba(20,20,24,0.5)'; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(8,8,10,0.6)'; g.lineWidth = 2; g.strokeRect(x, y, w, h); }
    // gutter slabs down both edges, a white edge line, a worn 止まれ
    for (const x of [0.1, 11.4]) { g.fillStyle = '#4a4b4c'; g.fillRect(x * m, 0, 0.5 * m, S); g.strokeStyle = 'rgba(10,10,12,0.7)'; g.lineWidth = 2; for (let y = 0; y < S; y += 0.6 * m) g.strokeRect(x * m, y, 0.5 * m, 0.6 * m); }
    for (const x of [0.75, 11.15]) { g.fillStyle = 'rgba(220,220,214,0.6)'; g.fillRect(x * m, 0, 0.1 * m, S); for (let n = 0; n < 60; n++) { g.fillStyle = '#2c2d30'; g.fillRect(x * m - 2 + R() * 10, R() * S, 3 + R() * 6, 4 + R() * 20); } }
    g.save(); g.translate(6 * m, 5.2 * m); g.fillStyle = 'rgba(220,220,214,0.62)'; g.font = `900 ${1.25 * m}px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle'; ['止', 'ま', 'れ'].forEach((ch, n) => { g.save(); g.translate(0, (n - 1) * 1.9 * m); g.scale(1, 1.6); g.fillText(ch, 0, 0); g.restore(); }); g.restore();
    for (let n = 0; n < 500; n++) { g.fillStyle = '#2c2d30'; g.fillRect(4.5 * m + R() * 3 * m, 1.5 * m + R() * 7.5 * m, 2 + R() * 8, 2 + R() * 14); }
    const t = canvasTex(c); t.anisotropy = 8; return t;
  }), roughness: 0.5, metalness: 0.05 });
}

export function tokyo(scene, seed, depth) {
  const k = new Kit(scene, { L: 48, W: 11, seed }), HW = k.W / 2, { P, rod, sagLine } = tools(k);
  // the alley climbs in three stair flights, level under the tracks
  k.setProfile([[0, 0], [-9, 0], [-13, 1.5], [-22, 1.5], [-25, 2.7], [-38, 2.7], [-41, 3.6], [-k.L, 3.6]]);
  const dark = stdMat('tk2:dark', { color: 0x121316, roughness: 0.8 }), steel = metalMat('tk2', 0x70767c, 0.5, 0.6);
  const wallM = WALLT.map((c, i) => stdMat('tk2:wall' + i, { color: new THREE.Color(c).multiplyScalar(1.0), roughness: 0.8 }));
  const girder = stdMat('tk2:girder', { map: cached('tk2:girderT', () => { const S = 256, c = makeCanvas(S, S), g = c.getContext('2d'), R = lcg(8); g.fillStyle = '#3a4a44'; g.fillRect(0, 0, S, S); for (let n = 0; n < 300; n++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,50,24' : '10,14,12'},${0.06 + R() * 0.14})`; g.beginPath(); g.ellipse(R() * S, R() * S, 3 + R() * 20, 3 + R() * 30, 0, 0, 6.3); g.fill(); } g.fillStyle = 'rgba(10,14,12,0.6)'; for (let x = 8; x < S; x += 16) for (const y of [10, 118, 138, 246]) { g.beginPath(); g.arc(x, y, 2.4, 0, 6.3); g.fill(); } g.fillRect(0, 126, S, 4); return canvasTex(c); }), roughness: 0.7, metalness: 0.4 });
  const lanternR = glowMat('tk2:lanR', 0xd82410, 0.85), lanternW = glowMat('tk2:lanW', 0xe8c890, 0.8), tube = glowMat('tk2:tube', 0xdff0ff, 1.2);

  k.ground(streetMat(), { x0: -HW - 2, x1: HW + 2, uvW: 12, uvL: 12, u0: -1.5 / 12 });
  { const st = stdMat('tk2:step', { color: 0x6a6c70, roughness: 0.7 }); for (const [a, b] of [[-9, -13], [-22, -25], [-38, -41]]) { k.steps(st, a, b, -HW, HW); const rm = k.hAt(0, (a + b) / 2); for (const x of [-1.2, 1.2]) rod(steel, [x, 0.9, a + 0.2], [x, 0.9, b - 0.2], 0.025, 6); } }

  // ---- buildings
  let bi = seed % 4; const zv = -k.L * 0.56; // the viaduct crosses here
  const face = (mi, len, H, off, place) => { const g = new THREE.PlaneGeometry(len, H), uv = g.attributes.uv, nb = Math.max(1, Math.round(len / 4)); for (let i = 0; i < uv.count; i++) uv.setXY(i, (off + uv.getX(i) * nb) / 3, uv.getY(i) * H / TH); place(g); k.add(sheet(mi), g); };
  const lantern = (x, y, z, red = true) => { const g = new THREE.SphereGeometry(0.17, 10, 8); g.scale(1, 1.25, 1); k.prop(red ? lanternR : lanternW, g, x, y, z); P(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 8), '#141414', x, y + 0.22, z); P(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 8), '#141414', x, y - 0.22, z); };
  const blade = (side, z, y, h) => { const [name, fg, bg] = TENANTS[Math.floor(k.r() * TENANTS.length)]; signBoard(k, name, side * (HW - 0.62), y, z, 0.62, h, 0, { fg, bg, font: `900 96px ${JP}`, glow: 0.95, both: true, vertical: true }); rod(steel, [side * HW, y + h * 0.4, z], [side * (HW - 0.9), y + h * 0.4, z], 0.02); rod(steel, [side * HW, y - h * 0.4, z], [side * (HW - 0.9), y - h * 0.4, z], 0.02); };
  const building = (side, z0, len, floors) => {
    const mi = bi++ % 4, H = TG + TF * (floors - 1), top = H + 0.5, zc = z0 + len / 2;
    k.block(wallM[mi], side * (HW + 3), top / 2, zc, 6, top, len, { kind: 'bound' });
    face(mi, len, H, Math.floor(k.r() * 3), (g) => { g.rotateY(-side * Math.PI / 2); g.translate(side * (HW - 0.02), H / 2 + k.hAt(0, zc), zc); });
    k.block(dark, side * (HW - 0.06), top - 0.12, zc, 0.28, 0.24, len, { col: false });
    for (let z = z0; z < z0 + len - 3.9; z += 4) {
      const t = k.r();
      if (t < 0.45) { // eave with a row of paper lanterns
        k.block(dark, side * (HW - 0.45), 2.5, z + 2, 0.9, 0.06, 3.6, { col: false }); const red = k.r() < 0.7; for (let j = 0; j < 5; j++) lantern(side * (HW - 0.75), 2.2, z + 0.6 + j * 0.7, red);
      } else if (t < 0.7) { const g = new THREE.PlaneGeometry(1.1, 3.4); g.rotateX(-Math.PI / 2); g.rotateZ(side * 0.35); k.prop(stdMat('tk2:awn' + (bi % 3), { color: [0x7a1a14, 0x1c2c5a, 0x2a4a34][bi % 3], roughness: 0.8, side: THREE.DoubleSide }), g, side * (HW - 0.52), 2.42, z + 2); }
      if (k.r() < 0.75) blade(side, z + k.range(0.6, 3.4), TG + k.range(0.9, 1.6) + (floors > 2 && k.r() < 0.5 ? TF : 0), k.range(1.6, 2.6));
    }
    // AC boxes and a drain pipe
    for (let n = 0; n < floors; n++) if (k.r() < 0.5) { const az = z0 + k.range(0.5, len - 0.5), ay = TG + 0.45 + Math.floor(k.r() * (floors - 1)) * TF; P(box(0.36, 0.56, 0.8), '#a8a8a2', side * (HW - 0.2), ay, az); P(box(0.02, 0.4, 0.5), '#3a3a3a', side * (HW - 0.39), ay, az); }
    rod(steel, [side * (HW - 0.08), 0, z0 + 0.12], [side * (HW - 0.08), H, z0 + 0.12], 0.045, 6);
    // roof: a water tank, a lit rooftop board now and then
    if (k.r() < 0.45) { P(new THREE.CylinderGeometry(0.7, 0.7, 1.3, 12), '#5a5e62', side * (HW + 1.8), top + 1.0, zc); for (const dx of [-0.5, 0.5]) rod(steel, [side * (HW + 1.8) + dx, top, zc], [side * (HW + 1.8) + dx, top + 0.4, zc], 0.04); }
    else if (k.r() < 0.6 && Math.abs(zc - zv) > 9) { const [name, fg, bg] = TENANTS[Math.floor(k.r() * TENANTS.length)]; signBoard(k, name, side * (HW + 0.4), top + 1.3, zc, Math.min(len - 0.6, 3.6), 1.7, -side * Math.PI / 2, { fg, bg, font: `900 96px ${JP}`, glow: 0.9 }); for (const dz of [-1, 1]) rod(steel, [side * (HW + 0.5), top, zc + dz], [side * (HW + 0.5), top + 0.5, zc + dz], 0.03); }
  };
  const nook = (side, z0, len) => { k.block(dark, side * (HW + 0.3), 4, z0 + len / 2, 0.6, 8, len, { kind: 'bound' }); for (let j = 0; j < 3; j++) rod(steel, [side * (HW - 0.06 - j * 0.02), 0, z0 + 0.2 + j * (len - 0.4) / 2], [side * (HW - 0.06), 8, z0 + 0.2 + j * (len - 0.4) / 2], 0.035, 6); };
  const run = (side, z0, z1) => { let z = z0; while (z1 - z >= 4) { const fit = Math.floor((z1 - z) / 4), n = Math.min(fit, k.pick([1, 2, 2, 3])), near = z < zv + 6 && z + n * 4 > zv - 6; building(side, z, n * 4, near ? k.pick([2, 3]) : k.pick([2, 3, 3, 4])); z += n * 4; } if (z1 - z > 0.05) nook(side, z, z1 - z); };
  const alc = stdMat('tk2:alc', { color: 0x08090b, roughness: 1 });
  for (const side of [-1, 1]) k.sideWall(side, alcoveZs(k, 2), (z0, z1) => run(side, z0, z1), { dark: alc });
  for (const a of k.alcoves) { k.block(dark, a.X + a.side * 0.1, 2.7, a.zc, 0.5, 0.6, 2.6, { col: false }); k.block(tube, a.X - a.side * 0.05, 2.36, a.zc, 0.06, 0.05, 1.2, { col: false }); }
  for (const z of [0, -k.L]) {
    const dir = z === 0 ? 1 : -1, floors = z === 0 ? 3 : 2, H = TG + TF * (floors - 1), top = H + 0.5, mi0 = bi; bi += 2;
    k.endWall(z, (x0, x1) => {
      const mi = (mi0 + (x0 < 0 ? 0 : 1)) % 4, len = x1 - x0, xc = (x0 + x1) / 2;
      k.block(wallM[mi], xc, top / 2, z + dir * 3, len, top, 6, { kind: 'bound' });
      face(mi, len, H, x0 < 0 ? 0 : 2, (g) => { if (dir > 0) g.rotateY(Math.PI); g.translate(xc, H / 2 + k.hAt(0, z + dir * 3), z - dir * 0.02); });
      for (let j = 0; j < 4; j++) lantern(xc - 1.2 + j * 0.8, 2.25, z - dir * 0.5, j % 2 === 0);
    }, () => k.block(dark, 0, (top + VEST.h) / 2 + 0.2, z + dir * 3, VEST.door, top - VEST.h - 0.4, 6, { col: false }));
    signBoard(k, z === 0 ? '非常口' : '出口  EXIT', 0, VEST.h + 0.4, z - dir * 0.05, 1.7, 0.5, dir > 0 ? Math.PI : 0, { fg: '#ffffff', bg: '#1c8a4a', font: `900 96px ${JP}`, glow: 1 });
  }
  k.vestibule('in'); k.vestibule('out');

  // ---- the railway viaduct across the roofs, and its train
  { const y = 10.9; k.block(girder, 0, y + 0.9, zv, 140, 1.8, 0.5, { col: false, uv: 1.8 }); k.block(girder, 0, y + 0.9, zv - 6.5, 140, 1.8, 0.5, { col: false, uv: 1.8 }); k.block(dark, 0, y + 0.2, zv - 3.25, 140, 0.4, 6.4, { col: false });
    for (let x = -66; x <= 66; x += 6) k.block(girder, x, y + 0.02, zv - 3.25, 0.4, 0.5, 6.4, { col: false, uv: 1.8 });
    for (const s of [-1, 1]) for (const dz of [0, -6.5]) { k.block(girder, s * (HW - 0.45), y / 2, zv + dz, 0.7, y, 0.7, { kind: 'pole', cmat: 'metal', uv: 1.8 }); k.claim(s * (HW - 0.45), zv + dz, 0.7); k.block(tube, s * (HW - 0.84), 3.2, zv + dz, 0.05, 1.2, 0.08, { col: false }); }
    for (let x = -60; x <= 60; x += 20) for (const s of [-1, 1]) rod(steel, [x, y + 1.8, zv - 3.25 + s * 3.4], [x, y + 6.5, zv - 3.25 + s * 3.4], 0.07, 6);
    sagLine(dark, [-70, y + 6.2, zv - 3.25], [70, y + 6.2, zv - 3.25], 0.2, 0.02, 8);
    const tm = cached('tk2:train', () => { const c = makeCanvas(1024, 64), g = c.getContext('2d'); g.fillStyle = '#b8bcc0'; g.fillRect(0, 0, 1024, 64); g.fillStyle = '#3a9a4a'; g.fillRect(0, 44, 1024, 6); for (let n = 0; n < 5; n++) { const x0 = n * 205; g.fillStyle = '#16181c'; g.fillRect(x0 + 200, 0, 5, 64); for (let w = 0; w < 6; w++) { g.fillStyle = '#fff6dc'; g.fillRect(x0 + 10 + w * 32, 10, 24, 26); } g.fillStyle = '#e8ecf0'; for (const dx of [58, 122]) g.fillRect(x0 + dx + 14, 8, 2, 48); } const t = canvasTex(c, { repeat: false }); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.3 }); });
    const train = new THREE.Mesh(box(100, 2.9, 2.8), tm); train.position.set(-200, y + 2.0 + k.hAt(0, zv), zv - 3.25); k.root.add(train);
    let tt = 3; k.anim.push((dt) => { tt += dt; const ph = tt % 13; train.position.x = ph < 7 ? -200 + ph * 58 : 400; train.visible = ph < 7; }); }

  // ---- concrete poles, transformers, a canopy of wires
  const poles = [];
  for (let i = 0, z = -6; z > -k.L + 3; z -= 11, i++) { const side = i % 2 ? 1 : -1; let pz = z; for (let t = 0; t < 6 && (!k.clearOf(side * (HW - 0.35), pz, 0.4) || Math.abs(pz - zv) < 1.5 || Math.abs(pz - zv + 6.5) < 1.5); t++) pz -= 1.1; const x = side * (HW - 0.35), h = 9.4;
    const g = new THREE.CylinderGeometry(0.11, 0.15, h, 8); g.translate(0, h / 2, 0); P(g, '#77787a', x, 0, pz); k.col.add([x - 0.15, 0, pz - 0.15], [x + 0.15, 4, pz + 0.15], { kind: 'pole', mat: 'concrete', small: true }); k.claim(x, pz, 0.45);
    for (const yy of [h - 0.4, h - 1.1]) P(box(1.5, 0.08, 0.08), '#5a5c5e', x, yy, pz); P(new THREE.CylinderGeometry(0.26, 0.26, 0.75, 10), '#8a8e90', x - side * 0.4, h - 2.0, pz); P(box(0.5, 0.28, 0.1), '#e8e8e0', x - side * 0.17, 2.3, pz);
    k.block(tube, x - side * 0.9, h - 3.3, pz, 0.5, 0.06, 0.16, { col: false }); rod(steel, [x, h - 3.1, pz], [x - side * 1.1, h - 3.25, pz], 0.02);
    poles.push([x, h, pz]); }
  { const list = [[-HW + 0.35, 9.4, 12], ...poles, [HW - 0.35, 9.4, -k.L - 12]]; for (let i = 0; i < list.length - 1; i++) { const [x0, h0, z0] = list[i], [x1, h1, z1] = list[i + 1]; for (const dx of [-0.7, 0, 0.7]) sagLine(dark, [x0 + dx, h0 - 0.38, z0], [x1 + dx, h1 - 0.38, z1], 0.35, 0.012, 5); sagLine(dark, [x0, h0 - 1.1, z0], [x1, h1 - 1.1, z1], 0.6, 0.02, 5); sagLine(dark, [x0, h0 - 1.6, z0], [x1, h1 - 1.6, z1], 0.8, 0.014, 5); }
    for (const [x, h, z] of poles) for (let n = 0; n < 3; n++) sagLine(dark, [x, h - 1.2 - n * 0.3, z], [-Math.sign(x) * HW, k.range(4, 7.5), z + k.range(-6, 6)], k.range(0.3, 0.7), 0.01, 5); }

  // ---- street furniture: vending machines, beer crates, bicycles, an A-board, cover
  for (let n = 0; n < 5; n++) { const side = n % 2 ? 1 : -1, z = -5 - n * 8.6 - k.range(0, 2), x = side * (HW - 0.42); if (!k.clearOf(x, z, 0.8) || Math.abs(z - zv) < 2 || Math.abs(z - zv + 6.5) < 2) continue; const cnt = 1 + Math.floor(k.r() * 2);
    for (let j = 0; j < cnt; j++) { const vz = z - j * 1.06, g = new THREE.PlaneGeometry(1.0, 1.85); g.rotateY(-side * Math.PI / 2); k.prop(vendMat((n + j) % 3), g, x - side * 0.36, 0.95, vz); P(box(0.7, 1.9, 1.02), ['#d8d8d4', '#a81c18', '#183c80'][(n + j) % 3], x, 0.95, vz); }
    k.col.add([x - 0.38, 0, z - (cnt - 1) * 1.06 - 0.52], [x + 0.38, 1.9, z + 0.52], { kind: 'cover', mat: 'metal' }); k.claim(x, z - (cnt - 1) * 0.53, 0.6 + cnt * 0.5); }
  car(k, -2.2, -k.L * 0.37, 0, 1); car(k, 2.4, -k.L * 0.7, Math.PI, 2);
  const cover = (x, z, i) => {
    const t = i % 3;
    if (t === 0) { for (let j = 0; j < 3; j++) for (const [dx, dz] of [[-0.23, -0.23], [0.23, -0.23], [-0.23, 0.23], [0.23, 0.23]]) P(box(0.43, 0.25, 0.43), (j + (dx > 0 ? 1 : 0)) % 2 ? '#c8a020' : '#1c4a9a', x + dx, 0.13 + j * 0.265, z + dz); }
    else if (t === 1) { P(new THREE.CylinderGeometry(0.4, 0.4, 0.82, 12), '#2a4a7a', x, 0.41, z); P(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 12), '#8a8e90', x, 0.83, z); }
    else { P(box(0.9, 0.8, 0.6), '#5a5e62', x, 0.4, z); P(box(0.92, 0.04, 0.62), '#2a2c2e', x, 0.82, z); }
    k.col.add([x - 0.45, 0, z - 0.45], [x + 0.45, 0.84, z + 0.45], { kind: 'cover', mat: 'metal' });
  };
  // keep the SUV's lane (x -3.9..-1.3) clear: cover goes on the right half
  k.scatter(6, 0.7, cover, { x0: -0.6, x1: HW - 1.4 });
  const bike = (x, z, ry) => { const col = k.pick(['#c8c8c8', '#2a4a7a', '#7a1a14', '#1a1a1a']); for (const dz of [-0.52, 0.52]) { const g = new THREE.TorusGeometry(0.31, 0.018, 4, 16); g.rotateY(Math.PI / 2); g.translate(0, 0.33, dz); g.rotateZ(0.12); P(g, '#111', x, 0, z, ry); } for (const [a, b] of [[[0, 0.33, -0.52], [0, 0.62, -0.1]], [[0, 0.62, -0.1], [0, 0.72, 0.38]], [[0, 0.72, 0.38], [0, 0.33, 0.52]], [[0, 0.62, -0.1], [0, 0.33, 0.1]], [[0, 0.72, 0.38], [0, 0.98, 0.34]], [[0, 0.62, -0.1], [0, 0.86, -0.18]]]) { const g = new THREE.CylinderGeometry(0.016, 0.016, 1, 4); const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va); g.scale(1, d.length(), 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); g.rotateZ(0.12); P(g, col, x, 0, z, ry); } };
  for (let n = 0; n < 7; n++) { const side = k.r() < 0.5 ? -1 : 1, x = side * (HW - 0.5), z = -k.range(3, k.L - 3); if (k.clearOf(x, z, 0.5)) { bike(x, z, k.range(-0.2, 0.2)); k.claim(x, z, 0.5); } }
  for (let n = 0; n < 4; n++) { const x = k.pick([-1, 1]) * (HW - 0.9), z = -k.range(4, k.L - 4); if (!k.clearOf(x, z, 0.5)) continue; const [name, fg, bg] = TENANTS[Math.floor(k.r() * TENANTS.length)]; signBoard(k, name, x, 0.62, z, 0.55, 1.1, x < 0 ? 0.35 : -0.35, { fg, bg, font: `900 96px ${JP}`, glow: 0.85, both: true, vertical: true }); k.claim(x, z, 0.5); }
  k.drumCluster(2.6, -k.L * 0.3, 3); k.drumCluster(-2.6, -k.L * 0.7, 2);

  // ---- the city beyond: dark towers with lit floors, red aircraft lights
  cityRing(k, 0, seed + 5, { n: 70, near: 26, far: 260, hMin: 30, hMax: 80, tallP: 0.3, skyline: false, mats: [towerMat(0), towerMat(1), towerMat(2)], rep: [14, 14], key: 'tk2' });
  for (let n = 0; n < 14; n++) { const a = k.r() * 6.283, d = 60 + k.r() * 160; k.prop(lanternR, new THREE.SphereGeometry(0.8, 6, 4), Math.cos(a) * d, 80 + k.r() * 90, -k.L / 2 + Math.sin(a) * d); }
  finishAlcoves(k);
  k.meta = { id: 'tokyo', title: 'TOKYO', sub: '23:40  ·  UNDER THE TRACKS', look: 'steel', dusk: 1, sunElev: 30, light: { sun: 0.5, hemi: 1.7, sky: 0.16, fog: [0.1, 0.09, 0.13], fogNear: 14, fogFar: 240, exposure: 1.15 }, setpiece: { kind: 'ram', x: -2.6, z: -k.L * 0.5 }, music: 1.0 };
  return k.finish();
}
