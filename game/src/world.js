// Voidlight Survey — the simulation. Pure logic, no DOM or canvas here, so
// the same file can be driven by the browser loop and by a Node test harness.
// A "sector" is one procedurally generated star system; warping through the
// gate builds the next one, harder than the last.
import { mulberry32, pick, range, ringPoint } from './rng.js';

export const WORLD = 6400; // a sector is a 6400 x 6400 square of space
export const SHIP_RADIUS = 14;
export const SCAN_RANGE = 190; // how close a planet must be to scan it
export const SCAN_TIME = 2.6; // seconds of holding scan to log a planet
export const GATE_RANGE = 110;
export const STATION_RANGE = 150;
export const START_FUEL = 100;
export const START_HULL = 100;

const SECTOR_NAMES = [
  'Kestrel Reach', 'The Ember Veil', 'Hollow Choir', 'Varn’s Crossing',
  'The Pale Shelf', 'Ivo Drift', 'Cinder Marches', 'The Long Quiet',
  'Marlowe Deep', 'The Glass Tide', 'Solenne Gap', 'The Ashen Belt',
];

const PLANET_KINDS = [
  { kind: 'rocky', color: '#c98f5f', atmo: '#e8b98a', names: ['Ferrum', 'Karg', 'Tessell', 'Bruma'] },
  { kind: 'ocean', color: '#3f7fd0', atmo: '#7ec8f0', names: ['Thalassa', 'Mire', 'Pelag', 'Undine'] },
  { kind: 'gas giant', color: '#d8a860', atmo: '#f0d090', names: ['Jovaan', 'Halcyon', 'Boreas', 'Zeph'] },
  { kind: 'ice', color: '#bfe3ea', atmo: '#e8f6fa', names: ['Glace', 'Nivalis', 'Frostfall', 'Sleet'] },
  { kind: 'lava', color: '#d84a2a', atmo: '#ff9a5a', names: ['Pyre', 'Magma', 'Ignis', 'Cinder'] },
  { kind: 'jungle', color: '#4fae5e', atmo: '#9fe08a', names: ['Verdant', 'Sylva', 'Moss', 'Canopy'] },
];

const ANOMALY_KINDS = [
  { kind: 'temporal rift', bonus: 'time folds: +40 fuel, +25 credits' },
  { kind: 'quantum bloom', bonus: 'strange light: hull patched +30' },
  { kind: 'dark matter eddy', bonus: 'dense harvest: +6 ore, +30 credits' },
  { kind: 'signal echo', bonus: 'old beacon decoded: +50 credits' },
];

const LOG_LINES = {
  planet: (p) => `Scanned ${p.name} — ${p.kind} world, ${p.detail}`,
  ore: (n) => `Mined ${n} ore from an asteroid`,
  drone: () => 'Pirate drone destroyed — salvage +20 credits',
  anomaly: (a) => `Anomaly logged: ${a.kind} — ${a.bonus}`,
  warp: (name) => `Warped to ${name}`,
  station: () => 'Docked at derelict station — fuel and hull restored',
  damage: (n) => `Hull hit! -${n} integrity`,
};

function planetDetail(rng, kind) {
  const details = {
    rocky: ['iron-rich crust', 'ancient impact craters', 'thin dusty air', 'magnetic anomalies'],
    ocean: ['deep global seas', 'storm bands', 'algal blooms', 'tidal resonance'],
    'gas giant': ['banded storms', 'a great red spot', 'ring dust', 'lightning deep in the clouds'],
    ice: ['frozen methane lakes', 'cryovolcanoes', 'subsurface ocean', 'glacial plains'],
    lava: ['molten rivers', 'ash plumes', 'obsidian fields', 'volcanic lightning'],
    jungle: ['canopy seas', 'bioluminescent spores', 'river deltas', 'towering flora'],
  };
  return pick(rng, details[kind] ?? ['unusual readings']);
}

