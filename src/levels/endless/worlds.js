import * as THREE from 'three';
import { box } from '../../geom.js';
import { buildCivilian } from '../../vehicles.js';
import { skylineTexture } from '../../textures.js';
import { Kit, VEST, cached, paintTex, stdMat, facadeMat, shopFacadeMat, metalMat, concMat, glowMat, signMat } from './kit.js';

// =====================================================================================
//  ENDLESS worlds. Every door opens somewhere else: another country, another hour.
//  Each builder returns a finished Kit with `meta` (title card, light, set piece).
// =====================================================================================
const PAINTS = [0x7a1912, 0x1c2633, 0xb9b6ae, 0x2c2e31, 0x5b6a72, 0xd8d3c6, 0x3a4a3a, 0x8c6a2e, 0x10131a, 0x9aa0a4];
const paint = (i) => cached('paint:' + i, () => new THREE.MeshPhysicalMaterial({ color: PAINTS[i % PAINTS.length], metalness: 0.35, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2, envMapIntensity: 1.2 }));

function car(k, x, z, yaw, style = Math.floor(k.r() * 3)) {
  const v = buildCivilian(paint(Math.floor(k.r() * PAINTS.length)), style);
  v.root.position.set(x, 0, z); v.root.rotation.y = yaw;
  v.root.traverse(o => { if (o.isMesh) o.castShadow = o !== v.blob; });
  k.root.add(v.root);
  const side = Math.abs(Math.sin(yaw)) > 0.7, hx = side ? v.half.z : v.half.x, hz = side ? v.half.x : v.half.z;
  const b = k.col.add([x - hx, 0, z - hz], [x + hx, 1.38, z + hz], { kind: 'car', mat: 'metal' });
  const c = { v, box: b, hp: 9, state: 'ok', fuse: 0, smokeT: 0, pos: v.root.position.clone(), yaw };
  b.data.ref = c; k.cars.push(c); k.claim(x, z, Math.max(hx, hz) + 0.3);
  return c;
}
// a ring of city blocks around the room, standing on baseY
function cityRing(k, baseY, seed, { n = 90, near = 34, far = 300, emissive = 0.06, hMin = 14, hMax = 60, tallP = 0.18, skyline = true } = {}) {
  let s = seed * 7919 + 1; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const sets = [0, 1, 2].map(i => ({ mat: cached('ring:' + i + ':' + emissive, () => {
    const m = facadeMat(220 + i * 37, emissive).clone();
    m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.emissiveMap.wrapS = m.emissiveMap.wrapT = THREE.RepeatWrapping;
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        float horiz = abs(normal.x) > 0.5 ? sc.z : sc.x;
        vec2 rep = vec2(horiz / 22.0, sc.y / 21.0);
        if (abs(normal.y) > 0.5) rep = vec2(0.0);
        vMapUv = uv * rep; vEmissiveMapUv = vMapUv;
      }`);
    };
    return m;
  }), list: [] }));
  const cz = -k.L / 2;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = near + Math.pow(r(), 0.7) * (far - near);
    const x = Math.cos(a) * d * 1.1, z = cz + Math.sin(a) * d * 1.2;
    const w = 14 + r() * 24, dd = 14 + r() * 24;
    if (Math.abs(x) < k.W / 2 + w / 2 + 6 && z < dd / 2 + 10 && z > -k.L - dd / 2 - 10) continue;
    const h = (r() < tallP ? hMax + r() * hMax * 1.6 : hMin + r() * (hMax - hMin)) * (d > 160 ? 1.3 : 1);
    sets[i % 3].list.push([x, z, w, dd, h, r() * 0.3]);
  }
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  const geo = cached('ringGeo', () => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; });
  for (const st of sets) {
    if (!st.list.length) continue;
    const im = new THREE.InstancedMesh(geo, st.mat, st.list.length); im.userData.sharedGeo = true;
    st.list.forEach(([x, z, w, d, h, rot], i) => { q.setFromAxisAngle(Y, rot); M.compose(new THREE.Vector3(x, baseY, z), q, new THREE.Vector3(w, h, d)); im.setMatrixAt(i, M); });
    im.frustumCulled = false; k.root.add(im);
  }
  if (skyline) {
    const t = cached('skyl', () => { const t = skylineTexture(3); t.repeat.set(5, 1); return t; });
    const g = new THREE.CylinderGeometry(800, 800, 240, 48, 1, true);
    const m = new THREE.Mesh(g, cached('skylM', () => new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.BackSide, fog: true, depthWrite: false })));
    m.position.set(0, baseY + 90, cz); m.renderOrder = -1; k.root.add(m);
  }
}
function hutAlcove(k, x, z, mat) {
  // a little bulkhead with its mouth toward +z (the way you come from): goons step out of it
  const w = 2.4, d = 2.2, h = 2.5, t = 0.2;
  k.block(mat, x - w / 2, h / 2, z - d / 2, t, h, d, { kind: 'bound' });
  k.block(mat, x + w / 2, h / 2, z - d / 2, t, h, d, { kind: 'bound' });
  k.block(mat, x, h / 2, z - d, w + t, h, t, { kind: 'bound' });
  k.block(mat, x, h + 0.1, z - d / 2, w + t * 2, 0.2, d + t, { col: false });
  k.block(stdMat('alcoveDark', { color: 0x0b0c0e, roughness: 1 }), x, h / 2, z - d + 0.16, w - t, h, 0.05, { col: false });
  k.alcoves.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d, z1: z, side: 0, zc: z - d / 2, X: x, spawn: [x, z - d * 0.55], out: [x + k.range(-1, 1), z + 2.2] });
  k.claim(x, z - d / 2, 2.4);
}
const alcoveZs = (k, n) => { const out = []; for (let i = 0; i < n; i++) out.push(-k.L * (0.3 + 0.6 * (i + 0.5) / n) + k.range(-1.5, 1.5)); return out; };
function finishAlcoves(k) {
  for (const a of k.alcoves) if (!a.spawn) { const ad = a.x1 - a.x0; a.spawn = [a.X + a.side * ad * 0.55, a.zc]; a.out = [a.X - a.side * 2.4, a.zc + k.range(-1, 1)]; }
}
function lamp(k, x, z, h, glow, pole) {
  k.block(pole, x, h / 2, z, 0.14, h, 0.14, { kind: 'pole', cmat: 'metal', data: { small: true } });
  k.block(pole, x, h, z, 1.3, 0.08, 0.1, { col: false });
  k.block(glow, x, h - 0.08, z, 1.2, 0.08, 0.26, { col: false });
  k.claim(x, z, 0.5);
}

// ------------------------------------------------------------------------------------- 1. MOSCOW, rooftops, overcast noon
//  Three buildings in a row. You leap the first alley roof to roof; the second leap goes through a window.
function moscow(scene, seed, depth) {
  const k = new Kit(scene, { L: 47, W: 22, seed, outsideY: -42 });
  const segs = [[-17, 0], [-37, -21], [-k.L, -41]]; // [z0, z1] of each building
  k.gaps.push({ z0: -21, z1: -17 }, { z0: -41, z1: -37, window: true, xMax: 3.4 });
  const roof = stdMat('ms:roof', { map: paintTex('msroof', 512, '#4a4d50', (x, S, r) => {
    x.strokeStyle = 'rgba(20,20,22,0.5)'; x.lineWidth = 3; for (let i = 0; i < S; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, S); x.stroke(); }
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '15,15,18' : '110,112,115'},${0.1 + r() * 0.2})`; x.beginPath(); x.ellipse(r() * S, r() * S, 10 + r() * 50, 6 + r() * 26, r() * 3, 0, 6.3); x.fill(); }
  }), roughness: 0.95 });
  const conc = concMat('ms', [0.6, 0.6, 0.58], 11), steel = metalMat('ms', 0x8d949a, 0.5, 0.7), rust = metalMat('msr', 0x6b4a36, 0.8, 0.4);
  const haz = stdMat('vestHaz', { color: 0xd8a516, roughness: 0.7 });
  const towers = [facadeMat(331, 0.04), facadeMat(377, 0.04), facadeMat(289, 0.04)];
  segs.forEach(([z0, z1], i) => {
    const len = z1 - z0, zc = (z0 + z1) / 2, pad0 = i === 2 ? VEST.len + 0.6 : 0, pad1 = i === 0 ? VEST.len + 0.6 : 0;
    k.block(roof, 0, -0.25, zc, k.W, 0.5, len, { col: false, uv: 8 });
    k.block(towers[i], 0, -21.5, zc + (pad1 - pad0) / 2, k.W + 0.6, 42, len + pad0 + pad1 - 0.02, { col: false, uv: 21 });
    if (i < 2) for (const X of [-k.W / 2 - 0.2, k.W / 2 + 0.2]) k.block(conc, X, 0.55, zc, 0.4, 1.1, len, { kind: 'bound' });
  });
  // take-off and landing lines at the alley edges
  for (const g of k.gaps) for (const z of [g.z1 + 0.35, g.z0 - 0.35]) if (!(g.window && z < g.z0)) k.block(haz, 0, 0.006, z, g.window ? 7 : k.W - 1, 0.012, 0.3, { col: false });
  k.endWall(0, (x0, x1, z) => k.block(conc, (x0 + x1) / 2, 0.55, z + 0.2, x1 - x0, 1.1, 0.4, { kind: 'bound' }));
  // the third building: you come in through its top-floor window. A strip of gutted office, then the stair door.
  { const z1 = -41, z0 = -k.L, H = 3.0, wallM = stdMat('ms:int', { color: 0x5f6661, roughness: 0.95 }), glass = cached('hk:glass', () => new THREE.MeshStandardMaterial({ color: 0x8fb8d8, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.6, depthWrite: false }));
    k.block(conc, 0, H + 0.2, (z0 + z1) / 2, k.W + 0.6, 0.4, z1 - z0 + 0.4, { col: false });
    for (const X of [-k.W / 2 - 0.2, k.W / 2 + 0.2]) k.block(conc, X, H / 2, (z0 + z1) / 2, 0.4, H, z1 - z0, { kind: 'bound' });
    for (const s of [-1, 1]) k.block(conc, s * (k.W / 4 + 1.75), H / 2, z1 - 0.15, k.W / 2 - 3.5, H, 0.3, { kind: 'bound' });
    k.block(conc, 0, H - 0.2, z1 - 0.15, 7, 0.4, 0.3, { col: false });
    for (let x = -3.5; x < 3.49; x += 2.333) { k.pane(glass, x + 1.166, (H - 0.4) / 2, z1 - 0.15, 2.28, H - 0.4, 0.05); k.block(steel, x, H / 2, z1 - 0.15, 0.07, H, 0.12, { col: false }); }
    k.block(steel, 3.5, H / 2, z1 - 0.15, 0.07, H, 0.12, { col: false });
    k.endWall(z0, (x0, x1, z) => k.block(wallM, (x0 + x1) / 2, H / 2, z - 0.15, x1 - x0, H, 0.3, { kind: 'bound' }));
    for (const X of [-7, 0, 7]) k.block(glowMat('ms:lamp', 0xe8f2ff, 1.4), X, H - 0.03, (z0 + z1) / 2, 1.4, 0.05, 0.2, { col: false });
    // gutted office: dado stripe, columns, dust-sheeted desks, stacked boxes
    k.endWall(z0, (x0, x1, z) => k.block(stdMat('ms:dado', { color: 0x7a2a26, roughness: 0.9 }), (x0 + x1) / 2, 1.0, z + 0.01, x1 - x0, 0.14, 0.02, { col: false }));
    for (const X of [-6.2, 6.2]) k.block(conc, X, H / 2, (z0 + z1) / 2 + 0.6, 0.5, H, 0.5, { kind: 'cover' });
    const sheet = stdMat('ms:sheet', { color: 0xb9b6ab, roughness: 1 }), card = stdMat('ms:card', { color: 0x8a6a45, roughness: 0.95 });
    for (const [X, Z] of [[-8.6, z0 + 1.3], [8.4, z0 + 1.5], [-4.6, z1 - 1.6]]) { k.block(sheet, X, 0.4, Z, 1.7, 0.8, 0.8, { kind: 'cover', cmat: 'wood' }); k.block(card, X + 0.3, 0.98, Z, 0.5, 0.36, 0.4, { col: false }); }
    for (const [X, Z] of [[5.0, z1 - 1.4], [9.6, z1 - 1.2]]) { k.block(card, X, 0.3, Z, 0.7, 0.6, 0.6, { kind: 'cover', cmat: 'wood' }); k.block(card, X + 0.1, 0.82, Z + 0.05, 0.55, 0.44, 0.5, { col: false }); }
  }
  k.vestibule('in'); k.vestibule('out');
  // the Soviet rooftop: bulkheads (they come out of these), vent stacks, AC boxes, a water tank, antenna masts
  for (const [x, z] of [[-6.5, -9], [6.5, -27], [-5.5, -32]]) hutAlcove(k, x + k.range(-1, 1), z + k.range(-0.6, 0.6), conc);
  for (const [z0, z1, n] of [[-14, -5, 3], [-34, -24, 4]]) {
    k.scatter(n, 1.1, (x, z) => { k.block(steel, x, 0.55, z, 1.7, 1.1, 1.2, { kind: 'cover', cmat: 'metal', uv: 1.5 }); k.block(rust, x, 1.13, z, 1.3, 0.06, 0.8, { col: false }); }, { z0, z1 });
    k.scatter(2, 0.9, (x, z) => { k.block(conc, x, 1.1, z, 1.1, 2.2, 1.1, { kind: 'cover' }); k.block(steel, x, 2.5, z, 0.5, 0.6, 0.5, { col: false }); }, { z0, z1 });
  }
  { const x = k.W / 2 - 3, z = -31; if (k.clearOf(x, z, 1.6)) { for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.block(rust, x + dx, 1.6, z + dz, 0.16, 3.2, 0.16, { kind: 'pole', cmat: 'metal', data: { small: true } });
    const g = new THREE.CylinderGeometry(1.7, 1.7, 2.6, 14); k.prop(rust, g, x, 4.5, z); k.claim(x, z, 2); } }
  for (let i = 0; i < 4; i++) { const x = k.range(-k.W / 2 + 1, k.W / 2 - 1), z = k.range(-35, -3); if (!k.clearOf(x, z, 0.4)) continue; k.block(steel, x, 3, z, 0.06, 6, 0.06, { col: false }); k.block(steel, x, 4.6, z, 1.6, 0.04, 0.04, { col: false }); }
  k.drumCluster(k.range(-6, 6), -29, 3);
  cityRing(k, -42, seed, { n: 110, emissive: 0.05, hMin: 20, hMax: 46, tallP: 0.12 });
  finishAlcoves(k);
  k.meta = { id: 'moscow', title: 'MOSCOW', sub: '14:10  ·  ROOFTOPS', look: 'steel', dusk: 0.12, sunElev: 50, light: { fogNear: 40, fogFar: 520 }, setpiece: { kind: 'gunship', side: k.r() < 0.5 ? -1 : 1, z: -29 }, music: 0.9 };
  return k.finish();
}

