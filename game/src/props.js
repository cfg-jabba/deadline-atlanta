// DEADLINE gameplay props, modelled in code: oil drums, burn barrels, the Extraction Gear, the perk machines, the Lost & Found
// trunk, the signal relay, mines, grenades, the drone and the bats. Real silhouettes: lathed drums with chimes and ribs,
// bevelled cabinets with glass, trim, trays and feet, a toothed gear with spokes and a bored hub. Round parts are marked smooth
// so the renderer gives them crease-angle normals (crisp rims, soft curves). Material alpha: 255 plain, 150 emissive.
import { MeshBuilder } from './engine.js';

const TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const EM = (c) => [c[0], c[1], c[2], 150];
const shade = (c, k) => [Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0, c[3] ?? 255];

// a convex polygon, fan-triangulated and wound so its face points along `out`
function poly(m, pts, col, out) {
  let nx = 0, ny = 0, nz = 0;   // Newell normal: robust even when two points coincide
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
  const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0;
  for (let i = 1; i < pts.length - 1; i++) flip ? m.tri(pts[0], pts[i + 1], pts[i], col) : m.tri(pts[0], pts[i], pts[i + 1], col);
}
// sort coplanar points into a loop around their centroid, then poly
function hull(m, pts, col, out) {
  const c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);
  const o = norm(out), u = norm(Math.abs(o[1]) < 0.9 ? cross(o, [0, 1, 0]) : cross(o, [1, 0, 0])), v = cross(o, u);
  const s = [...pts].sort((a, b) => Math.atan2(dot(sub(a, c), v), dot(sub(a, c), u)) - Math.atan2(dot(sub(b, c), v), dot(sub(b, c), u)));
  poly(m, s, col, out);
}
// lathe a profile [[r, y], ...] traced from the axis at the bottom, out, up and back in (outward = (dy, -dr) in the profile plane)
export function lathe(m, cx, cy, cz, prof, n, col, rot = 0) {
  for (let s = 0; s < prof.length - 1; s++) {
    const [ra, ya] = prof[s], [rb, yb] = prof[s + 1], c = typeof col === 'function' ? col(s) : col, dr = rb - ra, dy = yb - ya;
    for (let i = 0; i < n; i++) {
      const a0 = rot + i / n * TAU, a1 = rot + (i + 1) / n * TAU, am = (a0 + a1) / 2;
      const P = (r, y, a) => [cx + Math.cos(a) * r, cy + y, cz + Math.sin(a) * r];
      const out = [Math.cos(am) * dy, -dr, Math.sin(am) * dy];
      if (ra < 1e-6) poly(m, [P(0, ya, a0), P(rb, yb, a1), P(rb, yb, a0)], c, out);
      else if (rb < 1e-6) poly(m, [P(ra, ya, a0), P(ra, ya, a1), P(0, yb, a0)], c, out);
      else poly(m, [P(ra, ya, a0), P(ra, ya, a1), P(rb, yb, a1), P(rb, yb, a0)], c, out);
    }
  }
}
// a cylinder between two points
export function tube(m, a, b, r, n, col, caps = true) {
  const d = norm(sub(b, a)), u = norm(Math.abs(d[1]) < 0.9 ? cross(d, [0, 1, 0]) : cross(d, [1, 0, 0])), v = cross(d, u);
  const ring = (p, ang) => [p[0] + (u[0] * Math.cos(ang) + v[0] * Math.sin(ang)) * r, p[1] + (u[1] * Math.cos(ang) + v[1] * Math.sin(ang)) * r, p[2] + (u[2] * Math.cos(ang) + v[2] * Math.sin(ang)) * r];
  for (let i = 0; i < n; i++) {
    const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, am = (a0 + a1) / 2;
    poly(m, [ring(a, a0), ring(a, a1), ring(b, a1), ring(b, a0)], col, [u[0] * Math.cos(am) + v[0] * Math.sin(am), u[1] * Math.cos(am) + v[1] * Math.sin(am), u[2] * Math.cos(am) + v[2] * Math.sin(am)]);
  }
  if (caps) { const ca = [], cb = []; for (let i = 0; i < n; i++) { ca.push(ring(a, i / n * TAU)); cb.push(ring(b, i / n * TAU)); } poly(m, ca, col, [-d[0], -d[1], -d[2]]); poly(m, cb, col, d); }
}
// a box with chamfered edges (b = chamfer size): 6 faces, 12 edge strips, 8 corner facets
export function bbox(m, x0, y0, z0, x1, y1, z1, b, col, top) {
  b = Math.min(b, (x1 - x0) / 2.2, (y1 - y0) / 2.2, (z1 - z0) / 2.2);
  const C = {}; const key = (i, j, k) => i * 4 + j * 2 + k;
  for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) {
    const cx = i ? x1 : x0, cy = j ? y1 : y0, cz = k ? z1 : z0, ix = i ? -1 : 1, iy = j ? -1 : 1, iz = k ? -1 : 1;
    C[key(i, j, k)] = { X: [cx, cy + iy * b, cz + iz * b], Y: [cx + ix * b, cy, cz + iz * b], Z: [cx + ix * b, cy + iy * b, cz], o: [-ix, -iy, -iz] };
  }
  const all = Object.values(C);
  for (const [ax, val, o] of [['X', x1, [1, 0, 0]], ['X', x0, [-1, 0, 0]], ['Y', y1, [0, 1, 0]], ['Y', y0, [0, -1, 0]], ['Z', z1, [0, 0, 1]], ['Z', z0, [0, 0, -1]]]) {
    const idx = ax === 'X' ? 0 : ax === 'Y' ? 1 : 2;
    hull(m, all.filter((c) => c[ax][idx] === val).map((c) => c[ax]), o[1] > 0 && top ? top : col, o);
  }
  // edges: for each pair of axes, the two corners that share the other two coordinates
  for (const [A, B, fixedAxes] of [['X', 'Y', [0, 1]], ['X', 'Z', [0, 2]], ['Y', 'Z', [1, 2]]]) {
    for (const p of [0, 1]) for (const q of [0, 1]) {
      const pair = [0, 1].map((r) => { const ijk = [0, 0, 0]; ijk[fixedAxes[0]] = p; ijk[fixedAxes[1]] = q; ijk[3 - fixedAxes[0] - fixedAxes[1]] = r; return C[key(...ijk)]; });
      const o = [0, 0, 0]; o[fixedAxes[0]] = p ? 1 : -1; o[fixedAxes[1]] = q ? 1 : -1;
      hull(m, [pair[0][A], pair[0][B], pair[1][A], pair[1][B]], col, o);
    }
  }
  for (const c of all) poly(m, [c.X, c.Y, c.Z], col, c.o);
}
// extrude a convex outline in the (z, y) plane along x (for arches and marquees), caps coloured separately
function extrudeZY(m, pts, x0, x1, side, capFront, capBack) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], mz = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const cz = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    poly(m, [[x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]]], side, [0, my - cy, mz - cz]);
  }
  poly(m, pts.map(([z, y]) => [x1, y, z]), capFront, [1, 0, 0]); poly(m, pts.map(([z, y]) => [x0, y, z]), capBack || side, [-1, 0, 0]);
}
// extrude a convex outline in the (x, z) plane upward
function extrudeXZ(m, pts, y0, y1, side, cap) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; poly(m, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], side, [(a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz]); }
  poly(m, pts.map(([x, z]) => [x, y1, z]), cap || side, [0, 1, 0]); poly(m, pts.map(([x, z]) => [x, y0, z]), side, [0, -1, 0]);
}

