// DEADLINE simulation: fixed 60 Hz step, seeded. Player, horde, spells, cards, perks, objectives.
import { RNG, clamp, angDiff, MeshBuilder } from './engine.js';
import { World, W } from './world.js';
import { CAST, WEAPONS, ENEMIES, CARDS, CARD, MACHINES, BOX_POOL, baseStats, RUN_SECONDS, MAX_LEVEL, RADIO, HITLIST, SPELLS } from './data.js';

const DT = 1 / 60;
const GRID = 2, GN = W / GRID;
const SHIRTS = [[.5, .1, .1], [.15, .2, .35], [.3, .3, .3], [.55, .5, .4], [.2, .35, .2], [.6, .45, .1], [.35, .15, .35], [.75, .75, .7], [.1, .1, .12]];
const HEAT_NAMES = ['COLD', 'WARM', 'HOT', 'ON FIRE', 'BLAZING', 'INFERNO', 'UNTOUCHABLE', 'LEGEND'];

export class Game {
  constructor(eng, opts) {
    this.eng = eng; this.R = eng.R; this.A = eng.A; this.opts = opts;
    this.seed = opts.seed ?? (Math.random() * 1e9 | 0);
    this.r = RNG(this.seed ^ 0xabc);
    this.m666 = !!opts.m666;
    this.world = new World(this.seed);
    this.t = 0; this.timeLeft = opts.runSeconds || RUN_SECONDS; this.timeScale = 1; this.slowmo = 0;
    this.zombies = []; this.bullets = []; this.parts = []; this.pickups = []; this.fires = []; this.mines = []; this.grenades = [];
    this.texts = []; this.decoys = []; this.novas = []; this.arcs = [];
    this.grid = new Int32Array(GN * GN).fill(-1); this.gnext = new Int32Array(4096);
    this.spawnAcc = 0; this.flowT = 0; this.events = []; this.radioQ = []; this.announce = [];
    this.admin = { god: false, spawnMul: 1, noSpawn: false };
    this.phase = 'streets'; // streets -> elevator -> roof -> won / lost
    this.hordeT = 90; this.hitT = 150; this.bossTimes = [7 * 60, 14 * 60]; this.bossDone = 0; this.said = {};
    const cast = CAST.find((c) => c.id === opts.hero) || CAST[0];
    this.cast = cast;
    const p = this.p = {
      x: this.world.start[0], z: this.world.start[1], y: 0, vx: 0, vz: 0, face: 0, aim: 0, phase: 0,
      hp: 100, stam: 100, blood: 40, xp: 0, level: 1, cash: 0, score: 0, kills: 0,
      heat: 0, tier: 0, heatT: 0, cards: {}, perks: {}, weapon: cast.weapon, ammo: 0, reloadT: 0, fireT: 0,
      dashCd: 0, dashT: 0, dashDx: 0, dashDz: 0, novaCd: 0, feedCd: 0, lordCd: 0, lordT: 0, tauntCd: 0, tauntT: 0,
      bleed: 0, bandages: 2, bandT: 0, revives: 0, downT: 0, iframe: 0, flash: 0, adrenStacks: 0, adrenT: 0,
      gears: 0, redraws: 3, usedRedraw: false, boxWeapon: false, pistolOnly: true, counterCd: 0,
      fragT: 5, mineT: 4, mollyT: 6, trailT: 0, droneT: 0, droneBombT: 4, autoNovaT: 6, batT: 0, regenAcc: 0,
    };
    this.recompute(); p.hp = this.s.hpMax; p.stam = this.s.stamMax; p.ammo = this.magSize();
    // survivors: the rest of the crew, waiting to be found
    const others = CAST.filter((c) => c.id !== cast.id); this.survivors = [];
    // every rescue is someone new, and the Opium crew is out there first
    const order = others.map((c, i) => [(c.crew === 'opium' ? 0 : 2 ** 32) + ((((i + 1) * 2654435761) ^ this.seed) >>> 0), c]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
    this.world.survivorSpots.forEach((s, i) => { const c = order[i % order.length];
      this.survivors.push({ cast: c, x: s.x, z: s.z, y: 0, face: s.rot, state: 'wait', hp: 120, fireT: 0, phase: 0, reviveT: 0 }); });
    this.setupGears();
    this.world.buildFlow(p.x, p.z);
    this.say(RADIO.start[0], 6); this.say(RADIO.start[1], 6);
    if (this.m666) this.say('Dispatch: ...the moon is red over Atlanta. God help you. 666.', 5);
    this.hit = null; this.prompt = '';
    // roof
    const b = this.world.meridianB; this.roof = { x0: b.x0 + 2.4, z0: b.z0 + 2.4, x1: b.x1 - 2.4, z1: b.z1 - 2.4, y: b.h + 4, t: 0, heli: null };
  }

  // ------------------------------------------------------------ stats / cards
  recompute() {
    const s = baseStats(); this.cast.mod(s); s.weapon = this.p.boxWeapon || s.weapon;
    if (this.cast.weapon !== 'pistol') s.weapon = this.p.boxWeapon || this.cast.weapon;
    for (const [id, l] of Object.entries(this.p.cards)) CARD[id].mod(s, l);
    for (const id of Object.keys(this.p.perks)) { const m = MACHINES.find((q) => q.id === id); if (m) m.mod(s); }
    if (this.p.boxWeapon) s.weapon = this.p.boxWeapon;
    s.hpMax = Math.round(s.hpMax * s.hpMul);
    const prevW = this.s?.weapon; this.s = s;
    if (prevW && prevW !== s.weapon) { this.p.ammo = this.magSize(); this.p.reloadT = 0; }
    this.p.hp = Math.min(this.p.hp, s.hpMax);
  }
  wpn() { return WEAPONS[this.s.weapon]; }
  magSize() { return Math.max(1, Math.round(this.wpn().mag * this.s.mag)); }
  xpNeed(l) { return Math.floor(3 + l * 2.2 + l * l * 0.11 + Math.max(0, l - 12) ** 2 * 0.22); }   // fast early cards, steeper past L12 so a full run lands around L35-45

  drawCards(n = 3) {
    const p = this.p, s = this.s, r = this.r, save = this.eng.save;
    const pool = CARDS.filter((c) => {
      const lvl = p.cards[c.id] || 0; if (lvl >= c.max) return false;
      if (c.pack && !save.unlocked.includes(c.id) && !this.eng.allUnlocked) return false;
      if (c.weapon && (s.weapon === c.weapon)) return false;
      if (c.weapon && Object.keys(p.cards).some((k) => CARD[k].weapon) && !c.req) { /* weapon swaps allowed */ }
      if (c.gear && !this.world.gearSpots.some((g) => !g.taken && !g.revealed)) return false;
      if (c.req) return Object.entries(c.req).every(([k, v]) => (p.cards[k] || 0) >= v || (k.startsWith('w_') && s.weapon === CARD[k].weapon));
      return true;
    });
    const evo = pool.filter((c) => c.req);
    const out = [];
    if (evo.length) out.push(r.pick(evo));
    const wts = [60, 28 + s.luck * 6, 10 + s.luck * 4, 2 + s.luck * 2];
    let guard = 0;
    while (out.length < n && guard++ < 200) {
      const rar = (() => { const tot = wts.reduce((a, b) => a + b, 0); let x = r() * tot; for (let i = 0; i < 4; i++) { x -= wts[i]; if (x < 0) return i; } return 0; })();
      const cands = pool.filter((c) => c.rar === rar && !c.req && !out.includes(c));
      if (cands.length) out.push(r.pick(cands));
      else if (guard > 60) { const any = pool.filter((c) => !out.includes(c) && !c.req); if (!any.length) break; out.push(r.pick(any)); }
    }
    return out;
  }
  takeCard(c) {
    const p = this.p; p.cards[c.id] = (p.cards[c.id] || 0) + 1;
    if (c.weapon) { p.boxWeapon = false; for (const k of Object.keys(p.cards)) if (CARD[k].weapon && k !== c.id) delete p.cards[k]; p.pistolOnly = false; }
    if (c.redraws) p.redraws += c.redraws;
    if (c.heal) p.hp += c.heal;
    if (c.gear) { const g = this.nearestGear(true); if (g) { g.revealed = true; this.text(p.x, p.z, 'GEAR MARKED', '#fff'); } }
    if (c.id === 'undying') p.revives += 1;
    this.recompute(); this.A.play('card');
  }

  // ------------------------------------------------------------ helpers
  say(line, dur = 4) { this.radioQ.push({ line, dur }); }
  shout(text, col = '#fff', big = false) { this.announce.push({ text, col, t: big ? 2.2 : 1.4, big }); }
  text(x, z, s, col = '#fff', y = 2.2, size = 1) { if (this.texts.length < 80) this.texts.push({ x, z, y, s, col, t: 0.9, size }); }
  part(x, y, z, vx, vy, vz, life, size, r, g, b, a, add = false, grav = 0, drag = 0) {
    if (this.parts.length > 3000) return;
    this.parts.push({ x, y, z, vx, vy, vz, life, max: life, size, r, g, b, a, add, grav, drag });
  }
  blood(x, z, n = 6, y = 1.1, col = [0.55, 0.02, 0.03]) {
    const r = this.r;
    for (let i = 0; i < n; i++) this.part(x, y, z, r.range(-3, 3), r.range(1, 5), r.range(-3, 3), r.range(0.3, 0.6), 0.12, col[0], col[1], col[2], 1, false, 14);
  }
  nearestGear(unrevealed = false) {
    let best = null, bd = 1e9; const p = this.p;
    for (const g of this.world.gearSpots) { if (g.taken || (unrevealed && g.revealed)) continue; const d = Math.hypot(g.x - p.x, g.z - p.z); if (d < bd) { bd = d; best = g; } }
    return best;
  }
  onRoof() { return this.phase === 'roof'; }

  // district banner: "ENTERING ZONE 6" (only once the map provides districtAt)
  districtWatch(dt) {
    if (!this.world.districtAt || this.onRoof() || (this.distT = (this.distT || 0) - dt) > 0) return;
    this.distT = 0.5; const d = this.world.districtAt(this.p.x, this.p.z);
    if (d && d.id !== this.district) { if (this.district !== undefined && this.t > 2) this.shout('ENTERING ' + String(d.name).toUpperCase(), '#ffb347'); this.district = d.id; }
  }

  // ------------------------------------------------------------ the gear signal sequence (pacing for the 18 minutes)
  // Gears don't all exist at once: Dispatch picks up their signals one after another. Two are loose from the start;
  // then a carrier, an Outerscope safe to drill, a hot zone, and the last one rides on a mini-boss (the Gear Warden).
  // Relays pull the next signal a minute earlier. Measured with the bot (bot.js) so a good run extracts around 12-15 min.
  setupGears() {
    const p = this.p, spots = this.world.gearSpots.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    const plan = [['loose', 0], ['loose', 0], ['carrier', 150], ['drill', 300], ['hot', 480], ['warden', 660]];
    spots.forEach((g, i) => { const [kind, t] = plan[Math.min(i, plan.length - 1)]; g.kind = kind; g.unlockT = t * (this.opts.paceMul || 1); g.live = false; g.drill = 0; g.carrier = null; });
  }
  gearSignals(dt) {
    for (const g of this.world.gearSpots) {
      if (g.live || g.taken || this.t < g.unlockT) continue;
      g.live = true; g.revealed = true;
      const n = this.p.gears + this.world.gearSpots.filter((q) => q.live && !q.taken).length;
      if (g.kind === 'loose') { if (this.t > 1) { this.shout('NEW GEAR SIGNAL', '#7ff', true); this.say('Dispatch: new gear signal. Marking it.', 3); } }
      else if (g.kind === 'hot') { g.kind = 'loose'; const a = this.r.range(0, 6.28); for (let i = 0; i < 25; i++) { const z = this.spawn(this.pickKind(this.t / 60), a + this.r.range(-0.6, 0.6)); if (z) { z.x = g.x + this.r.range(-9, 9); z.z = g.z + this.r.range(-9, 9); if (this.world.solid(z.x, z.z)) { z.x = g.x; z.z = g.z; } } } this.shout('GEAR IN A HOT ZONE', '#f84', true); this.say('Dispatch: gear signal in the middle of a nest. Go loud or go home.', 4); }
      else if (g.kind === 'drill') { this.shout('GEAR IN AN OUTERSCOPE SAFE', '#7ff', true); this.say('Dispatch: the gear is in an Outerscope label safe. Drill it. Hold the line while it cuts.', 4); }
      else {
        const warden = g.kind === 'warden', kind = warden ? 'brute' : 'runner';
        const z = this.spawnAt(kind, g.x, g.z); z.hp = z.maxHp = ENEMIES[kind].hp * (warden ? 4 : 5) * (1 + this.t / 60 * 0.12); z.gear = g; z.speed = warden ? 2.4 : 4.6; z.shirt = [0.1, 0.8, 0.85]; z.elite = true;
        g.carrier = z;
        this.hit = this.hit || z; z.bounty = z.bounty || { name: warden ? 'The Gear Warden' : 'Gear Runner', title: warden ? 'Outerscope Security' : 'Got your gear', reward: warden ? 1200 : 400 };
        this.shout(warden ? 'THE GEAR WARDEN' : 'A RUNNER HAS YOUR GEAR', '#7ff', true);
        this.say(warden ? 'Dispatch: last gear is bolted to Outerscope security. Big one. Take him apart.' : 'Dispatch: one of them is carrying a gear. Run it down.', 4);
      }
      void n;
    }
  }

  // ------------------------------------------------------------ main step
  step(input, aimWorld) {
    let dt = DT * this.timeScale;
    if (this.slowmo > 0) { this.slowmo -= DT; dt *= 0.3; }
    this.t += dt;
    if (this.phase !== 'won' && this.phase !== 'lost') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) { this.timeLeft = 0; this.lose('nuke'); }
    }
    this.radio(dt);
    this.districtWatch(dt);
    this.director(dt);
    this.playerStep(dt, input, aimWorld);
    this.buildGrid();
    this.zombieStep(dt);
    this.buildGrid();   // zombieStep compacts this.zombies, so the grid's indices are stale until rebuilt
    this.survivorStep(dt);
    this.bulletStep(dt);
    this.effectsStep(dt);
    this.objectiveStep(dt, input);
    for (const a of this.announce) a.t -= dt; this.announce = this.announce.filter((a) => a.t > 0);
    for (const t of this.texts) { t.t -= dt; t.y += dt * 1.5; } this.texts = this.texts.filter((t) => t.t > 0);
    // music intensity tracks the clock and the crowd
    this.A.setIntensity(clamp(this.t / (RUN_SECONDS * 0.8) + this.zombies.length / 600 + (this.timeLeft < 120 ? 0.4 : 0), 0, 1));
  }

  radio(dt) {
    if (this.radioCur) { this.radioCur.dur -= dt; if (this.radioCur.dur <= 0) this.radioCur = null; }
    if (!this.radioCur && this.radioQ.length) { this.radioCur = this.radioQ.shift(); this.A.play('radio'); }
  }

  // ------------------------------------------------------------ the director: who comes, how many, how mean
  director(dt) {
    if (this.admin.noSpawn || this.phase === 'won' || this.phase === 'lost') return;
    const m = this.t / 60, p = this.p;
    if (m > 6 && !this.said.m6) { this.said.m6 = 1; this.say(RADIO.min6[0]); this.shout('THEY ARE MUTATING', '#d6f', true); }
    if (this.t > RUN_SECONDS - 12 * 60 && !this.said.m12 && this.t > 6 * 60) { this.said.m12 = 1; }
    if (this.timeLeft < 120 && !this.said.low) { this.said.low = 1; this.say(RADIO.low[0]); this.A.play('siren'); }
    const cap = Math.min((this.eng.settings.maxZ || 260), 45 + m * 28) * (this.m666 ? 1.25 : 1);
    let rate = (0.7 + m * 0.42) * Math.min(1, this.t / 20) * this.admin.spawnMul * (this.m666 ? 1.8 : 1);
    if (this.phase === 'elevator') rate *= 1.8;
    if (this.world.dangerAt && !this.onRoof()) rate *= this.world.dangerAt(p.x, p.z);   // safe pockets 0.55 .. danger zones 1.6
    if (this.onRoof()) rate = 2.5 + m * 0.3;
    this.spawnAcc += rate * dt;
    while (this.spawnAcc >= 1) { this.spawnAcc -= 1; if (this.zombies.length < cap) this.spawn(this.pickKind(m)); }
    // hordes
    this.hordeT -= dt;
    if (this.hordeT <= 0 && !this.onRoof()) {
      this.hordeT = Math.max(45, 90 - m * 2.5); const n = Math.max(0, Math.min(cap + 30 - this.zombies.length, 12 + m * 4 | 0));
      const a = this.r.range(0, 6.28); for (let i = 0; i < n; i++) this.spawn(this.pickKind(m), a + this.r.range(-0.5, 0.5));
      this.shout('HORDE INCOMING', '#f44', true); this.A.play('groan'); this.A.play('groan');
    }
    // the hit list (Blood on the Sand bounties)
    this.hitT -= dt;
    if (this.hitT <= 0 && !this.hit && !this.onRoof()) {
      this.hitT = 170; const h = HITLIST[(this.t / 170 | 0) % HITLIST.length];
      const z = this.spawn(h.kind, null, true); if (z) { z.hp *= h.hpMul; z.maxHp = z.hp; z.bounty = h; this.hit = z; this.shout('HIT LIST: ' + h.name.toUpperCase(), '#ffcc33', true); this.say(`Dispatch: bounty up. ${h.name}, "${h.title}". $${h.reward} on the head.`); }
    }
    // the Count
    if (this.bossDone < this.bossTimes.length && this.t > this.bossTimes[this.bossDone] && !this.onRoof()) {
      this.bossDone++; this.spawn('count', null, true); this.say(RADIO.boss[0]); this.shout('THE COUNT HAS RISEN', '#f22', true); this.A.play('siren');
    }
  }
  pickKind(m) {
    const r = this.r(); const mut = m > 6 ? 1 : 0;
    if (m > 6 && r < 0.03 + m * 0.002) return 'nosfer';
    if (m > 4 && r < 0.06) return 'brute';
    if (m > 3 && r < 0.13) return 'bloater';
    if (m > 1.5 && r < 0.3 + mut * 0.15) return 'runner';
    return 'walker';
  }
  spawn(kind, ang = null, far = false) {
    const p = this.p, r = this.r, d = ENEMIES[kind]; let x, z, y = 0;
    if (this.onRoof()) {
      const R = this.roof, side = r.int(0, 3); y = R.y;
      x = side < 2 ? r.range(R.x0, R.x1) : (side === 2 ? R.x0 : R.x1); z = side >= 2 ? r.range(R.z0, R.z1) : (side === 0 ? R.z0 : R.z1);
    } else {
      let ok = false;
      for (let i = 0; i < 14 && !ok; i++) {
        const a = ang !== null ? ang + r.range(-0.3, 0.3) : r.range(0, 6.28), dist = r.range(far ? 34 : 26, far ? 46 : 40);
        x = p.x + Math.cos(a) * dist; z = p.z + Math.sin(a) * dist;
        ok = x > 4 && z > 4 && x < W - 4 && z < W - 4 && !this.world.solid(x, z) && !this.world.solid(x + 0.5, z) && !this.world.solid(x, z + 0.5);
      }
      if (!ok) return null;
    }
    const m = this.t / 60, hpScale = (1 + m * 0.12) * (this.m666 ? 2 : 1);
    const zz = { kind, d, x, z, y, vx: 0, vz: 0, face: r.range(0, 6.28), hp: d.hp * (d.boss ? (1 + m * 0.05) : hpScale), speed: r.range(d.speed[0], d.speed[1]) * (m > 6 && !d.boss ? 1.12 : 1) * (this.m666 ? 1.15 : 1),
      phase: r.range(0, 6), atkT: 0, atkCd: 0, flash: 0, burnT: 0, slowT: 0, shirt: d.tint || r.pick(SHIRTS), e1: r(), dead: 0, thrall: 0, blinkT: 3, nova: 0, groanT: r.range(2, 12), mut: m > 6 && !d.boss };
    zz.maxHp = zz.hp; this.zombies.push(zz); return zz;
  }

  // ------------------------------------------------------------ player
  playerStep(dt, I, aimW) {
    const p = this.p, s = this.s, A = this.A, w = this.wpn();
    if (this.phase === 'won' || this.phase === 'lost') return;
    p.flash = Math.max(0, p.flash - dt * 4); p.iframe -= dt;
    for (const k of ['dashCd', 'novaCd', 'feedCd', 'lordCd', 'tauntCd', 'counterCd']) p[k] = Math.max(0, p[k] - dt);
    if (p.lordT > 0) p.lordT -= dt; if (p.tauntT > 0) p.tauntT -= dt;
    if (p.adrenT > 0) { p.adrenT -= dt; if (p.adrenT <= 0) p.adrenStacks = 0; }
    p.heatT -= dt; if (p.heatT <= 0 && p.heat > 0) { p.heat -= dt * 0.35; if (p.heat < 0) { p.heat = 0; if (p.tier > 0) { p.tier--; p.heat = 0.6; } } }
    // downed (Revive Me)
    if (p.downT > 0) {
      p.downT -= dt;
      if (p.downT <= 0) { p.hp = s.hpMax * 0.5; p.iframe = 2; this.blast(p.x, p.z, 7, 200, true); this.shout('BACK UP', '#3df', true); A.play('nova'); }
      return;
    }
    // input
    let mx = 0, mz = 0;
    if (I.down('w') || I.down('arrowup')) mz -= 1; if (I.down('s') || I.down('arrowdown')) mz += 1;
    if (I.down('a') || I.down('arrowleft')) mx -= 1; if (I.down('d') || I.down('arrowright')) mx += 1;
    let fire = I.mdown || I.mclick, aimA = Math.atan2(aimW[1] - p.z, aimW[0] - p.x);   // a quick tap between frames still fires
    const ms = I.stick('move'), as = I.stick('aim');
    if (ms) { mx = ms.x * ms.m; mz = ms.y * ms.m; }
    if (as) { if (as.m > 0.2) { aimA = this.aimAssist(Math.atan2(as.y, as.x)); fire = true; } }
    if (I.padMove) { mx = I.padMove.x; mz = I.padMove.y; }
    if (this.camYaw != null && !I.padMove) { const c = Math.cos(this.camYaw), sn = Math.sin(this.camYaw), f = -mz, rt = mx; mx = c * f - sn * rt; mz = sn * f + c * rt; }   // over the shoulder: W walks into the view
    if (I.usingPad && I.padAim != null) aimA = this.aimAssist(I.padAim);   // pad aim snaps gently onto a target in a 12° cone
    if (I.padFire) fire = true;
    // after a perk pick (or any menu), the trigger has to come up once before the gun talks again
    if (this.fireLock) { if (!fire) this.fireLock = false; else fire = false; }
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    p.aim = aimA;
    const sprintKey = I.down('shift');
    const free = s.tailwind && p.hp < s.hpMax * 0.5;
    const sprint = sprintKey && ml > 0.1 && (p.stam > 1 || free);
    if (sprint && !free) p.stam -= 24 * dt; else if (!sprint) p.stam = Math.min(s.stamMax, p.stam + 18 * s.stamRegen * dt);
    p.dodgeCd = Math.max(0, (p.dodgeCd || 0) - dt);
    if (sprint && !p.wasSprint && p.dodgeCd <= 0) { p.iframe = Math.max(p.iframe, 0.25); p.dodgeCd = 1.6; for (let i = 0; i < 8; i++) this.part(p.x, 0.3, p.z, this.r.range(-3, 3), this.r.range(0.5, 2), this.r.range(-3, 3), 0.4, 0.3, 0.5, 0.45, 0.4, 0.8, false, 4, 3); }
    p.wasSprint = sprint;
    let spd = 6.0 * s.move * (sprint ? 1.6 : 1) * (w.slow || 1) * (p.lordT > 0 ? 1.35 : 1) * (1 + s.adren * p.adrenStacks) * (p.bandT > 0 ? 0.5 : 1);
    // dash (Blood Dash)
    if (I.hit(' ') && p.dashCd <= 0) {
      const dx = ml > 0.1 ? mx / (ml || 1) : Math.cos(aimA), dz = ml > 0.1 ? mz / (ml || 1) : Math.sin(aimA);
      p.dashT = s.mist ? 0.32 : 0.18; p.dashDx = dx; p.dashDz = dz; p.dashCd = SPELLS.dash.cd * s.dashCd * s.spellCd; p.iframe = p.dashT + 0.12 + s.ghost * 0.15;
      A.play('dash'); if (s.decoy) this.decoys.push({ x: p.x, z: p.z, t: 1.5 + s.decoy });
      for (let i = 0; i < 14; i++) this.part(p.x, 1.2, p.z, this.r.range(-4, 4), this.r.range(0, 3), this.r.range(-4, 4), 0.5, 0.25, 0.08, 0.02, 0.05, 1, false, -2, 2);
    }
    if (p.dashT > 0) {
      p.dashT -= dt; const ds = s.mist ? 22 : 30;
      this.moveCircle(p, p.dashDx * ds * dt, p.dashDz * ds * dt, 0.4);
      this.part(p.x, 1, p.z, 0, 0.5, 0, 0.35, 0.5, s.mist ? 0.6 : 0.3, 0.02, 0.05, s.mist ? 0.4 : 0.7, false);
      if (s.ghost) for (const z of this.near(p.x, p.z, 1.6)) if (!z.thrall) this.damage(z, 40 * s.ghost * s.dmg, p.dashDx, p.dashDz, false, {});
    } else if (ml > 0.05) {
      this.moveCircle(p, mx * spd * dt, mz * spd * dt, 0.4);
      p.phase += dt * spd * 1.6;
      p.face = p.face + angDiff(p.face, aimA) * Math.min(1, dt * 18);
      if (sprint && s.trail && (p.trailT -= dt) <= 0) { p.trailT = 0.12; this.fires.push({ x: p.x, z: p.z, r: 1.3, t: 2.5, dps: 14 * s.trail }); }
    } else p.face = p.face + angDiff(p.face, aimA) * Math.min(1, dt * 18);
    if (this.onRoof()) { const R = this.roof; p.x = clamp(p.x, R.x0 + 0.5, R.x1 - 0.5); p.z = clamp(p.z, R.z0 + 0.5, R.z1 - 0.5); p.y = R.y; }
    // bleeding (Dead Signal)
    if (p.bleed > 0) { this.hurt(p.bleed * 1.1 * dt, true); if (this.r() < dt * 3) this.world.splat(p.x + this.r.range(-.3, .3), p.z + this.r.range(-.3, .3), 0.25, 'rgba(90,0,0,0.8)', this.r); }
    if (p.bandT > 0) { p.bandT -= dt; if (p.bandT <= 0) { p.bleed = 0; p.hp = Math.min(s.hpMax, p.hp + 10); this.text(p.x, p.z, 'BANDAGED', '#fff'); } }
    if ((I.hit('c') || I.hit('b')) && p.bandages > 0 && p.bandT <= 0 && (p.bleed > 0 || p.hp < s.hpMax)) { p.bandages--; p.bandT = 1.1; A.play('reload'); }
    // regen: cards, plus catching your breath (5 s without taking a hit)
    if (s.regen) p.hp = Math.min(s.hpMax, p.hp + s.regen * dt);
    if (this.t - (p.lastHurt || -9) > 5 && p.bleed <= 0) p.hp = Math.min(s.hpMax, p.hp + 2.5 * dt);
    // weapon
    p.fireT -= dt;
    if (p.reloadT > 0) { p.reloadT -= dt; if (p.reloadT <= 0) p.ammo = this.magSize(); }
    if (I.hit('r') && p.reloadT <= 0 && p.ammo < this.magSize()) { p.reloadT = w.reload * s.reload; A.play('reload'); }
    const canShoot = p.bandT <= 0 && p.reloadT <= 0 && (!sprint || s.sprintShoot) && p.dashT <= 0;
    if (fire && canShoot && p.fireT <= 0) {
      if (p.ammo <= 0) { p.reloadT = w.reload * s.reload; A.play('reload'); }
      else this.shoot(aimA);
    }
    // spells
    if ((I.hit('e') || I.hit('g')) && !this.prompt && p.novaCd <= 0 && p.blood >= 30) this.nova(true);
    if (I.hit('f') && p.feedCd <= 0) this.feed();
    if (I.hit('q') && p.lordCd <= 0 && p.blood >= 100) { p.blood = 0; p.lordT = s.lordDur; p.lordCd = SPELLS.lord.cd * s.spellCd; this.shout('NIGHT LORD', '#f24', true); A.play('nova'); this.slowmo = 0.3; }
    if (I.hit('t') && p.tauntCd <= 0) this.taunt();
    if ((I.hit('v') || I.rdown) && p.counterCd <= 0) this.counter();
    // auto weapons from cards
    this.autoWeapons(dt);
    // Night Lord bleeds bats
    if (p.lordT > 0 && this.r() < dt * 30) this.part(p.x, 1.5, p.z, this.r.range(-3, 3), this.r.range(1, 3), this.r.range(-3, 3), 0.6, 0.22, 0.05, 0, 0.02, 1);
    // pickups
    const mag = 4.2 * s.magnet;
    for (const k of this.pickups) {
      const dx = p.x - k.x, dz = p.z - k.z, d = Math.hypot(dx, dz);
      if (d < mag || k.pull || (k.type === 'xp' && (k.age || 0) > 2.5)) { k.pull = true; const sp = 14 + (k.age || 0) * 10; k.x += dx / (d || 1) * sp * dt; k.z += dz / (d || 1) * sp * dt; }
      k.age = (k.age || 0) + dt;
      if (d < 0.7) { k.dead = true; this.collect(k); }
    }
    this.pickups = this.pickups.filter((k) => !k.dead && k.age < 60);
  }
  moveCircle(o, dx, dz, rad) {
    const wd = this.world, roof = this.onRoof();
    const blocked = (x, z) => !roof && wd.hitCircle(x, z, rad);   // circle vs the exact rects, so you slide along walls and fit between posts
    if (!blocked(o.x + dx, o.z)) o.x += dx;
    if (!blocked(o.x, o.z + dz)) o.z += dz;
  }
  collect(k) {
    const p = this.p, s = this.s;
    if (k.type === 'xp') { p.xp += k.v * s.xp; this.A.play('xp'); this.checkLevel(); }
    else if (k.type === 'blood') { p.blood = Math.min(100, p.blood + k.v * s.blood); }
    else if (k.type === 'med') { p.hp = Math.min(s.hpMax, p.hp + 40); p.bleed = 0; this.text(p.x, p.z, '+40 HP', '#5f5'); this.A.play('pickup'); }
    else if (k.type === 'band') { p.bandages++; this.text(p.x, p.z, '+BANDAGE', '#fff'); this.A.play('pickup'); }
    else if (k.type === 'stam') { p.stam = s.stamMax; p.dashCd = 0; this.text(p.x, p.z, 'STAMINA', '#fd3'); this.A.play('pickup'); }
  }
  checkLevel() {
    const p = this.p;
    while (p.level < MAX_LEVEL && p.xp >= this.xpNeed(p.level)) { p.xp -= this.xpNeed(p.level); p.level++; this.pendingCards = (this.pendingCards || 0) + 1; }
  }
  hurt(dmg, bleed = false) {
    const p = this.p, s = this.s;
    if (this.admin.god || p.downT > 0 || this.phase === 'won' || this.phase === 'lost') return;
    if (!bleed) { if (p.iframe > 0) return; dmg *= (1 - Math.min(0.7, s.armor)); p.flash = 1; this.eng.shake(0.25); this.A.play('hurt'); p.heat = Math.max(0, p.heat - 0.25); }
    p.hp -= dmg; p.lastHurt = this.t;
    if (p.hp <= 0) {
      p.hp = 0; p.bleed = 0;
      if (p.revives > 0) { p.revives--; p.downT = 2.5; this.shout('DOWN!', '#f33', true); this.A.play('down'); return; }
      const helper = this.survivors.find((v) => v.state === 'follow' && v.hp > 0);
      if (helper) { p.downT = 4; this.shout(helper.cast.nick + ' IS GETTING YOU UP', '#3df', true); this.A.play('down'); helper.reviving = 4; return; }
      this.lose('dead');
    }
  }
  lose(why) { if (this.phase === 'lost' || this.phase === 'won') return; this.phase = 'lost'; this.why = why; this.endT = 0; if (why === 'nuke') { this.eng.R.post.flash = 1.5; this.A.play('boom'); } else this.A.play('down'); }

  shoot(a) {
    const p = this.p, s = this.s, w = this.wpn(), r = this.r;
    const rate = w.rate * s.rate * (p.lordT > 0 ? 1.3 : 1);
    p.fireT = 1 / rate; p.ammo--;
    if (this.s.weapon !== 'pistol') p.pistolOnly = false;
    const n = w.pellets + s.proj;
    const spreadTot = w.pellets > 1 ? w.spread * (1 + s.proj * 0.15) : 0.08 * s.proj;
    const mx = p.x + Math.cos(a) * 0.8, mz = p.z + Math.sin(a) * 0.8, y = p.y + 1.25;
    for (let i = 0; i < n; i++) {
      const off = n > 1 ? (i / (n - 1) - 0.5) * spreadTot : 0;
      const ang = a + off + r.range(-1, 1) * w.spread * s.spread * (w.pellets > 1 ? 0.3 : 1);
      const sp = w.speed;
      const crit = r() < s.crit;
      this.bullets.push({ x: mx, z: mz, y, vx: Math.cos(ang) * sp, vz: Math.sin(ang) * sp, life: 0.9, dmg: w.dmg * s.dmg * (crit ? s.critMul : 1),
        crit, pierce: w.pierce + s.pierce, ric: s.ricochet, boom: (w.boom || 0) + s.explode, vamp: w.vamp || 1, col: w.col, hit: new Set(), wonder: w.wonder, ox: mx, oz: mz });
    }
    this.A.play(w.sfx);
    this.eng.shake(w.pellets > 1 || w.boom ? 0.18 : 0.05);
    for (let i = 0; i < 5; i++) this.part(mx, y, mz, Math.cos(a) * 8 + r.range(-3, 3), r.range(-1, 2), Math.sin(a) * 8 + r.range(-3, 3), 0.07, 0.3, 1, 0.8, 0.3, 1, true);
    // brass: one casing kicked out of the right side per trigger pull, bouncing on the asphalt
    if (w.pellets === 1 || r() < 0.5) { const sa = a - 1.57 + r.range(-0.4, 0.4); this.part(p.x + Math.cos(a) * 0.4, y - 0.1, p.z + Math.sin(a) * 0.4, Math.cos(sa) * 3, r.range(2, 3.5), Math.sin(sa) * 3, 0.9, 0.07, 0.85, 0.62, 0.2, 1, false, 14, 1); }
    this.muzzle = 0.05; this.muzzleA = a; this.muzzleN = (this.muzzleN || 0) + 1; this.recoil = Math.min(1, (this.recoil || 0) + (w.pellets > 1 || w.boom ? 0.7 : 0.22));
  }
  autoWeapons(dt) {
    const p = this.p, s = this.s, r = this.r;
    if (s.frags && (p.fragT -= dt) <= 0) { p.fragT = 8 / s.frags; const t = this.densest(14); if (t) this.lob(t.x, t.z, 4, 120 * s.dmg, 'frag'); }
    if (s.mines && (p.mineT -= dt) <= 0) { p.mineT = 7 / s.mines; this.mines.push({ x: p.x, z: p.z, arm: 0.6 }); }
    if (s.molotov && (p.mollyT -= dt) <= 0) { p.mollyT = 9 / s.molotov; const t = this.densest(12); if (t) this.lob(t.x, t.z, 3, 0, 'molly'); }
    if (s.drone) {
      p.droneT -= dt;
      if (p.droneT <= 0) {
        p.droneT = 0.55 / Math.max(1, s.drone * 0.7);
        for (let k = 0; k < s.drone; k++) {
          const a = this.t * 2 + k * 6.28 / s.drone, dx = p.x + Math.cos(a) * 3, dz = p.z + Math.sin(a) * 3;
          const z = this.nearestZ(dx, dz, 14); if (!z) continue;
          const ang = Math.atan2(z.z - dz, z.x - dx);
          this.bullets.push({ x: dx, z: dz, y: p.y + 3, vx: Math.cos(ang) * 60, vz: Math.sin(ang) * 60, life: 0.5, dmg: 16 * s.dmg, crit: false, pierce: 0, ric: 0, boom: 0, vamp: 1, col: [0.6, 0.9, 1], hit: new Set() });
        }
      }
      if (s.droneBomb && (p.droneBombT -= dt) <= 0) { p.droneBombT = 3; const t = this.densest(16); if (t) this.lob(t.x, t.z, 4, 110 * s.dmg, 'frag'); }
    }
    if (s.autoNova && (p.autoNovaT -= dt) <= 0) { p.autoNovaT = 6; this.nova(false); }
    if (s.aura) {
      for (const z of this.near(p.x, p.z, 3.2)) if (!z.thrall) this.damage(z, 9 * s.aura * dt * s.dmg, 0, 0, false, { quiet: true });
      if (r() < dt * 40) { const a = r.range(0, 6.28); this.part(p.x + Math.cos(a) * 3, 0.2, p.z + Math.sin(a) * 3, 0, 1, 0, 0.4, 0.12, 0.8, 0.05, 0.1, 0.8, true); }
    }
    const bats = s.bats + (p.lordT > 0 ? 4 : 0);
    if (bats) {
      p.batT -= dt;
      if (p.batT <= 0) {
        p.batT = 0.5 / s.batSpeed;
        for (let k = 0; k < bats; k++) {
          const z = this.nearestZ(p.x, p.z, 7, k); if (!z) break;
          this.damage(z, 13 * s.dmg, 0, 0, false, { quiet: true }); p.hp = Math.min(s.hpMax, p.hp + 0.4);
          this.part(z.x, 1.4, z.z, 0, 2, 0, 0.25, 0.25, 0.7, 0, 0.05, 1, true);
        }
      }
    }
  }
  densest(range) {
    const p = this.p; let best = null, bn = 0;
    for (let i = 0; i < 8; i++) { const z = this.zombies[(this.r() * this.zombies.length) | 0]; if (!z || z.thrall || z.dead) continue; if (Math.hypot(z.x - p.x, z.z - p.z) > range) continue; const n = this.near(z.x, z.z, 3).length; if (n > bn) { bn = n; best = z; } }
    return best;
  }
  lob(x, z, rad, dmg, kind) { const p = this.p; this.grenades.push({ x0: p.x, z0: p.z, x, z, t: 0, dur: 0.7, rad, dmg, kind }); }
  nova(paid) {
    const p = this.p, s = this.s;
    if (paid) { p.blood -= 30; p.novaCd = SPELLS.nova.cd * s.spellCd; }
    this.novas.push({ x: p.x, z: p.z, y: p.y, t: 0, r: 7.5 * s.novaR, dmg: 90 * s.novaDmg * s.dmg, hit: new Set() });
    this.A.play('nova'); this.eng.shake(0.3);
  }
  feed() {
    const p = this.p, s = this.s;
    const z = this.nearestZ(p.x, p.z, 2.6);
    if (!z || z.d.boss) { this.text(p.x, p.z, 'NOTHING TO BITE', '#999'); return; }
    p.feedCd = SPELLS.feed.cd * s.spellCd;
    this.damage(z, 1e9, 0, 0, false, { feed: true });
    p.hp = Math.min(s.hpMax, p.hp + 22 * s.feed); p.blood = Math.min(100, p.blood + 25 * s.blood); p.bleed = Math.max(0, p.bleed - 1);
    if (s.feedReset) p.dashCd = 0;
    this.text(p.x, p.z, 'FEED', '#f24', 2.4, 1.4); this.A.play('feed'); this.slowmo = 0.15;
    this.blood(z.x, z.z, 18);
  }
  taunt() {
    const p = this.p, s = this.s;
    p.tauntCd = 8; p.tauntT = 5; p.tier = Math.min(7, p.tier + 1 + s.tauntPow); p.heat = 0.5; p.heatT = 3;
    const lines = ['COME GET SOME', 'THAT ALL YOU GOT?', 'DEAD MEAT', 'NEXT!', 'TOO SLOW', 'ZONE 6!', 'A-TOWN!'];
    this.text(p.x, p.z, this.r.pick(lines), '#ffcc33', 2.6, 1.3); this.A.play('taunt');
    for (const z of this.near(p.x, p.z, 25)) z.taunted = 5;
  }
  counter() {
    // Blood on the Sand's counter-kill: a lunging zombie in reach gets executed
    const p = this.p, s = this.s;
    let tgt = null;
    for (const z of this.near(p.x, p.z, 2.4)) if (z.atkT > 0 && !z.thrall && (!tgt || z.atkT < tgt.atkT)) tgt = z;
    if (!tgt) return;
    p.counterCd = 0.35; p.iframe = 0.5;
    const boss = tgt.d.boss;
    this.damage(tgt, boss ? 600 * s.dmg : 1e9, Math.cos(p.face), Math.sin(p.face), true, { counter: true });
    tgt.atkT = 0;
    p.hp = Math.min(s.hpMax, p.hp + s.counterHeal);
    this.addHeat(0.4);
    this.slowmo = 0.35; this.eng.shake(0.35); this.A.play('counter');
    this.text(tgt.x, tgt.z, 'COUNTER KILL', '#ff3355', 2.6, 1.5);
    this.blood(tgt.x, tgt.z, 24);
    if (s.counterBlast) { this.blast(p.x, p.z, 5, 120 * s.dmg, true); p.iframe = 1.5; }
  }
  addHeat(v) {
    const p = this.p; p.heat += v * this.s.heat; p.heatT = 2.5;
    while (p.heat >= 1) { if (p.tier < 7) { p.tier++; p.heat -= 1; this.shout(HEAT_NAMES[p.tier] + '  x' + (p.tier + 1), '#ffcc33'); } else { p.heat = 1; break; } }
  }
  mult() { return this.p.tier + 1; }

  // ------------------------------------------------------------ spatial grid
  buildGrid() {
    const g = this.grid; g.fill(-1);
    if (this.gnext.length < this.zombies.length) this.gnext = new Int32Array(this.zombies.length * 2);
    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i]; if (z.dead) { this.gnext[i] = -1; continue; }
      const c = clamp(Math.floor(z.z / GRID), 0, GN - 1) * GN + clamp(Math.floor(z.x / GRID), 0, GN - 1);
      this.gnext[i] = g[c]; g[c] = i;
    }
  }
  near(x, z, rad, out = []) {
    out.length = 0; const r0 = Math.floor((x - rad) / GRID), r1 = Math.floor((x + rad) / GRID), c0 = Math.floor((z - rad) / GRID), c1 = Math.floor((z + rad) / GRID);
    for (let cz = Math.max(0, c0); cz <= Math.min(GN - 1, c1); cz++) for (let cx = Math.max(0, r0); cx <= Math.min(GN - 1, r1); cx++) {
      for (let i = this.grid[cz * GN + cx]; i >= 0; i = this.gnext[i]) { const q = this.zombies[i]; if (q && !q.dead && (q.x - x) ** 2 + (q.z - z) ** 2 < (rad + q.d.r) ** 2) out.push(q); }
    }
    return out;
  }
  nearestZ(x, z, rad, skip = 0) {
    const list = this.near(x, z, rad, []).filter((q) => !q.thrall);
    if (!list.length) return null;
    list.sort((a, b) => ((a.x - x) ** 2 + (a.z - z) ** 2) - ((b.x - x) ** 2 + (b.z - z) ** 2));
    return list[Math.min(skip, list.length - 1)];
  }

  // ------------------------------------------------------------ horde
  zombieStep(dt) {
    const p = this.p, wd = this.world, r = this.r;
    this.flowT -= dt;
    const tgt = this.decoys.length ? this.decoys[0] : p;
    if (this.flowT <= 0 && !this.onRoof()) { this.flowT = 0.25; wd.buildFlow(tgt.x, tgt.z); }
    const tmp = [];
    for (const z of this.zombies) {
      if (z.dead) { z.dead += dt; continue; }
      z.flash = Math.max(0, z.flash - dt * 6);
      if (z.burnT > 0) { z.burnT -= dt; this.damage(z, this.s.burn * dt * this.s.dmg, 0, 0, false, { quiet: true }); if (r() < dt * 8) this.part(z.x, 1.2, z.z, 0, 2, 0, 0.4, 0.3, 1, 0.5, 0.1, 1, true); if (z.dead) continue; }
      if (z.slowT > 0) z.slowT -= dt; if (z.taunted > 0) z.taunted -= dt;
      if ((z.groanT -= dt) <= 0) { z.groanT = r.range(6, 18); if (Math.hypot(z.x - p.x, z.z - p.z) < 18) this.A.play('groan'); }
      // pick a target: thralls hunt the dead, the dead hunt the living
      let tx, tz, tobj = null;
      if (z.thrall) {
        z.thrall -= dt; if (z.thrall <= 0) { z.dead = 0.01; z.hp = 0; continue; }
        const e = this.nearestZ(z.x, z.z, 12); if (!e) { tx = p.x; tz = p.z; } else { tx = e.x; tz = e.z; tobj = e; }
      } else {
        tx = tgt.x; tz = tgt.z;
        for (const v of this.survivors) if (v.state !== 'dead' && v.state !== 'gone' && (v.x - z.x) ** 2 + (v.z - z.z) ** 2 < 4 && v.y === z.y) { tx = v.x; tz = v.z; tobj = v; }
      }
      const dx = tx - z.x, dz = tz - z.z, dist = Math.hypot(dx, dz) || 1;
      let mx = dx / dist, mz = dz / dist;
      if (!this.onRoof() && !z.thrall && dist > 6 && !(dist < 14 && wd.los(z.x, z.z, tx, tz))) { const f = wd.flowDir(z.x, z.z); if (f) { mx = f[0]; mz = f[1]; } }
      // vampires blink
      if (z.d.blink && (z.blinkT -= dt) <= 0 && dist < 26 && dist > 5) {
        z.blinkT = r.range(3, 5); const a = Math.atan2(-dz, -dx) + r.range(-1, 1);
        const nx = tx + Math.cos(a) * 3.5, nz = tz + Math.sin(a) * 3.5;
        if (this.onRoof() || !wd.solid(nx, nz)) { for (let i = 0; i < 12; i++) this.part(z.x, 1.2, z.z, r.range(-3, 3), r.range(0, 3), r.range(-3, 3), 0.5, 0.3, 0.2, 0, 0.3, 1); z.x = nx; z.z = nz; }
      }
      // the Count: blood rings
      if (z.d.boss && (z.nova -= dt) <= 0) { z.nova = 5; for (let k = 0; k < 18; k++) { const a = k / 18 * 6.28; this.bullets.push({ x: z.x, z: z.z, y: z.y + 1.2, vx: Math.cos(a) * 11, vz: Math.sin(a) * 11, life: 2.5, dmg: 18, enemy: true, col: [1, 0.05, 0.1], hit: new Set() }); } }
      // attack
      const reach = z.d.r + 0.75;
      if (z.atkT > 0) {
        z.atkT -= dt;
        if (z.atkT <= 0) {
          z.atkCd = 1.0;
          if (dist < reach + 0.5) {
            if (tobj && tobj !== p) { if (tobj.kind) this.damage(tobj, 30 * dt * 60 * 0.3, 0, 0, false, { quiet: true }); else tobj.hp -= z.d.dmg; }
            else if (!z.thrall && tgt === p) {
              this.hurt(z.d.dmg * (this.m666 ? 1.5 : 1));
              if (this.r() < 0.28 * (1 - this.s.bleedRes) && p.iframe <= 0) { p.bleed = Math.min(5, p.bleed + 1); this.text(p.x, p.z, 'BLEEDING', '#f33'); }
              if (z.d.vamp && !this.s.silver) p.blood = Math.max(0, p.blood - 6);
            }
          }
        }
      } else {
        z.atkCd -= dt;
        if (dist < reach && z.atkCd <= 0) z.atkT = (z.thrall ? 0.2 : 0.55) * (z.d.boss ? 1.2 : 1);
        let sp = z.speed * (z.slowT > 0 ? 1 - Math.min(0.6, this.s.slow) : 1) * (z.taunted > 0 ? 1.2 : 1);
        if (dist < reach * 0.8) sp = 0;
        // separation
        let sx = 0, sz = 0;
        for (const o of this.near(z.x, z.z, z.d.r + 0.6, tmp)) { if (o === z) continue; const ox = z.x - o.x, oz = z.z - o.z, ol = Math.hypot(ox, oz) || 0.01, push = (z.d.r + o.d.r) - ol; if (push > 0) { sx += ox / ol * push; sz += oz / ol * push; } }
        z.vx += (mx * sp - z.vx) * Math.min(1, dt * 6); z.vz += (mz * sp - z.vz) * Math.min(1, dt * 6);
        const ox = z.x, oz = z.z;
        this.moveCircle(z, z.vx * dt + sx * 0.5, z.vz * dt + sz * 0.5, Math.min(0.45, z.d.r));
        if (this.onRoof()) { const R = this.roof; z.x = clamp(z.x, R.x0, R.x1); z.z = clamp(z.z, R.z0, R.z1); }
        const moved = Math.hypot(z.x - ox, z.z - oz); z.phase += moved * 1.4;
        z.face += angDiff(z.face, Math.atan2(mz, mx)) * Math.min(1, dt * 8);
      }
    }
    // clear corpses
    this.zombies = this.zombies.filter((z) => !z.dead || z.dead < 0.7);
    for (const d of this.decoys) d.t -= dt; this.decoys = this.decoys.filter((d) => d.t > 0);
  }

  damage(z, dmg, dx, dz, crit, o) {
    if (z.dead || z.hp <= 0) return;
    const s = this.s, p = this.p;
    if (!o.feed && !o.counter && !o.raw) {
      dmg *= 1 + s.berserk * (1 - p.hp / s.hpMax);
      if (z.d.elite) dmg *= 1 + s.eliteDmg;
      if (z.d.vamp) dmg *= (o.vamp || 1) * (1 + s.silver);
      if (p.lordT > 0) dmg *= 1.5; if (p.tauntT > 0) dmg *= 1 + 0.2 * Math.max(1, s.tauntPow);
      if (this.m666) dmg *= 0.85;
    }
    z.hp -= dmg; z.flash = 1;
    if (!o.quiet) { this.blood(z.x, z.z, crit ? 6 : 3, z.y + 1.1); if (crit) this.text(z.x, z.z, Math.round(dmg) + '!', '#ffdd44', z.y + 2.2); else if (dmg >= 6 && this.r() < 0.4) this.text(z.x + this.r.range(-.4, .4), z.z, '' + Math.round(dmg), '#e8e0d8', z.y + 2, 0.75); }
    if (s.lifesteal || p.lordT > 0) p.hp = Math.min(s.hpMax, p.hp + dmg * (s.lifesteal + (p.lordT > 0 ? 0.1 : 0)) * 0.25);
    if (crit && s.critHeal) p.hp = Math.min(s.hpMax, p.hp + s.critHeal);
    if (dx || dz) { const k = 0.22 * s.knock * (o.knock || 1) / (z.d.elite ? 3 : 1); this.moveCircle(z, dx * k, dz * k, 0.4); }
    if (s.slow) z.slowT = 1.5;
    if (s.burn && !o.quiet) z.burnT = 3;
    if (z.hp > 0 && s.execute && z.hp < z.maxHp * s.execute && !z.d.boss) z.hp = 0;
    if (z.hp <= 0) this.kill(z, o, crit);
  }
  kill(z, o, crit) {
    const p = this.p, s = this.s, r = this.r, d = z.d;
    z.dead = 0.01; z.hp = 0;
    if (z.thrall) return;
    p.kills++;
    this.addHeat((crit ? 0.12 : 0.07) + (d.elite ? 0.3 : 0) + (o.counter ? 0.3 : 0));
    const mult = this.mult(), cash = Math.round(d.cash * s.cash * (1 + p.tier * 0.25) * (this.m666 ? 1.5 : 1));
    p.cash += cash; p.score += d.xp * 100 * mult;
    if (cash >= 40 || r() < 0.15) this.text(z.x, z.z, '+$' + cash, '#6f6', z.y + 2);
    // drops
    const xpv = d.xp * (this.m666 ? 1.5 : 1);
    this.pickups.push({ type: 'xp', x: z.x + r.range(-.3, .3), z: z.z + r.range(-.3, .3), v: xpv });
    p.blood = Math.min(100, p.blood + 1.5 * s.blood * (d.vamp ? 6 : 1));
    if (r() < 0.05 || d.elite) this.pickups.push({ type: 'blood', x: z.x, z: z.z, v: 15 });
    if (d.elite && r() < 0.5) this.pickups.push({ type: 'med', x: z.x + 0.5, z: z.z });
    else if (r() < 0.012) this.pickups.push({ type: 'med', x: z.x, z: z.z });
    if (r() < 0.012) this.pickups.push({ type: 'band', x: z.x, z: z.z });
    if (r() < 0.01) this.pickups.push({ type: 'stam', x: z.x, z: z.z });
    if (s.adren) { p.adrenStacks = Math.min(10, p.adrenStacks + 1); p.adrenT = 3; }
    if (s.thrall && r() < s.thrall && !d.boss) { const t = this.spawnAt('walker', z.x, z.z, z.y); if (t) { t.thrall = 10; t.shirt = [0.4, 0.1, 0.6]; } }
    this.world.splat(z.x, z.z, d.boss ? 3 : (d.elite ? 1.4 : 0.8), d.burst ? 'rgba(90,110,20,0.85)' : 'rgba(80,0,4,0.85)', r);
    this.blood(z.x, z.z, d.elite ? 30 : 10, z.y + 1);
    this.A.play('kill');
    if (d.burst) { this.blast(z.x, z.z, 3.5, 30, false, true); for (let i = 0; i < 20; i++) this.part(z.x, 1, z.z, r.range(-6, 6), r.range(2, 7), r.range(-6, 6), 0.7, 0.3, 0.5, 0.7, 0.1, 1, false, 12); }
    if (z.gear) { const gs = z.gear; gs.carrier = null; gs.kind = 'loose'; gs.x = z.x; gs.z = z.z; gs.revealed = true; this.shout('GEAR DROPPED', '#7ff', true); this.A.play('gear'); }
    if (z.bounty) {
      const rew = z.bounty.reward * (1 + s.bounty); p.cash += rew; p.score += rew * 5; if (this.hit === z) this.hit = null;
      this.shout('BOUNTY CLAIMED  +$' + rew, '#ffcc33', true); this.A.play('cash');
      if (s.bounty) this.pendingCards = (this.pendingCards || 0) + 1;
    }
    if (d.boss) { this.shout('THE COUNT IS DUST', '#f33', true); p.score += 50000; this.pendingCards = (this.pendingCards || 0) + 2; this.slowmo = 1; this.blast(z.x, z.z, 10, 300, true); }
  }
  clubCheck() {
    const b = this.world.club; if (!b || b.woke) return;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    if (Math.hypot(this.p.x - cx, this.p.z - cz) > 34) return;
    b.woke = true; const r = this.r, NEON = [[1, .2, .75], [.65, .25, 1], [1, .75, .2], [.2, .9, 1]];
    const dx = b.front === 3 ? b.x0 - 2 : b.front === 1 ? b.x1 + 2 : cx, dz = b.front === 0 ? b.z1 + 2 : b.front === 2 ? b.z0 - 2 : cz;
    for (let i = 0; i < 12; i++) { const z = this.spawnAt('dancer', dx + r.range(-3, 3), dz + r.range(-5, 5)); z.shirt = NEON[i % 4]; z.hp = z.maxHp = ENEMIES.dancer.hp * (1 + this.t / 60 * 0.1); }
    this.shout('MAGIC CITY', '#f5c', true);
    this.say('Dispatch: Magic City. The night shift never clocked out. They are fast and they are coming. Make it rain.', 4);
  }
  spawnAt(kind, x, z, y = 0) {
    const d = ENEMIES[kind]; const zz = { kind, d, x, z, y, vx: 0, vz: 0, face: 0, hp: d.hp, maxHp: d.hp, speed: d.speed[1] * 1.2, phase: 0, atkT: 0, atkCd: 0, flash: 0, burnT: 0, slowT: 0, shirt: SHIRTS[0], e1: 0.5, dead: 0, thrall: 0, blinkT: 3, nova: 0, groanT: 99 };
    this.zombies.push(zz); return zz;
  }
  blast(x, z, rad, dmg, friendly = true, hurtsPlayer = false) {
    const r = this.r;
    for (const q of this.near(x, z, rad, [])) if (!q.thrall) { const d = Math.hypot(q.x - x, q.z - z) || 0.1; this.damage(q, dmg * (1 - d / (rad + 1) * 0.5), (q.x - x) / d * 2, (q.z - z) / d * 2, false, { knock: 3, raw: false }); }
    if (hurtsPlayer && Math.hypot(this.p.x - x, this.p.z - z) < rad * 0.8) this.hurt(dmg * 0.3);
    for (const b of this.world.barrels) if (b.alive && Math.hypot(b.x - x, b.z - z) < rad) b.hp -= 50;
    const y = this.onRoof() ? this.roof.y : 0;
    for (let i = 0; i < 26; i++) this.part(x, y + 0.6, z, r.range(-8, 8), r.range(2, 10), r.range(-8, 8), r.range(0.3, 0.7), 0.5, 1, r.range(0.3, 0.7), 0.1, 1, true, 8, 2);
    for (let i = 0; i < 10; i++) this.part(x, y + 1, z, r.range(-2, 2), r.range(1, 3), r.range(-2, 2), 1.2, 1.2, 0.15, 0.14, 0.13, 0.6, false, -1, 1);
    this.flashes = this.flashes || []; this.flashes.push({ x, z, y: y + 2, t: 0.25, r: rad * 3 });
    this.eng.shake(0.4); this.A.play('boom');
    if (!this.onRoof()) this.world.splat(x, z, rad * 0.5, 'rgba(10,10,10,0.6)', r);
  }

  // ------------------------------------------------------------ survivors (Dead Signal): the crew
  survivorStep(dt) {
    const p = this.p, r = this.r;
    for (const v of this.survivors) {
      if (v.state === 'dead' || v.state === 'gone') continue;
      if (v.hp <= 0) { v.state = 'dead'; this.shout(v.cast.nick + ' IS DOWN FOR GOOD', '#f55', true); this.blood(v.x, v.z, 30); this.world.splat(v.x, v.z, 1.2, 'rgba(80,0,4,0.9)', r); continue; }
      if (v.state === 'wait') {
        if (Math.hypot(v.x - p.x, v.z - p.z) < 5) { v.state = 'follow'; this.shout(v.cast.nick + ' JOINS YOU', '#3df', true); this.say(`${v.cast.nick}: "About time somebody showed up."`, 3); this.A.play('gear'); }
        else if (!this.said['sv' + v.cast.id] && Math.hypot(v.x - p.x, v.z - p.z) < 45) { this.said['sv' + v.cast.id] = 1; this.say(RADIO.survivor[0], 3); }
        continue;
      }
      if (this.onRoof() && v.y !== this.roof.y) { v.x = this.roof.x0 + 3 + r() * 6; v.z = this.roof.z1 - 3; v.y = this.roof.y; }
      // revive the player
      if (v.reviving > 0) {
        const d = Math.hypot(p.x - v.x, p.z - v.z);
        if (d > 1.2) this.moveCircle(v, (p.x - v.x) / d * 7 * dt, (p.z - v.z) / d * 7 * dt, 0.35);
        else { v.reviving -= dt; }
        if (p.downT <= 0) v.reviving = 0;
        continue;
      }
      // follow at a slot behind the player
      // a two-row fan behind the player: three close, the rest a step further out, so a full party never walks in front of your gun
      const fol = this.survivors.filter((q) => q.state === 'follow' && !(q.reviving > 0)), fi = Math.max(0, fol.indexOf(v)), row = fi < 3 ? 0 : 1, k = row ? fi - 3 : fi;
      const a = p.face + Math.PI + (k - 1) * (row ? 0.55 : 0.75) + (row ? 0.28 : 0), rr = row ? 4.1 : 2.6;
      const fx = p.x + Math.cos(a) * rr, fz = p.z + Math.sin(a) * rr, d = Math.hypot(fx - v.x, fz - v.z);
      if (d > 0.5) { const sp = Math.min(d * 3, 8.5); this.moveCircle(v, (fx - v.x) / d * sp * dt, (fz - v.z) / d * sp * dt, 0.35); v.phase += sp * dt * 1.6; }
      if (d > 30 && !this.onRoof()) { v.x = fx; v.z = fz; }
      const z = this.nearestZ(v.x, v.z, 16);
      v.fireT -= dt;
      if (z) {
        v.face = Math.atan2(z.z - v.z, z.x - v.x);
        if (v.fireT <= 0 && (this.onRoof() || this.world.los(v.x, v.z, z.x, z.z))) {
          v.fireT = 0.45; const ang = v.face + r.range(-0.05, 0.05);
          this.bullets.push({ x: v.x, z: v.z, y: v.y + 1.25, vx: Math.cos(ang) * 60, vz: Math.sin(ang) * 60, life: 0.6, dmg: 18 * (1 + this.t / 600), crit: false, pierce: 0, ric: 0, boom: 0, vamp: 1, col: [0.6, 1, 0.8], hit: new Set() });
          this.A.play('pistol');
        }
      } else v.face = p.face;
      v.hp = Math.min(120, v.hp + dt * 2);
    }
  }

  // pad and touch aim: settle onto the most central living target within 12 degrees and 20 m, if it is in sight
  aimAssist(a) {
    const p = this.p, wd = this.world; let best = null, bs = 0.21;
    for (const z of this.near(p.x, p.z, 20)) {
      if (z.dead || z.thrall) continue;
      const dx = z.x - p.x, dz = z.z - p.z, d = Math.hypot(dx, dz); if (d < 0.6) continue;
      const sc = Math.abs(angDiff(a, Math.atan2(dz, dx))) + d * 0.003;
      if (sc < bs && (!wd.los || this.onRoof() || wd.los(p.x, p.z, z.x, z.z))) { bs = sc; best = z; }
    }
    return best ? Math.atan2(best.z - p.z, best.x - p.x) : a;
  }
  // impacts: hot sparks along the bounce (or back off the wall), a puff of plaster dust, a short light
  sparks(x, y, z, ux, uz, n, rico) {
    const r = this.r;
    for (let i = 0; i < n; i++) { const sp = r.range(4, rico ? 12 : 7); this.part(x, y, z, ux * sp + r.range(-2.5, 2.5), r.range(0.5, 4), uz * sp + r.range(-2.5, 2.5), r.range(0.12, 0.3), 0.09, 1, r.range(0.7, 0.95), 0.4, 1, true, 9); }
    if (!rico) for (let i = 0; i < 2; i++) this.part(x, y, z, ux * r.range(0.5, 1.5), r.range(0.3, 1), uz * r.range(0.5, 1.5), 0.6, 0.35, 0.42, 0.38, 0.34, 0.5, false, -0.3, 2);
    this.flashes = this.flashes || []; this.flashes.push({ x, z, y, t: 0.07, r: rico ? 3.5 : 2.2 });
  }

  // ------------------------------------------------------------ bullets
  bulletStep(dt) {
    const wd = this.world, s = this.s, p = this.p, roof = this.onRoof(), tmp = [];
    for (const b of this.bullets) {
      b.life -= dt; if (b.life <= 0) continue;
      if (b.enemy) {
        b.x += b.vx * dt; b.z += b.vz * dt;
        if (Math.hypot(b.x - p.x, b.z - p.z) < 0.6) { this.hurt(b.dmg); b.life = 0; }
        if (!roof && wd.wall(b.x, b.z)) b.life = 0;
        continue;
      }
      if (s.homing) {
        const z = this.nearestZ(b.x, b.z, 8);
        if (z) { const want = Math.atan2(z.z - b.z, z.x - b.x), cur = Math.atan2(b.vz, b.vx), sp = Math.hypot(b.vx, b.vz); const na = cur + clamp(angDiff(cur, want), -s.homing * dt, s.homing * dt); b.vx = Math.cos(na) * sp; b.vz = Math.sin(na) * sp; }
      }
      const steps = 3;
      for (let k = 0; k < steps && b.life > 0; k++) {
        const nx = b.x + b.vx * dt / steps, nz = b.z + b.vz * dt / steps;
        if (!roof && wd.solid(nx, nz)) {
          // barrels
          for (const br of wd.barrels) if (br.alive && Math.hypot(br.x - nx, br.z - nz) < 0.7) { br.hp -= b.dmg; }
          if (b.boom) { this.blast(b.x, b.z, b.boom, b.dmg * 0.6); b.life = 0; break; }
          const hx = wd.solid(nx, b.z), hz = wd.solid(b.x, nz), bsp = Math.hypot(b.vx, b.vz) || 1;
          // a shot that meets the wall at under ~27 degrees skips off it once (Bank Shot cards add bounces at any angle)
          const graze = !b.bounced && ((hx && !hz && Math.abs(b.vx) / bsp < 0.45) || (hz && !hx && Math.abs(b.vz) / bsp < 0.45));
          if (b.ric > 0 || graze) {
            if (b.ric > 0) b.ric--; else { b.bounced = true; b.dmg *= 0.7; }
            if (hx || !hz) b.vx = -b.vx; if (hz || !hx) b.vz = -b.vz;
            b.ox = b.x; b.oz = b.z; b.life = Math.max(b.life, 0.3); b.rico = 1;
            this.sparks(b.x, b.y, b.z, b.vx / bsp, b.vz / bsp, 9, true); this.A.play('ric');
          } else { b.life = 0; this.sparks(b.x, b.y, b.z, -b.vx / bsp, -b.vz / bsp, 6, false); }
          break;
        }
        b.x = nx; b.z = nz;
        if (roof) { const R = this.roof; if (b.x < R.x0 - 20 || b.x > R.x1 + 20 || b.z < R.z0 - 20 || b.z > R.z1 + 20) b.life = 0; }
        for (const z of this.near(b.x, b.z, 0.3, tmp)) {
          if (z.thrall || b.hit.has(z)) continue;
          b.hit.add(z);
          const sp = Math.hypot(b.vx, b.vz) || 1;
          this.damage(z, b.dmg, b.vx / sp, b.vz / sp, b.crit, { vamp: b.vamp, knock: WEAPONS[s.weapon].knock || 1 });
          this.A.play('hit'); this.hitMark = { t: 0.16, kill: !!z.dead, crit: !!b.crit };
          if (s.chain && (this.r() < s.chain || (b.crit && s.chainJumps > 3))) this.arc(z, b.dmg * 0.6, s.chainJumps);
          if (b.boom) { this.blast(b.x, b.z, b.boom, b.dmg * 0.6); b.life = 0; break; }
          if (z.dead && b.ric > 0) { const n = this.nearestZ(b.x, b.z, 10, 1); if (n && n !== z) { b.ric--; const a = Math.atan2(n.z - b.z, n.x - b.x); b.vx = Math.cos(a) * sp; b.vz = Math.sin(a) * sp; continue; } }
          if (b.pierce > 0) b.pierce--; else { b.life = 0; break; }
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
    // barrels go up
    for (const br of wd.barrels) if (br.alive && br.hp <= 0) {
      br.alive = false; wd.fill(br.x - 0.4, br.z - 0.4, br.x + 0.4, br.z + 0.4, 0); wd.passCache = null;
      this.blast(br.x, br.z, 5, 160 * Math.max(1, s.dmg), true, true); this.fires.push({ x: br.x, z: br.z, r: 2.2, t: 6, dps: 25 });
      this.text(br.x, br.z, 'BOOM', '#fa3', 2.5, 1.5);
    }
  }
  arc(from, dmg, jumps) {
    let cur = from; const hit = new Set([from]);
    for (let j = 0; j < jumps; j++) {
      const list = this.near(cur.x, cur.z, 6, []).filter((q) => !hit.has(q) && !q.thrall && !q.dead); if (!list.length) break;
      const n = list[(this.r() * list.length) | 0]; hit.add(n);
      this.arcs.push({ x0: cur.x, z0: cur.z, x1: n.x, z1: n.z, y: cur.y, t: 0.15 });
      this.damage(n, dmg, 0, 0, false, { quiet: true }); cur = n;
    }
  }

  // ------------------------------------------------------------ effects
  effectsStep(dt) {
    const s = this.s, r = this.r;
    for (const n of this.novas) {
      n.t += dt; const rad = n.r * Math.min(1, n.t / 0.3);
      for (const z of this.near(n.x, n.z, rad, [])) if (!n.hit.has(z) && !z.thrall) { n.hit.add(z); const d = Math.hypot(z.x - n.x, z.z - n.z) || 1; this.damage(z, n.dmg, (z.x - n.x) / d * 3, (z.z - n.z) / d * 3, false, { knock: 4 }); }
      const k = 40; for (let i = 0; i < k; i++) { const a = i / k * 6.28 + n.t; if (r() < 0.6) this.part(n.x + Math.cos(a) * rad, n.y + 0.3, n.z + Math.sin(a) * rad, 0, r.range(0, 2), 0, 0.2, 0.35, 0.9, 0.02, 0.08, 1, true); }
    }
    this.novas = this.novas.filter((n) => n.t < 0.35);
    for (const f of this.fires) {
      f.t -= dt;
      if (r() < dt * 20 * f.r) this.part(f.x + r.range(-f.r, f.r) * 0.7, 0.2 + (this.onRoof() ? this.roof.y : 0), f.z + r.range(-f.r, f.r) * 0.7, 0, r.range(1.5, 3.5), 0, r.range(0.3, 0.6), r.range(0.3, 0.6), 1, r.range(0.3, 0.6), 0.05, 1, true, -1);
      if ((f.tick = (f.tick || 0) - dt) <= 0) { f.tick = 0.25; for (const z of this.near(f.x, f.z, f.r, [])) if (!z.thrall) { this.damage(z, f.dps * 0.25 * s.dmg, 0, 0, false, { quiet: true }); z.burnT = Math.max(z.burnT, 1); } }
    }
    this.fires = this.fires.filter((f) => f.t > 0);
    for (const m of this.mines) {
      m.arm -= dt; if (m.arm > 0) continue;
      if (this.near(m.x, m.z, 1.5, []).some((z) => !z.thrall)) { m.dead = true; this.blast(m.x, m.z, 4.5, 150 * s.dmg); }
    }
    this.mines = this.mines.filter((m) => !m.dead);
    for (const g of this.grenades) {
      g.t += dt;
      if (g.t >= g.dur) { g.dead = true; if (g.kind === 'molly') { this.fires.push({ x: g.x, z: g.z, r: 3.2, t: 5, dps: 30 * s.dmg }); this.A.play('boom'); } else this.blast(g.x, g.z, g.rad, g.dmg); }
    }
    this.grenades = this.grenades.filter((g) => !g.dead);
    for (const a of this.arcs) a.t -= dt; this.arcs = this.arcs.filter((a) => a.t > 0);
    if (this.flashes) { for (const f of this.flashes) f.t -= dt; this.flashes = this.flashes.filter((f) => f.t > 0); }
    for (const q of this.parts) { q.life -= dt; q.vy -= q.grav * dt; if (q.drag) { q.vx *= 1 - q.drag * dt; q.vz *= 1 - q.drag * dt; } q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const gy = this.onRoof() ? this.roof.y + 0.02 : 0.02; if (q.y < gy && q.grav > 0) { q.y = gy; q.vx *= 0.5; q.vz *= 0.5; q.vy = Math.abs(q.vy) > 2 ? -q.vy * 0.3 : 0; } }
    this.parts = this.parts.filter((q) => q.life > 0);
  }

  // ------------------------------------------------------------ objectives, machines, box, relays, elevator, roof
  objectiveStep(dt, I) {
    const p = this.p, wd = this.world, s = this.s, A = this.A;
    this.prompt = ''; const use = I.hit('e');
    if (this.phase === 'lost' || this.phase === 'won') { this.endT = (this.endT || 0) + dt; return; }
    if (!this.onRoof()) {
      this.gearSignals(dt); this.clubCheck();
      for (const g of wd.gearSpots) {
        if (g.taken || !g.live) continue;
        if (g.carrier) { g.x = g.carrier.x; g.z = g.carrier.z; continue; }
        if (g.kind === 'drill') {
          if (Math.hypot(g.x - p.x, g.z - p.z) < 2.4) {
            this.prompt = `HOLD [E] CRACK THE OUTERSCOPE SAFE  ${Math.floor(g.drill * 100)}%`;
            if (I.down('e')) { if (!g.drilling) { g.drilling = 1; const a = this.r.range(0, 6.28); for (let i = 0; i < 14 + this.t / 60 * 2; i++) this.spawn(this.pickKind(this.t / 60), a + this.r.range(-1, 1)); this.say('Dispatch: that drill is LOUD. Company coming.', 3); }
              g.drill = Math.min(1, g.drill + dt / 12); if (this.r() < dt * 20) this.part(g.x, 1.2, g.z, this.r.range(-3, 3), this.r.range(1, 4), this.r.range(-3, 3), 0.3, 0.15, 1, 0.8, 0.3, 1, true, 10);
              if (g.drill >= 1) { g.kind = 'loose'; this.shout('SAFE CRACKED', '#7ff', true); A.play('gear'); } }
          } else g.drill = Math.max(0, g.drill - dt / 40);
          continue;
        }
        if (Math.hypot(g.x - p.x, g.z - p.z) < 1.6) {
          g.taken = true; p.gears++; A.play('gear'); this.shout(`EXTRACTION GEAR ${p.gears}/6`, '#7ff', true); p.score += 5000;
          this.say(p.gears === 6 ? RADIO.allGears[0] : RADIO.gear[p.gears % RADIO.gear.length], 3.5);
          for (let i = 0; i < 40; i++) this.part(g.x, 1, g.z, this.r.range(-5, 5), this.r.range(2, 9), this.r.range(-5, 5), 0.8, 0.3, 0.5, 1, 1, 1, true, 6);
        }
      }
      for (const m of wd.machines) {
        if (Math.hypot(m.x - p.x, m.z - p.z) > 2.2) continue;
        const def = MACHINES.find((q) => q.id === m.id); const owned = def.revive ? p.revives >= 3 : p.perks[m.id];
        if (owned) { this.prompt = `${def.name}: already in your veins`; continue; }
        this.prompt = `[E] ${def.name}  $${def.cost}  ${def.desc}`;
        if (use) {
          if (p.cash >= def.cost) { p.cash -= def.cost; if (def.revive) p.revives++; else p.perks[m.id] = 1; this.recompute(); A.play('buy'); this.shout(def.name, `rgb(${def.col.map((c) => c * 255 | 0)})`, true); for (let i = 0; i < 30; i++) this.part(p.x, 1, p.z, this.r.range(-3, 3), this.r.range(2, 6), this.r.range(-3, 3), 0.6, 0.25, def.col[0], def.col[1], def.col[2], 1, true, 4); }
          else { A.play('deny'); this.text(p.x, p.z, 'NOT ENOUGH CASH', '#f55'); }
        }
      }
      for (const b of wd.boxes) {
        if (Math.hypot(b.x - p.x, b.z - p.z) > 2.4) continue;
        if (b.roll > 0) { this.prompt = 'Lost & Found is digging...'; continue; }
        if (b.offer) { this.prompt = `[E] TAKE ${WEAPONS[b.offer].name}`; if (use) { p.boxWeapon = b.offer; p.pistolOnly = false; b.offer = null; this.recompute(); p.ammo = this.magSize(); A.play('pickup'); this.shout(WEAPONS[p.boxWeapon].name, '#fc3', true); } continue; }
        this.prompt = '[E] LOST & FOUND  $950  (random weapon)';
        if (use) { if (p.cash >= 950) { p.cash -= 950; b.roll = 1.6; A.play('buy'); } else { A.play('deny'); this.text(p.x, p.z, 'NOT ENOUGH CASH', '#f55'); } }
      }
      for (const b of wd.boxes) if (b.roll > 0) { b.roll -= dt; b.show = BOX_POOL[(this.t * 12 | 0) % BOX_POOL.length]; if (b.roll <= 0) { b.offer = this.r.pick(BOX_POOL.filter((w) => w !== s.weapon)); b.show = b.offer; } }
      for (const rl of wd.relays) {
        rl.cd = Math.max(0, rl.cd - dt);
        if (Math.hypot(rl.x - p.x, rl.z - p.z) > 2.4) continue;
        this.prompt = rl.cd > 0 ? `Signal relay recharging ${Math.ceil(rl.cd)}s` : '[E] BOOST THE SIGNAL  (shows every gear for 45s)';
        if (use && rl.cd <= 0) { rl.cd = 90; this.revealT = 45; A.play('radio'); const nx = wd.gearSpots.filter((q) => !q.live).sort((a, b) => a.unlockT - b.unlockT)[0]; if (nx) nx.unlockT = Math.max(this.t + 3, nx.unlockT - 60); this.say(nx ? 'Dispatch: signal boosted. Next gear signal coming in hot, about a minute sooner.' : 'Dispatch: signal boosted. Every gear is lit up.', 3.5); this.shout('SIGNAL BOOSTED', '#7ff', true); }
      }
      if (this.revealT > 0) this.revealT -= dt;
      // the elevator
      const el = wd.elevator, de = Math.hypot(el.x - p.x, el.z - p.z);
      if (de < 4) {
        if (p.gears < 6) this.prompt = `SPIRE ELEVATOR: needs 6 Extraction Gears (${p.gears}/6)`;
        else if (el.progress < 1) {
          this.prompt = `HOLD [E] TO REPAIR THE ELEVATOR  ${Math.floor(el.progress * 100)}%`;
          if (this.phase === 'streets') { this.phase = 'elevator'; this.shout('DEFEND THE ELEVATOR', '#f44', true); this.say('Dispatch: they hear the drill. Everything is coming. HOLD.', 4); }
          if (I.down('e')) { el.progress = Math.min(1, el.progress + dt / 30); if (this.r() < dt * 20) this.part(el.x + this.r.range(-1, 1), 2, el.z, this.r.range(-3, 3), this.r.range(1, 4), this.r.range(-1, 2), 0.3, 0.15, 1, 0.8, 0.3, 1, true, 10); }
          if (el.progress >= 1) { this.shout('ELEVATOR ONLINE', '#7f7', true); A.play('gear'); }
        } else {
          this.prompt = '[E] RIDE TO THE ROOF';
          if (use) this.goRoof();
        }
      }
    } else {
      const R = this.roof; R.t += dt;
      if (!R.heli && R.t > 75) { R.heli = { t: 0 }; this.say('Dispatch: bird on the roof! GET IN!', 4); this.shout('EXTRACTION IS HERE', '#7f7', true); }
      if (R.heli) {
        R.heli.t += dt;
        const hx = (R.x0 + R.x1) / 2, hz = (R.z0 + R.z1) / 2;
        if (R.heli.t > 3 && Math.hypot(hx - p.x, hz - p.z) < 3.5) { this.prompt = '[E] GET IN'; if (use) this.win(); }
      } else this.prompt = `HOLD THE ROOF: extraction in ${Math.ceil(75 - R.t)}s`;
    }
  }
  goRoof() {
    const p = this.p, R = this.roof; this.phase = 'roof';
    p.x = (R.x0 + R.x1) / 2; p.z = R.z1 - 3; p.y = R.y;
    for (const z of this.zombies) z.dead = 1; this.zombies = []; this.bullets = []; this.fires = []; this.mines = [];
    this.say(RADIO.roof[0], 4); this.shout('THE ROOF', '#fff', true);
    this.spawn('count'); this.eng.R.post.flash = 0.8;
    for (const v of this.survivors) if (v.state === 'follow') { v.x = p.x + 2; v.z = p.z; v.y = R.y; }
  }
  win() {
    const p = this.p; this.phase = 'won'; this.endT = 0;
    const saved = this.survivors.filter((v) => v.state === 'follow').length;
    p.score += Math.round(this.timeLeft * 100) + saved * 25000;
    this.A.play('level'); this.shout('EXTRACTED', '#7f7', true);
  }
  results() {
    const p = this.p, saved = this.survivors.filter((v) => v.state === 'follow').length;
    const scrip = Math.round(p.score / 400 + p.kills * 0.5 + (this.phase === 'won' ? 400 : 0) + saved * 100) * (this.m666 ? 3 : 1);
    return { won: this.phase === 'won', why: this.why, score: p.score, kills: p.kills, level: p.level, time: this.t, gears: p.gears, saved, scrip,
      pistolOnly: p.pistolOnly && this.s.weapon === 'pistol', noRedraw: !p.usedRedraw, m666: this.m666, cash: p.cash, cards: Object.keys(p.cards).length };
  }
}
export { HEAT_NAMES };
