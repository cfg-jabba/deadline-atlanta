/* DEADLINE: ATLANTA · THE FASHION MUSEUM — fit plate renderer.
   fitSVG(fit, {flat}) -> a standalone SVG string: a faceless dress form wearing the fit's layers,
   standing on a plinth. Pure functions, no DOM, no dependencies. 200 x 420 user units, front view.
   Layer order: back (cape lining, hoods, collars) -> mannequin -> shoes -> pants -> tucked boots -> top ->
   waist kit -> outer -> body kit -> neck kit -> hands -> head/face kit.
   `flat` drops texture/shading overlays (used for the pixel "in-game read"). */
(function (root) {
  'use strict';
  const W = 200;
  const n1 = (v) => Math.round(v * 10) / 10;
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const hex = (c) => '#' + c.map((v) => Math.round(cl(v) * 255).toString(16).padStart(2, '0')).join('');
  const mul = (c, k) => c.map((v) => cl(v * k));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const lift = (c, t) => mix(c, [1, 1, 1], t);
  const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------------------------------------------------------------- path helpers
  // points: [x, y, smooth?]. Smooth points get Catmull-Rom tangents, others are corners.
  function sp(pts, closed = true) {
    const n = pts.length; let d = 'M' + n1(pts[0][0]) + ',' + n1(pts[0][1]);
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const p1 = pts[i], p2 = pts[(i + 1) % n];
      const p0 = closed ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)];
      const p3 = closed ? pts[(i + 2) % n] : pts[Math.min(n - 1, i + 2)];
      if (!p1[2] && !p2[2]) { d += 'L' + n1(p2[0]) + ',' + n1(p2[1]); continue; }
      const k = 1 / 6;
      const c1 = p1[2] ? [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k] : p1;
      const c2 = p2[2] ? [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k] : p2;
      d += 'C' + n1(c1[0]) + ',' + n1(c1[1]) + ' ' + n1(c2[0]) + ',' + n1(c2[1]) + ' ' + n1(p2[0]) + ',' + n1(p2[1]);
    }
    return d + (closed ? 'Z' : '');
  }
  const mir = (p) => [W - p[0], p[1], p[2]];
  const mirAll = (pts) => pts.map(mir);
  // left half from a centre-line point, down the left side, to a centre-line point -> closed symmetric shape
  const symm = (left) => sp(left.concat(left.slice(1, -1).reverse().map(mir)));
  function limbEdges(pts, ws) {
    const L = [], R = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      L.push([pts[i][0] - dy * ws[i], pts[i][1] + dx * ws[i], 1]);
      R.push([pts[i][0] + dy * ws[i], pts[i][1] - dx * ws[i], 1]);
    }
    L[0][2] = R[0][2] = L[L.length - 1][2] = R[R.length - 1][2] = 0;
    return [L, R];
  }
  function limb(pts, ws) { const [L, R] = limbEdges(pts, ws); return sp(L.concat(R.reverse())); }
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  function along(pts, t) { // point at fraction t of a polyline's length
    let tot = 0; const seg = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); tot += l; }
    let want = t * tot;
    for (let i = 0; i < seg.length; i++) { if (want <= seg[i] || i === seg.length - 1) return lerp(pts[i], pts[i + 1], Math.min(1, want / seg[i])); want -= seg[i]; }
    return pts[pts.length - 1];
  }
  function cutLine(pts, t) { // polyline from start to fraction t
    const out = [pts[0]]; let tot = 0; const seg = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); tot += l; }
    let want = t * tot;
    for (let i = 0; i < seg.length; i++) { if (want <= seg[i]) { out.push(lerp(pts[i], pts[i + 1], want / seg[i])); return out; } want -= seg[i]; out.push(pts[i + 1]); }
    return out;
  }
  function quadPt(p0, c, p2, t) { const u = 1 - t; return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p2[1]]; }

  // ---------------------------------------------------------------- shared defs (each SVG is standalone)
  const DEFS = `
<linearGradient id="shL" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".15"/><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".66" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".48"/></linearGradient>
<linearGradient id="shV" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
<linearGradient id="gloss" x1="0" x2="1"><stop offset=".18" stop-color="#fff" stop-opacity="0"/><stop offset=".26" stop-color="#fff" stop-opacity=".26"/><stop offset=".33" stop-color="#fff" stop-opacity="0"/><stop offset=".74" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#fff" stop-opacity=".12"/><stop offset=".86" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="gloss2" x1="0" x2="1"><stop offset=".16" stop-color="#fff" stop-opacity="0"/><stop offset=".23" stop-color="#fff" stop-opacity=".55"/><stop offset=".27" stop-color="#fff" stop-opacity=".1"/><stop offset=".33" stop-color="#fff" stop-opacity="0"/><stop offset=".72" stop-color="#fff" stop-opacity="0"/><stop offset=".78" stop-color="#fff" stop-opacity=".3"/><stop offset=".83" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="satin" x1="0" x2="1" y1="0" y2="1"><stop offset=".1" stop-color="#fff" stop-opacity="0"/><stop offset=".35" stop-color="#fff" stop-opacity=".22"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="velvet" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".14" stop-color="#000" stop-opacity=".12"/><stop offset=".5" stop-color="#000" stop-opacity=".28"/><stop offset=".86" stop-color="#000" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity=".16"/></linearGradient>
<linearGradient id="nylonG" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="22" spreadMethod="repeat"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".13"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<pattern id="twill" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0,4L4,0M-1,1L1,-1M3,5L5,3" stroke="#fff" stroke-opacity=".14" stroke-width=".8"/></pattern>
<pattern id="rib" width="3" height="6" patternUnits="userSpaceOnUse"><path d="M1.5,0V6" stroke="#000" stroke-opacity=".24" stroke-width=".9"/></pattern>
<pattern id="meshP" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0,0H4M0,0V4" stroke="#000" stroke-opacity=".6" stroke-width=".8"/></pattern>
<pattern id="waffle" width="5" height="5" patternUnits="userSpaceOnUse"><rect x=".8" y=".8" width="3.4" height="3.4" fill="#000" fill-opacity=".14"/></pattern>
<pattern id="furP" width="7" height="11" patternUnits="userSpaceOnUse"><path d="M1.4,11q.3-4.8 1.1-10.2M5.2,6q.3-2.6.8-5.4" stroke="#fff" stroke-opacity=".24" fill="none" stroke-width=".75"/><path d="M3.6,11q.4-4.4 1.2-9.6M.2,5.4q.2-2.4.6-4.8" stroke="#000" stroke-opacity=".34" fill="none" stroke-width=".75"/></pattern>
<pattern id="furD" width="11" height="26" patternUnits="userSpaceOnUse"><rect width="5.5" height="26" fill="#fff" fill-opacity=".08"/><path d="M5.5,0q-1.3,6.5 0,13q1.3,6.5 0,13" stroke="#000" stroke-opacity=".3" stroke-width="1.7" fill="none"/><path d="M0,0q1,6.5 0,13q-1,6.5 0,13" stroke="#fff" stroke-opacity=".1" stroke-width="1" fill="none"/></pattern>
<pattern id="canvasP" width="2" height="2" patternUnits="userSpaceOnUse"><path d="M0,0H2M0,0V2" stroke="#000" stroke-opacity=".13" stroke-width=".5"/></pattern>
<pattern id="woolP" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0,3.5l2.5-2.5l2.5,2.5" stroke="#000" stroke-opacity=".16" fill="none" stroke-width=".7"/></pattern>
<pattern id="suedeP" width="3" height="3" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".55" fill="#fff" fill-opacity=".08"/><circle cx="2.4" cy="2.2" r=".55" fill="#000" fill-opacity=".12"/></pattern>
<pattern id="laceM" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.7" fill="none" stroke="#000" stroke-opacity=".45" stroke-width=".6"/></pattern>
<radialGradient id="plas" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#f1eadf"/><stop offset=".6" stop-color="#d6cbb9"/><stop offset="1" stop-color="#a99d8a"/></radialGradient>
<linearGradient id="plasL" x1="0" x2="1"><stop offset="0" stop-color="#efe7da"/><stop offset=".55" stop-color="#d4c9b6"/><stop offset="1" stop-color="#9f9380"/></linearGradient>
<radialGradient id="bleachG"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".6" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="lensG" cx=".3" cy=".25" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="stone" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2b2628"/><stop offset="1" stop-color="#0d0b0c"/></linearGradient>
<linearGradient id="stoneTop" x1="0" x2="1"><stop offset="0" stop-color="#3a3335"/><stop offset=".5" stop-color="#4a4244"/><stop offset="1" stop-color="#2a2426"/></linearGradient>`;

  const MAT_OV = {
    leather: ['gloss'], patent: ['gloss2'], latex: ['gloss2'], suede: ['suedeP'], denim: ['twill'],
    waxed_denim: ['twill', 'gloss'], fur: ['furD', 'furP'], mohair: ['furP'], nylon: ['nylonG'], cotton: [],
    knit: ['rib'], mesh: ['meshP'], velvet: ['velvet'], wool: ['woolP'], canvas: ['canvasP'],
    satin: ['satin'], lace: ['laceM'], thermal: ['waffle'],
  };
  const FINISH_MAT = { leather: 'leather', denim: 'denim', fur: 'fur', nylon: 'nylon', cotton: 'cotton', knit: 'knit', mesh: 'mesh', latex: 'latex' };

  // ---------------------------------------------------------------- skeleton
  const ARM = [[67, 86], [58, 160], [54, 226]];
  const ARM_R = mirAll(ARM);
  const LEG_CX = 87;

  const TOPS = {
    tee:        { pts: [[100, 79], [91, 71, 1], [64, 83], [69, 118, 1], [74, 165, 1], [73, 0], [100, 0]], hem: 207, sl: 'short' },
    longsleeve: { pts: [[100, 78], [91, 71, 1], [66, 81], [70, 114, 1], [75, 165, 1], [74, 0], [100, 0]], hem: 205, sl: [11.5, 10, 8.5] },
    thermal:    { pts: [[100, 78], [91, 71, 1], [66, 81], [70, 114, 1], [75, 165, 1], [74, 0], [100, 0]], hem: 205, sl: [11.5, 10, 8.5], mat: 'thermal' },
    jersey:     { pts: [[100, 90], [90, 72, 1], [62, 84], [67, 120, 1], [71, 168, 1], [70, 0], [100, 0]], hem: 212, sl: [14, 13, 11.5] },
    hoodie:     { pts: [[100, 80], [90, 72, 1], [62, 84], [68, 120, 1], [72, 168, 1], [72, 0], [100, 0]], hem: 208, sl: [12.5, 11, 9.5], cuff: 1 },
    tank:       { pts: [[100, 94], [90, 81, 1], [87, 72], [80, 72], [76, 96, 1], [72, 117, 1], [75, 165, 1], [74, 0], [100, 0]], hem: 205, sl: null },
    turtleneck: { pts: [[100, 74], [91, 72, 1], [66, 81], [70, 114, 1], [75, 165, 1], [74, 0], [100, 0]], hem: 205, sl: [11.5, 10, 8.5] },
    button:     { pts: [[100, 84], [92, 72, 1], [65, 81], [70, 114, 1], [75, 165, 1], [74, 0, 1], [87, 8, 1], [100, 2]], hem: 204, sl: [12, 10.5, 9], cuff: 1 },
    knit:       { pts: [[100, 77], [90, 70, 1], [63, 83], [68, 116, 1], [72, 165, 1], [71, 0], [100, 0]], hem: 208, sl: [12.5, 11, 9.5], cuff: 1 },
    mesh:       { pts: [[100, 78], [91, 71, 1], [66, 81], [70, 114, 1], [75, 165, 1], [74, 0], [100, 0]], hem: 205, sl: [11.5, 10, 8.5] },
  };

  const PANTS = {
    skinny:      { th: 16, kn: 10, hm: 8.5, hy: 372, cr: 214 },
    bootcut:     { th: 16, kn: 11, hm: 14, hy: 381, cr: 214, brk: 1 },
    flare:       { th: 16, kn: 11.5, hm: 25, hy: 387, cr: 214, brk: 1, flare: 1 },
    stacked:     { th: 15, kn: 10.5, hm: 12.5, hy: 381, cr: 214, brk: 1, stack: 1 },
    baggy:       { th: 21, kn: 19.5, hm: 19, hy: 385, cr: 220, brk: 1 },
    cargo:       { th: 19, kn: 17, hm: 14, hy: 378, cr: 217, cargo: 1 },
    drop_crotch: { th: 22, kn: 12, hm: 8.5, hy: 372, cr: 266, drape: 1 },
    parachute:   { th: 21, kn: 20.5, hm: 10, hy: 375, cr: 218, cuff: 1 },
    kilt:        { th: 15, kn: 10, hm: 9, hy: 372, cr: 214 },
    shorts:      { th: 15, kn: 10, hm: 8, hy: 372, cr: 214 },
  };

  const OUTERS = {
    biker:      { sh: [60, 80], ap: [66, 114], wst: [71, 160], hem: [70, 184], neck: [90, 72], g0: 4, brk: 132, g1: 13, lapel: 'biker', belt: 1, sl: [12.2, 10.6, 9.2], epa: 1 },
    bomber:     { sh: [58, 82], ap: [64, 116], wst: [69, 165], hem: [71, 193], neck: [91, 73], g0: 6, brk: 90, g1: 9, rib: 1, sl: [14, 13, 10.5], ribCuff: 1 },
    flight:     { sh: [58, 82], ap: [64, 116], wst: [69, 165], hem: [71, 193], neck: [91, 73], g0: 6, brk: 90, g1: 9, rib: 1, sl: [14, 13, 10.5], ribCuff: 1, lining: 1, slPocket: 1 },
    cropped:    { sh: [55, 80], ap: [61, 112], wst: [65, 148], hem: [63, 160], neck: [91, 72], g0: 8, brk: 96, g1: 17, collar: 'shirt', sl: [13.5, 12.5, 11.5] },
    trucker:    { sh: [60, 80], ap: [66, 114], wst: [70, 166], hem: [69, 189], neck: [91, 72], closed: 1, collar: 'shirt', placket: 1, chest: 1, yoke: 1, sl: [12.5, 11, 9.5] },
    blazer:     { sh: [60, 80], ap: [66, 114], wst: [73, 165], hem: [71, 230], neck: [92, 72], g0: 3, brk: 160, g1: 20, lapel: 'notch', button: 160, sl: [12, 10.5, 9] },
    coat:       { sh: [60, 80], ap: [65, 114], wst: [68, 170], hem: [55, 322], neck: [91, 72], g0: 6, brk: 142, g1: 30, lapel: 'notch', sl: [12.5, 11.5, 10.5] },
    trench:     { sh: [60, 80], ap: [65, 114], wst: [70, 168], hem: [57, 318], neck: [92, 72], closed: 1, lapel: 'notch', db: 1, beltW: 1, epa: 1, split: 22, sl: [12.5, 11.5, 10.5] },
    duster:     { sh: [58, 80], ap: [64, 114], wst: [66, 172], hem: [40, 381], neck: [91, 72], g0: 8, brk: 122, g1: 54, lapel: 'wide', sl: [13, 12, 11] },
    puffer:     { puffer: 1, hem: [60, 205], sh: [52, 87], ap: [56, 118], sl: [17.5, 16.5, 14.5] },
    puffer_long:{ puffer: 1, hem: [54, 332], sh: [52, 87], ap: [56, 118], sl: [17.5, 16.5, 14.5] },
    fur_coat:   { sh: [50, 82], ap: [54, 118], wst: [56, 170], hem: [47, 304], neck: [90, 72], g0: 10, brk: 120, g1: 28, fur: 1, collar: 'shawl', sl: [17, 16, 15] },
    shearling:  { sh: [58, 82], ap: [64, 116], wst: [69, 166], hem: [69, 197], neck: [91, 73], g0: 8, brk: 112, g1: 12, trimFur: 1, sl: [13.5, 12.5, 11] },
    parka:      { sh: [58, 82], ap: [64, 116], wst: [67, 170], hem: [63, 280], neck: [91, 73], closed: 1, zip: 1, hoodTrim: 1, pockets4: 1, sl: [14, 13, 11.5] },
    track:      { sh: [62, 80], ap: [67, 114], wst: [71, 164], hem: [71, 197], neck: [92, 70], closed: 1, zip: 1, stand: 1, stripe: 1, ribHem: 1, sl: [12, 10.5, 9] },
    varsity:    { sh: [60, 82], ap: [66, 116], wst: [70, 166], hem: [70, 193], neck: [91, 73], g0: 4, brk: 90, g1: 5, rib: 1, sleevesTrim: 1, snaps: 1, letter: 1, sl: [13.5, 12.5, 10.5], ribCuff: 1 },
    zip_hoodie: { sh: [62, 84], ap: [67, 118], wst: [71, 166], hem: [71, 207], neck: [91, 74], g0: 3, brk: 90, g1: 10, hoodDown: 1, ribHem: 1, sl: [12.5, 11, 9.5], ribCuff: 1 },
    vest:       { sh: [78, 76], ap: [73, 108], wst: [71, 164], hem: [70, 199], neck: [91, 72], closed: 1, zip: 1, noSleeves: 1 },
    cape:       { cape: 1, hem: [24, 384] },
  };

  const HEADWEAR = ['beanie', 'balaclava', 'ski_mask', 'hood_up', 'cap', 'bucket_hat', 'durag', 'wide_hat', 'crown_thorns', 'veil', 'headphones'];
  const FACE = ['shades', 'visor_shades', 'gas_mask', 'respirator', 'bandana', 'goggles'];

  // ---------------------------------------------------------------- the renderer
  function fitSVG(f, opt) {
    opt = opt || {};
    const flat = !!opt.flat;
    const R = rng(hashStr(f.id || f.name || 'x'));
    const cut = Object.assign({ top: 'tee', outer: 'none', bottom: 'skinny', shoes: 'sneaker' }, f.cut || {});
    if (!f.outer || !OUTERS[cut.outer]) cut.outer = 'none';
    if (!TOPS[cut.top]) cut.top = 'tee';
    if (!PANTS[cut.bottom]) cut.bottom = 'skinny';
    const fm = FINISH_MAT[f.finish] || 'cotton';
    const mat = Object.assign({ top: 'cotton', outer: fm, bottom: 'denim' }, f.mat || {});
    if (!mat.top) mat.top = 'cotton';
    if (!mat.outer) mat.outer = fm;
    if (!mat.bottom) mat.bottom = 'denim';
    const acc = new Set(f.accessories || []);
    const C = {
      top: f.top || [0.1, 0.1, 0.1], outer: f.outer || f.top || [0.1, 0.1, 0.1], bottom: f.bottom || [0.1, 0.1, 0.12],
      shoes: f.shoes || [0.08, 0.08, 0.08], accent: f.accent || [0.8, 0.82, 0.86],
    };
    C.trim = f.trim || C.accent;
    const trimIsMetal = !f.trim || dist(f.trim, C.accent) < 0.1;
    const fabricTrim = trimIsMetal ? (lum(C.top) > 0.12 ? C.top : lift(C.top, 0.08)) : C.trim;
    const pat = f.pattern && f.pattern !== 'none' ? f.pattern : null;
    const patOn = pat ? (f.patternOn === 'all' ? ['top', 'outer', 'bottom'] : [f.patternOn || 'top']) : [];
    const out = [], defs = [], back = [];
    const O = OUTERS[cut.outer] || null;
    const hasOuter = cut.outer !== 'none';
    const belted = acc.has('belt') || acc.has('studded_belt') || acc.has('belt_chain') || acc.has('bullet_belt');
    let clipN = 0;
    const H = hex;
    const LINE = ' stroke="#000" stroke-opacity=".55" stroke-width=".8" stroke-linejoin="round"';

    // paint one garment piece: base, material, pattern, shading
    function paint(ds, col, m, piece, o) {
      o = o || {};
      const op = m === 'mesh' ? ' fill-opacity=".62"' : m === 'lace' ? ' fill-opacity=".78"' : '';
      const furry = !!o.fur || m === 'fur' || m === 'mohair';
      for (const d of ds) {
        if (furry && !flat) {
          out.push(`<path d="${d}" fill="none" stroke="${H(mul(col, 0.62))}" stroke-width="7" stroke-dasharray=".1 5" stroke-dashoffset="2" stroke-linecap="round"/>`);
          out.push(`<path d="${d}" fill="${H(col)}" stroke="${H(col)}" stroke-width="5.6" stroke-dasharray=".1 3.3" stroke-linecap="round"/>`);
        }
        out.push(`<path d="${d}" fill="${H(col)}"${op}${furry ? '' : LINE}/>`);
      }
      if (flat) return;
      const ov = MAT_OV[m] || [];
      for (const d of ds) for (const id of ov) out.push(`<path d="${d}" fill="url(#${id})"/>`);
      if (pat && piece && patOn.indexOf(piece) >= 0 && !o.noPat) patternLayer(pat, piece, ds, col);
      for (const d of ds) out.push(`<path d="${d}" fill="url(#shL)"/>`);
      if (furry) for (const d of ds) out.push(`<path d="${d}" fill="none" stroke="${H(lift(col, 0.3))}" stroke-opacity=".75" stroke-width="1.7" stroke-dasharray=".1 2.7" stroke-linecap="round"/>`);
    }
    const rect = (x, y, w, h, col, extra) => out.push(`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${typeof col === 'string' ? col : H(col)}"${extra || ''}/>`);
    const path = (d, fill, extra) => out.push(`<path d="${d}" fill="${fill === 'none' ? 'none' : typeof fill === 'string' ? fill : H(fill)}"${extra || ''}/>`);
    const stroke = (d, col, w, extra) => out.push(`<path d="${d}" fill="none" stroke="${typeof col === 'string' ? col : H(col)}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra || ''}/>`);
    const circ = (x, y, r, col, extra) => out.push(`<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${typeof col === 'string' ? col : H(col)}"${extra || ''}/>`);
    const both = (fn) => { fn(false); fn(true); };
    const X = (x, m) => (m ? W - x : x);

    // ------------------------------------------------ patterns (colour = trim)
    function patternLayer(kind, piece, ds, base) {
      const id = 'cp' + (clipN++);
      defs.push(`<clipPath id="${id}">${ds.map((d) => `<path d="${d}"/>`).join('')}</clipPath>`);
      const T = H(C.trim), A = H(C.accent);
      const bb = piece === 'bottom' ? [48, 190, 152, 395] : piece === 'top' ? [44, 60, 156, 216] : [18, 56, 182, 392];
      const g = [];
      const rx = () => bb[0] + R() * (bb[2] - bb[0]), ry = () => bb[1] + R() * (bb[3] - bb[1]);
      switch (kind) {
        case 'distressed': {
          const spots = piece === 'bottom' ? [[LEG_CX, 286], [W - LEG_CX, 292], [LEG_CX - 2, 238], [W - LEG_CX + 3, 330]] : [[86, 140], [116, 176], [70, 108], [128, 120]];
          for (const [x, y] of spots) {
            for (let i = 0; i < 4; i++) {
              const yy = y + i * 4 - 6, w = 5 + R() * 5;
              g.push(`<path d="M${n1(x - w)},${n1(yy)}q${n1(w)},${n1(1.6 + R())} ${n1(w * 2)},0q${n1(-w)},${n1(-0.8)} ${n1(-w * 2)},0Z" fill="#d6cbb9" fill-opacity=".85"/>`);
              g.push(`<path d="M${n1(x - w + 1)},${n1(yy + 1)}h${n1(w * 2 - 2)}" stroke="#eee" stroke-opacity=".7" stroke-width=".5"/>`);
            }
          }
          for (let i = 0; i < 24; i++) { const x = rx(), y = ry(); g.push(`<path d="M${n1(x)},${n1(y)}l${n1(R() * 4 - 2)},${n1(R() * 3)}" stroke="#fff" stroke-opacity=".25" stroke-width=".6"/>`); }
          break;
        }
        case 'bleached':
          for (let i = 0; i < 6; i++) g.push(`<ellipse cx="${n1(rx())}" cy="${n1(ry())}" rx="${n1(10 + R() * 16)}" ry="${n1(8 + R() * 14)}" fill="url(#bleachG)"/>`);
          break;
        case 'painted':
          for (let i = 0; i < 38; i++) g.push(`<circle cx="${n1(rx())}" cy="${n1(ry())}" r="${n1(0.5 + R() * R() * 4)}" fill="${i % 4 === 0 ? '#eee' : T}"/>`);
          for (let i = 0; i < 6; i++) { const x = rx(), y = ry(); g.push(`<path d="M${n1(x)},${n1(y)}v${n1(4 + R() * 8)}" stroke="${T}" stroke-width="1.1" stroke-linecap="round"/>`); }
          break;
        case 'flames': {
          const base = piece === 'bottom' ? 394 : piece === 'top' ? 214 : (O && O.hem ? O.hem[1] + 6 : 214);
          const hMax = piece === 'bottom' ? 70 : 52;
          const flame = (hm, col, step) => {
            let d = `M${bb[0]},${base + 10}L${bb[0]},${base}`;
            for (let x = bb[0]; x < bb[2]; x += step) { const h = hm * (0.45 + R() * 0.55); d += `Q${n1(x + step * 0.1)},${n1(base - h * 0.6)} ${n1(x + step * 0.45)},${n1(base - h)}Q${n1(x + step * 0.55)},${n1(base - h * 0.4)} ${n1(x + step)},${base}`; }
            g.push(`<path d="${d}L${bb[2]},${base + 10}Z" fill="${col}"/>`);
          };
          flame(hMax, T, 11); flame(hMax * 0.55, H(mix(C.trim, [1, 0.95, 0.6], 0.5)), 8);
          break;
        }
        case 'crosses':
          for (let i = 0; i < 16; i++) { const x = rx(), y = ry(), s = 2.5 + R() * 3.5; g.push(`<path d="M${n1(x)},${n1(y - s)}V${n1(y + s * 1.5)}M${n1(x - s * 0.75)},${n1(y)}H${n1(x + s * 0.75)}" stroke="${T}" stroke-width="${n1(0.9 + s * 0.22)}"/>`); }
          break;
        case 'stripes': {
          const st = f.stripe || (piece === 'bottom' ? 'side' : 'hoop');
          const line = (pts, w, extra) => g.push(`<path d="M${pts.map((q) => n1(q[0]) + ',' + n1(q[1])).join('L')}" fill="none" stroke="${T}" stroke-width="${w}" stroke-linejoin="round"${extra || ''}/>`);
          if (st === 'chalk') {
            for (let x = bb[0] + 3; x < bb[2]; x += 6.5) line([[x, bb[1]], [x, bb[3]]], 0.6, ' stroke-opacity=".8"');
          } else if (st === 'hoop') {
            for (let y = bb[1] + 4; y < bb[3]; y += 13) g.push(`<rect x="${bb[0]}" y="${y}" width="${bb[2] - bb[0]}" height="4.5" fill="${T}" fill-opacity=".92"/>`);
          } else if (piece === 'bottom') {
            const hm = PANTS[cut.bottom].hm;
            if (st === 'racing') both((m) => { line([[X(LEG_CX - 2.4, m), 200], [X(LEG_CX - 2.4, m), 392]], 2.2); line([[X(LEG_CX + 2.4, m), 200], [X(LEG_CX + 2.4, m), 392]], 2.2); });
            else both((m) => { line([[X(72, m), 198], [X(LEG_CX - hm + 2, m), 392]], 2.4); line([[X(75.5, m), 198], [X(LEG_CX - hm + 5.5, m), 392]], 1.2); });
          } else if (st === 'racing') {
            line([[95, bb[1]], [95, bb[3]]], 3); line([[105, bb[1]], [105, bb[3]]], 3);
          } else { // sleeve (down the outside of each arm) or side (sleeve + body side seam)
            const tsl = TOPS[cut.top] && Array.isArray(TOPS[cut.top].sl) ? TOPS[cut.top].sl : [11.5, 10, 8.5];
            const ws = piece === 'outer' && O && O.sl ? O.sl : tsl;
            both((m) => {
              const [eL, eR] = limbEdges(m ? ARM_R : ARM, ws.map((w) => w * 0.62));
              const [fL, fR] = limbEdges(m ? ARM_R : ARM, ws.map((w) => w * 0.3));
              line(m ? eR : eL, 2.3); line(m ? fR : fL, 1.3);
            });
            if (st === 'side') both((m) => { line([[X(71, m), 112], [X(73, m), bb[3]]], 2.4); line([[X(74.5, m), 112], [X(76.5, m), bb[3]]], 1.2); });
          }
          break;
        }
        case 'plaid':
          defs.push(`<pattern id="pl${id}" width="14" height="14" patternUnits="userSpaceOnUse"><rect y="5" width="14" height="4" fill="${T}" fill-opacity=".42"/><rect x="5" width="4" height="14" fill="${T}" fill-opacity=".42"/><path d="M0,1.2H14M1.2,0V14" stroke="${T}" stroke-opacity=".55" stroke-width=".7"/><path d="M0,11.6H14M11.6,0V14" stroke="#000" stroke-opacity=".38" stroke-width="1"/></pattern>`);
          g.push(`<rect x="${bb[0]}" y="${bb[1]}" width="${bb[2] - bb[0]}" height="${bb[3] - bb[1]}" fill="url(#pl${id})"/>`);
          break;
        case 'camo': {
          const cols = [T, H(mix(base, C.trim, 0.5)), H(mul(base, 0.55)), H(lift(base, 0.15))];
          for (let i = 0; i < 34; i++) g.push(`<ellipse cx="${n1(rx())}" cy="${n1(ry())}" rx="${n1(4 + R() * 9)}" ry="${n1(2.5 + R() * 5)}" transform="rotate(${Math.round(R() * 180)} ${n1(rx())} ${n1(ry())})" fill="${cols[i % 4]}"/>`);
          break;
        }
        case 'quilted':
          defs.push(`<pattern id="qu${id}" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0,0H10M0,0V10" stroke="${T}" stroke-opacity=".55" stroke-width=".8"/></pattern>`);
          g.push(`<rect x="${bb[0]}" y="${bb[1]}" width="${bb[2] - bb[0]}" height="${bb[3] - bb[1]}" fill="url(#qu${id})"/>`);
          break;
        case 'lace':
          defs.push(`<pattern id="la${id}" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2.4" fill="none" stroke="${T}" stroke-width=".8"/><circle cx="0" cy="0" r="1.1" fill="${T}"/><circle cx="8" cy="0" r="1.1" fill="${T}"/><circle cx="0" cy="8" r="1.1" fill="${T}"/><circle cx="8" cy="8" r="1.1" fill="${T}"/><path d="M4,0V1.6M4,6.4V8M0,4H1.6M6.4,4H8" stroke="${T}" stroke-width=".6"/></pattern>`);
          g.push(`<rect x="${bb[0]}" y="${bb[1]}" width="${bb[2] - bb[0]}" height="${bb[3] - bb[1]}" fill="url(#la${id})" opacity=".85"/>`);
          break;
        case 'snakeskin':
          defs.push(`<pattern id="sn${id}" width="6" height="5" patternUnits="userSpaceOnUse"><path d="M0,5Q3,-.5 6,5" fill="${T}" fill-opacity=".18" stroke="${T}" stroke-opacity=".6" stroke-width=".55"/><path d="M-3,2.5Q0,-3 3,2.5M3,2.5Q6,-3 9,2.5" fill="none" stroke="${T}" stroke-opacity=".45" stroke-width=".5"/></pattern>`);
          g.push(`<rect x="${bb[0]}" y="${bb[1]}" width="${bb[2] - bb[0]}" height="${bb[3] - bb[1]}" fill="url(#sn${id})"/>`);
          break;
        case 'leopard':
          for (let i = 0; i < 40; i++) { const x = rx(), y = ry(), r = 1.6 + R() * 2.2; g.push(`<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r * 0.55)}" fill="${H(mix(base, C.trim, 0.35))}"/><path d="M${n1(x - r)},${n1(y)}a${n1(r)},${n1(r)} 0 0 1 ${n1(r * 1.2)},${n1(-r * 0.95)}M${n1(x + r * 0.4)},${n1(y + r * 0.9)}a${n1(r)},${n1(r)} 0 0 0 ${n1(r * 0.6)},${n1(-r * 1.4)}" fill="none" stroke="${T}" stroke-width="1.1" stroke-linecap="round"/>`); }
          break;
        case 'graphic': graphic(g, piece, T); break;
        case 'reflective': {
          const ys = piece === 'bottom' ? [300, 318] : piece === 'top' ? [150, 168] : [(O && O.hem ? O.hem[1] : 200) - 26, (O && O.hem ? O.hem[1] : 200) - 14, 140];
          for (const y of ys) g.push(`<rect x="${bb[0]}" y="${y}" width="${bb[2] - bb[0]}" height="4.5" fill="#dfe6ea"/><rect x="${bb[0]}" y="${y + 1.5}" width="${bb[2] - bb[0]}" height="1.2" fill="${T}" fill-opacity=".8"/>`);
          break;
        }
        case 'patchwork':
          for (let i = 0; i < 12; i++) { const x = rx() - 7, y = ry() - 7, w = 8 + R() * 14, h = 8 + R() * 14; const col = [H(mul(base, 0.7)), H(lift(base, 0.14)), T, H(mix(base, C.trim, 0.4))][i % 4]; g.push(`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${col}" stroke="${H(lift(base, 0.45))}" stroke-width=".55" stroke-dasharray="1.4 1"/>`); }
          break;
        case 'cobweb': {
          const cx = piece === 'bottom' ? 74 : 70, cy = piece === 'bottom' ? 200 : 84;
          let d = '';
          for (let a = 0; a < 8; a++) { const t = (a / 7) * Math.PI * 0.55 + 0.02; d += `M${cx},${cy}l${n1(Math.cos(t) * 80)},${n1(Math.sin(t) * 80)}`; }
          for (let r = 9; r < 80; r += 9) { let first = true; for (let a = 0; a < 8; a++) { const t = (a / 7) * Math.PI * 0.55 + 0.02; const x = cx + Math.cos(t) * r, y = cy + Math.sin(t) * r; d += (first ? 'M' : 'L') + n1(x) + ',' + n1(y); first = false; } }
          g.push(`<path d="${d}" fill="none" stroke="${T}" stroke-width=".7" stroke-opacity=".85"/>`);
          break;
        }
        case 'stitched':
          for (const d of ds) g.push(`<path d="${d}" fill="none" stroke="${T}" stroke-width="2.6" stroke-dasharray="2.4 1.6" stroke-opacity=".9"/>`);
          break;
        case 'studs_all':
          defs.push(`<pattern id="st${id}" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.45" fill="${A}"/><circle cx="3" cy="3" r=".55" fill="#fff" fill-opacity=".75"/></pattern>`);
          g.push(`<rect x="${bb[0]}" y="${bb[1]}" width="${bb[2] - bb[0]}" height="${bb[3] - bb[1]}" fill="url(#st${id})"/>`);
          break;
      }
      out.push(`<g clip-path="url(#${id})">${g.join('')}</g>`);
    }

    function graphic(g, piece, T) {
      const word = String(f.print || '').toUpperCase().slice(0, 18);
      const sub = String(f.print2 || '').toUpperCase().slice(0, 26);
      const MOT = { skull: 0, star: 1, heart: 2, cross: 3, none: 4 };
      const motif = f.motif in MOT ? MOT[f.motif] : Math.floor(R() * 4);
      if (piece === 'bottom') { if (word) g.push(`<text x="0" y="0" transform="translate(${LEG_CX - 4},236) rotate(90)" font-family="Impact,Arial Black,sans-serif" font-size="9" fill="${T}" letter-spacing=".5">${esc(word)}</text>`); return; }
      const cy = piece === 'top' ? 128 : 124;
      const fs = word ? Math.max(4.6, Math.min(11, 84 / word.length)) : 0;
      if (word) g.push(`<text x="100" y="${cy - 22}" text-anchor="middle" font-family="Impact,Arial Black,sans-serif" font-size="${n1(fs)}" fill="${T}" letter-spacing=".6">${esc(word)}</text>`);
      if (motif === 0) { // skull
        g.push(`<path d="M100,${cy - 14}c-9,0 -13,6 -13,13c0,5 3,8 5,9v5h16v-5c2,-1 5,-4 5,-9c0,-7 -4,-13 -13,-13z" fill="${T}"/><circle cx="95" cy="${cy}" r="3" fill="${H(C.top)}"/><circle cx="105" cy="${cy}" r="3" fill="${H(C.top)}"/><path d="M98,${cy + 10}v3M100,${cy + 10}v3M102,${cy + 10}v3" stroke="${H(C.top)}" stroke-width=".8"/>`);
      } else if (motif === 1) { // star
        let d = ''; for (let i = 0; i < 10; i++) { const r = i % 2 ? 6 : 14, a = -Math.PI / 2 + i * Math.PI / 5; d += (i ? 'L' : 'M') + n1(100 + Math.cos(a) * r) + ',' + n1(cy + 2 + Math.sin(a) * r); } g.push(`<path d="${d}Z" fill="${T}"/>`);
      } else if (motif === 2) { // thorned heart
        g.push(`<path d="M100,${cy + 14}l-13,-13c-6,-6 0,-15 7,-11l6,5l6,-5c7,-4 13,5 7,11z" fill="${T}"/><path d="M84,${cy - 2}l32,6M86,${cy + 4}l28,-6" stroke="${H(C.top)}" stroke-width="1"/>`);
      } else { // gothic cross (3) or no motif (4)
        if (motif === 3) g.push(`<path d="M100,${cy - 14}v30M91,${cy - 5}h18" stroke="${T}" stroke-width="4"/>`);
      }
      if (sub) g.push(`<text x="100" y="${cy + 26}" text-anchor="middle" font-family="Verdana,sans-serif" font-size="${n1(Math.min(4.4, 70 / sub.length))}" fill="${T}" letter-spacing=".15">${esc(sub)}</text>`);
    }

    // ------------------------------------------------ BACK LAYER
    if (cut.outer === 'cape') {
      const capeBack = symm([[100, 74], [64, 78], [44, 180, 1], [24, 382], [62, 390, 1], [100, 386]]);
      path(capeBack, C.trim, LINE); // the lining shows behind the body
      if (!flat) { path(capeBack, 'url(#satin)'); path(capeBack, 'url(#shV)'); }
      // standing collar: one continuous fan behind the head (outer face rim, satin lining, boning ribs)
      const collarO = sp([[62, 84], [49, 60, 1], [54, 45], [77, 49, 1], [100, 47, 1], [123, 49, 1], [146, 45], [151, 60, 1], [138, 84], [100, 78, 1]]);
      const collarI = sp([[67, 82], [55, 61, 1], [58, 49.5], [78, 53, 1], [100, 51, 1], [122, 53, 1], [142, 49.5], [145, 61, 1], [133, 82], [100, 76, 1]]);
      path(collarO, C.outer, LINE); path(collarI, C.trim);
      if (!flat) {
        path(collarI, 'url(#satin)'); path(collarI, 'url(#shV)');
        for (const q of [[60, 51], [70, 52], [130, 52], [140, 51], [80, 52], [120, 52]]) stroke(`M${q[0] < 100 ? 80 : 120},79L${q[0]},${q[1] + 1}`, mul(C.trim, 0.66), 0.6, ' stroke-opacity=".8"');
      }
    }
    if (O && O.hoodTrim) { // parka hood resting behind the neck with a fur ruff
      const ruff = sp([[72, 86], [70, 60, 1], [100, 46, 1], [130, 60, 1], [128, 86], [100, 78, 1]]);
      paint([ruff], fabricTrim, 'fur', null, { fur: 1 });
    }
    if (acc.has('backpack')) both((m) => rect(X(m ? 132 : 58, false), 100, 10, 82, mul(fabricTrim, 0.8), LINE + ' rx="3"'));
    if (acc.has('durag')) both((m) => path(sp((m ? mirAll : (p) => p)([[95, 46], [92, 46], [90, 104, 1], [96, 108]]), false), C.outer === C.top ? mul(fabricTrim, 1) : fabricTrim, LINE));

    // ------------------------------------------------ MANNEQUIN
    both((m) => { const pts = (m ? ARM_R : ARM); out.push(`<path d="${limb(pts, [8.5, 6.5, 5.2])}" fill="url(#plasL)"${LINE}/>`); });
    both((m) => { const pts = [[X(88, m), 200], [X(87, m), 292], [X(86, m), 368]]; out.push(`<path d="${limb(pts, [13, 8.5, 6])}" fill="url(#plasL)"${LINE}/>`); });
    out.push(`<path d="M93,50L107,50L109,78L91,78Z" fill="url(#plasL)"${LINE}/>`);
    out.push(`<ellipse cx="100" cy="38" rx="14" ry="18.5" fill="url(#plas)"${LINE}/>`);
    if (!flat) out.push('<path d="M92,44q8,3 16,0" stroke="#000" stroke-opacity=".08" fill="none"/>');

    // ------------------------------------------------ SHOES
    const P = PANTS[cut.bottom];
    const bootShaft = ['combat_boot', 'platform_boot', 'moto_boot'].indexOf(cut.shoes) >= 0;
    const tucked = bootShaft && ['skinny', 'cargo', 'parachute', 'drop_crotch', 'shorts', 'kilt'].indexOf(cut.bottom) >= 0;
    function shoes() {
      const s = C.shoes, dark = lum(s) < 0.45;
      const sole = ['hightop', 'sneaker', 'runner'].indexOf(cut.shoes) >= 0 ? (dark ? [0.88, 0.86, 0.8] : mul(s, 0.82))
        : cut.shoes === 'creeper' ? (dark ? [0.6, 0.45, 0.28] : [0.1, 0.09, 0.09]) : mul(s, 0.5).map((v) => Math.max(v, 0.05));
      const lace = trimIsMetal ? (dark ? [0.8, 0.8, 0.78] : mul(s, 0.6)) : C.trim;
      both((m) => {
        const T = (pts) => sp(m ? mirAll(pts) : pts);
        const x = (v) => X(v, m);
        const shoeMat = mat.shoes || (['hightop', 'sneaker', 'runner'].indexOf(cut.shoes) >= 0 ? 'leather' : 'leather');
        const up = (pts) => paint([T(pts)], s, shoeMat, null);
        switch (cut.shoes) {
          case 'sneaker':
            up([[79, 364], [93, 364], [95, 376, 1], [94, 386], [68, 386], [70, 377, 1]]);
            path(T([[66, 384], [96, 384], [96, 392], [66, 392]]), sole, LINE);
            for (let y = 368; y <= 378; y += 4) stroke(`M${x(80)},${y}H${x(90)}`, lace, 1.2);
            break;
          case 'runner':
            up([[79, 367], [93, 367], [95, 377, 1], [94, 384], [68, 384], [70, 377, 1]]);
            path(T([[65, 382], [97, 382], [97, 392], [65, 392]]), sole, LINE);
            stroke(`M${x(69)},${386}Q${x(81)},${381} ${x(95)},${387}`, C.accent, 1.6);
            for (let y = 370; y <= 378; y += 4) stroke(`M${x(80)},${y}H${x(90)}`, lace, 1.1);
            break;
          case 'hightop':
            up([[77, 334], [94, 334], [95, 360, 1], [95, 376, 1], [93, 385], [68, 385], [70, 370, 1], [76, 350, 1]]);
            path(T([[76, 333], [95, 333], [95, 338], [76, 338]]), mul(s, 0.7), LINE);
            for (let y = 342; y <= 378; y += 6) stroke(`M${x(81)},${y}H${x(90)}`, lace, 1.1);
            out.push(`<ellipse cx="${x(76)}" cy="382" rx="8.5" ry="4" fill="${H(sole)}"${LINE}/>`);
            path(T([[65, 385], [97, 385], [97, 392], [65, 392]]), sole, LINE);
            break;
          case 'combat_boot':
            up([[76, 334], [95, 334], [96, 374, 1], [95, 386], [67, 386], [68, 376, 1], [75, 360]]);
            path(T([[64, 385], [98, 385], [98, 393], [64, 393]]), sole, LINE);
            for (let i = 0; i < 6; i++) stroke(`M${x(67 + i * 6)},389v4`, '#000', 0.8, ' stroke-opacity=".5"');
            for (let y = 338; y <= 378; y += 6) { circ(x(81), y, 0.9, C.accent); circ(x(90), y, 0.9, C.accent); stroke(`M${x(81)},${y}L${x(90)},${y + 3}`, lace, 0.8); }
            break;
          case 'platform_boot':
            up([[76, 328], [95, 328], [96, 366, 1], [96, 377], [66, 377], [67, 368, 1], [75, 352]]);
            path(T([[63, 376], [99, 376], [99, 395], [63, 395]]), sole, LINE);
            for (let y = 380; y <= 392; y += 4) stroke(`M${x(64)},${y}H${x(98)}`, '#000', 0.7, ' stroke-opacity=".45"');
            stroke(`M${x(77)},340H${x(94)}M${x(77)},356H${x(94)}`, C.accent, 1.6);
            break;
          case 'moto_boot':
            up([[74, 298], [97, 298], [97, 372, 1], [95, 386], [67, 386], [68, 376, 1], [74, 350]]);
            path(T([[64, 385], [98, 385], [98, 394], [64, 394]]), sole, LINE);
            for (const y of [314, 344, 370]) { stroke(`M${x(74)},${y}H${x(97)}`, mul(s, 0.6), 3); rect(x(m ? 76 : 88) - (m ? 4 : 0), y - 2.5, 4, 5, C.accent, LINE); }
            break;
          case 'pointed_boot':
            up([[78, 340], [94, 340], [95, 372, 1], [94, 388], [62, 391], [58, 390], [70, 380, 1]]);
            stroke(`M${x(78)},352q8,6 16,0M${x(80)},362q6,4 12,0`, C.trim, 0.8);
            path(T([[58, 390], [95, 388], [95, 392], [60, 392]]), sole);
            break;
          case 'creeper':
            up([[78, 368], [93, 368], [95, 377, 1], [94, 382], [69, 382], [70, 376, 1]]);
            stroke(`M${x(73)},375H${x(93)}`, C.trim, 2.4);
            path(T([[65, 380], [98, 380], [98, 395], [65, 395]]), sole, LINE);
            stroke(`M${x(65)},383q4,-2 8,0t8,0t8,0t8,0`, '#000', 0.6, ' stroke-opacity=".4"');
            break;
          case 'square_toe':
          default:
            up([[78, 342], [94, 342], [95, 374, 1], [95, 388], [66, 388], [66, 378]]);
            stroke(`M${x(67)},378H${x(95)}`, mul(s, 0.55), 3);
            rect(x(m ? 84 : 79) - (m ? 4 : 0), 376, 4, 4, C.accent, LINE);
            path(T([[65, 387], [96, 387], [96, 393], [65, 393]]), sole, LINE);
        }
      });
    }

    // ------------------------------------------------ PANTS
    function legPts(p, cr, wiggle) {
      const cx = LEG_CX;
      const outer = [[71, 194], [cx - p.th - 1, 236, 1], [cx - p.kn, 292, 1]];
      if (p.flare) outer.push([cx - p.kn - 1.5, 322, 1]);
      if (wiggle) for (let i = 0; i < 4; i++) outer.push([cx - p.kn - 1 - i * 0.5 - (i % 2 ? 2.4 : 0), 334 + i * 11, 1]);
      if (p.drape) outer.splice(2, 1, [cx - p.kn - 2, 300, 1]);
      const hem = [[cx - p.hm, p.hy]];
      if (p.brk) hem.push([cx - 1, p.hy - 4.5, 1]);
      hem.push([Math.min(cx + p.hm * (p.flare ? 0.62 : 0.85), 98.5), p.hy - 1]);
      const inner = [];
      if (wiggle) for (let i = 3; i >= 0; i--) inner.push([cx + p.kn + 0.5 + i * 0.5 + (i % 2 ? 0 : 2), 334 + i * 11, 1]);
      if (p.flare) inner.push([cx + p.kn + 0.5, 322, 1]);
      inner.push([cx + p.kn, 292, 1]);
      return [[100, 194]].concat(outer, hem, inner, [[100, cr]]);
    }
    function pants() {
      const p = P, col = C.bottom, m = mat.bottom;
      const underKilt = cut.bottom === 'kilt', underShorts = cut.bottom === 'shorts';
      const legCol = underKilt ? (lum(col) > 0.25 ? mul(col, 0.5) : lift(col, 0.07)) : underShorts ? fabricTrim : col;
      const d = symm(legPts(p, p.cr, p.stack));
      paint([d], legCol, underShorts ? 'knit' : m, underKilt || underShorts ? null : 'bottom');
      if (flat) return;
      // construction lines
      stroke('M100,198V' + (p.cr - 2), '#000', 0.8, ' stroke-opacity=".4"');
      stroke('M71,201H129', '#000', 0.7, ' stroke-opacity=".35"');
      if (m === 'denim' || m === 'waxed_denim') {
        both((mm) => stroke(`M${X(74, mm)},201q2,14 14,14M${X(LEG_CX - p.th + 1, mm)},238L${X(LEG_CX - p.kn + 1.5, mm)},292`, [0.78, 0.6, 0.32], 0.6, ' stroke-dasharray="1.4 1"'));
      }
      if (m === 'leather' || m === 'patent' || m === 'latex') both((mm) => stroke(`M${X(LEG_CX - 4, mm)},300q1,10 -1,22M${X(LEG_CX + 3, mm)},250q2,8 0,14`, '#000', 0.6, ' stroke-opacity=".45"'));
      if (p.stack) both((mm) => { for (let y = 334; y <= 376; y += 7) stroke(`M${X(LEG_CX - p.kn - 1, mm)},${y}q${mm ? -10 : 10},3.5 ${mm ? -(2 * p.kn + 2) : 2 * p.kn + 2},-1`, '#000', 1.1, ' stroke-opacity=".42"'); });
      if (p.cargo) both((mm) => { const x0 = X(LEG_CX - p.th + 1, mm) - (mm ? 13 : 0); rect(x0, 246, 13, 34, lift(col, 0.04), LINE); rect(x0, 246, 13, 8, mul(col, 0.8), LINE); });
      if (p.cuff) both((mm) => { rect(X(LEG_CX - p.hm - 1, mm) - (mm ? 2 * p.hm + 2 : 0), p.hy - 8, 2 * p.hm + 2, 8, mul(col, 0.8), LINE); for (let i = 0; i < 4; i++) stroke(`M${X(LEG_CX - 8 + i * 5, mm)},${p.hy - 9}l${mm ? 2 : -2},-9`, '#000', 0.7, ' stroke-opacity=".35"'); });
      if (p.drape) both((mm) => { stroke(`M${X(78, mm)},208q12,40 22,${p.cr - 210}`, '#000', 0.8, ' stroke-opacity=".35"'); stroke(`M${X(74, mm)},222q14,36 24,${p.cr - 226}`, '#000', 0.7, ' stroke-opacity=".28"'); });
      if (p.brk) both((mm) => stroke(`M${X(LEG_CX - p.hm + 2, mm)},${p.hy - 8}q${mm ? -6 : 6},4 ${mm ? -(p.hm * 1.4) : p.hm * 1.4},0`, '#000', 0.8, ' stroke-opacity=".35"'));
    }
    function overBottoms() {
      if (cut.bottom === 'kilt') {
        const d = symm([[100, 192], [70, 192], [62, 260, 1], [58, 302], [100, 296]]);
        paint([d], C.bottom, mat.bottom, 'bottom');
        if (!flat) for (let x = 66; x <= 134; x += 8) stroke(`M${n1(x + (x - 100) * -0.12)},200L${n1(x + (x - 100) * 0.08)},298`, '#000', 0.7, ' stroke-opacity=".35"');
      } else if (cut.bottom === 'shorts') {
        const d = symm([[100, 194], [71, 194], [65, 240, 1], [62, 296], [97, 296], [100, 228]]);
        paint([d], C.bottom, mat.bottom, 'bottom');
        if (!flat) stroke('M100,198V226', '#000', 0.8, ' stroke-opacity=".4"');
      }
    }

    // ------------------------------------------------ TOP
    const T0 = TOPS[cut.top];
    let topHem = T0.hem;
    if (belted && cut.top !== 'jersey') topHem = Math.min(topHem, 201);
    function top() {
      const col = C.top, m = T0.mat && mat.top === 'cotton' ? T0.mat : mat.top;
      const pts = T0.pts.map((p) => [p[0], p[1] === 0 ? topHem : p[1] < 10 && p.length && p[0] > 80 && cut.top === 'button' ? topHem + p[1] : p[1], p[2]]);
      const body = symm(pts);
      const sleeves = [];
      if (T0.sl === 'short') both((mm) => sleeves.push(limb(cutLine((mm ? ARM_R : ARM), 0.38), [13.5, 12.5])));
      else if (T0.sl) both((mm) => sleeves.push(limb(mm ? ARM_R : ARM, T0.sl)));
      paint(sleeves.concat([body]), col, m, 'top');
      if (flat) return;
      const dk = '#000';
      if (cut.top === 'tee' || cut.top === 'longsleeve' || cut.top === 'thermal' || cut.top === 'mesh' || cut.top === 'knit') stroke('M91,71.5Q100,' + (cut.top === 'knit' ? 81 : 83) + ' 109,71.5', mul(col, 0.7), 2.2);
      if (T0.cuff || cut.top === 'knit') { both((mm) => { const w = along(mm ? ARM_R : ARM, 0.94); rect(w[0] - T0.sl[2], w[1] - 3, T0.sl[2] * 2, 8, mul(col, 0.82), LINE); }); rect(72, topHem - 7, 56, 7, mul(col, 0.82), LINE); }
      if (cut.top === 'hoodie') {
        path(sp([[84, 164], [116, 164], [121, 196], [79, 196]]), mul(col, 0.92), LINE);
        stroke('M95,78V112M105,78V108', fabricTrimFor(col), 1);
        circ(95, 113, 1.3, C.accent); circ(105, 109, 1.3, C.accent);
        if (!acc.has('hood_up')) path(sp([[78, 84], [100, 62, 1], [122, 84], [100, 76, 1]]), mul(col, 0.85), LINE);
      }
      if (cut.top === 'turtleneck') { path(sp([[90, 54], [110, 54], [112, 78], [88, 78]]), col, LINE); if (!flat) path(sp([[90, 54], [110, 54], [112, 78], [88, 78]]), 'url(#rib)'); }
      if (cut.top === 'button') {
        stroke(`M100,82V${topHem}`, dk, 0.8, ' stroke-opacity=".5"');
        for (let y = 96; y < topHem - 6; y += 18) circ(101.5, y, 1.1, lift(col, 0.4));
        both((mm) => path(sp((mm ? mirAll : (p) => p)([[92, 70], [100, 76], [92, 88], [86, 76]])), lift(col, 0.06), LINE));
      }
      if (cut.top === 'jersey') {
        both((mm) => path(sp((mm ? mirAll : (p) => p)([[100, 90], [90, 72], [93.5, 72], [100, 84]])), fabricTrimFor(col), LINE));
        both((mm) => { const a = along(mm ? ARM_R : ARM, 0.62), b = along(mm ? ARM_R : ARM, 0.72); stroke(`M${n1(a[0] - 14)},${n1(a[1])}H${n1(a[0] + 14)}M${n1(b[0] - 13)},${n1(b[1])}H${n1(b[0] + 13)}`, fabricTrimFor(col), 2.6, ' clip-path="none"'); });
        const num = String(Math.floor(R() * 99) + 1).padStart(2, '0');
        out.push(`<text x="100" y="152" text-anchor="middle" font-family="Impact,Arial Black,sans-serif" font-size="34" fill="${H(fabricTrimFor(col))}" stroke="#000" stroke-opacity=".5" stroke-width=".8">${num}</text>`);
      }
      if (cut.top === 'tank') stroke('M80,72L87,72', mul(col, 0.7), 0.8);
    }
    function fabricTrimFor(col) { return trimIsMetal ? (lum(col) < 0.3 ? [0.86, 0.84, 0.8] : [0.08, 0.08, 0.09]) : C.trim; }

    // ------------------------------------------------ WAIST KIT
    function waist() {
      const bl = [0.07, 0.065, 0.065];
      if (acc.has('belt') || acc.has('studded_belt') || acc.has('belt_chain')) {
        rect(70, 194, 60, 7, bl, LINE);
        rect(95, 193.5, 9, 8, 'none', ` stroke="${H(C.accent)}" stroke-width="1.6"`);
        if (acc.has('studded_belt')) for (let x = 73; x < 128; x += 5) if (x < 93 || x > 106) { circ(x, 197.5, 1.4, C.accent); if (!flat) circ(x - 0.4, 197, 0.5, '#fff', ' fill-opacity=".7"'); }
        if (acc.has('belt_chain')) { stroke('M78,200Q92,244 112,206', mul(C.accent, 0.6), 2.6); stroke('M78,200Q92,244 112,206', C.accent, 1.8, ' stroke-dasharray="2.2 1"'); }
      }
      if (acc.has('bullet_belt')) {
        stroke('M68,192L132,216', bl, 7);
        for (let i = 0; i < 12; i++) { const x = 70 + i * 5.2, y = 192.5 + i * 1.95; out.push(`<rect x="${n1(x)}" y="${n1(y - 6)}" width="2.6" height="8" rx="1.2" fill="${H(C.accent)}" transform="rotate(20 ${n1(x)} ${n1(y)})"${LINE}/>`); }
      }
    }

    // ------------------------------------------------ OUTER
    function outer() {
      if (!hasOuter) return;
      const col = C.outer, m = mat.outer;
      if (O.cape) return; // front panels go on after the body kit
      const sleeves = [];
      const ws = O.sl;
      const armLen = O.puffer ? [[67, 86], [58, 160], [53.5, 232]] : ARM;
      if (!O.noSleeves) both((mm) => sleeves.push(limb(mm ? mirAll(armLen) : armLen, ws)));
      let panels;
      if (O.puffer) {
        const hy = O.hem[1];
        const sideX = (y) => (y < 118 ? 52 + (y - 88) * 0.13 : 56 + (O.hem[0] - 56) * ((y - 118) / (hy - 118)));
        const left = [[100, 86], [88, 84, 1], [52, 88]];
        for (let y = 100; y < hy - 6; y += 11) { const bulge = ((y - 100) / 11) % 2 === 0; left.push([sideX(y) - (bulge ? 4 : 0), y, bulge ? 1 : 0]); }
        left.push([O.hem[0], hy], [100, hy + 2]);
        panels = [symm(left)];
      } else if (O.closed) {
        panels = [symm([[100, O.neck[1] + (O.stand ? 0 : 6)], [O.neck[0], O.neck[1], 1], O.sh, [O.ap[0], O.ap[1], 1], [O.wst[0], O.wst[1], 1], O.hem, [100, O.hem[1]]])];
      } else {
        const lp = [[O.neck[0], O.neck[1]], O.sh, [O.ap[0], O.ap[1], 1], [O.wst[0], O.wst[1], 1], O.hem, [100 - O.g1, O.hem[1]], [100 - O.g0, O.brk], [100 - O.g0 * 0.6, O.neck[1] + 10]];
        panels = [sp(lp), sp(mirAll(lp))];
      }
      const sleeveCol = O.sleevesTrim ? fabricTrim : col;
      if (O.sleevesTrim) { paint(sleeves, sleeveCol, 'leather', 'outer'); paint(panels, col, m, 'outer', { fur: O.fur }); }
      else paint(sleeves.concat(panels), col, m, 'outer', { fur: O.fur });
      if (flat) return;
      const dk = mul(col, 0.72), lt = lift(col, 0.08);
      // puffer baffles and collar
      if (O.puffer) {
        const hy = O.hem[1];
        for (let y = 111; y < hy - 4; y += 22) { stroke(`M56,${y}Q100,${y + 4} 144,${y}`, '#000', 1.3, ' stroke-opacity=".5"'); stroke(`M58,${y + 2.5}Q100,${y + 6.5} 142,${y + 2.5}`, '#fff', 0.8, ' stroke-opacity=".12"'); }
        both((mm) => { for (const t of [0.25, 0.5, 0.75]) { const p = along(mm ? mirAll(armLen) : armLen, t); stroke(`M${n1(p[0] - 16)},${n1(p[1] + (mm ? 2 : -2))}L${n1(p[0] + 16)},${n1(p[1] + (mm ? -2 : 2))}`, '#000', 1.1, ' stroke-opacity=".45"'); } });
        stroke(`M100,86V${hy}`, C.accent, 1.2);
        const collar = sp([[85, 58], [115, 58], [119, 88, 1], [100, 92], [81, 88, 1]]);
        paint([collar], col, m, null);
        stroke('M84,73Q100,77 116,73', '#000', 1, ' stroke-opacity=".45"');
      }
      if (O.rib || O.ribHem) { rect(O.hem[0] + 1, O.hem[1] - 8, 98 - O.hem[0] - (O.g1 || 0), 8, dk, LINE); rect(100 + (O.g1 || 0) + 1, O.hem[1] - 8, 98 - O.hem[0] - (O.g1 || 0), 8, dk, LINE); }
      if (O.rib) both((mm) => path(sp((mm ? mirAll : (p) => p)([[91, 73], [100 - O.g0, 80], [100 - O.g0, 90], [88, 78]])), dk, LINE));
      if (O.ribCuff) both((mm) => { const w = along(mm ? ARM_R : ARM, 0.95); rect(w[0] - ws[2], w[1] - 4, ws[2] * 2, 8, mul(sleeveCol, 0.72), LINE); });
      if (O.varsity || O.sleevesTrim) { for (const y of [O.hem[1] - 6, O.hem[1] - 3]) stroke(`M${O.hem[0] + 2},${y}H${100 - O.g1 - 1}M${100 + O.g1 + 1},${y}H${W - O.hem[0] - 2}`, C.accent, 0.9); }
      if (O.lining) both((mm) => stroke(`M${X(100 - O.g1 + 1, mm)},${O.hem[1] - 9}L${X(100 - O.g0 + 1, mm)},${O.brk}`, C.trim, 1.6));
      if (O.slPocket) { const p = along(ARM, 0.25); rect(p[0] - 6, p[1] - 4, 11, 13, dk, LINE); stroke(`M${n1(p[0] - 4)},${n1(p[1] - 1)}h7`, C.accent, 0.8); }
      if (O.collar === 'shirt') both((mm) => path(sp((mm ? mirAll : (p) => p)([[O.neck[0] + 1, O.neck[1] - 2], [O.neck[0] - 12, O.neck[1] + 8], [O.neck[0] - 3, O.neck[1] + 22], [99, O.neck[1] + 7]])), lt, LINE));
      if (O.collar === 'shawl') both((mm) => paint([sp((mm ? mirAll : (p) => p)([[91, 68], [66, 84, 1], [76, 116, 1], [100 - O.g0 + 1, O.brk + 12], [96, 92, 1]]))], lift(col, 0.06), 'fur', null, { fur: 1 }));
      if (O.lapel) {
        const big = O.lapel === 'biker' ? 21 : O.lapel === 'wide' ? 20 : 15;
        both((mm) => {
          const lap = sp((mm ? mirAll : (p) => p)([[O.neck[0] + 1, O.neck[1]], [O.neck[0] - big, O.neck[1] + big * 0.9], [O.neck[0] - big + 4, O.neck[1] + big * 0.9 + 6], [100 - (O.g0 || 0) - 1, O.closed ? O.neck[1] + 46 : O.brk], [100 - (O.g0 || 0) * 0.6, O.neck[1] + 10]]));
          path(lap, lt, LINE); if (!flat) { for (const id of MAT_OV[m] || []) path(lap, `url(#${id})`); }
          if (O.lapel === 'biker') { circ(X(O.neck[0] - big + 2, mm), O.neck[1] + big * 0.9 + 2, 1.3, C.accent); }
        });
      }
      if (O.lapel === 'biker') { stroke(`M${100 - O.g0 - 1},${O.brk + 2}L${100 - O.g1 + 1},${O.hem[1] - 9}`, C.accent, 1.2, ' stroke-dasharray="1.2 .8"'); }
      if (O.belt) { rect(O.hem[0] + 1, O.hem[1] - 9, 99 - O.hem[0] - O.g1, 7, dk, LINE); rect(O.hem[0] + 12, O.hem[1] - 9.5, 7, 8, 'none', ` stroke="${H(C.accent)}" stroke-width="1.3"`); rect(100 + O.g1, O.hem[1] - 9, 99 - O.hem[0] - O.g1, 7, dk, LINE); }
      if (O.epa) both((mm) => stroke(`M${X(O.sh[0] + 3, mm)},${O.sh[1] + 1}L${X(O.neck[0] - 4, mm)},${O.neck[1] + 4}`, dk, 3.2));
      if (O.closed && O.zip) stroke(`M100,${O.neck[1] + (O.stand ? 0 : 6)}V${O.hem[1]}`, C.accent, 1.3, ' stroke-dasharray="1.6 .8"');
      if (O.stand) path(sp([[88, 62], [112, 62], [113, 74], [87, 74]]), col, LINE);
      if (O.stripe) both((mm) => { const e = limbEdges(mm ? ARM_R : ARM, ws)[mm ? 1 : 0]; stroke(sp(e, false), fabricTrim, 2.2); });
      if (O.placket) { stroke(`M100,${O.neck[1] + 6}V${O.hem[1]}`, '#000', 0.8, ' stroke-opacity=".5"'); for (let y = 92; y < O.hem[1] - 4; y += 17) circ(102.5, y, 1.4, C.accent, LINE); }
      if (O.chest) both((mm) => { rect(X(78, mm) - (mm ? 14 : 0), 102, 14, 14, lt, LINE); path(sp((mm ? mirAll : (p) => p)([[78, 100], [92, 100], [92, 106], [85, 109], [78, 106]])), dk, LINE); });
      if (O.yoke) stroke(`M${O.sh[0] + 2},96Q100,104 ${W - O.sh[0] - 2},96`, [0.78, 0.6, 0.32], 0.6, ' stroke-dasharray="1.4 1"');
      if (O.db) { for (const y of [96, 118, 140]) { circ(90, y, 1.7, C.accent, LINE); circ(110, y, 1.7, C.accent, LINE); } path(sp([[104, 76], [126, 86], [124, 100], [104, 92]]), lt, LINE); }
      if (O.beltW) { const y = O.wst[1] - 5; rect(O.wst[0] - 1, y, W - 2 * O.wst[0] + 2, 9, dk, LINE); rect(96, y - 1, 9, 11, 'none', ` stroke="${H(C.accent)}" stroke-width="1.4"`); stroke(`M105,${y + 5}q12,6 10,28`, dk, 4); }
      if (O.split) { stroke(`M100,${O.wst[1] + 4}L${100 - O.split},${O.hem[1]}`, '#000', 0.9, ' stroke-opacity=".6"'); path(sp([[100, O.wst[1] + 4], [100 + O.split, O.hem[1]], [100 - O.split, O.hem[1]]]), mul(C.top, 0.9)); paint([sp([[100, O.wst[1] + 4], [100 + O.split + 1, O.hem[1]], [100 - O.split - 1, O.hem[1]]])], C.bottom, mat.bottom, null, { noPat: 1 }); }
      if (O.button) circ(100 - O.g0 + 1, O.button, 1.8, C.accent, LINE);
      if (O.snaps) for (let y = 98; y < O.hem[1] - 10; y += 16) circ(100 - O.g0 - 2, y, 1.4, C.accent, LINE);
      if (O.letter) out.push(`<text x="80" y="134" text-anchor="middle" font-family="Georgia,serif" font-weight="bold" font-size="20" fill="${H(fabricTrim)}" stroke="${H(C.accent)}" stroke-width=".8">${esc((f.name || 'D')[0])}</text>`);
      if (O.pockets4) { both((mm) => { rect(X(72, mm) - (mm ? 16 : 0), 214, 16, 20, lt, LINE); rect(X(76, mm) - (mm ? 12 : 0), 110, 12, 12, lt, LINE); }); stroke(`M${O.wst[0]},${O.wst[1]}Q100,${O.wst[1] + 4} ${W - O.wst[0]},${O.wst[1]}`, '#000', 1, ' stroke-opacity=".45"'); }
      if (O.hoodDown) path(sp([[78, 86], [100, 64, 1], [122, 86], [100, 78, 1]]), mul(col, 0.85), LINE);
      if (O.trimFur) {
        both((mm) => paint([sp((mm ? mirAll : (p) => p)([[92, 70], [70, 86, 1], [86, 118, 1], [100 - O.g0, O.brk + 4], [96, 90, 1]]))], fabricTrim, 'fur', null, { fur: 1 }));
        both((mm) => { const w = along(mm ? ARM_R : ARM, 0.93); paint([`M${n1(w[0] - ws[2] - 1)},${n1(w[1] - 5)}h${n1(ws[2] * 2 + 2)}v10h${n1(-ws[2] * 2 - 2)}z`], fabricTrim, 'fur', null, { fur: 1 }); });
        paint([`M${O.hem[0]},${O.hem[1] - 7}H${100 - O.g1}V${O.hem[1] + 1}H${O.hem[0]}Z`, `M${100 + O.g1},${O.hem[1] - 7}H${W - O.hem[0]}V${O.hem[1] + 1}H${100 + O.g1}Z`], fabricTrim, 'fur', null, { fur: 1 });
      }
      if (O.fur) both((mm) => { const w = along(mm ? ARM_R : ARM, 0.95); circ(w[0], w[1], 0.1, col); });
    }
    function capeFront() {
      if (!O || !O.cape) return;
      const lp = [[88, 74], [60, 80], [42, 200, 1], [28, 382], [66, 388, 1], [76, 250, 1], [80, 130, 1], [87, 86]];
      const panels = [sp(lp), sp(mirAll(lp))];
      paint(panels, C.outer, mat.outer, 'outer');
      if (flat) return;
      both((mm) => stroke(sp((mm ? mirAll : (p) => p)([[66, 388, 1], [76, 250, 1], [80, 130, 1], [87, 86]]), false), C.trim, 2.4));
      both((mm) => stroke(sp((mm ? mirAll : (p) => p)([[54, 160, 1], [46, 260, 1], [42, 370, 1]]), false), '#000', 0.9, ' stroke-opacity=".35"'));
    }

    // ------------------------------------------------ BODY KIT
    function bodyKit() {
      const bl = [0.07, 0.065, 0.065];
      const shoulders = hasOuter && O && !O.cape ? O.sh : [66, 81];
      const neckX = hasOuter && O && O.neck ? O.neck[0] : 91;
      if (acc.has('harness')) {
        const hc = lum(C.outer) < 0.2 && lum(C.top) < 0.2 ? mul(C.accent, 0.35) : bl;
        stroke('M82,80L100,130L118,80M100,130L86,192M100,130L114,192M76,116H124', hc, 3.2);
        circ(100, 130, 3.4, 'none', ` stroke="${H(C.accent)}" stroke-width="1.6"`);
        for (const [x, y] of [[76, 116], [124, 116]]) rect(x - 2.5, y - 3, 5, 6, 'none', ` stroke="${H(C.accent)}" stroke-width="1"`);
      }
      if (acc.has('studs')) {
        both((mm) => {
          for (let i = 0; i <= 5; i++) { const p = lerp([neckX - 2, 78], [shoulders[0] + 3, shoulders[1] + 3], i / 5); circ(X(p[0], mm), p[1], 1.5, C.accent); if (!flat) circ(X(p[0], mm) - 0.4, p[1] - 0.5, 0.55, '#fff', ' fill-opacity=".75"'); }
          if (hasOuter && O && !O.closed && !O.puffer && !O.cape && O.g1 !== undefined) for (let i = 1; i <= 6; i++) { const p = lerp([100 - O.g0 - 3, O.brk], [100 - O.g1 - 3, O.hem[1] - 12], i / 6); circ(X(p[0], mm), p[1], 1.3, C.accent); }
        });
      }
      if (acc.has('spikes')) both((mm) => { for (let i = 0; i < 5; i++) { const p = lerp([neckX - 6, 79], [shoulders[0] + 4, shoulders[1] + 2], i / 4); path(`M${n1(X(p[0] - 2.6, mm))},${n1(p[1] + 1)}L${n1(X(p[0], mm))},${n1(p[1] - 7)}L${n1(X(p[0] + 2.6, mm))},${n1(p[1] + 1)}Z`, C.accent, LINE); } });
      if (acc.has('patches')) {
        for (let i = 0; i < 4; i++) {
          const spots = [[76, 128], [118, 150], [84, 168], [58, 130]];
          const [x, y] = spots[i]; const w = 9 + R() * 6, h = 7 + R() * 6;
          rect(x - w / 2, y - h / 2, w, h, i % 2 ? fabricTrim : mul(fabricTrim, 0.6), ` stroke="${H(lift(fabricTrim, 0.4))}" stroke-width=".5" stroke-dasharray="1 .8" transform="rotate(${Math.round(R() * 16 - 8)} ${x} ${y})"`);
          if (i % 2 === 0) stroke(`M${n1(x)},${n1(y - h * 0.3)}v${n1(h * 0.6)}M${n1(x - w * 0.2)},${n1(y - h * 0.05)}h${n1(w * 0.4)}`, i % 2 ? '#000' : lift(fabricTrim, 0.6), 0.9);
        }
      }
      if (acc.has('safety_pins')) for (let i = 0; i < 6; i++) { const x = 70 + R() * 60, y = 90 + R() * 90; stroke(`M${n1(x)},${n1(y)}l4,-2.6`, C.accent, 0.9); circ(x, y, 0.8, C.accent); }
      if (acc.has('sling_bag')) {
        const bc = trimIsMetal ? [0.08, 0.08, 0.09] : C.trim;
        stroke('M124,80L76,190', mul(bc, 0.8), 4); stroke('M124,80L76,190', '#000', 0.5, ' stroke-opacity=".5"');
        path(sp([[60, 182], [92, 182], [94, 196, 1], [90, 208], [62, 208], [58, 196, 1]]), bc, LINE);
        rect(72, 186, 9, 5, C.accent, LINE); stroke('M60,196H94', '#000', 0.6, ' stroke-opacity=".4"');
      }
      if (acc.has('backpack')) { both((mm) => stroke(`M${X(80, mm)},80Q${X(76, mm)},140 ${X(76, mm)},186`, mul(fabricTrim, 0.7), 4.5)); stroke('M78,132H122', mul(fabricTrim, 0.7), 2.2); rect(97, 129.5, 6, 5, C.accent, LINE); }
      if (acc.has('holster')) { stroke('M120,240Q130,244 140,240M121,262Q130,266 139,262', bl, 2.5); path(sp([[122, 236], [138, 236], [137, 282, 1], [130, 288], [123, 282, 1]]), bl, LINE); rect(124, 232, 9, 7, mul(C.accent, 0.5), LINE); }
      if (acc.has('knee_pads')) both((mm) => { const kx = X(LEG_CX, mm) - 8; rect(kx, 282, 16, 20, [0.11, 0.11, 0.12], LINE + ' rx="5"'); if (!flat) rect(kx + 3, 285, 10, 3, '#fff', ' fill-opacity=".15" rx="1.5"'); });
      if (acc.has('leg_straps')) { both((mm) => { stroke(`M${X(LEG_CX - 15, mm)},250Q${X(LEG_CX, mm)},254 ${X(LEG_CX + 14, mm)},250`, bl, 3); rect(X(LEG_CX - 3, mm) - 2, 248, 5, 5, C.accent, LINE); }); stroke(`M${LEG_CX + 5},272Q100,279 ${W - LEG_CX - 5},272`, bl, 1.5); both((mm) => rect(X(LEG_CX + 3, mm) - 2, 269.5, 4.5, 4.5, C.accent, LINE)); }
    }

    // ------------------------------------------------ NECK KIT
    function neckKit() {
      const A = C.accent, top = hasOuter && O && O.puffer ? 82 : 74;
      const chainArc = (dip, w, x0 = 90) => { const d = `M${x0},${top}Q100,${2 * dip - top} ${W - x0},${top}`; stroke(d, mul(A, 0.45), w + 0.9); stroke(d, A, w, ' stroke-dasharray="2.2 .9"'); };
      if (acc.has('choker')) { stroke('M92,64Q100,67 108,64', [0.06, 0.06, 0.06], 3.2); circ(100, 68.5, 2.4, 'none', ` stroke="${H(A)}" stroke-width="1.2"`); }
      if (acc.has('spiked_collar')) { stroke('M91,63Q100,67 109,63', [0.06, 0.06, 0.06], 4.6); for (let i = 0; i < 5; i++) { const x = 92 + i * 4; path(`M${x - 1.5},${n1(64.5 + (i === 2 ? 1 : 0.4))}L${x},${n1(59.5 + (i === 2 ? 1 : 0.4))}L${x + 1.5},${n1(64.5 + (i === 2 ? 1 : 0.4))}Z`, A); } }
      if (acc.has('fur_collar')) paint([sp([[70, 88], [76, 70, 1], [100, 64, 1], [124, 70, 1], [130, 88], [112, 82, 1], [100, 84], [88, 82, 1]])], fabricTrim, 'fur', null, { fur: 1 });
      if (acc.has('scarf')) {
        const sc = fabricTrim;
        paint([sp([[86, 68], [114, 68], [116, 84, 1], [100, 88], [84, 84, 1]]), sp([[90, 84], [98, 86], [94, 196], [84, 196]]), sp([[103, 86], [110, 84], [116, 170], [108, 172]])], sc, 'knit', null);
        if (!flat) { for (let x = 85; x <= 93; x += 2) stroke(`M${x},196v5`, sc, 0.8); for (let x = 108; x <= 116; x += 2) stroke(`M${x},172v5`, sc, 0.8); }
      }
      if (acc.has('lanyard')) { stroke('M91,74L98,140M109,74L102,140', fabricTrim, 1.6); rect(92, 140, 16, 21, [0.92, 0.91, 0.88], LINE); rect(92, 144, 16, 5, fabricTrim); rect(95, 152, 10, 1.4, '#444'); rect(95, 155, 7, 1.2, '#444'); }
      if (acc.has('chain')) chainArc(106, 2);
      if (acc.has('double_chain')) { chainArc(104, 1.9); chainArc(122, 2.8, 88); }
      if (acc.has('cross_pendant')) { const dip = acc.has('double_chain') ? 118 : 116; if (!acc.has('chain') && !acc.has('double_chain')) chainArc(dip, 1.4); else stroke(`M92,${top}Q100,${2 * (dip + 2) - top} 108,${top}`, A, 0.9); out.push(`<path d="M100,${dip + 1}v18M94,${dip + 7}h12" stroke="${H(mul(A, 0.4))}" stroke-width="4.4" stroke-linecap="square"/><path d="M100,${dip + 1}v18M94,${dip + 7}h12" stroke="${H(A)}" stroke-width="3" stroke-linecap="square"/>`); if (!flat) circ(100, dip + 7, 1.1, lift(A, 0.6)); }
      if (acc.has('lock_pendant')) { const dip = 114; if (!acc.has('chain') && !acc.has('double_chain')) chainArc(dip, 1.5); stroke(`M96.5,${dip + 3}a3.5,4 0 0 1 7,0`, A, 1.4); rect(94, dip + 3, 12, 10, A, LINE + ' rx="1.5"'); circ(100, dip + 8, 1.2, mul(A, 0.3)); }
      if (acc.has('rosary')) {
        const p0 = [89, top], p2 = [111, top], c = [100, 2 * 160 - top];
        for (let i = 1; i < 26; i++) { const q = quadPt(p0, c, p2, i / 26); circ(q[0], q[1], 1.25, trimIsMetal ? [0.1, 0.08, 0.08] : C.trim, ` stroke="${H(A)}" stroke-width=".35"`); }
        stroke('M100,161v12M96,165h8', A, 1.8);
      }
      if (acc.has('cape_clasp')) { stroke('M86,90Q100,100 114,90', A, 1.2, ' stroke-dasharray="1.6 .8"'); circ(86, 89, 3.4, A, LINE); circ(114, 89, 3.4, A, LINE); if (!flat) { circ(86, 89, 1.3, C.trim); circ(114, 89, 1.3, C.trim); } }
    }

    // ------------------------------------------------ HANDS
    function hands() {
      if (O && O.cape && !acc.has('gloves') && !acc.has('rings') && !acc.has('wrist_cuffs')) return; // hidden inside the cape
      both((mm) => {
        const w = (mm ? ARM_R : ARM)[2];
        const hx = w[0] + (mm ? 1 : -1), hy = w[1] + 14;
        const gl = acc.has('gloves'), fg = acc.has('fingerless_gloves');
        const gc = lum(C.shoes) < 0.3 ? C.shoes : [0.07, 0.07, 0.08];
        out.push(`<ellipse cx="${n1(hx)}" cy="${n1(hy)}" rx="6.2" ry="10" fill="${gl ? H(gc) : 'url(#plasL)'}"${LINE}/>`);
        if (fg) out.push(`<path d="M${n1(hx - 6.2)},${n1(hy - 2)}a6.2,10 0 0 1 12.4,0v2h-12.4z" fill="${H(gc)}"/>`);
        if (gl && !flat) stroke(`M${n1(hx - 3)},${n1(hy - 4)}q1,5 0,9`, '#fff', 0.7, ' stroke-opacity=".2"');
        if (acc.has('rings')) { circ(hx + (mm ? 2 : -2), hy + 4, 1.4, C.accent, LINE); circ(hx + (mm ? -1 : 1), hy + 6, 1.2, C.accent, LINE); }
        if (acc.has('wrist_cuffs')) { rect(hx - 6.5, hy - 12, 13, 4.5, C.accent, LINE + ' rx="1"'); if (!flat) rect(hx - 5, hy - 11.2, 10, 1, '#fff', ' fill-opacity=".5"'); }
      });
    }

    // ------------------------------------------------ HEAD + FACE KIT
    function headKit() {
      const hw = HEADWEAR.find((h) => acc.has(h));
      const fc = FACE.find((h) => acc.has(h));
      const hc = trimIsMetal ? (hasOuter ? C.outer : C.top) : C.trim;
      const A = C.accent;
      if (hw === 'hood_up') {
        const hcol = cut.outer === 'zip_hoodie' || cut.outer === 'parka' || cut.outer === 'cape' ? C.outer : cut.top === 'hoodie' ? C.top : hasOuter ? C.outer : C.top;
        const pointed = cut.outer === 'cape';
        const hood = sp([[76, 86], [73, 44, 1], [82, 18, 1], [100, pointed ? 0 : 12, pointed ? 0 : 1], [118, 18, 1], [127, 44, 1], [124, 86], [100, 74, 1]]);
        paint([hood], hcol, hasOuter ? mat.outer : mat.top, null);
        out.push(`<ellipse cx="100" cy="42" rx="11.2" ry="14.6" fill="url(#plas)"${LINE}/>`);
        if (!flat) out.push('<ellipse cx="100" cy="36" rx="11.2" ry="9" fill="#000" fill-opacity=".4"/>');
        if (cut.outer === 'parka') paint([sp([[86, 30], [100, 24, 1], [114, 30], [116, 50, 1], [111, 60], [100, 64, 1], [89, 60], [84, 50, 1]]) + 'M89,42a11,13 0 1,0 22,0a11,13 0 1,0 -22,0'], fabricTrim, 'fur', null, { fur: 1 });
      } else if (hw === 'beanie') {
        const d = sp([[84, 34], [85, 22, 1], [100, 14, 1], [115, 22, 1], [116, 34]]);
        paint([d], hc, 'knit', null); rect(84.5, 28, 31, 7.5, mul(hc, 0.82), LINE + ' rx="2"'); if (!flat) path(`M84.5,28h31v7.5h-31z`, 'url(#rib)');
      } else if (hw === 'balaclava' || hw === 'ski_mask') {
        const d = sp([[100, 18], [114, 23, 1], [116, 44, 1], [111, 60, 1], [110, 78], [90, 78], [89, 60, 1], [84, 44, 1], [86, 23, 1]]);
        paint([d], hc, 'knit', null);
        if (hw === 'balaclava') out.push(`<rect x="88" y="34" width="24" height="10" rx="5" fill="url(#plas)"${LINE}/>`);
        else { for (const cx of [94, 106]) out.push(`<circle cx="${cx}" cy="39" r="4" fill="url(#plas)" stroke="${H(A)}" stroke-width="1.3"/>`); out.push(`<ellipse cx="100" cy="50" rx="4" ry="2.4" fill="url(#plas)" stroke="${H(A)}" stroke-width="1.2"/>`); }
      } else if (hw === 'cap') {
        paint([sp([[85, 32], [86, 20, 1], [100, 13, 1], [114, 20, 1], [115, 32]])], hc, 'cotton', null);
        out.push(`<ellipse cx="100" cy="31.5" rx="17" ry="4.2" fill="${H(mul(hc, 0.8))}"${LINE}/>`);
        circ(100, 14, 1.4, mul(hc, 0.7));
      } else if (hw === 'bucket_hat') {
        paint([sp([[86, 30], [88, 16, 1], [100, 13, 1], [112, 16, 1], [114, 30]]), sp([[86, 27], [114, 27], [124, 37], [76, 37]])], hc, 'canvas', null);
      } else if (hw === 'durag') {
        paint([sp([[85, 34], [86, 21, 1], [100, 15, 1], [114, 21, 1], [115, 34], [100, 31, 1]])], hc, 'satin', null);
        stroke('M85,31Q100,26 115,31', mul(hc, 0.7), 1.4);
      } else if (hw === 'wide_hat') {
        paint([sp([[84, 26], [86, 6, 1], [100, 3, 1], [114, 6, 1], [116, 26]])], hc, 'wool', null);
        rect(84.5, 19, 31, 4, mul(hc, 0.6));
        out.push(`<ellipse cx="100" cy="26" rx="36" ry="5.5" fill="${H(hc)}"${LINE}/>`);
        if (!flat) out.push('<ellipse cx="100" cy="27.5" rx="34" ry="3.5" fill="#000" fill-opacity=".3"/>');
      } else if (hw === 'crown_thorns') {
        let d = 'M84,28'; for (let i = 0; i <= 8; i++) { const x = 84 + i * 4; d += `L${x + 2},${i % 2 ? 19 : 22}L${x + 4},28`; }
        stroke(d, mul(A, 0.5), 2.2); stroke(d, A, 1.2); stroke('M84,28Q100,33 116,28', A, 1.8);
      } else if (hw === 'headphones') {
        stroke('M86,40Q84,14 100,13Q116,14 114,40', [0.08, 0.08, 0.09], 3.2);
        for (const cx of [85, 115]) { out.push(`<ellipse cx="${cx}" cy="42" rx="5.5" ry="8" fill="#141416"${LINE}/>`); circ(cx, 42, 2.6, 'none', ` stroke="${H(A)}" stroke-width="1.1"`); }
      }
      if (hw === 'veil') {
        const vc = trimIsMetal ? [0.06, 0.06, 0.07] : C.trim;
        out.push(`<path d="M86,22Q100,12 114,22L124,74Q100,80 76,74Z" fill="${H(vc)}" fill-opacity=".5"${LINE}/>`);
        if (!flat) { defs.push(`<pattern id="veilP" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.2" fill="none" stroke="${H(vc)}" stroke-width=".6"/></pattern>`); out.push('<path d="M86,22Q100,12 114,22L124,74Q100,80 76,74Z" fill="url(#veilP)"/>'); }
        path('M90,18Q100,10 110,18L108,22Q100,16 92,22Z', A, LINE);
      }
      // face
      if (fc === 'shades') {
        const style = Math.floor(R() * 3);
        const lens = (cx) => style === 0 ? `<rect x="${cx - 6}" y="34" width="12" height="7" rx="2"` : style === 1 ? `<ellipse cx="${cx}" cy="37.5" rx="6.2" ry="4.2"` : `<path d="M${cx - 6.5},34H${cx + 6.5}L${cx + 5},41H${cx - 5}Z"`;
        for (const cx of [93.5, 106.5]) { out.push(`${lens(cx)} fill="#08080a" stroke="${H(A)}" stroke-width=".9"/>`); if (!flat) out.push(`${lens(cx)} fill="url(#lensG)"/>`); }
        stroke('M99.5,36.5H100.5', A, 1);
      } else if (fc === 'visor_shades') {
        const d = 'M84,33Q100,29 116,33L115,41Q100,46 85,41Z';
        out.push(`<path d="${d}" fill="#0a0a0d" stroke="${H(A)}" stroke-width=".9"/>`);
        if (!flat) { out.push(`<path d="${d}" fill="url(#lensG)"/>`); stroke('M88,35.5Q100,32.5 112,35.5', A, 0.7, ' stroke-opacity=".7"'); }
      } else if (fc === 'gas_mask') {
        out.push(`<path d="M84,28Q100,22 116,28L118,46Q113,62 100,64Q87,62 82,46Z" fill="#17181a"${LINE}/>`);
        for (const cx of [93, 107]) { out.push(`<circle cx="${cx}" cy="37" r="5" fill="${H(mix(C.trim, [0.1, 0.1, 0.1], 0.5))}" stroke="${H(A)}" stroke-width="1.3"/>`); if (!flat) circ(cx - 1.5, 35.5, 1.6, '#fff', ' fill-opacity=".45"'); }
        out.push(`<rect x="93" y="52" width="14" height="13" rx="3" fill="#232427" stroke="${H(A)}" stroke-width="1"/>`);
        for (let y = 55; y < 64; y += 3) stroke(`M95,${y}H105`, A, 0.6, ' stroke-opacity=".7"');
        stroke('M84,34L76,30M116,34L124,30', '#111', 2);
      } else if (fc === 'respirator') {
        out.push(`<path d="M88,44Q100,38 112,44L111,55Q100,64 89,55Z" fill="#1a1b1d"${LINE}/>`);
        for (const cx of [87, 113]) { circ(cx, 52, 5.2, fabricTrimFor([0.1, 0.1, 0.1]), LINE); circ(cx, 52, 2.6, '#000', ' fill-opacity=".35"'); }
        stroke('M88,46L84,40M112,46L116,40', '#111', 1.4);
      } else if (fc === 'bandana') {
        const bc = trimIsMetal ? [0.55, 0.06, 0.08] : C.trim;
        out.push(`<path d="M83,42Q100,46 117,42L100,72Z" fill="${H(bc)}"${LINE}/>`);
        if (!flat) for (let i = 0; i < 9; i++) circ(90 + R() * 20, 46 + R() * 12, 0.8, '#fff', ' fill-opacity=".7"');
      } else if (fc === 'goggles') {
        stroke('M84,26Q100,30 116,26', [0.08, 0.08, 0.08], 3);
        for (const cx of [93, 107]) { out.push(`<circle cx="${cx}" cy="26" r="5.3" fill="${H(mix(C.trim, [0.2, 0.2, 0.2], 0.3))}" stroke="${H(A)}" stroke-width="1.6"/>`); if (!flat) circ(cx - 1.6, 24.4, 1.6, '#fff', ' fill-opacity=".5"'); }
      }
    }

    // ------------------------------------------------ assemble
    if (!tucked) shoes();
    pants();
    if (tucked) shoes();
    overBottoms();
    top();
    waist();
    outer();
    bodyKit();
    capeFront();
    neckKit();
    hands();
    headKit();

    const plinth = `<path d="M52,393L148,393L158,401L42,401Z" fill="url(#stoneTop)"/><rect x="42" y="401" width="116" height="17" fill="url(#stone)"/><path d="M42,401H158" stroke="#fff" stroke-opacity=".12"/><ellipse cx="100" cy="394" rx="38" ry="4" fill="#000" fill-opacity=".55"/>`;
    const vb = opt.viewBox || '0 0 200 420';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${opt.w || 200}" height="${opt.h || 420}"><defs>${DEFS}${defs.join('')}</defs>${opt.noPlinth ? '' : plinth}${back.join('')}${out.join('')}</svg>`;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  root.FitPlate = { fitSVG, hex, lum, mix, mul, lift };
})(typeof window !== 'undefined' ? window : globalThis);