// ------------------------------------------------------------------------------------- 2. TOKYO, back streets, night
function tokyo(scene, seed, depth) {
  const k = new Kit(scene, { L: 48, W: 12, seed });
  const road = stdMat('tk:road', { map: paintTex('tkroad', 512, '#1d1f24', (x, S, r) => {
    for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '70,90,140' : '160,60,120'},${0.05 + r() * 0.08})`; x.beginPath(); x.ellipse(r() * S, r() * S, 20 + r() * 80, 10 + r() * 30, r() * 3, 0, 6.3); x.fill(); }
    x.fillStyle = 'rgba(230,230,220,0.7)'; x.fillRect(S * 0.5 - 4, 0, 8, S * 0.4);
  }), roughness: 0.28, metalness: 0.2 });
  const dark = concMat('tk', [0.26, 0.27, 0.3], 17), steel = metalMat('tk', 0x50565e, 0.45, 0.7);
  k.block(road, 0, -0.1, -k.L / 2, k.W + 5, 0.2, k.L, { col: false, uv: 6 });
  const fac = [shopFacadeMat(411), shopFacadeMat(457), shopFacadeMat(503)];
  for (const side of [-1, 1]) k.sideWall(side, alcoveZs(k, 2), (z0, z1) => {
    // split the run into buildings of different heights
    for (let z = z0; z < z1 - 0.01;) { const len = Math.min(z1 - z, k.range(6, 11)), h = k.range(11, 24); k.block(k.pick(fac), side * (k.W / 2 + 3), h / 2, z + len / 2, 6, h, len, { kind: 'bound', uv: 20 }); z += len; }
  }, { ah: 2.6 });
  for (const z of [0, -k.L]) { const zz = z === 0 ? 3 : -3; k.endWall(z, (x0, x1) => k.block(fac[0], (x0 + x1) / 2, 9, z + zz, x1 - x0, 18, 6, { kind: 'bound', uv: 20 }), () => k.block(fac[0], 0, (18 + VEST.h) / 2 + 0.2, z + zz, VEST.door, 18 - VEST.h - 0.4, 6, { col: false, uv: 20 })); }
  k.vestibule('in'); k.vestibule('out');
  // neon: blade signs up the walls, both sides, every few metres
  const NEON = [['RAMEN', '#ff3d6e'], ['KARAOKE', '#35e0ff'], ['BAR', '#ffd23d'], ['24H', '#5dff8a'], ['HOTEL', '#ff5df0'], ['SUSHI', '#ff7a2e'], ['ARCADE', '#7d8bff'], ['SAUNA', '#ff3d3d']];
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1, z = -3 - (i / 12) * (k.L - 6) + k.range(-1, 1), y = k.range(3.6, 8.5), [txt, col] = NEON[(i + seed) % NEON.length];
    const m = signMat('neon:' + txt, txt, col, '#08080c', { glow: 2.2, w: 96, h: 320, font: 'bold 78px Anton, Impact, sans-serif' });
    // vertical blade: text stacked by rotating the quad
    const g = box(0.14, 2.8, 0.9); k.prop(m, g, side * (k.W / 2 - 0.5), y, z);
    k.block(glowMat('neonc:' + col, new THREE.Color(col).getHex(), 2.4), side * (k.W / 2 - 0.5), y - 1.5, z, 0.16, 0.08, 0.95, { col: false });
  }
  // street furniture: vending machines (lit), crates, bins, kei vans, bikes racks, paper lanterns over the road
  const vend = [glowMat('vendA', 0x9fe8ff, 1.3), glowMat('vendB', 0xff5a5a, 1.1), glowMat('vendC', 0xfff2b0, 1.2)];
  for (let i = 0; i < 6; i++) { const side = i % 2 ? 1 : -1, z = k.range(-k.L + 5, -5), x = side * (k.W / 2 - 0.5); if (!k.clearOf(x, z, 0.7)) continue; k.claim(x, z, 0.8); k.block(steel, x, 0.95, z, 0.8, 1.9, 1.1, { kind: 'cover', cmat: 'metal' }); k.block(k.pick(vend), x - side * 0.41, 1.15, z, 0.03, 1.2, 0.9, { col: false }); }
  car(k, -2.6, -k.L * 0.36, 0, 1); car(k, 2.8, -k.L * 0.68, Math.PI, 2);
  k.scatter(7, 0.8, (x, z) => { const h = k.pick([0.6, 0.9, 1.2]); k.block(k.pick([dark, steel]), x, h / 2, z, 1.0, h, 0.8, { kind: 'cover', uv: 1.5 }); });
  k.scatter(2, 1.0, (x, z) => k.block(metalMat('tkbin', 0x2d5c46, 0.7, 0.4), x, 0.6, z, 1.6, 1.2, 1.0, { kind: 'cover', cmat: 'metal' }));
  const lant = glowMat('lantern', 0xff4a28, 2.0);
  for (let z = -6; z > -k.L + 4; z -= 7) { k.block(steel, 0, 5.2, z, k.W, 0.02, 0.02, { col: false }); for (let x = -k.W / 2 + 1.2; x < k.W / 2; x += 1.9) { const g = new THREE.SphereGeometry(0.2, 8, 6); g.scale(1, 1.25, 1); k.prop(lant, g, x, 5.0 - Math.abs(Math.sin(x)) * 0.25, z); } }
  k.drumCluster(k.range(-2, 2), -k.L * 0.5, 2);
  finishAlcoves(k);
  k.meta = { id: 'tokyo', title: 'TOKYO', sub: '23:40  ·  BACK STREETS', look: 'gold', dusk: 1, sunElev: 12, light: { sun: 0.25, hemi: 1.15, fog: [0.07, 0.05, 0.12], fogNear: 14, fogFar: 150, exposure: 1.05 }, setpiece: { kind: 'ram', x: k.r() < 0.5 ? -2.4 : 2.4, z: -k.L * 0.5 }, music: 1.0 };
  return k.finish();
}

// ------------------------------------------------------------------------------------- 3. TIJUANA, mercado, golden hour
function tijuana(scene, seed, depth) {
  const k = new Kit(scene, { L: 44, W: 18, seed });
  const ground = stdMat('tj:ground', { map: paintTex('tjground', 512, '#b59a78', (x, S, r) => {
    x.strokeStyle = 'rgba(70,50,35,0.35)'; x.lineWidth = 2; for (let i = 0; i <= S; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, S); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(S, i); x.stroke(); }
    for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(60,40,25,${0.05 + r() * 0.12})`; x.beginPath(); x.ellipse(r() * S, r() * S, 10 + r() * 40, 8 + r() * 24, r() * 3, 0, 6.3); x.fill(); }
  }), roughness: 0.92 });
  k.block(ground, 0, -0.1, -k.L / 2, k.W + 5, 0.2, k.L, { col: false, uv: 5 });
  const stucco = [['#e0567a', 0xe0567a], ['#2fa7a0', 0x2fa7a0], ['#f0b83a', 0xf0b83a], ['#e87a3c', 0xe87a3c], ['#5a7fd6', 0x5a7fd6], ['#f2e6d0', 0xf2e6d0]].map(([css, hex], i) => stdMat('tj:st' + i, { map: paintTex('tjst' + i, 256, css, (x, S, r) => {
    // doors, shutters, a painted dado, grime runs
    x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, S * 0.78, S, S * 0.22);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) { x.fillStyle = r() < 0.5 ? '#3a2a20' : '#27424a'; x.fillRect(20 + i * 84, 24 + j * 110, 44, 64); x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(20 + i * 84, 24 + j * 110, 44, 4); }
    for (let i = 0; i < 12; i++) { x.fillStyle = `rgba(40,25,15,${0.05 + r() * 0.08})`; x.fillRect(r() * S, 0, 2 + r() * 5, S * (0.3 + r() * 0.7)); }
  }), roughness: 0.9 }));
  const wood = stdMat('tj:wood', { color: 0x6e4a2a, roughness: 0.85 }), steel = metalMat('tj', 0x777b80, 0.6, 0.5);
  for (const side of [-1, 1]) k.sideWall(side, alcoveZs(k, 2), (z0, z1) => {
    for (let z = z0; z < z1 - 0.01;) { const len = Math.min(z1 - z, k.range(5, 9)), h = k.range(5.5, 9.5); k.block(k.pick(stucco), side * (k.W / 2 + 2.5), h / 2, z + len / 2, 5, h, len, { kind: 'bound', uv: 7 }); z += len; }
  });
  for (const z of [0, -k.L]) { const zz = z === 0 ? 2.5 : -2.5; k.endWall(z, (x0, x1) => k.block(stucco[5], (x0 + x1) / 2, 4, z + zz, x1 - x0, 8, 5, { kind: 'bound', uv: 7 }), () => k.block(stucco[5], 0, (8 + VEST.h) / 2 + 0.2, z + zz, VEST.door, 8 - VEST.h - 0.4, 5, { col: false, uv: 7 })); }
  k.vestibule('in'); k.vestibule('out');
  // market stalls: four posts, a striped awning, a table you can vault, crates of fruit
  const AWN = [0xd83a3a, 0x2f8fd0, 0xf0c020, 0x38a860, 0xe86aa0, 0xf08030].map((c, i) => stdMat('tj:awn' + i, { color: c, roughness: 0.8, side: THREE.DoubleSide }));
  const FRUIT = [0xe8a020, 0xc82a20, 0x58a030, 0xf0d040, 0x8a3a8a].map((c, i) => stdMat('tj:fr' + i, { color: c, roughness: 0.7 }));
  const stalls = [];
  k.scatter(8, 2.0, (x, z, i) => {
    stalls.push([x, z]);
    for (const [dx, dz] of [[-1.3, -0.9], [1.3, -0.9], [-1.3, 0.9], [1.3, 0.9]]) k.block(wood, x + dx, 1.2, z + dz, 0.08, 2.4, 0.08, { kind: 'pole', cmat: 'wood', data: { small: true } });
    const g = box(3.0, 0.05, 2.3); g.rotateZ(0.12 * (x < 0 ? 1 : -1)); k.prop(AWN[i % AWN.length], g, x, 2.45, z);
    k.block(wood, x, 0.42, z, 2.4, 0.84, 1.1, { kind: 'cover', cmat: 'wood', uv: 1.5 });
    for (let j = 0; j < 3; j++) k.block(FRUIT[(i + j) % FRUIT.length], x - 0.8 + j * 0.8, 0.95, z, 0.6, 0.22, 0.8, { col: false });
  });
  // papel picado: strings of little flags across the street
  const flag = AWN.map(m => m);
  for (let z = -4; z > -k.L + 3; z -= 4.5) { k.block(steel, 0, 4.9, z, k.W, 0.015, 0.015, { col: false }); for (let x = -k.W / 2 + 0.5, i = 0; x < k.W / 2; x += 0.62, i++) { const g = new THREE.PlaneGeometry(0.42, 0.5); k.prop(flag[(i + Math.abs(z | 0)) % flag.length], g, x, 4.62 - Math.sin((x / k.W + 0.5) * Math.PI) * 0.3, z); } }
  car(k, -k.W / 2 + 1.6, -k.L * 0.72, 0, 0); car(k, k.W / 2 - 1.6, -k.L * 0.28, Math.PI, 2);
  k.scatter(6, 0.7, (x, z) => k.block(wood, x, 0.4, z, 0.9, 0.8, 0.9, { kind: 'cover', cmat: 'wood', uv: 1 }));
  // the fireworks stall: the set piece. A stall stacked with drums.
  const fz = -k.L * 0.58, fx = k.r() < 0.5 ? -3.5 : 3.5;
  k.drumCluster(fx, fz, 6); k.drumCluster(-fx, -k.L * 0.3, 2);
  { const g = box(3.4, 0.05, 2.6); k.prop(AWN[0], g, fx, 2.5, fz + 0.3); const m = signMat('cohetes', 'COHETES', '#ffe14a', '#b01818', { glow: 0.5 }); k.prop(m, box(2.6, 0.7, 0.06), fx, 2.95, fz + 1.5);
    for (const [dx, dz] of [[-1.5, -0.9], [1.5, -0.9], [-1.5, 1.5], [1.5, 1.5]]) k.block(wood, fx + dx, 1.25, fz + dz, 0.08, 2.5, 0.08, { col: false }); }
  finishAlcoves(k);
  k.meta = { id: 'tijuana', title: 'TIJUANA', sub: '18:20  ·  MERCADO', look: 'gold', dusk: 0.08, sunElev: 16, flare: true, light: { fogNear: 30, fogFar: 320, exposure: 0.9 }, setpiece: { kind: 'fireworks', x: fx, z: fz }, music: 0.95 };
  return k.finish();
}

