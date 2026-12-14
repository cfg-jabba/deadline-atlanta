// DEADLINE city kit: the procedural mesh library behind world.js. Every building style, interior piece, street prop and
// landmark the generator places is drawn here into one MeshBuilder (the merged static city: one draw call).
// Vertex alpha is the material: 255 plain, 200 facade (lit windows + cutaway), 150 emissive glow.
// deadline-worldkit's real models replace these piece by piece through the manifest; these are the fallbacks.

export const PLAIN = 255, FACADE = 200, GLOW = 150;
export const sh = (c, k, a) => [Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0, a ?? (c[3] ?? 255)];
const A = (c, a) => [c[0], c[1], c[2], a];

// ------------------------------------------------------------------------------------------------ primitives
// 8-corner solid: corners 0..3 bottom ring, 4..7 top ring (same order). Faces orient themselves outward, so any
// tilted, sheared or rotated block works (collapsed decks, beams, ramps). cols: {top, side, side2, bottom(false=skip)}.
const FACES = [[4, 7, 6, 5], [0, 1, 2, 3], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
export function hexa(mb, c, col, opt = {}) {
  let cx = 0, cy = 0, cz = 0; for (const p of c) { cx += p[0]; cy += p[1]; cz += p[2]; } cx /= 8; cy /= 8; cz /= 8;
  const top = opt.top || col, s1 = opt.side || sh(col, 0.9), s2 = opt.side2 || sh(col, 0.76), bot = opt.bottom === false ? null : (opt.bottomCol || sh(col, 0.5));
  for (let f = 0; f < 6; f++) {
    const q = FACES[f]; const cc = f === 0 ? top : f === 1 ? bot : (f % 2 ? s1 : s2); if (!cc) continue;
    let a = c[q[0]], b = c[q[1]], d = c[q[2]], e = c[q[3]];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const fx = (a[0] + d[0]) / 2 - cx, fy = (a[1] + d[1]) / 2 - cy, fz = (a[2] + d[2]) / 2 - cz;
    if (nx * fx + ny * fy + nz * fz < 0) { const t = b; b = e; e = t; }
    mb.quad(a, b, d, e, cc);
  }
}
// box rotated about y: centre (cx, cz), unit axis (ux, uz) along its length, half-length hl, half-width hw
export function obox(mb, cx, cz, ux, uz, hl, hw, y0, y1, col, opt) {
  const vx = -uz, vz = ux, P = (a, b, y) => [cx + ux * a + vx * b, y, cz + uz * a + vz * b];
  hexa(mb, [P(-hl, -hw, y0), P(hl, -hw, y0), P(hl, hw, y0), P(-hl, hw, y0), P(-hl, -hw, y1), P(hl, -hw, y1), P(hl, hw, y1), P(-hl, hw, y1)], col, opt);
}
// square beam between two 3D points
export function beam(mb, a, b, t, col, opt) {
  let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
  let ux = 0, uy = 1, uz = 0; if (Math.abs(dy) > 0.9) { ux = 1; uy = 0; }
  let px = uy * dz - uz * dy, py = uz * dx - ux * dz, pz = ux * dy - uy * dx; const pl = Math.hypot(px, py, pz) || 1; px *= t / pl; py *= t / pl; pz *= t / pl;
  const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
  const C = (o, s1, s2) => [o[0] + px * s1 + qx * s2, o[1] + py * s1 + qy * s2, o[2] + pz * s1 + qz * s2];
  hexa(mb, [C(a, -1, -1), C(a, 1, -1), C(a, 1, 1), C(a, -1, 1), C(b, -1, -1), C(b, 1, -1), C(b, 1, 1), C(b, -1, 1)], col, opt);
}
// gable roof over a rect; ridge runs along x when alongX
export function gable(mb, x0, z0, x1, z1, y0, rise, alongX, col, endCol) {
  const ov = 0.35; x0 -= ov; z0 -= ov; x1 += ov; z1 += ov; const e = endCol || sh(col, 1.15);
  if (alongX) {
    const zm = (z0 + z1) / 2, y1 = y0 + rise;
    mb.quad([x0, y0, z0], [x0, y1, zm], [x1, y1, zm], [x1, y0, z0], sh(col, 0.8));
    mb.quad([x1, y0, z1], [x1, y1, zm], [x0, y1, zm], [x0, y0, z1], col);
    mb.tri([x0 + ov, y0, z1 - ov], [x0 + ov, y1, zm], [x0 + ov, y0, z0 + ov], e); mb.tri([x1 - ov, y0, z0 + ov], [x1 - ov, y1, zm], [x1 - ov, y0, z1 - ov], e);
  } else {
    const xm = (x0 + x1) / 2, y1 = y0 + rise;
    mb.quad([x0, y0, z1], [xm, y1, z1], [xm, y1, z0], [x0, y0, z0], sh(col, 0.78));
    mb.quad([x1, y0, z0], [xm, y1, z0], [xm, y1, z1], [x1, y0, z1], col);
    mb.tri([x0 + ov, y0, z1 - ov], [xm, y1, z1 - ov], [x1 - ov, y0, z1 - ov], e); mb.tri([x1 - ov, y0, z0 + ov], [xm, y1, z0 + ov], [x0 + ov, y0, z0 + ov], e);
  }
}
export function hip(mb, x0, z0, x1, z1, y0, rise, col) {
  const ov = 0.4; x0 -= ov; z0 -= ov; x1 += ov; z1 += ov;
  const w = x1 - x0, d = z1 - z0, k = Math.min(w, d) / 2, xa = x0 + k, xb = x1 - k, za = z0 + k, zb = z1 - k, y1 = y0 + rise;
  const ra = w >= d ? [xa, y1, (z0 + z1) / 2] : [(x0 + x1) / 2, y1, za], rb = w >= d ? [xb, y1, (z0 + z1) / 2] : [(x0 + x1) / 2, y1, zb];
  if (w >= d) {
    mb.quad([x0, y0, z1], [x1, y0, z1], rb, ra, col); mb.quad([x1, y0, z0], [x0, y0, z0], ra, rb, sh(col, 0.75));
    mb.tri([x0, y0, z0], [x0, y0, z1], ra, sh(col, 0.88)); mb.tri([x1, y0, z1], [x1, y0, z0], rb, sh(col, 0.95));
  } else {
    mb.quad([x1, y0, z1], [x1, y0, z0], ra, rb, sh(col, 0.95)); mb.quad([x0, y0, z0], [x0, y0, z1], rb, ra, sh(col, 0.85));
    mb.tri([x0, y0, z1], [x1, y0, z1], rb, col); mb.tri([x1, y0, z0], [x0, y0, z0], ra, sh(col, 0.75));
  }
}
// horizontal cylinder from (x0,z0) to (x1,z1) at height yc
export function hcyl(mb, x0, z0, x1, z1, yc, rad, n, col, cap) {
  const l = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / l, uz = (z1 - z0) / l, vx = -uz, vz = ux;
  const ring = (x, z, i) => { const a = i / n * Math.PI * 2; return [x + vx * Math.cos(a) * rad, yc + Math.sin(a) * rad, z + vz * Math.cos(a) * rad]; };
  for (let i = 0; i < n; i++) {
    const k = 0.62 + 0.38 * Math.max(0, Math.sin((i + 0.5) / n * Math.PI * 2)), c = sh(col, k);
    const a0 = ring(x0, z0, i), a1 = ring(x0, z0, i + 1), b0 = ring(x1, z1, i), b1 = ring(x1, z1, i + 1);
    mb.quad(a0, b0, b1, a1, c);
    if (cap !== false) { mb.tri([x0, yc, z0], a0, a1, sh(col, 0.7)); mb.tri([x1, yc, z1], b1, b0, sh(col, 0.7)); }
  }
}
export function disc(mb, cx, y, cz, rad, n, col) { for (let i = 0; i < n; i++) { const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832; mb.tri([cx, y, cz], [cx + Math.cos(a1) * rad, y, cz + Math.sin(a1) * rad], [cx + Math.cos(a0) * rad, y, cz + Math.sin(a0) * rad], col); } }
// rotate local (lx, lz) by facing rot around (x, z): rot 0 = front faces +z
export function rp(x, z, rot, lx, lz) { const c = Math.cos(rot), s = Math.sin(rot); return [x + lx * c - lz * s, z + lx * s + lz * c]; }
// local box in a rotated frame (lx, lz = centre offsets, w along local x, d along local z)
export function lbox(mb, x, z, rot, lx, lz, w, d, y0, y1, col, opt) {
  const [cx, cz] = rp(x, z, rot, lx, lz), c = Math.cos(rot), s = Math.sin(rot);
  obox(mb, cx, cz, c, s, w / 2, d / 2, y0, y1, col, opt);
}

// ------------------------------------------------------------------------------------------------ palettes
export const PAL = {
  brick: [[124, 62, 46], [108, 54, 44], [138, 82, 60], [96, 70, 58], [150, 96, 70], [118, 46, 38], [86, 60, 52]],
  stone: [[146, 136, 120], [120, 116, 110], [162, 150, 128], [104, 102, 100], [132, 122, 104]],
  glass: [[58, 70, 86], [48, 58, 70], [70, 78, 92], [44, 52, 60], [78, 86, 98], [62, 66, 74]],
  paint: [[150, 168, 170], [176, 168, 120], [110, 138, 120], [168, 150, 140], [190, 186, 170], [122, 132, 160], [170, 120, 96], [96, 120, 112]],
  stucco: [[176, 164, 142], [160, 150, 132], [186, 176, 156], [150, 142, 128], [168, 154, 120]],
  metal: [[96, 102, 100], [110, 108, 96], [84, 90, 96], [120, 116, 104], [92, 84, 76]],
  roof: [[46, 44, 46], [58, 52, 48], [40, 42, 48], [64, 50, 44], [52, 56, 54]],
  neon: [[255, 40, 60], [40, 200, 255], [255, 170, 30], [80, 255, 120], [255, 60, 200], [255, 230, 90], [160, 80, 255]],
  awning: [[150, 36, 34], [34, 92, 64], [36, 54, 110], [170, 120, 30], [90, 30, 70], [40, 40, 44]],
  car: [[150, 32, 30], [34, 62, 118], [196, 166, 42], [38, 38, 42], [176, 176, 172], [62, 92, 64], [120, 120, 126], [92, 40, 40], [210, 206, 196]],
  kudzu: [[38, 74, 30], [46, 88, 34], [32, 64, 28], [54, 96, 40]],
};

// ------------------------------------------------------------------------------------------------ street props
export function streetlight(mb, x, z, ax, az, on) {
  const pole = [54, 58, 62, 255]; mb.box(x - 0.11, 0, z - 0.11, x + 0.11, 6.4, z + 0.11, pole);
  const hx = x + ax * 1.6, hz = z + az * 1.6; beam(mb, [x, 6.3, z], [hx, 6.5, hz], 0.07, pole);
  mb.box(hx - 0.34, 6.2, hz - 0.34, hx + 0.34, 6.5, hz + 0.34, [40, 40, 44, 255], { top: [40, 40, 44, 255] });
  mb.box(hx - 0.26, 6.12, hz - 0.26, hx + 0.26, 6.2, hz + 0.26, on ? [255, 214, 150, GLOW] : [60, 58, 52, 255]);
  mb.box(x - 0.18, 0, z - 0.18, x + 0.18, 0.5, z + 0.18, [70, 72, 74, 255]);
}
export function trafficlight(mb, x, z, ax, az, reach) {
  const pole = [44, 46, 50, 255]; mb.box(x - 0.13, 0, z - 0.13, x + 0.13, 5.6, z + 0.13, pole);
  const ex = x + ax * reach, ez = z + az * reach; beam(mb, [x, 5.4, z], [ex, 5.4, ez], 0.08, pole);
  const sx = x + ax * reach * 0.75, sz = z + az * reach * 0.75;
  mb.box(sx - 0.25, 4.3, sz - 0.25, sx + 0.25, 5.35, sz + 0.25, [24, 24, 22, 255]);
  mb.box(sx - 0.14, 5.0, sz - 0.27, sx + 0.14, 5.25, sz + 0.27, [255, 30, 20, GLOW]);
}
export function hydrant(mb, x, z) { mb.prism(x, z, 0.19, 0, 0.62, 6, [176, 40, 30, 255]); mb.prism(x, z, 0.12, 0.62, 0.76, 6, [150, 30, 24, 255]); mb.box(x - 0.28, 0.36, z - 0.07, x + 0.28, 0.48, z + 0.07, [150, 30, 24, 255]); }
export function trashcan(mb, x, z, tipped) {
  if (tipped) { hcyl(mb, x - 0.45, z, x + 0.45, z + 0.1, 0.3, 0.3, 6, [58, 66, 60, 255]); return; }
  mb.prism(x, z, 0.32, 0, 0.92, 7, [58, 66, 60, 255], [30, 30, 28, 255]);
}
export function dumpster(mb, x, z, rot, col) {
  lbox(mb, x, z, rot, 0, 0, 2.0, 1.25, 0.15, 1.35, col, { top: sh(col, 0.6) });
  lbox(mb, x, z, rot, 0, -0.1, 2.06, 1.0, 1.35, 1.48, sh(col, 0.7));
  for (const s of [-0.8, 0.8]) lbox(mb, x, z, rot, s, 0, 0.12, 1.3, 0, 0.16, [30, 30, 30, 255]);
}
export function busstop(mb, x, z, rot) {
  const fr = [60, 64, 68, 255];
  for (const [lx, lz] of [[-1.9, -0.6], [1.9, -0.6], [-1.9, 0.6], [1.9, 0.6]]) lbox(mb, x, z, rot, lx, lz, 0.1, 0.1, 0, 2.5, fr);
  lbox(mb, x, z, rot, 0, 0, 4.2, 1.5, 2.5, 2.62, [80, 84, 88, 255]);
  lbox(mb, x, z, rot, 0, -0.62, 3.7, 0.05, 0.3, 2.4, [70, 90, 100, 255]);
  lbox(mb, x, z, rot, 1.95, 0, 0.06, 1.1, 0.6, 2.3, [255, 60, 70, GLOW]);
  lbox(mb, x, z, rot, -0.4, -0.3, 2.4, 0.45, 0.42, 0.5, [90, 70, 50, 255]);
}
export function newsbox(mb, x, z, rot, col) { lbox(mb, x, z, rot, 0, 0, 0.5, 0.45, 0.25, 1.05, col); lbox(mb, x, z, rot, 0, 0, 0.08, 0.08, 0, 0.25, [40, 40, 40, 255]); }
export function bench(mb, x, z, rot) { const w = [96, 66, 44, 255], m = [50, 52, 54, 255]; lbox(mb, x, z, rot, 0, 0, 1.9, 0.5, 0.42, 0.5, w); lbox(mb, x, z, rot, 0, -0.22, 1.9, 0.08, 0.5, 0.95, w); for (const s of [-0.8, 0.8]) lbox(mb, x, z, rot, s, 0, 0.08, 0.5, 0, 0.42, m); }
export function planter(mb, x, z, s = 1) { mb.box(x - s, 0, z - s, x + s, 0.7, z + s, [116, 112, 106, 255], { top: [58, 48, 36, 255] }); mb.cone(x, z, s * 0.9, 0.7, 2.2, 6, [44, 78, 40, 255]); }
export function trashbags(mb, x, z, r) {
  for (let i = 0; i < 4; i++) { const a = r() * 6.28, d = r() * 0.6, s = 0.25 + r() * 0.22; mb.prism(x + Math.cos(a) * d, z + Math.sin(a) * d, s, 0, s * 1.3, 5, [22, 24, 26, 255], [36, 38, 40, 255]); }
}
export function tirepile(mb, x, z) { for (let i = 0; i < 3; i++) mb.prism(x + (i - 1) * 0.15, z + (i % 2) * 0.2, 0.42, i * 0.28, i * 0.28 + 0.26, 8, [24, 24, 24, 255], [12, 12, 12, 255]); }
export function cone(mb, x, z) { mb.box(x - 0.22, 0, z - 0.22, x + 0.22, 0.05, z + 0.22, [220, 90, 20, 255]); mb.cone(x, z, 0.16, 0.05, 0.7, 5, [236, 100, 24, 255]); }
export function barricade(mb, x, z, rot) {
  const w = [200, 196, 186, 255], s = [210, 60, 30, 255];
  for (const lx of [-0.9, 0.9]) { lbox(mb, x, z, rot, lx, -0.2, 0.08, 0.08, 0, 1.0, w); lbox(mb, x, z, rot, lx, 0.2, 0.08, 0.08, 0, 1.0, w); }
  lbox(mb, x, z, rot, 0, 0, 2.2, 0.06, 0.72, 0.98, s); lbox(mb, x, z, rot, 0, 0, 2.2, 0.06, 0.4, 0.55, w);
}
export function jersey(mb, x, z, ux, uz, len = 2.2, col = [176, 172, 164, 255], stripe = true) {
  obox(mb, x, z, ux, uz, len / 2, 0.36, 0, 0.42, col); obox(mb, x, z, ux, uz, len / 2, 0.2, 0.42, 0.88, sh(col, 0.96));
  if (stripe) obox(mb, x, z, ux, uz, len / 2 - 0.2, 0.21, 0.6, 0.72, [196, 58, 36, 255], { bottom: false });
}
export function sandbags(mb, x, z, ux, uz, len, h = 2) {
  const c = [[150, 132, 96, 255], [136, 120, 88, 255], [160, 142, 104, 255]];
  for (let k = 0; k < h; k++) { const n = Math.max(1, Math.round(len / 0.7)); for (let i = 0; i < n; i++) { const t = (i + 0.5 + (k % 2) * 0.5) / n - 0.5; if (t > 0.5) continue; obox(mb, x + ux * t * len, z + uz * t * len, ux, uz, 0.33, 0.28, k * 0.3, k * 0.3 + 0.3, c[(i + k) % 3]); } }
}
export function tent(mb, x, z, rot, col) {
  const [a0, a1] = rp(x, z, rot, -1.1, -1.0), [b0, b1] = rp(x, z, rot, 1.1, -1.0), [c0, c1] = rp(x, z, rot, 1.1, 1.0), [d0, d1] = rp(x, z, rot, -1.1, 1.0);
  const [t0, t1] = rp(x, z, rot, -1.1, 0), [u0, u1] = rp(x, z, rot, 1.1, 0);
  mb.quad([a0, 0, a1], [t0, 1.3, t1], [u0, 1.3, u1], [b0, 0, b1], sh(col, 0.85)); mb.quad([c0, 0, c1], [u0, 1.3, u1], [t0, 1.3, t1], [d0, 0, d1], col);
  mb.tri([d0, 0, d1], [t0, 1.3, t1], [a0, 0, a1], sh(col, 0.6)); mb.tri([b0, 0, b1], [u0, 1.3, u1], [c0, 0, c1], sh(col, 0.7));
}
export function cart(mb, x, z, rot) { const m = [150, 150, 156, 255]; lbox(mb, x, z, rot, 0, 0, 0.9, 0.55, 0.35, 0.95, m, { top: [60, 60, 64, 255] }); lbox(mb, x, z, rot, -0.5, 0, 0.06, 0.5, 0.9, 1.0, m); for (const [a, b] of [[-0.35, -0.22], [0.35, -0.22], [-0.35, 0.22], [0.35, 0.22]]) lbox(mb, x, z, rot, a, b, 0.06, 0.06, 0, 0.35, [30, 30, 30, 255]); }
export function mattress(mb, x, z, rot) { lbox(mb, x, z, rot, 0, 0, 1.9, 1.3, 0, 0.22, [170, 150, 120, 255]); }
export function powerpole(mb, x, z, ux, uz, transformer) {
  const w = [70, 56, 44, 255]; mb.box(x - 0.14, 0, z - 0.14, x + 0.14, 9, z + 0.14, w);
  obox(mb, x, z, -uz, ux, 1.2, 0.08, 8.3, 8.48, w);
  for (const s of [-1.05, 0, 1.05]) mb.box(x - uz * s - 0.05, 8.48, z + ux * s - 0.05, x - uz * s + 0.05, 8.68, z + ux * s + 0.05, [190, 190, 180, 255]);
  if (transformer) { const tx = x - uz * 0.4, tz = z + ux * 0.4; mb.prism(tx, tz, 0.3, 6.6, 7.6, 6, [90, 94, 96, 255]); }
}
export function wire(mb, a, b, sag = 0.5) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag, (a[2] + b[2]) / 2], c = [22, 20, 20, 255];
  beam(mb, a, m, 0.025, c, { bottom: false }); beam(mb, m, b, 0.025, c, { bottom: false });
}
export function fenceRun(mb, x0, z0, x1, z1, h = 2.2, col = [84, 88, 90, 255]) {
  const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.3) return; const ux = (x1 - x0) / l, uz = (z1 - z0) / l;
  const n = Math.max(1, Math.round(l / 3));
  for (let i = 0; i <= n; i++) { const t = i / n; mb.box(x0 + ux * l * t - 0.05, 0, z0 + uz * l * t - 0.05, x0 + ux * l * t + 0.05, h, z0 + uz * l * t + 0.05, col); }
  obox(mb, (x0 + x1) / 2, (z0 + z1) / 2, ux, uz, l / 2, 0.02, 0.05, h - 0.05, [52, 56, 58, 255], { top: col });
  obox(mb, (x0 + x1) / 2, (z0 + z1) / 2, ux, uz, l / 2, 0.04, h - 0.08, h, col);
}
export function ironfence(mb, x0, z0, x1, z1) {
  const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.3) return; const ux = (x1 - x0) / l, uz = (z1 - z0) / l, n = Math.max(1, Math.round(l / 0.5)), c = [26, 24, 26, 255];
  for (let i = 0; i <= n; i++) { const t = i / n; mb.box(x0 + ux * l * t - 0.03, 0, z0 + uz * l * t - 0.03, x0 + ux * l * t + 0.03, 1.7, z0 + uz * l * t + 0.03, c, { bottom: false }); }
  obox(mb, (x0 + x1) / 2, (z0 + z1) / 2, ux, uz, l / 2, 0.035, 1.45, 1.55, c); obox(mb, (x0 + x1) / 2, (z0 + z1) / 2, ux, uz, l / 2, 0.035, 0.25, 0.33, c);
}
export function hedge(mb, x0, z0, x1, z1, h = 1.2) { mb.box(x0, 0, z0, x1, h, z1, [40, 66, 36, 255], { top: [52, 80, 42, 255] }); }
export function billboard(mb, x, z, rot, h, col, glow) {
  const m = [60, 56, 52, 255]; for (const lx of [-2.2, 2.2]) lbox(mb, x, z, rot, lx, 0, 0.25, 0.25, 0, h, m);
  lbox(mb, x, z, rot, 0, 0, 6.4, 0.3, h - 0.4, h + 3.0, [40, 38, 36, 255]);
  lbox(mb, x, z, rot, 0, 0.18, 6.0, 0.06, h - 0.2, h + 2.8, glow ? A(col, GLOW) : A(col, 255));
  lbox(mb, x, z, rot, 0, 0.6, 6.4, 0.8, h - 0.55, h - 0.4, m);
}
export function polesign(mb, x, z, rot, h, col) {
  mb.box(x - 0.2, 0, z - 0.2, x + 0.2, h, z + 0.2, [70, 72, 76, 255]);
  lbox(mb, x, z, rot, 0, 0, 3.4, 0.6, h, h + 2.0, [36, 36, 38, 255]); lbox(mb, x, z, rot, 0, 0, 3.1, 0.66, h + 0.15, h + 1.85, A(col, GLOW));
}
export function floodlight(mb, x, z, rot, h = 5) {
  mb.box(x - 0.08, 0, z - 0.08, x + 0.08, h, z + 0.08, [60, 64, 60, 255]);
  lbox(mb, x, z, rot, 0, 0.2, 1.4, 0.3, h - 0.2, h + 0.5, [40, 42, 40, 255]); lbox(mb, x, z, rot, 0, 0.37, 1.2, 0.06, h - 0.1, h + 0.4, [255, 246, 220, GLOW]);
}

