// HOW TO PLAY: every number on this page is read from the game (data.js, pad.js, and the director's constants in game.js).
import { boot, $, esc, observe, SITE, ROOT } from '../shell.js';
import { facts, clock, money, num, statDiff, fmtDiff, statLabel, DEAD } from '../facts.js';
import { mountTimeline, KIND_LABEL } from '../timeline.js';
import { createViewer, prop } from '../viewer.js';

boot('how');
const F = await facts(), P = F.pace, W = F.WEAPONS;
const ICONS = ROOT + 'game/assets/icons/';
const GEAR = 'M12 0l2.2 3.3 3.9-.9.6 3.9 3.6 1.7-1.6 3.6 1.6 3.6-3.6 1.7-.6 3.9-3.9-.9L12 24l-2.2-3.3-3.9.9-.6-3.9-3.6-1.7L3.3 12 1.7 8.4l3.6-1.7.6-3.9 3.9.9z';
const gearSvg = (n) => `<span class="gn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GEAR}"/></svg><b>${n}</b></span>`;
const pctOf = (v) => `${Math.round(v * 100)}%`;
const s1 = (v) => (Number.isInteger(v) ? v : v.toFixed(1));

// ---------------------------------------------------------------- controls (glyphs straight from pad.js)
const K = (F.pad && F.pad.KEY_GLYPH) || {}, G = (F.pad && F.pad.PAD_GLYPH) || {};
const key = (t) => `<span class="key${t.length > 3 ? ' wide' : ''}">${esc(t)}</span>`;
const pad = (t) => {
  if (!t) return '';
  if (/^[ABXY]$/.test(t)) return `<span class="key pad ${t}" aria-label="${t} button">${t}</span>`;
  if (/^(LB|RB|LT|RT)$/.test(t)) return `<span class="key pad bumper">${t}</span>`;
  if (t === '◀' || t === '▼' || t === '▶' || t === '▲') return `<span class="key" aria-label="D-pad ${{ '◀': 'left', '▼': 'down', '▶': 'right', '▲': 'up' }[t]}">✚${t}</span>`;
  return `<span class="key">${esc(t)}</span>`;
};
const or = '<span class="plus">or</span>';
const rows = [
  ['Move', '', `${key('W')}${key('A')}${key('S')}${key('D')}`, `<span class="key wide">L STICK</span>`],
  ['Aim', 'Pad aim leans onto the nearest target', `<span class="key wide">MOUSE</span>`, `<span class="key wide">R STICK</span>`],
  ['Shoot', 'Empty mag reloads itself', key(K.fire || 'CLICK'), pad(G.fire || 'RT')],
  ['Reload', '', key(K.reload || 'R'), pad(G.reload || '◀')],
  ['Sprint', `Every sprint start is a ${P.dodge.iframe} s dodge (once per ${P.dodge.cd} s)`, key(K.sprint || 'SHIFT'), pad(G.sprint || 'LT')],
  ['Blood Dash', 'Untouchable burst through the horde', key(K.dash || 'SPACE'), pad(G.dash || 'A')],
  ['Counter-kill', 'When a lunging zombie shows the red V', `${key(K.counter || 'V')}${or}<span class="key wide">RIGHT CLICK</span>`, pad(G.counter || 'B')],
  ['Use · buy · repair', 'Hold to drill a safe or fix the elevator', key(K.use || 'E'), pad(G.use || 'X')],
  ['Crimson Nova', 'Same key when nothing is in reach to use', key(K.nova || 'E'), pad(G.nova || 'X')],
  ['Feed', 'Bite the nearest of the dead', key(K.feed || 'F'), pad(G.feed || 'Y')],
  ['Talk trash', 'Heat and damage up, everything comes for you', key(K.taunt || 'T'), pad(G.taunt || 'LB')],
  ['Night Lord', 'Needs a full 100 blood', key(K.lord || 'Q'), pad(G.lord || 'RB')],
  ['Bandage', 'Stops all bleeding', key(K.bandage || 'C'), pad(G.bandage || '▼')],
  ['Pick a card · redraw', '', `${key('1')}${key('2')}${key('3')}${or}${key('R')}`, `${pad('A')}${or}${pad('Y')}`],
  ['Pause', '', key(K.pause || 'ESC'), pad(G.pause || 'START')],
];
$('#ctl').innerHTML = `<div class="ctl" role="table" aria-label="Controls">
  <div class="h" role="columnheader">Action</div><div class="h" role="columnheader">Keyboard + mouse</div><div class="h" role="columnheader">Controller</div>
  ${rows.map(([a, n, kb, gp]) => `<div role="cell"><span class="act">${a}${n ? `<small>${n}</small>` : ''}</span></div><div role="cell">${kb}</div><div role="cell">${gp}</div>`).join('')}</div>`;
