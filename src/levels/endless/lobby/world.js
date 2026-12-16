import * as THREE from 'three';
import { Kit, VEST, cached, stdMat } from '../kit.js';
import { cityRing, car } from '../worlds.js';
import { buildLobby } from './lobby.js';

// =====================================================================================
//  CHICAGO, the Haven Trust lobby at lunchtime. The room IS Bayhem's double-height marble bank
//  lobby (downtown-haven/lobby.js): travertine, bronze, the atrium skylight, the mezzanine, the
//  glass avenue front. A gunship comes up outside the glass.
//  Lobby space -> room space: x - 29, y - 0.15, z + 83 (a metre trimmed off each end for the doors).
// =====================================================================================
const OX = -29, OY = -0.15, OZ = 83;
let lobbyP = null;
export function preloadLobby() { return (lobbyP ||= buildLobby()); }
let built = null;
preloadLobby().then((b) => { built = b; });

export function lobbyReady() { return !!built; }
export function chicago(scene, seed, depth) {
  const k = new Kit(scene, { L: 42, W: 26, seed });
  const B = built;
  B.root.position.set(OX, OY, OZ); k.root.add(B.root); B.root.userData.keep = true;
  for (const c of B.colliders) {
    const min = [c.min[0] + OX, Math.max(0, c.min[1] + OY), c.min[2] + OZ], max = [c.max[0] + OX, c.max[1] + OY, c.max[2] + OZ];
    if (max[1] < 0.2) continue; // the floor slab
    if (min[2] >= -0.05 || max[2] <= -k.L + 0.05) continue; // beyond the partitions
    if (min[0] < VEST.hw + 0.3 && max[0] > -VEST.hw - 0.3 && (max[2] > 0 || min[2] < -k.L)) continue; // would wall up a stair door
    k.col.add(min, max, { kind: c.data?.kind || 'cover', mat: c.data?.mat || 'concrete' });
  }
  k.anim.push((dt, t) => B.update(dt, t, 0.1));
  // the avenue glass: real panes (they shatter), and an invisible limit in the open doorways
  const glass = cached('ch:glass', () => new THREE.MeshStandardMaterial({ color: 0xa8c8d8, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.6, depthWrite: false }));
  k.windows = [];
  for (const p of B.panes) { if (p.kind !== 'lobby') continue; const z = p.c[2] + OZ; if (z > -0.6 || z < -k.L + 0.6) continue; const pn = k.pane(glass, p.c[0] + OX, p.c[1] + OY, z, 0.05, p.h, p.w); if (p.c[1] < 4) k.windows.push(pn); }
  k.col.add([-k.W / 2 - 0.6, 0, -k.L], [-k.W / 2 - 0.3, 1.0, 0], { kind: 'edge', mat: 'glass', noBullet: true, thin: true });
  // partitions a metre inside the lobby's end walls carry the stair doors
  const wal = stdMat('ch:walnut', { color: 0x4a3324, roughness: 0.5, metalness: 0.1 }), brz = stdMat('ch:bronze', { color: 0x8c7660, roughness: 0.3, metalness: 0.8 });
  for (const z of [0, -k.L]) { const s = z === 0 ? 1 : -1;
    k.endWall(z, (x0, x1) => { k.block(wal, (x0 + x1) / 2, 4.75, z + s * 0.2, Math.abs(x1 - x0), 9.5, 0.4, { kind: 'bound', uv: 4 }); for (let y = 2.4; y < 9.4; y += 2.4) k.block(brz, (x0 + x1) / 2, y, z - s * 0.01, Math.abs(x1 - x0), 0.05, 0.03, { col: false }); },
      () => k.block(wal, 0, (9.5 + VEST.h) / 2 + 0.15, z + s * 0.2, VEST.door, 9.5 - VEST.h - 0.3, 0.4, { col: false, uv: 4 })); }
  k.vestibule('in'); k.vestibule('out');
  // where they come from: the two avenue doorways, and the service doors under the mezzanine
  for (const [a, b] of [[-90.5, -86.5], [-121.5, -117.5]]) { const z0 = Math.min(a, b) + OZ, z1 = Math.max(a, b) + OZ, zc = (z0 + z1) / 2;
    k.alcoves.push({ x0: -k.W / 2 - 2.6, x1: -k.W / 2, z0, z1, side: -1, zc, X: -k.W / 2, spawn: [-k.W / 2 - 1.6, zc], out: [-k.W / 2 + 2.6, zc] }); }
  k.alcoves.push({ x0: k.W / 2 - 1.2, x1: k.W / 2, z0: -22, z1: -20, side: 1, zc: -21, X: k.W / 2, spawn: [k.W / 2 - 0.8, -21], out: [k.W / 2 - 3.4, -21] });
  // the avenue outside: asphalt, a kerb, parked cars, the city
  const road = stdMat('ch:road', { color: 0x2c2d30, roughness: 0.9 }), walk = stdMat('ch:walk', { color: 0x8a8882, roughness: 0.9 });
  k.block(walk, -k.W / 2 - 4, -0.1, -k.L / 2, 8, 0.2, k.L + 60, { col: false }); k.block(road, -k.W / 2 - 22, -0.16, -k.L / 2, 28, 0.2, k.L + 120, { col: false });
  for (const z of [-8, -17, -30]) { const c = car(k, -k.W / 2 - 9.5, z, 0); k.cars.pop(); k.col.remove?.(c.box); }
  cityRing(k, 0, seed, { n: 70, near: 46, far: 260, emissive: 0.12, hMin: 40, hMax: 110, tallP: 0.4, skyline: true });
  k.drumCluster(-5, -30, 2);
  k.meta = { id: 'chicago', title: 'CHICAGO', sub: '13:05  ·  HAVEN TRUST LOBBY', look: 'steel', dusk: 0.1, sunElev: 48, sunAz: [-0.9, 0.3], light: { hemi: 1.1, fogNear: 40, fogFar: 420 }, setpiece: { kind: 'gunship', side: -1, z: -21, y0: 70 }, music: 0.95, interior: true };
  return k.finish();
}
