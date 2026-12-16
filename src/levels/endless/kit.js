import * as THREE from 'three';
import { CollisionWorld, NavGrid } from '../../collision.js';
import { box, merge } from '../../geom.js';
import { makeCanvas, canvasTex, concreteTexture, metalTexture, facadeTextures2 } from '../../textures.js';

// =====================================================================================
//  ENDLESS room kit. Every room is a rectangle: x in [-W/2, W/2], z in [-L, 0], floor y = 0.
//  You come in through a stair vestibule at z in [0, 3] and leave through one at z in [-L-3, -L],
//  both centred on x = 0, so the next room can replace this one while both doors are shut.
//  A room is: a few merged meshes (one per material), a CollisionWorld, a NavGrid, spawn
//  alcoves in the side walls, drums / cars for the combat code, and a set piece description.
// =====================================================================================
export const VEST = { len: 3.2, hw: 1.3, h: 2.9, door: 1.7, doorH: 2.3 };

const _texCache = new Map();
export function cached(key, make) { if (!_texCache.has(key)) _texCache.set(key, make()); return _texCache.get(key); }

// flat-colour texture with noise + optional painter callback; size px covers `m` metres
export function paintTex(key, size, base, paint, { rough = null } = {}) {
  return cached('pt:' + key, () => {
    const c = makeCanvas(size, size), x = c.getContext('2d');
    x.fillStyle = base; x.fillRect(0, 0, size, size);
    let s = 1234567 + key.length * 977;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < size * size / 14; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.06})`; x.fillRect(r() * size, r() * size, 1 + r() * 3, 1 + r() * 3); }
    if (paint) paint(x, size, r);
    return canvasTex(c);
  });
}
export function stdMat(key, opts) { return cached('m:' + key, () => new THREE.MeshStandardMaterial(opts)); }

export class Kit {
  constructor(scene, { L, W, seed, outsideY = 0 }) {
    this.L = L; this.W = W; this.scene = scene; this.outsideY = outsideY;
    let s = (seed * 2654435761) >>> 0 || 1;
    this.r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    this.root = new THREE.Group(); this.root.name = 'room';
    this.col = new CollisionWorld({ cell: 5, minX: -W / 2 - 14, minZ: -L - 14, maxX: W / 2 + 14, maxZ: 14, floor: 0 });
    this.bins = new Map(); // material -> geometries
    this.alcoves = []; this.drums = []; this.cars = []; this.panes = []; this.spots = []; this.extraWalk = [];
    this.gaps = []; // chasms across the room you have to leap: { z0, z1 } (z0 < z1), optional window = true
    this.anim = []; // per-frame callbacks (dt, t)
    this.col.floorFn = (x, z) => this.walkable(x, z) ? this.hAt(x, z) : this.outsideY;
    // height: a profile along z (piecewise linear [z, h] from the entry down to -L) plus rectangular pits / plinths.
    // While `lift` is on, everything placed through the kit (blocks, props, colliders, drums, panes) stands on that ground.
    this.prof = null; this.pits = []; this.lift = true; this.hEnd = 0;
    const raw = this.col.add.bind(this.col); this._add = raw;
    this.col.add = (mn, mx, data) => {
      if (!Array.isArray(mn)) { mn = [mn.x, mn.y, mn.z]; mx = [mx.x, mx.y, mx.z]; }
      if (this.lift && this.prof) { const dy = this.hAt((mn[0] + mx[0]) / 2, (mn[2] + mx[2]) / 2), low = mn[1] < 0.5; mn = [mn[0], mn[1] + dy - (low ? 1.5 : 0), mn[2]]; mx = [mx[0], mx[1] + dy, mx[2]]; }
      return raw(mn, mx, data);
    };
  }
  setProfile(pts, pits = []) { this.prof = pts; this.pits = pits; this.hEnd = pts[pts.length - 1][1]; }
  hAt(x, z) {
    const p = this.prof; if (!p) return 0;
    let h = 0;
    if (z >= p[0][0]) h = p[0][1]; else if (z <= p[p.length - 1][0]) h = p[p.length - 1][1];
    else for (let i = 0; i < p.length - 1; i++) if (z <= p[i][0] && z >= p[i + 1][0]) { const t = (p[i][0] - z) / (p[i][0] - p[i + 1][0]); h = p[i][1] + (p[i + 1][1] - p[i][1]) * t; break; }
    for (const q of this.pits) { const d = Math.min(x - q.x0, q.x1 - x, z - q.z0, q.z1 - z); if (d > 0) h += q.h * Math.min(1, d / q.r); }
    return h;
  }
  // the floor as a grid that follows the height field. u runs across x (uvW metres per repeat), v along z (uvL).
  ground(mat, { x0 = -this.W / 2 - 2.5, x1 = this.W / 2 + 2.5, z0 = -this.L - 0.2, z1 = 0.2, uvW = x1 - x0, uvL = 12, cell = 0.5, y = 0, u0 = 0 } = {}) {
    const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell), g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const P = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i); P.setY(i, this.hAt(x, z) + y); uv.setXY(i, (x - x0) / uvW + u0, -z / uvL); }
    g.computeVertexNormals(); this.add(mat, g); return g;
  }
  // a flight of steps drawn over a sloped stretch of the profile (the collision stays a ramp, which is kinder in VR)
  steps(mat, z0, z1, x0 = -this.W / 2, x1 = this.W / 2, uv = 1.5) {
    const h0 = this.hAt(0, z0), h1 = this.hAt(0, z1), n = Math.max(2, Math.round(Math.abs(h1 - h0) / 0.18)), dz = (z0 - z1) / n;
    for (let i = 0; i < n; i++) { const top = h0 + (h1 - h0) * (i + 0.5) / n + 0.02, g = box(x1 - x0, 0.7, dz, uv); g.translate((x0 + x1) / 2, top - 0.35, z0 - (i + 0.5) * dz); this.add(mat, g); }
  }
  range(a, b) { return a + (b - a) * this.r(); }
  pick(a) { return a[Math.floor(this.r() * a.length)]; }
  walkable(x, z) {
    if (x >= -this.W / 2 && x <= this.W / 2 && z >= -this.L && z <= 0) { for (const g of this.gaps) if (z > g.z0 && z < g.z1) return false; return true; }
    if (Math.abs(x) <= VEST.hw && z > -this.L - VEST.len && z < VEST.len) return true;
    for (const a of this.alcoves) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) return true;
    for (const a of this.extraWalk) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) return true;
    return false;
  }
  fastGround = (x, z) => (this.walkable(x, z) ? this.hAt(x, z) : this.outsideY);
  add(mat, g) { let l = this.bins.get(mat); if (!l) this.bins.set(mat, l = []); l.push(g); return g; }
  // an axis-aligned block: geometry + (optionally) a collider. uv = metres per texture repeat.
  block(mat, cx, cy, cz, w, h, d, { col = true, kind = 'wall', cmat = 'concrete', uv = 3, data = null } = {}) {
    if (this.lift && this.prof) {
      const dy = this.hAt(cx, cz);
      if (cy - h / 2 < 0.5) { const lo = Math.min(dy, this.hAt(cx, cz - d / 2), this.hAt(cx, cz + d / 2), this.hAt(cx - w / 2, cz), this.hAt(cx + w / 2, cz)), e = dy - lo + 0.3; cy += dy - e / 2; h += e; } // foundations reach down the slope
      else cy += dy;
    }
    const g = box(w, h, d, uv); g.translate(cx, cy, cz); this.add(mat, g);
    if (col) return this._add([cx - w / 2, cy - h / 2, cz - d / 2], [cx + w / 2, cy + h / 2, cz + d / 2], { kind, mat: cmat, ...(data || {}) });
    return null;
  }
  // geometry only, with a rotation about Y
  prop(mat, g, x, y, z, ry = 0) { if (ry) g.rotateY(ry); if (this.lift && this.prof) y += this.hAt(x, z); g.translate(x, y, z); this.add(mat, g); return g; }
  // keep clear: the doors, and a spawn pad in front of every alcove
  clearOf(x, z, r = 1.2) {
    if (Math.abs(x) < 1.6 + r && (z > -4.5 - r || z < -this.L + 4.5 + r)) return false;
    for (const g of this.gaps) if (z > g.z0 - r - 1.6 && z < g.z1 + r + 1.6) return false;
    for (const a of this.alcoves) if (x > a.x0 - r - 1 && x < a.x1 + r + 1 && z > a.z0 - r - 1 && z < a.z1 + r + 1) return false;
    for (const s of this.spots) if (Math.hypot(x - s[0], z - s[1]) < r + s[2]) return false;
    return true;
  }
  claim(x, z, r) { this.spots.push([x, z, r]); }
  // scatter n things with fn(x, z, i) where there is room for radius r; returns how many were placed
  scatter(n, r, fn, { x0 = -this.W / 2 + r + 0.4, x1 = this.W / 2 - r - 0.4, z0 = -this.L + 5, z1 = -5, tries = 40 } = {}) {
    let placed = 0;
    for (let i = 0; i < n; i++) for (let t = 0; t < tries; t++) {
      const x = this.range(x0, x1), z = this.range(z0, z1);
      if (!this.clearOf(x, z, r)) continue;
      this.claim(x, z, r); fn(x, z, placed++); break;
    }
    return placed;
  }
  // side wall along z at x = side * W/2 with spawn alcoves cut into it. wallFn(z0, z1) builds one solid run.
  sideWall(side, alcoveZs, wallFn, { aw = 2.2, ad = 1.8, ah = 2.4, dark = null } = {}) {
    const X = side * this.W / 2;
    const cuts = alcoveZs.map(z => [z - aw / 2, z + aw / 2]).sort((a, b) => a[0] - b[0]);
    let z = -this.L;
    for (const [a, b] of cuts) { if (a > z) wallFn(z, a); z = b; }
    if (z < 0) wallFn(z, 0);
    for (const zc of alcoveZs) {
      const a = { x0: side > 0 ? X : X - ad, x1: side > 0 ? X + ad : X, z0: zc - aw / 2, z1: zc + aw / 2, side, zc, X };
      this.alcoves.push(a);
      // the recess: back + two cheeks + lid, all dark so goons come out of shadow
      const m = dark || stdMat('alcoveDark', { color: 0x0b0c0e, roughness: 1 });
      const xm = X + side * ad;
      this.block(m, xm + side * 0.1, ah / 2, zc, 0.2, ah, aw, { kind: 'bound' });
      this.block(m, X + side * ad / 2, ah / 2, zc - aw / 2 - 0.1, ad, ah, 0.2, { kind: 'bound' });
      this.block(m, X + side * ad / 2, ah / 2, zc + aw / 2 + 0.1, ad, ah, 0.2, { kind: 'bound' });
      this.block(m, X + side * ad / 2, ah + 0.1, zc, ad, 0.2, aw + 0.4, { col: false });
    }
  }
  // end wall across x at z (0 or -L) with the door opening in the middle; wallFn(x0, x1) builds a run, lintelFn the bit over the door
  endWall(z, wallFn, lintelFn) {
    wallFn(-this.W / 2, -VEST.door / 2, z); wallFn(VEST.door / 2, this.W / 2, z);
    if (lintelFn) lintelFn(z);
  }
  // the stair vestibule on either end. kind 'in' sits at z in [0, len], 'out' at z in [-L-len, -L].
  vestibule(kind, label = '') { const was = this.lift; this.lift = true; const d = this._vestibule(kind); this.lift = was; return d; }
  _vestibule(kind) {
    const zr = kind === 'in' ? 0 : -this.L, dir = kind === 'in' ? 1 : -1; // dir: away from the room
    const zc = zr + dir * VEST.len / 2, zEnd = zr + dir * VEST.len;
    const wall = stdMat('vestWall', { map: cached('vestConc', () => concreteTexture(31, [0.52, 0.53, 0.54], 256, true)), roughness: 0.92 });
    const floor = stdMat('vestFloor', { map: cached('vestFloorT', () => concreteTexture(33, [0.34, 0.35, 0.36], 256, false)), roughness: 0.8 });
    const t = 0.25, { hw, h, len } = VEST;
    this.block(wall, -hw - t / 2, h / 2, zc, t, h, len + 0.01, { kind: 'bound' });
    this.block(wall, hw + t / 2, h / 2, zc, t, h, len + 0.01, { kind: 'bound' });
    this.block(wall, 0, h / 2, zEnd + dir * t / 2, hw * 2 + t * 2, h, t, { kind: 'bound' });
    this.block(wall, 0, h + t / 2, zc, hw * 2 + t * 2, t, len + t, { col: false });
    this.block(floor, 0, -0.05, zc, hw * 2, 0.1, len, { col: false });
    // door jambs filling the gap between the door and the vestibule walls
    const jw = hw - VEST.door / 2;
    for (const s of [-1, 1]) this.block(wall, s * (VEST.door / 2 + jw / 2), h / 2, zr + dir * 0.1, jw, h, 0.2, { kind: 'bound' });
    this.block(wall, 0, (VEST.doorH + h) / 2, zr + dir * 0.1, VEST.door, h - VEST.doorH, 0.2, { col: false });
    // a caged tube light and a yellow hazard stripe: the one place that looks the same in every country
    const tube = stdMat('vestTube', { color: 0x202428, emissive: 0xdfeeff, emissiveIntensity: 1.6 });
    this.block(tube, 0, h - 0.08, zc, 0.12, 0.06, 1.4, { col: false });
    const haz = stdMat('vestHaz', { color: 0xd8a516, roughness: 0.7 });
    this.block(haz, 0, 0.004, zr + dir * 0.45, hw * 2, 0.008, 0.16, { col: false });
    // the door itself: steel, hinged on the left, swings into the vestibule
    const doorMat = stdMat('vestDoor', { color: 0x7a1d16, metalness: 0.5, roughness: 0.5 });
    const hinge = new THREE.Group(); hinge.position.set(-VEST.door / 2, this.hAt(0, zr), zr + dir * 0.02);
    const leaf = new THREE.Mesh(box(VEST.door, VEST.doorH, 0.07), doorMat); leaf.position.set(VEST.door / 2, VEST.doorH / 2, 0); leaf.castShadow = true;
    const bar = new THREE.Mesh(box(VEST.door * 0.7, 0.06, 0.12), stdMat('vestBar', { color: 0xb8bcc0, metalness: 0.9, roughness: 0.3 })); bar.position.set(VEST.door / 2, 1.05, 0);
    hinge.add(leaf, bar); this.root.add(hinge);
    // the far wall carries a shut door too: when the rooms swap, the one ahead becomes real and the one behind becomes this
    this.block(doorMat, 0, VEST.doorH / 2, zEnd - dir * 0.04, VEST.door, VEST.doorH, 0.07, { col: false });
    this.block(stdMat('vestBar', { color: 0xb8bcc0, metalness: 0.9, roughness: 0.3 }), 0, 1.05, zEnd - dir * 0.08, VEST.door * 0.7, 0.06, 0.12, { col: false });
    const cbox = this.col.add([-VEST.door / 2, 0, zr - 0.08], [VEST.door / 2, VEST.doorH, zr + 0.08], { kind: 'door', mat: 'metal' });
    const d = { hinge, box: cbox, open: 0, target: 0, dir, z: zr };
    if (kind === 'in') this.doorIn = d; else this.doorOut = d;
    return d;
  }
  setDoor(d, open) { d.target = open ? 1 : 0; }
  // glass that breaks: shot, punched, or run through
  pane(mat, cx, cy, cz, w, h, d) {
    if (this.lift && this.prof) cy += this.hAt(cx, cz);
    const m = new THREE.Mesh(box(w, h, d), mat); m.position.set(cx, cy, cz); m.renderOrder = 2; this.root.add(m);
    const b = this._add([cx - w / 2, cy - h / 2, cz - d / 2], [cx + w / 2, cy + h / 2, cz + d / 2], { kind: 'glass', mat: 'glass', thin: true });
    const p = { mesh: m, box: b, c: new THREE.Vector3(cx, cy, cz), w, h, d, broken: false };
    b.data.pane = p; this.panes.push(p);
    return p;
  }
  drum(x, z) { this.drums.push({ pos: new THREE.Vector3(x, this.lift ? this.hAt(x, z) : 0, z), yaw: this.r() * 6.3, tilt: 0, hp: 2, state: 'ok', fuse: 0 }); }
  drumCluster(x, z, n) { for (let i = 0; i < n; i++) this.drum(x + (i % 3 - 1) * 0.64 + (this.r() - 0.5) * 0.08, z + Math.floor(i / 3) * 0.64); this.claim(x, z, 1.4); }
  // merge every bin into one mesh per material, build the nav grid, attach to the scene (hidden until entered)
  finish({ shadows = true } = {}) {
    for (const [mat, geos] of this.bins) {
      const m = new THREE.Mesh(merge(geos), mat); m.castShadow = shadows && !mat.transparent && !mat.userData.noShadow; m.receiveShadow = true; this.root.add(m);
      for (const g of geos) g.dispose();
    }
    this.bins.clear();
    // doors are passable for path-finding (they open when you get there)
    this.doorIn.box.data.noBlock = true; this.doorOut.box.data.noBlock = true;
    this.nav = new NavGrid(this.col, { x0: -this.W / 2 - 3, z0: -this.L - VEST.len, x1: this.W / 2 + 3, z1: VEST.len, y: 0, cell: 0.7, clearance: 0.4, walkable: (x, z) => this.walkable(x, z), heightFn: this.prof ? (x, z) => this.hAt(x, z) : null });
    this.doorIn.box.data.noBlock = false; this.doorOut.box.data.noBlock = false;
    return this;
  }
  update(dt, t) {
    for (const d of [this.doorIn, this.doorOut]) {
      d.open += (d.target - d.open) * Math.min(1, dt * (d.target > d.open ? 10 : 7));
      d.hinge.rotation.y = d.open * 1.9 * d.dir * -1;
      const pass = d.open > 0.5; d.box.data.noBlock = pass; d.box.data.noBullet = pass;
    }
    for (const f of this.anim) f(dt, t);
  }
  dispose() {
    this.root.removeFromParent();
    this.root.traverse(o => { if (o.isMesh && o.geometry && !o.userData.sharedGeo) o.geometry.dispose(); });
    for (const c of this.cars) c.v.root.removeFromParent();
  }
}

// ---------------------------------------------------------------- shared look pieces
export function facadeMat(seed, emissive = 0.06) {
  return cached('facade:' + seed + ':' + emissive, () => {
    const f = facadeTextures2(seed, 6, 6);
    return new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: emissive, roughness: 0.7, metalness: 0.05 });
  });
}
export function metalMat(key, color, rough = 0.5, metal = 0.6) { return stdMat('metal:' + key, { color, map: cached('metalT', () => metalTexture(3)), roughness: rough, metalness: metal }); }
export function concMat(key, tint, seed = 5, streaks = true, rough = 0.9) { return stdMat('conc:' + key, { map: cached('concT:' + key, () => concreteTexture(seed, tint, 256, streaks)), roughness: rough }); }
export function glowMat(key, color, intensity = 1.5) { const m = stdMat('glow:' + key, { color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: 0.6 }); m.userData.noShadow = true; return m; }
export function signMat(key, text, fg, bg, { glow = 0, w = 256, h = 96, font = 'bold 64px Anton, Impact, sans-serif' } = {}) {
  return cached('sign:' + key, () => {
    const c = makeCanvas(w, h), x = c.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    x.fillStyle = fg; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 4, w - 16);
    const t = canvasTex(c, { repeat: false });
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissiveMap: glow ? t : null, emissive: glow ? 0xffffff : 0x000000, emissiveIntensity: glow });
    m.userData.noShadow = !!glow;
    return m;
  });
}
// a quad facing +z (rotate with ry), for signs
export function quad(w, h) { const g = new THREE.PlaneGeometry(w, h); return g; }

// a street-level facade with real shopfronts: 1024 px = 20 m square, ground floor at the bottom of the texture.
// Upper floors: small windows, a few lit. Ground floor: shutters, lit shop windows (mullions, shelves, a door), dark doorways.
export function shopFacadeMat(seed, emissive = 0.9, { night = true } = {}) {
  return cached('shopfac:' + seed + ':' + emissive + night, () => {
    const S = 1024, M = S / 20, c = makeCanvas(S, S), x = c.getContext('2d'), e = makeCanvas(S, S), ex = e.getContext('2d');
    let s = 99991 + seed * 7919; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const walls = [[70, 66, 64], [92, 78, 68], [58, 64, 72], [104, 98, 90], [76, 58, 52]], b = walls[Math.floor(r() * walls.length)];
    x.fillStyle = `rgb(${b})`; x.fillRect(0, 0, S, S); ex.fillStyle = '#000'; ex.fillRect(0, 0, S, S);
    // tile joints + grime
    x.strokeStyle = 'rgba(0,0,0,0.16)'; x.lineWidth = 1; for (let i = 0; i < S; i += 16) { x.beginPath(); x.moveTo(0, i); x.lineTo(S, i); x.stroke(); } for (let i = 0; i < S; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, S); x.stroke(); }
    for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${r() < 0.6 ? '0,0,0' : '255,255,255'},${r() * 0.05})`; x.fillRect(r() * S, r() * S, 1 + r() * 5, 1 + r() * 9); }
    const lit = (X, Y, W, H, col) => { x.fillStyle = col; x.fillRect(X, Y, W, H); ex.fillStyle = col; ex.fillRect(X, Y, W, H); };
    const dark = (X, Y, W, H, a = 1) => { x.fillStyle = `rgba(12,12,14,${a})`; x.fillRect(X, Y, W, H); ex.fillStyle = `rgba(0,0,0,${a})`; ex.fillRect(X, Y, W, H); };
    const floorH = 3.3 * M, bays = 6, bw = S / bays, gy = S - floorH;
    // upper floors
    for (let y1 = gy; y1 > 0; y1 -= floorH) {
      x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(0, y1 - 5, S, 5);
      for (let i = 0; i < bays; i++) {
        const ww = bw * (0.42 + r() * 0.2), wh = floorH * 0.46, X = i * bw + (bw - ww) / 2, Y = y1 - floorH * 0.8;
        x.fillStyle = '#16171a'; x.fillRect(X - 3, Y - 3, ww + 6, wh + 6);
        if (r() < (night ? 0.3 : 0.08)) {
          const col = r() < 0.25 ? 'rgb(150,190,255)' : `rgb(${225 + r() * 30 | 0},${170 + r() * 50 | 0},${100 + r() * 50 | 0})`;
          lit(X, Y, ww, wh, col);
          const g = x.createLinearGradient(0, Y, 0, Y + wh); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
          for (const cx of [x, ex]) { cx.fillStyle = g; cx.fillRect(X, Y, ww, wh); }
          if (r() < 0.6) dark(X, Y, ww * (0.2 + r() * 0.3), wh, 0.55); // curtain
          if (r() < 0.4) dark(X + ww * 0.55, Y + wh * 0.45, ww * 0.2, wh * 0.55, 0.8); // someone / a lamp
        } else { const g = x.createLinearGradient(0, Y, 0, Y + wh); g.addColorStop(0, '#3a4654'); g.addColorStop(1, '#14181e'); x.fillStyle = g; x.fillRect(X, Y, ww, wh); }
        dark(X + ww / 2 - 1.5, Y, 3, wh); x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(X - 5, Y + wh + 3, ww + 10, 4);
        if (r() < 0.35) { x.fillStyle = '#9a9d9f'; x.fillRect(X + ww + 6, Y + wh - 16, 26, 20); x.fillStyle = '#2a2c2e'; x.fillRect(X + ww + 10, Y + wh - 12, 18, 12); } // AC unit
      }
    }
    // ground floor: fascia band, then one shop per bay
    x.fillStyle = '#101113'; x.fillRect(0, gy, S, floorH);
    for (let i = 0; i < bays; i++) {
      const X = i * bw + 5, W = bw - 10, top = gy + floorH * 0.22, H = S - top - 6, kind = r();
      const hue = ['#c8323c', '#2f6fb8', '#d9a520', '#2d8f5a', '#e8e4d8', '#b04a9a'][Math.floor(r() * 6)];
      x.fillStyle = hue; x.fillRect(X, gy + 6, W, floorH * 0.22 - 10); // signboard
      x.fillStyle = 'rgba(255,255,255,0.85)'; for (let k2 = 0, px = X + 12; k2 < 5 && px < X + W - 20; k2++) { const w2 = 8 + r() * 22; x.fillRect(px, gy + 14, w2, floorH * 0.22 - 26); px += w2 + 6; } // "lettering"
      if (kind < 0.36) { // roller shutter
        const g = x.createLinearGradient(0, top, 0, top + H); g.addColorStop(0, '#5d6266'); g.addColorStop(1, '#3d4144'); x.fillStyle = g; x.fillRect(X, top, W, H);
        x.fillStyle = 'rgba(0,0,0,0.28)'; for (let y2 = top; y2 < top + H; y2 += 6) x.fillRect(X, y2, W, 2);
        if (r() < 0.6) { x.strokeStyle = `rgba(${r() < 0.5 ? '230,60,90' : '70,200,230'},0.6)`; x.lineWidth = 4; x.beginPath(); let px = X + 10, py = top + H * 0.6; x.moveTo(px, py); for (let k2 = 0; k2 < 6; k2++) { px += W / 7; py += (r() - 0.5) * 50; x.lineTo(px, py); } x.stroke(); } // a tag
      } else if (kind < 0.86) { // lit shop window
        const warm = r() < 0.7, col = warm ? `rgb(${235 + r() * 20 | 0},${185 + r() * 40 | 0},${120 + r() * 40 | 0})` : 'rgb(190,225,255)';
        lit(X, top, W, H, col);
        const g = x.createLinearGradient(0, top, 0, top + H); g.addColorStop(0, 'rgba(255,255,255,0.25)'); g.addColorStop(0.35, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.6)');
        for (const cx of [x, ex]) { cx.fillStyle = g; cx.fillRect(X, top, W, H); }
        // shelves and stock silhouettes, a counter, a door
        for (let y2 = top + H * 0.3; y2 < top + H * 0.75; y2 += H * 0.16) { dark(X, y2, W * 0.62, 3, 0.8); for (let px = X + 4; px < X + W * 0.6; px += 7 + r() * 9) dark(px, y2 - 5 - r() * 12, 4 + r() * 5, 5 + r() * 12, 0.5 + r() * 0.4); }
        dark(X, top + H * 0.8, W * 0.62, H * 0.2, 0.7);
        dark(X + W * 0.64, top, 5, H); dark(X + W * 0.3, top, 3, H * 0.8, 0.9); dark(X, top + H * 0.14, W, 4);
        dark(X + W * 0.8, top + H * 0.5, 5, 14); // door handle
        if (r() < 0.5) dark(X + W * 0.68, top + H * 0.22, W * 0.26, H * 0.22, 0.65); // poster on the door
        dark(X - 5, top - 2, 5, H + 4); dark(X + W, top - 2, 5, H + 4);
      } else { // dark doorway with a lit bell panel
        dark(X + W * 0.25, top + 8, W * 0.5, H - 8); lit(X + W * 0.8, top + H * 0.45, 8, 14, 'rgb(255,220,150)');
      }
    }
    return new THREE.MeshStandardMaterial({ map: canvasTex(c), emissiveMap: canvasTex(e), emissive: 0xffffff, emissiveIntensity: emissive, roughness: 0.75, metalness: 0.05 });
  });
}