$('#touch').innerHTML = `<div class="touchcard panel cut">
  <svg viewBox="0 0 180 100" aria-hidden="true"><rect x="2" y="2" width="176" height="96" rx="14" fill="#0b0404" stroke="#5a1c1c" stroke-width="3"/>
    <line x1="90" y1="10" x2="90" y2="90" stroke="#3a1212" stroke-dasharray="4 4"/>
    <circle cx="46" cy="62" r="22" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="3"/><circle cx="52" cy="56" r="10" fill="#e2242c" fill-opacity=".7"/>
    <circle cx="134" cy="62" r="22" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="3"/><circle cx="142" cy="66" r="10" fill="#e2242c" fill-opacity=".7"/>
    <text x="46" y="26" fill="#b8a399" font-size="10" text-anchor="middle" font-family="DZ Gothic, Impact">MOVE</text><text x="134" y="26" fill="#b8a399" font-size="10" text-anchor="middle" font-family="DZ Gothic, Impact">AIM + FIRE</text></svg>
  <div><h3>Touch</h3><p style="margin:0">Twin sticks that appear where your thumbs land. Left half of the screen moves, right half aims, and the gun fires while your right thumb is down. Phones start on the lightest quality tier. Spells, the use key and bandages need a keyboard or a controller for now, so plug one in if you can.</p></div></div>`;

// ---------------------------------------------------------------- the run
const finalSec = P.run;
$('#loopsteps').innerHTML = [
  ['Pick a rider', `Seven bike messengers, each with a perk and a starting gun.`, `<a href="${SITE}crew.html">Meet the crew →</a>`],
  ['Drop in at midnight', `The clock starts at ${clock(finalSec)}. Kill, collect the XP orbs (they fly to you after ${P.orbAge} s), level up.`, `Up to level ${P.maxLevel}`],
  ['Draft cards', `Every level deals three perk cards. Take one. ${P.redraws} redraws a run, more from Redraw Tokens.`, `${F.CARDS.length} cards · <a href="${SITE}arsenal.html#cards">see them all</a>`],
  ['Follow the gear signals', `Six Extraction Gears come online one after another. Each is a different job.`, `+${num(P.gearScore)} score each`],
  ['Spend before dawn', `Perk machines, the Lost &amp; Found box, signal relays. Cash is worthless at six.`, `Box ${money(P.boxCost)}`],
  ['Fix the elevator', `With six gears, hold use at the Spire for ${P.elevatorSec} s while the dead pour in at ×${P.elevatorRate} the rate.`, `${P.elevatorSec} s hold`],
  ['Hold the roof', `Ride up and survive ${P.roofSec} s. Something big rides up with you. Then get in the heli.`, `+${num(P.winScore.perSec)} per second left`],
].map(([h, p, n]) => `<div class="st reveal"><h4>${h}</h4><p>${p}</p><span class="num">${n}</span></div>`).join('');

{
  let tot = 0; const at = {};
  for (let l = 1; l <= P.maxLevel; l++) { tot += P.xpNeed(l); if ([5, 10, 20, 30, 40].includes(l + 1)) at[l + 1] = tot; }
  $('#lvlnote').textContent = `XP needed per level comes straight from the game's curve. Cards come fast early and slow down after level 12, so a full run lands somewhere in the forties.`;
  $('#lvlfigs').innerHTML = Object.entries(at).map(([l, x]) => `<div class="fig reveal"><div class="figure">${num(x)}<small>XP to reach level ${l}</small></div></div>`).join('');
}

