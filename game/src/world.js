// DEADLINE world: the designed Atlanta. A map file (game/assets/maps/atlanta.json, edited in studio/map/builder.html)
// lays out districts, named roads, the broken Downtown Connector, the MARTA viaduct, parks, lots and landmarks, plus the
// run's marker candidates. This generator turns it into the playable city with seeded variation: parcels and buildings
// per district style, enterable ground floors (walls, doors, furniture), props in non-overlapping sidewalk slots, fire,
// the painted ground (blood stays on it), the horde flow field, and the merged static city mesh (one draw call).
// Kit meshes from deadline-worldkit (game/assets/models/world/manifest.json) replace the procedural pieces as they land.
import { MeshBuilder, RNG, loadDZM } from './engine.js';
import { MACHINES } from './data.js';
import * as K from './citykit.js';

export const W = 384;          // metres
export const GPX = 4;          // ground texture pixels per metre
export const FF = 2;           // flow field cell size (m)
const FN = W / FF, N2 = W * W;
export const CEIL = 3.4;       // ground-floor ceiling of enterable buildings; the cutaway slices just under it

// zones
const ZB = 0, ZROAD = 1, ZWALK = 2, ZAREA = 4, ZRAIL = 5, ZFWY = 6, ZEDGE = 7, ZYARD = 8, ZFLOOR = 9, ZLAND = 10;
// ground materials: [r, g, b, noise]
const M = { ASPH: 0, WALK: 1, GRIME: 2, CLAY: 3, GRASS: 4, BALLAST: 5, PAVER: 6, LOT: 7, KUDZU: 8, WOOD: 9, TILE: 10, PAD: 11, UNDER: 12, TURF: 13, GRAVEL: 14, CARPET: 15, DIRT: 16, EDGE: 17, INFIELD: 18, LINO: 19, CHECK: 20 };
const GCOL = [[44, 45, 49, 7], [100, 98, 93, 7], [52, 50, 47, 9], [112, 68, 46, 12], [62, 74, 46, 15], [76, 70, 64, 18], [96, 90, 84, 6], [47, 48, 52, 5], [46, 86, 38, 18],
  [98, 70, 48, 6], [138, 132, 120, 4], [88, 88, 92, 6], [56, 56, 60, 5], [54, 90, 48, 10], [90, 86, 80, 13], [112, 32, 36, 5], [94, 76, 58, 12], [30, 30, 32, 4], [132, 86, 56, 8], [122, 120, 108, 4], [150, 146, 138, 3]];
export const ROADKIND = { avenue: { w: 12, walk: 3 }, street: { w: 8, walk: 2.5 }, lane: { w: 6, walk: 2 }, alley: { w: 4, walk: 0 }, highway: { w: 14, walk: 2 } };
const ENTER_P = { rowshops: 0.55, houses: 0.42, strip: 0.6, towers: 0.25, industrial: 0.4, mansions: 0.35, kudzu: 0.5, projects: 0 };
export const STYLES = ['rowshops', 'houses', 'towers', 'projects', 'strip', 'industrial', 'mansions', 'kudzu'];

const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const clampi = (v, a, b) => v < a ? a : v > b ? b : v;
function segT(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1; return Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)); }
function polyRaster(pts, half, fn) {
  for (let s = 0; s < pts.length - 1; s++) {
    const [ax, az] = pts[s], [bx, bz] = pts[s + 1];
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - half)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + half));
    const z0 = Math.max(0, Math.floor(Math.min(az, bz) - half)), z1 = Math.min(W - 1, Math.ceil(Math.max(az, bz) + half)), h2 = half * half;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, pz = z + 0.5, t = segT(px, pz, ax, az, bx, bz), qx = ax + (bx - ax) * t - px, qz = az + (bz - az) * t - pz, d2 = qx * qx + qz * qz;
      if (d2 <= h2) fn(z * W + x, Math.sqrt(d2), s, t);
    }
  }
}
// round every bend of a polyline with an arc of radius R (quadratic, sampled every ~7 degrees)
export function fillet(pts, R) {
  if (!R || !pts || pts.length < 3) return (pts || []).map((p) => p.slice());
  const out = [pts[0].slice()];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1], l1 = Math.hypot(bx - ax, bz - az), l2 = Math.hypot(cx - bx, cz - bz);
    if (l1 < 0.01 || l2 < 0.01) continue;
    const u1x = (bx - ax) / l1, u1z = (bz - az) / l1, u2x = (cx - bx) / l2, u2z = (cz - bz) / l2, th = Math.acos(Math.max(-1, Math.min(1, u1x * u2x + u1z * u2z)));
    if (th < 0.04) { out.push([bx, bz]); continue; }
    const t = Math.min(R * Math.tan(th / 2), l1 * 0.45, l2 * 0.45), p1x = bx - u1x * t, p1z = bz - u1z * t, p2x = bx + u2x * t, p2z = bz + u2z * t, n = Math.max(2, Math.ceil(th / 0.12));
    for (let k = 0; k <= n; k++) { const s = k / n, a = (1 - s) * (1 - s), b = 2 * s * (1 - s), c = s * s; out.push([a * p1x + b * bx + c * p2x, a * p1z + b * bz + c * p2z]); }
  }
  out.push(pts[pts.length - 1].slice()); return out;
}
const FILLET = { avenue: 26, street: 16, lane: 10, highway: 40, alley: 0 };
function pickW(obj, r) { const e = Object.entries(obj || {}); let s = 0; for (const [, v] of e) s += v; let t = r() * s; for (const [k, v] of e) { t -= v; if (t <= 0) return k; } return e.length ? e[e.length - 1][0] : 'rowshops'; }
function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ------------------------------------------------------------------------------------------------ map + kit loading
const qs = (() => { try { return new URLSearchParams(location.search); } catch (e) { return new URLSearchParams(''); } })();
export const mapURL = (name) => new URL(`../assets/maps/${name}.json`, import.meta.url).href;
export async function fetchMap(name) { try { const r = await fetch(mapURL(name), { cache: 'no-store' }); if (r.ok) return await r.json(); } catch (e) { } return null; }
let MAP = (await fetchMap(qs.get('map') || 'atlanta')) || (await fetchMap('atlanta')) || fallbackMap();
export const getMap = () => MAP;
export function setMap(m) { MAP = m; }

// a kit piece at any yaw (vehicles). paint: repaint the authored red body of tintable cars, keeping its shading
function mergeKitA(mb, piece, x, y, z, ang, paint) {
  const d = piece.mesh, P = d.pos, C = d.col, s = d.scale, c = Math.cos(ang), n = Math.sin(ang), mp = mb.p, mc = mb.c;
  for (let i = 0; i < d.n; i++) {
    const lx = P[i * 3] * s, lz = P[i * 3 + 2] * s; mp.push(x + lx * c - lz * n, y + P[i * 3 + 1] * s, z + lx * n + lz * c);
    const R = C[i * 4], G = C[i * 4 + 1], B = C[i * 4 + 2], a = C[i * 4 + 3];
    if (paint && a !== 150 && R > 70 && R > G * 2.5 && B < G * 1.6) { const k = R / 148; mc.push(Math.min(255, paint[0] * k) | 0, Math.min(255, paint[1] * k) | 0, Math.min(255, paint[2] * k) | 0, a); }
    else mc.push(R, G, B, a);
  }
}
const VEH = { sedan: ['car_sedan', 'car_sedan', 'car_suv'], taxi: ['car_taxi'], police: ['car_police'], ambulance: ['ambulance'], army: ['army_truck'], tank: ['tank_army'], truck: ['truck_box'], bus: ['bus_marta'], pickup: ['car_suv'], van: ['car_suv', 'truck_box'] };
const WRECK = { sedan: ['wreck_sedan_burned', 'wreck_sedan_burned', 'wreck_suv_flipped'], taxi: ['wreck_sedan_burned'], police: ['wreck_sedan_burned'], bus: ['wreck_bus_burned'], pickup: ['wreck_suv_flipped'], van: ['wreck_suv_flipped'], truck: ['wreck_suv_flipped'] };
function vehiclePiece(p) {
  const list = (p.burnt ? WRECK : VEH)[p.kind2 || p.kind || 'sedan']; if (!list) return null;
  const h = (Math.imul((p.x * 7.13) | 0, 73856093) ^ Math.imul((p.z * 5.71) | 0, 19349663)) >>> 0, id = list[h % list.length];
  return KIT.pieces.get(id) || null;
}

// ---- deadline-worldkit models (game/assets/models/world/manifest.json). Piece front is local +X, footprint centred on the
// origin, collide = local [x0,z0,x1,z1,kind], lightSpots = local [x,y,z,r,g,b,radius]. Paths are relative to models/.
const MODELS = new URL('../assets/models/', import.meta.url);
export const KIT = { pieces: new Map(), loaded: false, count: 0 };
export const worldReady = (async () => {
  try {
    const res = await fetch(new URL('world/manifest.json', MODELS), { cache: 'no-store' }); if (!res.ok) return KIT;
    const man = await res.json(), list = Array.isArray(man) ? man : (man.pieces || man.models || man.items || []);
    await Promise.all(list.map(async (p) => {
      if (!p.id) return; const f = p.file || p.path || p.src || p.dzm || (p.id + '.dzm'); if (!/\.dzm$/i.test(f)) return;
      try {
        const mesh = await loadDZM(new URL(f.includes('/') ? f : 'world/' + f, MODELS).href);
        const b = p.bounds || [-(p.footprint?.[0] || 4) / 2, 0, -(p.footprint?.[1] || 4) / 2, (p.footprint?.[0] || 4) / 2, p.height || 4, (p.footprint?.[1] || 4) / 2];
        KIT.pieces.set(p.id, { ...p, mesh, b, depth: b[3] - b[0], width: b[5] - b[2] }); KIT.count++;
      } catch (e) { }
    }));
  } catch (e) { }
  KIT.loaded = true; return KIT;
})();
// where each kit piece belongs: districts (map ids), the lot styles it can fill, weight, cap per city.
// The club sits on Cheshire Bridge Rd (Buford corridor), where Atlanta's clubs actually are, not as Bankhead's emblem.
const RES = ['westend', 'zone6', 'cabbagetown', 'englishave', 'ballpark', 'bankhead'];
export const KITUSE = {
  bankhead_car_wash: { d: ['bankhead', 'englishave', 'westend', 'zone6', 'buford'], s: ['rowshops', 'strip', 'industrial'], w: 0.8, max: 2 },
  bankhead_gas_station: { d: ['bankhead', 'westend', 'zone6', 'buford', 'englishave', 'ballpark'], s: ['rowshops', 'strip'], w: 0.7, max: 2 },
  bankhead_strip_club: { d: ['buford'], s: ['strip', 'industrial'], w: 0.4, max: 1 },
  buckhead_mansion: { d: ['buckhead'], s: ['mansions'], w: 3 },
  buford_strip_mall: { d: ['buford'], s: ['strip'], w: 3, max: 4 },
  burned_precinct: { d: ['downtown', 'midtown', 'westend', 'zone6', 'centennial'], s: ['towers', 'rowshops'], w: 0.6, max: 1 },
  church_baptist: { d: [...RES, 'midtown'], s: ['rowshops', 'houses'], w: 0.45, max: 4 },
  fastfood_chicken: { d: [...RES, 'buford', 'midtown'], s: ['rowshops', 'strip'], w: 0.55, max: 4 },
  ruin_shell: { d: [...RES, 'downtown', 'railyard', 'midtown'], s: ['rowshops', 'kudzu', 'industrial'], w: 0.5, max: 6 },
  peachtree_rotunda_hotel: { d: ['downtown', 'centennial'], s: ['towers'], w: 1.2, max: 1 },
  peachtree_tower_slant: { d: ['downtown', 'midtown', 'buckhead', 'centennial'], s: ['towers'], w: 1, max: 3 },
  peachtree_tower_stepped: { d: ['downtown', 'midtown', 'buckhead'], s: ['towers'], w: 1, max: 3 },
  midtown_brick_midrise: { d: ['midtown', 'downtown', 'centennial', 'ballpark', 'buckhead'], s: ['towers', 'rowshops'], w: 1, max: 6 },
  midtown_parking_deck: { d: ['midtown', 'downtown', 'buckhead', 'centennial'], s: ['towers'], w: 0.6, max: 3 },
  midtown_podium_apts: { d: ['midtown', 'buckhead', 'ballpark'], s: ['towers'], w: 0.9, max: 4 },
  westend_brick_row: { d: ['westend', 'ballpark', 'cabbagetown', 'englishave', 'zone6', 'downtown'], s: ['rowshops'], w: 1.4 },
  westend_victorian: { d: ['westend', 'cabbagetown', 'englishave', 'ballpark'], s: ['houses'], w: 0.8 },
  westend_warehouse: { d: ['westend', 'railyard', 'cabbagetown', 'bankhead', 'englishave'], s: ['industrial', 'rowshops'], w: 1 },
  zone6_corner_store: { d: [...RES], s: ['rowshops', 'houses'], w: 0.8 },
  zone6_garden_apartments: { d: ['zone6', 'bankhead', 'westend', 'englishave', 'ballpark'], s: ['projects', 'houses'], w: 1 },
  zone6_shotgun_house: { d: [...RES], s: ['houses'], w: 1 },
  zone6_shotgun_house_blue: { d: [...RES], s: ['houses'], w: 1 },
  zone6_shotgun_house_white: { d: [...RES], s: ['houses'], w: 1 },
  zone6_shotgun_burned: { d: [...RES], s: ['houses'], w: 0.45 },
};
// local -> world for a piece whose front faces `face` (0 +z, 1 +x, 2 -z, 3 -x)
const FACE_ROT = [Math.PI / 2, 0, -Math.PI / 2, Math.PI];
function kitXform(face, cx, cz) {
  const a = FACE_ROT[face], c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
  return (lx, lz) => [cx + lx * c - lz * s, cz + lx * s + lz * c];
}
function kitRect(T, x0, z0, x1, z1) { const [a, b] = T(x0, z0), [c, d] = T(x1, z1); return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]; }
function mergeKit(mb, piece, x, y, z, face, tint) {
  const d = piece.mesh, P = d.pos, C = d.col, s = d.scale, T = kitXform(face, x, z), mp = mb.p, mc = mb.c;
  for (let i = 0; i < d.n; i++) {
    const [wx, wz] = T(P[i * 3] * s, P[i * 3 + 2] * s); mp.push(wx, y + P[i * 3 + 1] * s, wz);
    const a = C[i * 4 + 3];
    if (tint && a !== 150) mc.push(Math.min(255, C[i * 4] * tint[0]) | 0, Math.min(255, C[i * 4 + 1] * tint[1]) | 0, Math.min(255, C[i * 4 + 2] * tint[2]) | 0, a);
    else mc.push(C[i * 4], C[i * 4 + 1], C[i * 4 + 2], a);
  }
}

// a plain grid city, used only when the map file is missing
function fallbackMap() {
  const roads = [], markers = [];
  for (let i = 0; i < 6; i++) { const v = 34 + i * 63; roads.push({ id: 'ns' + i, name: '', kind: i === 3 ? 'avenue' : 'street', pts: [[v, 2], [v, 382]] }, { id: 'ew' + i, name: '', kind: 'street', pts: [[2, v], [382, v]] }); }
  for (const [x, z] of [[34, 8], [376, 34], [34, 376], [349, 376]]) markers.push({ type: 'start', x, z });
  for (let i = 0; i < 14; i++) markers.push({ type: 'gear', x: 30 + (i * 97) % 330, z: 30 + (i * 61) % 330, r: 14, tags: i % 4 === 0 ? ['hot'] : i % 4 === 1 ? ['arena', 'open'] : ['near', 'open'] });
  for (let i = 0; i < 10; i++) markers.push({ type: 'machine', x: 50 + (i * 113) % 300, z: 60 + (i * 71) % 300, r: 20 }, { type: 'survivor', x: 70 + (i * 89) % 280, z: 40 + (i * 53) % 300, r: 20 });
  for (let i = 0; i < 5; i++) markers.push({ type: 'box', x: 90 + i * 50, z: 120 + (i % 2) * 120, r: 20 }, { type: 'relay', x: 60 + i * 60, z: 300 - (i % 2) * 200, r: 20 });
  return { id: 'fallback', name: 'FALLBACK GRID', size: W, districts: [{ id: 'city', name: 'Atlanta', x0: 0, z0: 0, x1: W, z1: W, styles: { rowshops: 0.5, towers: 0.3, houses: 0.2 }, danger: 1, fire: 0.3, tags: ['A-TOWN'] }],
    roads, freeway: [], rails: [], areas: [], landmarks: [{ id: 'spire', kind: 'spire', x0: 166, z0: 170, x1: 190, z1: 194, h: 96 }], markers };
}

const DUMMY = { x: -9999, y: -9999, z: -9999 };

// ================================================================================================ the world
export class World {
  constructor(seed, map = MAP) {
    this.seed = seed >>> 0; this.map = map; this.r = RNG(this.seed);
    this.tiles = new Uint8Array(N2);          // 0 free, 1 wall, 2 low obstacle
    this.pfull = new Uint8Array(N2); this.part = new Map();   // exact collision: a solid tile is full, or holds the real rects that only partly cover it
    this.zone = new Uint8Array(N2); this.gmat = new Uint8Array(N2); this.dist = new Int8Array(N2).fill(-1);
    this.bidx = new Int16Array(N2).fill(-1); this.occ = new Uint8Array(N2); this.ridx = new Int16Array(N2).fill(-1);
    this.fwy = new Uint8Array(N2); this.rail = new Uint8Array(N2); this.elev = new Uint8Array(N2);
    this.buildings = []; this.lots = []; this.props = []; this.rubble = []; this.structs = []; this.paint = []; this.doors = []; this.lootSpots = [];
    this.barrels = []; this.machines = []; this.boxes = []; this.relays = []; this.gearSpots = []; this.survivorSpots = [];
    this.all = { lights: [], fireBarrels: [], fires: [], smokers: [] };
    this.blocksX = []; this.blocksZ = [];   // the city is not a cross-product grid any more; kept for old readers
    this.flow = new Uint16Array(FN * FN); this.flowQ = new Int32Array(FN * FN);
    this.decalDirty = null; this.fx = -1e9; this.fz = -1e9; this._cx = -1e9; this._cz = -1e9;
    this.generate();
  }
  rr(tag) { return RNG((this.seed ^ hashStr(String(tag))) >>> 0); }

  // ---------------------------------------------------------------- render sets, bounded around the player
  get lights() { this._cull(); return this._li; } set lights(v) { this.all.lights = v; this._cx = -1e9; }
  get fireBarrels() { this._cull(); return this._fb; } set fireBarrels(v) { this.all.fireBarrels = v; this._cx = -1e9; }
  get fires() { this._cull(); return this._fi; } set fires(v) { this.all.fires = v; this._cx = -1e9; }
  get smokers() { this._cull(); return this._sm; } set smokers(v) { this.all.smokers = v; this._cx = -1e9; }
  focus(x, z) { this.fx = x; this.fz = z; }
  _cull() {
    if (Math.abs(this.fx - this._cx) < 6 && Math.abs(this.fz - this._cz) < 6) return;
    this._cx = this.fx; this._cz = this.fz; const fx = this.fx, fz = this.fz, all = this.all;
    const near = (arr, R) => { const out = [], R2 = R * R; for (const o of arr) { const dx = o.x - fx, dz = o.z - fz; if (dx * dx + dz * dz < R2) out.push(o); } return out; };
    if (fx < -1e8) { this._fb = all.fireBarrels; this._fi = all.fires; this._sm = all.smokers; } else { this._fb = near(all.fireBarrels, 72); this._fi = near(all.fires, 82); this._sm = near(all.smokers, 112); }
    // main.js lights slot i only when hash(i) % 10 >= 6 and flickers it at 9: the world decides which lamps work, so each
    // lamp sits in a slot that matches its state and dead slots hold a far-away dummy
    const L = fx < -1e8 ? all.lights : near(all.lights, 78), out = []; let i = 0;
    for (const l of L) {
      for (; ;) { const h = (i * 2654435761 >>> 0) % 10; if (l.flicker ? h === 9 : (h >= 6 && h < 9)) break; out.push(DUMMY); i++; }
      out.push(l); i++;
    }
    this._li = out;
  }

