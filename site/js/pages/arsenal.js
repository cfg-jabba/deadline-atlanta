// ARSENAL & PERKS: WEAPONS, CARDS, CATS, RARITY, MACHINES from data.js; the draw weights from game.js; card art from the
// arsenal team (game/assets/icons/cards/<id>.png) with the game's own category glyph as the fallback.
import { boot, $, $$, esc, observe, SITE, ROOT } from '../shell.js';
import { facts, money, num, statDiff, fmtDiff, statLabel, weaponMath, readSave, DATA } from '../facts.js';
import { createViewer, prop } from '../viewer.js';

boot('arsenal');
const F = await facts(), P = F.pace, W = F.WEAPONS, CARDS = F.CARDS, CARD = F.CARD, CATS = F.CATS, RAR = F.RARITY, save = readSave();
const owned = new Set((save && save.unlocked) || []);
const ICON = (id) => `${ROOT}game/assets/icons/cards/${id}.png`;
const CAT_GLYPH = { combat: '✚', mobility: '➤', loadout: '▣', duality: '♰', style: '★', gear: '⚙', evo: '☠' };
const s2 = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2).replace(/0$/, ''));
const rgb = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;

// ---------------------------------------------------------------- guns
const wcard = Object.fromEntries(CARDS.filter((c) => c.weapon).map((c) => [c.weapon, c]));
const starters = (w) => F.CAST.filter((c) => c.weapon === w);
const boxN = (w) => F.BOX_POOL.filter((x) => x === w).length;
const WK = Object.keys(W), WM = Object.fromEntries(WK.map((k) => [k, weaponMath(W[k])]));
const maxB = Math.max(...WK.map((k) => WM[k].burst)), maxS = Math.max(...WK.map((k) => WM[k].sustained));
const extras = (w) => [w.pellets > 1 && `${w.pellets} pellets`, w.pierce && `Pierces ${w.pierce}`, w.knock && `Knockback ×${w.knock}`, w.slow && `Slows you to ${Math.round(w.slow * 100)}%`,
  w.vamp && `×${w.vamp} vs vampires`, w.boom && `${w.boom} m blast`, w.wonder && 'Wonder weapon'].filter(Boolean);
$('#wgrid').innerHTML = WK.map((k) => {
  const w = W[k], m = WM[k], st = starters(k), c = wcard[k], bn = boxN(k);
  const src = [st.length && `<span class="tag">${st.length === F.CAST.length - 1 || st.length > 3 ? `${st.length} riders start with it` : st.map((x) => esc(x.nick)).join(', ')}</span>`,
    c && `<a class="tag ${c.pack ? 'gold' : ''}" href="#card-${c.id}">${RAR[c.rar]} card${c.pack ? ' · pack' : ''}</a>`, bn && `<span class="tag red">Box ${bn}/${F.BOX_POOL.length}</span>`].filter(Boolean);
  return `<article class="wcard reveal${w.wonder ? ' wonder' : ''}" id="w-${k}" style="border-top:3px solid ${rgb(w.col)}">
    <div class="src">${src.join('')}</div><h4>${esc(w.name)}</h4>
    <div class="spec"><div><b>${w.pellets > 1 ? `${w.pellets}×${w.dmg}` : w.dmg}</b><span>Damage</span></div><div><b>${w.rate}</b><span>Shots/s</span></div><div><b>${w.mag}</b><span>Mag</span></div><div><b>${w.reload}s</b><span>Reload</span></div></div>
    ${extras(w).length ? `<div class="tags" style="margin-bottom:8px">${extras(w).map((x) => `<span class="tag ghost">${x}</span>`).join('')}</div>` : ''}
    <div class="dps"><span class="lab">Burst DPS</span><div class="bar"><i style="width:${(m.burst / maxB) * 100}%"></i></div><span class="val">${Math.round(m.burst)}</span></div>
    <div class="dps"><span class="lab">Sustained</span><div class="bar"><i class="up" style="width:${(m.sustained / maxS) * 100}%"></i></div><span class="val">${Math.round(m.sustained)}</span></div>
    <p class="small muted" style="margin:8px 0 0">Empties in ${m.emptyT.toFixed(1)} s.</p>
    <button class="btn sm ghost view3d" data-w="${k}">View in 3D</button></article>`;
}).join('');
{
  const st = $('#wstage'), v = createViewer($('canvas', st), { onState: (s) => st.classList.toggle('nogl', s === 'nogl') });
  const has = await Promise.all(WK.map((k) => v.has(`${ROOT}game/assets/models/weapons/${k}_display.dzm`)));
  const live = WK.filter((_, i) => has[i]);
  if (!live.length) st.remove();
  else {
    $$('.view3d').forEach((b) => { if (!live.includes(b.dataset.w)) b.remove(); });
    const show = (k, scroll) => { v.show([prop(k, `weapons/${k}_display.dzm`, 1.9)], { spin: 0.5 }); $$('.view3d').forEach((b) => b.classList.toggle('on', b.dataset.w === k)); if (scroll) st.scrollIntoView({ block: 'center' }); };
    $('#wgrid').addEventListener('click', (e) => { const b = e.target.closest('.view3d'); if (b) show(b.dataset.w, true); });
    show(live.includes('sungun') ? 'sungun' : live[0]);
    if (!v.live && matchMedia('(pointer: coarse)').matches) {
      const w = document.createElement('div'); w.className = 'vstart'; w.innerHTML = '<button class="btn sm">Render live <span class="tri"></span></button>'; st.append(w);
      w.querySelector('button').addEventListener('click', () => { if (v.start()) w.remove(); });
    }
  }
}

