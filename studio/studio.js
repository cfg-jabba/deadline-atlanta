// DEADLINE studio hub. Everything here is read from the game's own modules at load time,
// so the studio can never drift from the build. Game code is imported read-only.
import { CAST, WEAPONS, BOX_POOL, ENEMIES, CATS, RARITY, CARDS, MACHINES, SPELLS, RADIO, HITLIST, MAX_LEVEL, RUN_SECONDS } from '../game/src/data.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: fine */ } },
};
const CAT_GLYPH = { combat: '✚', mobility: '➤', loadout: '▣', duality: '♰', style: '★', gear: '⚙', evo: '☠' };
const RAR_COL = ['#9a9a9a', '#3d8bff', '#b13dff', '#ffcc33'];
const ENEMY_NAME = { walker: 'Walker', runner: 'Runner', brute: 'Brute', bloater: 'Bloater', nosfer: 'Nosferatu', count: 'THE COUNT' };
const xpNeed = (l) => Math.floor(5 + l * 3.2 + l * l * 0.085);   // game.js Game.xpNeed
const exists = async (url) => { try { const r = await fetch(url, { method: 'HEAD', cache: 'no-store' }); return r.ok; } catch (e) { return false; } };
// tools/package.py stamps every shipped page with <meta name="dz-build">. In a build we read BUILD.json (which lists
// every shipped page) instead of probing, so the public site never logs a 404; from the project folder we probe.
const SHIPPED = !!document.querySelector('meta[name="dz-build"]');
const BUILD = fetch(SHIPPED ? '../BUILD.json' : '../dist/BUILD.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const hasPage = async (p) => (SHIPPED ? ((await BUILD)?.pages || []).includes('studio/' + p) : exists(p));

// ---------------------------------------------------------------- masthead
function stats() {
  const evo = CARDS.filter((c) => c.req).length;
  const s = [[CAST.length, 'RIDERS'], [CARDS.length, 'PERK CARDS'], [evo, 'EVOLUTIONS'], [Object.keys(WEAPONS).length, 'WEAPONS'],
    [Object.keys(ENEMIES).length, 'KINDS OF DEAD'], [Object.keys(SPELLS).length, 'SPELLS'], [MACHINES.length, 'PERK MACHINES'], [MAX_LEVEL, 'LEVEL CAP'], [clock(RUN_SECONDS), 'TO DAWN']];
  $('#stats').innerHTML = s.map(([v, l]) => `<div class="stat"><b>${esc(v)}</b><span>${l}</span></div>`).join('');
  $('#maxlvl').textContent = MAX_LEVEL;
  const lines = [...RADIO.start, RADIO.min6[0], RADIO.boss[0], RADIO.survivor[0], RADIO.allGears[0], RADIO.low[0], RADIO.roof[0]];
  $('#tickertext').textContent = lines.join('   ///   ');
}

// ---------------------------------------------------------------- the 18-minute director timeline (formulas mirror game.js director())
function timeline() {
  const T = RUN_SECONDS, el = $('#timeline'), pct = (t) => (t / T * 100).toFixed(3) + '%';
  const rate = (m) => 1.3 + m * 0.5, maxR = rate(T / 60);
  const pts = []; for (let t = 0; t <= T; t += 15) pts.push(`${t},${(100 - rate(t / 60) / maxR * 92).toFixed(2)}`);
  let h = `<svg viewBox="0 0 ${T} 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="0,100 ${pts.join(' ')} ${T},100" fill="rgba(224,20,30,.18)" stroke="none"/><polyline points="${pts.join(' ')}" fill="none" stroke="#e0141e" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`;
  const ev = [[90, 'RUNNERS'], [180, 'BLOATERS'], [240, 'BRUTES'], [360, 'MUTATION · NOSFERATU'], [420, 'THE COUNT', 1], [840, 'THE COUNT', 1], [T - 120, 'TWO-MINUTE SIREN'], [T - 60, 'NUKE FLASH']];
  ev.forEach(([t, l, boss], i) => { h += `<div class="ev ${boss ? 'boss' : ''}" style="left:${pct(t)}"><span style="top:${[-2, 18, 38][i % 3]}px">${clock(T - t)} ${l}</span></div>`; });
  // hordes and bounties as ticks on the axis
  let t = 90; while (t < T) { h += `<div title="Horde at ${clock(T - t)}" style="position:absolute;bottom:-1px;left:${pct(t)};transform:translateX(-50%);color:#f44;font-size:11px;line-height:1">▲</div>`; t += Math.max(45, 90 - (t / 60) * 2.5); }
  for (let b = 150; b < T; b += 170) h += `<div title="Hit list bounty at ${clock(T - b)}" style="position:absolute;bottom:12px;left:${pct(b)};transform:translateX(-50%);color:var(--gold);font-size:12px;line-height:1">☠</div>`;
  for (let m = 0; m <= 18; m += 3) h += `<div class="ax" style="left:${pct(m * 60)}">${clock(T - m * 60)}</div>`;
  el.insertAdjacentHTML('beforeend', h);
  $('.legend').insertAdjacentHTML('beforeend', '<span><b style="color:#f44">▲</b> horde (every 90 s, down to 45 s)</span><span><b style="color:var(--gold)">☠</b> hit list bounty</span>');
}

function crew() {
  $('#crew').innerHTML = CAST.map((c) => `<a class="rider" href="models/index.html#${esc(c.id)}"><b>${esc(c.nick)}</b>
    <div class="who">${esc(c.name)} · ${esc(c.hood)}</div><div class="bl">"${esc(c.blurb)}"</div><div class="pk">${esc(c.perk)}</div>
    <div class="wp">Starts with the ${esc(WEAPONS[c.weapon].name)}</div></a>`).join('');
}

// ---------------------------------------------------------------- admin panel, parsed live from ui.js
const AD_INFO = {
  god: 'God mode: nothing can hurt you. Test anything without dying.',
  nospawn: 'Stop spawns: the director stops adding the dead. Quiet streets for testing the city.',
  ts: 'Time scale 0.1 to 3: slow motion to study a fight, or fast-forward to the late game.',
  sr: 'Spawn rate 0 to 6: multiplies the director. 6 is a stress test.',
  lvl: '+1 level: fills XP and deals a hand of cards.', lvl5: '+5 levels: five hands queued back to back.',
  cash: '+$5000: buy perk machines and the Lost & Found box.', blood: 'Full blood: Night Lord (100) is ready.',
  gears: 'All 6 gears: every gear taken. Go straight to the Spire.', reveal: 'Reveal gears: every gear shows on the map for 120 s.',
  count: 'Spawn Count: THE COUNT, the Outerscope CEO, appears near you.', horde: 'Spawn horde: 60 of the dead, mixed for the current minute.',
  hit: 'Hit list now: a new bounty spawns right away.', kill: 'Kill all: everything alive drops.',
  minute: 'Clock to 1:00: the siren, the red timer, the nuke flash.', roof: 'Roof now: straight to the roof finale. The chopper lands in 60 s.',
  heal: 'Heal: full HP, bleeding stopped.', unlock: 'Unlock packs: every booster-pack card added to the save.',
  scrip: '+1000 scrip: for booster packs.', u666: 'Unlock 666: 666 Mode unlocked in the save.',
  card: 'Give card: any perk card, any time, including evolutions.', wpn: 'Weapon: equip any gun, including the DAWNBREAKER.',
  give: 'Give: adds the chosen card at its next level.', reset: 'Reset save: wipes all progress after a confirm.',
};
async function admin() {
  let ui = '';
  try { ui = await (await fetch('../game/src/ui.js', { cache: 'no-store' })).text(); } catch (e) { /* fall back below */ }
  const ctl = [];
  for (const m of ui.matchAll(/<input type="checkbox" id="ad-(\w+)">\s*([^<]+)</g)) ctl.push({ id: m[1], label: '☑ ' + m[2].trim(), wide: 1 });
  for (const m of ui.matchAll(/<label>([^<]+)<input type="range" id="ad-(\w+)" min="([\d.]+)" max="([\d.]+)"/g)) ctl.push({ id: m[2], label: `${m[1].trim()} ${m[3]}–${m[4]}`, wide: 1 });
  for (const m of ui.matchAll(/data-ad="(\w+)"(?: class="(\w+)")?>([^<]+)</g)) if (!['give', 'wpn', 'reset'].includes(m[1])) ctl.push({ id: m[1], label: m[3].trim(), danger: m[2] === 'danger' });
  for (const m of ui.matchAll(/<label>([^<]+)<select id="ad-(\w+)">/g)) ctl.push({ id: m[2], label: m[1].trim() + ' ▾', wide: 1 });
  if (/data-ad="reset"/.test(ui)) ctl.push({ id: 'reset', label: 'Reset save', danger: true, wide: 1 });
  if (!ctl.length) Object.keys(AD_INFO).forEach((id) => ctl.push({ id, label: id }));
  $('#adcontrols').innerHTML = ctl.map((c) => `<div class="b ${c.danger ? 'danger' : ''}" tabindex="0" data-id="${esc(c.id)}" style="${c.wide ? 'grid-column:1/-1;text-align:left' : ''}">${esc(c.label)}</div>`).join('');
  const show = (b) => {
    for (const x of document.querySelectorAll('#adcontrols .b')) x.classList.toggle('on', x === b);
    const info = AD_INFO[b.dataset.id] || 'A new control: added to ui.js since this page was written.';
    const [head, ...rest] = info.split(': ');
    $('#adexplain').innerHTML = `<b class="imp" style="color:#6af;font-size:18px">${esc(rest.length ? head : b.textContent)}</b><br>${esc(rest.length ? rest.join(': ') : info)}`;
  };
  $('#adcontrols').addEventListener('mouseover', (e) => { const b = e.target.closest('.b'); if (b) show(b); });
  $('#adcontrols').addEventListener('focusin', (e) => { const b = e.target.closest('.b'); if (b) show(b); });
  $('#adcontrols').addEventListener('click', (e) => { const b = e.target.closest('.b'); if (b) show(b); });
}

// ---------------------------------------------------------------- framework: live module sizes, .dzm stats, the size comparison
const MODS = [
  ['engine.js', 'THE CORE', 'Renderer (instanced meshes, 270p framebuffer, 20 nearest lights, point sprites, post grade), MeshBuilder, .dzm loader, input (keys, mouse, touch, pad), procedural audio and music, seeded RNG, matrix maths.', 1],
  ['game.js', 'SIMULATION', 'Fixed 60 Hz step: player, horde, bullets, spells, cards, heat, the director, objectives, the crew.'],
  ['world.js', 'THE CITY', 'Seeded 256 m grid: 1 m collision tiles, 2 m flow field, painted ground at 4 px/m (blood stays), the whole static city merged into one mesh.'],
  ['main.js', 'BOOT + LOOP', 'Loads the crew, runs the fixed-step loop, aims the camera, places the lights and submits every instance each frame.'],
  ['ui.js', 'INTERFACE', 'Menus, HUD, perk cards, minimap, world-anchored text, the admin panel.'],
  ['data.js', 'DATA', 'Cast, weapons, enemies, cards, machines, spells, radio lines. Tune here or live in the admin panel.'],
];
const THREE_R170 = 691648; // bytes, three.module.min.js r170 (jsDelivr), core only
async function framework() {
  const sizes = await Promise.all(MODS.map(async ([f]) => { try { const t = await (await fetch('../game/src/' + f, { cache: 'no-store' })).text(); return { b: new Blob([t]).size, l: t.split('\n').length }; } catch (e) { return null; } }));
  $('#arch').innerHTML = MODS.map(([f, role, d, core], i) => `<div class="mod ${core ? 'core' : ''}"><span class="sz">${sizes[i] ? (sizes[i].b / 1024).toFixed(1) + ' KB · ' + sizes[i].l + ' lines' : ''}</span><b>${f}</b><div class="tag">${role}</div><p>${d}</p></div>`).join('');
  const total = sizes.reduce((a, s) => a + (s ? s.b : 0), 0), eng = sizes[0] ? sizes[0].b : 0;
  if (total) {
    const max = THREE_R170, row = (label, b, cls) => `<div class="vsrow"><span>${label}</span><div class="bar ${cls}" style="width:${Math.max(6, b / max * 100).toFixed(1)}%">${(b / 1024).toFixed(0)} KB</div></div>`;
    $('#vs').innerHTML = row('<b>DZ engine</b> (engine.js)', eng, '') + row('<b>The whole game</b> (6 modules, unminified)', total, '') + row('three.js r170, minified core, before a line of game code', THREE_R170, 'them');
  }
  // triangle counts from file sizes: 12-byte header + 6n (padded to 4) + 4n
  const ids = [...CAST.map((c) => c.id), 'zombie'];
  const tri = await Promise.all(ids.map(async (id) => { try { const r = await fetch(`../game/assets/models/${id}_idle.dzm`, { method: 'HEAD' }); const b = +r.headers.get('content-length'); if (!r.ok || !b) return null; const n = (b - 12) % 10 ? (b - 14) / 10 : (b - 12) / 10; return n / 3; } catch (e) { return null; } }));
  const ok = tri.filter((x) => x);
  if (ok.length) $('#dzmstats').innerHTML = `Riders run ${fmt(Math.min(...tri.slice(0, -1).filter(Boolean)))}–${fmt(Math.max(...tri.slice(0, -1).filter(Boolean)))} triangles each; the zombie is ${fmt(tri[tri.length - 1] || 0)}, so a horde of 380 is about ${fmt((tri[tri.length - 1] || 0) * 380 / 1000)}k triangles. Three frames per character (idle, walk A, walk B). <a href="models/index.html">Open the model viewer ▶</a>`;
}

// ---------------------------------------------------------------- reference board
const REFS = {
  ref_01: ['THE WORKSPACE', "The owner's own list. It is this studio's table of contents.", 'the order of this page'],
  ref_02: ['GRAFFITI ALLEY', 'A tight alley of fire escapes and tags under crimson clouds.', '4 m alleys between buildings, red light on brick'],
  ref_03: ['THE BURNING STREET', 'Molten orange cracks in the road between ruined towers.', 'fire as the light source, burning ground'],
  ref_04: ['BLOOD MOON', 'A red full moon over a rubble field and a broken skyline.', 'the blood-moon fog colour and sun angle'],
  ref_05: ['THE BARRICADE', 'A fenced checkpoint with burning barrels and armed survivors.', 'fire barrels, barricades, the quarantine wall'],
  ref_06: ['RED CROSSWALK', 'An empty street drowned in red haze.', 'fog that eats the distance; crosswalk stripes'],
  ref_07: ['RUINED ROOM KIT', 'Low-poly broken interiors with chequered floors.', 'modular low-poly pieces, flat shading'],
  ref_08: ['BLOCK DIORAMA', 'An isometric kit of flat-roofed city blocks.', 'the block grid from above, roofs that read'],
  ref_09: ['WRECK AVENUE', 'Burnt cars and embers in a black-and-red street.', 'car wrecks, embers, red rim light'],
  ref_10: ['TOP-DOWN AVENUE', 'A downtown street from a high angle: lanes, kerbs, storefronts.', 'camera height and road markings'],
  ref_11: ['GREY RUIN', 'Tower blocks and chimneys in smog.', 'silhouettes and density of the skyline'],
  ref_12: ['STRAIGHT DOWN', 'A dark city from above, teal shadows and orange fire.', 'our post grade: teal shadows, warm highs'],
  ref_13: ['PROP KIT', 'A ruined building and its props: crates, dumpsters, signs.', 'the prop list for streets and lots'],
  ref_14: ['SKYLINE ON FIRE', 'A whole city burning at dusk.', 'the title-screen mood'],
  ref_15: ['THE BURNING TOWER', 'A skyscraper on fire with a lit sign on its face.', 'the Outerscope Spire'],
  ref_16: ['CHARACTER SHEET I', 'Turnarounds: the streetwear survivor crew, four zombie types (shambler, runner, riot armour, hazmat), mutants and NPCs.', 'the sheet characters being modelled now'],
  ref_17: ['CHARACTER SHEET II', 'More turnarounds in the same front, side and back layout.', 'the sheet characters being modelled now'],
  ref_18: ['CHARACTER SHEET III', 'The third sheet of survivors, dead and mutants.', 'the sheet characters being modelled now'],
};
async function reference() {
  let files = [];
  if (!SHIPPED) try { const r = await fetch('../art/refs/', { cache: 'no-store' }); if (r.ok) files = [...(await r.text()).matchAll(/href="([^"?]+\.(?:png|jpe?g|webp|gif))"/gi)].map((m) => decodeURIComponent(m[1])); } catch (e) { /* not served */ }
  const local = files.length > 0;
  const keys = local ? files : Object.keys(REFS);
  $('#refnote').textContent = local
    ? `${files.length} images from art/refs/, read live from the project folder. New references dropped there appear here.`
    : 'The reference images are other people\'s work, so the public build carries the notes, not the pictures. Open the studio from the project folder to see the board.';
  $('#refs').innerHTML = keys.map((f) => {
    const k = f.slice(0, 6), info = REFS[k] || [f.replace(/\.[a-z]+$/i, '').replace(/_/g, ' ').toUpperCase(), 'A new reference.', 'to be decided'];
    const sheet = /^ref_1[678]/.test(k);
    const pic = local ? `<img loading="lazy" src="../art/refs/${encodeURIComponent(f)}" alt="${esc(info[0])}">` : `<span>${esc(info[0])}</span>`;
    return `<div class="ref"><div class="pic">${pic}</div><div class="t"><b>${esc(info[0])}</b>${esc(info[1])}<br><em>We take:</em> ${esc(info[2])}${sheet ? ' · <a href="models/index.html">models ▶</a>' : ''}</div></div>`;
  }).join('');
}

// ---------------------------------------------------------------- storyboard from the radio script
function storyboard() {
  const h = HITLIST[0];
  const P = [
    ['18:00', 'THE DROP', RADIO.start[0], 'A far corner of the quarantine wall. The dead are already up.', '#3a0606,#120202'],
    ['18:00', 'THE SPIRE', RADIO.start[1], 'The whole objective in one line. The tower is on the minimap in gold.', '#5a4010,#150b02'],
    ['—', 'FIRST GEAR', RADIO.gear[1 % RADIO.gear.length], 'A cyan beam, a chime, +5,000 score. Five to go.', '#0b4a4a,#021212'],
    ['15:30', 'BOUNTY', `Dispatch: bounty up. ${h.name}, "${h.title}". $${h.reward} on the head.`, 'A gold skull floats over the target. Bounty Hunter pays double.', '#5a4a10,#140f02'],
    ['12:00', 'THEY ARE MUTATING', RADIO.min6[0], 'The dead get faster. Nosferatu in label black start to blink in.', '#3a0d4a,#0c0212'],
    ['11:00', 'THE COUNT HAS RISEN', RADIO.boss[0], '5,200 HP and a boss bar. He comes back at 4:00.', '#6a0010,#140002'],
    ['—', 'A SURVIVOR', RADIO.survivor[0], 'A blue beacon. Find the crew: they shoot with you and pick you up.', '#0a2a5a,#020812'],
    ['—', 'ALL SIX', RADIO.allGears[0], 'The elevator marker lights up on every edge of the screen.', '#0b4a4a,#021212'],
    ['—', 'DEFEND THE ELEVATOR', 'Dispatch: they hear the drill. Everything is coming. HOLD.', 'Hold E for 14 seconds while spawns run at ×1.8.', '#6a2a00,#140600'],
    ['2:00', 'TWO MINUTES', RADIO.low[0], 'Siren. The timer goes red and blinks.', '#7a0008,#1a0002'],
    ['—', 'THE ROOF', RADIO.roof[0], 'The Count follows you up. Sixty seconds.', '#2a2a3a,#06060c'],
    ['00:00', 'DAWN', 'Dispatch: bird on the roof! GET IN!', 'EXTRACTED, or THE CITY IS GONE in a white flash.', '#ff7a1a,#5a0a02'],
  ];
  $('#board').innerHTML = P.map(([t, big, line, act, g]) => `<div class="panel"><div class="scene" style="background:linear-gradient(170deg,${g})"><span class="clk">${esc(t)}</span><span class="big">${esc(big)}</span></div>
    <div class="cap"><i>◉ RADIO</i> ${esc(line)}</div><div class="act">${esc(act)}</div></div>`).join('');
  $('#wanted').innerHTML = HITLIST.map((b) => `<div class="poster"><div class="w">WANTED</div><b>${esc(b.name.toUpperCase())}</b><div>${esc(b.title)}</div>
    <div style="font-size:12px;margin:4px 0">${esc(ENEMY_NAME[b.kind] || b.kind)} · ${fmt(ENEMIES[b.kind].hp * b.hpMul)} HP</div><div class="r">$${fmt(b.reward)}</div></div>`).join('');
}

// ---------------------------------------------------------------- city lab: the game's World generator, live
let WorldMod = null, city = null, layer = 'city', target = null;
const seedOf = (v) => { v = String(v).trim(); return v ? (parseInt(v, 36) || v.split('').reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)) : 1337; }; // ui.js 'start'
function routeOf(wd, W, FF) {
  const FN = W / FF, at = (d, x, z) => { let best = 65535; const cx = Math.floor(x / FF), cz = Math.floor(z / FF);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const X = cx + dx, Z = cz + dz; if (X >= 0 && Z >= 0 && X < FN && Z < FN) best = Math.min(best, d[Z * FN + X]); } return best; };
  let cur = wd.start, left = wd.gearSpots.map((g, i) => ({ ...g, i })), order = [], dist = 0;
  while (left.length) {
    wd.buildFlow(cur[0], cur[1]); const d = wd.flow;
    let bi = 0, bd = Infinity; left.forEach((g, i) => { const v = at(d, g.x, g.z); if (v < bd) { bd = v; bi = i; } });
    if (bd >= 65535) bd = Math.hypot(left[bi].x - cur[0], left[bi].z - cur[1]) / FF;
    dist += bd * FF; const g = left.splice(bi, 1)[0]; order.push(g.i); cur = [g.x, g.z];
  }
  wd.buildFlow(cur[0], cur[1]); let e = at(wd.flow, wd.elevator.x, wd.elevator.z); if (e >= 65535) e = Math.hypot(wd.elevator.x - cur[0], wd.elevator.z - cur[1]) / FF;
  dist += e * FF;
  return { dist, order };
}
function drawCity() {
  const { W, FF } = WorldMod, wd = city.wd, cv = $('#city'), c = cv.getContext('2d'), S = cv.width, k = S / W;
  c.fillStyle = '#1a0a09'; c.fillRect(0, 0, S, S);
  for (const [x0, x1] of wd.blocksX) for (const [z0, z1] of wd.blocksZ) { c.fillStyle = '#2c1714'; c.fillRect(x0 * k, z0 * k, (x1 - x0) * k, (z1 - z0) * k); }
  const LOT = { park: '#1b2612', court: '#2a1830', lot: '#242222', heli: '#2c240e' };
  for (const l of wd.lots) { c.fillStyle = LOT[l.kind] || '#222'; c.fillRect(l.x0 * k, l.z0 * k, (l.x1 - l.x0) * k, (l.z1 - l.z0) * k); }
  if (layer === 'flow') {
    const FN = W / FF, t0 = performance.now(); const tg = target || { x: wd.start[0], z: wd.start[1] };
    wd.buildFlow(tg.x, tg.z); const ms = performance.now() - t0, f = wd.flow; let max = 1; for (const v of f) if (v < 65535 && v > max) max = v;
    const cs = FF * k;
    const ramp = [[255, 226, 110], [255, 120, 20], [190, 20, 10], [70, 6, 6], [26, 4, 4]];   // near → far
    for (let z = 0; z < FN; z++) for (let x = 0; x < FN; x++) {
      const v = f[z * FN + x]; if (v >= 65535) continue;
      const t = Math.min(0.999, v / max) * (ramp.length - 1), i = t | 0, u = t - i, a = ramp[i], b = ramp[i + 1];
      const iso = v % 8 === 0 ? 0.72 : 1;                                   // a contour every 16 m walked
      c.fillStyle = `rgb(${(a[0] + (b[0] - a[0]) * u) * iso | 0},${(a[1] + (b[1] - a[1]) * u) * iso | 0},${(a[2] + (b[2] - a[2]) * u) * iso | 0})`;
      c.fillRect(x * cs, z * cs, cs + 0.5, cs + 0.5);
    }
    c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 1;
    for (let z = 2; z < FN; z += 4) for (let x = 2; x < FN; x += 4) { const px = (x + 0.5) * FF, pz = (z + 0.5) * FF; const d = wd.flowDir(px, pz); if (!d) continue;
      const sx = px * k, sz = pz * k; c.beginPath(); c.moveTo(sx - d[0] * 5, sz - d[1] * 5); c.lineTo(sx + d[0] * 5, sz + d[1] * 5); c.stroke(); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(sx + d[0] * 5 - 1, sz + d[1] * 5 - 1, 2.5, 2.5); }
    city.flowMs = ms; city.flowMax = max * FF;
  }
  for (const b of wd.buildings) {
    const spire = b === wd.meridianB, hq = Math.min(1, b.h / 56);
    c.fillStyle = spire ? '#b08a30' : `rgb(${(b.col[0] * (0.35 + hq * 0.35)) | 0},${(b.col[1] * (0.3 + hq * 0.3)) | 0},${(b.col[2] * (0.3 + hq * 0.3)) | 0})`;
    if (layer === 'flow' && !spire) c.fillStyle = '#120808';
    c.fillRect(b.x0 * k, b.z0 * k, (b.x1 - b.x0) * k, (b.z1 - b.z0) * k);
    c.strokeStyle = '#000'; c.lineWidth = 1; c.strokeRect(b.x0 * k + 0.5, b.z0 * k + 0.5, (b.x1 - b.x0) * k - 1, (b.z1 - b.z0) * k - 1);
  }
  const glow = (x, z, r, col) => { const g = c.createRadialGradient(x * k, z * k, 0, x * k, z * k, r * k); g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,90,0,0)'); c.fillStyle = g; c.fillRect((x - r) * k, (z - r) * k, r * 2 * k, r * 2 * k); };
  if (layer === 'city') {
    c.globalCompositeOperation = 'lighter';
    for (const f of wd.fireBarrels || []) glow(f.x, f.z, 5, 'rgba(255,110,20,.35)');
    for (const f of wd.fires || []) glow(f.x, f.z, 9, 'rgba(255,90,10,.5)');
    for (const s of wd.smokers || []) glow(s.x, s.z, 8, 'rgba(255,70,10,.35)');
    c.globalCompositeOperation = 'source-over';
    for (const p of wd.props) if (p.kind === 'tree') { c.fillStyle = '#2f4a1c'; c.beginPath(); c.arc(p.x * k, p.z * k, 1.6 * k, 0, 7); c.fill(); }
  }
  const dot = (x, z, col, r, shape) => { c.fillStyle = col; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath();
    if (shape === 'd') { c.moveTo(x * k, z * k - r); c.lineTo(x * k + r, z * k); c.lineTo(x * k, z * k + r); c.lineTo(x * k - r, z * k); c.closePath(); } else c.rect(x * k - r, z * k - r, r * 2, r * 2);
    c.stroke(); c.fill(); };
  const label = (s, x, z, col, dy = -10) => { c.font = '13px Impact, "Arial Black", sans-serif'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = '#000';
    const hw = c.measureText(s).width / 2 + 4, lx = Math.max(hw, Math.min(S - hw, x * k)), ly = Math.max(14, Math.min(S - 4, z * k + dy));
    c.strokeText(s, lx, ly); c.fillStyle = col; c.fillText(s, lx, ly); };
  for (const m of wd.machines) { const d = MACHINES.find((q) => q.id === m.id); dot(m.x, m.z, `rgb(${d.col.map((v) => v * 255 | 0)})`, 4); }
  for (const b of wd.boxes) dot(b.x, b.z, '#ffcc33', 5);
  for (const r of wd.relays) dot(r.x, r.z, '#ff3333', 4, 'd');
  for (const s of wd.survivorSpots || []) dot(s.x, s.z, '#33ddff', 5);
  const el = wd.elevator; dot(el.x, el.z, '#ffdd33', 6, 'd'); label('THE SPIRE', el.x, el.z, '#ffdd33', 20);
  city.route.order.forEach((gi, n) => { const g = wd.gearSpots[gi]; dot(g.x, g.z, '#77ffff', 6, 'd'); label(String(n + 1), g.x, g.z, '#77ffff'); });
  const flowHere = layer === 'flow' && !target;
  c.fillStyle = '#fff'; c.beginPath(); c.arc(wd.start[0] * k, wd.start[1] * k, 7, 0, 7); c.fill(); c.strokeStyle = '#000'; c.lineWidth = 2; c.stroke();
  label(flowHere ? 'START · THE HORDE COMES HERE' : 'START', wd.start[0], wd.start[1], '#fff', wd.start[1] < 20 ? 24 : -12);
  if (layer === 'flow' && target) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(target.x * k, target.z * k, 10, 0, 7); c.stroke(); label('THE HORDE COMES HERE', target.x, target.z, '#fff', target.z * k < 40 ? 30 : -16); }
  const run = city.route.dist, kv = [
    ['SEED', city.seed], ['BUILDINGS', wd.buildings.length], ['TALLEST', Math.round(Math.max(...wd.buildings.map((b) => b.h))) + ' m'],
    ['PARKS · COURTS · LOTS · HELI', ['park', 'court', 'lot', 'heli'].map((q) => wd.lots.filter((l) => l.kind === q).length).join(' · ')],
    ['FIRE BARRELS', (wd.fireBarrels || []).length], ['MACHINES · BOXES · RELAYS', `${wd.machines.length} · ${wd.boxes.length} · ${wd.relays.length}`],
    ['GEAR ROUTE (WALKED)', fmt(run) + ' m'], ['AT 6 m/s · SPRINTING', `${clock(run / 6)} · ${clock(run / 9.6)}`],
    ['CITY BUILT IN', city.genMs.toFixed(1) + ' ms'],
  ];
  if (layer === 'flow') kv.push(['FLOW FIELD BUILT IN', city.flowMs.toFixed(2) + ' ms'], ['FARTHEST WALK', fmt(city.flowMax) + ' m']);
  $('#citykv').innerHTML = kv.map(([a, b]) => `<span>${a}</span><b>${esc(b)}</b>`).join('');
}
function buildCity(v) {
  const seed = seedOf(v), t0 = performance.now();
  const wd = new WorldMod.World(seed), genMs = performance.now() - t0;
  city = { seed, wd, genMs, route: routeOf(wd, WorldMod.W, WorldMod.FF) }; target = null; drawCity();
  for (const b of document.querySelectorAll('#scan button')) b.classList.toggle('on', +b.dataset.seed === seed);
}
async function scan() {
  const box = $('#scan'), N = 32, res = [];
  for (let s = 1; s <= N; s++) { const wd = new WorldMod.World(s); res.push({ s, d: routeOf(wd, WorldMod.W, WorldMod.FF).dist }); if (s % 4 === 0) await new Promise((r) => setTimeout(r, 0)); }
  const lo = Math.min(...res.map((r) => r.d)), hi = Math.max(...res.map((r) => r.d));
  box.innerHTML = res.map((r) => `<button data-seed="${r.s}" title="Seed ${r.s}: ${fmt(r.d)} m" aria-label="Seed ${r.s}, ${fmt(r.d)} metres" style="height:${(18 + (r.d - lo) / (hi - lo || 1) * 82).toFixed(0)}%"></button>`).join('');
  $('#scanlo').textContent = `${fmt(lo)} m`; $('#scanhi').textContent = `${fmt(hi)} m`;
  for (const b of box.querySelectorAll('button')) b.classList.toggle('on', +b.dataset.seed === city?.seed);
}
async function cityLab() {
  try { WorldMod = await import('../game/src/world.js'); } catch (e) { $('#cityhint').textContent = 'The world generator could not load here: ' + e.message; return; }
  const go = () => buildCity($('#seedin').value);
  $('#seedgo').addEventListener('click', go);
  $('#seedin').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  $('#seedrnd').addEventListener('click', () => { $('#seedin').value = (Math.random() * 36 ** 5 | 0).toString(36); go(); });
  const setLayer = (l) => { layer = l; $('#ly-city').classList.toggle('on', l === 'city'); $('#ly-flow').classList.toggle('on', l === 'flow'); drawCity();
    $('#cityhint').textContent = l === 'flow' ? 'Click anywhere: the horde\'s flow field rebuilds toward that point. Bright is close, dark red is far, black is wall. Ticks show which way each cell walks.' : 'Gold: the Spire. Cyan: gears, numbered in walking order. White: the start. Blue: crew waiting. Red diamonds: relays. Gold squares: Lost & Found. Coloured squares: perk machines.'; };
  $('#ly-city').addEventListener('click', () => setLayer('city')); $('#ly-flow').addEventListener('click', () => setLayer('flow'));
  $('#city').addEventListener('click', (e) => { const r = e.target.getBoundingClientRect(), W = WorldMod.W; target = { x: (e.clientX - r.left) / r.width * W, z: (e.clientY - r.top) / r.height * W }; if (layer !== 'flow') setLayer('flow'); else drawCity(); });
  // the game reads typed seeds as base 36, so write the scanned seed back in base 36
  $('#scan').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { $('#seedin').value = (+b.dataset.seed).toString(36); go(); } });
  go(); scan();
}