// ---------------------------------------------------------------- the props
const DRUM = (top) => [[0, 0], [0.276, 0], [0.29, 0.014], [0.29, 0.27], [0.302, 0.285], [0.302, 0.305], [0.29, 0.32], [0.29, 0.56], [0.302, 0.575], [0.302, 0.595], [0.29, 0.61], [0.29, 0.86], [0.304, 0.872], [0.3, 0.884], ...top];
function drum(m) {   // a red 55-gallon drum with a hazard band, rolling-hoop ribs, a chime rim and a bung cap
  const red = [150, 34, 26], rib = [118, 26, 20], band = [214, 168, 40], lid = [96, 22, 18];
  const prof = DRUM([[0.278, 0.884], [0.27, 0.872], [0, 0.872]]);
  lathe(m, 0, 0, 0, prof, 18, (s) => (s >= 4 && s <= 6) || (s >= 8 && s <= 10) ? rib : s === 7 ? band : s >= 12 ? lid : red);
  // the hazard band, a little proud of the shell between the ribs
  lathe(m, 0, 0, 0, [[0.291, 0.4], [0.293, 0.405], [0.293, 0.475], [0.291, 0.48]], 18, band);
  lathe(m, 0.14, 0.872, 0.05, [[0, 0], [0.04, 0], [0.04, 0.025], [0, 0.025]], 8, [70, 70, 72]);
  lathe(m, -0.12, 0.872, -0.1, [[0, 0], [0.022, 0], [0.022, 0.018], [0, 0.018]], 8, [70, 70, 72]);
}
function burnBarrel(m) {   // a rusted, open-top burn barrel: punched vent holes glowing, coals and split wood inside
  const rust = [86, 48, 30], dark = [40, 24, 16], coal = EM([255, 110, 28]), ember = EM([255, 170, 60]);
  lathe(m, 0, 0, 0, DRUM([[0.27, 0.884], [0.265, 0.62], [0, 0.62]]), 18, (s) => s >= 12 ? dark : (s % 4 === 0 ? shade(rust, 0.8) : rust));
  lathe(m, 0, 0.62, 0, [[0, 0], [0.25, 0], [0.22, 0.05], [0, 0.07]], 12, coal);
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + 0.3; bbox(m, Math.cos(a) * 0.297 - 0.035, 0.1, Math.sin(a) * 0.297 - 0.035, Math.cos(a) * 0.297 + 0.035, 0.18, Math.sin(a) * 0.297 + 0.035, 0.01, ember); }
  tube(m, [-0.18, 0.66, -0.05], [0.2, 0.98, 0.08], 0.045, 6, [74, 52, 36]); tube(m, [0.15, 0.66, -0.16], [-0.12, 0.95, 0.14], 0.04, 6, [62, 44, 30]);
}
function gear(m) {   // the Extraction Gear: a heavy elevator sprocket, glowing teeth, five spokes, a bored hub
  const brass = [196, 148, 58], glow = EM([255, 204, 92]), dark = [70, 52, 22];
  lathe(m, 0, 0, 0, [[0.4, 0.03], [0.5, 0.03], [0.5, 0.19], [0.4, 0.19], [0.4, 0.03]], 28, brass);
  const N = 14;
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU, w0 = 0.075, w1 = 0.045, r0 = 0.49, r1 = 0.62, c = Math.cos(a), s = Math.sin(a), px = -s, pz = c;
    extrudeXZ(m, [[c * r0 + px * w0, s * r0 + pz * w0], [c * r1 + px * w1, s * r1 + pz * w1], [c * r1 - px * w1, s * r1 - pz * w1], [c * r0 - px * w0, s * r0 - pz * w0]], 0.045, 0.175, glow);
  }
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU + 0.31, c = Math.cos(a), s = Math.sin(a), px = -s * 0.045, pz = c * 0.045;
    extrudeXZ(m, [[c * 0.12 + px, s * 0.12 + pz], [c * 0.42 + px, s * 0.42 + pz], [c * 0.42 - px, s * 0.42 - pz], [c * 0.12 - px, s * 0.12 - pz]], 0.06, 0.16, shade(brass, 0.85));
  }
  lathe(m, 0, 0, 0, [[0, 0.02], [0.15, 0.02], [0.155, 0.03], [0.155, 0.22], [0.145, 0.23], [0.065, 0.23], [0.065, 0.2], [0, 0.2]], 16, (s) => s >= 5 ? dark : brass);
}
function machine(m, col) {   // a perk machine: bevelled cabinet, lit marquee arch, glass with bottles, controls, tray, chrome trim, feet
  const c = col.map((v) => v * 255 | 0), body = shade(c, 0.32), trim = [168, 170, 176], dark = [22, 22, 26];
  bbox(m, -0.47, 0.06, -0.57, 0.47, 0.16, 0.57, 0.02, [30, 30, 34]);
  bbox(m, -0.45, 0.16, -0.55, 0.45, 1.96, 0.55, 0.045, body);
  const arch = []; for (let i = 0; i <= 12; i++) { const z = -0.55 + i / 12 * 1.1; arch.push([z, 1.96 + 0.26 * Math.sqrt(Math.max(0, 1 - (z / 0.55) ** 2))]); }
  extrudeZY(m, arch, -0.42, 0.46, body, EM(c), body);                                              // the lit marquee
  bbox(m, 0.44, 0.92, -0.46, 0.475, 1.86, 0.2, 0.01, EM(shade(c, 1.05)));                       // the glass
  for (const y of [1.15, 1.42, 1.68]) bbox(m, 0.475, y - 0.015, -0.45, 0.49, y + 0.015, 0.19, 0.005, dark);   // shelves
  for (const y of [0.95, 1.18, 1.45]) for (let k = 0; k < 4; k++) { const z = -0.38 + k * 0.17; tube(m, [0.48, y, z], [0.48, y + 0.2, z], 0.035, 6, dark, true); }   // bottles in silhouette
  bbox(m, 0.44, 0.92, 0.25, 0.5, 1.86, 0.5, 0.015, [44, 44, 50]);                                 // control panel
  for (let k = 0; k < 4; k++) bbox(m, 0.5, 1.6 - k * 0.12, 0.31, 0.52, 1.68 - k * 0.12, 0.44, 0.008, k === 0 ? EM([255, 60, 50]) : EM([255, 236, 180]));
  bbox(m, 0.5, 1.12, 0.35, 0.515, 1.2, 0.4, 0.004, [8, 8, 8]);                                    // coin slot
  bbox(m, 0.43, 0.3, -0.36, 0.5, 0.62, 0.36, 0.02, [12, 12, 14]); bbox(m, 0.46, 0.3, -0.36, 0.52, 0.36, 0.36, 0.01, trim);   // tray + lip
  for (const z of [-0.55, 0.51]) bbox(m, 0.42, 0.16, z, 0.48, 1.96, z + 0.04, 0.01, trim);       // chrome edge trim
  bbox(m, 0.44, 1.88, -0.48, 0.47, 1.93, 0.48, 0.01, EM(shade(c, 1.2)));                          // light bar
  for (const [x, z] of [[-0.38, -0.48], [0.38, -0.48], [-0.38, 0.48], [0.38, 0.48]]) lathe(m, x, 0, z, [[0, 0], [0.05, 0], [0.05, 0.06], [0, 0.06]], 8, dark);
}
function trunk(m) {   // the Lost & Found: a battered steamer trunk on casters, brass corners, leather straps, a glowing lock
  const wood = [104, 70, 42], lid = [92, 60, 36], brass = [206, 164, 72], leather = [52, 32, 20];
  bbox(m, -0.85, 0.16, -0.5, 0.85, 0.95, 0.5, 0.04, wood);
  const arc = (r, h) => { const a = []; for (let i = 0; i <= 12; i++) { const z = -r + i / 12 * 2 * r; a.push([z, 0.95 + h * Math.sqrt(Math.max(0, 1 - (z / r) ** 2))]); } return a; };
  extrudeZY(m, arc(0.5, 0.2), -0.85, 0.85, lid, lid, lid);                                          // the domed lid
  for (const [x0, x1] of [[-0.865, -0.74], [0.74, 0.865]]) for (const [y0, y1] of [[0.15, 0.28], [0.82, 0.955]]) for (const [z0, z1] of [[-0.515, -0.4], [0.4, 0.515]]) bbox(m, x0, y0, z0, x1, y1, z1, 0.012, brass);   // brass corners
  for (const x of [-0.45, 0.45]) {                                                                  // two leather straps, over the dome and down both faces
    bbox(m, x - 0.06, 0.16, 0.495, x + 0.06, 0.96, 0.515, 0.005, leather); bbox(m, x - 0.06, 0.16, -0.515, x + 0.06, 0.96, -0.495, 0.005, leather);
    extrudeZY(m, arc(0.515, 0.215), x - 0.06, x + 0.06, leather, leather, leather); bbox(m, x - 0.04, 0.6, 0.512, x + 0.04, 0.68, 0.532, 0.004, brass);
  }
  bbox(m, 0.855, 0.7, -0.09, 0.885, 0.9, 0.09, 0.01, EM([255, 200, 80]));                          // the lock
  bbox(m, -0.84, 0.945, -0.505, 0.84, 0.965, 0.505, 0.004, EM([255, 186, 60]));                    // lid seam
  for (const [x, z] of [[-0.7, -0.38], [0.7, -0.38], [-0.7, 0.38], [0.7, 0.38]]) tube(m, [x, 0.08, z - 0.03], [x, 0.08, z + 0.03], 0.08, 10, [26, 26, 28]);
  bbox(m, -0.62, 0.55, 0.5, -0.5, 0.7, 0.53, 0.004, [226, 214, 180]);                               // a luggage tag
}
function relay(m) {   // a signal relay: equipment cabinet, tripod legs, a mast, three panel antennas, a dish, a red beacon
  const steel = [124, 128, 130], cab = [70, 80, 74], white = [210, 212, 208];
  bbox(m, -0.5, 0, -0.5, 0.5, 1.0, 0.5, 0.04, cab, shade(cab, 1.1));
  bbox(m, 0.5, 0.45, -0.18, 0.53, 0.75, 0.18, 0.01, [40, 44, 42]); bbox(m, 0.53, 0.66, -0.12, 0.545, 0.72, -0.04, 0.004, EM([80, 255, 210]));
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; tube(m, [Math.cos(a) * 0.48, 1.0, Math.sin(a) * 0.48], [Math.cos(a) * 0.08, 2.4, Math.sin(a) * 0.08], 0.035, 6, steel); }
  tube(m, [0, 1.0, 0], [0, 4.25, 0], 0.075, 10, steel);
  tube(m, [-0.45, 3.5, 0], [0.45, 3.5, 0], 0.035, 6, steel); tube(m, [0, 3.5, -0.45], [0, 3.5, 0.45], 0.035, 6, steel);
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU, c = Math.cos(a), s = Math.sin(a); bbox(m, c * 0.42 - 0.08, 3.2, s * 0.42 - 0.08, c * 0.42 + 0.08, 3.95, s * 0.42 + 0.08, 0.02, white); }
  lathe(m, 0.28, 2.75, 0, [[0, 0.22], [0.08, 0.2], [0.22, 0.12], [0.32, 0], [0.3, -0.01], [0, 0.18]], 14, white);
  lathe(m, 0, 4.25, 0, [[0, 0], [0.09, 0], [0.1, 0.06], [0.08, 0.16], [0, 0.2]], 10, EM([255, 40, 40]));
  tube(m, [0.3, 1.0, 0.3], [0.06, 2.0, 0.06], 0.015, 4, [20, 20, 20], false);
}
function mine(m) {   // a pressure mine: olive disc, ribbed skirt, pressure plate, red arming light
  lathe(m, 0, 0, 0, [[0, 0], [0.22, 0], [0.24, 0.03], [0.22, 0.07], [0.12, 0.09], [0.11, 0.11], [0, 0.11]], 14, (s) => s >= 4 ? [44, 50, 36] : [70, 80, 54]);
  bbox(m, 0.12, 0.08, -0.02, 0.17, 0.12, 0.02, 0.005, EM([255, 30, 30]));
}
function grenade(m) {   // a frag grenade: pineapple body, fuse, spoon, ring
  lathe(m, 0, -0.08, 0, [[0, 0], [0.04, 0.005], [0.065, 0.04], [0.07, 0.08], [0.06, 0.12], [0.035, 0.145], [0.02, 0.15], [0, 0.15]], 10, [62, 74, 50]);
  tube(m, [0, 0.07, 0], [0, 0.1, 0], 0.022, 8, [120, 120, 110]); bbox(m, 0.0, 0.07, -0.015, 0.09, 0.09, 0.015, 0.005, [140, 140, 130]);
  tube(m, [-0.035, 0.09, -0.03], [-0.035, 0.09, 0.03], 0.02, 8, [170, 170, 160], false);
}
function drone(m) {   // a quadcopter: shell, four arms, motor pods, rotor discs, nav lights, a camera ball
  bbox(m, -0.18, 0.0, -0.11, 0.2, 0.12, 0.11, 0.03, [118, 120, 126], [140, 142, 150]);
  for (const [x, z] of [[0.32, 0.32], [0.32, -0.32], [-0.32, 0.32], [-0.32, -0.32]]) {
    tube(m, [x * 0.3, 0.07, z * 0.3], [x, 0.08, z], 0.022, 6, [50, 50, 54]);
    lathe(m, x, 0.04, z, [[0, 0], [0.045, 0], [0.045, 0.08], [0, 0.08]], 8, [40, 40, 44]);
    lathe(m, x, 0.125, z, [[0, 0], [0.16, 0], [0.16, 0.008], [0, 0.008]], 14, [30, 30, 30]);
    bbox(m, x * 1.02 - 0.015, 0.0, z * 1.02 - 0.015, x * 1.02 + 0.015, 0.03, z * 1.02 + 0.015, 0.004, EM(x > 0 ? [80, 255, 120] : [255, 50, 50]));
  }
  lathe(m, 0.16, -0.08, 0, [[0, 0], [0.05, 0.01], [0.065, 0.06], [0.05, 0.1], [0, 0.11]], 10, [24, 24, 28]);
}
function bat(m) {   // a vampire bat: body, ears, two fingered membrane wings
  const fur = [30, 12, 20], wing = [44, 14, 26];
  lathe(m, 0, -0.04, 0, [[0, 0], [0.05, 0.02], [0.06, 0.06], [0.04, 0.1], [0, 0.11]], 8, fur);
  for (const sz of [1, -1]) {
    const pts = [[0, 0.02, 0], [-0.04, 0.05, 0.2 * sz], [0.06, 0.03, 0.42 * sz], [-0.08, 0.01, 0.48 * sz], [-0.12, 0.0, 0.3 * sz], [-0.1, 0.01, 0.12 * sz]];
    for (let i = 1; i < pts.length - 1; i++) { m.tri(pts[0], pts[i], pts[i + 1], wing); m.tri(pts[0], pts[i + 1], pts[i], wing); }
    m.tri([0.03, 0.06, 0.02 * sz], [0.02, 0.13, 0.04 * sz], [0.0, 0.07, 0.035 * sz], fur); m.tri([0.03, 0.06, 0.02 * sz], [0.0, 0.07, 0.035 * sz], [0.02, 0.13, 0.04 * sz], fur);
  }
}