// ------------------------------------------------------------------------------------------------ vegetation
export function tree(mb, x, z, h, kind, r) {
  if (kind === 'pine') {
    mb.prism(x, z, 0.2, 0, h * 0.6, 5, [86, 60, 42, 255]);
    mb.cone(x, z, 1.7, h * 0.35, h * 0.75, 6, [34, 56, 34, 255]); mb.cone(x, z, 1.3, h * 0.6, h, 6, [40, 66, 38, 255]);
  } else if (kind === 'dead') {
    mb.prism(x, z, 0.2, 0, h * 0.7, 5, [64, 52, 44, 255]);
    for (let i = 0; i < 4; i++) { const a = r() * 6.28, y = h * (0.35 + r() * 0.3); beam(mb, [x, y, z], [x + Math.cos(a) * 1.6, y + 1.2, z + Math.sin(a) * 1.6], 0.07, [64, 52, 44, 255]); }
  } else if (kind === 'kudzu') {
    mb.prism(x, z, 0.2, 0, h * 0.5, 5, [70, 52, 40, 255]);
    mb.cone(x, z, 2.3, 0, h * 0.95, 7, PAL.kudzu[(r() * 4) | 0].concat(255)); mb.cone(x + 0.4, z - 0.3, 1.5, h * 0.5, h * 1.15, 6, [50, 92, 38, 255]);
  } else {
    mb.prism(x, z, 0.24, 0, h * 0.55, 5, [80, 58, 40, 255]);
    const g = r() < 0.5 ? [44, 64, 36, 255] : [52, 70, 38, 255];
    mb.prism(x, z, 2.0, h * 0.45, h * 0.85, 6, sh(g, 0.86), g); mb.cone(x + 0.3, z + 0.2, 1.6, h * 0.82, h * 1.1, 6, sh(g, 1.1));
  }
}
export function kudzuMound(mb, x, z, s, r) {
  const c = PAL.kudzu[(r() * 4) | 0].concat(255);
  mb.prism(x, z, s, 0, s * 0.55, 7, sh(c, 0.85), c); mb.cone(x + s * 0.2, z - s * 0.15, s * 0.8, s * 0.5, s * 1.05, 6, sh(c, 1.12));
}
export function rubble(mb, x, z, s, r, flat, cols) {
  const k = flat ? 2 : 4;
  for (let i = 0; i < k; i++) {
    const c = cols[(r() * cols.length) | 0], px = x + (r() - 0.5) * s * 1.6, pz = z + (r() - 0.5) * s * 1.6, w = (0.25 + r() * 0.4) * s, hh = (0.12 + r() * (flat ? 0.15 : 0.55)) * s, a = r() * 3.14;
    obox(mb, px, pz, Math.cos(a), Math.sin(a), w, w * 0.7, 0, hh, c, { bottom: false });
  }
  if (!flat && r() < 0.35) { const a = r() * 3.14; beam(mb, [x - Math.cos(a) * s, 0.08, z - Math.sin(a) * s], [x + Math.cos(a) * s, 0.4 + r() * 0.6, z + Math.sin(a) * s], 0.06, [110, 74, 50, 255]); }
}