async function playtests() {
  let tests = [];
  try { const j = await (await fetch('playtests.json', { cache: 'no-store' })).json(); tests = Array.isArray(j) ? j : (j.tests || []); } catch (e) { /* no log yet */ }
  const rows = tests.map((t) => `<tr><td>${esc(t.date || '')}</td><td>${esc(t.build || '')}</td><td>${esc(t.tester || '')}</td><td><code>${esc(t.seed ?? '')}</code></td><td>${esc(t.rider || '')}</td>
    <td class="${/extract|won/i.test(t.result || '') ? 'ok' : 'bad'}">${esc(t.result || '')}</td><td class="n">${esc(t.time || '')}</td><td class="n">${esc(t.level ?? '')}</td><td class="n">${esc(t.gears ?? '')}</td><td>${esc(t.notes || '')}</td><td class="n">${esc(t.fun ?? '')}</td></tr>`);
  for (let i = tests.length; i < Math.max(5, tests.length + 2); i++) rows.push(`<tr class="slot"><td>slot ${i + 1}</td><td>build</td><td>who</td><td>seed</td><td>rider</td><td>result</td><td class="n">m:ss</td><td class="n">lv</td><td class="n">/6</td><td>waiting for a playtest</td><td class="n">%</td></tr>`);
  $('#ptlog tbody').innerHTML = rows.join('');
}