// ------------------------------------------------------------------------------------- 4. HONG KONG, office floor 44, blue hour
function hongkong(scene, seed, depth) {
  const k = new Kit(scene, { L: 42, W: 20, seed, outsideY: -150 });
  const H = 3.0;
  const carpet = stdMat('hk:carpet', { map: paintTex('hkcarpet', 256, '#2b3340', (x, S, r) => { for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '70,90,120' : '15,18,24'},0.25)`; x.fillRect(r() * S, r() * S, 3, 3); } x.strokeStyle = 'rgba(0,0,0,0.25)'; x.strokeRect(0, 0, S, S); }), roughness: 1 });
  const ceil = stdMat('hk:ceil', { map: paintTex('hkceil', 256, '#c9cbcc', (x, S) => { x.strokeStyle = 'rgba(60,60,60,0.5)'; x.lineWidth = 2; x.strokeRect(0, 0, S, S); x.strokeRect(0, 0, S / 2, S / 2); x.strokeRect(S / 2, S / 2, S / 2, S / 2); }), roughness: 0.95 });
  const wall = stdMat('hk:wall', { color: 0x6c737c, roughness: 0.9 }), frame = metalMat('hk', 0x2a2e33, 0.4, 0.7), wood = stdMat('hk:wood', { color: 0x8a6a48, roughness: 0.6 });
  const dark = stdMat('hk:dark', { color: 0x15181c, roughness: 0.5, metalness: 0.3 });
  const glass = cached('hk:glass', () => new THREE.MeshStandardMaterial({ color: 0x8fb8d8, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.6, depthWrite: false }));
  const panel = glowMat('hk:panel', 0xe8f2ff, 1.5), screen = glowMat('hk:screen', 0x6aa8ff, 1.4);
  k.block(carpet, 0, -0.1, -k.L / 2, k.W, 0.2, k.L, { col: false, uv: 2 });
  k.block(ceil, 0, H + 0.1, -k.L / 2, k.W, 0.2, k.L, { col: false, uv: 1.2 });
  // east wall: solid, with the doors they pour out of. west wall: floor-to-ceiling glass over the harbour.
  k.sideWall(1, alcoveZs(k, 3), (z0, z1) => k.block(wall, k.W / 2 + 0.15, H / 2, (z0 + z1) / 2, 0.3, H, z1 - z0, { kind: 'bound' }));
  const wx = -k.W / 2;
  k.block(frame, wx - 0.1, 0.2, -k.L / 2, 0.3, 0.4, k.L, { kind: 'bound' }); k.block(frame, wx - 0.1, H - 0.15, -k.L / 2, 0.3, 0.3, k.L, { col: false });
  k.windows = [];
  for (let z = -k.L; z < -0.01; z += 3) { k.block(frame, wx - 0.1, H / 2, z, 0.3, H, 0.14, { kind: 'bound', data: { small: true } }); k.windows.push(k.pane(glass, wx - 0.05, H / 2 + 0.12, z + 1.5, 0.05, H - 0.7, 2.86)); }
  // outside the glass: the invisible limit a body can fly through but you can't walk
  k.col.add([wx - 0.5, 0, -k.L], [wx - 0.3, 1.0, 0], { kind: 'edge', mat: 'glass', noBullet: true, thin: true });
  for (const z of [0, -k.L]) k.endWall(z, (x0, x1) => k.block(wall, (x0 + x1) / 2, H / 2, z + (z === 0 ? 0.15 : -0.15), x1 - x0, H, 0.3, { kind: 'bound' }));
  k.vestibule('in'); k.vestibule('out');
  // columns, light panels, desk islands, partitions, a glass meeting room, copiers
  for (let z = -6; z > -k.L + 4; z -= 9) for (const x of [-4.5, 4.5]) { k.block(wall, x, H / 2, z, 0.7, H, 0.7, { kind: 'cover' }); k.claim(x, z, 0.9); }
  for (let z = -3; z > -k.L; z -= 4.5) for (const x of [-6, 0, 6]) k.block(panel, x, H - 0.02, z, 1.2, 0.04, 0.6, { col: false });
  k.scatter(11, 1.5, (x, z, i) => {
    const rot = i % 2; const w = rot ? 0.8 : 1.6, d = rot ? 1.6 : 0.8;
    k.block(wood, x, 0.72, z, w, 0.05, d, { col: false }); k.block(dark, x, 0.36, z, w * 0.94, 0.7, d * 0.94, { kind: 'cover', cmat: 'wood' });
    k.block(dark, x, 1.0, z - (rot ? 0 : 0.2), rot ? 0.05 : 0.6, 0.38, rot ? 0.6 : 0.05, { col: false }); k.block(screen, x + (rot ? 0.03 : 0), 1.0, z - (rot ? 0 : 0.17), rot ? 0.01 : 0.54, 0.32, rot ? 0.54 : 0.01, { col: false });
    if (k.r() < 0.6) k.block(stdMat('hk:part', { color: 0x59657a, roughness: 1 }), x + (rot ? 0.5 : 0), 0.7, z + (rot ? 0 : 0.5), rot ? 0.06 : 1.7, 1.4, rot ? 1.7 : 0.06, { kind: 'cover', data: { thin: true } });
  });
  { const mx = 5.5, mz = -k.L * 0.55; k.claim(mx, mz, 3.2); // meeting room: glass on three sides, a long table
    for (const [cx, cz, w, d] of [[mx, mz + 2.2, 4.4, 0.05], [mx, mz - 2.2, 4.4, 0.05], [mx - 2.2, mz, 0.05, 4.4]]) k.pane(glass, cx, 1.25, cz, w, 2.5, d);
    k.block(wood, mx + 0.4, 0.74, mz, 1.3, 0.06, 3.2, { col: false }); k.block(dark, mx + 0.4, 0.36, mz, 0.5, 0.72, 2.6, { kind: 'cover', cmat: 'wood' }); }
  k.scatter(3, 0.7, (x, z) => { k.block(stdMat('hk:copier', { color: 0x8b9096, roughness: 0.5 }), x, 0.5, z, 0.8, 1.0, 0.7, { kind: 'cover' }); k.block(dark, x, 1.04, z, 0.84, 0.08, 0.74, { col: false }); k.block(glowMat('hk:led', 0x6fe0a0, 1.6), x + 0.25, 1.085, z + 0.28, 0.16, 0.01, 0.06, { col: false }); });
  cityRing(k, -150, seed, { n: 120, near: 40, far: 320, emissive: 0.85, hMin: 90, hMax: 170, tallP: 0.3 });
  finishAlcoves(k);
  k.meta = { id: 'hongkong', title: 'HONG KONG', sub: '19:05  ·  44TH FLOOR', look: 'gold', dusk: 0.92, sunElev: 6, sunAz: [-1, 0.2], light: { sun: 1.4, hemi: 1.05, fog: [0.12, 0.13, 0.24], fogNear: 30, fogFar: 380, exposure: 1.0 }, setpiece: { kind: 'breach', z: -k.L * 0.52 }, music: 0.95, interior: true };
  return k.finish();
}

// ------------------------------------------------------------------------------------- 5. NORILSK, freight yard, snow, morning
function norilsk(scene, seed, depth) {
  const k = new Kit(scene, { L: 46, W: 24, seed });
  const snow = stdMat('nk:snow', { map: paintTex('nksnow', 512, '#dfe6ec', (x, S, r) => {
    for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(${r() < 0.6 ? '150,165,185' : '255,255,255'},${0.08 + r() * 0.14})`; x.beginPath(); x.ellipse(r() * S, r() * S, 16 + r() * 70, 8 + r() * 26, r() * 3, 0, 6.3); x.fill(); }
    x.strokeStyle = 'rgba(90,100,115,0.35)'; x.lineWidth = 9; for (const u of [0.38, 0.62]) { x.beginPath(); x.moveTo(S * u, 0); x.lineTo(S * u + 14, S); x.stroke(); }
  }), roughness: 0.95 });
  k.block(snow, 0, -0.1, -k.L / 2, k.W + 30, 0.2, k.L + 30, { col: false, uv: 9 });
  const CONT = [0x9a3324, 0x1f4f7a, 0x2f6b4a, 0xb8782a, 0x6a6e73, 0x7a2f55].map((c, i) => stdMat('nk:cont' + i, { color: c, map: paintTex('nkcont', 128, '#ffffff', (x, S) => { for (let i = 0; i < S; i += 8) { x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(i, 0, 3, S); } x.fillStyle = 'rgba(255,255,255,0.5)'; x.fillRect(0, 0, S, 5); }), roughness: 0.65, metalness: 0.35 }));
  const steel = metalMat('nk', 0x6d747a, 0.55, 0.6), yellow = metalMat('nky', 0xd0a018, 0.55, 0.4), wood = stdMat('nk:wood', { color: 0x8a6e4a, roughness: 0.9 }), cap = stdMat('nk:cap', { color: 0xeef3f7, roughness: 1 });
  const cont = (x, z, along, n = 1, col = true) => { // a stack of n containers, long axis along z or x
    const w = along ? 2.44 : 6.06, d = along ? 6.06 : 2.44;
    for (let i = 0; i < n; i++) k.block(k.pick(CONT), x, 1.3 + i * 2.6, z, w, 2.59, d, { col: col && i === 0, kind: 'cover', cmat: 'metal', uv: 2.6 });
    if (col && n > 1) k.col.add([x - w / 2, 2.6, z - d / 2], [x + w / 2, n * 2.6, z + d / 2], { kind: 'cover', mat: 'metal' });
    k.block(cap, x, n * 2.6 + 0.06, z, w * 0.96, 0.12, d * 0.96, { col: false });
  };
  // the yard walls are container stacks, two and three high, with gaps they come through
  for (const side of [-1, 1]) k.sideWall(side, alcoveZs(k, 2), (z0, z1) => {
    for (let z = z0; z < z1 - 0.01;) { const len = Math.min(z1 - z, 6.06); const n = k.r() < 0.4 ? 3 : 2; for (let i = 0; i < n; i++) k.block(k.pick(CONT), side * (k.W / 2 + 1.22), 1.3 + i * 2.6, z + len / 2, 2.44, 2.59, len - 0.06, { col: i === 0, kind: 'bound', cmat: 'metal', uv: 2.6 }); k.col.add([side * (k.W / 2) + (side > 0 ? 0 : -2.44), 2.6, z], [side * (k.W / 2) + (side > 0 ? 2.44 : 0), 7.8, z + len], { kind: 'bound', mat: 'metal' }); k.block(cap, side * (k.W / 2 + 1.22), n * 2.6 + 0.06, z + len / 2, 2.3, 0.12, len - 0.2, { col: false }); z += len; }
  }, { aw: 2.6, ad: 2.4 });
  for (const z of [0, -k.L]) { const zz = z === 0 ? 1.22 : -1.22; k.endWall(z, (x0, x1) => { for (let x = x0; x < x1 - 0.01;) { const len = Math.min(x1 - x, 6.06); for (let i = 0; i < 2; i++) k.block(k.pick(CONT), x + len / 2, 1.3 + i * 2.6, z + zz, len - 0.06, 2.59, 2.44, { col: i === 0, kind: 'bound', cmat: 'metal', uv: 2.6 }); k.block(cap, x + len / 2, 5.26, z + zz, len - 0.2, 0.12, 2.3, { col: false }); x += len; } }); }
  k.vestibule('in'); k.vestibule('out');
  k.scatter(5, 3.6, (x, z, i) => cont(x, z, i % 2 === 0, k.r() < 0.35 ? 2 : 1));
  k.scatter(8, 0.9, (x, z) => { const h = k.pick([0.8, 1.0, 1.2]); k.block(wood, x, h / 2, z, 1.2, h, 1.2, { kind: 'cover', cmat: 'wood', uv: 1.2 }); k.block(cap, x, h + 0.04, z, 1.1, 0.08, 1.1, { col: false }); });
  // a forklift, floodlight masts, drums of diesel
  k.scatter(1, 1.6, (x, z) => { k.block(yellow, x, 0.7, z, 1.2, 1.0, 2.0, { kind: 'cover', cmat: 'metal' }); k.block(steel, x, 1.6, z - 0.2, 1.1, 0.9, 1.0, { col: false }); k.block(steel, x, 1.4, z + 1.1, 0.9, 2.8, 0.12, { col: false }); k.block(steel, x, 0.2, z + 1.7, 0.8, 0.06, 1.2, { col: false }); });
  const flood = glowMat('nk:flood', 0xf4f8ff, 2.2);
  for (const [x, z] of [[-k.W / 2 + 1.2, -10], [k.W / 2 - 1.2, -24], [-k.W / 2 + 1.2, -38]]) lamp(k, x, z, 8, flood, steel);
  k.drumCluster(k.range(-7, 7), -k.L * 0.62, 4); k.drumCluster(k.range(-7, 7), -k.L * 0.25, 2);
  // the gantry: two legs and a beam across the yard with a container hanging from it (the set piece)
  const gz = -k.L * 0.56, gx = k.range(-3, 3);
  for (const s of [-1, 1]) k.block(yellow, s * (k.W / 2 - 0.5), 5, gz, 0.6, 10, 0.6, { kind: 'pole', cmat: 'metal' });
  k.block(yellow, 0, 10.2, gz, k.W, 0.7, 0.9, { col: false });
  k.claim(gx, gz, 3.8);
  finishAlcoves(k);
  k.meta = { id: 'norilsk', title: 'NORILSK', sub: '09:30  ·  FREIGHT YARD  ·  −31°C', look: 'steel', dusk: 0.3, sunElev: 14, light: { sun: 0.7, hemi: 1.15, fog: [0.8, 0.84, 0.88], fogNear: 8, fogFar: 85 }, setpiece: { kind: 'drop', x: gx, z: gz, mats: CONT, steel }, music: 0.9, snow: true };
  return k.finish();
}

