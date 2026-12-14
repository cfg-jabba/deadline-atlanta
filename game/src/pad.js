// DEADLINE controller layer. Any standard-mapping gamepad (Xbox, PlayStation, Switch Pro, 8BitDo) plays the whole game:
// in a run, the sticks and triggers land on the shared Input as padMove / padAim / padFire and the face buttons become the
// same virtual keys the keyboard uses, so game.js has one code path. In menus the pad emits nav edges (with key-repeat)
// that ui.js turns into a focus ring over the visible buttons.
//
//   LS move · RS aim · RT fire · LT (or L3) sprint · A blood dash · B counter-kill · X use / crimson nova (hold to drill, repair)
//   Y feed · LB talk trash · RB night lord · D-pad ◀ reload · D-pad ▼ bandage · START / VIEW pause
export const PAD_MAP = [[0, ' '], [1, 'v'], [2, 'e'], [3, 'f'], [4, 't'], [5, 'q'], [6, 'shift'], [10, 'shift'], [14, 'r'], [13, 'c'], [9, 'escape'], [8, 'escape']];
// glyphs the HUD and how-to screens show for each action while a pad is the active device
export const PAD_GLYPH = { dash: 'A', counter: 'B', use: 'X', nova: 'X', feed: 'Y', taunt: 'LB', lord: 'RB', sprint: 'LT', fire: 'RT', reload: '◀', bandage: '▼', pause: 'START' };
export const KEY_GLYPH = { dash: 'SPACE', counter: 'V', use: 'E', nova: 'E', feed: 'F', taunt: 'T', lord: 'Q', sprint: 'SHIFT', fire: 'CLICK', reload: 'R', bandage: 'C', pause: 'ESC' };

export class Pad {
  constructor(I) {
    this.I = I; this.prev = []; this.held = new Set(); this.nav = {}; this.rep = { dir: '', t: 0 };
    this.lastAim = 0; this.aimHold = 0;
    I.padMove = null; I.padAim = null; I.padFire = false; I.usingPad = false;
    // the mouse or keyboard takes over again the moment it is used for real
    addEventListener('mousemove', (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) this.setActive(false); });
    addEventListener('mousedown', () => this.setActive(false));
    addEventListener('keydown', () => this.setActive(false));
    addEventListener('gamepadconnected', () => this.setActive(true));
  }
  setActive(on) {
    if (this.I.usingPad === on) return;
    this.I.usingPad = on; document.body.classList.toggle('pad', on);
  }
  // mode: 'game' (a run is live and unpaused), 'menu' (any screen, pause, cards, results)
  update(dt, mode) {
    const I = this.I, pad = I.pad; this.nav = {};
    if (!pad) { this.release(); I.padMove = null; I.padAim = null; I.padFire = false; this.prev = []; return; }
    const btn = (i) => { const b = pad.buttons[i]; return !!b && (b.pressed || b.value > 0.45); };
    const now = []; for (let i = 0; i < 17; i++) now[i] = btn(i);
    const edge = (i) => now[i] && !this.prev[i];
    const ax = pad.axes || [];
    const stick = (x = 0, y = 0, dead) => { const l = Math.hypot(x, y); if (l < dead) return null; const m = Math.min(1, (l - dead) / (1 - dead)); return { x: x / l, y: y / l, m }; };
    const ls = stick(ax[0], ax[1], 0.2), rs = stick(ax[2], ax[3], 0.28);
    if (now.some(Boolean) || ls || rs) this.setActive(true);

    if (mode === 'game') {
      for (const [i, k] of PAD_MAP) if (now[i]) { if (!I.keys.has(k)) { I.keys.add(k); this.held.add(k); } if (edge(i)) I.pressed.add(k); }
      for (const k of [...this.held]) if (!PAD_MAP.some(([i, kk]) => kk === k && now[i])) { I.keys.delete(k); this.held.delete(k); }
      I.padMove = ls ? { x: ls.x * ls.m, y: ls.y * ls.m } : null;
      // aim: the right stick; let go and the aim holds for a beat, then follows where you walk
      this.aimHold -= dt;
      if (rs) { this.lastAim = Math.atan2(rs.y, rs.x); this.aimHold = 0.6; }
      else if (ls && this.aimHold <= 0) this.lastAim = Math.atan2(ls.y, ls.x);
      I.padAim = this.I.usingPad ? this.lastAim : null; I.padAimActive = !!rs;
      I.padFire = now[7];
    } else {
      this.release(); I.padMove = null; I.padFire = false;
      // nav edges with key-repeat (0.35 s, then every 0.11 s) from the d-pad or the left stick
      const dir = now[12] || (ls && ls.y < -0.6) ? 'up' : now[13] || (ls && ls.y > 0.6) ? 'down' : now[14] || (ls && ls.x < -0.6) ? 'left' : now[15] || (ls && ls.x > 0.6) ? 'right' : '';
      if (dir && dir !== this.rep.dir) { this.nav[dir] = true; this.rep = { dir, t: 0.35 }; }
      else if (dir) { this.rep.t -= dt; if (this.rep.t <= 0) { this.nav[dir] = true; this.rep.t = 0.11; } }
      else this.rep.dir = '';
      if (edge(0)) this.nav.a = true; if (edge(1)) this.nav.b = true; if (edge(2)) this.nav.x = true; if (edge(3)) this.nav.y = true;
      if (edge(4)) this.nav.lb = true; if (edge(5)) this.nav.rb = true; if (edge(9) || edge(8)) this.nav.start = true;
    }
    this.prev = now;
  }
  release() { for (const k of this.held) this.I.keys.delete(k); this.held.clear(); }
}
