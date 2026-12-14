// The 48 (game/src/roster.js): portrait cards and a file dialog, shared by the Crew and Bestiary pages.
// Honest labels: roster.js is the story bible. Until a game module imports it, nothing here is called "in the game";
// a 3D badge appears only for ids the character manifest actually lists.
import { esc, $, ROOT, SITE } from './shell.js';
import { portrait, DEAD } from './facts.js';
import { createViewer, charEntry } from './viewer.js';

export const ROLE = { crew: 'Band', survivor: 'Survivor', vendor: 'The Swap', enemy: 'The dead', elite: 'Elite', boss: 'Boss' };

export function whoCard(F, c, man = {}) {
  const fc = (F.roster.FACTIONS[c.faction] || {}).col || '#e0141e';
  return `<button class="whocard reveal" style="--fc:${fc}" data-who="${esc(c.id)}" id="who-${esc(c.id)}" aria-haspopup="dialog">
    <span class="pic"><img src="${portrait(F, c.id, 'f')}" alt="" loading="lazy" width="300" height="400" onerror="this.style.visibility='hidden'"></span>
    <span class="tag rl">${esc(ROLE[c.role] || c.role)}</span>${man[c.id] ? '<span class="tag cyan has3d">3D</span>' : ''}
    <span class="meta"><span class="nk">${esc(c.nick || c.name)}</span><span class="nm">${esc(c.nick ? c.name : c.title)}</span></span></button>`;
}

let dlg = null, dview = null, dcanvas = null;
export function openWho(F, id, man = {}) {
  const c = F.roster.ROSTER_BY_ID[id]; if (!c) return;
  const fac = F.roster.FACTIONS[c.faction] || {}, fc = fac.col || '#e0141e';
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.className = 'whodlg'; document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('.x')) dlg.close(); });
    dlg.addEventListener('close', () => { if (location.hash.startsWith('#who-')) history.replaceState(null, '', location.pathname + location.search); });
  }
  const has3d = !!man[c.id];
  dlg.innerHTML = `<div class="panel cut" style="border-top:4px solid ${fc}">
    <button class="x" aria-label="Close">×</button>
    <div>${has3d ? `<div class="viewer" data-slot><span class="vlabel">LIVE · DZ ENGINE</span></div>` : ''}
      <div class="views"${has3d ? ' style="margin-top:6px"' : ''}>${['f', 's', 'b'].map((v) => `<img src="${portrait(F, c.id, v)}" alt="${esc(c.nick || c.name)}, ${{ f: 'front', s: 'side', b: 'back' }[v]}" loading="lazy" onerror="this.remove()">`).join('')}</div></div>
    <div>
      <div class="kicker" style="color:${fc}">${esc(fac.name || c.faction)}</div>
      <h3 style="font-size:44px;margin-bottom:2px">${esc(c.nick || c.name)}</h3>
      <p class="muted" style="margin:0 0 12px">${c.nick ? esc(c.name) + ' · ' : ''}${esc(c.title)}${c.district ? ' · ' + esc(c.district) : ''}</p>
      <div class="tags" style="margin-bottom:14px"><span class="tag">${esc(ROLE[c.role] || c.role)}</span>${c.enemyKind && DEAD[c.enemyKind] ? `<span class="tag red">${esc(DEAD[c.enemyKind].name)}</span>` : ''}
        <span class="lorebadge">Story bible</span>${has3d ? '<span class="livebadge">3D model built</span>' : ''}</div>
      <p>${esc(c.bio)}</p>
      ${c.perk ? `<p class="small"><b class="gold">Perk idea:</b> ${esc(c.perk)}</p>` : ''}${c.hook ? `<p class="small"><b class="gold">In the night:</b> ${esc(c.hook)}</p>` : ''}
      ${c.barks && c.barks.length ? `<div class="barks">${c.barks.slice(0, 4).map((b) => `<blockquote class="bark">${esc(b)}</blockquote>`).join('')}</div>` : ''}
    </div></div>`;
  dlg.showModal();
  if (has3d) {
    // one extra WebGL context for the dialog: a single canvas, made once and moved into each file that has a model
    if (!dcanvas) { dcanvas = document.createElement('canvas'); dview = createViewer(dcanvas, { auto: true }); }
    dcanvas.setAttribute('aria-label', `${c.nick || c.name}, rendered live by the game's engine`);
    dlg.querySelector('[data-slot]').prepend(dcanvas);
    dview.show([charEntry(c.id, man[c.id])], { spin: 0.6 }); dview.start();
  }
  history.replaceState(null, '', '#who-' + c.id);
}

// wire clicks + deep links (#who-<id>) on a container
export function wireWho(F, root, man) {
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-who]'); if (b) openWho(F, b.dataset.who, man); });
  const m = location.hash.match(/^#who-(.+)$/); if (m && F.roster.ROSTER_BY_ID[m[1]]) openWho(F, m[1], man);
}

export const bestiaryLink = (id) => `${SITE}bestiary.html#who-${id}`;
export { ROOT };
