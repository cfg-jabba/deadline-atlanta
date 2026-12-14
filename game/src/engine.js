// DZ ENGINE: the DEADLINE core. WebGL2, no dependencies.
// Renderer: four render tiers picked automatically from measured GPU time (and overridable):
//   PS3    ~720p HDR, filmic tonemap + LUT grade, bloom, moon shadow map (PCF), clustered per-pixel lights,
//          wet-street specular, smooth-shaded characters, SSAO, volumetric light haze + moon shafts, heat haze,
//          soft particles, FXAA, grain, chromatic aberration, vignette.
//   HIGH   native res, same plus bigger shadow maps, more samples and a shadowed flashlight.
//   RETRO  the original 270p pixel look (nearest upscale, scanlines) with the new lights and crisp shadows.
//   POTATO lowest cost: ~400p, no shadow pass, no post chain, 4 lights a cell.
// Lights live in a world-space XZ grid (64x64 cells of 2 m) rebuilt every frame, so every fire in view
// lights the street, not just the nearest 20. A fixed-step deterministic clock lives in the game.

// ---------------------------------------------------------------- math
export const M4 = {
  persp(fovy, asp, n, f) {
    const t = 1 / Math.tan(fovy / 2), nf = 1 / (n - f);
    return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]);
  },
  ortho(l, r, b, t, n, f) {
    return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
      -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);
  },
  lookAt(e, c, u) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s;
    }
    return o;
  },
  inv(m) {
    const a = m, o = new Float32Array(16);
    const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4],
      b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6],
      b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12],
      b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; d = 1 / d;
    o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d;
    o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
    o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d;
    o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
    o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d;
    o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
    o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d;
    o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
    return o;
  },
  xform(m, x, y, z, w = 1) {
    return [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w,
      m[2] * x + m[6] * y + m[10] * z + m[14] * w, m[3] * x + m[7] * y + m[11] * z + m[15] * w];
  },
};
const BIAS = new Float32Array([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1]);
const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const lin = (c) => Math.pow(Math.max(0, c), 2.2);

// seeded RNG (mulberry32): same seed, same run
export function RNG(seed) {
  let s = seed >>> 0;
  const f = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = (a) => a[Math.floor(f() * a.length)];
  f.chance = (p) => f() < p;
  return f;
}
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

// ---------------------------------------------------------------- mesh building
// A mesh is a non-indexed triangle soup: Int16 positions (normalized, * scale) + RGBA8 colours.
// Alpha channel = material id: 255 plain, 200 facade (windows + see-through), 150 emissive, 100 skin-protect.
// Normals are made at addMesh: face normals for built meshes, crease-angle smooth normals for DZM characters.
export class MeshBuilder {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, col) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.c.push(col[0], col[1], col[2], col[3] ?? 255); return this; }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); return this; }
  box(x0, y0, z0, x1, y1, z1, col, opt = {}) {
    const top = opt.top || col, side = opt.side || col, bot = opt.bottom === false;
    const shade = (k) => [col[0] * k | 0, col[1] * k | 0, col[2] * k | 0, col[3] ?? 255];
    const s1 = opt.side ? side : shade(0.92), s2 = opt.side ? side : shade(0.8);
    this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], top);
    if (!bot) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], shade(0.5));
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], s1);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], s1);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], s2);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], s2);
    return this;
  }
  prism(cx, cz, r, y0, y1, n, col, topCol) {
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, cz + Math.sin(a1) * r];
      const k = 0.75 + 0.25 * Math.cos(a0 - 0.6);
      const sc = [col[0] * k | 0, col[1] * k | 0, col[2] * k | 0, col[3] ?? 255];
      this.quad([p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]], sc);
      this.tri([cx, y1, cz], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]], topCol || col);
    }
    return this;
  }
  cone(cx, cz, r, y0, y1, n, col) {
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
      const k = 0.7 + 0.3 * Math.cos(a0 - 0.6);
      this.tri([cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r], [cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r], [cx, y1, cz],
        [col[0] * k | 0, col[1] * k | 0, col[2] * k | 0, col[3] ?? 255]);
    }
    return this;
  }
  data() {
    const n = this.p.length / 3; let m = 0;
    for (const v of this.p) m = Math.max(m, Math.abs(v));
    const scale = (m || 1) / 32000, pos = new Int16Array(n * 3);
    for (let i = 0; i < n * 3; i++) pos[i] = Math.round(this.p[i] / scale);
    return { n, scale, pos, col: new Uint8Array(this.c) };
  }
}

// DZM: baked character meshes. They get smooth (crease-angle) normals at addMesh.
export async function loadDZM(url) {
  const buf = await (await fetch(url)).arrayBuffer();
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x314D5A44) throw new Error('bad dzm ' + url);
  const n = dv.getUint32(4, true), scale = dv.getFloat32(8, true);
  let off = 12; const pos = new Int16Array(buf.slice(off, off + n * 6)); off += n * 6; if (off % 4) off += 2;
  const col = new Uint8Array(buf.slice(off, off + n * 4)); off += n * 4;
  const d = { n, scale, pos, col, smooth: true };
  // SKN1 (skinned characters): u32 bones; per bone name[16] i32 parent f32 head xyz (metres, model space);
  // then joints u8x4 and weights unorm8x4 per vertex. Bind pose = the stored mesh, every bone frame axis-aligned.
  if (buf.byteLength >= off + 8 && dv.getUint32(off, true) === 0x314E4B53) {
    const nb = dv.getUint32(off + 4, true); off += 8; const bones = [];
    for (let b = 0; b < nb; b++, off += 32) {
      let name = ''; for (let k = 0; k < 16; k++) { const c = dv.getUint8(off + k); if (c) name += String.fromCharCode(c); }
      bones.push({ name, parent: dv.getInt32(off + 16, true), head: [dv.getFloat32(off + 20, true), dv.getFloat32(off + 24, true), dv.getFloat32(off + 28, true)] });
    }
    d.skin = { bones, jnt: new Uint8Array(buf.slice(off, off + n * 4)), wgt: new Uint8Array(buf.slice(off + n * 4, off + n * 8)) };
  }
  return d;
}

// per-vertex normals packed as Int8x4: xyz normal, w = 127 for smooth (character) meshes, 0 for flat
function makeNormals(d, ground) {
  const n = d.n, P = d.pos, out = new Int8Array(n * 4), nt = n / 3 | 0;
  const fn = new Float32Array(nt * 3), fa = new Float32Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = t * 9;
    const ux = P[a + 3] - P[a], uy = P[a + 4] - P[a + 1], uz = P[a + 5] - P[a + 2];
    const vx = P[a + 6] - P[a], vy = P[a + 7] - P[a + 1], vz = P[a + 8] - P[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z);
    if (ground) { x = 0; y = 1; z = 0; } else if (l > 1e-9) { x /= l; y /= l; z /= l; } else { x = 0; y = 1; z = 0; }
    fn[t * 3] = x; fn[t * 3 + 1] = y; fn[t * 3 + 2] = z; fa[t] = l;
  }
  const put = (v, x, y, z, w) => { const l = Math.hypot(x, y, z) || 1; out[v * 4] = Math.round(x / l * 127); out[v * 4 + 1] = Math.round(y / l * 127); out[v * 4 + 2] = Math.round(z / l * 127); out[v * 4 + 3] = w; };
  if (!d.smooth || ground) { for (let v = 0; v < n; v++) { const t = v / 3 | 0; put(v, fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2], 0); } return out; }
  // smooth: average area-weighted face normals of coincident vertices within a 52 degree crease
  const groups = new Map(), COS = Math.cos(52 * Math.PI / 180);
  for (let v = 0; v < n; v++) {
    const k = ((P[v * 3] + 32768) * 65536 + (P[v * 3 + 1] + 32768)) * 65536 + (P[v * 3 + 2] + 32768);
    let g = groups.get(k); if (!g) groups.set(k, g = []); g.push(v);
  }
  for (const g of groups.values()) for (const v of g) {
    const t = v / 3 | 0; let x = 0, y = 0, z = 0;
    for (const u of g) {
      const s = u / 3 | 0; if (fn[s * 3] * fn[t * 3] + fn[s * 3 + 1] * fn[t * 3 + 1] + fn[s * 3 + 2] * fn[t * 3 + 2] < COS) continue;
      const w = Math.max(fa[s], 1e-6); x += fn[s * 3] * w; y += fn[s * 3 + 1] * w; z += fn[s * 3 + 2] * w;
    }
    if (x === 0 && y === 0 && z === 0) { x = fn[t * 3]; y = fn[t * 3 + 1]; z = fn[t * 3 + 2]; }
    put(v, x, y, z, 127);
  }
  return out;
}

// ---------------------------------------------------------------- render tiers
// h: internal height cap, dyn: dynamic resolution range. maxl: lights per grid cell.
export const TIERS = {
  potato: { id: 'potato', label: 'POTATO', desc: 'lowest cost: no shadows, no post', h: 900, dyn: [0.8, 1], linear: false, shadow: 0, taps: 0, maxl: 4, spec: false, detail: false, ao: 0, vol: 0, bloom: 0, haze: false, fxaa: false, soft: false, spot: 0, post: 'simple', pixel: false, flatn: false },
  retro: { id: 'retro', label: 'RETRO', desc: 'the original 270p pixel look', h: 0, dyn: null, linear: false, shadow: 1024, taps: 1, maxl: 8, spec: false, detail: false, ao: 0, vol: 0, bloom: 0, haze: false, fxaa: false, soft: false, spot: 0, post: 'retro', pixel: true, flatn: true },
  ps3: { id: 'ps3', label: 'PS3', desc: '1080p HDR, bloom, shadows, AO, haze', h: 2160, dyn: [0.85, 1], linear: true, shadow: 1024, taps: 4, maxl: 16, spec: true, detail: true, ao: 8, vol: 6, bloom: 5, haze: true, fxaa: true, soft: true, spot: 0, post: 'cine', pixel: false, flatn: false },
  high: { id: 'high', label: 'HIGH', desc: 'native res, 2K shadows, shadowed flashlight', h: 2160, dyn: [0.9, 1], linear: true, shadow: 2048, taps: 8, maxl: 16, spec: true, detail: true, ao: 12, vol: 10, bloom: 6, haze: true, fxaa: true, soft: true, spot: 1024, post: 'cine', pixel: false, flatn: false },
};
const LADDER = ['potato', 'ps3', 'high'];        // auto steps along this; RETRO is a style, never picked by auto
const GRID = 64, CELL = 2, MAXLIGHTS = 255;
const MAXBONES = 32, MAXSKIN = 64;      // bone palette texture: 96 x 64 RGBA32F
const LK_PLAIN = 0, LK_FIRE = 1, LK_LAMP = 2, LK_FILL = 3;   // fill: diffuse only (no glint, no haze), for helper lights with no visible source
const SCALES = [1, 0.9, 0.8, 0.7, 0.6];
const GFX_KEY = 'deadline_gfx';

// ---------------------------------------------------------------- shaders
const INST = `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol;
layout(location=2) in vec4 iA; layout(location=3) in vec4 iB; layout(location=4) in vec4 iC; layout(location=5) in vec4 iD;
layout(location=6) in vec4 aNrm;
layout(location=7) in vec4 aJnt; layout(location=8) in vec4 aWgt;
uniform mat4 uVP; uniform float uScale;
uniform highp sampler2D uBones;   // skinned instances: row iD.z-1, 3 texels (a 3x4 matrix) per bone
vec3 skin(vec3 p, inout vec3 n){
  int row = int(iD.z + 0.5) - 1;
  if (row < 0) return p;
  vec4 r0 = vec4(0.0), r1 = vec4(0.0), r2 = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    float w = aWgt[k]; if (w <= 0.0) continue;
    int b = int(aJnt[k] + 0.5) * 3;
    r0 += w * texelFetch(uBones, ivec2(b, row), 0); r1 += w * texelFetch(uBones, ivec2(b + 1, row), 0); r2 += w * texelFetch(uBones, ivec2(b + 2, row), 0);
  }
  n = vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n));
  vec4 q = vec4(p, 1.0);
  return vec3(dot(r0, q), dot(r1, q), dot(r2, q));
}`;

