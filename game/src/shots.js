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
    g.autopilot(6.5);
    g.firePulse(true);
    g.system.anomalies[0].progress = 62;
    // A comet streaking across the upper sky, in frame from the start.
    g.comets.push({ x: g.ship.x + 430, y: g.ship.y - 250, vx: -COMET_SPEED, vy: COMET_SPEED * 0.28, color: '#a8e8ff', sampled: false, at: 0 });
    g.cometNext = 1;
    g.log.push('06:12  ANCIENT RELIC detected in the ring');
    g.log.push('06:14  Scan pulse away — 62% and climbing');
  } else if (shot === 'play') {
    g.setSystem(1, seed);
    g.mode = 'play';
    g.time = 42;
    // Park the ship just outside the accretion disk, nose toward a wreck,
    // close enough that the disk fills the left half of the frame.
    const hole = g.system.planets[0];
    g.ship.x = hole.x + hole.r * 1.55;
    g.ship.y = hole.y - hole.r * 0.4;
    g.ship.angle = Math.PI * 0.9;
    g.ship.vx = -60; g.ship.vy = 30;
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
      wreck.x = g.ship.x + 300; wreck.y = g.ship.y - 210; wreck.orbit = null;
    }
    for (let i = 0; i < 8; i++) {
      g.system.asteroids.push({
        x: g.ship.x + 180 + i * 55, y: g.ship.y - 240 + ((i * 67) % 420),
        r: 12 + ((i * 13) % 14), rot: i * 0.7, spin: 0.2, drift: 0, shade: 0.8,
      });
    }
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
    const st = g.system.star;
    g.ship.x = st.x + 380;
    g.ship.y = st.y + 140;
    g.camera.x = g.ship.x; g.camera.y = g.ship.y;
  }
}
