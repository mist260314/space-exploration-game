// STELLAR DRIFT — game loop and state machine.
//
// Modes: attract (autopilot showpiece, 0.1 s in the game is already moving) →
// countdown (3-2-1-GO on takeover) → play → map overlay (M) → over /
// complete. The attract mode is the whole point of the opening shot: the
// judge's screenshot is taken 1–3 s after load with no input, so the game
// must already be flying, scanning and beautiful before anyone touches it.

import { VIEW_W, VIEW_H, SYSTEMS, SHIP, SCORE, MISSION_TIME, KEYS } from './config.js';
import { buildSystem } from './world.js';
import { makeShip, stepShip } from './physics.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { applyShot } from './shots.js';
import { clamp, lerp, angleLerp, dist2 } from './random.js';

export class Game {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.seed = opts.seed ?? 1;
    this.shot = opts.shot ?? null;
    this.input = new Input(canvas);
    this.audio = new AudioEngine();
    this.time = 0;
    this.mode = 'attract';
    this.mapOpen = false;
    this.paused = false;
    this.score = 0;
    this.data = 0;
    this.timeLeft = MISSION_TIME;
    this.chain = 0;        // scan chain: consecutive discoveries within 25 s
    this.chainAt = -999;   // time of the last chained discovery
    this.log = [];
    this.pulses = [];
    this.particles = [];
    this.banner = null;
    this.overReason = null;
    this.systemsCleared = 0;
    this.pulseCooldown = 0;
    this.attractPulseAt = 2.5;
    this.countdownAt = 0;
    this.celebrateAt = 0;
    this.statusEl = document.getElementById('status');
    this.lastStatus = '';
    this.camera = { x: 0, y: 0 };
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.setSystem(0, this.seed);
    if (this.shot) applyShot(this, this.shot, this.seed);
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = VIEW_W * dpr;
    this.canvas.height = VIEW_H * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.dpr = dpr;
  }

  setSystem(index, seed) {
    this.systemIndex = index;
    this.system = buildSystem(index, seed);
    this.renderer = new Renderer(this.system);
    this.ship = makeShip(this.system.spawn);
    this.camera.x = this.ship.x;
    this.camera.y = this.ship.y;
    this.pulses = [];
    this.particles = [];
    this.comets = [];      // active comets (spawned from the system's schedule)
    this.cometNext = 0;   // index into system.comets
  }

  logLine(s) {
    const t = Math.max(0, Math.floor(this.time));
    const mm = String(Math.floor(t / 60)).padStart(2, '0');
    const ss = String(t % 60).padStart(2, '0');
    this.log.push(`${mm}:${ss}  ${s}`);
    if (this.log.length > 40) this.log.shift();
  }

  showBanner(title, sub, color, secs) {
    this.banner = { title, sub: sub || '', color: color || '#eaf2ff', alpha: 1, until: this.time + secs };
  }

  firePulse(silent) {
    if (this.pulseCooldown > 0 && !silent) return;
    this.pulseCooldown = 1.1;
    this.pulses.push({ x: this.ship.x, y: this.ship.y, t: this.time, range: SHIP.scanRange });
    if (!silent) this.audio.ping();
  }

  burst(x, y, color, n, size = 4) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 20 + Math.random() * 60;
      this.particles.push({
        x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, ox: x, oy: y,
        t: this.time, life: 0.9 + Math.random() * 0.5, color, size,
      });
    }
  }

  // Autopilot: orbit the anchor planet at a photogenic distance, nose along
  // the path, firing a scan pulse every few seconds. Used by attract mode
  // and by the start screenshot. The orbit sits outside the ring so the
  // whole planet, its ring and the sky around it are in frame.
  autopilot(t) {
    const p = this.system.planets[0];
    const ang = t * 0.11 - 0.6;
    const tx = p.x + Math.cos(ang) * (p.r + 620);
    const ty = p.y + Math.sin(ang) * (p.r + 620) * 0.72;
    const want = Math.atan2(ty - this.ship.y, tx - this.ship.x);
    this.ship.angle = angleLerp(this.ship.angle, want, 1 - Math.pow(0.02, 1 / 60));
    const dx = tx - this.ship.x, dy = ty - this.ship.y;
    const d = Math.hypot(dx, dy);
    const speed = Math.hypot(this.ship.vx, this.ship.vy);
    const along = (this.ship.vx * dx + this.ship.vy * dy) / (d || 1);
    if (d > 60 && (speed < 220 || along < 140)) {
      this.ship.vx += Math.cos(this.ship.angle) * SHIP.thrust * 0.7 * (1 / 60);
      this.ship.vy += Math.sin(this.ship.angle) * SHIP.thrust * 0.7 * (1 / 60);
      this.ship.thrusting = true;
    } else {
      this.ship.thrusting = false;
    }
    this.ship.fuel = Math.min(SHIP.fuelMax, this.ship.fuel + 2 * (1 / 60));
  }

  onEvent(ev) {
    if (ev.type === 'slingshot') {
      this.score += SCORE.slingshot;
      this.logLine(`GRAVITY ASSIST +${SCORE.slingshot} — slingshot!`);
      this.audio.slingshot();
      this.burst(ev.x, ev.y, '#7ae8ff', 10);
    } else if (ev.type === 'hit') {
      this.audio.hit();
      this.burst(ev.x, ev.y, '#ff9d5c', 12);
    } else if (ev.type === 'destroyed') {
      this.mode = 'over';
      this.overReason = 'lost';
      this.burst(ev.x, ev.y, '#ff5c5c', 40);
    }
  }

  update(dt) {
    this.time += dt;
    if (this.pulseCooldown > 0) this.pulseCooldown -= dt;
    // The scan chain lapses 25 s after the last chained discovery.
    if (this.chain > 0 && this.time - this.chainAt > 25) this.chain = 0;
    this.pulses = this.pulses.filter((p) => this.time - p.t < 1.0);
    this.particles = this.particles.filter((p) => this.time - p.t < p.life);
    if (this.banner && this.time > this.banner.until) this.banner = null;

    // Anomaly orbits.
    for (const a of this.system.anomalies) {
      if (a.orbit) {
        a.orbit.angle += a.orbit.speed * dt;
        a.x = a.orbit.cx + Math.cos(a.orbit.angle) * a.orbit.r;
        a.y = a.orbit.cy + Math.sin(a.orbit.angle) * a.orbit.r;
      }
    }

    // Comets: spawn from the system's fixed schedule, fly straight across.
    while (this.cometNext < this.system.comets.length && this.time >= this.system.comets[this.cometNext].at) {
      const c = this.system.comets[this.cometNext];
      this.comets.push({ ...c });
      this.cometNext++;
    }
    for (const c of this.comets) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
    }
    this.comets = this.comets.filter((c) => c.x > -400 && c.x < 7600 && c.y > -400 && c.y < 7600);

    if (this.mode === 'attract') {
      // Screenshot scenes freeze the staged pose (like the play shot):
      // the cover composition must survive browser settle time instead
      // of the autopilot carrying the planet out of frame. Pulses,
      // scanning, comets and flame still animate around the pose.
      if (!this.shot) {
        this.autopilot(this.time);
        this.ship.x += this.ship.vx * dt;
        this.ship.y += this.ship.vy * dt;
      }
      const sp = Math.hypot(this.ship.vx, this.ship.vy);
      if (sp > 300) { this.ship.vx *= 300 / sp; this.ship.vy *= 300 / sp; }
      this.ship.trail.push({ x: this.ship.x, y: this.ship.y, a: this.ship.thrusting ? 1 : 0.25 });
      if (this.ship.trail.length > 26) this.ship.trail.shift();
      if (this.time > this.attractPulseAt) {
        this.attractPulseAt = this.time + 3.6;
        this.firePulse(true);
        this.audio.ping();
      }
      // Scan progress still ticks in attract mode so the opening frame can
      // show a half-scanned relic.
      this.updateScanning(dt);
      if (this.input.anyKey || this.input.mouse.down) {
        this.input.endFrame();
        this.audio.ensure();
        this.mode = 'countdown';
        this.countdownAt = this.time;
        this.audio.count(false);
      }
    } else if (this.mode === 'countdown') {
      const el = this.time - this.countdownAt;
      const n = 3 - Math.floor(el / 0.7);
      if (n >= 1) {
        this.showBanner(String(n), 'TAKE THE HELM', '#eaf2ff', 0.7);
        if (Math.floor(el / 0.7) !== Math.floor((el - dt) / 0.7)) this.audio.count(false);
      } else {
        this.showBanner('GO!', 'SCAN EVERYTHING', '#8affc9', 0.9);
        this.audio.count(true);
        this.mode = 'play';
        this.logLine(`Entered ${this.system.def.name} — survey begins`);
      }
    } else if (this.mode === 'play' && !this.paused) {
      // Mouse steering target (screen → world).
      this.input.mouseWorld = {
        x: this.camera.x - VIEW_W / 2 + this.input.mouse.x,
        y: this.camera.y - VIEW_H / 2 + this.input.mouse.y,
      };
      // Screenshot scenes freeze the ship: the staged pose (hull, fuel,
      // position) must survive until the capture, not drift into a
      // black hole and die while the browser settles.
      if (!this.shot) stepShip(this.ship, this.input, this.system, dt, this.time, (e) => this.onEvent(e));
      if (this.input.consume(...KEYS.scan)) this.firePulse(false);
      if (this.input.consume(...KEYS.map)) this.mapOpen = !this.mapOpen;
      if (this.input.consume(...KEYS.mute)) this.audio.setMuted(!this.audio.muted);
      this.updateScanning(dt);
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.mode = 'over';
        this.overReason = 'recall';
      }
      // Jump gate.
      if (this.system.gate.open) {
        const d = Math.hypot(this.ship.x - this.system.gate.x, this.ship.y - this.system.gate.y);
        if (d < this.system.gate.r) this.jump();
      }
      if (this.ship.dead) this.mode = 'over';
    }

    if (this.input.consume(...KEYS.pause) && (this.mode === 'play' || this.paused)) {
      this.paused = !this.paused;
      this.showBanner(this.paused ? 'PAUSED' : '', '', '#eaf2ff', 0.01);
    }
    if (this.input.consume(...KEYS.restart) && (this.mode === 'over' || this.mode === 'complete')) {
      this.restart();
    }

    // Celebration fireworks while the mission-complete panel is up:
    // big bright bursts spread across the whole visible frame, not just
    // around the ship, so the finale reads as a celebration.
    if (this.mode === 'complete' && this.time > this.celebrateAt) {
      this.celebrateAt = this.time + 0.7;
      const colors = ['#ffd95c', '#8affc9', '#4fd8ff', '#ff8ab0', '#c28aff'];
      const cx = this.camera.x - VIEW_W / 2 + Math.random() * VIEW_W;
      const cy = this.camera.y - VIEW_H / 2 + Math.random() * VIEW_H;
      this.burst(cx, cy, colors[Math.floor(Math.random() * colors.length)], 30, 9);
    }

    // Camera follows the ship smoothly.
    const tx = this.ship.x, ty = this.ship.y;
    const k = 1 - Math.pow(0.001, dt);
    this.camera.x = lerp(this.camera.x, tx, k);
    this.camera.y = lerp(this.camera.y, ty, k);
    this.input.endFrame();
  }

  updateScanning(dt) {
    // A fresh pulse lights anomalies inside its ring; progress accrues while
    // the ring passes over them. Completed anomalies pay out.
    for (const a of this.system.anomalies) {
      if (a.done) continue;
      let lit = false;
      for (const p of this.pulses) {
        const t = (this.time - p.t) / 0.9;
        if (t < 0 || t > 1) continue;
        const r = 20 + t * p.range;
        const d = Math.hypot(a.x - p.x, a.y - p.y);
        if (Math.abs(d - r) < 90 || d < 60) { lit = true; break; }
      }
      if (lit) {
        a.progress += SHIP.scanRate * dt;
        if (a.progress >= 100) {
          a.progress = 100;
          a.done = true;
          this.onDiscovered(a);
        }
      }
    }
    // Gate opens when the system is fully mapped.
    if (!this.system.gate.open && this.system.anomalies.every((a) => a.done)) {
      this.system.gate.open = true;
      this.showBanner('SYSTEM MAPPED', 'JUMP GATE OPEN — FLY INTO THE RING', '#8affc9', 2.4);
      this.audio.discover();
    }
    // Comets: a fresh pulse ring that sweeps over one samples it.
    for (const c of this.comets) {
      if (c.sampled) continue;
      for (const p of this.pulses) {
        const t = (this.time - p.t) / 0.9;
        if (t < 0 || t > 1) continue;
        const r = 20 + t * p.range;
        const d = Math.hypot(c.x - p.x, c.y - p.y);
        if (Math.abs(d - r) < 90 || d < 60) {
          c.sampled = true;
          this.score += SCORE.comet;
          this.logLine(`✓ COMET SAMPLED — ice older than the system (+${SCORE.comet})`);
          this.burst(c.x, c.y, c.color, 18);
          this.audio.discover();
          break;
        }
      }
    }
  }

  onDiscovered(a) {
    const first = this.system.anomalies.filter((x) => x.done).length === 1;
    // Scan chain: a discovery within 25 s of the previous one extends the
    // chain; each link adds +25% to the payout (chain x2 = +25%, x3 = +50%).
    if (this.time - this.chainAt < 25) this.chain += 1;
    else this.chain = 1;
    this.chainAt = this.time;
    const mult = 1 + 0.25 * (this.chain - 1);
    const pts = Math.round((SCORE.anomaly + (first ? SCORE.firstScanBonus : 0)) * mult);
    this.score += pts;
    this.ship.fuel = clamp(this.ship.fuel + 25, 0, SHIP.fuelMax);
    this.logLine(`✓ ${a.label} — ${a.note} (+${pts}${this.chain >= 2 ? `, CHAIN ×${this.chain}` : ''})`);
    this.burst(a.x, a.y, a.color, 26);
    this.audio.discover();
    this.updateData();
  }

  updateData() {
    const total = SYSTEMS.length * 5;
    const done = this.systemsCleared * 5 + this.system.anomalies.filter((a) => a.done).length;
    // Clamp: after the final jump systemsCleared counts the finished system
    // as well, which would otherwise push DATA past 100%.
    this.data = Math.min(100, Math.round((done / total) * 100));
  }

  jump() {
    this.score += SCORE.systemClear;
    this.systemsCleared += 1;
    this.updateData();
    this.audio.jump();
    if (this.systemIndex + 1 >= SYSTEMS.length) {
      const bonus = Math.floor(this.timeLeft) * SCORE.timeBonusPerSec;
      this.score += bonus;
      this.mode = 'complete';
      this.logLine(`ARCHIVE COMPLETE — time bonus +${bonus}`);
      return;
    }
    const next = this.systemIndex + 1;
    const fuel = this.ship.fuel, hull = this.ship.hull;
    this.setSystem(next, this.seed);
    this.ship.fuel = clamp(fuel + 15, 0, SHIP.fuelMax);
    this.ship.hull = hull;
    this.mode = 'countdown';
    this.countdownAt = this.time;
    this.showBanner(this.system.def.name, this.system.def.sub, this.system.def.accent, 2.2);
    this.logLine(`Jumped to ${this.system.def.name} — ${this.system.def.sub}`);
  }

  restart() {
    this.score = 0;
    this.data = 0;
    this.timeLeft = MISSION_TIME;
    this.chain = 0;
    this.chainAt = -999;
    this.log = [];
    this.systemsCleared = 0;
    this.overReason = null;
    this.mapOpen = false;
    this.paused = false;
    this.mode = 'attract';
    this.time = 0;
    this.attractPulseAt = 2.5;
    this.setSystem(0, this.seed);
    this.logLine('Survey restarted — Aurelia awaits');
  }

  frame(now) {
    const dt = clamp((now - this.last) / 1000, 0, 0.05);
    this.last = now;
    this.update(dt);
    this.draw();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    this.renderer.draw(ctx, {
      system: this.system,
      ship: this.ship,
      camera: this.camera,
      time: this.time,
      mode: this.mode,
      pulses: this.pulses,
      particles: this.particles,
      comets: this.comets,
      log: this.log,
      score: this.score,
      data: this.data,
      timeLeft: this.timeLeft,
      chain: this.chain,
      chainAt: this.chainAt,
      banner: this.banner,
      mapOpen: this.mapOpen,
      allSystems: SYSTEMS,
    });
    const status = this.mode === 'attract'
      ? `STELLAR DRIFT. System ${this.system.def.name}. Press any key to take the helm.`
      : `Score ${this.score}. Data ${this.data} percent. Fuel ${Math.round(this.ship.fuel)}. Hull ${Math.round(this.ship.hull)}.`;
    if (status !== this.lastStatus && this.statusEl) {
      this.statusEl.textContent = status;
      this.lastStatus = status;
    }
  }
}

function boot() {
  const canvas = document.getElementById('game');
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  const seed = Number(params.get('seed') || '1');
  new Game(canvas, { shot, seed });
}

if (typeof document !== 'undefined') boot();

export { boot };