// ------------------------------------------------------------------------------------- 6. LOS ANGELES, parking level P2, late sun
function losangeles(scene, seed, depth) {
  const k = new Kit(scene, { L: 44, W: 24, seed, outsideY: -9 });
  const H = 2.8;
  const floor = stdMat('la:floor', { map: paintTex('lafloor', 512, '#6f6c66', (x, S, r) => {
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(20,18,16,${0.08 + r() * 0.16})`; x.beginPath(); x.ellipse(r() * S, r() * S, 10 + r() * 50, 6 + r() * 20, r() * 3, 0, 6.3); x.fill(); }
    x.fillStyle = 'rgba(235,225,190,0.8)'; for (let i = 0; i < S; i += 128) x.fillRect(i, 0, 5, S * 0.3);
  }), roughness: 0.7 });
  const conc = concMat('la', [0.62, 0.6, 0.56], 23), stripe = stdMat('la:stripe', { color: 0xd8a516, roughness: 0.7 }), steel = metalMat('la', 0x7a8086, 0.5, 0.7);
  const tube = glowMat('la:tube', 0xfff0d0, 1.3);
  k.block(floor, 0, -0.1, -k.L / 2, k.W, 0.2, k.L, { col: false, uv: 8 });
  k.block(conc, 0, H + 0.2, -k.L / 2, k.W + 0.6, 0.4, k.L, { col: false, uv: 4 });
  // east: solid wall with stair doors. west: open to the low sun over a parapet.
  k.sideWall(1, alcoveZs(k, 3), (z0, z1) => k.block(conc, k.W / 2 + 0.2, H / 2, (z0 + z1) / 2, 0.4, H, z1 - z0, { kind: 'bound' }));
  k.block(conc, -k.W / 2 - 0.2, 0.55, -k.L / 2, 0.4, 1.1, k.L, { kind: 'bound' });
  for (let z = 0; z >= -k.L; z -= 8) k.block(conc, -k.W / 2 - 0.2, H / 2, z, 0.5, H, 0.7, { kind: 'bound' });
  for (const z of [0, -k.L]) k.endWall(z, (x0, x1) => k.block(conc, (x0 + x1) / 2, H / 2, z + (z === 0 ? 0.2 : -0.2), x1 - x0, H, 0.4, { kind: 'bound' }));
  k.vestibule('in'); k.vestibule('out');
  // pillars with hazard bands, strip lights, pipes
  for (let z = -6; z > -k.L + 3; z -= 8) for (const x of [-6, 6]) { k.block(conc, x, H / 2, z, 0.6, H, 0.6, { kind: 'cover' }); k.block(stripe, x, 0.5, z, 0.63, 0.5, 0.63, { col: false }); k.claim(x, z, 0.8); }
  for (let z = -4; z > -k.L; z -= 6) for (const x of [-9, 0, 9]) k.block(tube, x, H - 0.05, z, 0.1, 0.05, 1.6, { col: false });
  for (const x of [-3, 3.4]) k.block(steel, x, H - 0.22, -k.L / 2, 0.12, 0.12, k.L, { col: false });
  // cars nose-in along both walls and a row down the middle: a maze of bonnets to vault
  k.chain = [];
  for (let z = -6; z > -k.L + 5; z -= 2.75) {
    if (k.r() < 0.72 && k.clearOf(k.W / 2 - 2.6, z, 0)) car(k, k.W / 2 - 2.6, z, Math.PI / 2);
    if (k.r() < 0.6) car(k, -k.W / 2 + 2.6, z, -Math.PI / 2);
  }
  for (let z = -9; z > -k.L + 8; z -= 5.4) if (k.r() < 0.8) { const c = car(k, k.range(-0.8, 0.8) + (k.r() < 0.5 ? -2.6 : 2.6), z, k.r() < 0.5 ? 0 : Math.PI); k.chain.push(c); }
  k.scatter(4, 1.0, (x, z) => k.block(conc, x, 0.41, z, 2.6, 0.82, 0.5, { kind: 'cover' }));
  k.drumCluster(k.range(-3, 3), -k.L * 0.45, 3);
  cityRing(k, -9, seed, { n: 70, near: 40, far: 300, emissive: 0.08, hMin: 10, hMax: 40, tallP: 0.2 });
  finishAlcoves(k);
  k.meta = { id: 'losangeles', title: 'LOS ANGELES', sub: '17:45  ·  LEVEL P2', look: 'gold', dusk: 0.05, sunElev: 11, sunAz: [-1, 0.25], flare: true, light: { hemi: 0.75, fogNear: 30, fogFar: 400, exposure: 0.95 }, setpiece: { kind: 'chain' }, music: 0.95, interior: true };
  return k.finish();
}

export const WORLDS = { moscow, tokyo, tijuana, hongkong, norilsk, losangeles };
export const WORLD_IDS = Object.keys(WORLDS);
export function buildWorld(id, scene, seed, depth) { const k = WORLDS[id](scene, seed, depth); k.root.visible = false; scene.add(k.root); return k; }
