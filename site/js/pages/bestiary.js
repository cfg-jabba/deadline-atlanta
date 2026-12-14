// BESTIARY: ENEMIES from data.js (in the game), the gear carriers and the Count, the hit list, then the 48 from roster.js
// (the story bible) with portraits and, where the manifest has one, the 3D model.
import { boot, $, $$, esc, observe, SITE } from '../shell.js';
import { facts, clock, money, num, DEAD, TRAITS } from '../facts.js';
import { createViewer, dead, charsManifest, charEntry } from '../viewer.js';
import { whoCard, wireWho, ROLE } from '../roster-ui.js';
import { portrait } from '../facts.js';

boot('bestiary');
const F = await facts(), P = F.pace, E = F.ENEMIES;
const man = await charsManifest();
const order = ['walker', 'runner', 'bloater', 'brute', 'nosfer'].filter((k) => E[k]).concat(Object.keys(E).filter((k) => !E[k].boss && !['walker', 'runner', 'bloater', 'brute', 'nosfer'].includes(k)));
const firstSeen = (k) => (P.kinds && P.kinds[k] != null ? P.kinds[k] * 60 : 0);
const hpAt = (d, min) => Math.round(d.hp * (d.boss ? 1 + min * P.bossHpPerMin : 1 + min * P.hpPerMin));
const speedAt = (d, min) => d.speed.map((v) => v * (min > P.mutateMin && !d.boss ? P.mutSpeed : 1));
const traits = (d) => Object.keys(TRAITS).filter((t) => d[t] && t !== 'groan').map((t) => `<span class="tag${t === 'vamp' ? ' red' : ''}">${TRAITS[t]}</span>`).join('');
const R = F.roster;
const faces = (k) => (R ? R.ROSTER.filter((c) => c.enemyKind === k) : []);

