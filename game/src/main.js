// STEEL DECK — Carrier Ops. Bootstrap and the game loop: title screen, catapult
// launch, the course, the trap. ?auto=1 flies the whole sortie with the
// autopilot and reports RESULT in the title; ?shot=cover|ring|landing|win
// stages one frozen frame for a screenshot.
import { MODES, STEP } from './config.js';
import { freshJet, stepJet, trapBreakdown, PHASE, startCatapult } from './jet.js';
import { makeRings } from './sea.js';
import { makePilot } from './pilot.js';
import { buildScene } from './render.js';
import { makeAudio } from './audio.js';
import { makeHud } from './hud.js';
import { makeInput } from './input.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
let modeKey = MODES[params.get('mode')] ? params.get('mode') : 'run';
const auto = params.get('auto') === '1';
const go = params.get('go') === '1'; // skip the title, launch straight into the sortie (manual control)
const shotName = params.get('shot') || '';

let mode = MODES[modeKey];
let rings = makeRings(seed, mode.rings, mode.ringRadius);
let jet = freshJet(mode);
const scene = buildScene(seed);
scene.setRings(rings);
// ?tier=3840 locks the render tier (hi-res screenshot capture): the
// adaptive scaler is disabled and frames render at that width, then the
// page screenshot downscales them. Normal play never passes it.
const tierParam = Number(params.get('tier') || 0);
if (tierParam) scene.setTier(tierParam, true);
// The canvas goes in FIRST, under the HUD and the screens: appended last it
// would paint over the whole HUD and the win screen.
document.body.insertBefore(scene.renderer.domElement, document.body.firstChild);
scene.renderer.domElement.id = 'scene';

const audio = makeAudio();
const hud = makeHud(mode.name);
const pilot = makePilot();
let paused = false;
let muted = false;
let musicOn = true;
let resultReported = false;

const input = makeInput(
  () => togglePause(),
  () => toggleMute(),
);

// Pause toggle, shared by Esc and the on-screen pause button: only while the
// sortie is actually flying (title / trapped / crashed screens ignore it).
function togglePause() {
  if (jet.phase === PHASE.CATAPULT || jet.phase === PHASE.FLYING || jet.phase === PHASE.APPROACH || jet.phase === PHASE.BOLTER) {
    paused = !paused;
    hud.show(paused ? 'pause' : null);
    if (paused) document.getElementById('btn-resume').focus();
    else hud.hideAll();
  }
}

// Best sortie, shown on the title screen. localStorage only — display-only,
// and guarded: a sandbox that blocks storage just hides the line.
const BEST_KEY = 'steeldeck-best';
function loadBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function saveBest(total, modeName) {
  try {
    const prev = loadBest();
    if (!prev || total > prev.total) localStorage.setItem(BEST_KEY, JSON.stringify({ total, mode: modeName }));
  } catch { /* storage unavailable: best score is display-only */ }
}
function refreshBestLine() {
  const best = loadBest();
  const line = document.getElementById('best-line');
  if (best) {
    line.classList.remove('hidden');
    document.getElementById('best-score').textContent = `${best.total.toLocaleString('en-US')} · ${best.mode}`;
  } else {
    line.classList.add('hidden');
  }
}

// Mute, persisted across visits (the game's own localStorage key —
// display-only, guarded like the best score).
const MUTE_KEY = 'steeldeck-muted';
const MUSIC_KEY = 'steeldeck-music';
function setMusic(m) {
  musicOn = m;
  audio.setMusicOn(m);
  try { localStorage.setItem(MUSIC_KEY, m ? '1' : '0'); } catch { /* ignore */ }
  const btn = document.getElementById('btn-music');
  if (btn) {
    btn.textContent = m ? 'MUSIC: ON' : 'MUSIC: OFF';
    btn.setAttribute('aria-pressed', String(m));
  }
}
function toggleMusic() {
  setMusic(!musicOn);
}
function setMuted(m) {
  muted = m;
  audio.setMuted(m);
  try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* ignore */ }
  const btn = document.getElementById('btn-sound');
  if (btn) {
    btn.textContent = m ? 'SOUND: OFF' : 'SOUND: ON';
    btn.setAttribute('aria-pressed', String(m));
  }
  const touchBtn = document.getElementById('btn-touch-mute');
  if (touchBtn) {
    touchBtn.textContent = m ? 'SND OFF' : 'SND ON';
    touchBtn.setAttribute('aria-pressed', String(m));
  }
}
function toggleMute() {
  setMuted(!muted);
}