const VS = `#version 300 es
precision highp float;
${INST}
out vec3 vW; out vec3 vN; out vec3 vCol; out float vFlash; flat out float vMat; flat out float vSm; flat out float vHero;
void main(){
  vec3 p = aPos * uScale * 32767.0;
  float ly = p.y;                 // bind-pose height: the dress modes colour by it
  vec3 n = aNrm.xyz;
  p = skin(p, n);
  p *= iB.xyz;
  float c = cos(iA.w), s = sin(iA.w);
  vec3 w = vec3(p.x*c - p.z*s, p.y, p.x*s + p.z*c) + iA.xyz;
  n /= iB.xyz; n = vec3(n.x*c - n.z*s, n.y, n.x*s + n.z*c);
  vec3 col = aCol.rgb;
  float mode = iD.x; vMat = floor(aCol.a*255.0+0.5);
  if (mode > 0.5 && mode < 1.5) {           // zombie: rotten skin / torn shirt / pants by height
    float h = ly;
    vec3 skin = vec3(0.42,0.5,0.36) * (0.8 + 0.4*iD.y);
    col = h > 1.42 ? skin : (h > 0.88 ? iC.rgb : iC.rgb*vec3(0.45,0.5,0.6) + vec3(0.05));
    if (h < 0.1) col = vec3(0.12);
    if (h > 0.88 && h < 1.42 && fract(sin(dot(floor(p.xz*9.0),vec2(12.9,78.2)))*43758.5) > 0.82) col = skin*0.8; // torn
  } else if (mode > 1.5 && mode < 2.5) {    // OPIUM BLACK dress: all black + silver, skin kept
    float l = dot(col, vec3(0.3,0.59,0.11));
    bool skinish = col.r > col.g && col.g > col.b && col.r - col.b > 0.12 && col.r - col.b < 0.45 && ly > 1.35;
    // the head (hair, face) is who the rider is: from the top-down camera it is the part you see, so it keeps its colour
    if (!skinish && ly < 1.5) col = l > 0.62 ? vec3(0.78,0.8,0.85) : vec3(0.05 + l*0.12);
  } else {
    col = mix(col, iC.rgb, iC.a);
  }
#ifdef LINEAR
  col = pow(col, vec3(2.2));
#endif
  vCol = col; vFlash = iB.w; vW = w; vN = n; vSm = aNrm.w; vHero = iD.w;
  gl_Position = uVP * vec4(w, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
precision highp usampler2D;
precision highp sampler2DShadow;
in vec3 vW; in vec3 vN; in vec3 vCol; in float vFlash; flat in float vMat; flat in float vSm; flat in float vHero;
uniform vec3 uAmb, uSunDir, uSunCol, uSunLin, uFog, uFocus, uEye;
uniform vec4 uSpot, uSpotDir;
uniform float uFogR, uTime, uGroundMode, uWorld, uEmisK;
#ifdef CUT
uniform vec4 uCutB[2]; uniform float uCutY[2], uCutL[2]; uniform int uCutN;
#endif
uniform sampler2D uGround;
uniform sampler2D uLights; uniform usampler2D uCells; uniform vec4 uGrid;
#ifdef SHADOW
uniform sampler2DShadow uShadow; uniform mat4 uShadowMat; uniform vec2 uShadowK;
#endif
#ifdef SPOTSH
uniform sampler2DShadow uSpotSh; uniform mat4 uSpotMat; uniform float uSpotTexel;
#endif
#ifdef DETAIL
uniform sampler2D uDetail;
#endif
out vec4 o;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
#ifdef SHADOW
const vec2 PD[8] = vec2[8](vec2(-0.613,0.617), vec2(0.17,-0.04), vec2(-0.299,-0.791), vec2(0.645,0.493),
  vec2(-0.651,-0.152), vec2(0.421,-0.812), vec2(0.183,0.887), vec2(0.894,-0.268));
float shadowAt(vec3 P, vec3 N){
  vec3 q = (uShadowMat * vec4(P + N * uShadowK.y, 1.0)).xyz;
  if (q.x <= 0.0 || q.y <= 0.0 || q.x >= 1.0 || q.y >= 1.0 || q.z >= 1.0) return 1.0;
#if SHTAPS == 1
  float r = texture(uShadow, q);
#elif SHTAPS == 4
  float t = uShadowK.x * 0.75;
  float r = 0.25 * (texture(uShadow, vec3(q.xy + vec2(-t,-t*0.4), q.z)) + texture(uShadow, vec3(q.xy + vec2(t,t*0.4), q.z))
                  + texture(uShadow, vec3(q.xy + vec2(-t*0.4,t), q.z)) + texture(uShadow, vec3(q.xy + vec2(t*0.4,-t), q.z)));
#else
  float a = ign(gl_FragCoord.xy) * 6.2831853; mat2 rot = mat2(cos(a), sin(a), -sin(a), cos(a));
  float r = 0.0;
  for (int i = 0; i < SHTAPS; i++) r += texture(uShadow, vec3(q.xy + rot * PD[i] * uShadowK.x * 1.6, q.z));
  r /= float(SHTAPS);
#endif
  vec2 e = min(q.xy, 1.0 - q.xy);
  return mix(1.0, r, smoothstep(0.0, 0.05, min(e.x, e.y)));
}
#endif
void main(){
#ifdef CUT
  // sectioned cutaway: inside a cut box everything above the cut plane is gone. Looking into a sliced solid means
  // seeing its back faces: those become a flat section cap, so cut walls read solid instead of hollow.
  // Inside a building the walls on the camera side of the player also drop to waist height (uCutL), so no wall
  // ever stands between the camera and the player.
  bool cap = false;
  {
    bool col = false;
    vec2 toEye = normalize(uEye.xz - uFocus.xz + vec2(1e-4));
    for (int i = 0; i < 2; i++) {
      if (i >= uCutN) break;
      vec4 b = uCutB[i];
      if (vW.x > b.x && vW.x < b.z && vW.z > b.y && vW.z < b.w) {
        float yc = dot(vW.xz - uFocus.xz, toEye) > 0.6 ? min(uCutY[i], uCutL[i]) : uCutY[i];
        if (vW.y > yc) discard; col = true;
      }
    }
    if (!gl_FrontFacing) { if (!col) discard; cap = true; }
  }
#endif
#ifdef FLATN
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
#else
  vec3 N = normalize(vN);
#endif
  vec3 base = vCol;
#ifdef CUT
  if (cap) {
    N = vec3(0.0, 1.0, 0.0);
#ifdef LINEAR
    base = vec3(0.0134, 0.0103, 0.0091);
#else
    base = vec3(0.141, 0.125, 0.118);
#endif
  }
#endif
  float gloss = 14.0, specK = 0.05;
  if (uGroundMode > 0.5) {
#ifdef FLATN
    base = texture(uGround, vW.xz / uWorld).rgb;
#else
    // contour upscale: the ground canvas is 4 texels a metre. Plain bilinear blurs it, nearest shows the staircase of
    // every diagonal and curved street. Instead each channel is re-sharpened around the bilinear mid-contour of its
    // 2x2 texels: edges come out crisp AND follow the diagonal, while low-contrast noise (asphalt, grass) stays smooth.
    ivec2 gsz = textureSize(uGround, 0); vec2 tx = vW.xz / uWorld * vec2(gsz) - 0.5, f = fract(tx);
    ivec2 i0 = clamp(ivec2(floor(tx)), ivec2(0), gsz - 1), i1 = min(i0 + 1, gsz - 1);
    vec3 ta = texelFetch(uGround, i0, 0).rgb, tb = texelFetch(uGround, ivec2(i1.x, i0.y), 0).rgb;
    vec3 tc = texelFetch(uGround, ivec2(i0.x, i1.y), 0).rgb, td = texelFetch(uGround, i1, 0).rgb;
    vec3 bl = mix(mix(ta, tb, f.x), mix(tc, td, f.x), f.y);
    vec3 mn = min(min(ta, tb), min(tc, td)), mx = max(max(ta, tb), max(tc, td));
    float aa = clamp(length(fwidth(tx)) * 0.7, 0.05, 0.5);   // the contour is ~1.5 screen pixels wide at any zoom
    vec3 sharp = mix(mn, mx, smoothstep(0.5 - aa, 0.5 + aa, (bl - mn) / max(mx - mn, vec3(1e-4))));
    base = mix(bl, sharp, smoothstep(0.03, 0.1, mx - mn));
#endif
#ifdef LINEAR
    base = pow(base, vec3(2.2));
#endif
    N = vec3(0.0, 1.0, 0.0);
#ifdef DETAIL
    float g1 = texture(uDetail, vW.xz * 0.29).r, g2 = texture(uDetail, vW.xz * 1.13 + 0.5).b;
    float wet = smoothstep(0.6, 0.74, texture(uDetail, vW.xz * 0.031 + 0.31).g);
    base *= (0.72 + 0.4 * g1) * (0.9 + 0.2 * g2) * (1.0 - 0.5 * wet);
    gloss = mix(18.0, 220.0, wet); specK = mix(0.06, 0.8, wet);
#endif
  } else if (vSm > 0.5) { gloss = 22.0; specK = 0.22; }
  vec3 emis = vec3(0);
  if (vMat > 199.0 && vMat < 201.0 && abs(N.y) < 0.5) { // facade windows
    vec2 uv = vec2(dot(vW.xz, vec2(-N.z, N.x)), vW.y);
    vec2 g = fract(uv / vec2(3.0, 3.4)); vec2 id = floor(uv / vec2(3.0, 3.4));
    float win = step(0.22, g.x) * step(g.x, 0.78) * step(0.3, g.y) * step(g.y, 0.82) * step(1.0, vW.y);
    float r = h21(id + floor(vW.xz*0.01)*7.0);
#ifdef LINEAR
    base = mix(base, vec3(0.006,0.007,0.012), win);
    if (r > 0.88) emis += win * (r > 0.985 ? vec3(0.17,0.32,0.53) : vec3(1.0,0.15,0.011) * (0.6 + 0.4*sin(uTime*7.0 + r*40.0))) * uEmisK;
    gloss = mix(gloss, 60.0, win); specK = mix(specK, 0.6, win);
#else
    base = mix(base, vec3(0.07,0.08,0.11), win);
    if (r > 0.88) emis += win * (r > 0.985 ? vec3(0.45,0.6,0.75) : vec3(1.0,0.42,0.12) * (0.7 + 0.3*sin(uTime*7.0 + r*40.0))) * 0.9;
#endif
  }
  if (vMat > 149.0 && vMat < 151.0) emis += base * 1.2 * uEmisK;
#ifdef CUT
  if (cap) emis = vec3(0.0);
#endif
  vec3 V = normalize(uEye - vW);
  float sh = 1.0;
  float ndl = max(dot(N, -uSunDir), 0.0);
#ifdef SHADOW
  if (ndl > 0.0) sh = shadowAt(vW, N);
#endif
  // Diffuse light is summed in display space, the model the game's lights were tuned in, so every tier keeps
  // the same art direction; LINEAR tiers then lift the sum into linear HDR (pow 2.2) for tonemap and bloom.
  // Specular and haze use the linear colours.
#ifdef LINEAR
  vec3 diff = uAmb * mix(0.72, 1.0, N.y * 0.5 + 0.5) + uSunCol * ndl * sh;
  vec3 spec = vec3(0.0);
#ifdef SPEC
  { vec3 h = normalize(V - uSunDir); spec += uSunLin * sh * specK * 0.12 * (gloss + 2.0) * 0.125 * pow(max(dot(N, h), 0.0), gloss * 2.0) * ndl; }   // the moon is a hazy disc: a faint glint, not a mirror
#endif
#else
  vec3 diff = uAmb + ndl * uSunCol * sh;
#endif
  // clustered point lights: this fragment's grid cell holds up to MAXL light ids, brightest first
  ivec2 cell = ivec2(floor((vW.xz - uGrid.xy) * uGrid.z));
  if (cell.x >= 0 && cell.y >= 0 && cell.x < GRID && cell.y < GRID) {
    for (int k = 0; k < MAXL; k++) {
      uint id = texelFetch(uCells, ivec2(cell.x * MAXL + k, cell.y), 0).r;
      if (id == 0u) break;
      vec4 lp = texelFetch(uLights, ivec2(int(id), 0), 0);
      vec3 d = lp.xyz - vW; float d2 = dot(d, d); float r2 = lp.w * lp.w;
      if (d2 >= r2) continue;
      vec3 lc = texelFetch(uLights, ivec2(int(id), 1), 0).rgb;
      vec3 l = d * inversesqrt(max(d2, 1e-4));
      float nl = dot(N, l);
      float att = clamp(1.0 - sqrt(d2) / lp.w, 0.0, 1.0); att *= att;
      diff += lc * att * (0.35 + 0.65 * max(nl, 0.0));
#if defined(LINEAR) && defined(SPEC)
      vec3 h = normalize(l + V);
      spec += texelFetch(uLights, ivec2(int(id), 2), 0).rgb * att * specK * (gloss + 2.0) * 0.125 * pow(max(dot(N, h), 0.0), gloss) * max(nl, 0.0);
#endif
    }
  }
  // flashlight cone from the player
  vec3 sd = vW - uSpot.xyz; float sl = length(sd.xz);
  if (sl > 0.01) {
    float cs = dot(sd.xz / sl, uSpotDir.xy);
    float cone = smoothstep(uSpot.w, uSpot.w + 0.12, cs) * clamp(1.0 - sl / uSpotDir.z, 0.0, 1.0);
    cone *= smoothstep(3.2, 1.6, sd.y - 0.25 * sl);   // a hand torch does not reach canopy tops and roofs above the player
#ifdef SPOTSH
    if (cone > 0.001) {
      vec4 q = uSpotMat * vec4(vW + N * 0.05, 1.0);
      if (q.w > 0.0) {
        vec3 s3 = q.xyz / q.w;
        if (s3.x > 0.0 && s3.y > 0.0 && s3.x < 1.0 && s3.y < 1.0 && s3.z < 1.0) {
          float t = uSpotTexel;
          cone *= 0.25 * (texture(uSpotSh, vec3(s3.xy + vec2(-t, -t), s3.z)) + texture(uSpotSh, vec3(s3.xy + vec2(t, -t), s3.z))
                        + texture(uSpotSh, vec3(s3.xy + vec2(-t, t), s3.z)) + texture(uSpotSh, vec3(s3.xy + vec2(t, t), s3.z)));
        }
      }
    }
#endif
    vec3 ldir = normalize(-sd + vec3(0,1.5,0));
    vec3 fc = vec3(1.0,0.93,0.78) * cone * uSpotDir.w;
#ifdef LINEAR
    diff += fc * max(0.4 + 0.6 * dot(N, ldir), 0.0);
#else
    diff += fc * (0.4 + 0.6*max(dot(N, ldir), 0.0));
#endif
#if defined(LINEAR) && defined(SPEC)
    { vec3 h = normalize(ldir + V); spec += pow(fc, vec3(2.2)) * specK * (gloss + 2.0) * 0.125 * pow(max(dot(N, h), 0.0), gloss) * max(dot(N, ldir), 0.0); }
#endif
  }
#ifdef LINEAR
  if (vSm > 0.5) { // character rim from the red sky so bodies read against the street
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    diff += rim * (uSunCol * 0.55 + uAmb * 0.35);
  }
  vec3 col = base * pow(diff, vec3(2.2)) + spec + emis + vec3(vFlash) * 1.6;
#else
  vec3 col = base * diff + emis + vec3(vFlash);
#endif
  // hero back-light: an additive cool fresnel edge on the player alone (iD.w = strength). It does not multiply the
  // albedo, so an all-black fit at night still cuts a clean silhouette off any street, roof or crowd.
  if (vHero > 0.0) {
    float f = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);   // the edge only: from above most of a body grazes the view
#ifdef LINEAR
    col += vec3(0.2, 0.26, 0.38) * f * vHero;
#else
    col += vec3(0.34, 0.4, 0.5) * f * vHero;
#endif
  }
  float fd = length(vW.xz - uFocus.xz);
  float fog = clamp((fd - uFogR*0.45) / uFogR, 0.0, 1.0);
  col = mix(col, uFog, fog * fog);
#ifdef HDRENC
  col = sqrt(max(col, 0.0) * 0.125);
#endif
  o = vec4(col, 1.0);
}`;

