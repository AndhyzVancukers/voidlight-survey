// Voidlight Survey — everything drawn on the canvas: the sector, the ship,
// the HUD (resources, sector name, minimap, discovery log) and the screens.
import { WORLD, SHIP_RADIUS, SCAN_RANGE, sectorProgress } from './world.js';
import { mulberry32, range } from './rng.js';

const NEBULA_COLORS = ['#1d2f5e', '#3a1d5e', '#0f3a3a', '#4a1d2f', '#1d3a1d'];

function makeStarfield(seed, count, size) {
  const rng = mulberry32(seed);
  const stars = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: rng() * size, y: rng() * size,
      r: range(rng, 0.6, 2.2),
      tw: range(rng, 0, Math.PI * 2),
      bright: range(rng, 0.4, 1),
    });
  }
  return stars;
}

const LAYERS = [
  { factor: 0.15, stars: makeStarfield(11, 130, 2400) },
  { factor: 0.35, stars: makeStarfield(23, 100, 2400) },
  { factor: 0.6, stars: makeStarfield(47, 70, 2400) },
];

function nebulaBlobs(seed) {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const blobs = [];
  for (let i = 0; i < 7; i++) {
    blobs.push({
      x: rng() * WORLD, y: rng() * WORLD,
      r: range(rng, 500, 1100),
      color: NEBULA_COLORS[i % NEBULA_COLORS.length],
    });
  }
  return blobs;
}

let nebulaCache = { seed: -1, blobs: [] };
function blobsFor(seed) {
  if (nebulaCache.seed !== seed) nebulaCache = { seed, blobs: nebulaBlobs(seed) };
  return nebulaCache.blobs;
}

function cameraFor(state, w, h) {
  const ship = state.ship;
  return {
    x: Math.max(0, Math.min(WORLD - w, ship.x - w / 2)),
    y: Math.max(0, Math.min(WORLD - h, ship.y - h / 2)),
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, frac, color, label, valueText) {
  ctx.fillStyle = 'rgba(4, 10, 24, 0.72)';
  roundRect(ctx, x, y, w, h, 5);
  ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, x + 2, y + 2, Math.max(0, (w - 4) * Math.max(0, Math.min(1, frac))), h - 4, 4);
  ctx.fill();
  ctx.fillStyle = '#eaf2ff';
  ctx.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 8, y + h / 2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(valueText, x + w - 8, y + h / 2 + 0.5);
}

