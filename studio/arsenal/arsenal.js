// DEADLINE: THE ARSENAL. Every weapon, throwable, card, spell and machine, read from the game's own data at load time,
// shown with the game's own assets: the .dzm models on low-res turntables and the cards as frame + icon + text.
// Assets come from game/assets (built by tools/arsenal); game code is imported read-only.
import { WEAPONS, BOX_POOL, CATS, RARITY, CARDS, CARD, MACHINES, SPELLS } from '../../game/src/data.js';

const G = '../../game/';
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RCOL = ['#c4c4c4', '#5aa0ff', '#c070ff', '#ffcc33', '#ff3b3b'];
const RNAME = [...RARITY, 'MYTHIC'];
const hex = (c) => '#' + c.map((v) => Math.min(255, Math.round(v * 255)).toString(16).padStart(2, '0')).join('');

let M;
try { M = await (await fetch(G + 'assets/icons/manifest.json', { cache: 'no-store' })).json(); } catch (e) {
  document.querySelector('main').innerHTML = '<p class="err">Could not read game/assets/icons/manifest.json. Run python tools/arsenal/manifest.py.</p>';
  throw e;
}
const L = M.frames.layout, S = L.scale;
const bx = (b) => `left:${b[0] * S}px;top:${b[1] * S}px;width:${b[2] * S}px;height:${b[3] * S}px`;

// ---------------------------------------------------------------- copy (story-true, from studio/arsenal/DESIGN.md)
const WFLAV = {
  pistol: 'Every messenger starts with one. Worn compact 9mm, bare-steel slide, red tape round the grip.',
  smg: 'Stamped steel from behind a bodega counter. Long stick mag, wire stock, the orange price sticker still on.',
  shotgun: 'A sawed-off pump held together with silver duct tape. Four red shells ride the side saddle.',
  hmg: 'Belt-fed, and the belt comes out of a boombox. The VU lights jump every time it fires.',
  stake: 'A yellow framing nailer that drives sharpened stakes. The label\'s vampires take triple.',
  launcher: 'Six-shot revolver drum in hazard orange, painted flames on a fat barrel. Named for the last bridge out.',
  sungun: 'Outerscope\'s own studio lights, gaffer-taped to a battery: a sunrise in a can. The wonder weapon.',
};
const THROW = [
  { m: 'frag', card: 'frags', flav: 'Olive pineapple, spoon and ring pin. Lobbed at the thickest part of the crowd.' },
  { m: 'molotov', card: 'molly', flav: 'Bodega bottle in a brown paper bag twisted round the neck, the rag already lit.' },
  { m: 'mine', card: 'mines', flav: 'Claymore on scissor legs with a tripwire. The front faces the dead.' },
  { m: 'drone', card: 'pigeon', flav: 'A city pigeon strapped to a quadcopter. It circles you, it shoots, it coos.' },
  { m: 'bat', card: 'colony', flav: 'Your blood calls them. Each familiar bites whatever it finds first.' },
];
const MFLAV = {
  quickhand: 'A rounded 1950s soda cooler with a stopwatch bolted to the roof.',
  twinfire: 'Two flame towers on the roof, two dispense slots, hot-rod flames down both sides.',
  packmule: 'A squat ammo crate strapped shut, a crate and an ammo can stacked on top.',
  reviveme: 'White medical cabinet, ambulance light bar, an ECG that never flatlines, defib paddles on the side.',
  thickskin: 'Riveted armour plates, a red visor slit and a tank hatch. Squat and heavy.',
  nosferade: 'A standing coffin with a gothic arch, bat wings on the shoulders and a bottle of blood in the window.',
};
const WORLD = [
  { m: 'box', name: 'LOST & FOUND', el: 0.5, yaw: 0.6, text: 'A wooden crate on casters, lid cracked open and glowing. Somebody lost a gun in here. 950 cash a dig; it never hands back the gun you are holding.', odds: true },
  { m: 'gear', name: 'EXTRACTION GEAR', el: 0.85, yaw: 0, text: 'Six of these turn the Spire elevator. Each one throws a cyan beam into the sky. Some sit loose, some sit in a nest, some a runner carries off, and some are locked in label safes.' },
  { m: 'safe', name: 'OUTERSCOPE LABEL SAFE', el: 0.38, yaw: 1.1, text: 'Where the label keeps what it does not want found. The gear inside means a mag drill on the door and holding the line while it cuts.' },
  { m: 'relay', name: 'DISPATCH RELAY', el: 0.12, yaw: 1.2, tall: true, text: 'A utility cabinet with a lattice mast, a dish and a red beacon. Boost the signal and every gear shows for 45 seconds; then it needs 90 to recharge.' },
  { m: 'console', name: 'SPIRE ELEVATOR CONSOLE', el: 0.62, yaw: 1.05, text: 'Six sockets, six amber lamps, a floor dial and a big red lever. Fill every socket and the dead elevator wakes up. Then you go to the roof.' },
];

