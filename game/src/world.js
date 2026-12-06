// Star-system generation. Each system is fully determined by its seed: the
// star, three planets (one of them the visual anchor), five anomalies worth
// scanning, asteroid belts and a jump gate that opens once the system is
// mapped. Layouts keep the anchor planet near the spawn so the opening shot
// is always dense with wonder, never empty black.

import { SYSTEMS, WORLD_W, WORLD_H, ANOMALY_DEFS, COMETS_PER_SYSTEM, COMET_SPEED, NEBULA_EXTENT } from './config.js';
import { makeRng, range, pick, shuffle, clamp } from './random.js';

export function buildSystem(index, seed) {
  const def = SYSTEMS[index % SYSTEMS.length];
  const rng = makeRng(seed * 7919 + index * 104729 + 13);
  const cx = WORLD_W / 2, cy = WORLD_H / 2;

  // The star sits off-centre so the map has a bright corner and a dark one.
  const star = { x: cx + range(rng, -900, -500), y: cy + range(rng, -700, -300), r: 150 };

  // Planets: the anchor (first in the palette list) is placed near the
  // spawn corridor; the others spread out across the map.
  const planets = def.planets.map((p, i) => {
    let x, y;
    if (i === 0) { x = cx + range(rng, 500, 900); y = cy + range(rng, -350, 250); }
    else if (i === 1) { x = cx + range(rng, -2200, -1400); y = cy + range(rng, 900, 1600); }
    else { x = cx + range(rng, 1300, 2100); y = cy + range(rng, 1100, 1800); }
    return {
      ...p, x, y,
      rotSpeed: range(rng, -0.02, 0.02),
      // Gravity strength scales with radius; the anchor pulls hardest.
      gravity: p.r * (p.kind === 'hole' ? 2.6 : 1.15),
      moons: p.kind === 'gas' ? 2 : (rng() < 0.5 ? 1 : 0),
      moonAngle: range(rng, 0, Math.PI * 2),
      moonDist: p.r + range(rng, 90, 160),
      seed: Math.floor(rng() * 1e9),
    };
  });

  // Anomalies: one of each kind, scattered but always within reach of the
  // anchor planet so the player meets something within the first minute.
  const kinds = shuffle(rng, def.anomalies);
  const anomalies = kinds.map((kind, i) => {
    const a = ANOMALY_DEFS[kind];
    let x, y;
    if (i === 0) { // first anomaly hugs the anchor planet's ring
      const p0 = planets[0];
      const ang = range(rng, -0.6, 0.9);
      x = p0.x + Math.cos(ang) * (p0.r + 420);
      y = p0.y + Math.sin(ang) * (p0.r + 420);
    } else {
      x = clamp(cx + range(rng, -2600, 2600), 300, WORLD_W - 300);
      y = clamp(cy + range(rng, -2400, 2400), 300, WORLD_H - 300);
    }
    // Some anomalies drift on a slow orbit around a planet. The orbit is
    // derived from the placed position, so nothing teleports on frame one.
    let orbit = null;
    if (rng() < 0.4) {
      const host = planets[i % planets.length];
      orbit = {
        cx: host.x, cy: host.y, r: Math.hypot(x - host.x, y - host.y),
        speed: range(rng, 0.02, 0.05) * (rng() < 0.5 ? 1 : -1),
        angle: Math.atan2(y - host.y, x - host.x),
      };
    }
    return {
      id: i, kind, label: a.label, color: a.color, glyph: a.glyph, note: a.note,
      x, y, r: kind === 'monolith' ? 26 : 34,
      progress: 0, done: false, pulse: range(rng, 0, Math.PI * 2),
      orbit,
    };
  });

  // Asteroid belts: two arcs of drifting rock, hazards and scenery at once.
  const asteroids = [];
  for (let b = 0; b < 2; b++) {
    const bx = cx + (b === 0 ? -1500 : 1500) + range(rng, -400, 400);
    const by = cy + (b === 0 ? 1300 : -1400) + range(rng, -300, 300);
    const n = 26;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + range(rng, -0.1, 0.1);
      const rad = range(rng, 320, 620);
      asteroids.push({
        x: bx + Math.cos(ang) * rad, y: by + Math.sin(ang) * rad * 0.55,
        r: range(rng, 10, 30), rot: range(rng, 0, Math.PI * 2),
        spin: range(rng, -0.4, 0.4), drift: range(rng, 2, 9),
        shade: range(rng, 0.55, 1),
      });
    }
  }

  // Jump gate: far corner, dormant until the system is mapped.
  const gate = {
    x: WORLD_W - 700, y: WORLD_H - 700, r: 90,
    open: false, charge: 0,
  };

  // Comet schedule: bright streaks crossing the system on fixed times, so
  // replays and screenshots reproduce. Each comet enters from a world edge
  // and flies straight across; the first one is early so the opening shot
  // already has a streak in the sky.
  const comets = [];
  for (let i = 0; i < COMETS_PER_SYSTEM; i++) {
    const fromLeft = rng() < 0.5;
    const ang = range(rng, -0.5, 0.5) + (fromLeft ? 0 : Math.PI);
    const y0 = range(rng, 800, WORLD_H - 800);
    comets.push({
      at: 8 + i * range(rng, 55, 80),
      x: fromLeft ? -100 : WORLD_W + 100,
      y: y0,
      vx: Math.cos(ang) * COMET_SPEED,
      vy: Math.sin(ang) * COMET_SPEED * 0.5,
      color: pick(rng, ['#a8e8ff', '#ffd9a0', '#c9b8ff']),
      sampled: false,
    });
  }

  // Background stars: three parallax layers, fixed per system.
  // Layer 0 is the deep field; layer 2 is the bright foreground.
  // A diagonal milky-way band concentrates extra stars so the sky
  // never reads as empty black from any camera angle.
  // Real starfield: sizes, brightness and colours vary like a real sky —
  // blue-white, white, yellow-white, orange; the deep layer is dimmer
  // and bluer, the foreground layer brighter and warmer. No two stars
  // read the same, so the sky looks photographed, not stamped.
  const STAR_COLORS = ['#cfe4ff', '#ffffff', '#fff3d6', '#ffd9a0', '#ffb347'];
  const STAR_W = [0.30, 0.25, 0.25, 0.12, 0.08];
  function starColor() {
    let t = rng(), acc = 0;
    for (let i = 0; i < STAR_COLORS.length; i++) { acc += STAR_W[i]; if (t <= acc) return STAR_COLORS[i]; }
    return '#ffffff';
  }
  const stars = [];
  for (let layer = 0; layer < 3; layer++) {
    const n = [260, 170, 90][layer];
    for (let i = 0; i < n; i++) {
      stars.push({
        x: rng() * WORLD_W, y: rng() * WORLD_H,
        r: range(rng, 0.8, 1.8 + layer * 0.9),
        tw: range(rng, 0, Math.PI * 2),
        layer,
        color: starColor(),
        alpha: range(rng, 0.30 + layer * 0.20, 0.55 + layer * 0.22),
      });
    }
  }
  // Milky-way band: a diagonal river of faint stars across the map.
  for (let i = 0; i < 420; i++) {
    const t = rng();
    const bx = t * WORLD_W;
    const by = t * WORLD_H * 0.85 + WORLD_H * 0.05 + range(rng, -420, 420);
    stars.push({
      x: clamp(bx, 0, WORLD_W), y: clamp(by, 0, WORLD_H),
      r: range(rng, 0.6, 1.5),
      tw: range(rng, 0, Math.PI * 2),
      layer: 0,
      color: rng() < 0.6 ? '#cfe4ff' : '#ffffff',
      alpha: range(rng, 0.25, 0.55),
    });
  }
  // A few bright hero stars with visible sparkle.
  for (let i = 0; i < 14; i++) {
    stars.push({
      x: rng() * WORLD_W, y: rng() * WORLD_H,
      r: range(rng, 2.4, 3.4),
      tw: range(rng, 0, Math.PI * 2),
      layer: 2,
      color: starColor(),
      alpha: range(rng, 0.9, 1),
      hero: true,
    });
  }

  // Nebula blobs: big soft colour washes, fixed per system.
  // Brighter and more numerous than before so every frame has colour.
  // Each blob carries offset wisps and thin filament arcs, so it reads
  // as a real emission nebula — layered, translucent, soft-edged —
  // instead of one flat disc of colour.
  const nebulae = [];
  for (let i = 0; i < 14; i++) {
    const nr = range(rng, 600, 1500);
    const wisps = [];
    for (let w = 0; w < 3; w++) {
      wisps.push({
        dx: range(rng, -0.35, 0.35) * nr, dy: range(rng, -0.35, 0.35) * nr,
        r: range(rng, 0.3, 0.6) * nr,
        color: pick(rng, def.nebula),
        alpha: range(rng, 0.06, 0.14),
      });
    }
    const filaments = [];
    for (let f = 0; f < 2; f++) {
      filaments.push({
        a0: range(rng, 0, Math.PI * 2),
        span: range(rng, 0.6, 1.4),
        rr: range(rng, 0.35, 0.8) * nr,
        width: range(rng, 2, 6),
        color: pick(rng, def.nebula),
        alpha: range(rng, 0.05, 0.10),
      });
    }
    nebulae.push({
      x: rng() * WORLD_W, y: rng() * WORLD_H,
      r: nr,
      color: pick(rng, def.nebula),
      alpha: range(rng, 0.10, 0.22),
      wisps, filaments,
    });
  }

  // Filler nebulae in the parallax margins (outside the playfield). The
  // wash layer is wider than the world so it covers the screen at any
  // camera position; without clouds out there the margins would be bare
  // sky at the map edges. Generated AFTER the main clouds so the main
  // clouds' RNG sequence — and therefore the verified screenshot look —
  // is untouched. Fillers get the richer structure (4 wisps, finer
  // filaments) since they are new.
  let fillers = 0;
  let guard = 0;
  while (fillers < 16 && guard++ < 300) {
    const fx = range(rng, NEBULA_EXTENT.x0, NEBULA_EXTENT.x1);
    const fy = range(rng, NEBULA_EXTENT.y0, NEBULA_EXTENT.y1);
    if (fx > -200 && fx < WORLD_W + 200 && fy > -200 && fy < WORLD_H + 200) continue;
    const nr = range(rng, 600, 1500);
    const wisps = [];
    for (let w = 0; w < 4; w++) {
      wisps.push({
        dx: range(rng, -0.35, 0.35) * nr, dy: range(rng, -0.35, 0.35) * nr,
        r: range(rng, 0.3, 0.6) * nr,
        color: pick(rng, def.nebula),
        alpha: range(rng, 0.06, 0.14),
      });
    }
    const filaments = [];
    for (let f = 0; f < 3; f++) {
      filaments.push({
        a0: range(rng, 0, Math.PI * 2),
        span: range(rng, 0.6, 1.6),
        rr: range(rng, 0.3, 0.85) * nr,
        width: range(rng, 1, 4),
        color: pick(rng, def.nebula),
        alpha: range(rng, 0.05, 0.11),
      });
    }
    nebulae.push({
      x: fx, y: fy,
      r: nr,
      color: pick(rng, def.nebula),
      alpha: range(rng, 0.10, 0.22),
      wisps, filaments,
    });
    fillers++;
  }

  return {
    index, def, seed, star, planets, anomalies, asteroids, gate, stars, nebulae, comets,
    // Spawn: just left of the anchor planet, facing it, so the first frame
    // already shows the giant, its ring and the first anomaly.
    spawn: { x: planets[0].x - planets[0].r - 620, y: planets[0].y + 60, angle: 0 },
  };
}