// Pick a mode on the title screen, in place — no reload: rebuild the course
// and a fresh jet for the new mode, re-point the scene at the new rings.
function setMode(key) {
  if (!MODES[key] || key === modeKey) return;
  modeKey = key;
  mode = MODES[key];
  rings = makeRings(seed, mode.rings, mode.ringRadius);
  jet = freshJet(mode);
  scene.setRings(rings);
  hud.setMode(mode.name);
  document.querySelectorAll('#mode-row .mode').forEach((el) => {
    const sel = el.dataset.mode === key;
    el.classList.toggle('sel', sel);
    el.setAttribute('aria-pressed', String(sel));
  });
  const url = new URL(location.href);
  url.searchParams.set('mode', key);
  history.replaceState(null, '', url.toString());
}

function launch() {
  audio.unlock();
  audio.ambient(false);
  hud.hideAll();
  startCatapult(jet);
  audio.catapult();
  input.clear();
}

// Same page, same mode and seed, minus ?shot/?auto: `go=1` launches straight
// into the sortie, no `go` shows the title screen.
function urlWith(extra) {
  const url = new URL(location.href);
  url.searchParams.delete('shot');
  url.searchParams.delete('auto');
  url.searchParams.set('mode', modeKey);
  url.searchParams.set('seed', String(seed));
  for (const [k, v] of Object.entries(extra)) {
    if (v === null || v === undefined) url.searchParams.delete(k);
    else url.searchParams.set(k, v);
  }
  return url.toString();
}
const restartSortie = () => { location.href = urlWith({ go: '1' }); };
const backToMenu = () => { location.href = urlWith({}); };

function toggleHowto() {
  const panel = document.getElementById('howto-panel');
  const btn = document.getElementById('btn-howto');
  const open = !panel.classList.toggle('hidden');
  btn.setAttribute('aria-expanded', String(open));
}

function reportResult() {
  if (resultReported) return;
  resultReported = true;
  const bd = jet.phase === PHASE.TRAPPED ? trapBreakdown(jet) : null;
  const total = bd ? bd.total : jet.score;
  document.title = `RESULT phase=${jet.phase} score=${total} rings=${jet.ringsPassed}/${rings.length} t=${jet.time.toFixed(1)} fuel=${jet.fuel.toFixed(0)} dmg=${jet.damage.toFixed(0)} wire=${jet.trapWire || '-'} bolt=${jet.bolters}`;
  hud.setStatus(document.title);
  console.log(document.title);
}

function handleEvent(ev) {
  if (ev === 'ring') audio.ring(false);
  else if (ev === 'dead-center') audio.ring(true);
  else if (ev === 'trapped') {
    audio.trap();
    const bd = trapBreakdown(jet);
    hud.winScreen(bd.lines, bd.total, `Wire ${jet.trapWire} trap — ${jet.ringsPassed} rings, ${jet.deadCenters} dead centre, ${jet.bolters} bolter${jet.bolters === 1 ? '' : 's'}.`);
    saveBest(bd.total, mode.name);
    refreshBestLine();
    document.getElementById('btn-again').focus();
  } else if (ev === 'bolter') audio.bolter();
  else if (ev === 'bounce') audio.impact();
  else if (ev === 'crashed') {
    audio.crash();
    hud.crashScreen('CRASHED', jet.crashReason ? `Lost: ${jet.crashReason}.` : 'The sea keeps what it catches.');
    document.getElementById('btn-retry').focus();
  } else if (ev === 'timeout') {
    hud.crashScreen('OUT OF TIME', 'The clock beat the sortie.');
    document.getElementById('btn-retry').focus();
  }
  if (jet.phase === PHASE.TRAPPED || jet.phase === PHASE.CRASHED || jet.phase === PHASE.TIMEOUT) {
    reportResult();
  }
}

