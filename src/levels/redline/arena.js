import * as THREE from 'three';
import { CollisionWorld, NavGrid } from '../../collision.js';
import { makeRng } from '../../rng.js';
import { makeCanvas, canvasTex, facadeTextures2, skylineTexture, makeNoise, fbm, signTexture } from '../../textures.js';
import { box, at, merge, tint } from '../../geom.js';
import { buildCivilian, MAT } from '../../vehicles.js';

// =====================================================================================
//  THE DECK: the open top level of the Meridian Medical parking structure, golden hour.
//  The deck sits 28 m over the street. Parapets you can throw people over, parked cars
//  for cover (and fuel), two stair towers and a ramp the goons come up, the hospital
//  tower you just broke out of rising over the west end, the city all around.
//  Deck top is y = 0. Player starts at the south end looking north into the low sun.
// =====================================================================================
export const DECK = { x0: -32, x1: 32, z0: -22, z1: 22, street: -28, parapet: 1.08 };
export const RAMP = { x0: 32, x1: 46, z0: -6.5, z1: 0.5, drop: -4.2 }; // leaves through a gap in the east parapet
export const STAIRS = [
  { id: 'nw', x: -28.5, z: -18.5, door: [-26.15, -18.5], face: [1, 0] },
  { id: 'sw', x: -28.5, z: 18.5, door: [-26.15, 18.5], face: [1, 0] },
];
export const BRIDGE = { x0: -52, x1: -30.8, z: -18.5, hw: 1.7, h: 3.1 };
export const TOWER = { x0: -30.8, x1: -26.2, z0: -21.1, z1: -15.9 };
// finale: a cable off the south parapet down to the roof across the street
export const ROOF = { x: 6, z0: 48, z1: 78, hw: 16, y: -13 };
export const ZIP = { a: [6, 2.35, 21.7], b: [6, -10.6, 56] };
export const LOBBY = { x: -13, z: 0, w: 7.2, d: 5.2, h: 3.4 };

const PALETTE = [0x7a1912, 0x1c2633, 0xb9b6ae, 0x2c2e31, 0x5b6a72, 0xd8d3c6, 0x3a4a3a, 0x8c6a2e, 0x10131a, 0x9aa0a4, 0x4b2232];

