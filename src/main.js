import * as THREE from 'three';
import '@fontsource/anton/400.css';
import '@fontsource/oswald/500.css';
import '@fontsource/oswald/700.css';
import { patchFog, createSky, createEnvironment, createSunFlare, createLights, updateSun, updateFogView, FOG_AWAY, SUN_DIR, heartShared, setLook } from './atmosphere.js';
import { buildAtlas } from './particles.js';
import { FX } from './fx.js';
import { HUD } from './hud.js';
import { SoundBus } from './soundbus.js';
import { seed } from './rng.js';
import { settings, setSetting } from './settings.js';
import { LEVELS, levelById, findLevel, loadLevel } from './levels/index.js';

// =====================================================================================
//  REDLINE boot: Bayhem's engine (renderer, atmosphere, FX, HUD, audio) + one level module.
//  ?level=<id>, ?beat=<name>, ?capture (screenshots), ?demo (autopilot), ?noauto.
// =====================================================================================
patchFog();
setLook(new URLSearchParams(location.search).get('look') === 'gold' ? 'gold' : 'steel');
const params = new URLSearchParams(location.search);
const CAPTURE = params.has('capture');
const TRAILER = params.has('trailer');
const SANDBOX = params.has('sandbox');
const AUTO = !SANDBOX && !params.has('noauto') && (CAPTURE || params.has('demo') || TRAILER);
const flags = { CAPTURE, TRAILER, SANDBOX, AUTO };
seed(parseInt(params.get('seed') || '1337', 10));
const LEVEL_ID = (findLevel(params.get('level')) || LEVELS[0]).id;
document.title = 'REDLINE';

async function boot() {
  const ui = CAPTURE ? null : buildStartScreen();
  await Promise.all([document.fonts.load('400 64px Anton'), document.fonts.load('700 64px Oswald'), document.fonts.load('500 64px Oswald')]).catch(() => {});
  const isQuest = /OculusBrowser|Quest/i.test(navigator.userAgent);
  const lite = isQuest || params.get('lite') === '1';
  const quality = lite ? 'quest' : 'high';
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: CAPTURE });
  renderer.setPixelRatio(CAPTURE ? 1 : Math.min(devicePixelRatio, isQuest ? 1 : 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !params.has('noshadow');
  renderer.shadowMap.type = lite ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  renderer.xr.setFoveation(1);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG_AWAY.clone(), 40, 900);
  const camera = new THREE.PerspectiveCamera(CAPTURE ? 70 : 72, innerWidth / innerHeight, 0.03, 4000);
  const rig = new THREE.Group(); scene.add(rig); rig.add(camera);
  camera.position.set(0, 1.65, 0);

  const sky = createSky(); scene.add(sky);
  sky.material.uniforms.heartGrade = { value: heartShared };
  const flare = createSunFlare(); scene.add(flare); flare.visible = params.get('look') === 'gold'; // overcast: no sun to flare
  const { sun, hemi } = createLights(scene, lite ? 1024 : 2048);
  const atlas = buildAtlas(renderer);
  const fx = new FX(scene, atlas, scene.fog, quality);
  const hud = new HUD(scene, camera);
  hud.setAspect(innerWidth / innerHeight);
  const audio = new SoundBus(CAPTURE);
  const E = { scene, renderer, camera, rig, sky, flare, sun, hemi, atlas, fx, hud, audio, params, quality, flags, isQuest: lite };

  const levelMod = await loadLevel(LEVEL_ID);
  const L = await levelMod.create(E);
  scene.environment = createEnvironment(renderer);
  scene.environmentIntensity = L.environmentIntensity ?? 0.8;
  const { game, player } = L;
  Object.assign(window, { __renderer: renderer, __scene: scene, __hud: hud, __game: game, __fx: fx, __player: player, __THREE: THREE, __level: L, __audio: audio });
  if (params.has('yaw')) { player.yaw = parseFloat(params.get('yaw')) * Math.PI / 180; player.pitch = parseFloat(params.get('pitch') || '0') * Math.PI / 180; }

  if (L.warm) { L.warm.position.set(rig.position.x, -60, rig.position.z); scene.add(L.warm); }
  renderer.compile(scene, camera);
  if (L.warm) scene.remove(L.warm);

  const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), up = new THREE.Vector3(), q = new THREE.Quaternion();
  let started = false, ended = false, videoTime = 0, lastExp = -1;
  const start = () => { started = true; L.start(); };

  function frame(rdt, noRender = false) {
    videoTime += rdt; audio.t = videoTime;
    const steps = rdt > 1 / 45 ? 2 : 1;
    for (let i = 0; i < steps; i++) L.step(rdt / steps, started);
    camera.updateWorldMatrix(true, false);
    camera.getWorldPosition(tmp);
    game.headPos.copy(tmp);
    hud.update(rdt, game, tmp);
    L.frame?.(rdt, started, tmp);
    camera.getWorldDirection(fwd); up.set(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(q));
    audio.setListener(tmp, fwd, up);
    audio.update(rdt);
    if (game.lastExplosionT > lastExp) { lastExp = game.lastExplosionT; player.shake = Math.min(1.5, player.shake + (game.lastExplosionShake ?? 0.8)); }
    sky.position.copy(tmp);
    sky.material.uniforms.time.value = videoTime;
    sky.material.uniforms.sunDir.value.copy(SUN_DIR);
    flare.position.copy(tmp).addScaledVector(SUN_DIR, 2000);
    updateSun(sun, rig.position);
    updateFogView(camera);
    if (!noRender) renderer.render(scene, camera);
    if (started && !ended && (L.director?.done || L.dead) && !CAPTURE) { ended = true; setTimeout(() => showEndScreen(renderer, hud, L), L.dead ? 3200 : 2500); }
  }
  window.__L = L;
  window.__step = (dt, noRender) => frame(dt, noRender);
  window.__state = () => ({ t: +videoTime.toFixed(2), level: LEVEL_ID, ...L.state() });
  if (CAPTURE) { start(); window.__ready = true; return; }
  window.__ready = true;

  let last = performance.now();
  const cv = renderer.domElement; let fitW = -1, fitH = -1;
  const fit = () => {
    if (renderer.xr.isPresenting) return;
    const w = cv.clientWidth || innerWidth, h = cv.clientHeight || innerHeight;
    if (w === fitW && h === fitH) return; fitW = w; fitH = h;
    camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false); hud.setAspect(camera.aspect);
  };
  fit();
  renderer.setAnimationLoop(() => { const n = performance.now(); const rdt = Math.min(1 / 20, (n - last) / 1000); last = n; fit(); frame(rdt); });
  addEventListener('resize', fit);
  if (AUTO) { ui?.remove(); const kick = async () => { removeEventListener('pointerdown', kick); await audio.init(); }; addEventListener('pointerdown', kick); start(); return; }
  const go = async (vr) => {
    try {
      const sessionP = vr ? navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] }) : null;
      await audio.init();
      audio.play('ui_select', {});
      if (vr) {
        const session = await sessionP;
        renderer.xr.setFramebufferScaleFactor(1.0);
        await renderer.xr.setSession(session);
        player.setupVR(); hud.setVR(true);
        session.addEventListener('end', () => { hud.setVR(false); player.onExitVR?.(); });
      } else renderer.domElement.requestPointerLock?.();
    } catch (e) { console.warn(e); }
    ui.remove();
    start();
  };
  ui.ready(go);
}

