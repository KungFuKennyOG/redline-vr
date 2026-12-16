import * as THREE from 'three';
import { Arena, BRIDGE } from './arena.js';
import { RedGame } from './game.js';
import { SetPieces } from './setpieces.js';
import { Director } from './director.js';
import { Auto } from './auto.js';
import { Player } from './player.js';
import { Monitor } from './monitor.js';
import { Locomotion } from '../../locomotion.js';
import { warmupGunmen, Gunman } from '../../characters.js';
import { initMaterials, MAT } from '../../vehicles.js';
import { applyDusk, setSunElevation } from '../../atmosphere.js';

// LEVEL 1: "CODE BLUE". Meridian Medical, golden hour: skybridge -> stair tower -> top deck of the
// parking structure -> down the hoist cable to the roof across the street.
export async function create(E) {
  const { scene, fx, hud, audio, rig, camera, params, flags } = E;
  initMaterials();
  // low sun over the north-west (you look into it crossing the deck), set before the env map bakes
  setSunElevation(9, new THREE.Vector3(-0.55, 0, -1));
  applyDusk(0.1, { sun: E.sun, hemi: E.hemi, fog: scene.fog, renderer: E.renderer });
  scene.fog.near = 60; scene.fog.far = 1100;
  fx.heat = 0.85; fx.fireHue = 1; fx.smokeMul = 1.2;
  fx.debrisMesh.material = new THREE.MeshStandardMaterial({ color: 0x4a423c, roughness: 0.55, metalness: 0.55, emissive: 0x5a1a04, emissiveIntensity: 0.22 });
  const world = await new Arena(E).build();
  const game = new RedGame(E, world);
  const setp = new SetPieces(game);
  game.setpieces = setp;
  const player = new Player(game, camera, rig, renderer(E), { auto: flags.AUTO, yaw: -Math.PI / 2 });
  player.yaw = -Math.PI / 2; player.pitch = -0.08;
  game.player = player;
  game.onHaptic = (i, ms) => player.pulse(i, ms);
  world.near = () => game.headPos;
  const loco = new Locomotion(rig, world.col, { walk: 3.2, sprint: 5.4 });
  player.enableLocomotion(loco);
  rig.position.set(BRIDGE.x0 + 3.9, 0, BRIDGE.z - 0.1);
  if (params.has('px')) rig.position.set(+params.get('px'), +(params.get('py') || 0), +params.get('pz'));
  const auto = flags.AUTO ? new Auto(game, player) : null;
  game.auto = auto;
  if (auto) { player.autoState.idleW = 4.5; game.heart.drainMul = 0.5; }
  if (flags.TRAILER || flags.CAPTURE) game.god = params.has('mortal') ? false : true;
  const monitor = new Monitor(hud);

  // warm-up set: every material that can appear mid-fight, compiled up front
  const warm = new THREE.Group();
  warm.add(warmupGunmen());
  const gm = new Gunman({ pose: 'ground', seed: 3 }); warm.add(gm.root);
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  for (const m of Object.values(MAT)) for (const mm of [].concat(m)) warm.add(new THREE.Mesh(box, mm));
  game.pickups.warm(warm);

  const ctx = { groundAt: (x, z) => world.fastGround(x, z), onCasing: (c) => audio.play('casing', { x: c.x, y: c.y, z: c.z, volume: 0.3 }) };
  let director = null;
  const L = {
    game, player, warm, world, setp, dead: false, checkpoint: null,
    environmentIntensity: 0.85,
    get director() { return director; },
    start() { if (!flags.SANDBOX) director = new Director(game, hud, audio, setp, auto, flags.TRAILER || flags.CAPTURE, L); else { game.heart.enabled = true; } },
    step(sdt, started) {
      const dt = game.update(sdt);
      if (auto && started) auto.update(dt);
      player.update(sdt, started ? dt : 0);
      fx.update(dt, 0, ctx);
      if (director) director.update(dt);
      else game.events.length = 0;
    },
    frame(rdt, started) {
      if (started) audio.setLoop('city', { volume: 0.5 });
      monitor.update(rdt, game.heart, player, game.score);
      // the vignettes the heart drives: flatlining closes in grey, overdrive flashes
      if (director?.cur?.name !== 'wake') hud.white.material.opacity = Math.max(0, hud.white.material.opacity - rdt * 2.2);
      if (game.flashRed > 0) game.flashRed = Math.max(0, game.flashRed - rdt * 2);
    },
    ammoText() { return ''; },
    state() {
      const hd = player.hands.map(h => h.held ? (h.held.kind === 'gun' ? `${h.held.type}:${h.held.gun.ammo}` : h.held.kind) : '-').join(',');
      return { step: director?.cur?.name, done: director?.done, dead: L.dead, score: game.score, kills: game.kills, alive: game.enemiesAlive(), x: +rig.position.x.toFixed(2), y: +rig.position.y.toFixed(2), z: +rig.position.z.toFixed(2), hp: Math.round(game.hp), bpm: Math.round(game.heart.bpm), band: game.heart.band, hands: hd, heli: setp.heli ? `${setp.heli.mode}:${setp.heli.phase}:${Math.round(setp.heli.hp)}` : null, suv: setp.suv?.phase ?? null, zip: setp.zip.state };
    },
  };
  game.onDeath = (cause) => {
    L.dead = true;
    audio.play('flatline', { volume: 1 });
    hud.subtitle('DOC', cause === 'flatline' ? 'No no no — stay with me! ...Flatline.' : 'You\'re hit — stay with me! ...Damn it.', 3);
    hud.objective(cause === 'flatline' ? 'FLATLINED' : 'CODE BLUE', 4);
    const fade = () => { hud.black.material.opacity = Math.min(1, hud.black.material.opacity + 0.02); if (hud.black.material.opacity < 1) requestAnimationFrame(fade); };
    setTimeout(fade, 900);
  };
  game.onOverdrive = (on) => {
    if (on) { audio.play('overdrive', { volume: 1 }); hud.white.material.opacity = 0.5; game.callout('OVERDRIVE', game.headPos.clone().add(game.playerFwd.clone().multiplyScalar(4)).setY(game.headPos.y + 0.6), 'big'); player.pulse(1, 300); }
  };
  return L;
}
function renderer(E) { return E.renderer; }
