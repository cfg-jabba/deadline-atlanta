// One live DZ-engine stage per page: the game's own Renderer (its tiers, shaders, shadows) and fire light, drawing the game's own
// .dzm models. A page makes one viewer and points it at a rider, a kind of dead, a lineup or a prop. It renders only while
// it is on screen and the tab is visible; on touch devices it waits for a tap (phones get one WebGL context, used well).
import { Renderer, MeshBuilder, loadDZM } from '../../game/src/engine.js';
import { ENEMIES } from '../../game/src/data.js';

const MODELS = new URL('../../game/assets/models/', import.meta.url).href;
const SHIRTS = [[.5, .1, .1], [.15, .2, .35], [.3, .3, .3], [.55, .5, .4], [.2, .35, .2], [.6, .45, .1], [.35, .15, .35], [.75, .75, .7], [.1, .1, .12]];
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const BARREL = [2.2, -1.6];

export const frames = (id, folder = '') => ({ idle: `${MODELS}${folder}${id}_idle.dzm`, walkA: `${MODELS}${folder}${id}_walkA.dzm`, walkB: `${MODELS}${folder}${id}_walkB.dzm` });
export const rider = (c) => ({ kind: 'cast', id: c.id, frames: frames(c.id) });
export const dead = (k) => ({ kind: 'dead', id: k, frames: frames('zombie'), d: ENEMIES[k] });
// a prop (weapon, machine, gear, safe): spun on a plinth of light, scaled to a common size
export const prop = (id, file, size = 1.5) => ({ kind: 'prop', id, frames: { idle: MODELS + file }, size });
export async function charsManifest() {
  try {
    const r = await fetch(MODELS + 'chars/manifest.json', { cache: 'no-store' }); if (!r.ok) return {};
    const j = await r.json(), m = j.models || j;
    return Array.isArray(m) ? Object.fromEntries(m.filter((e) => e && e.id).map((e) => [e.id, e])) : m;   // always { id: entry }
  } catch (e) { return {}; }
}
export function charEntry(id, m) {
  const base = MODELS + 'chars/', fr = {};
  const src = m && (m.frames || m.files || m.anims);
  if (src && typeof src === 'object' && !Array.isArray(src)) for (const [k, v] of Object.entries(src)) fr[k] = new URL(typeof v === 'string' ? v : v.file, base).href;
  if (!fr.idle) for (const k of ['idle', 'walkA', 'walkB', 'attack']) fr[k] = `${base}${id}_${k}.dzm`;
  return { kind: 'char', id, frames: fr, height: m && m.height };
}