// ---------------- menus ----------------
const MENU_CSS = `
  #rl{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:safe center;gap:18px;z-index:10;text-align:center;padding:16px;overflow:auto;
    background:radial-gradient(ellipse at 50% 60%, rgba(200,10,10,0.22), rgba(8,2,2,0.9) 70%)}
  #rl > :first-child{margin-top:auto} #rl > :last-child{margin-bottom:auto}
  #rl h1{font:400 clamp(64px,13vw,180px)/0.9 Anton,Impact,sans-serif;margin:0;letter-spacing:0.04em;font-style:italic;
    background:linear-gradient(#fff 0%,#ffd0c8 40%,#5a0a06 50%,#ff3a22 58%,#ffe6e0 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
    filter:drop-shadow(0 0 26px rgba(255,30,10,0.75)) drop-shadow(0 4px 0 #1a0402)}
  #rl .ecg{width:min(720px,90vw);height:70px}
  #rl .ecg path{fill:none;stroke:#ff2a1a;stroke-width:3;filter:drop-shadow(0 0 6px #ff2a1a);stroke-dasharray:1400;stroke-dashoffset:1400;animation:ecg 1.6s linear infinite}
  @keyframes ecg{to{stroke-dashoffset:0}}
  #rl .lv{box-sizing:border-box;width:min(560px,92vw);text-align:left;padding:14px 20px;border-left:4px solid #ff3a22;background:linear-gradient(135deg,rgba(50,8,6,0.85),rgba(12,3,3,0.85))}
  #rl .lv .n{font:400 15px Anton,Impact,sans-serif;letter-spacing:0.2em;color:#ff5a3a}
  #rl .lv .t{font:400 38px/1.05 Anton,Impact,sans-serif;letter-spacing:0.04em;color:#fff1ec;margin:2px 0 4px}
  #rl .lv .g{font:700 12px Oswald,sans-serif;letter-spacing:0.22em;color:#ffc0b0}
  #rl .lv .b{font:500 14px/1.5 Oswald,sans-serif;color:#d9a99a;margin-top:6px}
  #rl .row{display:flex;gap:14px;flex-wrap:wrap;justify-content:center}
  #rl button.go{font:400 22px Anton,Impact,sans-serif;letter-spacing:0.08em;padding:14px 30px;border-radius:3px;border:2px solid #ff5a3a;
    background:linear-gradient(#ff3a22,#a00c06);color:#fff6f2;cursor:pointer;box-shadow:0 0 24px rgba(255,40,20,0.45);min-width:200px}
  #rl button.go:disabled{opacity:0.35;cursor:default;box-shadow:none}
  #rl button.alt{background:rgba(20,4,4,0.6)}
  #rl button.opt{all:unset;cursor:pointer;font:700 14px Oswald,sans-serif;letter-spacing:0.18em;color:#d9a99a;padding:8px 16px;border:1px solid rgba(255,90,60,0.35);background:rgba(20,4,4,0.5)}
  #rl small{font:500 13px Oswald,sans-serif;color:#d9a99a;letter-spacing:0.06em;max-width:680px;line-height:1.7}
  #rl small b{color:#ffd0c0;font-weight:700}`;