// ---------------------------------------------------------------- cards
function rarLine(c) {
  return c.cat === 'evo' ? 'EVOLUTION' : `${RNAME[c.rar]} · ${c.max > 1 ? 'MAX LV ' + c.max : 'ONE TIME'}`;
}
function cardHTML(o) {
  const evo = o.evo ? o.evo.map(([pid, lv], i) => {
    const s = L.evo[i ? 'sockB' : 'sockA'], lb = L.evo[i ? 'labelB' : 'labelA'];
    const p = CARD[pid];
    return `<img class="sock" src="${G + M.cards[pid].icon}" alt="${esc(p.name)}" title="${esc(p.name)} LV ${lv}" style="left:${s[0] * S + 2}px;top:${s[1] * S + 2}px;width:${s[2] * S - 4}px;height:${s[3] * S - 4}px">
      <div class="t lab" style="${bx(lb)}">LV${lv}</div>`;
  }).join('') : '';
  const foil = o.foil ? `<div class="foil ${o.foil}"></div>` : '';
  return `<div class="cw" style="--s:${o.scale || 1}" ${o.anchor ? `id="${o.anchor}"` : ''}><div class="scl"><div class="card" tabindex="0" role="button" aria-label="${esc(o.name)} card, press to flip">
    <div class="face front">
      <img class="fr" src="${G + o.frame}" alt="">
      <img class="ic" src="${G + o.icon}" alt="" style="${bx(L.icon)}">
      <div class="t band ${o.bandLight ? 'lt' : ''}" style="${bx(L.band)}">${esc(o.band)}</div>
      <div class="t nm" style="${bx(L.name)}"><span>${esc(o.name)}</span></div>
      ${o.evo ? evo : `<div class="t rar" style="${bx(L.rar)};color:${o.rarCol}"><span>${esc(o.rar)}</span></div>`}
      <div class="t desc ${o.evo ? 'small' : ''}" style="${bx(o.evo ? L.evo.desc : L.desc)}">${esc(o.desc)}</div>
      ${foil}<div class="shine"></div>
    </div>
    <div class="face backf"><img class="fr" src="${G + M.frames.back}" alt=""></div>
  </div></div></div>`;
}
function perkCard(c, scale = 1, anchor) {
  const m = M.cards[c.id];
  return cardHTML({
    frame: m.frame, icon: m.icon, band: CATS[c.cat].name, name: c.name, rar: rarLine(c), rarCol: RCOL[c.rar], desc: c.desc, scale, anchor,
    evo: c.req ? Object.entries(c.req) : null, foil: c.cat === 'evo' ? 'evo' : c.rar === 4 ? 'myth' : c.rar === 3 ? 'gold' : '',
  });
}

// ---------------------------------------------------------------- the turntable renderer: one WebGL2 context for every view
const glc = document.createElement('canvas');
glc.width = 400; glc.height = 400;
const gl = glc.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
const VS = `#version 300 es
in vec3 aP; in vec4 aC; in vec3 aN;
uniform mat4 uMVP; uniform mat4 uV;
out vec4 vC; out vec3 vN;
void main() { gl_Position = uMVP * vec4(aP, 1.0); vC = aC; vN = mat3(uV) * aN; }`;
const FS = `#version 300 es
precision mediump float;
in vec4 vC; in vec3 vN; out vec4 o;
void main() {
  vec3 n = normalize(vN);
  vec3 c = pow(vC.rgb, vec3(2.2));
  vec3 col;
  if (vC.a < 0.8) col = c * 1.2 + 0.03;                 // alpha 150: emissive, unlit
  else {
    float key = max(dot(n, normalize(vec3(-0.5, 0.75, 0.6))), 0.0);
    float fill = max(dot(n, normalize(vec3(0.7, 0.1, 0.4))), 0.0);
    float rim = pow(1.0 - max(n.z, 0.0), 3.0);
    vec3 amb = mix(vec3(0.10, 0.03, 0.04), vec3(0.11, 0.10, 0.15), n.y * 0.5 + 0.5);
    col = c * (0.22 + 1.05 * key + 0.22 * fill) + c * amb * 2.0 + vec3(1.0, 0.22, 0.12) * rim * 0.32;
  }
  col = pow(col, vec3(1.0 / 2.2));
  o = vec4(floor(col * 40.0 + 0.5) / 40.0, 1.0);
}`;
let prog = null;
if (gl) {
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.SCISSOR_TEST);
}
const U = prog && { mvp: gl.getUniformLocation(prog, 'uMVP'), v: gl.getUniformLocation(prog, 'uV') };

