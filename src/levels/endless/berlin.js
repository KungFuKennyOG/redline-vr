import * as THREE from 'three';
import { box } from '../../geom.js';
import { makeCanvas, canvasTex } from '../../textures.js';
import { Kit, VEST, cached, stdMat, metalMat, glowMat, concMat } from './kit.js';
import { signBoard } from './landmarks.js';
import { alcoveZs, finishAlcoves } from './worlds.js';
import { lcg, tools } from './tijuana.js';

// =====================================================================================
//  BERLIN, a techno club in an old turbine hall at 03:10. An interior world.
//  Board-formed concrete, two rows of columns, an LED floor, a long bar with a lit bottle
//  wall behind breakable glass, speaker stacks for cover, lasers and beams in the haze,
//  a DJ gantry under a wall of LEDs, and a lighting truss with a mirror ball you can drop.
// =====================================================================================
const F = '900 96px "Barlow Condensed", Oswald, Impact, sans-serif';
function ledWall() {
  return cached('bl:led', () => { const W = 512, H = 256, c = makeCanvas(W, H), g = c.getContext('2d'), R = lcg(12); g.fillStyle = '#050208'; g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 16) { const h = 20 + Math.abs(Math.sin(x * 0.05) * 90) + R() * 90; const gr = g.createLinearGradient(0, H, 0, H - h); gr.addColorStop(0, '#ff1e6a'); gr.addColorStop(0.6, '#b01eff'); gr.addColorStop(1, '#1ee0ff'); g.fillStyle = gr; g.fillRect(x + 2, H - h, 12, h); }
    g.strokeStyle = '#ffffff'; g.lineWidth = 3; for (const r of [30, 52, 74]) { g.beginPath(); g.arc(W / 2, 80, r, 0, 6.3); g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,0.5)'; for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1.5); for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1.5, H);
    const t = canvasTex(c); const m = new THREE.MeshStandardMaterial({ color: 0x000000, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.6 }); m.userData.noShadow = true; return m; });
}
function floorLed() {
  return cached('bl:floor', () => { const S = 512, c = makeCanvas(S, S), g = c.getContext('2d'), R = lcg(4), C = ['#ff1e6a', '#b01eff', '#1ee0ff', '#1e3cff', '#ffffff', '#120818', '#120818', '#120818'];
    g.fillStyle = '#0a0a0c'; g.fillRect(0, 0, S, S); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = C[Math.floor(R() * C.length)]; g.fillRect(x * 64 + 3, y * 64 + 3, 58, 58); const gr = g.createRadialGradient(x * 64 + 32, y * 64 + 32, 4, x * 64 + 32, y * 64 + 32, 44); gr.addColorStop(0, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0.45)'); g.fillStyle = gr; g.fillRect(x * 64 + 3, y * 64 + 3, 58, 58); }
    const t = canvasTex(c); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.3 }); });
}
function bottles() {
  return cached('bl:bottles', () => { const W = 1024, H = 256, c = makeCanvas(W, H), g = c.getContext('2d'), R = lcg(21); g.fillStyle = '#1a0c06'; g.fillRect(0, 0, W, H);
    for (let r = 0; r < 3; r++) { const y0 = r * 85; const gr = g.createLinearGradient(0, y0, 0, y0 + 80); gr.addColorStop(0, '#3a1a08'); gr.addColorStop(1, '#ffb050'); g.fillStyle = gr; g.fillRect(0, y0, W, 80); g.fillStyle = '#0c0604'; g.fillRect(0, y0 + 80, W, 5);
      for (let x = 6; x < W - 10;) { const w = 9 + R() * 7, h = 40 + R() * 30, col = ['rgba(30,70,30,0.85)', 'rgba(90,40,10,0.85)', 'rgba(230,230,235,0.55)', 'rgba(20,20,30,0.9)', 'rgba(150,90,20,0.8)', 'rgba(40,60,110,0.8)'][Math.floor(R() * 6)]; g.fillStyle = col; g.fillRect(x, y0 + 80 - h, w, h); g.fillRect(x + w * 0.3, y0 + 80 - h - 12, w * 0.4, 12); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x + 1, y0 + 80 - h + 3, 1.5, h - 6); g.fillStyle = 'rgba(240,235,220,0.8)'; g.fillRect(x + 1, y0 + 80 - h * 0.55, w - 2, h * 0.25); x += w + 2 + R() * 4; } }
    const t = canvasTex(c); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.5 }); });
}
function speakerMat() {
  return stdMat('bl:spk', { map: cached('bl:spkT', () => { const S = 256, c = makeCanvas(S, S), g = c.getContext('2d'); g.fillStyle = '#121214'; g.fillRect(0, 0, S, S); g.strokeStyle = '#2a2a2e'; g.lineWidth = 6; g.strokeRect(5, 5, S - 10, S - 10);
    for (const [x, y, r] of [[128, 150, 86], [64, 44, 26], [192, 44, 26]]) { const gr = g.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, '#3c3c40'); gr.addColorStop(0.25, '#0a0a0c'); gr.addColorStop(0.85, '#1c1c20'); gr.addColorStop(1, '#3a3a3e'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); }
    return canvasTex(c); }), roughness: 0.75 });
}

