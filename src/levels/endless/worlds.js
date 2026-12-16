import * as THREE from 'three';
import { box } from '../../geom.js';
import { buildCivilian } from '../../vehicles.js';
import { skylineTexture, makeCanvas, canvasTex } from '../../textures.js';
import { tokyo } from './tokyo.js';
import { tijuana } from './tijuana.js';
import { berlin } from './berlin.js';
import { hazeMat, panelMat, chimney, stalinTower, tvTower, onionChurch, signBoard, palm, hills, ridge } from './landmarks.js';
import { Kit, VEST, cached, paintTex, stdMat, facadeMat, shopFacadeMat, metalMat, concMat, glowMat, signMat } from './kit.js';

// =====================================================================================
//  ENDLESS worlds. Every door opens somewhere else: another country, another hour.
//  Each builder returns a finished Kit with `meta` (title card, light, set piece).
// =====================================================================================
const PAINTS = [0x7a1912, 0x1c2633, 0xb9b6ae, 0x2c2e31, 0x5b6a72, 0xd8d3c6, 0x3a4a3a, 0x8c6a2e, 0x10131a, 0x9aa0a4];
const paint = (i) => cached('paint:' + i, () => new THREE.MeshPhysicalMaterial({ color: PAINTS[i % PAINTS.length], metalness: 0.35, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2, envMapIntensity: 1.2 }));

