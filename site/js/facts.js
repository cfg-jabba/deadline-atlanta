// The site's data layer. Everything the site says about the game comes from here, and everything here comes from the game.
//   - lists (cast, weapons, enemies, cards, machines, spells, hit list, radio) import straight from game/src/data.js
//   - the world's cast and voice from game/src/roster.js, controls from pad.js, fits from cosmetics.js (each optional)
//   - pacing numbers live inside game.js/main.js/ui.js code, so they are read from the source with named patterns. If the lead
//     exports PACING from data.js, those keys win. Every pattern has the value it had when written as a fallback, and a miss is
//     logged (open any page with ?debug to see which facts fell back).
import * as DS from '../../game/src/data.js';

const GAME = new URL('../../game/src/', import.meta.url);
const tryImport = async (base, f) => { try { return await import(new URL(f, base).href); } catch (e) { console.warn('[facts] optional module missing:', f, e.message); return null; } };
const text = async (base, f) => { try { const r = await fetch(new URL(f, base), { cache: 'no-store' }); return r.ok ? await r.text() : ''; } catch (e) { return ''; } };

export const DATA = DS;
export const misses = [];

// a small, safe arithmetic evaluator for things like "7 * 60" (numbers, + - * / and parentheses only)
const arith = (s) => { if (!/^[\d\s.+\-*/()]+$/.test(s)) return NaN; try { return Function('"use strict";return (' + s + ')')(); } catch (e) { return NaN; } };

let STRICT = false;
function pick(src, key, re, fallback, map = (m) => +m[1]) {
  const m = src.match(re);
  let v = m ? map(m) : undefined;
  if (v === undefined || (typeof v === 'number' && Number.isNaN(v))) {
    misses.push(key);
    if (STRICT) return null;                          // snapshots record "not in this build", never a borrowed number
    console.warn(`[facts] ${key}: pattern missed, using ${JSON.stringify(fallback)}`); v = fallback;
  }
  return v;
}

let _facts = null;
export function facts() { return _facts || (_facts = load()); }
// another copy of the game's source (an old build, for patch notes): strict, no fallbacks, no optional modules
export function factsFrom(srcBase) { return load(new URL(srcBase, location.href), true); }