// depth-only pass for the moon and flashlight shadow maps
const SVS = `#version 300 es
precision highp float;
${INST}
void main(){
  vec3 n = vec3(0.0, 1.0, 0.0);
  vec3 p = skin(aPos * uScale * 32767.0, n) * iB.xyz;
  float c = cos(iA.w), s = sin(iA.w);
  gl_Position = uVP * vec4(vec3(p.x*c - p.z*s, p.y, p.x*s + p.z*c) + iA.xyz, 1.0);
}`;
const SFS = `#version 300 es
precision mediump float;
void main(){}`;

// particles: point sprites. Soft tiers: round soft sprites, manual depth test against the scene depth,
// and black round sprites become true ground decals (blob shadows) by reconstructing the surface under them.
const PVS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aP; layout(location=1) in vec4 aC;
uniform mat4 uVP; uniform float uPx, uBoost;
out vec4 vC; flat out float vRound; flat out float vSz; out float vZ; flat out float vBlob; flat out vec3 vCtr;
void main(){
  gl_Position = uVP * vec4(aP.xyz, 1.0); float sz = abs(aP.w);
  gl_PointSize = max(1.0, sz * uPx / gl_Position.w);
  vec3 c = aC.rgb;
#ifdef LINEAR
  c = pow(c, vec3(2.2)) * uBoost;
  if (uBoost > 1.0) c *= mix(1.0, 0.45, smoothstep(0.6, 2.2, sz));   // big flame sprites overlap: each one burns less so the stack keeps its shape
#endif
  vC = vec4(c, aC.a); vRound = aP.w < 0.0 ? 1.0 : 0.0; vSz = sz; vZ = gl_Position.w; vCtr = aP.xyz;
  vBlob = (aP.w < 0.0 && aC.r + aC.g + aC.b < 0.01) ? 1.0 : 0.0;
}`;
const PFS = `#version 300 es
precision highp float;
in vec4 vC; flat in float vRound; flat in float vSz; in float vZ; flat in float vBlob; flat in vec3 vCtr;
#ifdef SOFT
uniform sampler2D uDepth, uNoise; uniform vec2 uNF; uniform mat4 uIVP; uniform vec2 uRes; uniform float uBlobA, uAdd, uT;
#endif
out vec4 o;
void main(){
  vec2 pc = gl_PointCoord * 2.0 - 1.0; float r2 = dot(pc, pc);
#ifdef SOFT
  if (r2 > 1.0) discard;
  float a = vC.a;
  float dr = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  if (vBlob > 0.5) {
    // project the blob onto the real surface: only ground near the blob's height, round in world XZ
    vec4 w = uIVP * vec4(gl_FragCoord.xy / uRes * 2.0 - 1.0, dr * 2.0 - 1.0, 1.0); vec3 P = w.xyz / w.w;
    float rr = length(P.xz - vCtr.xz) / (vSz * 0.5);
    if (abs(P.y - vCtr.y) > 0.35 || rr > 1.0) discard;
    a *= uBlobA * smoothstep(1.0, 0.35, rr);
  } else {
    float sz = 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (dr * 2.0 - 1.0) * (uNF.y - uNF.x));
    float diff = sz - vZ;
    if (diff < 0.0) discard;
    a *= clamp(diff / max(0.2, vSz * 0.7), 0.0, 1.0);
    // sparks, shells and blood drops stay crisp discs; anything bigger than a hand becomes a soft textured puff
    float big = smoothstep(0.22, 0.7, vSz), disc = smoothstep(1.0, 0.6, r2);
    vec2 sd = fract(vCtr.xz * 0.37 + vCtr.y * 0.13);
    if (uAdd > 0.5) {
      // flame: a teardrop that narrows upward, licked by noise scrolling up, hot white-yellow core to a red rim
      vec2 q = vec2(pc.x / (0.6 + 0.4 * (pc.y * 0.5 + 0.5)), pc.y * 0.92 + 0.08);
      float rq = min(dot(q, q), 1.0);
      float n = texture(uNoise, gl_PointCoord * vec2(0.38, 0.3) + sd + vec2(0.0, uT * 0.55)).r;
      float heat = mix(disc, clamp(exp(-rq * 2.4) * (1.0 - rq) * (0.25 + 1.35 * n), 0.0, 1.0), big);
      float mx = max(max(vC.r, vC.g), vC.b);
      vec3 rim = vC.rgb * vec3(1.0, 0.42, 0.28), core = mix(vC.rgb, vec3(mx * 0.92), 0.38);
      o = vec4(mix(rim, core, smoothstep(0.3, 0.95, heat)), a * mix(1.0, heat, big) * mix(disc, 1.0, big));
      return;
    }
    // smoke and dust: wispy, thinner toward the edge
    float n = texture(uNoise, gl_PointCoord * 0.42 + sd + vec2(0.0, uT * 0.08)).r;
    a *= mix(disc, exp(-r2 * 2.0) * (1.0 - r2) * (0.35 + 1.2 * n), big);
  }
  o = vec4(vC.rgb, a);
#else
  if (vRound > 0.5 && r2 > 1.0) discard;
  o = vC;
#endif
}`;

// fullscreen triangle, no buffers
const FVS = `#version 300 es
out vec2 vUV;
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUV = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

// RETRO / POTATO post: the original blit (punch, teal-shadow grade, vignette, tint, flash, scanlines)
const SIMPLE = `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uTex; uniform vec4 uTint; uniform float uFlash, uScan;
out vec4 o;
void main(){
  vec3 c = texture(uTex, vUV).rgb;
  c = (c - 0.5) * 1.12 + 0.5;
  float l = dot(c, vec3(0.3,0.59,0.11));
  c = mix(vec3(l), c, 1.08);
  c *= mix(vec3(0.92,0.98,1.08), vec3(1.08,1.0,0.9), smoothstep(0.2,0.8,l));
  vec2 q = vUV - 0.5; c *= 1.0 - dot(q,q)*1.1;
  c = mix(c, uTint.rgb, uTint.a);
  c += uFlash;
  if (uScan > 0.5) c *= 0.93 + 0.07*sin(gl_FragCoord.y*3.14159);
  o = vec4(c, 1.0);
}`;

// half-res SSAO (alpha) + volumetric in-scatter (rgb): moon shafts through the shadow map and
// glow from every grid light along the view ray, with downward cones under street lamps
const AOV = `#version 300 es
precision highp float;
precision highp usampler2D;
precision highp sampler2DShadow;
in vec2 vUV;
uniform sampler2D uDepth; uniform mat4 uIVP; uniform vec3 uEye; uniform vec2 uFull, uNF; uniform float uProj;
uniform vec4 uAO; uniform vec4 uVol; uniform vec3 uMoonVol; uniform float uGroundY;
uniform sampler2D uLights; uniform usampler2D uCells; uniform vec4 uGrid;
#ifdef SHADOW
uniform sampler2DShadow uShadow; uniform mat4 uShadowMat;
#endif
out vec4 o;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec3 wpos(ivec2 fp){ float d = texelFetch(uDepth, fp, 0).r; vec2 ndc = (vec2(fp) + 0.5) / uFull * 2.0 - 1.0; vec4 w = uIVP * vec4(ndc, d * 2.0 - 1.0, 1.0); return w.xyz / w.w; }
void main(){
  ivec2 fp = ivec2(gl_FragCoord.xy) * 2; ivec2 mx = ivec2(uFull) - 1; fp = min(fp, mx);
  float dr = texelFetch(uDepth, fp, 0).r;
  vec3 P = wpos(fp);
  float vz = 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (dr * 2.0 - 1.0) * (uNF.y - uNF.x));
  float ao = 1.0;
#if AOTAPS > 0
  vec3 Pr = wpos(min(fp + ivec2(2,0), mx)), Pl = wpos(max(fp - ivec2(2,0), ivec2(0)));
  vec3 Pu = wpos(min(fp + ivec2(0,2), mx)), Pd = wpos(max(fp - ivec2(0,2), ivec2(0)));
  vec3 ex = dot(Pr-P, Pr-P) < dot(P-Pl, P-Pl) ? Pr - P : P - Pl;
  vec3 ey = dot(Pu-P, Pu-P) < dot(P-Pd, P-Pd) ? Pu - P : P - Pd;
  vec3 N = normalize(cross(ex, ey)); if (dot(N, uEye - P) < 0.0) N = -N;
  float rpx = uAO.x * uProj / vz;
  float rot = ign(gl_FragCoord.xy) * 6.2831853, s = 0.0, R2 = uAO.x * uAO.x * 2.25;
  for (int i = 0; i < AOTAPS; i++) {
    float a = (float(i) + 0.5) / float(AOTAPS);
    float ang = a * 15.08 + rot;
    vec2 off = vec2(cos(ang), sin(ang)) * (0.15 + 0.85 * a) * rpx;
    vec3 v = wpos(clamp(fp + ivec2(off), ivec2(0), mx)) - P; float vv = dot(v, v);
    s += max(dot(v, N) - uAO.z, 0.0) / (vv + 0.03) * max(0.0, 1.0 - vv / R2);
  }
  ao = clamp(1.0 - uAO.y * s / float(AOTAPS), 0.0, 1.0);
#endif
  vec3 acc = vec3(0.0);
#if VSTEPS > 0
  vec3 rd = P - uEye; float L = length(rd); rd /= L;
  float t0 = rd.y < -1e-4 ? max(0.0, (uEye.y - uVol.z) / -rd.y) : 0.0, t1 = min(L, t0 + 60.0);
  if (t1 > t0) {
    float dt = (t1 - t0) / float(VSTEPS), j = ign(gl_FragCoord.xy + 23.7);
    for (int st = 0; st < VSTEPS; st++) {
      vec3 X = uEye + rd * (t0 + (float(st) + j) * dt);
      float dens = uVol.x * exp(-abs(X.y - uGroundY) * uVol.y);
      vec3 li = uMoonVol;
#ifdef SHADOW
      vec3 q = (uShadowMat * vec4(X, 1.0)).xyz;
      if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0 && q.z < 1.0) li *= texture(uShadow, q);
#endif
      ivec2 c = ivec2(floor((X.xz - uGrid.xy) * uGrid.z));
      if (c.x >= 0 && c.y >= 0 && c.x < GRID && c.y < GRID) {
        for (int k = 0; k < VOLL; k++) {
          uint id = texelFetch(uCells, ivec2(c.x * MAXL + k, c.y), 0).r;
          if (id == 0u) break;
          vec4 lp = texelFetch(uLights, ivec2(int(id), 0), 0);
          vec3 d = lp.xyz - X; float d2 = dot(d, d), r2 = lp.w * lp.w;
          if (d2 >= r2) continue;
          float kind = texelFetch(uLights, ivec2(int(id), 1), 0).w;
          float x2 = d2 / r2; float att = 1.0 - x2; att = att * att / (1.0 + 16.0 * x2);
          if (kind > 1.5) att *= 0.1 + 2.6 * smoothstep(0.55, 0.85, d.y * inversesqrt(max(d2, 1e-4)));  // lamp: cone below the head
          li += texelFetch(uLights, ivec2(int(id), 2), 0).rgb * att * uVol.w * min(1.0, 10.0 / lp.w);  // big lights do not drown the street in fog
        }
      }
      acc += li * dens * dt;
    }
  }
#endif
  o = vec4(acc, ao);
}`;

// depth-aware separable blur for the half-res AO/volume buffer
const BLUR = `#version 300 es
precision highp float;
uniform sampler2D uSrc, uDepth; uniform vec2 uDir, uNF;
out vec4 o;
float lz(ivec2 hp){ float d = texelFetch(uDepth, hp * 2, 0).r * 2.0 - 1.0; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - d * (uNF.y - uNF.x)); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), mx = textureSize(uSrc, 0) - 1;
  float z0 = lz(p); vec4 acc = vec4(0.0); float ws = 0.0;
  for (int i = -3; i <= 3; i++) {
    ivec2 q = clamp(p + ivec2(uDir) * i, ivec2(0), mx);
    float w = exp(-float(i * i) * 0.18) * max(0.0, 1.0 - abs(lz(q) - z0) / (0.03 * z0 + 0.05));
    acc += texelFetch(uSrc, q, 0) * w; ws += w;
  }
  o = acc / max(ws, 1e-4);
}`;

// bloom: dual-filter (Kawase) pyramid. First down applies a soft threshold + Karis average (no fireflies).
const BDOWN = `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uSrc; uniform vec2 uTexel; uniform vec4 uTh; uniform float uFirst;
out vec4 o;
vec3 fetch(vec2 uv){ vec3 c = texture(uSrc, uv).rgb;
#ifdef HDRENC
  if (uFirst > 0.5) c = c * c * 8.0;
#endif
  return c; }
vec3 kar(vec3 c){ return uFirst > 0.5 ? c / (1.0 + dot(c, vec3(0.2126,0.7152,0.0722)) * 0.25) : c; }
void main(){
  vec3 a = kar(fetch(vUV + uTexel * vec2(-1.0,-1.0))), b = kar(fetch(vUV + uTexel * vec2(1.0,-1.0)));
  vec3 c = kar(fetch(vUV + uTexel * vec2(-1.0,1.0))), d = kar(fetch(vUV + uTexel * vec2(1.0,1.0)));
  vec3 m = kar(fetch(vUV));
  vec3 s = (m * 4.0 + a + b + c + d) / 8.0;
  if (uFirst > 0.5) {
    s = s / max(1.0 - dot(s, vec3(0.2126,0.7152,0.0722)) * 0.25, 0.2);   // undo Karis compression
    float br = max(s.r, max(s.g, s.b));
    float rq = clamp(br - uTh.y, 0.0, uTh.z); rq = uTh.w * rq * rq;
    s *= max(rq, br - uTh.x) / max(br, 1e-4);
  }
  o = vec4(s, 1.0);
}`;
const BUP = `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uK;
out vec4 o;
void main(){
  vec2 t = uTexel;
  vec3 s = texture(uSrc, vUV + vec2(-2.0, 0.0) * t).rgb + texture(uSrc, vUV + vec2(2.0, 0.0) * t).rgb
         + texture(uSrc, vUV + vec2(0.0, -2.0) * t).rgb + texture(uSrc, vUV + vec2(0.0, 2.0) * t).rgb
         + 2.0 * (texture(uSrc, vUV + vec2(-1.0, 1.0) * t).rgb + texture(uSrc, vUV + vec2(1.0, 1.0) * t).rgb
                + texture(uSrc, vUV + vec2(-1.0, -1.0) * t).rgb + texture(uSrc, vUV + vec2(1.0, -1.0) * t).rgb);
  o = vec4(s / 12.0 * uK, 1.0);
}`;

