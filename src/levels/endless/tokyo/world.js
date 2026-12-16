import * as THREE from 'three';
import { makeCanvas, canvasTex } from '../../../textures.js';
import { makeRng } from '../../../rng.js';
import { Kit, VEST, cached, stdMat, glowMat, metalMat } from '../kit.js';
import { car, alcoveZs, finishAlcoves } from '../worlds.js';
import { buildCity } from './city.js';
import { Acc, rmMat, hex, signMat } from './kit.js';
import { signQuad } from './city.js';
import { signAtlas } from './signs.js';
import { signAtlas2 } from './signs2.js';
import { vendAtlas } from './vending.js';
import { FCELL } from './facade.js';

// =====================================================================================
//  TOKYO, a Center-gai back street at 23:40. Built from BAYHEM's Tokyo Scramble art: the tile
//  "pencil building" facades with interior-mapped lit windows, the Japanese sign atlases (blade
//  light boxes, neon, tenant directories, posters), lit shopfronts behind breakable glass, the
//  vending machine atlas, the red street gate, utility poles and sagging wires, a giant screen.
// =====================================================================================
function pavers() {
  return cached('tk:pavers', () => {
    const S = 512, c = makeCanvas(S, S), g = c.getContext('2d'), rng = makeRng(34);
    g.fillStyle = '#2c2624'; g.fillRect(0, 0, S, S);
    const bw = 32, bh = 16;
    for (let y = 0; y < S; y += bh) for (let x = -bw; x < S; x += bw) {
      const ox = ((y / bh) % 2) * bw / 2, k = rng(), base = k < 0.4 ? [112, 88, 78] : k < 0.85 ? [104, 100, 96] : [126, 108, 92], v = 0.7 + rng() * 0.3;
      g.fillStyle = `rgb(${Math.round(base[0] * v)},${Math.round(base[1] * v)},${Math.round(base[2] * v)})`; g.fillRect(x + ox + 1, y + 1, bw - 2, bh - 2);
    }
    for (let i = 0; i < 14000; i++) { g.fillStyle = `rgba(${rng() < 0.5 ? '0,0,0' : '255,255,255'},${0.14 * rng()})`; g.fillRect(rng() * S, rng() * S, 1 + rng() * 2, 1 + rng() * 2); }
    // wet patches: darker, they pick up the neon through the low roughness
    for (let i = 0; i < 9; i++) { const x = rng() * S, y = rng() * S, r = 30 + rng() * 70, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(6,8,14,0.5)'); gr.addColorStop(1, 'rgba(6,8,14,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    // the yellow tactile strip down one side
    g.fillStyle = '#c8a416'; g.fillRect(S * 0.82, 0, 22, S); g.fillStyle = 'rgba(90,70,10,0.6)'; for (let y = 4; y < S; y += 16) for (const x of [S * 0.82 + 3, S * 0.82 + 13]) g.fillRect(x, y, 5, 8);
    return canvasTex(c, { aniso: 8 });
  });
}

export function tokyo(scene, seed, depth) {
  const k = new Kit(scene, { L: 50, W: 11, seed });
  const rng = makeRng(seed * 31 + 7), R = (a, b) => a + (b - a) * rng();
  const hw = k.W / 2, D = 11;
  k.block(stdMat('tk:pave', { map: pavers(), roughness: 0.42, metalness: 0.15 }), 0, -0.1, -k.L / 2, k.W + 3, 0.2, k.L + 8, { col: false, uv: 8 });

  // ---- lots: pencil buildings down both sides (alleys where the goons come from), end blocks round the doors
  const lots = [];
  const dark = stdMat('alcoveDark', { color: 0x0b0c0e, roughness: 1 });
  for (const side of [-1, 1]) k.sideWall(side, alcoveZs(k, 2), (z0, z1) => {
    for (let z = z0; z < z1 - 0.01;) {
      let len = R(6, 10.5); if (z1 - (z + len) < 5) len = z1 - z;
      const r = side < 0 ? { x0: -hw - D, x1: -hw, face: 'e' } : { x0: hw, x1: hw + D, face: 'w' };
      lots.push({ ...r, z0: z, z1: z + len, hot: true, h: R(13, 30) });
      z += len;
    }
  }, { ah: 2.6, dark });
  const vw = VEST.hw + 0.25;
  for (const [zr, face] of [[-k.L, 's'], [0, 'n']]) {
    const z0 = face === 's' ? zr - D : zr, z1 = face === 's' ? zr : zr + D, tall = face === 's';
    lots.push({ x0: -hw - D, x1: -vw, z0, z1, face, hot: true, h: tall ? 30 : R(16, 24), noBill: true });
    lots.push({ x0: vw, x1: hw + D, z0, z1, face, hot: true, h: tall ? 30 : R(16, 24), noBill: true });
    // over the stair door: upper floors only (the door is the ground floor)
    lots.push({ x0: -vw, x1: vw, z0, z1, face, hot: false, far: true, h: tall ? 30 : 20, style: FCELL.darkPanel, noCol: true });
    k.block(dark, 0, (VEST.h + 0.25 + 4.2) / 2, zr + (face === 's' ? -0.2 : 0.2), vw * 2, 4.2 - VEST.h - 0.25, 0.4, { col: false });
    k.col.add([-hw - D, 0, Math.min(z0, z1)], [-vw, 30, Math.max(z0, z1)], { kind: 'bound', mat: 'concrete' });
    k.col.add([vw, 0, Math.min(z0, z1)], [hw + D, 30, Math.max(z0, z1)], { kind: 'bound', mat: 'concrete' });
  }
  // the skyline behind: far towers both sides and past the far end
  for (const side of [-1, 1]) for (let z = -k.L - 60; z < 40; z += R(16, 30)) {
    const w = R(14, 26), x = side * (hw + D + 6 + R(0, 26));
    lots.push({ x0: side < 0 ? x - w : x, x1: side < 0 ? x : x + w, z0: z, z1: z + R(12, 22), face: side < 0 ? 'e' : 'w', far: true, noCol: true, h: rng() < 0.3 ? R(60, 110) : R(30, 55), style: rng() < 0.5 ? FCELL.farGrid : FCELL.farGrid2, lit: 0.6 });
  }
  for (let x = -70; x < 70; x += R(16, 28)) lots.push({ x0: x, x1: x + R(12, 22), z0: -k.L - D - 40 - R(0, 30), z1: -k.L - D - 14, face: 's', far: true, noCol: true, h: R(45, 120), style: rng() < 0.5 ? FCELL.farGrid : FCELL.farGrid2, lit: 0.65 });
  // the giant screen over the exit (the room's far wall is a Shibuya-style corner)
  const screens = [[0, 12.6, -k.L + 0.36, 0, 12.5, 7.0, (seed % 7) + 0.3, [0, 6, 4, 2]]];
  const city = buildCity({ lots, screens, seed: 6061 + seed * 13 });
  k.root.add(city.root);
  for (const c of city.colliders) k.col.add(c.min, c.max, c.data);
  k.anim.push((dt) => city.update(dt));
  // shop windows: real glass you can shoot out
  const glass = cached('tk:glass', () => new THREE.MeshStandardMaterial({ color: 0xbfd8e8, transparent: true, opacity: 0.14, roughness: 0.04, metalness: 0.7, depthWrite: false }));
  for (const p of city.panes) { if (p.kind !== 'store') continue; const ax = Math.abs(p.n[0]) > 0.5; k.pane(glass, p.c[0], p.c[1], p.c[2], ax ? 0.05 : p.w, p.h, ax ? p.w : 0.05); }
  k.vestibule('in'); k.vestibule('out');

  // ---- street furniture, on BAYHEM's vertex-coloured prop material + sign atlases
  const P = new Acc({ rm: true }), S1 = new Acc(), S2 = new Acc(), V = new Acc();
  const { E: SE } = signAtlas(), { E: G2 } = signAtlas2(), { E: VE } = vendAtlas();
  const col = (min, max, kind, mat = 'metal', extra = {}) => k.col.add(min, max, { kind, mat, ...extra });
  // the red street gate with its lit name box, a third of the way in
  { const zG = -k.L * 0.3, gx = hw - 0.45;
    P.set({ col: hex(0xa8140e), rm: [0.45, 0.4, 0.15] });
    for (const x of [-gx, gx]) P.box(x - 0.24, 0, zG - 0.24, x + 0.24, 7.4, zG + 0.24);
    P.box(-gx - 0.7, 7.4, zG - 0.42, gx + 0.7, 7.9, zG + 0.42); P.box(-gx, 5.0, zG - 0.36, gx, 5.2, zG + 0.36);
    P.set({ col: hex(0x1a1a1c), rm: [0.5, 0.4, 0] }); P.box(-gx + 0.3, 5.2, zG - 0.3, gx - 0.3, 7.4, zG + 0.3);
    for (const [z, n] of [[zG + 0.31, [0, 0, 1]], [zG - 0.31, [0, 0, -1]]]) signQuad(S2, [0, 6.3, z], n, (gx - 0.3) * 2, 2.0, G2.arch.uv, 1.5);
    for (const x of [-gx, gx]) { P.set({ col: [1, 0.85, 0.6], rm: [0.3, 0, 2.6] }); P.box(x - 0.16, 3.9, zG + 0.25, x + 0.16, 4.6, zG + 0.3); col([x - 0.3, 0, zG - 0.3], [x + 0.3, 7.4, zG + 0.3], 'pole', 'metal', { small: true }); k.claim(x, zG, 0.6); } }
  // utility poles with transformers, wires sagging down and across the street
  const poles = [];
  for (let z = -4, i = 0; z > -k.L + 3; z -= 9, i++) {
    const x = (i % 2 ? 1 : -1) * (hw - 0.3), h = 10.5;
    if (!k.clearOf(x, z, 0.3)) continue;
    P.set({ col: hex(0x8e8c86), rm: [0.85, 0, 0] }); P.cyl(x, 0, z, 0.17, 0.13, h, 8);
    P.set({ col: hex(0x5a5a58), rm: [0.6, 0.4, 0] }); P.box(x - 0.9, h - 1.2, z - 0.06, x + 0.9, h - 1.08, z + 0.06); P.box(x - 0.6, h - 2.2, z - 0.06, x + 0.6, h - 2.1, z + 0.06);
    P.set({ col: hex(0x6a6e6a), rm: [0.6, 0.3, 0] }); P.cyl(x + 0.3, h - 3.6, z + 0.3, 0.32, 0.32, h - 2.6, 8);
    col([x - 0.2, 0, z - 0.2], [x + 0.2, h, z + 0.2], 'pole', 'concrete', { small: true }); k.claim(x, z, 0.5); poles.push([x, z, h]);
  }
  const wires = (a, b) => {
    P.set({ col: hex(0x101012), rm: [0.6, 0.2, 0] });
    for (const [dx, dy] of [[-0.8, -1.12], [0, -1.12], [0.8, -1.12], [-0.5, -2.15], [0.5, -2.15]]) {
      const n = 7, sag = 0.4 + Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.02; let prev = null;
      for (let i = 0; i <= n; i++) { const t = i / n, p = [a[0] + (b[0] - a[0]) * t + dx, a[2] + dy - sag * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t]; if (prev) P.tube(prev, p, 0.016, 3); prev = p; }
    }
  };
  for (let i = 0; i < poles.length - 2; i++) wires(poles[i], poles[i + 2]);
  for (let i = 0; i < poles.length - 1; i += 2) wires(poles[i], poles[i + 1]);
  // vending machines in twos and threes against the walls (cover, and they light the pavement)
  for (let i = 0; i < 5; i++) {
    const side = i % 2 ? 1 : -1, z = R(-k.L + 6, -6), n = rng() < 0.5 ? 2 : 3, x = side * (hw - 0.42);
    if (!k.clearOf(x, z, n * 0.6)) continue; k.claim(x, z, n * 0.6 + 0.3);
    for (let j = 0; j < n; j++) {
      const oz = z + (j - (n - 1) / 2) * 1.05, N = [-side, 0, 0], e = VE.vend[Math.floor(rng() * VE.vend.length)];
      P.set({ col: hex(0xd8d6d0), rm: [0.4, 0.3, 0] }); P.box(x - 0.38, 0, oz - 0.5, x + 0.38, 1.9, oz + 0.5);
      signQuad(V, [x - side * 0.385, 0.95, oz], N, 0.98, 1.84, e.uv, 1.25);
    }
    col([x - 0.4, 0, z - n * 0.53], [x + 0.4, 1.9, z + n * 0.53], 'cover');
  }
  // beer crates, A-frame menu boards, rubbish under the crow net, parked bikes, a takoyaki stall
  const crates = (x, z, n) => { for (let i = 0; i < n; i++) { P.set({ col: hex(rng() < 0.5 ? 0xd8a81a : 0xb8281c), rm: [0.6, 0, 0.04] }); P.box(x - 0.24, i * 0.3, z - 0.18, x + 0.24, i * 0.3 + 0.29, z + 0.18); } };
  const aframe = (x, z, side) => { P.set({ col: hex(0x2a1a10), rm: [0.7, 0, 0] }); P.box(x - 0.12, 0, z - 0.3, x + 0.12, 1.0, z + 0.3); const f = SE.plate[Math.floor(rng() * 6)]; for (const s of [1, -1]) signQuad(S1, [x + s * 0.125, 0.6, z], [s, 0, 0], 0.55, 0.4, [f.uv[0], f.uv[1], f.uv[2] * 0.6, f.uv[3]], 1.0); void side; };
  const bags = (x, z) => { for (let i = 0; i < 6; i++) { const bx = x + R(-0.6, 0.6), bz = z + R(-0.5, 0.5), r = R(0.25, 0.36); P.set({ col: rng() < 0.6 ? hex(0xd8dce0).map(v => v * 0.9) : hex(0x6a8ab8), rm: [0.35, 0, 0.06] }); P.cyl(bx, 0, bz, r, r * 0.55, r * 1.6, 8); } };
  const bike = (x, z, ang) => {
    const c = Math.cos(ang), s = Math.sin(ang), Q = (a, y) => [x + c * a, y, z - s * a];
    P.set({ col: hex([0x2a2a2a, 0x8a1a1a, 0x1a3a7a, 0xc8c8c0, 0x2a5a2a][Math.floor(rng() * 5)]), rm: [0.5, 0.5, 0] });
    for (const a of [-0.52, 0.52]) for (let i = 0; i < 8; i++) { const t0 = i / 8 * 6.283, t1 = (i + 1) / 8 * 6.283; P.tube(Q(a + Math.cos(t0) * 0.33, 0.33 + Math.sin(t0) * 0.33), Q(a + Math.cos(t1) * 0.33, 0.33 + Math.sin(t1) * 0.33), 0.018, 3); }
    P.tube(Q(-0.52, 0.33), Q(0, 0.35), 0.022, 4); P.tube(Q(0, 0.35), Q(0.45, 0.85), 0.022, 4); P.tube(Q(-0.52, 0.33), Q(-0.18, 0.85), 0.022, 4); P.tube(Q(-0.18, 0.85), Q(0.45, 0.85), 0.022, 4); P.tube(Q(0.45, 0.85), Q(0.52, 0.33), 0.022, 4); P.tube(Q(0.42, 0.85), Q(0.4, 1.02), 0.02, 4);
  };
  for (let i = 0; i < 9; i++) {
    const side = rng() < 0.5 ? -1 : 1, x = side * (hw - 0.8), z = R(-k.L + 5, -5), t = rng();
    if (!k.clearOf(x, z, 0.9)) continue; k.claim(x, z, 1.0);
    if (t < 0.3) { crates(x, z, 3); crates(x, z + 0.5, 2); crates(x - side * 0.5, z + 0.25, 3); col([x - 0.5, 0, z - 0.2], [x + 0.5, 0.95, z + 0.7], 'cover', 'wood'); }
    else if (t < 0.5) { bags(x, z); col([x - 0.8, 0, z - 0.7], [x + 0.8, 0.6, z + 0.7], 'cover', 'concrete', { noBullet: true }); }
    else if (t < 0.75) { aframe(x - side * 0.3, z, side); aframe(x - side * 0.3, z + 1.3, side); }
    else { for (let j = 0; j < 5; j++) bike(x + side * 0.1, z - 1.2 + j * 0.6, side > 0 ? -1.4 : 1.4); col([x - 0.6, 0, z - 1.6], [x + 0.6, 1.0, z + 1.6], 'cover', 'metal', { noBullet: true }); }
  }
  { let x = 0, z = 0, ok = false; for (let i = 0; i < 12 && !ok; i++) { x = (rng() < 0.5 ? -1 : 1) * (hw - 1.9); z = R(-k.L * 0.85, -k.L * 0.45); ok = k.clearOf(x, z, 1.7); }
    if (ok) { k.claim(x, z, 1.8);
      P.set({ col: hex(0x6a3a1c), rm: [0.7, 0, 0] }); P.box(x - 0.8, 0, z - 1.4, x + 0.8, 1.05, z + 1.4);
      P.set({ col: hex(0xc82a1c), rm: [0.6, 0, 0.1] }); P.box(x - 1.0, 2.2, z - 1.6, x + 1.0, 2.35, z + 1.6);
      P.set({ col: hex(0x3a3a3a), rm: [0.5, 0.6, 0] }); for (const [dx, dz] of [[-0.75, -1.35], [0.75, -1.35], [-0.75, 1.35], [0.75, 1.35]]) P.box(x + dx - 0.04, 1.05, z + dz - 0.04, x + dx + 0.04, 2.2, z + dz + 0.04);
      P.set({ col: hex(0xd8281c), rm: [0.6, 0, 1.6] }); for (const dz of [-1.2, 0, 1.2]) P.cyl(x - Math.sign(x) * 0.95, 1.45, z + dz, 0.2, 0.2, 1.95, 8);
      col([x - 0.8, 0, z - 1.4], [x + 0.8, 1.05, z + 1.4], 'cover', 'wood'); } }
  k.root.add(P.mesh(rmMat({ roughness: 1 }), { shadow: true }));
  const m1 = S1.mesh(signMat(signAtlas().tex)), m2 = S2.mesh(signMat(signAtlas2().tex)), mv = V.mesh(signMat(vendAtlas().tex));
  for (const m of [m1, m2, mv]) { m.renderOrder = 2; k.root.add(m); }

  // ---- the lattice tower over the roofs, lit orange (every Tokyo night shot has one)
  { const g = new THREE.Group(), red = glowMat('tk:towerR', 0xff5a1e, 1.5), wht = glowMat('tk:towerW', 0xfff0dc, 1.2); red.fog = false; wht.fog = false;
    const H = 150, n = 10; for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, r = (t) => 26 * Math.pow(1 - t, 1.9) + 1.2; const c = new THREE.Mesh(new THREE.CylinderGeometry(r(t1), r(t0), H / n, 4, 1, true), i % 2 ? wht : red); c.material.wireframe = false; c.position.y = H * (t0 + t1) / 2; c.rotation.y = Math.PI / 4; g.add(c); }
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 1.2, 40, 4), wht); sp.position.y = H + 20; g.add(sp);
    g.position.set(-38, 0, -k.L - 190); k.root.add(g); }

  car(k, -1.9, -k.L * 0.5, 0, 1); car(k, 2.0, -k.L * 0.78, Math.PI, 2);
  k.scatter(4, 0.8, (x, z) => { const h = k.pick([0.6, 0.9]); k.block(metalMat('tk', 0x50565e, 0.45, 0.7), x, h / 2, z, 1.0, h, 0.8, { kind: 'cover', uv: 1.5 }); });
  k.drumCluster(k.range(-1.5, 1.5), -k.L * 0.62, 2);
  finishAlcoves(k);
  k.meta = { id: 'tokyo', title: 'TOKYO', sub: '23:40  ·  CENTER-GAI', look: 'gold', dusk: 1, sunElev: 12, light: { sun: 0.22, hemi: 1.25, fog: [0.06, 0.05, 0.1], fogNear: 18, fogFar: 260, exposure: 1.0 }, setpiece: { kind: 'ram', x: k.r() < 0.5 ? -2.0 : 2.0, z: -k.L * 0.5 }, music: 1.0 };
  return k.finish();
}