// ------------------------------------------------------------------------------------------------ vehicles
export function car(mb, p) {
  const c = Math.cos(p.rot), s = Math.sin(p.rot), y = p.y || 0, sc = p.len || 1;
  const R = (lx, lz) => [p.x + lx * c - lz * s, p.z + lx * s + lz * c];
  const box = (x0, y0, z0, x1, y1, z1, col, opt) => obox(mb, ...R((x0 + x1) / 2, (z0 + z1) / 2), c, s, (x1 - x0) / 2, (z1 - z0) / 2, y + y0, y + y1, col.length === 4 ? col : [...col, 255], opt);
  const k = p.kind || 'sedan', col = p.burnt ? [44, 38, 34] : p.col, body = [...col, 255];
  const glass = p.burnt ? [18, 16, 16, 255] : [40, 50, 62, 255];
  if (k === 'bus' || k === 'truck' || k === 'army' || k === 'ambulance' || k === 'van') {
    const L = k === 'bus' ? 5.6 : k === 'van' ? 2.5 : 3.6, H = k === 'bus' ? 3.0 : k === 'van' ? 2.0 : 2.9, Wd = k === 'van' ? 1.0 : 1.25;
    if (k === 'bus') { box(-L, 0.4, -Wd, L, H, Wd, body, { top: sh(body, 0.8) }); box(-L + 0.6, 1.5, -Wd - 0.03, L - 0.6, 2.4, Wd + 0.03, p.burnt ? glass : [40, 48, 56, 200]); }
    else {
      box(L - 1.8, 0.4, -Wd, L, H * 0.72, Wd, k === 'army' ? [70, 78, 54, 255] : body); box(L - 0.25, 1.2, -Wd + 0.1, L + 0.03, H * 0.68, Wd - 0.1, glass);
      box(-L, 0.5, -Wd, L - 1.9, H, Wd, k === 'army' ? [84, 92, 62, 255] : k === 'ambulance' ? [214, 210, 200, 255] : sh(body, 1.05), { top: sh(body, 0.7) });
      if (k === 'ambulance' && !p.burnt) { box(-L + 0.5, H * 0.55, -Wd - 0.03, L - 2.3, H * 0.68, Wd + 0.03, [190, 30, 30, 255]); box(L - 1.6, H * 0.72, -0.5, L - 1.2, H * 0.72 + 0.2, 0.5, [255, 40, 40, GLOW]); }
    }
    for (const wx of [-L + 0.9, L - 1.0]) for (const wz of [-Wd, Wd]) box(wx - 0.45, 0, wz - 0.16, wx + 0.45, 0.85, wz + 0.16, [20, 20, 20]);
    return;
  }
  const L = (k === 'pickup' ? 2.4 : 2.15) * sc;
  box(-L, 0.28, -0.96, L, 0.98, 0.96, body, { top: sh(body, 0.92) });
  if (k === 'pickup') { box(-0.3, 0.98, -0.86, 1.2, 1.7, 0.86, sh(body, 0.85)); box(-L, 0.98, -0.95, -0.4, 1.2, -0.85, body); box(-L, 0.98, 0.85, -0.4, 1.2, 0.95, body); }
  else {
    box(-1.05, 0.98, -0.86, 1.05, 1.56, 0.86, p.burnt ? [30, 26, 24] : sh(body, 0.82));
    if (!p.burnt) { box(1.0, 1.0, -0.8, 1.12, 1.5, 0.8, glass); box(-1.12, 1.0, -0.8, -1.0, 1.5, 0.8, glass); box(-0.9, 1.08, -0.88, 0.9, 1.46, 0.88, glass, { top: sh(body, 0.82) }); }
  }
  if (k === 'taxi' && !p.burnt) box(-0.3, 1.56, -0.3, 0.3, 1.76, 0.3, [255, 236, 170, GLOW]);
  if (k === 'police' && !p.burnt) { box(-0.15, 1.56, -0.7, 0.15, 1.72, -0.05, [255, 30, 40, GLOW]); box(-0.15, 1.56, 0.05, 0.15, 1.72, 0.7, [40, 90, 255, GLOW]); box(-L * 0.5, 0.3, -0.97, L * 0.5, 0.95, 0.97, [220, 220, 220], { top: body }); }
  for (const [wx, wz] of [[-L + 0.7, -0.96], [L - 0.7, -0.96], [-L + 0.7, 0.96], [L - 0.7, 0.96]]) box(wx - 0.36, 0, wz - 0.13, wx + 0.36, 0.62, wz + 0.13, [18, 18, 18]);
  if (!p.burnt && !p.dead) { box(L - 0.02, 0.55, -0.82, L + 0.04, 0.75, -0.46, [255, 246, 214, GLOW]); box(L - 0.02, 0.55, 0.46, L + 0.04, 0.75, 0.82, [255, 246, 214, GLOW]); }
  if (!p.burnt) { box(-L - 0.04, 0.6, -0.82, -L + 0.02, 0.76, -0.5, [200, 24, 24, p.dead ? 255 : GLOW]); box(-L - 0.04, 0.6, 0.5, -L + 0.02, 0.76, 0.82, [200, 24, 24, p.dead ? 255 : GLOW]); }
  if (p.door) { const [dx, dz] = R(0.3, 1.0 + 0.55); obox(mb, dx, dz, Math.cos(p.rot + 0.9), Math.sin(p.rot + 0.9), 0.55, 0.05, y + 0.3, y + 1.1, body); }
}
export function heli(mb, p) {
  const c = Math.cos(p.rot), s = Math.sin(p.rot), y = p.y || 0;
  const R = (lx, lz) => [p.x + lx * c - lz * s, p.z + lx * s + lz * c];
  const seg = (x0, x1, w, y0, y1, col) => obox(mb, ...R((x0 + x1) / 2, 0), c, s, (x1 - x0) / 2, w, y + y0, y + y1, col);
  const body = p.col || [52, 60, 48, 255];
  seg(-2.5, 2.5, 1.3, 0, 2.4, body); seg(2.5, 3.6, 0.9, 0.3, 2.0, [60, 80, 90, 255]);
  seg(-7.5, -2.5, 0.35, 1.2, 1.9, sh(body, 0.9)); seg(-7.8, -7.2, 0.1, 1.2, 3.0, sh(body, 0.9));
  for (const [a, len] of [[0.4, 6], [2.1, 4.5], [3.9, 6.5]]) { const q0 = R(Math.cos(a) * 0.3, Math.sin(a) * 0.3), q1 = R(Math.cos(a) * len, Math.sin(a) * len); beam(mb, [q0[0], y + 2.6, q0[1]], [q1[0], y + 2.5 - len * 0.08, q1[1]], 0.08, [30, 30, 30, 255]); }
  if (p.skids !== false) for (const lz of [-1.2, 1.2]) seg(-2.2, 2.4, 0.06, 0, 0.12, [40, 40, 40, 255]) && 0;
}