// ---------------------------------------------------------------- the dead, with a live stage
const stage = $('#stage');
const v = createViewer($('canvas', stage), { onState: (s) => stage.classList.toggle('nogl', s === 'nogl') });
let min = 0;
function card(k) {
  const d = E[k], t = firstSeen(k);
  return `<button class="deadcard reveal" data-k="${k}" id="dead-${k}" aria-pressed="false">
    <div class="when">${t ? `From ${clock(t)} in` : 'From the first second'}</div><h4>${esc((DEAD[k] || { many: k }).many)}</h4>
    <div class="tags">${traits(d)}</div><p>${esc((DEAD[k] || {}).line || '')}</p>
    <div class="statgrid"><div><b>${d.hp}</b><span>HP</span></div><div><b>${d.speed[0]}–${d.speed[1]}</b><span>m/s</span></div><div><b>${d.dmg}</b><span>Bite</span></div><div><b>$${d.cash}</b><span>Cash</span></div></div></button>`;
}
$('#deadgrid').innerHTML = order.map(card).join('');
function select(k, scroll) {
  const d = E[k];
  $$('#deadgrid .deadcard').forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === k));
  v.show([dead(k)], { walk: true, spin: 0.35 });
  const fc = faces(k);
  const render = () => {
    const hp = hpAt(d, min), sp = speedAt(d, min);
    $('#sel').innerHTML = `<div class="kicker">${d.elite ? 'Elite' : 'Common'}${d.vamp ? ' · vampire' : ''}</div>
      <h2 style="margin-bottom:8px">${esc((DEAD[k] || { many: k }).many)}</h2><p class="lede">${esc((DEAD[k] || {}).line || '')}</p>
      <label class="small muted" for="minr">At <b id="minl">${clock(min * 60)}</b> into the night</label>
      <input id="minr" type="range" min="0" max="${P.run / 60}" step="0.5" value="${min}" style="width:100%;accent-color:var(--red)">
      <div class="statgrid" style="margin:12px 0"><div><b>${num(hp)}</b><span>Health</span></div><div><b>${sp[0].toFixed(1)}–${sp[1].toFixed(1)}</b><span>m/s</span></div>
        <div><b>${d.dmg}</b><span>Bite</span></div><div><b>${d.xp}</b><span>XP</span></div></div>
      <ul class="rules">
        <li>${firstSeen(k) ? `Starts showing up <b>${clock(firstSeen(k))}</b> into the night, more of them as it goes.` : 'There from the start, and the bulk of every horde.'}</li>
        ${d.burst ? '<li><b>Bursts</b> when it dies. Kill it at range.</li>' : ''}${d.blink ? '<li><b>Blinks</b>: closes distance in a blink of red. Keep your back to a wall.</li>' : ''}
        ${d.vamp ? '<li><b>Vampire</b>: stakes and the Dawnbreaker do extra damage; silver cards help.</li>' : ''}${d.elite ? '<li><b>Elite</b>: worth extra heat, and some cards hit elites harder.</li>' : ''}
        <li>Pays <b>${money(d.cash)}</b> before your heat multiplier. Bites carry a ${Math.round(P.bleedChance * 100)}% chance to open a wound.</li></ul>
      ${fc.length ? `<div class="subhead" style="margin:18px 0 8px"><h4 style="margin:0">Who they were</h4><span class="lorebadge">Story bible</span></div>
        <div class="tags">${fc.map((c) => `<a class="tag ghost" href="#who-${c.id}" data-who="${c.id}">${esc(c.nick || c.name)}</a>`).join('')}</div>` : ''}`;
    $('#minr').addEventListener('input', (e) => { min = +e.target.value; render(); $('#minr').focus(); });
  };
  render();
  if (scroll) stage.scrollIntoView({ block: 'center' });
}
$('#deadgrid').addEventListener('click', (e) => { const b = e.target.closest('.deadcard'); if (b) select(b.dataset.k, matchMedia('(max-width: 860px)').matches); });
const hk = location.hash.match(/^#dead-(\w+)$/);
select(hk && E[hk[1]] ? hk[1] : order[0]);
if (!v.live && matchMedia('(pointer: coarse)').matches) {
  const w = document.createElement('div'); w.className = 'vstart'; w.innerHTML = '<button class="btn sm">Render live <span class="tri"></span></button>'; stage.append(w);
  w.querySelector('button').addEventListener('click', () => { if (v.start()) w.remove(); });
}

// ---------------------------------------------------------------- bosses
{
  const C = E.count, K = P.carrier;
  const B = [
    ['The Count', `${P.bossTimes.map(clock).join(' & ')} in, and on the roof`, `${esc(DEAD.count.line)} ${num(C.hp)} health, plus ${Math.round(P.bossHpPerMin * 100)}% for every minute of the night. Counter-kills do ${P.counter.boss} damage to him; feeding on him doesn't work.`,
      [`${num(C.hp)} HP`, `${C.dmg} bite`, `${money(C.cash)}`]],
    ['Gear Runner', `${clock(P.gearPlan.find((g) => g[0] === 'carrier')?.[1] || 150)} in`, `A runner that picked up a gear and won't stop moving. ${K.runnerHp}× a runner's health, sprinting at ${K.runnerSpeed} m/s. It drops the gear when it drops.`,
      [`${K.runnerHp}× HP`, `${money(P.carrierPay.runner)} bounty`]],
    ['The Gear Warden', `${clock(P.gearPlan.find((g) => g[0] === 'warden')?.[1] || 660)} in`, `Outerscope Security with the last gear bolted on. A brute with ${K.wardenHp}× the health that gets ${Math.round(K.perMin * 100)}% tougher for every minute of the night, at ${K.wardenSpeed} m/s.`,
      [`${K.wardenHp}× brute HP`, `${money(P.carrierPay.warden)} bounty`]],
  ];
  $('#bosslist').innerHTML = B.map(([n, w, p, t]) => `<article class="boss reveal"><div class="when">${w}</div><h4>${n}</h4><p>${p}</p><div class="tags">${t.map((x) => `<span class="tag gold">${x}</span>`).join('')}</div></article>`).join('');
}

// ---------------------------------------------------------------- the hit list
{
  const rot = (i) => `--rot:${[-1.6, 1.2, -0.6, 1.8, -1.2, 0.8][i % 6]}deg`;
  $('#hitnote').innerHTML = `The first name goes up at <b>${clock(P.firstHit)}</b>, then one every <b>${clock(P.hitEvery)}</b>, in this order. Each one is a tougher version of something you know.`;
  $('#wanted').innerHTML = F.HITLIST.map((h, i) => `<article class="wanted reveal" style="${rot(i)}"><h4>${esc(h.name)}</h4><div class="t">${esc(h.title)}</div>
    <div class="rw">${money(h.reward)}</div><div class="k">${esc((DEAD[h.kind] || { name: h.kind }).name)} · ×${h.hpMul} health</div>
    <p class="ln">Posted at ${clock(P.firstHit + i * P.hitEvery)} in</p></article>`).join('');
  const more = R && R.HITLIST_EXTRA ? R.HITLIST_EXTRA : [];
  if (more.length && !F.wired.roster) {
    $('#wantedmore').innerHTML = more.map((h, i) => `<article class="wanted lore reveal" style="${rot(i + 3)}"><span class="stamp">Coming</span><h4>${esc(h.name)}</h4><div class="t">${esc(h.title)}</div>
      <div class="rw">${money(h.reward)}</div><div class="k">${esc((DEAD[h.kind] || { name: h.kind }).name)} · ×${h.hpMul} health${h.district ? ' · ' + esc(h.district) : ''}</div>
      ${h.line ? `<p class="ln">${esc(h.line)}</p>` : ''}</article>`).join('');
  } else { $('#hitmorehead').remove(); $('#wantedmore').remove(); }
}

// ---------------------------------------------------------------- the 48
if (R) {
  const built = R.ROSTER.filter((c) => man[c.id]).length;
  $('#the48note').innerHTML = `${R.ROSTER.length} characters from DEADLINE's story bible, by faction. ${F.wired.roster ? '' : '<b>These are the world, not the game yet:</b> the game\'s dead are the kinds above, and these people are being built to join them. '}<span class="cyan">${built} of ${R.ROSTER.length}</span> have a finished 3D model (the <span class="tag cyan">3D</span> badge). Tap anyone for their file.`;
  const groups = Object.entries(R.FACTIONS).filter(([id]) => R.ROSTER.some((c) => c.faction === id));
  $('#factions').innerHTML = groups.map(([id, f]) => `<div class="facthead" style="--fc:${f.col}" id="faction-${id}"><h3>${esc(f.name)}</h3><p>${esc(f.motto || '')}</p></div>
    <div class="who-grid">${R.ROSTER.filter((c) => c.faction === id).map((c) => whoCard(F, c, man)).join('')}</div>`).join('');
  wireWho(F, document.body, man);
} else $('#the48').remove();

// ---------------------------------------------------------------- coming
{
  const X = R && R.ENEMY_KINDS_EXTRA ? Object.entries(R.ENEMY_KINDS_EXTRA).filter(([k]) => !E[k]) : [];
  if (!X.length) $('#coming').remove();
  else $('#extra').innerHTML = X.map(([k, d]) => `<article class="extra reveal"><span class="lorebadge">In development</span><h4>${esc(k[0].toUpperCase() + k.slice(1))}</h4>
    <div class="statgrid"><div><b>${d.hp}</b><span>HP</span></div><div><b>${d.speed[0]}–${d.speed[1]}</b><span>m/s</span></div><div><b>${d.dmg}</b><span>Bite</span></div><div><b>$${d.cash}</b><span>Cash</span></div></div>
    <p>${esc(d.notes || '')}</p>${faces(k).length ? `<div class="tags">${faces(k).map((c) => `<a class="tag ghost" href="#who-${c.id}" data-who="${c.id}">${esc(c.nick || c.name)}</a>`).join('')}</div>` : ''}</article>`).join('');
}

observe(document);