// composite: heat haze, chromatic aberration, AO + in-scatter, bloom, exposure, filmic curve, LUT grade, vignette
const COMP = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vUV;
uniform sampler2D uScene, uBloom, uAOV; uniform sampler3D uLUT;
uniform float uExpo, uBloomK, uAOK, uCA, uTime, uVign, uAsp, uFlash;
uniform vec4 uTint; uniform vec4 uHaze[8]; uniform int uHazeN;
out vec4 o;
vec3 hable(vec3 x){ const float A=0.22,B=0.30,C=0.10,D=0.20,E=0.01,F=0.30; return ((x*(A*x+C*B)+D*E)/(x*(A*x+B)+D*F))-E/F; }
vec3 scn(vec2 uv){ vec3 c = texture(uScene, uv).rgb;
#ifdef HDRENC
  c = c * c * 8.0;
#endif
  return c; }
void main(){
  vec2 uv = vUV;
#ifdef HAZE
  // shimmer over each blaze: a soft column above the flames; overlapping fires share one shimmer, they do not stack
  vec2 off = vec2(0.0); float ws = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uHazeN) break;
    vec4 h = uHaze[i];
    vec2 q = (uv - h.xy) / h.z; q.x *= uAsp;
    float w = exp(-q.x * q.x * 2.5) * smoothstep(-0.4, 0.2, q.y) * (1.0 - smoothstep(0.4, 1.6, q.y));
    float n1 = sin(uv.y * 140.0 - uTime * 7.0 + sin(uv.x * 55.0 + uTime * 1.7) * 1.6);
    float n2 = sin(uv.y * 95.0 - uTime * 5.3 + uv.x * 31.0 + n1 * 0.8);
    off += vec2(n1 * 0.65 + n2 * 0.35, n2 * 0.3) * w * h.w; ws += w;
  }
  uv += off / max(1.0, ws);
#endif
  vec2 dc = uv - 0.5; vec2 ca = dc * dot(dc, dc) * uCA;
  vec3 c = vec3(scn(uv - ca).r, scn(uv).g, scn(uv + ca).b);
#ifdef AOV
  vec4 av = texture(uAOV, uv);
  float l0 = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(1.0, av.a, uAOK * (1.0 - smoothstep(0.3, 1.6, l0)));
  c += av.rgb;
#endif
#ifdef BLOOM
  c += texture(uBloom, uv).rgb * uBloomK;
