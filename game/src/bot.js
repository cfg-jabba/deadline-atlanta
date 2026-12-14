// DEADLINE playtest bot: runs the real simulation headless, faster than real time, with a mid-skill
// player policy, and reports the difficulty curve. The "IS IT FUN?" instrument: measure, don't guess.
//
//   const m = await import('/game/src/bot.js');
//   await m.runBatch({ seeds: [1, 2, 3], hero: 'rico', skill: 1 })   // -> per-run timelines + summary
//
// skill scales reaction (aim spread, how early it kites, whether it buys perks and uses spells).
import { Game } from './game.js';
import { W, FF } from './world.js';
import { RUN_SECONDS, MACHINES } from './data.js';

const DT = 1 / 60, GW = W / FF;

class BotInput {
  constructor() { this.held = new Set(); this.edge = new Set(); this.mdown = false; this.rdown = false; this.pad = null; }
  down(k) { return this.held.has(k); }
  hit(k) { return this.edge.has(k); }
  stick() { return null; }
  frame() { this.edge.clear(); }
}

// BFS distance field toward a target over the walkable 2 m grid (separate from the horde's flow field)
function pathField(world, tx, tz) {
  const dist = new Int32Array(GW * GW).fill(-1), q = new Int32Array(GW * GW);
  const sx = Math.max(0, Math.min(GW - 1, tx / FF | 0)), sz = Math.max(0, Math.min(GW - 1, tz / FF | 0));
  let h = 0, t = 0; dist[sz * GW + sx] = 0; q[t++] = sz * GW + sx;
  while (h < t) {
    const c = q[h++], cx = c % GW, cz = c / GW | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= GW || nz >= GW) continue;
      const n = nz * GW + nx; if (dist[n] >= 0) continue;
      if (world.solid(nx * FF + FF / 2, nz * FF + FF / 2)) continue;
      dist[n] = dist[c] + 1; q[t++] = n;
    }
  }
  return dist;
}
function pathDir(field, x, z) {
  const cx = x / FF | 0, cz = z / FF | 0, here = field[cz * GW + cx];
  let best = here < 0 ? 1e9 : here, bx = 0, bz = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dz) continue; const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= GW || nz >= GW) continue;
    const d = field[nz * GW + nx]; if (d >= 0 && d < best) { best = d; bx = dx; bz = dz; }
  }
  if (!bx && !bz) return null; const l = Math.hypot(bx, bz); return [bx / l, bz / l];
}