// ---------------------------------------------------------------- spells, cards, weapons, machines, enemies
let HEAT = ['COLD', 'WARM', 'HOT', 'ON FIRE', 'BLAZING', 'INFERNO', 'UNTOUCHABLE', 'LEGEND'];
function spells() {
  const extra = [{ key: 'T', name: 'Talk Trash', cd: 8, cost: 0, desc: 'Heat multiplier up, damage up, and every zombie in earshot comes running.' },
    { key: 'V', name: 'Counter-kill', cd: null, cost: 0, desc: 'Execute a zombie the moment it lunges. Watch for the red V.' },
    { key: 'C', name: 'Bandage', cd: null, cost: 0, desc: 'Stops bleeding. You start with two; more drop from the dead.' }];
  $('#spelltab tbody').innerHTML = [...Object.values(SPELLS), ...extra].map((s) => `<tr><td><span class="tag">${esc(s.key)}</span></td><td class="imp" style="font-size:16px">${esc(s.name)}</td>
    <td class="n">${s.cd == null ? '—' : s.cd + ' s'}</td><td class="n">${s.cost || '—'}</td><td>${esc(s.desc)}</td></tr>`).join('');
}
let catOn = new Set(Object.keys(CATS)), packOnly = false;
function cards() {
  const by = (cat) => CARDS.filter((c) => c.cat === cat).length;
  $('#cardsum').textContent = `${CARDS.length} cards: ${Object.keys(CATS).map((k) => `${by(k)} ${CATS[k].name.toLowerCase()}`).join(', ')}. ${CARDS.filter((c) => c.pack).length} are locked in booster packs (300 scrip, 3 cards a pack).`;
  $('#chips').innerHTML = Object.entries(CATS).map(([k, v]) => `<button class="chip on" style="--c:${v.col}" data-cat="${k}" aria-pressed="true">${CAT_GLYPH[k]} ${v.name} ${by(k)}</button>`).join('') +
    `<button class="chip" style="--c:#ffcc33" data-pack="1" aria-pressed="false">BOOSTER PACK ONLY</button>`;
  $('#chips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    if (b.dataset.pack) packOnly = !packOnly; else if (catOn.size === Object.keys(CATS).length) catOn = new Set([b.dataset.cat]); else catOn.has(b.dataset.cat) ? catOn.delete(b.dataset.cat) : catOn.add(b.dataset.cat);
    if (!catOn.size) catOn = new Set(Object.keys(CATS));
    for (const c of document.querySelectorAll('#chips .chip')) { const on = c.dataset.pack ? packOnly : catOn.has(c.dataset.cat); c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); }
    grid();
  });
  const grid = () => { $('#cardgrid').innerHTML = CARDS.filter((c) => catOn.has(c.cat) && (!packOnly || c.pack)).map((c) => `<div class="card r${c.rar} ${c.cat === 'evo' ? 'evo' : ''}" style="--cat:${CATS[c.cat].col}">
    <div class="band">${CATS[c.cat].name}</div>${c.pack ? '<span class="lock">PACK</span>' : ''}<div class="glyph">${CAT_GLYPH[c.cat]}</div><div class="cname">${esc(c.name)}</div>
    <div class="rar">${RARITY[c.rar]}${c.max > 1 ? ' · MAX ' + c.max : ''}</div><div class="desc">${esc(c.desc)}</div></div>`).join(''); };
  grid();
  const byId = Object.fromEntries(CARDS.map((c) => [c.id, c]));
  $('#evos').innerHTML = CARDS.filter((c) => c.req).map((c) => `<div class="recipe">${Object.entries(c.req).map(([id, n]) => { const q = byId[id]; return `<span class="ing" style="--c:${CATS[q.cat].col}">${esc(q.name)}${n > 1 ? ' ×' + n : ''}</span>`; }).join('<span class="op">+</span>')}
    <span class="op">→</span><span class="out">${esc(c.name)}</span><div class="d">${esc(c.desc)}</div></div>`).join('');
  $('#odds').innerHTML = [0, 1, 2, 3].map((L) => { const w = [60, 28 + L * 6, 10 + L * 4, 2 + L * 2], t = w.reduce((a, b) => a + b, 0);
    return `<div class="row"><span>${L ? 'Lucky Penny ' + L : 'Base'}</span><div class="stack">${w.map((v, i) => `<div style="width:${(v / t * 100).toFixed(1)}%;background:${RAR_COL[i]}" title="${RARITY[i]} ${(v / t * 100).toFixed(1)}%">${(v / t * 100).toFixed(0)}%</div>`).join('')}</div></div>`; }).join('') +
    `<div class="legend" style="margin-top:4px">${RARITY.map((r, i) => `<span><i style="background:${RAR_COL[i]};height:10px"></i>${r}</span>`).join('')}</div>`;
  const heatCol = ['#888', '#fc6', '#fa3', '#f73', '#f43', '#f24', '#f2a', '#fff'];
  const drawHeat = () => { $('#heat').innerHTML = HEAT.map((n, i) => `<span class="imp" style="padding:4px 8px;background:#120404;border:2px solid #000;color:${heatCol[i] || '#fff'};font-size:15px">${esc(n)} ×${i + 1}</span>`).join(''); };
  drawHeat();
  import('../game/src/game.js').then((m) => { if (m.HEAT_NAMES) { HEAT = m.HEAT_NAMES; drawHeat(); } }).catch(() => { });
}
function arsenal() {
  const maxDps = Math.max(...Object.values(WEAPONS).map((w) => w.dmg * w.rate * w.pellets));
  const cardW = Object.fromEntries(CARDS.filter((c) => c.weapon).map((c) => [c.weapon, c]));
  $('#wtab tbody').innerHTML = Object.entries(WEAPONS).map(([k, w]) => {
    const dps = w.dmg * w.rate * w.pellets, sp = [];
    if (w.pellets > 1) sp.push(`${w.pellets} pellets`); if (w.knock) sp.push(`knockback ×${w.knock}`); if (w.slow) sp.push(`you move ×${w.slow}`);
    if (w.vamp) sp.push(`×${w.vamp} vs vampires`); if (w.boom) sp.push(`${w.boom} m blast`); if (w.wonder) sp.push('wonder weapon');
    const where = []; const starters = CAST.filter((c) => c.weapon === k).map((c) => c.nick);
    if (starters.length) where.push(starters.length === CAST.length ? 'everyone starts with it' : starters.length > 2 ? `starter (${starters.length} riders)` : `starter: ${starters.join(', ')}`);
    if (cardW[k]) where.push(`card${cardW[k].pack ? ' (pack)' : ''}`);
    const bx = BOX_POOL.filter((q) => q === k).length; if (bx) where.push(`box ${Math.round(bx / BOX_POOL.length * 100)}%`);
    return `<tr><td class="imp" style="font-size:16px;color:${w.wonder ? 'var(--gold)' : '#fff'}">${esc(w.name)}</td><td class="n">${w.dmg}</td><td class="n">${w.rate}/s</td>
      <td style="white-space:nowrap"><span class="dps" style="width:${(dps / maxDps * 90).toFixed(0)}px"></span>${fmt(dps)}</td><td class="n">${w.mag}</td><td class="n">${w.reload} s</td><td class="n">${w.pierce || '—'}</td><td>${esc(sp.join(' · ') || '—')}</td><td>${esc(where.join(' · '))}</td></tr>`;
  }).join('');
  $('#mtab tbody').innerHTML = MACHINES.map((m) => `<tr><td class="imp" style="font-size:16px"><span class="sw" style="background:rgb(${m.col.map((v) => v * 255 | 0)})"></span>${esc(m.name)}</td><td class="n">$${fmt(m.cost)}</td><td>${esc(m.desc)}</td></tr>`).join('') +
    '<tr><td class="imp" style="font-size:16px"><span class="sw" style="background:#ffcc33"></span>LOST &amp; FOUND</td><td class="n">$950</td><td>A random weapon from the box (never the one in your hands)</td></tr>';
  $('#etab tbody').innerHTML = Object.entries(ENEMIES).map(([k, e]) => { const t = [];
    if (e.boss) t.push('boss'); else if (e.elite) t.push('elite'); if (e.vamp) t.push('vampire'); if (e.blink) t.push('blinks'); if (e.burst) t.push('bursts on death'); if (e.wide) t.push('wide');
    return `<tr><td class="imp" style="font-size:16px;color:${e.boss ? '#f44' : '#fff'}">${esc(ENEMY_NAME[k] || k)}</td><td class="n">${fmt(e.hp)}</td><td class="n">${e.speed[0] === e.speed[1] ? e.speed[0] : e.speed.join('–')}</td><td class="n">${e.dmg}</td><td class="n">${e.xp}</td><td class="n">$${fmt(e.cash)}</td><td>${t.join(' · ') || '—'}</td></tr>`; }).join('');
}