#endif
  c = hable(c * uExpo) / hable(vec3(9.0));
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  c = texture(uLUT, c * (31.0 / 32.0) + 0.5 / 32.0).rgb;
  vec2 q = vUV - 0.5; c *= 1.0 - dot(q, q) * uVign;
  c = mix(c, uTint.rgb, uTint.a); c += uFlash;
  o = vec4(c, dot(c, vec3(0.299, 0.587, 0.114)));
}`;

// final: FXAA 3.11 console (the PS3 one) + film grain, straight into the canvas at internal res
const FIN = `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uSrc; uniform vec2 uRcp; uniform float uTime, uGrain;
out vec4 o;
void main(){
  vec2 p = vUV;
  vec4 M = texture(uSrc, p);
  vec3 c = M.rgb;
#ifdef FXAA
  float lNw = texture(uSrc, p + vec2(-0.5, -0.5) * uRcp).a, lNe = texture(uSrc, p + vec2(0.5, -0.5) * uRcp).a + 1.0 / 384.0;
  float lSw = texture(uSrc, p + vec2(-0.5, 0.5) * uRcp).a, lSe = texture(uSrc, p + vec2(0.5, 0.5) * uRcp).a;
  float lMax = max(max(lNw, lSw), max(lNe, lSe)), lMin = min(min(lNw, lSw), min(lNe, lSe));
  float lMaxM = max(lMax, M.a), lMinM = min(lMin, M.a);
  if (lMaxM - lMinM >= max(0.04, lMax * 0.125)) {
    float sw = lSw - lNe, se = lSe - lNw;
    vec2 dir = vec2(sw + se, sw - se);
    vec2 d1 = dir / max(length(dir), 1e-6);
    vec4 n1 = texture(uSrc, p - d1 * uRcp * 0.5), p1 = texture(uSrc, p + d1 * uRcp * 0.5);
    vec2 d2 = clamp(d1 / max(min(abs(d1.x), abs(d1.y)) * 8.0, 1e-4), -2.0, 2.0);
    vec4 n2 = texture(uSrc, p - d2 * uRcp * 2.0), p2 = texture(uSrc, p + d2 * uRcp * 2.0);
    vec4 A = n1 + p1, B = (n2 + p2) * 0.25 + A * 0.25;
    c = (B.a < lMin || B.a > lMax) ? A.rgb * 0.5 : B.rgb;
  }
#endif
  // sharpen (4-tap unsharp mask): crisp edges after FXAA and any dynamic-res upscale
  vec3 nb = texture(uSrc, p + vec2(uRcp.x, 0.0)).rgb + texture(uSrc, p - vec2(uRcp.x, 0.0)).rgb + texture(uSrc, p + vec2(0.0, uRcp.y)).rgb + texture(uSrc, p - vec2(0.0, uRcp.y)).rgb;
  c = max(c + (c - nb * 0.25) * 0.5, 0.0);
  float n = fract(sin(dot(gl_FragCoord.xy + vec2(fract(uTime * 7.13) * 97.0, fract(uTime * 3.71) * 89.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c += n * uGrain * (0.35 + 0.65 * (1.0 - abs(l - 0.35) * 1.6));
  o = vec4(c, 1.0);
}`;

function compile(gl, vs, fs, defs = '') {
  const inj = (s) => s.replace('#version 300 es', '#version 300 es\n' + defs);
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, inj(s)); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh) + '\n' + defs);
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); const nm = info.name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}

// the colour grade, baked into a 32^3 LUT: crimson shadows, amber highlights, a filmic S and a little lift
function gradeLUT() {
  const N = 32, d = new Uint8Array(N * N * N * 4);
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    let c = [r / (N - 1), g / (N - 1), b / (N - 1)];
    const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const sh = 1 - ss(0.0, 0.42, l), hi = ss(0.4, 1.0, l);
    c = [c[0] + sh * 0.03 + hi * 0.035, c[1] - sh * 0.006 + hi * 0.012, c[2] + sh * 0.004 - hi * 0.05];
    const l2 = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const warm = c[0] > c[2] ? 1.12 : 0.96;                 // fires and blood stay rich, cold tones fall back
    c = c.map((v) => l2 + (v - l2) * warm);
    c = c.map((v) => { v = clamp(v, 0, 1); return v + (v * v * (3 - 2 * v) - v) * 0.22; });   // S curve
    c = [c[0] * 0.99 + 0.008, c[1] * 0.99 + 0.002, c[2] * 0.99 + 0.004];                  // lifted, crimson-black floor
    const o = ((b * N + g) * N + r) * 4;
    d[o] = clamp(c[0], 0, 1) * 255 + 0.5 | 0; d[o + 1] = clamp(c[1], 0, 1) * 255 + 0.5 | 0; d[o + 2] = clamp(c[2], 0, 1) * 255 + 0.5 | 0; d[o + 3] = 255;
  }
  return d;
}

// tiling detail noise: R asphalt grain, G puddle field, B fine speckle
function detailTex() {
  const N = 256, d = new Uint8Array(N * N * 4), rng = RNG(7331);
  const lat = (p) => { const a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = rng(); return { p, a }; };
  const vn = (L, x, y) => {
    const fx = x * L.p, fy = y * L.p, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), p = L.p;
    const x0 = ((ix % p) + p) % p, x1 = (x0 + 1) % p, y0 = ((iy % p) + p) % p, y1 = (y0 + 1) % p;
    return lerp(lerp(L.a[y0 * p + x0], L.a[y0 * p + x1], sx), lerp(L.a[y1 * p + x0], L.a[y1 * p + x1], sx), sy);
  };
  const G = [lat(16), lat(32), lat(64), lat(128)], W = [lat(4), lat(8), lat(16), lat(32)], S = [lat(64), lat(128)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, o = (y * N + x) * 4;
    const g = vn(G[0], u, v) * 0.2 + vn(G[1], u, v) * 0.3 + vn(G[2], u, v) * 0.3 + vn(G[3], u, v) * 0.2;
    const w = vn(W[0], u, v) * 0.5 + vn(W[1], u, v) * 0.28 + vn(W[2], u, v) * 0.14 + vn(W[3], u, v) * 0.08;
    const s = vn(S[0], u, v) * 0.5 + vn(S[1], u, v) * 0.5;
    d[o] = clamp((g - 0.5) * 1.8 + 0.5, 0, 1) * 255; d[o + 1] = clamp((w - 0.5) * 1.7 + 0.5, 0, 1) * 255; d[o + 2] = s * 255; d[o + 3] = 255;
  }
  return d;
}

function gpuHint(name) {
  const s = (name || '').toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|basic render|microsoft basic/.test(s)) return 'potato';
  if (/mali|adreno|powervr|videocore|tegra/.test(s)) return 'potato';
  if (/intel/.test(s) && !/iris|arc/.test(s)) return 'potato';     // Intel HD / UHD
  return 'ps3';                                                     // Iris Xe, Arc, Apple, NVIDIA, AMD: start PS3, auto climbs
}

// ---------------------------------------------------------------- renderer
const IST = 16; // floats per instance
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.meshes = []; this.lowH = 270; this.lights = []; this.post = { tint: [0, 0, 0, 0], flash: 0, scan: 1 };
    this.stats = { draws: 0, tris: 0, pts: 0, lights: 0, shadowTris: 0 };
    // look knobs (live-tunable: __deadline.eng.R.look)
    this.look = { exposure: 1.9, bloom: 0.04, bloomTh: 0.9, ao: 0.85, aoR: 0.85, vol: 0.35, volLights: 0.15, moonVol: 0.003, ca: 0, grain: 0, vign: 0.45, haze: 0.0022, emis: 3.0, boost: 3.2, blob: 0.55, lightK: 1.25 };
    this.ptCap = 12000; this.ptData = new Float32Array(this.ptCap * 8); this.ptN = 0; this.ptAddN = 0; this.ptAdd = new Float32Array(this.ptCap * 8);
    this.L = new Float32Array(256 * 4 * 3); this.cellsU8 = null;
    this.gpuMs = 0; this.cpuMs = 0; this.fps = 60; this.prof = false; this.profMs = {};
    this.world = 1; this.groundSrc = null; this.frameNo = 0; this.eye = [0, 30, 15];
    this._loadGfx();
    this._initGL();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this._initGL(); for (const m of this.meshes) this._upload(m); if (this.groundSrc) this.setGround(this.groundSrc, this.world); });
    this.resize(); this.setCamera([0, 30, 15], [0, 0, 0]);
  }

  // ---------------------------------------------------------------- tiers + persistence
  _loadGfx() {
    let s = {}; try { s = JSON.parse(localStorage.getItem(GFX_KEY) || '{}'); } catch (e) { s = {}; }
    const gl = this.gl, dbg = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuName = (dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '';
    const touch = matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
    this.hint = touch ? 'potato' : gpuHint(this.gpuName);
    const same = s.gpu === this.gpuName;
    this.mode = s.mode === 'manual' ? 'manual' : 'auto';
    this.tier = TIERS[s.tier] && (same || this.mode === 'manual') ? s.tier : this.hint;
    this.scale = same && s.scale ? clamp(s.scale, 0.5, 1) : 1;
    this.ac = { buf: new Float32Array(120), n: 0, t0: 0, last: 0, hold: 0, good: 0, probe: 0, upNeed: 5, upCount: 0 };
  }
  _saveGfx() { try { localStorage.setItem(GFX_KEY, JSON.stringify({ mode: this.mode, tier: this.tier, scale: this.scale, gpu: this.gpuName })); } catch (e) { } }
  get T() { return TIERS[this.tier]; }
  // 'auto' | 'ps3' | 'high' | 'retro' | 'potato'
  setTier(t) {
    if (t === 'auto') { this.mode = 'auto'; if (this.tier === 'retro') this.tier = this.hint; }
    else if (TIERS[t]) { this.mode = 'manual'; this.tier = t; }
    this.scale = 1; this._applyTier(); this._saveGfx();
  }
  tierList() { return [{ id: 'auto', label: 'AUTO', desc: 'picks the best tier your GPU holds at 60 fps' }, ...['ps3', 'high', 'retro', 'potato'].map((k) => ({ id: k, label: TIERS[k].label, desc: TIERS[k].desc }))]; }
  get gfx() { return { mode: this.mode, tier: this.tier, scale: this.scale, w: this.w, h: this.h, gpu: this.gpuName }; }
  _applyTier() {
    const gl = this.gl, T = this.T;
    this.P = this._programs(this.tier);
    this.canvas.style.imageRendering = T.pixel ? 'pixelated' : 'auto';
    if (this.groundTex) { gl.bindTexture(gl.TEXTURE_2D, this.groundTex); const f = T.pixel ? gl.NEAREST : gl.LINEAR; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); }
    this._cellTex(T.maxl);
    this.rtKey = ''; this.shKey = ''; this.ac.hold = performance.now() + 1500; this.ac.n = 0;
    this.resize();
  }

  // ---------------------------------------------------------------- GL resources
  _initGL() {
    const gl = this.gl;
    this.cbf = !!gl.getExtension('EXT_color_buffer_float');
    this.tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.qFree = []; this.qPend = []; this.qCur = null; this.pq = null; this.ppend = [];
    this.progCache = {}; this.rt = null; this.rtKey = ''; this.shKey = ''; this.sh = null; this.spot = null;
    this.emptyVAO = gl.createVertexArray();
    // particles
    this.ptVB = gl.createBuffer(); this.ptVAO = gl.createVertexArray(); gl.bindVertexArray(this.ptVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.ptVB);
    gl.bufferData(gl.ARRAY_BUFFER, this.ptData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);
    // light data: row 0 pos+radius, row 1 display colour*intensity + kind, row 2 linear colour (spec, haze)
    this.lightTex = this._tex2(256, 3, gl.RGBA32F, gl.NEAREST);
    this.boneTex = this._tex2(MAXBONES * 3, MAXSKIN, gl.RGBA32F, gl.NEAREST); this.boneData = new Float32Array(MAXBONES * 12 * MAXSKIN); this.boneN = 0;
    this.cellMaxl = 0; this.cellTexObj = null;
    // grade LUT
    this.lut = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, this.lut);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 32, 32, 32, 0, gl.RGBA, gl.UNSIGNED_BYTE, gradeLUT());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
    // detail noise
    this.detail = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.detail);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, detailTex()); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    // 1x1 stand-ins so every sampler always has a valid texture of the right kind
    this.black = this._tex2(1, 1, gl.RGBA8, gl.NEAREST, new Uint8Array([0, 0, 0, 255]));
    this.hdrFmt = this._pickHdr();
    this.groundTex = this._tex2(1, 1, gl.RGBA8, gl.NEAREST, new Uint8Array([40, 30, 30, 255])); this.groundTex1x1 = true;
    this._applyTier();
  }
  _tex2(w, h, ifmt, filter, data = null) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, ifmt, w, h);
    if (data) {
      const f = { [gl.RGBA8]: [gl.RGBA, gl.UNSIGNED_BYTE], [gl.RGBA32F]: [gl.RGBA, gl.FLOAT], [gl.R8UI]: [gl.RED_INTEGER, gl.UNSIGNED_BYTE] }[ifmt];
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, f[0], f[1], data);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  _fbo(color, depth) {
    const gl = this.gl, f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    else { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return ok ? f : null;
  }
  _pickHdr() {
    const gl = this.gl;
    if (!this.cbf) return null;
    for (const f of [gl.R11F_G11F_B10F, gl.RGBA16F]) {
      const t = this._tex2(4, 4, f, gl.LINEAR), fb = this._fbo(t, null);
      gl.deleteTexture(t); if (fb) { gl.deleteFramebuffer(fb); return f; }
    }
    return null;
  }
  _cellTex(maxl) {
    const gl = this.gl;
    if (this.cellMaxl === maxl && this.cellTexObj) return;
    if (this.cellTexObj) gl.deleteTexture(this.cellTexObj);
    this.cellMaxl = maxl; this.cellsU8 = new Uint8Array(GRID * GRID * maxl); this.cellCnt = new Uint8Array(GRID * GRID);
    this.cellTexObj = this._tex2(GRID * maxl, GRID, gl.R8UI, gl.NEAREST);
  }
  _programs(tier) {
    if (this.progCache[tier]) return this.progCache[tier];
    const gl = this.gl, T = TIERS[tier], hdrenc = T.post === 'cine' && !this.hdrFmt;
    let d = `#define GRID ${GRID}\n#define MAXL ${T.maxl}\n`;
    if (T.linear) d += '#define LINEAR 1\n';
    if (T.flatn) d += '#define FLATN 1\n';
    if (T.spec) d += '#define SPEC 1\n';
    if (T.detail) d += '#define DETAIL 1\n';
    if (T.shadow) d += `#define SHADOW 1\n#define SHTAPS ${T.taps}\n`;
    if (T.spot) d += '#define SPOTSH 1\n';
    if (hdrenc) d += '#define HDRENC 1\n';
    const P = { scene: compile(gl, VS, FS, d), sceneCut: compile(gl, VS, FS, d + '#define CUT 1\n'), depth: compile(gl, SVS, SFS) };
    P.part = compile(gl, PVS, PFS, (T.linear ? '#define LINEAR 1\n' : '') + (T.soft ? '#define SOFT 1\n' : ''));
    if (T.post === 'cine') {
      let a = `#define GRID ${GRID}\n#define MAXL ${T.maxl}\n#define AOTAPS ${T.ao}\n#define VSTEPS ${T.vol}\n#define VOLL ${Math.min(6, T.maxl)}\n`;
      if (T.shadow) a += '#define SHADOW 1\n';
      if (T.ao || T.vol) { P.aov = compile(gl, FVS, AOV, a); P.blur = compile(gl, FVS, BLUR); }
      P.down = compile(gl, FVS, BDOWN, hdrenc ? '#define HDRENC 1\n' : ''); P.up = compile(gl, FVS, BUP);
      P.comp = compile(gl, FVS, COMP, (T.haze ? '#define HAZE 1\n' : '') + (T.ao || T.vol ? '#define AOV 1\n' : '') + (T.bloom ? '#define BLOOM 1\n' : '') + (hdrenc ? '#define HDRENC 1\n' : ''));
      P.fin = compile(gl, FVS, FIN, T.fxaa ? '#define FXAA 1\n' : '');
    } else P.simple = compile(gl, FVS, SIMPLE);
    // fixed sampler units
    gl.useProgram(P.scene.p); this._units(P.scene); gl.useProgram(P.sceneCut.p); this._units(P.sceneCut);
    gl.useProgram(P.depth.p); gl.uniform1i(P.depth.u.uBones, 7);
    gl.useProgram(P.part.p); gl.uniform1i(P.part.u.uDepth, 0); gl.uniform1i(P.part.u.uNoise, 1);
    if (P.aov) { gl.useProgram(P.aov.p); gl.uniform1i(P.aov.u.uDepth, 0); gl.uniform1i(P.aov.u.uLights, 1); gl.uniform1i(P.aov.u.uCells, 2); gl.uniform1i(P.aov.u.uShadow, 3); }
    if (P.blur) { gl.useProgram(P.blur.p); gl.uniform1i(P.blur.u.uSrc, 0); gl.uniform1i(P.blur.u.uDepth, 1); }
    if (P.comp) { gl.useProgram(P.comp.p); gl.uniform1i(P.comp.u.uScene, 0); gl.uniform1i(P.comp.u.uBloom, 1); gl.uniform1i(P.comp.u.uAOV, 2); gl.uniform1i(P.comp.u.uLUT, 3); }
    return this.progCache[tier] = P;
  }
  _units(S) {
    const gl = this.gl, u = S.u;
    gl.uniform1i(u.uBones, 7); gl.uniform1i(u.uGround, 0); gl.uniform1i(u.uLights, 1); gl.uniform1i(u.uCells, 2); gl.uniform1i(u.uShadow, 3); gl.uniform1i(u.uSpotSh, 4); gl.uniform1i(u.uDetail, 5);
  }
  // render targets for the current tier + size
  _targets() {
    const gl = this.gl, T = this.T, key = `${this.tier}|${this.w}x${this.h}|${this.hdrFmt}`;
    if (this.rtKey === key) return;
    this._freeTargets(); this.rtKey = key;
    const w = this.w, h = this.h, cine = T.post === 'cine', rt = { w, h };
    const cfmt = cine && this.hdrFmt ? this.hdrFmt : gl.RGBA8, filt = T.pixel ? gl.NEAREST : gl.LINEAR;
    rt.color = this._tex2(w, h, cfmt, filt); rt.depth = this._tex2(w, h, gl.DEPTH_COMPONENT24, gl.NEAREST);
    rt.fbo = this._fbo(rt.color, rt.depth); rt.fboC = this._fbo(rt.color, null);
    if (cine) {
      const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
      if (T.ao || T.vol) { rt.aov = [0, 1].map(() => { const t = this._tex2(hw, hh, gl.RGBA16F, gl.LINEAR); return { t, f: this._fbo(t, null) }; }); }
      rt.bloom = [];
      for (let i = 1; i <= T.bloom; i++) { const bw = Math.max(1, w >> i), bh = Math.max(1, h >> i); const t = this._tex2(bw, bh, this.hdrFmt || gl.RGBA16F, gl.LINEAR); rt.bloom.push({ t, f: this._fbo(t, null), w: bw, h: bh }); }
      rt.ldr = this._tex2(w, h, gl.RGBA8, gl.LINEAR); rt.ldrF = this._fbo(rt.ldr, null);
    }
    this.rt = rt;
  }
  _freeTargets() {
    const gl = this.gl, rt = this.rt; if (!rt) return;
    const kill = (t, f) => { if (t) gl.deleteTexture(t); if (f) gl.deleteFramebuffer(f); };
    kill(rt.color, rt.fbo); kill(rt.depth, rt.fboC); kill(rt.ldr, rt.ldrF);
    for (const a of rt.aov || []) kill(a.t, a.f); for (const b of rt.bloom || []) kill(b.t, b.f);
    this.rt = null;
  }
  _shadowTargets() {
    const gl = this.gl, T = this.T, key = `${T.shadow}|${T.spot}`;
    if (this.shKey === key) return; this.shKey = key;
    const mk = (res) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, res, res);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      return { t, f: this._fbo(null, t), res };
    };
    for (const s of [this.sh, this.spot]) if (s) { gl.deleteTexture(s.t); gl.deleteFramebuffer(s.f); }
    // a 1x1 compare texture keeps shadow samplers valid when a tier has no map
    this.sh = mk(T.shadow || 1); this.spot = mk(T.spot || 1);
  }

  // ---------------------------------------------------------------- public API (unchanged)
  setLowRes(h) { this.lowH = h || 270; this.resize(); }
  resize() {
    const c = this.canvas, T = this.T, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, c.clientWidth), ch = Math.max(1, c.clientHeight), dw = Math.max(1, Math.floor(cw * dpr)), dh = Math.max(1, Math.floor(ch * dpr));
    let w, h, bw, bh;
    if (T.pixel) { h = Math.min(this.lowH, dh); w = Math.max(1, Math.round(h * cw / ch)); bw = dw; bh = dh; }
    else {
      const s = T.dyn ? clamp(this.scale, T.dyn[0], T.dyn[1]) : 1;
      h = Math.max(120, Math.round(Math.min(T.h, dh) * s)); w = Math.max(1, Math.round(h * cw / ch)); bw = w; bh = h;
    }
    if (c.width !== bw) c.width = bw; if (c.height !== bh) c.height = bh;
    this.w = w; this.h = h; this.bw = bw; this.bh = bh;
  }
  _upload(m) {
    const gl = this.gl, d = m.src, vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, d.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 0, 0);
    const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, d.col, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    const nb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nb); gl.bufferData(gl.ARRAY_BUFFER, m.nrm, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.BYTE, true, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(2 + i); gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, IST * 4, i * 16); gl.vertexAttribDivisor(2 + i, 1); }
    m.bufs = [pb, cb, nb, ib];
    if (d.skin) {      // joints as plain 0..255 floats, weights normalised
      const jb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, jb); gl.bufferData(gl.ARRAY_BUFFER, d.skin.jnt, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 4, gl.UNSIGNED_BYTE, false, 0, 0);
      const wb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, wb); gl.bufferData(gl.ARRAY_BUFFER, d.skin.wgt, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(8); gl.vertexAttribPointer(8, 4, gl.UNSIGNED_BYTE, true, 0, 0);
      m.bufs.push(jb, wb);
    }
    gl.bindVertexArray(null);
    m.vao = vao; m.ib = ib; m.ibCap = 0;
  }
  addMesh(d) {
    const m = { id: this.meshes.length, n: d.n, scale: d.scale, cap: 64, data: new Float32Array(64 * IST), cnt: 0, ibCap: 0, static: false, src: d, smooth: !!d.smooth, _ground: undefined, skin: d.skin || null };
    m.nrm = makeNormals(d, false);
    this._upload(m);
    this.meshes.push(m); return m;
  }
  // per-frame instance submission
  inst(m, x, y, z, yaw, sx = 1, sy = 1, sz = 1, flash = 0, tr = 0, tg = 0, tb = 0, ta = 0, mode = 0, e1 = 0) {
    if (m.cnt >= m.cap) { const nd = new Float32Array(m.cap * 2 * IST); nd.set(m.data); m.data = nd; m.cap *= 2; }
    const o = m.cnt++ * IST, d = m.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = yaw; d[o + 4] = sx; d[o + 5] = sy; d[o + 6] = sz; d[o + 7] = flash;
    d[o + 8] = tr; d[o + 9] = tg; d[o + 10] = tb; d[o + 11] = ta; d[o + 12] = mode; d[o + 13] = e1; d[o + 14] = 0; d[o + 15] = 0;
  }
  // skinned characters: pose(mats) stores one bone palette (Float32Array, 12 floats a bone: the 3x4 rows of
  // bind -> posed, model space) and returns its row; instSkin draws a skinned mesh with that row. Every palette
  // lives in one float texture, so the player, followers and the select screen all skin in the same pass.
  pose(mats) {
    if (this.boneN >= MAXSKIN) return -1;
    const row = this.boneN++, nb = Math.min(MAXBONES, mats.length / 12 | 0);
    this.boneData.set(mats.subarray(0, nb * 12), row * MAXBONES * 12);
    return row;
  }
  instSkin(m, row, x, y, z, yaw, sx = 1, sy = 1, sz = 1, flash = 0, tr = 0, tg = 0, tb = 0, ta = 0, mode = 0, e1 = 0) {
    this.inst(m, x, y, z, yaw, sx, sy, sz, flash, tr, tg, tb, ta, mode, e1);
    if (row >= 0 && m.skin) m.data[(m.cnt - 1) * IST + 14] = row + 1;
  }
  // the hero back-light on the instance just submitted to m (0 = off, 1 = the player's default)
  rim(m, k = 1) { if (m.cnt) m.data[(m.cnt - 1) * IST + 15] = k; }
  pt(x, y, z, size, r, g, b, a, add = false) {
    if (add) { if (this.ptAddN >= this.ptCap) return; const o = this.ptAddN++ * 8, d = this.ptAdd; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = a; }
    else { if (this.ptN >= this.ptCap) return; const o = this.ptN++ * 8, d = this.ptData; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = a; }
  }
  // kind (optional): 'fire' (heat haze + glow), 'lamp' (downward light cone in the haze), 'fill' (diffuse only: no glint, no haze),
  // 'plain'. Omitted: guessed from colour, height and radius.
  light(x, y, z, radius, r, g, b, i, kind) {
    let k;
    if (kind === 'fire' || kind === 1) k = LK_FIRE; else if (kind === 'lamp' || kind === 2) k = LK_LAMP; else if (kind === 'plain' || kind === 0) k = LK_PLAIN; else if (kind === 'fill' || kind === 3) k = LK_FILL;
    else if (radius <= 6.5 && i <= 0.8 && Math.abs(r - 0.9) < 0.03 && Math.abs(g - 0.75) < 0.03 && Math.abs(b - 0.6) < 0.03) k = LK_FILL;   // the player's lantern
    else if (r > 0.9 && g > 0.45 && b > 0.15 && b < 0.5 && y >= 4 && y < 8 && radius >= 9 && radius <= 13) k = LK_LAMP;
    else if (r > 0.9 && g < 0.5 && b < 0.16 && radius >= 8) k = LK_FIRE;
    else k = LK_PLAIN;
    this.lights.push([x, y, z, radius, r, g, b, i, k, 0]);
  }
  setGround(canvas, world) {
    const gl = this.gl; this.world = world; this.groundSrc = canvas;
    if (!this.groundTex || this.groundTex1x1 !== false) { if (this.groundTex) gl.deleteTexture(this.groundTex); this.groundTex = gl.createTexture(); this.groundTex1x1 = false; }
    gl.bindTexture(gl.TEXTURE_2D, this.groundTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    const f = this.T.pixel ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  patchGround(ctx, x, y, w, h) {
    if (w <= 0 || h <= 0 || this.groundTex1x1 !== false) return;
    const gl = this.gl, img = ctx.getImageData(x, y, w, h);
    gl.bindTexture(gl.TEXTURE_2D, this.groundTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, img.data);
  }
  setCamera(eye, target, fovDeg = 38) {
    const asp = this.w / this.h;
    this.proj = M4.persp(fovDeg * Math.PI / 180, asp, 1, 400);
    this.view = M4.lookAt(eye, target, [0, 1, 0]);
    this.vp = M4.mul(this.proj, this.view); this.ivp = M4.inv(this.vp); this.eye = eye; this.fov = fovDeg;
  }
  // screen (css px of canvas) -> ground point at height y
  unproject(sx, sy, y = 0) {
    const nx = sx / this.canvas.clientWidth * 2 - 1, ny = 1 - sy / this.canvas.clientHeight * 2;
    const p = this._rayPlane(nx, ny, y, false); return [p[0], p[2]];
  }
  project(x, y, z) { // -> css px
    const c = M4.xform(this.vp, x, y, z); if (c[3] <= 0) return null;
    return [(c[0] / c[3] * 0.5 + 0.5) * this.canvas.clientWidth, (1 - (c[1] / c[3] * 0.5 + 0.5)) * this.canvas.clientHeight];
  }
  _rayPlane(nx, ny, y, clampT = true) {
    const a = M4.xform(this.ivp, nx, ny, -1), b = M4.xform(this.ivp, nx, ny, 1);
    const p0 = [a[0] / a[3], a[1] / a[3], a[2] / a[3]], p1 = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
    let t = (y - p0[1]) / (p1[1] - p0[1]); if (clampT) t = clamp(isFinite(t) ? t : 1, 0, 1);
    return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t];
  }

  // ---------------------------------------------------------------- perf: GPU timer, auto tier, dynamic res
  _gpuBegin() {
    const gl = this.gl, x = this.tq; if (!x || this.prof || this.qCur || this.qPend.length > 3) return;
    const q = this.qFree.pop() || gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, q); this.qCur = q;
  }
  _gpuEnd() { if (!this.qCur) return; this.gl.endQuery(this.tq.TIME_ELAPSED_EXT); this.qPend.push(this.qCur); this.qCur = null; }
  _gpuPoll() {
    const gl = this.gl, x = this.tq; if (!x) return;
    while (this.qPend.length) {
      const q = this.qPend[0]; if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const bad = gl.getParameter(x.GPU_DISJOINT_EXT), ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      this.qPend.shift(); this.qFree.push(q);
      if (!bad) { const ms = ns / 1e6; this.gpuMs = this.gpuMs ? this.gpuMs * 0.85 + ms * 0.15 : ms; this.gpuOk = true; }
    }
    while (this.ppend.length) {
      const [name, q] = this.ppend[0]; if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const bad = gl.getParameter(x.GPU_DISJOINT_EXT), ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      this.ppend.shift(); gl.deleteQuery(q);
      if (!bad) this.profMs[name] = (this.profMs[name] || 0) * 0.9 + ns / 1e6 * 0.1;
    }
  }
  _pb(name) { // per-pass GPU profile (R.prof = true)
    const gl = this.gl, x = this.tq; if (!this.prof || !x) return;
    if (this.pq) { gl.endQuery(x.TIME_ELAPSED_EXT); this.ppend.push([this.pqn, this.pq]); this.pq = null; }
    if (name && this.ppend.length < 64) { this.pq = gl.createQuery(); this.pqn = name; gl.beginQuery(x.TIME_ELAPSED_EXT, this.pq); }
  }
  _auto(now) {
    const A = this.ac, dt = now - (A.last || now); A.last = now;
    if (dt > 0) this.fps = this.fps * 0.95 + (1000 / dt) * 0.05;
    if (dt <= 0 || dt > 250 || document.hidden) { A.n = 0; A.t0 = now; return; }
    A.buf[A.n % 120] = dt; A.n++;
    if (now - A.t0 < 1200 || A.n < 20) return;
    const k = Math.min(A.n, 120), s = Array.from(A.buf.subarray(0, k)).sort((a, b) => a - b), med = s[k >> 1], p80 = s[Math.floor(k * 0.8)];
    A.n = 0; A.t0 = now; if (now < A.hold) return;
    const T = this.T, gpu = this.gpuMs, timed = this.gpuOk && gpu > 0;
    const slowFrames = med > 18.5 || p80 > 25;
    // with a GPU timer only blame the GPU when it is actually the long pole
    const gpuHeavy = timed ? gpu > 12.5 : slowFrames, gpuLight = timed ? gpu < 7 : !slowFrames;
    const idx = SCALES.indexOf(SCALES.reduce((a, b) => Math.abs(b - this.scale) < Math.abs(a - this.scale) ? b : a));
    const min = T.dyn ? T.dyn[0] : 1;
    let changed = false;
    if (T.dyn && gpuHeavy && slowFrames) {
      if (this.scale > min + 1e-3) { this.scale = Math.max(min, SCALES[Math.min(SCALES.length - 1, idx + 1)]); changed = true; A.upNeed = Math.min(40, A.upNeed * 2); }
      else if (this.mode === 'auto' && LADDER.indexOf(this.tier) > 0) { this.tier = LADDER[LADDER.indexOf(this.tier) - 1]; this.scale = 1; this._applyTier(); changed = true; A.upNeed = 20; }
      A.good = 0;
    } else if (T.dyn && gpuLight && !slowFrames) {
      A.good++;
      const want = timed ? 2 : A.upNeed;
      if (A.good >= want && this.scale < 1 - 1e-3) { this.scale = SCALES[Math.max(0, idx - 1)]; changed = true; A.good = 0; }
      else if (this.mode === 'auto' && this.scale >= 1 - 1e-3 && timed && A.good >= 4) {
        const up = LADDER[LADDER.indexOf(this.tier) + 1];
        if (up && gpu < (this.tier === 'potato' ? 3.2 : 3.6)) { this.tier = up; this.scale = up === 'high' ? 0.8 : 0.9; this._applyTier(); changed = true; A.good = 0; }
      }
    } else A.good = 0;
    if (changed) { A.hold = now + 1500; this.resize(); this._saveGfx(); }
  }
  // one line for the admin panel: tier, internal res, GPU/CPU ms, fps, lights
  perfLine() {
    const T = this.T, p = this.prof ? ' | ' + Object.entries(this.profMs).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' ') : '';
    return `${T.label}${this.mode === 'auto' ? ' auto' : ''} ${this.w}x${this.h}${T.dyn ? ' s' + this.scale.toFixed(2) : ''} | gpu ${this.gpuOk ? this.gpuMs.toFixed(1) + 'ms' : 'n/a'} cpu ${this.cpuMs.toFixed(1)}ms | ${this.fps.toFixed(0)}fps | L${this.stats.lights}${T.shadow ? ' sh' + T.shadow : ''}${p}`;
  }

  // ---------------------------------------------------------------- lights -> grid
  _buildLights(env) {
    const gl = this.gl, T = this.T, Ls = this.lights, L = this.L, maxl = T.maxl, cells = this.cellsU8, cnt = this.cellCnt;
    const gx = Math.floor(this.gridC[0] / CELL) * CELL - GRID * CELL / 2, gz = Math.floor(this.gridC[1] / CELL) * CELL - GRID * CELL / 2;
    this.gridO = [gx, gz];
    const ext = GRID * CELL, idx = this._lidx || (this._lidx = []); idx.length = 0;
    for (let i = 0; i < Ls.length; i++) {
      const l = Ls[i]; if (l[7] <= 0.02 || l[3] <= 0) continue;
      if (l[0] + l[3] < gx || l[0] - l[3] > gx + ext || l[2] + l[3] < gz || l[2] - l[3] > gz + ext) continue;
      l[9] = l[7] * Math.max(l[4], l[5], l[6]) * l[3]; idx.push(i);
    }
    idx.sort((a, b) => Ls[b][9] - Ls[a][9]);   // brightest first: they win the cell slots
    if (idx.length > MAXLIGHTS) idx.length = MAXLIGHTS;
    cells.fill(0); cnt.fill(0);
    const lk = T.linear ? this.look.lightK : 1;
    for (let j = 0; j < idx.length; j++) {
      const l = Ls[idx[j]], id = j + 1, o = id * 4, o2 = (256 + id) * 4, o3 = (512 + id) * 4;
      L[o] = l[0]; L[o + 1] = l[1]; L[o + 2] = l[2]; L[o + 3] = l[3];
      L[o2] = l[4] * l[7]; L[o2 + 1] = l[5] * l[7]; L[o2 + 2] = l[6] * l[7]; L[o2 + 3] = l[8];
      if (T.linear) { const f = l[8] === LK_FILL ? 0 : lk; L[o3] = lin(l[4] * l[7]) * f; L[o3 + 1] = lin(l[5] * l[7]) * f; L[o3 + 2] = lin(l[6] * l[7]) * f; }
      const r = l[3], x0 = Math.max(0, Math.floor((l[0] - r - gx) / CELL)), x1 = Math.min(GRID - 1, Math.floor((l[0] + r - gx) / CELL));
      const z0 = Math.max(0, Math.floor((l[2] - r - gz) / CELL)), z1 = Math.min(GRID - 1, Math.floor((l[2] + r - gz) / CELL));
      const r2 = r * r;
      for (let cz = z0; cz <= z1; cz++) {
        const zc = clamp(l[2], gz + cz * CELL, gz + cz * CELL + CELL) - l[2];
        for (let cx = x0; cx <= x1; cx++) {
          const xc = clamp(l[0], gx + cx * CELL, gx + cx * CELL + CELL) - l[0];
          if (xc * xc + zc * zc > r2) continue;
          const c = cz * GRID + cx; if (cnt[c] >= maxl) continue;
          cells[(cz * GRID + cx) * maxl + cnt[c]] = id; cnt[c]++;
        }
      }
    }
    this.stats.lights = idx.length; this.litIdx = idx;
    gl.bindTexture(gl.TEXTURE_2D, this.lightTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 3, gl.RGBA, gl.FLOAT, L);
    gl.bindTexture(gl.TEXTURE_2D, this.cellTexObj); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GRID * maxl, GRID, gl.RED_INTEGER, gl.UNSIGNED_BYTE, cells);
  }

  // ---------------------------------------------------------------- shadow maps
  _fitShadow(env) {
    const Ld = norm3(env.moonDir || env.sunDir), res = this.sh.res;
    const V = M4.lookAt([0, 0, 0], Ld, Math.abs(Ld[1]) > 0.98 ? [0, 0, -1] : [0, 1, 0]);
    const y0 = env.focus[1];
    let x0 = 1e9, x1 = -1e9, ya = 1e9, yb = -1e9, za = 1e9, zb = -1e9, gx = 0, gz = 0;
    for (const nx of [-1, 1]) for (const ny of [-1, 1]) for (const yy of [y0 - 0.5, y0 + 6]) {
      const p = this._rayPlane(nx, ny, yy); if (yy < y0) { gx += p[0] / 4; gz += p[2] / 4; }
      const v = M4.xform(V, p[0], p[1], p[2]);
      x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); ya = Math.min(ya, v[1]); yb = Math.max(yb, v[1]); za = Math.min(za, v[2]); zb = Math.max(zb, v[2]);
    }
    let size = Math.max(x1 - x0, yb - ya) + 6; size = Math.ceil(size / 8) * 8;
    const tx = size / res, cx = Math.round((x0 + x1) / 2 / tx) * tx, cy = Math.round((ya + yb) / 2 / tx) * tx;
    const O = M4.ortho(cx - size / 2, cx + size / 2, cy - size / 2, cy + size / 2, -(zb + 170), -(za - 12));
    this.shVP = M4.mul(O, V); this.shMat = M4.mul(BIAS, this.shVP); this.shTexelW = tx; this.shTexelUV = 1 / res;
    this.gridC = [gx, gz];
  }
  _fitSpot(env) {
    const s = env.spot, d = env.spotDir, dir = norm3([d[0], -0.3, d[1]]);
    const fov = Math.min(2.6, 2 * Math.acos(clamp(s[3], -1, 1)) + 0.45);
    const V = M4.lookAt([s[0], s[1], s[2]], [s[0] + dir[0], s[1] + dir[1], s[2] + dir[2]], [0, 1, 0]);
    this.spVP = M4.mul(M4.persp(fov, 1, 0.3, Math.max(4, d[2])), V); this.spMat = M4.mul(BIAS, this.spVP);
  }
  _depthPass(target, vp, offF, offU) {
    const gl = this.gl, P = this.P.depth; let tris = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.f); gl.viewport(0, 0, target.res, target.res);
    gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(offF, offU);
    gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, vp);
    for (const m of this.meshes) {
      if (!m.cnt || m.ground) continue;
      gl.bindVertexArray(m.vao); gl.uniform1f(P.u.uScale, m.scale);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, m.cnt); tris += m.n / 3 * m.cnt;
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    return tris;
  }

  // ---------------------------------------------------------------- frame
  render(env) {
    const gl = this.gl; if (this.lost || gl.isContextLost()) { this._reset(); return; }
    const t0 = performance.now(); this.frameNo++;
    this._gpuPoll(); this._auto(t0); this.resize(); this._targets(); this._shadowTargets();
    const T = this.T, rt = this.rt, look = this.look, cine = T.post === 'cine';
    this._gpuBegin(); this._pb('setup');
    // instance buffers once per frame, shared by every pass
    for (const m of this.meshes) {
      if (!m.cnt) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.ib);
      if (m.cnt > m.ibCap) { gl.bufferData(gl.ARRAY_BUFFER, m.data.byteLength, gl.DYNAMIC_DRAW); m.ibCap = m.cap; }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.data, 0, m.cnt * IST);
    }
    // bone palettes (unit 7 is theirs alone; unit 0 is left active so later texture creation never lands on it)
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.boneTex);
    if (this.boneN) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAXBONES * 3, this.boneN, gl.RGBA, gl.FLOAT, this.boneData, 0);
    gl.activeTexture(gl.TEXTURE0);
    // colours: the lead tunes env in display space; linear tiers convert
    const cv = T.linear ? (c) => [lin(c[0]), lin(c[1]), lin(c[2])] : (c) => c;
    const amb = env.amb, sunCol = env.sunCol, sunLin = [lin(sunCol[0]), lin(sunCol[1]), lin(sunCol[2])], fog = cv(env.fog), sunDir = norm3(env.moonDir || env.sunDir);
    this._fitShadow(env);           // also centres the light grid on the view footprint
    this._buildLights(env);
    this.stats.shadowTris = 0;
    if (T.shadow) { this._pb('shadow'); this.stats.shadowTris += this._depthPass(this.sh, this.shVP, 1.6, 3.0); }
    if (T.spot) { this._pb('spot'); this._fitSpot(env); this.stats.shadowTris += this._depthPass(this.spot, this.spVP, 2.0, 4.0); }

    // ---- scene
    this._pb('scene');
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fbo); gl.viewport(0, 0, this.w, this.h);
    let fc = fog; if (cine && !this.hdrFmt) fc = fog.map((v) => Math.sqrt(v / 8));
    gl.clearColor(fc[0], fc[1], fc[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.groundTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.lightTex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.cellTexObj);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.sh.t);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.spot.t);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.detail);
    const cuts = this._cutaway(env), cutN = cuts.length;
    const setU = (S) => {
      const u = S.u; gl.useProgram(S.p);
      gl.uniformMatrix4fv(u.uVP, false, this.vp);
      gl.uniform3fv(u.uAmb, amb); gl.uniform3fv(u.uSunDir, sunDir); gl.uniform3fv(u.uSunCol, sunCol); gl.uniform3fv(u.uSunLin, sunLin);
      gl.uniform3fv(u.uFog, fog); gl.uniform3fv(u.uFocus, env.focus); gl.uniform3fv(u.uEye, this.eye); gl.uniform1f(u.uFogR, env.fogR);
      gl.uniform1f(u.uTime, env.time); gl.uniform1f(u.uWorld, this.world || 1); gl.uniform1f(u.uEmisK, T.linear ? look.emis : 1);
      gl.uniform4fv(u.uSpot, env.spot); gl.uniform4fv(u.uSpotDir, env.spotDir);
      gl.uniform4f(u.uGrid, this.gridO[0], this.gridO[1], 1 / CELL, GRID);
      if (T.shadow) { gl.uniformMatrix4fv(u.uShadowMat, false, this.shMat); gl.uniform2f(u.uShadowK, this.shTexelUV, this.shTexelW * 1.5); }
      if (T.spot) { gl.uniformMatrix4fv(u.uSpotMat, false, this.spMat); gl.uniform1f(u.uSpotTexel, 1 / this.spot.res); }
    };
    if (cutN) {
      setU(this.P.sceneCut); const cu = this.P.sceneCut.u, cb = this._cutB || (this._cutB = new Float32Array(8)), cy = this._cutY || (this._cutY = new Float32Array(2)), cl = this._cutL || (this._cutL = new Float32Array(2));
      // the slice reaches past the footprint by c.pad (default 0.5 m) so cornices, neon bands and signs go with the walls
      for (let i = 0; i < cutN; i++) { const c = cuts[i], pd = c.pad ?? 0.5; cb[i * 4] = c.x0 - pd; cb[i * 4 + 1] = c.z0 - pd; cb[i * 4 + 2] = c.x1 + pd; cb[i * 4 + 3] = c.z1 + pd; cy[i] = c.cur; cl[i] = c.inside ? c.lowCur : 1e9; }
      gl.uniform4fv(cu.uCutB, cb); gl.uniform1fv(cu.uCutY, cy); gl.uniform1fv(cu.uCutL, cl); gl.uniform1i(cu.uCutN, cutN);
    }
    const uCut = this.P.sceneCut.u;
    setU(this.P.scene); const uS = this.P.scene.u;
    let draws = 0, tris = 0, cur = this.P.scene;
    const drawMesh = (m) => {
      // the static city goes through the cutaway program while a cut is live: no face culling there, back faces become caps
      const sliced = cutN > 0 && m.keep && !m.ground, want = sliced ? this.P.sceneCut : this.P.scene;
      if (want !== cur) { gl.useProgram(want.p); cur = want; if (sliced) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE); }
      const u = cur === this.P.scene ? uS : uCut;
      gl.bindVertexArray(m.vao); gl.uniform1f(u.uScale, m.scale); gl.uniform1f(u.uGroundMode, m.ground ? 1 : 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, m.cnt); draws++; tris += m.n / 3 * m.cnt;
    };
    // big static occluders first, dynamic things next, the full-screen ground last (early-z rejects what is covered)
    for (const m of this.meshes) if (m.cnt && m.keep && !m.ground) drawMesh(m);
    for (const m of this.meshes) if (m.cnt && !m.keep && !m.ground) drawMesh(m);
    for (const m of this.meshes) if (m.cnt && m.ground) drawMesh(m);
    this.stats.draws = draws; this.stats.tris = tris;

    // ---- particles: alpha then additive
    this._pb('particles');
    const Q = this.P.part; gl.useProgram(Q.p); gl.uniformMatrix4fv(Q.u.uVP, false, this.vp);
    gl.uniform1f(Q.u.uPx, this.h / (2 * Math.tan(this.fov * Math.PI / 360)));
    gl.bindVertexArray(this.ptVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.ptVB);
    gl.enable(gl.BLEND); gl.depthMask(false);
    if (T.soft) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fboC); gl.disable(gl.DEPTH_TEST);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rt.depth); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.detail);
      gl.uniform2f(Q.u.uNF, 1, 400); gl.uniformMatrix4fv(Q.u.uIVP, false, this.ivp); gl.uniform2f(Q.u.uRes, this.w, this.h); gl.uniform1f(Q.u.uBlobA, look.blob); gl.uniform1f(Q.u.uT, (env.time || 0) % 1000);
    }
    if (this.ptN) { gl.uniform1f(Q.u.uBoost, 1); if (T.soft) gl.uniform1f(Q.u.uAdd, 0); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ptData, 0, this.ptN * 8); gl.drawArrays(gl.POINTS, 0, this.ptN); }
    if (this.ptAddN) { gl.uniform1f(Q.u.uBoost, look.boost); if (T.soft) gl.uniform1f(Q.u.uAdd, 1); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ptAdd, 0, this.ptAddN * 8); gl.drawArrays(gl.POINTS, 0, this.ptAddN); }
    this.stats.pts = this.ptN + this.ptAddN; this.ptN = 0; this.ptAddN = 0;
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.emptyVAO);

    if (cine) this._cine(env, sunLin);
    else {
      this._pb('post');
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.bw, this.bh);
      const B = this.P.simple; gl.useProgram(B.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rt.color); gl.uniform1i(B.u.uTex, 0);
      gl.uniform4fv(B.u.uTint, this.post.tint); gl.uniform1f(B.u.uFlash, this.post.flash); gl.uniform1f(B.u.uScan, T.pixel && this.post.scan ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    this._pb(null); this._gpuEnd();
    gl.bindVertexArray(null);
    for (const m of this.meshes) if (!m.keep) m.cnt = 0;
    this.boneN = 0;
    this.lights.length = 0;
    this.cpuMs = this.cpuMs * 0.9 + (performance.now() - t0) * 0.1;
  }
  // env.cut: one box or an array of up to two, { x0, z0, x1, z1, y, b?, inside?, deck?, pad?, low? } (world.cutawaysFor).
  // Inside a box
  // the static city is sliced away above y. A new cut sweeps down from above and a dropped one sweeps back up, so walking
  // through a door or behind a tower never pops. A cut never slices what the player stands on.
  _cutaway(env) {
    const now = performance.now(), dt = Math.min(0.1, (now - (this._cutT || now)) / 1000); this._cutT = now;
    const S = this._cutS || (this._cutS = []), fy = env.focus ? env.focus[1] : 0;
    const want = !env.cut ? [] : Array.isArray(env.cut) ? env.cut : [env.cut];
    for (const s of S) s.live = false;
    for (const c of want) {
      if (!c || !(c.x1 > c.x0) || !(c.z1 > c.z0) || fy > c.y - 0.5) continue;
      const key = c.deck ? 'deck' : c.b !== undefined ? 'b' + c.b : `${c.x0 | 0},${c.z0 | 0}`;
      let s = S.find((q) => q.key === key);
      if (!s) { s = { key, cur: c.y + 40, lowCur: c.y + 40 }; S.push(s); }
      s.x0 = c.x0; s.z0 = c.z0; s.x1 = c.x1; s.z1 = c.z1; s.y = c.y; s.pad = c.deck ? 0 : c.pad; s.inside = !!c.inside; s.low = fy + (c.low ?? 1.2); s.live = true;
    }
    const k = 1 - Math.exp(-dt * 14);
    for (let i = S.length - 1; i >= 0; i--) {
      const s = S[i], target = s.live ? s.y : s.y + 40; s.cur += (target - s.cur) * k;
      if (s.inside) s.lowCur += ((s.live ? s.low : s.y + 40) - s.lowCur) * k;
      if (!s.live && s.cur > s.y + 38) S.splice(i, 1);
    }
    S.sort((a, b) => (b.live - a.live) || (a.cur - b.cur));   // live cuts win the two shader slots
    return S.length > 2 ? S.slice(0, 2) : S;
  }
  _reset() { for (const m of this.meshes) if (!m.keep) m.cnt = 0; this.boneN = 0; this.lights.length = 0; this.ptN = 0; this.ptAddN = 0; }

  _full(prog, fbo, w, h) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); gl.useProgram(prog.p); }
  _cine(env, sunCol) {
    const gl = this.gl, T = this.T, rt = this.rt, P = this.P, look = this.look, w = this.w, h = this.h;
    // ---- AO + volumetric haze at half res, then a depth-aware blur
    if (P.aov) {
      this._pb('aovol');
      const A = P.aov, hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
      this._full(A, rt.aov[0].f, hw, hh);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rt.depth);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.lightTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.cellTexObj);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.sh.t);
      const u = A.u;
      gl.uniformMatrix4fv(u.uIVP, false, this.ivp); gl.uniform3fv(u.uEye, this.eye); gl.uniform2f(u.uFull, w, h); gl.uniform2f(u.uNF, 1, 400);
      gl.uniform1f(u.uProj, h / (2 * Math.tan(this.fov * Math.PI / 360)));
      gl.uniform4f(u.uAO, look.aoR, 1.0, 0.04, 0);
      const gy = env.focus[1];
      gl.uniform4f(u.uVol, 0.02 * look.vol, 0.16, Math.max(env.focus[1], 0) + 10, look.volLights);
      gl.uniform3f(u.uMoonVol, sunCol[0] * look.moonVol / 0.02, sunCol[1] * look.moonVol / 0.02, sunCol[2] * look.moonVol / 0.02);
      gl.uniform1f(u.uGroundY, gy);
      gl.uniform4f(u.uGrid, this.gridO[0], this.gridO[1], 1 / CELL, GRID);
      if (T.shadow) gl.uniformMatrix4fv(u.uShadowMat, false, this.shMat);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const B = P.blur; gl.useProgram(B.p); gl.uniform2f(B.u.uNF, 1, 400);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, rt.depth);
      for (let i = 0; i < 2; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, rt.aov[1 - i].f);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rt.aov[i].t);
        gl.uniform2f(B.u.uDir, i === 0 ? 1 : 0, i === 0 ? 0 : 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    // ---- bloom pyramid
    if (T.bloom) {
      this._pb('bloom');
      const D = P.down, L = rt.bloom; gl.useProgram(D.p); gl.uniform1i(D.u.uSrc, 0); gl.activeTexture(gl.TEXTURE0);
      const th = look.bloomTh;
      for (let i = 0; i < L.length; i++) {
        const src = i === 0 ? rt.color : L[i - 1].t, sw = i === 0 ? w : L[i - 1].w, sh = i === 0 ? h : L[i - 1].h;
        gl.bindFramebuffer(gl.FRAMEBUFFER, L[i].f); gl.viewport(0, 0, L[i].w, L[i].h);
        gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform2f(D.u.uTexel, 1 / sw, 1 / sh); gl.uniform1f(D.u.uFirst, i === 0 ? 1 : 0);
        gl.uniform4f(D.u.uTh, th, th * 0.5, th * 0.5 * 2, 0.25 / (th * 0.5 + 1e-4));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      const U = P.up; gl.useProgram(U.p); gl.uniform1i(U.u.uSrc, 0);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = L.length - 1; i > 0; i--) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, L[i - 1].f); gl.viewport(0, 0, L[i - 1].w, L[i - 1].h);
        gl.bindTexture(gl.TEXTURE_2D, L[i].t); gl.uniform2f(U.u.uTexel, 0.5 / L[i].w, 0.5 / L[i].h); gl.uniform1f(U.u.uK, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.BLEND);
    }
    // ---- composite
    this._pb('comp');
    const C = P.comp, u = C.u; this._full(C, rt.ldrF, w, h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rt.color);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.bloom ? rt.bloom[0].t : this.black);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, P.aov ? rt.aov[0].t : this.black);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, this.lut);
    gl.uniform1f(u.uExpo, look.exposure * (env.exposure || 1)); gl.uniform1f(u.uBloomK, look.bloom * (env.bloom ?? 1) / Math.max(1, T.bloom - 1) * 2.5);
    gl.uniform1f(u.uAOK, look.ao); gl.uniform1f(u.uCA, look.ca * 0.02); gl.uniform1f(u.uTime, env.time); gl.uniform1f(u.uVign, look.vign);
    gl.uniform1f(u.uAsp, w / h); gl.uniform4fv(u.uTint, this.post.tint); gl.uniform1f(u.uFlash, this.post.flash);
    if (T.haze) { const hz = this._haze(env); gl.uniform4fv(u.uHaze, hz.data); gl.uniform1i(u.uHazeN, hz.n); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // ---- FXAA + grain into the canvas (the browser upscales it like a console scaler)
    this._pb('final');
    const F = P.fin; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.bw, this.bh); gl.useProgram(F.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rt.ldr); gl.uniform1i(F.u.uSrc, 0);
    gl.uniform2f(F.u.uRcp, 1 / w, 1 / h); gl.uniform1f(F.u.uTime, env.time); gl.uniform1f(F.u.uGrain, look.grain);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // heat sources -> screen-space shimmer columns (env.heat overrides: [[x,y,z,r], ...])
  _haze(env) {
    const out = this._hz || (this._hz = new Float32Array(32)); out.fill(0); let n = 0;
    const src = env.heat || this.litIdx.map((i) => this.lights[i]).filter((l) => l[8] === LK_FIRE).map((l) => [l[0], l[1] - 1.2, l[2], l[3] * 0.16]);
    const f = env.focus; src.sort((a, b) => ((a[0] - f[0]) ** 2 + (a[2] - f[2]) ** 2) - ((b[0] - f[0]) ** 2 + (b[2] - f[2]) ** 2));
    const ch = this.canvas.clientHeight, cw = this.canvas.clientWidth;
    for (const s of src) {
      if (n >= 8) break;
      const p = this.project(s[0], s[1], s[2]), p2 = this.project(s[0], s[1] + s[3] * 2, s[2]); if (!p || !p2) continue;
      const u = p[0] / cw, v = 1 - p[1] / ch; if (u < -0.2 || u > 1.2 || v < -0.2 || v > 1.3) continue;
      const r = Math.max(0.02, Math.abs(p2[1] - p[1]) / ch);
      out[n * 4] = u; out[n * 4 + 1] = v; out[n * 4 + 2] = r; out[n * 4 + 3] = this.look.haze; n++;
    }
    return { data: out, n };
  }
}

