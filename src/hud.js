import * as THREE from 'three';

const texCache = new Map();
const _hv = new THREE.Vector3(), _hq = new THREE.Quaternion(), _hm = new THREE.Matrix4(), _hu = new THREE.Vector3(), _hp = new THREE.Vector3();
const _cv1 = new THREE.Vector3(), _cv2 = new THREE.Vector3(), _cq1 = new THREE.Quaternion(), _cq2 = new THREE.Quaternion();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// callout lanes: at most one 'big' (big/huge) and one 'small' line on screen; the rest queue, spaced in time
const LANE_GAP = 0.55;          // s between two callouts of the same lane
const LANE_MAX = { big: 3, small: 2 };
const LANE_WAIT = { big: 1.3, small: 0.9, huge: 2.6 }; // a queued callout older than this is stale: dropped
const PRIO = { huge: 3, big: 2, small: 1 };
const URGENT = new Set(['GRENADE!', 'INCOMING!']);
function roundPlate(ctx, x, y, w, h, r, fill, blur) {
  ctx.save(); ctx.fillStyle = fill; ctx.shadowColor = fill; ctx.shadowBlur = blur;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.restore();
}
// ---- REDLINE type: hard slabs, no chrome, no glow. Barlow Condensed italic for shouting, Plex Mono for data ----
export const RED = '#ff1e2d', PAPER = '#f3f2ee', INK = '#0b0b0c';
export const FD = (px, w = 900) => `italic ${w} ${px}px "Barlow Condensed", Impact, sans-serif`;
export const FB = (px, w = 700) => `${w} ${px}px "Barlow Condensed", sans-serif`;
export const FM = (px, w = 600) => `${w} ${px}px "IBM Plex Mono", monospace`;
const _meas = document.createElement('canvas').getContext('2d');
function para(x, x0, y0, w, h, k, fill) { x.fillStyle = fill; x.beginPath(); x.moveTo(x0 + k, y0); x.lineTo(x0 + w + k, y0); x.lineTo(x0 + w - k, y0 + h); x.lineTo(x0 - k, y0 + h); x.closePath(); x.fill(); }
// a callout: italic caps stamped on a slanted slab with a hard offset shadow slab (huge = white on red, big = black on white, small = white on black)
function slabTexture(text, style, sub) {
  const size = style === 'huge' ? 150 : style === 'big' ? 120 : 84, pad = 40;
  _meas.font = FD(size); const tw = _meas.measureText(text).width;
  const sfs = Math.round(size * 0.24); _meas.font = FM(sfs, 600); const sw = sub ? _meas.measureText(sub).width + sfs * 1.2 : 0;
  const bw = tw + size * 0.42, bh = size * 0.98, k = bh * 0.11;
  const W = Math.ceil(Math.max(bw, sw) + pad * 2 + size * 0.3), H = Math.ceil(size * 1.35 + pad * 2 + (sub ? size * 0.4 : 0));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), cy = pad + size * 0.68, x0 = (W - bw) / 2, y0 = cy - bh / 2, off = size * 0.07;
  const [slab, shadow, ink] = style === 'huge' ? [RED, INK, '#ffffff'] : style === 'big' ? [PAPER, RED, INK] : ['rgba(11,11,12,0.86)', null, '#ffffff'];
  if (shadow) para(x, x0 + off, y0 + off, bw, bh, k, shadow);
  para(x, x0, y0, bw, bh, k, slab);
  if (style === 'small') para(x, x0, y0, size * 0.09, bh, k, RED);
  x.font = FD(size); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = ink;
  x.fillText(text, W / 2 - size * 0.02, cy + size * 0.345);
  if (sub) {
    const sy = y0 + bh + off + sfs * 0.95, sh = sfs * 1.55;
    x.fillStyle = INK; x.fillRect((W - sw) / 2, sy - sh / 2, sw, sh);
    x.font = FM(sfs, 600); x.textBaseline = 'middle'; x.fillStyle = '#ffffff'; x.fillText(sub, W / 2, sy + 1);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { texture: t, aspect: W / H, canvas: c };
}
// location card, like a film's place-and-time super: a red rule, the place in white italic caps, a mono data line under it
function titleTexture(text, sub) {
  const size = 220, pad = 60, REF = 437;
  _meas.font = FD(size); const tw = _meas.measureText(text).width;
  const fs = 46, sp = 7; _meas.font = FM(fs, 600);
  const lines = sub ? String(sub).split('\n') : [], lw = lines.map((l) => _meas.measureText(l).width + sp * l.length + fs * 1.1), sw = Math.max(0, ...lw);
  const bar = 18, gap = 34, cw = bar + gap + Math.max(tw + 20, sw), lh = fs * 1.75;
  const W = Math.ceil(cw + pad * 2), H = Math.ceil(pad * 2 + size * 0.86 + (lines.length ? fs * 0.55 + lh * lines.length : 0));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), x0 = pad, top = pad, base = top + size * 0.8;
  x.fillStyle = RED; x.fillRect(x0, top + 6, bar, H - pad * 2 - 6);
  x.font = FD(size); x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round';
  x.fillStyle = INK; x.fillText(text, x0 + bar + gap + 9, base + 9);
  x.strokeStyle = INK; x.lineWidth = 10; x.strokeText(text, x0 + bar + gap, base);
  x.fillStyle = '#ffffff'; x.fillText(text, x0 + bar + gap, base);
  x.font = FM(fs, 600); x.textBaseline = 'middle'; if ('letterSpacing' in x) x.letterSpacing = sp + 'px';
  lines.forEach((l, i) => {
    const sy = base + fs * 1.45 + i * lh, sh = fs * 1.6;
    x.fillStyle = i ? RED : INK; x.fillRect(x0 + bar + gap, sy - sh / 2, lw[i], sh);
    x.fillStyle = '#ffffff'; x.fillText(l, x0 + bar + gap + fs * 0.5, sy + 2);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { texture: t, aspect: W / H, hk: H / REF };
}
function cachedText(key, fn) {
  if (!texCache.has(key)) texCache.set(key, fn());
  return texCache.get(key);
}
function vignetteTexture(inner, outer) {
  const S = 256; const c = document.createElement('canvas'); c.width = c.height = S;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S * 0.72);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function plane(tex, w, h, opts = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, ...opts }));
  m.renderOrder = 200; m.frustumCulled = false;
  return m;
}

