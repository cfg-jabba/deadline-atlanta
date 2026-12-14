/* DEADLINE: ATLANTA · dress a rider in a museum fit.
   One algorithm, two users: the museum's 3D vitrine (this file, as a classic script) and the game (build.py copies the
   block between the @dress markers into game/src/cosmetics.js as ES exports). So the museum shows exactly what the game
   paints.

   mesh  = { n, P: Float32Array(n*3) metres (+X forward, +Y up, feet at 0), col: Uint8Array(n*4) rgba }  (a loaded .dzm)
   roles = riderRoles(mesh, { neckY })   once per rider mesh (any animation frame of that rider)
   rgba  = dressColors(mesh, roles, fit) a new Uint8Array(n*4) to upload instead of mesh.col (alpha = material id, kept)
   gloss = dressGloss(mesh, roles, fit)  optional Float32Array(n) 0-1 shine per vertex (leather, patent, latex, nylon)

   How it works (non-indexed triangles, classified per triangle so every face is one material, PS2-era faceted):
   - the rider's own vertex colours are clustered (k-means, 8) into its materials; a skin-coloured cluster that reaches the
     face is kept as skin (face, hands, bare arms); everything above the neck is kept (hair, helmets, goggles);
   - below the neck, height and side offset give the role, scaled to the rider's own neck height: shoes, legs, torso,
     sleeves, the front strip (where a top shows under an open outer) and the waistband;
   - the fit's cut changes the map: long coats run down over the legs to their hem, capes and vests leave the top's
     sleeves showing, cropped jackets show the top at the waist, closed jackets hide the front strip;
   - each vertex keeps its material's shading (its brightness relative to its cluster), so folds and seams survive;
   - patterns become faceted: stripes by position, prints as a chest panel, camo/leopard/patchwork as per-face speckle. */
