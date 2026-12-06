// Voidlight Survey — the browser loop: input into the sim, the sim into the
// canvas, and the screens (title / playing / paused / game over) in between.
// URL shot mode (?shot=start|play|end&seed=N) stages a frozen frame for the
// screenshots, so each one shows the game at its best.
import { createGame, updateGame, restartGame, WORLD, SHIP_RADIUS } from './world.js';
import { drawGame } from './render.js';
import { createInput, attachInput, consumePress, endFrame } from './input.js';
import { sfx, setMuted, startThrust, stopThrust } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || '20261204') || 20261204;

const state = createGame(seed);
const input = createInput();
attachInput(input, canvas);

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// --- screenshot staging: build a lively mid-game / end-game frame ---
function stageShot(kind) {
  if (kind === 'start') {
    state.status = 'title';
    return;
  }
  if (kind === 'play') {
    state.status = 'playing';
    // two planets already surveyed, a third being scanned right now
    const [p0, p1, p2] = state.sector.planets;
    for (const p of [p0, p1]) {
      p.scanned = true;
      p.scanProgress = 0;
      state.discoveries += 1;
    }
    state.credits = 340;
    state.ore = 12;
    state.score = 410;
    state.log.unshift(
      { time: 0, text: `Scanned ${p1.name} — ${p1.kind} world, ${p1.detail}` },
      { time: 0, text: `Scanned ${p0.name} — ${p0.kind} world, ${p0.detail}` },
      { time: 0, text: 'Mined 3 ore from an asteroid' },
    );
    // park the ship beside the third planet, mid-scan, with a waypoint set
    state.ship.x = p2.x + p2.radius + 150;
    state.ship.y = p2.y - 40;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.ship.angle = Math.atan2(p2.y - state.ship.y, p2.x - state.ship.x);
    state.ship.fuel = 78;
    state.ship.hull = 86;
    p2.scanProgress = 0.62;
    state.scanning = p2.id;
    state.waypoint = { x: p2.x, y: p2.y };
    state.sector.drones.push({
      x: state.ship.x + 420, y: state.ship.y - 260, vx: -30, vy: 20,
      angle: Math.PI * 0.8, hull: 2, shootTimer: 1.5, speed: 140,
    });
    state.bullets.push({
      x: state.ship.x + 40, y: state.ship.y, vx: 500, vy: -80, life: 0.6, radius: 4,
    });
    return;
  }
  if (kind === 'end') {
    state.status = 'gameover';
    state.ship.hull = 0;
    state.credits = 620;
    state.ore = 4;
    state.score = 890;
    state.discoveries = 3;
    state.stats.warps = 1;
    state.log.unshift(
      { time: 0, text: 'Hull hit! -18 integrity' },
      { time: 0, text: 'Pirate drone destroyed — salvage +20 credits' },
      { time: 0, text: 'Warped to The Ember Veil' },
    );
  }
}

const frozen = shot === 'start' || shot === 'play' || shot === 'end';
if (shot) stageShot(shot);

// --- sound hooks: watch the sim for events worth hearing ---
let prevLog = state.log.length;
let prevHull = state.ship.hull;
let prevShots = 0;
let prevSector = state.sector.level;
let prevDiscoveries = state.discoveries;
let scanTickTimer = 0;

function playEventSounds(dt) {
  if (state.log.length > prevLog) {
    const latest = state.log[0].text;
    if (latest.startsWith('Scanned')) sfx.scanDone();
    else if (latest.startsWith('Anomaly')) sfx.anomaly();
    else if (latest.startsWith('Warped')) sfx.warp();
    else if (latest.startsWith('Mined')) sfx.mine();
    else if (latest.startsWith('Pirate drone')) sfx.explosion();
    else if (latest.startsWith('Docked')) sfx.dock();
  }
  prevLog = state.log.length;
  if (state.ship.hull < prevHull) sfx.hit();
  if (state.ship.hull <= 0 && prevHull > 0) sfx.explosion();
  prevHull = state.ship.hull;
  if (state.stats.shots > prevShots) sfx.laser();
  prevShots = state.stats.shots;
  if (state.sector.level !== prevSector) prevSector = state.sector.level;
  if (state.discoveries !== prevDiscoveries) prevDiscoveries = state.discoveries;
  if (state.scanning !== null) {
    scanTickTimer -= dt;
    if (scanTickTimer <= 0) {
      sfx.scanTick();
      scanTickTimer = 0.45;
    }
  }
  if (state.thrusting && state.status === 'playing') startThrust();
  else stopThrust();
}

function screenToWorld(sx, sy) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const camX = Math.max(0, Math.min(WORLD - w, state.ship.x - w / 2));
  const camY = Math.max(0, Math.min(WORLD - h, state.ship.y - h / 2));
  return { x: sx + camX, y: sy + camY };
}

function announce() {
  const prog = state.sector.planets.filter((p) => p.scanned).length;
  statusEl.textContent =
    state.status === 'playing'
      ? `Sector ${state.sector.level} ${state.sector.name}. Fuel ${Math.floor(state.ship.fuel)}, hull ${Math.floor(state.ship.hull)}, ${state.credits} credits, ${state.ore} ore. ${prog} of ${state.sector.planets.length} planets scanned.`
      : state.status === 'gameover'
        ? `Ship lost. Score ${state.score}. Press R to fly again.`
        : 'Voidlight Survey. Press Enter to launch.';
}

let last = performance.now();
let announceTimer = 0;

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const w = window.innerWidth;
  const h = window.innerHeight;

  // --- one-shot keys ---
  if (consumePress(input, 'Enter') || consumePress(input, 'NumpadEnter')) {
    if (state.status === 'title') {
      state.status = 'playing';
      sfx.click();
    }
  }
  if (consumePress(input, 'KeyP')) {
    if (state.status === 'playing') { state.status = 'paused'; stopThrust(); }
    else if (state.status === 'paused') state.status = 'playing';
  }
  if (consumePress(input, 'KeyR')) {
    restartGame(state);
    sfx.click();
  }
  if (consumePress(input, 'KeyM')) {
    state.muted = !state.muted;
    setMuted(state.muted);
  }

  // --- mouse: click launches from the title, otherwise sets a waypoint ---
  if (input.mouse.clicked) {
    if (state.status === 'title') {
      state.status = 'playing';
      sfx.click();
    } else if (state.status === 'playing') {
      state.waypoint = screenToWorld(input.mouse.clickX, input.mouse.clickY);
      sfx.click();
    }
  }

  // --- brake (S / down arrow): kill velocity without thrust ---
  if (input.keys.has('KeyS') || input.keys.has('ArrowDown')) {
    state.ship.vx *= Math.pow(0.05, dt);
    state.ship.vy *= Math.pow(0.05, dt);
    if (state.waypoint) state.waypoint = null;
  }

  if (!frozen && state.status === 'playing') {
    updateGame(state, {
      thrust: input.thrust,
      left: input.left,
      right: input.right,
      scan: input.scan,
      fire: input.fire,
    }, dt);
    playEventSounds(dt);
  }

  drawGame(ctx, state, w, h, now / 1000);
  announceTimer -= dt;
  if (announceTimer <= 0) {
    announce();
    announceTimer = 1;
  }
  endFrame(input);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