// readout for the admin panel: `${perfReadout(R)}`
export function perfReadout(R) { return R.perfLine(); }

// ---------------------------------------------------------------- input
export class Input {
  constructor(el) {
    this.keys = new Set(); this.pressed = new Set(); this.mx = 0; this.my = 0; this.mdown = false; this.mclick = false; this.rdown = false;
    this.el = el; this.touch = { move: null, aim: null }; this.isTouch = false; this.pad = null;
    addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      const k = e.key.toLowerCase(); if (!this.keys.has(k)) this.pressed.add(k); this.keys.add(k);
      if ([' ', 'tab', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => { this.keys.clear(); this.mdown = false; });
    el.addEventListener('mousemove', (e) => { const r = el.getBoundingClientRect(); this.mx = e.clientX - r.left; this.my = e.clientY - r.top; this.isTouch = false; });
    el.addEventListener('mousedown', (e) => { if (e.button === 0) { this.mdown = true; this.mclick = true; } if (e.button === 2) this.rdown = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mdown = false; if (e.button === 2) this.rdown = false; });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // touch: left half = move stick, right half = aim+fire stick
    const tstart = (e) => {
      this.isTouch = true;
      for (const t of e.changedTouches) {
        const side = t.clientX < innerWidth / 2 ? 'move' : 'aim';
        if (!this.touch[side]) this.touch[side] = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY };
      }
      e.preventDefault();
    };
    const tmove = (e) => { for (const t of e.changedTouches) for (const s of ['move', 'aim']) if (this.touch[s] && this.touch[s].id === t.identifier) { this.touch[s].x = t.clientX; this.touch[s].y = t.clientY; } e.preventDefault(); };
    const tend = (e) => { for (const t of e.changedTouches) for (const s of ['move', 'aim']) if (this.touch[s] && this.touch[s].id === t.identifier) this.touch[s] = null; };
    el.addEventListener('touchstart', tstart, { passive: false }); el.addEventListener('touchmove', tmove, { passive: false });
    el.addEventListener('touchend', tend); el.addEventListener('touchcancel', tend);
  }
  down(k) { return this.keys.has(k); }
  hit(k) { return this.pressed.has(k); }
  stick(s) {
    const t = this.touch[s]; if (!t) return null;
    const dx = t.x - t.ox, dy = t.y - t.oy, l = Math.hypot(dx, dy); if (l < 6) return { x: 0, y: 0, m: 0 };
    return { x: dx / l, y: dy / l, m: Math.min(1, l / 60) };
  }
  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : []; this.pad = null;
    for (const p of pads) if (p && p.connected) { this.pad = p; break; }
  }
  endFrame() { this.pressed.clear(); this.mclick = false; }
}