// ---------------------------------------------------------------- cards
const feeds = {}; for (const c of CARDS) if (c.req) for (const k of Object.keys(c.req)) (feeds[k] = feeds[k] || []).push(c.id);
function pcard(c, { tag = 'button', lvl } = {}) {
  const flags = [c.pack && `<span class="${owned.has(c.id) ? 'owned' : ''}">${owned.has(c.id) ? 'UNLOCKED' : 'PACK'}</span>`, feeds[c.id] && '<span>EVO</span>'].filter(Boolean);
  return `<${tag} class="pcard r${c.rar}${c.cat === 'evo' ? ' evo' : ''}${c.pack && !owned.has(c.id) ? ' locked' : ''}" style="--cat:${CATS[c.cat].col}" ${tag === 'button' ? `data-c="${c.id}" aria-label="${esc(c.name)}, ${RAR[c.rar]} ${CATS[c.cat].name}"` : ''} id="${tag === 'button' ? 'card-' + c.id : ''}">
    <span class="band">${CATS[c.cat].name}</span><span class="glyph"><img src="${ICON(c.id)}" alt="" width="80" height="80" loading="lazy" onerror="this.replaceWith(document.createTextNode('${CAT_GLYPH[c.cat]}'))"></span>
    <span class="cname">${esc(c.name)}</span><span class="rar">${RAR[c.rar]}${c.max > 1 ? ` · MAX LV ${c.max}` : ''}${lvl ? ` · LV ${lvl}` : ''}</span><span class="desc">${esc(c.desc)}</span>
    ${flags.length ? `<span class="flags">${flags.join('')}</span>` : ''}</${tag}>`;
}
const state = { cat: 'all', rar: -1, pack: false, q: '' };
const catKeys = Object.keys(CATS);
$('#cardcount').textContent = `${CARDS.length} cards`;
$('#filters').innerHTML = `<button class="chip" data-cat="all" aria-pressed="true">All <span class="n">${CARDS.length}</span></button>
  ${catKeys.map((k) => `<button class="chip" data-cat="${k}" style="--chip:${CATS[k].col}" aria-pressed="false">${esc(CATS[k].name)} <span class="n">${CARDS.filter((c) => c.cat === k).length}</span></button>`).join('')}
  <span style="width:12px"></span>${RAR.map((r, i) => `<button class="chip" data-rar="${i}" style="--chip:${['#bbb', '#3d8bff', '#b13dff', '#ffcc33'][i]}" aria-pressed="false">${r}</button>`).join('')}
  <button class="chip" data-pack style="--chip:var(--gold)" aria-pressed="false">Booster pack <span class="n">${CARDS.filter((c) => c.pack).length}</span></button>
  <input type="search" id="cq" placeholder="Search cards" aria-label="Search cards" style="background:#120606;color:#fff;border:1px solid #3a1414;padding:8px 10px;font:15px var(--text);min-width:180px">`;