// Build one sector. `level` raises drone count and speed; `seed` fixes the layout.
export function generateSector(level, seed) {
  const rng = mulberry32(seed);
  const cx = WORLD / 2;
  const cy = WORLD / 2;
  const starColor = pick(rng, ['#ffd27a', '#ffb36b', '#ffe9b0', '#ff9d6b']);
  const starRadius = range(rng, 150, 210);

  const usedKinds = [...PLANET_KINDS].sort(() => rng() - 0.5);
  const planetCount = 5 + Math.min(3, Math.floor(level / 2));
  const planets = [];
  for (let i = 0; i < planetCount; i++) {
    const def = usedKinds[i % usedKinds.length];
    const pos = ringPoint(rng, cx, cy, starRadius + 420, WORLD / 2 - 320);
    planets.push({
      id: i,
      name: `${pick(rng, def.names)}-${String.fromCharCode(65 + i)}`,
      kind: def.kind,
      color: def.color,
      atmo: def.atmo,
      x: pos.x,
      y: pos.y,
      radius: range(rng, 42, 86),
      orbitAngle: Math.atan2(pos.y - cy, pos.x - cx),
      orbitRadius: Math.hypot(pos.x - cx, pos.y - cy),
      orbitSpeed: range(rng, 0.008, 0.02) * (rng() < 0.5 ? 1 : -1),
      detail: planetDetail(rng, def.kind),
      scanned: false,
      scanProgress: 0,
    });
  }

  const asteroids = [];
  const asteroidCount = 34 + level * 4;
  for (let i = 0; i < asteroidCount; i++) {
    const pos = ringPoint(rng, cx, cy, starRadius + 300, WORLD / 2 - 120);
    asteroids.push({
      id: i,
      x: pos.x,
      y: pos.y,
      vx: range(rng, -14, 14),
      vy: range(rng, -14, 14),
      radius: range(rng, 12, 34),
      angle: rng() * Math.PI * 2,
      spin: range(rng, -0.4, 0.4),
      ore: Math.floor(range(rng, 1, 4)),
    });
  }

  const stationPos = ringPoint(rng, cx, cy, starRadius + 700, WORLD / 2 - 500);
  const anomalies = [];
  for (let i = 0; i < 3; i++) {
    const pos = ringPoint(rng, cx, cy, starRadius + 500, WORLD / 2 - 200);
    anomalies.push({
      id: i,
      ...pick(rng, ANOMALY_KINDS),
      x: pos.x,
      y: pos.y,
      radius: range(rng, 46, 66),
      claimed: false,
      pulse: rng() * Math.PI * 2,
    });
  }

  // The warp gate sits far from the star and only opens once every planet
  // in the sector has been scanned.
  const gatePos = ringPoint(rng, cx, cy, WORLD / 2 - 260, WORLD / 2 - 120);
  const gate = { x: gatePos.x, y: gatePos.y, radius: 70, open: false };

  return {
    level,
    name: SECTOR_NAMES[(level - 1) % SECTOR_NAMES.length],
    seed,
    star: { x: cx, y: cy, radius: starRadius, color: starColor, mass: 260000 },
    planets,
    asteroids,
    station: { x: stationPos.x, y: stationPos.y, radius: 46 },
    anomalies,
    gate,
    drones: [],
    droneTimer: 4,
    droneTotal: Math.min(1 + level, 6),
  };
}

export function createGame(seed = 20261204) {
  const state = {
    seed,
    sector: generateSector(1, seed),
    ship: {
      x: WORLD / 2 + 900, y: WORLD / 2, vx: 0, vy: 0, angle: -Math.PI / 2,
      hull: START_HULL, fuel: START_FUEL,
    },
    ore: 0,
    credits: 0,
    score: 0,
    discoveries: 0,
    log: [],
    bullets: [],
    enemyBullets: [],
    particles: [],
    waypoint: null,
    fireCooldown: 0,
    thrusting: false,
    scanning: null, // planet id currently being scanned, or null
    status: 'title', // title | playing | paused | gameover
    message: '',
    messageTimer: 0,
    time: 0,
    muted: false,
    stats: { shots: 0, hits: 0, mined: 0, scanned: 0, dronesDown: 0, warps: 0 },
  };
  pushLog(state, 'Survey launched. Scan every planet, then take the warp gate.');
  return state;
}

