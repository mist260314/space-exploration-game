// STELLAR DRIFT — tuning constants and the four star systems' palettes.
// One system per screenshot: each has a distinct colour identity so the four
// screenshots read as four different wonders, not four angles of one scene.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_W = 7200;
export const WORLD_H = 7200;

// Nebula wash extent: the 0.25-parallax background layer is wider than the
// playfield, so the wash canvas covers the whole 1280x720 screen at any
// camera position. A wash exactly the size of the world slides off-screen
// once the camera passes x 2720 / y 4680 and leaves a plain-sky edge that
// reads as a shifted background. The canvas represents this world range
// at quarter scale; filler nebulae live in the margins outside the
// playfield so the extra area is sky, not empty canvas.
export const NEBULA_EXTENT = { x0: -1280, y0: -1000, x1: 12000, y1: 10000, scale: 0.25 };

// Ship handling.
export const SHIP = {
  thrust: 260,        // px/s^2 main engine
  brake: 200,         // px/s^2 retro thrust
  turn: 3.4,          // rad/s
  boostMult: 2.1,     // Shift burst multiplier
  boostDrain: 26,     // fuel/s while boosting
  thrustDrain: 3.2,   // fuel/s while thrusting
  idleDrain: 0.35,    // fuel/s always (life support)
  radius: 14,
  maxSpeed: 460,
  scanRange: 340,     // pulse reaches this far
  scanRate: 34,       // %/s while an anomaly is inside a fresh pulse ring
  hullMax: 100,
  fuelMax: 100,
};

export const SCORE = {
  anomaly: 500,       // per fully scanned anomaly
  firstScanBonus: 250,// first anomaly of a system
  slingshot: 150,     // gravity assist above 380 speed near a planet
  systemClear: 1000,  // jump gate used
  timeBonusPerSec: 4, // left on the mission clock at completion
  comet: 150,         // sampling a comet with a scan pulse
};

// Comets: bright streaks that cross the system on a fixed schedule (seeded,
// so replays and screenshots reproduce). A scan pulse that catches one
// samples it for bonus points and a log line.
export const COMETS_PER_SYSTEM = 6;
export const COMET_SPEED = 260; // px/s across the sky

export const MISSION_TIME = 480; // seconds of mission clock for the whole run