export function runOne({ seed = 1, hero = 'rico', skill = 1, m666 = false, maxSeconds = RUN_SECONDS + 120, eng = window.__deadline.eng } = {}) {
  const g = new Game(eng, { seed, hero, m666 });
  const I = new BotInput(), p = g.p, wd = g.world;
  let target = null, field = null, retarget = 0, stuckT = 0, lastX = p.x, lastZ = p.z;
  const tl = [], ev = { firstGearT: 0, gearsT: [], levelT: [], hits: 0, minHp: 1e9, downs: 0, elevatorT: 0, roofT: 0, peakZ: 0, cardsTaken: [] };
  let sample = 0, hpPrev = p.hp;
  const pickTarget = () => {
    if (g.onRoof()) return null;
    if (p.gears >= 6) return wd.elevator;
    // perk machine detour when rich enough and close
    if (skill >= 1) for (const m of wd.machines) { const def = MACHINES.find((q) => q.id === m.id); const owned = def.revive ? p.revives >= 1 : p.perks[m.id]; if (!owned && p.cash >= def.cost && Math.hypot(m.x - p.x, m.z - p.z) < 60) return m; }
    let best = null, bd = 1e9; for (const s of wd.gearSpots) if (!s.taken && s.live) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; best = s; } }
    if (!best) return { x: p.x, z: p.z, gearsWait: true };   // no live signal yet: hold ground and farm
    return best;
  };
  while (g.phase !== 'won' && g.phase !== 'lost' && g.t < maxSeconds) {
    I.frame(); I.held.clear(); I.mdown = false;
    // cards: take the first offer (evolutions are always offered first)
    while ((g.pendingCards || 0) > 0) { const c = g.drawCards(); if (c.length) { g.takeCard(c[0]); ev.cardsTaken.push(c[0].id); } g.pendingCards--; }
    // targeting
    if ((retarget -= DT) <= 0 || !target || target.taken || (target.gearsWait && wd.gearSpots.some((q) => q.live && !q.taken))) { const nt = pickTarget(); if (nt !== target) { target = nt; field = target ? pathField(wd, target.x, target.z) : null; } retarget = 2; }
    // threat
    let rx = 0, rz = 0, close = 0, nearest = null, nd = 1e9;
    for (const z of g.zombies) {
      if (z.dead || z.thrall) continue; const dx = p.x - z.x, dz = p.z - z.z, d = Math.hypot(dx, dz);
      if (d < nd && d < 18 && wd.los(p.x, p.z, z.x, z.z)) { nd = d; nearest = z; }
      if (d < 7 * skill + 2) { const w = 1 / Math.max(0.5, d * d); rx += dx * w; rz += dz * w; }
      if (d < 2.6) close++;
    }
    let mx = 0, mz = 0;
    if (g.onRoof()) {
      const R = g.roof, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
      if (R.heli && R.heli.t > 3) { mx = cx - p.x; mz = cz - p.z; if (Math.hypot(mx, mz) < 3) I.edge.add('e'); }
      else { mx = rx * 3 + (cx - p.x) * 0.05; mz = rz * 3 + (cz - p.z) * 0.05; }
    } else if (target) {
      const dT = Math.hypot(target.x - p.x, target.z - p.z);
      const direct = target.carrier && dT < 30;
      const pd = !direct && field && pathDir(field, p.x, p.z) || [(target.x - p.x) / (dT || 1), (target.z - p.z) / (dT || 1)];
      const threat = Math.hypot(rx, rz);
      const kite = Math.min(1.5, threat * 4 * skill);
      mx = pd[0] + (threat ? rx / threat * kite : 0); mz = pd[1] + (threat ? rz / threat * kite : 0);
      if (target === wd.elevator && dT < 3.5) {
        if (wd.elevator.progress < 1) { I.held.add('e'); mx *= 0.15; mz *= 0.15; ev.elevatorT ||= g.t; }
        else I.edge.add('e');
      }
      if (target.id && dT < 2) I.edge.add('e');   // machine
      if (target.kind === 'drill' && dT < 2.2) { I.held.add('e'); mx *= 0.2; mz *= 0.2; }
      if (target.gearsWait) { mx = rx * 3; mz = rz * 3; }
    }
    // unstick
    if (Math.hypot(p.x - lastX, p.z - lastZ) < 0.02 && (mx || mz)) stuckT += DT; else stuckT = 0; lastX = p.x; lastZ = p.z;
    if (stuckT > 0.6) { const a = g.r.range(0, 6.28); mx = Math.cos(a); mz = Math.sin(a); if (stuckT > 1.5) stuckT = 0; }
    if (mx < -0.2) I.held.add('a'); if (mx > 0.2) I.held.add('d'); if (mz < -0.2) I.held.add('w'); if (mz > 0.2) I.held.add('s');
    if (close >= 1 && p.stam > 25) I.held.add('shift');
    if (close >= 4 && p.dashCd <= 0) I.edge.add(' ');
    if (skill >= 1) {
      if (close >= 5 && p.blood >= 30 && p.novaCd <= 0) I.edge.add('e');
      if (p.blood >= 100 && close >= 3) I.edge.add('q');
      if (close >= 1 && p.feedCd <= 0 && p.hp < g.s.hpMax * 0.6) I.edge.add('f');
      if (p.bleed >= 2 && close === 0 && p.bandages > 0) I.edge.add('c');
      if (g.p.counterCd <= 0 && close >= 1) I.rdown = g.r() < 0.05 * skill; else I.rdown = false;
    }
    // aim + fire
    let aim = [p.x + Math.cos(p.face) * 5, p.z + Math.sin(p.face) * 5];
    if (target && target.carrier && !target.carrier.dead && Math.hypot(target.carrier.x - p.x, target.carrier.z - p.z) < 20 && wd.los(p.x, p.z, target.carrier.x, target.carrier.z)) nearest = target.carrier;
    if (nearest) { const err = (1.2 - skill * 0.8) * (g.r() - 0.5); aim = [nearest.x + nearest.vx * 0.1 + err, nearest.z + nearest.vz * 0.1 + err]; I.mdown = true; }
    if (p.ammo <= 0) I.edge.add('r');
    g.step(I, aim);
    // telemetry
    if (p.hp < hpPrev - 0.5) ev.hits++; hpPrev = p.hp; ev.minHp = Math.min(ev.minHp, p.hp); ev.peakZ = Math.max(ev.peakZ, g.zombies.length);
    if (p.downT > 0 && !ev._down) { ev.downs++; ev._down = 1; } if (p.downT <= 0) ev._down = 0;
    if (p.gears > ev.gearsT.length) ev.gearsT.push(Math.round(g.t));
    if (p.level - 1 > ev.levelT.length) ev.levelT.push(Math.round(g.t));
    if (g.onRoof() && !ev.roofT) ev.roofT = Math.round(g.t);
    if ((sample -= DT) <= 0) { sample = 30; tl.push({ t: Math.round(g.t), hp: Math.round(p.hp), lvl: p.level, kills: p.kills, z: g.zombies.length, gears: p.gears, cash: p.cash, phase: g.phase }); }
  }
  delete ev._down;
  const res = g.results();
  return { seed, hero, skill, outcome: g.phase === 'won' ? 'WON' : (g.why || 'timeout'), t: Math.round(g.t), level: p.level, kills: p.kills, gears: p.gears,
    cards: Object.keys(p.cards).length, scrip: res.scrip, ...ev, levelT: ev.levelT.slice(0, 12), timeline: tl };
}

export async function runBatch({ seeds = [1, 2, 3], hero = 'rico', skill = 1, m666 = false } = {}) {
  const out = [];
  for (const seed of seeds) { out.push(runOne({ seed, hero, skill, m666 })); await new Promise((r) => setTimeout(r, 0)); }
  const avg = (k) => Math.round(out.reduce((a, r) => a + r[k], 0) / out.length);
  return { summary: { runs: out.length, wins: out.filter((r) => r.outcome === 'WON').length, avgT: avg('t'), avgLevel: avg('level'), avgKills: avg('kills'), avgGears: +(out.reduce((a, r) => a + r.gears, 0) / out.length).toFixed(1), outcomes: out.map((r) => r.outcome + '@' + r.t) }, runs: out };
}