function vcolGrime(g, fn) {
  // per-vertex grime / AO bake: fn(x, y, z, nx, ny, nz) -> brightness
  const p = g.attributes.position, n = g.attributes.normal, N = p.count;
  const c = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const k = fn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
    c[i * 3] = k; c[i * 3 + 1] = k; c[i * 3 + 2] = k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export class Arena {
  constructor(E) { this.E = E; this.scene = E.scene; this.rng = makeRng(77); this.cars = []; this.drums = []; this.lamps = []; this.doors = {}; }

  async build() {
    const S = this.scene;
    this.root = new THREE.Group(); this.root.name = 'arena'; S.add(this.root);
    this.col = new CollisionWorld({ cell: 6, minX: -70, minZ: -60, maxX: 70, maxZ: 60, floor: 0 });
    // off the deck = the street, 28 m down (ragdolls / guns / goons you throw keep falling)
    this.col.floorFn = (x, z) => this.onDeck(x, z) || this.inBridge(x, z) ? 0 : this.onRamp(x, z) ? this.rampY(x) : this.onRoof(x, z) ? ROOF.y : DECK.street;
    this._deck();
    this._parapets();
    this._stairs();
    this._lobby();
    this._ramp();
    this._cars();
    this._lamps();
    this._props();
    this._facade();
    this._street();
    this._hospital();
    this._skybridge();
    this._roof();
    this._skyline();
    this.buildNav();
    return this;
  }
  inBridge(x, z) { return x >= BRIDGE.x0 && x <= TOWER.x1 && Math.abs(z - BRIDGE.z) <= BRIDGE.hw; }
  onRoof(x, z) { return Math.abs(x - ROOF.x) <= ROOF.hw && z >= ROOF.z0 && z <= ROOF.z1; }
  onDeck(x, z) { return x >= DECK.x0 && x <= DECK.x1 && z >= DECK.z0 && z <= DECK.z1; }
  onRamp(x, z) { return x > RAMP.x0 - 0.01 && x <= RAMP.x1 && z >= RAMP.z0 && z <= RAMP.z1; }
  rampY(x) { return RAMP.drop * Math.min(1, Math.max(0, (x - RAMP.x0) / (RAMP.x1 - RAMP.x0))); }
  fastGround = (x, z) => (this.onDeck(x, z) || this.inBridge(x, z) ? 0 : this.onRamp(x, z) ? this.rampY(x) : this.onRoof(x, z) ? ROOF.y : DECK.street);

  // ---------------------------------------------------------------- deck slab: one big painted texture
  _deck() {
    const W = DECK.x1 - DECK.x0, D = DECK.z1 - DECK.z0, PPM = 20;
    const cw = W * PPM, ch = D * PPM;
    const c = makeCanvas(cw, ch), x = c.getContext('2d');
    const rc = makeCanvas(cw / 2, ch / 2), rx = rc.getContext('2d'); // roughness (G channel)
    const r = makeRng(91), n = makeNoise(5, 32), n2 = makeNoise(9, 64);
    // base concrete: broad mottling + fine aggregate
    const img = x.createImageData(cw, ch);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const u = i / cw, v = j / ch;
      let b = 0.6 + (fbm(n, u * 2, v * 1.4, 3, 4) - 0.5) * 0.22 + (fbm(n2, u * 6, v * 4, 4, 3) - 0.5) * 0.1 + (r() - 0.5) * 0.07;
      const k = (j * cw + i) * 4;
      img.data[k] = b * 222; img.data[k + 1] = b * 214; img.data[k + 2] = b * 200; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    rx.fillStyle = 'rgb(0,225,0)'; rx.fillRect(0, 0, cw / 2, ch / 2);
    const P = (wx) => (wx - DECK.x0) * PPM, Q = (wz) => (wz - DECK.z0) * PPM;
    // expansion joints every 8 m
    x.strokeStyle = 'rgba(40,34,30,0.55)'; x.lineWidth = 3;
    for (let wx = DECK.x0 + 8; wx < DECK.x1; wx += 8) { x.beginPath(); x.moveTo(P(wx), 0); x.lineTo(P(wx), ch); x.stroke(); }
    for (let wz = DECK.z0 + 11; wz < DECK.z1; wz += 11) { x.beginPath(); x.moveTo(0, Q(wz)); x.lineTo(cw, Q(wz)); x.stroke(); }
    // oil stains under the bays + tyre scuffs along the aisles
    for (const row of this._rows()) for (let k = 0; k < row.n; k++) {
      const cx = P(row.x0 + k * row.step), cz = Q(row.z);
      if (r() < 0.8) { const g = x.createRadialGradient(cx, cz, 2, cx, cz, 24 + r() * 26); g.addColorStop(0, `rgba(20,16,12,${0.35 + r() * 0.3})`); g.addColorStop(1, 'rgba(20,16,12,0)'); x.fillStyle = g; x.beginPath(); x.ellipse(cx + (r() - 0.5) * 12, cz + (r() - 0.5) * 30, 26 + r() * 24, 40 + r() * 30, 0, 0, 6.3); x.fill(); }
    }
    x.globalAlpha = 0.12; x.strokeStyle = '#141210'; x.lineWidth = 7;
    for (let k = 0; k < 26; k++) { const z0 = Q(r() < 0.5 ? -9 : 9) + (r() - 0.5) * 60; x.beginPath(); x.moveTo(0, z0); x.bezierCurveTo(cw * 0.3, z0 + (r() - 0.5) * 120, cw * 0.6, z0 + (r() - 0.5) * 120, cw, z0 + (r() - 0.5) * 60); x.stroke(); }
    x.globalAlpha = 1;
    // bay stripes (worn white paint), wheel stops drawn as geometry
    const paint = (fn) => { x.save(); fn(); x.restore(); };
    for (const row of this._rows()) {
      for (let k = 0; k <= row.n; k++) {
        const sx = P(row.x0 + (k - 0.5) * row.step);
        paint(() => {
          x.fillStyle = `rgba(235,230,215,${0.6 + r() * 0.25})`;
          const z0 = Q(row.z - row.dir * 2.6), z1 = Q(row.z + row.dir * 2.6);
          x.fillRect(sx - 2, Math.min(z0, z1), 4, Math.abs(z1 - z0));
          // wear
          x.fillStyle = 'rgba(120,112,100,0.6)'; for (let q = 0; q < 12; q++) x.fillRect(sx - 2, Math.min(z0, z1) + r() * Math.abs(z1 - z0), 4, 2 + r() * 6);
        });
      }
    }
    // aisle arrows + yellow fire lane + ramp hatching + helipad-style big number
    x.fillStyle = 'rgba(232,180,40,0.78)';
    x.fillRect(P(DECK.x0 + 0.6), Q(-0.12) - 2, P(DECK.x1 - 0.6) - P(DECK.x0 + 0.6), 3);
    x.fillRect(P(DECK.x0 + 0.6), Q(0.12) - 2, P(DECK.x1 - 0.6) - P(DECK.x0 + 0.6), 3);
    for (let k = 0; k < 9; k++) { const hx = P(RAMP.x0 - 3.5 + k * 0.4); x.save(); x.translate(hx, Q(RAMP.z0)); x.rotate(0.6); x.fillRect(0, 0, 4, (RAMP.z1 - RAMP.z0) * PPM * 1.1); x.restore(); }
    x.fillStyle = 'rgba(240,236,224,0.75)';
    for (const [ax, az, dir] of [[-4, -9, 1], [12, -9, 1], [-4, 9, -1], [12, 9, -1]]) {
      x.save(); x.translate(P(ax), Q(az)); x.scale(dir, 1); x.beginPath(); x.moveTo(-40, -8); x.lineTo(10, -8); x.lineTo(10, -22); x.lineTo(44, 0); x.lineTo(10, 22); x.lineTo(10, 8); x.lineTo(-40, 8); x.closePath(); x.fill(); x.restore();
    }
    x.save(); x.font = '700 150px Oswald, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(240,236,224,0.55)';
    x.translate(P(22), Q(0)); x.rotate(-Math.PI / 2); x.fillText('P7', 0, 52); x.restore();
    x.save(); x.font = '700 64px Oswald, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(232,180,40,0.75)';
    x.translate(P(-20.5), Q(0)); x.fillText('FIRE LANE', 0, 22); x.restore();
    // puddles: dark + glossy (roughness map), with a lighter rim of dried silt
    for (let k = 0; k < 14; k++) {
      const px = r() * cw, pz = r() * ch, rr = 30 + r() * 70;
      const g = x.createRadialGradient(px, pz, rr * 0.2, px, pz, rr);
      g.addColorStop(0, 'rgba(30,28,30,0.55)'); g.addColorStop(0.8, 'rgba(30,28,30,0.35)'); g.addColorStop(1, 'rgba(150,140,120,0)');
      x.fillStyle = g; x.beginPath(); x.ellipse(px, pz, rr, rr * (0.5 + r() * 0.5), r() * 3, 0, 6.3); x.fill();
      rx.fillStyle = 'rgb(0,40,0)'; rx.beginPath(); rx.ellipse(px / 2, pz / 2, rr * 0.4, rr * 0.4 * (0.5 + r() * 0.4), r() * 3, 0, 6.3); rx.fill();
    }
    // edge grime: water runs to the parapets
    for (const [gx, gy, gw, gh, dx, dy] of [[0, 0, cw, 60, 0, 1], [0, ch - 60, cw, 60, 0, -1], [0, 0, 60, ch, 1, 0], [cw - 60, 0, 60, ch, -1, 0]]) {
      const g = x.createLinearGradient(gx + (dx < 0 ? gw : 0), gy + (dy < 0 ? gh : 0), gx + (dx > 0 ? gw : dx < 0 ? 0 : 0), gy + (dy > 0 ? gh : dy < 0 ? 0 : 0));
      g.addColorStop(0, 'rgba(28,24,20,0.55)'); g.addColorStop(1, 'rgba(28,24,20,0)'); x.fillStyle = g; x.fillRect(gx, gy, gw, gh);
    }
    const map = canvasTex(c, { repeat: false }); map.anisotropy = 16;
    const rough = canvasTex(rc, { repeat: false, srgb: false });
    const mat = new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, metalness: 0, envMapIntensity: 0.55 });
    const g = new THREE.PlaneGeometry(W, D, 1, 1); g.rotateX(-Math.PI / 2); g.translate((DECK.x0 + DECK.x1) / 2, 0, (DECK.z0 + DECK.z1) / 2);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'deck'; this.root.add(m);
    // slab edge (thickness) visible over the parapet line from below / from the ramp
    const edge = new THREE.Mesh(box(W, 0.9, D, 1), new THREE.MeshStandardMaterial({ color: 0x8d877c, roughness: 0.9 }));
    edge.position.set(0, -0.46, 0); this.root.add(edge);
    // wheel stops: one instanced concrete kerb per bay
    const ws = []; for (const row of this._rows()) for (let k = 0; k < row.n; k++) ws.push([row.x0 + k * row.step, row.z + row.dir * 2.25]);
    const wg = box(1.7, 0.13, 0.2); wg.translate(0, 0.065, 0);
    const wm = new THREE.InstancedMesh(wg, new THREE.MeshStandardMaterial({ color: 0xbab3a4, roughness: 0.92 }), ws.length);
    const M = new THREE.Matrix4(); ws.forEach(([wx, wz], i) => wm.setMatrixAt(i, M.makeTranslation(wx, 0, wz)));
    wm.receiveShadow = true; wm.castShadow = true; this.root.add(wm);
  }
  // parking rows: [x0, step, n, z, dir (+1: noses point -z)]
  _rows() {
    return this.__rows ||= [
      { x0: -19.4, step: 2.75, n: 18, z: -18.6, dir: 1 },
      { x0: -6.8, step: 2.75, n: 13, z: -5.0, dir: -1 },
      { x0: -6.8, step: 2.75, n: 13, z: 5.0, dir: 1 },
      { x0: -19.4, step: 2.75, n: 18, z: 18.6, dir: -1 },
    ];
  }

  // ---------------------------------------------------------------- parapets (chest-high: throw people over them)
  _parapets() {
    const H = DECK.parapet, T = 0.28, geos = [], cap = [];
    const seg = (x0, z0, x1, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      const g = box(alongX ? L : T, H, alongX ? T : L, 1); g.translate((x0 + x1) / 2, H / 2, (z0 + z1) / 2);
      vcolGrime(g, (px, py) => 0.62 + 0.38 * Math.min(1, py / 0.6) - (py < 0.08 ? 0.12 : 0));
      geos.push(g);
      const c = box(alongX ? L + 0.1 : T + 0.12, 0.08, alongX ? T + 0.12 : L + 0.1, 1); c.translate((x0 + x1) / 2, H + 0.04, (z0 + z1) / 2); tint(c, 0.9, 0.88, 0.84); cap.push(c);
      this.col.add([Math.min(x0, x1) - (alongX ? 0 : T / 2), 0, Math.min(z0, z1) - (alongX ? T / 2 : 0)], [Math.max(x0, x1) + (alongX ? 0 : T / 2), H + 0.08, Math.max(z0, z1) + (alongX ? T / 2 : 0)], { kind: 'parapet', mat: 'concrete', edge: true });
    };
    const { x0, x1, z0, z1 } = DECK;
    seg(x0, z0, x1, z0); seg(x0, z1, x1, z1); seg(x0, z0, x0, BRIDGE.z - BRIDGE.hw - 0.1); seg(x0, BRIDGE.z + BRIDGE.hw + 0.1, x0, z1);
    seg(x1, z0, x1, RAMP.z0); seg(x1, RAMP.z1, x1, z1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.88, vertexColors: true });
    const m = new THREE.Mesh(merge([...geos, ...cap.map(g => (g.attributes.color ? g : tint(g, 1, 1, 1)))]), mat);
    m.castShadow = true; m.receiveShadow = true; this.root.add(m);
    // guard rail on top of the parapets (dark galvanised), posts every 2 m
    const rail = [];
    const rl = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az), alongX = Math.abs(bx - ax) > 0.1; const g = new THREE.CylinderGeometry(0.035, 0.035, L, 6); g.rotateZ(Math.PI / 2); if (!alongX) g.rotateY(Math.PI / 2); g.translate((ax + bx) / 2, H + 0.42, (az + bz) / 2); rail.push(g);
      const n = Math.floor(L / 2); for (let i = 0; i <= n; i++) { const t = i / Math.max(1, n); const p = new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6); p.translate(ax + (bx - ax) * t, H + 0.21, az + (bz - az) * t); rail.push(p); } };
    rl(x0, z0, x1, z0); rl(x0, z1, x1, z1); rl(x0, z0, x0, BRIDGE.z - BRIDGE.hw - 0.1); rl(x0, BRIDGE.z + BRIDGE.hw + 0.1, x0, z1); rl(x1, z0, x1, RAMP.z0); rl(x1, RAMP.z1, x1, z1);
    const rm = new THREE.Mesh(merge(rail), new THREE.MeshStandardMaterial({ color: 0x3a3c3e, metalness: 0.7, roughness: 0.45 }));
    rm.castShadow = true; this.root.add(rm);
  }

  // ---------------------------------------------------------------- stair towers (enemy doors)
  _stairs() {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xbfb6a6, roughness: 0.9, vertexColors: true });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.9 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x6e1a12, roughness: 0.55, metalness: 0.35 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffc070, emissiveIntensity: 2.2 });
    const signT = signTexture(['STAIR B', 'EXIT'], { arrow: false });
    for (const s of STAIRS) {
      const W = 4.6, D = 5.2, H = 3.6;
      if (s.id === 'nw') { this._towerNW(s, wallMat, doorMat, lampMat, signT); continue; }
      const g = box(W, H, D, 1); g.translate(s.x, H / 2, s.z);
      vcolGrime(g, (px, py) => 0.55 + 0.45 * Math.min(1, py / 1.6) - 0.1 * (py > H - 0.2 ? 1 : 0));
      const roof = box(W + 0.3, 0.25, D + 0.3, 1); roof.translate(s.x, H + 0.12, s.z); tint(roof, 0.75, 0.72, 0.68);
      const m = new THREE.Mesh(merge([g, roof]), wallMat); m.castShadow = true; m.receiveShadow = true; this.root.add(m);
      // doorway: a dark recess + a steel door that swings open when they come through
      const dx = s.door[0], dz = s.door[1];
      const rec = new THREE.Mesh(box(0.06, 2.2, 1.1), darkMat); rec.position.set(dx + 0.02, 1.1, dz); this.root.add(rec);
      const hinge = new THREE.Group(); hinge.position.set(dx + 0.06, 0, dz - 0.55); this.root.add(hinge);
      const door = new THREE.Mesh(box(0.06, 2.15, 1.08), doorMat); door.position.set(0.02, 1.08, 0.54); door.castShadow = true; hinge.add(door);
      const bar = new THREE.Mesh(box(0.05, 0.05, 0.8), new THREE.MeshStandardMaterial({ color: 0xb0b0b0, metalness: 0.9, roughness: 0.3 })); bar.position.set(0.07, 1.0, 0.54); hinge.add(bar);
      this.doors[s.id] = { hinge, open: 0, target: 0, t: 0 };
      const lamp = new THREE.Mesh(box(0.12, 0.12, 0.5), lampMat); lamp.position.set(dx + 0.12, 2.55, dz); this.root.add(lamp);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), new THREE.MeshStandardMaterial({ map: signT, roughness: 0.5, emissive: 0xffffff, emissiveMap: signT, emissiveIntensity: 0.15 }));
      sign.position.set(dx + 0.04, 2.95, dz); sign.rotation.y = Math.PI / 2; this.root.add(sign);
      this.col.add([s.x - W / 2, 0, s.z - D / 2], [s.x + W / 2, H, s.z + D / 2], { kind: 'wall', mat: 'concrete' });
      // roof clutter: vent + antenna
      const v = new THREE.Mesh(box(1.1, 0.6, 0.8), new THREE.MeshStandardMaterial({ color: 0x8f9396, metalness: 0.6, roughness: 0.5 })); v.position.set(s.x - 0.8, H + 0.55, s.z + 1); v.castShadow = true; this.root.add(v);
    }
  }

  // ---------------------------------------------------------------- elevator lobby (glass + concrete, central cover)
  _lobby() {
    const L = LOBBY, x0 = L.x - L.w / 2, x1 = L.x + L.w / 2, z0 = L.z - L.d / 2, z1 = L.z + L.d / 2;
    const conc = new THREE.MeshStandardMaterial({ color: 0xc4bcae, roughness: 0.88, vertexColors: true });
    const geos = [];
    // concrete core (west half) + roof slab
    const core = box(L.w * 0.45, L.h, L.d, 1); core.translate(x0 + L.w * 0.225, L.h / 2, L.z); geos.push(core);
    const roof = box(L.w + 0.6, 0.3, L.d + 0.6, 1); roof.translate(L.x, L.h + 0.15, L.z); geos.push(roof);
    // glass vestibule frame posts (east half)
    for (const [px, pz] of [[x1, z0], [x1, z1], [x1, L.z], [L.x + 0.6, z0], [L.x + 0.6, z1]]) { const p = box(0.16, L.h, 0.16); p.translate(px, L.h / 2, pz); geos.push(p); }
    for (const g of geos) vcolGrime(g, (px, py) => 0.58 + 0.42 * Math.min(1, py / 1.5));
    const m = new THREE.Mesh(merge(geos), conc); m.castShadow = true; m.receiveShadow = true; this.root.add(m);
    // glass panes (tinted, reflective) + lit interior back wall + elevator doors
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x1d2a30, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.45, envMapIntensity: 1.6, depthWrite: false });
    const panes = [];
    const gx = (L.x + 0.6 + x1) / 2, gw = x1 - (L.x + 0.6);
    panes.push(at(new THREE.PlaneGeometry(gw, L.h - 0.1), gx, L.h / 2, z0 - 0.01, 0, Math.PI, 0), at(new THREE.PlaneGeometry(gw, L.h - 0.1), gx, L.h / 2, z1 + 0.01));
    panes.push(at(new THREE.PlaneGeometry(L.d, L.h - 0.1), x1 + 0.01, L.h / 2, L.z, 0, Math.PI / 2, 0));
    const pm = new THREE.Mesh(merge(panes), glass); pm.renderOrder = 3; this.root.add(pm);
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(L.d - 0.3, L.h - 0.2), new THREE.MeshStandardMaterial({ color: 0x9a8e7a, emissive: 0x5a4a30, emissiveIntensity: 0.6, roughness: 0.7 }));
    inner.position.set(x0 + L.w * 0.45 + 0.01, L.h / 2, L.z); inner.rotation.y = Math.PI / 2; this.root.add(inner);
    const elev = new THREE.Mesh(box(0.05, 2.3, 1.5), new THREE.MeshStandardMaterial({ color: 0xa8a9ab, metalness: 0.95, roughness: 0.22 })); elev.position.set(x0 + L.w * 0.45 + 0.03, 1.15, L.z); this.root.add(elev);
    // ceiling light inside (emissive panel)
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshBasicMaterial({ color: 0xfff1d6 })); cl.rotation.x = Math.PI / 2; cl.position.set(L.x + 1.6, L.h - 0.02, L.z); this.root.add(cl);
    // colliders: the whole block stops bullets except the glass (glass breaks visually in a later pass; for now it's solid)
    this.col.add([x0, 0, z0], [x1, L.h, z1], { kind: 'wall', mat: 'concrete' });
    // MERIDIAN sign on the roof edge
    const st = signTexture(['MERIDIAN', 'MEDICAL CENTER  ·  LEVEL P7'], { arrow: false });
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshStandardMaterial({ map: st, roughness: 0.5, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.25 }));
    sg.position.set(x1 + 0.32, L.h - 0.45, L.z); sg.rotation.y = Math.PI / 2; this.root.add(sg);
  }

  // ---------------------------------------------------------------- the ramp (enemy entry, east)
  _ramp() {
    const L = RAMP.x1 - RAMP.x0, W = RAMP.z1 - RAMP.z0;
    const slope = Math.atan2(-RAMP.drop, L);
    const g = box(Math.hypot(L, RAMP.drop) + 0.1, 0.4, W, 1); g.translate(0, -0.2, 0);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x9a9284, roughness: 0.95 }));
    m.position.set((RAMP.x0 + RAMP.x1) / 2, RAMP.drop / 2, (RAMP.z0 + RAMP.z1) / 2); m.rotation.z = -slope; m.receiveShadow = true; this.root.add(m);
    // ramp walls
    const wm = new THREE.MeshStandardMaterial({ color: 0xb8b0a2, roughness: 0.9 });
    for (const z of [RAMP.z0 - 0.14, RAMP.z1 + 0.14]) {
      const w = new THREE.Mesh(box(L + 0.3, 1.1, 0.28, 1), wm); w.position.set((RAMP.x0 + RAMP.x1) / 2, RAMP.drop / 2 + 0.55, z); w.rotation.z = -slope; w.castShadow = true; this.root.add(w);
      this.col.add([RAMP.x0, RAMP.drop, z - 0.14], [RAMP.x1, 1.1, z + 0.14], { kind: 'parapet', mat: 'concrete', edge: true });
    }
    this.col.walk.push({ type: 'ramp', x0: RAMP.x0, x1: RAMP.x1, y0: 0, y1: RAMP.drop, z0: RAMP.z0, z1: RAMP.z1 });
    // a lower deck the ramp leads to (out of sight, where they come from): dark mouth
    const mouth = new THREE.Mesh(box(4, 4, W + 2), new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 1 }));
    mouth.position.set(RAMP.x1 + 2.2, RAMP.drop + 1.5, (RAMP.z0 + RAMP.z1) / 2); this.root.add(mouth);
    const lintel = new THREE.Mesh(box(1, 1.4, W + 2.5), new THREE.MeshStandardMaterial({ color: 0xb0a898, roughness: 0.9 }));
    lintel.position.set(RAMP.x1 + 0.2, RAMP.drop + 3.3, (RAMP.z0 + RAMP.z1) / 2); lintel.castShadow = true; this.root.add(lintel);
    this.col.walk.push({ type: 'box', x0: RAMP.x1, x1: RAMP.x1 + 6, z0: RAMP.z0, z1: RAMP.z1, y: RAMP.drop });
  }

  // ---------------------------------------------------------------- parked cars: cover, and fuel
  _cars() {
    const r = this.rng;
    const paints = PALETTE.map(c => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.35, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2, envMapIntensity: 1.2 }));
    for (const row of this._rows()) {
      for (let k = 0; k < row.n; k++) {
        const x = row.x0 + k * row.step;
        // gaps: keep the aisle ends and a few bays open so the deck reads as a maze, not a wall
        if (r() < 0.38) continue;
        if (Math.abs(x - LOBBY.x) < LOBBY.w / 2 + 1.2 && Math.abs(row.z) < 6) continue;
        if (Math.abs(x - ZIP.a[0]) < 3.2 && row.z > 15) continue; // the cable davit
        const v = buildCivilian(paints[Math.floor(r() * paints.length)], Math.floor(r() * 3));
        const yaw = row.dir > 0 ? 0 : Math.PI;
        v.root.position.set(x + (r() - 0.5) * 0.25, 0, row.z - row.dir * 0.2 + (r() - 0.5) * 0.3);
        v.root.rotation.y = yaw + (r() - 0.5) * 0.08;
        v.root.traverse(o => { if (o.isMesh) { o.castShadow = o !== v.blob; } });
        this.root.add(v.root);
        const hx = v.half.x, hz = v.half.z;
        const box3 = this.col.add([v.root.position.x - hx, 0, v.root.position.z - hz], [v.root.position.x + hx, 1.38, v.root.position.z + hz], { kind: 'car', mat: 'metal' });
        const car = { v, box: box3, hp: 9, state: 'ok', fuse: 0, smokeT: 0, pos: v.root.position.clone(), yaw };
        box3.data.ref = car;
        this.cars.push(car);
      }
    }
  }

  // ---------------------------------------------------------------- light poles (sodium heads; they come on at dusk)
  _lamps() {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a5d60, metalness: 0.6, roughness: 0.5 });
    this.lampHeadMat = new THREE.MeshStandardMaterial({ color: 0x1a1612, emissive: 0xffa040, emissiveIntensity: 0.0, roughness: 0.4 });
    const geos = [], heads = [];
    for (const [x, z] of [[-24, 0], [-2, 0], [6, 0], [20, 0], [-10, -12], [12, -12], [-10, 12], [12, 12]]) {
      const p = new THREE.CylinderGeometry(0.09, 0.14, 7.5, 8); p.translate(x, 3.75, z); geos.push(p);
      const b = new THREE.CylinderGeometry(0.32, 0.36, 0.5, 8); b.translate(x, 0.25, z); geos.push(b);
      const arm = box(1.6, 0.1, 0.12); arm.translate(x, 7.4, z); geos.push(arm);
      for (const s of [-1, 1]) { const h = box(0.55, 0.16, 0.34); h.translate(x + s * 0.8, 7.32, z); heads.push(h); this.lamps.push(new THREE.Vector3(x + s * 0.8, 7.2, z)); }
      this.col.add([x - 0.2, 0, z - 0.2], [x + 0.2, 7.5, z + 0.2], { kind: 'pole', mat: 'metal', small: true });
    }
    const m = new THREE.Mesh(merge(geos), poleMat); m.castShadow = true; this.root.add(m);
    const hm = new THREE.Mesh(merge(heads), this.lampHeadMat); this.root.add(hm);
  }

  // ---------------------------------------------------------------- props: jersey barriers, fuel drums, pay station
  _props() {
    const conc = new THREE.MeshStandardMaterial({ color: 0xcfc6b6, roughness: 0.9, vertexColors: true });
    const geos = [];
    const jersey = (x, z, rot) => {
      const s = new THREE.Shape(); s.moveTo(-0.3, 0); s.lineTo(0.3, 0); s.lineTo(0.22, 0.25); s.lineTo(0.1, 0.82); s.lineTo(-0.1, 0.82); s.lineTo(-0.22, 0.25); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: false }); g.translate(0, 0, -1.5); if (rot) g.rotateY(Math.PI / 2); g.translate(x, 0, z);
      vcolGrime(g, (px, py) => 0.6 + 0.4 * Math.min(1, py / 0.6)); geos.push(g);
      const hx = rot ? 1.5 : 0.3, hz = rot ? 0.3 : 1.5;
      this.col.add([x - hx, 0, z - hz], [x + hx, 0.82, z + hz], { kind: 'barrier', mat: 'concrete' });
    };
    jersey(27.5, -4.2, false); jersey(27.5, 1.6, false); jersey(24, 9, true); jersey(-1, -13.5, true); jersey(2, 13.5, true); jersey(-22, -8, false);
    // planters at the stair towers + benches by the lobby
    for (const [x, z] of [[-24.6, -14], [-24.6, 14]]) { const p = box(1.4, 0.7, 1.4, 1); p.translate(x, 0.35, z); vcolGrime(p, (px, py) => 0.55 + 0.45 * py / 0.7); geos.push(p); this.col.add([x - 0.7, 0, z - 0.7], [x + 0.7, 0.7, z + 0.7], { kind: 'planter', mat: 'concrete' }); }
    const m = new THREE.Mesh(merge(geos), conc); m.castShadow = true; m.receiveShadow = true; this.root.add(m);
    // fuel drums: a maintenance pallet by the lobby and a cluster at the ramp head (they chain)
    for (const [cx, cz, n] of [[-8.4, -1.6, 5], [24.5, -2.2, 4], [-22.5, 10.5, 3], [10, -13.6, 3]]) {
      for (let i = 0; i < n; i++) this.drums.push({ pos: new THREE.Vector3(cx + (i % 3 - 1) * 0.64 + (this.rng() - 0.5) * 0.08, 0, cz + Math.floor(i / 3) * 0.64), yaw: this.rng() * 6.3, tilt: 0, hp: 2, state: 'ok', fuse: 0 });
    }
    // pay station
    const ps = new THREE.Mesh(box(0.7, 1.7, 0.5), new THREE.MeshStandardMaterial({ color: 0x2a3a52, metalness: 0.4, roughness: 0.5 }));
    ps.position.set(-8.6, 0.85, 2.9); ps.castShadow = true; this.root.add(ps); this.col.add([-8.95, 0, 2.65], [-8.25, 1.7, 3.15], { kind: 'prop', mat: 'metal' });
  }

  // ---------------------------------------------------------------- outer facade of the garage: open floors down to the street
  _facade() {
    const { x0, x1, z0, z1, street } = DECK;
    const geos = [], dark = [];
    const levels = 7, fh = -street / levels;
    const ring = (y, h, inset, list) => {
      list.push(at(box(x1 - x0 + 0.6 - inset * 2, h, 0.35), 0, y, z0 - 0.15 + inset), at(box(x1 - x0 + 0.6 - inset * 2, h, 0.35), 0, y, z1 + 0.15 - inset));
      list.push(at(box(0.35, h, z1 - z0 - inset * 2), x0 - 0.15 + inset, y, 0), at(box(0.35, h, z1 - z0 - inset * 2), x1 + 0.15 - inset, y, 0));
    };
    for (let i = 0; i < levels; i++) {
      const top = -i * fh;
      ring(top - 0.6, 1.1, 0, geos);              // spandrel band
      ring(top - fh * 0.6, fh - 1.1, 1.2, dark);  // dark open floor behind
    }
    for (let x = x0; x <= x1; x += 8) for (const z of [z0 - 0.1, z1 + 0.1]) geos.push(at(box(0.5, -street, 0.5), x, street / 2, z));
    for (let z = z0; z <= z1; z += 8) for (const x of [x0 - 0.1, x1 + 0.1]) geos.push(at(box(0.5, -street, 0.5), x, street / 2, z));
    for (const g of geos) vcolGrime(g, (px, py) => 0.7 + 0.3 * Math.min(1, (py - street) / 20));
    const m = new THREE.Mesh(merge(geos), new THREE.MeshStandardMaterial({ color: 0xbcb3a3, roughness: 0.92, vertexColors: true })); m.receiveShadow = true; this.root.add(m);
    const d = new THREE.Mesh(merge(dark), new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 1 })); this.root.add(d);
  }

  _street() {
    const { street } = DECK;
    const c = makeCanvas(512, 512), x = c.getContext('2d'); const r = makeRng(3);
    x.fillStyle = '#3a3734'; x.fillRect(0, 0, 512, 512);
    for (let k = 0; k < 5000; k++) { x.fillStyle = `rgba(${r() < 0.5 ? 0 : 255},${r() < 0.5 ? 0 : 255},${r() < 0.5 ? 0 : 255},${r() * 0.05})`; x.fillRect(r() * 512, r() * 512, 2, 2); }
    x.fillStyle = 'rgba(230,200,90,0.8)'; x.fillRect(250, 0, 4, 512); x.fillRect(258, 0, 4, 512);
    x.fillStyle = 'rgba(235,235,225,0.6)'; for (let k = 0; k < 8; k++) { x.fillRect(120, k * 64, 4, 34); x.fillRect(388, k * 64, 4, 34); }
    const t = canvasTex(c); t.repeat.set(1, 10);
    const roadMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
    const walk = new THREE.MeshStandardMaterial({ color: 0x9c968c, roughness: 0.95 });
    const R = new THREE.Group(); R.name = 'street'; this.root.add(R);
    for (const [px, pz, rot] of [[0, -34, true], [0, 34, true], [-44, 0, false], [44, 0, false]]) {
      const g = new THREE.PlaneGeometry(16, 300); g.rotateX(-Math.PI / 2); if (rot) g.rotateY(Math.PI / 2);
      const m = new THREE.Mesh(g, roadMat); m.position.set(px, street, pz); m.receiveShadow = true; R.add(m);
    }
    const sw = new THREE.PlaneGeometry(400, 400); sw.rotateX(-Math.PI / 2);
    const s = new THREE.Mesh(sw, walk); s.position.y = street - 0.02; R.add(s);
    // traffic far below (static, low detail is fine 28 m down)
    const paints = PALETTE.map(c => new THREE.MeshStandardMaterial({ color: c, metalness: 0.3, roughness: 0.4 }));
    const cg = box(1.8, 1.3, 4.4); cg.translate(0, 0.65, 0);
    const im = new THREE.InstancedMesh(cg, paints[0], 30); const M = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    for (let i = 0; i < 30; i++) {
      const lane = i % 4, along = (r() - 0.5) * 240;
      const [px, pz, rot] = lane === 0 ? [-3, -34 + along * 0, 1] : lane === 1 ? [along, -31, 1] : lane === 2 ? [-41, along, 0] : [along, 37, 1];
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot ? Math.PI / 2 : 0);
      M.compose(new THREE.Vector3(lane === 0 ? along : px, street, lane === 0 ? -37 : pz), q, new THREE.Vector3(1, 1, 1));
      im.setMatrixAt(i, M); im.setColorAt(i, col.setHex(PALETTE[i % PALETTE.length]));
    }
    R.add(im);
  }

  // ---------------------------------------------------------------- the hospital tower over the west end + skybridge
  _hospital() {
    const { street } = DECK;
    const fac = facadeTextures2(1101, 18, 12);
    fac.map.wrapS = fac.map.wrapT = THREE.RepeatWrapping;
    const H = 96, W = 40, D = 34, cx = -72, cz = -4;
    const g = box(W, H, D); g.translate(cx, street + H / 2, cz);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 3);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: fac.map, emissiveMap: fac.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.55, metalness: 0.1 }));
    m.castShadow = false; m.receiveShadow = true; this.root.add(m);
    // rooftop helipad + red cross sign facing the deck
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 0.6, 32), new THREE.MeshStandardMaterial({ color: 0x5a5d60, roughness: 0.8 }));
    pad.position.set(cx, street + H + 0.3, cz); this.root.add(pad);
    const sc = makeCanvas(512, 256), sx = sc.getContext('2d');
    sx.fillStyle = '#f2f0ea'; sx.fillRect(0, 0, 512, 256);
    sx.fillStyle = '#c4161c'; sx.fillRect(28, 88, 80, 26); sx.fillRect(55, 60, 26, 82);
    sx.font = '700 64px Oswald, sans-serif'; sx.fillStyle = '#1a2a44'; sx.fillText('MERIDIAN', 130, 112); sx.font = '500 34px Oswald, sans-serif'; sx.fillText('MEDICAL CENTER', 134, 162);
    sx.fillStyle = '#c4161c'; sx.fillRect(134, 186, 340, 8);
    const st = canvasTex(sc, { repeat: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(22, 11), new THREE.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.35, roughness: 0.4 }));
    sign.position.set(cx + W / 2 + 0.05, street + H - 9, cz); sign.rotation.y = Math.PI / 2; this.root.add(sign);
  }

  // ---------------------------------------------------------------- the city: mid blocks (instanced, 4 facade sets) + far skyline cards
  _skyline() {
    const { street } = DECK;
    const r = makeRng(404);
    const sets = [0, 1, 2, 3].map(i => {
      const f = facadeTextures2(220 + i * 37, 16, 10);
      return { mat: new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.6, metalness: 0.05 }), list: [] };
    });
    // a ring of blocks: dense near the deck, taller further out; leave the sightline into the sunset (north-west) open-ish
    for (let i = 0; i < 160; i++) {
      const a = r() * Math.PI * 2, d = 70 + Math.pow(r(), 0.7) * 330;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (x < -30 && x > -100 && Math.abs(z + 4) < 34) continue; // hospital lot
      if (Math.abs(x - ROOF.x) < 40 && z > 30 && z < 120) continue; // the zipline roof across the street
      const w = 16 + r() * 26, dd = 16 + r() * 26;
      const tall = r() < 0.18;
      const h = (tall ? 60 + r() * 110 : 14 + r() * 40) * (d > 200 ? 1.3 : 1);
      sets[i % 4].list.push([x, z, w, dd, h, r() * 0.3]);
    }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    for (const s of sets) {
      const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
      const im = new THREE.InstancedMesh(g, s.mat, s.list.length);
      s.list.forEach(([x, z, w, d, h, rot], i) => { q.setFromAxisAngle(Y, rot); M.compose(new THREE.Vector3(x, street, z), q, new THREE.Vector3(w, h, d)); im.setMatrixAt(i, M); });
      // per-instance facade repeat: scale the UVs in the shader by the instance scale (keeps floors ~3.6 m)
      s.mat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        {
          vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          float horiz = abs(normal.x) > 0.5 ? sc.z : sc.x;
          vec2 rep = vec2(horiz / 28.0, sc.y / 58.0);
          if (abs(normal.y) > 0.5) rep = vec2(0.0);
          vMapUv = uv * rep; vEmissiveMapUv = vMapUv;
        }`);
      };
      s.mat.map.wrapS = s.mat.map.wrapT = THREE.RepeatWrapping; s.mat.emissiveMap.wrapS = s.mat.emissiveMap.wrapT = THREE.RepeatWrapping;
      im.receiveShadow = false; im.castShadow = false;
      this.root.add(im);
    }
    // far skyline cards (two rings)
    for (const [R, H, seed, rep, y0] of [[900, 260, 3, 5, -40], [1400, 420, 17, 7, -60]]) {
      const t = skylineTexture(seed); t.repeat.set(rep, 1);
      const g = new THREE.CylinderGeometry(R, R, H, 64, 1, true);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.BackSide, fog: true, depthWrite: false }));
      m.position.y = street + H / 2 + y0; m.renderOrder = -1; this.root.add(m);
    }
  }

  // ---------------------------------------------------------------- NW stair tower: a real passage (skybridge in the west, steel door out east)
  _towerNW(s, wallMat, doorMat, lampMat, signT) {
    const T = TOWER, H = 3.6, th = 0.25, B = BRIDGE;
    const geos = [];
    const wall = (x0, x1, y0, y1, z0, z1) => {
      const g = box(x1 - x0, y1 - y0, z1 - z0, 1); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); geos.push(g);
      if (y0 < 1.9) this.col.add([x0, y0, z0], [x1, y1, z1], { kind: 'wall', mat: 'concrete' });
    };
    wall(T.x0, T.x1, 0, H, T.z0, T.z0 + th); wall(T.x0, T.x1, 0, H, T.z1 - th, T.z1);
    // west: the bridge opening
    wall(T.x0, T.x0 + th, 0, H, T.z0 + th, B.z - B.hw); wall(T.x0, T.x0 + th, 0, H, B.z + B.hw, T.z1 - th); wall(T.x0, T.x0 + th, B.h, H, B.z - B.hw, B.z + B.hw);
    // east: the door
    const dz = s.door[1];
    wall(T.x1 - th, T.x1, 0, H, T.z0 + th, dz - 0.56); wall(T.x1 - th, T.x1, 0, H, dz + 0.56, T.z1 - th); wall(T.x1 - th, T.x1, 2.2, H, dz - 0.56, dz + 0.56);
    const roof = box(T.x1 - T.x0 + 0.3, 0.25, T.z1 - T.z0 + 0.3, 1); roof.translate((T.x0 + T.x1) / 2, H + 0.12, (T.z0 + T.z1) / 2); geos.push(roof);
    for (const g of geos) vcolGrime(g, (px, py) => 0.55 + 0.45 * Math.min(1, py / 1.6) - 0.1 * (py > H - 0.2 ? 1 : 0));
    const m = new THREE.Mesh(merge(geos), wallMat); m.castShadow = true; m.receiveShadow = true; this.root.add(m);
    // inside: a stair well going down (dark hole + rail), a caged bulkhead light, a painted level number
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), new THREE.MeshBasicMaterial({ color: 0x050505 }));
    hole.rotation.x = -Math.PI / 2; hole.position.set((T.x0 + T.x1) / 2 - 0.2, 0.012, T.z0 + 0.8); this.root.add(hole);
    const railM = new THREE.MeshStandardMaterial({ color: 0xc8a020, metalness: 0.5, roughness: 0.5 });
    const rail = new THREE.Mesh(box(3.2, 0.05, 0.05), railM); rail.position.set((T.x0 + T.x1) / 2 - 0.2, 1.0, T.z0 + 1.32); this.root.add(rail);
    for (const k of [-1.5, 0, 1.5]) { const p = new THREE.Mesh(box(0.04, 1.0, 0.04), railM); p.position.set((T.x0 + T.x1) / 2 - 0.2 + k, 0.5, T.z0 + 1.32); this.root.add(p); }
    this.col.add([T.x0 + th, 0, T.z0 + th], [T.x1 - th, 1.0, T.z0 + 1.34], { kind: 'rail', mat: 'metal' });
    const bulb = new THREE.Mesh(box(0.3, 0.12, 0.18), lampMat); bulb.position.set((T.x0 + T.x1) / 2, H - 0.1, T.z1 - 0.4); this.root.add(bulb);
    const c = makeCanvas(256, 256), x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0)'; x.clearRect(0, 0, 256, 256);
    x.font = '400 200px Anton, Impact, sans-serif'; x.fillStyle = '#c8a020'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('P7', 128, 140);
    const lt = canvasTex(c, { repeat: false });
    const lv = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshStandardMaterial({ map: lt, transparent: true, roughness: 0.9 }));
    lv.position.set((T.x0 + T.x1) / 2 + 0.3, 1.7, T.z1 - th - 0.01); lv.rotation.y = Math.PI; this.root.add(lv);
    // the door
    const dx = s.door[0];
    const hinge = new THREE.Group(); hinge.position.set(dx + 0.06, 0, dz - 0.55); this.root.add(hinge);
    const door = new THREE.Mesh(box(0.06, 2.15, 1.08), doorMat); door.position.set(0.02, 1.08, 0.54); door.castShadow = true; hinge.add(door);
    const bar = new THREE.Mesh(box(0.05, 0.05, 0.8), new THREE.MeshStandardMaterial({ color: 0xb0b0b0, metalness: 0.9, roughness: 0.3 })); bar.position.set(-0.05, 1.0, 0.54); hinge.add(bar);
    this.doors[s.id] = { hinge, open: 0, target: 0, t: 0, auto: [dx, dz] };
    const lamp = new THREE.Mesh(box(0.12, 0.12, 0.5), lampMat); lamp.position.set(dx + 0.12, 2.55, dz); this.root.add(lamp);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), new THREE.MeshStandardMaterial({ map: signT, roughness: 0.5, emissive: 0xffffff, emissiveMap: signT, emissiveIntensity: 0.15 }));
    sign.position.set(dx + 0.04, 2.95, dz); sign.rotation.y = Math.PI / 2; this.root.add(sign);
  }

  // ---------------------------------------------------------------- the skybridge: hospital -> NW stair tower. You wake up in here.
  _skybridge() {
    const B = BRIDGE, L = B.x1 - B.x0, cx = (B.x0 + B.x1) / 2, z = B.z, hw = B.hw, h = B.h;
    const steel = new THREE.MeshStandardMaterial({ color: 0x2b3238, metalness: 0.75, roughness: 0.35, envMapIntensity: 1.4 });
    const white = new THREE.MeshStandardMaterial({ color: 0xd9dcd8, roughness: 0.55, vertexColors: true });
    // floor slab + roof slab + under-truss
    const geos = [];
    const fl = box(L, 0.45, hw * 2 + 0.5, 1); fl.translate(cx, -0.225, z); geos.push(fl);
    const rf = box(L, 0.4, hw * 2 + 0.5, 1); rf.translate(cx, h + 0.2, z); geos.push(rf);
    for (const g of geos) vcolGrime(g, (px, py) => py < 0 ? 0.55 : 0.9);
    const m = new THREE.Mesh(merge(geos), white); m.castShadow = true; m.receiveShadow = true; this.root.add(m);
    const tr = [];
    for (const zz of [z - hw - 0.1, z + hw + 0.1]) { const g = box(L, 0.7, 0.22); g.translate(cx, -0.8, zz); tr.push(g); const t = box(L, 0.18, 0.3); t.translate(cx, h + 0.45, zz); tr.push(t); }
    for (let k = 0; k <= Math.round(L / 3); k++) { const x = B.x0 + k * L / Math.round(L / 3); for (const zz of [z - hw - 0.1, z + hw + 0.1]) { const g = box(0.12, 0.7, 0.12); g.translate(x, -0.8, zz); tr.push(g); } }
    const tm = new THREE.Mesh(merge(tr), steel); tm.castShadow = true; this.root.add(tm);
    // inner floor: pale hospital vinyl with a guide stripe
    const c = makeCanvas(1024, 128), x = c.getContext('2d');
    x.fillStyle = '#b7beb8'; x.fillRect(0, 0, 1024, 128);
    for (let i = 0; i < 64; i++) { x.fillStyle = `rgba(0,0,0,${0.015 + (i % 3) * 0.01})`; x.fillRect(i * 16, 0, 1, 128); }
    x.fillStyle = '#2a6a8a'; x.fillRect(0, 98, 1024, 8);
    x.fillStyle = 'rgba(60,20,10,0.25)'; for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(120 + i * 40, 50 + Math.sin(i) * 20, 6 + (i % 3) * 3, 4, 0, 0, 7); x.fill(); } // drag marks: that was you
    const ft = canvasTex(c, { repeat: false });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(L, hw * 2), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.35, metalness: 0.0, envMapIntensity: 0.6 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0.006, z); floor.receiveShadow = true; this.root.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(L, hw * 2), new THREE.MeshStandardMaterial({ color: 0xcfd2cf, roughness: 0.8 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, h - 0.005, z); this.root.add(ceil);
    // light strip (some tubes dead: it flickers)
    this.bridgeTubes = [];
    for (let k = 0; k < 7; k++) {
      const tube = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.2), new THREE.MeshBasicMaterial({ color: 0xe6f4ff })); tube.rotation.x = Math.PI / 2;
      tube.position.set(B.x0 + 2 + k * (L - 4) / 6, h - 0.02, z); this.root.add(tube); this.bridgeTubes.push(tube);
    }
    // mullions + rails, glass panes one per bay per side (they break individually)
    const fr = [], bay = L / Math.round(L / 1.6), nb = Math.round(L / bay);
    for (let k = 0; k <= nb; k++) for (const s of [-1, 1]) { const g = box(0.09, h, 0.12); g.translate(B.x0 + k * bay, h / 2, z + s * hw); fr.push(g); }
    for (const s of [-1, 1]) for (const y of [0.06, 0.95, h - 0.05]) { const g = box(L, 0.08, 0.1); g.translate(cx, y, z + s * hw); fr.push(g); }
    const fm = new THREE.Mesh(merge(fr), steel); fm.castShadow = true; this.root.add(fm);
    this.glassMat = new THREE.MeshPhysicalMaterial({ color: 0x9ab8c8, metalness: 0.05, roughness: 0.04, transparent: true, opacity: 0.18, envMapIntensity: 2.2, depthWrite: false, side: THREE.DoubleSide });
    this.panes = [];
    const pg = new THREE.PlaneGeometry(bay - 0.09, h - 0.12);
    for (let k = 0; k < nb; k++) for (const s of [-1, 1]) {
      const p = new THREE.Mesh(pg, this.glassMat); p.position.set(B.x0 + (k + 0.5) * bay, h / 2, z + s * hw); p.renderOrder = 3; this.root.add(p);
      this.panes.push({ mesh: p, x: p.position.x, side: s, broken: false });
    }
    // the hospital end: double doors (frosted, locked), a crash cart, the gurney you were on, an IV pole
    const dm = new THREE.MeshStandardMaterial({ color: 0xe8ece8, roughness: 0.3, emissive: 0xbcd0e0, emissiveIntensity: 0.25 });
    const dr = new THREE.Mesh(box(0.1, 2.4, hw * 2), dm); dr.position.set(B.x0 + 0.05, 1.2, z); this.root.add(dr);
    const sl = new THREE.Mesh(box(0.12, 2.4, 0.06), steel); sl.position.set(B.x0 + 0.06, 1.2, z); this.root.add(sl);
    const red = new THREE.Mesh(box(0.06, 0.35, 1.2), new THREE.MeshBasicMaterial({ color: 0xc81818 })); red.position.set(B.x0 + 0.12, 2.7, z); this.root.add(red);
    this.col.add([B.x0 - 0.3, 0, z - hw], [B.x0 + 0.1, h, z + hw], { kind: 'wall', mat: 'concrete' });
    const gur = new THREE.Group(); gur.position.set(B.x0 + 2.4, 0, z + 0.9);
    const gm = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.8, roughness: 0.3 });
    const mat = new THREE.MeshStandardMaterial({ color: 0x3a5a7a, roughness: 0.7 });
    const sheet = new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.9 });
    const fr2 = new THREE.Mesh(box(2.0, 0.06, 0.66), gm); fr2.position.y = 0.72; gur.add(fr2);
    const mt = new THREE.Mesh(box(1.95, 0.12, 0.62), mat); mt.position.y = 0.81; gur.add(mt);
    const sh = new THREE.Mesh(box(1.3, 0.05, 0.66), sheet); sh.position.set(0.25, 0.89, 0); sh.rotation.z = 0.04; gur.add(sh);
    for (const [a, b] of [[-0.9, -0.28], [-0.9, 0.28], [0.9, -0.28], [0.9, 0.28]]) { const l = new THREE.Mesh(box(0.04, 0.7, 0.04), gm); l.position.set(a, 0.36, b); gur.add(l); }
    gur.rotation.y = 0.2; this.root.add(gur);
    this.col.add([B.x0 + 1.3, 0, z + 0.45], [B.x0 + 3.5, 0.9, z + hw], { kind: 'prop', mat: 'metal' });
    const cart = new THREE.Group(); cart.position.set(B.x0 + 2.2, 0, z - 1.05);
    const cb = new THREE.Mesh(box(0.7, 1.0, 0.5), new THREE.MeshStandardMaterial({ color: 0xb51c1c, roughness: 0.45, metalness: 0.2 })); cb.position.y = 0.55; cart.add(cb);
    const def = new THREE.Mesh(box(0.42, 0.22, 0.32), new THREE.MeshStandardMaterial({ color: 0xf0c020, roughness: 0.5 })); def.position.y = 1.16; cart.add(def);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.12), new THREE.MeshBasicMaterial({ color: 0x30ff80 })); scr.position.set(0, 1.2, 0.165); cart.add(scr);
    this.defibScreen = scr;
    this.root.add(cart); this.col.add([B.x0 + 1.8, 0, z - hw], [B.x0 + 2.6, 1.3, z - 0.75], { kind: 'prop', mat: 'metal' });
    const iv = new THREE.Mesh(box(0.03, 1.9, 0.03), gm); iv.position.set(B.x0 + 1.1, 0.95, z + 1.3); this.root.add(iv);
    const bag = new THREE.Mesh(box(0.14, 0.22, 0.05), new THREE.MeshStandardMaterial({ color: 0xffe0e0, transparent: true, opacity: 0.7 })); bag.position.set(B.x0 + 1.1, 1.8, z + 1.3); this.root.add(bag);
    // walls of the bridge: glass (bullets go through), floors
    this.col.add([B.x0, 0, z - hw - 0.12], [B.x1, h, z - hw + 0.05], { kind: 'glass', mat: 'glass', noBullet: true });
    this.col.add([B.x0, 0, z + hw - 0.05], [B.x1, h, z + hw + 0.12], { kind: 'glass', mat: 'glass', noBullet: true });
  }
  // break a pane (returns true if it was whole): falling shards are the caller's FX
  breakPane(p) { if (p.broken) return false; p.broken = true; p.mesh.visible = false; return true; }

  // ---------------------------------------------------------------- across the south street: a lower roof (the zipline lands here), and the cable
  _roof() {
    const R = ROOF, { street } = DECK;
    const fac = facadeTextures2(909, 4, 10); fac.map.wrapS = fac.map.wrapT = THREE.RepeatWrapping;
    const Hb = R.y - street, W = R.hw * 2, D = R.z1 - R.z0;
    const g = box(W, Hb, D); g.translate(R.x, street + Hb / 2, (R.z0 + R.z1) / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: fac.map, emissiveMap: fac.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.7 }));
    m.receiveShadow = true; this.root.add(m);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0x6a645c, roughness: 0.95 }));
    top.rotation.x = -Math.PI / 2; top.position.set(R.x, R.y + 0.01, (R.z0 + R.z1) / 2); top.receiveShadow = true; this.root.add(top);
    // roof clutter: AC units, a water tank, a low wall
    const ac = new THREE.MeshStandardMaterial({ color: 0x9a9c9a, metalness: 0.5, roughness: 0.5 });
    for (const [px, pz, w, d, hh] of [[-4, 60, 2.2, 1.6, 1.4], [9, 66, 3, 2, 1.6], [14, 54, 1.6, 1.6, 1.2], [-8, 72, 2.4, 2.4, 1.8]]) {
      const b = new THREE.Mesh(box(w, hh, d), ac); b.position.set(R.x + px, R.y + hh / 2, pz); b.castShadow = true; this.root.add(b);
      this.col.add([R.x + px - w / 2, R.y, pz - d / 2], [R.x + px + w / 2, R.y + hh, pz + d / 2], { kind: 'prop', mat: 'metal' });
    }
    const pw = [];
    for (const [x0, z0, x1, z1] of [[-R.hw, R.z0, R.hw, R.z0], [-R.hw, R.z1, R.hw, R.z1], [-R.hw, R.z0, -R.hw, R.z1], [R.hw, R.z0, R.hw, R.z1]]) {
      const alongX = Math.abs(x1 - x0) > 0.1, Lw = alongX ? x1 - x0 : z1 - z0;
      const b = box(alongX ? Lw : 0.3, 0.9, alongX ? 0.3 : Lw); b.translate(R.x + (x0 + x1) / 2, R.y + 0.45, (z0 + z1) / 2); pw.push(b);
      this.col.add([R.x + Math.min(x0, x1) - 0.15, R.y, Math.min(z0, z1) - 0.15], [R.x + Math.max(x0, x1) + 0.15, R.y + 0.9, Math.max(z0, z1) + 0.15], { kind: 'parapet', mat: 'concrete', edge: true });
    }
    const pm = new THREE.Mesh(merge(pw), new THREE.MeshStandardMaterial({ color: 0x8a837a, roughness: 0.9 })); pm.receiveShadow = true; this.root.add(pm);
    this.roofNav = new NavGrid(this.col, { x0: R.x - R.hw + 0.4, z0: R.z0 + 0.4, x1: R.x + R.hw - 0.4, z1: R.z1 - 0.4, y: R.y, cell: 0.75, clearance: 0.42 });
    // the cable: a construction hoist line strung from a davit on the south parapet down to the roof
    const A = new THREE.Vector3(...ZIP.a), Bp = new THREE.Vector3(...ZIP.b);
    const dir = Bp.clone().sub(A), len = dir.length(); dir.normalize();
    const cg = new THREE.CylinderGeometry(0.018, 0.018, len, 6); cg.translate(0, len / 2, 0);
    const cab = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.8, roughness: 0.35 }));
    cab.position.copy(A); cab.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); this.root.add(cab);
    const dav = new THREE.MeshStandardMaterial({ color: 0xd8a018, metalness: 0.4, roughness: 0.5 });
    const post = new THREE.Mesh(box(0.16, 2.5, 0.16), dav); post.position.set(A.x, 1.25, A.z - 0.25); post.castShadow = true; this.root.add(post);
    const arm = new THREE.Mesh(box(0.12, 0.12, 0.7), dav); arm.position.set(A.x, 2.45, A.z + 0.0); this.root.add(arm);
    const end = new THREE.Mesh(box(0.2, 1.6, 0.2), dav); end.position.set(Bp.x, Bp.y - 0.8 + (R.y - (Bp.y - 1.6)) * 0, Bp.z); this.root.add(end);
    // the trolley you grab: a yellow handlebar on a pulley
    const trolley = new THREE.Group();
    const pul = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 14), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.9, roughness: 0.3 })); pul.rotation.x = Math.PI / 2; trolley.add(pul);
    const hang = new THREE.Mesh(box(0.03, 0.45, 0.03), dav); hang.position.y = -0.24; trolley.add(hang);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.6, 8), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 })); bar.rotation.z = Math.PI / 2; bar.position.y = -0.46; trolley.add(bar);
    trolley.position.copy(A).addScaledVector(dir, 0.6); trolley.rotation.y = Math.atan2(dir.x, dir.z) + Math.PI / 2;
    this.root.add(trolley);
    this.zip = { A, B: Bp, dir, len, trolley, barY: -0.46 };
  }

  // ---------------------------------------------------------------- navigation
  buildNav() {
    this.nav = new NavGrid(this.col, { x0: BRIDGE.x0 + 0.3, z0: DECK.z0 + 0.3, x1: RAMP.x1 + 5, z1: DECK.z1 - 0.3, y: 0, cell: 0.75, clearance: 0.42,
      walkable: (x, z) => this.onDeck(x, z) || this.onRamp(x, z) || this.inBridge(x, z) || (x > RAMP.x1 && x < RAMP.x1 + 5.5 && z > RAMP.z0 && z < RAMP.z1) });
  }

  update(dt, dusk) {
    for (const d of Object.values(this.doors)) {
      d.open += (d.target - d.open) * Math.min(1, dt * (d.target > d.open ? 9 : 2));
      d.hinge.rotation.y = -d.open * 1.75;
      if (d.target > 0) { d.t -= dt; if (d.t <= 0) d.target = 0; }
      if (d.auto && this.near) { const p = this.near(); if (Math.hypot(p.x - d.auto[0], p.z - d.auto[1]) < 2.4) { if (d.target === 0) this.E.audio?.play('container_doors', { x: d.auto[0], y: 1.2, z: d.auto[1], volume: 0.6, pitch: 1.6 }); d.target = 1; d.t = 1.2; } }
    }
    this.flick = (this.flick || 0) + dt;
    if (this.bridgeTubes) this.bridgeTubes.forEach((t, i) => { const dead = this.bridgeDark ? i % 2 === 0 || Math.sin(this.flick * 23 + i * 7) > 0.2 : i === 4 && Math.sin(this.flick * 17) > 0.6; t.material.color.setHex(dead ? 0x202428 : 0xe6f4ff); });
    this.lampHeadMat.emissiveIntensity = Math.max(0, (dusk - 0.35) * 5);
  }
  openDoor(id, hold = 1.6) { const d = this.doors[id]; if (d) { d.target = 1; d.t = hold; } }
}
