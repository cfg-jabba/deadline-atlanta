// DEADLINE data: cast, weapons, enemies, perk cards, perk machines. Tune here (or live in the admin panel).

export const RUN_SECONDS = 18 * 60;
export const MAX_LEVEL = 66;

export const CAST = [
  // the Opium crew, on the owner's call. `model` is the crew's image-to-3D build in assets/models/chars; until it lands a rider borrows `stand`'s body
  { id: 'lonely', crew: 'opium', model: 'a_opium', stand: 'rico', name: 'Opium · the main character', nick: 'DESTROY LONELY', hood: 'Atlanta', blurb: 'All black everything. Nobody leaves the party.', perk: '+15% damage, +25% blood gained',
    mod: (s) => { s.dmg *= 1.15; s.blood *= 1.25; }, weapon: 'pistol' },
  { id: 'carti', crew: 'opium', model: 'o_carti', stand: 'kenji', name: 'Opium · founder', nick: 'PLAYBOI CARTI', hood: 'Atlanta', blurb: 'Runs the label. Owns the night.', perk: 'Night Lord lasts +4s, +10% lifesteal',
    mod: (s) => { s.lordDur += 4; s.lifesteal += 0.10; }, weapon: 'pistol' },
  { id: 'carson', crew: 'opium', model: 'c_blond', stand: 'tommy', name: 'Opium', nick: 'KEN CARSON', hood: 'Atlanta', blurb: 'Bleached, loud and never off the gas.', perk: '+20% fire rate, bullets ricochet once, starts with the Bodega SMG',
    mod: (s) => { s.rate *= 1.2; s.ricochet += 1; }, weapon: 'smg' },
  { id: 'meechie', crew: 'opium', model: 'o_meechie', stand: 'marcus', name: 'Opium · Homixide Gang', nick: 'HOMIXIDE MEECHIE', hood: 'Atlanta', blurb: 'Kicks the door. Then the horde.', perk: '+50 HP, +30% knockback, starts with the Street Sweeper',
    mod: (s) => { s.hpMax += 50; s.knock *= 1.3; }, weapon: 'shotgun' },
  { id: 'beno', crew: 'opium', model: 'o_beno', stand: 'dee', name: 'Opium · Homixide Gang', nick: 'HOMIXIDE BENO!', hood: 'Atlanta', blurb: 'Never empty. Never quiet.', perk: '+30% magazine, reloads 20% faster',
    mod: (s) => { s.mag *= 1.3; s.reload *= 0.8; }, weapon: 'pistol' },
  { id: 'rico', name: 'Rico Delgado', nick: 'FLASH', hood: 'Bankhead', blurb: 'Born sprinting.', perk: '+12% move, +20 stamina',
    mod: (s) => { s.move *= 1.12; s.stamMax += 20; }, weapon: 'pistol' },
  { id: 'nadia', name: 'Nadia Okafor', nick: 'SILK', hood: 'Zone 6', blurb: 'Nothing touches her.', perk: 'Blood Dash cooldown -30%, Ghost Step',
    mod: (s) => { s.dashCd *= 0.7; s.ghost += 1; }, weapon: 'pistol' },
  { id: 'kenji', name: 'Kenji Watanabe', nick: 'GHOST', hood: 'Buford Hwy', blurb: 'Sees the shot before he takes it.', perk: '+10% crit chance, +40% crit damage',
    mod: (s) => { s.crit += 0.10; s.critMul += 0.4; }, weapon: 'pistol' },
  { id: 'dee', name: 'Dolores Kowalski', nick: 'DEE', hood: 'Cabbagetown', blurb: 'Cabbagetown steel, 44 years of it.', perk: '+40 HP, 10% armour',
    mod: (s) => { s.hpMax += 40; s.armor += 0.10; }, weapon: 'pistol' },
  { id: 'marcus', name: 'Marcus Bell', nick: 'BRAKES', hood: 'West End', blurb: 'Six foot five of stopping power.', perk: '+60 HP, +60% knockback, starts with the Street Sweeper',
    mod: (s) => { s.hpMax += 60; s.knock *= 1.6; s.move *= 0.95; }, weapon: 'shotgun' },
  { id: 'priya', name: 'Priya Sharma', nick: 'PREE', hood: 'Midtown', blurb: 'Patches herself up mid-sprint.', perk: 'Half bleed chance, +0.6 HP/s regen',
    mod: (s) => { s.bleedRes += 0.5; s.regen += 0.6; }, weapon: 'pistol' },
  { id: 'tommy', name: 'Tommy Russo', nick: 'TWO-TIMES', hood: 'Buckhead', blurb: 'Two of everything. Twice the bill.', perk: 'Akimbo (+1 bullet), +25% cash',
    mod: (s) => { s.proj += 1; s.cash *= 1.25; }, weapon: 'pistol' },
];