const meshes = {};
function loadMesh(id) {
  if (meshes[id]) return meshes[id];
  const info = M.models[id];
  if (!info || !gl) return (meshes[id] = Promise.resolve(null));
  return (meshes[id] = (async () => {
    const buf = await (await fetch(G + info.file)).arrayBuffer();
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x314D5A44) return null;
    const n = dv.getUint32(4, true), sc = dv.getFloat32(8, true);
    let off = 12; const pos = new Int16Array(buf.slice(off, off + n * 6)); off += n * 6; if (off % 4) off += 2;
    const col = new Uint8Array(buf.slice(off, off + n * 4));
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n * 3; i++) { P[i] = pos[i] * sc; const k = i % 3; lo[k] = Math.min(lo[k], P[i]); hi[k] = Math.max(hi[k], P[i]); }
    for (let t = 0; t < n; t += 3) {                     // flat shading: each triangle gets its face normal
      const a = t * 3;
      const ux = P[a + 3] - P[a], uy = P[a + 4] - P[a + 1], uz = P[a + 5] - P[a + 2];
      const vx = P[a + 6] - P[a], vy = P[a + 7] - P[a + 1], vz = P[a + 8] - P[a + 2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1;
      for (let k = 0; k < 3; k++) { N[a + k * 3] = x / l; N[a + k * 3 + 1] = y / l; N[a + k * 3 + 2] = z / l; }
    }
    const c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
    let r = 0;
    for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]));
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const attr = (name, data, size, type, norm) => {
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, 0, 0);
    };
    attr('aP', P, 3, gl.FLOAT, false); attr('aC', col, 4, gl.UNSIGNED_BYTE, true); attr('aN', N, 3, gl.FLOAT, false);
    gl.bindVertexArray(null);
    return { vao, n, c, r, lo, hi };
  })().catch(() => null));
}