function stepGame(dt) {
  let ctl;
  if (auto) {
    ctl = pilot(jet, rings, jet.time);
  } else {
    ctl = input.read(dt, jet.throttle);
  }
  const ev = stepJet(jet, ctl, rings, dt);
  if (ev) handleEvent(ev);
}

// Buttons on the screens.
document.getElementById('btn-fly').addEventListener('click', launch);
document.getElementById('btn-howto').addEventListener('click', toggleHowto);
document.getElementById('btn-sound').addEventListener('click', toggleMute);
document.getElementById('btn-music').addEventListener('click', toggleMusic);
document.getElementById('btn-resume').addEventListener('click', () => {
  paused = false;
  hud.hideAll();
});
document.getElementById('btn-pause-restart').addEventListener('click', restartSortie);
document.getElementById('btn-pause-menu').addEventListener('click', backToMenu);
document.getElementById('btn-again').addEventListener('click', restartSortie);
document.getElementById('btn-retry').addEventListener('click', restartSortie);
document.getElementById('btn-win-menu').addEventListener('click', backToMenu);
document.getElementById('btn-crash-menu').addEventListener('click', backToMenu);
document.querySelectorAll('#mode-row .mode').forEach((el) => {
  el.addEventListener('click', () => setMode(el.dataset.mode));
});
// Start in the requested mode: highlight it on the title screen.
document.querySelectorAll('#mode-row .mode').forEach((el) => {
  const sel = el.dataset.mode === modeKey;
  el.classList.toggle('sel', sel);
  el.setAttribute('aria-pressed', String(sel));
});

// Menu keyboard navigation. Only while a menu screen is up — in the air the
// same keys steer the jet (input.js owns them there). Buttons also work
// natively (Tab to move, Enter/Space to press), this adds the shortcuts:
// 1/2/3 + Left/Right pick a mode, Enter/Space launches, H opens How to Play,
// Up/Down cycles a screen's buttons, Esc closes the How to Play panel.
const MODE_KEYS = ['run', 'time', 'precision'];
function visibleScreen() {
  for (const id of ['screen-title', 'screen-pause', 'screen-win', 'screen-crash']) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) return id;
  }
  return null;
}
window.addEventListener('keydown', (e) => {
  const screen = visibleScreen();
  if (!screen) return;
  const k = e.key.toLowerCase();
  const howto = document.getElementById('howto-panel');
  if (screen === 'screen-title') {
    if (k === 'escape' && howto && !howto.classList.contains('hidden')) {
      toggleHowto();
      return;
    }
    if (k === 'arrowleft' || k === 'arrowright') {
      const i = MODE_KEYS.indexOf(modeKey);
      setMode(MODE_KEYS[(i + (k === 'arrowright' ? 1 : MODE_KEYS.length - 1)) % MODE_KEYS.length]);
      e.preventDefault();
      return;
    }
    if (k === '1' || k === '2' || k === '3') { setMode(MODE_KEYS[Number(k) - 1]); return; }
    if (k === 'h') { toggleHowto(); return; }
    if ((k === 'enter' || k === ' ') && !(document.activeElement instanceof HTMLButtonElement)) {
      e.preventDefault();
      launch();
    }
    return;
  }
  // Pause / win / crash: Up/Down cycles the screen's buttons.
  if (k === 'arrowup' || k === 'arrowdown') {
    const btns = [...document.querySelectorAll(`#${screen} button`)].filter((b) => b.offsetParent !== null);
    if (btns.length > 1) {
      const i = btns.indexOf(document.activeElement);
      btns[(i + (k === 'arrowdown' ? 1 : btns.length - 1)) % btns.length].focus();
      e.preventDefault();
    }
  }
});

refreshBestLine();
// Restore the saved mute preference (before any sound is made).
try {
  if (localStorage.getItem(MUTE_KEY) === '1') setMuted(true);
} catch { /* ignore */ }
// Restore the saved music preference (default ON — the button shows it).
try {
  if (localStorage.getItem(MUSIC_KEY) === '0') setMusic(false);
} catch { /* ignore */ }