export const WEAPONS = {
  pistol:   { name: 'Starter 9', dmg: 20, rate: 4.2, mag: 12, reload: 1.0, spread: 0.035, speed: 62, pellets: 1, pierce: 0, sfx: 'pistol', col: [1, .9, .5] },
  smg:      { name: 'Bodega SMG', dmg: 13, rate: 12, mag: 34, reload: 1.4, spread: 0.10, speed: 64, pellets: 1, pierce: 0, sfx: 'smg', col: [1, .85, .4] },
  shotgun:  { name: 'Street Sweeper', dmg: 14, rate: 1.5, mag: 6, reload: 1.7, spread: 0.32, speed: 55, pellets: 7, pierce: 0, sfx: 'shotgun', col: [1, .7, .3], knock: 2 },
  hmg:      { name: 'Block Party HMG', dmg: 24, rate: 9, mag: 90, reload: 2.6, spread: 0.07, speed: 70, pellets: 1, pierce: 1, sfx: 'hmg', col: [1, .8, .3], slow: 0.85 },
  stake:    { name: 'Stake Driver', dmg: 75, rate: 1.7, mag: 5, reload: 1.5, spread: 0.01, speed: 80, pellets: 1, pierce: 4, sfx: 'stake', col: [.9, .8, .7], vamp: 2 },
  launcher: { name: 'Bridge Burner', dmg: 85, rate: 1.1, mag: 4, reload: 2.2, spread: 0.02, speed: 34, pellets: 1, pierce: 0, sfx: 'launcher', col: [1, .5, .2], boom: 4 },
  sungun:   { name: 'DAWNBREAKER', dmg: 40, rate: 14, mag: 60, reload: 2.0, spread: 0.02, speed: 95, pellets: 1, pierce: 8, sfx: 'stake', col: [1, 1, .7], vamp: 3, wonder: true },
};
export const BOX_POOL = ['smg', 'smg', 'shotgun', 'shotgun', 'hmg', 'stake', 'stake', 'launcher', 'sungun'];

// t = run time minutes; hp scales on spawn
export const ENEMIES = {
  walker:  { hp: 34, speed: [2.0, 3.0], dmg: 9, r: 0.45, xp: 1, cash: 5, scale: 1, groan: true },
  dancer:  { hp: 28, speed: [4.4, 5.2], dmg: 8, r: 0.4, xp: 3, cash: 30, scale: 0.95 },
  runner:  { hp: 24, speed: [5.0, 5.8], dmg: 7, r: 0.4, xp: 2, cash: 7, scale: 0.95, tint: [.6, .48, .44] },
  brute:   { hp: 320, speed: [1.7, 2.0], dmg: 24, r: 0.9, xp: 8, cash: 35, scale: 1.55, tint: [.07, .07, .09], elite: true },
  bloater: { hp: 70, speed: [1.6, 1.9], dmg: 6, r: 0.75, xp: 3, cash: 12, scale: 1.25, wide: 1.5, tint: [.85, .68, .08], burst: true },
  nosfer:  { hp: 160, speed: [4.2, 4.6], dmg: 14, r: 0.5, xp: 10, cash: 45, scale: 1.1, tint: [.85, .82, .95], vamp: true, blink: true, elite: true },
  count:   { hp: 5200, speed: [2.6, 2.6], dmg: 30, r: 1.3, xp: 120, cash: 1500, scale: 2.3, tint: [.9, .88, 1], vamp: true, boss: true, elite: true },
};