export function berlin(scene, seed, depth) {
  const k = new Kit(scene, { L: 44, W: 18, seed }), HW = k.W / 2, H = 9, { P, rod } = tools(k);
  const conc = concMat('bl:wall2', [0.6, 0.6, 0.63], 61, true, 0.9), concD = concMat('bl:col2', [0.52, 0.52, 0.55], 63, true, 0.85), floorM = stdMat('bl:fl', { map: cached('bl:flT', () => { const S = 512, c = makeCanvas(S, S), g = c.getContext('2d'), R = lcg(3); g.fillStyle = '#4a4a50'; g.fillRect(0, 0, S, S); for (let n = 0; n < 9000; n++) { const v = 44 + R() * 50; g.fillStyle = `rgba(${v},${v},${v + 4},0.4)`; g.fillRect(R() * S, R() * S, 1 + R() * 3, 1 + R() * 3); } for (let n = 0; n < 30; n++) { g.fillStyle = `rgba(8,8,12,${0.1 + R() * 0.25})`; g.beginPath(); g.ellipse(R() * S, R() * S, 10 + R() * 50, 8 + R() * 30, R() * 3, 0, 6.3); g.fill(); } g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2; g.strokeRect(0, 0, S, S); return canvasTex(c); }), roughness: 0.6, metalness: 0 });
  const black = stdMat('bl:black', { color: 0x0c0c0e, roughness: 0.7 }), steel = metalMat('bl', 0x5a5e64, 0.45, 0.7), truss = metalMat('bl:tr', 0x9a9ea4, 0.4, 0.8);
  const mag = glowMat('bl:mag', 0xff1e6a, 1.6), cyan = glowMat('bl:cy', 0x1ee0ff, 1.5), vio = glowMat('bl:vi', 0x8a2eff, 1.7), warm = glowMat('bl:warm', 0xffa850, 1.3), redL = glowMat('bl:red', 0xff1808, 1.4);
  const GL = [mag, cyan, vio];
  // a sunken dance floor in the middle, a raised stage across the far end
  k.setProfile([[0, 0], [-34.5, 0], [-37, 1.2], [-k.L, 1.2]], [{ x0: -4.4, x1: 4.4, z0: -32, z1: -10, h: -0.9, r: 1.8 }]);
  k.ground(floorM, { uvW: 4, uvL: 4 }); k.steps(concD, -34.5, -37);
  k.lift = false; k.block(black, 0, H + 0.15, -k.L / 2, k.W + 6, 0.3, k.L + 8, { col: false }); k.lift = true;
  // ---- shell: concrete walls with light slots, doorways the goons come through lit red
  for (const side of [-1, 1]) k.sideWall(side, alcoveZs(k, 2), (z0, z1) => {
    k.block(conc, side * (HW + 0.5), H / 2, (z0 + z1) / 2, 1, H, z1 - z0, { kind: 'bound', uv: 4 });
    for (let z = z0 + 2; z < z1 - 1; z += 4) { const m = GL[Math.abs(Math.round(z)) % 3]; k.block(m, side * (HW - 0.03), 4.6, z, 0.05, 6.4, 0.09, { col: false }); }
  }, { ah: 2.5, dark: stdMat('bl:alc', { color: 0x1a0404, roughness: 1 }) });
  for (const a of k.alcoves) { k.block(redL, a.X - a.side * 0.03, 2.62, a.zc, 0.06, 0.08, 2.0, { col: false }); k.block(conc, a.X + a.side * 0.5, (H + 2.6) / 2, a.zc, 1, H - 2.6, 2.6, { col: false, uv: 4 }); }
  for (const z of [0, -k.L]) { const dir = z === 0 ? 1 : -1; k.endWall(z, (x0, x1) => k.block(conc, (x0 + x1) / 2, H / 2, z + dir * 0.5, x1 - x0, H, 1, { kind: 'bound', uv: 4 }), () => k.block(conc, 0, (H + VEST.h) / 2 + 0.2, z + dir * 0.5, VEST.door, H - VEST.h - 0.4, 1, { col: false, uv: 4 })); }
  k.vestibule('in'); k.vestibule('out');
  signBoard(k, 'NOTAUSGANG', 0, VEST.h + 0.35, -k.L + 0.06, 1.9, 0.42, 0, { fg: '#ffffff', bg: '#128a3c', font: F, glow: 1 });
  signBoard(k, 'KEINE FOTOS', -4.6, 3.2, -0.06, 3.2, 0.7, Math.PI, { fg: '#ff1e6a', bg: '#0a0a0c', font: F, glow: 1 });
  signBoard(k, 'GARDEROBE', 4.8, 3.2, -0.06, 3.0, 0.7, Math.PI, { fg: '#f4f0e6', bg: '#0a0a0c', font: F, glow: 0.9 });
  // ---- columns: two rows down the hall, a light ring on each
  const cz = []; for (let z = -6; z > -k.L + 4; z -= 8) cz.push(z);
  for (const z of cz) for (const sx of [-1, 1]) { const x = sx * 5.2; k.block(concD, x, H / 2, z, 0.8, H, 0.8, { kind: 'wall', uv: 3 }); k.claim(x, z, 0.9); k.block(GL[(Math.abs(z) / 8 | 0) % 3], x, 3.0, z, 0.86, 0.06, 0.86, { col: false }); k.block(black, x, 0.5, z, 0.9, 1.0, 0.9, { col: false }); }
  // ---- the dance floor: LED tiles between the columns
  { const z0 = -30.2, z1 = -11.8, g = new THREE.PlaneGeometry(5.2, z1 - z0); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5.2 / 5.2, uv.getY(i) * (z1 - z0) / 5.2); k.prop(floorLed(), g, 0, 0.014, (z0 + z1) / 2); }
  // ---- the bar down the right wall: counter you can vault, taps, a lit bottle wall behind glass you can shoot out
  { const bx = HW - 2.2, z0 = -30, z1 = -12, len = z1 - z0, zc = (z0 + z1) / 2, glass = cached('bl:glass', () => new THREE.MeshStandardMaterial({ color: 0xa8c8e8, transparent: true, opacity: 0.14, roughness: 0.05, metalness: 0.6, depthWrite: false }));
    k.block(black, bx, 0.55, zc, 0.8, 1.1, len, { kind: 'cover', cmat: 'wood' }); k.block(stdMat('bl:top', { color: 0x3a2414, roughness: 0.25, metalness: 0.2 }), bx, 1.13, zc, 1.0, 0.06, len + 0.2, { col: false }); k.block(mag, bx - 0.41, 0.12, zc, 0.03, 0.05, len, { col: false }); k.block(warm, bx - 0.45, 1.06, zc, 0.03, 0.03, len, { col: false });
    for (let z = z0 + 1; z < z1; z += 1.6) { P(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 10), '#1a1a1c', bx - 1.0, 0.78, z); P(new THREE.CylinderGeometry(0.03, 0.03, 0.76, 6), '#8a8e92', bx - 1.0, 0.39, z); P(new THREE.CylinderGeometry(0.17, 0.2, 0.03, 10), '#8a8e92', bx - 1.0, 0.015, z); }
    for (let z = z0 + 3; z < z1; z += 6) { P(box(0.14, 0.34, 0.5), '#b8bcc0', bx, 1.33, z); for (const d of [-0.15, 0, 0.15]) P(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 6), '#1a1a1c', bx - 0.08, 1.56, z + d); }
    for (let n = 0; n < 16; n++) P(new THREE.CylinderGeometry(0.035, 0.03, 0.13, 8), ['#d8e8f0', '#e8c070', '#c84040'][n % 3], bx + k.range(-0.3, 0.3), 1.22, k.range(z0 + 0.5, z1 - 0.5));
    { const g = new THREE.PlaneGeometry(len, 2.3); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 9); g.rotateY(-Math.PI / 2); k.prop(bottles(), g, HW - 0.3, 2.35, zc); k.block(black, HW - 0.15, 2.35, zc, 0.3, 2.7, len + 0.4, { col: false }); }
    for (let z = z0; z < z1 - 0.01; z += 3) k.pane(glass, HW - 0.55, 2.35, z + 1.5, 0.04, 2.3, 2.94);
    signBoard(k, 'BAR', HW - 0.62, 4.4, zc, 3.4, 1.1, -Math.PI / 2, { fg: '#ffa850', bg: '#0a0a0c', font: F, glow: 1 }); k.claim(bx - 0.4, zc, 0.1); for (let z = z0; z <= z1; z += 2) k.claim(bx - 0.5, z, 1.3); }
  // ---- left wall: booths (low sofas round a table), speaker stacks at the corners of the floor
  for (let z = -13; z > -31; z -= 5.2) { const x = -HW + 1.0; if (!k.clearOf(x, z, 1.2)) continue; k.block(stdMat('bl:sofa', { color: 0x3a0c1c, roughness: 0.6 }), x - 0.45, 0.45, z, 0.9, 0.9, 3.4, { kind: 'cover', cmat: 'wood' }); k.block(stdMat('bl:sofa', { color: 0x3a0c1c, roughness: 0.6 }), x - 0.72, 1.1, z, 0.36, 0.6, 3.4, { col: false }); k.block(black, x + 0.9, 0.36, z, 0.8, 0.72, 1.3, { kind: 'cover', cmat: 'wood' }); k.block(vio, x + 0.9, 0.73, z, 0.7, 0.02, 1.2, { col: false }); k.claim(x, z, 2.0); }
  const spk = speakerMat();
  const stackSpk = (x, z, n) => { for (let j = 0; j < n; j++) { const g = box(1.1, 1.0, 0.9); const uv = g.attributes.uv; k.prop(spk, g, x, 0.5 + j * 1.0, z); } k.col.add([x - 0.55, 0, z - 0.45], [x + 0.55, n, z + 0.45], { kind: n > 1 ? 'wall' : 'cover', mat: 'wood' }); k.claim(x, z, 1.0); };
  stackSpk(-3.6, -k.L + 4.2, 3); stackSpk(3.6, -k.L + 4.2, 3); stackSpk(-7.6, -7.5, 2);
  k.scatter(6, 0.8, (x, z, i) => { if (i % 2) stackSpk(x, z, 1); else { P(box(1.2, 0.9, 0.7), '#18181a', x, 0.45, z); P(box(1.24, 0.04, 0.74), '#8a8e92', x, 0.92, z); for (const d of [-0.5, 0.5]) P(box(0.06, 0.9, 0.74), '#8a8e92', x + d, 0.45, z); k.col.add([x - 0.6, 0, z - 0.35], [x + 0.6, 0.94, z + 0.35], { kind: 'cover', mat: 'metal' }); } });
  k.drumCluster(-6.5, -k.L * 0.52, 3); k.drumCluster(6.4, -k.L * 0.2, 2);
  // ---- the DJ gantry over the exit, under a wall of LEDs
  { const z = -k.L + 1.3; k.block(black, 0, 3.3, z, 7, 0.25, 2.4, { col: false }); for (const sx of [-1, 1]) k.block(steel, sx * 3.3, 1.6, z + 0.9, 0.2, 3.2, 0.2, { kind: 'pole', cmat: 'metal', data: { small: true } });
    k.block(black, 0, 3.95, z + 0.8, 3.2, 1.0, 0.7, { col: false }); k.block(cyan, 0, 3.6, z + 1.16, 3.2, 0.05, 0.02, { col: false }); for (const dx of [-0.9, 0.9]) P(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 16), '#2a2a2e', dx, 4.48, z + 0.8); P(box(0.7, 0.08, 0.5), '#3a3a40', 0, 4.49, z + 0.8);
    const g = new THREE.PlaneGeometry(15, 5.2); k.prop(ledWall(), g, 0, 6.2, -k.L + 0.04); const lw = ledWall(); let t = 0; k.anim.push((dt) => { t += dt; lw.emissiveIntensity = 0.85 + 0.45 * Math.pow(Math.max(0, Math.sin(t * 13.6)), 6); lw.emissiveMap.offset.x = Math.floor(t * 4) * 0.03125; }); }
  // ---- ceiling: ducts, a truss grid, tube lights, lasers and beams turning in the haze
  k.lift = false;
  for (const x of [-6.5, 6.5]) { const g = new THREE.CylinderGeometry(0.5, 0.5, k.L, 10); g.rotateX(Math.PI / 2); k.prop(steel, g, x, H - 0.8, -k.L / 2); }
  for (const z of cz) { k.block(truss, 0, H - 1.5, z, k.W, 0.3, 0.3, { col: false }); for (let x = -HW + 1; x < HW; x += 2) k.block(GL[(Math.abs(x + z) | 0) % 3], x, H - 1.72, z, 1.2, 0.06, 0.08, { col: false }); }
  { const beamM = (c) => cached('bl:beam' + c, () => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    const heads = [];
    for (let i = 0; i < 6; i++) { const grp = new THREE.Group(); grp.position.set((i % 2 ? 1 : -1) * 3.2, H - 1.7, -8 - Math.floor(i / 2) * 9.5); const g = new THREE.ConeGeometry(0.5, 8.5, 12, 1, true); g.translate(0, -4.25, 0); const m = new THREE.Mesh(g, beamM([0xff1e6a, 0x1ee0ff, 0x8a2eff][i % 3])); m.renderOrder = 3; grp.add(m); k.root.add(grp); heads.push(grp); }
    const lasers = [];
    for (let i = 0; i < 2; i++) { const grp = new THREE.Group(); grp.position.set(0, H - 1.0, -16 - i * 12); for (let j = 0; j < 7; j++) { const g = new THREE.CylinderGeometry(0.012, 0.012, 16, 4, 1, true); g.translate(0, -8, 0); const m = new THREE.Mesh(g, beamM(i ? 0x30ff60 : 0xff2020).clone()); m.material.opacity = 0.5; m.rotation.z = (j - 3) * 0.22; grp.add(m); } k.root.add(grp); lasers.push(grp); }
    let t = seed; k.anim.push((dt) => { t += dt; heads.forEach((h, i) => { h.rotation.x = Math.sin(t * 1.3 + i * 1.7) * 0.55; h.rotation.z = Math.cos(t * 0.9 + i * 2.3) * 0.6; }); lasers.forEach((l, i) => { l.rotation.y = t * (i ? -0.7 : 0.9); l.rotation.x = Math.sin(t * 0.6 + i) * 0.35; }); }); }
  // ---- the rig over the floor: a square of truss, par cans, a mirror ball. Shoot the shackle and it comes down.
  const gz = -k.L * 0.55, gx = k.range(-1, 1), RY = 6.4;
  const rig = new THREE.Group();
  { const tm = truss, add = (g, m, x, y, z) => { const me = new THREE.Mesh(g, m); me.position.set(x, y, z); rig.add(me); return me; };
    for (const dz of [-1.1, 1.1]) for (const dy of [0, 0.4]) add(box(6, 0.07, 0.07), tm, 0, dy, dz); for (const dx of [-3, 3]) for (const dy of [0, 0.4]) add(box(0.07, 0.07, 2.2), tm, dx, dy, 0);
    for (let x = -3; x <= 3; x += 0.75) for (const dz of [-1.1, 1.1]) add(box(0.04, 0.4, 0.04), tm, x, 0.2, dz);
    for (let i = 0; i < 8; i++) { const x = -2.6 + (i % 4) * 1.75, dz = i < 4 ? -1.1 : 1.1; add(new THREE.CylinderGeometry(0.16, 0.2, 0.36, 10), black, x, -0.26, dz); add(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 10), GL[i % 3], x, -0.45, dz); }
    const ballM = cached('bl:ball', () => { const c = makeCanvas(128, 64), g = c.getContext('2d'), R = lcg(2); for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) { const v = 90 + R() * 165; g.fillStyle = `rgb(${v},${v},${Math.min(255, v + 20)})`; g.fillRect(x * 8, y * 8, 7, 7); } const t = canvasTex(c); t.repeat.set(3, 3); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.35, metalness: 0.9, roughness: 0.15 }); });
    const ball = add(new THREE.SphereGeometry(0.85, 20, 14), ballM, 0, -1.25, 0); add(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 5), black, 0, -0.2, 0);
    k.anim.push((dt) => { ball.rotation.y += dt * 0.8; }); }
  for (const dx of [-2.8, 2.8]) rod(steel, [gx + dx, RY + 0.4, gz], [gx + dx, H, gz], 0.02);
  k.lift = true;
  finishAlcoves(k);
  k.meta = { id: 'berlin', title: 'BERLIN', sub: '03:10  ·  TURBINENHALLE', look: 'steel', dusk: 0.6, sunElev: 60, light: { sun: 0.05, hemi: 1.7, sky: 0.04, fog: [0.15, 0.06, 0.19], fogNear: 6, fogFar: 100, exposure: 1.2 }, setpiece: { kind: 'drop', x: gx, z: gz, y: RY, body: rig, rest: 1.7 + k.hAt(gx, gz), h: 1.2 }, music: 1.0, interior: true };
  return k.finish();
}
