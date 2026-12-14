// WORLD & LORE: the city, the label and the factions from roster.js (the story bible), the radio from data.js (in the game)
// plus roster.js RADIO_EXTRA, and links to the studio's map and story pages once they exist.
import { boot, $, $$, esc, observe, SITE, ROOT } from '../shell.js';
import { facts, exists, portrait } from '../facts.js';
import { whoCard, wireWho } from '../roster-ui.js';
import { charsManifest } from '../viewer.js';

boot('world');
const F = await facts(), R = F.roster;
const man = await charsManifest();

// the band's name lives in the story bible; keep the page in step with it
if (R) { const crew = R.ROSTER.find((c) => c.role === 'crew'); const f = crew && R.FACTIONS[crew.faction]; if (f) $$('[data-band]').forEach((e) => (e.textContent = f.short || f.name)); }

// ---------------------------------------------------------------- map + story links (sibling pages other sessions build)
{
  const map = ROOT + 'studio/map/index.html', story = ROOT + 'studio/story/index.html';
  const [hasMap, hasStory] = await Promise.all([exists(map), exists(story)]);
  const box = $('#mapbox');
  const dn = R ? Object.keys(R.DISTRICTS) : [];
  box.innerHTML = `<h3>The map</h3>${hasMap ? `<p>The studio's map of the city, every district and every street the gears can land on.</p><p><a class="btn" href="${map}">Open the map <span class="tri"></span></a></p>`
    : `<p class="muted">The studio's interactive map is being drawn. Until then, the city by name:</p>`}
    ${dn.length ? `<div class="tags" style="margin-top:12px">${dn.map((d) => `<a class="tag ghost" href="#d-${slug(d)}">${esc(d)}</a>`).join('')}</div>` : ''}
    ${hasStory ? `<hr class="rule" style="margin:22px 0"><h3>The story bible</h3><p>Every character, faction and line of radio chatter, in full.</p><p><a class="btn ghost" href="${story}">Read the story bible</a></p>` : ''}`;
}

// ---------------------------------------------------------------- Outerscope
if (R && R.FACTIONS.outerscope) {
  const O = R.FACTIONS.outerscope, members = R.ROSTER.filter((c) => c.faction === 'outerscope'), boss = members.find((c) => c.role === 'boss');
  $('#labelbox').innerHTML = `<div class="split" style="align-items:start">
    <div class="faction" style="--fc:${O.col}"><div class="motto">"${esc(O.motto)}"</div><h3>${esc(O.name)}</h3><p>${esc(O.blurb)}</p>
      ${O.wants ? `<p class="wants"><b>Wants:</b> ${esc(O.wants)}</p>` : ''}${O.rules ? `<ul>${O.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}</div>
    ${boss ? `<div class="panel cut" style="display:grid;grid-template-columns:150px 1fr;gap:18px;align-items:start">
      <img src="${portrait(F, boss.id, 'f')}" alt="${esc(boss.name)}" loading="lazy" style="background:radial-gradient(ellipse at 50% 80%,#4a0010,#0a0003 72%);aspect-ratio:3/4;object-fit:contain;width:100%" onerror="this.remove()">
      <div><div class="kicker">The boss</div><h3 style="font-size:40px">${esc(boss.name)}</h3><p class="muted small">${esc(boss.title)}</p><p>${esc(boss.bio)}</p>
        ${boss.barks ? `<blockquote class="bark">${esc(boss.barks[0])}</blockquote>` : ''}<p style="margin-top:12px"><a href="${SITE}bestiary.html#bosses">His numbers in the Bestiary →</a></p></div></div>` : ''}
  </div>
  <div class="subhead"><h3>The rest of the label</h3><span class="lorebadge">Story bible</span></div>
  <div class="who-grid">${members.filter((c) => c !== boss).map((c) => whoCard(F, c, man)).join('')}</div>`;
  wireWho(F, $('#labelbox'), man);
} else $('#outerscope').remove();

// ---------------------------------------------------------------- districts
if (R) {
  const D = R.DISTRICTS;
  $('#distnote').textContent = `${Object.keys(D).length} districts. Every neighborhood went down its own way.`;
  $('#distgrid').innerHTML = Object.entries(D).map(([n, d]) => {
    const ppl = R.ROSTER.filter((c) => c.district === n);
    return `<article class="district reveal" id="d-${slug(n)}" style="--dc:${d.col || '#e0141e'}"><h4>${esc(n)}</h4><p>${esc(d.line)}</p>
      ${ppl.length ? `<div class="ppl">Seen here: ${ppl.slice(0, 6).map((c) => `<a href="${SITE}bestiary.html#who-${c.id}">${esc(c.nick || c.name)}</a>`).join(', ')}${ppl.length > 6 ? ` and ${ppl.length - 6} more` : ''}</div>` : ''}</article>`;
  }).join('');
} else $('#districts').remove();

// ---------------------------------------------------------------- factions
if (R) {
  $('#facgrid').innerHTML = Object.entries(R.FACTIONS).filter(([id]) => id !== 'outerscope').map(([id, f]) => {
    const n = R.ROSTER.filter((c) => c.faction === id).length;
    return `<article class="faction reveal" style="--fc:${f.col}"><div class="motto">"${esc(f.motto || '')}"</div><h3>${esc(f.name)}</h3><p>${esc(f.blurb || '')}</p>
      ${f.wants ? `<p class="wants"><b>Wants:</b> ${esc(f.wants)}</p>` : ''}${f.rules ? `<ul>${f.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      ${n ? `<p class="small" style="margin:12px 0 0"><a href="${SITE}bestiary.html#faction-${id}">${n} of them in the Bestiary →</a></p>` : ''}</article>`;
  }).join('');
} else $('#factions').remove();

// ---------------------------------------------------------------- found in the streets
if (R && R.LORE_SNIPPETS) {
  const rot = [-1.4, 0.9, -0.5, 1.6, -1, 0.4, 1.2, -1.8];
  $('#scraps').innerHTML = R.LORE_SNIPPETS.map((t, i) => `<p class="scrap reveal" style="--rot:${rot[i % rot.length]}deg">${esc(t)}</p>`).join('');
} else $('#found').remove();

// ---------------------------------------------------------------- Dispatch
{
  const inGame = Object.values(F.RADIO).flat(), extra = R && R.RADIO_EXTRA ? Object.values(R.RADIO_EXTRA).flat() : [];
  const all = [...inGame, ...extra.slice(0, 24)];
  const line = all.map((l) => `<span>◉ ${esc(l)}</span>`).join('');
  $('#ticker').innerHTML = `<div class="tk" style="--dur:${Math.round(all.length * 7)}s">${line}${line}</div>`;
  const G = { start: 'Drop-in', gear: 'Gear secured', allGears: 'All six', min6: 'Six minutes', min12: 'Twelve minutes', boss: 'The Count', survivor: 'Survivor', low: 'The siren', roof: 'The roof' };
  $('#radiolog').innerHTML = Object.entries(F.RADIO).slice(0, 8).map(([k, ls]) => `<div><div class="kicker" style="margin-bottom:6px">${esc(G[k] || k)}</div><div class="radio">${esc(ls[0].replace(/^Dispatch:\s*/, ''))}</div></div>`).join('')
    + (extra.length && !F.wired.roster ? `<p class="small muted" style="grid-column:1/-1;margin:0">The ticker above mixes what Dispatch says in the game with ${extra.length} more lines the writers have ready for it.</p>` : '');
}

observe(document);
function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
