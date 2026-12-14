// THE CREW: the seven riders from data.js CAST, their perks run through the game's own stat code, live on the DZ engine.
import { boot, $, $$, esc, observe, SITE } from '../shell.js';
import { facts, money, num, statDiff, fmtDiff, statLabel, weaponMath, readSave, DATA } from '../facts.js';
import { createViewer, rider, charsManifest } from '../viewer.js';
import { whoCard, wireWho } from '../roster-ui.js';

boot('crew');
const F = await facts(), P = F.pace, W = F.WEAPONS, CAST = F.CAST, save = readSave();
const s1 = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2).replace(/0$/, ''));

// a rider's full stat sheet: base stats, their perk, max HP multiplier (the game's recompute order, minus cards and machines)
const sheet = (c) => { const s = DATA.baseStats(); c.mod(s); s.hpMax = Math.round(s.hpMax * s.hpMul); return s; };
const BASE = sheet({ mod: () => {} });

// ---------------------------------------------------------------- the stage
const stage = $('#stage');
const v = createViewer($('canvas', stage), { onState: (s) => stage.classList.toggle('nogl', s === 'nogl') });
let cur = null, walk = false, lord = false, fit = 0;
const SK = F.SKINS || [{ id: 'street', name: 'Street', mode: 0 }];
const draw3d = () => { const e = rider(cur); e.lord = lord; e.fit = (SK[fit] || {}).mode || 0; v.show([e], { walk, spin: 0.5 }); };

$('#tabs').innerHTML = CAST.map((c) => `<button role="tab" id="tab-${c.id}" aria-selected="false" aria-controls="rider" data-id="${c.id}">${esc(c.nick)}</button>`).join('');
$('#modes').innerHTML = `<button class="chip" data-m="walk" aria-pressed="false">Walk</button><button class="chip" data-m="lord" aria-pressed="false">Night Lord</button>
  ${SK.length > 1 ? `<button class="chip" data-m="fit" aria-pressed="false">Fit: <span>${esc(SK[0].name.replace(' (default)', ''))}</span></button>` : ''}`;
$('#modes').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.m === 'walk') walk = !walk; else if (b.dataset.m === 'lord') lord = !lord; else { fit = (fit + 1) % SK.length; b.querySelector('span').textContent = SK[fit].name.replace(' (default)', ''); }
  b.setAttribute('aria-pressed', b.dataset.m === 'walk' ? walk : b.dataset.m === 'lord' ? lord : fit > 0);
  draw3d();
});

function bars(c) {
  const s = sheet(c);
  const rows = [
    ['Max HP', s.hpMax, BASE.hpMax, 200, (x) => x],
    ['Move speed', s.move, BASE.move, 1.3, (x) => '×' + s1(x)],
    ['Stamina', s.stamMax, BASE.stamMax, 140, (x) => x],
    ['Crit chance', s.crit, BASE.crit, 0.25, (x) => Math.round(x * 100) + '%'],
    ['Armour', s.armor, BASE.armor, 0.25, (x) => Math.round(x * 100) + '%'],
    ['Regen', s.regen, BASE.regen, 1, (x) => s1(x) + '/s'],
  ];
  return `<div class="stats">${rows.map(([l, val, b, max, f]) => {
    const up = val > b, dn = val < b, w = Math.max(3, Math.min(100, (val / max) * 100)), bw = Math.min(100, (b / max) * 100);
    return `<div class="statrow"><span class="lab">${l}</span><div class="bar"><i class="base" style="width:${bw}%"></i>${up || dn ? `<i class="${up ? 'up' : ''}" style="width:${w}%;${dn ? 'opacity:.9' : ''}"></i>` : ''}</div><span class="val${up ? ' gold' : dn ? ' red' : ''}">${f(val)}</span></div>`;
  }).join('')}</div>`;
}

