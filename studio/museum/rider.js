/* DEADLINE: ATLANTA · THE FASHION MUSEUM: "On the rider" view.
   A tiny WebGL2 turntable that loads a real game rider (.dzm from game/assets/models), dresses it in the fit with
   dress.js (the same code the game uses) and lights it like the gallery or like 3AM fire. A "game camera" mode looks
   down from the game's angle at low resolution. The neck kit uses the baked accessory meshes in game/assets/cosmetics.
   Renders only while visible; about 5,000 triangles per rider, so weak laptops are fine. Needs http (fetch). */
(function (root) {
  'use strict';
  const RIDERS = ['dee', 'kenji', 'marcus', 'nadia', 'priya', 'rico', 'tommy'];
  const NECK_KIT = [
    ['chain', /^(chain|double_chain|cross_pendant|rosary|lock_pendant)$/],
    ['studded_collar', /^(spiked_collar|choker)$/],
    ['fur_collar', /^fur_collar$/],
  ];
  const VS = `#version 300 es
in vec3 aPos; in vec4 aCol; in float aGl;
uniform mat4 uVP; uniform vec3 uOff; uniform float uScale;
out vec3 vW; out vec3 vCol; out float vGl; out float vEm;
void main(){ vec3 w = aPos * uScale + uOff; vW = w; vCol = aCol.rgb; vGl = aGl; vEm = (aCol.a > 0.5 && aCol.a < 0.7) ? 1.0 : 0.0; gl_Position = uVP * vec4(w, 1.0); }`;
  const FS = `#version 300 es
precision highp float;
in vec3 vW; in vec3 vCol; in float vGl; in float vEm;
uniform vec3 uEye, uKey, uKeyCol, uFillCol, uRimCol, uAmb; uniform float uShadow;
out vec4 o;
void main(){
  if (uShadow > 0.5) { float r = length(vW.xz) / 0.62; float a = clamp(1.0 - r, 0.0, 1.0); o = vec4(0.0, 0.0, 0.0, a * a * 0.75); return; }
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW))); vec3 V = normalize(uEye - vW); if (dot(N, V) < 0.0) N = -N;
  vec3 L = normalize(uKey);
  float d = max(dot(N, L), 0.0), f = max(dot(N, normalize(vec3(-L.x, 0.35, -L.z))), 0.0);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float sp = pow(max(dot(N, normalize(L + V)), 0.0), mix(10.0, 70.0, vGl)) * vGl * 1.5;
  vec3 c = vCol * (uAmb + uKeyCol * d + uFillCol * f) + uRimCol * rim * 0.55 + uKeyCol * sp * 0.6;
  if (vEm > 0.5) c = vCol * 1.7 + 0.15;
  o = vec4(pow(max(c, 0.0), vec3(0.92)), 1.0);
}`;
  // ------------------------------------------------------------------ math
  const persp = (fov, a, n, f) => { const t = 1 / Math.tan(fov / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]; };
  function look(e, c) {
    let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]]; let l = Math.hypot(...z); z = z.map((v) => v / l);
    let x = [z[2], 0, -z[0]]; l = Math.hypot(...x) || 1; x = x.map((v) => v / l); // up = +Y
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1];
  }
  function mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }
  // ------------------------------------------------------------------ loading
  async function loadDZM(url) {
    const buf = await (await fetch(url)).arrayBuffer(); const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x314D5A44) throw new Error('bad dzm ' + url);
    const n = dv.getUint32(4, true), sc = dv.getFloat32(8, true);
    let off = 12; const pos = new Int16Array(buf.slice(off, off + n * 6)); off += n * 6; if (off % 4) off += 2;
    const col = new Uint8Array(buf.slice(off, off + n * 4));
    const P = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = pos[i] * sc;
    return { n, P, col };
  }
  function create(canvas, opt) {
    opt = opt || {};
    const base = opt.base || '../../game/assets/';
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) return null;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(prog, 0, 'aPos'); gl.bindAttribLocation(prog, 1, 'aCol'); gl.bindAttribLocation(prog, 2, 'aGl');
    gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const U = {}; for (const u of ['uVP', 'uOff', 'uScale', 'uEye', 'uKey', 'uKeyCol', 'uFillCol', 'uRimCol', 'uAmb', 'uShadow']) U[u] = gl.getUniformLocation(prog, u);
    function upload(mesh) {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, mesh.P, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, mesh.col, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 0, 0);
      const gb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, gb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.n), gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      return { vao, cb, gb, n: mesh.n, mesh };
    }
    const shadow = upload({ n: 6, P: new Float32Array([-0.7, 0.002, -0.7, 0.7, 0.002, -0.7, 0.7, 0.002, 0.7, -0.7, 0.002, -0.7, 0.7, 0.002, 0.7, -0.7, 0.002, 0.7]), col: new Uint8Array(24) });
    const S = { anchors: null, riders: {}, kit: {}, forged: {}, rider: null, fit: null, light: 'gallery', cam: 'turn', pose: 'still', frames: null, yaw: 0.55, pitch: 0.1, run: false, drag: null, t0: 0, last: 0, err: null };
    const anchorsP = fetch(base + 'cosmetics/anchors.json').then((r) => r.json()).then((a) => (S.anchors = a));
    // forged fits: full character models made by studio/museum/forge (the crew's pipeline), one per fit
    const forgedP = fetch(base + 'cosmetics/fits/manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { models: [] }))
      .catch(() => ({ models: [] })).then((m) => { const o = {}; for (const e of m.models || []) o[e.id] = e; return o; });
    async function forgedGPU(e) {
      if (!S.forged[e.id]) S.forged[e.id] = (async () => {
        const fr = {};
        for (const [k, file] of Object.entries(e.frames)) {
          const m = await loadDZM(base + 'cosmetics/fits/' + file);
          const g = upload(m); gl.bindBuffer(gl.ARRAY_BUFFER, g.gb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(m.n).fill(0.22));
          fr[k] = g;
        }
        return fr;
      })();
      return S.forged[e.id];
    }
    async function riderGPU(id) {
      if (!S.riders[id]) S.riders[id] = (async () => {
        await anchorsP; const mesh = await loadDZM(base + 'models/' + id + '_idle.dzm');
        const A = S.anchors.riders[id];
        const roles = root.FitDress.riderRoles(mesh, { neckY: A && A.neck ? A.neck[1] : 0 });
        return Object.assign(upload(mesh), { roles, A });
      })();
      return S.riders[id];
    }
    async function kitGPU(id) {
      if (!S.kit[id]) S.kit[id] = loadDZM(base + 'cosmetics/' + id + '.dzm').then((m) => {
        let s = 0; for (let i = 0; i < m.n; i++) s += 0.299 * m.col[i * 4] + 0.587 * m.col[i * 4 + 1] + 0.114 * m.col[i * 4 + 2]; m.mean = s / m.n / 255;
        return upload(m);
      });
      return S.kit[id];
    }
    function tintKit(k, id, fit) {
      const m = k.mesh, out = new Uint8Array(m.col), acc = fit.accent, dark = [0.06, 0.055, 0.06];
      const tgt = id === 'chain' ? acc : id === 'fur_collar' ? fit.trim || fit.outer || fit.top : dark;
      for (let i = 0; i < m.n; i++) {
        const l = (0.299 * m.col[i * 4] + 0.587 * m.col[i * 4 + 1] + 0.114 * m.col[i * 4 + 2]) / 255;
        let c = tgt; if (id === 'studded_collar' && l > m.mean * 1.3) c = acc;
        const k2 = Math.min(1.6, Math.max(0.5, l / (m.mean || 0.5)));
        out[i * 4] = Math.min(255, c[0] * k2 * 255); out[i * 4 + 1] = Math.min(255, c[1] * k2 * 255); out[i * 4 + 2] = Math.min(255, c[2] * k2 * 255);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, k.cb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, out);
      const g = new Float32Array(m.n).fill(id === 'fur_collar' ? 0 : 0.85); gl.bindBuffer(gl.ARRAY_BUFFER, k.gb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, g);
    }
    let parts = [];
    async function show(fit, riderId) {
      S.fit = fit; S.rider = riderId; S.err = null;
      try {
        const forged = (await forgedP)[fit.id];
        if (forged) {
          const fr = await forgedGPU(forged); if (S.fit !== fit) return { forged };
          S.frames = fr; parts = [{ g: fr.idle, off: [0, 0, 0], scale: 1 }];
          S.height = forged.height || 1.8; S.target = [0, S.height * 0.5, 0];
          frame(performance.now(), true);
          return { forged };
        }
        S.frames = null;
        const r = await riderGPU(riderId); if (S.fit !== fit || S.rider !== riderId) return {};
        const col = root.FitDress.dressColors(r.mesh, r.roles, fit), gls = root.FitDress.dressGloss(r.mesh, r.roles, fit);
        gl.bindBuffer(gl.ARRAY_BUFFER, r.cb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, col);
        gl.bindBuffer(gl.ARRAY_BUFFER, r.gb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, gls);
        const np = [{ g: r, off: [0, 0, 0], scale: 1 }];
        for (const [id, rx] of NECK_KIT) {
          if (!(fit.accessories || []).some((a) => rx.test(a))) continue;
          const k = await kitGPU(id); if (S.fit !== fit) return; tintKit(k, id, fit);
          const a = S.anchors.accessories[id];
          np.push({ g: k, off: r.A[a.anchor], scale: r.A.headScale });
        }
        parts = np; S.target = [0, r.A.neck[1] * 0.56, 0]; S.height = r.A.top;
        frame(performance.now(), true);
        return { forged: null };
      } catch (e) { S.err = e; if (opt.onError) opt.onError(e); return { error: e }; }
    }
    const LIGHTS = {
      gallery: { key: [0.9, 1.1, 0.55], keyCol: [1.15, 1.05, 0.95], fill: [0.22, 0.24, 0.3], rim: [0.45, 0.42, 0.45], amb: [0.2, 0.19, 0.2] },
      fire: { key: [0.75, 0.38, 0.7], keyCol: [1.02, 0.56, 0.34], fill: [0.13, 0.08, 0.09], rim: [0.95, 0.3, 0.12], amb: [0.17, 0.11, 0.11] },
    };
    function frame(now, force) {
      if (!S.run && !force) return;
      if (S.run) requestAnimationFrame(frame);
      if (!force && now - S.last < 33) return; // 30 fps is plenty for a turntable
      const dt = S.last ? Math.min(0.1, (now - S.last) / 1000) : 0; S.last = now;
      if (!parts.length) return;
      if (!S.drag && S.cam === 'turn' && S.pose !== 'walk') S.yaw += dt * 0.45;
      if (S.frames) { // the game's own frames: idle, then the walk cycle (idle is the passing pose), or the aim
        const F = S.frames, cyc = [F.idle, F.walkA, F.idle, F.walkB];
        parts[0].g = S.pose === 'walk' ? cyc[Math.floor(now / 170) % 4] || F.idle : S.pose === 'aim' ? F.attack || F.idle : F.idle;
      }
      const game = S.cam === 'game';
      const cssW = canvas.clientWidth || 300, cssH = canvas.clientHeight || 300;
      const k = game ? 1 / 3.2 : Math.min(window.devicePixelRatio || 1, 1.5);
      const W = Math.max(1, Math.round(cssW * k)), H = Math.max(1, Math.round(cssH * k));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.useProgram(prog);
      const tg = game ? [0, 0.7, 0] : S.target, pitch = game ? 1.02 : S.pitch, dist = game ? 11 : (S.height || 1.9) * 1.95;
      const yaw = game ? S.yaw * 0.25 + 0.6 : S.yaw;
      const eye = [tg[0] + dist * Math.cos(pitch) * Math.cos(yaw), tg[1] + dist * Math.sin(pitch), tg[2] + dist * Math.cos(pitch) * Math.sin(yaw)];
      const vp = mul(persp(game ? 0.33 : 0.52, W / H, 0.1, 50), look(eye, tg));
      const L = LIGHTS[S.light] || LIGHTS.gallery; const fl = S.light === 'fire' ? 0.85 + 0.15 * Math.sin(now * 0.011) * Math.sin(now * 0.0037 + 1) : 1;
      gl.uniformMatrix4fv(U.uVP, false, vp); gl.uniform3fv(U.uEye, eye); gl.uniform3fv(U.uKey, L.key);
      gl.uniform3fv(U.uKeyCol, L.keyCol.map((v) => v * fl)); gl.uniform3fv(U.uFillCol, L.fill); gl.uniform3fv(U.uRimCol, L.rim); gl.uniform3fv(U.uAmb, L.amb);
      // shadow first (blended, no depth write)
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniform1f(U.uShadow, 1); gl.uniform3fv(U.uOff, [0, 0, 0]); gl.uniform1f(U.uScale, 1);
      gl.bindVertexArray(shadow.vao); gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND); gl.depthMask(true); gl.uniform1f(U.uShadow, 0);
      for (const p of parts) { gl.uniform3fv(U.uOff, p.off); gl.uniform1f(U.uScale, p.scale); gl.bindVertexArray(p.g.vao); gl.drawArrays(gl.TRIANGLES, 0, p.g.n); }
      gl.bindVertexArray(null);
    }
    canvas.addEventListener('pointerdown', (e) => { S.drag = [e.clientX, e.clientY, S.yaw, S.pitch]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (!S.drag) return; S.yaw = S.drag[2] + (e.clientX - S.drag[0]) * 0.012; S.pitch = Math.max(-0.3, Math.min(0.9, S.drag[3] + (e.clientY - S.drag[1]) * 0.008)); frame(performance.now(), true); });
    canvas.addEventListener('pointerup', () => { S.drag = null; });
    canvas.addEventListener('dblclick', () => { S.yaw = 0.55; S.pitch = 0.1; frame(performance.now(), true); });
    return {
      show, RIDERS,
      start() { if (S.run) return; S.run = true; S.last = 0; requestAnimationFrame(frame); },
      stop() { S.run = false; },
      setLight(l) { S.light = l; frame(performance.now(), true); },
      setCam(c) { S.cam = c; frame(performance.now(), true); },
      setPose(p) { S.pose = p; if (p === 'walk') S.yaw = 0.35; frame(performance.now(), true); },
      forgedIds: () => forgedP.then((o) => Object.keys(o)),
      get cam() { return S.cam; },
    };
  }
  root.RiderView = { create, RIDERS };
})(window);