// ---------------------------------------------------------------- timeline
mountTimeline($('#tl'), F);
$('#tllegend').innerHTML = `<span><i style="background:var(--cyan)"></i>Gear signal</span><span><i style="background:#ff2a2a"></i>Horde</span>
  <span><i style="background:var(--gold);transform:rotate(45deg)"></i>Hit-list bounty</span><span><i style="background:#4a0010;border:2px solid #ff2a33;border-radius:50%"></i>The Count</span>
  <span><i style="background:rgba(224,20,30,.6)"></i>Spawns per second</span><span><i style="border-top:2px dashed var(--gold);height:0;margin-bottom:4px"></i>On-screen cap</span>
  <span><i style="background:rgba(176,60,255,.3)"></i>Mutated dead</span><span><i style="background:rgba(255,30,30,.35)"></i>The siren</span>`;

// ---------------------------------------------------------------- gear signals
const C = P.carrier;
const gearInfo = {
  loose: () => ['Lying in the street. Walk over it and it is yours. Two are live the moment you land.', []],
  carrier: () => [`A Gear Runner picked it up: a runner with ${C.runnerHp}× the health, sprinting at ${C.runnerSpeed} m/s. Run it down; it drops the gear when it dies.`,
    [`${C.runnerHp}× runner HP`, `${money(P.carrierPay.runner)} bounty`]],
  drill: () => [`Locked in an Outerscope label safe. Hold use for ${P.drillSec} s to drill it. The drill is loud: ${P.drillSpawn.base}+ of the dead come running, and the cut slips back if you step away.`,
    [`${P.drillSec} s drill`, `${P.drillSpawn.base} + ${P.drillSpawn.per}/min spawn`]],
  hot: () => [`Dropped in the middle of a nest: ${P.hotZone} of the dead spawn around it the moment the signal lights. Go loud or go home.`, [`${P.hotZone} dead waiting`]],
  warden: () => [`Bolted to Outerscope security. The Gear Warden is a brute with ${C.wardenHp}× the health that grows ${Math.round(C.perMin * 100)}% tougher for every minute you wait.`,
    [`${C.wardenHp}× brute HP`, `${money(P.carrierPay.warden)} bounty`]],
};
$('#gearcards').innerHTML = P.gearPlan.map(([k, t], i) => {
  const [txt, nums] = (gearInfo[k] || (() => ['', []]))();
  return `<article class="gearcard reveal">${gearSvg(i + 1)}<div class="when">${t ? `${clock(t)} in · ${clock(finalSec - t)} on the clock` : 'Live at the start'}</div>
    <h4>${esc(KIND_LABEL[k] || k)}</h4><p>${txt}</p>${nums.length ? `<div class="nums">${nums.map((n) => `<span class="tag cyan">${n}</span>`).join('')}</div>` : ''}</article>`;
}).join('');

// the objects, live
{
  const items = [['gear', 'Extraction Gear', 'objects/gear.dzm', 1.2], ['safe', 'Outerscope safe', 'objects/safe.dzm', 1.6], ['relay', 'Signal relay', 'objects/relay.dzm', 2],
    ['box', 'Lost & Found', 'objects/box.dzm', 1.5], ...F.MACHINES.map((m) => [m.id, m.name, `objects/mach_${m.id}.dzm`, 2])];
  const v = createViewer($('#propview canvas'), { onState: (s) => $('#propview').classList.toggle('nogl', s === 'nogl') });
  const sel = $('#propsel');
  const show = (i) => { const [id, , file, size] = items[i]; v.show([prop(id, file, size)]); sel.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', j === i)); };
  // only list the objects whose models are on disk
  const ok = await Promise.all(items.map(([, , f]) => v.has(ROOT + 'game/assets/models/' + f)));
  const live = items.filter((_, i) => ok[i]);
  items.length = 0; items.push(...live);
  if (!items.length) { $('#propview').closest('.wrap').querySelector('.subhead').remove(); $('#propview').remove(); sel.remove(); }
  else {
    sel.innerHTML = items.map(([, n], i) => `<button class="chip" aria-pressed="${i === 0}" data-i="${i}">${esc(n)}</button>`).join('');
    sel.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(+b.dataset.i); });
    show(0);
    tapToStart(v, $('#propview'));
  }
}