export function pushLog(state, text) {
  state.log.unshift({ time: state.time, text });
  if (state.log.length > 9) state.log.length = 9;
}

export function showMessage(state, text, seconds = 3) {
  state.message = text;
  state.messageTimer = seconds;
}

export function restartGame(state) {
  const fresh = createGame(state.seed + 1);
  Object.keys(state).forEach((k) => delete state[k]);
  Object.assign(state, fresh);
  state.status = 'playing';
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function spawnParticles(state, x, y, color, count, speed = 160) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.7);
    state.particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: 0.5 + Math.random() * 0.5, maxLife: 1, color, size: 1.5 + Math.random() * 2.5,
    });
  }
}

function damageShip(state, amount, cause) {
  const ship = state.ship;
  ship.hull = Math.max(0, ship.hull - amount);
  pushLog(state, LOG_LINES.damage(amount));
  spawnParticles(state, ship.x, ship.y, '#ff6a4a', 14, 220);
  if (ship.hull <= 0) {
    state.status = 'gameover';
    spawnParticles(state, ship.x, ship.y, '#ffb36b', 60, 320);
    spawnParticles(state, ship.x, ship.y, '#ff4a2a', 40, 200);
  }
  return ship.hull;
}

function spawnDrone(state) {
  const sector = state.sector;
  const rng = mulberry32((state.seed + state.time * 997 + sector.drones.length * 131) | 0);
  const a = rng() * Math.PI * 2;
  const r = WORLD / 2 - 200;
  sector.drones.push({
    x: WORLD / 2 + Math.cos(a) * r,
    y: WORLD / 2 + Math.sin(a) * r,
    vx: 0, vy: 0, angle: 0,
    hull: 2,
    shootTimer: range(rng, 1.5, 3),
    speed: 120 + sector.level * 12,
  });
}

function fireDroneBullet(state, drone) {
  const ship = state.ship;
  const a = Math.atan2(ship.y - drone.y, ship.x - drone.x);
  state.enemyBullets.push({
    x: drone.x, y: drone.y,
    vx: Math.cos(a) * 260, vy: Math.sin(a) * 260,
    life: 3, radius: 4,
  });
}