function safe(m) {   // an Outerscope Records floor safe: armoured body, recessed door, dial, spoked handle, hinges, a gold label plate
  const steel = [46, 48, 54], door = [38, 40, 46], gold = EM([230, 178, 70]), chrome = [176, 178, 184];
  bbox(m, -0.55, 0, -0.55, 0.55, 1.15, 0.55, 0.06, steel, shade(steel, 1.15));
  bbox(m, 0.55, 0.1, -0.45, 0.6, 1.05, 0.45, 0.03, door);
  for (const y of [0.25, 0.9]) tube(m, [0.6, y, -0.48], [0.6, y + 0.14, -0.48], 0.035, 8, chrome);
  tube(m, [0.6, 0.72, 0.05], [0.68, 0.72, 0.05], 0.11, 18, chrome); tube(m, [0.68, 0.72, 0.05], [0.7, 0.72, 0.05], 0.06, 12, [30, 30, 34]);
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; tube(m, [0.62, 0.45, 0.1], [0.66, 0.45 + Math.cos(a) * 0.16, 0.1 + Math.sin(a) * 0.16], 0.02, 6, chrome); }
  tube(m, [0.6, 0.45, 0.1], [0.67, 0.45, 0.1], 0.04, 10, chrome);
  bbox(m, 0.6, 0.93, -0.25, 0.62, 1.0, 0.25, 0.006, gold);
  for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) bbox(m, x - 0.06, -0.0, z - 0.06, x + 0.06, 0.05, z + 0.06, 0.01, [20, 20, 22]);
}

// build every prop into the renderer; M receives the meshes by name
export function buildProps(R, M, MACHINES) {
  const add = (name, fn, smooth) => { const mb = new MeshBuilder(); fn(mb); const d = mb.data(); d.smooth = smooth; M[name] = R.addMesh(d); };
  add('barrel', drum, true);
  add('firebarrel', burnBarrel, true);
  add('gear', gear, true);
  for (const mc of MACHINES) add('mach_' + mc.id, (m) => machine(m, mc.col), true);
  add('box', trunk, true);
  add('safe', safe, true);
  add('relay', relay, true);
  add('mine', mine, true);
  add('grenade', grenade, true);
  add('drone', drone, true);
  add('bat', bat, false);
}