// ---------------------------------------------------------------- is it fun?
const QS = [
  ['first', 'THE FIRST 60 SECONDS', 'I knew what to do (find the gears) without reading anything.'],
  ['shoot', 'THE GUN FEELS GOOD', 'Hits land: flash, knockback, blood. I wanted to keep shooting.'],
  ['pressure', 'HUNTED', 'By minute six I felt the horde closing in, not just walking at me.'],
  ['cards', 'CARD PICKS HURT', 'At least one hand made me hesitate. At least one made me grin.'],
  ['build', 'MY BUILD WAS MINE', 'This run played differently from the last one.'],
  ['vamp', 'VAMPIRE IN MY HANDS', 'I used Dash, Nova, Feed or Night Lord without thinking about keys.'],
  ['style', 'PLAYING LOUD PAYS', 'I taunted or counter-killed on purpose, and heat felt worth it.'],
  ['find', 'GEARS ARE FINDABLE', 'Signal, relays and cards got me to the gears without frustration.'],
  ['finale', 'THE FINALE LANDS', 'The Spire, the elevator hold and the roof felt like a climax.'],
  ['read', 'READABLE AT 270p', 'I could tell threats apart: runners, brutes, bloaters, vampires.'],
  ['smooth', 'SMOOTH', 'No hitches on this machine (admin panel fps).'],
  ['again', 'RUN IT BACK', 'When it ended, I hit RUN IT BACK straight away.'],
];
const CHECK = ['Boots on a fresh browser with no console errors', 'Silent with ?mute=1', 'First level-up inside the first minute', 'A full 18-minute run with no stall',
  '60 fps at 270p on a laptop GPU', 'Touch sticks work on a phone', 'A gamepad plays it', 'Scrip, packs and settings survive a reload',
  'The 666 Mode unlock works', 'Studio, models, museum and story open from the landing page'];