function drawCards() {
  const q = state.q.toLowerCase();
  const list = CARDS.filter((c) => (state.cat === 'all' || c.cat === state.cat) && (state.rar < 0 || c.rar === state.rar) && (!state.pack || c.pack) && (!q || (c.name + ' ' + c.desc).toLowerCase().includes(q)));
  $('#cardgrid').innerHTML = list.length ? list.map((c) => pcard(c)).join('') : '<p class="muted">No cards match. Loosen the filters.</p>';
}
$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('.chip'); if (!b) return;
  if (b.dataset.cat) { state.cat = b.dataset.cat; $$('#filters [data-cat]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }
  if (b.dataset.rar != null) { const r = +b.dataset.rar; state.rar = state.rar === r ? -1 : r; $$('#filters [data-rar]').forEach((x) => x.setAttribute('aria-pressed', +x.dataset.rar === state.rar)); }
  if (b.hasAttribute('data-pack')) { state.pack = !state.pack; b.setAttribute('aria-pressed', state.pack); }
  drawCards();
});
$('#cq').addEventListener('input', (e) => { state.q = e.target.value; drawCards(); });
drawCards();

// card detail
const dlg = $('#carddlg');
dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('.x')) dlg.close(); const a = e.target.closest('[data-c]'); if (a && dlg.contains(a)) { e.preventDefault(); openCard(a.dataset.c); } });
dlg.addEventListener('close', () => { if (location.hash.startsWith('#card-')) history.replaceState(null, '', location.pathname + location.search); });
function openCard(id) {
  const c = CARD[id]; if (!c) return;
  const lv = Array.from({ length: c.max }, (_, i) => statDiff(c.mod, i + 1));
  const keys = [...new Set(lv.flat().map((d) => d.k))];
  const odds = drawOdds(0)[c.rar], same = CARDS.filter((x) => x.rar === c.rar && !x.req && (!x.pack || owned.has(x.id))).length;
  const extra = [c.heal && `Heals ${c.heal} when taken`, c.redraws && `+${c.redraws} redraws`, c.gear && 'Only dealt while a gear is still hidden', c.weapon && `Swaps your gun to the <a href="#w-${c.weapon}">${esc(W[c.weapon].name)}</a> (replaces other gun cards)`].filter(Boolean);
  dlg.innerHTML = `<div class="panel cut"><button class="x" aria-label="Close">×</button><div>${pcard(c, { tag: 'div' })}</div><div>
    <div class="kicker" style="color:${CATS[c.cat].col}">${CATS[c.cat].name} · ${RAR[c.rar]}</div><h3 id="cd-title" style="font-size:40px">${esc(c.name)}</h3><p>${esc(c.desc)}</p>
    ${keys.length ? `<table><thead><tr><th>Level</th>${keys.map((k) => `<th>${esc(statLabel(k))}</th>`).join('')}</tr></thead><tbody>${lv.map((d, i) => `<tr><td>${i + 1}</td>${keys.map((k) => { const x = d.find((q) => q.k === k); return `<td>${x ? esc(fmtDiff(x)) : '—'}</td>`; }).join('')}</tr>`).join('')}</tbody></table>`
      : '<p class="small muted">Its effect lives in the run itself, not the stat sheet.</p>'}
    ${extra.length ? `<ul class="rules" style="margin-top:12px">${extra.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
    ${c.req ? `<p style="margin-top:12px"><b>Recipe:</b> ${Object.entries(c.req).map(([k, l]) => `<a href="#card-${k}" data-c="${k}">${esc(CARD[k].name)}</a> level ${l}`).join(' + ')}</p>` : ''}
    ${feeds[c.id] ? `<p style="margin-top:12px"><b>Feeds:</b> ${feeds[c.id].map((k) => `<a href="#card-${k}" data-c="${k}">${esc(CARD[k].name)}</a>`).join(', ')}</p>` : ''}
    <p class="small muted" style="margin-top:12px">${c.req ? 'When its recipe is complete, it takes one of the three slots in your next draw.' : `${Math.round(odds * 100)}% of draws roll ${RAR[c.rar]} (at luck 0); this is one of ${same} ${RAR[c.rar].toLowerCase()} cards in a fresh deck.`}
      ${c.pack ? (owned.has(c.id) ? ' <span class="cyan">Unlocked on this browser.</span>' : ' <span class="gold">Locked: opens from a booster pack.</span>') : ''}</p>
    </div></div>`;
  if (!dlg.open) dlg.showModal();
  history.replaceState(null, '', '#card-' + id);
}
$('#cardgrid').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) openCard(b.dataset.c); });
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#card-"]'); if (a && !dlg.contains(a)) { e.preventDefault(); openCard(a.getAttribute('href').slice(6)); } });
{ const m = location.hash.match(/^#card-(\w+)$/); if (m && CARD[m[1]]) { $('#cards').scrollIntoView(); openCard(m[1]); } }

// ---------------------------------------------------------------- evolutions
const ing = (k, l) => { const c = CARD[k]; return `<button class="ing" style="--cat:${CATS[c.cat].col}" data-c="${k}"><img src="${ICON(k)}" alt="" loading="lazy" onerror="this.remove()"><span><b>${esc(c.name)}</b><small>${c.weapon ? 'or holding the gun' : `level ${l} of ${c.max}`}</small></span></button>`; };
$('#evos').innerHTML = CARDS.filter((c) => c.req).map((c) => {
  const r = Object.entries(c.req);
  return `<div class="recipe reveal" id="evo-${c.id}">${ing(...r[0])}<span class="op">+</span>${r[1] ? ing(...r[1]) : '<span></span>'}<span class="op">=</span>
    <button class="out" style="--cat:#ff2a6d" data-c="${c.id}"><img src="${ICON(c.id)}" alt="" loading="lazy" onerror="this.remove()"><span><b>${esc(c.name)}</b><small>${esc(c.desc)}</small></span></button></div>`;
}).join('');
$('#evos').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) openCard(b.dataset.c); });

// ---------------------------------------------------------------- draw odds (the game's weights)
function drawOdds(luck) { const w = P.draw.base.map((b, i) => b + P.draw.luck[i] * luck), t = w.reduce((a, b) => a + b, 0); return w.map((x) => x / t); }
{
  const lucky = CARDS.filter((c) => statDiff(c.mod, 1).some((d) => d.k === 'luck'));
  $('#oddsnote').innerHTML = `Each of the three cards rolls its rarity on its own, from weights the game sets: ${P.draw.base.join(' / ')} for common / rare / epic / legendary, and every point of luck adds ${P.draw.luck.slice(1).join(' / ')} to the top three.
    ${lucky.length ? `Luck comes from ${lucky.map((c) => `<a href="#card-${c.id}">${esc(c.name)}</a>`).join(', ')}.` : ''} Evolutions skip the roll entirely.`;
  const draw = () => {
    const l = +$('#luck').value, o = drawOdds(l); $('#luckv').textContent = l;
    $('#oddrows').innerHTML = RAR.map((r, i) => `<div class="oddrow"><span class="nm" style="color:${['#ddd', '#6ab0ff', '#d07dff', '#ffcc33'][i]}">${r}</span><div class="bar"><i style="width:${o[i] * 100}%;background:${['#888', '#3d8bff', '#b13dff', '#ffcc33'][i]}"></i></div><span class="p">${(o[i] * 100).toFixed(o[i] < 0.1 ? 1 : 0)}%</span></div>`).join('')
      + `<p class="small muted" style="margin:6px 0 0">Chance at least one of three cards is legendary: <b class="gold">${(100 * (1 - Math.pow(1 - o[3], 3))).toFixed(1)}%</b></p>`;
  };
  $('#luck').addEventListener('input', draw); draw();
}

// ---------------------------------------------------------------- build lab: the game's recompute(), in the game's order
{
  const lab = { rider: (save && save.hero) || F.CAST[0].id, gun: '', cards: {}, mach: {} };
  // restore from #lab=rider.gun.card:l,card:l.mach,mach
  const hm = location.hash.match(/^#lab=([\w.:,-]*)$/);
  if (hm) { const [r, g, c, m] = hm[1].split('.'); if (F.CAST.some((x) => x.id === r)) lab.rider = r; if (W[g]) lab.gun = g; (c || '').split(',').filter(Boolean).forEach((p) => { const [k, l] = p.split(':'); if (CARD[k] && !CARD[k].weapon) lab.cards[k] = Math.min(CARD[k].max, +l || 1); }); (m || '').split(',').filter((k) => F.MACHINES.some((x) => x.id === k)).forEach((k) => (lab.mach[k] = 1)); }
  const pickable = CARDS.filter((c) => !c.weapon);
  const root = $('#labroot');
  root.innerHTML = `<div>
      <div class="row"><label for="lb-r" class="small muted">Rider</label><select id="lb-r">${F.CAST.map((c) => `<option value="${c.id}">${esc(c.nick)} · ${esc(c.name)}</option>`).join('')}</select>
        <label for="lb-g" class="small muted">Gun</label><select id="lb-g"><option value="">Rider's own</option>${WK.map((k) => `<option value="${k}">${esc(W[k].name)}</option>`).join('')}</select></div>
      <p class="small muted" style="margin:0 0 6px">Cards: tap to add a level, shift-tap or right-click to take one off.</p>
      <div class="picks" id="lb-c">${pickable.map((c) => `<button class="pk" style="--cat:${CATS[c.cat].col}" data-k="${c.id}" title="${esc(c.desc)}">${esc(c.name)}<i></i></button>`).join('')}</div>
      <p class="small muted" style="margin:14px 0 6px">Machines</p>
      <div class="propsel" id="lb-m">${F.MACHINES.filter((m) => !m.revive).map((m) => `<button class="chip" data-m="${m.id}" aria-pressed="false">${esc(m.name)} <span class="n">${money(m.cost)}</span></button>`).join('')}</div>
      <div class="row" style="margin-top:16px"><button class="btn sm ghost" id="lb-x">Clear</button><button class="btn sm" id="lb-l">Copy link to this build</button><span class="small cyan" id="lb-ok" aria-live="polite"></span></div>
    </div><div class="out panel cut" id="lb-out"></div>`;
  $('#lb-r').value = lab.rider; $('#lb-g').value = lab.gun;
  const compute = () => {
    const cast = F.CAST.find((c) => c.id === lab.rider);
    const s = DATA.baseStats(); cast.mod(s);
    if (cast.weapon !== 'pistol') s.weapon = cast.weapon;
    for (const [id, l] of Object.entries(lab.cards)) if (l) CARD[id].mod(s, l);
    for (const id of Object.keys(lab.mach)) F.MACHINES.find((m) => m.id === id).mod(s);
    if (lab.gun) s.weapon = lab.gun;
    s.hpMax = Math.round(s.hpMax * s.hpMul);
    return s;
  };
  const draw = () => {
    const s = compute(), b = DATA.baseStats(), w = W[s.weapon];
    $$('#lb-c .pk').forEach((e) => { const l = lab.cards[e.dataset.k] || 0; e.dataset.l = l; e.querySelector('i').textContent = l ? `${l}/${CARD[e.dataset.k].max}` : ''; });
    $$('#lb-m .chip').forEach((e) => e.setAttribute('aria-pressed', !!lab.mach[e.dataset.m]));
    const shots = w.pellets + s.proj, per = w.dmg * s.dmg, rate = w.rate * s.rate, mag = Math.max(1, Math.round(w.mag * s.mag)), rl = w.reload * s.reload;
    const critF = 1 + Math.min(1, s.crit) * (s.critMul - 1), burst = per * shots * rate * critF, sus = (per * shots * critF * mag) / (mag / rate + rl);
    const keys = Object.keys(s).filter((k) => k !== 'weapon' && k !== 'hpMul' && s[k] !== b[k]);
    const spent = Object.keys(lab.mach).reduce((a, id) => a + F.MACHINES.find((m) => m.id === id).cost, 0);
    $('#lb-out').innerHTML = `<div class="kicker">${esc(F.CAST.find((c) => c.id === lab.rider).nick)} with the ${esc(w.name)}</div>
      <div class="figs" style="grid-template-columns:repeat(3,1fr);margin-bottom:18px"><div class="fig"><div class="figure" style="font-size:44px">${Math.round(burst)}<small>burst DPS</small></div></div>
        <div class="fig"><div class="figure" style="font-size:44px">${Math.round(sus)}<small>sustained</small></div></div><div class="fig"><div class="figure" style="font-size:44px">${s.hpMax}<small>max HP</small></div></div></div>
      <p class="small muted">${shots > 1 ? `${shots} bullets × ` : ''}${per.toFixed(1)} damage · ${rate.toFixed(1)} shots/s · ${mag} in the mag · ${rl.toFixed(2)} s reload · crits average ×${critF.toFixed(2)}${spent ? ` · ${money(spent)} of machines` : ''}</p>
      <div class="stats">${keys.length ? keys.map((k) => `<div class="statrow"><span class="lab">${esc(statLabel(k))}</span><span class="small">${typeof b[k] === 'number' ? s2(b[k]) + ' → ' : ''}</span><span class="val gold">${esc(fmtDiff({ k, from: b[k], to: s[k] }))}</span></div>`).join('') : '<p class="muted">The base messenger. Add something.</p>'}</div>
      <p class="small muted" style="margin:14px 0 0">Expected numbers before pierce, heat, taunts, Night Lord and elite bonuses. Cards that act on their own (drones, bats, mines) show as counts.</p>`;
  };
  root.addEventListener('change', (e) => { if (e.target.id === 'lb-r') lab.rider = e.target.value; if (e.target.id === 'lb-g') lab.gun = e.target.value; draw(); });
  const bump = (k, d) => { const c = CARD[k], l = (lab.cards[k] || 0) + d; lab.cards[k] = l > c.max ? 0 : Math.max(0, l); if (!lab.cards[k]) delete lab.cards[k]; draw(); };
  $('#lb-c').addEventListener('click', (e) => { const b = e.target.closest('.pk'); if (b) bump(b.dataset.k, e.shiftKey ? -1 : 1); });
  $('#lb-c').addEventListener('contextmenu', (e) => { const b = e.target.closest('.pk'); if (b) { e.preventDefault(); bump(b.dataset.k, -1); } });
  $('#lb-m').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; const k = b.dataset.m; if (lab.mach[k]) delete lab.mach[k]; else lab.mach[k] = 1; draw(); });
  $('#lb-x').addEventListener('click', () => { lab.cards = {}; lab.mach = {}; lab.gun = ''; $('#lb-g').value = ''; draw(); });
  $('#lb-l').addEventListener('click', async () => {
    const h = `#lab=${lab.rider}.${lab.gun}.${Object.entries(lab.cards).map(([k, l]) => `${k}:${l}`).join(',')}.${Object.keys(lab.mach).join(',')}`;
    history.replaceState(null, '', h);
    try { await navigator.clipboard.writeText(location.href); $('#lb-ok').textContent = 'Link copied.'; } catch (e) { $('#lb-ok').textContent = 'Link is in the address bar.'; }
  });
  draw();
  if (hm) $('#lab').scrollIntoView();
}

observe(document);
