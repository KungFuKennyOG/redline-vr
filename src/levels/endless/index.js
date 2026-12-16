import * as THREE from 'three';
import { RedGame } from '../redline/game.js';
import { Auto } from '../redline/auto.js';
import { Player } from '../redline/player.js';
import { Monitor } from '../redline/monitor.js';
import { Heart } from '../redline/heart.js';
import { Locomotion } from '../../locomotion.js';
import { warmupGunmen, Gunman } from '../../characters.js';
import { initMaterials, MAT } from '../../vehicles.js';
import { applyDusk, setSunElevation, setLook } from '../../atmosphere.js';
import { Run } from './run.js';
import { buildWorld, WORLD_IDS, preloadWorlds } from './worlds.js';

// ENDLESS: every door opens in another country at another hour. One room, one set piece, next door.
// The heart never stops draining, so you never stop moving. Die, and you are back at door one in a second.
export async function create(E) {
  await preloadWorlds();
  const { scene, fx, hud, audio, rig, camera, params, flags } = E;
  initMaterials();
  setLook('steel');
  setSunElevation(50, new THREE.Vector3(-0.5, 0, 0.8));
  applyDusk(0.1, { sun: E.sun, hemi: E.hemi, fog: scene.fog, renderer: E.renderer });
  fx.heat = 0.85; fx.fireHue = 1; fx.smokeMul = 1.2;
  fx.debrisMesh.material = new THREE.MeshStandardMaterial({ color: 0x4a423c, roughness: 0.55, metalness: 0.55, emissive: 0x5a1a04, emissiveIntensity: 0.22 });
  const seed0 = params.has('seed') ? +params.get('seed') : (flags.CAPTURE || flags.AUTO ? 7 : Math.floor(Math.random() * 1e6));
  const first = params.get('world') && WORLD_IDS.includes(params.get('world')) ? params.get('world') : null;
  const run = new Run(E, seed0, first);
  const world = run.buildFirst();
  const game = new RedGame(E, world);
  game.setpieces = run; run.game = game;
  const player = new Player(game, camera, rig, E.renderer, { auto: flags.AUTO, yaw: 0 });
  player.yaw = 0; player.pitch = -0.04;
  game.player = player;
  game.onHaptic = (i, ms) => player.pulse(i, ms);
  const loco = new Locomotion(rig, world.col, { walk: 3.4, sprint: 5.8 });
  player.enableLocomotion(loco);
  rig.position.set(0, 0, 2.0);
  const auto = flags.AUTO ? new Auto(game, player) : null;
  game.auto = auto;
  if (auto) { player.autoState.idleW = 4.5; }
  if (flags.TRAILER || flags.CAPTURE) game.god = params.has('mortal') ? false : true;
  const monitor = new Monitor(hud);
  run.attach({ game, player, loco, auto, monitor });

  // warm-up: every material that can show up mid-fight, in every world
  const warm = new THREE.Group();
  warm.add(warmupGunmen());
  const gm = new Gunman({ pose: 'ground', seed: 3 }); warm.add(gm.root);
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  for (const m of Object.values(MAT)) for (const mm of [].concat(m)) warm.add(new THREE.Mesh(box, mm));
  game.pickups.warm(warm);

  const ctx = { groundAt: (x, z) => game.world.fastGround(x, z), onCasing: (c) => audio.play('casing', { x: c.x, y: c.y, z: c.z, volume: 0.3 }) };
  let started = false;
  const L = {
    game, player, warm, run, dead: false, checkpoint: null,
    environmentIntensity: 0.85,
    get director() { return null; },
    start() { started = true; run.start(); },
    step(sdt, st) {
      const dt = game.update(sdt);
      if (auto && st) auto.update(dt);
      player.update(sdt, st ? dt : 0);
      fx.update(dt, 0, ctx);
      if (started) run.step(dt, sdt);
      game.events.length = 0;
    },
    frame(rdt, st) {
      if (st) audio.setLoop('city', { volume: 0.4 });
      monitor.update(rdt, game.heart, player, game.score);
      hud.white.material.opacity = Math.max(0, hud.white.material.opacity - rdt * 2.2);
      if (game.flashRed > 0) game.flashRed = Math.max(0, game.flashRed - rdt * 2);
      run.frame(rdt);
    },
    ammoText() { return ''; },
    state() {
      const hd = player.hands.map(h => h.held ? (h.held.kind === 'gun' ? `${h.held.type}:${h.held.gun.ammo}` : h.held.kind) : '-').join(',');
      return { step: `${run.depth + 1}:${run.kit.meta.id}:${run.phase}`, sp: run.sp?.phase ?? null, done: false, dead: game.heart.dead, runs: run.runs, score: game.score, kills: game.kills, alive: game.enemiesAlive(), x: +rig.position.x.toFixed(2), y: +rig.position.y.toFixed(2), z: +rig.position.z.toFixed(2), hp: Math.round(game.hp), bpm: Math.round(game.heart.bpm), band: game.heart.band, hands: hd };
    },
  };
  game.onDeath = (cause) => run.onDeath(cause);
  game.onOverdrive = (on) => {
    if (on) { audio.play('overdrive', { volume: 1 }); hud.white.material.opacity = 0.5; game.callout('OVERDRIVE', game.headPos.clone().add(game.playerFwd.clone().multiplyScalar(4)).setY(game.headPos.y + 0.6), 'big'); player.pulse(1, 300); }
  };
  game.newHeart = () => { const h = new Heart(game); h.enabled = true; return h; };
  return L;
}