function fun() {
  const st = store.get('deadline_studio_fun', { s: {}, notes: '', check: {} });
  $('#score').innerHTML = QS.map(([id, t, d]) => `<div class="q"><div><b>${t}</b><span>${d}</span></div><div class="pips" role="group" aria-label="${t}">${[1, 2, 3, 4, 5].map((n) => `<button data-q="${id}" data-n="${n}" aria-label="${n} of 5">${n}</button>`).join('')}</div></div>`).join('');
  $('#checklist').innerHTML = CHECK.map((c, i) => `<li style="list-style:none;margin-left:-18px"><label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" data-c="${i}" style="width:20px;height:20px;accent-color:#e0141e">${esc(c)}</label></li>`).join('');
  $('#funnotes').value = st.notes || '';
  const paint = () => {
    for (const b of document.querySelectorAll('.pips button')) b.classList.toggle('on', (st.s[b.dataset.q] || 0) >= +b.dataset.n);
    for (const c of document.querySelectorAll('#checklist input')) c.checked = !!st.check[c.dataset.c];
    const v = Object.values(st.s), n = v.length;
    if (!n) { $('#vnum').textContent = '--'; $('#vbar').style.width = '0'; $('#vtext').textContent = 'SCORE A RUN'; return; }
    const pct = Math.round(v.reduce((a, b) => a + b, 0) / (n * 5) * 100);
    $('#vnum').textContent = pct + '%'; $('#vbar').style.width = pct + '%';
    const low = QS.filter(([id]) => st.s[id]).sort((a, b) => st.s[a[0]] - st.s[b[0]])[0];
    $('#vtext').textContent = (pct >= 85 ? 'SHIP IT' : pct >= 70 ? 'ALMOST. FIX: ' + low[1] : pct >= 50 ? 'NOT YET. START WITH: ' + low[1] : 'BACK TO THE LAB') + `  ·  ${n}/${QS.length} SCORED`;
  };
  const save = () => { store.set('deadline_studio_fun', st); paint(); };
  $('#score').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const q = b.dataset.q, n = +b.dataset.n; st.s[q] = st.s[q] === n ? n - 1 : n; if (!st.s[q]) delete st.s[q]; save(); });
  $('#checklist').addEventListener('change', (e) => { const c = e.target.closest('input'); if (c) { st.check[c.dataset.c] = c.checked; save(); } });
  $('#funnotes').addEventListener('input', (e) => { st.notes = e.target.value; store.set('deadline_studio_fun', st); });
  $('#funreset').addEventListener('click', () => { st.s = {}; st.notes = ''; $('#funnotes').value = ''; save(); });
  $('#funcopy').addEventListener('click', async () => {
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const txt = [`DEADLINE: ATLANTA fun scorecard, ${day}: ${$('#vnum').textContent}`, ...QS.map(([id, t]) => `${st.s[id] ? st.s[id] + '/5' : ' -  '}  ${t}`), st.notes ? `Fix first: ${st.notes}` : ''].filter(Boolean).join('\n');
    try { await navigator.clipboard.writeText(txt); $('#funmsg').textContent = 'Copied.'; } catch (e) { $('#funmsg').textContent = 'Copy was blocked here; select the text below.'; $('#funnotes').value = txt; }
  });
  paint();
  const xs = []; for (let l = 1; l < MAX_LEVEL; l++) xs.push(xpNeed(l));
  const mx = Math.max(...xs), tot = xs.reduce((a, b) => a + b, 0);
  $('#xpbars').innerHTML = xs.map((v, i) => `<div style="height:${(v / mx * 100).toFixed(1)}%" title="LV ${i + 1} → ${i + 2}: ${v} XP"></div>`).join('');
  $('#xptotal').textContent = `${fmt(tot)} XP to reach LV ${MAX_LEVEL} ≈ ${fmt(tot / ENEMIES.walker.xp)} walker kills`;
}