// ------------------------------------------------------------------------------------------------ industrial + rail
export function container(mb, x, z, rot, col, h = 2.6) { lbox(mb, x, z, rot, 0, 0, 6, 2.4, 0, h, [...col, 255], { top: sh(col, 0.8) }); for (const lx of [-2.6, -1.3, 0, 1.3, 2.6]) lbox(mb, x, z, rot, lx, 0, 0.08, 2.46, 0.1, h - 0.1, sh(col, 0.75)); }
export function boxcar(mb, x, z, ux, uz, col, len = 14) { obox(mb, x, z, ux, uz, len / 2, 1.45, 1.0, 4.3, [...col, 255], { top: sh(col, 0.75) }); obox(mb, x, z, ux, uz, len / 2 - 0.4, 1.2, 0.3, 1.0, [30, 30, 30, 255]); obox(mb, x, z, -uz, ux, 1.2, 1.5, 1.2, 3.8, sh(col, 0.65)); }
export function tanker(mb, x, z, ux, uz, col, len = 12) { obox(mb, x, z, ux, uz, len / 2, 1.2, 0.3, 1.1, [34, 34, 34, 255]); hcyl(mb, x - ux * len / 2, z - uz * len / 2, x + ux * len / 2, z + uz * len / 2, 2.4, 1.45, 8, [...col, 255]); mb.prism(x, z, 0.5, 3.6, 4.1, 6, sh(col, 0.8)); }
export function flatcar(mb, x, z, ux, uz, len = 14) { obox(mb, x, z, ux, uz, len / 2, 1.4, 0.8, 1.2, [70, 52, 40, 255]); obox(mb, x, z, ux, uz, len / 2 - 0.4, 1.1, 0.3, 0.8, [30, 30, 30, 255]); }
export function tank(mb, x, z, rad, h, col, blown) {
  const n = 14; mb.prism(x, z, rad, 0, blown ? h * 0.6 : h, n, [...col, 255], blown ? [16, 12, 10, 255] : sh(col, 0.85));
  if (!blown) { mb.cone(x, z, rad, h, h + rad * 0.18, n, sh(col, 0.9)); mb.box(x - 0.1, 0, z + rad - 0.1, x + 0.1, h, z + rad + 0.5, [70, 70, 70, 255]); }
  else for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + 0.3, l = h * (0.6 + ((i * 7) % 5) * 0.08); beam(mb, [x + Math.cos(a) * rad, h * 0.55, z + Math.sin(a) * rad], [x + Math.cos(a) * rad * 0.94, l, z + Math.sin(a) * rad * 0.94], 0.3, [40, 34, 30, 255]); }
  disc(mb, x, 0.02, z, rad + 0.6, n, [56, 54, 52, 255]);
}

