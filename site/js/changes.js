// Patch notes the game writes itself: a snapshot is the game's data and pacing as plain JSON (tools/site/shoot.py snapshot);
// diff() compares two of them, or a snapshot and the live game, and says what changed in words a player reads.
import { money, clock } from './facts.js';

const SNAPS = new URL('../data/snapshots/', import.meta.url).href;

export function snapshot(F, label = '') {
  const fn = (f) => (typeof f === 'function' ? String(f).replace(/\s+/g, ' ') : undefined);
  const strip = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'function' ? fn(v) : v)));
  return {
    label, at: new Date().toISOString(),
    cast: Object.fromEntries(F.CAST.map((c) => [c.id, strip({ nick: c.nick, perk: c.perk, weapon: c.weapon, mod: c.mod })])),
    weapons: strip(F.WEAPONS), enemies: strip(F.ENEMIES), box: F.BOX_POOL,
    cards: Object.fromEntries(F.CARDS.map((c) => [c.id, strip({ name: c.name, cat: c.cat, rar: c.rar, max: c.max, desc: c.desc, pack: !!c.pack, req: c.req || null, mod: c.mod })])),
    machines: Object.fromEntries(F.MACHINES.map((m) => [m.id, strip({ name: m.name, cost: m.cost, desc: m.desc, mod: m.mod })])),
    spells: strip(F.SPELLS), hitlist: strip(F.HITLIST), skins: strip(F.SKINS), pace: strip(F.pace),
  };
}

export async function snapshots() {
  try { const r = await fetch(SNAPS + 'index.json', { cache: 'no-store' }); if (!r.ok) return []; return (await r.json()).snaps || []; } catch (e) { return []; }
}
export async function loadSnap(file) { const r = await fetch(SNAPS + file, { cache: 'no-store' }); return r.ok ? r.json() : null; }

const NICE = {
  hp: 'HP', dmg: 'damage', cash: 'cash', xp: 'XP', speed: 'speed', rate: 'fire rate', mag: 'magazine', reload: 'reload', pellets: 'pellets', pierce: 'pierce', spread: 'spread',
  cost: 'price', cd: 'cooldown', max: 'max level', rar: 'rarity', reward: 'bounty', hpMul: 'HP multiplier', scale: 'size', r: 'body radius',
};
const RAR = ['common', 'rare', 'epic', 'legendary'];
const v = (k, x) => (Array.isArray(x) ? x.join('–') : k === 'cost' || k === 'reward' ? money(x) : k === 'rar' ? RAR[x] : x);

function fieldDiffs(name, a, b, keys) {
  const out = [];
  for (const k of keys) {
    const x = a[k], y = b[k];
    if (JSON.stringify(x) === JSON.stringify(y) || x === undefined || y === undefined || k === 'mod' || typeof x === 'object' && !Array.isArray(x)) continue;
    out.push({ what: name, txt: `${NICE[k] || k} ${v(k, x)} → ${v(k, y)}`, up: typeof x === 'number' && y > x });
  }
  return out;
}

export function diff(a, b) {
  const out = [];
  const sect = (key, label, keys, nameOf) => {
    const A = a[key] || {}, B = b[key] || {};
    for (const id of Object.keys(B)) {
      const nm = nameOf(B[id], id);
      if (!(id in A)) { out.push({ sect: label, what: nm, txt: 'new', add: true }); continue; }
      const f = fieldDiffs(nm, A[id], B[id], keys || Object.keys(B[id]));
      if (A[id].mod && B[id].mod && A[id].mod !== B[id].mod && !f.length) f.push({ what: nm, txt: 'effect retuned' });
      for (const x of f) out.push({ sect: label, ...x });
    }
    for (const id of Object.keys(A)) if (!(id in B)) out.push({ sect: label, what: nameOf(A[id], id), txt: 'removed', del: true });
  };
  sect('enemies', 'The dead', null, (o, id) => id.toUpperCase());
  sect('weapons', 'Weapons', null, (o) => o.name);
  sect('cards', 'Perk cards', ['name', 'rar', 'max', 'desc', 'pack'], (o) => o.name);
  sect('machines', 'Perk machines', ['cost', 'desc'], (o) => o.name);
  sect('cast', 'The crew', ['perk', 'weapon'], (o) => o.nick);
  sect('spells', 'Spells', ['cd', 'cost'], (o) => o.name);
  // pacing, in plain words
  const P0 = a.pace || {}, P1 = b.pace || {}, eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const pace = (k, say) => { if (P1[k] === undefined || P1[k] === null || eq(P0[k], P1[k])) return; out.push({ sect: 'The run', what: say[0], txt: P0[k] === undefined || P0[k] === null ? say[1](P1[k]) : say[2](P0[k], P1[k]) }); };
  pace('gearPlan', ['Gear signals', (n) => `new: ${n.length} signals over the night, the last at ${clock(n[n.length - 1][1])}`, (o, n) => `now ${n.map((g) => clock(g[1])).join(', ')}`]);
  pace('rate', ['Spawn ramp', (n) => `${n.base} + ${n.per}/min`, (o, n) => `${o.base} + ${o.per}/min → ${n.base} + ${n.per}/min`]);
  pace('cap', ['Horde cap', (n) => `${n.base} + ${n.per}/min`, (o, n) => `${o.base} + ${o.per}/min → ${n.base} + ${n.per}/min`]);
  pace('elevatorSec', ['Elevator repair', (n) => `${n} s hold`, (o, n) => `${o} s → ${n} s`]);
  pace('roofSec', ['Roof hold', (n) => `${n} s`, (o, n) => `${o} s → ${n} s`]);
  pace('breathSec', ['Catch your breath', (n) => `new: ${n} s without a hit starts healing`, (o, n) => `${o} s → ${n} s`]);
  pace('heatCash', ['Heat cash bonus', (n) => `x(1 + ${n} per tier)`, (o, n) => `${o} → ${n} per tier`]);
  pace('boxCost', ['Lost & Found box', (n) => money(n), (o, n) => `${money(o)} → ${money(n)}`]);
  pace('relayPull', ['Signal relays', (n) => `new: pull the next gear signal ${n} s sooner`, (o, n) => `${o} s → ${n} s sooner`]);
  pace('drillSec', ['Outerscope safe', (n) => `new: drill it for ${n} s`, (o, n) => `${o} s → ${n} s`]);
  return out;
}
