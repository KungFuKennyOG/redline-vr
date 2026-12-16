import * as THREE from 'three';
import { box } from '../../geom.js';
import { makeCanvas, canvasTex } from '../../textures.js';
import { cached, stdMat } from './kit.js';

// =====================================================================================
//  What makes a place read as THAT place: skyline landmarks, local building stock, signs in the
//  local script, street trees. Far things use hazed unlit materials (fog off, colour pre-mixed
//  toward the world's fog) so they survive each world's short fog as silhouettes.
// =====================================================================================
const lcg = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
export function hazeMat(key, color, fog, t = 0.5, { emissive = 0 } = {}) {
  return cached('haze:' + key, () => {
    const c = new THREE.Color(color).lerp(new THREE.Color(fog[0], fog[1], fog[2]), t);
    const m = new THREE.MeshBasicMaterial({ color: c, fog: false }); m.userData.noShadow = true;
    if (emissive) m.color.multiplyScalar(1 + emissive);
    return m;
  });
}
const cylG = (r0, r1, h, seg = 10) => { const g = new THREE.CylinderGeometry(r1, r0, h, seg); g.translate(0, h / 2, 0); return g; };
const boxG = (w, h, d) => { const g = box(w, h, d); g.translate(0, h / 2, 0); return g; };

// ---- Soviet panel housing (khrushchyovka / brezhnevka): 512 px = 6 bays x 5 floors (18 m x 14 m)
export function panelMat(key, wall = '#b9b4a8', { lit = 0.05, emissive = 0.5, balcony = '#8fa0a8' } = {}) {
  return cached('panel:' + key, () => {
    const S = 512, c = makeCanvas(S, S), x = c.getContext('2d'), e = makeCanvas(S, S), ex = e.getContext('2d'), r = lcg(key.length * 977 + 31);
    x.fillStyle = wall; x.fillRect(0, 0, S, S); ex.fillStyle = '#000'; ex.fillRect(0, 0, S, S);
    for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(${r() < 0.6 ? '0,0,0' : '255,255,255'},${r() * 0.06})`; x.fillRect(r() * S, r() * S, 1 + r() * 4, 1 + r() * 10); }
    const bw = S / 6, fh = S / 5;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) {
      const X = i * bw, Y = j * fh;
      x.strokeStyle = 'rgba(30,28,26,0.55)'; x.lineWidth = 2; x.strokeRect(X + 1, Y + 1, bw - 2, fh - 2); // panel seams
      x.fillStyle = 'rgba(0,0,0,0.1)'; x.fillRect(X + bw * 0.1, Y + fh * 0.75, bw * 0.8, fh * 0.2 * r());   // rain streaks under the sill
      const loggia = i % 3 === 1, wx = X + bw * (loggia ? 0.12 : 0.24), ww = bw * (loggia ? 0.76 : 0.52), wy = Y + fh * 0.2, wh = fh * 0.5;
      const on = r() < lit, gl = on ? `rgb(${230 + r() * 25 | 0},${180 + r() * 50 | 0},${110 + r() * 60 | 0})` : `rgb(${38 + r() * 30 | 0},${48 + r() * 30 | 0},${60 + r() * 30 | 0})`;
      x.fillStyle = '#e8e6de'; x.fillRect(wx - 3, wy - 3, ww + 6, wh + 6); x.fillStyle = gl; x.fillRect(wx, wy, ww, wh);
      if (on) { ex.fillStyle = gl; ex.fillRect(wx, wy, ww, wh); }
      x.fillStyle = '#e8e6de'; x.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh); x.fillRect(wx, wy + wh * 0.3, ww * 0.5, 2.5);
      if (r() < 0.35 && !on) { x.fillStyle = `rgba(${200 + r() * 40 | 0},${190 + r() * 40 | 0},${170 + r() * 50 | 0},0.75)`; x.fillRect(wx, wy, ww * (0.3 + r() * 0.4), wh); } // curtains
      if (loggia) { // the balcony: a coloured parapet, some glazed in by the tenant, laundry, a dish
        x.fillStyle = r() < 0.3 ? '#7d8a6a' : balcony; x.fillRect(X + bw * 0.06, wy + wh * 0.62, bw * 0.88, wh * 0.52);
        x.fillStyle = 'rgba(0,0,0,0.25)'; for (let u = X + bw * 0.1; u < X + bw * 0.92; u += 7) x.fillRect(u, wy + wh * 0.62, 1.5, wh * 0.52);
        if (r() < 0.4) { x.fillStyle = 'rgba(235,235,230,0.9)'; x.fillRect(X + bw * 0.06, wy - 4, bw * 0.88, 4); x.fillRect(X + bw * 0.36, wy, 3, wh * 0.62); x.fillRect(X + bw * 0.64, wy, 3, wh * 0.62); }
        if (r() < 0.3) for (let u = 0; u < 4; u++) { x.fillStyle = ['#c8483c', '#e8e4d8', '#3c6ab0', '#d8b040'][u]; x.fillRect(X + bw * (0.14 + u * 0.18), wy + wh * 0.2, bw * 0.13, wh * (0.25 + r() * 0.2)); }
        if (r() < 0.18) { x.fillStyle = '#d8d8d4'; x.beginPath(); x.arc(X + bw * 0.86, wy + wh * 0.5, 9, 0, 6.3); x.fill(); }
      }
    }
    return new THREE.MeshStandardMaterial({ map: canvasTex(c), emissiveMap: canvasTex(e), emissive: 0xffffff, emissiveIntensity: emissive, roughness: 0.9 });
  });
}

// ---- striped industrial chimney with a standing plume
export function chimney(k, x, y0, z, h, { r = 3.2, fog = [0.7, 0.72, 0.75], haze = 0.45, smoke = 0x8a8c90, steam = false } = {}) {
  const red = hazeMat('chimR' + haze, 0xb8382a, fog, haze), wht = hazeMat('chimW' + haze, 0xd8d4cc, fog, haze), conc = hazeMat('chimC' + haze, 0x8a8782, fog, haze);
  const bands = 4, top = h * 0.3;
  k.prop(conc, cylG(r * 1.6, r * 1.08, h - top, 12), x, y0, z);
  for (let i = 0; i < bands; i++) { const t0 = i / bands, t1 = (i + 1) / bands, rr = (t) => r * (1.08 - 0.08 * t); k.prop(i % 2 ? wht : red, cylG(rr(t0), rr(t1), top / bands, 12), x, y0 + h - top + top * t0, z); }
  const sm = cached('plume:' + smoke + steam, () => { const m = new THREE.MeshBasicMaterial({ color: smoke, transparent: true, opacity: steam ? 0.5 : 0.62, depthWrite: false, fog: false }); m.userData.noShadow = true; return m; });
  const R = lcg(Math.abs(x * 13 + z * 7) | 0);
  for (let i = 0; i < 9; i++) { const t = i / 8, g = new THREE.SphereGeometry(r * (1.3 + t * 4.2), 7, 5); g.scale(1.25, 0.8, 1); k.prop(sm, g, x + t * t * h * 0.75 + (R() - 0.5) * r * 2, y0 + h + r + t * h * 0.42, z + (R() - 0.5) * r * 3); }
}

// ---- a Stalinist "wedding cake" high-rise: stepped wings, a tiered central tower, a spire with a star
export function stalinTower(k, x, y0, z, s = 1, { fog = [0.7, 0.72, 0.75], haze = 0.4 } = {}) {
  const stone = hazeMat('stal' + haze, 0xc9b995, fog, haze), dark = hazeMat('stalD' + haze, 0x8a7c62, fog, haze), gold = hazeMat('stalG' + haze, 0xe0b040, fog, haze * 0.6);
  const B = (m, w, h, d, dx, dy, dz = 0) => k.prop(m, boxG(w * s, h * s, d * s), x + dx * s, y0 + dy * s, z + dz * s);
  B(stone, 150, 38, 34, 0, 0); for (const sx of [-1, 1]) { B(stone, 30, 62, 40, sx * 60, 0); B(dark, 14, 12, 14, sx * 60, 62); B(gold, 2, 14, 2, sx * 60, 74); B(stone, 26, 50, 30, sx * 32, 0); }
  B(stone, 46, 96, 40, 0, 0); B(dark, 48, 3, 42, 0, 96); B(stone, 34, 34, 30, 0, 99); B(dark, 36, 3, 32, 0, 133); B(stone, 22, 26, 20, 0, 136); B(dark, 24, 2.5, 22, 0, 162);
  B(stone, 12, 18, 12, 0, 164.5); k.prop(gold, cylG(5 * s, 0.6 * s, 44 * s, 8), x, y0 + 182.5 * s, z); k.prop(gold, new THREE.SphereGeometry(2.6 * s, 6, 5), x, y0 + 228 * s, z);
  // window rhythm: dark vertical slots down the faces (both sides, we may see either)
  for (const sz of [-1, 1]) { for (let u = -20; u <= 20; u += 5) B(dark, 1.6, 84, 0.4, u, 8, sz * 20.3); for (let u = -70; u <= 70; u += 5) if (Math.abs(u) > 24) B(dark, 1.6, 26, 0.4, u, 6, sz * 17.3); }
}
// ---- a concrete TV tower: tapered shaft, the pod two-thirds up, the antenna
export function tvTower(k, x, y0, z, h = 300, { fog = [0.7, 0.72, 0.75], haze = 0.55 } = {}) {
  const conc = hazeMat('tv' + haze, 0x9a9892, fog, haze), pod = hazeMat('tvP' + haze, 0x5a5c60, fog, haze), red = hazeMat('tvR' + haze, 0xc83a2a, fog, haze * 0.7);
  k.prop(conc, cylG(h * 0.075, h * 0.018, h * 0.62, 10), x, y0, z); k.prop(pod, cylG(h * 0.04, h * 0.045, h * 0.05, 12), x, y0 + h * 0.6, z); k.prop(pod, cylG(h * 0.03, h * 0.022, h * 0.04, 12), x, y0 + h * 0.65, z);
  for (let i = 0; i < 6; i++) k.prop(i % 2 ? conc : red, cylG(h * 0.012, h * 0.008, h * 0.055, 6), x, y0 + h * (0.69 + i * 0.052), z);
}
// ---- an Orthodox church: white drum walls, gold and coloured onion domes on drums
export function onionChurch(k, x, y0, z, s = 1, { fog = [0.7, 0.72, 0.75], haze = 0.25 } = {}) {
  const wall = hazeMat('chW' + haze, 0xe8e2d4, fog, haze), gold = hazeMat('chG' + haze, 0xe8b838, fog, haze * 0.5), blue = hazeMat('chB' + haze, 0x2f62b0, fog, haze), grn = hazeMat('chGr' + haze, 0x3a8a5a, fog, haze);
  k.prop(wall, boxG(16 * s, 14 * s, 16 * s), x, y0, z);
  const dome = (dx, dz, r, hDrum, m) => {
    k.prop(wall, cylG(r * 0.72 * s, r * 0.72 * s, hDrum * s, 10), x + dx * s, y0 + 14 * s, z + dz * s);
    const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(Math.max(0.02, Math.sin(t * Math.PI * 0.86) * (1 - t * 0.25) + (t > 0.8 ? 0 : 0)) * r * s * (t < 0.15 ? 0.75 + t * 1.7 : 1), t * r * 2.3 * s)); }
    pts.push(new THREE.Vector2(0.01, r * 2.9 * s));
    k.prop(m, new THREE.LatheGeometry(pts, 10), x + dx * s, y0 + (14 + hDrum) * s, z + dz * s);
  };
  dome(0, 0, 4.2, 8, gold); for (const [dx, dz, m] of [[-5.5, -5.5, blue], [5.5, -5.5, grn], [-5.5, 5.5, grn], [5.5, 5.5, blue]]) dome(dx, dz, 2.4, 4, m);
  k.prop(wall, boxG(6 * s, 24 * s, 6 * s), x, y0, z + 13 * s); k.prop(grn, cylG(3.2 * s, 0.15 * s, 9 * s, 8), x, y0 + 24 * s, z + 13 * s);
}

// ---- a printed / lit sign board in any script. Faces +z at ry 0; a thin dark box behind it.
export function signBoard(k, text, x, y, z, w, h, ry = 0, { fg = '#ffffff', bg = '#14161a', font = '700 96px Oswald, "Noto Sans CJK SC", "WenQuanYi Zen Hei", sans-serif', glow = 0, sub = null, border = null, both = false, vertical = false } = {}) {
  const m = cached('board:' + text + fg + bg + glow + sub + vertical, () => {
    const ar = w / h, CH = 256, CW = Math.max(64, Math.min(2048, Math.round(CH * ar))), c = makeCanvas(CW, CH), g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, CW, CH);
    if (border) { g.strokeStyle = border; g.lineWidth = 10; g.strokeRect(8, 8, CW - 16, CH - 16); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (vertical) { const n = [...text].length, fs = Math.min(CW * 0.8, (CH - 16) / n); g.font = font.replace(/\d+px/, Math.round(fs) + 'px'); [...text].forEach((ch, i) => g.fillText(ch, CW / 2, 8 + fs * (i + 0.5) + (CH - 16 - fs * n) / 2)); }
    else {
      let fs = sub ? 120 : 160; for (;;) { g.font = font.replace(/\d+px/, fs + 'px'); if (g.measureText(text).width < CW - 40 || fs < 30) break; fs -= 6; }
      g.fillText(text, CW / 2, sub ? CH * 0.4 : CH / 2 + 6);
      if (sub) { let f2 = 54; for (;;) { g.font = font.replace(/\d+px/, f2 + 'px'); if (g.measureText(sub).width < CW - 40 || f2 < 18) break; f2 -= 4; } g.fillText(sub, CW / 2, CH * 0.8); }
    }
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; g.fillRect(Math.random() * CW, Math.random() * CH, 2 + Math.random() * 6, 2 + Math.random() * 30); }
    const t = canvasTex(c, { repeat: false });
    const mm = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissiveMap: glow ? t : null, emissive: glow ? 0xffffff : 0x000000, emissiveIntensity: glow }); mm.userData.noShadow = true; return mm;
  });
  const face = (r) => { const g = new THREE.PlaneGeometry(w, h); g.translate(0, 0, 0.05); k.prop(m, g, x, y, z, r); };
  face(ry); if (both) face(ry + Math.PI);
  const back = box(w + 0.12, h + 0.12, 0.08); k.prop(stdMat('boardBack', { color: 0x15171a, roughness: 0.7, metalness: 0.4 }), back, x, y, z, ry);
}

// ---- a fan palm: a thin leaning trunk, a mop of fronds
export function palm(k, x, y0, z, h = 14, seed = 1, { far = null } = {}) {
  const R = lcg(seed * 7919 + 3);
  const trunk = far || stdMat('palmTrunk', { color: 0x5a4a3a, roughness: 1 }), leaf = far || cached('palmLeaf', () => new THREE.MeshStandardMaterial({ color: 0x2f4a26, roughness: 0.9, side: THREE.DoubleSide }));
  const lean = (R() - 0.5) * 0.12, g = new THREE.CylinderGeometry(0.16, 0.28, h, 6); g.translate(0, h / 2, 0); g.rotateZ(lean); k.prop(trunk, g, x, y0, z);
  const tx = x - Math.sin(lean) * h, ty = y0 + Math.cos(lean) * h;
  for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283 + R(), L = 2.6 + R() * 1.2, f = new THREE.PlaneGeometry(0.7, L, 1, 3); f.translate(0, L / 2, 0); const p = f.attributes.position; for (let j = 0; j < p.count; j++) { const t = p.getY(j) / L; p.setZ(j, -t * t * L * 0.55); p.setX(j, p.getX(j) * (1 - t * 0.8)); } f.rotateX(0.95 + R() * 0.5); f.rotateY(a); f.computeVertexNormals(); k.prop(leaf, f, tx, ty, z); }
  k.prop(trunk, new THREE.SphereGeometry(0.45, 6, 5), tx, ty - 0.2, z);
}

// ---- a ridge of hills round part of the horizon, with a painted face (houses, scrub, lights, lettering)
export function hills(k, key, { cx = 0, cz = 0, y0 = 0, r = 420, a0 = 0, a1 = Math.PI, h = 90, paint, fog = [0.7, 0.7, 0.7], seed = 1 } = {}) {
  const tex = cached('hills:' + key, () => {
    const W = 2048, H = 256, c = makeCanvas(W, H), g = c.getContext('2d'), R = lcg(seed * 131 + 9);
    g.clearRect(0, 0, W, H);
    paint(g, W, H, R);
    const t = canvasTex(c, { repeat: false }); return t;
  });
  const seg = 48, g = new THREE.CylinderGeometry(r, r, h, seg, 1, true, a0, a1 - a0);
  const m = new THREE.Mesh(g, cached('hillsM:' + key, () => new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, alphaTest: 0.02 })));
  m.position.set(cx, y0 + h / 2, cz); m.renderOrder = -1; m.userData.sharedGeo = false; k.root.add(m);
  void fog;
}
// a ridge line helper for hills(): returns y (0..1 of canvas height from the top) at u
export function ridge(R, n = 9) { const ph = [], am = []; for (let i = 0; i < n; i++) { ph.push(R() * 6.283); am.push((0.5 + R()) / (i + 1.5)); } return (u) => { let v = 0; for (let i = 0; i < n; i++) v += Math.sin(u * 6.283 * (i + 1) * 0.9 + ph[i]) * am[i]; return 0.5 + v * 0.22; }; }
