// DEADLINE boot + loop + scene submission.
import { Renderer, Input, Audio, MeshBuilder, loadDZM, RNG, clamp } from './engine.js';
import { Game } from './game.js';
import * as WorldMod from './world.js';
const { W } = WorldMod;
import { CAST, MACHINES, ENEMIES, WEAPONS } from './data.js';
import { UI } from './ui.js';
import { Pad } from './pad.js';
import { buildProps } from './props.js';
import { loadDZA, Rig, Animator } from './anim.js';

const DEV = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const canvas = document.getElementById('gl');
const R = new Renderer(canvas), A = new Audio(), I = new Input(canvas), pad = new Pad(I);
// held weapons: the arsenal models, one per weapon id (+X forward, grip at the origin), drawn in the rider's right hand
const GUNS = {};
for (const id of Object.keys(WEAPONS)) loadDZM(`assets/models/weapons/${id}.dzm`).then((d) => { GUNS[id] = R.addMesh(d); }).catch(() => {});
// the right hand's grip point in rig space: 7 cm past the wrist along the forearm line, posed
function handGrip(an) {
  const rg = an.rig, h = rg.idx['hand.R'], f = rg.idx['forearm.R']; if (h == null || f == null || !an.pg) return null;
  const H = rg.head, Rg = an.Rg, pg = an.pg, g = h * 9; let dx = H[h * 3] - H[f * 3], dy = H[h * 3 + 1] - H[f * 3 + 1], dz = H[h * 3 + 2] - H[f * 3 + 2];
  const l = Math.hypot(dx, dy, dz) || 1; dx *= 0.07 / l; dy *= 0.07 / l; dz *= 0.07 / l;
  return [pg[h * 3] + Rg[g] * dx + Rg[g + 1] * dy + Rg[g + 2] * dz, pg[h * 3 + 1] + Rg[g + 3] * dx + Rg[g + 4] * dy + Rg[g + 5] * dz, pg[h * 3 + 2] + Rg[g + 6] * dx + Rg[g + 7] * dy + Rg[g + 8] * dz];
}
// internal render height. HD is the default; CLASSIC is the old chunky-pixel look, kept only as an option
const QUALITY = { potato: 360, classic: 270, crisp: 540, hd: 900 };
const save = Object.assign({ scrip: 0, unlocked: [], wins: 0, best: 0, runs: 0, m666: false, hero: 'lonely', skin: 'street' }, JSON.parse(localStorage.getItem('deadline_save') || '{}'));
const settings = Object.assign({ quality: 'hd', maxZ: 260, vol: 0.5, scan: false, shake: true, zoom: 0 }, JSON.parse(localStorage.getItem('deadline_settings') || '{}'));
if (!save.v3) { save.v3 = 1; save.hero = 'lonely'; }   // the owner: Destroy Lonely is the main character
if (!settings.v2) { settings.v2 = 1; settings.quality = 'hd'; settings.scan = false; }   // the owner: no voxel look. Old saves move off the pixel default once.
const eng = {
  R, A, I, save, settings, allUnlocked: false, shakeV: 0,
  shake(v) { if (settings.shake) this.shakeV = Math.max(this.shakeV, v); },
  persist() { localStorage.setItem('deadline_save', JSON.stringify(save)); localStorage.setItem('deadline_settings', JSON.stringify(settings)); },
};
R.setLowRes(QUALITY[settings.quality] || 900); A.setVol(settings.vol); R.post.scan = settings.scan ? 1 : 0;
addEventListener('resize', () => R.resize());

// ---------------------------------------------------------------- meshes
const M = {};
function build(name, fn) { const mb = new MeshBuilder(); fn(mb); M[name] = R.addMesh(mb.data()); }
function procMeshes() {
  buildProps(R, M, MACHINES);   // drums, burn barrels, the gear, perk machines, the trunk, the safe, relays, mines, grenades, drone, bats
  return procMeshesRest();
}
function procMeshesRest() {
  // a tracer: a unit streak behind its head (+X forward, head at the origin), stretched to the shot's travelled length
  build('tracer', (m) => { m.box(-1, -0.5, -0.5, 0, 0.5, 0.5, [255, 236, 196, 150]); });
  // muzzle flash: a flat four-point star with a long forward tongue, both faces so it reads from any camera
  build('flash', (m) => {
    const c = [255, 214, 130, 150], st = (a, b, d) => { m.tri(a, b, d, c); m.tri(a, d, b, c); };
    st([0, 0, -0.1], [0.85, 0, 0], [0, 0, 0.1]); st([-0.05, 0, 0], [0.18, 0, 0.32], [0.18, 0, -0.32]); st([0.1, -0.08, 0], [0.5, 0, 0], [0.1, 0.08, 0]);
    st([0, 0, -0.06], [-0.18, 0, 0], [0, 0, 0.06]);
  });
  build('ground', (m) => { m.quad([0, 0, 0], [0, 0, W], [W, 0, W], [W, 0, 0], [255, 255, 255]); });
  M.ground.ground = true;
}

// ---------------------------------------------------------------- state
let game = null, menuGame = null, ui = null, paused = false, cardsOpen = null, lastRes = null;
const HERO = {};