// One simulation step. `input` is { thrust, left, right, scan, fire,
// waypointX, waypointY, waypointSet } in world coordinates.
export function updateGame(state, input, dt) {
  if (state.status !== 'playing') return;
  dt = Math.min(dt, 0.05);
  state.time += dt;
  const ship = state.ship;
  const sector = state.sector;
  const star = sector.star;

  if (state.messageTimer > 0) state.messageTimer -= dt;

  // --- steering: manual keys, or auto-pilot toward a clicked waypoint ---
  let wantThrust = input.thrust;
  let steer = 0;
  if (input.left) steer -= 1;
  if (input.right) steer += 1;
  if (state.waypoint && !input.thrust && !input.left && !input.right) {
    const dx = state.waypoint.x - ship.x;
    const dy = state.waypoint.y - ship.y;
    const d = Math.hypot(dx, dy);
    if (d < 40) {
      state.waypoint = null;
    } else {
      const target = Math.atan2(dy, dx);
      let diff = target - ship.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      steer = diff > 0.15 ? 1 : diff < -0.15 ? -1 : 0;
      wantThrust = Math.abs(diff) < 1.1 && d > 60;
    }
  }
  ship.angle += steer * 3.4 * dt;

  // --- thrust burns fuel; an empty tank means drifting only ---
  state.thrusting = false;
  if (wantThrust && ship.fuel > 0) {
    const accel = 260;
    ship.vx += Math.cos(ship.angle) * accel * dt;
    ship.vy += Math.sin(ship.angle) * accel * dt;
    ship.fuel = Math.max(0, ship.fuel - 5.5 * dt);
    state.thrusting = true;
    if (Math.random() < 0.6) {
      state.particles.push({
        x: ship.x - Math.cos(ship.angle) * 16,
        y: ship.y - Math.sin(ship.angle) * 16,
        vx: -Math.cos(ship.angle) * 120 + (Math.random() - 0.5) * 40,
        vy: -Math.sin(ship.angle) * 120 + (Math.random() - 0.5) * 40,
        life: 0.35, maxLife: 0.35, color: '#ffb36b', size: 2.5,
      });
    }
  }

  // --- star gravity pulls everything, gently, toward the centre ---
  const gdx = star.x - ship.x;
  const gdy = star.y - ship.y;
  const gd = Math.hypot(gdx, gdy);
  if (gd > star.radius + 30) {
    const pull = Math.min(star.mass / (gd * gd), 90);
    ship.vx += (gdx / gd) * pull * dt;
    ship.vy += (gdy / gd) * pull * dt;
  }

  // --- drag and speed cap, then move ---
  ship.vx *= Math.pow(0.4, dt);
  ship.vy *= Math.pow(0.4, dt);
  const speed = Math.hypot(ship.vx, ship.vy);
  const maxSpeed = 430;
  if (speed > maxSpeed) {
    ship.vx = (ship.vx / speed) * maxSpeed;
    ship.vy = (ship.vy / speed) * maxSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.x = Math.max(40, Math.min(WORLD - 40, ship.x));
  ship.y = Math.max(40, Math.min(WORLD - 40, ship.y));

  // --- planets orbit the star ---
  for (const p of sector.planets) {
    p.orbitAngle += p.orbitSpeed * dt;
    p.x = star.x + Math.cos(p.orbitAngle) * p.orbitRadius;
    p.y = star.y + Math.sin(p.orbitAngle) * p.orbitRadius;
  }

  // --- asteroids drift and spin ---
  for (const a of sector.asteroids) {
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.angle += a.spin * dt;
    if (a.x < 60 || a.x > WORLD - 60) a.vx *= -1;
    if (a.y < 60 || a.y > WORLD - 60) a.vy *= -1;
  }

  // --- scanning: hold scan near an unscanned planet ---
  state.scanning = null;
  if (input.scan) {
    let best = null;
    let bestD = Infinity;
    for (const p of sector.planets) {
      if (p.scanned) continue;
      const d = dist(ship.x, ship.y, p.x, p.y) - p.radius;
      if (d < SCAN_RANGE && d < bestD) { best = p; bestD = d; }
    }
    if (best) {
      state.scanning = best.id;
      best.scanProgress += dt / SCAN_TIME;
      if (best.scanProgress >= 1) {
        best.scanned = true;
        best.scanProgress = 0;
        state.discoveries += 1;
        state.stats.scanned += 1;
        const reward = 50 + sector.level * 15;
        state.credits += reward;
        state.score += reward;
        pushLog(state, LOG_LINES.planet(best));
        showMessage(state, `Discovered ${best.name}! +${reward} credits`);
        spawnParticles(state, best.x, best.y, best.atmo, 24, 120);
        if (sector.planets.every((p) => p.scanned)) {
          sector.gate.open = true;
          showMessage(state, 'All planets scanned — the warp gate is open!', 4);
          pushLog(state, 'All planets scanned. Warp gate open.');
        }
      }
    }
  } else {
    for (const p of sector.planets) {
      if (!p.scanned && p.scanProgress > 0) p.scanProgress = Math.max(0, p.scanProgress - dt * 0.4);
    }
  }

  // --- derelict station: dock to refuel and patch the hull ---
  const stationD = dist(ship.x, ship.y, sector.station.x, sector.station.y);
  if (stationD < STATION_RANGE + sector.station.radius) {
    const before = Math.floor(ship.fuel);
    ship.fuel = Math.min(START_FUEL, ship.fuel + 22 * dt);
    ship.hull = Math.min(START_HULL, ship.hull + 4 * dt);
    if (Math.floor(ship.fuel) !== before && Math.floor(ship.fuel) % 10 === 0) {
      pushLog(state, LOG_LINES.station());
    }
  }

  // --- anomalies: fly through once for a bonus ---
  for (const a of sector.anomalies) {
    a.pulse += dt * 2;
    if (!a.claimed && dist(ship.x, ship.y, a.x, a.y) < a.radius + SHIP_RADIUS) {
      a.claimed = true;
      if (a.kind === 'temporal rift') { ship.fuel = Math.min(START_FUEL, ship.fuel + 40); state.credits += 25; }
      else if (a.kind === 'quantum bloom') { ship.hull = Math.min(START_HULL, ship.hull + 30); }
      else if (a.kind === 'dark matter eddy') { state.ore += 6; state.credits += 30; }
      else { state.credits += 50; }
      state.score += 25;
      pushLog(state, LOG_LINES.anomaly(a));
      showMessage(state, `Anomaly: ${a.kind}!`);
      spawnParticles(state, a.x, a.y, '#c98fff', 30, 180);
    }
  }

  // --- firing: the survey laser mines asteroids and fends off drones ---
  state.fireCooldown -= dt;
  if (input.fire && state.fireCooldown <= 0) {
    state.fireCooldown = 0.22;
    state.stats.shots += 1;
    state.bullets.push({
      x: ship.x + Math.cos(ship.angle) * 20,
      y: ship.y + Math.sin(ship.angle) * 20,
      vx: Math.cos(ship.angle) * 620 + ship.vx,
      vy: Math.sin(ship.angle) * 620 + ship.vy,
      life: 0.9, radius: 4,
    });
  }
  for (const b of state.bullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
  }
  state.bullets = state.bullets.filter((b) => b.life > 0 && b.x > 0 && b.x < WORLD && b.y > 0 && b.y < WORLD);

  // laser vs asteroid: mine ore
  for (const b of state.bullets) {
    for (const a of sector.asteroids) {
      if (dist(b.x, b.y, a.x, a.y) < a.radius + b.radius) {
        b.life = 0;
        state.stats.hits += 1;
        const gained = a.ore;
        state.ore += gained;
        state.stats.mined += gained;
        state.credits += gained * 4;
        state.score += gained * 4;
        pushLog(state, LOG_LINES.ore(gained));
        spawnParticles(state, a.x, a.y, '#d8b98a', 16, 160);
        a.x = -9999; // mined out; respawned below
        a.respawn = 8;
      }
    }
    for (const d of sector.drones) {
      if (dist(b.x, b.y, d.x, d.y) < 18 + b.radius) {
        b.life = 0;
        d.hull -= 1;
        state.stats.hits += 1;
        spawnParticles(state, d.x, d.y, '#ff8a6a', 10, 160);
        if (d.hull <= 0) {
          d.dead = true;
          state.credits += 20;
          state.ore += 2;
          state.score += 20;
          state.stats.dronesDown += 1;
          pushLog(state, LOG_LINES.drone());
          spawnParticles(state, d.x, d.y, '#ff6a4a', 26, 240);
        }
      }
    }
  }
  state.bullets = state.bullets.filter((b) => b.life > 0);
  sector.drones = sector.drones.filter((d) => !d.dead);
  for (const a of sector.asteroids) {
    if (a.respawn !== undefined) {
      a.respawn -= dt;
      if (a.respawn <= 0) {
        const rng = mulberry32((state.seed + a.id * 77 + sector.level * 13) | 0);
        const pos = ringPoint(rng, star.x, star.y, star.radius + 300, WORLD / 2 - 120);
        a.x = pos.x; a.y = pos.y;
        a.vx = range(rng, -14, 14); a.vy = range(rng, -14, 14);
        a.ore = Math.floor(range(rng, 1, 4));
        delete a.respawn;
      }
    }
  }

  // --- pirate drones: spawn over time, chase, and shoot ---
  sector.droneTimer -= dt;
  if (sector.droneTimer <= 0 && sector.drones.length < sector.droneTotal) {
    spawnDrone(state);
    sector.droneTimer = 9;
  }
  for (const d of sector.drones) {
    const dx = ship.x - d.x;
    const dy = ship.y - d.y;
    const dd = Math.hypot(dx, dy) || 1;
    d.angle = Math.atan2(dy, dx);
    if (dd < 900) {
      d.vx += (dx / dd) * d.speed * dt;
      d.vy += (dy / dd) * d.speed * dt;
    }
    d.vx *= Math.pow(0.5, dt);
    d.vy *= Math.pow(0.5, dt);
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.shootTimer -= dt;
    if (d.shootTimer <= 0 && dd < 520) {
      fireDroneBullet(state, d);
      d.shootTimer = 2.2;
    }
  }
  for (const b of state.enemyBullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (dist(b.x, b.y, ship.x, ship.y) < SHIP_RADIUS + b.radius) {
      b.life = 0;
      damageShip(state, 6, 'drone fire');
    }
  }
  state.enemyBullets = state.enemyBullets.filter((b) => b.life > 0);

  // --- collisions: star, planets, asteroids ---
  if (gd < star.radius + SHIP_RADIUS) {
    damageShip(state, 25, 'star');
    ship.vx = (ship.x - star.x) / (gd || 1) * 260;
    ship.vy = (ship.y - star.y) / (gd || 1) * 260;
  }
  for (const p of sector.planets) {
    const d = dist(ship.x, ship.y, p.x, p.y);
    if (d < p.radius + SHIP_RADIUS) {
      const push = (p.radius + SHIP_RADIUS - d) || 1;
      ship.x += ((ship.x - p.x) / (d || 1)) * push;
      ship.y += ((ship.y - p.y) / (d || 1)) * push;
      if (Math.hypot(ship.vx, ship.vy) > 120) {
        damageShip(state, 8, 'planet');
        ship.vx *= -0.4;
        ship.vy *= -0.4;
      }
    }
  }
  for (const a of sector.asteroids) {
    if (a.x < -100) continue;
    const d = dist(ship.x, ship.y, a.x, a.y);
    if (d < a.radius + SHIP_RADIUS) {
      const overlap = a.radius + SHIP_RADIUS - d;
      ship.x += ((ship.x - a.x) / (d || 1)) * overlap;
      ship.y += ((ship.y - a.y) / (d || 1)) * overlap;
      const impact = Math.hypot(ship.vx - a.vx, ship.vy - a.vy);
      if (impact > 90) {
        damageShip(state, Math.min(18, Math.round(impact / 18)), 'asteroid');
        const nx = (ship.x - a.x) / (d || 1);
        const ny = (ship.y - a.y) / (d || 1);
        ship.vx = nx * 160 + a.vx;
        ship.vy = ny * 160 + a.vy;
      }
    }
  }

  // --- warp gate: open only when the sector is fully surveyed ---
  if (sector.gate.open && dist(ship.x, ship.y, sector.gate.x, sector.gate.y) < GATE_RANGE) {
    const nextLevel = sector.level + 1;
    const newSeed = state.seed + nextLevel * 1013;
    state.sector = generateSector(nextLevel, newSeed);
    state.stats.warps += 1;
    state.ship.x = WORLD / 2 + 900;
    state.ship.y = WORLD / 2;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.ship.angle = -Math.PI / 2;
    state.ship.fuel = Math.min(START_FUEL, state.ship.fuel + 30);
    state.ship.hull = Math.min(START_HULL, state.ship.hull + 20);
    state.bullets = [];
    state.enemyBullets = [];
    state.waypoint = null;
    pushLog(state, LOG_LINES.warp(state.sector.name));
    showMessage(state, `Warp complete — welcome to ${state.sector.name}`, 4);
  }

  // --- particles age out ---
  for (const pt of state.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);

  // --- selling ore happens automatically at the station dock ---
  if (stationD < STATION_RANGE + sector.station.radius && state.ore > 0) {
    const sell = Math.min(state.ore, Math.ceil(dt * 6));
    state.ore -= sell;
    state.credits += sell * 6;
    state.score += sell * 6;
  }
}

// Helpers the renderer and the test harness share.
export function sectorProgress(sector) {
  const done = sector.planets.filter((p) => p.scanned).length;
  return { done, total: sector.planets.length, gateOpen: sector.gate.open };
}

export function distanceTo(a, b) {
  return dist(a.x, a.y, b.x, b.y);
}