function select(id, scroll) {
  cur = CAST.find((c) => c.id === id) || CAST[0];
  $$('#tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.id === cur.id));
  $('#rider').setAttribute('aria-labelledby', 'tab-' + cur.id);
  const w = W[cur.weapon], m = weaponMath(w), d = statDiff(cur.mod), cs = sheet(cur), shots = (w.pellets + cs.proj) / w.pellets;
  const mine = save && save.hero === cur.id;
  $('#info').innerHTML = `<h2 class="nick">${esc(cur.nick)}</h2>
    <div class="who">${esc(cur.name)} · ${esc(cur.hood)}${mine ? ' · <span class="cyan">your last pick</span>' : ''}</div>
    <p class="blurb">"${esc(cur.blurb)}"</p>
    <div class="perk"><b>Perk</b>${esc(cur.perk)}<div class="diffs" style="margin-top:8px">${d.map((x) => `<span class="${x.k === 'move' && x.to < x.from ? 'neg' : ''}">${esc(statLabel(x.k))} ${esc(fmtDiff(x))}</span>`).join('')}</div></div>
    ${bars(cur)}
    <div class="wpnmini"><div><span class="k">Starts with</span><div class="nm">${esc(w.name)}</div></div>
      <div style="text-align:right"><span class="k">Damage / s</span><div class="nm gold">${Math.round(m.sustained * shots * cs.dmg)}</div></div>
      <div class="small muted" style="grid-column:1/-1">${w.pellets > 1 ? `${w.pellets} pellets × ${w.dmg}` : `${w.dmg} damage`} · ${w.rate}/s · ${w.mag} rounds · ${w.reload} s reload${cs.proj ? ` · +${cs.proj} bullet${cs.proj > 1 ? 's' : ''} a shot` : ''} · <a href="${SITE}arsenal.html#w-${cur.weapon}">full stats</a></div></div>
    <p style="margin-top:18px"><a class="btn gold" href="../game/index.html">Ride as ${esc(cur.nick)} <span class="tri" aria-hidden="true"></span></a></p>`;
  draw3d();
  if (location.hash !== '#rider-' + cur.id) history.replaceState(null, '', '#rider-' + cur.id);
  if (scroll) $('#riders').scrollIntoView({ block: 'start' });
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) select(b.dataset.id); });
$('#tabs').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const i = CAST.indexOf(cur), n = CAST[(i + (e.key === 'ArrowRight' ? 1 : CAST.length - 1)) % CAST.length];
  select(n.id); $('#tab-' + n.id).focus(); e.preventDefault();
});
const fromHash = () => { const m = location.hash.match(/^#rider-(\w+)$/); return m && CAST.some((c) => c.id === m[1]) ? m[1] : null; };
select(fromHash() || (save && save.hero) || CAST[0].id, !!fromHash());
addEventListener('hashchange', () => { const id = fromHash(); if (id) select(id, true); });
if (!v.live && matchMedia('(pointer: coarse)').matches) {
  const wrap = document.createElement('div'); wrap.className = 'vstart'; wrap.innerHTML = '<button class="btn sm">Render live <span class="tri"></span></button>'; stage.append(wrap);
  wrap.querySelector('button').addEventListener('click', () => { if (v.start()) wrap.remove(); });
}

// ---------------------------------------------------------------- side by side
{
  const cols = [
    ['Max HP', (s) => s.hpMax, (x) => x], ['Speed', (s) => s.move, (x) => '×' + s1(x)], ['Stamina', (s) => s.stamMax, (x) => x],
    ['Crit', (s) => s.crit, (x) => Math.round(x * 100) + '%'], ['Crit dmg', (s) => s.critMul, (x) => '×' + s1(x)], ['Armour', (s) => s.armor, (x) => Math.round(x * 100) + '%'],
    ['Regen', (s) => s.regen, (x) => s1(x) + '/s'], ['Bleed resist', (s) => s.bleedRes, (x) => Math.round(x * 100) + '%'], ['Dash cd', (s) => s.dashCd, (x) => '×' + s1(x), true],
    ['Bullets', (s) => 1 + s.proj, (x) => x], ['Knockback', (s) => s.knock, (x) => '×' + s1(x)], ['Cash', (s) => s.cash, (x) => '×' + s1(x)],
  ];
  $('#cmp').innerHTML = `<thead><tr><th>Rider</th>${cols.map(([l]) => `<th class="n">${l}</th>`).join('')}<th>Starts with</th></tr></thead><tbody>
    ${CAST.map((c) => { const s = sheet(c); return `<tr><td><a class="name" href="#rider-${c.id}" style="text-decoration:none">${esc(c.nick)}</a><div class="small muted">${esc(c.name)}</div></td>
      ${cols.map(([, g, f, lowGood]) => { const a = g(s), b = g(BASE), better = lowGood ? a < b : a > b, worse = lowGood ? a > b : a < b; return `<td class="n${better ? ' gold' : worse ? ' red' : ' dim'}">${f(a)}</td>`; }).join('')}
      <td>${esc(W[c.weapon].name)}</td></tr>`; }).join('')}</tbody>`;
  $('#cards').innerHTML = CAST.map((c) => `<a class="crewcard reveal${save && save.hero === c.id ? ' mine' : ''}" href="#rider-${c.id}"><b>${esc(c.nick)}</b>
    <span class="w">${esc(c.name)} · ${esc(c.hood)}</span><p>${esc(c.perk)}</p></a>`).join('');
}

// ---------------------------------------------------------------- survivors
$('#survgame').innerHTML = `<div class="grid g3">
  <div class="panel cut reveal"><h3>Find them</h3><p>The riders you didn't pick are waiting at spots around the city. Get within <b>${P.joinRadius} m</b> and they fall in behind you.</p></div>
  <div class="panel cut reveal"><h3>Keep them alive</h3><p>Each one has <b>${P.survivorHp} HP</b> and shoots whatever's closest. The horde doesn't care who it bites.</p></div>
  <div class="panel cut reveal"><h3>Bring them up</h3><p>Every survivor on the roof when you extract is worth <b>${num(P.winScore.saved)}</b> points and <b>${P.scrip.saved}</b> scrip.</p></div></div>`;
if (F.roster) {
  const man = await charsManifest();
  const R = F.roster.ROSTER, people = R.filter((c) => ['crew', 'survivor', 'vendor'].includes(c.role));
  $('#lorenote').innerHTML = F.wired.roster
    ? `The rest of the city's living, from the story bible. Tap one for their file.`
    : `The rest of the city's living, from DEADLINE's story bible: the band whose release party started it, their people, and the Swap that trades under the city. <b>They aren't in the game yet</b>; they're being built (a <span class="cyan">3D</span> badge means the model is done). Tap one for their file. Everyone else is in the <a href="${SITE}bestiary.html#the48">Bestiary</a>.`;
  $('#lorepeople').innerHTML = people.map((c) => whoCard(F, c, man)).join('');
  wireWho(F, $('#lorepeople'), man);
} else { $('#lorepeople').previousElementSibling.remove(); $('#lorepeople').previousElementSibling.remove(); $('#lorepeople').remove(); }

observe(document);