// ------------------------------------------------------------------ perk cards
// cat: combat | mobility | loadout | duality | style | gear | evo.  rar: 0 common, 1 rare, 2 epic, 3 legendary.
// pack: true = locked until opened from a booster pack.  req: evolution recipe.
export const CATS = {
  combat: { name: 'COMBAT', col: '#ff4d3d' }, mobility: { name: 'MOBILITY', col: '#ffd23d' },
  loadout: { name: 'LOADOUT', col: '#3dc4ff' }, duality: { name: 'DUALITY', col: '#c03dff' },
  style: { name: 'STYLE', col: '#3dff8b' }, gear: { name: 'GEAR', col: '#ffffff' }, evo: { name: 'EVOLUTION', col: '#ff2a6d' },
};
export const RARITY = ['COMMON', 'RARE', 'EPIC', 'LEGENDARY'];

const C = (id, cat, rar, max, name, desc, mod, extra = {}) => ({ id, cat, rar, max, name, desc, mod, ...extra });
export const CARDS = [
  // COMBAT
  C('hollow', 'combat', 0, 5, 'Hollow Points', '+12% damage', (s, l) => { s.dmg *= 1 + 0.12 * l; }),
  C('trigger', 'combat', 0, 5, 'Hair Trigger', '+10% fire rate', (s, l) => { s.rate *= 1 + 0.10 * l; }),
  C('deadeye', 'combat', 0, 5, 'Deadeye', '+6% crit chance', (s, l) => { s.crit += 0.06 * l; }),
  C('bonebreak', 'combat', 1, 3, 'Bonebreaker', '+40% crit damage', (s, l) => { s.critMul += 0.4 * l; }),
  C('overpen', 'combat', 1, 3, 'Overpenetration', '+1 pierce', (s, l) => { s.pierce += l; }),
  C('bank', 'combat', 1, 3, 'Bank Shot', 'Bullets ricochet off walls and bodies +1', (s, l) => { s.ricochet += l; }),
  C('split', 'combat', 2, 3, 'Split Shot', '+1 bullet per shot', (s, l) => { s.proj += l; }),
  C('dragon', 'combat', 1, 3, "Dragon's Breath", 'Bullets set the dead on fire', (s, l) => { s.burn += 6 * l; }),
  C('he', 'combat', 2, 3, 'HE Rounds', 'Bullets burst on impact', (s, l) => { s.explode += 1.2 + 0.6 * l; }, { pack: true }),
  C('rail', 'combat', 2, 3, 'Third Rail', '15% chance to arc lightning to 3 more', (s, l) => { s.chain += 0.15 * l; }),
  C('exec', 'combat', 1, 3, 'Executioner', 'Instantly kill anything under 8% HP', (s, l) => { s.execute += 0.08 * l; }),
  C('redmist', 'combat', 1, 3, 'Red Mist', 'Up to +25% damage as your HP drops', (s, l) => { s.berserk += 0.25 * l; }),
  C('stop', 'combat', 0, 2, 'Stopping Power', '+50% knockback', (s, l) => { s.knock *= 1 + 0.5 * l; }),
  C('nitro', 'combat', 0, 3, 'Liquid Nitrogen', 'Hits slow the dead 15%', (s, l) => { s.slow += 0.15 * l; }),
  C('headhunt', 'combat', 1, 3, 'Headhunter', '+25% damage to elites and bosses', (s, l) => { s.eliteDmg += 0.25 * l; }),
  C('smart', 'combat', 2, 2, 'Smart Rounds', 'Bullets curve toward the dead', (s, l) => { s.homing += 2.5 * l; }, { pack: true }),
  C('storm', 'combat', 3, 1, 'Lead Storm', '+2 bullets per shot, -20% damage', (s, l) => { s.proj += 2; s.dmg *= 0.8; }, { pack: true }),
  // MOBILITY
  C('kicks', 'mobility', 0, 5, 'Fresh Kicks', '+8% move speed', (s, l) => { s.move *= 1 + 0.08 * l; }),
  C('lungs', 'mobility', 0, 4, 'Messenger Lungs', '+30 max stamina', (s, l) => { s.stamMax += 30 * l; }),
  C('wind', 'mobility', 0, 3, 'Second Wind', '+35% stamina regen', (s, l) => { s.stamRegen *= 1 + 0.35 * l; }),
  C('slip', 'mobility', 1, 4, 'Slipstream', 'Blood Dash cooldown -15%', (s, l) => { s.dashCd *= Math.pow(0.85, l); }),
  C('rungun', 'mobility', 1, 1, 'Run & Gun', 'Shoot while sprinting', (s, l) => { s.sprintShoot = 1; }),
  C('adren', 'mobility', 1, 3, 'Adrenaline', 'Kills give +2% speed for 3s (stacks 10)', (s, l) => { s.adren += 0.02 * l; }),
  C('arms', 'mobility', 0, 4, 'Long Arms', '+35% pickup radius', (s, l) => { s.magnet *= 1 + 0.35 * l; }),
  C('ghost', 'mobility', 1, 2, 'Ghost Step', 'Dash cuts through the dead for damage', (s, l) => { s.ghost += l; }),
  C('decoy', 'mobility', 1, 2, 'Afterimage', 'Dashing leaves a decoy the dead chase', (s, l) => { s.decoy += l; }),
  C('tail', 'mobility', 1, 1, 'Tailwind', 'Sprinting is free under 50% HP', (s, l) => { s.tailwind = 1; }),
  C('blaze', 'mobility', 2, 3, 'Trailblazer', 'Sprinting leaves burning tracks', (s, l) => { s.trail += l; }, { pack: true }),
  // LOADOUT
  C('w_smg', 'loadout', 1, 1, 'Bodega SMG', 'Swap to an SMG: 12 rounds a second', (s) => { s.weapon = 'smg'; }, { weapon: 'smg' }),
  C('w_shotgun', 'loadout', 1, 1, 'Street Sweeper', 'Swap to a pump shotgun', (s) => { s.weapon = 'shotgun'; }, { weapon: 'shotgun' }),
  C('w_hmg', 'loadout', 2, 1, 'Block Party HMG', 'Swap to a heavy machine gun (90 rounds)', (s) => { s.weapon = 'hmg'; }, { weapon: 'hmg' }),
  C('w_stake', 'loadout', 2, 1, 'Stake Driver', 'Swap to a stake gun: pierces, triple vs vampires', (s) => { s.weapon = 'stake'; }, { weapon: 'stake' }),
  C('w_launcher', 'loadout', 2, 1, 'Bridge Burner', 'Swap to a grenade launcher', (s) => { s.weapon = 'launcher'; }, { weapon: 'launcher', pack: true }),
  C('mags', 'loadout', 0, 4, 'Extended Mags', '+25% magazine', (s, l) => { s.mag *= 1 + 0.25 * l; }),
  C('sleight', 'loadout', 0, 4, 'Sleight of Hand', '-15% reload time', (s, l) => { s.reload *= Math.pow(0.85, l); }),
  C('frags', 'loadout', 1, 3, 'Pocket Frags', 'Auto-lob a frag at the thickest crowd', (s, l) => { s.frags += l; }),
  C('mines', 'loadout', 1, 3, 'Claymore Kit', 'Drop a claymore every few seconds', (s, l) => { s.mines += l; }),
  C('pigeon', 'loadout', 2, 3, 'Pigeon Drone', 'An armed pigeon drone circles you', (s, l) => { s.drone += l; }),
  C('molly', 'loadout', 1, 3, 'Bodega Molotov', 'Throw a firebomb every 9 seconds', (s, l) => { s.molotov += l; }),
  C('akimbo', 'loadout', 2, 1, 'Akimbo', '+1 bullet, +15% fire rate', (s) => { s.proj += 1; s.rate *= 1.15; }),
  C('kevlar', 'loadout', 0, 4, 'Kevlar Vest', '8% damage reduction', (s, l) => { s.armor += 0.08 * l; }),
  C('trauma', 'loadout', 0, 4, 'Trauma Kit', '+25 max HP (and heal it)', (s, l) => { s.hpMax += 25 * l; }, { heal: 25 }),
  C('coffee', 'loadout', 0, 3, 'Bodega Coffee', '+0.6 HP regen a second', (s, l) => { s.regen += 0.6 * l; }),
  // DUALITY: the vampire half
  C('hemo', 'duality', 0, 5, 'Hemophage', '2% lifesteal', (s, l) => { s.lifesteal += 0.02 * l; }),
  C('lust', 'duality', 0, 3, 'Bloodlust', '+25% blood gained', (s, l) => { s.blood *= 1 + 0.25 * l; }),
  C('colony', 'duality', 1, 5, 'Colony', '+1 bat familiar that bites', (s, l) => { s.bats += l; }),
  C('tide', 'duality', 1, 4, 'Crimson Tide', 'Crimson Nova +30% damage, +12% size', (s, l) => { s.novaDmg *= 1 + 0.3 * l; s.novaR *= 1 + 0.12 * l; }),
  C('deep', 'duality', 1, 3, 'Deep Bite', 'Feed heals +40% and resets Blood Dash', (s, l) => { s.feed *= 1 + 0.4 * l; s.feedReset = 1; }),
  C('night', 'duality', 1, 3, 'Eternal Night', 'Night Lord lasts +2s', (s, l) => { s.lordDur += 2 * l; }),
  C('sangcrit', 'duality', 0, 3, 'Sanguine Crits', 'Crits heal 1 HP', (s, l) => { s.critHeal += l; }),
  C('thirst', 'duality', 1, 4, 'Thirst Aura', 'The dead near you wither', (s, l) => { s.aura += l; }),
  C('undying', 'duality', 2, 2, 'Undying', '+1 self-revive', (s, l) => { s.revives += l; }),
  C('mist', 'duality', 2, 1, 'Mist Form', 'Dash becomes mist: longer, untouchable', (s) => { s.mist = 1; }, { pack: true }),
  C('thrall', 'duality', 2, 3, 'Thrall', '8% of kills rise to fight for you', (s, l) => { s.thrall += 0.08 * l; }, { pack: true }),
  C('silver', 'duality', 1, 2, 'Silverblood', '+50% damage to vampires', (s, l) => { s.silver += 0.5 * l; }),
  C('bloodmoon', 'duality', 3, 1, 'Blood Moon', 'All spells recharge 30% faster', (s) => { s.spellCd *= 0.7; }, { pack: true }),
  C('pact', 'duality', 3, 1, 'Crimson Pact', '+50% damage, -30% max HP', (s) => { s.dmg *= 1.5; s.hpMul *= 0.7; }, { pack: true }),
  // STYLE: Blood on the Sand's heat, counters and trash talk
  C('cred', 'style', 0, 3, 'Street Cred', 'Combo heat builds 30% faster', (s, l) => { s.heat *= 1 + 0.3 * l; }),
  C('counterk', 'style', 1, 3, 'Counter King', 'Counter-kill window +50%, counters heal 6', (s, l) => { s.counterWin *= 1 + 0.5 * l; s.counterHeal += 6 * l; }),
  C('trash', 'style', 1, 3, 'Talk Trash', 'Taunts give +1 heat tier and +20% damage', (s, l) => { s.tauntPow += l; }),
  C('cashout', 'style', 0, 4, 'Cash Out', '+20% cash', (s, l) => { s.cash *= 1 + 0.2 * l; }),
  C('bounty', 'style', 1, 2, 'Bounty Hunter', 'Hit List targets pay double and drop a card', (s, l) => { s.bounty += l; }),
  // GEAR
  C('intercept', 'gear', 1, 9, 'Signal Intercept', 'Mark the nearest Extraction Gear on your map', () => { }, { gear: true }),
  C('penny', 'gear', 0, 3, 'Lucky Penny', 'Better odds on rare cards', (s, l) => { s.luck += l; }),
  C('redraw', 'gear', 0, 3, 'Redraw Token', '+2 card redraws', () => { }, { redraws: 2 }),
  // EVOLUTIONS: two cards fuse into something stupid
  C('e_impaler', 'evo', 3, 1, 'IMPALER', 'Stakes pierce everything and detonate', (s) => { s.pierce += 20; s.explode += 2.5; }, { req: { w_stake: 1, overpen: 2 } }),
  C('e_blackout', 'evo', 3, 1, 'BLACKOUT', 'Third Rail always arcs on crits, 6 jumps', (s) => { s.chain += 0.4; s.chainJumps += 3; }, { req: { rail: 2, dragon: 1 } }),
  C('e_swarm', 'evo', 3, 1, 'NIGHT SWARM', 'Double the bats, double their speed', (s) => { s.bats *= 2; s.batSpeed *= 2; }, { req: { colony: 3, adren: 1 } }),
  C('e_wedding', 'evo', 3, 1, 'RED WEDDING', 'Crimson Nova casts itself every 6s', (s) => { s.autoNova = 1; }, { req: { tide: 2, hemo: 2 } }),
  C('e_sweeper', 'evo', 3, 1, 'CLEAN SWEEP', '+4 pellets, +2 ricochets', (s) => { s.proj += 4; s.ricochet += 2; }, { req: { w_shotgun: 1, bank: 1 } }),
  C('e_mafia', 'evo', 3, 1, 'PIGEON MAFIA', 'Three drones that bomb the crowd', (s) => { s.drone += 2; s.droneBomb = 1; }, { req: { pigeon: 2, frags: 1 } }),
  C('e_untouch', 'evo', 3, 1, 'UNTOUCHABLE', 'Counter-kills blast a shockwave and grant 1.5s invulnerability', (s) => { s.counterBlast = 1; }, { req: { ghost: 2, counterk: 2 } }),
];
export const CARD = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export function baseStats() {
  return {
    dmg: 1, rate: 1, reload: 1, mag: 1, spread: 1, pierce: 0, crit: 0.05, critMul: 2, proj: 0, ricochet: 0, explode: 0, burn: 0, slow: 0, knock: 1,
    chain: 0, chainJumps: 3, execute: 0, berserk: 0, eliteDmg: 0, homing: 0,
    move: 1, stamMax: 100, stamRegen: 1, dashCd: 1, sprintShoot: 0, adren: 0, magnet: 1, ghost: 0, decoy: 0, tailwind: 0, trail: 0,
    weapon: 'pistol', frags: 0, mines: 0, drone: 0, droneBomb: 0, molotov: 0, armor: 0, hpMax: 100, hpMul: 1, regen: 0,
    lifesteal: 0, blood: 1, bats: 0, batSpeed: 1, novaDmg: 1, novaR: 1, feed: 1, feedReset: 0, lordDur: 8, critHeal: 0, aura: 0, revives: 0, mist: 0,
    thrall: 0, silver: 0, spellCd: 1, autoNova: 0,
    heat: 1, counterWin: 1, counterHeal: 0, tauntPow: 0, cash: 1, bounty: 0, counterBlast: 0,
    luck: 0, bleedRes: 0, xp: 1,
  };
}