// First gesture anywhere unlocks audio (browsers require it) and starts the
// menu surf when the title screen is up. Cheap and idempotent afterwards.
function unlockAudio() {
  audio.unlock();
  if (jet.phase === PHASE.TITLE) audio.ambient(true);
}
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

// Every button blips on click and ticks softly on hover — one delegated
// listener covers the menu, pause, win and crash screens alike.
let lastHoverBtn = null;
document.addEventListener('click', (e) => {
  if (e.target.closest('button')) audio.uiClick();
});
document.addEventListener('mouseover', (e) => {
  const b = e.target.closest('button');
  if (b && b !== lastHoverBtn) {
    lastHoverBtn = b;
    audio.uiHover();
  } else if (!b) {
    lastHoverBtn = null;
  }
});

// Touch controls: only on coarse-pointer devices (phones/tablets). Desktop
// (mouse + keyboard, fine pointer) never gets the class, so nothing about
// the PC game changes — no layout, no flow, no extra elements on screen.
const isTouchDevice = window.matchMedia('(pointer: coarse)').matches
  || ('ontouchstart' in window && !window.matchMedia('(pointer: fine)').matches);
if (isTouchDevice) document.body.classList.add('touch');
document.getElementById('btn-touch-pause').addEventListener('click', togglePause);
document.getElementById('btn-touch-mute').addEventListener('click', toggleMute);

// Read-only live state for the automated checks (sound + touch).
window.__steelDeck = {
  audio: () => audio.levels(),
  input: () => input.touchState(),
  render: () => scene.getTier(),
  // Test-only hook: nudge the live jet state (fuel, damage, phase,
  // ringsPassed) so the automated checks can reach the danger / win /
  // crash music states without flying a whole sortie. The game itself
  // never calls it, and it changes no shipped behaviour.
  debugSetJet: (patch) => { Object.assign(jet, patch); },
};

let lastT = performance.now();
let shotDone = false;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (shotName && !shotDone) return; // frozen frame: render once below instead
  if (!paused && jet.phase !== PHASE.TITLE) stepGame(dt);
  audio.frame(jet, paused, rings.length); // engine + wind + stall + menu surf + music intensity, from live state
  scene.update(jet, rings, jet.time, dt);
  hud.update(jet, rings, jet.time, () => audio.alarm());
  const renderStart = performance.now();
  scene.renderer.render(scene.scene, scene.camera);
  // Adaptive resolution: the render cost is the deciding signal (rAF
  // intervals are vsync-bound even on an idle GPU, so they alone cannot
  // prove headroom). dt here is the clamped frame interval.
  scene.adaptiveTick(dt * 1000, performance.now() - renderStart);
}

if (shotName) {
  // Stage the sortie synchronously, freeze, render one settled frame.
  const staged = stageShot(shotName, { jet, rings });
  if (staged.screen === 'win' && jet.phase === PHASE.TRAPPED) {
    const bd = trapBreakdown(jet);
    hud.winScreen(bd.lines, bd.total, `Wire ${jet.trapWire} trap — ${jet.ringsPassed} rings, ${jet.deadCenters} dead centre, ${jet.bolters} bolter${jet.bolters === 1 ? '' : 's'}.`);
  } else {
    hud.hideAll();
  }
  for (let i = 0; i < 40; i += 1) scene.update(jet, rings, jet.time, 0.05);
  hud.update(jet, rings, jet.time, null);
  scene.renderer.render(scene.scene, scene.camera);
  document.title = `SHOT ${shotName} ${staged.note} phase=${jet.phase} score=${jet.score}`;
  hud.setStatus(document.title);
  console.log(document.title);
  shotDone = true;
} else if (auto || go) {
  // Autopilot sortie (?auto=1) or a straight relaunch (?go=1, manual control):
  // skip the title screen.
  audio.unlock();
  hud.hideAll();
  startCatapult(jet);
  requestAnimationFrame(frame);
} else {
  hud.show('title');
  document.getElementById('btn-fly').focus();
  requestAnimationFrame(frame);
}