// ---------------------------------------------------------------- the Spire
$('#spiretext').insertAdjacentHTML('beforeend', `<ul class="rules">
  <li>The elevator needs all six gears. Walk up with fewer and it tells you how many you're short.</li>
  <li>Repairing takes <b>${P.elevatorSec} seconds</b> of holding the use key. The moment you start, the whole city hears it and the dead spawn <b>×${P.elevatorRate}</b> as fast.</li>
  <li>Up top, the streets are gone and the roof is all there is. Hold it for <b>${P.roofSec} seconds</b>. You won't be alone up there.</li>
  <li>When the heli lands, get to it and get in. Every second left on the clock is worth <b>${num(P.winScore.perSec)} points</b>, and every survivor you brought is worth <b>${num(P.winScore.saved)}</b>.</li></ul>`);
$('#spirefigs').innerHTML = [[P.elevatorSec, 'second repair hold'], ['×' + P.elevatorRate, 'spawn rate while you repair'], [P.roofSec, 'seconds on the roof'], [num(P.winScore.saved), 'points per survivor saved']]
  .map(([n, l]) => `<div class="fig reveal"><div class="figure">${n}<small>${l}</small></div></div>`).join('');

// ---------------------------------------------------------------- spells
{
  const S = F.SPELLS, bs = P.bloodStart, bmax = P.feed.max;
  $('#bloodnote').innerHTML = `<div class="bloodbar" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => `<i class="${i < bs / 10 ? 'f' : ''}"></i>`).join('')}</div>
    <div class="bloodlegend" style="margin-bottom:26px"><span>Blood starts at <b>${bs}</b> of ${bmax}.</span><span>Feeding gives <b>${P.feed.blood}</b>.</span><span>Crimson Nova costs <b>${S.nova.cost}</b>.</span><span>Night Lord takes all <b>${S.lord.cost}</b>.</span></div>`;
  const extra = {
    dash: [['Cooldown', `${S.dash.cd} s`], ['Burst', `${P.dashSec} s, untouchable`], ['Blood', 'free']],
    nova: [['Cooldown', `${S.nova.cd} s`], ['Blood', S.nova.cost], ['Ring', `${P.nova.r} m, ${P.nova.dmg} damage`]],
    feed: [['Cooldown', `${S.feed.cd} s`], ['Heals', `${P.feed.heal} HP`], ['Gives', `${P.feed.blood} blood, removes a bleed`], ['Reach', `${P.feedReach} m, not on bosses`]],
    lord: [['Cooldown', `${S.lord.cd} s`], ['Blood', `all ${S.lord.cost}`], ['For', `${F.baseStats().lordDur} s`], ['You get', `×${P.lord.speed} speed, ×${P.lord.dmg} damage, bats`]],
  };
  $('#spellcards').innerHTML = Object.entries(S).map(([id, s]) => `<article class="spell reveal">
    <img class="ic" src="${ICONS}spells/${id}.png" alt="" width="64" height="64" loading="lazy" onerror="this.remove()">
    <h4>${esc(s.name)}</h4><div class="keys">${key(K[id] || s.key)}${pad(G[id] || '')}</div><p>${esc(s.desc)}</p>
    <dl>${(extra[id] || []).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></article>`).join('');
}