const ECG = 'M0 40 L180 40 L200 36 L215 40 L240 40 L252 10 L262 66 L272 30 L282 40 L330 40 L350 32 L372 40 L520 40 L532 12 L542 64 L552 32 L562 40 L610 40 L628 34 L650 40 L720 40';

function buildStartScreen() {
  const lv = levelById(LEVEL_ID);
  const d = document.createElement('div');
  d.innerHTML = `<style>${MENU_CSS}</style>
  <div id="rl">
    <h1>REDLINE</h1>
    <svg class="ecg" viewBox="0 0 720 70"><path d="${ECG}"/></svg>
    <div class="lv"><div class="n">LEVEL ${lv.num}</div><div class="t">${lv.title}</div><div class="g">${lv.tagline}</div><div class="b">${lv.blurb}</div></div>
    <div class="row"><button id="vr" class="go" disabled>LOADING…</button><button id="play" class="go alt" disabled>LOADING…</button></div>
    <div class="row"><button id="comfort" class="opt"></button></div>
    <small>Your heart runs the implant. <b>Under 60 BPM it shuts you down.</b> Every kill, punch, throw, near miss and explosion pushes it up. Hit 200 for OVERDRIVE.<br>
    <b>VR:</b> grip = grab (point at a gun and grip to pull it to you), let go mid-swing = throw, trigger = fire, swing an empty fist = punch (punch a red drum to send it flying), A/X = dash, duck while running = slide, run at low cover = vault, left stick = move, right stick = turn.<br>
    <b>Desktop:</b> mouse = aim, left / right click = right / left gun, E = grab, Q = throw, F = punch (lunges at goons, punts drums), C / Ctrl = slide, Space = dash, Shift = sprint, run at a barrier to vault. Guns never reload: empty it, throw it, take the next one.</small>
  </div>`;
  document.body.appendChild(d);
  const cb = d.querySelector('#comfort');
  const draw = () => { cb.textContent = `COMFORT VIGNETTE: ${settings.comfortVignette ? 'ON' : 'OFF'}`; };
  draw(); cb.onclick = () => { setSetting('comfortVignette', !settings.comfortVignette); draw(); };
  return {
    ready(go) {
      const vrB = d.querySelector('#vr'), pB = d.querySelector('#play');
      pB.disabled = false; pB.textContent = 'PLAY ON DESKTOP'; pB.onclick = () => go(false);
      if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then((ok) => { vrB.disabled = !ok; vrB.textContent = ok ? 'ENTER VR' : 'VR NOT AVAILABLE'; if (ok) vrB.onclick = () => go(true); }).catch(() => { vrB.textContent = 'VR NOT AVAILABLE'; });
      else vrB.textContent = 'VR NOT AVAILABLE';
    },
    remove() { d.remove(); },
  };
}

function showEndScreen(renderer, hud, L) {
  hud?.endCard(true);
  const s = renderer.xr.getSession?.(); if (s) s.end().catch(() => {});
  document.exitPointerLock?.();
  const d = document.createElement('div');
  d.innerHTML = `<style>${MENU_CSS} #rl{background:radial-gradient(ellipse at 50% 60%, rgba(200,10,10,0.12), rgba(8,2,2,0.6) 72%)}</style>
  <div id="rl"><div class="row"><button class="go" id="again">${L.dead ? 'TRY AGAIN' : 'PLAY AGAIN'}</button>${L.dead && L.checkpoint ? `<button class="go alt" id="cp">FROM CHECKPOINT</button>` : ''}</div></div>`;
  document.body.appendChild(d);
  d.querySelector('#again').onclick = () => { const u = new URL(location.href); u.searchParams.delete('beat'); location.href = u.toString(); };
  d.querySelector('#cp')?.addEventListener('click', () => { const u = new URL(location.href); u.searchParams.set('beat', L.checkpoint); location.href = u.toString(); });
}

boot();