async function load(base = GAME, strict = false) {
  STRICT = strict;
  const D = base === GAME ? DS : await import(new URL('data.js', base).href);
  const [game, main, ui, roster, pad, cos, gm] = await Promise.all([
    text(base, 'game.js'), text(base, 'main.js'), text(base, 'ui.js'),
    strict ? null : tryImport(base, 'roster.js'), strict ? null : tryImport(base, 'pad.js'), strict ? null : tryImport(base, 'cosmetics.js'), strict ? null : tryImport(base, 'game.js')]);
  const P = D.PACING || {};
  const f = (key, re, fb, map, src = game) => (key in P ? P[key] : pick(src, key, re, fb, map));

  const plan = f('gearPlan', /const plan = (\[\[[^;]*?\]\]);/, [['loose', 0], ['loose', 0], ['carrier', 150], ['drill', 300], ['hot', 480], ['warden', 660]],
    (m) => JSON.parse(m[1].replace(/'/g, '"')));
  const pace = {
    run: D.RUN_SECONDS, maxLevel: D.MAX_LEVEL,
    gearPlan: plan,
    drillSec: f('drillSec', /g\.drill \+ dt \/ ([\d.]+)/, 12),
    elevatorSec: f('elevatorSec', /el\.progress \+ dt \/ ([\d.]+)/, 30),
    roofSec: f('roofSec', /!R\.heli && R\.t > ([\d.]+)/, 75),
    relayCd: f('relayCd', /rl\.cd = ([\d.]+); this\.revealT/, 90),
    relayReveal: f('relayReveal', /this\.revealT = ([\d.]+);/, 45),
    relayPull: f('relayPull', /nx\.unlockT - ([\d.]+)\)/, 60),
    boxCost: f('boxCost', /if \(p\.cash >= (\d+)\) \{ p\.cash -= \d+; b\.roll/, 950),
    firstHorde: f('firstHorde', /this\.hordeT = (\d+);/, 90),
    horde: f('horde', /this\.hordeT = Math\.max\((\d+), (\d+) - m \* ([\d.]+)\)/, { min: 45, base: 90, per: 2.5 }, (m) => ({ min: +m[1], base: +m[2], per: +m[3] })),
    hordeSize: f('hordeSize', /12 \+ m \* (\d+) \| 0/, 4),
    firstHit: f('firstHit', /this\.hitT = (\d+);/, 150),
    hitEvery: f('hitEvery', /this\.hitT = (\d+); const h = HITLIST/, 170),
    bossTimes: f('bossTimes', /this\.bossTimes = \[([^\]]*)\]/, [420, 840], (m) => m[1].split(',').map((s) => arith(s.trim()))),
    mutateMin: f('mutateMin', /if \(m > (\d+) && !this\.said\.m6\)/, 6),
    sirenSec: f('sirenSec', /this\.timeLeft < (\d+) && !this\.said\.low/, 120),
    rate: f('rate', /let rate = \(([\d.]+) \+ m \* ([\d.]+)\)/, { base: 0.7, per: 0.42 }, (m) => ({ base: +m[1], per: +m[2] })),
    cap: f('cap', /\|\| (\d+)\), (\d+) \+ m \* (\d+)\)/, { max: 260, base: 45, per: 28 }, (m) => ({ max: +m[1], base: +m[2], per: +m[3] })),
    elevatorRate: f('elevatorRate', /if \(this\.phase === 'elevator'\) rate \*= ([\d.]+)/, 1.8),
    kinds: f('kinds', /pickKind\(m\) \{([\s\S]*?)\n  \}/, null, (m) => {
      const out = {}; for (const r of m[1].matchAll(/if \(m > ([\d.]+)[^)]*\) return '(\w+)'/g)) out[r[2]] = +r[1]; return Object.keys(out).length ? out : undefined;
    }),
    bleedChance: f('bleedChance', /this\.r\(\) < ([\d.]+) \* \(1 - this\.s\.bleedRes\)/, 0.28),
    bleedMax: f('bleedMax', /p\.bleed = Math\.min\((\d+), p\.bleed \+ 1\)/, 5),
    bleedDps: f('bleedDps', /this\.hurt\(p\.bleed \* ([\d.]+) \* dt, true\)/, 1.1),
    bandages: f('bandages', /bandages: (\d+),/, 2),
    bandageSec: f('bandageSec', /p\.bandT = ([\d.]+); A\.play\('reload'\)/, 1.1),
    bandageHeal: f('bandageHeal', /p\.bleed = 0; p\.hp = Math\.min\(s\.hpMax, p\.hp \+ (\d+)\); this\.text\(p\.x, p\.z, 'BANDAGED'/, 10),
    breathSec: f('breathSec', /\(p\.lastHurt \|\| -9\) > ([\d.]+) && p\.bleed <= 0/, 5),
    breathHps: f('breathHps', /p\.bleed <= 0\) p\.hp = Math\.min\(s\.hpMax, p\.hp \+ ([\d.]+) \* dt\)/, 2.5),
    heatHold: f('heatHold', /p\.heatT = ([\d.]+);\s*\n?\s*while \(p\.heat >= 1\)/, 2.5),
    heatCash: f('heatCash', /\(1 \+ p\.tier \* ([\d.]+)\)/, 0.25),
    joinRadius: f('joinRadius', /Math\.hypot\(v\.x - p\.x, v\.z - p\.z\) < (\d+)\) \{ v\.state = 'follow'/, 5),
    draw: f('draw', /const wts = \[(\d+), (\d+) \+ s\.luck \* (\d+), (\d+) \+ s\.luck \* (\d+), (\d+) \+ s\.luck \* (\d+)\]/,
      { base: [60, 28, 10, 2], luck: [0, 6, 4, 2] }, (m) => ({ base: [+m[1], +m[2], +m[4], +m[6]], luck: [0, +m[3], +m[5], +m[7]] })),
    scrip: f('scrip', /Math\.round\(p\.score \/ (\d+) \+ p\.kills \* ([\d.]+) \+ \(this\.phase === 'won' \? (\d+) : 0\) \+ saved \* (\d+)\) \* \(this\.m666 \? (\d+) : 1\)/,
      { score: 400, kill: 0.5, win: 400, saved: 100, m666: 3 }, (m) => ({ score: +m[1], kill: +m[2], win: +m[3], saved: +m[4], m666: +m[5] })),
    packCost: f('packCost', /s\.scrip < (\d+) \|\| !locked\.length/, 300, undefined, ui),
    packSize: f('packSize', /for \(let i = 0; i < (\d+) && locked\.length/, 3, undefined, ui),
    m666: {
      spawn: f('m666spawn', /this\.admin\.spawnMul \* \(this\.m666 \? ([\d.]+) : 1\)/, 1.8),
      cap: f('m666cap', /45 \+ m \* \d+\) \* \(this\.m666 \? ([\d.]+) : 1\)/, 1.25),
      hp: f('m666hp', /hpScale = \(1 \+ m \* [\d.]+\) \* \(this\.m666 \? ([\d.]+) : 1\)/, 2),
      speed: f('m666speed', /\* \(this\.m666 \? ([\d.]+) : 1\),/, 1.15),
      bite: f('m666bite', /this\.hurt\(z\.d\.dmg \* \(this\.m666 \? ([\d.]+) : 1\)\)/, 1.5),
      dmg: f('m666dmg', /if \(this\.m666\) dmg \*= ([\d.]+)/, 0.85),
      cash: f('m666cash', /\(1 \+ p\.tier \* [\d.]+\) \* \(this\.m666 \? ([\d.]+) : 1\)/, 1.5),
      xp: f('m666xp', /const xpv = d\.xp \* \(this\.m666 \? ([\d.]+) : 1\)/, 1.5),
    },
    quality: f('quality', /const QUALITY = \{([^}]*)\}/, { potato: 180, classic: 270, crisp: 400 },
      (m) => Object.fromEntries([...m[1].matchAll(/(\w+): (\d+)/g)].map((r) => [r[1], +r[2]])), main),
    maxZ: f('maxZ', /\[(\d+), (\d+), (\d+)\]\.map\(\(q\) => `<button class="\$\{st\.maxZ/, [150, 260, 380], (m) => [+m[1], +m[2], +m[3]], ui),
    // moves and spells
    speed: f('speed', /let spd = ([\d.]+) \* s\.move \* \(sprint \? ([\d.]+) : 1\)/, { base: 6, sprint: 1.6 }, (m) => ({ base: +m[1], sprint: +m[2] })),
    stamina: f('stamina', /p\.stam -= (\d+) \* dt; else if \(!sprint\) p\.stam = Math\.min\(s\.stamMax, p\.stam \+ (\d+) \* s\.stamRegen/, { drain: 24, regen: 18 }, (m) => ({ drain: +m[1], regen: +m[2] })),
    dodge: f('dodge', /p\.iframe = Math\.max\(p\.iframe, ([\d.]+)\); p\.dodgeCd = ([\d.]+);/, { iframe: 0.25, cd: 1.6 }, (m) => ({ iframe: +m[1], cd: +m[2] })),
    dashSec: f('dashSec', /p\.dashT = s\.mist \? ([\d.]+) : ([\d.]+);/, 0.18, (m) => +m[2]),
    nova: f('nova', /r: ([\d.]+) \* s\.novaR, dmg: (\d+) \* s\.novaDmg/, { r: 7.5, dmg: 90 }, (m) => ({ r: +m[1], dmg: +m[2] })),
    feed: f('feed', /p\.hp \+ (\d+) \* s\.feed\); p\.blood = Math\.min\((\d+), p\.blood \+ (\d+) \* s\.blood\)/, { heal: 22, max: 100, blood: 25 }, (m) => ({ heal: +m[1], max: +m[2], blood: +m[3] })),
    feedReach: f('feedReach', /const z = this\.nearestZ\(p\.x, p\.z, ([\d.]+)\);\s*\n\s*if \(!z \|\| z\.d\.boss\)/, 2.6),
    bloodStart: f('bloodStart', /blood: (\d+), xp: 0/, 40),
    lord: f('lord', /\(p\.lordT > 0 \? ([\d.]+) : 1\)[\s\S]*?if \(p\.lordT > 0\) dmg \*= ([\d.]+)/, { speed: 1.35, dmg: 1.5 }, (m) => ({ speed: +m[1], dmg: +m[2] })),
    taunt: f('taunt', /p\.tauntCd = (\d+); p\.tauntT = (\d+);/, { cd: 8, dur: 5 }, (m) => ({ cd: +m[1], dur: +m[2] })),
    tauntReach: f('tauntReach', /this\.near\(p\.x, p\.z, (\d+)\)\) z\.taunted = (\d+)/, 25),
    tauntDmg: f('tauntDmg', /if \(p\.tauntT > 0\) dmg \*= 1 \+ ([\d.]+)/, 0.2),
    counter: f('counter', /for \(const z of this\.near\(p\.x, p\.z, ([\d.]+)\)\) if \(z\.atkT > 0[\s\S]*?boss \? (\d+) \* s\.dmg : 1e9/, { reach: 2.4, boss: 600 }, (m) => ({ reach: +m[1], boss: +m[2] })),
    heatGain: f('heatGain', /this\.addHeat\(\(crit \? ([\d.]+) : ([\d.]+)\) \+ \(d\.elite \? ([\d.]+) : 0\) \+ \(o\.counter \? ([\d.]+) : 0\)\)/,
      { crit: 0.12, kill: 0.07, elite: 0.3, counter: 0.3 }, (m) => ({ crit: +m[1], kill: +m[2], elite: +m[3], counter: +m[4] })),
    heatDecay: f('heatDecay', /p\.heat -= dt \* ([\d.]+); if \(p\.heat < 0\)/, 0.35),
    armorCap: f('armorCap', /dmg \*= \(1 - Math\.min\(([\d.]+), s\.armor\)\)/, 0.7),
    // the gear signals in detail
    carrier: f('carrier', /ENEMIES\[kind\]\.hp \* \(warden \? (\d+) : (\d+)\) \* \(1 \+ this\.t \/ 60 \* ([\d.]+)\); z\.gear = g; z\.speed = warden \? ([\d.]+) : ([\d.]+);/,
      { wardenHp: 4, runnerHp: 5, perMin: 0.12, wardenSpeed: 2.4, runnerSpeed: 4.6 }, (m) => ({ wardenHp: +m[1], runnerHp: +m[2], perMin: +m[3], wardenSpeed: +m[4], runnerSpeed: +m[5] })),
    carrierPay: f('carrierPay', /reward: warden \? (\d+) : (\d+)/, { warden: 1200, runner: 400 }, (m) => ({ warden: +m[1], runner: +m[2] })),
    drillSpawn: f('drillSpawn', /i < (\d+) \+ this\.t \/ 60 \* (\d+); i\+\+\) this\.spawn/, { base: 14, per: 2 }, (m) => ({ base: +m[1], per: +m[2] })),
    drillDecay: f('drillDecay', /g\.drill = Math\.max\(0, g\.drill - dt \/ (\d+)\)/, 40),
    hotZone: f('hotZone', /for \(let i = 0; i < (\d+); i\+\+\) \{ const z = this\.spawn\(this\.pickKind/, 25),
    // score, survivors, machines, the dead
    gearScore: f('gearScore', /EXTRACTION GEAR \$\{p\.gears\}\/6`, '#7ff', true\); p\.score \+= (\d+)/, 5000),
    winScore: f('winScore', /p\.score \+= Math\.round\(this\.timeLeft \* (\d+)\) \+ saved \* (\d+)/, { perSec: 100, saved: 25000 }, (m) => ({ perSec: +m[1], saved: +m[2] })),
    survivorHp: f('survivorHp', /state: 'wait', hp: (\d+)/, 120),
    revivesMax: f('revivesMax', /def\.revive \? p\.revives >= (\d+)/, 3),
    downedHp: f('downedHp', /p\.hp = s\.hpMax \* ([\d.]+); p\.iframe = [\d.]+; this\.blast/, 0.5),
    hpPerMin: f('hpPerMin', /hpScale = \(1 \+ m \* ([\d.]+)\)/, 0.12),
    bossHpPerMin: f('bossHpPerMin', /d\.boss \? \(1 \+ m \* ([\d.]+)\)/, 0.05),
    mutSpeed: f('mutSpeed', /\(m > (\d+) && !d\.boss \? ([\d.]+) : 1\)/, 1.12, (m) => +m[2]),
    redraws: f('redraws', /redraws: (\d+), usedRedraw/, 3),
    magnet: f('magnet', /const mag = ([\d.]+) \* s\.magnet/, 4.2),
    orbAge: f('orbAge', /k\.type === 'xp' && \(k\.age \|\| 0\) > ([\d.]+)/, 2.5),
    xpNeed: f('xpNeed', /xpNeed\(l\) \{ return (Math\.floor\(.*?\)); \}/, null, (m) => {
      const ex = m[1]; if (!/^[\dl\s.+\-*/(),]+$/.test(ex.replace(/Math\.(floor|max|min|round)/g, ''))) return undefined;
      try { const fn = Function('l', '"use strict";return ' + ex); fn.src = ex; return fn(5) > 0 ? fn : undefined; } catch (e) { return undefined; }
    }),
  };
  if (!pace.xpNeed) pace.xpNeed = (l) => Math.floor(3 + l * 2.2 + l * l * 0.11 + Math.max(0, l - 12) ** 2 * 0.22);
  const heat = (gm && gm.HEAT_NAMES) || pick(game, 'heatNames', /const HEAT_NAMES = (\[[^\]]*\])/, ['COLD', 'WARM', 'HOT', 'ON FIRE', 'BLAZING', 'INFERNO', 'UNTOUCHABLE', 'LEGEND'], (m) => JSON.parse(m[1].replace(/'/g, '"')));
  const taunts = pick(game, 'taunts', /const lines = (\[[^\]]*\]);\s*\n?\s*this\.text\(p\.x, p\.z, this\.r\.pick\(lines\)/, ['COME GET SOME', 'THAT ALL YOU GOT?', 'DEAD MEAT', 'NEXT!'], (m) => JSON.parse(m[1].replace(/'/g, '"')));
  if (misses.length && new URLSearchParams(location.search).has('debug')) console.table(misses);
  if (!strict) window.__dzSite = { misses: misses.slice() };                // read by tools/site/check.py
  // "in the game" means a game module imports it, not that the file exists
  const src = [game, main, ui].join('\n');
  const wired = Object.fromEntries(['roster', 'cosmetics', 'pad', 'bot'].map((m) => [m, new RegExp(`from '\\./${m}\\.js'`).test(src)]));
  return { ...D, pace, heat, taunts, roster, pad, cos, misses, wired };
}

// ---------------------------------------------------------------- derived numbers (all from the game's own functions)
export const pct = (v, d = 0) => (v >= 0 ? '+' : '') + (v * 100).toFixed(d) + '%';
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
export const num = (n) => Math.round(n).toLocaleString('en-US');

// what a card (or machine, or cast perk) does to the base stats, at a level: the game's own mod() on baseStats()
export function statDiff(modFn, level = 1) {
  const a = DS.baseStats(), b = DS.baseStats(); modFn(b, level); if (b.hpMul !== 1) b.hpMax = Math.round(b.hpMax * b.hpMul);
  const out = [];
  for (const k of Object.keys(b)) if (a[k] !== b[k]) out.push({ k, from: a[k], to: b[k] });
  return out;
}
const STAT = {
  dmg: ['Damage', 'x'], rate: ['Fire rate', 'x'], reload: ['Reload time', 'x'], mag: ['Magazine', 'x'], pierce: ['Pierce', '+'], crit: ['Crit chance', '%'],
  critMul: ['Crit damage', 'xm'], proj: ['Bullets per shot', '+'], ricochet: ['Ricochets', '+'], explode: ['Burst radius', 'm'], burn: ['Burn', '+'],
  slow: ['Slow on hit', '%'], knock: ['Knockback', 'x'], chain: ['Arc chance', '%'], chainJumps: ['Arc jumps', '+'], execute: ['Execute under', '%'],
  berserk: ['Low-HP damage', '%'], eliteDmg: ['Vs elites & bosses', '%'], homing: ['Homing', '+'], move: ['Move speed', 'x'], stamMax: ['Stamina', '+'],
  stamRegen: ['Stamina regen', 'x'], dashCd: ['Blood Dash cooldown', 'x'], sprintShoot: ['Shoot while sprinting', 'on'], adren: ['Speed per kill', '%'],
  magnet: ['Pickup radius', 'x'], ghost: ['Ghost Step', '+'], decoy: ['Decoys', '+'], tailwind: ['Free sprint under 50% HP', 'on'], trail: ['Fire trail', '+'],
  weapon: ['Weapon', 'w'], frags: ['Frags', '+'], mines: ['Claymores', '+'], drone: ['Drones', '+'], droneBomb: ['Drone bombs', 'on'], molotov: ['Molotovs', '+'],
  armor: ['Armour', '%'], hpMax: ['Max HP', '+'], hpMul: ['Max HP', 'x'], regen: ['HP regen /s', '+'], lifesteal: ['Lifesteal', '%'], blood: ['Blood gained', 'x'],
  bats: ['Bats', '+'], batSpeed: ['Bat speed', 'x'], novaDmg: ['Crimson Nova damage', 'x'], novaR: ['Crimson Nova size', 'x'], feed: ['Feed heal', 'x'],
  feedReset: ['Feed resets Blood Dash', 'on'], lordDur: ['Night Lord seconds', '+'], critHeal: ['HP per crit', '+'], aura: ['Thirst aura', '+'],
  revives: ['Self-revives', '+'], mist: ['Mist Form', 'on'], thrall: ['Kills that rise', '%'], silver: ['Vs vampires', '%'], spellCd: ['Spell cooldowns', 'x'],
  autoNova: ['Auto Crimson Nova', 'on'], heat: ['Heat build', 'x'], counterWin: ['Counter window', 'x'], counterHeal: ['HP per counter', '+'],
  tauntPow: ['Extra heat tiers per taunt', '+'], cash: ['Cash', 'x'], bounty: ['Bounty pay', '+'], counterBlast: ['Counter shockwave', 'on'], luck: ['Luck', '+'],
  bleedRes: ['Bleed resist', '%'], xp: ['XP', 'x'],
};
export function statLabel(k) { return (STAT[k] || [k])[0]; }
export function fmtDiff({ k, from, to }) {
  const kind = (STAT[k] || [k, '+'])[1];
  if (kind === 'x' || kind === 'xm') { const r = to / from; return kind === 'xm' ? `×${to.toFixed(1)} (was ×${from})` : `×${r.toFixed(2)}`; }
  if (kind === '%') return pct(to - from);
  if (kind === 'on') return 'ON';
  if (kind === 'w') return (DS.WEAPONS[to] || {}).name || to;
  if (kind === 'm') return `+${(to - from).toFixed(1)} m`;
  const d = to - from; return (d >= 0 ? '+' : '') + (Number.isInteger(d) ? d : d.toFixed(2));
}

// the dead, as the site names them (the game's kinds are keys in ENEMIES; these are the words around them)
export const DEAD = {
  walker: { name: 'Walker', many: 'Walkers', line: 'Release-party guests in VIP wristbands. Slow, many, and they never stop coming.' },
  runner: { name: 'Runner', many: 'Runners', line: 'The ones who were dancing when it hit. Fast, light, and they get there first.' },
  bloater: { name: 'Bloater', many: 'Bloaters', line: 'Full of SUPERFAN. Pops when it dies, so shoot it before it reaches you.' },
  brute: { name: 'Brute', many: 'Brutes', line: 'Security, bouncers, linemen. Huge, slow, and a bite that takes a quarter of you.' },
  nosfer: { name: 'Nosferatu', many: 'Nosferatu', line: 'Outerscope suits, pale and quick. They do not run at you. They blink.' },
  count: { name: 'The Count', many: 'The Count', line: "Outerscope Records' CEO. He wants your masters, and he walks Peachtree twice a night." },
};
export const TRAITS = { elite: 'Elite', vamp: 'Vampire', blink: 'Blinks', burst: 'Bursts', boss: 'Boss', groan: 'Groans' };

// weapons: what the numbers mean in a fight
export function weaponMath(w) {
  const perShot = w.dmg * w.pellets;
  const burst = perShot * w.rate;
  const emptyT = w.mag / w.rate;
  const sustained = (perShot * w.mag) / (emptyT + w.reload);
  return { perShot, burst, sustained, emptyT };
}

// the save the game keeps in this browser (same origin), read-only
export function readSave() {
  try { const s = JSON.parse(localStorage.getItem('deadline_save') || 'null'); return s && typeof s === 'object' ? s : null; } catch (e) { return null; }
}

// roster portraits (transparent cutouts from the concept sheets), resolved from the project root
export const ROOT_URL = new URL('../../', import.meta.url).href;
export const portrait = (F, id, view = 'f') => ROOT_URL + ((F.roster && F.roster.PORTRAITS) || 'studio/story/img/') + `${id}_${view}.png`;

// HEAD check for sibling pages that other sessions are still building
const _exists = new Map();
export function exists(url) {
  if (!_exists.has(url)) _exists.set(url, fetch(url, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false));
  return _exists.get(url);
}