const dataCache = new Map();
const getData = (url) => { if (!dataCache.has(url)) dataCache.set(url, loadDZM(url).then((d) => d).catch(() => null)); return dataCache.get(url); };
function bounds(d) {
  let y0 = 1e9, y1 = -1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const P = d.pos, s = d.scale;
  for (let i = 0; i < d.n; i++) {
    const x = P[i * 3] * s, y = P[i * 3 + 1] * s, z = P[i * 3 + 2] * s;
    if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return { h: Math.max(0, y1), y0, w: Math.max(x1 - x0, z1 - z0) };
}

export function createViewer(canvas, { auto = !matchMedia('(pointer: coarse)').matches, res = 270, onState } = {}) {
  let R = null, S = null, cur = [], t = 0, last = 0, spin = 0, visible = false, started = false, raf = 0, dragging = false, yawUser = 0, mode = 'turn', failed = false;
  const meshes = new Map(), sizes = new Map();

  function init() {
    if (R || failed) return !!R;
    try { R = new Renderer(canvas); R.setLowRes(res); R.post.scan = 0; } catch (e) { failed = true; onState && onState('nogl'); return false; }
    const mb = new MeshBuilder();
    mb.prism(0, 0, 7, -0.06, 0, 28, [44, 33, 30], [36, 27, 25]);                                  // a pad of street
    for (let i = 0; i < 6; i++) mb.box(-3.1 + i * 1.15, 0, 2.3, -2.5 + i * 1.15, 0.012, 4.6, [146, 136, 118]);   // crosswalk
    mb.box(-9, 0, -3.6, 9, 0.14, -2.2, [88, 80, 74]); mb.box(-9, 0, -2.3, 9, 0.17, -2.15, [118, 108, 98]);     // kerb
    mb.box(-9, 0, -5.2, 9, 13, -3.6, [104, 44, 38, 200]);                                         // a facade (the shader lights windows)
    S = { ground: R.addMesh(mb.data()) };
    const b = new MeshBuilder(); b.prism(0, 0, 0.36, 0, 0.9, 8, [70, 48, 36], [20, 10, 6]); b.prism(0, 0, 0.3, 0.9, 0.95, 8, [255, 120, 30, 150]); S.barrel = R.addMesh(b.data());
    return true;
  }
  function meshOf(url) {
    if (!meshes.has(url)) { meshes.set(url, null); getData(url).then((d) => { if (d && R) { meshes.set(url, R.addMesh(d)); sizes.set(url, bounds(d)); } else meshes.set(url, false); }); }
    return meshes.get(url);
  }
  function draw(e, x, yaw, phase) {
    const sn = Math.sin(phase), fk = e.walk ? (sn > 0.35 ? 'walkA' : sn < -0.35 ? 'walkB' : 'idle') : 'idle';
    const url = e.frames[fk] || e.frames.idle, m = meshOf(url) || meshOf(e.frames.idle);
    if (!m) return null;
    if (e.kind === 'dead') {
      const d = e.d, sc = d.scale;
      if (d.vamp) { R.inst(m, x, 0, 0, yaw, sc, sc, sc, 0, d.tint[0], d.tint[1], d.tint[2], 0.82, 0); R.pt(x + Math.cos(yaw) * 0.15 * sc, 1.62 * sc, Math.sin(yaw) * 0.15 * sc, 0.12 * sc, 1, 0.05, 0.05, 1, true); }
      else { const sh = e.shirt || d.tint || SHIRTS[0]; R.inst(m, x, 0, 0, yaw, sc * (d.wide || 1), sc, sc * (d.wide || 1), 0, sh[0], sh[1], sh[2], 0, 1, 0.5); }
      R.pt(x, 0.04, 0, -d.r * 1.6 * 1.3, 0, 0, 0, 0.45);
      return (sizes.get(e.frames.idle)?.h || 1.8) * sc;
    }
    if (e.kind === 'prop') {
      const b = sizes.get(e.frames.idle) || { h: 1, w: 1, y0: 0 }, sc = e.size / Math.max(0.05, b.h - Math.min(0, b.y0), b.w), lift = (b.h > b.w ? 0 : 0.55) - Math.min(0, b.y0) * sc;
      R.inst(m, x, lift, 0, yaw, sc, sc, sc);
      R.pt(x, 0.04, 0, -1.1 * 1.3, 0, 0, 0, 0.45);
      return Math.max(1.4, b.h * sc + lift);
    }
    if (e.kind === 'cast') R.inst(m, x, 0, 0, yaw, 1, 1, 1, 0, e.lord ? 0.35 : 0, 0, e.lord ? 0.05 : 0, e.lord ? 0.55 : 0, e.fit || 0);
    else R.inst(m, x, 0, 0, yaw);
    R.pt(x, 0.04, 0, -0.9 * 1.3, 0, 0, 0, 0.45);
    return sizes.get(e.frames.idle)?.h || 1.8;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    if (!visible || document.hidden || !cur.length) return;
    t += dt; if (!dragging && mode === 'turn') spin += dt * 0.55;
    const n = cur.length, sp = n > 1 ? 1.32 : 0, half = (n - 1) * sp / 2;
    let maxH = 1.9;
    for (let i = 0; i < n; i++) {
      const e = cur[i], yaw = n > 1 ? Math.PI / 2 + Math.sin(t * 0.6 + i) * 0.35 + yawUser : Math.PI / 2 + spin + yawUser;
      const hgt = draw(e, -half + i * sp, yaw, t * 6 + i * 1.7); if (hgt) maxH = Math.max(maxH, hgt);
    }
    R.inst(S.ground, 0, 0, 0, 0); if (n === 1) R.inst(S.barrel, BARREL[0], 0, BARREL[1], 0);
    const c = canvas, asp = c.clientWidth / Math.max(1, c.clientHeight), fov = 30, vfov = fov * Math.PI / 180, lift = n > 1 ? 0.1 : 0.16;
    const fitH = (maxH * 0.6 + 0.4) / Math.tan(vfov / 2), fitW = (half + 0.9) / (Math.tan(vfov / 2) * asp), dist = Math.max(fitH, fitW);
    const tgt = [0, maxH * 0.5, 0], eye = [0, maxH * 0.5 + Math.sin(lift) * dist, Math.cos(lift) * dist];
    R.setCamera(eye, tgt, fov);
    const flick = 0.75 + 0.25 * Math.sin(t * 13) * Math.sin(t * 7.3 + 2);
    R.light(BARREL[0], 1.8, BARREL[1], 9, 1.0, 0.45, 0.12, 1.6 * flick);
    if (Math.random() < 0.6) R.pt(BARREL[0] + (Math.random() - 0.5) * 0.4, 1.0 + Math.random() * 0.7, BARREL[1] + (Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.3, 1, 0.45 + Math.random() * 0.3, 0.1, 1, true);
    R.light(-7, 5, -3.2, 11, 1.0, 0.55, 0.25, 0.9);
    R.light(-2.5, 3, 3.2, 8, 1, 0.12, 0.14, 1.4);                                                 // red rim from the moon side
    R.light(0, 2.2, 0, 6, 0.9, 0.75, 0.6, 0.55);
    const dx = -eye[0], dz = -eye[2], dl = Math.hypot(dx, dz) || 1;
    R.render({ amb: [0.46, 0.24, 0.2], sunDir: norm([0.45, -1, 0.25]), sunCol: [0.62, 0.3, 0.2], fog: [0.26, 0.07, 0.055], focus: [0, 1000, 0], fogR: 64, time: t,
      spot: [eye[0], 1.4, eye[2], 0.9], spotDir: [dx / dl, dz / dl, 24, 0] });
  }
  function start() { if (started) return true; if (!init()) return false; started = true; raf = requestAnimationFrame(frame); onState && onState('live'); return true; }
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible && auto) start(); }, { rootMargin: '120px' });
  io.observe(canvas);
  // drag to turn
  canvas.addEventListener('pointerdown', (e) => { dragging = true; canvas.setPointerCapture(e.pointerId); const x0 = e.clientX, y0 = yawUser; const mv = (ev) => { yawUser = y0 + (ev.clientX - x0) * 0.012; }; const up = () => { dragging = false; canvas.removeEventListener('pointermove', mv); }; canvas.addEventListener('pointermove', mv); canvas.addEventListener('pointerup', up, { once: true }); canvas.addEventListener('pointercancel', up, { once: true }); });
  return {
    start,
    get live() { return started; },
    show(entries, opts = {}) { cur = (Array.isArray(entries) ? entries : [entries]).filter(Boolean); mode = opts.mode || 'turn'; yawUser = 0; spin = opts.spin ?? 0.4; if (opts.walk !== undefined) cur.forEach((e) => (e.walk = opts.walk)); },
    // is the mesh actually on disk? (lets pages label "model coming" honestly)
    has: (url) => getData(url).then((d) => !!d),
  };
}