const persp = (fy, asp, nr, fr) => { const f = 1 / Math.tan(fy / 2); return [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (fr + nr) / (nr - fr), -1, 0, 0, 2 * fr * nr / (nr - fr), 0]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
function lookAt(e, t) {
  const z = norm(sub(e, t)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
}
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };

const views = [];
const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { e.target._v.vis = e.isIntersecting; }), { rootMargin: '120px' }) : null;
// opts: ids [first, alt], w, h (low-res px), px (upscale), el (camera elevation), yaw, label, labels
function makeView(el, opts) {
  const v = { el: opts.el ?? 0.35, yaw: opts.yaw ?? 0.4, w: opts.w, h: opts.h, ids: opts.ids, which: 0, vis: !io, drag: null, idle: 0, mesh: null, labels: opts.labels,
    spin: opts.spin ?? 0.55, bare: !!opts.bare };
  el._v = v;
  const cv = document.createElement('canvas'); cv.width = v.w; cv.height = v.h;
  cv.style.width = v.w * opts.px + 'px'; cv.style.height = v.h * opts.px + 'px';
  el.appendChild(cv);
  v.ctx = cv.getContext('2d');
  v.tag = el.querySelector('.vtag'); v.tris = el.querySelector('.vtris');
  // backdrop: blood-moon glow, a floor ellipse, faint grid
  const bg = document.createElement('canvas'); bg.width = v.w; bg.height = v.h;
  const b = bg.getContext('2d');
  const g = b.createRadialGradient(v.w * 0.5, v.h * 0.42, 4, v.w * 0.5, v.h * 0.5, Math.max(v.w, v.h) * 0.75);
  g.addColorStop(0, '#3a0d0d'); g.addColorStop(0.55, '#160606'); g.addColorStop(1, '#050202');
  b.fillStyle = g; b.fillRect(0, 0, v.w, v.h);
  b.fillStyle = 'rgba(255,60,30,.07)';
  for (let x = 0; x < v.w; x += 8) b.fillRect(x, Math.round(v.h * 0.72), 1, v.h);
  b.fillStyle = 'rgba(0,0,0,.55)'; b.beginPath(); b.ellipse(v.w / 2, v.h * 0.86, v.w * 0.3, v.h * 0.05, 0, 0, 7); b.fill();
  v.bg = bg;
  v.tmp = document.createElement('canvas'); v.tmp.width = v.w; v.tmp.height = v.h; v.tctx = v.tmp.getContext('2d');
  v.img = v.tctx.createImageData(v.w, v.h); v.px = new Uint8Array(v.w * v.h * 4);
  const swap = async (i) => {
    v.which = i; v.mesh = await loadMesh(v.ids[i]);
    const info = M.models[v.ids[i]];
    if (v.tag && v.labels) v.tag.textContent = v.labels[i];
    if (v.tris) v.tris.textContent = info ? `${info.tris} tris` : 'model missing';
  };
  v.swap = swap; swap(0);
  el.addEventListener('pointerdown', (e) => { v.drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (!v.drag) return;
    v.yaw -= (e.clientX - v.drag.x) * 0.012; v.el = Math.max(-0.3, Math.min(1.35, v.el + (e.clientY - v.drag.y) * 0.008));
    v.drag = { x: e.clientX, y: e.clientY }; v.idle = 1.6;
  });
  const up = () => { v.drag = null; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  if (v.ids.length > 1) el.addEventListener('dblclick', () => swap(v.which ? 0 : 1));
  if (io) io.observe(el);
  if (!gl) { v.ctx.drawImage(bg, 0, 0); v.ctx.fillStyle = '#f66'; v.ctx.font = '10px monospace'; v.ctx.fillText('no WebGL2', 6, 14); }
  views.push(v);
  return v;
}

// Camera distance that keeps the model's box inside the frame at every turntable angle (sampled once per elevation),
// so long guns fill the view without the zoom pumping as they spin.
function fitDist(v, m, fy, asp) {
  const key = m.n + ':' + v.el.toFixed(2);
  if (v.fitKey === key) return v.fitD;
  const tx = Math.tan(fy / 2) * asp * 0.9, ty = Math.tan(fy / 2) * 0.86;
  const corners = [];
  for (let i = 0; i < 8; i++) corners.push([i & 1 ? m.hi[0] : m.lo[0], i & 2 ? m.hi[1] : m.lo[1], i & 4 ? m.hi[2] : m.lo[2]].map((q, k) => q - m.c[k]));
  let d = 0;
  for (let s = 0; s < 24; s++) {
    const yaw = s / 24 * Math.PI * 2, ce = Math.cos(v.el);
    const f = [Math.sin(yaw) * ce, Math.sin(v.el), Math.cos(yaw) * ce];          // toward the camera
    const r = norm(cross([0, 1, 0], f)), u = cross(f, r);
    for (const p of corners) {
      const z = dot(p, f);
      d = Math.max(d, z + Math.abs(dot(p, r)) / tx, z + Math.abs(dot(p, u)) / ty);
    }
  }
  v.fitKey = key; v.fitD = d;
  return d;
}

function drawView(v, dt) {
  const m = v.mesh; if (!m || !gl) return;
  if (!v.drag) { if (v.idle > 0) v.idle -= dt; else v.yaw += dt * v.spin; }
  const { w, h } = v, asp = w / h, fy = 0.52;
  const d = fitDist(v, m, fy, asp);
  const ce = Math.cos(v.el);
  const eye = [m.c[0] + Math.sin(v.yaw) * ce * d, m.c[1] + Math.sin(v.el) * d, m.c[2] + Math.cos(v.yaw) * ce * d];
  const V = lookAt(eye, m.c), P = persp(fy, asp, d * 0.05, d * 3);
  gl.viewport(0, 0, w, h); gl.scissor(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(U.mvp, false, mul(P, V)); gl.uniformMatrix4fv(U.v, false, V);
  gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, v.px);
  // flip rows and draw a 1px ink outline round the silhouette (the pixel-art read)
  const src = v.px, dst = v.img.data;
  for (let y = 0; y < h; y++) {
    const sy = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const si = (sy * w + x) * 4, di = (y * w + x) * 4;
      if (src[si + 3]) { dst[di] = src[si]; dst[di + 1] = src[si + 1]; dst[di + 2] = src[si + 2]; dst[di + 3] = 255; continue; }
      const on = (xx, yy) => xx >= 0 && yy >= 0 && xx < w && yy < h && src[(yy * w + xx) * 4 + 3];
      if (on(x - 1, sy) || on(x + 1, sy) || on(x, sy - 1) || on(x, sy + 1)) { dst[di] = 13; dst[di + 1] = 7; dst[di + 2] = 13; dst[di + 3] = 255; } else dst[di + 3] = 0;
    }
  }
  v.tctx.putImageData(v.img, 0, 0);
  if (v.bare) v.ctx.clearRect(0, 0, w, h); else v.ctx.drawImage(v.bg, 0, 0);
  v.ctx.drawImage(v.tmp, 0, 0);
}
let last = performance.now();
function loop(t) {
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  for (const v of views) if (v.vis) drawView(v, dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------------------------------------------------------------- masthead stats
const evos = CARDS.filter((c) => c.req);
const tris = Object.values(M.models).reduce((a, m) => a + m.tris, 0);
$('#stats').innerHTML = [[Object.keys(WEAPONS).length, 'WEAPONS'], [THROW.length, 'THROWABLES'], [CARDS.length - evos.length, 'PERK CARDS'], [evos.length, 'EVOLUTIONS'],
  [Object.keys(SPELLS).length, 'BLOOD SPELLS'], [MACHINES.length, 'PERK MACHINES'], [Object.keys(M.models).length, 'MODELS'], [tris.toLocaleString('en-US'), 'TRIANGLES, ALL OF THEM']]
  .map(([n, l]) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`).join('');

// ---------------------------------------------------------------- weapons
const W = Object.entries(WEAPONS);
const mx = (f) => Math.max(...W.map(([, w]) => f(w)));
const mn = (f) => Math.min(...W.map(([, w]) => f(w)));
const STATS = [
  ['DAMAGE', (w) => w.dmg * w.pellets, null, (w) => (w.pellets > 1 ? `${w.dmg}×${w.pellets}` : w.dmg)],
  ['FIRE RATE', (w) => w.rate, null, (w) => w.rate + '/s'],
  ['MAGAZINE', (w) => w.mag, null, (w) => w.mag],
  ['RELOAD', (w) => w.reload, 'inv', (w) => w.reload + 's'],
  ['ACCURACY', (w) => w.spread, 'inv', (w) => Math.round((1 - w.spread) * 100) + '%'],
  ['VELOCITY', (w) => w.speed, null, (w) => w.speed],
  ['PIERCE', (w) => w.pierce, null, (w) => w.pierce || '-'],
];
const boxN = (id) => BOX_POOL.filter((q) => q === id).length;
$('#wlist').innerHTML = W.map(([id, w]) => {
  const card = CARD['w_' + id];
  const n = boxN(id);
  const badges = [id === 'pistol' ? '<span class="badge">STARTER</span>' : '', w.wonder ? '<span class="badge red">WONDER WEAPON</span>' : '',
    n ? `<span class="badge dim">LOST &amp; FOUND ${n}/${BOX_POOL.length}</span>` : '', w.vamp ? `<span class="badge red">×${w.vamp} VS VAMPIRES</span>` : '',
    w.boom ? `<span class="badge">BLAST ${w.boom}m</span>` : '', w.knock ? '<span class="badge">KNOCKBACK</span>' : '',
    w.slow ? `<span class="badge dim">SLOWS YOU ${Math.round((1 - w.slow) * 100)}%</span>` : '', w.pellets > 1 ? `<span class="badge">${w.pellets} PELLETS</span>` : ''].join('');
  const rows = STATS.map(([lab, f, inv, show]) => {
    const val = f(w);
    const pct = inv === 'inv' ? mn(f) / Math.max(val, 1e-6) : val / Math.max(mx(f), 1e-6);
    return `<i>${lab}</i><div class="bar"><u style="width:${Math.max(3, Math.round(pct * 100))}%"></u></div><b>${show(w)}</b>`;
  }).join('');
  const dps = Math.round(w.dmg * w.pellets * w.rate);
  const grant = card ? `<a class="chip" href="#c-${card.id}"><img src="${G + M.cards[card.id].icon}" alt="">CARD: ${esc(card.name)}</a>` : '';
  return `<div class="locker ${w.wonder ? 'wonder' : ''}">
    <div class="view" data-w="${id}"><div class="vtag">PICKUP</div><div class="vtris"></div></div>
    <div class="winfo"><h3>${esc(w.name)}<small>${id}</small></h3>
      <div class="badges">${badges}</div><p class="flav">${esc(WFLAV[id] || '')}</p>
      <div class="dps"><b>${dps}</b>DAMAGE PER SECOND</div>
      <div class="st">${rows}</div>
      <div class="wfoot"><button class="btn sm" data-swap>IN HAND</button>${grant}</div>
    </div>
    <div class="wcard">${card ? perkCard(card, 0.8) : `<div class="cw" style="--s:.8"><div class="scl"><div class="card"><div class="face front"><img class="fr" src="${G + M.frames.back}" alt=""><div class="shine"></div></div></div></div></div><div class="req">NO CARD: EVERY RIDER<br>STARTS WITH ONE</div>`}</div></div>`;
}).join('');
document.querySelectorAll('#wlist .locker').forEach((lk) => {
  const el = lk.querySelector('.view'), id = el.dataset.w;
  const v = makeView(el, { ids: [id + '_display', id], labels: ['PICKUP', 'IN HAND · GRIP AT ORIGIN'], w: 168, h: 128, px: 2, el: 0.32, yaw: 0.45 });
  const b = lk.querySelector('[data-swap]');
  b.addEventListener('click', () => { v.swap(v.which ? 0 : 1); b.textContent = v.which ? 'PICKUP' : 'IN HAND'; });
  el.addEventListener('dblclick', () => { b.textContent = v.which ? 'PICKUP' : 'IN HAND'; });
});

// ---------------------------------------------------------------- throwables
$('#tlist').innerHTML = THROW.map((t) => {
  const c = CARD[t.card];
  return `<div class="tile"><div class="view" data-t="${t.m}"><div class="vtag">IN GAME</div><div class="vtris"></div></div>
    <div class="tinfo"><h3>${esc(c.name)}</h3><p>${esc(t.flav)}</p>${perkCard(c, 0.72)}</div></div>`;
}).join('');
document.querySelectorAll('#tlist .view').forEach((el) => {
  const id = el.dataset.t;
  makeView(el, { ids: [id + '_display', id], labels: ['PICKUP', 'IN GAME'], w: 132, h: 132, px: 2, el: 0.55, yaw: 0.6 });
});

// ---------------------------------------------------------------- perk cards, grouped by category, with filters
const fuses = {};
for (const e of evos) for (const pid of Object.keys(e.req)) (fuses[pid] = fuses[pid] || []).push(e);
const cats = Object.keys(CATS).filter((k) => k !== 'evo');
const groups = cats.map((cat) => {
  const list = CARDS.filter((c) => c.cat === cat);
  return `<div class="cgroup" data-cat="${cat}"><h3 class="cathead" style="--cat:${CATS[cat].col}">${CATS[cat].name}<small>${list.length} cards</small></h3>
    <div class="cardgrid">${list.map((c) => `<div class="cell" data-cat="${cat}" data-rar="${c.rar}" data-q="${esc((c.name + ' ' + c.desc + ' ' + c.id).toLowerCase())}">
      ${perkCard(c, 1, 'c-' + c.id)}
      ${(fuses[c.id] || []).map((e) => `<a class="fuse" href="#e-${e.id}">FUSES ▶ ${esc(e.name)}</a>`).join('')}
    </div>`).join('')}</div></div>`;
}).join('');
$('#clist').innerHTML = groups;
$('#ccount').textContent = `${CARDS.length - evos.length} cards in ${cats.length} categories · click a card to flip it`;
const F = { cat: 'all', rar: 'any', q: '' };
$('#filters').innerHTML = `<span class="lbl">CATEGORY</span>${['all', ...cats].map((c) => `<button class="btn sm ${c === 'all' ? 'gold' : ''}" data-fc="${c}">${c === 'all' ? 'ALL' : CATS[c].name}</button>`).join('')}
  <span class="lbl">RARITY</span>${['any', 0, 1, 2, 3].map((r) => `<button class="btn sm ${r === 'any' ? 'gold' : ''}" data-fr="${r}">${r === 'any' ? 'ANY' : RARITY[r]}</button>`).join('')}
  <input id="q" type="search" placeholder="search cards..." aria-label="Search cards">`;
function applyF() {
  document.querySelectorAll('#clist .cell').forEach((el) => {
    const ok = (F.cat === 'all' || el.dataset.cat === F.cat) && (F.rar === 'any' || el.dataset.rar === String(F.rar)) && (!F.q || el.dataset.q.includes(F.q));
    el.style.display = ok ? '' : 'none';
  });
  document.querySelectorAll('#clist .cgroup').forEach((g) => { g.style.display = [...g.querySelectorAll('.cell')].some((c) => c.style.display !== 'none') ? '' : 'none'; });
}
$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.fc) { F.cat = b.dataset.fc; document.querySelectorAll('[data-fc]').forEach((x) => x.classList.toggle('gold', x === b)); }
  if (b.dataset.fr !== undefined) { F.rar = b.dataset.fr; document.querySelectorAll('[data-fr]').forEach((x) => x.classList.toggle('gold', x === b)); }
  applyF();
});
$('#q').addEventListener('input', (e) => { F.q = e.target.value.trim().toLowerCase(); applyF(); });

// ---------------------------------------------------------------- evolutions: parent + parent = fusion
$('#elist').innerHTML = evos.map((e) => {
  const [[a, la], [b, lb]] = Object.entries(e.req);
  const lvl = (id, lv) => (CARD[id].max > 1 ? `LV ${lv} OF ${CARD[id].max}` : 'TAKEN');
  return `<div class="evorow">
    <div class="cell">${perkCard(CARD[a], 0.72)}<div class="req">${lvl(a, la)}</div></div><div class="op">+</div>
    <div class="cell">${perkCard(CARD[b], 0.72)}<div class="req">${lvl(b, lb)}</div></div><div class="op eq">=</div>
    <div class="cell">${perkCard(e, 1, 'e-' + e.id)}</div></div>`;
}).join('');

// ---------------------------------------------------------------- spells
$('#slist').innerHTML = Object.entries(SPELLS).map(([id, s]) => `<div class="cell">${cardHTML({
  frame: M.spells[id].frame, icon: M.spells[id].icon, band: 'SPELL · ' + s.key, bandLight: true, name: s.name,
  rar: `${s.cd} SEC${s.cost ? ' · ' + s.cost + ' BLOOD' : ' COOLDOWN'}`, rarCol: '#ff6a5a', desc: s.desc })}</div>`).join('');

// ---------------------------------------------------------------- machines: the model and its card
$('#mlist').innerHTML = MACHINES.map((m) => `<div class="tile"><div class="view" data-m="${m.id}"><div class="vtag">${esc(m.name)}</div><div class="vtris"></div></div>
  <div class="tinfo"><p>${esc(MFLAV[m.id] || '')}</p>${cardHTML({ frame: M.machines[m.id].frame, icon: M.machines[m.id].icon, band: 'PERK MACHINE',
    name: m.name, rar: `${m.cost.toLocaleString('en-US')} CASH${m.revive ? ' · STACKS TO 3' : ''}`, rarCol: hex(m.col), desc: m.desc, scale: 0.86 })}</div></div>`).join('');
document.querySelectorAll('#mlist .view').forEach((el) => makeView(el, { ids: ['mach_' + el.dataset.m], w: 120, h: 176, px: 2, el: 0.22, yaw: Math.PI / 2 - 0.55 }));

// ---------------------------------------------------------------- the world
const pool = [...new Set(BOX_POOL)];
const oddsHTML = `<div class="odds">${pool.map((id) => {
  const n = boxN(id);
  return `<span class="mini" data-mini="${id}"></span><span>${esc(WEAPONS[id].name)}</span>
    <div class="bar"><u style="width:${Math.round(n / BOX_POOL.length * 100 / (Math.max(...pool.map(boxN)) / BOX_POOL.length))}%"></u></div><span>${Math.round(n / BOX_POOL.length * 100)}%</span>`;
}).join('')}</div>`;
$('#olist').innerHTML = WORLD.map((o) => `<div class="tile ${o.odds ? 'wide' : ''}"><div class="view" data-o="${o.m}"><div class="vtag">${esc(o.name)}</div><div class="vtris"></div></div>
  <div class="tinfo"><h3>${esc(o.name)}</h3><p>${esc(o.text)}</p>${o.odds ? oddsHTML : ''}</div></div>`).join('');
document.querySelectorAll('#olist .mini').forEach((el) => makeView(el, { ids: [el.dataset.mini + '_display'], w: 40, h: 18, px: 2, el: 0.12, yaw: 0.22, spin: 0, bare: true }));
document.querySelectorAll('#olist .view').forEach((el) => {
  const o = WORLD.find((q) => q.m === el.dataset.o);
  makeView(el, { ids: [o.m], w: o.tall ? 120 : 160, h: o.tall ? 190 : 128, px: 2, el: o.el, yaw: o.yaw });
});

// ---------------------------------------------------------------- card back
$('#brow').innerHTML = `<div class="cw" style="--s:1.5"><div class="scl"><div class="card"><div class="face front"><img class="fr" src="${G + M.frames.back}" alt="Card back"><div class="foil myth"></div><div class="shine"></div></div></div></div></div>
  <div><h3 class="imp" style="font-size:30px;color:#fff">THE BACK OF EVERY CARD</h3>
  <p>A blood moon over Atlanta with one bat across it, DEADLINE in gold. The same back sits behind every perk, evolution, spell and machine card: click any card on this page to turn it over.</p>
  <p>Frames are 98 by 138 pixels shown at 2x, the size of the in-game card. Category is the band and the window tint; rarity is the metal: steel, chrome-blue, violet neon, gold, and blood-chrome for MYTHIC.</p></div>`;

// ---------------------------------------------------------------- card behaviour: tilt, shine, flip, fit names
document.addEventListener('pointermove', (e) => {
  const sc = e.target.closest && e.target.closest('.scl'); if (!sc) return;
  const card = sc.querySelector('.card'), r = sc.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  card.style.setProperty('--ry', ((x - 0.5) * 22).toFixed(1) + 'deg'); card.style.setProperty('--rx', ((0.5 - y) * 18).toFixed(1) + 'deg');
  card.style.setProperty('--sx', (x * 100).toFixed(0) + '%'); card.style.setProperty('--sy', (y * 100).toFixed(0) + '%');
});
document.addEventListener('pointerout', (e) => {
  const sc = e.target.closest && e.target.closest('.scl'); if (!sc || sc.contains(e.relatedTarget)) return;
  const card = sc.querySelector('.card'); card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg');
});
const flip = (card) => { card.classList.add('flipping'); card.classList.toggle('flip'); setTimeout(() => card.classList.remove('flipping'), 520); };
document.addEventListener('click', (e) => { const c = e.target.closest('.card'); if (c && c.querySelector('.backf')) flip(c); });
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('card')) { e.preventDefault(); flip(e.target); } });
document.querySelectorAll('.card').forEach((c, i) => { c.style.animationDelay = (-(i * 0.37) % 5).toFixed(2) + 's'; });
function fitNames() {
  document.querySelectorAll('.t.nm').forEach((el) => {
    const sp = el.firstElementChild; let f = 19;
    el.style.fontSize = f + 'px';
    while (sp.offsetWidth > el.clientWidth - 2 && f > 11) { f -= 1; el.style.fontSize = f + 'px'; }
  });
  document.querySelectorAll('.t.rar').forEach((el) => {
    let f = 10, ls = 0.14;
    while (el.firstElementChild.offsetWidth > el.clientWidth - 4 && f > 7) { ls = Math.max(0.02, ls - 0.04); if (ls <= 0.02) f -= 0.5; el.style.fontSize = f + 'px'; el.style.letterSpacing = ls + 'em'; }
  });
  document.querySelectorAll('.t.desc').forEach((el) => {
    let f = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollHeight > el.clientHeight + 1 && f > 9) { f -= 0.5; el.style.fontSize = f + 'px'; }
  });
}
(document.fonts ? document.fonts.ready : Promise.resolve()).then(fitNames);
// jump links flash their target
addEventListener('hashchange', () => { const t = document.getElementById(location.hash.slice(1)); if (t) { t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); } });

$('#foot').innerHTML = `Built ${esc(M.generated)} from <code>game/src/data.js</code> and <code>game/assets/icons/manifest.json</code>.
  Icons: hand-placed 48×48 pixel art on one 72-colour palette (<code>tools/arsenal/icons</code>). Models: low-poly, every corner placed by hand in Blender (<code>tools/arsenal/models</code>), the same .dzm files the game loads.
  Outerscope Records is fictional. Any resemblance to a record label run by vampires is a coincidence they would like you to believe.`;