// Four systems, in jump order. Each palette drives nebula, star, planets,
// anomaly glow and HUD accent so every screenshot has its own colour story.
export const SYSTEMS = [
  {
    id: 1, name: 'AURELIA', sub: 'Ringed Gas Giant',
    sky: ['#0a1230', '#14245c', '#1d3578'],
    nebula: ['#1c6dd9', '#2bb3ff', '#7a5cff', '#ff9d5c'],
    star: '#ffd9a0', starCore: '#fff3d6',
    accent: '#4fd8ff', accent2: '#ffb347',
    planets: [
      { kind: 'gas', r: 300, ring: true, bands: ['#ffe9a8', '#e86a2e', '#fff3c9', '#b84a12', '#f7c948', '#d97b2e', '#ffe1a0', '#9c4a16'], atmo: '#ffcf8a' },
      { kind: 'rock', r: 120, bands: ['#7d6a5f', '#5d4f45', '#9a8578'], atmo: '#c9a98f' },
      { kind: 'ice', r: 95, bands: ['#bfe3ff', '#8fc3e8', '#e8f6ff'], atmo: '#a8d8ff' },
    ],
    anomalies: ['relic', 'crystals', 'wreck', 'signal', 'monolith'],
    blurb: 'A gas giant wears its rings like a crown. Something old sleeps in them.',
  },
  {
    id: 2, name: 'VANTABLADE', sub: 'Black Hole Accretion Disk',
    sky: ['#0a0508', '#160a12', '#241028'],
    nebula: ['#ff5c1f', '#ff9d2e', '#c22eff', '#ff3d6e'],
    star: '#ff8a3d', starCore: '#ffe9c9',
    accent: '#ff7a3d', accent2: '#c22eff',
    planets: [
      { kind: 'hole', r: 210, ring: true, bands: ['#ff8a3d', '#ffb347', '#ff5c1f', '#7a1e5c'], atmo: '#ff9d5c' },
      { kind: 'rock', r: 110, bands: ['#6e5a6e', '#4a3d4a', '#8a7488'], atmo: '#b08aa8' },
      { kind: 'ice', r: 88, bands: ['#d9c2ff', '#a88fe8', '#f2e8ff'], atmo: '#c9a8ff' },
    ],
    anomalies: ['relic', 'wreck', 'signal', 'monolith', 'crystals'],
    blurb: 'Light itself bends around the dark. The disk sings in radio.',
  },
  {
    id: 3, name: 'THALEA', sub: 'Shattered Ringworld',
    sky: ['#06231a', '#0d3a2a', '#17503a'],
    nebula: ['#2effb8', '#7a5cff', '#b8ff5c', '#2ec8ff'],
    star: '#a8ffd9', starCore: '#eafff3',
    accent: '#3dffb0', accent2: '#b8ff5c',
    planets: [
      { kind: 'ringworld', r: 330, ring: false, bands: ['#3d8f6e', '#2a6e52', '#7ac8a0', '#1e4d38'], atmo: '#8affc9' },
      { kind: 'gas', r: 180, ring: true, bands: ['#5cb87a', '#3e8f5c', '#a8e8c0', '#2a6e4a'], atmo: '#a8e8c0' },
      { kind: 'rock', r: 100, bands: ['#6e7a5f', '#4f5a45', '#8a9a78'], atmo: '#a8c98f' },
    ],
    anomalies: ['relic', 'crystals', 'monolith', 'signal', 'wreck'],
    blurb: 'A ring the size of an orbit, broken. Someone built a world and left it.',
  },
  {
    id: 4, name: 'HELIODOR', sub: 'Twin Suns',
    sky: ['#1d1206', '#38240c', '#5c3d14'],
    nebula: ['#ffd95c', '#ff8a3d', '#ff5c8a', '#8a5cff'],
    star: '#ffe9a0', starCore: '#fffbe8',
    accent: '#ffd95c', accent2: '#ff5c8a',
    // Twin suns: a companion star rides beside the main one, so Heliodor
    // reads as a binary system and the finale has two suns in frame.
    twin: { dx: 750, dy: -120, r: 110, core: '#fff3d6', glow: '#ffe9a0' },
    planets: [
      { kind: 'gas', r: 260, ring: true, bands: ['#e8b85c', '#c98f3e', '#f2d88f', '#a86e2e'], atmo: '#ffd98a' },
      { kind: 'rock', r: 130, bands: ['#8a6a4f', '#6e5238', '#b08a68'], atmo: '#d9b08a' },
      { kind: 'ice', r: 100, bands: ['#ffe8b8', '#e8c98a', '#fff6dd'], atmo: '#ffe9a8' },
    ],
    anomalies: ['monolith', 'relic', 'signal', 'crystals', 'wreck'],
    blurb: 'Two suns share one sky. The last archive waits between them.',
  },
];

export const ANOMALY_DEFS = {
  relic:     { label: 'ANCIENT RELIC',   color: '#ffd95c', glyph: '◆', note: 'Precursor alloy. Older than the star.' },
  crystals:  { label: 'CRYSTAL FIELD',  color: '#7ae8ff', glyph: '✦', note: 'Resonant crystals, singing in chorus.' },
  wreck:     { label: 'LOST FREIGHTER', color: '#ff9d5c', glyph: '✚', note: 'Hull breach, crew log intact.' },
  signal:    { label: 'DEEP SIGNAL',    color: '#c28aff', glyph: '≋', note: 'A beacon repeating prime numbers.' },
  monolith:  { label: 'BLACK MONOLITH', color: '#e8e8f2', glyph: '▮', note: 'Perfectly smooth. Perfectly silent.' },
};

export const KEYS = {
  thrust: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  scan: ['Space'],
  boost: ['ShiftLeft', 'ShiftRight'],
  map: ['KeyM'],
  pause: ['KeyP', 'Escape'],
  restart: ['KeyR'],
  mute: ['KeyN'],
};