(function (root) {
  'use strict';
  // @dress-begin
  const DRESS = {
    SKIN: (r, g, b) => r > g && g >= b && r - b > 0.1 && r - b < 0.52 && r > 0.28,
    OPEN: { biker: 1, bomber: 1, flight: 1, cropped: 1, blazer: 1, coat: 1, duster: 1, fur_coat: 1, shearling: 1, varsity: 1, zip_hoodie: 1, cape: 1 },
    HEM: { coat: 0.3, trench: 0.3, duster: 0.1, fur_coat: 0.34, puffer_long: 0.32, parka: 0.42, cape: 0.1 }, // hem height / neck
    GLOSS: { leather: 0.55, patent: 0.95, latex: 0.95, satin: 0.6, nylon: 0.4, waxed_denim: 0.35, velvet: 0.15, mesh: 0.1 },
    ROLE: { KEEP: 0, SHOES: 1, LEGS: 2, TORSO: 3, ARM: 4, FRONT: 5, WAIST: 6 },
  };
  function riderRoles(mesh, opts) {
    opts = opts || {};
    const n = mesh.n, P = mesh.P, C = mesh.col, K = 8;
    let top = 0; for (let i = 0; i < n; i++) if (P[i * 3 + 1] > top) top = P[i * 3 + 1];
    const neck = opts.neckY || top * 0.8, s = neck / 1.5;
    // materials: k-means on vertex colour, seeded at luminance quantiles (deterministic)
    const lumv = new Float32Array(n);
    for (let i = 0; i < n; i++) lumv[i] = (0.299 * C[i * 4] + 0.587 * C[i * 4 + 1] + 0.114 * C[i * 4 + 2]) / 255;
    const ord = Array.from({ length: n }, (_, i) => i).sort((a, b) => lumv[a] - lumv[b]);
    let cent = []; for (let k = 0; k < K; k++) { const i = ord[Math.floor(((k + 0.5) / K) * n)]; cent.push([C[i * 4] / 255, C[i * 4 + 1] / 255, C[i * 4 + 2] / 255]); }
    const asg = new Uint8Array(n);
    for (let it = 0; it < 8; it++) {
      const sum = Array.from({ length: K }, () => [0, 0, 0, 0]);
      for (let i = 0; i < n; i++) {
        const r = C[i * 4] / 255, g = C[i * 4 + 1] / 255, b = C[i * 4 + 2] / 255; let best = 0, bd = 1e9;
        for (let k = 0; k < K; k++) { const c = cent[k], d = (r - c[0]) * (r - c[0]) + (g - c[1]) * (g - c[1]) + (b - c[2]) * (b - c[2]); if (d < bd) { bd = d; best = k; } }
        asg[i] = best; const q = sum[best]; q[0] += r; q[1] += g; q[2] += b; q[3]++;
      }
      cent = cent.map((c, k) => (sum[k][3] ? [sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3]] : c));
    }
    // a skin cluster must reach the face
    const cnt = new Float32Array(K), face = new Float32Array(K);
    for (let i = 0; i < n; i++) { cnt[asg[i]]++; if (P[i * 3 + 1] > neck * 0.95) face[asg[i]]++; }
    const skin = cent.map((c, k) => DRESS.SKIN(c[0], c[1], c[2]) && cnt[k] > 0 && face[k] / cnt[k] > 0.12);
    const clum = cent.map((c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]);
    const role = new Uint8Array(n), shade = new Float32Array(n), R = DRESS.ROLE;
    for (let t = 0; t < n; t += 3) {
      const x = (P[t * 3] + P[t * 3 + 3] + P[t * 3 + 6]) / 3, y = (P[t * 3 + 1] + P[t * 3 + 4] + P[t * 3 + 7]) / 3, z = Math.abs((P[t * 3 + 2] + P[t * 3 + 5] + P[t * 3 + 8]) / 3);
      const skinTri = skin[asg[t]] && skin[asg[t + 1]] && skin[asg[t + 2]];
      let r;
      if (y >= neck || skinTri) r = R.KEEP;
      else if (y < 0.075 * neck) r = R.SHOES;
      else if (y < 0.42 * neck) r = R.LEGS;
      else if (y < 0.585 * neck) r = z > 0.15 * s ? R.ARM : (y > 0.585 * neck - 0.035 * s ? R.WAIST : R.LEGS);
      else if (z > 0.17 * s) r = R.ARM;
      else if (x > 0.035 * s && z < 0.055 * s) r = R.FRONT;
      else r = R.TORSO;
      for (let k = 0; k < 3; k++) { const i = t + k; role[i] = r; const cl = clum[asg[i]]; shade[i] = cl > 0.03 ? Math.min(1.4, Math.max(0.62, lumv[i] / cl)) : 1; }
    }
    return { n, neck, s, role, shade, y: (i) => P[i * 3 + 1], P };
  }
  function dressPiece(roles, fit, i) {
    // which garment (and colour) a vertex wears: returns [piece, colour]
    const R = DRESS.ROLE, r = roles.role[i], cut = fit.cut || {}, o = cut.outer && cut.outer !== 'none' ? cut.outer : null;
    const y = roles.y(i), neck = roles.neck;
    const outer = o ? fit.outer || fit.top : null;
    if (r === R.KEEP) return null;
    if (r === R.SHOES) return ['shoes', fit.shoes];
    if (r === R.LEGS || r === R.WAIST) {
      if (o && DRESS.HEM[o] && y > DRESS.HEM[o] * neck) {
        const x = roles.P[i * 3];
        if (o === 'cape') return x < 0 ? ['outer', outer] : ['bottom', fit.bottom]; // cape hangs behind the legs
        return ['outer', outer];
      }
      if (r === R.WAIST && (fit.accessories || []).some((a) => /belt/.test(a))) return ['belt', fit.accent];
      return ['bottom', fit.bottom];
    }
    if (!o) return ['top', fit.top];
    if (r === R.ARM) return o === 'cape' || o === 'vest' ? ['top', fit.top] : ['outer', outer];
    if (o === 'cape') return roles.P[i * 3] < 0.02 ? ['outer', outer] : ['top', fit.top];
    if (o === 'cropped' && y < neck * 0.7) return ['top', fit.top];
    if (r === R.FRONT && DRESS.OPEN[o]) return ['top', fit.top];
    return ['outer', outer];
  }
  function dressHash(t) { t = Math.imul(t ^ (t >>> 16), 0x45d9f3b); t = Math.imul(t ^ (t >>> 16), 0x45d9f3b); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; }
  function dressColors(mesh, roles, fit) {
    const n = mesh.n, out = new Uint8Array(mesh.col), P = mesh.P, s = roles.s, neck = roles.neck;
    const pat = fit.pattern && fit.pattern !== 'none' ? fit.pattern : null;
    const on = (piece) => pat && (fit.patternOn === 'all' ? piece !== 'shoes' && piece !== 'belt' : fit.patternOn === piece);
    const trim = fit.trim || fit.accent, acc = fit.accent;
    const stripe = fit.stripe || (fit.patternOn === 'bottom' ? 'side' : 'hoop');
    const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let t = 0; t < n; t += 3) {
      const pc = dressPiece(roles, fit, t); if (!pc) continue;
      const [piece] = pc; let c = pc[1]; if (!c) continue;
      const x = (P[t * 3] + P[t * 3 + 3] + P[t * 3 + 6]) / 3, y = (P[t * 3 + 1] + P[t * 3 + 4] + P[t * 3 + 7]) / 3, zs = (P[t * 3 + 2] + P[t * 3 + 5] + P[t * 3 + 8]) / 3, z = Math.abs(zs);
      const h = dressHash(t / 3 + 7919), arm = roles.role[t] === DRESS.ROLE.ARM;
      let q = 1; // extra shading for quilting
      if (on(piece)) {
        switch (pat) {
          case 'stripes':
            if (stripe === 'hoop') { if (Math.floor(y / (0.075 * s)) % 2) c = trim; }
            else if (stripe === 'chalk') { if (Math.floor((zs + 1) / (0.03 * s)) % 3 === 0) c = mixc(c, trim, 0.55); }
            else if (stripe === 'racing') { if (x > 0.02 * s && ((piece === 'bottom' && z % (0.18 * s) > 0.05 * s && z % (0.18 * s) < 0.09 * s) || (piece !== 'bottom' && z > 0.012 * s && z < 0.05 * s))) c = trim; }
            else if (piece === 'bottom' ? z > 0.115 * s : arm && Math.abs(x) < 0.03 * s) c = trim; // side / sleeve
            else if (stripe === 'side' && piece !== 'bottom' && z > 0.13 * s && z < 0.17 * s) c = trim;
            break;
          case 'graphic': if (piece !== 'bottom' && x > 0.04 * s && z < 0.085 * s && y > neck - 0.36 * s && y < neck - 0.1 * s) c = (h < 0.8 ? trim : c); break;
          case 'flames': if (y < (0.075 + 0.16 + 0.1 * Math.sin(zs * 60 + x * 40)) * neck) c = h < 0.75 ? trim : mixc(trim, [1, 0.9, 0.5], 0.5); break;
          case 'camo': c = h < 0.25 ? trim : h < 0.45 ? mixc(c, trim, 0.5) : h < 0.6 ? mixc(c, [0, 0, 0], 0.4) : c; break;
          case 'leopard': c = h < 0.2 ? mixc(c, trim, 0.75) : h < 0.32 ? mixc(c, trim, 0.35) : c; break;
          case 'snakeskin': c = h < 0.3 ? mixc(c, trim, 0.3) : h < 0.45 ? mixc(c, [0, 0, 0], 0.25) : c; break;
          case 'patchwork': c = h < 0.18 ? trim : h < 0.32 ? mixc(c, [1, 1, 1], 0.18) : h < 0.44 ? mixc(c, [0, 0, 0], 0.35) : c; break;
          case 'plaid': if ((Math.floor(y / (0.06 * s)) + Math.floor((zs + x + 2) / (0.06 * s))) % 2) c = mixc(c, trim, 0.45); break;
          case 'quilted': q = (y / (0.07 * s)) % 1 < 0.22 ? 0.62 : 1.06; break;
          case 'painted': case 'crosses': case 'cobweb': case 'lace': case 'stitched': if (h < 0.12) c = trim; break;
          case 'studs_all': if (h < 0.2) c = acc; break;
          case 'distressed': case 'bleached': if (h < (pat === 'bleached' ? 0.35 : 0.18)) c = mixc(c, [0.9, 0.9, 0.88], pat === 'bleached' ? 0.35 : 0.5); break;
          case 'reflective': { const b = (y / neck) % 0.1; if (b < 0.012) c = [0.88, 0.92, 0.94]; break; }
        }
      }
      if (piece === 'top' || piece === 'outer') { // studs and spikes on the shoulders
        if ((fit.accessories || []).some((a) => a === 'studs' || a === 'spikes') && y > neck - 0.12 * s && z > 0.09 * s && h < 0.3) c = acc;
      }
      for (let k = 0; k < 3; k++) {
        const i = t + k, sh = roles.shade[i] * q;
        out[i * 4] = Math.min(255, Math.max(0, c[0] * sh * 255)); out[i * 4 + 1] = Math.min(255, Math.max(0, c[1] * sh * 255)); out[i * 4 + 2] = Math.min(255, Math.max(0, c[2] * sh * 255));
      }
    }
    return out;
  }
  function dressGloss(mesh, roles, fit) {
    const n = mesh.n, g = new Float32Array(n), mat = fit.mat || {};
    for (let t = 0; t < n; t += 3) {
      const pc = dressPiece(roles, fit, t); if (!pc) continue;
      const m = pc[0] === 'shoes' ? (/boot|square|pointed|creeper/.test((fit.cut || {}).shoes || '') ? 'leather' : null) : pc[0] === 'belt' ? 'leather' : mat[pc[0]];
      const v = DRESS.GLOSS[m] || 0.05; g[t] = g[t + 1] = g[t + 2] = v;
    }
    return g;
  }
  // @dress-end
  root.FitDress = { riderRoles, dressColors, dressGloss, DRESS };
})(typeof window !== 'undefined' ? window : globalThis);