// Revive Me's perk machines, on the street, for cash
export const MACHINES = [
  { id: 'quickhand', name: 'QUICKHAND', cost: 1500, col: [0.2, 0.9, 0.4], desc: 'Reload 40% faster', mod: (s) => { s.reload *= 0.6; } },
  { id: 'twinfire', name: 'TWINFIRE', cost: 2000, col: [1, 0.55, 0.1], desc: 'Fire rate +33%, damage +10%', mod: (s) => { s.rate *= 1.33; s.dmg *= 1.1; } },
  { id: 'packmule', name: 'PACKMULE', cost: 2500, col: [0.3, 0.5, 1], desc: 'Mags +60%, +1 frag', mod: (s) => { s.mag *= 1.6; s.frags += 1; } },
  { id: 'reviveme', name: 'REVIVE ME', cost: 500, col: [0.2, 0.8, 1], desc: 'Get back up once (stacks to 3)', mod: () => { }, revive: true },
  { id: 'thickskin', name: 'THICK SKIN', cost: 2500, col: [0.9, 0.2, 0.2], desc: '+100 max HP', mod: (s) => { s.hpMax += 100; } },
  { id: 'nosferade', name: 'NOSFERADE', cost: 3000, col: [0.6, 0.1, 0.9], desc: 'Spells recharge 25% faster, +50% blood', mod: (s) => { s.spellCd *= 0.75; s.blood *= 1.5; } },
];