async function loadCast() {
  // riders with a `model` load the crew's image-to-3D frames (idle, walkA, walkB, attack) from the chars manifest the moment it lists them
  const jobs = [], man = await fetch('assets/models/chars/manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const kit = new Map((man?.models || []).map((m) => [m.id, m]));
  const want = (id, url, f) => jobs.push(loadDZM(url).then((d) => { (HERO[id] = HERO[id] || {})[f] = R.addMesh(d); ui?.loading(jobs.length); }));
  for (const c of [...CAST, { id: 'zombie' }]) {
    const m = c.model && kit.get(c.model);
    if (m) {
      for (const [f, file] of Object.entries(m.frames)) want(c.id, `assets/models/chars/${file}`, f);
      // skeletal animation (tools/charsheet/anim.py): a skinned bind mesh + its clips. The frames stay as the fallback.
      if (m.skin && m.anim) jobs.push(Promise.all([loadDZM(`assets/models/chars/${m.skin}`), loadDZA(`assets/models/chars/${m.anim}`)])
        .then(([d, a]) => { if (!d.skin) return; const set = (HERO[c.id] = HERO[c.id] || {}); set.skin = R.addMesh(d); set.rig = new Rig(d.skin, a); })
        .catch((e) => console.warn('skin', c.id, e)));
      continue;
    }
    if (c.stand) continue;
    for (const f of ['idle', 'walkA', 'walkB']) want(c.id, `assets/models/${c.id}_${f}.dzm`, f);
  }
  await Promise.all(jobs);
  for (const c of CAST) if (!HERO[c.id] && c.stand) HERO[c.id] = HERO[c.stand];
}

function setupWorldMeshes(g) {
  const wd = g.world;
  if (M.city) { M.city.cnt = 0; } // old city mesh stays allocated; small leak per run is fine for a browser game session
  const city = new MeshBuilder();
  M.city = R.addMesh(wd.buildCityMesh()); M.city.keep = true; R.inst(M.city, 0, 0, 0, 0);
  M.ground.cnt = 0; M.ground.keep = true; R.inst(M.ground, 0, 0, 0, 0);
  R.setGround(wd.paintGround(), W);
  // a rescue chopper built with the city's heli builder
  const mb = new MeshBuilder(); wd.heliMesh(mb, { x: 0, z: 0, rot: 0 }); M.rescue = R.addMesh(mb.data());
}

function newGame(opts) {
  game = new Game(eng, opts);
  setupWorldMeshes(game);
  paused = false; cardsOpen = null; lastRes = null;
  ui.hud(true);
  A.stopMusic(); A.startMusic();
}
function menuScene() {
  menuGame = new Game(eng, { hero: save.hero, seed: 1337 + (Date.now() / 86400000 | 0) });
  menuGame.admin.god = true; menuGame.admin.spawnMul = 0; menuGame.admin.noSpawn = true; menuGame.radioQ = []; menuGame.menu = true;
  // the title shot looks from the south (+z), 8-9 m out and 2.7 m left. Stand the rider where that whole corridor is open
  // street, so no pole, car or wall fills the frame (the owner: "menu screen still stupid fucked up").
  { const p = menuGame.p, wd = menuGame.world;
    const clear = (x, z) => { for (let dz = -1.5; dz <= 10.5; dz += 0.5) for (let dx = -5.5; dx <= 1.5; dx += 0.5) if (wd.solid(x + dx, z + dz)) return false; return true; };
    if (!clear(p.x, p.z)) { let best = null;
      for (let r = 2; r <= 60 && !best; r += 2) for (let a = 0; a < 6.283 && !best; a += 0.39) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (x > 8 && z > 8 && x < 376 && z < 360 && clear(x, z)) best = [x, z]; }
      if (best) { p.x = best[0]; p.z = best[1]; } } }
  game = null; setupWorldMeshes(menuGame);
}

// ---------------------------------------------------------------- loop (fixed step, render every frame)
let acc = 0, last = performance.now(), fpsT = 0, fpsN = 0, fps = 60;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  fpsT += dt; fpsN++; if (fpsT > 0.5) { fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }
  I.pollPad();
  const g = game || menuGame; if (!g) return;
  const live = game && !paused && !cardsOpen && game.phase !== 'won' && game.phase !== 'lost';
  pad.update(dt, live ? 'game' : 'menu'); if (!live) ui.nav(pad.nav);
  if (game) {
    if ((I.hit('escape') || I.hit('p')) && !cardsOpen && game.phase !== 'won' && game.phase !== 'lost' && !ui.ateEsc()) { paused = !paused; ui.pause(paused); }
    if (DEV && (I.hit('`') || I.hit('f2'))) ui.toggleAdmin();   // the cheat panel only exists on a local dev server
    if (!cardsOpen && !paused && game.pendingCards > 0 && game.p.downT <= 0 && game.phase !== 'won' && game.phase !== 'lost') { game.pendingCards--; cardsOpen = game.drawCards(); ui.showCards(cardsOpen, game); A.play('level'); }
    if (cardsOpen) {
      for (let i = 0; i < cardsOpen.length; i++) if (I.hit(String(i + 1))) ui.choose(i, 'key');
      if (I.hit('r') || I.hit('x')) ui.requestRedraw('key');
      if (game && I.hit('z')) { settings.zoom = (settings.zoom || 0) < -0.12 ? 0 : -0.32; eng.persist(); }   // Z: over the shoulder <-> top-down
    }
  }
  const running = game && !paused && !cardsOpen;
  if (running || (!game && menuGame)) {
    acc += dt;
    const aimW = g.camYaw != null ? [g.p.x + Math.cos(g.camYaw) * 14, g.p.z + Math.sin(g.camYaw) * 14] : R.unproject(I.mx, I.my, (g.p.y || 0) + 1.2);
    let n = 0;
    while (acc >= 1 / 60 && n++ < 5) {
      if (game) g.step(I, aimW); else menuStep(g);
      acc -= 1 / 60; I.endFrame();
    }
  } else { acc = 0; I.endFrame(); }
  if (game && (game.phase === 'won' || game.phase === 'lost') && game.endT > 2.2 && !lastRes) { lastRes = finish(game); ui.results(lastRes, game); }
  draw(g, dt, now / 1000);
  ui.update(game, fps, R.stats, dt);
}
function menuStep(g) {
  // the attract loop: the messenger holds a fire-lit corner while the dead come
  const fakeI = { down: () => false, hit: () => false, mdown: false, stick: () => null, pad: null, rdown: false };
  // he faces the camera (+z) with a slow sway, gun low: a hero pose, not a fight
  const aim = [g.p.x + Math.sin(g.t * 0.35) * 1.6, g.p.z + 6];
  g.step(fakeI, aim); g.timeLeft = 18 * 60;
  if (g.p.ammo <= 0 && g.p.reloadT <= 0) g.p.reloadT = 1;
}
function pickCard(i) {
  if (!cardsOpen) return; const c = cardsOpen[i]; if (!c) return;
  game.takeCard(c); cardsOpen = null; ui.hideCards();
  // back into the fight cleanly: the trigger must come up once, and half a second of grace
  game.fireLock = true; game.p.iframe = Math.max(game.p.iframe || 0, 0.5);
}
function redraw() {
  if (!cardsOpen || game.p.redraws <= 0) return;
  game.p.redraws--; game.p.usedRedraw = true; cardsOpen = game.drawCards(); ui.showCards(cardsOpen, game, true); A.play('card');
}
function finish(g) {
  const res = g.results(); save.runs++; save.scrip += res.scrip; save.best = Math.max(save.best, res.score);
  if (res.won) save.wins++;
  if (res.won && res.pistolOnly && res.noRedraw && !save.m666) { save.m666 = true; res.unlocked666 = true; }
  eng.persist(); A.stopMusic(); return res;
}

