// Keyboard + mouse input. Keys are edge-triggered where the game needs a
// press (scan, map, pause) and held where it needs a state (thrust, steer).

import { KEYS } from './config.js';

export class Input {
  constructor(canvas) {
    this.held = new Set();
    this.pressed = new Set(); // consumed once per frame by the game
    this.mouse = { x: 0, y: 0, down: false, inside: false };
    this.anyKey = false;
    this._onKeyDown = (e) => {
      if (e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      this.held.add(e.code);
      this.pressed.add(e.code);
      this.anyKey = true;
    };
    this._onKeyUp = (e) => { this.held.delete(e.code); };
    this._onBlur = () => { this.held.clear(); };
    this._onMouseMove = (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
      this.mouse.inside = true;
    };
    this._onMouseDown = (e) => { this.mouse.down = true; this.anyKey = true; };
    this._onMouseUp = () => { this.mouse.down = false; };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    canvas.addEventListener('mousemove', this._onMouseMove);
    canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
  }
  has(...codes) { return codes.some((c) => this.held.has(c)); }
  wasPressed(...codes) { return codes.some((c) => this.pressed.has(c)); }
  consume(...codes) {
    const hit = this.wasPressed(...codes);
    for (const c of codes) this.pressed.delete(c);
    return hit;
  }
  get thrust() { return this.has(...KEYS.thrust); }
  get brake() { return this.has(...KEYS.brake); }
  get left() { return this.has(...KEYS.left); }
  get right() { return this.has(...KEYS.right); }
  get boost() { return this.has(...KEYS.boost); }
  endFrame() { this.pressed.clear(); this.anyKey = false; }
}
