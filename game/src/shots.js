// Deterministic screenshot scenes (?shot=...&seed=...). Each scene drives
// the game into a fixed, photogenic state so the four screenshots reproduce
// exactly and each shows a different system and moment.
//
//   start — System 1, autopilot cruising the gas giant's ring, a scan pulse
//           mid-flight and the first relic half-scanned.
//   play  — System 2, the ship skimming the black hole's accretion disk with
//           a scan pulse on a wreck and the gate charging.
//   map   — The star chart over system 3.
//   end   — Mission complete panel over system 4.

import { COMET_SPEED } from './config.js';

export function applyShot(game, shot, seed) {
  const g = game;
  if (shot === 'start') {
    g.setSystem(0, seed);
    g.mode = 'attract';
    g.time = 6.5;
    // Staged cover composition (ship is screen-centre, camera on ship):
    // the ringed giant fills the right half (centre ~930,300, disc fully
    // in frame), the ship rides its lower-left limb, and the relic being
    // scanned sits lower-left with the scan tether linking them. The
    // pose is frozen in shot mode, so it holds for any capture timing.
    const giant = g.system.planets[0];
    g.ship.x = giant.x - 290;
    g.ship.y = giant.y + 60;
    g.ship.angle = -0.45;
    g.ship.vx = 170; g.ship.vy = -80;
    g.ship.thrusting = true;
    g.ship.trail = [];
    for (let i = 12; i >= 0; i--) {
      g.ship.trail.push({ x: g.ship.x - Math.cos(g.ship.angle) * i * 9, y: g.ship.y - Math.sin(g.ship.angle) * i * 9, a: 1 });
    }
    g.camera.x = g.ship.x; g.camera.y = g.ship.y;
    const relic = g.system.anomalies.find((a) => a.kind === 'relic');
    relic.x = g.ship.x - 310; relic.y = g.ship.y + 160;
    relic.progress = 45;
    // Pin every anomaly so none drifts into the frame over the HUD; the
    // monolith's natural spot lands on the log panel, so park it off-frame.
    for (const a of g.system.anomalies) a.orbit = null;
    const monolith = g.system.anomalies.find((a) => a.kind === 'monolith');
    monolith.x = g.ship.x + 900; monolith.y = g.ship.y - 700;
    g.firePulse(true);
    // A comet streaking across the upper sky, in frame from the start
    // and still in frame after a couple of seconds of settle.
    g.comets.push({ x: g.ship.x + 180, y: g.ship.y - 280, vx: -COMET_SPEED, vy: COMET_SPEED * 0.28, color: '#a8e8ff', sampled: false, at: 0 });
    g.cometNext = 1;
    g.log.push('06:12  ANCIENT RELIC detected in the ring');
    g.log.push('06:14  Scan tether locked — 45% and climbing');
  } else if (shot === 'play') {
    g.setSystem(1, seed);
    g.mode = 'play';
    g.time = 42;
    // Park the ship just outside the accretion disk, nose toward a wreck,
    // close enough that the disk fills the left half of the frame.
    const hole = g.system.planets[0];
    g.ship.x = hole.x + hole.r * 1.55;
    g.ship.y = hole.y - hole.r * 0.4;
    // Nose along the flight path and give the ship real speed toward the
    // hole: the slingshot prediction arc integrates 1.2 s of flight, so a
    // 67 px/s drift only draws a ~120 px stub. At ~335 px/s the arc sweeps
    // a long visible curve down toward the disk. The ship is frozen in
    // shot mode (stepShip is skipped), so this velocity only shapes the
    // prediction arc, it never moves the staged pose.
    g.ship.angle = Math.PI * 0.85;
    g.ship.vx = -300; g.ship.vy = 150;
    g.ship.fuel = 71; g.ship.hull = 88;
    g.system.anomalies[1].progress = 45;
    g.system.anomalies[3].done = true;
    g.system.anomalies[3].progress = 100;
    g.firePulse(true);
    // Fill the right half of the frame: the anomaly being scanned (45%)
    // sits right of the ship with its glow, the wreck sits upper-right,
    // and a few asteroids drift through so the right side is not empty
    // black. Orbits are cleared so the staged poses hold for the capture.
    const a1 = g.system.anomalies[1];
    a1.x = g.ship.x + 380; a1.y = g.ship.y + 100; a1.orbit = null;
    const wreck = g.system.anomalies.find((a) => a.kind === 'wreck');
    if (wreck && wreck !== a1) {
      wreck.x = g.ship.x + 455; wreck.y = g.ship.y - 95; wreck.orbit = null;
    }
    // Pin every anomaly: an orbiting one (the signal rides a 3514-radius
    // orbit at 0.037 rad/s) drifts hundreds of px during the browser's
    // settle time and can wander into the frame over the discovery log.
    // With orbits cleared the staged poses hold exactly for the capture.
    for (const a of g.system.anomalies) a.orbit = null;
    // Asteroids big and bright enough to read as rock on black: the old
    // r 12-25 / shade 0.8 stones were dark grey on a black sky and
    // vanished. These are larger and lit (shade 1.5 -> rgb ~165,150,142).
    // Scattered, not arced: a neat diagonal row of grey polygons read as
    // a UI element. Varied spots/sizes in the empty lower-right and
    // upper-middle, clear of the log panel and minimap.
    const stagedRocks = [
      [210, 250, 24], [350, 205, 17], [500, 120, 28], [120, 305, 15],
      [-430, 265, 20], [80, -300, 16], [-150, -300, 14], [430, 290, 13],
    ];
    stagedRocks.forEach(([dx, dy, r], i) => {
      g.system.asteroids.push({
        x: g.ship.x + dx, y: g.ship.y + dy,
        r, rot: i * 0.7, spin: 0.2, drift: 0, shade: 1.35,
      });
    });
    // A live scan chain shows in the HUD (chain x2, +25%).
    g.chain = 2;
    g.chainAt = g.time;
    // A comet arcing past the disk, upper right of the frame.
    g.comets.push({ x: g.ship.x + 380, y: g.ship.y - 290, vx: -COMET_SPEED * 0.9, vy: COMET_SPEED * 0.35, color: '#ffd9a0', sampled: false, at: 0 });
    g.cometNext = 1;
    g.score = 2350;
    g.data = 38;
    g.log.push('11:02  ✓ DEEP SIGNAL decoded — prime numbers');
    g.log.push('11:20  LOST FREIGHTER in the disk glare');
    g.log.push('11:21  Scan pulse away — hold position');
    g.camera.x = g.ship.x; g.camera.y = g.ship.y;
  } else if (shot === 'map') {
    g.setSystem(2, seed);
    g.mode = 'play';
    g.time = 120;
    g.mapOpen = true;
    g.score = 7400;
    g.data = 61;
    g.system.anomalies[0].done = true;
    g.system.anomalies[0].progress = 100;
    g.system.anomalies[2].done = true;
    g.system.anomalies[2].progress = 100;
    g.log.push('18:40  ✓ ANCIENT RELIC catalogued');
    g.log.push('19:05  ✓ BLACK MONOLITH — silent, as always');
    g.camera.x = g.ship.x; g.camera.y = g.ship.y;
  } else if (shot === 'end') {
    g.setSystem(3, seed);
    g.mode = 'complete';
    g.time = 380;
    g.score = 18450;
    g.data = 100;
    g.timeLeft = 96;
    for (const a of g.system.anomalies) { a.done = true; a.progress = 100; }
    g.log.push('31:10  ✓ BLACK MONOLITH — the last piece');
    g.log.push('31:12  ARCHIVE COMPLETE — all four systems');
    // Frame both suns: park the ship so the main star sits upper-left
    // and the companion upper-right, ship low-centre, so the finale has
    // two suns in frame instead of empty black.
    // Ship = star + (340, 130) -> star core at screen (300, 230), fully
    // in frame, and the companion core at (1050, 110) with its 68-px
    // radius also fully in frame (42 px top margin), so neither sun is
    // cut by an edge.
    const st = g.system.star;
    g.ship.x = st.x + 340;
    g.ship.y = st.y + 130;
    g.camera.x = g.ship.x; g.camera.y = g.ship.y;
    // Big celebration fireworks, pre-seeded at fixed spots. The ambient
    // celebration in main.js only throws small 9 px sparks, which read
    // as dots; these are large 13-20 px bursts with a long life so they
    // are still bright at capture. Positions are screen targets converted
    // to world coords via the camera (== ship here). Centres stay clear
    // of the results panel (x 210-1070, y 248-472) and the minimap.
    const fwCenters = [
      { sx: 330, sy: 130 }, { sx: 980, sy: 120 },
      { sx: 900, sy: 600 }, { sx: 180, sy: 600 },
    ];
    const fwColors = ['#ffd95c', '#8affc9', '#4fd8ff', '#ff8ab0', '#c28aff'];
    for (const c of fwCenters) {
      const wx = g.camera.x + (c.sx - 640), wy = g.camera.y + (c.sy - 360);
      for (let i = 0; i < 42; i++) {
        const a = (i / 42) * Math.PI * 2;
        const d = 26 + ((i * 37) % 78);
        g.particles.push({
          x: wx + Math.cos(a) * d, y: wy + Math.sin(a) * d, ox: wx, oy: wy,
          t: g.time, life: 8, color: fwColors[i % fwColors.length],
          size: 6 + ((i * 7) % 6),
        });
      }
    }
  }
}