// ---------------------------------------------------------------- audio (procedural; nothing to download)
export class Audio {
  constructor() { this.ctx = null; this.muted = new URLSearchParams(location.search).has('mute'); this.vol = 0.5; this.voices = 0; this.music = null; }
  unlock() {
    if (this.ctx || this.muted) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = this.vol; this.master.connect(this.ctx.destination);
      const n = this.ctx.sampleRate; this.noise = this.ctx.createBuffer(1, n, n); const d = this.noise.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { this.ctx = null; }
  }
  setVol(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  _env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  noiseHit(freq, dur, peak = 0.4, q = 1, type = 'lowpass') {
    if (!this.ctx || this.voices > 24) return; const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.5 + Math.random();
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); this._env(g, t, 0.004, dur, peak);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + 0.05);
    this.voices++; s.onended = () => this.voices--;
  }
  tone(f0, f1, dur, type = 'square', peak = 0.15, delay = 0) {
    if (!this.ctx || this.voices > 24) return; const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); this._env(g, t, 0.005, dur, peak); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
    this.voices++; o.onended = () => this.voices--;
  }
  play(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'pistol': this.noiseHit(2400, 0.12, 0.35); this.tone(180, 60, 0.08, 'square', 0.12); break;
      case 'smg': this.noiseHit(3200, 0.07, 0.22); break;
      case 'shotgun': this.noiseHit(1200, 0.3, 0.55); this.tone(90, 40, 0.2, 'sawtooth', 0.2); break;
      case 'hmg': this.noiseHit(1800, 0.1, 0.3); this.tone(120, 50, 0.06, 'square', 0.1); break;
      case 'stake': this.tone(900, 200, 0.12, 'triangle', 0.18); this.noiseHit(4000, 0.05, 0.15, 1, 'highpass'); break;
      case 'launcher': this.tone(300, 80, 0.2, 'sine', 0.3); break;
      case 'boom': this.noiseHit(500, 0.7, 0.7); this.tone(70, 25, 0.6, 'sine', 0.5); break;
      case 'hit': this.noiseHit(900, 0.05, 0.12, 2, 'bandpass'); break;
      case 'kill': this.noiseHit(500, 0.12, 0.18, 1); break;
      case 'hurt': this.tone(220, 110, 0.18, 'sawtooth', 0.2); break;
      case 'groan': this.tone(70 + Math.random() * 40, 50, 0.6 + Math.random() * 0.4, 'sawtooth', 0.05); break;
      case 'pickup': this.tone(880, 1320, 0.08, 'square', 0.08); break;
      case 'xp': this.tone(1400 + Math.random() * 300, 2000, 0.04, 'sine', 0.04); break;
      case 'cash': this.tone(1600, 2400, 0.06, 'square', 0.05); this.tone(2400, 3200, 0.06, 'square', 0.05, 0.06); break;
      case 'level': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.14, 'square', 0.1, i * 0.07)); break;
      case 'card': this.tone(660, 990, 0.1, 'triangle', 0.15); break;
      case 'nova': this.tone(200, 900, 0.35, 'sawtooth', 0.15); this.noiseHit(700, 0.4, 0.3); break;
      case 'dash': this.noiseHit(2500, 0.2, 0.2, 1, 'highpass'); this.tone(500, 1200, 0.15, 'sine', 0.08); break;
      case 'feed': this.tone(140, 70, 0.3, 'sine', 0.3); this.noiseHit(400, 0.25, 0.2); break;
      case 'counter': this.tone(110, 55, 0.25, 'square', 0.25); this.noiseHit(1500, 0.2, 0.4); break;
      case 'taunt': [392, 392, 523].forEach((f, i) => this.tone(f, f * 0.98, 0.09, 'sawtooth', 0.1, i * 0.1)); break;
      case 'gear': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.18, 'triangle', 0.14, i * 0.09)); break;
      case 'buy': this.tone(523, 1046, 0.2, 'square', 0.12); break;
      case 'deny': this.tone(200, 150, 0.2, 'square', 0.1); break;
      case 'reload': this.noiseHit(3000, 0.04, 0.1, 3, 'bandpass'); this.noiseHit(2000, 0.05, 0.1, 3, 'bandpass'); break;
      case 'siren': this.tone(600, 900, 0.8, 'sawtooth', 0.08); this.tone(900, 600, 0.8, 'sawtooth', 0.08, 0.8); break;
      case 'radio': this.noiseHit(3000, 0.15, 0.08, 1, 'bandpass'); this.tone(1200, 1200, 0.06, 'square', 0.05, 0.15); break;
      case 'down': this.tone(300, 60, 1.0, 'sawtooth', 0.2); break;
    }
  }
  // tiny step sequencer: bass + hats, intensity 0..1 raises tempo and layers
  startMusic() {
    if (!this.ctx || this.music) return;
    const c = this.ctx, bus = c.createGain(); bus.gain.value = 0.35; bus.connect(this.master);
    const st = { bus, step: 0, next: c.currentTime + 0.1, intensity: 0, on: true };
    const bassline = [0, 0, 12, 0, 3, 0, 10, 7, 0, 0, 12, 0, 5, 3, 7, 10];
    const tick = () => {
      if (!st.on || !this.ctx) return;
      const bpm = 108 + st.intensity * 48, dt = 60 / bpm / 4;
      while (st.next < c.currentTime + 0.12) {
        const s = st.step % 16, t = st.next;
        const note = 41.2 * Math.pow(2, bassline[s] / 12);
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = note;
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300 + st.intensity * 900;
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dt * 0.9);
        o.connect(f); f.connect(g); g.connect(bus); o.start(t); o.stop(t + dt);
        if (s % 4 === 0) { const k = c.createOscillator(); k.type = 'sine'; k.frequency.setValueAtTime(120, t); k.frequency.exponentialRampToValueAtTime(40, t + 0.12); const kg = c.createGain(); kg.gain.setValueAtTime(0.5, t); kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.15); k.connect(kg); kg.connect(bus); k.start(t); k.stop(t + 0.16); }
        if (st.intensity > 0.3 && s % 2 === 1) { const h = c.createBufferSource(); h.buffer = this.noise; const hf = c.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = 7000; const hg = c.createGain(); hg.gain.setValueAtTime(0.08, t); hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.04); h.connect(hf); hf.connect(hg); hg.connect(bus); h.start(t); h.stop(t + 0.05); }
        if (st.intensity > 0.65 && s % 8 === 4) { const sn = c.createBufferSource(); sn.buffer = this.noise; const sf = c.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1800; const sg = c.createGain(); sg.gain.setValueAtTime(0.25, t); sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); sn.connect(sf); sf.connect(sg); sg.connect(bus); sn.start(t); sn.stop(t + 0.13); }
        st.next += dt; st.step++;
      }
      st.timer = setTimeout(tick, 25);
    };
    this.music = st; tick();
  }
  setIntensity(v) { if (this.music) this.music.intensity = v; }
  stopMusic() { if (this.music) { this.music.on = false; clearTimeout(this.music.timer); try { this.music.bus.disconnect(); } catch (e) { } this.music = null; } }
}