function drawShip(ctx, state, cam) {
  const ship = state.ship;
  const x = ship.x - cam.x;
  const y = ship.y - cam.y;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ship.angle);
  if (state.thrusting) {
    const flick = 14 + Math.random() * 12;
    ctx.fillStyle = '#ffb36b';
    ctx.beginPath();
    ctx.moveTo(-12, 6);
    ctx.lineTo(-12 - flick, 0);
    ctx.lineTo(-12, -6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath();
    ctx.moveTo(-12, 3.5);
    ctx.lineTo(-12 - flick * 0.55, 0);
    ctx.lineTo(-12, -3.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#dfe9ff';
  ctx.strokeStyle = '#7ec8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-12, 10);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-12, -10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#7ec8f0';
  ctx.beginPath();
  ctx.arc(2, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // scan ring while a planet is being scanned
  if (state.scanning !== null) {
    const planet = state.sector.planets.find((p) => p.id === state.scanning);
    if (planet) {
      const px = planet.x - cam.x;
      const py = planet.y - cam.y;
      ctx.strokeStyle = '#7ec8f0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, planet.radius + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * planet.scanProgress);
      ctx.stroke();
      ctx.fillStyle = '#bfe3ff';
      ctx.font = 'bold 13px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`SCANNING ${Math.round(planet.scanProgress * 100)}%`, px, py - planet.radius - 26);
    }
  }

  // waypoint marker
  if (state.waypoint) {
    const wx = state.waypoint.x - cam.x;
    const wy = state.waypoint.y - cam.y;
    ctx.strokeStyle = '#ffe9b0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(wx, wy, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(wx - 15, wy); ctx.lineTo(wx - 6, wy);
    ctx.moveTo(wx + 6, wy); ctx.lineTo(wx + 15, wy);
    ctx.moveTo(wx, wy - 15); ctx.lineTo(wx, wy - 6);
    ctx.moveTo(wx, wy + 6); ctx.lineTo(wx, wy + 15);
    ctx.stroke();
  }
}

function drawPlanet(ctx, p, cam, time) {
  const x = p.x - cam.x;
  const y = p.y - cam.y;
  const glow = ctx.createRadialGradient(x, y, p.radius * 0.6, x, y, p.radius * 1.7);
  glow.addColorStop(0, p.atmo + '55');
  glow.addColorStop(1, p.atmo + '00');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, p.radius * 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.color;
  ctx.beginPath();
  ctx.arc(x, y, p.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = p.atmo;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, p.radius, 0, Math.PI * 2);
  ctx.stroke();
  // surface bands
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, p.radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.ellipse(x, y + i * p.radius * 0.42, p.radius * 1.05, p.radius * 0.16, 0.15 * i, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.arc(x + p.radius * 0.35, y + p.radius * 0.3, p.radius * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // scanned checkmark + name label
  ctx.fillStyle = p.scanned ? '#9fe08a' : '#eaf2ff';
  ctx.font = 'bold 13px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${p.scanned ? '✓ ' : ''}${p.name}`, x, y - p.radius - 10);
  if (!p.scanned) {
    ctx.fillStyle = 'rgba(234,242,255,0.75)';
    ctx.font = '12px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(p.kind, x, y + p.radius + 18);
  }
  // scan range hint when the ship is near
  if (p.scanHint) {
    ctx.strokeStyle = 'rgba(126,200,240,0.5)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, p.radius + SCAN_RANGE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawAsteroid(ctx, a, cam) {
  const x = a.x - cam.x;
  const y = a.y - cam.y;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a.angle);
  ctx.fillStyle = '#8a7a68';
  ctx.strokeStyle = '#c9b8a0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const rr = a.radius * (0.78 + 0.22 * Math.sin(i * 2.7 + a.id));
    const px = Math.cos(ang) * rr;
    const py = Math.sin(ang) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e8c86a';
  ctx.beginPath();
  ctx.arc(a.radius * 0.25, -a.radius * 0.2, 3, 0, Math.PI * 2);
  ctx.arc(-a.radius * 0.3, a.radius * 0.25, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMinimap(ctx, state, w) {
  const size = 168;
  const pad = 16;
  const x0 = w - size - pad;
  const y0 = pad;
  const s = size / WORLD;
  ctx.fillStyle = 'rgba(4, 10, 24, 0.78)';
  roundRect(ctx, x0 - 6, y0 - 6, size + 12, size + 12, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(126,200,240,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, x0, y0, size, size, 4);
  ctx.clip();
  const star = state.sector.star;
  ctx.fillStyle = star.color;
  ctx.beginPath();
  ctx.arc(x0 + star.x * s, y0 + star.y * s, 5, 0, Math.PI * 2);
  ctx.fill();
  for (const p of state.sector.planets) {
    ctx.fillStyle = p.scanned ? '#9fe08a' : p.color;
    ctx.beginPath();
    ctx.arc(x0 + p.x * s, y0 + p.y * s, p.scanned ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#e8c86a';
  for (const a of state.sector.asteroids) {
    if (a.x > 0) ctx.fillRect(x0 + a.x * s - 1, y0 + a.y * s - 1, 2, 2);
  }
  ctx.fillStyle = '#c98fff';
  for (const a of state.sector.anomalies) {
    if (!a.claimed) {
      ctx.beginPath();
      ctx.arc(x0 + a.x * s, y0 + a.y * s, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#7ec8f0';
  ctx.fillRect(x0 + state.sector.station.x * s - 2.5, y0 + state.sector.station.y * s - 2.5, 5, 5);
  const gate = state.sector.gate;
  ctx.strokeStyle = gate.open ? '#7ef0c8' : 'rgba(126,240,200,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x0 + gate.x * s, y0 + gate.y * s, 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ff6a4a';
  for (const d of state.sector.drones) {
    ctx.beginPath();
    ctx.arc(x0 + d.x * s, y0 + d.y * s, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // ship + view rectangle
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x0 + state.ship.x * s, y0 + state.ship.y * s, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#eaf2ff';
  ctx.font = 'bold 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SECTOR MAP', x0 + size / 2, y0 + size + 18);
}

function drawHud(ctx, state, w, h) {
  const ship = state.ship;
  const prog = sectorProgress(state.sector);
  const panelW = 300;
  ctx.fillStyle = 'rgba(4, 10, 24, 0.78)';
  roundRect(ctx, 12, 12, panelW, 118, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(126,200,240,0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
  bar(ctx, 24, 24, panelW - 24, 20, ship.fuel / 100, ship.fuel < 25 ? '#ff6a4a' : '#ffb36b', 'FUEL', `${Math.floor(ship.fuel)}`);
  bar(ctx, 24, 50, panelW - 24, 20, ship.hull / 100, ship.hull < 30 ? '#ff4a2a' : '#7ef0c8', 'HULL', `${Math.floor(ship.hull)}`);
  ctx.fillStyle = '#eaf2ff';
  ctx.font = 'bold 13px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`ORE  ${state.ore}`, 24, 88);
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText(`CREDITS  ${state.credits}`, 130, 88);
  ctx.fillStyle = '#9fc8ff';
  ctx.fillText(`SCORE  ${state.score}`, 24, 112);
  ctx.fillStyle = '#9fe08a';
  ctx.textAlign = 'right';
  ctx.fillText(`SCANNED ${prog.done}/${prog.total}`, panelW, 112);

  // sector name, top centre
  ctx.fillStyle = '#eaf2ff';
  ctx.font = 'bold 16px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`SECTOR ${state.sector.level} — ${state.sector.name.toUpperCase()}`, w / 2, 30);
  ctx.fillStyle = state.sector.gate.open ? '#7ef0c8' : 'rgba(234,242,255,0.6)';
  ctx.font = '12px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(
    state.sector.gate.open ? 'WARP GATE OPEN — fly into the green ring' : 'Scan all planets to open the warp gate',
    w / 2, 50,
  );

  drawMinimap(ctx, state, w);

  // discovery log, bottom left
  const logW = 460;
  const logH = 26 + state.log.length * 18;
  ctx.fillStyle = 'rgba(4, 10, 24, 0.72)';
  roundRect(ctx, 12, h - logH - 12, logW, logH, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(126,200,240,0.35)';
  ctx.stroke();
  ctx.fillStyle = '#7ec8f0';
  ctx.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('— DISCOVERY LOG —', 24, h - logH + 8);
  ctx.font = '12px ui-monospace, Menlo, Consolas, monospace';
  state.log.forEach((entry, i) => {
    ctx.fillStyle = i === 0 ? '#ffffff' : 'rgba(234,242,255,0.75)';
    ctx.fillText(entry.text, 24, h - logH + 28 + i * 18);
  });

  // controls hint, bottom right
  ctx.fillStyle = 'rgba(234,242,255,0.65)';
  ctx.font = '12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'right';
  ctx.fillText('WASD thrust · E hold to scan · SPACE fire · CLICK waypoint', w - 16, h - 34);
  ctx.fillText('P pause · M mute · R restart', w - 16, h - 16);

  // transient message, centre
  if (state.messageTimer > 0 && state.message) {
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 17px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.message, w / 2, h - 170);
  }

  // low fuel / hull warnings
  if (ship.fuel <= 0) {
    ctx.fillStyle = '#ff6a4a';
    ctx.font = 'bold 15px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FUEL EMPTY — dock at the station (blue square on the map)', w / 2, 78);
  } else if (ship.hull < 30) {
    ctx.fillStyle = '#ff6a4a';
    ctx.font = 'bold 15px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HULL CRITICAL — dock at the station to repair', w / 2, 78);
  }
}

function drawWorld(ctx, state, w, h, time) {
  const cam = cameraFor(state, w, h);
  const sector = state.sector;
  const star = sector.star;

  // parallax starfield
  for (const layer of LAYERS) {
    const ox = (cam.x * layer.factor) % 2400;
    const oy = (cam.y * layer.factor) % 2400;
    for (const s of layer.stars) {
      let sx = s.x - ox;
      let sy = s.y - oy;
      if (sx < 0) sx += 2400;
      if (sy < 0) sy += 2400;
      if (sx > w || sy > h) continue;
      const a = s.bright * (0.6 + 0.4 * Math.sin(time * 2 + s.tw));
      ctx.fillStyle = `rgba(230,240,255,${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // nebulae
  for (const b of blobsFor(sector.seed)) {
    const bx = b.x - cam.x;
    const by = b.y - cam.y;
    if (bx < -b.r || bx > w + b.r || by < -b.r || by > h + b.r) continue;
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, b.r);
    g.addColorStop(0, b.color + '44');
    g.addColorStop(1, b.color + '00');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, b.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // star with corona
  const sx = star.x - cam.x;
  const sy = star.y - cam.y;
  const corona = ctx.createRadialGradient(sx, sy, star.radius * 0.4, sx, sy, star.radius * 2.6);
  corona.addColorStop(0, star.color + 'cc');
  corona.addColorStop(0.35, star.color + '44');
  corona.addColorStop(1, star.color + '00');
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(sx, sy, star.radius * 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = star.color;
  ctx.beginPath();
  ctx.arc(sx, sy, star.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.arc(sx - star.radius * 0.25, sy - star.radius * 0.25, star.radius * 0.55, 0, Math.PI * 2);
  ctx.fill();

  // warp gate
  const gate = sector.gate;
  const gx = gate.x - cam.x;
  const gy = gate.y - cam.y;
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(time * 0.6);
  ctx.strokeStyle = gate.open ? '#7ef0c8' : 'rgba(126,240,200,0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, gate.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = gate.open ? '#7ef0c8' : 'rgba(126,240,200,0.2)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (gate.radius - 12), Math.sin(a) * (gate.radius - 12));
    ctx.lineTo(Math.cos(a) * (gate.radius + 12), Math.sin(a) * (gate.radius + 12));
    ctx.stroke();
  }
  if (gate.open) {
    const inner = ctx.createRadialGradient(0, 0, 0, 0, 0, gate.radius - 8);
    inner.addColorStop(0, 'rgba(126,240,200,0.35)');
    inner.addColorStop(1, 'rgba(126,240,200,0)');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.arc(0, 0, gate.radius - 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = gate.open ? '#7ef0c8' : 'rgba(234,242,255,0.6)';
  ctx.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(gate.open ? 'WARP GATE — OPEN' : 'WARP GATE — LOCKED', gx, gy - gate.radius - 12);

  // derelict station
  const st = sector.station;
  const stx = st.x - cam.x;
  const sty = st.y - cam.y;
  ctx.save();
  ctx.translate(stx, sty);
  ctx.rotate(Math.sin(time * 0.3) * 0.1);
  ctx.fillStyle = '#5a6a80';
  ctx.strokeStyle = '#9fc8ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, st.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#3a4a60';
  ctx.fillRect(-st.radius - 18, -8, 18, 16);
  ctx.fillRect(st.radius, -8, 18, 16);
  ctx.fillStyle = '#7ef0c8';
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#9fc8ff';
  ctx.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('DERELICT STATION — dock to refuel', stx, sty - st.radius - 12);

  // anomalies
  for (const a of sector.anomalies) {
    if (a.claimed) continue;
    const ax = a.x - cam.x;
    const ay = a.y - cam.y;
    const pulse = 1 + 0.12 * Math.sin(a.pulse);
    const g = ctx.createRadialGradient(ax, ay, 0, ax, ay, a.radius * pulse);
    g.addColorStop(0, 'rgba(201,143,255,0.55)');
    g.addColorStop(1, 'rgba(201,143,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ax, ay, a.radius * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c98fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ax, ay, a.radius * 0.55 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e8d5ff';
    ctx.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`ANOMALY: ${a.kind}`, ax, ay - a.radius - 10);
  }

  // planets (with a scan-range hint for the nearest unscanned one)
  let nearest = null;
  let nearestD = Infinity;
  for (const p of sector.planets) {
    if (p.scanned) continue;
    const d = Math.hypot(state.ship.x - p.x, state.ship.y - p.y) - p.radius;
    if (d < nearestD) { nearestD = d; nearest = p; }
  }
  for (const p of sector.planets) {
    p.scanHint = nearest === p && nearestD < SCAN_RANGE + 260;
    drawPlanet(ctx, p, cam, time);
  }

  // asteroids
  for (const a of sector.asteroids) {
    if (a.x < -100) continue;
    const ax = a.x - cam.x;
    const ay = a.y - cam.y;
    if (ax < -80 || ax > w + 80 || ay < -80 || ay > h + 80) continue;
    drawAsteroid(ctx, a, cam);
  }

  // pirate drones
  for (const d of sector.drones) {
    const dx = d.x - cam.x;
    const dy = d.y - cam.y;
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(d.angle);
    ctx.fillStyle = '#ff6a4a';
    ctx.strokeStyle = '#ffb36b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, 9);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, -9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#ff9a8a';
    ctx.font = 'bold 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PIRATE', dx, dy - 20);
  }

  // bullets
  ctx.fillStyle = '#ffe9b0';
  for (const b of state.bullets) {
    ctx.beginPath();
    ctx.arc(b.x - cam.x, b.y - cam.y, b.radius + 1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ff6a4a';
  for (const b of state.enemyBullets) {
    ctx.beginPath();
    ctx.arc(b.x - cam.x, b.y - cam.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // particles
  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x - cam.x, pt.y - cam.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawShip(ctx, state, cam);

  // world edge
  ctx.strokeStyle = 'rgba(126,200,240,0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(-cam.x, -cam.y, WORLD, WORLD);
}

function overlay(ctx, w, h, title, lines, accent) {
  ctx.fillStyle = 'rgba(2, 5, 14, 0.72)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.font = 'bold 44px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, h / 2 - 90);
  ctx.fillStyle = '#eaf2ff';
  ctx.font = '16px ui-monospace, Menlo, Consolas, monospace';
  lines.forEach((line, i) => ctx.fillText(line, w / 2, h / 2 - 40 + i * 28));
}

export function drawGame(ctx, state, w, h, time) {
  ctx.fillStyle = '#04060f';
  ctx.fillRect(0, 0, w, h);
  if (state.status === 'title') {
    drawWorld(ctx, state, w, h, time);
    overlay(ctx, w, h, 'VOIDLIGHT SURVEY', [
      'Pilot a survey ship through a procedurally generated star sector.',
      'Scan every planet (hold E nearby) · mine asteroids (SPACE) · dodge pirates.',
      'Dock at the derelict station to refuel and repair. Then take the warp gate.',
      '',
      'WASD / arrows — thrust & steer      CLICK — set a navigation waypoint',
      'E (hold) — scan      SPACE — fire laser      P — pause      M — mute',
      '',
      'Press ENTER or CLICK to launch',
    ], '#7ec8f0');
    return;
  }
  drawWorld(ctx, state, w, h, time);
  drawHud(ctx, state, w, h);
  if (state.status === 'paused') {
    overlay(ctx, w, h, 'PAUSED', [
      'The survey waits for no one — except right now.',
      'Press P to resume · R to restart',
    ], '#ffe9b0');
  } else if (state.status === 'gameover') {
    overlay(ctx, w, h, 'SHIP LOST', [
      `The Voidlight went dark over ${state.sector.name}.`,
      `Score ${state.score} · ${state.discoveries} planets scanned · ${state.stats.warps} warps · Sector ${state.sector.level}`,
      '',
      'Press R to fly again',
    ], '#ff6a4a');
  }
}
