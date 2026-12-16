import * as THREE from 'three';
import { rand, range, chance } from '../../rng.js';
import { CELL } from '../../particles.js';

// =====================================================================================
//  REDLINE gore: blood sprays and mist on every hit, splats on the floor and the wall behind,
//  pools that spread under bodies, headshots that pop the head (neck fountain + chunks), and
//  explosions that paint the concrete. All particles and two instanced decal meshes: Quest-cheap.
// =====================================================================================
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

function splatTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = S * 2; cv.height = S * 2;
  const g = cv.getContext('2d');
  // 4 variants in a 2x2 atlas: alpha carries the shape, colour is near-black red (darker where thicker)
  for (let k = 0; k < 4; k++) {
    const ox = (k % 2) * S, oy = Math.floor(k / 2) * S, cx = ox + S / 2, cy = oy + S / 2;
    const blob = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(40,1,2,${a})`); gr.addColorStop(0.75, `rgba(62,3,3,${a * 0.95})`); gr.addColorStop(0.92, `rgba(72,4,4,${a * 0.8})`); gr.addColorStop(1, 'rgba(72,4,4,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); };
    if (k === 3) { // pool: one fat irregular puddle
      for (let i = 0; i < 14; i++) { const a = rand() * 6.283, d = rand() * S * 0.16; blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, S * range(0.16, 0.28), 0.95); }
      continue;
    }
    blob(cx, cy, S * range(0.14, 0.2), 1);
    for (let i = 0; i < 9; i++) blob(cx + range(-1, 1) * S * 0.12, cy + range(-1, 1) * S * 0.12, S * range(0.04, 0.1), 0.95);
    // streaks and droplets thrown out in one direction (the spray)
    const dir = rand() * 6.283;
    for (let i = 0; i < 26; i++) {
      const a = dir + range(-0.7, 0.7), d = S * range(0.12, 0.46), r = S * range(0.008, 0.035) * (1 - d / (S * 0.6));
      blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, Math.max(1.5, r), 1);
    }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class Gore {
  constructor(game) {
    this.g = game; this.fx = game.fx;
    const tex = splatTexture();
    this.N = 260;
    const geo = new THREE.PlaneGeometry(1, 1);
    // per-instance atlas cell via a UV offset attribute
    const cell = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 2), 2); geo.setAttribute('cell', cell); this.cell = cell;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.18, metalness: 0.0, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -6 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nattribute vec2 cell;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = vMapUv * 0.5 + cell * 0.5;\n#endif');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, this.N); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    game.scene.add(this.mesh);
    this.n = 0; this.pools = []; this.fountains = [];
  }
  clear() { this.n = 0; this.mesh.count = 0; this.pools = []; this.fountains = []; }
  // a splat on a surface at P facing n (size in metres)
  splat(P, n, size, pool = false) {
    const i = this.n % this.N; this.n++;
    _q.setFromUnitVectors(Z, n);
    _q.multiply(new THREE.Quaternion().setFromAxisAngle(Z, rand() * 6.283));
    _m.compose(_v.copy(P).addScaledVector(n, 0.01 + (this.n % 7) * 0.0015), _q, _s.set(size, size, size));
    this.mesh.setMatrixAt(i, _m); this.mesh.instanceMatrix.needsUpdate = true;
    const k = pool ? 3 : Math.floor(rand() * 3);
    this.cell.setXY(i, k % 2, Math.floor(k / 2)); this.cell.needsUpdate = true;
    this.mesh.count = Math.min(this.N, this.n);
    return i;
  }
  _floorSplat(P, size) {
    const gy = this.g.world.fastGround(P.x, P.z);
    if (P.y - gy > 3.5) return;
    this.splat(_v2.set(P.x, gy, P.z), UP, size);
  }
  // spray along dir from P (a bullet / punch / kick going through someone)
  spray(P, dir, amount = 1) {
    const f = this.fx;
    for (let i = 0; i < Math.round(10 * amount); i++) {
      _n.copy(dir).multiplyScalar(range(2, 7) * amount).add(_v.set(range(-1.4, 1.4), range(-0.5, 1.8), range(-1.4, 1.4)));
      f.sparks.spawn({ x: P.x, y: P.y, z: P.z, vx: _n.x, vy: _n.y, vz: _n.z, grav: -9.8, drag: 0.6, frame: CELL.SPARK, s0: 1, w: range(0.02, 0.045), len: 0.05, life: range(0.4, 0.9), r: 0.16, g: 0.008, b: 0.008, a: 1, fadeOut: 0.3, ground: true });
    }
    // red mist hanging in the air, and back toward the shooter a little
    for (let i = 0; i < 2 + amount; i++) f.main.spawn({ x: P.x, y: P.y, z: P.z, vx: dir.x * range(0.5, 2), vy: range(0, 0.5), vz: dir.z * range(0.5, 2), drag: 3, frame: CELL.DUST, s0: 0.08, s1: 0.3 + amount * 0.25, ease: 0.4, life: range(0.3, 0.6), rot: rand() * 6, r: 0.22, g: 0.012, b: 0.012, a: 0.7, fadeIn: 0.01, fadeOut: 0.5 });
    f.main.spawn({ x: P.x, y: P.y, z: P.z, frame: CELL.STAR2, s0: 0.12, s1: 0.22, life: 0.06, rot: rand() * 6, r: 0.5, g: 0.02, b: 0.02, a: 1, fadeIn: 0, fadeOut: 0.3 });
    // the wall behind: continue the ray a few metres
    const hit = this.g.col.raycast(P, dir, 3.2, (b) => b.data.noBullet || b.data.kind === 'drum');
    if (hit) this.splat(_v.copy(P).addScaledVector(dir, hit.t), hit.normal, range(0.7, 1.2) * amount);
    // and the floor under/behind them
    _v.copy(P).addScaledVector(dir, range(0.6, 1.6)); this._floorSplat(_v, range(0.7, 1.2) * Math.min(1.6, amount));
  }
  // headshot / execution: the head goes. The body keeps pumping from the neck for a second.
  popHead(s, dir) {
    const gm = s.gm, P = gm.headCenter.getWorldPosition(new THREE.Vector3());
    gm.bones[4].scale.setScalar(1e-3);
    this.spray(P, dir, 2.6);
    this.spray(P, _v2.set(-dir.x, 0.8, -dir.z).normalize(), 0.8); // back-spatter toward you
    const f = this.fx;
    for (let i = 0; i < 14; i++) f.sparks.spawn({ x: P.x, y: P.y, z: P.z, vx: dir.x * range(2, 6) + range(-3, 3), vy: range(1, 5), vz: dir.z * range(2, 6) + range(-3, 3), grav: -9.8, drag: 0.4, frame: CELL.CHIP, s0: 1, w: range(0.04, 0.08), len: 0.03, life: range(0.8, 1.4), r: 0.2, g: 0.03, b: 0.03, a: 1, fadeOut: 0.2, ground: true });
    this.fountains.push({ gm, t: 1.6, acc: 0 });
    this.g.audio.play('impact_flesh', { x: P.x, y: P.y, z: P.z, volume: 1, pitch: 0.6 });
    this.g.audio.play('splat', { x: P.x, y: P.y, z: P.z, volume: 1 });
  }
  // explosion: chunks and paint
  gib(P, amount = 1) {
    const f = this.fx;
    for (let i = 0; i < 10 * amount; i++) { const a = rand() * 6.283, sp = range(3, 9); f.sparks.spawn({ x: P.x, y: P.y + 0.6, z: P.z, vx: Math.cos(a) * sp, vy: range(3, 8), vz: Math.sin(a) * sp, grav: -9.8, drag: 0.3, frame: CELL.CHIP, s0: 1, w: range(0.05, 0.1), len: 0.04, life: range(1, 1.8), r: 0.18, g: 0.025, b: 0.02, a: 1, fadeOut: 0.15, ground: true }); }
    for (let i = 0; i < 3; i++) { _v.set(P.x + range(-1.6, 1.6), P.y, P.z + range(-1.6, 1.6)); this._floorSplat(_v, range(0.7, 1.4)); }
    this.spray(_v.copy(P).setY(P.y + 0.9), _n.set(range(-1, 1), 0.3, range(-1, 1)).normalize(), 1.4);
  }
  // a body that has come to rest bleeds out into a pool
  bleed(rd) { if (this.pools.length < 30) this.pools.push({ rd, t: 0, i: -1, size: range(1.1, 1.8), wait: range(0.6, 1.4) }); }
  update(dt) {
    for (const p of this.pools) {
      if (p.done || p.rd.disposed) { p.done = true; continue; }
      if (p.i < 0) {
        p.wait -= dt; if (p.wait > 0 || !(p.rd.asleep || (p.rd.still || 0) > 0.3)) { if (p.rd.age > 8) p.done = true; continue; }
        if (p.rd.held) continue;
        const rp = p.rd.position; _v.set(rp.x, 0, rp.z); const gy = this.g.world.fastGround(_v.x, _v.z); if (rp.y - gy > 0.8) { p.done = true; continue; }
        p.at = new THREE.Vector3(_v.x, gy, _v.z); p.i = this.splat(p.at, UP, 0.05, true); p.rot = rand() * 6.283;
      }
      p.t += dt; const k = Math.min(1, p.t / 9), sc = 0.1 + p.size * (1 - (1 - k) * (1 - k));
      _q.setFromUnitVectors(Z, UP).multiply(new THREE.Quaternion().setFromAxisAngle(Z, p.rot));
      _m.compose(_v.copy(p.at).setY(p.at.y + 0.008), _q, _s.set(sc, sc, sc)); this.mesh.setMatrixAt(p.i, _m); this.mesh.instanceMatrix.needsUpdate = true;
      if (k >= 1) p.done = true;
    }
    this.pools = this.pools.filter(p => !p.done);
    for (const f of this.fountains) {
      f.t -= dt; f.acc += dt;
      if (f.acc < 0.03) continue; f.acc = 0;
      const neck = f.gm.bones[3].getWorldPosition(_v), up = _n.set(0, 1, 0).applyQuaternion(f.gm.bones[3].getWorldQuaternion(_q));
      const beat = 0.5 + 0.5 * Math.sin(f.t * 14);
      for (let i = 0; i < 2; i++) this.fx.sparks.spawn({ x: neck.x, y: neck.y, z: neck.z, vx: up.x * 3 * beat + range(-0.4, 0.4), vy: up.y * 3 * beat + range(0, 0.6), vz: up.z * 3 * beat + range(-0.4, 0.4), grav: -9.8, drag: 0.4, frame: CELL.SPARK, s0: 1, w: 0.035, len: 0.05, life: range(0.4, 0.7), r: 0.16, g: 0.008, b: 0.008, a: 1, fadeOut: 0.3, ground: true });
    }
    this.fountains = this.fountains.filter(f => f.t > 0);
  }
}
