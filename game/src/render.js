// All drawing. Static art (nebula wash, planet sprites, accretion disk) is
// pre-rendered once per system to offscreen canvases; the frame loop only
// does drawImage / fillRect / strokes, so 60 FPS holds on any machine.
// No shadowBlur in the hot path.

import { VIEW_W, VIEW_H, WORLD_W, WORLD_H, SHIP, ANOMALY_DEFS, NEBULA_EXTENT } from './config.js';
import { makeRng, range, clamp, lerp } from './random.js';
import { applyGravity } from './physics.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w));
  c.height = Math.max(2, Math.round(h));
  return c;
}

function text(ctx, s, x, y, font, color, align = 'left', outline = 'rgba(2,4,12,0.85)') {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (outline) { ctx.lineWidth = 4; ctx.strokeStyle = outline; ctx.strokeText(s, x, y); }
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

// --- Planet sprite pre-render ------------------------------------------------
function renderPlanetSprite(p, def) {
  const pad = p.ring ? p.r * 1.9 : 90;
  const S = (p.r + pad) * 2;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const cx = S / 2, cy = S / 2;
  const rng = makeRng(p.seed);

  if (p.kind === 'hole') {
    // Accretion disk: bright ring with hot inner edge, dark centre.
    const disk = g.createRadialGradient(cx, cy, p.r * 0.55, cx, cy, p.r * 1.05);
    disk.addColorStop(0, 'rgba(255,60,20,0)');
    disk.addColorStop(0.55, 'rgba(255,140,61,0.95)');
    disk.addColorStop(0.75, 'rgba(255,220,150,0.95)');
    disk.addColorStop(0.9, 'rgba(255,110,45,0.75)');
    disk.addColorStop(1, 'rgba(120,20,60,0)');
    g.fillStyle = disk;
    g.beginPath(); g.arc(cx, cy, p.r * 1.05, 0, Math.PI * 2); g.fill();
    // Hot blobs on the disk: more of them, wider sizes, so the disk has
    // real texture — bright knots and turbulent clumps, not a smooth wash.
    for (let i = 0; i < 40; i++) {
      const a = rng() * Math.PI * 2, rr = p.r * (0.60 + rng() * 0.38);
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.9;
      const rad = range(rng, 10, 60);
      const b = g.createRadialGradient(x, y, 0, x, y, rad);
      b.addColorStop(0, `rgba(255,230,170,${range(rng, 0.55, 0.95).toFixed(2)})`);
      b.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = b;
      g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
    // Dark turbulent streaks in the disk: thin arcs that break the glow
    // up so it reads as churning gas, not a painted ring.
    for (let i = 0; i < 12; i++) {
      const a0 = rng() * Math.PI * 2, span = range(rng, 0.25, 0.7);
      const rr = p.r * range(rng, 0.62, 0.98);
      g.strokeStyle = `rgba(60,8,20,${range(rng, 0.10, 0.28).toFixed(2)})`;
      g.lineWidth = range(rng, 3, 9);
      g.beginPath(); g.arc(cx, cy, rr, a0, a0 + span); g.stroke();
    }
    // Doppler beaming: the approaching side of the disk (upper-left here)
    // is far brighter than the receding side — the M87* signature. Wedges
    // around the annulus, brightness following a cosine around the beam
    // direction; 'lighter' so they glow instead of painting over.
    // Contrast pushed hard: the bright side glows, the dim side barely
    // lifts, so the asymmetry is obvious at a glance.
    g.save();
    g.globalCompositeOperation = 'lighter';
    const beam = -Math.PI * 0.75;
    const NW = 36;
    for (let i = 0; i < NW; i++) {
      const a0 = (i / NW) * Math.PI * 2, a1 = ((i + 1) / NW) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      const bright = 0.5 + 0.5 * Math.cos(am - beam);
      g.fillStyle = `rgba(255,190,110,${(0.03 + 0.52 * bright).toFixed(3)})`;
      g.beginPath();
      g.arc(cx, cy, p.r * 1.05, a0, a1);
      g.arc(cx, cy, p.r * 0.55, a1, a0, true);
      g.closePath(); g.fill();
    }
    g.restore();
    // Receding side darkening: the far side of the disk is genuinely dim,
    // so the bright side reads brighter by contrast.
    g.save();
    const dimA0 = beam + Math.PI - 0.9, dimA1 = beam + Math.PI + 0.9;
    g.fillStyle = 'rgba(8,2,16,0.16)';
    g.beginPath();
    g.arc(cx, cy, p.r * 1.05, dimA0, dimA1);
    g.arc(cx, cy, p.r * 0.55, dimA1, dimA0, true);
    g.closePath(); g.fill();
    g.restore();
    // Event horizon: pure black, thin photon ring.
    g.fillStyle = '#000';
    g.beginPath(); g.arc(cx, cy, p.r * 0.55, 0, Math.PI * 2); g.fill();
    // Photon ring: bright and crisp, with a second faint outer ring so
    // the edge of the shadow reads as light bent around it.
    g.strokeStyle = 'rgba(255,225,175,0.98)';
    g.lineWidth = 4;
    g.beginPath(); g.arc(cx, cy, p.r * 0.57, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,220,170,0.35)';
    g.lineWidth = 6;
    g.beginPath(); g.arc(cx, cy, p.r * 0.63, 0, Math.PI * 2); g.stroke();
    // Inner glow just outside the photon ring.
    g.strokeStyle = 'rgba(255,240,210,0.35)';
    g.lineWidth = 7;
    g.beginPath(); g.arc(cx, cy, p.r * 0.62, 0, Math.PI * 2); g.stroke();
    // Gravitational lensing: the far side of the disk shows as a bright
    // arc arcing over the top of the shadow — wider and brighter now.
    g.strokeStyle = 'rgba(255,214,150,0.68)';
    g.lineWidth = p.r * 0.09;
    g.beginPath(); g.arc(cx, cy, p.r * 0.66, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    return { canvas: c, ox: cx, oy: cy };
  }

  if (p.kind === 'ringworld') {
    // A broken arc of a colossal ring: draw the band as a thick stroked arc
    // with panel lines and a gap where it shattered.
    g.lineCap = 'butt';
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = p.bands[i % p.bands.length];
      g.lineWidth = p.r * 0.16;
      g.beginPath();
      g.arc(cx, cy, p.r * (0.92 + i * 0.05), Math.PI * 0.15, Math.PI * 1.42);
      g.stroke();
    }
    // Lit top edge so the band reads as a built structure, not a flat disc.
    g.strokeStyle = 'rgba(220,255,235,0.35)';
    g.lineWidth = p.r * 0.02;
    g.beginPath();
    g.arc(cx, cy, p.r * 0.845, Math.PI * 0.15, Math.PI * 1.42);
    g.stroke();
    // Panel seams.
    g.strokeStyle = 'rgba(10,30,20,0.6)';
    g.lineWidth = 2;
    for (let a = Math.PI * 0.2; a < Math.PI * 1.4; a += 0.12) {
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * p.r * 0.86, cy + Math.sin(a) * p.r * 0.86);
      g.lineTo(cx + Math.cos(a) * p.r * 1.0, cy + Math.sin(a) * p.r * 1.0);
      g.stroke();
    }
    // Shattered ends glow faintly.
    for (const a of [Math.PI * 0.15, Math.PI * 1.42]) {
      const x = cx + Math.cos(a) * p.r * 0.93, y = cy + Math.sin(a) * p.r * 0.93;
      const b = g.createRadialGradient(x, y, 0, x, y, 60);
      b.addColorStop(0, 'rgba(140,255,200,0.7)');
      b.addColorStop(1, 'rgba(140,255,200,0)');
      g.fillStyle = b;
      g.beginPath(); g.arc(x, y, 60, 0, Math.PI * 2); g.fill();
    }
    return { canvas: c, ox: cx, oy: cy };
  }

  // Rocky / ice / gas: banded sphere with craters, terminator and rim light.
  // The ring's back half is drawn first, dimmer, so it passes behind the
  // planet; the front half comes after the disc, in front of it. That
  // depth split is what makes the ring read as a 3D structure.
  // The two halves meet exactly at the left/right tips (angles 0 and PI),
  // so the ring is one unbroken ellipse — a gap there reads as a broken ring.
  if (p.ring) {
    g.save();
    g.translate(cx, cy);
    g.rotate(-0.42);
    g.strokeStyle = 'rgba(240,200,130,0.32)';
    g.lineWidth = p.r * 0.10;
    g.beginPath(); g.ellipse(0, 0, p.r * 1.85, p.r * 0.42, 0, Math.PI, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(214,140,60,0.26)';
    g.lineWidth = p.r * 0.06;
    g.beginPath(); g.ellipse(0, 0, p.r * 1.68, p.r * 0.38, 0, Math.PI, Math.PI * 2); g.stroke();
    // Inner bright lane, dimmed like the other back-half lanes: without it
    // the inner lane stops dead at both tips while the outer lanes
    // continue, a visible break in the ellipse.
    g.strokeStyle = 'rgba(255,230,170,0.23)';
    g.lineWidth = p.r * 0.035;
    g.beginPath(); g.ellipse(0, 0, p.r * 1.48, p.r * 0.33, 0, Math.PI, Math.PI * 2); g.stroke();
    g.restore();
  }
  const bands = p.bands;
  // Clip to the disc FIRST, then build each band path. (Clipping after
  // building the path discards it — beginPath() for the clip circle
  // replaces the band polygon, so every band filled the whole disc and
  // only the last, muddiest colour survived: a flat brown planet.)
  g.save();
  g.beginPath(); g.arc(cx, cy, p.r, 0, Math.PI * 2); g.clip();
  for (let i = 0; i < bands.length; i++) {
    g.fillStyle = bands[i];
    const y0 = cy - p.r + (i * 2 * p.r) / bands.length;
    const y1 = cy - p.r + ((i + 1) * 2 * p.r) / bands.length;
    g.beginPath();
    g.moveTo(cx - p.r, y0);
    // Wavy band edges — strong turbulence so the giant reads as weather,
    // not a flat painted disc.
    for (let x = -p.r; x <= p.r; x += 14) {
      const yy = y0 + Math.sin(x * 0.05 + i * 2.1 + p.seed % 7) * 9 + Math.sin(x * 0.013 + i * 1.3) * 7;
      g.lineTo(cx + x, yy);
    }
    for (let x = p.r; x >= -p.r; x -= 14) {
      const yy = y1 + Math.sin(x * 0.05 + i * 1.7) * 9 + Math.sin(x * 0.011 + i * 0.9) * 7;
      g.lineTo(cx + x, yy);
    }
    g.closePath();
    g.fill();
  }
  g.restore();
  // Cloud turbulence: soft light/dark streaks along the bands so the
  // surface reads as weather, not flat paint. Clipped to the disc.
  // Two passes: broad soft streaks plus fine thin filaments inside the
  // bands, so the cloud decks have visible texture at screenshot size.
  g.save();
  g.beginPath(); g.arc(cx, cy, p.r, 0, Math.PI * 2); g.clip();
  for (let i = 0; i < 80; i++) {
    const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * p.r * 0.85;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    const w = range(rng, 14, 62), h = range(rng, 3, 10);
    g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)';
    g.beginPath(); g.ellipse(x, y, w, h, Math.sin(a * 2) * 0.3, 0, Math.PI * 2); g.fill();
  }
  // Fine band filaments: long thin bright/dark threads running along the
  // bands, the frayed edges real cloud decks have.
  for (let i = 0; i < 46; i++) {
    const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * p.r * 0.9;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    const w = range(rng, 30, 90), h = range(rng, 1, 2.5);
    g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.11)';
    g.beginPath(); g.ellipse(x, y, w, h, (rng() - 0.5) * 0.5, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  // Craters / storms.
  for (let i = 0; i < (p.kind === 'gas' ? 4 : 14); i++) {
    const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * p.r * 0.8;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    const cr = p.kind === 'gas' ? range(rng, 14, 34) : range(rng, 4, 13);
    g.fillStyle = p.kind === 'gas' ? 'rgba(255,240,200,0.35)' : 'rgba(0,0,0,0.28)';
    g.beginPath(); g.ellipse(x, y, cr, cr * 0.7, rng() * 3, 0, Math.PI * 2); g.fill();
  }
  // Great storm: a big rust-red oval with a pale rim, the giant's eye.
  // Larger and hotter than before so the cover shot has a focal point.
  if (p.kind === 'gas') {
    const sx = cx + p.r * 0.28, sy = cy + p.r * 0.34;
    const sg = g.createRadialGradient(sx, sy, 0, sx, sy, p.r * 0.34);
    sg.addColorStop(0, 'rgba(232,80,30,0.98)');
    sg.addColorStop(0.7, 'rgba(190,58,20,0.9)');
    sg.addColorStop(1, 'rgba(190,58,20,0)');
    g.fillStyle = sg;
    g.beginPath(); g.ellipse(sx, sy, p.r * 0.34, p.r * 0.19, 0.1, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,220,180,0.6)';
    g.lineWidth = 3;
    g.beginPath(); g.ellipse(sx, sy, p.r * 0.34, p.r * 0.19, 0.1, 0, Math.PI * 2); g.stroke();
    // Spiral arms inside the storm: broken concentric arcs winding inward,
    // so the eye reads as a rotating vortex, not a flat oval.
    for (let k = 0; k < 3; k++) {
      const sr = p.r * (0.27 - k * 0.07);
      g.strokeStyle = `rgba(255,235,200,${(0.34 - k * 0.08).toFixed(2)})`;
      g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(sx, sy, sr, sr * 0.56, 0.1, 0.3 + k * 0.5, Math.PI * 1.7 + k * 0.5); g.stroke();
    }
    // Smaller storm vortices elsewhere on the disc — weather has more
    // than one eye.
    for (let v = 0; v < 2; v++) {
      const vx = cx + range(rng, -0.55, 0.55) * p.r, vy = cy + range(rng, -0.5, 0.5) * p.r;
      const vr = range(rng, 18, 42);
      for (let k = 0; k < 3; k++) {
        g.strokeStyle = `rgba(255,235,200,${(0.28 - k * 0.07).toFixed(2)})`;
        g.lineWidth = 2.5;
        g.beginPath(); g.ellipse(vx, vy, vr - k * 6, (vr - k * 6) * 0.55, 0.3, 0, Math.PI * 2); g.stroke();
      }
    }
  }
  // The ring's shadow falls across the planet as a soft dark diagonal
  // band, along the ring plane — the shadow moves with the ring, not
  // with the light, so it lives in the sprite.
  if (p.ring) {
    g.save();
    g.beginPath(); g.arc(cx, cy, p.r, 0, Math.PI * 2); g.clip();
    g.translate(cx, cy);
    g.rotate(-0.42);
    const sh = g.createLinearGradient(0, -p.r * 0.28, 0, p.r * 0.28);
    sh.addColorStop(0, 'rgba(2,3,10,0)');
    sh.addColorStop(0.5, 'rgba(2,3,10,0.14)');
    sh.addColorStop(1, 'rgba(2,3,10,0)');
    g.fillStyle = sh;
    g.fillRect(-p.r * 1.2, -p.r * 0.28, p.r * 2.4, p.r * 0.56);
    g.restore();
  }
  // The terminator, rim light and atmosphere glow are NOT painted here:
  // they are drawn in world space in draw(), aligned to the star, so the
  // light never rotates with the planet's surface — one sun, one shadow.
  // Ring, drawn in the sprite for gas giants: three ellipses, front half
  // in front of the disc (the back half was drawn before the bands).
  // Front arcs run the full 0–PI so they meet the back half exactly at the
  // left/right tips: one unbroken ellipse, no gap at either end.
  if (p.ring) {
    g.save();
    g.translate(cx, cy);
    g.rotate(-0.42);
    g.strokeStyle = 'rgba(240,200,130,0.7)';
    g.lineWidth = p.r * 0.10;
    g.beginPath(); g.ellipse(0, 0, p.r * 1.85, p.r * 0.42, 0, 0, Math.PI); g.stroke();
    g.strokeStyle = 'rgba(214,140,60,0.55)';
    g.lineWidth = p.r * 0.06;
    g.beginPath(); g.ellipse(0, 0, p.r * 1.68, p.r * 0.38, 0, 0, Math.PI); g.stroke();
    g.strokeStyle = 'rgba(255,230,170,0.5)';
    g.lineWidth = p.r * 0.035;
    g.beginPath(); g.ellipse(0, 0, p.r * 1.48, p.r * 0.33, 0, 0, Math.PI); g.stroke();
    // Cassini-style division: a thin dark gap between the middle and inner
    // lanes, so the ring reads as separate bands, not one flat ribbon.
    g.strokeStyle = 'rgba(20,8,2,0.38)';
    g.lineWidth = p.r * 0.022;
    g.beginPath(); g.ellipse(0, 0, p.r * 1.58, p.r * 0.355, 0, 0, Math.PI); g.stroke();
    // Faint outer halo: a whisper of dust beyond the main band.
    g.strokeStyle = 'rgba(255,225,180,0.16)';
    g.lineWidth = p.r * 0.05;
    g.beginPath(); g.ellipse(0, 0, p.r * 2.02, p.r * 0.46, 0, 0, Math.PI); g.stroke();
    // Ring grain: icy particles catching the light along the band.
    // Full front range (0–PI) so the grain reaches both tips, sizes and
    // brightness vary so the band has texture instead of a smooth wash.
    const lanes = [[1.85, 0.42], [1.68, 0.38], [1.48, 0.33]];
    for (let i = 0; i < 220; i++) {
      const t = Math.PI * rng();
      const lane = lanes[i % 3];
      const ex = Math.cos(t) * p.r * lane[0], ey = Math.sin(t) * p.r * lane[1];
      g.fillStyle = rng() < 0.5
        ? `rgba(255,235,200,${range(rng, 0.15, 0.55).toFixed(2)})`
        : `rgba(120,70,30,${range(rng, 0.12, 0.4).toFixed(2)})`;
      g.beginPath(); g.arc(ex, ey, range(rng, 0.8, 3), 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  return { canvas: c, ox: cx, oy: cy };
}

export class Renderer {
  constructor(system) {
    this.system = system;
    this.def = system.def;
    // Sky gradient (screen space, cached).
    const sky = makeCanvas(16, VIEW_H);
    const sg = sky.getContext('2d');
    const grad = sg.createLinearGradient(0, 0, 0, VIEW_H);
    grad.addColorStop(0, this.def.sky[0]);
    grad.addColorStop(0.55, this.def.sky[1]);
    grad.addColorStop(1, this.def.sky[2]);
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 16, VIEW_H);
    this.sky = sky;
    // Nebula wash (world space, quarter scale, static). The canvas covers
    // NEBULA_EXTENT — wider than the playfield — so the wash always spans
    // the whole 1280x720 screen at 0.25 parallax, at any camera position.
    // A world-sized canvas slides off-screen past camera x 2720 / y 4680
    // and leaves a plain-sky edge that reads as a shifted background.
    const NE = NEBULA_EXTENT;
    const NW = Math.round((NE.x1 - NE.x0) * NE.scale), NH = Math.round((NE.y1 - NE.y0) * NE.scale);
    const neb = makeCanvas(NW, NH);
    const ng = neb.getContext('2d');
    const sx = NE.scale, sy = NE.scale;
    const nx = (wx) => (wx - NE.x0) * sx, ny = (wy) => (wy - NE.y0) * sy;
    // Fine detail filaments: extra hair-thin strands per cloud, drawn with
    // a separate RNG seeded from the system seed — world.js is untouched,
    // so the main clouds' layout (and the verified screenshot look) does
    // not move. This is what makes the nebulae read as Hubble structure
    // instead of smooth blobs.
    const detailRng = makeRng(system.seed * 7919 + 977);
    for (const n of system.nebulae) {
      const g2 = ng.createRadialGradient(nx(n.x), ny(n.y), 0, nx(n.x), ny(n.y), n.r * sx);
      g2.addColorStop(0, n.color);
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ng.globalAlpha = n.alpha * 4.2;
      ng.fillStyle = g2;
      ng.beginPath(); ng.arc(nx(n.x), ny(n.y), n.r * sx, 0, Math.PI * 2); ng.fill();
      // Offset wisps: the same cloud in several overlapping tones, so the
      // nebula has internal structure instead of one flat wash.
      for (const w of n.wisps || []) {
        const wg = ng.createRadialGradient(nx(n.x + w.dx), ny(n.y + w.dy), 0, nx(n.x + w.dx), ny(n.y + w.dy), w.r * sx);
        wg.addColorStop(0, w.color);
        wg.addColorStop(1, 'rgba(0,0,0,0)');
        ng.globalAlpha = w.alpha * 4.2;
        ng.fillStyle = wg;
        ng.beginPath(); ng.arc(nx(n.x + w.dx), ny(n.y + w.dy), w.r * sx, 0, Math.PI * 2); ng.fill();
      }
      // Filament arcs: thin curved strands, the thread-like structure of
      // a real emission nebula.
      for (const f of n.filaments || []) {
        ng.globalAlpha = f.alpha * 4.2;
        ng.strokeStyle = f.color;
        ng.lineWidth = f.width;
        ng.beginPath(); ng.arc(nx(n.x), ny(n.y), f.rr * sx, f.a0, f.a0 + f.span); ng.stroke();
      }
      // Extra hair-thin filaments, finer than the data ones, so the cloud
      // has visible thread structure at screenshot size.
      for (let k = 0; k < 2; k++) {
        const a0 = detailRng() * Math.PI * 2;
        ng.globalAlpha = range(detailRng, 0.05, 0.11) * 4.2;
        ng.strokeStyle = n.color;
        ng.lineWidth = range(detailRng, 0.8, 1.8);
        ng.beginPath(); ng.arc(nx(n.x), ny(n.y), range(detailRng, 0.25, 0.8) * n.r * sx, a0, a0 + range(detailRng, 0.7, 1.8)); ng.stroke();
      }
    }
    ng.globalAlpha = 1;
    this.nebula = neb;
    // Planet sprites.
    this.planetSprites = system.planets.map((p) => renderPlanetSprite(p, this.def));
    // Star glow sprite.
    const glow = makeCanvas(480, 480);
    const gg = glow.getContext('2d');
    const gr = gg.createRadialGradient(240, 240, 0, 240, 240, 240);
    gr.addColorStop(0, this.def.starCore);
    gr.addColorStop(0.25, this.def.star);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    gg.fillStyle = gr;
    gg.fillRect(0, 0, 480, 480);
    this.starGlow = glow;
    // Companion glow for twin-sun systems (Heliodor).
    if (this.def.twin) {
      const tg = makeCanvas(360, 360);
      const tgg = tg.getContext('2d');
      const tr = tgg.createRadialGradient(180, 180, 0, 180, 180, 180);
      tr.addColorStop(0, this.def.twin.core);
      tr.addColorStop(0.3, this.def.twin.glow);
      tr.addColorStop(1, 'rgba(0,0,0,0)');
      tgg.fillStyle = tr;
      tgg.fillRect(0, 0, 360, 360);
      this.twinGlow = tg;
    }
    // Ship sprite (drawn nose-up, rotated at draw time).
    const ship = makeCanvas(72, 72);
    const sc = ship.getContext('2d');
    sc.translate(36, 36);
    // Metallic hull: a light-to-dark gradient plus panel lines and a
    // bright nose highlight, so the ship reads as metal, not a flat icon.
    const hull = sc.createLinearGradient(0, -22, 0, 14);
    hull.addColorStop(0, '#f4f8ff');
    hull.addColorStop(0.55, '#c9d6ef');
    hull.addColorStop(1, '#7e93b8');
    sc.fillStyle = hull;
    sc.strokeStyle = '#2a3a5e';
    sc.lineWidth = 2;
    sc.beginPath();
    sc.moveTo(0, -22); sc.lineTo(13, 12); sc.lineTo(6, 8); sc.lineTo(0, 12); sc.lineTo(-6, 8); sc.lineTo(-13, 12);
    sc.closePath(); sc.fill(); sc.stroke();
    // Panel lines: a centre spine, wing seams and cross seams, so the
    // hull reads as built plates, not one smooth shape.
    sc.strokeStyle = 'rgba(42,58,94,0.55)';
    sc.lineWidth = 1;
    sc.beginPath(); sc.moveTo(0, -20); sc.lineTo(0, 11); sc.stroke();
    sc.beginPath(); sc.moveTo(-8, -3); sc.lineTo(8, -3); sc.stroke();
    sc.beginPath(); sc.moveTo(-6, 5); sc.lineTo(6, 5); sc.stroke();
    sc.beginPath(); sc.moveTo(-11, 8); sc.lineTo(-4, 2); sc.stroke();
    sc.beginPath(); sc.moveTo(11, 8); sc.lineTo(4, 2); sc.stroke();
    // Rivets along the hull edge.
    sc.fillStyle = 'rgba(42,58,94,0.6)';
    for (const [rx, ry] of [[-9, 6], [9, 6], [-5, -12], [5, -12], [0, -16]]) {
      sc.beginPath(); sc.arc(rx, ry, 0.9, 0, Math.PI * 2); sc.fill();
    }
    // Canopy: a tinted dome with a bright glint, the pilot's window.
    sc.fillStyle = '#1a3a5e';
    sc.beginPath(); sc.ellipse(0, -10, 3.4, 5.2, 0, 0, Math.PI * 2); sc.fill();
    sc.fillStyle = 'rgba(180,230,255,0.9)';
    sc.beginPath(); sc.ellipse(-1, -12, 1.2, 2.2, -0.3, 0, Math.PI * 2); sc.fill();
    // Engine nozzles: two dark rings at the stern.
    sc.strokeStyle = '#1e2c4a';
    sc.lineWidth = 1.5;
    sc.beginPath(); sc.arc(-8, 11, 2.6, 0, Math.PI * 2); sc.stroke();
    sc.beginPath(); sc.arc(8, 11, 2.6, 0, Math.PI * 2); sc.stroke();
    sc.fillStyle = '#0e1830';
    sc.beginPath(); sc.arc(-8, 11, 1.4, 0, Math.PI * 2); sc.fill();
    sc.beginPath(); sc.arc(8, 11, 1.4, 0, Math.PI * 2); sc.fill();
    sc.strokeStyle = 'rgba(255,255,255,0.85)';
    sc.lineWidth = 1.5;
    sc.beginPath(); sc.moveTo(0, -22); sc.lineTo(4, -11); sc.stroke();
    sc.fillStyle = '#4fd8ff';
    sc.beginPath(); sc.arc(0, -6, 4.5, 0, Math.PI * 2); sc.fill();
    sc.fillStyle = '#ff5c5c';
    sc.fillRect(-11, 12, 5, 4); sc.fillRect(6, 12, 5, 4);
    this.shipSprite = ship;
    // Ship banking state: smoothed turn rate, applied as a shear at draw
    // time so the ship rolls into its turn like a real craft.
    this.prevShipAngle = null;
    this.prevTime = null;
    this.shipBank = 0;
  }

  // One star: three tiers of corona glow, a gradient core (bright centre
  // fading out) and cross-flare rays plus diagonal diffraction spikes.
  // A solid disc reads as a flat blob at a frame edge; a corona with rays
  // reads as a star.
  drawStar(ctx, x, y, r, glowSprite, glowSize, coreColor, midColor, time) {
    // Three corona tiers: an outer whisper, a wide faint halo, then the
    // main glow — layered light, the way a real star's atmosphere reads.
    ctx.globalAlpha = 0.16;
    ctx.drawImage(glowSprite, x - glowSize * 1.1, y - glowSize * 1.1, glowSize * 2.2, glowSize * 2.2);
    ctx.globalAlpha = 0.45;
    ctx.drawImage(glowSprite, x - glowSize * 0.72, y - glowSize * 0.72, glowSize * 1.45, glowSize * 1.45);
    ctx.globalAlpha = 1;
    ctx.drawImage(glowSprite, x - glowSize / 2, y - glowSize / 2, glowSize, glowSize);
    const cg = ctx.createRadialGradient(x, y, 0, x, y, r * 0.8);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(0.45, coreColor);
    cg.addColorStop(1, midColor);
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, Math.PI * 2); ctx.fill();
    const fl = (0.55 + 0.15 * Math.sin(time * 1.1)) * r;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(x - fl * 1.2, y - 1, fl * 2.4, 2);
    ctx.fillRect(x - 1, y - fl * 1.2, 2, fl * 2.4);
    // Diagonal diffraction rays: tapered triangles, Hubble-style.
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    const ray = (dx, dy, len, w) => {
      const px = -dy, py = dx;
      ctx.beginPath();
      ctx.moveTo(x + dx * len, y + dy * len);
      ctx.lineTo(x + px * w, y + py * w);
      ctx.lineTo(x - px * w, y - py * w);
      ctx.closePath(); ctx.fill();
    };
    const d = fl * 0.9;
    ray(0.707, 0.707, d, 2); ray(-0.707, -0.707, d, 2);
    ray(-0.707, 0.707, d, 2); ray(0.707, -0.707, d, 2);
  }

  draw(ctx, v) {
    const { system, ship, camera, time } = v;
    const camX = camera.x - VIEW_W / 2, camY = camera.y - VIEW_H / 2;
    // Sky + nebula wash. The wash canvas spans NEBULA_EXTENT at quarter
    // scale, drawn so its world origin lands at the parallax-shifted
    // screen position — the wash therefore covers the whole screen at any
    // camera position, with correct 0.25 parallax throughout.
    ctx.drawImage(this.sky, 0, 0, VIEW_W, VIEW_H);
    ctx.drawImage(this.nebula, NEBULA_EXTENT.x0 * NEBULA_EXTENT.scale - camX * NEBULA_EXTENT.scale, NEBULA_EXTENT.y0 * NEBULA_EXTENT.scale - camY * NEBULA_EXTENT.scale, this.nebula.width, this.nebula.height);
    // Stars (parallax by layer, twinkle by time). Each star carries its
    // own colour and brightness from the world data, so the field reads
    // as a real sky: blue-white, white, yellow-white, orange — never a
    // uniform stamp. Bright stars are round points with diffraction
    // spikes; dim ones stay cheap square pixels.
    for (const s of system.stars) {
      const px = s.x - camX * (0.35 + s.layer * 0.18);
      const py = s.y - camY * (0.35 + s.layer * 0.18);
      if (px < -8 || px > VIEW_W + 8 || py < -8 || py > VIEW_H + 8) continue;
      const tw = 0.6 + 0.4 * Math.sin(time * 1.7 + s.tw);
      ctx.globalAlpha = tw * s.alpha;
      ctx.fillStyle = s.color;
      if (s.r >= 2 || s.hero) {
        ctx.beginPath(); ctx.arc(px, py, s.r * 0.7, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillRect(px, py, s.r, s.r);
      }
      if (s.hero) {
        // Diffraction spikes: thin lines, horizontal, vertical and both
        // diagonals — the Hubble look for the brightest stars.
        const L = s.r * 8;
        ctx.globalAlpha = tw * 0.55;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        for (const [dx, dy] of [[1, 0], [0, 1], [0.707, 0.707], [0.707, -0.707]]) {
          ctx.beginPath();
          ctx.moveTo(px - dx * L, py - dy * L);
          ctx.lineTo(px + dx * L, py + dy * L);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(-camX, -camY);

    // The star: glow + gradient core + flare rays, so it reads as a star
    // and never as a flat pale disc at a frame edge.
    const st = system.star;
    const pulse = 1 + 0.03 * Math.sin(time * 0.8);
    this.drawStar(ctx, st.x, st.y, st.r, this.starGlow, 520 * pulse, this.def.starCore, this.def.star, time);
    // Twin suns: a companion star beside the main one (Heliodor only).
    if (this.def.twin && this.twinGlow) {
      const tw = this.def.twin;
      // A luminous matter bridge arcing between the two suns.
      const mx = st.x + tw.dx / 2, my = st.y + tw.dy / 2 - 90;
      ctx.strokeStyle = 'rgba(255,220,150,0.55)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(st.x, st.y);
      ctx.quadraticCurveTo(mx, my, st.x + tw.dx, st.y + tw.dy);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(st.x, st.y);
      ctx.quadraticCurveTo(mx, my, st.x + tw.dx, st.y + tw.dy);
      ctx.stroke();
      this.drawStar(ctx, st.x + tw.dx, st.y + tw.dy, tw.r, this.twinGlow, 380 * pulse, tw.core, tw.glow, time + 1.3);
    }

    // Planets.
    system.planets.forEach((p, i) => {
      const sp = this.planetSprites[i];
      const size = sp.canvas.width;
      ctx.save();
      ctx.translate(p.x, p.y);
      // Accretion disk seen at an angle: squash the sprite vertically so
      // it reads as a tilted disk plane (Gargantua), not a flat donut.
      // No sprite rotation — a rotating ellipse would wobble.
      if (p.kind === 'hole') ctx.scale(1, 0.76);
      else if (p.kind !== 'ringworld') ctx.rotate(p.rotSpeed * time);
      ctx.drawImage(sp.canvas, -size / 2, -size / 2);
      ctx.restore();
      // Fixed lighting, drawn in world space: the terminator, rim light
      // and atmosphere glow are aligned to the star, so the light never
      // rotates with the planet's surface — one sun, one shadow side.
      if (p.kind !== 'hole' && p.kind !== 'ringworld') {
        const sunA = Math.atan2(system.star.y - p.y, system.star.x - p.x);
        const sx = Math.cos(sunA), sy = Math.sin(sunA);
        ctx.save();
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.clip();
        // Terminator: a soft multi-stop falloff, so the day/night line
        // reads as scattered light, not a hard painted edge.
        const term = ctx.createLinearGradient(p.x - sx * p.r, p.y - sy * p.r, p.x + sx * p.r, p.y + sy * p.r);
        term.addColorStop(0, 'rgba(2,3,10,0)');
        term.addColorStop(0.35, 'rgba(2,3,10,0.05)');
        term.addColorStop(0.62, 'rgba(2,3,10,0.12)');
        term.addColorStop(0.85, 'rgba(2,3,10,0.26)');
        term.addColorStop(1, 'rgba(2,3,10,0.38)');
        ctx.fillStyle = term;
        ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
        ctx.restore();
        // Atmosphere glow on the sun side: a tight bright layer plus a
        // wider faint halo, the way real air scatters sunlight.
        const ag = ctx.createRadialGradient(p.x + sx * p.r * 0.55, p.y + sy * p.r * 0.55, p.r * 0.2, p.x + sx * p.r * 0.55, p.y + sy * p.r * 0.55, p.r * 1.05);
        ag.addColorStop(0, p.atmo + '2e');
        ag.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ag;
        ctx.beginPath(); ctx.arc(p.x + sx * p.r * 0.55, p.y + sy * p.r * 0.55, p.r * 1.05, 0, Math.PI * 2); ctx.fill();
        const ag2 = ctx.createRadialGradient(p.x + sx * p.r * 0.4, p.y + sy * p.r * 0.4, p.r * 0.5, p.x + sx * p.r * 0.4, p.y + sy * p.r * 0.4, p.r * 1.35);
        ag2.addColorStop(0, p.atmo + '14');
        ag2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ag2;
        ctx.beginPath(); ctx.arc(p.x + sx * p.r * 0.4, p.y + sy * p.r * 0.4, p.r * 1.35, 0, Math.PI * 2); ctx.fill();
        // Bright limb arc facing the star.
        ctx.strokeStyle = p.atmo;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r - 2, sunA - 1.05, sunA + 1.05); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // Moons.
      for (let m = 0; m < p.moons; m++) {
        const ma = p.moonAngle + m * 2.1 + time * 0.08;
        const mx = p.x + Math.cos(ma) * p.moonDist;
        const my = p.y + Math.sin(ma) * p.moonDist * 0.7;
        ctx.fillStyle = '#c9d4e8';
        ctx.beginPath(); ctx.arc(mx, my, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(4,6,18,0.5)';
        ctx.beginPath(); ctx.arc(mx + 3, my - 2, 7, 0, Math.PI * 2); ctx.fill();
      }
      // Planet name tag (anchor planet only, keeps the frame readable).
      if (i === 0) {
        text(ctx, p.kind === 'hole' ? 'SINGULARITY' : p.kind === 'ringworld' ? 'RINGWORLD SHARDS' : 'GAS GIANT', p.x, p.y - p.r - 26, '700 13px "Segoe UI", system-ui, sans-serif', 'rgba(230,240,255,0.85)', 'center');
      }
    });

    // Asteroids.
    for (const a of system.asteroids) {
      const px = a.x, py = a.y;
      if (px < camX - 60 || px > camX + VIEW_W + 60 || py < camY - 60 || py > camY + VIEW_H + 60) continue;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a.rot + time * a.spin * 0.2);
      ctx.fillStyle = `rgb(${Math.round(110 * a.shade)},${Math.round(100 * a.shade)},${Math.round(95 * a.shade)})`;
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const ang = (k / 7) * Math.PI * 2;
        const rr = a.r * (0.75 + ((k * 37) % 10) / 28);
        if (k === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,235,210,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, a.r * 0.92, Math.PI * 1.05, Math.PI * 1.65); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.arc(-a.r * 0.2, -a.r * 0.15, a.r * 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(a.r * 0.25, a.r * 0.2, a.r * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Jump gate.
    const gate = system.gate;
    ctx.save();
    ctx.translate(gate.x, gate.y);
    ctx.rotate(time * 0.25);
    ctx.strokeStyle = gate.open ? this.def.accent : 'rgba(140,160,200,0.5)';
    ctx.lineWidth = gate.open ? 6 : 3;
    ctx.beginPath(); ctx.arc(0, 0, gate.r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = gate.open ? this.def.accent2 : 'rgba(140,160,200,0.35)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (gate.r - 14), Math.sin(a) * (gate.r - 14));
      ctx.lineTo(Math.cos(a) * (gate.r + 14), Math.sin(a) * (gate.r + 14));
      ctx.stroke();
    }
    ctx.restore();
    if (gate.open) {
      const gg2 = ctx.createRadialGradient(gate.x, gate.y, 0, gate.x, gate.y, gate.r);
      gg2.addColorStop(0, 'rgba(255,255,255,0.85)');
      gg2.addColorStop(0.6, this.def.accent + '55');
      gg2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg2;
      ctx.beginPath(); ctx.arc(gate.x, gate.y, gate.r, 0, Math.PI * 2); ctx.fill();
      text(ctx, 'JUMP GATE OPEN — FLY IN', gate.x, gate.y - gate.r - 18, '700 14px "Segoe UI", system-ui, sans-serif', this.def.accent, 'center');
    } else {
      text(ctx, 'JUMP GATE — LOCKED', gate.x, gate.y - gate.r - 18, '700 13px "Segoe UI", system-ui, sans-serif', 'rgba(200,215,240,0.7)', 'center');
    }

    // Anomalies: beacon, icon, progress ring, label.
    for (const a of system.anomalies) {
      const def = ANOMALY_DEFS[a.kind];
      const bob = Math.sin(time * 1.3 + a.pulse) * 4;
      const ax = a.x, ay = a.y + bob;
      if (ax < camX - 200 || ax > camX + VIEW_W + 200 || ay < camY - 200 || ay > camY + VIEW_H + 200) continue;
      if (!a.done) {
        const glowR = 88 + 16 * Math.sin(time * 2 + a.pulse);
        const g2 = ctx.createRadialGradient(ax, ay, 0, ax, ay, glowR);
        g2.addColorStop(0, def.color + '66');
        g2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g2;
        ctx.beginPath(); ctx.arc(ax, ay, glowR, 0, Math.PI * 2); ctx.fill();
        // Dashed orbit hint circle.
        ctx.strokeStyle = def.color + '55';
        ctx.setLineDash([4, 8]);
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(ax, ay, 58, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      // Glyph body.
      ctx.fillStyle = a.done ? '#3a4a6e' : def.color;
      ctx.strokeStyle = 'rgba(4,8,20,0.9)';
      ctx.lineWidth = 2;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(a.kind === 'monolith' ? 0 : time * 0.3);
      if (a.kind === 'monolith') ctx.fillRect(-11, -25, 22, 50);
      else if (a.kind === 'crystals') {
        ctx.beginPath(); ctx.moveTo(0, -27); ctx.lineTo(15, 0); ctx.lineTo(0, 27); ctx.lineTo(-15, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath(); ctx.arc(-6, -7, 5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      // Scan progress ring.
      if (a.progress > 0 && !a.done) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(ax, ay, 31, -Math.PI / 2, -Math.PI / 2 + (a.progress / 100) * Math.PI * 2); ctx.stroke();
        text(ctx, `${Math.floor(a.progress)}%`, ax, ay - 42, '700 13px "Segoe UI", system-ui, sans-serif', '#ffffff', 'center');
      }
      // Label — clamped to the visible frame so a long label never runs
      // off the edge (the cover shot used to clip "CRYSTAL FIELD").
      const label = a.done ? `✓ ${def.label}` : `${def.label} — SCAN ME`;
      const labelFont = '700 12px "Segoe UI", system-ui, sans-serif';
      let labelX = clamp(ax, camX + 115, camX + VIEW_W - 115);
      let labelY = ay + 48;
      // The top-right HUD column (DATA / SCORE / chain / clock, then the
      // Discovery Log) is one continuous block of text. A label landing
      // on it stacks two texts and neither reads, so flip the label
      // above the glyph; if that spot is also in the column or off the
      // top, slide it left clear of the column. (The label's screen spot
      // drifts as the ship moves, so this is checked every frame, not
      // staged per shot.) The log's bottom edge follows the row count
      // (same geometry as the log panel in drawHUD: top 106, 50 px +
      // 20 px per extra row).
      ctx.font = labelFont;
      const labelW = Math.max(ctx.measureText(label).width, label.length * 7.2);
      const HUD_X0 = VIEW_W - 220, HUD_Y0 = 20, HUD_Y1 = 108;
      const LOG_X0 = VIEW_W - 460, LOG_Y0 = 104;
      const LOG_Y1 = 160 + (Math.min(v.log.length, 5) - 1) * 20;
      const hitsHud = (sx, sy) => {
        const x0 = sx - labelW / 2, x1 = sx + labelW / 2, y0 = sy - 11, y1 = sy + 3;
        const inTop = x1 > HUD_X0 && x0 < VIEW_W - 22 && y1 > HUD_Y0 && y0 < HUD_Y1;
        const inLog = x1 > LOG_X0 && x0 < VIEW_W - 22 && y1 > LOG_Y0 && y0 < LOG_Y1;
        return inTop || inLog;
      };
      if (hitsHud(labelX - camX, labelY - camY)) {
        const aboveY = ay - 64;
        if (!hitsHud(labelX - camX, aboveY - camY) && aboveY - camY - 11 >= 8) {
          labelY = aboveY;
        } else {
          labelX = Math.min(labelX, camX + LOG_X0 - labelW / 2 - 8);
        }
      }
      // Dark pill behind the label so it reads on bright sky (sun glow,
      // accretion disk, fireworks), not just on black.
      ctx.fillStyle = 'rgba(4,8,20,0.5)';
      ctx.fillRect(labelX - labelW / 2 - 7, labelY - 13, labelW + 14, 18);
      text(ctx, label, labelX, labelY, labelFont, a.done ? 'rgba(160,200,160,0.9)' : def.color, 'center');
    }

    // Scan tether: while an anomaly is mid-scan, a crackling energy arc
    // links ship to target — the scanning mechanic made visible, and the
    // chain multiplier turns it gold. Jitter is a pure function of time
    // and segment index, so screenshots reproduce exactly.
    if (!ship.dead) {
      for (const a of system.anomalies) {
        if (a.done || a.progress <= 0) continue;
        const dist = Math.hypot(a.x - ship.x, a.y - ship.y);
        if (dist > 640) continue;
        const gold = v.chain >= 2 && time - v.chainAt < 25;
        const segs = 14;
        for (const [w, style] of [[5, gold ? 'rgba(255,190,60,0.35)' : 'rgba(80,200,255,0.35)'], [2, gold ? 'rgba(255,230,160,0.95)' : 'rgba(190,240,255,0.95)']]) {
          ctx.strokeStyle = style;
          ctx.lineWidth = w;
          ctx.beginPath();
          for (let i = 0; i <= segs; i++) {
            const t = i / segs;
            const px = ship.x + (a.x - ship.x) * t;
            const py = ship.y + (a.y - ship.y) * t;
            const off = (i === 0 || i === segs) ? 0 : Math.sin(time * 22 + i * 2.7 + a.pulse) * 9 * Math.sin(t * Math.PI);
            const nx = -(a.y - ship.y) / (dist || 1), ny = (a.x - ship.x) / (dist || 1);
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px + nx * off, py + ny * off);
          }
          ctx.stroke();
        }
        // Energy nodes travelling along the tether toward the ship.
        for (let k = 0; k < 3; k++) {
          const t = (time * 0.7 + k / 3) % 1;
          const px = a.x + (ship.x - a.x) * t, py = a.y + (ship.y - a.y) * t;
          ctx.fillStyle = gold ? '#ffe9a0' : '#b8f4ff';
          ctx.beginPath(); ctx.arc(px, py, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // Comets: bright head, long fading tail along the flight path.
    // Two tails like a real comet: a wide faint dust tail (slightly
    // curved away from the flight path) and a narrow bright ion tail.
    for (const c of v.comets || []) {
      const tx = c.x - c.vx * 0.55, ty = c.y - c.vy * 0.55;
      const spd = Math.hypot(c.vx, c.vy) || 1;
      const dpx = (-c.vy / spd) * 46, dpy = (c.vx / spd) * 46;
      const dg = ctx.createLinearGradient(c.x, c.y, tx + dpx, ty + dpy);
      dg.addColorStop(0, 'rgba(255,255,255,0.10)');
      dg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.strokeStyle = dg;
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(tx + dpx, ty + dpy); ctx.stroke();
      const grad = ctx.createLinearGradient(c.x, c.y, tx, ty);
      grad.addColorStop(0, c.sampled ? 'rgba(160,200,160,0.9)' : c.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x - c.vx * 0.18, c.y - c.vy * 0.18); ctx.stroke();
      const hg = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, 16);
      hg.addColorStop(0, '#ffffff');
      hg.addColorStop(0.4, c.color);
      hg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hg;
      ctx.beginPath(); ctx.arc(c.x, c.y, 16, 0, Math.PI * 2); ctx.fill();
    }

    // Scan pulses: expanding rings with a faint filled disc inside, so
    // the pulse reads as a volume of light, not just a circle.
    for (const p of v.pulses) {
      const t = (time - p.t) / 0.9;
      if (t < 0 || t > 1) continue;
      const r = 20 + t * p.range;
      ctx.fillStyle = `rgba(120,220,255,${(1 - t) * 0.05})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(120,220,255,${(1 - t) * 0.9})`;
      ctx.lineWidth = 3 * (1 - t) + 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${(1 - t) * 0.5})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.92, 0, Math.PI * 2); ctx.stroke();
    }

    // Particles (sparks, discovery bursts, celebration fireworks): a
    // streak back toward the burst origin plus a glowing round core —
    // square confetti blocks read as a rendering bug, streaks read as
    // fireworks.
    for (const pt of v.particles) {
      const life = 1 - (time - pt.t) / pt.life;
      if (life <= 0) continue;
      const s = pt.size || 4;
      if (pt.ox !== undefined) {
        ctx.globalAlpha = life * 0.55;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.5, s * 0.32);
        ctx.beginPath();
        ctx.moveTo(pt.ox + (pt.x - pt.ox) * 0.55, pt.oy + (pt.y - pt.oy) * 0.55);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      }
      ctx.globalAlpha = life;
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, s * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(pt.x, pt.y, s * 0.22, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Ship: ion trail then sprite.
    if (!ship.dead) {
      ctx.strokeStyle = ship.boosting ? '#7ae8ff' : 'rgba(120,200,255,0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ship.trail.forEach((tp, i) => {
        if (i === 0) ctx.moveTo(tp.x, tp.y);
        else ctx.lineTo(tp.x, tp.y);
      });
      ctx.stroke();
      // Engine flame: a layered gradient plume — white-hot core fading
      // through amber to transparent — plus a soft glow at the nozzle.
      if (ship.thrusting) {
        const fx = ship.x - Math.cos(ship.angle) * 18, fy = ship.y - Math.sin(ship.angle) * 18;
        const fl = 16 + Math.random() * 10;
        const tx = fx - Math.cos(ship.angle) * fl, ty = fy - Math.sin(ship.angle) * fl;
        const ng = ctx.createRadialGradient(fx, fy, 0, fx, fy, 16);
        ng.addColorStop(0, ship.boosting ? 'rgba(184,244,255,0.55)' : 'rgba(255,200,120,0.5)');
        ng.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ng;
        ctx.beginPath(); ctx.arc(fx, fy, 16, 0, Math.PI * 2); ctx.fill();
        const fg = ctx.createLinearGradient(fx, fy, tx, ty);
        fg.addColorStop(0, 'rgba(255,255,255,0.95)');
        fg.addColorStop(0.4, ship.boosting ? '#b8f4ff' : '#ffd27a');
        fg.addColorStop(1, 'rgba(255,110,30,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(fx + Math.cos(ship.angle + 2.4) * 8, fy + Math.sin(ship.angle + 2.4) * 8);
        ctx.lineTo(fx + Math.cos(ship.angle - 2.4) * 8, fy + Math.sin(ship.angle - 2.4) * 8);
        ctx.closePath(); ctx.fill();
      }
      // Banking: the ship rolls into its turn — a shear in the rotated
      // frame reads as a 3D bank. Smoothed from the turn rate.
      if (this.prevShipAngle !== null && time > this.prevTime) {
        let d = ship.angle - this.prevShipAngle;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        const target = clamp((d / (time - this.prevTime)) * 0.09, -0.5, 0.5);
        this.shipBank = lerp(this.shipBank, target, 0.25);
      } else {
        this.shipBank = lerp(this.shipBank, 0, 0.25);
      }
      this.prevShipAngle = ship.angle;
      this.prevTime = time;
      ctx.save();
      ctx.translate(ship.x, ship.y);
      ctx.rotate(ship.angle + Math.PI / 2);
      ctx.transform(1 - Math.abs(this.shipBank) * 0.2, 0, this.shipBank * 0.6, 1, 0, 0);
      if (ship.invuln > 0 && Math.floor(time * 12) % 2 === 0) ctx.globalAlpha = 0.35;
      // Soft white halo so the ship reads against bright disks and pale planets.
      const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 58);
      halo.addColorStop(0, 'rgba(255,255,255,0.28)');
      halo.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(0, 0, 58, 0, Math.PI * 2); ctx.fill();
      ctx.drawImage(this.shipSprite, -50, -50, 100, 100);
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // Slingshot prediction: while coasting near a gravity well, a dashed
    // arc shows where gravity will bend the flight over the next second.
    // It makes the gravity-assist mechanic visible in the play screenshot.
    if (!ship.dead && !ship.thrusting && (ship.vx || ship.vy)) {
      const near = system.planets.some((p) => Math.hypot(ship.x - p.x, ship.y - p.y) < p.r * 3.2);
      if (near) {
        const gx = { x: ship.x, y: ship.y, vx: ship.vx, vy: ship.vy };
        ctx.strokeStyle = 'rgba(122,232,255,0.85)';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.moveTo(gx.x, gx.y);
        for (let i = 0; i < 24; i++) {
          applyGravity(gx, system, 0.05);
          gx.x += gx.vx * 0.05;
          gx.y += gx.vy * 0.05;
          ctx.lineTo(gx.x, gx.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    ctx.restore(); // back to screen space

    this.drawHUD(ctx, v);
    if (v.mapOpen) this.drawMap(ctx, v);
  }

  drawHUD(ctx, v) {
    const { system, ship, time } = v;
    const def = this.def;
    // Top-left: watermark title + system name + objective.
    ctx.globalAlpha = 0.92;
    text(ctx, 'STELLAR DRIFT', 22, 38, '800 30px "Segoe UI", system-ui, sans-serif', '#eaf2ff');
    text(ctx, `SYSTEM ${system.index + 1} · ${system.def.name} — ${system.def.sub}`, 22, 56, '600 13px "Segoe UI", system-ui, sans-serif', def.accent);
    const remaining = system.anomalies.filter((a) => !a.done).length;
    const obj = v.mode === 'complete' ? 'MISSION COMPLETE' :
      system.gate.open ? 'JUMP GATE OPEN — FLY INTO THE RING' :
      `SCAN ${remaining} MORE ANOMAL${remaining === 1 ? 'Y' : 'IES'} TO OPEN THE GATE`;
    text(ctx, obj, 22, 78, '700 13px "Segoe UI", system-ui, sans-serif', remaining === 0 ? '#8affc9' : '#ffd95c');
    ctx.globalAlpha = 1;

    // Top-right: data, score, mission clock.
    const right = VIEW_W - 22;
    text(ctx, `DATA  ${v.data}%`, right, 34, '800 20px "Segoe UI", system-ui, sans-serif', '#eaf2ff', 'right');
    text(ctx, `SCORE  ${v.score.toLocaleString('en-US')}`, right, 58, '700 14px "Segoe UI", system-ui, sans-serif', '#c9d8ff', 'right');
    // Scan chain: discoveries within 25 s of each other build a combo
    // multiplier, shown here while it is live.
    if (v.chain >= 2 && time - v.chainAt < 25) {
      text(ctx, `SCAN CHAIN ×${v.chain}  ·  +${Math.round((v.chain - 1) * 25)}%`, right, 80, '800 13px "Segoe UI", system-ui, sans-serif', '#ffd95c', 'right');
    }
    const clock = Math.max(0, v.timeLeft);
    const mm = Math.floor(clock / 60), ss = Math.floor(clock % 60);
    text(ctx, `MISSION CLOCK  ${mm}:${String(ss).padStart(2, '0')}`, right, v.chain >= 2 && time - v.chainAt < 25 ? 102 : 80, '700 13px "Segoe UI", system-ui, sans-serif', clock < 60 ? '#ff7a7a' : '#c9d8ff', 'right');

    // Bottom-left: fuel + hull bars.
    const bx = 22, by = VIEW_H - 66;
    ctx.fillStyle = 'rgba(6,10,24,0.72)';
    ctx.fillRect(bx - 8, by - 8, 250, 58);
    ctx.strokeStyle = 'rgba(160,190,255,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 8, by - 8, 250, 58);
    text(ctx, 'FUEL', bx, by + 13, '700 12px "Segoe UI", system-ui, sans-serif', '#9fd8ff');
    this.bar(ctx, bx + 52, by + 2, 170, 12, ship.fuel / 100, ship.fuel < 25 ? '#ff5c5c' : '#4fd8ff');
    text(ctx, 'HULL', bx, by + 35, '700 12px "Segoe UI", system-ui, sans-serif', '#9fd8ff');
    this.bar(ctx, bx + 52, by + 24, 170, 12, ship.hull / 100, ship.hull < 30 ? '#ff5c5c' : '#8affc9');

    // Bottom-centre hint line (contextual).
    const hint = v.mode === 'attract' ? 'PRESS ANY KEY OR CLICK TO TAKE THE HELM' :
      v.mode === 'map' ? 'M — CLOSE STAR CHART · CLICK A SYSTEM TO PREVIEW' :
      ship.fuel < 20 ? 'LOW FUEL — SCAN ANOMALIES TO RECHARGE CELLS' :
      'W/S THRUST · A/D STEER · SPACE SCAN PULSE · SHIFT BOOST · M STAR CHART';
    text(ctx, hint, VIEW_W / 2, VIEW_H - 18, '700 13px "Segoe UI", system-ui, sans-serif', 'rgba(220,235,255,0.85)', 'center');

    // Discovery log (right side, newest at bottom).
    const lx = VIEW_W - 22, ly = 118;
    const logRows = v.log.slice(-5);
    // Dark panel behind the log so it reads over bright sky (twin-sun
    // glow, fireworks, nebula), not just on black. Height follows the
    // row count; the panel speaks the same HUD language as the
    // fuel/minimap panels. (In map mode the chart overlay is drawn over
    // the HUD, so the panel is hidden there — harmless.)
    const logPanelH = 50 + (logRows.length - 1) * 20;
    ctx.fillStyle = 'rgba(6,10,24,0.5)';
    ctx.fillRect(lx - 400, ly - 12, 406, logPanelH);
    ctx.strokeStyle = 'rgba(160,190,255,0.3)';
    ctx.lineWidth = 1;
    ctx.strokeRect(lx - 400, ly - 12, 406, logPanelH);
    text(ctx, 'DISCOVERY LOG', lx, ly, '800 12px "Segoe UI", system-ui, sans-serif', 'rgba(200,220,255,0.75)', 'right');
    ctx.strokeStyle = 'rgba(160,190,255,0.3)';
    ctx.beginPath(); ctx.moveTo(lx - 250, ly + 8); ctx.lineTo(lx, ly + 8); ctx.stroke();
    logRows.forEach((entry, i) => {
      const y = ly + 30 + i * 20;
      ctx.globalAlpha = 0.55 + (i / 5) * 0.45;
      text(ctx, entry, lx, y, '600 12.5px "Segoe UI", system-ui, sans-serif', '#d9e6ff', 'right');
    });
    ctx.globalAlpha = 1;

    // Minimap (bottom-right).
    const mw = 168, mh = 168, mx = VIEW_W - mw - 18, my = VIEW_H - mh - 18;
    ctx.fillStyle = 'rgba(6,10,24,0.72)';
    ctx.fillRect(mx - 6, my - 6, mw + 12, mh + 12);
    ctx.strokeStyle = 'rgba(160,190,255,0.35)';
    ctx.strokeRect(mx - 6, my - 6, mw + 12, mh + 12);
    const k = mw / WORLD_W;
    ctx.fillStyle = def.star;
    ctx.beginPath(); ctx.arc(mx + system.star.x * k, my + system.star.y * k, 4, 0, Math.PI * 2); ctx.fill();
    for (const p of system.planets) {
      ctx.fillStyle = p.kind === 'hole' ? '#ff8a3d' : '#8fa8d8';
      ctx.beginPath(); ctx.arc(mx + p.x * k, my + p.y * k, Math.max(3, p.r * k * 3), 0, Math.PI * 2); ctx.fill();
    }
    for (const a of system.anomalies) {
      ctx.fillStyle = a.done ? '#3a6e4a' : a.color;
      ctx.beginPath(); ctx.arc(mx + a.x * k, my + a.y * k, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mx + system.gate.x * k, my + system.gate.y * k, 5, 0, Math.PI * 2); ctx.stroke();
    // Ship arrow.
    ctx.save();
    ctx.translate(mx + ship.x * k, my + ship.y * k);
    ctx.rotate(ship.angle + Math.PI / 2);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(-4, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, 'SECTOR MAP', mx + mw / 2, my - 12, '700 11px "Segoe UI", system-ui, sans-serif', 'rgba(200,220,255,0.7)', 'center');

    // Centre banners (countdown / system clear / game over).
    if (v.banner) {
      const b = v.banner;
      ctx.globalAlpha = clamp(b.alpha, 0, 1);
      text(ctx, b.title, VIEW_W / 2, VIEW_H / 2 - 10, '800 44px "Segoe UI", system-ui, sans-serif', b.color, 'center');
      if (b.sub) text(ctx, b.sub, VIEW_W / 2, VIEW_H / 2 + 28, '600 16px "Segoe UI", system-ui, sans-serif', '#eaf2ff', 'center');
      ctx.globalAlpha = 1;
    }
    if (v.mode === 'over') {
      ctx.fillStyle = 'rgba(4,6,16,0.72)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      text(ctx, 'SHIP LOST', VIEW_W / 2, VIEW_H / 2 - 40, '800 52px "Segoe UI", system-ui, sans-serif', '#ff7a7a', 'center');
      text(ctx, `The survey ends here — ${v.score.toLocaleString('en-US')} points, ${v.data}% of the sector mapped.`, VIEW_W / 2, VIEW_H / 2 + 8, '600 18px "Segoe UI", system-ui, sans-serif', '#eaf2ff', 'center');
      text(ctx, 'PRESS R TO FLY AGAIN', VIEW_W / 2, VIEW_H / 2 + 48, '700 16px "Segoe UI", system-ui, sans-serif', '#ffd95c', 'center');
    }
    if (v.mode === 'complete') {
      ctx.fillStyle = 'rgba(4,8,18,0.18)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      // Compact translucent panel: the twin suns and fireworks are the
      // picture, the stats just sit on glass over them — an opaque slab
      // covering most of the frame hides the finale it celebrates.
      ctx.fillStyle = 'rgba(4,10,22,0.55)';
      ctx.fillRect(VIEW_W / 2 - 380, VIEW_H / 2 - 104, 760, 220);
      ctx.strokeStyle = 'rgba(140,255,200,0.75)';
      ctx.lineWidth = 2;
      ctx.strokeRect(VIEW_W / 2 - 380, VIEW_H / 2 - 104, 760, 220);
      text(ctx, 'ALL FOUR SYSTEMS MAPPED', VIEW_W / 2, VIEW_H / 2 - 70, '800 40px "Segoe UI", system-ui, sans-serif', '#8affc9', 'center');
      text(ctx, 'The archive is complete. Humanity knows what sleeps between the stars.', VIEW_W / 2, VIEW_H / 2 - 28, '600 17px "Segoe UI", system-ui, sans-serif', '#eaf2ff', 'center');
      text(ctx, `FINAL SCORE  ${v.score.toLocaleString('en-US')}`, VIEW_W / 2, VIEW_H / 2 + 22, '800 26px "Segoe UI", system-ui, sans-serif', '#ffd95c', 'center');
      text(ctx, `DATA  ${v.data}%  ·  TIME LEFT  ${Math.floor(v.timeLeft / 60)}:${String(Math.floor(v.timeLeft % 60)).padStart(2, '0')}`, VIEW_W / 2, VIEW_H / 2 + 52, '700 14px "Segoe UI", system-ui, sans-serif', '#c9d8ff', 'center');
      text(ctx, 'PRESS R TO EXPLORE AGAIN', VIEW_W / 2, VIEW_H / 2 + 84, '700 15px "Segoe UI", system-ui, sans-serif', '#eaf2ff', 'center');
    }
  }

  bar(ctx, x, y, w, h, frac, color) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  }

  drawMap(ctx, v) {
    // Full-screen star chart: four systems as nodes on a route, with the
    // current one highlighted and the rest previewed by colour. The veil
    // is light enough that the ringworld still shows through behind it.
    ctx.fillStyle = 'rgba(3,5,14,0.4)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Constellation backdrop: deterministic star points + faint links, so
    // the chart's empty sky still reads as a chart.
    ctx.fillStyle = 'rgba(220,240,255,0.8)';
    const chartPts = [];
    for (let i = 0; i < 90; i++) {
      const px = (i * 197 + 61) % VIEW_W, py = (i * 131 + 37) % VIEW_H;
      chartPts.push([px, py]);
      ctx.globalAlpha = 0.25 + ((i * 29) % 10) / 14;
      ctx.beginPath(); ctx.arc(px, py, 1 + (i % 3) * 0.7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#9fd8ff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i + 7 < chartPts.length; i += 7) {
      ctx.moveTo(chartPts[i][0], chartPts[i][1]);
      ctx.lineTo(chartPts[i + 7][0], chartPts[i + 7][1]);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    text(ctx, 'STAR CHART — THE HELIODOR ROUTE', VIEW_W / 2, 84, '800 32px "Segoe UI", system-ui, sans-serif', '#eaf2ff', 'center');
    text(ctx, 'Four systems. One archive. M closes the chart.', VIEW_W / 2, 112, '600 14px "Segoe UI", system-ui, sans-serif', '#c9d8ff', 'center');
    const nodes = [
      { x: 220, y: 360 }, { x: 480, y: 280 }, { x: 760, y: 400 }, { x: 1060, y: 300 },
    ];
    // Route glow under the dashed line.
    ctx.strokeStyle = 'rgba(90,200,255,0.28)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    nodes.forEach((n, i) => { if (i === 0) ctx.moveTo(n.x, n.y); else ctx.lineTo(n.x, n.y); });
    ctx.stroke();
    ctx.strokeStyle = 'rgba(190,230,255,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -v.time * 12;
    ctx.beginPath();
    nodes.forEach((n, i) => { if (i === 0) ctx.moveTo(n.x, n.y); else ctx.lineTo(n.x, n.y); });
    ctx.stroke();
    ctx.setLineDash([]);
    const allSystems = v.allSystems;
    nodes.forEach((n, i) => {
      const s = allSystems[i];
      const done = i < v.system.index;
      const current = i === v.system.index;
      // Halo glow behind the node.
      const halo = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, current ? 110 : 84);
      halo.addColorStop(0, s.accent + '66');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(n.x, n.y, current ? 110 : 84, 0, Math.PI * 2); ctx.fill();
      // Miniature of each system inside its node — ringed giant, black
      // hole, ringworld arc, twin suns — so the chart previews four
      // different wonders instead of four coloured dots.
      const R = current ? 44 : 33;
      ctx.globalAlpha = done ? 0.75 : 1;
      const body = ctx.createRadialGradient(n.x - R * 0.35, n.y - R * 0.35, R * 0.1, n.x, n.y, R);
      body.addColorStop(0, '#ffffff');
      body.addColorStop(0.35, s.accent);
      body.addColorStop(1, s.accent2);
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.arc(n.x, n.y, R, 0, Math.PI * 2); ctx.fill();
      ctx.save();
      ctx.translate(n.x, n.y);
      if (i === 0) { // ringed gas giant
        ctx.rotate(-0.42);
        ctx.strokeStyle = 'rgba(255,230,170,0.95)';
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.ellipse(0, 0, R * 1.55, R * 0.38, 0, 0, Math.PI); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,230,170,0.45)';
        ctx.beginPath(); ctx.ellipse(0, 0, R * 1.55, R * 0.38, 0, Math.PI, Math.PI * 2); ctx.stroke();
      } else if (i === 1) { // black hole shadow
        ctx.fillStyle = '#050208';
        ctx.beginPath(); ctx.ellipse(0, 0, R * 0.58, R * 0.44, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,225,175,0.95)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(0, 0, R * 0.62, R * 0.48, 0, 0, Math.PI * 2); ctx.stroke();
      } else if (i === 2) { // shattered ringworld arc
        ctx.strokeStyle = 'rgba(220,255,235,0.9)';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(0, 0, R * 1.28, Math.PI * 0.15, Math.PI * 1.42); ctx.stroke();
      } else { // twin suns
        ctx.fillStyle = '#fff6dd';
        ctx.beginPath(); ctx.arc(R * 0.95, -R * 0.55, R * 0.42, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,230,170,0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(R * 0.5, -R * 0.75, R * 0.95, -R * 0.55); ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = current ? '#ffffff' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = current ? 3.5 : 2;
      ctx.beginPath(); ctx.arc(n.x, n.y, R + 9, 0, Math.PI * 2); ctx.stroke();
      text(ctx, s.name, n.x, n.y + 78, '800 18px "Segoe UI", system-ui, sans-serif', current ? '#ffffff' : '#c9d8ff', 'center');
      text(ctx, s.sub, n.x, n.y + 100, '600 13px "Segoe UI", system-ui, sans-serif', '#9fb4d8', 'center');
      text(ctx, done ? '✓ MAPPED' : current ? '◉ YOU ARE HERE' : '○ UNCHARTED', n.x, n.y + 122, '700 13px "Segoe UI", system-ui, sans-serif', done ? '#8affc9' : current ? s.accent : '#8a9ab8', 'center');
    });
    // Blurb of the current system.
    text(ctx, `“${v.system.def.blurb}”`, VIEW_W / 2, 560, 'italic 600 16px "Segoe UI", system-ui, sans-serif', '#ffd95c', 'center');
  }
}