// ---------------------------------------------------------------- draw
const camS = { x: 0, z: 0, y: 0 };
// the mouse wheel zooms the play camera (and keeps it): Settings > Camera zoom sets the same value
let zoomSave = 0;
canvas.addEventListener('wheel', (e) => {
  if (!game) return;
  e.preventDefault();
  settings.zoom = clamp((settings.zoom || 0) + Math.sign(e.deltaY) * 0.08, -0.32, 1);
  clearTimeout(zoomSave); zoomSave = setTimeout(() => eng.persist(), 400);
}, { passive: false });
let otsK = 0, camYaw = null;
// the shoulder cam owns the mouse only while you are actually playing: any menu, perk cards or end screen gets it back
const otsLive = () => game && otsK >= 0.5 && ui.screen === 'none' && !ui.cards && (game.phase !== 'lost' && game.phase !== 'won');
canvas.addEventListener('mousedown', () => { if (otsLive() && document.pointerLockElement !== canvas) canvas.requestPointerLock?.(); });
addEventListener('mousemove', (e) => { if (otsLive() && camYaw !== null) camYaw += e.movementX * (document.pointerLockElement === canvas ? 0.0024 : 0.006); });
function draw(g, dt, time) {
  const p = g.p, s = g.s, wd = g.world, roof = g.onRoof();
  // camera: high top-down, leaning toward the aim like the old GTA cams
  let fx = p.x, fz = p.z, fy = p.y || 0, H = 10.5, D = 8.5, fov = 42;
  if (game) {
    // owner: "default it zoomed in so you can see that youre playing with destroy lonely". settings.zoom 0..1 (Settings:
    // CLOSE / MID / FAR, or the mouse wheel in a run): 0 is 9.9 m out, the rider about a fifth of the screen tall;
    // 1 is the old wide shot.
    const zm = clamp(settings.zoom || 0, 0, 1);
    otsK = I.isTouch ? 0 : clamp(-(settings.zoom || 0) / 0.24, 0, 1);   // 0 top-down .. 1 over the shoulder (desktop only)
    H = 6.2 + 4.3 * zm; D = 5.4 + 3.1 * zm;   // CLOSE 8.2 m, FAR capped at 13.5 m: never zoom out past the owner's rule
    const leanMax = 0.9 + 4.1 * zm;   // a small lean: he stays centred, never pushed up into the HUD   // close in, a smaller lean keeps him in frame
    let lx = 0, lz = 0;
    if (I.usingPad) { const lean = (I.padAimActive || I.padFire ? 4.5 : 2) * leanMax / 6; lx = Math.cos(p.aim) * lean; lz = Math.sin(p.aim) * lean; }
    else { const aim = R.unproject(I.mx, I.my, fy + 1.2); lx = (aim[0] - p.x) * 0.12; lz = (aim[1] - p.z) * 0.12; const ll = Math.hypot(lx, lz); if (ll > leanMax) { lx *= leanMax / ll; lz *= leanMax / ll; } }
    if (!I.isTouch && otsK < 0.5) { fx += lx * (1 - otsK); fz += lz * (1 - otsK); }
    fy += 0.9;   // look at his chest, not his feet, so he sits in the middle of the screen
    if (roof) { H = 24; D = 19; otsK = 0; }
  } else if (['title', 'how', 'settings', 'boosters'].includes(ui.screen)) {
    // the menu: a low three-quarter shot, the rider holding a fire-lit corner on the right of the frame
    H = 0.45; D = 4.3; fov = 36; fy = (p.y || 0) + 1.05; fx = p.x - 0.42; fz = p.z;   // character-select hero shot: eye level, him filling ~3/4 of the height right of centre, menu on the left (owner: "should be closer ... him standing there with the main menu options to the left")
    if (innerWidth < 760) { fx = p.x + 0.4; fz = p.z - 3.7; H = 5.4; D = 9.5; }   // portrait phones: the rider stands below the menu
  }
  else { const a = time * 0.05; fx = p.x + Math.cos(a) * 10; fz = p.z + Math.sin(a) * 6; H = 26; D = 22; }
  const k = 1 - Math.pow(0.0005, dt); camS.x += (fx - camS.x) * k; camS.z += (fz - camS.z) * k; camS.y += (fy - camS.y) * k;
  if (Math.abs(camS.x - fx) > 40 || Math.abs(camS.y - fy) > 20) { camS.x = fx; camS.z = fz; camS.y = fy; }
  eng.shakeV = Math.max(0, eng.shakeV - dt * 1.6);
  const sh = eng.shakeV * eng.shakeV * 2.2, sx = (Math.random() - 0.5) * sh, sz = (Math.random() - 0.5) * sh;
  let eye = [camS.x + sx, camS.y + H, camS.z + D + sz], look = [camS.x + sx, camS.y, camS.z + sz];
  if (game && otsK > 0) {
    // RE4 / Dead Space framing: low behind the right shoulder, the rider on the left third, the crosshair dead ahead
    if (camYaw === null) camYaw = p.face;
    const fwx = Math.cos(camYaw), fwz = Math.sin(camYaw), rtx = -fwz, rtz = fwx, py = p.y || 0;
    let back = 3.0; for (let t = 0.15; t <= 1.001; t += 0.085) if (wd.solid(p.x - fwx * 3.0 * t + rtx * 0.8 * t, p.z - fwz * 3.0 * t + rtz * 0.8 * t)) { back = Math.max(0.9, 3.0 * (t - 0.1)); break; }
    const oe = [p.x - fwx * back + rtx * 0.8, py + 2.05, p.z - fwz * back + rtz * 0.8], ol = [oe[0] + fwx * 10, py + 1.35, oe[2] + fwz * 10], u = otsK * otsK * (3 - 2 * otsK);
    eye = eye.map((v, i) => v + (oe[i] - v) * u); look = look.map((v, i) => v + (ol[i] - v) * u); fov += (58 - fov) * u;
  } else camYaw = null;
  R.setCamera(eye, look, fov);
  g.camYaw = game && otsK >= 0.5 && camYaw !== null ? camYaw : null;
  if (!otsLive() && document.pointerLockElement === canvas) document.exitPointerLock?.();
  if (g.camYaw !== null && otsLive()) {   // aim straight down the view: feed the projected aim point back as the mouse
    const fwx = Math.cos(camYaw), fwz = Math.sin(camYaw), ap = R.project(p.x + fwx * 14, (p.y || 0) + 1.2, p.z + fwz * 14); if (ap) { I.mx = ap[0]; I.my = ap[1]; }
  }

  if (!game) {   // the title hero shot: a warm key from the camera side and a cool rim behind, so he reads against the dark street
    const py = p.y || 0; R.light(p.x - 0.9, py + 2.0, p.z + 2.4, 6.5, 1, 0.88, 0.74, 0.85); R.light(p.x + 0.9, py + 2.3, p.z - 1.4, 5, 0.45, 0.6, 1, 0.9);
  }
  // ---- lights: the city is dead, the fires are not
  const flick = (i) => 0.75 + 0.25 * Math.sin(time * 13 + i * 7.1) * Math.sin(time * 7.3 + i * 3.3);
  for (let i = 0; i < wd.lights.length; i++) {
    const l = wd.lights[i]; const h = (i * 2654435761 >>> 0) % 10;
    if (h < 6) continue;                          // most streetlights are dead
    const on = h === 9 ? (Math.sin(time * 23 + i) > 0.3 ? 1 : 0.1) : 1;  // a few flicker
    R.light(l.x, l.y - 0.5, l.z, 11, 1.0, 0.55, 0.25, 0.9 * on);
  }
  for (let i = 0; i < wd.fireBarrels.length; i++) {
    const b = wd.fireBarrels[i]; R.light(b.x, 1.8, b.z, 9, 1.0, 0.45, 0.12, 1.6 * flick(i));
    if (Math.random() < 0.5) pt(b.x + (Math.random() - 0.5) * 0.4, 1.0 + Math.random() * 0.6, b.z + (Math.random() - 0.5) * 0.4, 0.35 + Math.random() * 0.3, 1, 0.45 + Math.random() * 0.3, 0.1, 1, true);
    if (Math.random() < 0.08) g.part(b.x, 1.5, b.z, (Math.random() - 0.5), 2 + Math.random() * 2, (Math.random() - 0.5), 1.5, 0.1, 1, 0.6, 0.2, 1, true, -0.5);
  }
  for (let i = 0; i < (wd.fires || []).length; i++) { const f = wd.fires[i]; R.light(f.x, 2, f.z, 14, 1, 0.4, 0.1, 2.0 * flick(i + 50)); for (let k = 0; k < 3; k++) pt(f.x + (Math.random() - 0.5) * 2, 0.5 + Math.random() * 2.5, f.z + (Math.random() - 0.5) * 2, 0.5 + Math.random() * 0.6, 1, 0.35 + Math.random() * 0.3, 0.05, 0.9, true); }
  for (let i = 0; i < wd.smokers.length; i++) { const sm = wd.smokers[i]; R.light(sm.x, sm.y + 2, sm.z, 22, 1, 0.42, 0.1, 2.2 * flick(i + 90)); for (let q = 0; q < 3; q++) pt(sm.x + (Math.random() - .5) * 4, sm.y + Math.random() * 4, sm.z + (Math.random() - .5) * 4, 0.9 + Math.random() * 1.2, 1, 0.3 + Math.random() * 0.4, 0.04, 0.9, true); if (Math.random() < 0.3) g.part(sm.x, sm.y + 2, sm.z, (Math.random() - .5) * 3, 3 + Math.random() * 4, (Math.random() - .5) * 3, 2.5, 0.12, 1, 0.55, 0.15, 1, true, -0.3); }
  for (const sm of wd.smokers) if (Math.random() < 0.25) g.part(sm.x + (Math.random() - .5) * 2, sm.y, sm.z + (Math.random() - .5) * 2, 0.8, 2.5 + Math.random(), 0.4, 6, 2.5, 0.09, 0.06, 0.06, 0.5, false, -0.15, 0.1);
  for (const f of g.fires) R.light(f.x, (roof ? g.roof.y : 0) + 1.5, f.z, f.r * 4, 1, 0.45, 0.1, 1.4);
  if (g.flashes) for (const f of g.flashes) R.light(f.x, f.y, f.z, f.r * 0.6, 1, 0.7, 0.3, Math.min(1.2, f.r > 4 ? 2.2 : 0.7) * Math.min(1, f.t / 0.25));   // hits glow softly; only explosions (big r) flare
  for (const n of g.novas) R.light(n.x, n.y + 1, n.z, n.r * 2, 1, 0.05, 0.1, 3);
  if (g.muzzle > 0) {
    g.muzzle -= dt; const ma = g.muzzleA ?? p.aim, mr = Math.random();
    R.light(p.x + Math.cos(ma), (p.y || 0) + 1.5, p.z + Math.sin(ma), 3, 1, 0.78, 0.4, 0.35);   // a small glow at the gun only: the old 8 m x1.7 light strobed the whole screen every shot
    R.inst(M.flash, p.x + Math.cos(ma) * 0.78, (p.y || 0) + 1.25, p.z + Math.sin(ma) * 0.78, ma + (mr - 0.5) * 0.35, 0.42 + mr * 0.22, 0.6, 0.45 + Math.random() * 0.25, 0.9, 1, 0.8, 0.4, 0.5);
    pt(p.x + Math.cos(ma) * 0.85, (p.y || 0) + 1.25, p.z + Math.sin(ma) * 0.85, 0.14 + mr * 0.06, 1, 0.85, 0.5, 0.45, true);
  }
  R.light(p.x, (p.y || 0) + 2.2, p.z, 6, 0.9, 0.75, 0.6, 0.55);   // a little lantern so you always read

  // ---- player + decoys
  const skinMode = save.skin === 'opium' ? 2 : 0;
  const heroMesh = (id, phase, moving, firing) => { const set = HERO[id]; if (!set) return null; if (firing && set.attack) return set.attack; if (!moving) return set.idle; const sn = Math.sin(phase); return sn > 0.35 ? set.walkA : sn < -0.35 ? set.walkB : set.idle; };
  // skinned riders: one Animator per body, fed the game's own state. Events are edges of the game's timers.
  const animOf = (o, set) => (o._anim && o._anim.rig === set.rig ? o._anim : (o._anim = new Animator(set.rig)));
  const edge = (o, k, v) => { const was = o[k] || 0; o[k] = v; return v > 0 && !(was > 0) ? v : 0; };
  if (g.phase !== 'lost' || g.why !== 'nuke') {
    const moving = Math.abs(p.phase - (p._lp || 0)) > 0.001; p._lp = p.phase;
    let shot = false; if (g.muzzleN !== p._mn) { p._mn = g.muzzleN; p._shotAt = time; shot = true; }
    const HS = game ? 1.12 : 1;   // hero proportions in play: the rider stands a head over the horde
    const set = HERO[g.cast.id], hm = set?.rig ? null : heroMesh(g.cast.id, p.phase, moving, time - (p._shotAt ?? -9) < 0.3);
    if (set?.rig) {
      const lord = p.lordT > 0, down = p.downT > 0 || (g.phase === 'lost'), an = animOf(p, set);
      const hit = p.flash > (p._flA || 0) + 0.4; p._flA = p.flash;
      const aiming = time - (p._shotAt ?? -9) < 0.8;
      // the title screen is the attract fight: he grooves between bursts and fights like in a run when the dead come
      const pal = an.update({ x: p.x, z: p.z, aim: p.face, dt, aiming, shot, scale: HS,
        reloadDur: edge(p, '_rlA', p.reloadT) || edge(p, '_bdA', p.bandT), dashDur: edge(p, '_dsA', p.dashT), hit, dead: down,
        select: !game && !aiming && p.reloadT <= 0 && g.t < 2.8 });   // the select emote once as the menu opens, then idle (owner: "the constant emote lol")
      R.instSkin(set.skin, R.pose(pal), p.x, (p.y || 0), p.z, an.bodyYaw, HS, HS, HS, p.flash * 0.6 + (p.iframe > 0 && p.dashT > 0 ? 0.3 : 0), lord ? 0.35 : 0, 0, lord ? 0.05 : 0, lord ? 0.55 : 0, skinMode);
      { const gun = GUNS[p.weapon], hp = gun && !down && handGrip(an);   // the gun in his right hand, pointing down the aim
        if (hp) { const c = Math.cos(an.bodyYaw), sn = Math.sin(an.bodyYaw), mx = hp[0] * HS, my = hp[1] * HS, mz = hp[2] * HS;
          const GS = HS * 1.4; R.rim(gun, 2.5); R.inst(gun, p.x + mx * c - mz * sn, (p.y || 0) + my, p.z + mx * sn + mz * c, p.face, GS, GS, GS); } }   // near real size: the owner called 1.8x "massive"
      R.rim(set.skin, game ? 1.1 : 0.55);          // hero back-light (engine.js): an all-black fit still cuts a silhouette
      R.light(p.x + Math.cos(p.face) * 0.4, (p.y || 0) + 3.4, p.z + Math.sin(p.face) * 0.4, 6.5, 0.9, 0.92, 1, 1.35);   // the lead's hero key light
    } else if (hm) {
      const lord = p.lordT > 0, down = p.downT > 0 || (g.phase === 'lost');
      R.inst(hm, p.x, (p.y || 0), p.z, p.face, HS, down ? 0.35 * HS : HS, HS, p.flash * 0.6 + (p.iframe > 0 && p.dashT > 0 ? 0.3 : 0), lord ? 0.35 : 0, 0, lord ? 0.05 : 0, lord ? 0.55 : 0, skinMode);
      R.rim(hm, game ? 1.1 : 0.55);
      // hero key light: a soft cool-white fill just above and in front, so the main character reads at night from the play camera
      R.light(p.x + Math.cos(p.face) * 0.4, (p.y || 0) + 3.4, p.z + Math.sin(p.face) * 0.4, 6.5, 0.9, 0.92, 1, 1.35);
    }
    shadow(p.x, p.y || 0, p.z, 0.9);
  }
  if (g.decoys.length && HERO[g.cast.id]?.rig) {     // decoys share one idling body
    const set = HERO[g.cast.id], an = animOf(g, set), row = R.pose(an.update({ x: 0, z: 0, aim: p.face, dt }));
    for (const d of g.decoys) R.instSkin(set.skin, row, d.x, 0, d.z, an.bodyYaw, 1, 1, 1, 0, 0.5, 0, 0.05, 0.8);
  } else for (const d of g.decoys) { const hm = HERO[g.cast.id]?.idle; if (hm) R.inst(hm, d.x, 0, d.z, p.face, 1, 1, 1, 0, 0.5, 0, 0.05, 0.8); }
  for (const v of g.survivors) {
    if (v.state === 'gone') continue;
    const vs = HERO[v.cast.id];
    if (vs?.rig) {
      const an = animOf(v, vs), dead = v.state === 'dead';
      const pal = an.update({ x: v.x, z: v.z, aim: v.face, dt, dead, hit: (v.flash || 0) > (v._flA || 0) + 0.4 }); v._flA = v.flash || 0;
      R.instSkin(vs.skin, R.pose(pal), v.x, v.y, v.z, an.bodyYaw, 1, 1, 1, 0, dead ? 0.3 : 0, 0, 0, dead ? 0.5 : 0);
      if (dead) continue;
      shadow(v.x, v.y, v.z, 0.8);
    } else {
      const hm = heroMesh(v.cast.id, v.phase, v.state === 'follow'); if (!hm) continue;
      if (v.state === 'dead') { R.inst(hm, v.x, v.y, v.z, v.face, 1, 0.2, 1, 0, 0.3, 0, 0, 0.5); continue; }
      R.inst(hm, v.x, v.y, v.z, v.face); shadow(v.x, v.y, v.z, 0.8);
    }
    if (v.state === 'follow') for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283 + time; pt(v.x + Math.cos(a) * 0.75, v.y + 0.06, v.z + Math.sin(a) * 0.75, 0.11, 0.25, 0.85, 1, 0.75, true); }   // party ring
    if (v.state === 'wait') { const pulse = 0.5 + 0.5 * Math.sin(time * 4); R.light(v.x, 2.5, v.z, 8, 0.2, 0.9, 1, 1.2 * pulse); for (let k = 0; k < 6; k++) pt(v.x, 2.4 + k * 1.2 + (time * 2 % 1.2), v.z, 0.25, 0.3, 0.9, 1, 0.5 * pulse, true); }
  }
  // ---- the horde
  const Z = HERO.zombie;
  if (Z) for (const z of g.zombies) {
    const d = z.d, sn = Math.sin(z.phase), mesh = z.atkT > 0 ? Z.walkA : sn > 0.3 ? Z.walkA : sn < -0.3 ? Z.walkB : Z.idle;
    const sc = d.scale, dy = z.dead ? -z.dead * 1.4 : 0, squash = z.dead ? Math.max(0.15, 1 - z.dead * 1.5) : 1;
    const lunge = z.atkT > 0 ? 0.25 * (1 - z.atkT / 0.55) : 0;
    const ox = Math.cos(z.face) * lunge, oz = Math.sin(z.face) * lunge;
    if (z.kind === 'dancer' && !z.dead && ((time * 9 + z.x) % 1) < 0.5) pt(z.x + Math.sin(time * 5 + z.z) * 0.4, 1.2 + Math.cos(time * 7 + z.x) * 0.5, z.z + Math.cos(time * 6 + z.x) * 0.4, 0.07, z.shirt[0], z.shirt[1], z.shirt[2], 1, true);
    if (d.vamp) R.inst(mesh, z.x + ox, z.y + dy, z.z + oz, z.face, sc, sc * squash, sc, z.flash, d.tint[0], d.tint[1], d.tint[2], 0.82, 0);
    else R.inst(mesh, z.x + ox, z.y + dy, z.z + oz, z.face, sc * (d.wide || 1), sc * squash, sc * (d.wide || 1), z.flash, z.shirt[0], z.shirt[1], z.shirt[2], 0, 1, z.e1);
    if (!z.dead) {
      if (d.vamp || z.mut || z.thrall) { const hx = z.x + Math.cos(z.face) * 0.15 * sc, hz = z.z + Math.sin(z.face) * 0.15 * sc; pt(hx, z.y + 1.62 * sc, hz, 0.12 * sc, z.thrall ? 0.7 : 1, z.thrall ? 0.2 : 0.05, z.thrall ? 1 : 0.05, 1, true); }
      if (d.boss) R.light(z.x, z.y + 3, z.z, 10, 0.9, 0.05, 0.1, 2);
      if (z.burnT > 0) R.light(z.x, z.y + 1.5, z.z, 4, 1, 0.5, 0.1, 0.8);
      shadow(z.x, z.y, z.z, d.r * 1.6);
    }
  }
  // ---- world things
  for (const b of wd.barrels) if (b.alive) R.inst(M.barrel, b.x, 0, b.z, (b.x * 7.1 + b.z * 3.3) % 6.28, 1.25, 1.15, 1.25);
  for (const b of wd.fireBarrels) R.inst(M.firebarrel, b.x, 0, b.z, (b.x * 5.3 + b.z * 2.9) % 6.28, 1.25, 1.15, 1.25);
  const showAll = g.revealT > 0;
  for (const gs of wd.gearSpots) {
    if (gs.taken || roof || !gs.live) continue;
    const near = Math.hypot(gs.x - p.x, gs.z - p.z) < 30;
    if (!gs.carrier) R.inst(M.gear, gs.x, 0.8 + Math.sin(time * 3) * 0.2 + (gs.kind === 'drill' ? 0.6 : 0), gs.z, time * 2, 1.2, 1.2, 1.2);
    if (gs.kind === 'drill') R.inst(M.safe, gs.x, 0, gs.z, 0.4, 1.1, 1.1, 1.1);
    R.light(gs.x, 2, gs.z, 8, 0.3, 1, 1, 1.4);
    if (gs.revealed || showAll || near) for (let k = 0; k < 12; k++) pt(gs.x, 1 + k * 2.5, gs.z, 0.5, 0.4, 1, 1, 0.35 * (1 - k / 12), true);
  }
  for (const m of wd.machines) { const def = MACHINES.find((q) => q.id === m.id); R.inst(M['mach_' + m.id], m.x, 0, m.z, m.rot); R.light(m.x + Math.cos(m.rot), 2, m.z + Math.sin(m.rot), 7, def.col[0], def.col[1], def.col[2], 1.3); }
  for (const b of wd.boxes) { R.inst(M.box, b.x, 0, b.z, b.rot); R.light(b.x, 2.5, b.z, 7, 1, 0.8, 0.3, b.roll > 0 ? 2.5 : 1); if (b.roll > 0) for (let k = 0; k < 4; k++) pt(b.x + (Math.random() - .5), 1.3 + Math.random() * 3, b.z + (Math.random() - .5), 0.3, 1, 0.9, 0.4, 1, true); }
  for (const rl of wd.relays) { R.inst(M.relay, rl.x, 0, rl.z, 0); if (Math.sin(time * 5) > 0) R.light(rl.x, 4.5, rl.z, 6, 1, 0.1, 0.1, rl.cd > 0 ? 0.4 : 1.5); }
  if (game && g.phase !== 'streets' || (wd.gearSpots.every((q) => q.taken))) { const el = wd.elevator; R.light(el.x, 3, el.z + 1, 9, 1, 0.85, 0.3, 1.2 + Math.sin(time * 6) * 0.5); }
  for (const m of g.mines) { R.inst(M.mine, m.x, roof ? g.roof.y : 0, m.z, 0); if (Math.sin(time * 8) > 0) pt(m.x, (roof ? g.roof.y : 0) + 0.45, m.z, 0.1, 1, 0, 0, 1, true); }
  for (const gr of g.grenades) { const t = gr.t / gr.dur, x = gr.x0 + (gr.x - gr.x0) * t, z = gr.z0 + (gr.z - gr.z0) * t, y = (roof ? g.roof.y : 0) + 1 + Math.sin(t * Math.PI) * 4; R.inst(M.grenade, x, y, z, t * 10); if (gr.kind === 'molly') pt(x, y + 0.2, z, 0.3, 1, 0.6, 0.1, 1, true); }
  const ny = (p.y || 0);
  for (let k = 0; k < s.drone; k++) { const a = g.t * 2 + k * 6.28 / s.drone; R.inst(M.drone, p.x + Math.cos(a) * 3, ny + 3 + Math.sin(g.t * 5 + k) * 0.2, p.z + Math.sin(a) * 3, a + 1.57); }
  const bats = s.bats + (p.lordT > 0 ? 4 : 0);
  for (let k = 0; k < bats; k++) { const a = g.t * 3 * s.batSpeed + k * 6.28 / bats, rr = 2.2 + Math.sin(g.t * 2 + k) * 0.4; R.inst(M.bat, p.x + Math.cos(a) * rr, ny + 1.8 + Math.sin(g.t * 9 + k) * 0.3, p.z + Math.sin(a) * rr, a + 1.57, 1, 1 + Math.sin(g.t * 30 + k) * 0.6, 1); }
  if (roof && g.roof.heli) {
    const R0 = g.roof, t = Math.min(1, R0.heli.t / 3), hx = (R0.x0 + R0.x1) / 2, hz = (R0.z0 + R0.z1) / 2;
    R.inst(M.rescue, hx, R0.y + (1 - t) * 30, hz, 0.4, 1, 1, 1);
    R.light(hx, R0.y + 6, hz, 16, 1, 1, 0.9, 2.5);
    for (let k = 0; k < 16; k++) { const a = time * 20 + k * 0.4; pt(hx + Math.cos(a) * (k % 8) * 0.8, R0.y + (1 - t) * 30 + 2.7, hz + Math.sin(a) * (k % 8) * 0.8, 0.2, 0.2, 0.2, 0.2, 0.6); }
  }
  // ---- bullets, pickups, particles, arcs
  for (const b of g.bullets) {
    const sp = Math.hypot(b.vx, b.vz) || 1, ux = b.vx / sp, uz = b.vz / sp, c = b.col || [1, 0.8, 0.4];
    if (b.enemy) { for (let k = 0; k < 3; k++) pt(b.x - ux * k * 0.3, b.y, b.z - uz * k * 0.3, -0.42 * (1 - k * 0.25), c[0], c[1], c[2], 1 - k * 0.3, true); continue; }
    // a hot streak from where the shot left the barrel (or last bounced), capped so it reads as a tracer, not a laser
    const trav = b.ox != null ? Math.hypot(b.x - b.ox, b.z - b.oz) : 2.2, L = Math.min(b.crit ? 3.4 : 2.5, trav), wd2 = b.crit ? 0.12 : 0.08;
    if (L > 0.05) R.inst(M.tracer, b.x, b.y, b.z, Math.atan2(uz, ux), L, wd2, wd2, b.crit ? 0.9 : 0.6, c[0], c[1], c[2], 0.45);
    pt(b.x, b.y, b.z, -(b.crit ? 0.34 : 0.24), 1, 0.96, 0.82, 1, true);
    if (b.wonder || b.crit || b.rico) R.light(b.x, b.y, b.z, b.rico ? 3 : 4, 1, b.crit ? 0.9 : 0.75, 0.5, 0.6);
  }
  for (const k of g.pickups) {
    const y = (roof ? g.roof.y : 0) + 0.35 + Math.sin(time * 5 + k.x) * 0.1;
    if (k.type === 'xp') pt(k.x, y, k.z, 0.22 + Math.min(0.3, k.v * 0.03), 0.3, 0.65, 1, 1, true);
    else if (k.type === 'blood') pt(k.x, y, k.z, 0.4, 1, 0.05, 0.1, 1, true);
    else if (k.type === 'med') { pt(k.x, y, k.z, 0.5, 0.2, 1, 0.3, 1, true); }
    else if (k.type === 'band') pt(k.x, y, k.z, 0.45, 1, 1, 1, 1, true);
    else pt(k.x, y, k.z, 0.45, 1, 0.9, 0.2, 1, true);
  }
  for (const q of g.parts) { const f = q.life / q.max; pt(q.x, q.y, q.z, -q.size * (q.add ? (0.4 + f * 0.6) : 1), q.r, q.g, q.b, q.a * (q.add ? f : Math.min(1, f * 2)), q.add); }
  for (const a of g.arcs) for (let k = 0; k <= 10; k++) { const t = k / 10; pt(a.x0 + (a.x1 - a.x0) * t + (Math.random() - .5) * 0.4, a.y + 1.3 + (Math.random() - .5) * 0.4, a.z0 + (a.z1 - a.z0) * t + (Math.random() - .5) * 0.4, 0.18, 0.6, 0.8, 1, 1, true); }
  if (g.arcs.length) R.light(p.x, 3, p.z, 10, 0.4, 0.6, 1, 0.8);
  // ash falling through the red
  for (let k = 0; k < 24; k++) { const ax = camS.x + ((k * 97.3 + time * 0.7 * (k % 3 + 1)) % 60) - 30, az = camS.z + ((k * 53.1 + time * 1.3) % 50) - 25, ay = camS.y + 18 - ((time * 2 + k * 3.7) % 18); pt(ax, ay, az, 0.08, 0.55, 0.5, 0.48, 0.7); }

  // ---- environment: blood moon, red haze
  const m666 = g.m666 ? 1 : 0;
  const nuke = game && g.timeLeft < 60 ? (1 - g.timeLeft / 60) : 0;
  const env = {
    amb: [0.36 + nuke * 0.1 + m666 * 0.06, 0.29, 0.28], sunDir: norm([0.45, -1, 0.25]), sunCol: [0.46 + m666 * 0.2, 0.3, 0.27],
    fog: [0.17 + m666 * 0.12 + nuke * 0.15, 0.07, 0.065], cut: wd.cutawayFor && game ? wd.cutawayFor(p.x, p.z, camS.x, camS.z + D) : null, focus: [p.x, p.y || 0, p.z], fogR: roof ? 120 : 64, time,
    spot: [p.x + Math.cos(p.aim) * 0.6, (p.y || 0) + 1.4, p.z + Math.sin(p.aim) * 0.6, 0.86], spotDir: [Math.cos(p.aim), Math.sin(p.aim), 24, game ? 0.8 : 0.9],
  };
  R.post.tint = p.flash > 0 ? [0.7, 0, 0, p.flash * 0.35] : (p.hp < (s.hpMax * 0.25) && game ? [0.5, 0, 0, 0.12 + 0.08 * Math.sin(time * 6)] : (p.lordT > 0 ? [0.4, 0, 0.05, 0.15] : [0, 0, 0, 0]));
  R.post.flash = Math.max(0, R.post.flash - dt * 0.7);
  if (game && game.phase === 'lost' && game.why === 'nuke') R.post.flash = Math.max(R.post.flash, 0.9);
  if (wd.decalDirty) { const d = wd.decalDirty; R.patchGround(wd.gctx, d[0], d[1], Math.min(wd.gcanvas.width, d[2]) - d[0], Math.min(wd.gcanvas.height, d[3]) - d[1]); wd.decalDirty = null; }
  R.render(env);
  ui.overlay(g, R, time, I);
}
// every sprite is round (square point sprites read as voxels)
function pt(x, y, z, s, r, g, b, a, add) { R.pt(x, y, z, -Math.abs(s), r, g, b, a, add); }
function shadow(x, y, z, r) { pt(x, y + 0.04, z, -r * 1.3, 0, 0, 0, 0.45); }
function norm(v) { const l = Math.hypot(...v); return v.map((x) => x / l); }

// ---------------------------------------------------------------- boot
ui = new UI(eng, {
  play: (opts) => { A.unlock(); newGame(opts); },
  menu: () => { A.stopMusic(); menuScene(); ui.title(); },
  pick: (i) => pickCard(i), redraw: () => redraw(),
  resume: () => { paused = false; ui.pause(false); },
  quality: (q) => { settings.quality = q; R.setLowRes(QUALITY[q]); eng.persist(); },
  getGame: () => game || menuGame,
  heroChanged: (id) => { if (menuGame) { menuGame.cast = CAST.find((c) => c.id === id); } },
  stop: () => { if (game) { game.lose('quit'); } },
});
procMeshes();
ui.loading(0);
// the city waits for the world kit meshes (deadline-map's worldReady) so the first city is already the real one
Promise.all([loadCast(), WorldMod.worldReady || Promise.resolve()]).then(() => { menuScene(); ui.title(); requestAnimationFrame(frame); }).catch((e) => ui.error(e));
addEventListener('pointerdown', () => A.unlock(), { once: true });
window.__deadline = { eng, ui, pad, get game() { return game; }, get menu() { return menuGame; } };
