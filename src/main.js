import * as THREE from 'three';
import '@fontsource/anton/400.css'; // world signage only (shop signs, plates)
import '@fontsource/oswald/500.css';
import '@fontsource/oswald/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800-italic.css';
import '@fontsource/barlow-condensed/900-italic.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/ibm-plex-mono/700.css';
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
  await Promise.all(['400 64px Anton', '700 64px Oswald', '600 64px "Barlow Condensed"', '700 64px "Barlow Condensed"', 'italic 800 64px "Barlow Condensed"', 'italic 900 64px "Barlow Condensed"', '600 32px "IBM Plex Mono"', '700 32px "IBM Plex Mono"'].map((f) => document.fonts.load(f))).catch(() => {});
  await document.fonts.load('700 64px Oswald', 'НОРИЛЬСК ГАСТРОНОМ ёЁ № —').catch(() => {}); // the Cyrillic subset, for sign textures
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
  #rl{--red:#ff1e2d;--ink:#0b0b0c;--paper:#f3f2ee;position:fixed;inset:0;z-index:10;overflow:auto;color:var(--paper);
    display:grid;grid-template-rows:auto 1fr auto;font:600 13px/1.6 "IBM Plex Mono",monospace;letter-spacing:0.04em;
    background:linear-gradient(90deg,rgba(11,11,12,0.94) 0%,rgba(11,11,12,0.8) 52%,rgba(11,11,12,0.35) 100%)}
  #rl .bar{background:var(--ink);display:flex;justify-content:space-between;gap:16px;padding:14px clamp(16px,5vw,64px);font-weight:700;text-transform:uppercase}
  #rl .bar i{font-style:normal;color:var(--red);animation:rec 1s steps(2) infinite} @keyframes rec{50%{opacity:0.15}}
  #rl .mid{align-self:center;padding:8px clamp(16px,5vw,64px);max-width:860px;text-align:left}
  #rl h1{font:italic 900 clamp(88px,19vw,250px)/0.78 "Barlow Condensed",Impact,sans-serif;margin:0 0 0 -0.03em;letter-spacing:-0.01em;color:#fff;position:relative;display:inline-block}
  #rl h1::after{content:"";position:absolute;left:-100vw;right:-6%;top:54%;height:0.055em;background:var(--red);transform:skewY(-1.2deg);animation:line 0.5s cubic-bezier(.2,.9,.2,1) both}
  @keyframes line{from{right:100%}}
  #rl .lv{margin:26px 0 22px;display:grid;grid-template-columns:auto 1fr;column-gap:18px;align-items:start}
  #rl .lv .n{grid-row:span 3;font:italic 900 92px/0.8 "Barlow Condensed",sans-serif;color:var(--ink);background:var(--paper);padding:10px 18px 14px 12px;transform:skewX(-6deg)}
  #rl .lv .t{font:italic 900 46px/0.95 "Barlow Condensed",sans-serif;text-transform:uppercase}
  #rl .lv .g{color:var(--red);font-weight:700;margin:5px 0 4px}
  #rl .lv .b{font:600 17px/1.35 "Barlow Condensed",sans-serif;letter-spacing:0.02em;color:#c9c8c4;max-width:560px}
  #rl .row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
  #rl button.go{all:unset;box-sizing:border-box;cursor:pointer;font:italic 900 30px/1 "Barlow Condensed",sans-serif;letter-spacing:0.03em;padding:14px 34px 15px;
    background:var(--red);color:#fff;transform:skewX(-8deg);box-shadow:7px 7px 0 var(--ink);min-width:190px;text-align:center}
  #rl button.go:hover:not(:disabled){background:#fff;color:var(--ink);box-shadow:7px 7px 0 var(--red)}
  #rl button.go:disabled{opacity:0.35;cursor:default}
  #rl button.alt{background:var(--paper);color:var(--ink)}
  #rl button.opt{all:unset;cursor:pointer;font:700 12px "IBM Plex Mono",monospace;letter-spacing:0.08em;color:#c9c8c4;padding:8px 12px;border:1px solid rgba(255,255,255,0.3)}
  #rl .keys{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:4px 40px;padding:14px clamp(16px,5vw,64px) 18px;border-top:1px solid rgba(255,255,255,0.18);color:#a9a8a4;font-size:12px;background:rgba(11,11,12,0.6)}
  #rl .keys b{color:#fff;font-weight:700} #rl .keys em{font-style:normal;color:var(--red);font-weight:700}`;