export const SPELLS = {
  dash: { key: 'SPACE', name: 'Blood Dash', cd: 3.2, cost: 0, desc: 'Burst through the horde in a cloud of bats.' },
  nova: { key: 'E', name: 'Crimson Nova', cd: 9, cost: 30, desc: 'A ring of blood that shreds everything near you.' },
  feed: { key: 'F', name: 'Feed', cd: 6, cost: 0, desc: 'Bite the closest of the dead: big heal, big blood.' },
  lord: { key: 'Q', name: 'Night Lord', cd: 40, cost: 100, desc: 'Become the thing they fear: speed, lifesteal, bats.' },
};

export const RADIO = {
  start: ['Messenger, this is Dispatch. Atlanta is burning and the bombers come at dawn. Find six Extraction Gears.',
    'Dispatch: it started in the Outerscope Records tower. The Spire. Its elevator is dead. Bring it the gears, we pull you off the roof.'],
  gear: ['Dispatch: gear secured. Keep moving.', 'Dispatch: that one is clean. More out there.', "Dispatch: good. Don't stop."],
  allGears: ['Dispatch: that is all six! Get to the Spire and fix that elevator!'],
  min6: ['Dispatch: they are changing. Faster. And the label suits are out. Pale, in Outerscope black. Do not sign anything.'],
  min12: ['Dispatch: bombers are fueling. Twelve minutes of you left in this city.'],
  boss: ['Dispatch: big signature on Peachtree. That is the Outerscope CEO. That is THE COUNT. He wants your masters.'],
  survivor: ['Dispatch: a survivor is broadcasting. Find them, they shoot straight.'],
  low: ['Dispatch: two minutes. TWO MINUTES.'],
  roof: ['Dispatch: bird is inbound. Hold that roof!'],
};

// bounty targets (Blood on the Sand's hit list)
export const HITLIST = [
  { name: 'Big Ced', title: 'Bankhead Fish House', kind: 'brute', hpMul: 3, reward: 800 },
  { name: 'Mother Pallor', title: 'Outerscope A&R', kind: 'nosfer', hpMul: 2.5, reward: 1000 },
  { name: 'Lil Rotten', title: 'Zone 6 Corner Boy', kind: 'runner', hpMul: 6, reward: 600 },
  { name: 'The Inspector', title: 'MARTA, Retired', kind: 'bloater', hpMul: 5, reward: 700 },
];

export const SKINS = [
  { id: 'street', name: 'Street (default)', mode: 0 },
  { id: 'opium', name: 'OPIUM BLACK', mode: 2, desc: 'All black leather, silver chains, shades on at 3am.' },
];
