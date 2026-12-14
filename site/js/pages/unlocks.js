// UNLOCKABLES: the scrip formula from game.js results(), pack price/size from ui.js, pack cards from data.js, 666 Mode rules
// from main.js and its multipliers from game.js, SKINS from data.js, the fashion archive from cosmetics.js. Reads the save.
import { boot, $, $$, esc, observe, SITE, ROOT } from '../shell.js';
import { facts, money, num, readSave, exists } from '../facts.js';

boot('unlocks');
const F = await facts(), P = F.pace, S = P.scrip, save = readSave();
const pack = F.CARDS.filter((c) => c.pack), have = new Set((save && save.unlocked) || []);
const ICON = (id) => `${ROOT}game/assets/icons/cards/${id}.png`;
const GLYPH = { combat: '✚', mobility: '➤', loadout: '▣', duality: '♰', style: '★', gear: '⚙', evo: '☠' };

// ---------------------------------------------------------------- your save
{
  const got = pack.filter((c) => have.has(c.id)).length;
  $('#savebox').innerHTML = save && save.runs
    ? `<div class="mysave"><div><span class="k">Scrip</span><b>${num(save.scrip || 0)}</b></div><div><span class="k">Runs</span><b>${num(save.runs)}</b></div>
        <div><span class="k">Extractions</span><b>${num(save.wins || 0)}</b></div><div><span class="k">Best score</span><b>${num(save.best || 0)}</b></div>
        <div><span class="k">Pack cards</span><b>${got}/${pack.length}</b></div><div><span class="k">666 Mode</span><b class="${save.m666 ? 'red' : ''}">${save.m666 ? 'UNLOCKED' : 'LOCKED'}</b></div>
        ${save.hero ? `<div><span class="k">Last rider</span><b>${esc((F.CAST.find((c) => c.id === save.hero) || {}).nick || save.hero)}</b></div>` : ''}</div>`
    : `<div class="mysave"><div><span class="k">No save on this browser yet</span>Play a run, then come back: this page will show your scrip, your unlocked cards and whether the moon has turned red for you.</div>
        <a class="btn sm gold" href="../game/index.html">Play <span class="tri"></span></a></div>`;
}