// ------------------------------------------------------------------------------------------------ interiors
// Each piece sits at (x, z) facing rot (0 = its front looks +z). Footprints are reported by world.js in FURN.
export const FURN = {
  counter: [3, 1], shelf: [3, 0.8], cooler: [2.2, 0.9], table: [1.2, 1.2], booth: [2, 1.8], couch: [2.2, 0.9], tv: [1.2, 0.4], bed: [2, 1.6],
  fridge: [0.9, 0.8], stove: [0.9, 0.8], pew: [3.6, 0.7], altar: [2.2, 1.0], rack: [4, 1.1], crates: [1.3, 1.3], washer: [0.8, 0.8], barber: [0.9, 0.9],
  desk: [1.6, 0.8], server: [0.8, 1.0], safe: [1.8, 1.3], pool: [2.4, 1.3], bar: [4, 0.8], seats: [4, 0.8], turnstile: [0.4, 1.2], kiosk: [1, 1], records: [2, 0.2],
};
export function furniture(mb, kind, x, z, rot, r) {
  const L = (lx, lz, w, d, y0, y1, col, opt) => lbox(mb, x, z, rot, lx, lz, w, d, y0, y1, col.length === 4 ? col : [...col, 255], opt);
  const wood = [104, 72, 46], dark = [44, 40, 38], steel = [120, 124, 128];
  switch (kind) {
    case 'counter': L(0, 0, 3, 1, 0, 1.0, wood, { top: [150, 140, 120, 255] }); L(0.8, 0.1, 0.5, 0.4, 1.0, 1.3, [40, 42, 44]); L(-0.6, 0.2, 0.3, 0.3, 1.0, 1.25, [190, 40, 30]); break;
    case 'shelf': { L(0, 0, 3, 0.8, 0, 1.8, [70, 74, 78], { top: [90, 94, 98, 255] }); const gc = [[200, 60, 40], [230, 180, 40], [60, 120, 190], [70, 150, 70], [210, 210, 200]];
      for (let k = 0; k < 3; k++) for (const sd of [-0.41, 0.41]) L(0, sd, 2.8, 0.03, 0.25 + k * 0.55, 0.6 + k * 0.55, gc[(r() * gc.length) | 0]); break; }
    case 'cooler': L(0, 0, 2.2, 0.9, 0, 2.0, [60, 64, 70]); L(0, 0.46, 2.0, 0.04, 0.2, 1.85, [120, 200, 255, GLOW]); break;
    case 'table': L(0, 0, 1.2, 1.2, 0.7, 0.78, wood); L(0, 0, 0.12, 0.12, 0, 0.7, dark); for (const [a, b] of [[0, 0.85], [0, -0.85], [0.85, 0], [-0.85, 0]]) { L(a, b, 0.45, 0.45, 0.42, 0.48, [140, 40, 36]); L(a, b, 0.08, 0.08, 0, 0.42, dark); } break;
    case 'booth': L(0, 0, 1.2, 0.8, 0.7, 0.78, [180, 176, 168]); for (const sd of [-0.65, 0.65]) { L(0, sd, 1.9, 0.45, 0, 0.5, [150, 30, 34]); L(0, sd * 1.25, 1.9, 0.15, 0.5, 1.15, [130, 26, 30]); } break;
    case 'couch': L(0, 0, 2.2, 0.9, 0, 0.45, [86, 74, 92]); L(0, -0.35, 2.2, 0.2, 0.45, 0.9, [76, 66, 82]); L(-1.0, 0, 0.2, 0.9, 0.45, 0.7, [76, 66, 82]); L(1.0, 0, 0.2, 0.9, 0.45, 0.7, [76, 66, 82]); break;
    case 'tv': L(0, 0, 1.0, 0.4, 0, 0.5, dark); L(0, 0, 1.1, 0.08, 0.5, 1.15, [16, 16, 18], { side: [40, 60, 90, GLOW] }); break;
    case 'bed': L(0, 0, 2, 1.6, 0, 0.5, [70, 52, 40]); L(0, 0.05, 1.9, 1.5, 0.5, 0.62, [170, 160, 150]); L(0, -0.65, 1.6, 0.3, 0.62, 0.75, [210, 206, 198]); L(0, 0.35, 1.9, 0.8, 0.62, 0.66, [96, 40, 46]); break;
    case 'fridge': L(0, 0, 0.9, 0.8, 0, 1.85, [200, 198, 190]); break;
    case 'stove': L(0, 0, 0.9, 0.8, 0, 0.92, [180, 176, 170], { top: [30, 30, 30, 255] }); break;
    case 'pew': L(0, 0, 3.6, 0.45, 0.42, 0.5, wood); L(0, -0.25, 3.6, 0.1, 0.5, 1.0, wood); for (const s of [-1.7, 1.7]) L(s, 0, 0.1, 0.6, 0, 0.95, sh(wood, 0.8)); break;
    case 'altar': L(0, 0, 2.2, 1.0, 0, 1.1, [210, 200, 180]); L(0, -0.3, 0.12, 0.12, 1.1, 2.6, [210, 170, 60, GLOW]); L(0, -0.3, 0.8, 0.12, 2.0, 2.12, [210, 170, 60, GLOW]); break;
    case 'rack': L(0, 0, 4, 1.1, 0, 2.6, [40, 70, 130], { top: [60, 60, 60, 255] }); for (const lx of [-1.3, 0, 1.3]) L(lx, 0, 1.1, 1.0, 1.4, 2.3, [140, 110, 70]); L(0.6, 0, 1.1, 1.0, 0.1, 1.0, [150, 118, 76]); break;
    case 'crates': L(0, 0, 1.25, 1.25, 0, 1.2, [140, 108, 66], { top: [160, 126, 80, 255] }); if (r() < 0.6) L(0.1, 0.05, 1.0, 1.0, 1.2, 2.1, [126, 98, 60]); break;
    case 'washer': L(0, 0, 0.8, 0.8, 0, 0.9, [214, 214, 208], { top: [190, 190, 186, 255] }); L(0, 0.41, 0.5, 0.04, 0.3, 0.75, [40, 50, 60]); break;
    case 'barber': L(0, 0, 0.7, 0.7, 0.3, 0.75, [150, 30, 36]); L(0, -0.3, 0.7, 0.15, 0.75, 1.3, [150, 30, 36]); L(0, 0, 0.12, 0.12, 0, 0.3, steel); L(0, -0.75, 1.0, 0.05, 1.0, 2.0, [150, 190, 210, GLOW]); break;
    case 'desk': L(0, 0, 1.6, 0.8, 0.72, 0.78, [56, 52, 50]); for (const s of [-0.7, 0.7]) L(s, 0, 0.08, 0.7, 0, 0.72, dark); L(0, -0.15, 0.6, 0.06, 0.8, 1.2, [20, 20, 24], { side: [80, 200, 255, GLOW] }); break;
    case 'server': L(0, 0, 0.8, 1.0, 0, 2.0, [20, 20, 22]); for (let k = 0; k < 6; k++) L(0, 0.51, 0.6, 0.02, 0.2 + k * 0.3, 0.26 + k * 0.3, k % 2 ? [255, 30, 40, GLOW] : [40, 255, 120, GLOW]); break;
    case 'safe': L(0, 0, 1.8, 1.3, 0, 1.9, [74, 78, 84], { top: [60, 62, 66, 255] }); L(0, 0.66, 1.5, 0.04, 0.15, 1.75, [96, 100, 106]); mb.prism(...rp(x, z, rot, 0, 0.72), 0.32, 0.9, 1.05, 8, [220, 170, 50, GLOW]); break;
    case 'pool': L(0, 0, 2.4, 1.3, 0.62, 0.82, [30, 96, 52], { side: sh(wood, 0.8) }); for (const [a, b] of [[-1, -0.5], [1, -0.5], [-1, 0.5], [1, 0.5]]) L(a, b, 0.14, 0.14, 0, 0.62, dark); break;
    case 'bar': L(0, 0, 4, 0.8, 0, 1.1, [70, 40, 30], { top: [40, 26, 20, 255] }); L(0, -1.2, 4, 0.35, 1.0, 2.2, [40, 30, 26]); for (let k = 0; k < 7; k++) L(-1.7 + k * 0.56, -1.2, 0.12, 0.12, 2.2, 2.45, [[200, 120, 40], [60, 160, 80], [200, 200, 220]][k % 3].concat(GLOW)); break;
    case 'seats': for (let k = 0; k < 5; k++) { L(-1.6 + k * 0.8, 0, 0.6, 0.55, 0.4, 0.5, [140, 24, 30]); L(-1.6 + k * 0.8, -0.25, 0.6, 0.1, 0.5, 1.0, [130, 20, 26]); } break;
    case 'turnstile': L(0, 0, 0.3, 1.1, 0, 1.0, steel, { top: [40, 220, 120, GLOW] }); break;
    case 'kiosk': L(0, 0, 1, 1, 0, 1.6, [60, 64, 70]); L(0, 0.51, 0.7, 0.02, 0.8, 1.4, [255, 140, 40, GLOW]); break;
    case 'records': for (let k = 0; k < 3; k++) L(-0.7 + k * 0.7, 0, 0.5, 0.06, 1.4, 1.9, [255, 200, 60, GLOW]); break;
  }
}