// ---------------------------------------------------------------- publish: build stamp and sister pages
async function publish() {
  const b = await BUILD;
  if (b) {
    const broken = Array.isArray(b.broken) ? b.broken : [], named = Array.isArray(b.realNames) ? b.realNames : [];
    $('#buildkv').innerHTML = [['BUILT', b.built], ['BUILD ID', b.id], ['FILES', fmt(b.files)], ['SIZE', (b.bytes / 1048576).toFixed(2) + ' MB'],
      ['MODELS', fmt(b.models)], ['LINK CHECK', broken.length ? `${broken.length} BROKEN: ${broken.join(' · ')}` : 'ALL LINKS RESOLVE'],
      ['NAME GUARD', named.length ? `REAL NAMES IN ${named.join(', ')}` : 'CLEAN: NO REAL ARTISTS OR LABELS'],
      ['LIVE AT', b.baseUrl || (SHIPPED ? location.href.replace(/studio\/index\.html.*$/, '') : 'not published from this build yet')]]
      .map(([a, v]) => `<span>${a}</span><b>${esc(v)}</b>`).join('');
  }
  const extra = [['story/index.html', 'STORY'], ['arsenal/index.html', 'ARSENAL'], ['world/index.html', 'WORLD KIT'], ['map/index.html', 'MAP']];
  const have = await Promise.all(extra.map(([p]) => hasPage(p)));
  const museum = $('#nav-museum');
  extra.forEach(([p, label], k) => { if (have[k]) museum.insertAdjacentHTML('beforebegin', `<a class="out" href="${p}">${label}</a>`); });
  if (!(await hasPage('museum/index.html'))) { museum.classList.add('dim'); museum.title = 'The museum is being curated'; }
  if (!have[0]) { $('#storynote').textContent = 'The lore team is writing it now. The link goes live the moment it lands.'; $('#storylink').classList.add('dim'); }
}

stats(); timeline(); crew(); storyboard(); spells(); cards(); arsenal(); fun();
admin(); framework(); reference(); playtests(); publish(); cityLab();