export class HUD {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.root = new THREE.Group(); // head-locked
    camera.add(this.root);
    this.callouts = [];
    this.lanes = { big: { q: [], cur: null, gap: 0 }, small: { q: [], cur: null, gap: 0 } };
    this.endK = 0; this.endCardOn = false;
    this.vr = false;
    // damage vignette
    this.hurt = plane(vignetteTexture('rgba(120,0,0,0)', 'rgba(160,6,0,0.95)'), 4.2, 4.2);
    this.hurt.position.set(0, 0, -0.9); this.hurt.material.opacity = 0;
    this.slow = plane(vignetteTexture('rgba(0,0,0,0)', 'rgba(2,4,8,0.9)'), 4.2, 4.2);
    this.slow.position.set(0, 0, -0.91); this.slow.material.opacity = 0;
    this.white = plane(null, 4, 4, { color: 0xffffff }); this.white.position.set(0, 0, -0.89); this.white.material.opacity = 0;
    this.black = plane(null, 4, 4, { color: 0x000000 }); this.black.position.set(0, 0, -0.88); this.black.material.opacity = 0;
    // comfort vignette (VR locomotion): tunnel the periphery while moving / right after a snap turn
    this.comfort = plane(vignetteTexture('rgba(0,0,0,0)', 'rgba(0,0,0,1)'), 2.6, 2.6);
    this.comfort.position.set(0, 0, -0.87); this.comfort.material.opacity = 0; this.comfortK = 0;
    this.root.add(this.hurt, this.slow, this.white, this.black, this.comfort);
    // objective line (top centre) and grenade warning
    this.objCanvas = document.createElement('canvas'); this.objCanvas.width = 1024; this.objCanvas.height = 176;
    this.objTex = new THREE.CanvasTexture(this.objCanvas); this.objTex.colorSpace = THREE.SRGBColorSpace;
    this.obj = plane(this.objTex, 0.8, 0.1375); this.obj.position.set(0, 0.3, -1.2); this.obj.material.opacity = 0;
    this.root.add(this.obj); this.objT = 0;
    this.warnCanvas = document.createElement('canvas'); this.warnCanvas.width = 256; this.warnCanvas.height = 256;
    this.warnTex = new THREE.CanvasTexture(this.warnCanvas); this.warnTex.colorSpace = THREE.SRGBColorSpace;
    this.warn = plane(this.warnTex, 0.09, 0.09); this.warn.material.opacity = 0; this.root.add(this.warn);
    this._drawWarn();
    // world-space objective marker (diamond + distance), constant angular size
    this.wpCanvas = document.createElement('canvas'); this.wpCanvas.width = 128; this.wpCanvas.height = 160;
    this.wpTex = new THREE.CanvasTexture(this.wpCanvas); this.wpTex.colorSpace = THREE.SRGBColorSpace;
    this.wp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.wpTex, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, fog: false, opacity: 0 }));
    this.wp.renderOrder = 140; this.wp.center.set(0.5, 0.2); scene.add(this.wp); this.wpPos = null; this.wpDist = -1;
    // hit marker
    const hm = document.createElement('canvas'); hm.width = hm.height = 128;
    const hx = hm.getContext('2d'); hx.strokeStyle = '#fff'; hx.lineWidth = 7; hx.lineCap = 'butt';
    hx.shadowColor = 'rgba(0,0,0,0.8)'; hx.shadowBlur = 6;
    for (const [a, b, c, d] of [[20, 20, 46, 46], [108, 20, 82, 46], [20, 108, 46, 82], [108, 108, 82, 82]]) { hx.beginPath(); hx.moveTo(a, b); hx.lineTo(c, d); hx.stroke(); }
    const hmt = new THREE.CanvasTexture(hm);
    this.marker = plane(hmt, 0.06, 0.06); this.marker.position.set(0, 0, -1.2); this.marker.material.opacity = 0;
    this.root.add(this.marker);
    this.markerT = 0;
    // VR: there is no screen-centre crosshair (you aim with your hands), so the marker sits on the hit point
    // in the world instead, at a constant angular size
    this.markerW = new THREE.Sprite(new THREE.SpriteMaterial({ map: hmt, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, fog: false, opacity: 0 }));
    this.markerW.renderOrder = 141; this.markerW.visible = false; scene.add(this.markerW);
    this.lastHit = new THREE.Vector3(); this.lastHitT = -1;
    // crosshair (desktop only)
    const ch = document.createElement('canvas'); ch.width = ch.height = 64;
    const cx = ch.getContext('2d'); cx.shadowColor = 'rgba(0,0,0,0.9)'; cx.shadowBlur = 3;
    cx.strokeStyle = 'rgba(255,255,255,0.92)'; cx.lineWidth = 2.4;
    for (const a of [0.35, Math.PI + 0.35]) { cx.beginPath(); cx.arc(32, 32, 15, a, a + Math.PI - 0.7); cx.stroke(); }
    cx.fillStyle = '#fff'; cx.fillRect(30.5, 30.5, 3, 3);
    cx.fillStyle = '#ff1e2d'; cx.fillRect(4, 31, 9, 2); cx.fillRect(51, 31, 9, 2);
    this.cross = plane(new THREE.CanvasTexture(ch), 0.042, 0.042); this.cross.position.set(0, 0, -1.2);
    this.root.add(this.cross);
    // subtitle
    this.subCanvas = document.createElement('canvas'); this.subCanvas.width = 1024; this.subCanvas.height = 160;
    this.subTex = new THREE.CanvasTexture(this.subCanvas); this.subTex.colorSpace = THREE.SRGBColorSpace;
    this.sub = plane(this.subTex, 0.95, 0.148); this.sub.position.set(0, -0.36, -1.2); this.sub.material.opacity = 0;
    this.root.add(this.sub);
    this.subT = 0;
    // score panel
    this.scoreCanvas = document.createElement('canvas'); this.scoreCanvas.width = 512; this.scoreCanvas.height = 180;
    this.scoreTex = new THREE.CanvasTexture(this.scoreCanvas); this.scoreTex.colorSpace = THREE.SRGBColorSpace;
    this.scorePanel = plane(this.scoreTex, 0.4, 0.140625); this.scorePanel.position.set(-0.52, 0.33, -1.2);
    this.root.add(this.scorePanel);
    this.lastScore = -1; this.lastHp = -1; this.lastAmmo = '';
    // VR: no head-locked score panel (it sat in view the whole time). The same texture rides on the inside
    // of the left wrist instead, facing the eye, and only fades in when you glance at it.
    const wg = new THREE.PlaneGeometry(0.14, 0.14 * 180 / 434), uv = wg.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 434 / 512); // crop the unused right side of the canvas
    this.wrist = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ map: this.scoreTex, transparent: true, depthWrite: false, toneMapped: false, fog: false, opacity: 0 }));
    this.wrist.renderOrder = 150; this.wrist.frustumCulled = false; this.wrist.visible = false;
    scene.add(this.wrist); this.wristAnchor = null; this.wristK = 0;
    // boss bar
    this.bossCanvas = document.createElement('canvas'); this.bossCanvas.width = 1024; this.bossCanvas.height = 96;
    this.bossTex = new THREE.CanvasTexture(this.bossCanvas); this.bossTex.colorSpace = THREE.SRGBColorSpace;
    this.boss = plane(this.bossTex, 0.7, 0.0656); this.boss.position.set(0, 0.42, -1.2); this.boss.visible = false;
    this.root.add(this.boss);
    // big countdown numerals (game.countdown = seconds left, null = hidden)
    this.cdCanvas = document.createElement('canvas'); this.cdCanvas.width = 512; this.cdCanvas.height = 192;
    this.cdTex = new THREE.CanvasTexture(this.cdCanvas); this.cdTex.colorSpace = THREE.SRGBColorSpace;
    this.cd = plane(this.cdTex, 0.3, 0.1125); this.cd.visible = false; this.root.add(this.cd); this.lastCd = null;
    this.lastBoss = -1;
    // world title
    this.title = null;
  }
  setVR(v) {
    this.vr = v;
    this.cross.visible = !v;
    // move panels a bit inward/down for headset comfort
    if (v) { this.scorePanel.position.set(-0.3, -0.28, -1.2); this.sub.position.set(0, -0.42, -1.3); this.boss.position.set(0, 0.3, -1.3); this.obj.position.set(0, 0.2, -1.3); }
    else { this.scorePanel.position.set(-0.52, 0.33, -1.2); this.sub.position.set(0, -0.36, -1.2); this.boss.position.set(0, 0.42, -1.2); this.obj.position.set(0, 0.3, -1.2); this.setAspect(this.camera.aspect); }
  }
  setAspect(aspect) {
    if (this.vr) return;
    // keep score panel in the top-left corner for any aspect
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.2;
    const halfW = halfH * aspect;
    this.scorePanel.scale.setScalar(1.45);
    this.scorePanel.position.set(-halfW + 0.3, halfH - 0.13, -1.2);
    this.boss.position.set(0, halfH - 0.09, -1.2);
    this.sub.position.set(0, -halfH + 0.13, -1.2);
    this.obj.position.set(0, halfH - 0.235, -1.2);
  }
  // VR wrist display anchor: the left controller's space (null when it disconnects)
  attachWrist(obj) { this.wristAnchor = obj; }
  _updateWrist(rdt, camPos, hk) {
    const a = this.wristAnchor;
    if (!this.vr || !a || !a.parent) { this.wrist.visible = false; this.wristK = 0; return; }
    a.updateWorldMatrix(true, false);
    // inside of the left wrist (toward the body, behind and below the fist), clear of the launcher stock
    _hv.set(0.065, -0.045, 0.13).applyMatrix4(a.matrixWorld);
    this.wrist.position.copy(_hv);
    this.wrist.lookAt(camPos); // plane faces +z: turn it to the eye, kept upright
    // fade in only when you look at it (~14° full, gone past ~23°), so it never sits in view while aiming
    this.camera.getWorldDirection(_hu);
    const ang = _hu.angleTo(_hp.subVectors(_hv, camPos));
    const tgt = ang < 0.24 ? 1 : ang > 0.4 ? 0 : (0.4 - ang) / 0.16;
    this.wristK += (tgt - this.wristK) * Math.min(1, rdt * 8);
    this.wrist.material.opacity = this.wristK * hk;
    this.wrist.visible = this.wrist.material.opacity > 0.01;
  }
  setComfort(k) { this.comfortK = k; }
  setWaypoint(pos) { this.wpPos = pos ? pos.clone() : null; }
  _drawWp(d) {
    const c = this.wpCanvas, x = c.getContext('2d');
    x.clearRect(0, 0, 128, 160);
    // a red chevron pointing down at the spot, distance on a black tag above it
    x.fillStyle = INK; x.beginPath(); x.moveTo(34, 56); x.lineTo(64, 104); x.lineTo(94, 56); x.lineTo(80, 56); x.lineTo(64, 82); x.lineTo(48, 56); x.closePath(); x.fill();
    x.fillStyle = RED; x.beginPath(); x.moveTo(38, 52); x.lineTo(64, 94); x.lineTo(90, 52); x.lineTo(78, 52); x.lineTo(64, 75); x.lineTo(50, 52); x.closePath(); x.fill();
    const lab = d + 'M'; x.font = FM(24, 700); const lw = x.measureText(lab).width + 16;
    x.fillStyle = INK; x.fillRect(64 - lw / 2, 10, lw, 32);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(lab, 64, 27);
    this.wpTex.needsUpdate = true;
  }
  objective(text, dur = 6) {
    const c = this.objCanvas, ctx = c.getContext('2d'), T = text.toUpperCase();
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let fs = 62;
    for (;;) { ctx.font = FD(fs, 800); if (ctx.measureText(T).width < c.width - 330 || fs <= 34) break; fs -= 2; }
    const tw = ctx.measureText(T).width, tag = 150, pw = tw + 70, px = (c.width - pw - tag) / 2, y0 = 56, h = 84, k = 9;
    // a red NEXT tag butted against a black slab, both slanted
    para(ctx, px, y0, tag, h, k, RED); para(ctx, px + tag, y0, pw, h, k, 'rgba(11,11,12,0.88)');
    ctx.font = FM(30, 700); ctx.fillStyle = '#fff'; ctx.fillText('NEXT', px + tag / 2, y0 + h / 2 + 2);
    ctx.font = FD(fs, 800); ctx.fillStyle = '#fff'; ctx.fillText(T, px + tag + pw / 2, y0 + h / 2 + 3);
    this.objTex.needsUpdate = true; this.objT = dur;
  }
  _drawWarn() {
    const c = this.warnCanvas, x = c.getContext('2d');
    x.clearRect(0, 0, 256, 256);
    x.shadowColor = 'rgba(0,0,0,0.8)'; x.shadowBlur = 10;
    x.fillStyle = RED; x.beginPath(); x.moveTo(128, 30); x.lineTo(226, 128); x.lineTo(128, 226); x.lineTo(30, 128); x.closePath(); x.fill();
    x.shadowBlur = 0; x.strokeStyle = '#ffffff'; x.lineWidth = 8; x.stroke();
    x.fillStyle = '#fff6ea'; x.font = 'italic 900 92px "Barlow Condensed", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('!', 128, 128);
    this.warnTex.needsUpdate = true;
  }
  // grenade / danger indicator around the reticle pointing toward a world position (null = hide)
  danger(pos, camPos, camQuat, k = 1) {
    if (!pos) { this.warn.material.opacity = 0; return; }
    const v = _hv.copy(pos).sub(camPos).applyQuaternion(_hq.copy(camQuat).invert());
    const a = Math.atan2(v.x, v.y), r = v.z < 0 && Math.hypot(v.x, v.y) / -v.z < 0.25 ? 0 : 0.17;
    this.warn.position.set(Math.sin(a) * r, Math.cos(a) * r - (r ? 0 : 0.08), -1.2);
    this.warn.material.opacity = k;
    this.warn.scale.setScalar(1 + 0.15 * Math.sin(performance.now() * 0.02));
  }

  hitMarker(big) {
    this.markerT = 0.12; this.markerBig = big ? 1.5 : 1; this.marker.scale.setScalar(this.markerBig);
    if (this.vr) {
      // hits that didn't come from a recent bullet (grenade splash, scripted damage): no honest place to draw it
      if ((this._clock || 0) - this.lastHitT > 0.4) { this.markerT = 0; return; }
      this.markerW.position.copy(this.lastHit);
    }
  }
  // the player's latest bullet end point (VR hit marker anchor)
  setLastHit(p) { this.lastHit.copy(p); this.lastHitT = this._clock || 0; }

  // queue a world-space callout; lanes keep at most one big + one small on screen (see _laneUpdate)
  callout(text, pos, style = 'big', sub = null) {
    if (this.endCardOn) return;
    const lane = this.lanes[style === 'small' ? 'small' : 'big'];
    // duplicates: same line already up (and young) or already waiting -> drop it
    if (lane.cur && lane.cur.text === text && lane.cur.t < 1.0) return;
    if (lane.q.some((q) => q.text === text)) return;
    const prio = (PRIO[style] || 1) + (URGENT.has(text) ? 2 : 0);
    lane.q.push({ text, pos: pos.clone(), style, sub, prio, age: 0 });
    // back-pressure: drop the lowest-priority (oldest first) entry
    const max = LANE_MAX[style === 'small' ? 'small' : 'big'];
    while (lane.q.length > max) { let wi = 0; for (let i = 1; i < lane.q.length; i++) if (lane.q[i].prio < lane.q[wi].prio) wi = i; lane.q.splice(wi, 1); }
  }
  _laneUpdate(rdt) {
    for (const key of ['big', 'small']) {
      const L = this.lanes[key];
      L.gap -= rdt;
      for (const q of L.q) q.age += rdt;
      L.q = L.q.filter((q) => q.age < (LANE_WAIT[q.style] || 1) + (URGENT.has(q.text) ? 0.6 : 0));
      if (L.gap > 0 || !L.q.length) continue;
      let bi = 0; for (let i = 1; i < L.q.length; i++) if (L.q[i].prio > L.q[bi].prio) bi = i;
      const q = L.q.splice(bi, 1)[0];
      if (L.cur && !L.cur.dead) { L.cur.retire = true; L.cur.vy = 3.2; } // the previous line flies up and fades fast
      L.cur = this._spawnCallout(q.text, q.pos, q.style, q.sub, key);
      L.gap = q.style === 'huge' ? 1.3 : LANE_GAP; // a set-piece line gets to breathe before anything replaces it
    }
  }
  _clampToView(pos) {
    const cam = this.camera; if (!cam) return pos;
    const cp = cam.getWorldPosition(_cv1), q = cam.getWorldQuaternion(_cq1);
    const v = _cv2.subVectors(pos, cp).applyQuaternion(_cq2.copy(q).invert());
    const d = Math.max(4, v.length());
    const yaw = clamp(Math.atan2(v.x, -v.z), -0.36, 0.36), pit = clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)), -0.08, 0.24);
    v.set(Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)).multiplyScalar(d).applyQuaternion(q);
    return pos.copy(cp).add(v);
  }
  _spawnCallout(text, pos, style, sub, lane) {
    const tt = cachedText(text + '|' + style + '|' + sub, () => slabTexture(text, style, sub));
    const mat = new THREE.SpriteMaterial({ map: tt.texture, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, fog: false });
    const s = new THREE.Sprite(mat);
    s.renderOrder = 150;
    // keep it readable: inside the central ~45 deg, a touch above the hands and past the guns
    pos = this._clampToView(pos.clone());
    s.position.copy(pos);
    this.scene.add(s);
    const ang = style === 'huge' ? 0.22 : style === 'big' ? 0.13 : 0.07; // angular height (rad)
    const c = { s, text, lane, t: 0, life: style === 'huge' ? 2.4 : 1.6, ang, aspect: tt.aspect, vy: 1.0, base: pos.clone(), rise: 0, off: 0, h: 0, retire: false, fade: 1 };
    this.callouts.push(c);
    return c;
  }
  // screen-space separation: the small-lane line slides below (or above) the big one instead of overlapping it
  _separate(camPos) {
    const big = this.lanes.big.cur, sm = this.lanes.small.cur;
    _hm.copy(this.camera.matrixWorld).invert();
    _hu.set(0, 1, 0).applyQuaternion(this.camera.getWorldQuaternion(_hq));
    // anchor (without separation offset) in camera tangent space: x/z, y/z, z = depth
    const proj = (c, o) => { _hp.copy(c.base).setY(c.base.y + c.rise).applyMatrix4(_hm); o.z = Math.max(0.5, -_hp.z); o.x = _hp.x / o.z; o.y = _hp.y / o.z; return o; };
    let want = 0;
    if (sm && big && !big.dead && !big.retire && !sm.retire) {
      const A = proj(big, this._pa || (this._pa = {})), Bp = proj(sm, this._pb || (this._pb = {}));
      const ah = big.h / A.z, bh = sm.h / Bp.z;
      // the textures carry generous padding: compare the text bodies, not the quads
      if (Math.abs(A.x - Bp.x) < (ah * big.aspect + bh * sm.aspect) * 0.5 * 0.85) {
        const need = (ah + bh) * 0.5 * 0.66;
        const dy = Bp.y - A.y;
        if (Math.abs(dy) < need) want = ((dy <= 0 ? -need : need) - dy) * Bp.z;
      }
    }
    for (const c of this.callouts) {
      const tgt = c === sm ? want : c.off;
      c.off += (tgt - c.off) * (c.t < 0.08 ? 1 : Math.min(1, (this._rdt || 0.016) * 14));
      c.s.position.copy(c.base).addScaledVector(_hu, c.off); c.s.position.y += c.rise;
    }
  }

  subtitle(speaker, text, dur = 2.5) {
    this.subSpeaker = speaker.toUpperCase();
    const c = this.subCanvas, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.textBaseline = 'middle';
    const sp = speaker.toUpperCase();
    let fs = 44, w0, w1;
    for (;;) { // shrink long lines to fit the panel
      ctx.font = FM(fs * 0.6, 700); w0 = ctx.measureText(sp).width + fs * 0.7;
      ctx.font = FB(fs, 600); w1 = ctx.measureText(text).width;
      if (w0 + w1 < c.width - 120 || fs <= 26) break;
      fs -= 2;
    }
    const tot = w0 + w1 + fs * 1.1, x0 = (c.width - tot) / 2, h = fs * 1.5, y0 = c.height / 2 - h / 2;
    ctx.fillStyle = RED; ctx.fillRect(x0, y0, w0, h); ctx.fillStyle = 'rgba(11,11,12,0.82)'; ctx.fillRect(x0 + w0, y0, tot - w0, h);
    ctx.textAlign = 'center'; ctx.font = FM(fs * 0.6, 700); ctx.fillStyle = '#fff'; ctx.fillText(sp, x0 + w0 / 2, c.height / 2 + 1);
    ctx.textAlign = 'left'; ctx.font = FB(fs, 600); ctx.fillText(text, x0 + w0 + fs * 0.55, c.height / 2 + 2);
    this.subTex.needsUpdate = true;
    this.subT = dur;
  }

  showTitle(pos, text = 'BAYHEM', sub = null, life = 4) {
    if (this.title) { this.scene.remove(this.title.s); this.title.s.material.map?.dispose(); this.title.s.material.dispose(); }
    const tt = titleTexture(text, sub);
    const mat = new THREE.SpriteMaterial({ map: tt.texture, depthTest: false, transparent: true, toneMapped: false, fog: false });
    const s = new THREE.Sprite(mat); s.renderOrder = life > 30 ? 210 : 160;
    s.position.copy(pos);
    this.scene.add(s);
    this.title = { s, t: 0, life, aspect: tt.aspect, hk: tt.hk, base: pos.clone() };
    if (life > 900) this.endCard(true); // the outro card: gameplay HUD goes away
  }
  // end card / outro title: hide the gameplay HUD (score, ammo, crosshair, objective, markers, callouts)
  endCard(on = true) {
    this.endCardOn = on;
    if (on) { for (const L of Object.values(this.lanes)) L.q.length = 0; this.objT = Math.min(this.objT, 0.3); this.wpPos = null; }
  }

  drawScore(score, hp, ammo, combo) {
    const key = score + '|' + Math.round(hp) + '|' + ammo + '|' + combo;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const c = this.scoreCanvas, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = 'rgba(8,5,3,0.5)'; ctx.beginPath(); ctx.roundRect(2, 2, 430, c.height - 4, 18); ctx.fill();
    ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = 8;
    const g = ctx.createLinearGradient(0, 10, 0, 86);
    g.addColorStop(0, '#fffaf0'); g.addColorStop(0.5, '#ffd38a'); g.addColorStop(1, '#ff9a2a');
    ctx.fillStyle = g; ctx.font = 'italic 900 74px "Barlow Condensed", Impact, sans-serif'; ctx.textBaseline = 'top';
    ctx.fillText(String(score).padStart(6, '0'), 14, 8);
    if (combo > 1) { ctx.fillStyle = '#ff5a1f'; ctx.font = 'italic 900 50px "Barlow Condensed", Impact, sans-serif'; ctx.fillText('x' + Math.min(5, combo), 290, 26); }
    // health bar
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(16, 100, 300, 16);
    const hpc = hp > 50 ? '#ffffff' : hp > 25 ? '#ffd21a' : RED;
    ctx.fillStyle = hpc; ctx.fillRect(18, 102, 296 * Math.max(0, hp) / 100, 12);
    ctx.fillStyle = '#ffffff'; ctx.font = '700 46px "Barlow Condensed", sans-serif'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 6;
    ctx.fillText(ammo, 14, 146);
    this.scoreTex.needsUpdate = true;
  }
  drawBoss(frac, name) {
    const f = Math.round(frac * 200) / 200;
    if (f === this.lastBoss) return;
    this.lastBoss = f;
    const c = this.bossCanvas, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 8;
    ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(8,5,3,0.55)'; ctx.beginPath(); ctx.roundRect(90, 0, 844, 92, 18); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#ffffff'; ctx.font = 'italic 900 44px "Barlow Condensed", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(name, c.width / 2, 2);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(112, 54, 800, 22);
    const g = ctx.createLinearGradient(0, 0, c.width, 0); g.addColorStop(0, RED); g.addColorStop(1, RED);
    ctx.fillStyle = g; ctx.fillRect(116, 58, 792 * Math.max(0, f), 14);
    this.bossTex.needsUpdate = true;
  }

  update(rdt, game, camPos) {
    this._clock = (this._clock || 0) + rdt;
    this._rdt = rdt;
    this._laneUpdate(rdt);
    // callouts: pop in, drift up, keep constant angular size
    for (const c of this.callouts) {
      c.t += rdt;
      const k = c.t / c.life;
      const pop = c.t < 0.15 ? 0.3 + (c.t / 0.15) * 0.9 : c.t < 0.3 ? 1.2 - (c.t - 0.15) / 0.15 * 0.2 : 1;
      c.rise += c.vy * rdt;
      if (c.retire || this.endCardOn) c.fade -= rdt / 0.16;
      const d = _hp.copy(c.base).setY(c.base.y + c.rise).distanceTo(camPos);
      const h = Math.max(0.6, d * c.ang) * pop;
      c.h = h;
      c.s.scale.set(h * c.aspect, h, 1);
      c.s.material.opacity = Math.max(0, Math.min(c.fade, k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1));
      if (k >= 1 || c.fade <= 0) { this.scene.remove(c.s); c.s.material.dispose(); c.dead = true; }
    }
    this.callouts = this.callouts.filter(c => !c.dead);
    for (const L of Object.values(this.lanes)) if (L.cur && L.cur.dead) L.cur = null;
    this._separate(camPos);
    if (this.title) {
      const t = this.title; t.t += rdt;
      const k = t.t / t.life;
      const d = t.s.position.distanceTo(camPos);
      const pop = t.t < 0.35 ? 0.6 + (t.t / 0.35) * 0.4 : Math.min(1.06, 1 + (t.t - 0.35) * 0.02);
      const h = d * (t.life > 900 ? 0.4 : 0.3) * pop * (t.hk || 1);
      t.s.scale.set(h * t.aspect, h, 1);
      t.s.material.opacity = t.t < 0.2 ? t.t / 0.2 : k > 0.8 ? Math.max(0, 1 - (k - 0.8) / 0.2) : 1;
      if (k >= 1 && t.life < 900) { this.scene.remove(t.s); this.title = null; }
    }
    this.markerT -= rdt;
    this.marker.material.opacity = this.markerT > 0 && !this.vr ? 1 : 0;
    this.markerW.visible = this.vr && this.markerT > 0;
    if (this.markerW.visible) { const d = Math.max(0.5, this.markerW.position.distanceTo(camPos)); this.markerW.scale.setScalar(d * 0.05 * this.markerBig); this.markerW.material.opacity = 1; }
    this.subT -= rdt;
    this.sub.material.opacity = Math.max(0, Math.min(1, this.subT * 3));
    const hurtA = Math.min(1, game.hurtFlash * 0.9 + (game.hp < 40 ? (40 - game.hp) / 40 * 0.55 : 0));
    this.hurt.material.opacity = hurtA;
    this.slow.material.opacity = Math.min(1, (1 - game.timeScale) * 1.3) * 0.85;
    const ck = this.comfort.material.opacity; this.comfort.material.opacity = ck + (this.comfortK - ck) * Math.min(1, rdt * 10);
    this.comfort.visible = this.comfort.material.opacity > 0.01;
    if (this.wpPos) {
      const d = this.wpPos.distanceTo(camPos), dr = Math.round(d);
      if (dr !== this.wpDist) { this.wpDist = dr; this._drawWp(dr); }
      this.wp.position.copy(this.wpPos);
      const h = d * 0.06; this.wp.scale.set(h * 0.8, h, 1);
      const tgt = d < 5 ? 0 : Math.min(0.9, (d - 5) / 6);
      this.wp.material.opacity += (tgt - this.wp.material.opacity) * Math.min(1, rdt * 4);
    } else this.wp.material.opacity = Math.max(0, this.wp.material.opacity - rdt * 3);
    this.wp.visible = this.wp.material.opacity > 0.01;
    this.objT -= rdt; this.obj.material.opacity = Math.max(0, Math.min(1, this.objT * 1.5, (6 - this.objT) * 3 + 0.0));
    const b = game.boss;
    if (b) { this.boss.visible = true; this.drawBoss(b.frac, b.name); } else this.boss.visible = false;
    const cd = game.countdown;
    if (cd != null) {
      this.cd.visible = true;
      this.cd.position.set(this.obj.position.x, this.obj.position.y - 0.1, this.obj.position.z);
      const txt = Math.max(0, cd).toFixed(1);
      if (txt !== this.lastCd) {
        this.lastCd = txt;
        const c = this.cdCanvas, x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
        x.font = 'italic 900 150px "Barlow Condensed", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.lineWidth = 14; x.strokeStyle = 'rgba(20,4,2,0.85)'; x.strokeText(txt, 256, 100);
        const gr = x.createLinearGradient(0, 30, 0, 170); gr.addColorStop(0, '#ffd2a0'); gr.addColorStop(0.5, '#ff4a1c'); gr.addColorStop(1, '#a80c06');
        x.shadowColor = 'rgba(255,40,10,0.9)'; x.shadowBlur = 24; x.fillStyle = gr; x.fillText(txt, 256, 100);
        this.cdTex.needsUpdate = true;
      }
      // pulses faster as time runs out
      const rate = 2 + Math.max(0, 10 - cd) * 0.5, pulse = 1 + 0.08 * Math.max(0, Math.sin((this._cdP = (this._cdP || 0) + rdt * rate * Math.PI * 2)));
      this.cd.scale.setScalar(pulse); this.cd.material.opacity = (0.8 + 0.2 * pulse) * (1 - this.endK);
    } else this.cd.visible = false;
    // end card: fade the gameplay HUD out (score/ammo panel, crosshair, boss bar, markers); subtitles stay
    this.endK += ((this.endCardOn ? 1 : 0) - this.endK) * Math.min(1, rdt * 6);
    const hk = 1 - this.endK, on = hk > 0.02;
    this.scorePanel.material.opacity = hk; this.scorePanel.visible = on && !this.vr;
    this._updateWrist(rdt, camPos, hk);
    this.cross.material.opacity = hk; this.cross.visible = on && !this.vr;
    if (!on) { this.boss.visible = false; this.cd.visible = false; this.marker.material.opacity = 0; this.warn.material.opacity = 0; this.obj.material.opacity = 0; this.wp.visible = false; }
  }
}