// ---------------------------------------------------------------- heat, counters, taunts
{
  const cols = ['#5a6a7a', '#c9a227', '#ff9a1a', '#ff6a1a', '#ff3d1a', '#ff1a3d', '#d81aff', '#ffffff'];
  $('#heatbar').innerHTML = F.heat.map((n, i) => `<div class="t" style="--c:${cols[i] || '#fff'}"><b>${esc(n)}</b><span>×${s1(1 + i * P.heatCash)}</span></div>`).join('');
  const g = P.heatGain;
  $('#heatnote').innerHTML = `Cash per kill at each tier. A kill adds ${pctOf(g.kill)} of a tier (${pctOf(g.crit)} on a crit), an elite adds another ${pctOf(g.elite)}, a counter-kill another ${pctOf(g.counter)}.
    Heat holds for ${P.heatHold} s after each kill, then drains ${pctOf(P.heatDecay)} of a tier per second. Taking a hit costs a quarter tier.`;
  $('#counterbox').insertAdjacentHTML('beforeend', `<p>When one of the dead lunges at you, a red V flashes over it. Press ${key(K.counter || 'V')} ${pad(G.counter || 'B')} while it's within <b>${P.counter.reach} m</b> and it dies on the spot: no damage roll, no health bar.</p>
    <ul class="rules"><li>Instant kill on anything but a boss. Bosses take <b>${P.counter.boss}</b> damage instead.</li><li>Half a second of invulnerability and a hit of slow motion.</li><li>A big chunk of heat, and some cards make it heal or blast.</li></ul>`);
  $('#tauntbox').insertAdjacentHTML('beforeend', `<p>Press ${key(K.taunt || 'T')} ${pad(G.taunt || 'LB')} to talk trash. It's loud and it's stupid and it works.</p>
    <ul class="rules"><li>Jumps your heat up a full tier, instantly.</li><li><b>+${Math.round(P.tauntDmg * 100)}%</b> damage for ${P.taunt.dur} s.</li><li>Everything within <b>${P.tauntReach} m</b> turns and comes for you, faster. Plan for that.</li><li>${P.taunt.cd} s cooldown.</li></ul>
    <p class="small muted" style="margin:10px 0 0">What your rider yells: ${F.taunts.map((t) => `<b>${esc(t)}</b>`).join(' · ')}</p>`);
}

