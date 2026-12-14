// DEADLINE model viewer: every .dzm in game/assets/models (riders, the dead, sheet characters, weapons, the city kit,
// objects, anything new), drawn by the game's own Renderer
// (same shaders, same quality tiers, same night light). Game modules are imported read-only.
import { Renderer, MeshBuilder, loadDZM, TIERS } from '../../game/src/engine.js';
import { CAST, ENEMIES, SKINS, WEAPONS, CARDS, MACHINES } from '../../game/src/data.js';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const BASE = '../../game/assets/models/';
// tools/package.py stamps shipped pages with <meta name="dz-build"> and lists every model file in BUILD.json;
// from the project folder the dev server's directory listing is read live instead, so new models just appear.
const SHIPPED = !!document.querySelector('meta[name="dz-build"]');
async function catalog() {
  if (SHIPPED) {
    try { const b = await (await fetch('../../BUILD.json', { cache: 'no-store' })).json(); if (Array.isArray(b.modelFiles)) return new Set(b.modelFiles.map((f) => f.replace(/^game\/assets\/models\//, '').replace(/^game\/assets\//, '../'))); } catch (e) { /* fall through */ }
    return null;
  }
  const out = new Set();
  const walk = async (dir, depth) => {
    let html; try { const r = await fetch(BASE + dir, { cache: 'no-store' }); if (!r.ok) return; html = await r.text(); } catch (e) { return; }
    const subs = [];
    for (const m of html.matchAll(/href="([^"?#]+)"/g)) {
      const h = decodeURIComponent(m[1]); if (/^(\.|\/|[a-z]+:)/i.test(h)) continue;
      if (h.endsWith('/')) { if (depth < 3) subs.push(dir + h); } else if (/\.(dzm|json)$/i.test(h)) out.add(dir + h);
    }
    await Promise.all(subs.map((d) => walk(d, depth + 1)));
  };
  await Promise.all([walk('', 0), walk('../cosmetics/', 2)]);           // the fits team's accessories live next door
  return out.size ? out : null;
}
const getJSON = async (rel, cat) => { if (cat && !cat.has(rel)) return null; try { const r = await fetch(BASE + rel, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch (e) { return null; } };
const title = (s) => s.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).toUpperCase();
const SHIRTS = [[.5, .1, .1], [.15, .2, .35], [.3, .3, .3], [.55, .5, .4], [.2, .35, .2], [.6, .45, .1], [.35, .15, .35], [.75, .75, .7], [.1, .1, .12]]; // game.js
const DEAD_NAME = { walker: 'WALKER', runner: 'RUNNER', brute: 'BRUTE', bloater: 'BLOATER', nosfer: 'NOSFERATU', count: 'THE COUNT' };
const FRAME_ORDER = ['idle', 'walkA', 'walkB', 'walk', 'attack'];
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* fine */ } } };

// ---------------------------------------------------------------- the registry
const zf = (id) => ({ idle: BASE + id + '_idle.dzm', walkA: BASE + id + '_walkA.dzm', walkB: BASE + id + '_walkB.dzm' });
const models = [
  ...CAST.map((c) => ({ id: c.id, name: c.nick, sub: `${c.name} · ${c.hood}`, group: 'crew', frames: zf(c.id), cast: c })),
  ...Object.keys(ENEMIES).map((k) => ({ id: k, name: DEAD_NAME[k] || k.toUpperCase(), sub: `zombie mesh × ${ENEMIES[k].scale}${ENEMIES[k].wide ? ' · wide ×' + ENEMIES[k].wide : ''}`, group: 'dead', frames: zf('zombie'), dead: k })),
];
function resolve(p) {
  if (/^(https?:|\/|\.\.?\/)/.test(p)) return p;
  if (p.startsWith('game/')) return '../../' + p;
  if (p.startsWith('assets/')) return '../../game/' + p;
  if (p.startsWith('models/')) return '../../game/assets/' + p;
  if (p.startsWith('chars/')) return BASE + p;
  return BASE + 'chars/' + p;
}
const frameKey = (k) => { const l = String(k).toLowerCase().replace(/[^a-z0-9]/g, ''); return { walka: 'walkA', walkb: 'walkB', idle: 'idle', walk: 'walk', attack: 'attack', atk: 'attack' }[l] || k; };
async function loadChars(cat) {
  const j = await getJSON('chars/manifest.json', cat);
  if (!j) return null;
  const RO = await import('../../game/src/roster.js').catch(() => null);           // the lore team's names, factions, bios
  const list = Array.isArray(j) ? j : (j.chars || j.characters || j.models || j.entries || j.items || []);
  const taken = new Set(models.map((m) => m.id));
  return list.map((e, i) => {
    if (typeof e === 'string') e = { id: e.replace(/\.dzm$/, ''), file: e };
    let id = String(e.id || e.slug || e.name || 'char' + i).toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    if (taken.has(id)) id = 'c-' + id; taken.add(id);
    const fr = {}, put = (k, p) => { if (p && typeof p === 'string') fr[frameKey(k)] = resolve(p); };
    const src = e.frames || e.files || e.anims || e.animations;
    if (Array.isArray(src)) src.forEach((p, k) => { const f = typeof p === 'string' ? p : (p.file || p.path || p.url); const nm = (typeof p === 'object' && (p.name || p.frame || p.anim)) || (String(f).match(/_([a-z]+[ab]?)\.dzm$/i) || [])[1] || 'f' + k; put(nm, f); });
    else if (src && typeof src === 'object') for (const [k, v] of Object.entries(src)) put(k, typeof v === 'string' ? v : (v && (v.file || v.path || v.url)));
    for (const k of ['idle', 'walkA', 'walkB', 'walk', 'attack']) if (typeof e[k] === 'string') put(k, e[k]);
    if (!fr.idle && (e.file || e.dzm || e.mesh)) put('idle', e.file || e.dzm || e.mesh);
    if (!Object.keys(fr).length) for (const k of ['idle', 'walkA', 'walkB', 'attack']) fr[k] = BASE + 'chars/' + `${id}_${k}.dzm`;
    if (!fr.idle) fr.idle = Object.values(fr)[0];
    const r = RO && RO.ROSTER_BY_ID ? RO.ROSTER_BY_ID[e.id] : null, fac = r && RO.FACTIONS ? RO.FACTIONS[r.faction] : null;
    const group = fac ? fac.short || fac.name : String(e.group || e.row || e.category || e.kind || e.type || e.role || 'characters');
    const name = r ? r.nick || r.name : e.name || e.label || e.title || title(String(e.id || id));
    const sub = r ? [r.name, r.title, r.district].filter(Boolean).join(' · ') : e.subtitle || e.desc || e.description || group;
    return { id, name: String(name).toUpperCase(), sub, group: 'chars', cgroup: group, frames: fr, meta: e, roster: r };
  });
}

// gear that comes from perk cards rather than the gun list (ids as the arsenal team names the models)
const GEAR_CARD = { frag: 'frags', molotov: 'molly', mine: 'mines', drone: 'pigeon' };
const GEAR_OTHER = { bat: { name: 'Colony Bat', sub: 'Night Lord · the bats that fly with you' } };
// every other .dzm: weapons (in hand + display), the world kit (from its manifest), objects, anything new
async function loadProps(cat, chars) {
  const claimed = new Set();
  for (const m of [...models, ...(chars || [])]) for (const u of Object.values(m.frames)) claimed.add(u.replace(BASE, ''));
  const out = [];
  const [wm, km, om] = await Promise.all([getJSON('weapons/manifest.json', cat), getJSON('world/manifest.json', cat), getJSON('objects/manifest.json', cat)]);
  const listOf = (j) => (j ? (Array.isArray(j) ? j : j.pieces || j.items || j.weapons || j.objects || j.models || []) : []);
  const fromManifest = (j, folder, group) => {
    for (const e of listOf(j)) {
      const f = e.file || e.dzm || e.mesh; if (!f) continue;
      const rel = /^(world|weapons|objects|chars)\//.test(f) ? f : folder + '/' + f;
      if (cat && !cat.has(rel)) continue;
      claimed.add(rel);
      const id = String(e.id || rel.replace(/^.*\//, '').replace(/\.dzm$/, ''));
      out.push({ id: ({ world: 'k', objects: 'o' }[group] || 'x') + '-' + id, name: String(e.name || title(id)).toUpperCase(), sub: [e.category, e.district].filter(Boolean).join(' · ') || group, group, prop: true, frames: { idle: BASE + rel }, meta: e });
    }
  };
  fromManifest(km, 'world', 'world'); fromManifest(om, 'objects', 'objects');
  const files = [...(cat || [])].filter((f) => f.endsWith('.dzm') && !claimed.has(f)).sort();
  // weapons: <id>.dzm is the one the rider holds, <id>_display.dzm the shop-shelf version
  const wmeta = Object.fromEntries(listOf(wm).map((e) => [String(e.id || ''), e]));
  const wids = [...new Set(files.filter((f) => f.startsWith('weapons/')).map((f) => f.slice(8).replace(/(_display)?\.dzm$/, '')))];
  for (const id of wids) {
    const hand = files.includes(`weapons/${id}.dzm`) ? BASE + `weapons/${id}.dzm` : null, disp = files.includes(`weapons/${id}_display.dzm`) ? BASE + `weapons/${id}_display.dzm` : null;
    const w = WEAPONS[id], e = wmeta[id] || {}, card = CARDS.find((c) => c.id === GEAR_CARD[id]);
    const gear = card ? { name: card.name, sub: 'perk card · ' + card.desc } : GEAR_OTHER[id] || { name: title(id), sub: e.desc || e.kind || 'gear' };
    out.push({ id: 'w-' + id, name: String(e.name || (w ? w.name : gear.name)).toUpperCase(), sub: w ? `${w.dmg} dmg × ${w.pellets} · ${w.rate}/s · mag ${w.mag}` : gear.sub,
      group: 'weapons', prop: true, weapon: w || null, views: { display: disp, hand }, frames: { idle: (st.wview === 'hand' ? hand : disp) || hand || disp }, meta: e });
    if (hand) claimed.add(`weapons/${id}.dzm`); if (disp) claimed.add(`weapons/${id}_display.dzm`);
  }
  for (const f of files) {
    if (claimed.has(f)) continue;
    const id = f.replace(/^.*\//, '').replace(/\.dzm$/, '');
    if (f.startsWith('../cosmetics/')) { out.push({ id: 'a-' + id, name: title(id), sub: 'accessory · worn over a fit', group: 'accessories', prop: true, frames: { idle: BASE + f } }); continue; }
    const folder = f.includes('/') ? f.split('/')[0] : 'other', mach = id.startsWith('mach_') && MACHINES ? MACHINES.find((q) => q.id === id.slice(5)) : null;
    out.push({ id: 'o-' + f.replace(/\.dzm$/, '').replace(/[^a-z0-9_-]+/gi, '-'), name: mach ? mach.name : title(id), sub: mach ? `perk machine · $${fmt(mach.cost)} · ${mach.desc}` : folder, group: folder === 'world' ? 'world' : folder === 'objects' ? 'objects' : 'other', prop: true, frames: { idle: BASE + f } });
  }
  return out;
}

// ---------------------------------------------------------------- mesh data (shared) and per-renderer meshes
const dataCache = new Map();
const getData = (url) => { if (!dataCache.has(url)) dataCache.set(url, loadDZM(url).then((d) => ({ ...d, stats: statsOf(d) })).catch(() => null)); return dataCache.get(url); };
function statsOf(d) {
  let x0 = 1e9, x1 = -1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; const P = d.pos, s = d.scale;
  for (let i = 0; i < d.n; i++) { const x = P[i * 3] * s, y = P[i * 3 + 1] * s, z = P[i * 3 + 2] * s; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const pal = new Map(), mats = new Set();
  for (let t = 0; t < d.n; t += 3) { const o = t * 4, key = (d.col[o] >> 4) << 8 | (d.col[o + 1] >> 4) << 4 | (d.col[o + 2] >> 4); pal.set(key, (pal.get(key) || 0) + 1); mats.add(d.col[o + 3]); }
  const top = [...pal.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => ({ c: [(k >> 8 & 15) * 17, (k >> 4 & 15) * 17, (k & 15) * 17], n }));
  return { tris: d.n / 3, verts: d.n, bytes: 12 + d.n * 6 + (d.n * 6 % 4) + d.n * 4, h: y1, w: x1 - x0, depth: z1 - z0, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, pal: top, mats: [...mats].sort((a, b) => b - a) };
}
function stage(R) {
  const S = { mesh: new Map() };
  let mb = new MeshBuilder();
  mb.prism(0, 0, 9, -0.06, 0, 28, [44, 33, 30], [36, 27, 25]);
  mb.box(-9, 0, -3.6, 9, 0.14, -2.2, [88, 80, 74]); mb.box(-9, 0, -2.3, 9, 0.17, -2.15, [118, 108, 98]);
  for (let i = 0; i < 6; i++) mb.box(-3.1 + i * 1.15, 0, 2.3, -2.5 + i * 1.15, 0.012, 4.8, [146, 136, 118]);
  mb.box(-9, 0, -5.2, 9, 13, -3.6, [104, 44, 38, 200]);                                     // a facade: the shader lights its windows
  mb.box(-5.6, 0.14, -3.5, -3.8, 1.35, -2.5, [38, 58, 44]); mb.box(-5.7, 1.35, -3.55, -3.7, 1.45, -2.45, [28, 42, 32]); // dumpster
  S.ground = R.addMesh(mb.data());
  mb = new MeshBuilder(); mb.box(-20, -0.08, -20, 20, 0, 20, [40, 31, 29]);                   // a city lot, scaled to the model
  S.slab = R.addMesh(mb.data());                                                             // plain, for small things
  for (let i = -3; i <= 3; i++) { mb.box(-20, 0, i * 6 + 2.94, 20, 0.004, i * 6 + 3.06, [50, 39, 35]); mb.box(i * 6 + 2.94, 0, -20, i * 6 + 3.06, 0.004, 20, [50, 39, 35]); }
  S.lot = R.addMesh(mb.data());                                                              // with slab seams, for buildings
  mb = new MeshBuilder(); mb.prism(0, 0, 0.36, 0, 0.9, 8, [70, 48, 36], [20, 10, 6]); mb.prism(0, 0, 0.3, 0.9, 0.95, 8, [255, 120, 30, 150]); S.barrel = R.addMesh(mb.data()); // main.js firebarrel
  mb = new MeshBuilder(); for (const y of [1, 1.5, 2, 2.5]) mb.box(-60, y - 0.03, -1.04, 60, y + 0.03, -1, y === 2 ? [255, 204, 51, 150] : [200, 120, 60, 150]); S.ruler = R.addMesh(mb.data());
  return S;
}
const sizeOf = (s) => (s ? Math.max(s.h, s.w, s.depth) : 2);
const radiusOf = (s) => (s ? Math.max(0.12, 0.5 * Math.hypot(s.w, s.h, s.depth)) : 1);
// props stand on an open street lot (fades into the fog, no stage edge); people on the stage with its facade
function ground(R, S, size) { const k = Math.max(1, size * 0.3); R.inst(size < 7 ? S.slab : S.lot, 0, 0, 0, 0, k, 1, k); }
// small things get a long lens so the camera never crosses the 1 m near plane; big things a wide one
const lensFor = (r) => Math.min(34, Math.max(8, 2 * Math.asin(Math.min(0.5, r / 3)) * 180 / Math.PI));
// a renderer's GPU mesh for a url: null while it loads (or if it is missing), never built twice
function meshFor(R, S, url) {
  S.pend = S.pend || new Map();
  if (!url) return Promise.resolve(null);
  if (!S.pend.has(url)) { S.mesh.set(url, null); S.pend.set(url, getData(url).then((d) => { const m = d ? R.addMesh(d) : null; S.mesh.set(url, m); return m; })); }
  return S.pend.get(url);
}

// ---------------------------------------------------------------- lights and env, as main.js lights the city
const LIGHTS = {
  fire: { amb: [0.36, 0.29, 0.28], sun: [0.46, 0.3, 0.27], fog: [0.17, 0.07, 0.065], barrel: 1 },          // main.js's city night
  moon: { amb: [0.3, 0.22, 0.22], sun: [0.7, 0.22, 0.17], fog: [0.24, 0.06, 0.05], rim: 1 },               // the blood moon, in rim and fog
  torch: { amb: [0.2, 0.11, 0.1], sun: [0.22, 0.1, 0.07], fog: [0.1, 0.035, 0.03], spot: 1 },
  flat: { amb: [0.8, 0.78, 0.76], sun: [0.42, 0.42, 0.42], fog: [0.15, 0.14, 0.14] },
};
const BARREL = [2.4, -1.5];
function lightScene(R, L, t, cam, focus, size = 2) {
  const flick = 0.75 + 0.25 * Math.sin(t * 13) * Math.sin(t * 7.3 + 2), big = size > 7, k = big ? size / 5 : 1;
  if (L.barrel) {
    if (big) R.light(size * 0.25, size * 0.2, size * 0.7, size * 1.3, 1.0, 0.45, 0.12, 1.5 * flick);        // a street fire in front of it
    else {
      R.light(BARREL[0], 1.8, BARREL[1], 9, 1.0, 0.45, 0.12, 1.6 * flick);
      for (let j = 0; j < 2; j++) if (Math.random() < 0.6) R.pt(BARREL[0] + (Math.random() - 0.5) * 0.4, 1.0 + Math.random() * 0.7, BARREL[1] + (Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.3, 1, 0.45 + Math.random() * 0.3, 0.1, 1, true);
    }
    R.light(-7 * k, 5 * k, -3.2 * k, 11 * k, 1.0, 0.55, 0.25, 0.9);                              // a living streetlight
  }
  if (L.rim) { R.light(-2.5 * k, 3 * k, -2.8 * k, 8 * k, 1, 0.1, 0.12, 2.4); R.light(3 * k, 6 * k, 4 * k, 12 * k, 0.6, 0.1, 0.1, 0.6); }
  if (!L.spot) R.light(focus[0], 2.2 * k, focus[2], 6 * k, 0.9, 0.75, 0.6, 0.55);           // the player's lantern
  const dx = focus[0] - cam[0], dz = focus[2] - cam[2], dl = Math.hypot(dx, dz) || 1;
  return {
    amb: L.amb, sunDir: norm([0.45, -1, 0.25]), sunCol: L.sun, fog: L.fog, focus: [focus[0], 1000, focus[2]], fogR: Math.max(64, size * 3), time: t,
    spot: [cam[0], 1.4 * k, cam[2], 0.9], spotDir: [dx / dl, dz / dl, 24 * k, L.spot ? 1.6 : 0],
  };
}

// one model instance, drawn exactly as main.js draws riders and the horde
function drawOne(R, m, mesh, x, z, yaw, o = {}) {
  if (!mesh) return 1;
  if (m.dead) {
    const d = ENEMIES[m.dead], sc = d.scale, lunge = o.lunge || 0, ox = Math.cos(yaw) * lunge, oz = Math.sin(yaw) * lunge;
    if (d.vamp) R.inst(mesh, x + ox, 0, z + oz, yaw, sc, sc, sc, 0, d.tint[0], d.tint[1], d.tint[2], 0.82, 0);
    else { const sh = d.tint || SHIRTS[o.shirt || 0]; R.inst(mesh, x + ox, 0, z + oz, yaw, sc * (d.wide || 1), sc, sc * (d.wide || 1), 0, sh[0], sh[1], sh[2], 0, 1, 0.5); }
    if (d.vamp) R.pt(x + ox + Math.cos(yaw) * 0.15 * sc, 1.62 * sc, z + oz + Math.sin(yaw) * 0.15 * sc, 0.12 * sc, 1, 0.05, 0.05, 1, true);
    R.pt(x, 0.04, z, -d.r * 1.6 * 1.3, 0, 0, 0, 0.45);
    return sc;
  }
  if (m.prop) {
    const s = m.stats || { cx: 0, cz: 0, w: 1, depth: 1, h: 1 }, c = Math.cos(yaw), sn = Math.sin(yaw), g = o.g || 1;
    R.inst(mesh, x - (s.cx * c - s.cz * sn) * g, 0, z - (s.cx * sn + s.cz * c) * g, yaw, g, g, g);
    if (sizeOf(s) * g < 7) R.pt(x, 0.02, z, -Math.max(0.25, Math.max(s.w, s.depth) * 0.75 * g), 0, 0, 0, 0.4);
    return 1;
  }
  if (m.cast) R.inst(mesh, x, 0, z, yaw, 1, 1, 1, 0, o.lord ? 0.35 : 0, 0, o.lord ? 0.05 : 0, o.lord ? 0.55 : 0, o.fit || 0);
  else R.inst(mesh, x, 0, z, yaw);
  R.pt(x, 0.04, z, -0.9 * 1.3, 0, 0, 0, 0.45);
  return 1;
}

// ---------------------------------------------------------------- state
const st = Object.assign({ play: 'idle', cam: 'spin', light: 'fire', res: 'high', scan: true, lord: false, fit: 0, shirt: 0, wview: 'display' }, store.get('deadline_models', {}));
let R, S, cur = null, frames = [], stepI = 0, yawUser = 0, pitch = 0.2, zoom = 1, panX = 0, spin = 0, phase = 0, atkT = 0, last = performance.now(), t = 0;
const saveSt = () => store.set('deadline_models', { play: st.play, cam: st.cam, light: st.light, res: st.res, scan: st.scan, lord: st.lord, fit: st.fit, shirt: st.shirt, wview: st.wview });

function frameNow(dt) {
  const f = cur.frames, has = (k) => !!f[k] && !cur.missing?.has(k);
  if (st.play === 'step') return frames[stepI % frames.length] || 'idle';
  if (st.play === 'walk') {
    phase += dt * 9; const s = Math.sin(phase);
    if (has('walkA') && has('walkB')) return s > 0.35 ? 'walkA' : s < -0.35 ? 'walkB' : 'idle';
    if (has('walk')) return s > 0 ? 'walk' : 'idle';
    return 'idle';
  }
  if (st.play === 'attack') {
    atkT = (atkT + dt) % 1.4;
    if (has('attack')) return atkT > 0.6 && atkT < 0.95 ? 'attack' : 'idle';
    if (cur.dead && has('walkA')) return atkT < 0.55 ? 'walkA' : 'idle';    // the game's lunge
    return 'idle';
  }
  return 'idle';
}
const lineupSet = () => models.filter((m) => m.group === cur.group && (m.group !== 'chars' || m.cgroup === cur.cgroup));

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt;
  if (!cur || document.hidden) return;
  const fname = frameNow(dt), lunge = st.play === 'attack' && cur.dead && !cur.frames.attack && atkT < 0.55 ? 0.25 * (atkT / 0.55) : 0;
  const L = LIGHTS[st.light], c = R.canvas, asp = c.clientWidth / Math.max(1, c.clientHeight);
  let eye, tgt, fov = 30, focus = [0, 0, 0];
  const stats = cur.stats || { h: 1.8, w: 0.8 }, sc = cur.dead ? ENEMIES[cur.dead].scale : 1, H = Math.max(0.6, stats.h * sc);
  if (st.cam === 'lineup') {
    // rows of at most 12; giant props (the city kit) are shrunk together so any group fits the 400 m far plane,
    // and the labels keep their true sizes. Props turn broadside with a slight three-quarter angle.
    const props = !!cur.prop, set = props ? lineupSet().sort((a, b) => (a.stats ? a.stats.h : 0) - (b.stats ? b.stats.h : 0)) : lineupSet(), n = set.length;
    const sc = (m) => (m.dead ? ENEMIES[m.dead].scale : 1);
    const W = (m) => (m.stats ? (props ? Math.hypot(m.stats.w, m.stats.depth) : m.stats.w * sc(m) * (m.dead ? ENEMIES[m.dead].wide || 1 : 1)) : props ? 1 : 0.8);
    const Hh = (m) => (m.stats ? m.stats.h * sc(m) : props ? 0.5 : 1.8);
    const sp = props ? Math.max(0.25, ...set.map(W)) * 1.12 : Math.max(1.25, ...set.map((m) => W(m) + 0.45));
    const cols = props ? Math.min(n, Math.max(6, Math.ceil(Math.sqrt(n * 2.5)))) : Math.min(n, 12), rows = Math.ceil(n / cols), spz = props ? sp : 1.9;
    const maxH = props ? Math.max(0.1, ...set.map(Hh)) : Math.max(2.1, ...set.map(Hh));
    const E = Math.max(cols * sp, rows * spz, maxH * 1.4), g = props && E > 70 ? 70 / E : 1;
    const half = (cols - 1) * sp / 2 * g, back = (rows - 1) * spz * g, H = maxH * g;
    if (props) { fov = Math.min(45, lensFor(Math.hypot(half + sp * g / 2, H, back / 2)) * 1.25); ground(R, S, Math.max(E * g, 4)); }
    else { R.inst(S.ground, 0, 0, 0, 0); if (rows === 1) R.inst(S.ruler, 0, 0, 0, 0); }
    const pos = [];
    for (let i = 0; i < n; i++) {
      const m = set[i], row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols);
      const x = (-(inRow - 1) / 2 + (i % cols)) * sp * g, z = -row * spz * g; pos.push([m, x, z]);
      const fk = m === cur ? fname : (st.play === 'walk' ? (Math.sin(phase + i) > 0.35 ? 'walkA' : Math.sin(phase + i) < -0.35 ? 'walkB' : 'idle') : 'idle');
      const url = m.frames[fk] || m.frames.idle, mesh = S.mesh.get(url);
      if (mesh === undefined) meshFor(R, S, url).then(() => { if (!m.stats) getData(m.frames.idle).then((d) => { if (d) m.stats = d.stats; }); });
      const yaw = props ? (m.stats && m.stats.depth > m.stats.w ? Math.PI / 2 : 0) - 0.4 + yawUser : Math.PI / 2 + yawUser;
      drawOne(R, m, mesh, x, z, yaw, { fit: st.fit, lord: st.lord, shirt: st.shirt, g });
    }
    const lift = props ? 0.5 : rows > 1 ? 0.32 : 0.08, vfov = fov * Math.PI / 180, pad = props ? H * 0.12 + sp * g * 0.2 : 0.4;
    const fitH = (H * 0.62 + back * 0.5 * Math.sin(lift) + pad) / Math.tan(vfov / 2), fitW = (half + sp * g * 0.7) / (Math.tan(vfov / 2) * asp);
    const dist = Math.max(1.4 + H, Math.min(385 - back, Math.max(fitH, fitW) / zoom));
    tgt = [panX, H * 0.48, -back / 2]; eye = [panX, H * 0.48 + Math.sin(lift) * dist, -back / 2 + Math.cos(lift) * dist]; focus = [panX, 0, -back / 2];
    R.setCamera(eye, tgt, fov); R.render(lightScene(R, L, t, eye, focus, props ? Math.max(E * g, 2) : 2)); overlayLineup(pos, maxH, props, rows);
  } else {
    let yaw = Math.PI / 2 + yawUser;
    if (st.cam === 'spin') { spin += dt * 0.6; yaw += spin; } else if (st.cam === 'side') yaw = Math.PI + yawUser; else if (st.cam === 'back') yaw = -Math.PI / 2 + yawUser;
    const url = cur.frames[fname] || cur.frames.idle, mesh = S.mesh.get(url);
    if (mesh === undefined) meshFor(R, S, url);
    drawOne(R, cur, mesh, 0, 0, yaw, { fit: st.fit, lord: st.lord, shirt: st.shirt, lunge });
    const size = cur.prop ? sizeOf(cur.stats) : 2;
    if (cur.prop) ground(R, S, size); else R.inst(S.ground, 0, 0, 0, 0);
    if (size < 7) R.inst(S.barrel, BARREL[0], 0, BARREL[1], 0);
    if (cur.prop) {
      const s = cur.stats || { h: 1 }, r = radiusOf(cur.stats);
      if (st.cam === 'game') { fov = 42; const k = Math.max(1, size / 6) / zoom; tgt = [0, 0, 0]; eye = [0, 19 * k, 16 * k]; }
      else { fov = lensFor(r); const vfov = fov * Math.PI / 180, dist = Math.min(390 - r, Math.max(1.2 + r, r / Math.sin(vfov / 2) * 1.05 / zoom * Math.max(1, 0.9 / asp))); tgt = [0, s.h * 0.5, 0]; eye = [0, s.h * 0.5 + Math.sin(pitch) * dist, Math.cos(pitch) * dist]; }
    } else if (st.cam === 'game') { fov = 42; const k = 1 / zoom; tgt = [0, 0, 0]; eye = [0, 19 * k, 16 * k]; }
    else { const vfov = fov * Math.PI / 180, dist = (H * 0.62 + 0.35) / Math.tan(vfov / 2) / zoom * Math.max(1, 0.9 / asp); tgt = [0, H * 0.52, 0]; eye = [0, H * 0.52 + Math.sin(pitch) * dist, Math.cos(pitch) * dist]; }
    R.setCamera(eye, tgt, fov); R.render(lightScene(R, L, t, eye, focus, size)); clearOverlay();
  }
  $('#h-frame').textContent = st.cam === 'lineup' ? `LINEUP · ${lineupSet().length} · ${fname.toUpperCase()}` : `FRAME · ${fname.toUpperCase()}${lunge ? ' + LUNGE' : ''}`;
}
const ov = $('#ov'), octx = ov.getContext('2d');
function fitOverlay() { const d = Math.min(devicePixelRatio || 1, 2), w = ov.clientWidth, h = ov.clientHeight; if (ov.width !== Math.round(w * d)) { ov.width = Math.round(w * d); ov.height = Math.round(h * d); } octx.setTransform(d, 0, 0, d, 0, 0); return [w, h]; }
function clearOverlay() { const [w, h] = fitOverlay(); octx.clearRect(0, 0, w, h); }
function overlayLineup(pos, maxH, props = false, rows = 1) {
  const [w, h] = fitOverlay(); octx.clearRect(0, 0, w, h); octx.textAlign = 'center'; octx.lineJoin = 'round';
  // place labels like a map does: the selected model first, then each where it fits (two tiers), skip the rest
  const placed = [], order = pos.map((q, i) => [q, i]).sort((a, b) => (b[0][0] === cur) - (a[0][0] === cur) || a[1] - b[1]);
  for (const [[m, x, z], i] of order) {
    const p0 = R.project(x, -0.12, z + 0.4); if (!p0) continue;
    const hh = m.stats ? (props ? Math.max(m.stats.w, m.stats.depth, m.stats.h) : m.stats.h * (m.dead ? ENEMIES[m.dead].scale : 1)) : 0;
    octx.font = '13px Impact, "Arial Black", sans-serif'; const tw = Math.max(octx.measureText(m.name).width, 40) + 8;
    let p = null;
    for (const dy of [0, 30, -48]) {
      const r = [p0[0] - tw / 2, p0[1] + dy, p0[0] + tw / 2, p0[1] + dy + 32];
      if (r[0] < 0 || r[2] > w || r[3] > h || r[1] < 0) continue;
      if (!placed.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) { placed.push(r); p = [p0[0], p0[1] + dy]; break; }
    }
    if (!p) continue;
    octx.lineWidth = 4; octx.strokeStyle = '#000'; octx.strokeText(m.name, p[0], p[1] + 14);
    octx.fillStyle = m === cur ? '#ffcc33' : '#fff'; octx.fillText(m.name, p[0], p[1] + 14);
    if (hh) { octx.font = '11px Impact, sans-serif'; octx.fillStyle = '#f96'; octx.strokeText(hh.toFixed(2) + ' m', p[0], p[1] + 28); octx.fillText(hh.toFixed(2) + ' m', p[0], p[1] + 28); }
  }
  octx.textAlign = 'left';
  if (props || rows > 1) return;
  for (const y of [1, 1.5, 2, 2.5]) { if (y > maxH + 0.6) continue; const p = R.project(pos.length ? pos[0][1] - 1.1 : -2, y, -1); if (!p) continue;
    octx.font = '12px Impact, sans-serif'; octx.lineWidth = 3; octx.strokeStyle = '#000'; const s = y + ' m'; const x = Math.max(4, p[0] - 30); octx.strokeText(s, x, p[1] + 4); octx.fillStyle = y === 2 ? '#ffcc33' : '#f96'; octx.fillText(s, x, p[1] + 4); }
}

// ---------------------------------------------------------------- selection, info panel
async function select(m, push = true) {
  cur = m; yawUser = 0; spin = 0; stepI = 0; atkT = 0; panX = 0; if (st.cam !== 'lineup') zoom = 1;
  if (push) history.replaceState(null, '', '#' + m.id);
  for (const c of document.querySelectorAll('.card')) c.classList.toggle('on', c.dataset.id === m.id);
  $('#h-name').textContent = m.name; $('#h-sub').textContent = m.sub;
  const d = await getData(m.frames.idle);
  if (cur !== m) return;
  m.stats = d ? d.stats : null;
  m.missing = new Set();
  await Promise.all(Object.entries(m.frames).map(async ([k, u]) => { if (!(await getData(u))) m.missing.add(k); }));
  if (cur !== m) return;
  frames = FRAME_ORDER.filter((k) => m.frames[k] && !m.missing.has(k)).concat(Object.keys(m.frames).filter((k) => !FRAME_ORDER.includes(k) && !m.missing.has(k)));
  for (const b of document.querySelectorAll('#g-play button')) {
    const v = b.dataset.v; b.disabled = v === 'walk' ? !(frames.includes('walkA') || frames.includes('walk')) : v === 'attack' ? !(frames.includes('attack') || (m.dead && frames.includes('walkA'))) : v === 'step' ? frames.length < 2 : false;
  }
  if ($(`#g-play button[data-v="${st.play}"]`)?.disabled) setPlay('idle');
  info(m, d);
  variants(m);
}
function info(m, d) {
  const s = d?.stats, el = $('#info');
  if (!d) { el.innerHTML = `<h2>${esc(m.name)}</h2><p class="sub">${esc(m.sub)}</p><p class="empty">This model's mesh is not on disk yet: <code>${esc(m.frames.idle.replace('../../', ''))}</code></p>`; return; }
  const sc = m.dead ? ENEMIES[m.dead].scale : 1;
  let head = `<h2>${esc(m.name)}</h2><div class="sub">${esc(m.sub)}</div>`;
  if (m.roster) head += `<div class="blurb">"${esc(m.roster.bio)}"</div>${m.roster.perk || m.roster.hook ? `<div class="perk">${esc(m.roster.perk || m.roster.hook)}</div>` : ''}`;
  if (m.prop && m.meta && (m.meta.desc || m.meta.story)) head += `<div class="blurb">${esc(m.meta.desc || m.meta.story)}</div>`;
  if (m.cast) head += `<div class="blurb">"${esc(m.cast.blurb)}"</div><div class="perk">${esc(m.cast.perk)}</div><div class="sub">Starts with the ${esc(WEAPONS[m.cast.weapon].name)}</div>`;
  const kv = [];
  if (m.dead) { const e = ENEMIES[m.dead]; kv.push(['HP', fmt(e.hp)], ['SPEED', e.speed[0] === e.speed[1] ? e.speed[0] + ' m/s' : e.speed.join('–') + ' m/s'], ['DAMAGE', e.dmg], ['XP · CASH', `${e.xp} · $${e.cash}`]); }
  if (m.weapon) { const w = m.weapon; kv.push(['DAMAGE', w.pellets > 1 ? `${w.dmg} × ${w.pellets} pellets` : w.dmg], ['FIRE RATE', w.rate + ' / s'], ['MAGAZINE', w.mag], ['RELOAD', w.reload + ' s']); }
  if (m.views) kv.push(['MODELS', [m.views.hand && 'in hand', m.views.display && 'display'].filter(Boolean).join(' · ')]);
  if (m.group === 'world' && m.meta) { const e = m.meta; if (e.footprint) kv.push(['FOOTPRINT', e.footprint.join(' × ') + ' m']); if (e.solid !== undefined) kv.push(['SOLID', e.solid ? 'yes, blocks the horde' : 'walk-through']); if (e.lightSpots) kv.push(['LIGHTS', e.lightSpots.length]); }
  if (m.roster) kv.push(['ROLE', m.roster.role], ['DISTRICT', m.roster.district]);
  if (m.meta) for (const k of ['source', 'sheet', 'notes', 'grade']) if (m.meta[k] !== undefined && m.meta[k] !== '') kv.push([k.toUpperCase(), String(m.meta[k])]);
  kv.push(['TRIANGLES', fmt(s.tris)], ['FRAMES', frames.join(' · ') || 'idle'], ['FILE (per frame)', (s.bytes / 1024).toFixed(1) + ' KB']);
  if (m.prop) kv.push(['SIZE (L · W · H)', `${Math.max(s.w, s.depth).toFixed(2)} · ${Math.min(s.w, s.depth).toFixed(2)} · ${s.h.toFixed(2)} m`]);
  else kv.push(['HEIGHT IN GAME', (s.h * sc).toFixed(2) + ' m'], ['WIDTH · DEPTH', `${(s.w * sc * (m.dead ? ENEMIES[m.dead].wide || 1 : 1)).toFixed(2)} · ${(s.depth * sc).toFixed(2)} m`]);
  kv.push(['MATERIALS', s.mats.map((a) => ({ 255: 'plain', 200: 'facade', 150: 'emissive', 100: 'skin' }[a] || a)).join(' · ')]);
  if (m.missing.size) kv.push(['MISSING FRAMES', [...m.missing].join(' · ')]);
  el.innerHTML = head + `<div class="kv">${kv.map(([a, b]) => `<span>${esc(a)}</span><b>${esc(b)}</b>`).join('')}</div>
    <div class="sub" style="margin-top:10px">PALETTE, by triangle count${m.dead && !ENEMIES[m.dead].vamp ? ' (the game recolours it by height)' : ''}</div><div class="pal">${s.pal.map((p) => `<div style="background:rgb(${p.c.join(',')});flex:${p.n}" title="rgb(${p.c.join(',')}) · ${p.n} tris"></div>`).join('')}</div>`;
}
function variants(m) {
  const sel = $('#variant');
  if (m.cast) { sel.innerHTML = SKINS.map((k) => `<option value="${k.mode}" ${+st.fit === k.mode ? 'selected' : ''}>FIT: ${esc(k.name)}</option>`).join(''); sel.style.display = ''; sel.dataset.kind = 'fit'; }
  else if (m.views && m.views.hand && m.views.display) { sel.innerHTML = [['display', 'DISPLAY MODEL'], ['hand', 'IN-HAND MODEL']].map(([v, l]) => `<option value="${v}" ${st.wview === v ? 'selected' : ''}>${l}</option>`).join(''); sel.style.display = ''; sel.dataset.kind = 'wview'; }
  else if (m.dead && !ENEMIES[m.dead].tint) { sel.innerHTML = SHIRTS.map((c, i) => `<option value="${i}" ${+st.shirt === i ? 'selected' : ''}>SHIRT ${i + 1}</option>`).join(''); sel.style.display = ''; sel.dataset.kind = 'shirt'; }
  else sel.style.display = 'none';
  $('#g-opt button[data-v="lord"]').style.display = m.cast ? '' : 'none';
}

// ---------------------------------------------------------------- gallery with lazy thumbnails from a second renderer
let TR = null, TS = null; const thumbQ = []; let thumbBusy = false;
async function thumbPump() {
  if (thumbBusy || !thumbQ.length) return; thumbBusy = true;
  while (thumbQ.length) {
    const [m, cv] = thumbQ.shift(); const mesh = await meshFor(TR, TS, m.frames.idle); const d = await getData(m.frames.idle);
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    if (!mesh || !d) { g.fillStyle = '#120505'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#844'; g.font = '22px Impact'; g.textAlign = 'center'; g.fillText('NOT BAKED YET', cv.width / 2, cv.height / 2); continue; }
    m.stats = m.stats || d.stats;
    if (m.prop) {
      const s = d.stats, r = radiusOf(s), size = sizeOf(s), fov = lensFor(r), dist = Math.min(390 - r, Math.max(1.2 + r, r / Math.sin(fov * Math.PI / 360) * 1.02));
      drawOne(TR, m, mesh, 0, 0, Math.PI / 2 + 0.6, {}); ground(TR, TS, size); if (size < 7) TR.inst(TS.barrel, BARREL[0], 0, BARREL[1], 0);
      const eye = [0, s.h * 0.5 + 0.3 * dist, 0.95 * dist]; TR.setCamera(eye, [0, s.h * 0.5, 0], fov); TR.render(lightScene(TR, LIGHTS.fire, 3.7, eye, [0, 0, 0], size));
    } else {
      const sc = m.dead ? ENEMIES[m.dead].scale : 1, H = Math.max(0.6, d.stats.h * sc), vf = 30 * Math.PI / 180, dist = (H * 0.6 + 0.3) / Math.tan(vf / 2);
      drawOne(TR, m, mesh, 0, 0, Math.PI / 2 + 0.55, { shirt: 0 }); TR.inst(TS.ground, 0, 0, 0, 0); TR.inst(TS.barrel, BARREL[0], 0, BARREL[1], 0);
      const eye = [0, H * 0.5 + 0.25 * dist, 0.97 * dist]; TR.setCamera(eye, [0, H * 0.5, 0], 30); TR.render(lightScene(TR, LIGHTS.fire, 3.7, eye, [0, 0, 0]));
    }
    g.drawImage(TR.canvas, 0, 0, cv.width, cv.height);
    await new Promise((r) => setTimeout(r, 0));
  }
  thumbBusy = false;
}
const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); const m = models.find((q) => q.id === e.target.dataset.id); thumbQ.push([m, e.target.querySelector('canvas')]); thumbPump(); } }, { rootMargin: '200px' }) : null;
function cards(list) {
  return list.map((m) => `<button class="card" data-id="${esc(m.id)}"><canvas width="256" height="320"></canvas><b>${esc(m.name)}</b><span>${esc(m.cast ? m.cast.name : m.sub)}</span></button>`).join('');
}
function gallery(chars) {
  $('#gr-crew').innerHTML = cards(models.filter((m) => m.group === 'crew'));
  $('#gr-dead').innerHTML = cards(models.filter((m) => m.group === 'dead'));
  const gc = $('#gr-chars');
  if (chars === null) { gc.innerHTML = '<div class="empty">The sheet characters are being modelled now. Each one appears here the moment <code>game/assets/models/chars/manifest.json</code> lists it; reload to pick them up.</div>'; $('#chars-note').textContent = 'arriving'; }
  else if (!chars.length) gc.innerHTML = '<div class="empty">The manifest is there but lists no characters yet.</div>';
  else {
    const groups = [...new Set(chars.map((m) => m.cgroup))];
    gc.innerHTML = groups.map((g) => `<h4 class="imp" style="color:#ffcc33;margin:14px 0 0;font-size:17px">${esc(g.toUpperCase())} · ${chars.filter((m) => m.cgroup === g).length}</h4><div class="grid">${cards(chars.filter((m) => m.cgroup === g))}</div>`).join('');
    $('#chars-note').textContent = `${chars.length} from the character sheets`;
  }
  const W = models.filter((m) => m.group === 'weapons'), K = models.filter((m) => m.group === 'world'), O = models.filter((m) => ['objects', 'accessories', 'other'].includes(m.group));
  $('#gr-weapons').innerHTML = W.length ? cards(W) : '<div class="empty">The arsenal team is modelling the guns now; each appears here the moment its .dzm lands in <code>game/assets/models/weapons/</code>.</div>';
  $('#weapons-note').textContent = W.length ? `${W.length} weapons · ${W.filter((m) => m.views.hand && m.views.display).length} with in-hand and display models` : 'arriving';
  $('#gr-world').innerHTML = K.length ? cards(K) : '<div class="empty">The world team is building the city kit now.</div>';
  $('#world-note').textContent = K.length ? `${K.length} pieces of the city kit, true scale` : 'arriving';
  const og = [...new Set(O.map((m) => m.group))];
  $('#gr-other').innerHTML = og.map((g) => `<h4 class="imp" style="color:#ffcc33;margin:14px 0 0;font-size:17px">${esc(g.toUpperCase())} · ${O.filter((m) => m.group === g).length}</h4><div class="grid">${cards(O.filter((m) => m.group === g))}</div>`).join('');
  $('#h-other').hidden = !O.length;
  $('#total-note').textContent = `${models.length} models · ${new Set(models.flatMap((m) => [...Object.values(m.frames), ...(m.views ? Object.values(m.views).filter(Boolean) : [])])).size} .dzm files`;
  for (const el of document.querySelectorAll('.card')) { if (io) io.observe(el); else { thumbQ.push([models.find((q) => q.id === el.dataset.id), el.querySelector('canvas')]); } }
  thumbPump();
}

// ---------------------------------------------------------------- controls
function seg(id, key, fn) {
  const el = $(id);
  const paint = () => { for (const b of el.querySelectorAll('button[data-v]')) if (!['lord', 'scan'].includes(b.dataset.v)) b.classList.toggle('on', String(st[key]) === b.dataset.v); };
  el.addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (!b || b.disabled) return; fn(b.dataset.v); paint(); saveSt(); });
  paint(); return paint;
}
function setPlay(v) { if (v === 'step' && st.play === 'step') stepI++; st.play = v; for (const b of document.querySelectorAll('#g-play button')) b.classList.toggle('on', b.dataset.v === v); }
// the game's own quality tiers, applied to the viewer only (never written to the game's saved graphics settings)
function useTier(Rx, t) {
  if (!TIERS || !TIERS[t] || typeof Rx._applyTier !== 'function') return false;
  Rx.mode = 'manual'; Rx.tier = t; Rx.scale = 1; Rx._applyTier(); return true;
}
function setRes(v) {
  if (!TIERS || !TIERS[v]) v = 'high';
  st.res = v; useTier(R, v);
  $('#g-opt button[data-v="scan"]').style.display = TIERS[v].pixel ? '' : 'none';
  $('#h-res').textContent = `${TIERS[v].label} · ${R.h || ''}p · DZ ENGINE`;
}

function boot() {
  try { R = new Renderer($('#gl')); TR = new Renderer($('#thumbgl')); useTier(TR, 'high'); TR.post.scan = 0; } catch (e) {
    $('#err').style.display = 'block'; $('#err').innerHTML = `<h2 class="imp" style="color:#f33">CAN'T START THE VIEWER</h2><p>${esc(e.message)}</p><p>It needs WebGL2 (Chrome, Edge, Firefox, Safari 15+).</p>`; return false; }
  S = stage(R); TS = stage(TR);
  setRes(st.res); R.post.scan = st.scan ? 1 : 0;
  seg('#g-play', 'play', setPlay);
  seg('#g-cam', 'cam', (v) => { st.cam = v; yawUser = 0; zoom = 1; panX = 0; pitch = 0.2; });
  seg('#g-light', 'light', (v) => { st.light = v; });
  seg('#g-res', 'res', setRes);
  const optPaint = () => { $('#g-opt button[data-v="lord"]').classList.toggle('on', st.lord); $('#g-opt button[data-v="scan"]').classList.toggle('on', st.scan); };
  $('#g-opt').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (!b) return; if (b.dataset.v === 'lord') st.lord = !st.lord; else { st.scan = !st.scan; R.post.scan = st.scan ? 1 : 0; } optPaint(); saveSt(); });
  optPaint();
  $('#variant').addEventListener('change', (e) => {
    const kind = e.target.dataset.kind;
    if (kind === 'wview') { st.wview = e.target.value; for (const m of models) if (m.views) m.frames = { idle: m.views[st.wview] || m.views.hand || m.views.display }; select(cur, false); }
    else st[kind] = +e.target.value;
    saveSt();
  });
  // drag to turn (or pan the lineup), wheel to zoom
  const gl = $('#gl'); let drag = null;
  gl.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; gl.setPointerCapture(e.pointerId); });
  gl.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY };
    if (st.cam === 'lineup' && e.shiftKey === false && Math.abs(dx) > Math.abs(dy) * 0.5 && zoom > 1.05) panX -= dx * 0.01 / zoom * 4; else yawUser += dx * 0.012;
    pitch = Math.max(-0.15, Math.min(1.25, pitch + dy * 0.006)); });
  gl.addEventListener('pointerup', () => { drag = null; }); gl.addEventListener('pointercancel', () => { drag = null; });
  gl.addEventListener('dblclick', () => { yawUser = 0; zoom = 1; panX = 0; pitch = 0.2; });
  gl.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.max(0.35, Math.min(4, zoom * (e.deltaY > 0 ? 0.9 : 1.1))); }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('select, input, textarea')) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const i = models.indexOf(cur), n = models.length; select(models[(i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n]); e.preventDefault(); }
  });
  document.body.addEventListener('click', (e) => { const c = e.target.closest('.card'); if (c) { const m = models.find((q) => q.id === c.dataset.id); if (m) { select(m); $('.view').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }); } } });
  addEventListener('hashchange', () => { const m = models.find((q) => q.id === location.hash.slice(1)); if (m && m !== cur) select(m, false); });
  addEventListener('resize', () => { R.resize(); setRes(st.res); });
  return true;
}

if (boot()) {
  const cat = await catalog();
  const chars = await loadChars(cat);
  if (chars) models.push(...chars);
  models.push(...(await loadProps(cat, chars)));
  gallery(chars);
  const want = models.find((q) => q.id === location.hash.slice(1)) || models[0];
  select(want, false);
  requestAnimationFrame(frame);
}