export function car(k, x, z, yaw, style = Math.floor(k.r() * 3)) {
  const v = buildCivilian(paint(Math.floor(k.r() * PAINTS.length)), style);
  v.root.position.set(x, k.hAt(x, z), z); v.root.rotation.y = yaw;
  v.root.traverse(o => { if (o.isMesh) o.castShadow = o !== v.blob; });
  k.root.add(v.root);
  const side = Math.abs(Math.sin(yaw)) > 0.7, hx = side ? v.half.z : v.half.x, hz = side ? v.half.x : v.half.z;
  const b = k.col.add([x - hx, 0, z - hz], [x + hx, 1.38, z + hz], { kind: 'car', mat: 'metal' });
  const c = { v, box: b, hp: 9, state: 'ok', fuse: 0, smokeT: 0, pos: v.root.position.clone(), yaw };
  b.data.ref = c; k.cars.push(c); k.claim(x, z, Math.max(hx, hz) + 0.3);
  return c;
}
// a ring of city blocks around the room, standing on baseY
export function cityRing(k, baseY, seed, { n = 90, near = 34, far = 300, emissive = 0.06, hMin = 14, hMax = 60, tallP = 0.18, skyline = true, mats = null, rep = [22, 21], key = '', skip = null } = {}) {
  let s = seed * 7919 + 1; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const sets = [0, 1, 2].map(i => ({ mat: cached('ring:' + key + i + ':' + emissive, () => {
    const m = (mats ? mats[i % mats.length] : facadeMat(220 + i * 37, emissive)).clone();
    m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.emissiveMap.wrapS = m.emissiveMap.wrapT = THREE.RepeatWrapping;
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        float horiz = abs(normal.x) > 0.5 ? sc.z : sc.x;
        vec2 rep = vec2(horiz / ${rep[0].toFixed(1)}, sc.y / ${rep[1].toFixed(1)});
        if (abs(normal.y) > 0.5) rep = vec2(0.0);
        vMapUv = uv * rep; vEmissiveMapUv = vMapUv;
      }`);
    };
    m.customProgramCacheKey = () => 'ring' + rep.join('x');
    return m;
  }), list: [] }));
  const cz = -k.L / 2;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = near + Math.pow(r(), 0.7) * (far - near);
    const x = Math.cos(a) * d * 1.1, z = cz + Math.sin(a) * d * 1.2;
    const w = 14 + r() * 24, dd = 14 + r() * 24;
    if (Math.abs(x) < k.W / 2 + w / 2 + 6 && z < dd / 2 + 10 && z > -k.L - dd / 2 - 10) continue;
    if (skip && skip(x, z)) continue;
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
export function hutAlcove(k, x, z, mat) {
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
export const alcoveZs = (k, n) => { const out = []; for (let i = 0; i < n; i++) out.push(-k.L * (0.3 + 0.6 * (i + 0.5) / n) + k.range(-1.5, 1.5)); return out; };
export function finishAlcoves(k) {
  for (const a of k.alcoves) if (!a.spawn) { const ad = a.x1 - a.x0; a.spawn = [a.X + a.side * ad * 0.55, a.zc]; a.out = [a.X - a.side * 2.4, a.zc + k.range(-1, 1)]; }
}
export function lamp(k, x, z, h, glow, pole) {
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
  const MFOG = [0.58, 0.62, 0.63], towers = [panelMat('msA', '#b7b2a6'), panelMat('msB', '#c2b89e'), panelMat('msC', '#a9b0b0')];
  segs.forEach(([z0, z1], i) => {
    const len = z1 - z0, zc = (z0 + z1) / 2, pad0 = i === 2 ? VEST.len + 0.6 : 0, pad1 = i === 0 ? VEST.len + 0.6 : 0;
    k.block(roof, 0, -0.25, zc, k.W, 0.5, len, { col: false, uv: 8 });
    k.block(towers[i], 0, -21.5, zc + (pad1 - pad0) / 2, k.W + 0.6, 42, len + pad0 + pad1 - 0.02, { col: false, uv: 14 });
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
  // ---- Moscow: a sea of panel blocks, one of the Seven Sisters, the TV tower, a power station, church domes
  cityRing(k, -42, seed, { n: 130, emissive: 0.5, hMin: 14, hMax: 50, tallP: 0.1, mats: towers, rep: [18, 14], key: 'ms' });
  stalinTower(k, -150, -42, -300, 1.0, { fog: MFOG, haze: 0.22 });
  tvTower(k, 250, -42, -520, 420, { fog: MFOG, haze: 0.6 });
  for (const [x, z, h] of [[150, -150, 130], [172, -168, 130], [196, -150, 110]]) chimney(k, x, -42, z, h, { r: 5, fog: MFOG, haze: 0.25, smoke: 0xd8dadc, steam: true });
  k.prop(hazeMat('ms:plant', 0x6a5a50, MFOG, 0.4), box(90, 40, 40), 170, -22, -190);
  onionChurch(k, 34, -42, -84, 1.25, { fog: MFOG, haze: 0.1 }); onionChurch(k, -60, -42, 30, 1.2, { fog: MFOG, haze: 0.2 });
  const CY = '700 96px Oswald, "Arial Narrow", sans-serif';
  { const x = k.W / 2 - 0.5; for (const dz of [-3.6, 3.6]) k.block(steel, x, 1.9, -28 + dz, 0.1, 2.6, 0.1, { col: false }); // rooftop letters on a frame
    signBoard(k, 'ГАСТРОНОМ', x, 3.6, -28, 8.4, 1.5, -Math.PI / 2, { fg: '#ff3a2a', bg: '#1a1210', font: CY, glow: 0.9, both: true }); }
  signBoard(k, 'ВЫХОД НА КРЫШУ ЗАПРЕЩЁН', -k.W / 2 + 0.25, 1.5, -6, 2.6, 0.5, Math.PI / 2, { fg: '#b8281c', bg: '#eeeae0', font: CY, border: '#b8281c' });
  signBoard(k, 'НЕ ВЛЕЗАЙ — УБЬЁТ', k.W / 2 - 0.25, 1.5, -12, 2.0, 0.5, -Math.PI / 2, { fg: '#16171a', bg: '#e0b21a', font: CY, border: '#16171a' });
  { const x = -k.W / 2 + 1.2, z = -2.2; k.block(steel, x, 3.5, z, 0.07, 7, 0.07, { col: false }); [0xf4f4f0, 0x1c3f94, 0xd62718].forEach((c, i) => k.prop(stdMat('flag' + c, { color: c, roughness: 0.8, side: THREE.DoubleSide }), new THREE.PlaneGeometry(2.1, 0.46), x + 1.1, 6.75 - i * 0.46, z)); }
  finishAlcoves(k);
  k.meta = { id: 'moscow', title: 'MOSCOW', sub: '14:10  ·  ROOFTOPS', look: 'steel', dusk: 0.12, sunElev: 50, light: { fogNear: 40, fogFar: 520 }, setpiece: { kind: 'gunship', side: k.r() < 0.5 ? -1 : 1, z: -29 }, music: 0.9 };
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
  // ---- Hong Kong: the harbour below, Kowloon's lights and the hills across it, the two famous silhouettes,
  //      rooftop neon in traditional characters, bamboo scaffolding and green netting outside the glass
  const HFOG = [0.12, 0.13, 0.24], TC = '900 96px "Noto Sans CJK TC", "Noto Sans TC", "PingFang HK", "Microsoft JhengHei", "WenQuanYi Zen Hei", sans-serif';
  k.prop(cached('hk:water', () => new THREE.MeshStandardMaterial({ color: 0x0a1626, roughness: 0.12, metalness: 0.85 })), box(900, 0.2, 1400), -620, -150, -k.L / 2);
  hills(k, 'hk', { cz: -k.L / 2, y0: -160, r: 1000, h: 300, seed: 8, a0: 0, a1: Math.PI * 2, paint: (g, W, H, R) => {
    const f = ridge(R); g.fillStyle = 'rgba(22,26,46,0.97)'; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 8) g.lineTo(x, H * (0.2 + f(x / W) * 0.5)); g.lineTo(W, H); g.fill();
    for (let x = 0; x < W; x += 5 + R() * 9) { const h = H * (0.08 + R() * R() * 0.34), w = 4 + R() * 9, y = H * 0.93 - h; g.fillStyle = `rgba(${30 + R() * 20 | 0},${36 + R() * 20 | 0},${62 + R() * 30 | 0},1)`; g.fillRect(x, y, w, h);
      for (let j = 0; j < h / 3; j++) for (let i = 0; i < w / 3; i++) if (R() < 0.42) { g.fillStyle = R() < 0.8 ? `rgba(255,${200 + R() * 40 | 0},${130 + R() * 60 | 0},${0.5 + R() * 0.5})` : 'rgba(150,200,255,0.9)'; g.fillRect(x + i * 3, y + j * 3, 1.6, 1.6); }
      if (R() < 0.12) { g.fillStyle = ['#ff3a4a', '#3ae0ff', '#ffd23a', '#5dff8a'][R() * 4 | 0]; g.fillRect(x, y - 3, w, 3); } }
    const wg = g.createLinearGradient(0, H * 0.93, 0, H); wg.addColorStop(0, 'rgba(90,110,170,0.7)'); wg.addColorStop(1, 'rgba(10,22,38,1)'); g.fillStyle = wg; g.fillRect(0, H * 0.93, W, H * 0.07);
  } });
  { const body = facadeMat(613, 0.9), edge = glowMat('hk:edge', 0xeaf4ff, 2.2), crown = glowMat('hk:crown', 0xffe0a0, 1.6);
    // the bank tower: a square shaft whose corners fall away in four steps, white lines up every edge, twin masts
    const bx = -150, bz = -k.L - 30, by = -150;
    for (let i = 0; i < 4; i++) { const w = 46 - i * 8, h = 90, g = box(w, h, w, 22); g.rotateY(Math.PI / 4); k.prop(body, g, bx + i * 5, by + 45 + i * 90, bz); for (const a of [0, 1, 2, 3]) { const e = new THREE.CylinderGeometry(0.5, 0.5, h, 4); k.prop(edge, e, bx + i * 5 + Math.cos(a * Math.PI / 2) * w * 0.707, by + 45 + i * 90, bz + Math.sin(a * Math.PI / 2) * w * 0.707); }
      const d = new THREE.CylinderGeometry(0.45, 0.45, Math.hypot(w * 1.0, h), 4); d.rotateX(Math.atan2(w * 1.0, h) * (i % 2 ? 1 : -1)); k.prop(edge, d, bx + i * 5 + w * 0.5, by + 45 + i * 90, bz); }
    for (const dx of [-3, 3]) k.prop(edge, new THREE.CylinderGeometry(0.4, 0.6, 60, 5), bx + 15 + dx, by + 390, bz);
    // the finance tower: a tall tapering shaft with a clawed crown
    const fx = -230, fz = -k.L / 2 + 70; for (let i = 0; i < 5; i++) { const r = 26 - i * 2.2; k.prop(body, box(r * 2, 84, r * 2, 22), fx, by + 42 + i * 84, fz); }
    for (let a = 0; a < 8; a++) k.prop(crown, new THREE.CylinderGeometry(0.6, 1.6, 22, 4), fx + Math.cos(a * 0.785) * 15, by + 430, fz + Math.sin(a * 0.785) * 15);
    for (const [t, fg, x, y, z, w] of [['香港大酒店', '#ff3040', -46, -8, -10, 16], ['珠寶金行', '#ffd23a', -62, 14, -30, 14], ['銀行', '#3ae0ff', -52, -26, -40, 8], ['茶餐廳', '#5dff8a', -40, -20, 4, 10], ['麻雀館', '#ff5df0', -70, 2, -52, 10]]) {
      signBoard(k, t, x, y, z, w, w * 0.3, Math.PI / 2, { fg, bg: '#0a0a10', font: TC, glow: 2.2 }); k.block(stdMat('hk:roof', { color: 0x1a1d24, roughness: 0.9 }), x - 7, (y - w * 0.15 - 150) / 2 - 0.1, z, 13, y - w * 0.15 + 150, w + 4, { col: false }); }
    // bamboo scaffold with green netting over the last bays of the glass
    const bam = stdMat('hk:bamboo', { color: 0xb89a5a, roughness: 0.8 }), net = cached('hk:net', () => new THREE.MeshStandardMaterial({ color: 0x1f7a4a, transparent: true, opacity: 0.5, roughness: 1, side: THREE.DoubleSide, depthWrite: false }));
    const sx = -k.W / 2 - 0.9, z0 = -k.L + 1, z1 = -k.L + 13;
    for (let z = z0; z <= z1; z += 1.5) for (const dx of [0, -0.8]) k.prop(bam, new THREE.CylinderGeometry(0.045, 0.045, 9, 5), sx + dx, 0.5, z);
    for (let y = -3; y <= 4.6; y += 1.5) for (const dx of [0, -0.8]) { const g = new THREE.CylinderGeometry(0.04, 0.04, z1 - z0 + 0.6, 5); g.rotateX(Math.PI / 2); k.prop(bam, g, sx + dx, y, (z0 + z1) / 2); }
    for (let z = z0; z < z1; z += 3) { const g = new THREE.CylinderGeometry(0.035, 0.035, 3.4, 5); g.rotateX(0.5); k.prop(bam, g, sx, 1.4, z + 0.8); }
    { const g = new THREE.PlaneGeometry(z1 - z0, 9); g.rotateY(Math.PI / 2); const m = new THREE.Mesh(g, net); m.position.set(sx - 0.86, 0.5, (z0 + z1) / 2); m.renderOrder = 1; k.root.add(m); }
    // inside: bilingual exit signs, the firm's name, a red couplet by the door
    signBoard(k, '出口 EXIT', 2.1, 2.45, -k.L + 0.31, 1.1, 0.34, 0, { fg: '#f4fff4', bg: '#0f8a3a', font: TC, glow: 1.4 });
    signBoard(k, '恒信金融', k.W / 2 - 0.01, 1.9, -5.5, 3.2, 0.9, -Math.PI / 2, { fg: '#d8b25a', bg: '#1a1c22', font: TC, sub: 'HANG SHUN FINANCE  ·  44/F' });
    signBoard(k, '恭喜發財', k.W / 2 - 0.01, 1.6, -k.L + 4, 0.36, 1.5, -Math.PI / 2, { fg: '#f8d25a', bg: '#b8141a', font: TC, vertical: true });
  }
  cityRing(k, -150, seed, { n: 150, near: 40, far: 320, emissive: 0.85, hMin: 90, hMax: 170, tallP: 0.3, skyline: false, skip: (x, z) => x < -34 && !(x > -80 && (z > 30 || z < -k.L - 40)) });
  finishAlcoves(k);
  k.meta = { id: 'hongkong', title: 'HONG KONG', sub: '19:05  ·  44TH FLOOR', look: 'gold', dusk: 0.92, sunElev: 6, sunAz: [-1, 0.2], light: { sun: 1.4, hemi: 1.05, fog: [0.12, 0.13, 0.24], fogNear: 30, fogFar: 380, exposure: 1.0 }, setpiece: { kind: 'breach', z: -k.L * 0.52 }, music: 0.95, interior: true };
  return k.finish();
}

// ------------------------------------------------------------------------------------- 5. NORILSK, freight yard, snow, morning
function norilsk(scene, seed, depth) {
  const k = new Kit(scene, { L: 46, W: 24, seed });
  const FOG = [0.8, 0.84, 0.88];
  const snow = stdMat('nk:snow', { map: paintTex('nksnow', 512, '#dfe6ec', (x, S, r) => {
    for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(${r() < 0.6 ? '150,165,185' : '255,255,255'},${0.08 + r() * 0.14})`; x.beginPath(); x.ellipse(r() * S, r() * S, 16 + r() * 70, 8 + r() * 26, r() * 3, 0, 6.3); x.fill(); }
    x.strokeStyle = 'rgba(90,100,115,0.35)'; x.lineWidth = 9; for (const u of [0.38, 0.62]) { x.beginPath(); x.moveTo(S * u, 0); x.lineTo(S * u + 14, S); x.stroke(); }
    for (let i = 0; i < 14; i++) { x.fillStyle = `rgba(60,58,56,${0.1 + r() * 0.2})`; x.beginPath(); x.ellipse(r() * S, r() * S, 4 + r() * 16, 3 + r() * 8, r() * 3, 0, 6.3); x.fill(); } // soot from the smelter
  }), roughness: 0.95 });
  // a raised loading dock under the gantry: packed-snow ramps up and back down
  k.setProfile([[0, 0], [-7, 0], [-12, 1.4], [-k.L * 0.56 - 6, 1.4], [-k.L * 0.56 - 11, 0], [-k.L, 0]]);
  k.ground(snow, { x0: -k.W / 2 - 30, x1: k.W / 2 + 30, z0: -k.L - 30, z1: 30, uvW: 9, uvL: 9, cell: 1 });
  const CONT = ['#8f3626', '#24507a', '#2f654a', '#b07a2c', '#7a7e82', '#5a2f2a'].map((c, i) => stdMat('nk2:cont' + i, { map: cached('nk2:contT' + i, () => {
    const S = 256, cv = makeCanvas(S, S), x = cv.getContext('2d'); let q = 77 + i * 13; const r = () => ((q = (q * 1664525 + 1013904223) >>> 0) / 4294967296);
    x.fillStyle = c; x.fillRect(0, 0, S, S);
    for (let u = 0; u < S; u += 16) { const g = x.createLinearGradient(u, 0, u + 16, 0); g.addColorStop(0, 'rgba(0,0,0,0.2)'); g.addColorStop(0.3, 'rgba(255,255,255,0.12)'); g.addColorStop(0.7, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.2)'); x.fillStyle = g; x.fillRect(u, 0, 16, S); }
    x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, 0, S, 12); x.fillRect(0, S - 14, S, 14);
    for (let n = 0; n < 50; n++) { x.fillStyle = `rgba(96,48,22,${0.08 + r() * 0.16})`; x.beginPath(); x.ellipse(r() * S, r() * S, 2 + r() * 10, 4 + r() * 34, 0, 0, 6.3); x.fill(); }
    for (let n = 0; n < 30; n++) { const g = x.createLinearGradient(0, 12, 0, 12 + 30 + r() * 90); g.addColorStop(0, 'rgba(236,242,248,0.75)'); g.addColorStop(1, 'rgba(236,242,248,0)'); x.fillStyle = g; x.fillRect(r() * S, 12, 4 + r() * 18, 120); } // frost creeping down from the roof rail
    return canvasTex(cv); }), roughness: 0.7, metalness: 0.3 }));
  const steel = metalMat('nk', 0x6d747a, 0.55, 0.6), yellow = metalMat('nky', 0xd0a018, 0.55, 0.4), wood = stdMat('nk:wood', { color: 0x8a6e4a, roughness: 0.9 }), cap = stdMat('nk:cap', { color: 0xeef3f7, roughness: 1 });
  // ---- ISO containers: the yard walls and the stacks in it
  const CL = 6.06, CW2 = 2.44, CH = 2.59, list = [];
  const stack = (x, z, rot, n, kind = 'cover') => { // rot: long axis along z
    for (let i = 0; i < n; i++) list.push({ x, z, tier: i, len: 20, rot, seed: (list.length * 7919 + seed * 131) >>> 0 });
    const hx = rot ? CW2 / 2 : CL / 2, hz = rot ? CL / 2 : CW2 / 2;
    k.col.add([x - hx, 0, z - hz], [x + hx, n * CH, z + hz], { kind, mat: 'metal' });
    k.block(cap, x, n * CH + 0.05, z, hx * 1.92, 0.1, hz * 1.92, { col: false });
  };
  for (const side of [-1, 1]) k.sideWall(side, alcoveZs(k, 2), (z0, z1) => {
    for (let z = z0; z < z1 - 0.01;) { const len = Math.min(z1 - z, CL); if (len > 3) stack(side * (k.W / 2 + CW2 / 2), z + CL / 2 - (CL - len), true, k.r() < 0.45 ? 3 : 2, 'bound'); else k.col.add([side * (k.W / 2) - (side > 0 ? 0 : CW2), 0, z], [side * (k.W / 2) + (side > 0 ? CW2 : 0), 8, z + len], { kind: 'bound', mat: 'metal' }); z += len; }
  }, { aw: 2.6, ad: 2.4 });
  for (const z of [0, -k.L]) { const zz = z === 0 ? CW2 / 2 : -CW2 / 2; k.endWall(z, (x0, x1) => { const lo = Math.min(x0, x1), hi = Math.max(x0, x1), n = Math.max(1, Math.round((hi - lo) / CL)); for (let i = 0; i < n; i++) stack(lo < 0 ? hi - CL / 2 - i * CL : lo + CL / 2 + i * CL, z + zz, false, 2, 'bound'); }); k.block(steel, 0, VEST.h + 0.9, z + zz, VEST.door + 1.2, 1.3, CW2, { col: false }); }
  k.vestibule('in'); k.vestibule('out');
  k.scatter(5, 3.6, (x, z, i) => stack(x, z, i % 2 === 0, k.r() < 0.35 ? 2 : 1));
  // a second row of stacks behind the walls, so the yard goes on
  for (const side of [-1, 1]) for (let z = -k.L - 8; z < 10; z += CL + 0.3) if (k.r() < 0.8) { const n = 1 + Math.floor(k.r() * 4); for (let i = 0; i < n; i++) list.push({ x: side * (k.W / 2 + CW2 * 1.5 + 0.6 + (k.r() < 0.4 ? CW2 + 0.2 : 0)), z, tier: i, len: 20, rot: true }); }
  { const doorM = stdMat('nk2:door', { map: cached('nk2:doorT', () => { const cv = makeCanvas(128, 128), x = cv.getContext('2d'); x.fillStyle = '#8a8e90'; x.fillRect(0, 0, 128, 128); x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(62, 0, 4, 128); x.fillStyle = '#c8ccd0'; for (const u of [16, 44, 82, 110]) x.fillRect(u, 6, 4, 116); x.fillStyle = '#2a2c2e'; for (const u of [10, 38, 76, 104]) x.fillRect(u, 70, 16, 6); x.fillStyle = '#e8e8e0'; x.fillRect(74, 20, 40, 22); x.fillStyle = '#222'; for (let n = 0; n < 4; n++) x.fillRect(78, 24 + n * 4, 32, 2); return canvasTex(cv, { repeat: false }); }), roughness: 0.7, metalness: 0.3 });
    for (const c of list) { const y = c.tier * CH + CH / 2, w = c.rot ? CW2 : CL, d = c.rot ? CL : CW2; k.block(CONT[((c.seed ?? (c.z * 7 + c.tier * 3)) >>> 0) % CONT.length], c.x, y, c.z, w - 0.02, CH - 0.02, d - 0.02, { col: false, uv: CH });
      for (const e of [-1, 1]) { const g = new THREE.PlaneGeometry(CW2 - 0.14, CH - 0.14); if (c.rot) { g.rotateY(e > 0 ? 0 : Math.PI); k.prop(doorM, g, c.x, y, c.z + e * (CL / 2 + 0.002)); } else { g.rotateY(e * Math.PI / 2); k.prop(doorM, g, c.x + e * (CL / 2 + 0.002), y, c.z); } } } }
  k.scatter(8, 0.9, (x, z) => { const h = k.pick([0.8, 1.0, 1.2]); k.block(wood, x, h / 2, z, 1.2, h, 1.2, { kind: 'cover', cmat: 'wood', uv: 1.2 }); k.block(cap, x, h + 0.04, z, 1.1, 0.08, 1.1, { col: false }); });
  k.scatter(1, 1.6, (x, z) => { k.block(yellow, x, 0.7, z, 1.2, 1.0, 2.0, { kind: 'cover', cmat: 'metal' }); k.block(steel, x, 1.6, z - 0.2, 1.1, 0.9, 1.0, { col: false }); k.block(steel, x, 1.4, z + 1.1, 0.9, 2.8, 0.12, { col: false }); k.block(steel, x, 0.2, z + 1.7, 0.8, 0.06, 1.2, { col: false }); });
  const flood = glowMat('nk:flood', 0xf4f8ff, 2.2);
  for (const [x, z] of [[-k.W / 2 + 1.2, -10], [k.W / 2 - 1.2, -24], [-k.W / 2 + 1.2, -38]]) lamp(k, x, z, 8, flood, steel);
  k.drumCluster(k.range(-7, 7), -k.L * 0.62, 4); k.drumCluster(k.range(-7, 7), -k.L * 0.25, 2);
  // ---- the gantry crane straddling the yard, a box on its hook (the set piece)
  const gz = -k.L * 0.56, gx = k.range(-3, 3), GS = 0.86;
  { // our own gantry: four legs on bogies, twin box girders, a trolley over the hook, a cab, floodlights
    const LX = 9.9, LZ = 3.4, TOP = 10.6;
    for (const sx of [-1, 1]) { for (const sz of [-1, 1]) { k.block(yellow, sx * LX, TOP / 2, gz + sz * LZ, 0.55, TOP, 0.55, { kind: 'pole', cmat: 'metal', uv: 2 }); k.block(steel, sx * LX, 0.45, gz + sz * LZ, 0.9, 0.9, 1.6, { col: false }); }
      k.block(yellow, sx * LX, 1.1, gz, 0.5, 0.5, LZ * 2, { kind: 'pole', cmat: 'metal', uv: 2 }); k.block(yellow, sx * LX, TOP - 0.3, gz, 0.5, 0.6, LZ * 2 + 0.6, { col: false, uv: 2 });
      for (let j = 0; j < 14; j++) k.block(steel, sx * (LX + 0.34), 1.6 + j * 0.62, gz + LZ, 0.5, 0.04, 0.04, { col: false }); k.block(steel, sx * (LX + 0.58), 5.6, gz + LZ, 0.04, 8.8, 0.04, { col: false });
      k.block(flood, sx * (LX - 0.5), TOP - 0.75, gz, 0.3, 0.2, 1.4, { col: false }); k.claim(sx * LX, gz, 5.0); }
    for (const sz of [-1, 1]) k.block(yellow, 0, TOP + 0.5, gz + sz * 1.3, LX * 2 + 2.4, 1.0, 0.6, { col: false, uv: 2 });
    k.block(steel, gx, TOP + 0.6, gz, 2.6, 0.8, 3.4, { col: false }); k.block(steel, gx, TOP - 0.2, gz, 1.6, 0.5, 1.6, { col: false });
    k.block(yellow, gx + 3.0, TOP - 1.0, gz + 0.9, 1.6, 1.7, 1.5, { col: false, uv: 2 }); k.block(stdMat('nk2:cabGlass', { color: 0x1c2a34, roughness: 0.2, metalness: 0.6 }), gx + 3.0, TOP - 1.0, gz + 0.14, 1.3, 1.0, 0.04, { col: false });
    k.block(stdMat('nk2:haz', { color: 0x1a1a1a, roughness: 0.8 }), 0, TOP + 0.5, gz + 1.61, 6, 0.5, 0.02, { col: false }); }
  k.claim(gx, gz, 3.8);
  // ---- Norilsk: the nickel smelter's stacks pouring into the sky, the city's painted panel blocks,
  //      heating mains on trestles (nothing is buried in permafrost), Cyrillic yard signs
  for (const [x, z, h] of [[-70, -150, 130], [-38, -175, 150], [6, -160, 120], [95, -120, 110], [-120, -60, 100]]) chimney(k, x, 0, z, h, { r: 4, fog: FOG, haze: 0.62, smoke: 0x6e7074 });
  for (const [x, z, w, d] of [[-60, -110, 60, 26], [30, -120, 44, 30], [80, -70, 30, 50]]) k.prop(hazeMat('nk:plant', 0x5a5650, FOG, 0.6), box(w, 26, d), x, 13, z);
  const PASTEL = [panelMat('nkY', '#d9b24a'), panelMat('nkP', '#d48a84'), panelMat('nkT', '#6fb0a8'), panelMat('nkO', '#cf8648')];
  for (const [x, z, w, fl, ry] of [[-44, -30, 36, 9, 0], [-52, 6, 54, 9, 1.57], [46, -44, 36, 9, 0], [58, -4, 54, 5, 1.57], [-30, -78, 54, 9, 0.2], [40, -84, 36, 12, -0.2], [70, 30, 36, 9, 0]]) {
    const h = fl * 2.8, g = box(w, h, 12, 14); g.rotateY(ry); k.prop(k.pick(PASTEL), g, x, h / 2 + 1.5, z);
    const st = box(w * 0.96, 1.5, 11); st.rotateY(ry); k.prop(hazeMat('nk:stilt', 0x3a3c40, FOG, 0.2), st, x, 0.75, z); // on piles over the permafrost
  }
  { const pipe = cached('nk:pipe', () => new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.7, roughness: 0.4 })), z = -11.5, y = 8.6;
    for (const dz of [0, 0.9]) { const g = new THREE.CylinderGeometry(0.34, 0.34, k.W + 30, 10); g.rotateZ(Math.PI / 2); k.prop(pipe, g, 0, y, z + dz); }
    for (let x = -k.W / 2 - 12; x <= k.W / 2 + 12; x += 6) k.block(metalMat('nkr', 0x7a4a36, 0.8, 0.4), x, y, z + 0.45, 0.24, 0.9, 1.9, { col: false });
    for (const sx of [-1, 1]) { k.block(steel, sx * (k.W / 2 + 3.4), y / 2, z + 0.45, 0.3, y, 0.3, { col: false }); k.block(steel, sx * (k.W / 2 + 3.4), y - 0.5, z + 0.45, 0.3, 0.2, 2.2, { col: false }); }
    for (let x = -k.W / 2; x < k.W / 2; x += 0.7) if (k.r() < 0.5) { const h = 0.2 + k.r() * 0.7, g = new THREE.ConeGeometry(0.045, h, 4); g.rotateX(Math.PI); k.prop(cap, g, x, y - 0.34 - h / 2, z + (k.r() < 0.5 ? 0 : 0.9)); } }
  const CY = '700 96px Oswald, "Arial Narrow", sans-serif';
  signBoard(k, 'НОРИЛЬСК-ГРУЗОВОЙ', 0, 6.4, -k.L - 0.2, 9, 1.5, 0, { fg: '#f2f2ee', bg: '#1d4f8a', font: CY, sub: 'КОНТЕЙНЕРНАЯ ПЛОЩАДКА № 4', border: '#f2f2ee' });
  signBoard(k, 'СТОЙ! ОПАСНАЯ ЗОНА', -k.W / 2 + 0.06, 2.0, -7, 3.2, 0.8, Math.PI / 2, { fg: '#16171a', bg: '#e0b21a', font: CY, border: '#16171a' });
  signBoard(k, 'НЕ СТОЙ ПОД ГРУЗОМ', k.W / 2 - 0.06, 2.2, gz + 8, 3.4, 0.8, -Math.PI / 2, { fg: '#f2f2ee', bg: '#b8281c', font: CY, border: '#f2f2ee' });
  signBoard(k, 'КУРИТЬ ЗАПРЕЩЕНО', k.W / 2 - 0.06, 2.0, -k.L + 6, 2.8, 0.7, -Math.PI / 2, { fg: '#b8281c', bg: '#f2f2ee', font: CY, border: '#b8281c' });
  finishAlcoves(k);
  k.meta = { id: 'norilsk', title: 'NORILSK', sub: '09:30  ·  FREIGHT YARD  ·  −31°C', look: 'steel', dusk: 0.3, sunElev: 14, light: { sun: 0.7, hemi: 1.15, fog: FOG, fogNear: 10, fogFar: 135 }, setpiece: { kind: 'drop', x: gx, z: gz, y: 6.6 + k.hAt(gx, gz), rest: 1.3 + k.hAt(gx, gz), mats: CONT, steel }, music: 0.9, snow: true };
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
  // ---- Los Angeles: fan palms down the boulevard, downtown in the haze, the hills, freeway green, garage signage
  const LFOG = [0.86, 0.66, 0.46];
  for (let z = 8; z > -k.L - 14; z -= 7.5) { palm(k, -k.W / 2 - 9 + k.range(-0.6, 0.6), -9, z, k.range(11.6, 13.6), (z * 13 + seed) | 0); if (k.r() < 0.6) palm(k, -k.W / 2 - 26 + k.range(-1, 1), -9, z + 3, k.range(12, 15), (z * 7 + seed) | 0); }
  k.block(stdMat('la:blvd', { color: 0x3a3b3e, roughness: 0.9 }), -k.W / 2 - 17, -9.05, -k.L / 2, 14, 0.1, k.L + 160, { col: false });
  { const tw = hazeMat('la:dt', 0x6a7684, LFOG, 0.55), tw2 = hazeMat('la:dt2', 0x8a8478, LFOG, 0.6), cx = -300, cz = -k.L - 60;
    for (const [dx, dz, w, h, m] of [[0, 0, 34, 310, tw], [44, 20, 30, 220, tw2], [-40, -16, 36, 250, tw], [80, -30, 28, 170, tw2], [-84, 30, 30, 190, tw2], [24, -60, 26, 150, tw], [-20, 60, 30, 140, tw2], [120, 30, 26, 120, tw], [-130, -20, 28, 130, tw]]) k.prop(m, box(w, h, w), cx + dx, -9 + h / 2, cz + dz);
    const g = new THREE.CylinderGeometry(19, 19, 330, 16); k.prop(tw, g, cx - 6, -9 + 165, cz + 34); const cr = new THREE.CylinderGeometry(13, 19, 16, 16); k.prop(tw2, cr, cx - 6, -9 + 338, cz + 34); }
  hills(k, 'la', { cz: -k.L / 2, y0: -9, r: 760, h: 170, seed: 5, a0: 0, a1: Math.PI * 2, paint: (g, W, H, R) => {
    const f = ridge(R), f2 = ridge(R);
    for (const [fn, col, off] of [[f, 'rgba(176,138,104,0.9)', 0.0], [f2, 'rgba(146,112,84,0.96)', 0.22]]) { g.fillStyle = col; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 8) g.lineTo(x, H * (0.18 + off + fn(x / W) * 0.5)); g.lineTo(W, H); g.fill(); }
    for (let i = 0; i < 900; i++) { const x = R() * W, y = H * (0.55 + R() * 0.45); g.fillStyle = `rgba(${R() < 0.5 ? '70,84,60' : '230,220,200'},${0.25 + R() * 0.4})`; g.fillRect(x, y, 2 + R() * 5, 2 + R() * 3); }
    g.fillStyle = 'rgba(250,248,240,0.95)'; for (let i = 0; i < 9; i++) g.fillRect(W * 0.62 + i * 9 + (i > 4 ? 4 : 0), H * 0.47 + Math.sin(i) * 2, 6, 9); // the white letters on the hill
  } });
  { const G = '700 96px Oswald, sans-serif';
    signBoard(k, '110 NORTH', -k.W / 2 - 17, 0.2, -k.L + 4, 9, 2.6, 0, { fg: '#f4f4f0', bg: '#0f6a3c', font: G, sub: 'Pasadena   ·   EXIT ONLY ↓', border: '#f4f4f0' });
    for (const dx of [-4, 4]) k.block(steel, -k.W / 2 - 17 + dx, -4.4, -k.L + 3.9, 0.25, 9.2, 0.25, { col: false });
    signBoard(k, 'P2', k.W / 2 - 0.02, 1.7, -4, 2.2, 1.6, -Math.PI / 2, { fg: '#f4f4f0', bg: '#1c4f9c', font: G, sub: 'LEVEL TWO' });
    signBoard(k, 'EXIT →', 0, H - 0.42, -k.L * 0.5, 2.4, 0.5, 0, { fg: '#f4f4f0', bg: '#0f6a3c', font: G, glow: 0.8, both: true });
    signBoard(k, "CLEARANCE 6'8\"", 0, H - 0.3, -3.2, 3.4, 0.36, 0, { fg: '#16171a', bg: '#e0b21a', font: G, both: true });
    signBoard(k, 'COMPACT ONLY', k.W / 2 - 0.02, 1.9, -k.L * 0.6, 2.2, 0.5, -Math.PI / 2, { fg: '#16171a', bg: '#e8e4d8', font: G });
    signBoard(k, 'VALET · PAY AT KIOSK', k.W / 2 - 0.02, 1.9, -k.L * 0.82, 3.0, 0.5, -Math.PI / 2, { fg: '#f4f4f0', bg: '#7a1c1c', font: G });
    signBoard(k, 'SUNSET BLVD', -k.W / 2 - 9.6, -1.2, -k.L * 0.3, 3.2, 0.7, Math.PI / 2, { fg: '#f4f4f0', bg: '#1c3f8a', font: G, both: true }); k.block(steel, -k.W / 2 - 9.6, -5.4, -k.L * 0.3, 0.14, 7.6, 0.14, { col: false }); }
  cityRing(k, -9, seed, { n: 70, near: 40, far: 300, emissive: 0.08, hMin: 10, hMax: 40, tallP: 0.2 });
  finishAlcoves(k);
  k.meta = { id: 'losangeles', title: 'LOS ANGELES', sub: '17:45  ·  LEVEL P2', look: 'gold', dusk: 0.05, sunElev: 11, sunAz: [-1, 0.25], flare: true, light: { hemi: 0.75, fogNear: 30, fogFar: 400, exposure: 0.95 }, setpiece: { kind: 'chain' }, music: 0.95, interior: true };
  return k.finish();
}

export const WORLDS = { moscow, tokyo, tijuana, hongkong, norilsk, losangeles, berlin };
// async art (Bayhem's lobby builds its marble textures asynchronously): wait for it before the first room
export const preloadWorlds = () => Promise.resolve();
export const WORLD_IDS = Object.keys(WORLDS);
export function buildWorld(id, scene, seed, depth) { const k = WORLDS[id](scene, seed, depth); k.root.visible = false; scene.add(k.root); return k; }