// ---------------------------------------------------------------- bleeding, with a simulator
{
  $('#bleedtext').innerHTML = `<p class="lede">Every bite has a <b>${pctOf(P.bleedChance)}</b> chance to open a wound. Wounds stack up to ${P.bleedMax}, and each one drains <b>${P.bleedDps} HP a second</b> until you stop it.</p>
    <ul class="rules"><li><b>Bandage</b> (${key(K.bandage || 'C')} ${pad(G.bandage || '▼')}): ${P.bandageSec} s to wrap, stops every wound and heals ${P.bandageHeal}. You only get <b>${P.bandages}</b> a run, and you walk at half speed and can't shoot while you wrap.</li>
    <li><b>Feed</b> closes one wound and heals ${P.feed.heal}.</li>
    <li><b>Catch your breath:</b> go ${P.breathSec} s without getting hit, with no wounds, and you heal ${P.breathHps} HP a second.</li>
    <li>Armour cuts every hit, up to ${pctOf(P.armorCap)}. Some riders and cards halve the bleed chance.</li></ul>`;
  const el = $('#bleedsim');
  el.innerHTML = `<h3>How long have you got?</h3>
    <label for="bl-n" class="small muted">Open wounds</label><input id="bl-n" type="range" min="0" max="${P.bleedMax}" value="2" step="1">
    <div class="drops" id="bl-d" aria-hidden="true"></div>
    <label for="bl-hp" class="small muted">Your HP</label><input id="bl-hp" type="range" min="10" max="${F.baseStats().hpMax + 60}" value="${F.baseStats().hpMax}" step="5">
    <div class="simout" aria-live="polite"><div><b id="bl-dps"></b><span>HP lost / s</span></div><div><b id="bl-t"></b><span>until you drop</span></div><div><b id="bl-b"></b><span>after a bandage</span></div></div>`;
  const upd = () => {
    const n = +$('#bl-n').value, hp = +$('#bl-hp').value, dps = n * P.bleedDps;
    $('#bl-d').innerHTML = Array.from({ length: P.bleedMax }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
    $('#bl-dps').textContent = s1(dps);
    $('#bl-t').textContent = dps ? `${Math.round(hp / dps)} s` : 'safe';
    $('#bl-b').textContent = `+${P.bandageHeal} HP, 0 wounds`;
  };
  el.addEventListener('input', upd); upd();
}

// ---------------------------------------------------------------- machines, box, relays, survivors, hit list
{
  const rgb = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
  $('#machines').innerHTML = F.MACHINES.map((m) => {
    const d = m.revive ? [] : statDiff(m.mod);
    return `<article class="mach reveal" style="--mc:${rgb(m.col)}"><span class="cost">${money(m.cost)}</span>
      <img class="ic" src="${ICONS}machines/${m.id}.png" alt="" width="56" height="56" loading="lazy" onerror="this.remove()">
      <h4>${esc(m.name)}</h4><p>${esc(m.desc)}</p>
      <div class="diffs">${m.revive ? `<span>Stacks to ${P.revivesMax}</span><span>Back up at ${pctOf(P.downedHp)} HP</span>` : d.map((x) => `<span>${esc(statLabel(x.k))} ${esc(fmtDiff(x))}</span>`).join('')}</div></article>`;
  }).join('');
  // box odds: the pool minus the gun you're holding, counted from BOX_POOL
  const pool = F.BOX_POOL, start = 'pistol';
  const cnt = {}; pool.filter((w) => w !== start).forEach((w) => (cnt[w] = (cnt[w] || 0) + 1));
  const tot = Object.values(cnt).reduce((a, b) => a + b, 0);
  $('#boxpanel').insertAdjacentHTML('beforeend', `<p>${money(P.boxCost)} a roll. The box spins for a second and a half, then offers one gun at random from the pool below. Take it or walk away. It never offers the gun you're already holding. Odds with the Starter 9 in hand:</p>
    <div class="odds">${Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([w, n]) => `<div class="oddrow"><span class="nm">${esc(W[w].name)}${W[w].wonder ? ' ★' : ''}</span><div class="bar"><i style="width:${(n / tot) * 100}%"${W[w].wonder ? ' class="up"' : ''}></i></div><span class="p">${Math.round((n / tot) * 100)}%</span></div>`).join('')}</div>
    <p class="small muted" style="margin-top:12px">Full stats for every gun are in the <a href="${SITE}arsenal.html#weapons">Arsenal</a>.</p>`);
  $('#relaypanel').insertAdjacentHTML('beforeend', `<p>Radio masts scattered around the city. Walk up and boost one:</p>
    <ul class="rules"><li>Every gear lights up on your map for <b>${P.relayReveal} s</b>.</li><li>The next gear signal comes in <b>${P.relayPull} s sooner</b>.</li><li>Then the mast needs ${P.relayCd} s to recharge. Different masts recharge on their own.</li></ul>
    <p class="small muted" style="margin-top:12px">Turn on <b>Boost every relay</b> under the <a href="#timeline">timeline</a> to see how far you can pull the night forward.</p>`);
  $('#survpanel').insertAdjacentHTML('beforeend', `<p>The riders you didn't pick are out there, holed up and waiting. Get within <b>${P.joinRadius} m</b> and they fall in behind you and shoot whatever's closest.</p>
    <ul class="rules"><li>Each one that makes it to the roof with you is worth <b>${num(P.winScore.saved)}</b> points and <b>${P.scrip.saved}</b> scrip.</li><li>They have ${P.survivorHp} HP and they're not you: keep them out of the horde.</li></ul>`);
  const hl = F.HITLIST;
  $('#hitpanel').insertAdjacentHTML('beforeend', `<p>Dispatch puts a name on the board at <b>${clock(P.firstHit)}</b> and every <b>${clock(P.hitEvery)}</b> after. Each one is a tougher version of something you already know, with a price on its head.</p>
    <ul class="rules">${hl.map((h) => `<li><b>${esc(h.name)}</b>, ${esc(h.title)}: ${esc((DEAD[h.kind] || {}).name || h.kind)} ×${h.hpMul} health, <span class="gold">${money(h.reward)}</span></li>`).join('')}</ul>
    <p class="small muted" style="margin-top:12px">Faces and files in the <a href="${SITE}bestiary.html#hitlist">Bestiary</a>.</p>`);
}

// ---------------------------------------------------------------- tips (each one reads its number from the game)
const tips = [
  ['Sprint, don\'t walk', `The first ${P.dodge.iframe} s of every sprint is a dodge. Tap ${K.sprint || 'SHIFT'} as a bite lands and it misses. Once every ${P.dodge.cd} s.`],
  ['Feed before you bandage', `Feed heals ${P.feed.heal}, gives ${P.feed.blood} blood and closes a wound, every ${F.SPELLS.feed.cd} s. You only get ${P.bandages} bandages.`],
  ['Keep the heat up', `At ${F.heat[F.heat.length - 1]} every kill pays ×${s1(1 + (F.heat.length - 1) * P.heatCash)}. Chain kills inside ${P.heatHold} s and avoid hits; each one cools you.`],
  ['Boost relays early', `Each boost drags the next gear in ${P.relayPull} s sooner. Two boosts before the Gear Runner and the whole night moves up.`],
  ['Drill with a full mag', `The safe takes ${P.drillSec} s and calls ${P.drillSpawn.base}+ of the dead. Reload, then start.`],
  ['Save the Night Lord', `${P.elevatorSec} s at the elevator with spawns at ×${P.elevatorRate} is where ${F.SPELLS.lord.cost} blood earns its keep.`],
  ['Counter the Count', `He walks Peachtree at ${P.bossTimes.map(clock).join(' and ')}. Every counter-kill on him is ${P.counter.boss} damage, free.`],
  ['Collect your friends', `Every rider on the roof with you is +${num(P.winScore.saved)} points and +${P.scrip.saved} scrip. Detour if it's close.`],
  ['Fast is money', `The win bonus is ${num(P.winScore.perSec)} points for every second still on the clock. Extracting at 12:00 beats extracting at 0:30 by ${num(P.winScore.perSec * 690)}.`],
  ['Mind the mutation', `After ${P.mutateMin}:00 the dead move ${Math.round((P.mutSpeed - 1) * 100)}% faster and the Outerscope suits come out. Get your build online before then.`],
];
$('#tiplist').innerHTML = tips.map(([t, p]) => `<div class="tip reveal"><b>${esc(t)}</b><p>${esc(p)}</p></div>`).join('');

// ---------------------------------------------------------------- measured by the bot (site/data/bot.json, written by tools/site/botstats.py)
{
  const b = await fetch(SITE + 'data/bot.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (b && b.runs) {
    $('#measured').hidden = false;
    const figs = [[b.runs, 'full runs played'], [Math.round(b.winRate * 100) + '%', 'extracted'], b.medianWin ? [clock(b.medianWin), 'median extraction'] : null,
      [b.medianLevel, 'median final level'], [b.medianGears + '/6', 'median gears found'], [num(b.medianKills), 'median kills']].filter(Boolean);
    $('#botfigs').innerHTML = figs.map(([n, l]) => `<div class="mfig"><b>${n}</b><span>${l}</span></div>`).join('');
    $('#botnote').textContent = `Our playtest bot played ${b.runs} full runs on this build (${b.date}), every rider, at hundreds of times real speed. A good human does better; a bad one does a lot worse.`;
  }
}

observe(document);

function tapToStart(v, box) {
  if (v.live || !matchMedia('(pointer: coarse)').matches) return;
  const w = document.createElement('div'); w.className = 'vstart';
  w.innerHTML = '<button class="btn sm">Render live <span class="tri"></span></button>'; box.append(w);
  w.querySelector('button').addEventListener('click', () => { if (v.start()) w.remove(); });
}