function buildStartScreen() {
  const lv = levelById(LEVEL_ID);
  let best = 0; try { best = (JSON.parse(localStorage.getItem('redline.best') || 'null')?.rooms ?? -1) + 1; } catch { /* private mode */ }
  const d = document.createElement('div');
  d.innerHTML = `<style>${MENU_CSS}</style>
  <div id="rl">
    <div class="bar"><span><i>●</i> REC &nbsp;SUBJECT 01</span><span>${best ? 'BEST RUN: DOOR ' + String(best).padStart(2, '0') : 'NO PULSE ON FILE'}</span></div>
    <div class="mid">
      <h1>REDLINE</h1>
      <div class="lv"><div class="n">${lv.num}</div><div class="t">${lv.title}</div><div class="g">${lv.tagline}</div><div class="b">${lv.blurb}</div></div>
      <div class="row"><button id="vr" class="go" disabled>LOADING…</button><button id="play" class="go alt" disabled>LOADING…</button><button id="comfort" class="opt"></button></div>
    </div>
    <div class="keys">
      <div><em>RULE 1</em> &nbsp;Under <b>60 BPM</b> your heart stops. Kills, punches, throws and near misses push it up. <b>200 = OVERDRIVE.</b></div>
      <div><em>RULE 2</em> &nbsp;Guns never reload. Empty it, <b>throw it</b>, take the next one.</div>
      <div><em>VR</em> &nbsp;<b>grip</b> grab / pull a gun to you · <b>trigger</b> fire · let go mid-swing to <b>throw</b> · swing a fist to <b>punch</b> · <b>A/X</b> dash · duck while running to <b>slide</b> · run at an edge to <b>leap</b></div>
      <div><em>DESKTOP</em> &nbsp;<b>LMB/RMB</b> right / left gun · <b>E</b> grab · <b>Q</b> throw · <b>F</b> punch · <b>C</b> slide · <b>Space</b> dash · <b>Shift</b> sprint · run at an edge to <b>leap</b></div>
    </div>
  </div>`;
  document.body.appendChild(d);
  const cb = d.querySelector('#comfort');
  const draw = () => { cb.textContent = `COMFORT VIGNETTE: ${settings.comfortVignette ? 'ON' : 'OFF'}`; };
  draw(); cb.onclick = () => { setSetting('comfortVignette', !settings.comfortVignette); draw(); };
  return {
    ready(go) {
      const vrB = d.querySelector('#vr'), pB = d.querySelector('#play');
      pB.disabled = false; pB.textContent = 'PLAY ON DESKTOP'; pB.onclick = () => go(false);
      if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then((ok) => { vrB.disabled = !ok; vrB.textContent = ok ? 'ENTER VR' : 'NO HEADSET'; if (ok) vrB.onclick = () => go(true); }).catch(() => { vrB.textContent = 'NO HEADSET'; });
      else vrB.textContent = 'NO HEADSET';
    },
    remove() { d.remove(); },
  };
}

function showEndScreen(renderer, hud, L) {
  hud?.endCard(true);
  const s = renderer.xr.getSession?.(); if (s) s.end().catch(() => {});
  document.exitPointerLock?.();
  const d = document.createElement('div');
  d.innerHTML = `<style>${MENU_CSS} #rl{background:rgba(11,11,12,0.6);place-items:center;grid-template-rows:1fr}</style>
  <div id="rl"><div class="row"><button class="go" id="again">${L.dead ? 'TRY AGAIN' : 'PLAY AGAIN'}</button>${L.dead && L.checkpoint ? `<button class="go alt" id="cp">FROM CHECKPOINT</button>` : ''}</div></div>`;
  document.body.appendChild(d);
  d.querySelector('#again').onclick = () => { const u = new URL(location.href); u.searchParams.delete('beat'); location.href = u.toString(); };
  d.querySelector('#cp')?.addEventListener('click', () => { const u = new URL(location.href); u.searchParams.set('beat', L.checkpoint); location.href = u.toString(); });
}

boot();