// ---------------------------------------------------------------- scrip
{
  $('#scripnote').innerHTML = `At the end of every run, extracted or not, the game pays out:
    <b>one scrip per ${num(S.score)} points</b>, <b>${S.kill} per kill</b>, <b>${S.win}</b> for extracting and <b>${S.saved}</b> for every survivor on the roof with you. In 666 Mode the whole thing is <b>×${S.m666}</b>.`;
  const bot = await fetch(SITE + 'data/bot.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const d = { score: bot && bot.medianScore ? Math.round(bot.medianScore / 1000) * 1000 : 150000, kills: bot && bot.medianKills ? Math.round(bot.medianKills / 10) * 10 : 900, won: true, saved: 2, m666: false };
  $('#calc').innerHTML = `<label>Score<input type="number" id="c-score" min="0" step="1000" value="${d.score}"></label><label>Kills<input type="number" id="c-kills" min="0" step="10" value="${d.kills}"></label>
    <label>Survivors saved<input type="number" id="c-saved" min="0" max="6" step="1" value="${d.saved}"></label>
    <div style="display:grid;gap:8px;align-content:end"><label class="chk"><input type="checkbox" id="c-won" checked> Extracted</label><label class="chk"><input type="checkbox" id="c-666"> 666 Mode</label></div>`;
  const calc = () => {
    const sc = +$('#c-score').value || 0, k = +$('#c-kills').value || 0, won = $('#c-won').checked, sv = won ? +$('#c-saved').value || 0 : 0, m = $('#c-666').checked;
    const base = Math.round(sc / S.score + k * S.kill + (won ? S.win : 0) + sv * S.saved), tot = base * (m ? S.m666 : 1);
    $('#calcout').innerHTML = `<div class="big">${num(tot)}<small>scrip</small></div><div><div class="eq">round(${num(sc)}/${S.score} + ${num(k)}×${S.kill}${won ? ` + ${S.win}` : ''}${sv ? ` + ${sv}×${S.saved}` : ''})${m ? ` × ${S.m666}` : ''}</div>
      <div class="small" style="margin-top:6px">= <b class="gold">${(tot / P.packCost).toFixed(1)}</b> booster packs</div></div>`;
  };
  $('#calc').addEventListener('input', calc); calc();
}

// ---------------------------------------------------------------- packs
{
  const left = pack.filter((c) => !have.has(c.id)).length, packsLeft = Math.ceil(left / P.packSize);
  $('#packh').textContent = `${num(P.packCost)} scrip, ${P.packSize} cards`;
  $('#packnote').innerHTML = `Open packs from the title screen. Each one unlocks ${P.packSize} cards you don't have yet, permanently: they're shuffled into the deck for every run after.
    There are <b>${pack.length}</b> pack-only cards, so the whole set takes <b>${Math.ceil(pack.length / P.packSize)}</b> packs (${num(Math.ceil(pack.length / P.packSize) * P.packCost)} scrip).
    ${save ? (left ? `You have ${pack.length - left}; <b>${packsLeft}</b> more pack${packsLeft > 1 ? 's' : ''} (${num(packsLeft * P.packCost)} scrip) finishes it.` : '<b class="cyan">You have every one.</b>') : ''}`;
  $('#packcards').innerHTML = pack.map((c) => `<a class="pcard r${c.rar}${c.cat === 'evo' ? ' evo' : ''}${have.has(c.id) ? '' : ' locked'}" style="--cat:${F.CATS[c.cat].col};text-decoration:none" href="${SITE}arsenal.html#card-${c.id}">
    <span class="band">${F.CATS[c.cat].name}</span><span class="glyph"><img src="${ICON(c.id)}" alt="" width="80" height="80" loading="lazy" onerror="this.replaceWith(document.createTextNode('${GLYPH[c.cat]}'))"></span>
    <span class="cname">${esc(c.name)}</span><span class="rar">${F.RARITY[c.rar]}</span><span class="desc">${esc(c.desc)}</span>
    <span class="flags"><span class="${have.has(c.id) ? 'owned' : ''}">${have.has(c.id) ? 'UNLOCKED' : 'PACK'}</span></span></a>`).join('');
}

// ---------------------------------------------------------------- 666 Mode
{
  const M = P.m666, locked = F.CAST.filter((c) => c.weapon !== 'pistol');
  const rows = [['The dead spawn', `×${M.spawn}`], ['On screen at once', `×${M.cap}`], ['Their health', `×${M.hp}`], ['Their speed', `×${M.speed}`], ['Their bites', `×${M.bite}`],
    ['Your damage', `×${M.dmg}`], ['Cash per kill', `×${M.cash}`], ['XP', `×${M.xp}`], ['Scrip at the end', `×${S.m666}`]];
  const st = save && save.m666;
  $('#m666box').innerHTML = `<div class="kicker" style="color:#ff6a6a">The red moon</div><h3>666 Mode</h3>
    <div class="split" style="align-items:start"><div>
      <p class="lede">Extract with <b>only the ${esc(F.WEAPONS.pistol.name)}</b> and <b>zero redraws</b>. That's it. No box guns, no gun cards, no second chances on a bad hand. Do it once and a new toggle appears on the title screen, and the moon over Atlanta turns red.</p>
      ${locked.length ? `<p class="small muted">${locked.map((c) => esc(c.nick)).join(', ')} start${locked.length === 1 ? 's' : ''} with a different gun, so ${locked.length === 1 ? 'that rider' : 'they'} can't unlock it.</p>` : ''}
      <p><span class="status ${st ? 'on' : 'off'}">${st ? '● Unlocked on this browser' : save ? '○ Not yet on this browser' : '○ No save on this browser'}</span></p></div>
      <table aria-label="What 666 Mode changes"><tbody>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---------------------------------------------------------------- fits
{
  const SK = F.SKINS || [];
  $('#skins').innerHTML = SK.map((k) => `<div class="panel cut reveal"><div class="kicker">${k.mode ? 'Fit' : 'Default'}</div><h3>${esc(k.name.replace(' (default)', ''))}</h3>
    <p>${esc(k.desc || 'What the riders wore to work.')}</p><p class="small muted" style="margin:0">Change it with the FIT button on the title screen. <a href="${SITE}crew.html#riders">Try it on the crew →</a></p></div>`).join('');
  const C = F.cos;
  if (!C || !C.COLLECTIONS) { $('#collhead').remove(); $('#collnote').remove(); $('#colls').remove(); }
  else {
    const museum = ROOT + 'studio/museum/index.html', hasMuseum = await exists(museum);
    const prices = C.FITS.map((f) => f.price).filter(Boolean);
    $('#collnote').innerHTML = `${F.wired.cosmetics ? '' : '<b>Not in the game yet.</b> '}The studio's fashion team is building an archive of <b>${C.FITS.length}</b> fits across ${C.COLLECTIONS.length} collections, priced in scrip (${num(Math.min(...prices))} to ${num(Math.max(...prices))}).
      ${hasMuseum ? `Walk through it in the <a href="${museum}">fashion museum</a>.` : ''}`;
    if (F.wired.cosmetics) $('#collhead .lorebadge').remove();
    $('#colls').innerHTML = C.COLLECTIONS.map((col) => {
      const fits = C.FITS.filter((f) => f.collection === col.name), by = [0, 0, 0, 0]; fits.forEach((f) => by[f.rarity || 0]++);
      return `<div class="coll reveal"><b>${esc(col.name)}</b><p>${esc(col.subtitle || '')}</p><div class="rarbar" aria-label="${by.map((n, i) => `${n} ${C.RARITY[i]}`).join(', ')}">${by.map((n, i) => (n ? `<i style="flex:${n};background:${C.RARITY_COLOR[i]}"></i>` : '')).join('')}</div>
        <p class="small" style="margin:6px 0 0">${fits.length} fits · ${by.map((n, i) => (n ? `${n} ${C.RARITY[i]}` : '')).filter(Boolean).join(' · ')}</p></div>`;
    }).join('');
  }
}

observe(document);