  // ---------------------------------------------------------------- tiles
  t(x, z) { x |= 0; z |= 0; if (x < 0 || z < 0 || x >= W || z >= W) return 1; return this.tiles[z * W + x]; }
  // exact collision: the tile grid says where something is, the rects say exactly where (a 0.3 m post is 0.3 m, not a 1 m block)
  solid(x, z) {
    const tx = Math.floor(x), tz = Math.floor(z); if (tx < 0 || tz < 0 || tx >= W || tz >= W) return true;
    const i = tz * W + tx; if (!this.tiles[i]) return false; if (this.pfull[i]) return true;
    const L = this.part.get(i); if (!L) return true;
    for (const b of L) if (x >= b[0] && x < b[2] && z >= b[1] && z < b[3]) return true;
    return false;
  }
  hitCircle(x, z, rad) {
    const r2 = rad * rad, x0 = Math.floor(x - rad), x1 = Math.floor(x + rad), z0 = Math.floor(z - rad), z1 = Math.floor(z + rad);
    for (let tz = z0; tz <= z1; tz++) for (let tx = x0; tx <= x1; tx++) {
      if (tx < 0 || tz < 0 || tx >= W || tz >= W) return true;
      const i = tz * W + tx; if (!this.tiles[i]) continue;
      const L = this.pfull[i] ? null : this.part.get(i);
      if (!L) { const cx = Math.max(tx, Math.min(x, tx + 1)) - x, cz = Math.max(tz, Math.min(z, tz + 1)) - z; if (cx * cx + cz * cz < r2) return true; continue; }
      for (const b of L) {
        const bx0 = Math.max(b[0], tx), bz0 = Math.max(b[1], tz), bx1 = Math.min(b[2], tx + 1), bz1 = Math.min(b[3], tz + 1);
        const cx = Math.max(bx0, Math.min(x, bx1)) - x, cz = Math.max(bz0, Math.min(z, bz1)) - z; if (cx * cx + cz * cz < r2) return true;
      }
    }
    return false;
  }
  wall(x, z) { return this.t(Math.floor(x), Math.floor(z)) === 1; }
  fill(x0, z0, x1, z1, v) {
    for (let z = Math.max(0, Math.floor(z0)); z < Math.min(W, Math.ceil(z1)); z++)
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x1)); x++) {
        const i = z * W + x; this.tiles[i] = v;
        if (!v || (x0 <= x && x1 >= x + 1 && z0 <= z && z1 >= z + 1)) { this.pfull[i] = v ? 1 : 0; this.part.delete(i); continue; }
        if (this.pfull[i]) continue;
        let L = this.part.get(i); if (!L) this.part.set(i, L = []); L.push([x0, z0, x1, z1]);
      }
  }
  free(x0, z0, x1, z1) {
    for (let z = Math.floor(z0); z < Math.ceil(z1); z++) for (let x = Math.floor(x0); x < Math.ceil(x1); x++) if (this.t(x, z)) return false;
    return true;
  }
  // free of walls, props and reserved slots (doorways, crossings)
  clear(x0, z0, x1, z1) {
    for (let z = Math.floor(z0); z < Math.ceil(z1); z++) for (let x = Math.floor(x0); x < Math.ceil(x1); x++) {
      if (x < 2 || z < 2 || x >= W - 2 || z >= W - 2) return false; const i = z * W + x; if (this.tiles[i] || this.occ[i]) return false;
    }
    return true;
  }
  mark(x0, z0, x1, z1, v = 1) { for (let z = Math.max(0, Math.floor(z0)); z < Math.min(W, Math.ceil(z1)); z++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x1)); x++) this.occ[z * W + x] = Math.max(this.occ[z * W + x], v); }
  zoneAt(x, z) { x |= 0; z |= 0; return x < 0 || z < 0 || x >= W || z >= W ? ZEDGE : this.zone[z * W + x]; }
  // a prop that blocks movement (tile 2) and claims its slot
  solidProp(x0, z0, x1, z1, v = 2) { this.fill(x0, z0, x1, z1, v); this.mark(x0, z0, x1, z1, 2); }

  // ================================================================ generation
  generate() {
    this.layoutZones();
    this.findIntersections();
    this.chooseStart();
    this.findBlocks();
    this.buildFreeway(); this.buildRails();
    this.buildLandmarks();
    this.furnishAreas();
    for (const b of this.blocks) this.furnishBlock(b);
    this.checkpoints();
    this.streetFurniture();
    this.traffic();
    this.camps();
    this.setFires();
    this.scatter();
    this.connect();
    this.placeThings();
    this.finishGround();
    this.dangerGrid();
  }

  // ---------------------------------------------------------------- 1. zones: districts, areas, landmarks, freeway, rail, roads
  layoutZones() {
    const Mp = this.map, Z = this.zone, D = this.dist;
    this.districts = (Mp.districts || []).map((d, i) => ({ styles: { rowshops: 1 }, danger: 1, fire: 0.25, tags: [], ...d, i }));
    for (const d of this.districts) for (let z = clampi(d.z0 | 0, 0, W); z < clampi(Math.ceil(d.z1), 0, W); z++) for (let x = clampi(d.x0 | 0, 0, W); x < clampi(Math.ceil(d.x1), 0, W); x++) D[z * W + x] = d.i;
    this.areas = (Mp.areas || []).map((a, i) => ({ ...a, i, x0: Math.round(a.x0), z0: Math.round(a.z0), x1: Math.round(a.x1), z1: Math.round(a.z1) }));
    this.aidx = new Int16Array(N2).fill(-1);
    for (const a of this.areas) for (let z = clampi(a.z0, 0, W); z < clampi(a.z1, 0, W); z++) for (let x = clampi(a.x0, 0, W); x < clampi(a.x1, 0, W); x++) { Z[z * W + x] = ZAREA; this.aidx[z * W + x] = a.i; }
    this.landmarks = (Mp.landmarks || []).map((l, i) => ({ ...l, i, x0: Math.round(l.x0), z0: Math.round(l.z0), x1: Math.round(l.x1), z1: Math.round(l.z1) }));
    for (const l of this.landmarks) { if (l.kind === 'station' || l.kind === 'ferris') continue; for (let z = clampi(l.z0, 0, W); z < clampi(l.z1, 0, W); z++) for (let x = clampi(l.x0, 0, W); x < clampi(l.x1, 0, W); x++) Z[z * W + x] = ZLAND; }
    this.freeways = (Mp.freeway || []).map((f) => ({ w: 22, h: 9, breaks: [], ...f, pts: fillet(f.pts, f.curve ?? 46) }));
    for (const f of this.freeways) polyRaster(f.pts, f.w / 2, (i) => { Z[i] = ZFWY; this.fwy[i] = 1; this.elev[i] = 1; });
    this.railsL = (Mp.rails || []).map((r) => ({ w: 10, h: 7, elevated: true, ...r, pts: fillet(r.pts, r.curve ?? 34) }));
    for (const rl of this.railsL) polyRaster(rl.pts, rl.w / 2, (i) => { if (Z[i] !== ZFWY) Z[i] = ZRAIL; this.rail[i] = 1; if (rl.elevated) this.elev[i] = 1; });
    this.roads = (Mp.roads || []).map((rd, i) => { const k = ROADKIND[rd.kind] || ROADKIND.street; return { ...rd, i, w: rd.w || k.w, walk: rd.walk ?? k.walk, pts: fillet(rd.pts, rd.curve ?? FILLET[rd.kind] ?? 16) }; });
    for (const rd of this.roads) polyRaster(rd.pts, rd.w / 2 + rd.walk, (i) => { const z = Z[i]; if (z === ZB || z === ZAREA) { Z[i] = ZWALK; this.ridx[i] = rd.i; } });
    for (const rd of this.roads) polyRaster(rd.pts, rd.w / 2, (i) => { if (Z[i] !== ZLAND) { Z[i] = ZROAD; this.ridx[i] = rd.i; } });
    for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) if (x < 2 || z < 2 || x >= W - 2 || z >= W - 2) { Z[z * W + x] = ZEDGE; this.tiles[z * W + x] = 1; }
  }
  districtOf(x, z) { const i = this.dist[clampi(z | 0, 0, W - 1) * W + clampi(x | 0, 0, W - 1)]; return this.districts[i] || this.districts[0] || { id: 'city', name: 'Atlanta', styles: {}, danger: 1, fire: 0.25, tags: [] }; }

  findIntersections() {
    const X = []; const R = this.roads;
    for (let a = 0; a < R.length; a++) for (let b = a + 1; b < R.length; b++) {
      const A = R[a].pts, B = R[b].pts;
      for (let i = 0; i < A.length - 1; i++) for (let j = 0; j < B.length - 1; j++) {
        const [x1, z1] = A[i], [x2, z2] = A[i + 1], [x3, z3] = B[j], [x4, z4] = B[j + 1];
        const den = (x1 - x2) * (z3 - z4) - (z1 - z2) * (x3 - x4); if (Math.abs(den) < 1e-6) continue;
        const t = ((x1 - x3) * (z3 - z4) - (z1 - z3) * (x3 - x4)) / den, u = -((x1 - x2) * (z1 - z3) - (z1 - z2) * (x1 - x3)) / den;
        if (t < -0.002 || t > 1.002 || u < -0.002 || u > 1.002) continue;
        const x = x1 + t * (x2 - x1), z = z1 + t * (z2 - z1);
        if (X.some((q) => Math.hypot(q.x - x, q.z - z) < 3)) { const q = X.find((q) => Math.hypot(q.x - x, q.z - z) < 3); if (!q.roads.includes(a)) q.roads.push(a); if (!q.roads.includes(b)) q.roads.push(b); continue; }
        X.push({ x, z, roads: [a, b] });
      }
    }
    for (const q of X) q.rad = Math.max(...q.roads.map((i) => R[i].w / 2 + R[i].walk));
    this.inters = X;
  }
  nearInter(x, z, pad = 2) { for (const q of this.inters) if (Math.abs(q.x - x) < q.rad + pad && Math.abs(q.z - z) < q.rad + pad) return q; return null; }

  chooseStart() {
    const starts = (this.map.markers || []).filter((m) => m.type === 'start');
    const r = this.rr('start'), s = starts.length ? starts[(r() * starts.length) | 0] : { x: 20, z: 20 };
    this.startMarker = s; this.start = [s.x, s.z]; this.startMarkers = starts;
  }

  findBlocks() {
    const Z = this.zone, L = this.blab = new Int32Array(N2).fill(-1), blocks = [], stack = new Int32Array(N2);
    for (let s = 0; s < N2; s++) {
      if (Z[s] !== ZB || L[s] >= 0) continue;
      const id = blocks.length; let n = 0, sp = 0, x0 = W, z0 = W, x1 = 0, z1 = 0; const votes = new Map();
      stack[sp++] = s; L[s] = id;
      while (sp) {
        const i = stack[--sp], x = i % W, z = (i / W) | 0; n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
        const dv = this.dist[i]; votes.set(dv, (votes.get(dv) || 0) + 1);
        if (x > 0 && Z[i - 1] === ZB && L[i - 1] < 0) { L[i - 1] = id; stack[sp++] = i - 1; }
        if (x < W - 1 && Z[i + 1] === ZB && L[i + 1] < 0) { L[i + 1] = id; stack[sp++] = i + 1; }
        if (z > 0 && Z[i - W] === ZB && L[i - W] < 0) { L[i - W] = id; stack[sp++] = i - W; }
        if (z < W - 1 && Z[i + W] === ZB && L[i + W] < 0) { L[i + W] = id; stack[sp++] = i + W; }
      }
      let dv = -1, best = -1; for (const [k, v] of votes) if (v > best) { best = v; dv = k; }
      blocks.push({ i: id, n, x0, z0, x1: x1 + 1, z1: z1 + 1, dist: dv });
    }
    this.blocks = blocks;
    // summed-area table of buildable cells, for O(1) "is this rect inside a block" tests
    const S = this.sat = new Int32Array((W + 1) * (W + 1));
    for (let z = 0; z < W; z++) { let row = 0; for (let x = 0; x < W; x++) { row += Z[z * W + x] === ZB ? 1 : 0; S[(z + 1) * (W + 1) + x + 1] = S[z * (W + 1) + x + 1] + row; } }
  }
  inBlock(x0, z0, x1, z1) {
    x0 = Math.floor(x0); z0 = Math.floor(z0); x1 = Math.ceil(x1); z1 = Math.ceil(z1);
    if (x0 < 0 || z0 < 0 || x1 > W || z1 > W || x1 <= x0 || z1 <= z0) return false;
    const S = this.sat, w1 = W + 1, s = S[z1 * w1 + x1] - S[z0 * w1 + x1] - S[z1 * w1 + x0] + S[z0 * w1 + x0];
    if (s !== (x1 - x0) * (z1 - z0)) return false;
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (this.bidx[z * W + x] >= 0 || this.occ[z * W + x] >= 2) return false;
    return true;
  }
  // what lies just outside a side of a rect: 0 +z, 1 +x, 2 -z, 3 -x  ->  'street' | 'open' | 'built' | 'edge'
  sideInfo(x0, z0, x1, z1, side) {
    let street = 0, open = 0, n = 0; const step = (a, b, f) => { for (let v = a; v < b; v++) { f(v); n++; } };
    const look = (x, z) => { const zz = this.zoneAt(x, z); if (zz === ZWALK || zz === ZROAD) street++; else if (zz === ZEDGE || zz === ZLAND) { } else if (this.t(x, z) === 0 && this.bidx[(z | 0) * W + (x | 0)] < 0) open++; };
    if (side === 0) step(x0, x1, (x) => look(x, z1 + 0.5)); else if (side === 2) step(x0, x1, (x) => look(x, z0 - 0.5));
    else if (side === 1) step(z0, z1, (z) => look(x1 + 0.5, z)); else step(z0, z1, (z) => look(x0 - 0.5, z));
    return { street: street / (n || 1), open: open / (n || 1) };
  }

  // ---------------------------------------------------------------- buildings
  // o: {x0,z0,x1,z1,h,style,col,front,enter,itype,...}. Integer footprint, walls on the tile ring when enterable.
  addBuilding(o) {
    const b = { ...o }; b.x0 = Math.round(b.x0); b.z0 = Math.round(b.z0); b.x1 = Math.round(b.x1); b.z1 = Math.round(b.z1);
    if (b.x1 - b.x0 < 3 || b.z1 - b.z0 < 3) return null;
    b.i = this.buildings.length; b.dist = b.dist ?? this.dist[((b.z0 + b.z1) >> 1) * W + ((b.x0 + b.x1) >> 1)];
    b.floors = Math.max(1, Math.round(b.h / 3.4)); b.doors = [];
    if (b.collide) { for (const c of b.collide) this.fill(c[0], c[1], c[2], c[3], c[4] || 1); } else this.fill(b.x0, b.z0, b.x1, b.z1, 1);
    for (let z = b.z0; z < b.z1; z++) for (let x = b.x0; x < b.x1; x++) { this.bidx[z * W + x] = b.i; this.occ[z * W + x] = 3; }
    this.buildings.push(b);
    if (b.enter && (b.x1 - b.x0 < 7 || b.z1 - b.z0 < 7)) b.enter = false;
    if (b.enter) this.carve(b);
    return b;
  }
  // ---- kit buildings: a worldkit model at native scale, its front flush with the lot's street side
  kitPick(d, style, r, maxW, maxD, minW = 0, only) {
    if (!KIT.count) return null; const cand = []; let tot = 0; this.kitN = this.kitN || {};
    for (const [id, u] of Object.entries(KITUSE)) {
      if (only && !only.includes(id)) continue;
      const p = KIT.pieces.get(id); if (!p || !u.d.includes(d.id) || !u.s.includes(style)) continue;
      const used = this.kitN[id] || 0; if (u.max != null && used >= u.max) continue;
      if (p.width > maxW + 0.01 || p.depth > maxD + 0.01 || p.width < minW) continue;
      const w = u.w / (1 + used * 0.35); cand.push([p, w]); tot += w;
    }
    if (!cand.length) return null; let t = r() * tot; for (const [p, w] of cand) { t -= w; if (t <= 0) return p; } return cand[cand.length - 1][0];
  }
  kitPlace(p, lot, face) {   // origin so the piece's front edge sits on the lot's `face` edge, centred along it
    const bb = kitRect(kitXform(face, 0, 0), p.b[0], p.b[2], p.b[3], p.b[5]), mx = (lot[0] + lot[2]) / 2, mz = (lot[1] + lot[3]) / 2;
    if (face === 0) return [mx - (bb[0] + bb[2]) / 2, lot[3] - bb[3]]; if (face === 2) return [mx - (bb[0] + bb[2]) / 2, lot[1] - bb[1]];
    if (face === 1) return [lot[2] - bb[2], mz - (bb[1] + bb[3]) / 2]; return [lot[0] - bb[0], mz - (bb[1] + bb[3]) / 2];
  }
  kitBuild(p, lot, face, d, r, extra = {}) {
    const [dx, dz] = extra.at || this.kitPlace(p, lot, face), T = kitXform(face, dx, dz), R = kitRect(T, p.b[0], p.b[2], p.b[3], p.b[5]);
    const x0 = Math.floor(R[0] + 0.05), z0 = Math.floor(R[1] + 0.05), x1 = Math.ceil(R[2] - 0.05), z1 = Math.ceil(R[3] - 0.05);
    const force = extra.force; delete extra.force;
    if (!force && !this.inBlock(x0, z0, x1, z1)) return null;
    const collide = (p.collide && p.collide.length ? p.collide : [[p.b[0], p.b[2], p.b[3], p.b[5], 1]]).map((c) => { const q = kitRect(T, c[0], c[1], c[2], c[3]); return [q[0], q[1], q[2], q[3], c[4] || 1]; });
    const tint = p.tintable ? [0.84 + r() * 0.3, 0.84 + r() * 0.26, 0.84 + r() * 0.24] : null;
    const b = this.addBuilding({ x0, z0, x1, z1, h: p.height || p.b[4], style: 'kit', col: [120, 110, 100], front: face, enter: false, dist: d ? d.i : undefined, kit: p, kx: dx, kz: dz, collide, tint, ...extra, style2: extra.style });
    if (!b) return null;
    this.kitN = this.kitN || {}; this.kitN[p.id] = (this.kitN[p.id] || 0) + 1;
    this.kitLights(p, T);
    return b;
  }
  kitLights(p, T) { for (const L of p.lightSpots || []) { if ((L[6] || 0) < 5) continue; const [lx, lz] = T(L[0], L[2]); this.all.lights.push({ x: lx, y: L[1] + 0.5, z: lz, r: L[3], g: L[4], b: L[5], rad: L[6], kit: true }); } }
  // a kit prop (walls, gates, pylons, the Spire plaza): origin at (x, z), collision from the piece
  kitProp(id, x, z, face, check = true) {
    const p = KIT.pieces.get(id); if (!p) return false; const T = kitXform(face, x, z), R = kitRect(T, p.b[0], p.b[2], p.b[3], p.b[5]);
    if (check && !this.clear(R[0], R[1], R[2], R[3])) return false;
    for (const c of p.collide || []) { const q = kitRect(T, c[0], c[1], c[2], c[3]); this.fill(q[0], q[1], q[2], q[3], c[4] || 2); }
    this.mark(R[0], R[1], R[2], R[3], 2); this.props.push({ kind: 'kit', id, x, z, face }); this.kitLights(p, T); return true;
  }
  // doors: side -> [a0, a1) tile range along that side
  doorSpot(b, side, r, pref) {
    const along0 = side % 2 === 0 ? b.x0 : b.z0, along1 = side % 2 === 0 ? b.x1 : b.z1;
    const lo = along0 + 2, hi = along1 - 4; if (hi < lo) return null;
    let c = pref != null ? pref : (along0 + along1) / 2 - 1 + (r ? Math.round((r() - 0.5) * (hi - lo) * 0.5) : 0);
    c = clampi(Math.round(c / 2) * 2, Math.ceil(lo / 2) * 2, Math.floor(hi / 2) * 2); if (c < lo || c > hi) c = lo;
    return c;
  }
  carve(b) {
    const r = this.rr('carve' + b.i), T = this.tiles, Z = this.zone;
    for (let z = b.z0 + 1; z < b.z1 - 1; z++) for (let x = b.x0 + 1; x < b.x1 - 1; x++) { const i = z * W + x; T[i] = 0; Z[i] = ZFLOOR; this.occ[i] = 0; }
    const openSide = (s) => { const q = this.sideInfo(b.x0, b.z0, b.x1, b.z1, s); return q.street + q.open; };
    const sides = [0, 1, 2, 3].sort((a, c) => openSide(c) - openSide(a));
    const front = b.front != null && openSide(b.front) > 0.25 ? b.front : sides[0];
    const back = (front + 2) % 4, alt = openSide(back) > 0.3 ? back : sides.find((s) => s !== front && openSide(s) > 0.3);
    b.front = front;
    const mk = (side) => {
      const c = this.doorSpot(b, side, r); if (c == null) return;
      const d = { side, a: c, b: c + 2, bi: b.i };
      for (let k = c; k < c + 2; k++) {
        if (side === 0) { T[(b.z1 - 1) * W + k] = 0; this.mark(k, b.z1, k + 1, b.z1 + 2, 4); }
        else if (side === 2) { T[b.z0 * W + k] = 0; this.mark(k, b.z0 - 2, k + 1, b.z0, 4); }
        else if (side === 1) { T[k * W + b.x1 - 1] = 0; this.mark(b.x1, k, b.x1 + 2, k + 1, 4); }
        else { T[k * W + b.x0] = 0; this.mark(b.x0 - 2, k, b.x0, k + 1, 4); }
      }
      b.doors.push(d); this.doors.push(d);
    };
    mk(front); if (alt != null) mk(alt);
    // a partition splits deep buildings into a front room and a back room
    const deep = front % 2 === 0 ? b.z1 - b.z0 : b.x1 - b.x0, wide = front % 2 === 0 ? b.x1 - b.x0 : b.z1 - b.z0;
    b.part = null;
    if (deep >= 13 && b.itype !== 'church' && b.itype !== 'warehouse' && b.itype !== 'lobby' && b.itype !== 'theatre' && b.itype !== 'club') {
      const fd = b.doors[0]; const at = front === 0 ? b.z1 - 1 - Math.round(deep * 0.55) : front === 2 ? b.z0 + Math.round(deep * 0.55) : front === 1 ? b.x1 - 1 - Math.round(deep * 0.55) : b.x0 + Math.round(deep * 0.55);
      const gap = fd ? fd.a : this.doorSpot(b, front, null);
      b.part = { at, gap };
      if (front % 2 === 0) for (let x = b.x0 + 1; x < b.x1 - 1; x++) { if (x === gap || x === gap + 1) continue; T[at * W + x] = 1; }
      else for (let z = b.z0 + 1; z < b.z1 - 1; z++) { if (z === gap || z === gap + 1) continue; T[z * W + at] = 1; }
    }
    void wide;
    this.furnishInterior(b, r);
  }
  // furniture: pieces along the walls, the line between the doors kept clear
  furnishInterior(b, r) {
    const F = b.furn = [], it = b.itype || 'shop', T = this.tiles, keep = new Set();
    const ix0 = b.x0 + 1, iz0 = b.z0 + 1, ix1 = b.x1 - 1, iz1 = b.z1 - 1;
    for (const d of b.doors) for (let k = d.a - 1; k < d.b + 1; k++) {
      if (d.side % 2 === 0) for (let z = iz0; z < iz1; z++) keep.add(z * W + k); else for (let x = ix0; x < ix1; x++) keep.add(k * W + x);
    }
    if (b.part) { const g = b.part.gap; for (let k = g - 1; k < g + 3; k++) { if (b.front % 2 === 0) for (let z = iz0; z < iz1; z++) keep.add(z * W + k); else for (let x = ix0; x < ix1; x++) keep.add(k * W + x); } }
    const put = (kind, x, z, rot, solid = true) => {
      const fp = K.FURN[kind] || [1, 1], q = Math.abs(Math.sin(rot)) > 0.5, w = q ? fp[1] : fp[0], d = q ? fp[0] : fp[1];
      const x0 = Math.floor(x - w / 2 + 0.05), z0 = Math.floor(z - d / 2 + 0.05), x1 = Math.ceil(x + w / 2 - 0.05), z1 = Math.ceil(z + d / 2 - 0.05);
      if (x0 < ix0 || z0 < iz0 || x1 > ix1 || z1 > iz1) return false;
      for (let zz = z0; zz < z1; zz++) for (let xx = x0; xx < x1; xx++) { const i = zz * W + xx; if (T[i] || keep.has(i) || this.occ[i] === 9) return false; }
      for (let zz = z0; zz < z1; zz++) for (let xx = x0; xx < x1; xx++) { const i = zz * W + xx; if (solid) T[i] = 2; this.occ[i] = 9; }
      F.push({ kind, x, z, rot }); return true;
    };
    // room frame: u runs along the front wall, v runs from the front wall inward
    const f = b.front, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const U = f % 2 === 0 ? b.x1 - b.x0 - 2 : b.z1 - b.z0 - 2, V = f % 2 === 0 ? b.z1 - b.z0 - 2 : b.x1 - b.x0 - 2;
    const rotIn = f === 0 ? Math.PI : f === 2 ? 0 : f === 1 ? -Math.PI / 2 : Math.PI / 2;  // a piece facing the front door
    const P = (u, v) => { // u: -U/2..U/2 along the front, v: 0..V from the front wall inward
      if (f === 0) return [cx + u, b.z1 - 1 - v]; if (f === 2) return [cx - u, b.z0 + 1 + v]; if (f === 1) return [b.x1 - 1 - v, cz - u]; return [b.x0 + 1 + v, cz + u];
    };
    const at = (kind, u, v, rot = rotIn, solid = true) => { const [x, z] = P(u, v); return put(kind, x, z, rot, solid); };
    const backV = b.part ? Math.abs((f % 2 === 0 ? (f === 0 ? b.z1 - 1 - b.part.at : b.part.at - b.z0 - 1) : (f === 1 ? b.x1 - 1 - b.part.at : b.part.at - b.x0 - 1))) : V;
    const side = (u) => (u < 0 ? rotIn + Math.PI / 2 : rotIn - Math.PI / 2);
    switch (it) {
      case 'shop': {
        at('counter', -U / 2 + 1.8, 1.6); for (let v = 3.5; v < backV - 1.5; v += 2.6) at('shelf', U * 0.18, v, rotIn, true);
        at('cooler', U / 2 - 1.6, backV - 0.6, rotIn); at('cooler', -U / 2 + 1.6, backV - 0.6, rotIn); break;
      }
      case 'diner': for (let v = 1.6; v < backV - 1; v += 2.2) { at('booth', -U / 2 + 1.1, v, side(-1)); at('booth', U / 2 - 1.1, v, side(1)); } at('counter', 0, backV - 0.8, rotIn); break;
      case 'bar': at('bar', -U / 2 + 0.6, backV * 0.5, side(-1)); at('pool', U * 0.15, backV * 0.45, rotIn); at('table', U / 2 - 1.2, 1.8); at('table', U / 2 - 1.2, backV - 1.5); break;
      case 'barber': for (let v = 1.5; v < backV - 0.8; v += 1.6) at('barber', -U / 2 + 0.6, v, side(-1)); at('couch', U / 2 - 0.6, backV * 0.5, side(1)); break;
      case 'laundromat': for (let v = 1.2; v < backV - 0.5; v += 0.9) { at('washer', -U / 2 + 0.5, v, side(-1)); at('washer', U / 2 - 0.5, v, side(1)); } at('table', 0, backV - 1.4); break;
      case 'house': at('couch', -U / 2 + 1.2, 1.6, rotIn); at('tv', -U / 2 + 1.2, backV - 0.5, rotIn + Math.PI, false); at('table', U / 2 - 1.2, backV * 0.55); break;
      case 'church': {
        for (let v = 1.8; v < V - 3; v += 1.4) { at('pew', -U / 4 - 0.4, v, rotIn); at('pew', U / 4 + 0.4, v, rotIn); }
        at('altar', 0, V - 1, rotIn); break;
      }
      case 'warehouse': for (let v = 2; v < V - 1.5; v += 3.2) { at('rack', -U / 2 + 2.2, v, rotIn); at('rack', U / 2 - 2.2, v, rotIn); } at('crates', 0, V - 1.2); at('crates', U * 0.2, 2.6); break;
      case 'lobby': at('counter', 0, V * 0.55, rotIn); at('kiosk', -U / 2 + 0.8, 1.2, rotIn); at('couch', U / 2 - 0.7, 2.5, side(1)); break;
      case 'club': at('counter', -U / 2 + 1.6, V * 0.5, side(-1)); for (let v = 2.2; v < V - 1.6; v += 2.4) at('couch', U / 2 - 0.8, v, side(1)); at('table', 0, V * 0.4); at('table', 0, V - 2); break;
      case 'theatre': for (let v = 3; v < V - 2.2; v += 1.3) { at('seats', -U / 4 - 0.6, v, rotIn); at('seats', U / 4 + 0.6, v, rotIn); } at('counter', -U / 2 + 1.8, 1.4); break;
      case 'annex': {
        // the drill target: an Outerscope label safe on the back wall, records on the walls, servers humming
        b.safe = null; if (at('safe', 0, V - 0.9, rotIn)) { const [sx, sz] = P(0, V - 2.6); b.safe = { x: sx, z: sz }; }
        at('server', -U / 2 + 0.6, V - 0.8, rotIn); at('server', U / 2 - 0.6, V - 0.8, rotIn);
        at('desk', -U / 2 + 1.3, V * 0.4, rotIn); at('desk', U / 2 - 1.3, V * 0.4, rotIn); at('desk', -U / 2 + 1.3, V * 0.4 + 2.2, rotIn); at('desk', U / 2 - 1.3, V * 0.4 + 2.2, rotIn);
        at('records', -U / 2 + 0.2, 2.5, side(-1), false); at('records', U / 2 - 0.2, 2.5, side(1), false); break;
      }
      case 'ruin': break;
    }
    if (b.part && it !== 'annex') { // the back room
      const bv0 = backV + 1, bv1 = V;
      if (bv1 - bv0 >= 3) {
        if (it === 'house') { at('bed', -U / 2 + 1.2, bv1 - 1.0, rotIn); at('fridge', U / 2 - 0.6, bv1 - 0.6, rotIn); at('stove', U / 2 - 1.6, bv1 - 0.6, rotIn); }
        else if (it === 'diner' || it === 'bar') { at('stove', -U / 2 + 0.7, bv1 - 0.6, rotIn); at('fridge', -U / 2 + 1.8, bv1 - 0.6, rotIn); at('crates', U / 2 - 1, bv1 - 1); }
        else { at('crates', -U / 2 + 1, bv1 - 1); at('crates', U / 2 - 1, bv0 + 1); if (r() < 0.5) at('desk', 0, bv1 - 0.8, rotIn); }
      }
    }
    // things worth walking in for: the lead can drop cash, meds and ammo on these
    const [lx, lz] = P((r() - 0.5) * U * 0.6, Math.min(V - 1.5, backV * 0.5 + r() * 2));
    if (!T[(lz | 0) * W + (lx | 0)]) this.lootSpots.push({ x: lx, z: lz, b: b.i });
  }

  // ---------------------------------------------------------------- 2. the freeway and the MARTA viaduct
  buildFreeway() {
    for (const f of this.freeways) {
      const r = this.rr('fwy' + f.id), segs = []; let acc = 0;
      for (let i = 0; i < f.pts.length - 1; i++) { const [ax, az] = f.pts[i], [bx, bz] = f.pts[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < 0.01) continue; segs.push({ ax, az, bx, bz, l, s0: acc, ux: (bx - ax) / l, uz: (bz - az) / l }); acc += l; }
      for (let i = 0; i < segs.length; i++) { const g = segs[i], jt = (o) => o ? Math.acos(Math.max(-1, Math.min(1, g.ux * o.ux + g.uz * o.uz))) : 0; g.e0 = (f.w / 2) * Math.tan(jt(segs[i - 1]) / 2) + (i ? 0.04 : 0); g.e1 = (f.w / 2) * Math.tan(jt(segs[i + 1]) / 2) + (i < segs.length - 1 ? 0.04 : 0); }
      const total = acc, brk = (f.breaks || []).map(([a, b]) => [a * total, b * total]);
      const inBreak = (s, pad = 0) => brk.some(([a, b]) => s > a - pad && s < b + pad);
      const at = (s) => { for (const g of segs) if (s <= g.s0 + g.l + 1e-6) { const t = s - g.s0; return { x: g.ax + g.ux * t, z: g.az + g.uz * t, ux: g.ux, uz: g.uz }; } const g = segs[segs.length - 1]; return { x: g.bx, z: g.bz, ux: g.ux, uz: g.uz }; };
      const st = { kind: 'freeway', f, segs, total, brk, decks: [], piers: [], collapses: [], jam: [] };
      // deck spans between the breaks
      let s = 0; const cuts = [0, ...brk.flat(), total];
      for (let k = 0; k < cuts.length - 1; k += 2) st.decks.push([cuts[k], cuts[k + 1]]);
      // piers every 18 m, three columns across, never on a carriageway
      for (let p = 9; p < total; p += 18) {
        if (inBreak(p, 3)) continue; const q = at(p), vx = -q.uz, vz = q.ux; const cols = [];
        for (const o of [-f.w / 2 + 2.5, 0, f.w / 2 - 2.5]) { const x = q.x + vx * o, z = q.z + vz * o; if (this.zoneAt(x, z) === ZROAD || this.zoneAt(x + 1, z) === ZROAD || this.zoneAt(x - 1, z) === ZROAD || this.zoneAt(x, z + 1) === ZROAD || this.zoneAt(x, z - 1) === ZROAD) continue; cols.push([x, z]); this.fill(x - 0.7, z - 0.7, x + 0.7, z + 0.7, 1); this.mark(x - 1.2, z - 1.2, x + 1.2, z + 1.2, 2); }
        st.piers.push({ s: p, x: q.x, z: q.z, ux: q.ux, uz: q.uz, cols });
      }
      // collapses: the deck ends drop to the ground as ramps of slab, rubble across the corridor with one squeeze gap
      for (const [a, b] of brk) {
        for (const [edge, dir] of [[a, 1], [b, -1]]) {
          const q = at(edge), len = 12;
          st.collapses.push({ x: q.x, z: q.z, ux: q.ux * dir, uz: q.uz * dir, len, w: f.w - 2, h: f.h });
          for (let t = 2; t < len; t += 1) { const px = q.x + q.ux * dir * t, pz = q.z + q.uz * dir * t, vx = -q.uz, vz = q.ux; for (let o = -f.w / 2 + 1; o <= f.w / 2 - 1; o += 0.8) this.solidProp(px + vx * o - 0.5, pz + vz * o - 0.5, px + vx * o + 0.5, pz + vz * o + 0.5, f.h * (1 - t / len) > 2.2 ? 0 : 2); }
        }
        const m = at((a + b) / 2), vx = -m.uz, vz = m.ux, gapO = (r() < 0.5 ? -1 : 1) * (f.w / 2 - 4);
        for (let o = -f.w / 2 + 1; o <= f.w / 2 - 1; o += 1.6) {
          if (Math.abs(o - gapO) < 2) continue;
          for (let t = -3; t <= 3; t += 1.5) { const x = m.x + vx * o + m.ux * t, z = m.z + vz * o + m.uz * t; if (this.zoneAt(x, z) === ZROAD) continue; this.rubble.push({ x, z, s: 1.1 + r() * 0.9 }); this.solidProp(x - 0.8, z - 0.8, x + 0.8, z + 0.8); }
        }
        for (let k = 0; k < 4; k++) { const t = (r() - 0.5) * (b - a), q = at((a + b) / 2 + t); this.all.fires.push({ x: q.x + vx * (r() - 0.5) * 12, z: q.z + vz * (r() - 0.5) * 12 }); }
        for (let k = 0; k < 3; k++) { const q = at(a - 4 - k * 6); this.props.push({ kind: 'car', x: q.x + vx * (r() - 0.5) * 14, z: q.z + vz * (r() - 0.5) * 14, rot: r() * 6.28, col: K.PAL.car[(r() * 9) | 0], burnt: true }); }
      }
      // under the deck: jersey runs along both edges with gaps; the jam up top
      for (const side of [-1, 1]) {
        let run = 0;
        for (let p = 2; p < total - 2; p += 2.3) {
          if (inBreak(p, 14)) { run = 0; continue; }
          const q = at(p), x = q.x - q.uz * side * (f.w / 2 - 0.9), z = q.z + q.ux * side * (f.w / 2 - 0.9);
          if (this.zoneAt(x, z) === ZROAD || this.nearInter(x, z, 1) || run > 6 + ((p * 7) % 5)) { run = run > 6 ? -2 : 0; continue; }
          if (run < 0) { run++; continue; }
          if (!this.clear(x - 0.4, z - 0.4, x + 0.4, z + 0.4)) { run = 0; continue; }
          this.props.push({ kind: 'jersey', x, z, ux: q.ux, uz: q.uz }); this.solidProp(x - 0.9, z - 0.9, x + 0.9, z + 0.9); run++;
        }
      }
      for (let p = 6; p < total - 6; p += 5.4) {
        if (inBreak(p, 4)) continue; const q = at(p), lanes = [-7.5, -4, 4, 7.5];
        for (const o of lanes) if (r() < 0.55) st.jam.push({ x: q.x - q.uz * o + q.ux * (r() - 0.5) * 1.5, z: q.z + q.ux * o + q.uz * (r() - 0.5) * 1.5, rot: Math.atan2(q.uz, q.ux) + (o < 0 ? Math.PI : 0) + (r() - 0.5) * 0.25, col: K.PAL.car[(r() * 9) | 0], burnt: r() < 0.18, kind: r() < 0.06 ? 'truck' : r() < 0.1 ? 'taxi' : 'sedan', y: f.h, dead: true });
      }
      // a jackknifed tanker burning on the deck
      { let p = total * (0.25 + r() * 0.5); while (inBreak(p, 20)) p += 30; const q = at(p % total); st.tanker = { x: q.x, z: q.z, ux: q.ux, uz: q.uz }; this.all.smokers.push({ x: q.x, y: f.h + 1.5, z: q.z }); }
      this.structs.push(st);
    }
  }
  buildRails() {
    for (const rl of this.railsL) {
      const r = this.rr('rail' + rl.id), segs = []; let acc = 0;
      for (let i = 0; i < rl.pts.length - 1; i++) { const [ax, az] = rl.pts[i], [bx, bz] = rl.pts[i + 1], l = Math.hypot(bx - ax, bz - az); segs.push({ ax, az, ux: (bx - ax) / l, uz: (bz - az) / l, l, s0: acc }); acc += l; }
      const at = (s) => { for (const g of segs) if (s <= g.s0 + g.l + 1e-6) { const t = s - g.s0; return { x: g.ax + g.ux * t, z: g.az + g.uz * t, ux: g.ux, uz: g.uz }; } const g = segs[segs.length - 1]; return { x: g.ax + g.ux * g.l, z: g.az + g.uz * g.l, ux: g.ux, uz: g.uz }; };
      const st = { kind: 'viaduct', rl, segs, total: acc, piers: [], train: null };
      const gaps = KIT.pieces.get('marta_station') ? this.landmarks.filter((l) => l.kind === 'station') : [];
      st.gaps = gaps; const inGap = (x, z, pad = 0) => gaps.some((l) => { const c = [(l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2], hw = 20.5 + pad; return Math.abs(x - c[0]) < hw && Math.abs(z - c[1]) < hw; });
      st.inGap = inGap;
      for (let p = 7; p < acc; p += 15) {
        const q = at(p); if (inGap(q.x, q.z, 2)) continue; if (this.zoneAt(q.x, q.z) === ZROAD || this.zoneAt(q.x + 1.5, q.z) === ZROAD || this.zoneAt(q.x - 1.5, q.z) === ZROAD || this.zoneAt(q.x, q.z + 1.5) === ZROAD || this.zoneAt(q.x, q.z - 1.5) === ZROAD) continue;
        st.piers.push(q); this.fill(q.x - 0.8, q.z - 0.8, q.x + 0.8, q.z + 0.8, 1); this.mark(q.x - 1.3, q.z - 1.3, q.x + 1.3, q.z + 1.3, 2);
      }
      // chain-link along the corridor in runs, gaps at every road and every so often
      for (const side of [-1, 1]) {
        let a = null;
        const flush = (p) => { if (a != null && p - a > 3) { const q0 = at(a), q1 = at(p), o = side * (rl.w / 2 - 0.5); const x0 = q0.x - q0.uz * o, z0 = q0.z + q0.ux * o, x1 = q1.x - q1.uz * o, z1 = q1.z + q1.ux * o; this.props.push({ kind: 'fence', x0, z0, x1, z1 }); this.solidProp(Math.min(x0, x1) - 0.3, Math.min(z0, z1) - 0.3, Math.max(x0, x1) + 0.3, Math.max(z0, z1) + 0.3); } a = null; };
        for (let p = 1; p < acc - 1; p += 1) {
          const q = at(p), o = side * (rl.w / 2 - 0.5), x = q.x - q.uz * o, z = q.z + q.ux * o;
          const blocked = this.zoneAt(x, z) !== ZRAIL || this.nearInter(x, z, 3) || this.zoneAt(x, z - 3) === ZROAD || this.zoneAt(x, z + 3) === ZROAD || this.zoneAt(x - 3, z) === ZROAD || this.zoneAt(x + 3, z) === ZROAD || this.occ[(z | 0) * W + (x | 0)] >= 2;
          if (blocked || (a != null && p - a > 16 + (hashStr(rl.id + p) % 12))) { flush(p - 1); if (!blocked) p += 4; continue; }
          if (a == null) a = p;
        }
        flush(acc - 1);
      }
      // the stalled train: four cars, one burning
      if (rl.kind === 'marta') { const p = acc * (0.12 + r() * 0.2), q = at(p); st.train = { s: p, n: 4, burn: (r() * 4) | 0 }; const bq = at(p + st.train.burn * 18 + 9); this.all.smokers.push({ x: bq.x, y: rl.h + 3.5, z: bq.z }); void q; }
      st.at = at; this.structs.push(st);
    }
  }

  // ---------------------------------------------------------------- 3. landmarks
  buildLandmarks() {
    for (const l of this.landmarks) {
      const r = this.rr('lm' + l.id), cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
      switch (l.kind) {
        case 'spire': {
          const b = this.addBuilding({ x0: l.x0, z0: l.z0, x1: l.x1, z1: l.z1, h: l.h || 96, style: 'spire', col: [56, 60, 72], front: 0, landmark: l });
          this.meridianB = b; this.elevator = { x: Math.round(cx), z: l.z1 + 1.6, progress: 0 };
          const pa = this.areas.find((a) => a.kind === 'spireplaza'); this.plaza = pa ? { x0: pa.x0, z0: pa.z0, x1: pa.x1, z1: pa.z1 } : { x0: l.x0, z0: l.z1, x1: l.x1, z1: l.z1 + 10 };
          this.mark(cx - 4, l.z1, cx + 4, l.z1 + 6, 4);
          // the worldkit plaza: granite bands, the cracked gold record, label flags; its back edge meets the lobby
          if (KIT.pieces.get('outerscope_plaza')) this.plazaKit = this.kitProp('outerscope_plaza', cx, l.z1 + 6, 0, false);
          break;
        }
        case 'station': {
          const kp = KIT.pieces.get('marta_station');
          if (kp) {   // the worldkit station, centred on the viaduct and turned to run with it
            let best = null, bd = 1e9; for (const rl of this.railsL) for (let i = 0; i < rl.pts.length - 1; i++) { const [ax, az] = rl.pts[i], [bx, bz] = rl.pts[i + 1], t = segT(cx, cz, ax, az, bx, bz), px = ax + (bx - ax) * t, pz = az + (bz - az) * t, dd = Math.hypot(px - cx, pz - cz); if (dd < bd) { bd = dd; best = [px, pz, Math.abs(bx - ax) >= Math.abs(bz - az)]; } }
            if (best && bd < 20) {
              const face = best[2] ? 0 : 1, b = this.kitBuild(kp, [l.x0, l.z0, l.x1, l.z1], face, this.districtOf(cx, cz), r, { force: true, at: [best[2] ? cx : best[0], best[2] ? best[1] : cz], style: 'station', landmark: l });
              if (b) { for (let x = b.x0; x < b.x1; x++) for (let z = b.z0; z < b.z1; z++) this.elev[z * W + x] = 1; l.kitB = b; break; }
            }
          }
          // an elevated platform and canopy over the viaduct; ground concourse of turnstiles and machines
          const st = { kind: 'station', l, cols: [] };
          for (let x = l.x0 + 2; x <= l.x1 - 2; x += 8) for (const z of [l.z0 + 2, l.z1 - 2]) { if (this.zoneAt(x, z) === ZROAD || this.zoneAt(x + 1, z) === ZROAD || this.zoneAt(x - 1, z) === ZROAD) continue; st.cols.push([x, z]); this.fill(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 1); this.mark(x - 1, z - 1, x + 1, z + 1, 2); }
          for (let x = l.x0 + 1; x < l.x1 - 1; x++) for (let z = l.z0; z < l.z1; z++) this.elev[z * W + x] = 1;
          // turnstile rows on the sidewalk-side ground, leaving the roads open
          for (const z of [l.z0 + 4.5, l.z1 - 4.5]) for (let x = l.x0 + 3; x < l.x1 - 3; x += 1.4) { if (this.zoneAt(x, z) !== ZWALK && this.zoneAt(x, z) !== ZRAIL) continue; if ((Math.round(x * 10) % 5) === 0) continue; if (!this.clear(x - 0.3, z - 0.6, x + 0.3, z + 0.6)) continue; this.props.push({ kind: 'furn', f: 'turnstile', x, z, rot: Math.PI / 2 }); this.solidProp(x - 0.2, z - 0.6, x + 0.2, z + 0.6); }
          this.structs.push(st); break;
        }
        case 'ferris': {
          const st = { kind: 'ferris', l, x: cx, z: cz, R: 21, hub: 25 };
          for (const s of [-1, 1]) { const fx = cx + s * 9, fz = cz; this.fill(fx - 1, fz - 1.5, fx + 1, fz + 1.5, 1); this.mark(fx - 1.5, fz - 2, fx + 1.5, fz + 2, 2); }
          this.mark(cx - 2, cz - 2, cx + 2, cz + 2, 2); this.fill(cx - 1.5, cz - 1.2, cx + 1.5, cz + 1.2, 1);
          for (let k = 0; k < 3; k++) { const a = r() * 6.28, d = 6 + r() * 10; this.props.push({ kind: 'gondola', x: cx + Math.cos(a) * d, z: cz + 6 + Math.abs(Math.sin(a)) * 5, rot: r() * 6.28 }); }
          this.all.fires.push({ x: cx + 4, z: cz + 5 }); this.structs.push(st); break;
        }
        case 'stadium': {
          // stands around an oval, four gates; the field is the Gear Warden's arena
          const st = { kind: 'stadium', l, cx, cz, rx: (l.x1 - l.x0) / 2, rz: (l.z1 - l.z0) / 2, segs: 32, gates: [0, 8, 16, 24] };
          for (let i = 0; i < st.segs; i++) {
            if (st.gates.some((g) => i === g || i === (g + st.segs - 1) % st.segs)) continue;
            const a0 = i / st.segs * 6.2832, a1 = (i + 1) / st.segs * 6.2832;
            for (let t = 0; t <= 1; t += 0.2) { const a = a0 + (a1 - a0) * t; for (let k = 0; k < 7; k++) { const fr = 1 - k * 0.07; const x = cx + Math.cos(a) * st.rx * fr, z = cz + Math.sin(a) * st.rz * fr; this.fill(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 1); } }
          }
          for (let z = l.z0; z < l.z1; z++) for (let x = l.x0; x < l.x1; x++) { const dx = (x + 0.5 - cx) / st.rx, dz = (z + 0.5 - cz) / st.rz, d = dx * dx + dz * dz; this.gmat[z * W + x] = d < 0.53 ? (Math.hypot(dx * 1.1, dz * 1.1 - 0.15) < 0.4 && dz > -0.25 ? M.INFIELD : M.TURF) : d < 1 ? M.PAD : M.LOT; if (d < 0.53) this.zone[z * W + x] = ZAREA; else if (d < 1.02) { } else this.zone[z * W + x] = ZYARD; }
          for (const [ax, az] of [[-0.82, -0.62], [0.82, -0.62], [-0.82, 0.62], [0.82, 0.62]]) { const x = cx + ax * st.rx, z = cz + az * st.rz; this.fill(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 1); }
          for (let k = 0; k < 10; k++) { const a = r() * 6.28, d = 0.5 + r() * 0.2, x = cx + Math.cos(a) * st.rx * d, z = cz + Math.sin(a) * st.rz * d; this.props.push({ kind: 'kudzu', x, z, s: 1.4 + r() * 1.6 }); this.solidProp(x - 1, z - 1, x + 1, z + 1); }
          for (let k = 0; k < 3; k++) { const a = r() * 6.28; this.all.fires.push({ x: cx + Math.cos(a) * st.rx * 0.35, z: cz + Math.sin(a) * st.rz * 0.35 }); }
          this.all.smokers.push({ x: cx + st.rx * 0.8, y: 15, z: cz - st.rz * 0.4 });
          this.structs.push(st); break;
        }
        case 'mill': {
          if (KIT.pieces.get('cabbagetown_mill_loft')) { const b = this.kitBuild(KIT.pieces.get('cabbagetown_mill_loft'), [l.x0, l.z0, l.x1, l.z1], l.front ?? 3, this.districtOf(cx, cz), r, { force: true, at: [cx, cz], style: 'mill', landmark: l }); if (b) break; }
          const b = this.addBuilding({ x0: l.x0, z0: l.z0, x1: l.x1, z1: l.z1, h: 20, style: 'mill', col: [126, 62, 46], front: l.front ?? 3, landmark: l });
          b.stacks = [[l.x1 - 3, l.z0 + 3], [l.x1 - 3, l.z1 - 4]]; break;
        }
        case 'club': { const b = this.addBuilding({ x0: l.x0, z0: l.z0, x1: l.x1, z1: l.z1, h: 9, style: 'theatre', col: [40, 22, 50], front: l.front ?? 3, enter: true, itype: 'club', landmark: l }); if (b) { l.building = b; this.club = b; this.areaGround(l, M.PAD); } break; }
        case 'theatre': this.addBuilding({ x0: l.x0, z0: l.z0, x1: l.x1, z1: l.z1, h: 17, style: 'theatre', col: [150, 118, 88], front: l.front ?? 1, enter: true, itype: 'theatre', landmark: l }); break;
        case 'mall': {
          const b = this.addBuilding({ x0: l.x0, z0: l.z0, x1: l.x1, z1: l.z1, h: 11, style: 'mall', col: [176, 166, 148], front: l.front ?? 0, landmark: l });
          b.burn = true; break;
        }
        case 'church': this.addBuilding({ x0: l.x0 + 2, z0: l.z0 + 2, x1: l.x1 - 2, z1: l.z1 - 2, h: 11, style: 'church', col: [168, 156, 136], front: l.front ?? 0, enter: true, itype: 'church', landmark: l }); this.areaGround(l, M.GRASS); break;
        case 'annex': {
          const b = this.addBuilding({ x0: l.x0, z0: l.z0, x1: l.x1, z1: l.z1, h: 8 + r() * 6, style: 'annex', col: [34, 30, 34], front: l.front ?? 0, enter: true, itype: 'annex', landmark: l });
          if (b) { l.building = b; this.areaGround(l, M.PAD); } break;
        }
        case 'watertower': {
          this.structs.push({ kind: 'watertower', x: cx, z: cz, h: 22 });
          for (const [a, c] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) this.fill(cx + a - 0.4, cz + c - 0.4, cx + a + 0.4, cz + c + 0.4, 1);
          this.areaGround(l, M.DIRT); this.mark(l.x0, l.z0, l.x1, l.z1, 2); break;
        }
      }
    }
    if (!this.meridianB) { // a map without a spire still needs the elevator
      const c = W / 2; const b = this.addBuilding({ x0: c - 12, z0: c - 12, x1: c + 12, z1: c + 12, h: 96, style: 'spire', col: [56, 60, 72], front: 0 });
      this.meridianB = b; this.elevator = { x: c, z: c + 13.6, progress: 0 }; this.plaza = { x0: c - 12, z0: c + 12, x1: c + 12, z1: c + 22 };
    }
  }
  areaGround(a, m) { for (let z = a.z0; z < a.z1; z++) for (let x = a.x0; x < a.x1; x++) { const i = z * W + x; if (this.zone[i] === ZLAND || this.zone[i] === ZAREA || this.zone[i] === ZB) this.gmat[i] = m; } }

  // ---------------------------------------------------------------- 4. areas
  furnishAreas() {
    for (const a of this.areas) {
      const r = this.rr('area' + a.id), cx = (a.x0 + a.x1) / 2, cz = (a.z0 + a.z1) / 2, w = a.x1 - a.x0, d = a.z1 - a.z0;
      const freeAt = (x, z, rad = 0.6) => this.clear(x - rad, z - rad, x + rad, z + rad) && this.zoneAt(x, z) === ZAREA;
      const scatterIn = (n, rad, fn) => { for (let k = 0, t = 0; k < n && t < n * 8; t++) { const x = a.x0 + 1 + r() * (w - 2), z = a.z0 + 1 + r() * (d - 2); if (freeAt(x, z, rad)) { fn(x, z); k++; } } };
      switch (a.kind) {
        case 'park': {
          this.areaGround(a, M.GRASS);
          this.paint.push({ kind: 'paths', a });
          scatterIn(Math.round(w * d / 55), 1.2, (x, z) => { if (Math.abs(x - cx) < 2.5 || Math.abs(z - cz) < 2.5) return; this.props.push({ kind: 'tree', x, z, h: 6 + r() * 5, t: r() < 0.5 ? 'pine' : r() < 0.85 ? 'oak' : 'dead' }); this.solidProp(x - 0.5, z - 0.5, x + 0.5, z + 0.5); });
          for (const [dx, dz, rot] of [[4, -1.6, 0], [-4, 1.6, Math.PI], [-1.6, -5, Math.PI / 2]]) if (freeAt(cx + dx, cz + dz)) this.props.push({ kind: 'bench', x: cx + dx, z: cz + dz, rot });
          if (w > 26) { const x = cx + w * 0.25, z = cz - d * 0.22; if (this.clear(x - 4, z - 3, x + 4, z + 3)) { this.props.push({ kind: 'playground', x, z }); this.solidProp(x - 3, z - 0.4, x + 3, z + 0.4); } }
          break;
        }
        case 'plaza': case 'spireplaza': {
          this.areaGround(a, M.PAVER); this.paint.push({ kind: 'plaza', a });
          if (a.kind === 'plaza') {
            const fx = cx, fz = a.z1 - 9; if (this.clear(fx - 4, fz - 4, fx + 4, fz + 4)) { this.props.push({ kind: 'fountain', x: fx, z: fz, r: 3.2 }); this.solidProp(fx - 3, fz - 3, fx + 3, fz + 3); }
            scatterIn(10, 1.2, (x, z) => { this.props.push({ kind: 'tree', x, z, h: 6 + r() * 3, t: 'oak' }); this.solidProp(x - 0.5, z - 0.5, x + 0.5, z + 0.5); });
            for (let k = 0; k < 6; k++) { const x = a.x0 + 3 + (k % 3) * (w - 6) / 2, z = a.z0 + 14 + ((k / 3) | 0) * 10; if (freeAt(x, z)) this.props.push({ kind: 'lamp', x, z }); }
          } else {
            for (const s of [-1, 1]) { const x = cx + s * 9, z = cz; if (this.clear(x - 1.1, z - 1.1, x + 1.1, z + 1.1)) { this.props.push({ kind: 'planter', x, z }); this.solidProp(x - 1, z - 1, x + 1, z + 1); } }
          }
          break;
        }
        case 'kudzu': {
          this.areaGround(a, M.KUDZU);
          scatterIn(Math.round(w * d / 45), 1.6, (x, z) => { const s = 1.2 + r() * 2.2; this.props.push({ kind: 'kudzu', x, z, s }); this.solidProp(x - s * 0.6, z - s * 0.6, x + s * 0.6, z + s * 0.6); });
          scatterIn(Math.round(w * d / 260), 1.2, (x, z) => { this.props.push({ kind: 'tree', x, z, h: 7 + r() * 4, t: 'kudzu' }); this.solidProp(x - 0.8, z - 0.8, x + 0.8, z + 0.8); });
          scatterIn(2, 2.6, (x, z) => { this.props.push({ kind: 'car', x, z, rot: r() * 6.28, col: K.PAL.car[(r() * 9) | 0], burnt: true, kudzu: true }); this.carTiles(x, z, r() * 6.28); });
          break;
        }
        case 'parking': this.areaGround(a, M.LOT); this.parkingLot(a.x0 + 1, a.z0 + 1, a.x1 - 1, a.z1 - 1, w >= d, r, 0.55); break;
        case 'cemetery': {
          this.areaGround(a, M.GRASS); this.paint.push({ kind: 'cemetery', a });
          for (let z = a.z0 + 3; z < a.z1 - 2; z += 2.6) for (let x = a.x0 + 3; x < a.x1 - 2; x += 2.2) {
            if (Math.abs(x - cx) < 2.2 || Math.abs(z - cz) < 2) continue; if (r() < 0.12) continue;
            if (r() < 0.05 && this.clear(x - 1.6, z - 1.6, x + 1.6, z + 1.6)) { this.props.push({ kind: 'mausoleum', x, z }); this.solidProp(x - 1.5, z - 1.5, x + 1.5, z + 1.5, 1); x += 2.2; continue; }
            if (!freeAt(x, z, 0.4)) continue; this.props.push({ kind: 'grave', x, z, t: r() < 0.25 ? 1 : 0, lean: (r() - 0.5) * 0.3 }); this.solidProp(x - 0.4, z - 0.2, x + 0.4, z + 0.3);
          }
          scatterIn(5, 1.2, (x, z) => { this.props.push({ kind: 'tree', x, z, h: 9 + r() * 4, t: 'oak' }); this.solidProp(x - 0.5, z - 0.5, x + 0.5, z + 0.5); });
          // iron fence with two gates
          const gates = [[cx, a.z0], [cx, a.z1]];
          for (const [x0, z0, x1, z1] of [[a.x0, a.z0, a.x1, a.z0], [a.x0, a.z1, a.x1, a.z1], [a.x0, a.z0, a.x0, a.z1], [a.x1, a.z0, a.x1, a.z1]]) {
            const segs = []; const gate = gates.find(([gx, gz]) => (z0 === z1 && Math.abs(gz - z0) < 0.5)); if (gate) segs.push([x0, z0, gate[0] - 2, z1], [gate[0] + 2, z0, x1, z1]); else segs.push([x0, z0, x1, z1]);
            for (const [p0, q0, p1, q1] of segs) { this.props.push({ kind: 'ironfence', x0: p0, z0: q0 + (z0 === z1 ? 0.3 : 0), x1: p1, z1: q1 + (z0 === z1 ? 0.3 : 0) }); this.solidProp(Math.min(p0, p1), Math.min(q0, q1), Math.max(p0, p1) + (x0 === x1 ? 0.6 : 0), Math.max(q0, q1) + (z0 === z1 ? 0.6 : 0)); }
          }
          break;
        }
        case 'heli': {
          this.areaGround(a, M.LOT); this.paint.push({ kind: 'scorch', x: cx, z: cz, r: 10 });
          const rot = r() * 6.28; this.props.push({ kind: 'heli', x: cx, z: cz, rot, crashed: true }); this.fill(cx - 4, cz - 2, cx + 4, cz + 2, 2); this.mark(cx - 6, cz - 4, cx + 6, cz + 4, 2);
          this.all.fires.push({ x: cx + 2, z: cz + 1 }, { x: cx - 3, z: cz - 1 }, { x: cx + 5, z: cz - 3 }); this.all.smokers.push({ x: cx, y: 2.5, z: cz });
          for (let k = 0; k < 8; k++) this.rubble.push({ x: cx + (r() - 0.5) * 16, z: cz + (r() - 0.5) * 12, s: 0.4 + r() * 0.5, flat: true, metal: true });
          this.parkingLot(a.x0 + 1, a.z0 + 1, a.x1 - 1, a.z0 + 8, true, r, 0.4);
          break;
        }
        case 'construction': {
          this.areaGround(a, M.DIRT);
          // a concrete skeleton you can walk through, a tower crane over it
          const sx0 = a.x0 + 3, sz0 = a.z0 + 3, sx1 = a.x1 - 3, sz1 = a.z1 - 9; const cols = [];
          for (let x = sx0; x <= sx1; x += 6) for (let z = sz0; z <= sz1; z += 6) { cols.push([x, z]); this.fill(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 1); this.mark(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 2); }
          const b = { x0: sx0 - 0.5, z0: sz0 - 0.5, x1: sx1 + 0.5, z1: sz1 + 0.5, floors: 4 + ((r() * 3) | 0), cols };
          this.structs.push({ kind: 'skeleton', ...b }); this.skeleton = b;
          const crx = a.x1 - 4, crz = a.z1 - 4; this.structs.push({ kind: 'crane', x: crx, z: crz, h: 44, rot: r() * 6.28 }); this.fill(crx - 1, crz - 1, crx + 1, crz + 1, 1); this.mark(crx - 1.5, crz - 1.5, crx + 1.5, crz + 1.5, 2);
          for (let x = a.x0 + 0.5; x < a.x1; x += 4) { if (Math.abs(x - (a.x0 + a.x1) / 2) < 3) continue; this.props.push({ kind: 'fence', x0: x, z0: a.z1 - 0.5, x1: Math.min(a.x1 - 0.5, x + 4), z1: a.z1 - 0.5, tarp: true }); this.solidProp(x, a.z1 - 1, Math.min(a.x1, x + 4), a.z1); }
          scatterIn(5, 1, (x, z) => { this.props.push({ kind: 'furn', f: 'crates', x, z, rot: 0 }); this.solidProp(x - 0.7, z - 0.7, x + 0.7, z + 0.7); });
          break;
        }
        case 'court': {
          this.areaGround(a, M.PAD); this.paint.push({ kind: 'court', a });
          const alongX = w >= d; for (const s of [-1, 1]) { const x = alongX ? cx + s * (w / 2 - 2) : cx, z = alongX ? cz : cz + s * (d / 2 - 2); this.props.push({ kind: 'hoop', x, z, rot: alongX ? (s < 0 ? 0 : Math.PI) : (s < 0 ? Math.PI / 2 : -Math.PI / 2) }); this.solidProp(x - 0.5, z - 0.5, x + 0.5, z + 0.5); }
          for (let x = a.x0 + 0.5; x < a.x1; x += 4) for (const z of [a.z0 + 0.5, a.z1 - 0.5]) { if (Math.abs(x + 2 - cx) < 3) continue; this.props.push({ kind: 'fence', x0: x, z0: z, x1: Math.min(a.x1 - 0.5, x + 4), z1: z, h: 3 }); this.solidProp(x, z - 0.5, Math.min(a.x1, x + 4), z + 0.5); }
          break;
        }
        case 'gas': {
          this.areaGround(a, M.PAD);
          const burning = r() < 0.6, alongX = w >= d, kx0 = alongX ? a.x0 + 2 : a.x0 + 2, kz0 = alongX ? a.z0 + 2 : a.z0 + 2;
          const shop = this.addBuilding({ x0: kx0, z0: kz0, x1: alongX ? kx0 + 10 : a.x1 - 2, z1: alongX ? a.z1 - 2 : kz0 + 9, h: 4.2, style: 'gasshop', col: [190, 184, 170], enter: true, itype: 'shop' });
          const px0 = alongX ? kx0 + 12 : a.x0 + 3, pz0 = alongX ? a.z0 + 3 : kz0 + 11, px1 = a.x1 - 2, pz1 = a.z1 - 2;
          const can = { kind: 'canopy', x0: px0, z0: pz0, x1: px1, z1: pz1, burning, pumps: [] };
          for (let k = 0; k < 2; k++) { const x = alongX ? px0 + (px1 - px0) * (0.3 + k * 0.4) : (px0 + px1) / 2, z = alongX ? (pz0 + pz1) / 2 : pz0 + (pz1 - pz0) * (0.3 + k * 0.4); can.pumps.push([x, z]); this.solidProp(x - 0.8, z - 0.5, x + 0.8, z + 0.5); }
          for (const [x, z] of [[px0 + 0.5, pz0 + 0.5], [px1 - 0.5, pz0 + 0.5], [px0 + 0.5, pz1 - 0.5], [px1 - 0.5, pz1 - 0.5]]) this.fill(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 1);
          this.structs.push(can); this.props.push({ kind: 'polesign', x: a.x1 - 1.5, z: a.z1 - 1.5, rot: 0, h: 7, col: [255, 120, 30] });
          if (burning) { this.all.smokers.push({ x: (px0 + px1) / 2, y: 5.5, z: (pz0 + pz1) / 2 }); this.all.fires.push({ x: can.pumps[0][0], z: can.pumps[0][1] + 1.2 }, { x: can.pumps[1][0] + 1, z: can.pumps[1][1] }); this.paint.push({ kind: 'scorch', x: (px0 + px1) / 2, z: (pz0 + pz1) / 2, r: 8 }); }
          for (let k = 0; k < 4; k++) { const x = px0 + r() * (px1 - px0), z = pz0 + r() * (pz1 - pz0); if (this.clear(x - 0.5, z - 0.5, x + 0.5, z + 0.5)) { this.barrels.push({ x, z, hp: 30, alive: true }); this.fill(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 2); this.mark(x - 0.5, z - 0.5, x + 0.5, z + 0.5, 2); } }
          void shop; break;
        }
        case 'railyard': this.railYard(a, r); break;
        case 'tankfarm': this.tankFarm(a, r); break;
      }
    }
  }
  parkingLot(x0, z0, x1, z1, alongX, r, fillP) {
    this.paint.push({ kind: 'stalls', x0, z0, x1, z1, alongX });
    const rows = alongX ? [z0 + 2.6, z1 - 2.6] : [x0 + 2.6, x1 - 2.6];
    for (const row of rows) for (let t = (alongX ? x0 : z0) + 1.5; t < (alongX ? x1 : z1) - 1.5; t += 2.8) {
      if (r() > fillP) continue; const x = alongX ? t : row, z = alongX ? row : t, rot = alongX ? Math.PI / 2 + (r() < 0.5 ? Math.PI : 0) : (r() < 0.5 ? 0 : Math.PI);
      if (!this.clear(x - 1.1, z - 1.1, x + 1.1, z + 1.1)) continue;
      const burnt = r() < 0.15; this.props.push({ kind: 'car', x, z, rot: rot + (r() - 0.5) * 0.12, col: K.PAL.car[(r() * 9) | 0], burnt, kind2: r() < 0.12 ? 'pickup' : r() < 0.1 ? 'van' : 'sedan', door: r() < 0.2, dead: true });
      this.carTiles(x, z, rot); if (burnt && r() < 0.4) this.all.fires.push({ x, z });
    }
  }
  carTiles(x, z, rot, L = 2.2) { const hx = Math.abs(Math.cos(rot)) * L + Math.abs(Math.sin(rot)) * 1.0, hz = Math.abs(Math.sin(rot)) * L + Math.abs(Math.cos(rot)) * 1.0; this.solidProp(x - hx, z - hz, x + hx, z + hz); }
  railYard(a, r) {
    this.areaGround(a, M.BALLAST); const tracks = [];
    for (let z = a.z0 + 4; z < a.z1 - 3; z += 6) tracks.push(z);
    this.paint.push({ kind: 'tracks', x0: a.x0, x1: a.x1, zs: tracks });
    // the yard fence: a wall between the north and the west side, open only where roads cross
    for (const z of [a.z0 + 0.5, a.z1 - 0.5]) {
      let x = a.x0 + 0.5;
      while (x < a.x1 - 1) { const x1 = Math.min(a.x1 - 0.5, x + 6); const mid = (x + x1) / 2; if (this.zoneAt(mid, z) === ZROAD || this.zoneAt(x1, z) === ZROAD || this.zoneAt(x, z) === ZROAD) { x = x1; continue; } this.props.push({ kind: 'fence', x0: x, z0: z, x1, z1: z, h: 2.6, wire: true }); this.solidProp(x, z - 0.5, x1, z + 0.5); x = x1; }
    }
    for (const z of tracks) {
      let x = a.x0 + 4 + r() * 6;
      while (x < a.x1 - 10) {
        const len = 14, cx = x + len / 2;
        if (this.zoneAt(cx, z) === ZROAD || this.zoneAt(x, z) === ZROAD || this.zoneAt(x + len, z) === ZROAD || this.zoneAt(x - 3, z) === ZROAD || this.zoneAt(x + len + 3, z) === ZROAD) { x += 6; continue; }
        if (r() < 0.32) { x += len + 3 + r() * 8; continue; }   // gaps so the yard is a maze, not a wall
        const k = r(), kind = k < 0.4 ? 'boxcar' : k < 0.75 ? 'tankercar' : k < 0.9 ? 'flatcar' : 'hopper';
        const col = kind === 'tankercar' ? [[30, 30, 32], [150, 150, 146], [120, 40, 30]][(r() * 3) | 0] : [[120, 50, 36], [60, 80, 92], [150, 110, 40], [70, 70, 64], [96, 40, 30]][(r() * 5) | 0];
        this.props.push({ kind, x: cx, z, len, col }); this.solidProp(x, z - 1.5, x + len, z + 1.5, kind === 'flatcar' ? 2 : 1);
        if (kind === 'tankercar' && r() < 0.45) { this.all.smokers.push({ x: cx, y: 4.2, z }); this.all.fires.push({ x: cx + 3, z: z + 2.2 }); this.paint.push({ kind: 'scorch', x: cx, z, r: 7 }); }
        else if (r() < 0.15) this.all.fires.push({ x: cx, z: z + 2.2 });
        x += len + 1.2 + (r() < 0.4 ? 0 : r() * 4);
      }
    }
    // the signal tower and a shed
    const tx = a.x0 + 8, tz = a.z1 - 6; if (this.clear(tx - 3, tz - 3, tx + 3, tz + 3)) { this.addBuilding({ x0: tx - 3, z0: tz - 3, x1: tx + 3, z1: tz + 3, h: 9, style: 'industrial', col: [110, 70, 52], front: 0 }); }
    for (let k = 0; k < 8; k++) { const x = a.x0 + r() * (a.x1 - a.x0), z = a.z0 + r() * (a.z1 - a.z0); if (this.clear(x - 0.5, z - 0.5, x + 0.5, z + 0.5)) { this.barrels.push({ x, z, hp: 30, alive: true }); this.fill(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 2); this.mark(x - 0.5, z - 0.5, x + 0.5, z + 0.5, 2); } }
  }
  tankFarm(a, r) {
    this.areaGround(a, M.PAD); const w = a.x1 - a.x0, d = a.z1 - a.z0; const tanks = [];
    for (let t = 0; t < 40 && tanks.length < 9; t++) {
      const rad = 6 + r() * 4.5, x = a.x0 + rad + 3 + r() * (w - rad * 2 - 6), z = a.z0 + rad + 3 + r() * (d - rad * 2 - 6);
      if (tanks.some((q) => Math.hypot(q.x - x, q.z - z) < q.rad + rad + 5)) continue;
      if (!this.clear(x - rad - 1, z - rad - 1, x + rad + 1, z + rad + 1)) continue;
      const blown = r() < 0.3; tanks.push({ x, z, rad, h: 9 + r() * 5, blown, col: [[176, 172, 164], [150, 150, 146], [190, 186, 176]][(r() * 3) | 0] });
    }
    for (const q of tanks) {
      for (let z = Math.floor(q.z - q.rad); z <= q.z + q.rad; z++) for (let x = Math.floor(q.x - q.rad); x <= q.x + q.rad; x++) if (Math.hypot(x + 0.5 - q.x, z + 0.5 - q.z) < q.rad + 0.3) { this.tiles[z * W + x] = 1; this.pfull[z * W + x] = 1; this.part.delete(z * W + x); this.occ[z * W + x] = 3; }
      this.mark(q.x - q.rad - 1, q.z - q.rad - 1, q.x + q.rad + 1, q.z + q.rad + 1, 2);
      this.props.push({ kind: 'tank', ...q });
      if (q.blown) { this.all.smokers.push({ x: q.x, y: q.h * 0.6, z: q.z }, { x: q.x + 2, y: q.h * 0.6, z: q.z - 2 }); this.paint.push({ kind: 'scorch', x: q.x, z: q.z, r: q.rad + 7 }); for (let k = 0; k < 3; k++) { const ang = r() * 6.28; this.all.fires.push({ x: q.x + Math.cos(ang) * (q.rad + 2), z: q.z + Math.sin(ang) * (q.rad + 2) }); } }
    }
    for (let i = 0; i < tanks.length - 1; i++) { const p = tanks[i], q = tanks[i + 1]; this.props.push({ kind: 'pipe', x0: p.x, z0: p.z, x1: q.x, z1: q.z }); }
    for (let k = 0; k < 16; k++) { const x = a.x0 + r() * w, z = a.z0 + r() * d; if (this.clear(x - 0.5, z - 0.5, x + 0.5, z + 0.5)) { this.barrels.push({ x, z, hp: 30, alive: true }); this.fill(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 2); this.mark(x - 0.5, z - 0.5, x + 0.5, z + 0.5, 2); } }
    // berm wall with a gate on the south side
    for (let x = a.x0 + 0.5; x < a.x1 - 0.5; x += 4) { const x1 = Math.min(a.x1 - 0.5, x + 4); if (Math.abs((x + x1) / 2 - (a.x0 + a.x1) / 2) < 5) continue; this.props.push({ kind: 'fence', x0: x, z0: a.z1 - 0.5, x1, z1: a.z1 - 0.5, h: 2.6, wire: true }); this.solidProp(x, a.z1 - 1, x1, a.z1); }
  }

  // ---------------------------------------------------------------- 5. blocks: parcels and buildings per district style
  furnishBlock(blk) {
    const d = this.districts[blk.dist] || this.districtOf((blk.x0 + blk.x1) / 2, (blk.z0 + blk.z1) / 2), r = this.rr('blk' + blk.i + '/' + blk.x0 + ',' + blk.z0);
    if (blk.n < 40) { for (let z = blk.z0; z < blk.z1; z++) for (let x = blk.x0; x < blk.x1; x++) if (this.blab[z * W + x] === blk.i) { this.zone[z * W + x] = ZYARD; this.gmat[z * W + x] = M.GRAVEL; } return; }
    let style = pickW(d.styles, r); const bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0;
    if (style === 'towers' && Math.min(bw, bd) < 14) style = 'rowshops';
    if (style === 'strip' && Math.min(bw, bd) < 26) style = 'rowshops';
    if (style === 'projects' && Math.min(bw, bd) < 20) style = 'houses';
    blk.style = style; blk.district = d;
    const S = this.sideScores(blk);
    if (KIT.count && (style === 'rowshops' || style === 'houses') && r() < 0.42) this.special(blk, d, r, S);
    const fn = { rowshops: 'rows', houses: 'rows', towers: 'towers', projects: 'projects', strip: 'strip', industrial: 'industrial', mansions: 'mansions', kudzu: 'kudzuBlock' }[style] || 'rows';
    this[fn](blk, d, r, style, S);
    this.backLot(blk, d, r, style);
  }
  special(blk, d, r, S) {
    const side = [0, 1, 2, 3].sort((a, b) => S[b] - S[a])[0], bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0, span = side % 2 === 0 ? bw : bd, cross = side % 2 === 0 ? bd : bw;
    const kp = this.kitPick(d, blk.style, r, span * 0.62, cross - 8, 0, ['church_baptist', 'bankhead_gas_station', 'fastfood_chicken', 'burned_precinct', 'bankhead_car_wash', 'zone6_corner_store']);
    if (!kp) return; const W2 = Math.ceil(kp.width), D2 = Math.ceil(kp.depth), atStart = r() < 0.5;
    const a = side % 2 === 0 ? (atStart ? blk.x0 : blk.x1 - W2) : (atStart ? blk.z0 : blk.z1 - W2);
    const lot = side === 0 ? [a, blk.z1 - D2, a + W2, blk.z1] : side === 2 ? [a, blk.z0, a + W2, blk.z0 + D2] : side === 1 ? [blk.x1 - D2, a, blk.x1, a + W2] : [blk.x0, a, blk.x0 + D2, a + W2];
    this.kitBuild(kp, lot, side, d, r, { style: blk.style });
  }
  sideScores(blk) { return [0, 1, 2, 3].map((s) => this.sideInfo(blk.x0, blk.z0, blk.x1, blk.z1, s).street); }
  bcol(style, d, r) {
    const P = K.PAL, pick = (a) => a[(r() * a.length) | 0].slice();
    switch (style) {
      case 'houses': return r() < 0.7 ? pick(P.paint) : pick(P.brick);
      case 'towers': return r() < 0.65 ? pick(P.glass) : pick(P.stone);
      case 'projects': return pick(P.brick);
      case 'strip': return pick(P.stucco);
      case 'industrial': return r() < 0.6 ? pick(P.metal) : pick(P.brick);
      case 'mansions': return r() < 0.5 ? pick(P.stucco) : r() < 0.5 ? pick(P.stone) : pick(P.brick);
      default: return r() < 0.55 ? pick(P.brick) : r() < 0.5 ? pick(P.stucco) : pick(P.paint);
    }
  }
  heightFor(style, d, r) {
    const tw = { downtown: [36, 86], midtown: [24, 60], buckhead: [26, 68], centennial: [18, 42] }[d.id] || [18, 46];
    switch (style) {
      case 'towers': return d.towerH ? d.towerH[0] + r() * (d.towerH[1] - d.towerH[0]) : tw[0] + Math.pow(r(), 1.6) * (tw[1] - tw[0]);
      case 'houses': return 4.2 + r() * 2.6; case 'projects': return 9.5 + r() * 3; case 'strip': return 5 + r() * 1.6; case 'industrial': return 7 + r() * 5;
      case 'mansions': return 7 + r() * 3; case 'kudzu': return 4 + r() * 5; default: return 6.5 + r() * (d.id === 'downtown' || d.id === 'midtown' ? 14 : 8);
    }
  }
  make(blk, d, r, style, x0, z0, x1, z1, front, extra = {}) {
    if (!this.inBlock(x0, z0, x1, z1)) {
      // shrink toward the street side until it fits the block (diagonal roads cut blocks at an angle)
      for (let k = 1; k < 6; k++) { const s = k * 1.5; const t = [x0 + (front === 3 ? 0 : front === 1 ? s : s / 2), z0 + (front === 2 ? 0 : front === 0 ? s : s / 2), x1 - (front === 1 ? 0 : front === 3 ? s : s / 2), z1 - (front === 0 ? 0 : front === 2 ? s : s / 2)]; if (t[2] - t[0] < 5 || t[3] - t[1] < 5) return null; if (this.inBlock(...t)) { [x0, z0, x1, z1] = t; break; } if (k === 5) return null; }
    }
    const w = x1 - x0, dd = z1 - z0, deep = front % 2 === 0 ? dd : w;
    const enterP = { rowshops: 0.7, houses: 0.55, strip: 0.85, towers: deep >= 14 ? 0.45 : 0, industrial: 0.5, mansions: 0.55, kudzu: 0.6, projects: 0 }[style] ?? 0.4;
    const it = extra.itype || { rowshops: r.pick(['shop', 'shop', 'diner', 'bar', 'barber', 'laundromat', 'shop', 'church']), houses: 'house', strip: r.pick(['shop', 'diner', 'laundromat', 'barber', 'shop']), towers: 'lobby', industrial: 'warehouse', mansions: 'house', kudzu: 'ruin' }[style] || 'shop';
    const h = extra.h || this.heightFor(style, d, r);
    return this.addBuilding({ x0, z0, x1, z1, h, style, col: extra.col || this.bcol(style, d, r), front, enter: extra.enter ?? (r() < enterP), itype: it, dist: d.i, ruin: style === 'kudzu' || r() < 0.12 * (d.danger || 1), kudzu: style === 'kudzu' || r() < (d.id === 'ballpark' || d.id === 'englishave' ? 0.5 : 0.18), ...extra });
  }
  // rows of storefronts or houses around the block edge, alleys and side yards left open
  rows(blk, d, r, style, S) {
    const houses = style === 'houses', shot = houses && (d.id === 'cabbagetown' || d.id === 'englishave' || d.id === 'westend');
    const bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0;
    const depth = (maxD) => Math.min(maxD, houses ? (shot ? 11 + r() * 3 : 9 + r() * 3) : 11 + r() * 5);
    const set = houses ? 2 + Math.round(r() * 2) : 0;
    const primX = S[0] + S[2] >= S[1] + S[3] ? true : false;
    const sides = primX ? [0, 2, 1, 3] : [1, 3, 0, 2];
    const used = { 0: 0, 1: 0, 2: 0, 3: 0 };
    for (const side of sides) {
      if (S[side] < 0.3) continue;
      const alongX = side % 2 === 0, span = alongX ? bw : bd, cross = alongX ? bd : bw;
      const D = depth((cross - 6) / 2); if (D < 6) continue;
      // the secondary sides start after the primary rows plus a passage
      let a0 = alongX ? blk.x0 : blk.z0, a1 = alongX ? blk.x1 : blk.z1;
      if (!alongX ? primX : !primX) { const pa = used[alongX ? 3 : 2], pb = used[alongX ? 1 : 0]; if (pa) a0 += pa + 3; if (pb) a1 -= pb + 3; }
      if (a1 - a0 < 6) continue;
      used[side] = D + set; const Dk = Math.max(D, Math.min(18, (cross - 6) / 2));
      const lotFor = (q0, q1, dep) => side === 0 ? [q0, blk.z1 - set - dep, q1, blk.z1 - set] : side === 2 ? [q0, blk.z0 + set, q1, blk.z0 + set + dep] : side === 1 ? [blk.x1 - set - dep, q0, blk.x1 - set, q1] : [blk.x0 + set, q0, blk.x0 + set + dep, q1];
      let p = a0, n = 0, run = 2 + ((r() * 3) | 0);
      while (p < a1 - 5) {
        const wantEnter = r() < (ENTER_P[style] ?? 0.5);
        if (!wantEnter) {
          const kp = this.kitPick(d, style, r, a1 - p, Dk);
          if (kp) { const q0 = Math.round(p), q1 = Math.ceil(p + kp.width); if (this.kitBuild(kp, lotFor(q0, q1, Math.ceil(kp.depth)), side, d, r, { style })) { used[side] = Math.max(used[side], Math.ceil(kp.depth) + set); n++; p = q1 + (houses ? 2 + Math.round(r() * 2) : (n % run === 0 ? 3 : 0)); continue; } }
        }
        let wdt = houses ? (shot ? 5 + r() * 1.6 : 6.5 + r() * 2.5) : 7.5 + r() * 6.5; if (a1 - p - wdt < 5) wdt = a1 - p; if (wdt < 5) break;
        const q0 = Math.round(p), q1 = Math.round(p + wdt);
        let x0, z0, x1, z1;
        if (side === 0) { x0 = q0; x1 = q1; z1 = blk.z1 - set; z0 = z1 - Math.round(D); }
        else if (side === 2) { x0 = q0; x1 = q1; z0 = blk.z0 + set; z1 = z0 + Math.round(D); }
        else if (side === 1) { z0 = q0; z1 = q1; x1 = blk.x1 - set; x0 = x1 - Math.round(D); }
        else { z0 = q0; z1 = q1; x0 = blk.x0 + set; x1 = x0 + Math.round(D); }
        const b = this.make(blk, d, r, style, x0, z0, x1, z1, side, { enter: wantEnter });
        if (b && houses && set >= 2 && r() < 0.6) b.porch = true;
        n++; p = q1;
        if (houses) p += 3 + Math.round(r());                 // side yards between houses
        else if (n % run === 0) { p += 3 + Math.round(r()); run = 2 + ((r() * 3) | 0); }   // an alley every few shops
      }
    }
  }
  towers(blk, d, r, style) {
    const parcels = [[blk.x0, blk.z0, blk.x1, blk.z1]], out = [];
    while (parcels.length) {
      const [x0, z0, x1, z1] = parcels.pop(), w = x1 - x0, h = z1 - z0;
      if (Math.max(w, h) > 44 && out.length + parcels.length < 6) {
        const gap = 5 + Math.round(r() * 3), f = 0.38 + r() * 0.24;
        if (w >= h) { const m = Math.round(x0 + (w - gap) * f); parcels.push([x0, z0, m, z1], [m + gap, z0, x1, z1]); }
        else { const m = Math.round(z0 + (h - gap) * f); parcels.push([x0, z0, x1, m], [x0, m + gap, x1, z1]); }
      } else out.push([x0, z0, x1, z1]);
    }
    const S = this.sideScores(blk);
    for (const [x0, z0, x1, z1] of out) {
      const s = r() < 0.5 ? 0 : 1 + Math.round(r()); const front = [0, 1, 2, 3].sort((a, b) => S[b] - S[a])[0];
      if (r() > 0.3) {
        const pw = x1 - x0 - 2 * s, pd = z1 - z0 - 2 * s, along = front % 2 === 0 ? pw : pd, deep = front % 2 === 0 ? pd : pw;
        const kp = this.kitPick(d, 'towers', r, along, deep, Math.min(along * 0.4, 16));
        if (kp && this.kitBuild(kp, [x0 + s, z0 + s, x1 - s, z1 - s], front, d, r, { style: 'towers' })) continue;
      }
      if (r() < 0.14) { this.make(blk, d, r, 'deck', x0 + s, z0 + s, x1 - s, z1 - s, front, { h: 9 + Math.round(r() * 2) * 3.2, style: 'deck', enter: false, col: [120, 118, 112] }); continue; }
      const b = this.make(blk, d, r, 'towers', x0 + s, z0 + s, x1 - s, z1 - s, front);
      if (b && !b.enter && b.x1 - b.x0 > 18 && b.z1 - b.z0 > 18 && r() < 0.4) b.podium = true;
    }
  }
  projects(blk, d, r, style) {
    const bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0, alongX = bw >= bd, L = alongX ? bw : bd, C = alongX ? bd : bw;
    const D = 11 + Math.round(r() * 2), two = C >= D * 2 + 10, gap = 4;
    const rowsAt = two ? [0, C - D] : [Math.round((C - D) / 2)];
    for (const o of rowsAt) {
      const segs = L > 34 ? [[2, Math.round(L / 2 - gap / 2)], [Math.round(L / 2 + gap / 2), L - 2]] : [[2, L - 2]];
      for (const [a, b] of segs) {
        const x0 = alongX ? blk.x0 + a : blk.x0 + o, x1 = alongX ? blk.x0 + b : blk.x0 + o + D, z0 = alongX ? blk.z0 + o : blk.z0 + a, z1 = alongX ? blk.z0 + o + D : blk.z0 + b;
        const front = alongX ? (o === 0 ? 2 : 0) : (o === 0 ? 3 : 1);
        const kp = this.kitPick(d, 'projects', r, b - a, D + 3);
        if (kp && this.kitBuild(kp, front === 0 ? [x0, z1 - Math.ceil(kp.depth), x1, z1] : front === 2 ? [x0, z0, x1, z0 + Math.ceil(kp.depth)] : front === 1 ? [x1 - Math.ceil(kp.depth), z0, x1, z1] : [x0, z0, x0 + Math.ceil(kp.depth), z1], front, d, r, { style: 'projects' })) continue;
        this.make(blk, d, r, 'projects', x0, z0, x1, z1, front, { enter: false });
      }
    }
  }
  strip(blk, d, r, style, S) {
    const front = [0, 1, 2, 3].sort((a, b) => S[b] - S[a])[0], back = (front + 2) % 4;
    const bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0, alongX = front % 2 === 0, span = alongX ? bw : bd, cross = alongX ? bd : bw;
    const D = 13 + Math.round(r() * 3), len = Math.round(span * (0.7 + r() * 0.22)), off = Math.round((span - len) * r());
    const set = 1 + Math.round(r() * 2);
    let p = off, units = 0; const a0 = (alongX ? blk.x0 : blk.z0);
    while (p < off + len - 6) {
      const kp = r() < 0.75 ? this.kitPick(d, 'strip', r, off + len - p, 18) : null;
      if (kp) {
        const q0 = a0 + p, q1 = a0 + p + Math.ceil(kp.width), kd = Math.ceil(kp.depth);
        const lot = back === 2 ? [q0, blk.z0 + set, q1, blk.z0 + set + kd] : back === 0 ? [q0, blk.z1 - set - kd, q1, blk.z1 - set] : back === 3 ? [blk.x0 + set, q0, blk.x0 + set + kd, q1] : [blk.x1 - set - kd, q0, blk.x1 - set, q1];
        if (this.kitBuild(kp, lot, front, d, r, { style: 'strip' })) { p += Math.ceil(kp.width) + 1; continue; }
      }
      const uw = Math.min(off + len - p, 8 + Math.round(r() * 4)); if (uw < 6) break;
      const q0 = a0 + p, q1 = a0 + p + uw; let x0, z0, x1, z1;
      if (back === 2) { x0 = q0; x1 = q1; z0 = blk.z0 + set; z1 = z0 + D; } else if (back === 0) { x0 = q0; x1 = q1; z1 = blk.z1 - set; z0 = z1 - D; }
      else if (back === 3) { z0 = q0; z1 = q1; x0 = blk.x0 + set; x1 = x0 + D; } else { z0 = q0; z1 = q1; x1 = blk.x1 - set; x0 = x1 - D; }
      const b = this.make(blk, d, r, 'strip', x0, z0, x1, z1, front, { enter: true, h: 5.2 });
      if (b) { b.unit = units++; b.sign = K.PAL.neon[(r() * K.PAL.neon.length) | 0]; }
      p += uw;
    }
    // the parking sea in front, the pole sign at the road
    const lot = alongX ? (front === 0 ? [blk.x0 + 1, blk.z0 + set + D + 2, blk.x1 - 1, blk.z1 - 1] : [blk.x0 + 1, blk.z0 + 1, blk.x1 - 1, blk.z1 - set - D - 2]) : (front === 1 ? [blk.x0 + set + D + 2, blk.z0 + 1, blk.x1 - 1, blk.z1 - 1] : [blk.x0 + 1, blk.z0 + 1, blk.x1 - set - D - 2, blk.z1 - 1]);
    if (lot[2] - lot[0] > 8 && lot[3] - lot[1] > 8) { for (let z = lot[1]; z < lot[3]; z++) for (let x = lot[0]; x < lot[2]; x++) if (this.zone[z * W + x] === ZB && this.bidx[z * W + x] < 0) this.gmat[z * W + x] = M.LOT; this.parkingLot(lot[0], lot[1], lot[2], lot[3], alongX, r, 0.35); blk.lot = lot; }
    const px = front === 1 ? blk.x1 - 2 : front === 3 ? blk.x0 + 2 : blk.x0 + 3 + r() * (bw - 6), pz = front === 0 ? blk.z1 - 2 : front === 2 ? blk.z0 + 2 : blk.z0 + 3 + r() * (bd - 6);
    if (d.id === 'buford' && this.kitProp('buford_sign_pylon', px, pz, front)) { }
    else if (this.clear(px - 0.6, pz - 0.6, px + 0.6, pz + 0.6)) { this.props.push({ kind: 'polesign', x: px, z: pz, rot: alongX ? 0 : Math.PI / 2, h: 7 + r() * 3, col: K.PAL.neon[(r() * 7) | 0] }); this.solidProp(px - 0.4, pz - 0.4, px + 0.4, pz + 0.4); }
    void cross;
  }
  industrial(blk, d, r, style, S) {
    const bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0, m = 3 + Math.round(r() * 2), front = [0, 1, 2, 3].sort((a, b) => S[b] - S[a])[0];
    { const along = front % 2 === 0 ? bw - 2 * m : bd - 2 * m, deep = front % 2 === 0 ? bd - 2 * m : bw - 2 * m;
      for (let k = 0; k < 2; k++) { const kp = r() < 0.65 ? this.kitPick(d, 'industrial', r, along, deep) : null; if (!kp) break;
        const lot = k === 0 ? [blk.x0 + m, blk.z0 + m, blk.x1 - m, blk.z1 - m] : null; if (!lot) break;
        const half = front % 2 === 0 ? (r() < 0.5 ? [blk.x0 + m, blk.z0 + m, blk.x0 + m + Math.ceil(kp.width) + 2, blk.z1 - m] : [blk.x1 - m - Math.ceil(kp.width) - 2, blk.z0 + m, blk.x1 - m, blk.z1 - m]) : (r() < 0.5 ? [blk.x0 + m, blk.z0 + m, blk.x1 - m, blk.z0 + m + Math.ceil(kp.width) + 2] : [blk.x0 + m, blk.z1 - m - Math.ceil(kp.width) - 2, blk.x1 - m, blk.z1 - m]);
        if (this.kitBuild(kp, along > kp.width * 2.2 ? half : lot, front, d, r, { style: 'industrial' })) { if (along > kp.width * 2.2) { const kp2 = this.kitPick(d, 'industrial', r, along, deep); if (kp2) this.kitBuild(kp2, lot, front, d, r, { style: 'industrial' }); } return; } }
    }
    if (Math.max(bw, bd) > 48) {
      const g = 6, alongX = bw >= bd, f = 0.4 + r() * 0.2;
      if (alongX) { const mx = Math.round(blk.x0 + (bw - g) * f); this.make(blk, d, r, 'industrial', blk.x0 + m, blk.z0 + m, mx, blk.z1 - m, front); this.make(blk, d, r, 'industrial', mx + g, blk.z0 + m, blk.x1 - m, blk.z1 - m, front); }
      else { const mz = Math.round(blk.z0 + (bd - g) * f); this.make(blk, d, r, 'industrial', blk.x0 + m, blk.z0 + m, blk.x1 - m, mz, front); this.make(blk, d, r, 'industrial', blk.x0 + m, mz + g, blk.x1 - m, blk.z1 - m, front); }
    } else this.make(blk, d, r, 'industrial', blk.x0 + m, blk.z0 + m, blk.x1 - m, blk.z1 - m, front);
  }
  mansions(blk, d, r, style, S) {
    const bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0, front = [0, 1, 2, 3].sort((a, b) => S[b] - S[a])[0], two = Math.max(bw, bd) > 40;
    const slots = two ? (bw >= bd ? [[blk.x0, blk.z0, blk.x0 + bw / 2 - 1, blk.z1], [blk.x0 + bw / 2 + 1, blk.z0, blk.x1, blk.z1]] : [[blk.x0, blk.z0, blk.x1, blk.z0 + bd / 2 - 1], [blk.x0, blk.z0 + bd / 2 + 1, blk.x1, blk.z1]]) : [[blk.x0, blk.z0, blk.x1, blk.z1]];
    for (const [x0, z0, x1, z1] of slots) {
      const w = x1 - x0, dd = z1 - z0, hw = Math.min(w - 8, 14 + r() * 6), hd = Math.min(dd - 12, 11 + r() * 5); if (hw < 8 || hd < 8) continue;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, fo = 2.5;
      const ox = front === 1 ? (w - hw) / 2 - fo : front === 3 ? -(w - hw) / 2 + fo : 0, oz = front === 0 ? (dd - hd) / 2 - fo - 4 : front === 2 ? -(dd - hd) / 2 + fo + 4 : 0;
      const kp = r() < 0.8 ? this.kitPick(d, 'mansions', r, (front % 2 === 0 ? w : dd) - 4, (front % 2 === 0 ? dd : w) - 9) : null;
      if (kp) { const sb = 6, lot = front === 0 ? [x0, z0, x1, z1 - sb] : front === 2 ? [x0, z0 + sb, x1, z1] : front === 1 ? [x0, z0, x1 - sb, z1] : [x0 + sb, z0, x1, z1]; const kb = this.kitBuild(kp, lot, front, d, r, { style: 'mansions' }); if (kb) { kb.pool = r() < 0.6; kb.mansion = true; continue; } }
      const b = this.make(blk, d, r, 'mansions', cx + ox - hw / 2, cz + oz - hd / 2, cx + ox + hw / 2, cz + oz + hd / 2, front);
      if (b) { b.pool = r() < 0.6; b.columns = r() < 0.6; }
    }
    // estate walls and an iron gate on the street (kit), else clipped hedges with a driveway gap
    const side = front, gx = blk.x0 + 4 + r() * (bw - 10), gz = blk.z0 + 4 + r() * (bd - 10);
    if (KIT.pieces.get('buckhead_wall')) { this.estateWall(blk, side, side % 2 === 0 ? gx : gz, r); return; }
    if (side === 0 || side === 2) { const z = side === 0 ? blk.z1 - 1 : blk.z0; for (let x = blk.x0 + 1; x < blk.x1 - 1; x += 3) { if (Math.abs(x + 1.5 - gx) < 3.5) continue; const x1 = Math.min(blk.x1 - 1, x + 3); if (this.clear(x, z, x1, z + 1)) { this.props.push({ kind: 'hedge', x0: x, z0: z + 0.1, x1, z1: z + 0.9 }); this.solidProp(x, z, x1, z + 1); } } }
    else { const x = side === 1 ? blk.x1 - 1 : blk.x0; for (let z = blk.z0 + 1; z < blk.z1 - 1; z += 3) { if (Math.abs(z + 1.5 - gz) < 3.5) continue; const z1 = Math.min(blk.z1 - 1, z + 3); if (this.clear(x, z, x + 1, z1)) { this.props.push({ kind: 'hedge', x0: x + 0.1, z0: z, x1: x + 0.9, z1 }); this.solidProp(x, z, x + 1, z1); } } }
  }
  estateWall(blk, side, gate, r) {
    const wall = KIT.pieces.get('buckhead_wall'), gp = KIT.pieces.get('buckhead_gate'), wl = wall.width, gl = gp ? gp.width : 6, dep = wall.depth;
    const a0 = side % 2 === 0 ? blk.x0 + 0.5 : blk.z0 + 0.5, a1 = side % 2 === 0 ? blk.x1 - 0.5 : blk.z1 - 0.5; let gateDone = false;
    for (let t = a0; t + wl <= a1 + 0.01;) {
      const useGate = !gateDone && gp && t + gl >= gate, len = useGate ? gl : wl, m = t + len / 2, dd = useGate ? gp.depth : dep;
      const [x, z] = side === 0 ? [m, blk.z1 - dd / 2 - 0.2] : side === 2 ? [m, blk.z0 + dd / 2 + 0.2] : side === 1 ? [blk.x1 - dd / 2 - 0.2, m] : [blk.x0 + dd / 2 + 0.2, m];
      if (useGate) { gateDone = true; this.kitProp('buckhead_gate', x, z, side, false); } else this.kitProp('buckhead_wall', x, z, side, true);
      t += len;
    }
  }
  kudzuBlock(blk, d, r, style, S) {
    const bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0;
    for (let k = 0; k < 2; k++) { const w = 7 + r() * 6, dd = 8 + r() * 5, x = blk.x0 + 3 + r() * (bw - w - 6), z = blk.z0 + 3 + r() * (bd - dd - 6); this.make(blk, d, r, 'kudzu', x, z, x + w, z + dd, [0, 1, 2, 3].sort((a, b) => S[b] - S[a])[0]); }
  }
  // what's left inside the block: alleys, yards, lots, each dressed for its style
  backLot(blk, d, r, style) {
    const mat = { rowshops: M.GRIME, houses: r() < 0.5 ? M.GRASS : M.DIRT, towers: M.PAVER, deck: M.PAVER, projects: M.GRASS, strip: M.LOT, industrial: M.PAD, mansions: M.GRASS, kudzu: M.KUDZU }[style] ?? M.GRAVEL;
    let cells = 0;
    for (let z = blk.z0; z < blk.z1; z++) for (let x = blk.x0; x < blk.x1; x++) { const i = z * W + x; if (this.blab[i] !== blk.i || this.bidx[i] >= 0) continue; this.zone[i] = ZYARD; if (this.gmat[i] === 0) this.gmat[i] = mat; cells++; }
    const bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0;
    const spot = (rad) => { for (let t = 0; t < 30; t++) { const x = blk.x0 + 1 + r() * (bw - 2), z = blk.z0 + 1 + r() * (bd - 2); if (this.zone[(z | 0) * W + (x | 0)] === ZYARD && this.clear(x - rad, z - rad, x + rad, z + rad)) return [x, z]; } return null; };
    const n = Math.round(cells / 90);
    for (let k = 0; k < n; k++) {
      const q = r();
      if (style === 'rowshops' || style === 'strip') {
        if (q < 0.3) { const p = spot(1.3); if (p) { const rot = r() < 0.5 ? 0 : Math.PI / 2; this.props.push({ kind: 'dumpster', x: p[0], z: p[1], rot, col: r() < 0.5 ? [40, 84, 52, 255] : [40, 60, 110, 255] }); this.solidProp(p[0] - 1, p[1] - 1, p[0] + 1, p[1] + 1); if (r() < 0.25) this.all.fires.push({ x: p[0], z: p[1] }); } }
        else if (q < 0.55) { const p = spot(0.8); if (p) this.props.push({ kind: 'trashbags', x: p[0], z: p[1] }); }
        else if (q < 0.72) { const p = spot(0.6); if (p) this.fireBarrel(p[0], p[1]); }
        else if (q < 0.85) { const p = spot(2.4); if (p) { const rot = r() * 6.28; this.props.push({ kind: 'car', x: p[0], z: p[1], rot, col: K.PAL.car[(r() * 9) | 0], burnt: r() < 0.4, dead: true }); this.carTiles(p[0], p[1], rot); } }
        else { const p = spot(0.7); if (p) this.props.push({ kind: r() < 0.5 ? 'mattress' : 'tires', x: p[0], z: p[1], rot: r() * 3 }); }
      } else if (style === 'houses' || style === 'mansions' || style === 'projects') {
        if (q < 0.45) { const p = spot(1); if (p) { this.props.push({ kind: 'tree', x: p[0], z: p[1], h: 6 + r() * 6, t: r() < 0.5 ? 'pine' : r() < 0.8 ? 'oak' : 'dead' }); this.solidProp(p[0] - 0.5, p[1] - 0.5, p[0] + 0.5, p[1] + 0.5); } }
        else if (q < 0.6) { const p = spot(1.6); if (p) { const s = 1 + r() * 1.6; this.props.push({ kind: 'kudzu', x: p[0], z: p[1], s }); this.solidProp(p[0] - s * 0.6, p[1] - s * 0.6, p[0] + s * 0.6, p[1] + s * 0.6); } }
        else if (q < 0.72) { const p = spot(2.4); if (p) { const rot = r() * 6.28; this.props.push({ kind: 'car', x: p[0], z: p[1], rot, col: K.PAL.car[(r() * 9) | 0], burnt: r() < 0.3, dead: true, kind2: r() < 0.3 ? 'pickup' : 'sedan' }); this.carTiles(p[0], p[1], rot); } }
        else if (q < 0.82) { const p = spot(0.6); if (p) this.fireBarrel(p[0], p[1]); }
        else { const p = spot(0.8); if (p) this.props.push({ kind: r() < 0.5 ? 'trashbags' : 'mattress', x: p[0], z: p[1], rot: r() * 3 }); }
      } else if (style === 'industrial') {
        if (q < 0.5) { const p = spot(3.4); if (p) { const rot = r() < 0.5 ? 0 : Math.PI / 2; this.props.push({ kind: 'container', x: p[0], z: p[1], rot, col: [[150, 60, 40], [40, 90, 120], [60, 110, 70], [170, 130, 40], [110, 110, 116]][(r() * 5) | 0], stack: r() < 0.3 }); this.solidProp(p[0] - (rot ? 1.3 : 3.1), p[1] - (rot ? 3.1 : 1.3), p[0] + (rot ? 1.3 : 3.1), p[1] + (rot ? 3.1 : 1.3), 1); } }
        else if (q < 0.75) { const p = spot(0.8); if (p) { this.props.push({ kind: 'furn', f: 'crates', x: p[0], z: p[1], rot: 0 }); this.solidProp(p[0] - 0.7, p[1] - 0.7, p[0] + 0.7, p[1] + 0.7); } }
        else { const p = spot(0.6); if (p) this.fireBarrel(p[0], p[1]); }
      } else if (style === 'towers' || style === 'deck') {
        if (q < 0.45) { const p = spot(1.2); if (p) { this.props.push({ kind: 'planter', x: p[0], z: p[1] }); this.solidProp(p[0] - 1, p[1] - 1, p[0] + 1, p[1] + 1); } }
        else if (q < 0.75) { const p = spot(1); if (p) this.props.push({ kind: 'bench', x: p[0], z: p[1], rot: r() < 0.5 ? 0 : Math.PI / 2 }); }
        else { const p = spot(0.6); if (p) this.fireBarrel(p[0], p[1]); }
      } else {
        const p = spot(1.6); if (p) { const s = 1.2 + r() * 2; this.props.push({ kind: 'kudzu', x: p[0], z: p[1], s }); this.solidProp(p[0] - s * 0.6, p[1] - s * 0.6, p[0] + s * 0.6, p[1] + s * 0.6); }
      }
    }
    for (const b of this.buildings) if (b.pool && !b.poolDone && b.dist === d.i) {
      b.poolDone = true; const f = b.front, px = f === 1 ? b.x0 - 7 : f === 3 ? b.x1 + 2 : (b.x0 + b.x1) / 2 - 3, pz = f === 0 ? b.z0 - 6 : f === 2 ? b.z1 + 2 : (b.z0 + b.z1) / 2 - 2;
      if (this.inYard(px, pz, px + 6, pz + 4)) { this.paint.push({ kind: 'pool', x0: px, z0: pz, x1: px + 6, z1: pz + 4 }); this.solidProp(px, pz, px + 6, pz + 4); }
    }
  }
  inYard(x0, z0, x1, z1) { for (let z = Math.floor(z0); z < Math.ceil(z1); z++) for (let x = Math.floor(x0); x < Math.ceil(x1); x++) { const i = z * W + x; if (x < 0 || z < 0 || x >= W || z >= W || this.zone[i] !== ZYARD || this.tiles[i] || this.occ[i]) return false; } return true; }
  fireBarrel(x, z) { if (!this.clear(x - 0.5, z - 0.5, x + 0.5, z + 0.5)) return false; this.all.fireBarrels.push({ x, z }); this.fill(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 2); this.mark(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 2); return true; }

  // ---------------------------------------------------------------- 6. street furniture in slots along every road
  streetFurniture() {
    const r = this.rr('street');
    for (const rd of this.roads) {
      const d0 = this.districtOf(rd.pts[0][0], rd.pts[0][1]);
      for (let s = 0; s < rd.pts.length - 1; s++) {
        const [ax, az] = rd.pts[s], [bx, bz] = rd.pts[s + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
        if (rd.walk < 1.5) continue;
        for (const side of [-1, 1]) {
          const off = rd.w / 2 + 0.75, bo = rd.w / 2 + rd.walk - 0.6;
          let lastLight = -1e9 + (side > 0 ? 11 : 0), lastTree = -1e9, lastPole = -1e9, lastMisc = -1e9, lastStop = -1e9;
          for (let t = 4; t < L - 4; t += 1) {
            const cx = ax + ux * t + nx * off * side, cz = az + uz * t + nz * off * side;
            const d = this.districtOf(cx, cz), zz = this.zoneAt(cx, cz);
            if (zz !== ZWALK) continue;
            if (this.nearInter(cx, cz, 1.5)) continue;
            const ok = (rad) => this.clear(cx - rad, cz - rad, cx + rad, cz + rad);
            const treeDist = { buckhead: 12, midtown: 13, westend: 14, cabbagetown: 15, zone6: 16, centennial: 12, downtown: 18, englishave: 20 }[d.id];
            if (t - lastLight >= 22 && ok(0.4)) {
              const on = r() < 0.5; this.props.push({ kind: 'streetlight', x: cx, z: cz, ax: -nx * side, az: -nz * side, on });
              if (on) this.all.lights.push({ x: cx - nx * side * 1.6, y: 6, z: cz - nz * side * 1.6, flicker: r() < 0.12 });
              this.solidProp(cx - 0.3, cz - 0.3, cx + 0.3, cz + 0.3, 2); lastLight = t; continue;
            }
            if (d.wires && side > 0 && t - lastPole >= 24 && t - lastLight > 4 && ok(0.4)) { const prev = this.lastPole; this.props.push({ kind: 'pole', x: cx, z: cz, ux, uz, tr: r() < 0.25 }); if (prev && prev.rd === rd && Math.hypot(prev.x - cx, prev.z - cz) < 30) this.props.push({ kind: 'wires', a: [prev.x, prev.z], b: [cx, cz], ux, uz }); this.lastPole = { x: cx, z: cz, rd }; this.solidProp(cx - 0.3, cz - 0.3, cx + 0.3, cz + 0.3, 2); lastPole = t; continue; }
            if (treeDist && t - lastTree >= treeDist && t - lastLight > 5 && ok(0.8)) { this.props.push({ kind: 'tree', x: cx, z: cz, h: 6 + r() * 4, t: r() < 0.35 ? 'pine' : r() < 0.9 ? 'oak' : 'dead', pit: true }); this.solidProp(cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5); lastTree = t; continue; }
            if (t - lastStop >= 90 && rd.kind !== 'lane' && r() < 0.05) { const sx = ax + ux * t + nx * (rd.w / 2 + Math.min(rd.walk - 0.9, 1.6)) * side, sz = az + uz * t + nz * (rd.w / 2 + Math.min(rd.walk - 0.9, 1.6)) * side; if (this.clear(sx - 2.2, sz - 1, sx + 2.2, sz + 1) && rd.walk >= 2.4) { this.props.push({ kind: 'busstop', x: sx, z: sz, rot: Math.atan2(uz, ux) + (side > 0 ? 0 : Math.PI) }); this.solidProp(sx - Math.abs(ux) * 2.1 - Math.abs(uz) * 0.4, sz - Math.abs(uz) * 2.1 - Math.abs(ux) * 0.4, sx + Math.abs(ux) * 2.1 + Math.abs(uz) * 0.4, sz + Math.abs(uz) * 2.1 + Math.abs(ux) * 0.4); lastStop = t; continue; } }
            if (t - lastMisc >= 9 && ok(0.5)) {
              const q = r();
              if (q < 0.18) { this.props.push({ kind: 'hydrant', x: cx, z: cz }); this.solidProp(cx - 0.3, cz - 0.3, cx + 0.3, cz + 0.3); lastMisc = t; }
              else if (q < 0.42) { this.props.push({ kind: 'bin', x: cx, z: cz, tipped: r() < 0.3 }); this.solidProp(cx - 0.35, cz - 0.35, cx + 0.35, cz + 0.35); lastMisc = t; }
              else if (q < 0.5) { this.props.push({ kind: 'newsbox', x: cx, z: cz, rot: Math.atan2(nz * side, nx * side) - Math.PI / 2, col: [[200, 40, 40, 255], [40, 80, 160, 255], [220, 200, 60, 255]][(r() * 3) | 0] }); this.solidProp(cx - 0.3, cz - 0.3, cx + 0.3, cz + 0.3); lastMisc = t; }
              else if (q < 0.56 && d.danger > 1.05) { this.props.push({ kind: 'barricade', x: cx, z: cz, rot: Math.atan2(uz, ux) }); lastMisc = t; }
              else if (q < 0.64) { this.props.push({ kind: 'cone', x: cx, z: cz }); lastMisc = t; }
            }
            // the building side of the walk: trash piles and the odd fire barrel, never in front of a door
            const fxp = ax + ux * t + nx * bo * side, fzp = az + uz * t + nz * bo * side;
            if (r() < 0.035 && this.zoneAt(fxp, fzp) === ZWALK && this.clear(fxp - 0.6, fzp - 0.6, fxp + 0.6, fzp + 0.6)) { if (r() < 0.35) this.fireBarrel(fxp, fzp); else { this.props.push({ kind: 'trashbags', x: fxp, z: fzp }); this.mark(fxp - 0.6, fzp - 0.6, fxp + 0.6, fzp + 0.6, 2); } }
          }
        }
        void d0;
      }
    }
    // a traffic signal on two corners of each crossing of real roads
    for (const q of this.inters) {
      if (q.roads.length < 2) continue; const a = this.roads[q.roads[0]], b = this.roads[q.roads[1]]; if (a.kind === 'lane' || b.kind === 'lane' || a.kind === 'alley' || b.kind === 'alley') continue;
      for (const [sx, sz] of [[-1, -1], [1, 1]]) {
        const ox = q.x + sx * (q.rad - 0.6), oz = q.z + sz * (q.rad - 0.6);
        if (this.zoneAt(ox, oz) !== ZWALK || !this.clear(ox - 0.3, oz - 0.3, ox + 0.3, oz + 0.3)) continue;
        this.props.push({ kind: 'signal', x: ox, z: oz, ax: -sx, az: 0, reach: Math.min(7, q.rad) }); this.solidProp(ox - 0.3, oz - 0.3, ox + 0.3, oz + 0.3);
      }
    }
  }
  // parked cars in the curb lanes, wrecks in the travel lanes, a jam on the road out at each checkpoint
  traffic() {
    const r = this.rr('traffic');
    for (const rd of this.roads) {
      if (rd.kind === 'alley') continue;
      for (let s = 0; s < rd.pts.length - 1; s++) {
        const [ax, az] = rd.pts[s], [bx, bz] = rd.pts[s + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux, ang = Math.atan2(uz, ux);
        for (const side of [-1, 1]) {
          const off = rd.w / 2 - 1.25;
          for (let t = 6; t < L - 6; t += 5.6) {
            const x = ax + ux * t + nx * off * side, z = az + uz * t + nz * off * side;
            if (this.zoneAt(x, z) !== ZROAD || this.nearInter(x, z, 5) || this.fwy[(z | 0) * W + (x | 0)] && r() < 0.5) continue;
            const d = this.districtOf(x, z), p = d.id === 'buckhead' ? 0.3 : d.id === 'downtown' || d.id === 'midtown' ? 0.42 : 0.36;
            if (r() > p || !this.clear(x - 1.2, z - 1.2, x + 1.2, z + 1.2)) continue;
            const burnt = r() < 0.18, rot = ang + (side > 0 ? 0 : Math.PI) + (r() - 0.5) * 0.08, k = r();
            this.props.push({ kind: 'car', x, z, rot, col: K.PAL.car[(r() * 9) | 0], burnt, kind2: k < 0.08 ? 'taxi' : k < 0.12 ? 'police' : k < 0.22 ? 'pickup' : k < 0.28 ? 'van' : 'sedan', door: r() < 0.15, dead: true });
            this.carTiles(x, z, rot); if (burnt && r() < 0.35) this.all.fires.push({ x, z });
          }
          for (let t = 12; t < L - 12; t += 14 + r() * 16) {
            if (r() > 0.32) continue; const o = (r() - 0.5) * rd.w * 0.5, x = ax + ux * t + nx * o, z = az + uz * t + nz * o;
            if (this.zoneAt(x, z) !== ZROAD || this.nearInter(x, z, 2) || !this.clear(x - 2.4, z - 2.4, x + 2.4, z + 2.4)) continue;
            if (r() < 0.12 && KIT.pieces.get('wreck_pileup') && this.clear(x - 4.6, z - 4.6, x + 4.6, z + 4.6)) { const rot = ang + (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.3; this.props.push({ kind: 'kitv', id: 'wreck_pileup', x, z, rot }); this.solidProp(x - 3.6, z - 3.6, x + 3.6, z + 3.6); this.paint.push({ kind: 'scorch', x, z, r: 4 }); continue; }
            const rot = r() * 6.28, burnt = r() < 0.55, k = r();
            this.props.push({ kind: 'car', x, z, rot, col: K.PAL.car[(r() * 9) | 0], burnt, kind2: k < 0.05 ? 'bus' : k < 0.12 ? 'truck' : k < 0.17 ? 'ambulance' : k < 0.25 ? 'police' : 'sedan', door: !burnt && r() < 0.4, dead: true });
            this.carTiles(x, z, rot, k < 0.05 ? 5.8 : k < 0.17 ? 3.8 : 2.2);
            if (burnt) { this.paint.push({ kind: 'scorch', x, z, r: 3.5 }); if (r() < 0.55) this.all.fires.push({ x, z }); }
            for (let q = 0; q < 3; q++) this.rubble.push({ x: x + (r() - 0.5) * 6, z: z + (r() - 0.5) * 6, s: 0.25 + r() * 0.3, flat: true, glass: true });
          }
        }
      }
    }
  }
  checkpoints() {
    const r = this.rr('checkpoint');
    for (const m of this.startMarkers || []) {
      const chosen = m === this.startMarker;
      // which way the road runs into the city from here
      let ux = 0, uz = 0, best = 1e9;
      for (const rd of this.roads) for (const end of [0, rd.pts.length - 1]) { const p = rd.pts[end], d = Math.hypot(p[0] - m.x, p[1] - m.z); if (d < best && d < 16) { best = d; const q = rd.pts[end === 0 ? 1 : end - 1]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); ux = (q[0] - p[0]) / l; uz = (q[1] - p[1]) / l; m.road = rd; } }
      if (!m.road) { ux = W / 2 - m.x; uz = W / 2 - m.z; const l = Math.hypot(ux, uz); ux /= l; uz /= l; }
      m.ux = ux; m.uz = uz; const nx = -uz, nz = ux, rd = m.road, hw = rd ? rd.w / 2 + rd.walk : 8;
      this.mark(m.x - 3, m.z - 3, m.x + 3, m.z + 3, 4);
      // the line: jersey wall across the road 8 m in, a 4 m gate in the middle; sandbag nests on both walks
      const lx = m.x + ux * 9, lz = m.z + uz * 9;
      for (let o = -hw + 0.8; o <= hw - 0.8; o += 2.25) { if (Math.abs(o) < 2.6) continue; const x = lx + nx * o, z = lz + nz * o; if (!this.clear(x - 0.4, z - 0.4, x + 0.4, z + 0.4)) continue; this.props.push({ kind: 'jersey', x, z, ux: nx, uz: nz }); this.solidProp(x - 1.1 * Math.abs(nx) - 0.4 * Math.abs(nz), z - 1.1 * Math.abs(nz) - 0.4 * Math.abs(nx), x + 1.1 * Math.abs(nx) + 0.4 * Math.abs(nz), z + 1.1 * Math.abs(nz) + 0.4 * Math.abs(nx)); }
      for (const s of [-1, 1]) {
        const x = m.x + ux * 5 + nx * s * (hw + 2.5), z = m.z + uz * 5 + nz * s * (hw + 2.5);
        if (this.clear(x - 1.5, z - 1.5, x + 1.5, z + 1.5)) { this.props.push({ kind: 'sandbags', x, z, ux: nx, uz: nz, len: 3 }); this.solidProp(x - 1.5, z - 0.6, x + 1.5, z + 0.6); }
        const fx = m.x + ux * 3 + nx * s * (hw - 1), fz = m.z + uz * 3 + nz * s * (hw - 1);
        if (this.clear(fx - 0.4, fz - 0.4, fx + 0.4, fz + 0.4)) { this.props.push({ kind: 'flood', x: fx, z: fz, rot: Math.atan2(uz, ux) - Math.PI / 2 }); this.all.lights.push({ x: fx + ux * 1.5, y: 5, z: fz + uz * 1.5 }); this.mark(fx - 0.4, fz - 0.4, fx + 0.4, fz + 0.4, 2); }
        const bx = m.x + ux * 14 + nx * s * 4, bz = m.z + uz * 14 + nz * s * 4; this.fireBarrel(bx, bz);
      }
      const tx = m.x + ux * 4 + nx * (hw + 7), tz = m.z + uz * 4 + nz * (hw + 7);
      if (this.clear(tx - 3, tz - 3, tx + 3, tz + 3)) { const rot = Math.atan2(uz, ux) + 0.3, tank = r() < 0.4; this.props.push({ kind: 'car', x: tx, z: tz, rot, col: [70, 78, 54], kind2: tank ? 'tank' : 'army', dead: true }); this.carTiles(tx, tz, rot, tank ? 4.6 : 3.8); }
      // the evacuation jam: two lanes of dead cars rolling out toward the fence, the walks left open
      if (rd && !chosen) for (let t = 16; t < 70; t += 5.4) for (const o of [-rd.w / 4, rd.w / 4]) { if (r() < 0.25) continue; const x = m.x + ux * t + nx * o, z = m.z + uz * t + nz * o; if (this.zoneAt(x, z) !== ZROAD || !this.clear(x - 1.2, z - 1.2, x + 1.2, z + 1.2)) continue; const rot = Math.atan2(-uz, -ux) + (r() - 0.5) * 0.3; this.props.push({ kind: 'car', x, z, rot, col: K.PAL.car[(r() * 9) | 0], burnt: r() < 0.2, door: r() < 0.35, dead: true }); this.carTiles(x, z, rot); }
      if (rd && chosen) for (let t = 24; t < 64; t += 5.4) { const o = (r() < 0.5 ? -1 : 1) * rd.w / 4, x = m.x + ux * t + nx * o, z = m.z + uz * t + nz * o; if (r() < 0.4 || this.zoneAt(x, z) !== ZROAD || !this.clear(x - 1.2, z - 1.2, x + 1.2, z + 1.2)) continue; const rot = Math.atan2(-uz, -ux); this.props.push({ kind: 'car', x, z, rot, col: K.PAL.car[(r() * 9) | 0], burnt: r() < 0.25, dead: true }); this.carTiles(x, z, rot); }
      m.fortX = lx; m.fortZ = lz;
    }
  }
  camps() {
    const r = this.rr('camps');
    for (const m of (this.map.markers || []).filter((q) => q.type === 'safe')) {
      // a ring of sandbags and jersey walls with two openings, tents and fire barrels inside: somewhere to breathe
      const R = Math.min(m.r || 12, 13) * 0.75; let n = 0;
      for (let k = 0; k < 14; k++) {
        const a = k / 14 * 6.2832; if (k % 7 === 2 || k % 7 === 3) continue;
        const x = m.x + Math.cos(a) * R, z = m.z + Math.sin(a) * R;
        if (!this.clear(x - 0.8, z - 0.8, x + 0.8, z + 0.8) || this.zoneAt(x, z) === ZROAD && this.ridx[(z | 0) * W + (x | 0)] >= 0 && r() < 0.5) continue;
        const ux = -Math.sin(a), uz = Math.cos(a);
        if (k % 2) { this.props.push({ kind: 'sandbags', x, z, ux, uz, len: 2.6 }); } else { this.props.push({ kind: 'jersey', x, z, ux, uz }); }
        this.solidProp(x - 0.9, z - 0.9, x + 0.9, z + 0.9); n++;
      }
      for (let k = 0; k < 4; k++) { const a = r() * 6.28, d = R * (0.3 + r() * 0.35), x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d; if (this.clear(x - 1.3, z - 1.3, x + 1.3, z + 1.3)) { this.props.push({ kind: 'tent', x, z, rot: r() * 6.28, col: [[70, 90, 60, 255], [120, 90, 50, 255], [60, 70, 100, 255], [140, 50, 40, 255]][(r() * 4) | 0] }); this.solidProp(x - 1.1, z - 1.1, x + 1.1, z + 1.1); } }
      this.fireBarrel(m.x, m.z); for (let k = 0; k < 2; k++) { const a = r() * 6.28; this.fireBarrel(m.x + Math.cos(a) * R * 0.6, m.z + Math.sin(a) * R * 0.6); }
      for (let k = 0; k < 3; k++) { const a = r() * 6.28, d = R * 0.5; const x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d; if (this.clear(x - 0.7, z - 0.7, x + 0.7, z + 0.7)) this.props.push({ kind: k ? 'mattress' : 'cart', x, z, rot: r() * 3 }); }
      void n;
    }
  }

  // ---------------------------------------------------------------- 7. fire: burning buildings, windows, rooftops
  setFires() {
    const r = this.rr('fire'), roof = [];
    for (const b of this.buildings) {
      if (b === this.meridianB || b.style === 'annex') continue;
      const d = this.districts[b.dist] || { fire: 0.25 }, k = { towers: 0.8, rowshops: 1, houses: 0.7, industrial: 1.2, strip: 0.9, mansions: 0.8, projects: 0.9, kudzu: 0.4, deck: 0.5, mill: 1, mall: 1 }[b.style] ?? 0.8;
      if (!b.burn && r() > (d.fire || 0.25) * k) continue;
      b.burn = true; b.wfires = [];
      const n = Math.min(4, 1 + ((r() * Math.min(4, b.floors)) | 0));
      for (let i = 0; i < n; i++) {
        const side = r() < 0.6 ? b.front ?? 0 : (r() * 4) | 0, fl = 1 + ((r() * Math.max(1, b.floors - 1)) | 0), y = Math.min(b.kit ? Math.min(b.h * 0.42, 16) : b.h - 1.5, fl * 3.4 + 1.6);
        if (y < 2) continue;
        const u = 0.15 + r() * 0.7, x = side === 1 ? b.x1 + 0.55 : side === 3 ? b.x0 - 0.55 : b.x0 + (b.x1 - b.x0) * u, z = side === 0 ? b.z1 + 0.55 : side === 2 ? b.z0 - 0.55 : b.z0 + (b.z1 - b.z0) * u;
        b.wfires.push({ side, x, z, y }); this.all.fires.push({ x, y, z, win: true });
      }
      roof.push(b);
    }
    // the rooftop plumes: the tallest burners (main.js smoke particles cost the most, so they are budgeted)
    for (let i = roof.length - 1; i >= 0; i--) if (roof[i].kit && roof[i].h > 30) roof.splice(i, 1);
    roof.sort((a, b) => b.h - a.h);
    for (const b of roof.slice(0, 44)) this.all.smokers.push({ x: b.x0 + (b.x1 - b.x0) * (0.3 + r() * 0.4), y: b.h + 0.5, z: b.z0 + (b.z1 - b.z0) * (0.3 + r() * 0.4) });
    // fire barrels at every few crossings in the rough districts
    for (const q of this.inters) { const d = this.districtOf(q.x, q.z); if (r() > 0.18 * (d.danger || 1)) continue; const a = ((r() * 4) | 0) * Math.PI / 2 + Math.PI / 4, x = q.x + Math.cos(a) * (q.rad + 0.8), z = q.z + Math.sin(a) * (q.rad + 0.8); if (this.zoneAt(x, z) === ZWALK || this.zoneAt(x, z) === ZYARD) this.fireBarrel(x, z); }
    // under the freeway, the people who were living there kept the barrels lit
    for (const st of this.structs) if (st.kind === 'freeway') for (const p of st.piers) { if (r() > 0.35) continue; const x = p.x + p.uz * (r() - 0.5) * 8, z = p.z - p.ux * (r() - 0.5) * 8; if (this.zoneAt(x, z) === ZFWY) this.fireBarrel(x + 2, z); }
  }
  scatter() {
    const r = this.rr('scatter');
    // explosive barrels: dense in the danger zones, a few everywhere
    const dz = (this.map.markers || []).filter((m) => m.type === 'danger');
    for (let k = 0; k < 70; k++) {
      let x, z; if (dz.length && r() < 0.5) { const m = dz[(r() * dz.length) | 0], a = r() * 6.28, d = r() * m.r; x = m.x + Math.cos(a) * d; z = m.z + Math.sin(a) * d; } else { x = 6 + r() * (W - 12); z = 6 + r() * (W - 12); }
      const zz = this.zoneAt(x, z); if (zz === ZFLOOR || zz === ZEDGE) continue;
      if (!this.clear(x - 0.7, z - 0.7, x + 0.7, z + 0.7)) continue;
      this.barrels.push({ x, z, hp: 30, alive: true }); this.fill(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 2); this.mark(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 2);
    }
    // rubble at the feet of the ruined and the burnt
    for (const b of this.buildings) {
      if (!(b.ruin || b.burn) || b === this.meridianB) continue; const n = b.ruin ? 3 : 1;
      for (let i = 0; i < n; i++) { const side = (r() * 4) | 0, x = side < 2 ? b.x0 + r() * (b.x1 - b.x0) : (side === 2 ? b.x1 + 0.8 : b.x0 - 0.8), z = side >= 2 ? b.z0 + r() * (b.z1 - b.z0) : (side === 0 ? b.z1 + 0.8 : b.z0 - 0.8); if (this.clear(x - 0.6, z - 0.6, x + 0.6, z + 0.6)) { this.rubble.push({ x, z, s: 0.5 + r() * 0.8 }); this.mark(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 2); } }
    }
    for (let k = 0; k < 140; k++) { const x = 4 + r() * (W - 8), z = 4 + r() * (W - 8); const zz = this.zoneAt(x, z); if ((zz === ZROAD || zz === ZWALK || zz === ZYARD) && this.clear(x - 0.3, z - 0.3, x + 0.3, z + 0.3)) this.rubble.push({ x, z, s: 0.25 + r() * 0.45, flat: true }); }
  }

  // ---------------------------------------------------------------- 8. reachability: no sealed pockets for the dead to spawn in
  connect() {
    const T = this.tiles, reach = this.reach = new Uint8Array(N2), q = new Int32Array(N2);
    let sx = this.start[0] | 0, sz = this.start[1] | 0;
    if (T[sz * W + sx]) { outer: for (let rad = 1; rad < 12; rad++) for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) { const x = sx + dx, z = sz + dz; if (x > 2 && z > 2 && x < W - 2 && z < W - 2 && !T[z * W + x]) { sx = x; sz = z; break outer; } } this.start = [sx + 0.5, sz + 0.5]; }
    let h = 0, t = 0; q[t++] = sz * W + sx; reach[sz * W + sx] = 1;
    while (h < t) { const i = q[h++], x = i % W; for (const j of [i - 1, i + 1, i - W, i + W]) { if (j < 0 || j >= N2 || reach[j] || T[j]) continue; if ((j === i - 1 && x === 0) || (j === i + 1 && x === W - 1)) continue; reach[j] = 1; q[t++] = j; } }
    let sealed = 0; for (let i = 0; i < N2; i++) if (!T[i] && !reach[i]) { T[i] = 2; sealed++; }
    this.sealed = sealed;
  }
  reachable(x, z) { const i = (z | 0) * W + (x | 0); return i >= 0 && i < N2 && this.reach[i] === 1; }

  // ---------------------------------------------------------------- 9. the run: gears, perk machines, Lost & Found, relays, survivors
  placeThings() {
    const r = this.rr('things'), marks = this.map.markers || [], st = this.start, el = this.elevator;
    const near = (m, rad, need) => {   // a reachable open spot near a marker
      for (let t = 0; t < 80; t++) { const a = r() * 6.28, d = t === 0 ? 0 : r() * (m.r || 8), x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d; if (this.clear(x - rad, z - rad, x + rad, z + rad) && this.reachable(x, z) && (!need || need(x, z))) return [x, z]; }
      return null;
    };
    // ---- gears: six spots whose order by distance from the start reads loose, loose, carrier, safe, hot zone, warden
    const cands = [];
    for (const m of marks.filter((q) => q.type === 'gear')) {
      if (m.annex) { const lm = this.landmarks.find((l) => l.id === m.annex), b = lm && lm.building; if (b && b.safe && this.reachable(b.safe.x, b.safe.z)) cands.push({ x: b.safe.x, z: b.safe.z, tags: m.tags || ['drill'], annex: lm }); continue; }
      const p = near(m, 1.2); if (p) cands.push({ x: p[0], z: p[1], tags: m.tags || ['open'] });
    }
    for (const c of cands) { c.d = Math.hypot(c.x - st[0], c.z - st[1]); c.dist = this.districtOf(c.x, c.z).id; }
    const has = (c, t) => c.tags.includes(t), ROLE = ['near', 'near', 'open', 'drill', 'hot', 'arena'];
    let best = null, bs = -1e9;
    for (let it = 0; it < 900; it++) {
      const pick = []; const pool = (tag) => cands.filter((c) => has(c, tag) && !pick.includes(c));
      for (const role of ROLE) { let p = pool(role); if (role === 'near') p = p.sort((a, b) => a.d - b.d).slice(0, 6); if (!p.length) p = cands.filter((c) => !pick.includes(c)); if (!p.length) break; pick.push(p[(r() * p.length) | 0]); }
      if (pick.length < 6) continue;
      const sorted = pick.slice().sort((a, b) => a.d - b.d); let s = 0;
      sorted.forEach((c, i) => { s += has(c, ROLE[i]) ? 6 : (ROLE[i] === 'open' && !has(c, 'drill') && !has(c, 'hot')) ? 2 : -4; });
      if (!has(sorted[3], 'drill')) s -= 20;
      for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { const dd = Math.hypot(sorted[i].x - sorted[j].x, sorted[i].z - sorted[j].z); if (dd < 45) s -= (45 - dd) * 0.8; }
      for (const c of sorted) { if (c.d < 40) s -= 10; if (Math.hypot(c.x - el.x, c.z - el.z) < 28) s -= 12; }
      s += new Set(sorted.map((c) => c.dist)).size * 1.5 + Math.min(sorted[5].d, 260) * 0.02;
      if (s > bs) { bs = s; best = sorted; }
    }
    this.gearPlan = (best || []).map((c, i) => ({ ...c, role: ROLE[i] }));
    for (const c of this.gearPlan) { this.gearSpots.push({ x: c.x, z: c.z, taken: false, revealed: false, role: c.role, district: c.dist }); if (c.annex) c.annex.used = true; }
    // ---- perk machines: one per machine type, spread out, against a wall facing the street
    const mids = MACHINES.map((m) => m.id), used = [st.slice()];
    const far = (x, z, dd) => used.every((u) => Math.hypot(u[0] - x, u[1] - z) > dd);
    const mm = shuffle(marks.filter((q) => q.type === 'machine').slice(), r);
    for (const id of mids) {
      let s = null;
      for (const m of mm) { if (m.used || !far(m.x, m.z, 42)) continue; s = this.wallSpotNear(m.x, m.z, m.r || 12, r); if (s) { m.used = true; break; } }
      if (!s) for (let t = 0; t < 40 && !s; t++) { const q = this.wallSpotNear(20 + r() * (W - 40), 20 + r() * (W - 40), 30, r); if (q && far(q.x, q.z, 40)) s = q; }
      if (s) { this.machines.push({ id, ...s }); used.push([s.x, s.z]); this.solidProp(s.x - 0.6, s.z - 0.6, s.x + 0.6, s.z + 0.6); }
    }
    const pickSome = (type, n, sep, fn) => { const ms = shuffle(marks.filter((q) => q.type === type).slice(), r), out = []; for (const m of ms) { if (out.length >= n) break; if (!far(m.x, m.z, sep)) continue; const s = fn(m); if (s) { out.push(s); used.push([s.x, s.z]); } } return out; };
    this.boxes.push(...pickSome('box', 2, 60, (m) => { const s = this.wallSpotNear(m.x, m.z, m.r || 8, r) || (() => { const p = near(m, 1); return p && { x: p[0], z: p[1], rot: 0 }; })(); if (s) this.solidProp(s.x - 0.8, s.z - 0.8, s.x + 0.8, s.z + 0.8); return s; }));
    this.relays.push(...pickSome('relay', 3, 60, (m) => { const p = near(m, 1.2); if (!p) return null; this.solidProp(p[0] - 0.6, p[1] - 0.6, p[0] + 0.6, p[1] + 0.6); return { x: p[0], z: p[1], cd: 0 }; }));
    this.survivorSpots = pickSome('survivor', 6, 50, (m) => this.wallSpotNear(m.x, m.z, m.r || 10, r) || (() => { const p = near(m, 0.8); return p && { x: p[0], z: p[1], rot: r() * 6.28 }; })());
    // the map has only a few survivor markers: fill out to six rescues on open wall spots, spread across the city
    for (let t = 0; t < 120 && this.survivorSpots.length < 6; t++) { const q = this.wallSpotNear(20 + r() * (W - 40), 20 + r() * (W - 40), 24, r); if (q && far(q.x, q.z, 45)) { this.survivorSpots.push(q); used.push([q.x, q.z]); } }
    for (const s of this.survivorSpots) this.mark(s.x - 0.6, s.z - 0.6, s.x + 0.6, s.z + 0.6, 2);
  }
  // a spot right against a wall, facing open ground the player can reach
  wallSpotNear(x, z, rad, r) {
    const cand = [];
    for (const b of this.buildings) {
      if (b === this.meridianB || b.x1 < x - rad - 4 || b.x0 > x + rad + 4 || b.z1 < z - rad - 4 || b.z0 > z + rad + 4) continue;
      for (let side = 0; side < 4; side++) for (let k = 0; k < 4; k++) {
        const u = 0.2 + r() * 0.6; let px, pz, rot;
        if (side === 0) { px = b.x0 + (b.x1 - b.x0) * u; pz = b.z1 + 0.8; rot = Math.PI / 2; } else if (side === 2) { px = b.x0 + (b.x1 - b.x0) * u; pz = b.z0 - 0.8; rot = -Math.PI / 2; }
        else if (side === 1) { px = b.x1 + 0.8; pz = b.z0 + (b.z1 - b.z0) * u; rot = 0; } else { px = b.x0 - 0.8; pz = b.z0 + (b.z1 - b.z0) * u; rot = Math.PI; }
        if (Math.hypot(px - x, pz - z) > rad) continue;
        const ax = px + Math.cos(rot) * 1.5, az = pz + Math.sin(rot) * 1.5;
        if (!this.clear(px - 0.7, pz - 0.7, px + 0.7, pz + 0.7) || !this.reachable(ax, az) || !this.reachable(px, pz)) continue;
        const zz = this.zoneAt(px, pz); cand.push({ x: px, z: pz, rot, s: (zz === ZWALK ? 2 : 0) - Math.hypot(px - x, pz - z) * 0.05 });
      }
    }
    if (!cand.length) return null; cand.sort((a, b) => b.s - a.s); const c = cand[0]; return { x: c.x, z: c.z, rot: c.rot };
  }

  // ---------------------------------------------------------------- 10. ground materials + coarse grids
  finishGround() {
    const Z = this.zone, G = this.gmat;
    for (let i = 0; i < N2; i++) {
      if (G[i]) continue; const z = Z[i];
      G[i] = z === ZROAD ? M.ASPH : z === ZWALK ? M.WALK : z === ZRAIL ? M.GRAVEL : z === ZFWY ? M.UNDER : z === ZEDGE ? M.EDGE : z === ZAREA ? M.PAVER : z === ZLAND ? M.PAD : z === ZYARD ? M.GRAVEL : M.GRIME;
    }
    for (const b of this.buildings) if (b.enter) {
      const m = { shop: M.LINO, diner: M.CHECK, bar: M.WOOD, barber: M.CHECK, laundromat: M.TILE, house: M.WOOD, church: M.WOOD, warehouse: M.PAD, lobby: M.TILE, theatre: M.CARPET, annex: M.CARPET, ruin: M.GRIME }[b.itype] ?? M.LINO;
      for (let z = b.z0 + 1; z < b.z1 - 1; z++) for (let x = b.x0 + 1; x < b.x1 - 1; x++) G[z * W + x] = m;
    }
  }
  dangerGrid() {
    const C = 4, n = W / C; this.dgrid = new Float32Array(n * n); this.dIdx = new Int8Array(n * n);
    const zones = (this.map.markers || []).filter((m) => m.type === 'safe' || m.type === 'danger');
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * C + 2, z = j * C + 2, d = this.districtOf(x, z); let v = d.danger || 1;
      for (const m of zones) { const dd = Math.hypot(m.x - x, m.z - z); if (dd > m.r) continue; const k = 1 - dd / m.r; if (m.type === 'safe') v = Math.min(v, 0.55 + (1 - k) * 0.4); else v = Math.max(v, 1 + ((m.v || 1.5) - 1) * Math.min(1, k * 1.6)); }
      this.dgrid[j * n + i] = v; this.dIdx[j * n + i] = d.i ?? -1;
    }
  }
  // ---------------------------------------------------------------- queries for game.js / ui.js / main.js
  districtAt(x, z) { const d = this.districtOf(x, z); return { id: d.id, name: d.name }; }
  dangerAt(x, z) { const C = 4, n = W / C, i = clampi((x / C) | 0, 0, n - 1), j = clampi((z / C) | 0, 0, n - 1); return this.dgrid ? this.dgrid[j * n + i] : 1; }
  buildingAt(x, z) { if (x < 0 || z < 0 || x >= W || z >= W) return null; const i = this.bidx[(z | 0) * W + (x | 0)]; return i >= 0 ? this.buildings[i] : null; }
  // The renderer slices away what hides the player: the building they're inside (at its ceiling), else whatever stands
  // between the camera and the player (a building down to its first floor, the freeway or viaduct deck locally).
  cutawaysFor(px, pz, ex, ez, ey) {
    const out = [], b = this.buildingAt(px, pz), zi = this.zoneAt(px, pz);
    if (b && b.enter && zi === ZFLOOR) out.push({ x0: b.x0 - 0.05, z0: b.z0 - 0.05, x1: b.x1 + 0.05, z1: b.z1 + 0.05, y: CEIL - 0.1, b: b.i, inside: true });
    ex = ex ?? px; ez = ez ?? pz + 16; ey = ey ?? 19;
    const L = Math.hypot(ex - px, ez - pz) || 1;
    for (let t = 0.6; t < L; t += 0.6) {
      const x = px + (ex - px) * t / L, z = pz + (ez - pz) * t / L, y = 1.7 + (ey - 1.7) * t / L;
      const q = this.buildingAt(x, z);
      if (q && q !== b && q !== this.meridianB && (q.h + (q.style === 'houses' ? 2.5 : 0.6)) > y && !out.some((o) => o.b === q.i)) { out.push({ x0: q.x0 - 0.05, z0: q.z0 - 0.05, x1: q.x1 + 0.05, z1: q.z1 + 0.05, y: CEIL - 0.2, b: q.i }); break; }
      if (y < 10.5 && this.elev[(z | 0) * W + (x | 0)]) { out.push({ x0: px - 8, z0: pz - 11, x1: px + 8, z1: pz + 7, y: 5.2, deck: true }); break; }
      if (out.length >= 2) break;
    }
    if (this.meridianB && b === this.meridianB) out.length = 0;
    return out.slice(0, 2);
  }
  cutawayFor(px, pz, ex, ez, ey) { return this.cutawaysFor(px, pz, ex, ez, ey)[0] || null; }
  // where the run goes, for the concept map and the builder
  routeInfo() { return { start: this.start, startName: this.startMarker?.name || '', gears: this.gearPlan || [], elevator: this.elevator, machines: this.machines, boxes: this.boxes, relays: this.relays, survivors: this.survivorSpots }; }
  stats() { return { buildings: this.buildings.length, enterable: this.buildings.filter((b) => b.enter).length, burning: this.buildings.filter((b) => b.burn).length, props: this.props.length, fireBarrels: this.all.fireBarrels.length, fires: this.all.fires.length, smokers: this.all.smokers.length, lights: this.all.lights.length, sealed: this.sealed, kit: KIT.count }; }

  // ---------------------------------------------------------------- horde flow field (BFS from the target)
  buildFlow(tx, tz) {
    this.focus(tx, tz);
    const f = this.flow, q = this.flowQ; f.fill(65535);
    const cx = Math.max(0, Math.min(FN - 1, Math.floor(tx / FF))), cz = Math.max(0, Math.min(FN - 1, Math.floor(tz / FF)));
    let h = 0, t = 0; f[cz * FN + cx] = 0; q[t++] = cz * FN + cx;
    if (!this.passCache) {
      this.passCache = new Uint8Array(FN * FN);
      for (let z = 0; z < FN; z++) for (let x = 0; x < FN; x++) {
        let ok = 1; for (let dz = 0; dz < FF; dz++) for (let dx = 0; dx < FF; dx++) if (this.t(x * FF + dx, z * FF + dz)) ok = 0;
        this.passCache[z * FN + x] = ok;
      }
    }
    const P = this.passCache;
    while (h < t) {
      const i = q[h++], x = i % FN, d = f[i] + 1;
      if (x > 0 && P[i - 1] && f[i - 1] > d) { f[i - 1] = d; q[t++] = i - 1; }
      if (x < FN - 1 && P[i + 1] && f[i + 1] > d) { f[i + 1] = d; q[t++] = i + 1; }
      if (i >= FN && P[i - FN] && f[i - FN] > d) { f[i - FN] = d; q[t++] = i - FN; }
      if (i < FN * (FN - 1) && P[i + FN] && f[i + FN] > d) { f[i + FN] = d; q[t++] = i + FN; }
    }
  }
  flowDir(x, z) {
    const cx = Math.floor(x / FF), cz = Math.floor(z / FF), f = this.flow;
    if (cx < 1 || cz < 1 || cx >= FN - 1 || cz >= FN - 1) return null;
    let best = f[cz * FN + cx], bx = 0, bz = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const v = f[(cz + dz) * FN + cx + dx];
      if (v < best && (dx === 0 || dz === 0 || (f[cz * FN + cx + dx] < 65535 && f[(cz + dz) * FN + cx] < 65535))) { best = v; bx = dx; bz = dz; }
    }
    if (!bx && !bz) return null;
    const tx = (cx + bx + 0.5) * FF - x, tz = (cz + bz + 0.5) * FF - z, l = Math.hypot(tx, tz) || 1;
    return [tx / l, tz / l];
  }
  los(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.7);
    for (let i = 1; i < n; i++) { const t = i / n; if (this.wall(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false; }
    return true;
  }

  // ================================================================ the painted ground
  paintGround(doc = typeof document !== 'undefined' ? document : null) {
    const S = GPX, N = W * S, cv = doc.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d', { willReadFrequently: true }); this.gctx = g; this.gcanvas = cv;
    const r = RNG(this.seed ^ 0x5151), G = this.gmat, Z = this.zone;
    // base materials, per pixel, with grain and joints
    const img = g.createImageData(N, N), D = img.data;
    for (let pz = 0; pz < N; pz++) {
      const cz = pz >> 2;
      for (let px = 0; px < N; px++) {
        const cx = px >> 2, ci = cz * W + cx, m = G[ci], c = GCOL[m] || GCOL[0];
        let h = (px * 374761393 + pz * 668265263) >>> 0; h = (h ^ (h >>> 13)) * 1274126177 >>> 0; const n = ((h & 255) / 255 - 0.5) * c[3];
        let k = 0;
        switch (m) {
          case M.WALK: if ((px & 7) === 0 || (pz & 7) === 0) k = -14; { const zr = (cz > 0 && Z[ci - W] === ZROAD) || (cz < W - 1 && Z[ci + W] === ZROAD) || (cx > 0 && Z[ci - 1] === ZROAD) || (cx < W - 1 && Z[ci + 1] === ZROAD); if (zr) k = 18; } break;
          case M.PAVER: if (((px >> 1) + ((pz >> 2) & 1)) % 3 === 0 || (pz & 3) === 0) k = -9; break;
          case M.WOOD: if (pz % 3 === 0 || ((px + (((pz / 3) | 0) * 7)) % 11) === 0) k = -16; break;
          case M.TILE: case M.LINO: if ((px & 3) === 0 || (pz & 3) === 0) k = -10; break;
          case M.CHECK: k = (((px >> 1) + (pz >> 1)) & 1) ? 34 : -50; break;
          case M.CARPET: if ((px + pz) % 5 === 0) k = -10; break;
          case M.GRASS: case M.KUDZU: k = ((h >>> 9) & 7) < 2 ? -16 : ((h >>> 12) & 15) === 0 ? 20 : 0; break;
          case M.BALLAST: case M.GRAVEL: k = ((h >>> 9) & 3) === 0 ? 14 : 0; break;
          case M.PAD: if ((px % 24) === 0 || (pz % 24) === 0) k = -10; break;
          case M.TURF: if (((px / 12) | 0) % 2) k = 8; break;
        }
        const o = (pz * N + px) * 4; D[o] = c[0] + n + k; D[o + 1] = c[1] + n + k; D[o + 2] = c[2] + n + k; D[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    // shadows: the blood moon hangs north-west, so everything throws its shadow south-east
    {
      const sc = doc.createElement('canvas'); sc.width = sc.height = N; const s = sc.getContext('2d'); s.fillStyle = '#000';
      for (const b of this.buildings) { const L = Math.min(14, b.h * 0.42), ox = L * 0.86, oz = L * 0.5, x0 = b.x0 * S, z0 = b.z0 * S, x1 = b.x1 * S, z1 = b.z1 * S;
        s.beginPath(); s.moveTo(x0, z0); s.lineTo(x1, z0); s.lineTo(x1 + ox * S, z0 + oz * S); s.lineTo(x1 + ox * S, z1 + oz * S); s.lineTo(x0 + ox * S, z1 + oz * S); s.lineTo(x0, z1); s.closePath(); s.fill(); }
      for (const st of this.structs) if (st.kind === 'freeway' || st.kind === 'viaduct') { const w = st.kind === 'freeway' ? st.f.w : 6, pts = st.kind === 'freeway' ? st.f.pts : st.rl.pts; s.lineWidth = w * S; s.lineCap = 'butt'; s.beginPath(); pts.forEach(([x, z], i) => (i ? s.lineTo : s.moveTo).call(s, (x + 4) * S, (z + 2.5) * S)); s.stroke(); }
      for (const p of this.props) if (p.kind === 'tree') { s.beginPath(); s.ellipse((p.x + 1.6) * S, (p.z + 1) * S, 7, 5, 0, 0, 7); s.fill(); }
      g.globalAlpha = 0.32; g.drawImage(sc, 0, 0); g.globalAlpha = 1;
    }
    // road markings, kept out of the crossings
    for (const rd of this.roads) {
      for (let si = 0; si < rd.pts.length - 1; si++) {
        const { ax, az, ux, uz, nx, nz, L, spans } = this.roadSpans(rd, si, 3.4); if (L < 0.2) continue;
        const line = (off, dash, gap, col, wpx) => { g.fillStyle = col; for (const [s0, s1] of spans) for (let t = s0; t < s1; t += dash + gap) { const t1 = Math.min(s1, t + dash); const x0 = ax + ux * t + nx * off, z0 = az + uz * t + nz * off, x1 = ax + ux * t1 + nx * off, z1 = az + uz * t1 + nz * off; g.save(); g.translate(x0 * S, z0 * S); g.rotate(Math.atan2(uz, ux)); g.fillRect(0, -wpx / 2, (t1 - t) * S, wpx); g.restore(); } };
        if (rd.kind === 'avenue' || rd.kind === 'highway') { line(-0.25, 1e9, 0, 'rgba(196,150,40,0.85)', 1.6); line(0.25, 1e9, 0, 'rgba(196,150,40,0.85)', 1.6); line(-rd.w / 4, 3, 4, 'rgba(200,200,196,0.55)', 1.4); line(rd.w / 4, 3, 4, 'rgba(200,200,196,0.55)', 1.4); }
        else if (rd.kind === 'street') line(0, 3, 3, 'rgba(206,204,196,0.6)', 1.6);
        else if (rd.kind === 'lane') line(0, 2, 4, 'rgba(190,150,50,0.4)', 1.2);
        if (rd.kind !== 'alley') { line(-rd.w / 2 + 0.4, 1e9, 0, 'rgba(180,176,166,0.35)', 1); line(rd.w / 2 - 0.4, 1e9, 0, 'rgba(180,176,166,0.35)', 1); }
        // the street's name painted on the asphalt, once per stretch
        if (rd.name) for (const [s0, s1] of spans) {
          if (s1 - s0 < 30) continue; const tm = (s0 + s1) / 2, x = ax + ux * tm + nx * (rd.w / 4), z = az + uz * tm + nz * (rd.w / 4);
          let a = Math.atan2(uz, ux); if (a > Math.PI / 2 + 0.01) a -= Math.PI; if (a < -Math.PI / 2 - 0.01) a += Math.PI;
          g.save(); g.translate(x * S, z * S); g.rotate(a); g.font = 'bold 9px Impact, "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(214,212,204,0.42)'; g.fillText(rd.name, 0, 0); g.restore();
        }
      }
    }
    // zebra crossings on every road mouth
    g.fillStyle = 'rgba(205,203,196,0.62)';
    for (const q of this.inters) for (const ri of q.roads) {
      const rd = this.roads[ri];
      for (let si = 0; si < rd.pts.length - 1; si++) {
        const [ax, az] = rd.pts[si], [bx, bz] = rd.pts[si + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
        const tq = (q.x - ax) * ux + (q.z - az) * uz; if (tq < -2 || tq > L + 2 || Math.abs((q.x - ax) * -uz + (q.z - az) * ux) > 2) continue;
        const other = Math.max(...q.roads.filter((k) => k !== ri).map((k) => this.roads[k].w / 2 + this.roads[k].walk), 6);
        for (const dir of [-1, 1]) {
          const tc = tq + dir * (other + 1.6); if (tc < 0 || tc > L) continue; const cx = ax + ux * tc, cz = az + uz * tc;
          if (this.zoneAt(cx, cz) !== ZROAD) continue;
          g.save(); g.translate(cx * S, cz * S); g.rotate(Math.atan2(uz, ux)); for (let o = -rd.w / 2 + 0.6; o < rd.w / 2 - 0.4; o += 1.1) g.fillRect(-1.3 * S, o * S, 2.6 * S, 0.55 * S); g.fillRect(-dir * 1.9 * S - 1, -rd.w / 2 * S, 2, rd.w * S); g.restore();
        }
      }
    }
    // MARTA corridor tracks show between the pillars only where it runs at grade
    for (const it of this.paint) this.paintItem(g, it, r, S);
    // interiors: rugs, aisles, the label's red carpet
    for (const b of this.buildings) if (b.enter) {
      const x0 = (b.x0 + 1) * S, z0 = (b.z0 + 1) * S, w = (b.x1 - b.x0 - 2) * S, h = (b.z1 - b.z0 - 2) * S;
      if (b.itype === 'house' || b.itype === 'bar') { g.fillStyle = r() < 0.5 ? 'rgba(120,40,40,0.55)' : 'rgba(50,60,100,0.5)'; g.fillRect(x0 + w * 0.2, z0 + h * 0.25, w * 0.5, h * 0.3); }
      else if (b.itype === 'church' || b.itype === 'theatre' || b.itype === 'annex' || b.itype === 'club') { g.fillStyle = b.itype === 'club' ? 'rgba(255,60,200,0.9)' : b.itype === 'annex' ? 'rgba(170,20,30,0.85)' : 'rgba(130,20,26,0.7)'; if (b.front % 2 === 0) g.fillRect(x0 + w / 2 - 4, z0, 8, h); else g.fillRect(x0, z0 + h / 2 - 4, w, 8); }
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x0, z0, w, 2); g.fillRect(x0, z0, 2, h);
    }
    // the plaza's name in gold under the Spire, and the elevator box
    if (this.plaza) { const p = this.plaza; g.save(); g.font = 'bold 30px Impact, Arial Black, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(230,196,110,0.55)'; g.fillText('OUTERSCOPE', (p.x0 + p.x1) / 2 * S, (p.z1 - 2.6) * S); g.font = 'bold 11px Impact, sans-serif'; g.fillText('R E C O R D S   ·   A T L A N T A', (p.x0 + p.x1) / 2 * S, (p.z1 - 0.8) * S); g.restore();
      g.strokeStyle = '#ffcc33'; g.lineWidth = 3; g.setLineDash([8, 6]); g.strokeRect((this.elevator.x - 4) * S, (this.elevator.z - 1) * S, 8 * S, 6 * S); g.setLineDash([]); }
    // district stencils, scorch, old blood, cracks, manholes
    g.textAlign = 'center';
    for (const d of this.districts) {
      const tags = d.tags || []; if (!tags.length) continue; const n = Math.max(3, Math.round((d.x1 - d.x0) * (d.z1 - d.z0) / 2600));
      for (let k = 0; k < n; k++) { const x = d.x0 + r() * (d.x1 - d.x0), z = d.z0 + r() * (d.z1 - d.z0), zz = this.zoneAt(x, z); if (zz !== ZWALK && zz !== ZYARD && zz !== ZROAD) continue; g.save(); g.translate(x * S, z * S); g.rotate((r() - 0.5) * 0.6); g.font = `bold ${14 + (r() * 8 | 0)}px Impact, Arial Black, sans-serif`; g.fillStyle = r() < 0.5 ? 'rgba(200,30,24,0.5)' : r() < 0.5 ? 'rgba(230,220,200,0.32)' : 'rgba(60,170,220,0.35)'; g.fillText(tags[(r() * tags.length) | 0], 0, 0); g.restore(); }
    }
    for (const f of this.all.fires) if (!f.win) this.scorch(g, f.x, f.z, 2.5 + r() * 2, 0.55);
    for (const b of this.all.fireBarrels) this.scorch(g, b.x, b.z, 1.6, 0.5);
    for (let i = 0; i < 70; i++) { const x = r() * N, z = r() * N; g.fillStyle = 'rgba(72,6,8,0.5)'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + (r() - 0.5) * 18, z + (r() - 0.5) * 18, 1.5 + r() * 6, 0, 7); g.fill(); } }
    for (let i = 0; i < 420; i++) {
      const x = r() * N, z = r() * N, zz = Z[((z / S) | 0) * W + ((x / S) | 0)];
      if (zz === ZROAD && r() < 0.25) { g.fillStyle = '#1c1c1e'; g.beginPath(); g.arc(x, z, 3.5, 0, 7); g.fill(); g.strokeStyle = '#2c2c2e'; g.lineWidth = 1; g.stroke(); }
      else if (zz === ZROAD || zz === ZWALK || zz === ZYARD) { g.strokeStyle = 'rgba(14,14,14,0.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, z); for (let k = 0; k < 4; k++) g.lineTo(x + (r() - 0.5) * 26, z + (r() - 0.5) * 26); g.stroke(); }
    }
    for (let i = 0; i < 160; i++) { const x = r() * N, z = r() * N; if (Z[((z / S) | 0) * W + ((x / S) | 0)] !== ZROAD) continue; g.fillStyle = 'rgba(10,10,12,0.28)'; g.beginPath(); g.ellipse(x, z, 3 + r() * 8, 2 + r() * 4, r() * 3, 0, 7); g.fill(); }
    return cv;
  }
  roadSpans(rd, si, pad = 0.5) {
    const [ax, az] = rd.pts[si], [bx, bz] = rd.pts[si + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
    const stops = this.inters.map((q) => ({ t: (q.x - ax) * ux + (q.z - az) * uz, off: Math.abs((q.x - ax) * nx + (q.z - az) * nz), rad: q.rad })).filter((q) => q.off < q.rad && q.t > -q.rad && q.t < L + q.rad).sort((a, b) => a.t - b.t);
    const spans = []; let t0 = 0; for (const q of stops) { if (q.t - q.rad - pad > t0) spans.push([t0, q.t - q.rad - pad]); t0 = Math.max(t0, q.t + q.rad + pad); } if (t0 < L) spans.push([t0, L]);
    return { ax, az, ux, uz, nx, nz, L, spans };
  }
  // kerbs: a raised concrete edge wherever a road meets a sidewalk, broken at every crossing and driveway
  kerbMesh(mb) {
    const top = [150, 146, 138, 255], face = [112, 110, 104, 255];
    for (const rd of this.roads) {
      if (rd.kind === 'alley' || rd.walk < 1) continue;
      for (let si = 0; si < rd.pts.length - 1; si++) {
        const { ax, az, ux, uz, nx, nz, L, spans } = this.roadSpans(rd, si); if (L < 0.2) continue;
        for (const side of [-1, 1]) for (const [s0, s1] of spans) {
          let a = null; const off = rd.w / 2 + 0.14, probe = rd.w / 2 + 0.9;
          const emit = (e) => { if (a != null && e - a > 0.4) { const m = (a + e) / 2; K.obox(mb, ax + ux * m + nx * off * side, az + uz * m + nz * off * side, ux, uz, (e - a) / 2, 0.14, 0, 0.16, face, { top, bottom: false }); } a = null; };
          for (let t = s0; t <= s1 + 0.001; t += 1) {
            const z = this.zoneAt(ax + ux * t + nx * probe * side, az + uz * t + nz * probe * side), ok = z === ZWALK;
            if (ok && a == null) a = t; else if (!ok && a != null) emit(t);
          }
          emit(s1);
        }
      }
    }
  }
  scorch(g, x, z, rad, a) { const S = GPX, gr = g.createRadialGradient(x * S, z * S, 0, x * S, z * S, rad * S); gr.addColorStop(0, `rgba(8,5,4,${a})`); gr.addColorStop(0.6, `rgba(20,10,6,${a * 0.5})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect((x - rad) * S, (z - rad) * S, rad * 2 * S, rad * 2 * S); }
  paintItem(g, it, r, S) {
    switch (it.kind) {
      case 'paths': { const a = it.a, cx = (a.x0 + a.x1) / 2, cz = (a.z0 + a.z1) / 2; g.fillStyle = '#7a6a52'; g.fillRect(cx * S - 6, a.z0 * S, 12, (a.z1 - a.z0) * S); g.fillRect(a.x0 * S, cz * S - 6, (a.x1 - a.x0) * S, 12); g.strokeStyle = '#7a6a52'; g.lineWidth = 10; g.beginPath(); g.arc(cx * S, cz * S, Math.min(a.x1 - a.x0, a.z1 - a.z0) * S * 0.28, 0, 7); g.stroke(); break; }
      case 'plaza': { const a = it.a; g.strokeStyle = 'rgba(150,140,124,0.45)'; g.lineWidth = 2; for (let x = a.x0 + 4; x < a.x1; x += 4) { g.beginPath(); g.moveTo(x * S, a.z0 * S); g.lineTo(x * S, a.z1 * S); g.stroke(); } g.fillStyle = 'rgba(60,80,44,0.7)'; if (a.kind === 'plaza') { g.fillRect((a.x0 + 2) * S, (a.z0 + 14) * S, 10 * S, 12 * S); g.fillRect((a.x1 - 12) * S, (a.z0 + 14) * S, 10 * S, 12 * S); } break; }
      case 'cemetery': { const a = it.a, cx = (a.x0 + a.x1) / 2, cz = (a.z0 + a.z1) / 2; g.fillStyle = '#6c6354'; g.fillRect(cx * S - 6, a.z0 * S, 12, (a.z1 - a.z0) * S); g.fillRect(a.x0 * S, cz * S - 5, (a.x1 - a.x0) * S, 10); break; }
      case 'court': { const a = it.a, x = a.x0 * S + 8, z = a.z0 * S + 8, w = (a.x1 - a.x0) * S - 16, h = (a.z1 - a.z0) * S - 16; g.fillStyle = '#3c5a74'; g.fillRect(x - 6, z - 6, w + 12, h + 12); g.fillStyle = '#9a4c2e'; g.fillRect(x, z, w, h); g.strokeStyle = '#e4e2dc'; g.lineWidth = 2; g.strokeRect(x, z, w, h); if (w >= h) { g.beginPath(); g.moveTo(x + w / 2, z); g.lineTo(x + w / 2, z + h); g.stroke(); g.beginPath(); g.arc(x, z + h / 2, h * 0.45, -1.4, 1.4); g.stroke(); g.beginPath(); g.arc(x + w, z + h / 2, h * 0.45, 1.74, 4.54); g.stroke(); } else { g.beginPath(); g.moveTo(x, z + h / 2); g.lineTo(x + w, z + h / 2); g.stroke(); } g.beginPath(); g.arc(x + w / 2, z + h / 2, 14, 0, 7); g.stroke(); break; }
      case 'stalls': { g.fillStyle = 'rgba(200,200,196,0.5)'; const { x0, z0, x1, z1, alongX } = it; if (alongX) { for (let x = x0 + 0.2; x < x1; x += 2.8) { g.fillRect(x * S, z0 * S, 2, 5.2 * S); g.fillRect(x * S, (z1 - 5.2) * S, 2, 5.2 * S); } } else { for (let z = z0 + 0.2; z < z1; z += 2.8) { g.fillRect(x0 * S, z * S, 5.2 * S, 2); g.fillRect((x1 - 5.2) * S, z * S, 5.2 * S, 2); } } break; }
      case 'tracks': for (const z of it.zs) { g.fillStyle = '#3a2c22'; for (let x = it.x0; x < it.x1; x += 0.7) g.fillRect(x * S, (z - 1.3) * S, 2, 2.6 * S); g.fillStyle = '#7a7a7e'; g.fillRect(it.x0 * S, (z - 0.75) * S, (it.x1 - it.x0) * S, 2); g.fillRect(it.x0 * S, (z + 0.6) * S, (it.x1 - it.x0) * S, 2); } break;
      case 'scorch': this.scorch(g, it.x, it.z, it.r, 0.75); break;
      case 'pool': g.fillStyle = '#c8c4b8'; g.fillRect(it.x0 * S - 2, it.z0 * S - 2, (it.x1 - it.x0) * S + 4, (it.z1 - it.z0) * S + 4); g.fillStyle = '#1c3a30'; g.fillRect(it.x0 * S, it.z0 * S, (it.x1 - it.x0) * S, (it.z1 - it.z0) * S); g.fillStyle = 'rgba(80,120,40,0.5)'; g.fillRect(it.x0 * S + 4, it.z0 * S + 3, 8, 5); break;
    }
  }
  splat(x, z, size, col, r) {
    const g = this.gctx, S = GPX; if (!g) return;
    g.fillStyle = col;
    const n = 3 + (size * 2 | 0);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, d = r() * size * S, s = (0.3 + r() * 0.7) * size * S * 0.6;
      g.beginPath(); g.arc(x * S + Math.cos(a) * d, z * S + Math.sin(a) * d, s, 0, 7); g.fill();
    }
    const px = Math.max(0, Math.floor((x - size * 2) * S)), pz = Math.max(0, Math.floor((z - size * 2) * S)), pw = Math.ceil(size * 4 * S);
    const d = this.decalDirty;
    if (!d) this.decalDirty = [px, pz, px + pw, pz + pw];
    else { d[0] = Math.min(d[0], px); d[1] = Math.min(d[1], pz); d[2] = Math.max(d[2], px + pw); d[3] = Math.max(d[3], pz + pw); }
  }
  // the HUD minimap: a clean flat plan of the city
  paintMinimap(ctx, S) {
    const k = S / W, img = ctx.createImageData(S, S), D = img.data, Z = this.zone, G = this.gmat;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = ((y / k) | 0) * W + ((x / k) | 0), z = Z[i], m = G[i];
      let c = z === ZROAD ? [70, 52, 50] : z === ZWALK ? [58, 44, 42] : z === ZFWY ? [84, 64, 56] : z === ZRAIL ? [52, 40, 46] : z === ZEDGE ? [10, 4, 4] : z === ZFLOOR ? [40, 22, 20] : [24, 14, 13];
      if (m === M.GRASS || m === M.KUDZU || m === M.TURF) c = [28, 46, 24]; else if (m === M.BALLAST) c = [44, 36, 32]; else if (m === M.LOT) c = [36, 30, 30]; else if (m === M.PAVER) c = [50, 42, 38];
      const o = (y * S + x) * 4; D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    for (const b of this.buildings) { ctx.fillStyle = b === this.meridianB ? '#d8a230' : b.style === 'annex' ? '#a01420' : b.burn ? '#6a2e1c' : '#4c3430'; ctx.fillRect(b.x0 * k, b.z0 * k, Math.max(1, (b.x1 - b.x0) * k), Math.max(1, (b.z1 - b.z0) * k)); }
    for (const st of this.structs) if (st.kind === 'freeway' || st.kind === 'viaduct') { ctx.strokeStyle = st.kind === 'freeway' ? 'rgba(150,120,100,0.8)' : 'rgba(110,150,190,0.75)'; ctx.lineWidth = Math.max(1, (st.kind === 'freeway' ? 5 : 2) * k * 2); ctx.beginPath(); (st.kind === 'freeway' ? st.f.pts : st.rl.pts).forEach(([x, z], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, x * k, z * k)); ctx.stroke(); }
  }

  // ================================================================ the static city mesh (one draw)
  buildCityMesh() { return this.cityBuilder().data(); }
  // The same city cut into C x C metre chunks (by triangle centroid), each with its world box, so the renderer can
  // frustum-cull the static city and its shadow pass: ~6-9 of 36 chunks are in view at once.
  buildCityChunks(C = 64) {
    const mb = this.cityBuilder(), n = Math.ceil(W / C), P = mb.p, Cc = mb.c, parts = [];
    for (let t = 0, nt = P.length / 9; t < nt; t++) {
      const o = t * 9, i = clampi(((P[o] + P[o + 3] + P[o + 6]) / 3 / C) | 0, 0, n - 1), j = clampi(((P[o + 2] + P[o + 5] + P[o + 8]) / 3 / C) | 0, 0, n - 1);
      const q = parts[j * n + i] || (parts[j * n + i] = { p: [], c: [], box: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] });
      for (let k = 0; k < 9; k += 3) { const x = P[o + k], y = P[o + k + 1], z = P[o + k + 2]; q.p.push(x, y, z); const B = q.box; if (x < B[0]) B[0] = x; if (y < B[1]) B[1] = y; if (z < B[2]) B[2] = z; if (x > B[3]) B[3] = x; if (y > B[4]) B[4] = y; if (z > B[5]) B[5] = z; }
      for (let k = 0; k < 12; k++) q.c.push(Cc[t * 12 + k]);
    }
    return parts.filter(Boolean).map((q) => { const b = new MeshBuilder(); b.p = q.p; b.c = q.c; return { data: b.data(), box: q.box }; });
  }
  cityBuilder() {
    const mb = new MeshBuilder(), r = RNG(this.seed ^ 0x777);
    this.kitUsed = 0;
    for (const b of this.buildings) this.buildingMesh(mb, b, RNG((this.seed ^ (b.i * 2654435761)) >>> 0));
    for (const st of this.structs) this.structMesh(mb, st, r);
    for (const p of this.props) this.propMesh(mb, p, r);
    const rc = [[74, 68, 62, 255], [98, 56, 42, 255], [58, 54, 52, 255], [112, 104, 92, 255]], gl = [[60, 70, 76, 255], [40, 44, 48, 255], [90, 96, 100, 255]];
    for (const rb of this.rubble) K.rubble(mb, rb.x, rb.z, rb.s, r, rb.flat, rb.glass ? gl : rc);
    this.fenceMesh(mb);
    this.kerbMesh(mb);
    return mb;
  }
  heliMesh(mb, p) { K.heli(mb, p); }
  fenceMesh(mb) {
    // the quarantine: a concrete wall with chain-link and wire on top, red warning panels
    const c = [88, 86, 82, 255];
    for (const [x0, z0, x1, z1] of [[0, 0, W, 1.6], [0, W - 1.6, W, W], [0, 0, 1.6, W], [W - 1.6, 0, W, W]]) mb.box(x0, 0, z0, x1, 2.2, z1, c, { top: [70, 68, 64, 255], bottom: false });
    for (let i = 2; i < W; i += 4) for (const [x, z] of [[i, 1.0], [i, W - 1.0], [1.0, i], [W - 1.0, i]]) mb.box(x - 0.06, 2.2, z - 0.06, x + 0.06, 4.6, z + 0.06, [70, 72, 74, 255], { bottom: false });
    for (const [x0, z0, x1, z1] of [[0, 0.95, W, 1.05], [0, W - 1.05, W, W - 0.95], [0.95, 0, 1.05, W], [W - 1.05, 0, W - 0.95, W]]) { mb.box(x0, 4.3, z0, x1, 4.4, z1, [90, 92, 94, 255]); mb.box(x0, 2.3, z0, x1, 4.3, z1, [48, 50, 52, 255], { top: [90, 92, 94, 255], bottom: false }); }
    for (let i = 10; i < W; i += 36) for (const [x, z, rot] of [[i, 1.75, 0], [i, W - 1.75, 0], [1.75, i, 1], [W - 1.75, i, 1]]) { const ex = rot ? 0.05 : 1.5, ez = rot ? 1.5 : 0.05; mb.box(x - ex, 0.6, z - ez, x + ex, 1.8, z + ez, [190, 30, 24, K.GLOW]); }
  }

  // ---------------------------------------------------------------- building meshes per style
  buildingMesh(mb, b, r) {
    // a worldkit model: merged at native scale, plus a dark section slab over its solid parts for the cutaway
    if (b.kit) {
      mergeKit(mb, b.kit, b.kx, 0, b.kz, b.front, b.tint); this.kitUsed++;
      for (const q of b.collide) if (q[4] === 1 && b.h > CEIL + 1) mb.quad([q[0] + 0.05, CEIL - 0.3, q[1] + 0.05], [q[0] + 0.05, CEIL - 0.3, q[3] - 0.05], [q[2] - 0.05, CEIL - 0.3, q[3] - 0.05], [q[2] - 0.05, CEIL - 0.3, q[1] + 0.05], [34, 30, 30, 255]);
      return;
    }
    // roofs are tar, gravel and membrane, not the wall colour: the red belongs to the sky, not the rooftops
    const c = b.col, burnt = b.burn && r() < 0.6, col = burnt ? K.sh(c, 0.62) : c, F = [...col, K.FACADE], rc = K.PAL.roof[(r() * K.PAL.roof.length) | 0], top = burnt ? [30, 27, 26, 255] : [...rc, 255], cor = K.sh(col, 0.62, 255);
    const x0 = b.x0, z0 = b.z0, x1 = b.x1, z1 = b.z1, h = b.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, f = b.front ?? 0;
    if (b.style === 'spire') return this.spireMesh(mb, b);
    const gf = b.enter ? CEIL : 0;
    // body: open ground floor (walls, doors, partition) when enterable, else a solid block with a section slab at the cut
    if (b.enter) this.groundFloor(mb, b, F, col);
    const roofY = b.style === 'houses' || b.style === 'church' ? h : h;
    if (b.style === 'towers' && h > 28 && !b.enter) {
      // setback tiers: podium, shaft, crown
      const p = 1.5 + r() * 2, h1 = Math.min(h * 0.3, 14 + r() * 6), h2 = h * (0.82 + r() * 0.08);
      mb.box(x0, 0, z0, x1, h1, z1, b.podium ? [...K.sh(col, 1.1), K.FACADE] : F, { top: top, bottom: false });
      mb.box(x0 + p, h1, z0 + p, x1 - p, h2, z1 - p, F, { top: top, bottom: false });
      mb.box(x0 + p + 2, h2, z0 + p + 2, x1 - p - 2, h, z1 - p - 2, F, { top: top, bottom: false });
      mb.box(x0 + p - 0.2, h2 - 0.5, z0 + p - 0.2, x1 - p + 0.2, h2, z1 - p + 0.2, cor);
      for (const [ax, az] of [[x0 + p + 2.3, z0 + p + 2.3], [x1 - p - 2.3, z1 - p - 2.3]]) mb.box(ax - 0.2, h, az - 0.2, ax + 0.2, h + 0.5, az + 0.2, [255, 30, 20, K.GLOW]);
      if (r() < 0.5) { const ax = cx + (r() - 0.5) * 4, az = cz + (r() - 0.5) * 4; mb.box(ax - 0.12, h, az - 0.12, ax + 0.12, h + 7 + r() * 6, az + 0.12, [110, 110, 116, 255]); }
      this.sectionSlab(mb, b);
    } else if (b.style === 'deck') {
      // a parking deck: open floors on columns, cars on the top level
      const lv = Math.max(2, Math.round(h / 3.2));
      for (let k = 0; k <= lv; k++) mb.box(x0, k * 3.2 - 0.35, z0, x1, k * 3.2, z1, [118, 116, 110, 255], { top: k === lv ? [70, 70, 72, 255] : [96, 94, 90, 255], bottom: k > 0 });
      for (let x = x0 + 0.5; x < x1; x += Math.max(4, (x1 - x0 - 1) / Math.round((x1 - x0) / 7))) for (let z = z0 + 0.5; z < z1; z += Math.max(4, (z1 - z0 - 1) / Math.round((z1 - z0) / 7))) mb.box(x - 0.35, 0, z - 0.35, x + 0.35, lv * 3.2, z + 0.35, [130, 128, 122, 255]);
      for (let k = 1; k <= lv; k++) for (const [a0, a1, a2, a3] of [[x0, z0 - 0.1, x1, z0 + 0.2], [x0, z1 - 0.2, x1, z1 + 0.1], [x0 - 0.1, z0, x0 + 0.2, z1], [x1 - 0.2, z0, x1 + 0.1, z1]]) mb.box(a0, k * 3.2, a1, a2, k * 3.2 + 1.0, a3, [128, 126, 120, 255], { bottom: false });
      for (let k = 0; k < 4; k++) { const px = x0 + 3 + r() * (x1 - x0 - 6), pz = z0 + 3 + r() * (z1 - z0 - 6); K.car(mb, { x: px, z: pz, y: lv * 3.2, rot: r() < 0.5 ? 0 : Math.PI / 2, col: K.PAL.car[(r() * 9) | 0], burnt: r() < 0.3, dead: true }); }
      b.h = lv * 3.2 + 1; return;
    } else if (b.style === 'mill') {
      mb.box(x0, gf, z0, x1, h, z1, F, { top: [70, 54, 46, 255], bottom: false });
      for (let x = x0 + 3; x < x1 - 2; x += 6) K.gable(mb, x - 2.6, z0 + 0.5, x + 2.6, z1 - 0.5, h, 2.2, false, [62, 58, 56, 255]);
      for (const [sx, sz] of b.stacks || []) { mb.prism(sx, sz, 1.6, 0, h + 26, 10, [120, 56, 42, 255], [20, 14, 12, 255]); for (let y = h + 4; y < h + 26; y += 6) mb.prism(sx, sz, 1.75, y, y + 0.6, 10, [90, 44, 34, 255]); }
      mb.box(x0 - 0.2, h - 0.8, z0 - 0.2, x1 + 0.2, h, z1 + 0.2, cor);
      const wx = x0 + 4, wz = z0 + 4; for (const [a, c2] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) mb.box(wx + a - 0.15, h + 2, wz + c2 - 0.15, wx + a + 0.15, h + 10, wz + c2 + 0.15, [60, 50, 44, 255]); mb.prism(wx, wz, 2.6, h + 10, h + 15, 8, [110, 80, 56, 255]); mb.cone(wx, wz, 2.8, h + 15, h + 17.5, 8, [60, 56, 54, 255]);
      this.sectionSlab(mb, b); return;
    } else if (b.style === 'theatre') {
      mb.box(x0, gf, z0, x1, h, z1, F, { top: top, bottom: false });
      for (const [ax, az] of [[x0 + 1.5, z0 + 1.5], [x1 - 1.5, z0 + 1.5], [x0 + 1.5, z1 - 1.5], [x1 - 1.5, z1 - 1.5]]) { mb.prism(ax, az, 1.4, h, h + 4, 8, [160, 128, 96, 255]); mb.cone(ax, az, 1.7, h + 4, h + 7.5, 8, [150, 110, 60, 255]); }
      // marquee over the walk and a tall blade sign
      const mz = f === 1 ? [x1, z0 + 3, x1 + 3.2, z1 - 3] : f === 3 ? [x0 - 3.2, z0 + 3, x0, z1 - 3] : f === 0 ? [x0 + 3, z1, x1 - 3, z1 + 3.2] : [x0 + 3, z0 - 3.2, x1 - 3, z0];
      mb.box(mz[0], 4.2, mz[1], mz[2], 5.4, mz[3], [40, 30, 30, 255], { top: [30, 24, 24, 255] }); const g2 = 0.08;
      mb.box(mz[0] - g2, 4.4, mz[1] - g2, mz[2] + g2, 5.2, mz[3] + g2, b.itype === 'club' ? [255, 60, 200, K.GLOW] : [255, 214, 120, K.GLOW], { top: [30, 24, 24, 255] });
      const bx = f === 1 ? x1 + 0.4 : f === 3 ? x0 - 0.4 : cx, bz = f === 0 ? z1 + 0.4 : f === 2 ? z0 - 0.4 : cz; mb.box(bx - 0.35, 6, bz - 0.35, bx + 0.35, h + 6, bz + 0.35, b.itype === 'club' ? [170, 70, 255, K.GLOW] : [255, 40, 50, K.GLOW]);
      if (!b.enter) this.sectionSlab(mb, b); return;
    } else if (b.style === 'mall') {
      mb.box(x0, 0, z0, x1, h, z1, F, { top: [96, 92, 88, 255], bottom: false });
      mb.box(x0 - 0.5, 0, z0 - 0.5, x0 + 8, h + 4, z1 + 0.5, [...K.sh(col, 0.9), K.FACADE], { top: top, bottom: false }); mb.box(x1 - 8, 0, z0 - 0.5, x1 + 0.5, h + 3, z1 + 0.5, [...K.sh(col, 1.05), K.FACADE], { top: top, bottom: false });
      for (let x = x0 + 10; x < x1 - 10; x += 5) mb.box(x, h, cz - 1.2, x + 3, h + 0.6, cz + 1.2, [120, 170, 210, K.GLOW]);
      mb.box(cx - 4, 3.2, z1, cx + 4, 3.6, z1 + 3, [40, 40, 44, 255]); this.sectionSlab(mb, b); return;
    } else if (b.style === 'church') {
      mb.box(x0, gf, z0, x1, h * 0.7, z1, F, { top: top, bottom: false });
      K.gable(mb, x0, z0, x1, z1, h * 0.7, h * 0.45, f % 2 === 1, [62, 56, 56, 255]);
      const tx = f === 0 ? cx : f === 2 ? cx : f === 1 ? x1 - 3 : x0 + 3, tz = f === 1 || f === 3 ? cz : f === 0 ? z1 - 3 : z0 + 3;
      mb.box(tx - 2.2, gf, tz - 2.2, tx + 2.2, h + 8, tz + 2.2, F, { top: top, bottom: false }); mb.cone(tx, tz, 2.6, h + 8, h + 18, 4, [70, 64, 64, 255]);
      mb.box(tx - 0.12, h + 18, tz - 0.12, tx + 0.12, h + 20.5, tz + 0.12, [220, 210, 190, 255]); mb.box(tx - 0.8, h + 19.4, tz - 0.12, tx + 0.8, h + 19.7, tz + 0.12, [220, 210, 190, 255]);
      return;
    } else if (b.style === 'annex') {
      // the label's black glass box: red neon band, gold logo slab, a camera over the door
      mb.box(x0, gf, z0, x1, h, z1, F, { top: [26, 22, 26, 255], bottom: false });
      mb.box(x0 - 0.12, h - 1.6, z0 - 0.12, x1 + 0.12, h - 0.9, z1 + 0.12, [255, 20, 40, K.GLOW], { top: [26, 22, 26, 255] });
      const fx = f === 1 ? x1 + 0.1 : f === 3 ? x0 - 0.3 : cx - 2.5, fz = f === 0 ? z1 + 0.1 : f === 2 ? z0 - 0.3 : cz - 2.5;
      if (f % 2 === 0) mb.box(cx - 3, CEIL + 0.4, fz, cx + 3, CEIL + 2.2, fz + 0.2, [230, 180, 60, K.GLOW]); else mb.box(fx, CEIL + 0.4, cz - 3, fx + 0.2, CEIL + 2.2, cz + 3, [230, 180, 60, K.GLOW]);
      return;
    } else if (b.style === 'gasshop') {
      mb.box(x0, gf, z0, x1, h, z1, F, { top: [70, 70, 72, 255], bottom: false }); mb.box(x0 - 0.2, h - 0.8, z0 - 0.2, x1 + 0.2, h, z1 + 0.2, [210, 40, 30, 255]); return;
    } else {
      mb.box(x0, gf, z0, x1, roofY, z1, F, { top: b.style === 'houses' ? K.sh(col, 0.5, 255) : top, bottom: false });
      if (!b.enter) this.sectionSlab(mb, b);
    }
    // ---- roofs and tops
    if (b.style === 'houses') { K.gable(mb, x0, z0, x1, z1, h, 2.2 + r() * 1.4, f % 2 === 1, r() < 0.5 ? [60, 54, 50, 255] : [72, 44, 38, 255]); if (r() < 0.6) { const chx = x0 + 1.2 + r() * (x1 - x0 - 2.4), chz = z0 + 1.2 + r() * (z1 - z0 - 2.4); mb.box(chx - 0.4, h, chz - 0.4, chx + 0.4, h + 3.2, chz + 0.4, [110, 60, 46, 255]); } }
    else if (b.style === 'mansions') { K.hip(mb, x0, z0, x1, z1, h, 3 + r() * 1.5, [58, 52, 50, 255]); }
    else if (b.style !== 'towers' || h <= 28 || b.enter) {
      mb.box(x0 - 0.25, h - 0.55, z0 - 0.25, x1 + 0.25, h, z1 + 0.25, cor);
      mb.box(x0, h, z0, x1, h + 0.7, z0 + 0.3, cor); mb.box(x0, h, z1 - 0.3, x1, h + 0.7, z1, cor); mb.box(x0, h, z0 + 0.3, x0 + 0.3, h + 0.7, z1 - 0.3, cor); mb.box(x1 - 0.3, h, z0 + 0.3, x1, h + 0.7, z1 - 0.3, cor);
    }
    if (b.ruin && b.style !== 'houses' && b.style !== 'mansions') { // broken, stepped top: the city is coming apart
      const w = x1 - x0, d = z1 - z0;
      for (let k = 0; k < 3; k++) { const ax = x0 + r() * w * 0.6, az = z0 + r() * d * 0.6; mb.box(ax, h, az, Math.min(x1, ax + 1.5 + r() * w * 0.45), h + 1.2 + r() * 3.5, Math.min(z1, az + 1.5 + r() * d * 0.45), F, { top: [40, 32, 30, 255], bottom: false }); }
      for (let k = 0; k < 3; k++) { const ax = x0 + 1 + r() * (w - 2), az = z0 + 1 + r() * (d - 2); mb.box(ax - 0.12, h, az - 0.12, ax + 0.12, h + 1 + r() * 2.5, az + 0.12, [96, 72, 58, 255]); }
    }
    if (b.style !== 'houses' && b.style !== 'mansions') {
      const n = (b.x1 - b.x0) * (b.z1 - b.z0) > 300 ? 3 : 1 + ((r() * 2) | 0);
      for (let k = 0; k < n; k++) {
        const ax = x0 + 1.5 + r() * (x1 - x0 - 4), az = z0 + 1.5 + r() * (z1 - z0 - 4), q = r();
        if (q < 0.45) { mb.box(ax, h, az, ax + 1.4 + r() * 1.2, h + 1 + r() * 0.6, az + 1.2 + r() * 0.8, [120, 122, 126, 255]); mb.prism(ax + 0.6, az + 0.6, 0.4, h + 1.4, h + 1.6, 6, [50, 50, 54, 255]); }
        else if (q < 0.62 && h < 30) { for (const [a, c2] of [[0, 0], [2, 0], [0, 2], [2, 2]]) mb.box(ax + a - 0.08, h, az + c2 - 0.08, ax + a + 0.08, h + 2.4, az + c2 + 0.08, [70, 56, 44, 255]); mb.prism(ax + 1, az + 1, 1.5, h + 2.4, h + 5, 8, [96, 72, 52, 255]); mb.cone(ax + 1, az + 1, 1.6, h + 5, h + 6, 8, [60, 52, 46, 255]); }
        else if (q < 0.75) { mb.box(ax - 0.08, h, az - 0.08, ax + 0.08, h + 1.2, az + 0.08, [90, 90, 95, 255]); mb.cone(ax, az, 1.0, h + 1.6, h + 1.1, 7, [170, 170, 175, 255]); }
        else if (q < 0.85 && b.style !== 'towers') { K.billboard(mb, ax + 1, az + 1, r() < 0.5 ? 0 : Math.PI / 2, h + 3, K.PAL.neon[(r() * 7) | 0], r() < 0.35); }
        else mb.box(ax, h, az, ax + 0.9, h + 0.9, az + 0.9, [100, 102, 104, 255]);
      }
    }
    // ---- the street face: awnings, neon, fire escapes, porches, canopies
    const fw = (side, u0, u1, y0, y1, out, colr) => { // a slab on a face: u along the face, out = projection
      if (side === 0) mb.box(x0 + u0, y0, z1, x0 + u1, y1, z1 + out, colr); else if (side === 2) mb.box(x1 - u1, y0, z0 - out, x1 - u0, y1, z0, colr);
      else if (side === 1) mb.box(x1, y0, z1 - u1, x1 + out, y1, z1 - u0, colr); else mb.box(x0 - out, y0, z0 + u0, x0, y1, z0 + u1, colr);
    };
    const fl = f % 2 === 0 ? x1 - x0 : z1 - z0;
    const doorU = (b.doors && b.doors[0] && b.doors[0].side === f) ? (f === 0 ? b.doors[0].a - x0 : f === 2 ? x1 - b.doors[0].b : f === 1 ? z1 - b.doors[0].b : b.doors[0].a - z0) : fl / 2 - 1;
    if (b.style === 'rowshops' || b.style === 'strip') {
      const sc = b.sign || K.PAL.neon[(r() * 7) | 0];
      if (b.style === 'strip') { fw(f, 0, fl, 3.5, 3.8, 2.4, [70, 68, 64, 255]); for (const u of [0.3, fl - 0.3]) fw(f, u - 0.12, u + 0.12, 0, 3.5, 2.3, [80, 80, 84, 255]); fw(f, 0.6, fl - 0.6, 3.9, 4.9, 0.25, [...sc, K.GLOW]); }
      else {
        if (r() < 0.75) { const aw = K.PAL.awning[(r() * 6) | 0]; fw(f, Math.max(0.3, doorU - 1.5), Math.min(fl - 0.3, doorU + 3.5), 2.75, 3.05, 1.3, [...aw, 255]); }
        if (r() < 0.6) fw(f, Math.max(0.4, doorU - 1), Math.min(fl - 0.4, doorU + 3), 3.25, 3.85, 0.22, r() < 0.45 ? [...sc, K.GLOW] : [...K.sh(sc, 0.4), 255]);
        if (b.floors >= 3 && r() < 0.5) { // fire escape: landings and rails up the face
          const u0 = Math.min(fl - 3.2, doorU + 3.2), es = [26, 24, 24, 255];
          if (u0 > 0.5) for (let k = 1; k < b.floors; k++) { const y = k * 3.4; fw(f, u0, u0 + 2.8, y - 0.08, y, 1.0, es); fw(f, u0, u0 + 2.8, y + 0.9, y + 0.98, 1.0, es); fw(f, u0 + (k % 2 ? 0.1 : 2.5), u0 + (k % 2 ? 0.3 : 2.7), y - 3.3, y, 0.9, es); }
        }
      }
    }
    if (b.style === 'houses' && b.porch) { fw(f, 0.6, fl - 0.6, 0, 0.45, 2.2, [96, 80, 66, 255]); fw(f, 0.4, fl - 0.4, 2.7, 2.9, 2.3, [70, 60, 56, 255]); for (const u of [0.7, fl - 0.7]) fw(f, u - 0.1, u + 0.1, 0.45, 2.7, 2.1, [210, 206, 196, 255]); }
    if (b.style === 'mansions' && b.columns) { fw(f, fl * 0.25, fl * 0.75, h - 1, h - 0.6, 2.6, [210, 206, 196, 255]); for (let u = fl * 0.27; u <= fl * 0.74; u += fl * 0.12) fw(f, u - 0.25, u + 0.25, 0, h - 1, 2.3, [226, 222, 212, 255]); }
    if (b.style === 'projects') { const sides = [f, (f + 2) % 4]; for (const s of sides) for (let k = 1; k < b.floors; k++) fw(s, 0.4, fl - 0.4, k * 3.4 - 0.15, k * 3.4 + 0.05, 1.2, [90, 86, 82, 255]); }
    // ---- kudzu: the South taking the city back
    if (b.kudzu) {
      const kz = [...K.PAL.kudzu[(r() * 4) | 0], 255];
      for (let k = 0; k < 3; k++) { const side = (f + 1 + k) % 4, L2 = side % 2 === 0 ? x1 - x0 : z1 - z0, u0 = r() * L2 * 0.6, u1 = Math.min(L2, u0 + 2 + r() * L2 * 0.5), hh = Math.min(h, 2 + r() * h); fw(side, u0, u1, 0, hh, 0.3, kz); }
      if (h < 20) mb.box(x0 + 0.3, h, z0 + 0.3, x1 - 0.3, h + 0.35, z1 - 0.3, kz);
    }
    // ---- fire: charred streaks above the burning windows
    if (b.wfires) for (const w of b.wfires) { const u = w.side % 2 === 0 ? (w.side === 0 ? w.x - x0 : x1 - w.x) : (w.side === 1 ? z1 - w.z : w.z - z0); fw(w.side, u - 1.2, u + 1.2, w.y - 1.2, Math.min(h, w.y + 4.5), 0.06, [18, 14, 12, 255]); fw(w.side, u - 0.9, u + 0.9, w.y - 1, w.y + 0.4, 0.1, [255, 120, 30, K.GLOW]); }
  }
  // the dark slab at the cut height inside solid buildings: what you see when the renderer slices one open
  sectionSlab(mb, b) { mb.quad([b.x0 + 0.02, CEIL - 0.3, b.z0 + 0.02], [b.x0 + 0.02, CEIL - 0.3, b.z1 - 0.02], [b.x1 - 0.02, CEIL - 0.3, b.z1 - 0.02], [b.x1 - 0.02, CEIL - 0.3, b.z0 + 0.02], [34, 30, 30, 255]); }
  // enterable ground floor: wall segments around the doors, a lintel over each, plaster inside, the partition, furniture
  groundFloor(mb, b, F, col) {
    const x0 = b.x0, z0 = b.z0, x1 = b.x1, z1 = b.z1, plaster = b.itype === 'annex' ? [40, 34, 38, 255] : b.itype === 'warehouse' ? [96, 94, 90, 255] : [150, 140, 124, 255];
    const capC = [36, 32, 30, 255], hH = CEIL;
    const wall = (ax0, az0, ax1, az1, inward) => {
      if (ax1 - ax0 < 0.05 || az1 - az0 < 0.05) return;
      const o = { top: capC, bottom: false };
      // faces: exterior facade alpha 200; the face looking into the room is plaster
      const quads = [];
      mb.box(ax0, 0, az0, ax1, hH, az1, F, o);
      void quads;
      const e = 0.02;
      if (inward === 0) mb.quad([ax0, 0, az1 + e], [ax1, 0, az1 + e], [ax1, hH - 0.02, az1 + e], [ax0, hH - 0.02, az1 + e], plaster);
      else if (inward === 2) mb.quad([ax1, 0, az0 - e], [ax0, 0, az0 - e], [ax0, hH - 0.02, az0 - e], [ax1, hH - 0.02, az0 - e], plaster);
      else if (inward === 1) mb.quad([ax1 + e, 0, az1], [ax1 + e, 0, az0], [ax1 + e, hH - 0.02, az0], [ax1 + e, hH - 0.02, az1], plaster);
      else if (inward === 3) mb.quad([ax0 - e, 0, az0], [ax0 - e, 0, az1], [ax0 - e, hH - 0.02, az1], [ax0 - e, hH - 0.02, az0], plaster);
    };
    const doorsOn = (s) => b.doors.filter((d) => d.side === s).sort((a, c) => a.a - c.a);
    // north (-z) and south (+z) walls run the full width; east/west between them
    for (const [s, zz0, zz1, inward] of [[2, z0, z0 + 1, 0], [0, z1 - 1, z1, 2]]) { let p = x0; for (const d of doorsOn(s)) { wall(p, zz0, d.a, zz1, inward); mb.box(d.a, 2.5, zz0, d.b, hH, zz1, F, { top: capC, bottom: false }); this.doorFrame(mb, d.a, zz0, d.b, zz1, true); p = d.b; } wall(p, zz0, x1, zz1, inward); }
    for (const [s, xx0, xx1, inward] of [[3, x0, x0 + 1, 1], [1, x1 - 1, x1, 3]]) { let p = z0 + 1; for (const d of doorsOn(s)) { wall(xx0, p, xx1, d.a, inward); mb.box(xx0, 2.5, d.a, xx1, hH, d.b, F, { top: capC, bottom: false }); this.doorFrame(mb, xx0, d.a, xx1, d.b, false); p = d.b; } wall(xx0, p, xx1, z1 - 1, inward); }
    if (b.part) {
      const { at, gap } = b.part, pc = [140, 128, 112, 255];
      if (b.front % 2 === 0) { mb.box(x0 + 1, 0, at + 0.3, gap, hH, at + 0.7, pc, { top: capC, bottom: false }); mb.box(gap + 2, 0, at + 0.3, x1 - 1, hH, at + 0.7, pc, { top: capC, bottom: false }); mb.box(gap, 2.4, at + 0.3, gap + 2, hH, at + 0.7, pc, { top: capC, bottom: false }); }
      else { mb.box(at + 0.3, 0, z0 + 1, at + 0.7, hH, gap, pc, { top: capC, bottom: false }); mb.box(at + 0.3, 0, gap + 2, at + 0.7, hH, z1 - 1, pc, { top: capC, bottom: false }); mb.box(at + 0.3, 2.4, gap, at + 0.7, hH, gap + 2, pc, { top: capC, bottom: false }); }
    }
    const fr = RNG(b.i * 7919 + 13);
    for (const p of b.furn || []) K.furniture(mb, p.kind, p.x, p.z, p.rot, fr);
    // a ceiling light panel and the interior's own little glow so you can read the room once the roof is cut away
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; mb.box(cx - 0.5, CEIL - 0.35, cz - 0.2, cx + 0.5, CEIL - 0.3, cz + 0.2, [255, 220, 160, K.GLOW]);
    void col;
  }
  doorFrame(mb, x0, z0, x1, z1, alongX) { const c = [40, 34, 30, 255]; if (alongX) { mb.box(x0, 0, z0 - 0.05, x0 + 0.12, 2.5, z1 + 0.05, c); mb.box(x1 - 0.12, 0, z0 - 0.05, x1, 2.5, z1 + 0.05, c); } else { mb.box(x0 - 0.05, 0, z0, x1 + 0.05, 2.5, z0 + 0.12, c); mb.box(x0 - 0.05, 0, z1 - 0.12, x1 + 0.05, 2.5, z1, c); } }
  spireMesh(mb, b) {
    const x0 = b.x0, z0 = b.z0, x1 = b.x1, z1 = b.z1, h = b.h, cx = (x0 + x1) / 2, el = this.elevator;
    const glass = [52, 58, 72, K.FACADE], fin = [24, 24, 30, 255], gold = [220, 168, 64, 255];
    mb.box(x0, 0, z0, x1, h, z1, glass, { top: [40, 42, 50, 255], bottom: false });
    for (let x = x0 + 2; x < x1 - 1; x += 3) { mb.box(x - 0.15, 4, z1, x + 0.15, h, z1 + 0.35, fin); mb.box(x - 0.15, 4, z0 - 0.35, x + 0.15, h, z0, fin); }
    for (let z = z0 + 2; z < z1 - 1; z += 3) { mb.box(x1, 4, z - 0.15, x1 + 0.35, h, z + 0.15, fin); mb.box(x0 - 0.35, 4, z - 0.15, x0, h, z + 0.15, fin); }
    for (const y of [24, 48, 72]) mb.box(x0 - 0.4, y - 0.6, z0 - 0.4, x1 + 0.4, y, z1 + 0.4, [255, 24, 40, K.GLOW]);
    mb.box(x0 - 0.6, 0, z0 - 0.6, x1 + 0.6, 4, z1 + 0.6, [30, 28, 32, K.FACADE], { top: gold });
    // the crown: the play roof (mechanical floor) and the gold spire frame along the north edge, clear of the helipad
    mb.box(x0 + 2, h, z0 + 2, x1 - 2, h + 4, z1 - 2, [44, 48, 60, 255], { top: [58, 60, 64, 255] });
    mb.box(x0, h, z0, x1, h + 5.2, z0 + 0.5, gold); mb.box(x0, h, z1 - 0.5, x1, h + 5.2, z1, gold); mb.box(x0, h, z0 + 0.5, x0 + 0.5, h + 5.2, z1 - 0.5, gold); mb.box(x1 - 0.5, h, z0 + 0.5, x1, h + 5.2, z1 - 0.5, gold);
    K.disc(mb, cx, h + 4.03, (z0 + z1) / 2, 5.5, 16, [200, 190, 60, 255]); K.disc(mb, cx, h + 4.05, (z0 + z1) / 2, 4.6, 16, [58, 60, 64, 255]);
    mb.box(cx - 2.2, h + 4.06, (z0 + z1) / 2 - 0.3, cx + 2.2, h + 4.08, (z0 + z1) / 2 + 0.3, [230, 220, 90, 255]);
    mb.box(cx - 3, h + 5.2, z0 + 0.2, cx + 3, h + 12, z0 + 2.2, [50, 52, 62, 255]);
    mb.cone(cx, z0 + 1.2, 2.6, h + 12, h + 30, 4, [230, 170, 60, K.GLOW]);
    mb.box(cx - 0.2, h + 30, z0 + 1, cx + 0.2, h + 40, z0 + 1.4, [200, 200, 210, 255]); mb.box(cx - 0.35, h + 40, z0 + 0.85, cx + 0.35, h + 40.7, z0 + 1.55, [255, 20, 30, K.GLOW]);
    // the lobby: gold frame, the dead elevator doors, the big red OUTERSCOPE crown band
    mb.box(el.x - 2.5, 0, z1 - 0.2, el.x + 2.5, 4.2, z1 + 0.7, gold); mb.box(el.x - 2, 0, z1 + 0.5, el.x + 2, 3.8, z1 + 0.8, [70, 72, 80, 255]); mb.box(el.x - 0.05, 0, z1 + 0.78, el.x + 0.05, 3.8, z1 + 0.85, [20, 20, 22, 255]);
    mb.box(x0 - 0.5, h - 3, z1 + 0.35, x1 + 0.5, h - 0.8, z1 + 0.6, [255, 20, 36, K.GLOW]);
  }
  structMesh(mb, st, r) {
    switch (st.kind) {
      case 'freeway': {
        const f = st.f, h = f.h, w = f.w, deckC = [64, 64, 66, K.FACADE], side = [112, 110, 104, 255], bar = [140, 138, 132, 255], under = [70, 68, 64, 255];
        const at = (s) => { for (const g of st.segs) if (s <= g.s0 + g.l + 1e-6) { const t = s - g.s0; return { x: g.ax + g.ux * t, z: g.az + g.uz * t, ux: g.ux, uz: g.uz }; } const g = st.segs[st.segs.length - 1]; return { x: g.bx, z: g.bz, ux: g.ux, uz: g.uz }; };
        for (const [a, b] of st.decks) for (const g of st.segs) {
          const s0 = Math.max(a, g.s0), s1 = Math.min(b, g.s0 + g.l); if (s1 - s0 < 0.2) continue;
          // corners on bends overlap a little so the deck reads continuous
          const e0 = s0 > g.s0 + 0.1 ? 0 : (g.e0 || 0), e1 = s1 < g.s0 + g.l - 0.1 ? 0 : (g.e1 || 0), m = (s0 + s1) / 2 + (e1 - e0) / 2, hl = (s1 - s0) / 2 + (e0 + e1) / 2;
          const cx = g.ax + g.ux * (m - g.s0), cz = g.az + g.uz * (m - g.s0);
          K.obox(mb, cx, cz, g.ux, g.uz, hl, w / 2, h - 0.8, h, deckC, { top: [62, 62, 64, K.FACADE], side: side, side2: side, bottomCol: under });
          for (const sd of [-1, 1]) K.obox(mb, cx - g.uz * sd * (w / 2 - 0.25), cz + g.ux * sd * (w / 2 - 0.25), g.ux, g.uz, hl, 0.25, h, h + 1.0, bar);
          K.obox(mb, cx, cz, g.ux, g.uz, hl, 0.3, h, h + 0.8, bar);
          for (const o of [-4, 4]) K.obox(mb, cx - g.uz * o, cz + g.ux * o, g.ux, g.uz, hl, 0.6, h - 2.0, h - 0.8, under, { bottom: true });
        }
        for (const p of st.piers) {
          for (const [x, z] of p.cols) mb.box(x - 0.7, 0, z - 0.7, x + 0.7, h - 2, z + 0.7, [126, 122, 116, 255], { bottom: false });
          if (p.cols.length) K.obox(mb, p.x, p.z, -p.uz, p.ux, w / 2 - 0.5, 0.8, h - 2.4, h - 0.8, [118, 114, 108, 255]);
        }
        for (const c of st.collapses) {
          // a slab broken off at the deck edge, its far end on the ground
          const vx = -c.uz, vz = c.ux, L = c.len, hw = c.w / 2;
          const A = (t, o, y) => [c.x + c.ux * t + vx * o, y, c.z + c.uz * t + vz * o];
          K.hexa(mb, [A(0, -hw, h - 0.8), A(L, -hw, 0), A(L, hw, 0), A(0, hw, h - 0.8), A(0, -hw, h), A(L, -hw, 0.8), A(L, hw, 0.8), A(0, hw, h)], [70, 68, 66, 255], { side: [112, 108, 100, 255], side2: [96, 92, 86, 255] });
          for (let k = 0; k < 5; k++) K.beam(mb, A(0, -hw + 1 + k * (c.w - 2) / 4, h - 0.4), A(-1.5 - r() * 2, -hw + 1 + k * (c.w - 2) / 4 + (r() - 0.5), h - 0.2 - r() * 1.6), 0.05, [90, 60, 40, 255]);
        }
        for (const q of st.jam) { const vp = vehiclePiece({ ...q, kind2: q.kind }); if (vp) mergeKitA(mb, vp, q.x, q.y, q.z, q.rot, vp.id === 'car_sedan' ? q.col : null); else K.car(mb, { ...q, kind: q.kind }); }
        if (st.tanker) { const t = st.tanker; K.car(mb, { x: t.x, z: t.z, y: h, rot: Math.atan2(t.uz, t.ux) + 0.4, col: [200, 196, 190], kind: 'truck', dead: true }); K.tanker(mb, t.x - t.ux * 7, t.z - t.uz * 7, Math.cos(Math.atan2(t.uz, t.ux) - 0.5), Math.sin(Math.atan2(t.uz, t.ux) - 0.5), [190, 186, 180], 11); }
        break;
      }
      case 'viaduct': {
        const rl = st.rl, h = rl.h, at = st.at;
        for (const g of st.segs) {
          // the deck runs between the stations (a worldkit station carries its own track beds)
          const runs = []; let s0 = null;
          for (let s = 0; s <= g.l + 0.001; s += 1) { const x = g.ax + g.ux * s, z = g.az + g.uz * s, inside = st.inGap && st.inGap(x, z); if (!inside && s0 == null) s0 = s; if ((inside || s + 1 > g.l + 0.001) && s0 != null) { runs.push([s0, inside ? s : g.l]); s0 = null; } }
          for (const [a, b] of runs) {
            if (b - a < 0.5) continue; const m = (a + b) / 2, hl = (b - a) / 2, cx = g.ax + g.ux * m, cz = g.az + g.uz * m;
            K.obox(mb, cx, cz, g.ux, g.uz, hl, 3.2, h - 0.8, h, [70, 70, 72, K.FACADE], { top: [58, 54, 50, K.FACADE], side: [118, 116, 110, 255], side2: [118, 116, 110, 255] });
            for (const o of [-0.8, 0.8, -2.4, 2.4]) K.obox(mb, cx - g.uz * o, cz + g.ux * o, g.ux, g.uz, hl, 0.06, h, h + 0.15, [120, 116, 112, 255], { bottom: false });
            for (const sd of [-1, 1]) K.obox(mb, cx - g.uz * sd * 3.05, cz + g.ux * sd * 3.05, g.ux, g.uz, hl, 0.15, h, h + 0.9, [130, 128, 122, 255]);
          }
        }
        for (const p of st.piers) { mb.box(p.x - 0.8, 0, p.z - 0.8, p.x + 0.8, h - 1.2, p.z + 0.8, [124, 120, 114, 255], { bottom: false }); K.obox(mb, p.x, p.z, -p.uz, p.ux, 3.4, 0.6, h - 1.6, h - 0.8, [116, 112, 106, 255]); }
        if (st.train) for (let k = 0; k < st.train.n; k++) {
          const q = at(st.train.s + k * 18 + 9), burn = k === st.train.burn;
          K.obox(mb, q.x - q.uz * 1.6, q.z + q.ux * 1.6, q.ux, q.uz, 8.6, 1.5, h + 0.4, h + 3.6, burn ? [44, 38, 34, K.FACADE] : [168, 170, 172, K.FACADE], { top: burn ? [30, 26, 24, 255] : [140, 142, 146, 255] });
          if (!burn) K.obox(mb, q.x - q.uz * 1.6, q.z + q.ux * 1.6, q.ux, q.uz, 8.62, 1.52, h + 1.0, h + 1.3, [200, 40, 34, 255], { top: [168, 170, 172, 255] });
        }
        break;
      }
      case 'station': {
        const l = st.l, top = 12.2, gray = [132, 128, 120, 255];
        for (const [x, z] of st.cols) mb.box(x - 0.6, 0, z - 0.6, x + 0.6, top, z + 0.6, gray, { bottom: false });
        mb.box(l.x0, top, l.z0, l.x1, top + 1.0, l.z1, [110, 106, 100, K.FACADE], { top: [80, 78, 76, 255] });
        for (const z of [l.z0 + 1.5, l.z1 - 5.5]) mb.box(l.x0 + 1, 6.6, z, l.x1 - 1, 7.0, z + 4, [104, 100, 94, K.FACADE], { top: [120, 116, 110, K.FACADE] });
        mb.box(l.x0 - 0.3, top + 0.2, l.z1 - 0.1, l.x1 + 0.3, top + 0.9, l.z1 + 0.2, [255, 160, 40, K.GLOW]);
        break;
      }
      case 'ferris': {
        const { x, z, R, hub } = st, n = 24, c = [150, 150, 156, 255], dk = [60, 60, 64, 255];
        const P = (a, rr, dz = 0) => [x + Math.cos(a) * rr, hub + Math.sin(a) * rr, z + dz];
        for (const dz of [-1.1, 1.1]) for (let i = 0; i < n; i++) { const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832; K.beam(mb, P(a0, R, dz), P(a1, R, dz), 0.22, c); if (i % 2 === 0) K.beam(mb, P(a0, 1.2, dz), P(a0, R, dz), 0.08, dk); }
        for (let i = 0; i < n; i += 2) K.beam(mb, P(i / n * 6.2832, R, -1.1), P(i / n * 6.2832, R, 1.1), 0.1, dk);
        mb.prism(x, z, 1.4, hub - 1.4, hub + 1.4, 8, dk);
        for (const sx of [-9, 9]) for (const dz of [-1.6, 1.6]) K.beam(mb, [x + sx, 0, z + dz], [x, hub, z + dz], 0.35, [176, 176, 180, 255]);
        for (let i = 0; i < 18; i++) { if (i % 5 === 3) continue; const a = i / 18 * 6.2832, [gx, gy, gz] = P(a, R, 0); mb.box(gx - 1.1, gy - 2.9, gz - 0.9, gx + 1.1, gy - 0.6, gz + 0.9, i % 3 ? [200, 196, 190, K.FACADE] : [176, 40, 36, K.FACADE], { top: [90, 90, 96, 255] }); }
        break;
      }
      case 'stadium': {
        const { cx, cz, rx, rz, segs, gates } = st, cc = [122, 118, 110, 255], seat = [[70, 90, 130, 255], [120, 40, 40, 255], [90, 90, 92, 255]];
        for (let i = 0; i < segs; i++) {
          if (gates.some((g) => i === g || i === (g + segs - 1) % segs)) { const a = (i + 0.5) / segs * 6.2832; if (gates.includes(i)) { const gx = cx + Math.cos(a - 3.14 / segs) * rx, gz = cz + Math.sin(a - 3.14 / segs) * rz; mb.box(gx - 0.5, 0, gz - 0.5, gx + 0.5, 9, gz + 0.5, cc); } continue; }
          const a0 = i / segs * 6.2832, a1 = (i + 1) / segs * 6.2832;
          for (let k = 0; k < 4; k++) {
            const f0 = 0.6 + k * 0.1, f1 = f0 + 0.1, y0 = 0, y1 = 2.5 + k * 3.2;
            const Pt = (a, f, y) => [cx + Math.cos(a) * rx * f, y, cz + Math.sin(a) * rz * f];
            K.hexa(mb, [Pt(a0, f0, y0), Pt(a1, f0, y0), Pt(a1, f1, y0), Pt(a0, f1, y0), Pt(a0, f0, y1), Pt(a1, f0, y1), Pt(a1, f1, y1), Pt(a0, f1, y1)], cc, { top: seat[(i + k) % 3], bottom: false });
          }
          if (r() < 0.35) { const a = (a0 + a1) / 2, kx = cx + Math.cos(a) * rx * 0.8, kz = cz + Math.sin(a) * rz * 0.8; mb.box(kx - 2.5, 0, kz - 2.5, kx + 2.5, 6 + r() * 8, kz + 2.5, [...K.PAL.kudzu[(r() * 4) | 0], 255]); }
        }
        for (const [ax, az] of [[-0.82, -0.62], [0.82, -0.62], [-0.82, 0.62], [0.82, 0.62]]) { const x = cx + ax * rx, z = cz + az * rz; mb.box(x - 0.5, 0, z - 0.5, x + 0.5, 30, z + 0.5, [80, 80, 84, 255]); mb.box(x - 2.5, 30, z - 0.8, x + 2.5, 33, z + 0.8, [60, 60, 64, 255]); mb.box(x - 2.3, 30.3, z + 0.8, x + 2.3, 32.7, z + 0.9, r() < 0.5 ? [255, 250, 220, K.GLOW] : [40, 40, 40, 255]); }
        mb.box(cx - 9, 14, cz - rz * 0.99, cx + 9, 22, cz - rz * 0.95, [30, 32, 34, 255]); mb.box(cx - 8, 15, cz - rz * 0.95, cx + 8, 21, cz - rz * 0.945, [255, 120, 40, K.GLOW]);
        break;
      }
      case 'skeleton': {
        const { x0, z0, x1, z1, floors, cols } = st, conc = [134, 130, 122, 255];
        for (let k = 1; k <= floors; k++) { const y = k * 3.6; mb.box(x0, y - 0.3, z0, x1, y, z1, conc, { top: k === floors ? [110, 106, 100, 255] : conc }); }
        for (const [x, z] of cols) mb.box(x - 0.4, 0, z - 0.4, x + 0.4, floors * 3.6, z + 0.4, conc, { bottom: false });
        for (let k = 0; k < 6; k++) { const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0); K.beam(mb, [x, floors * 3.6, z], [x + 1, floors * 3.6 + 2 + r() * 3, z + 0.5], 0.04, [120, 70, 40, 255]); }
        break;
      }
      case 'crane': {
        const { x, z, h, rot } = st, y = [220, 170, 30, 255], ux = Math.cos(rot), uz = Math.sin(rot);
        mb.box(x - 1, 0, z - 1, x + 1, h, z + 1, y, { bottom: false }); for (let k = 2; k < h; k += 3) K.beam(mb, [x - 1, k, z - 1.02], [x + 1, k + 3, z - 1.02], 0.06, [60, 50, 20, 255]);
        K.obox(mb, x + ux * 14, z + uz * 14, ux, uz, 22, 0.7, h, h + 1.6, y); K.obox(mb, x - ux * 6, z - uz * 6, ux, uz, 3, 1.4, h - 1.5, h + 1.4, [90, 90, 94, 255]);
        mb.box(x - 1.2, h - 2.2, z - 1.2, x + 1.2, h, z + 1.2, [60, 64, 70, K.FACADE]);
        K.beam(mb, [x + ux * 26, h, z + uz * 26], [x + ux * 26, h - 18, z + uz * 26], 0.04, [30, 30, 30, 255]);
        break;
      }
      case 'watertower': { const { x, z, h } = st; for (const [a, c] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) K.beam(mb, [x + a, 0, z + c], [x + a * 0.6, h - 6, z + c * 0.6], 0.25, [80, 84, 86, 255]); mb.prism(x, z, 4.2, h - 6, h, 10, [170, 172, 168, 255]); mb.cone(x, z, 4.4, h, h + 2.5, 10, [140, 144, 140, 255]); mb.prism(x, z, 0.5, 0, h - 6, 6, [90, 94, 96, 255]); break; }
      case 'canopy': { const { x0, z0, x1, z1, burning } = st; mb.box(x0, 4.6, z0, x1, 5.3, z1, burning ? [50, 40, 36, 255] : [210, 204, 196, 255], { top: [80, 80, 84, 255], bottomCol: burning ? [30, 24, 20, 255] : [255, 246, 220, K.GLOW] }); mb.box(x0 - 0.05, 4.7, z0 - 0.05, x1 + 0.05, 5.2, z1 + 0.05, [200, 30, 24, 255], { top: [80, 80, 84, 255] }); for (const [x, z] of [[x0 + 0.5, z0 + 0.5], [x1 - 0.5, z0 + 0.5], [x0 + 0.5, z1 - 0.5], [x1 - 0.5, z1 - 0.5]]) mb.box(x - 0.25, 0, z - 0.25, x + 0.25, 4.6, z + 0.25, [200, 200, 196, 255]); for (const [x, z] of st.pumps) { mb.box(x - 0.8, 0, z - 0.45, x + 0.8, 0.25, z + 0.45, [150, 150, 146, 255]); mb.box(x - 0.35, 0.25, z - 0.3, x + 0.35, 1.7, z + 0.3, [200, 40, 30, 255]); mb.box(x - 0.3, 1.1, z + 0.3, x + 0.3, 1.5, z + 0.32, [255, 230, 120, K.GLOW]); } break; }
    }
  }
  propMesh(mb, p, r) {
    switch (p.kind) {
      case 'tree': K.tree(mb, p.x, p.z, p.h, p.t, r); if (p.pit) mb.box(p.x - 0.7, 0, p.z - 0.7, p.x + 0.7, 0.12, p.z + 0.7, [60, 46, 36, 255], { bottom: false }); break;
      case 'kudzu': K.kudzuMound(mb, p.x, p.z, p.s, r); break;
      case 'streetlight': K.streetlight(mb, p.x, p.z, p.ax, p.az, p.on); break;
      case 'kit': { const kp = KIT.pieces.get(p.id); if (kp) mergeKit(mb, kp, p.x, 0, p.z, p.face, null); break; }
      case 'signal': K.trafficlight(mb, p.x, p.z, p.ax, p.az, p.reach); break;
      case 'hydrant': K.hydrant(mb, p.x, p.z); break;
      case 'bin': K.trashcan(mb, p.x, p.z, p.tipped); break;
      case 'newsbox': K.newsbox(mb, p.x, p.z, p.rot, p.col); break;
      case 'barricade': K.barricade(mb, p.x, p.z, p.rot); break;
      case 'cone': K.cone(mb, p.x, p.z); break;
      case 'busstop': K.busstop(mb, p.x, p.z, p.rot); break;
      case 'bench': K.bench(mb, p.x, p.z, p.rot); break;
      case 'planter': K.planter(mb, p.x, p.z); break;
      case 'lamp': mb.box(p.x - 0.08, 0, p.z - 0.08, p.x + 0.08, 4, p.z + 0.08, [40, 40, 44, 255]); mb.box(p.x - 0.25, 4, p.z - 0.25, p.x + 0.25, 4.5, p.z + 0.25, [255, 220, 160, K.GLOW]); break;
      case 'trashbags': K.trashbags(mb, p.x, p.z, r); break;
      case 'tires': K.tirepile(mb, p.x, p.z); break;
      case 'mattress': K.mattress(mb, p.x, p.z, p.rot); break;
      case 'cart': K.cart(mb, p.x, p.z, p.rot); break;
      case 'dumpster': K.dumpster(mb, p.x, p.z, p.rot, p.col); break;
      case 'pole': K.powerpole(mb, p.x, p.z, p.ux, p.uz, p.tr); break;
      case 'wires': { const [ax, az] = p.a, [bx, bz] = p.b, vx = -p.uz, vz = p.ux; for (const s of [-1.05, 0, 1.05]) K.wire(mb, [ax - vx * s * 0 + vx * s, 8.62, az + vz * s], [bx + vx * s, 8.62, bz + vz * s], 0.45); break; }
      case 'jersey': K.jersey(mb, p.x, p.z, p.ux, p.uz); break;
      case 'sandbags': K.sandbags(mb, p.x, p.z, p.ux, p.uz, p.len || 2.6); break;
      case 'tent': K.tent(mb, p.x, p.z, p.rot, p.col); break;
      case 'flood': K.floodlight(mb, p.x, p.z, p.rot); break;
      case 'fence': K.fenceRun(mb, p.x0, p.z0, p.x1, p.z1, p.h || 2.2, p.tarp ? [60, 80, 70, 255] : undefined); if (p.wire) K.beam(mb, [p.x0, (p.h || 2.2) + 0.25, p.z0], [p.x1, (p.h || 2.2) + 0.25, p.z1], 0.12, [70, 70, 70, 255]); break;
      case 'ironfence': K.ironfence(mb, p.x0, p.z0, p.x1, p.z1); break;
      case 'hedge': K.hedge(mb, p.x0, p.z0, p.x1, p.z1); break;
      case 'grave': if (p.t) { mb.box(p.x - 0.08, 0, p.z - 0.08, p.x + 0.08, 1.4, p.z + 0.08, [150, 146, 138, 255]); mb.box(p.x - 0.4, 0.9, p.z - 0.08, p.x + 0.4, 1.06, p.z + 0.08, [150, 146, 138, 255]); } else K.obox(mb, p.x, p.z, Math.cos(p.lean), Math.sin(p.lean), 0.38, 0.1, 0, 0.9, [126, 124, 118, 255]); break;
      case 'mausoleum': mb.box(p.x - 1.4, 0, p.z - 1.4, p.x + 1.4, 3, p.z + 1.4, [150, 146, 138, K.FACADE], { top: [110, 106, 100, 255] }); K.gable(mb, p.x - 1.4, p.z - 1.4, p.x + 1.4, p.z + 1.4, 3, 1, true, [120, 116, 110, 255]); break;
      case 'fountain': { mb.prism(p.x, p.z, p.r, 0, 0.6, 12, [140, 136, 128, 255], [30, 40, 44, 255]); mb.prism(p.x, p.z, 0.6, 0.6, 2.2, 8, [150, 146, 138, 255]); mb.prism(p.x, p.z, 1.2, 2.2, 2.5, 8, [150, 146, 138, 255], [30, 40, 44, 255]); break; }
      case 'playground': { const c = [200, 60, 40, 255]; K.beam(mb, [p.x - 3, 0, p.z - 0.8], [p.x - 2.5, 2.6, p.z], 0.08, c); K.beam(mb, [p.x - 3, 0, p.z + 0.8], [p.x - 2.5, 2.6, p.z], 0.08, c); K.beam(mb, [p.x + 3, 0, p.z - 0.8], [p.x + 2.5, 2.6, p.z], 0.08, c); K.beam(mb, [p.x + 3, 0, p.z + 0.8], [p.x + 2.5, 2.6, p.z], 0.08, c); K.beam(mb, [p.x - 2.5, 2.6, p.z], [p.x + 2.5, 2.6, p.z], 0.08, c); for (const s of [-1, 1]) mb.box(p.x + s - 0.35, 0.5, p.z - 0.15, p.x + s + 0.35, 0.58, p.z + 0.15, [30, 30, 30, 255]); break; }
      case 'hoop': K.lbox(mb, p.x, p.z, p.rot, 0, 0, 0.18, 0.18, 0, 3.4, [90, 90, 95, 255]); K.lbox(mb, p.x, p.z, p.rot, 0, 0.35, 1.8, 0.08, 2.8, 3.9, [226, 226, 226, 255]); K.lbox(mb, p.x, p.z, p.rot, 0, 0.7, 0.5, 0.5, 3.05, 3.1, [230, 90, 30, 255]); break;
      case 'polesign': K.polesign(mb, p.x, p.z, p.rot, p.h, p.col); break;
      case 'gondola': K.obox(mb, p.x, p.z, Math.cos(p.rot), Math.sin(p.rot), 1.1, 0.9, 0, 2.2, [170, 40, 36, 255], { top: [70, 70, 74, 255] }); break;
      case 'car': { const vp = vehiclePiece(p); if (vp) { mergeKitA(mb, vp, p.x, p.y || 0, p.z, p.rot, vp.id === 'car_sedan' ? p.col : null); if (p.kudzu) mb.cone(p.x, p.z, 2.4, 0, 2.2, 7, [44, 84, 36, 255]); break; } K.car(mb, { ...p, kind: p.kind2 || 'sedan' }); if (p.kudzu) mb.cone(p.x, p.z, 2.4, 0, 2.2, 7, [44, 84, 36, 255]); break; }
      case 'heli': { const hp = KIT.pieces.get('heli_crashed'); if (hp) { mergeKitA(mb, hp, p.x, 0, p.z, p.rot, null); break; } K.heli(mb, { ...p, y: 0.2 }); break; }
      case 'kitv': { const kp = KIT.pieces.get(p.id); if (kp) mergeKitA(mb, kp, p.x, p.y || 0, p.z, p.rot, null); break; }
      case 'container': K.container(mb, p.x, p.z, p.rot, p.col); if (p.stack) K.container(mb, p.x, p.z, p.rot + 0.05, K.PAL.car[(r() * 9) | 0].slice(0, 3)); break;
      case 'boxcar': K.boxcar(mb, p.x, p.z, 1, 0, p.col, p.len); break;
      case 'tankercar': K.tanker(mb, p.x, p.z, 1, 0, p.col, p.len - 1); break;
      case 'flatcar': K.flatcar(mb, p.x, p.z, 1, 0, p.len); if (r() < 0.7) K.container(mb, p.x, p.z, 0, [[150, 60, 40], [40, 90, 120], [60, 110, 70]][(r() * 3) | 0]); break;
      case 'hopper': K.obox(mb, p.x, p.z, 1, 0, p.len / 2, 1.5, 1.0, 3.8, [...p.col, 255], { top: [40, 30, 24, 255] }); K.obox(mb, p.x, p.z, 1, 0, p.len / 2 - 0.4, 1.2, 0.3, 1.0, [30, 30, 30, 255]); break;
      case 'tank': K.tank(mb, p.x, p.z, p.rad, p.h, p.col, p.blown); break;
      case 'pipe': K.hcyl(mb, p.x0, p.z0, p.x1, p.z1, 1.1, 0.35, 6, [130, 126, 120, 255], false); break;
      case 'furn': K.furniture(mb, p.f, p.x, p.z, p.rot, r); break;
    }
  }
}
