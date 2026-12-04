// Ship flight model: Newtonian drift with a speed cap, gravity wells around
// planets (and a much stronger one around a black hole), slingshot detection
// for the score bonus, and soft collisions with planets and asteroids.

import { SHIP } from './config.js';
import { clamp, dist2 } from './random.js';

export function makeShip(spawn) {
  return {
    x: spawn.x, y: spawn.y, angle: spawn.angle,
    vx: 0, vy: 0,
    fuel: SHIP.fuelMax, hull: SHIP.hullMax,
    thrusting: false, boosting: false,
    trail: [],           // recent positions for the ion trail
    slingshotAt: -99,   // time of last slingshot bonus
    invuln: 0,          // seconds of post-hit grace
    dead: false,
  };
}

// Gravity from every planet, plus the star's gentle pull. Returns nothing;
// mutates the ship's velocity in place.
export function applyGravity(ship, system, dt) {
  const bodies = [...system.planets, { x: system.star.x, y: system.star.y, r: system.star.r, gravity: system.star.r * 0.55 }];
  for (const b of bodies) {
    const dx = b.x - ship.x, dy = b.y - ship.y;
    const d2 = dx * dx + dy * dy;
    const d = Math.sqrt(d2) || 1;
    if (d < b.r * 14) {
      const pull = (b.gravity * 9000) / Math.max(d2, b.r * b.r * 0.6);
      ship.vx += (dx / d) * pull * dt;
      ship.vy += (dy / d) * pull * dt;
    }
  }
}

export function stepShip(ship, input, system, dt, now, onEvent) {
  if (ship.dead) return;
  const speed = Math.hypot(ship.vx, ship.vy);

  // Steering: keys, or mouse — hold the mouse button and the ship turns
  // toward the cursor (screen-space target passed in via input.mouseWorld).
  if (input.left) ship.angle -= SHIP.turn * dt;
  if (input.right) ship.angle += SHIP.turn * dt;
  if (input.mouse.down && input.mouseWorld) {
    const want = Math.atan2(input.mouseWorld.y - ship.y, input.mouseWorld.x - ship.x);
    let d = (want - ship.angle) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    ship.angle += clamp(d, -SHIP.turn * dt, SHIP.turn * dt);
  }

  const boosting = input.boost && ship.fuel > 1 && (input.thrust || speed > 40);
  const thrustPower = SHIP.thrust * (boosting ? SHIP.boostMult : 1);
  ship.thrusting = false;
  ship.boosting = boosting;
  if (input.thrust || (input.mouse.down && input.mouseWorld)) {
    ship.vx += Math.cos(ship.angle) * thrustPower * dt;
    ship.vy += Math.sin(ship.angle) * thrustPower * dt;
    ship.thrusting = true;
    ship.fuel -= (boosting ? SHIP.boostDrain : SHIP.thrustDrain) * dt;
  }
  if (input.brake) {
    const s = Math.hypot(ship.vx, ship.vy);
    if (s > 5) {
      const f = Math.min(1, (SHIP.brake * dt) / s);
      ship.vx *= (1 - f); ship.vy *= (1 - f);
    }
    ship.fuel -= SHIP.thrustDrain * 0.5 * dt;
  }
  ship.fuel -= SHIP.idleDrain * dt;

  // Cap speed (soft: strong drag past the cap so a slingshot still feels fast).
  const s2 = Math.hypot(ship.vx, ship.vy);
  const cap = SHIP.maxSpeed * (boosting ? 1.35 : 1);
  if (s2 > cap) {
    const f = 1 - Math.min(0.9, ((s2 - cap) / cap) * 2.2 * dt);
    ship.vx *= f; ship.vy *= f;
  }

  applyGravity(ship, system, dt);
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // Stay inside the charted region; the edge pushes back gently.
  const M = 160;
  if (ship.x < M) { ship.x = M; ship.vx = Math.abs(ship.vx) * 0.5; }
  if (ship.x > 7200 - M) { ship.x = 7200 - M; ship.vx = -Math.abs(ship.vx) * 0.5; }
  if (ship.y < M) { ship.y = M; ship.vy = Math.abs(ship.vy) * 0.5; }
  if (ship.y > 7200 - M) { ship.y = 7200 - M; ship.vy = -Math.abs(ship.vy) * 0.5; }

  // Slingshot: fast pass close to a planet (not the black hole's maw).
  for (const p of system.planets) {
    const d = Math.sqrt(dist2(ship.x, ship.y, p.x, p.y));
    const spd = Math.hypot(ship.vx, ship.vy);
    if (d < p.r * 2.1 && spd > 380 && now - ship.slingshotAt > 8) {
      ship.slingshotAt = now;
      onEvent({ type: 'slingshot', x: ship.x, y: ship.y });
    }
  }

  // Collisions: planets are solid, asteroids scrape the hull.
  if (ship.invuln > 0) ship.invuln -= dt;
  for (const p of system.planets) {
    const d = Math.sqrt(dist2(ship.x, ship.y, p.x, p.y));
    const hitR = p.kind === 'hole' ? p.r * 0.55 : p.r + SHIP.radius;
    if (d < hitR) {
      const nx = (ship.x - p.x) / (d || 1), ny = (ship.y - p.y) / (d || 1);
      ship.x = p.x + nx * hitR; ship.y = p.y + ny * hitR;
      const into = ship.vx * nx + ship.vy * ny;
      if (into < 0) { ship.vx -= into * nx * 1.6; ship.vy -= into * ny * 1.6; }
      if (ship.invuln <= 0) {
        ship.hull -= p.kind === 'hole' ? 40 : 12;
        ship.invuln = 1.2;
        onEvent({ type: 'hit', x: ship.x, y: ship.y, hard: p.kind === 'hole' });
      }
    }
  }
  for (const a of system.asteroids) {
    const d = Math.sqrt(dist2(ship.x, ship.y, a.x, a.y));
    if (d < a.r + SHIP.radius * 0.7) {
      const nx = (ship.x - a.x) / (d || 1), ny = (ship.y - a.y) / (d || 1);
      ship.x = a.x + nx * (a.r + SHIP.radius);
      ship.y = a.y + ny * (a.r + SHIP.radius);
      ship.vx = nx * 120 + ship.vx * 0.4; ship.vy = ny * 120 + ship.vy * 0.4;
      if (ship.invuln <= 0) {
        ship.hull -= 7;
        ship.invuln = 1.0;
        onEvent({ type: 'hit', x: ship.x, y: ship.y, hard: false });
      }
    }
  }

  // Out of fuel: the ship drifts, helpless, until a scan refuels it.
  if (ship.fuel <= 0) {
    ship.fuel = 0;
    ship.vx *= (1 - 0.4 * dt); ship.vy *= (1 - 0.4 * dt);
  }
  if (ship.hull <= 0) {
    ship.hull = 0;
    ship.dead = true;
    onEvent({ type: 'destroyed', x: ship.x, y: ship.y });
  }

  // Ion trail (positions only; render draws the ribbon).
  ship.trail.push({ x: ship.x, y: ship.y, a: ship.thrusting ? 1 : 0.25 });
  if (ship.trail.length > 26) ship.trail.shift();
}
