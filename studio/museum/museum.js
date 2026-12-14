/* DEADLINE: ATLANTA · THE FASHION MUSEUM: gallery, filters, vitrine.
   Plates are drawn by plate.js as standalone SVG, turned into Blob images only when they near the viewport,
   a few per frame, so a weak laptop scrolls bitmaps instead of 200 live vector scenes. */
(() => {
  'use strict';
  const D = window.MUSEUM_DATA, FP = window.FitPlate;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const RAR = ['Street', 'Archive', 'Grail', 'Relic'];
  const RCOL = ['#b8b0a8', '#3d8bff', '#b13dff', '#ffcc33'];
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const fmt = (n) => n.toLocaleString('en-US');
  const hex = FP.hex;

  // ------------------------------------------------------------ colour families for the filter
  const FAM = [
    ['black', '#111'], ['grey', '#777'], ['white', '#eee'], ['red', '#c4141c'], ['brown', '#6b4423'], ['orange', '#e07020'],
    ['yellow', '#e2c21f'], ['green', '#4f7d2a'], ['blue', '#2a5ab0'], ['purple', '#6e2aa6'], ['pink', '#e060a0'],
  ];
  function hsl(c) {
    const [r, g, b] = c, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
    if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
    return [h, s, l];
  }
  function family(c) {
    const [h, s, l] = hsl(c);
    if (l < 0.13) return 'black';
    if (s < 0.16 || (l < 0.2 && s < 0.35)) return l > 0.78 ? 'white' : l > 0.24 ? 'grey' : 'black';
    if (l > 0.86) return 'white';
    if (h < 14 || h >= 340) return l > 0.7 ? 'pink' : 'red';
    if (h < 48) return (l < 0.45 || s < 0.45) ? 'brown' : h < 38 ? 'orange' : 'yellow';
    if (h < 68) return l < 0.35 ? 'brown' : 'yellow';
    if (h < 170) return 'green';
    if (h < 255) return 'blue';
    if (h < 295) return 'purple';
    return 'pink';
  }

  // ------------------------------------------------------------ data prep
  const wings = D.wings;
  const fits = D.fits.map((f, i) => {
    const fams = new Set([f.outer, f.top, f.bottom].filter(Boolean).map(family));
    const L = f.layers || {};
    const text = [f.name, f.collection, f.story, f.finish, L.top, L.outer, L.bottom, L.shoes, L.accessories, (f.accessories || []).join(' '), f.pattern].join(' ').toLowerCase();
    return Object.assign({}, f, { no: i + 1, fams, text });
  });
  const byId = Object.fromEntries(fits.map((f) => [f.id, f]));
  const catNo = (f) => 'No. ' + String(f.no).padStart(3, '0');

  // ------------------------------------------------------------ favourites + visitor counter (localStorage)
  const LS = (() => { try { const k = '__t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch (e) { return null; } })();
  const favs = new Set(LS ? JSON.parse(LS.getItem('dl_museum_rack') || '[]') : []);
  const saveFavs = () => { if (LS) LS.setItem('dl_museum_rack', JSON.stringify([...favs])); };
  let visitor = 665;
  if (LS) { visitor = (parseInt(LS.getItem('dl_museum_visits') || '665', 10) || 665) + 1; LS.setItem('dl_museum_visits', String(visitor)); }

  // ------------------------------------------------------------ plate images (lazy, batched)
  const urls = {};
  function plateURL(f) {
    if (!urls[f.id]) urls[f.id] = URL.createObjectURL(new Blob([FP.fitSVG(f)], { type: 'image/svg+xml' }));
    return urls[f.id];
  }
  const queue = [];
  let pumping = false;
  function pump() {
    pumping = true;
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < 10) {
      const img = queue.pop(); // newest first: what just scrolled into view draws before what scrolled past
      if (!img.getAttribute('src')) { try { img.src = plateURL(byId[img.dataset.id]); } catch (err) { console.error('plate failed', img.dataset.id, err); } }
    }
    if (queue.length) setTimeout(pump, 16); else pumping = false; // timers keep working where rAF is throttled
  }
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) { queue.push(e.target); io.unobserve(e.target); }
    if (queue.length && !pumping) setTimeout(pump, 0);
  }, { rootMargin: '700px 0px' }) : null;
  function lazy(img) { if (io) io.observe(img); else { queue.push(img); if (!pumping) setTimeout(pump, 0); } }

  // ------------------------------------------------------------ exhibit card
  function card(f) {
    const a = el('article', 'ex r' + f.rarity);
    a.dataset.id = f.id; a.tabIndex = 0;
    a.setAttribute('aria-label', `${f.name}, ${f.collection}, ${RAR[f.rarity]}`);
    a.innerHTML = `<div class="lamp"></div><div class="frame"><div class="canvas"><img alt="${esc(f.name)} on a dress form" decoding="async" data-id="${f.id}"></div>${f.rarity === 3 ? '<span class="ribbon">RELIC</span>' : ''}</div>
<div class="plaque"><span class="no">${catNo(f)} · ${esc(f.collection)}</span><h4>${esc(f.name)}</h4><span class="meta"><i class="gem" style="--gc:${RCOL[f.rarity]}"></i>${RAR[f.rarity]} · ${fmt(f.price)} scrip</span></div>
<button class="fav${favs.has(f.id) ? ' on' : ''}" title="Add to my rack" aria-label="Add to my rack">&#9829;</button>`;
    lazy($('img', a));
    return a;
  }

  // ------------------------------------------------------------ hero: skyline, stats, tonight's relic
  // Atlanta at 3AM: a downtown/midtown cluster (low at the edges, tall in the middle), three landmark
  // silhouettes (a glass cylinder, a gothic gable, and the game's own PEACHTREE SPIRE with its red beacon),
  // the Downtown Connector's light streak, and a ragged line of Georgia pines in front of it all.
  function skyline() {
    const svg = $('#skyline'); const R = mulberry(77); let x = 0, d = '', win = '';
    const lit = (bx, by, bw, bh, n) => { for (let i = 0; i < n; i++) if (R() < 0.55) win += `<rect x="${(bx + 3 + R() * (bw - 8)).toFixed(0)}" y="${(by + 8 + R() * (bh - 22)).toFixed(0)}" width="3" height="4" fill="${R() < 0.8 ? '#ff7a1a' : '#ffd27a'}" opacity="${(0.4 + R() * 0.6).toFixed(2)}"/>`; };
    while (x < 1600) {
      const centre = 1 - Math.min(1, Math.abs(x - 1180) / 760); // the core sits right of centre, around the relic frame and the Spire
      const w = 24 + R() * 60, h = 26 + (R() * R() * 100 + 30) * (0.35 + centre);
      const top = 190 - h; d += `M${x.toFixed(0)},190V${top.toFixed(0)}H${(x + w).toFixed(0)}V190Z`;
      if (R() < 0.25) d += `M${(x + w * 0.3).toFixed(0)},${top.toFixed(0)}v-10h${(w * 0.25).toFixed(0)}v10z`;
      lit(x, top, w, h, 6); x += w + R() * 6;
    }
    // glass cylinder hotel tower with its crown ring
    d += 'M862,190V58a16,6 0 0 1 32,0V190Z M858,58h40v-8h-40z M872,50v-10h12v10z';
    lit(864, 60, 28, 120, 10);
    // gothic gable tower
    d += 'M1518,190V70l22,-34l22,34V190Z M1536,36v-14h8v14z';
    lit(1520, 72, 40, 110, 9);
    // PEACHTREE SPIRE: tallest in the city, stepped shaft, pyramid crown, needle
    d += 'M1392,190V44h52V190Z M1398,44V30h40v14z M1404,30l14,-22l14,22z M1417,8V-6h2V8z';
    lit(1394, 46, 48, 140, 16);
    // the Connector: a raised highway deck with head- and tail-light streaks
    let road = '<path d="M0,171 Q800,160 1600,173" stroke="#0b0406" stroke-width="7" fill="none"/>';
    for (let i = 0; i < 46; i++) { const t = R(), px = t * 1600, py = 171 + (Math.sin(t * Math.PI) * -9) - 1.5 + (R() < 0.5 ? 0 : 3); road += `<rect x="${px.toFixed(0)}" y="${py.toFixed(1)}" width="${(6 + R() * 14).toFixed(0)}" height="1.4" fill="${R() < 0.5 ? '#ff2a2a' : '#ffe6b0'}" opacity="${(0.35 + R() * 0.5).toFixed(2)}"/>`; }
    // Georgia pines along the bottom
    let pines = ''; let px = -10;
    while (px < 1610) { const ph = 18 + R() * 34, pw = 7 + R() * 8; pines += `M${px.toFixed(0)},190l${(pw / 2).toFixed(1)},${(-ph).toFixed(0)}l${(pw / 2).toFixed(1)},${ph.toFixed(0)}z`; px += pw * (0.55 + R() * 0.7); }
    svg.innerHTML = `<path d="${d}" fill="#050203"/>${win}${road}<circle cx="1418" cy="-4" r="2.6" fill="#ff1a1a"><animate attributeName="opacity" values="1;.15;1" dur="2.4s" repeatCount="indefinite"/></circle><path d="${pines}" fill="#020101"/>`;
  }
  function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function stats() {
    const relics = fits.filter((f) => f.rarity === 3).length;
    const value = fits.reduce((s, f) => s + f.price, 0);
    const mats = {}; fits.forEach((f) => Object.values(f.mat || {}).forEach((m) => { if (m) mats[m] = (mats[m] || 0) + 1; }));
    const topMat = Object.entries(mats).sort((a, b) => b[1] - a[1])[0].map((v, i) => (i ? v : String(v).replace(/_/g, ' ').toUpperCase()));
    const accs = new Set(); fits.forEach((f) => (f.accessories || []).forEach((x) => accs.add(x)));
    $('#stats').innerHTML = [[fits.length, 'works'], [wings.length, 'rooms'], [relics, 'relics'], [fmt(value), 'scrip insured'], [accs.size, 'kinds of kit'], [topMat[0], 'most-worn fabric'], ['<i id="forged-n">0</i>', 'models forged']]
      .map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');
    const relicsAll = fits.filter((f) => f.rarity === 3);
    const night = Math.floor(Date.now() / 864e5);
    const f = relicsAll[night % relicsAll.length];
    const spot = $('#spot');
    spot.innerHTML = `<h3>TONIGHT'S RELIC</h3><div class="ex r3" data-id="${f.id}"><div class="lamp"></div><div class="frame"><div class="canvas"><img alt="${esc(f.name)}" src="${plateURL(f)}"></div><span class="ribbon">RELIC</span></div>
<div class="plaque"><span class="no">${catNo(f)} · ${esc(f.collection)}</span><h4>${esc(f.name)}</h4><span class="meta"><i class="gem" style="--gc:${RCOL[3]}"></i>Relic · ${fmt(f.price)} scrip</span></div></div>`;
    spot.onclick = () => openVit(f.id);
    $('#ticket-no').textContent = 'No. ' + String(visitor).padStart(6, '0');
    $('#hits').textContent = String(visitor).padStart(7, '0');
  }

  // ------------------------------------------------------------ floor plan
  function plan() {
    const W = 520, H = 300, rw = 96, rh = 92, gap = 8, x0 = 12, top = 18, bot = H - rh - 34;
    let s = `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" fill="#0b0607" stroke="#3a1414" stroke-width="2"/>`;
    s += `<rect x="${x0}" y="${top + rh + 6}" width="${W - 2 * x0}" height="${bot - top - rh - 12}" fill="#1a0c0d" stroke="#000"/>`;
    s += `<text x="${W / 2}" y="${(top + rh + bot) / 2 + 5}" text-anchor="middle" fill="#6b3a3a" font-size="13">THE GRAND HALL</text>`;
    wings.forEach((w, i) => {
      const row = i < 5 ? 0 : 1, col = i % 5, x = x0 + col * (rw + gap), y = row ? bot : top;
      const c = w.palette && w.palette.length ? w.palette : [[0.2, 0.05, 0.05]];
      const main = c.find((p) => FP.lum(p) > 0.12 && FP.lum(p) < 0.6) || c[0];
      const fill = hex(FP.mix(main, [0.03, 0.02, 0.02], 0.55));
      s += `<g class="room" data-w="${w.id}" tabindex="0" role="link" aria-label="Room ${ROMAN[i]}: ${esc(w.name)}">`;
      s += `<rect class="wall" x="${x}" y="${y}" width="${rw}" height="${rh}" fill="${fill}"/>`;
      s += c.slice(0, 5).map((p, k) => `<rect x="${x + 6 + k * 9}" y="${y + rh - 14}" width="8" height="8" fill="${hex(p)}" stroke="#000" stroke-width=".8"/>`).join('');
      s += `<text x="${x + 6}" y="${y + 24}" fill="#fff" font-size="22" opacity=".85">${ROMAN[i]}</text>`;
      const words = w.name.split(' ');
      s += `<text x="${x + 6}" y="${y + 44}" fill="#ffcc33" font-size="11">${esc(words[0])}</text><text x="${x + 6}" y="${y + 57}" fill="#ffcc33" font-size="11">${esc(words.slice(1).join(' '))}</text>`;
      s += `<text class="pc" x="${x + rw - 6}" y="${y + rh - 6}" text-anchor="end" fill="#c99" font-size="10">20</text></g>`;
      const dx = x + rw / 2 - 7, dy = row ? bot - 6 : top + rh;
      s += `<rect x="${dx}" y="${dy}" width="14" height="6" fill="#1a0c0d"/>`;
    });
    s += `<rect x="${W / 2 - 22}" y="${H - 16}" width="44" height="12" fill="#1a0c0d" stroke="#000"/><text x="${W / 2}" y="${H - 22}" text-anchor="middle" fill="#ff4b3a" font-size="10">&#9660; YOU ARE HERE</text>`;
    const svg = $('#plan'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = s;
    $$('.room', svg).forEach((g) => {
      const go = () => { const sec = $('#room-' + g.dataset.w); if (sort.value !== 'cat') { sort.value = 'cat'; apply(); } if (sec && !sec.hidden) sec.scrollIntoView({ behavior: 'smooth' }); };
      g.addEventListener('click', go); g.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    });
  }

  // ------------------------------------------------------------ rooms
  const rooms = {};
  function buildRooms() {
    const main = $('#rooms');
    wings.forEach((w, i) => {
      const sec = el('section', 'room-sec w-' + w.id); sec.id = 'room-' + w.id;
      sec.innerHTML = `<div class="room-head"><div class="room-no">${ROMAN[i]}</div><div><div class="cat" style="font-size:10px;letter-spacing:3px;color:#c99">ROOM ${ROMAN[i]}</div><h2>${esc(w.name)}</h2><div class="sub">${esc(w.subtitle)}</div><div class="note">${esc(w.note)}</div></div>
<div class="room-side"><div class="palette">${(w.palette || []).map((c) => `<i style="background:${hex(c)}" title="${hex(c)}"></i>`).join('')}</div><div class="room-count">20 WORKS</div></div></div>`;
      const grid = el('div', 'grid');
      fits.filter((f) => f.wing === w.id).forEach((f) => grid.appendChild(card(f)));
      sec.appendChild(grid);
      main.appendChild(sec);
      rooms[w.id] = { sec, grid };
    });
    const hall = el('section', 'room-sec hall'); hall.id = 'hall'; hall.hidden = true;
    hall.innerHTML = '<div class="room-head"><div class="room-no">&#8734;</div><div><div class="cat" style="font-size:10px;letter-spacing:3px;color:#c99">ALL ROOMS</div><h2>THE GRAND HALL</h2><div class="sub" id="hall-sub"></div></div><div class="room-side"><div class="room-count" id="hall-count"></div></div></div><div class="grid" id="hall-grid"></div>';
    main.appendChild(hall);
    main.appendChild(el('div', 'empty', 'No works match. The curators suggest fewer filters, or more black.'));
  }

  // ------------------------------------------------------------ filters
  const st = { wing: 'all', rar: new Set(), fam: new Set(), mat: 'all', q: '', rack: false };
  let sort;
  function buildBar() {
    const ws = $('#f-wing');
    ws.innerHTML = '<option value="all">All ten rooms</option>' + wings.map((w, i) => `<option value="${w.id}">${ROMAN[i]} · ${esc(w.name)}</option>`).join('');
    ws.onchange = () => { st.wing = ws.value; apply(); if (st.wing !== 'all' && sort.value === 'cat') $('#room-' + st.wing).scrollIntoView({ behavior: 'smooth' }); };
    $('#f-rar').innerHTML = RAR.map((r, i) => `<button class="chip" data-r="${i}" title="${r}">${r.toUpperCase()}</button>`).join('');
    $$('#f-rar .chip').forEach((b) => b.onclick = () => { const r = +b.dataset.r; st.rar.has(r) ? st.rar.delete(r) : st.rar.add(r); b.classList.toggle('on'); apply(); });
    $('#f-col').innerHTML = FAM.map(([n, c]) => `<button class="dot" data-f="${n}" title="${n}" aria-label="${n}" style="background:${c}"></button>`).join('');
    $$('#f-col .dot').forEach((b) => b.onclick = () => { const n = b.dataset.f; st.fam.has(n) ? st.fam.delete(n) : st.fam.add(n); b.classList.toggle('on'); apply(); });
    const mats = [...new Set(fits.map((f) => f.finish))].sort();
    const ms = $('#f-mat'); ms.innerHTML = '<option value="all">Any material</option>' + mats.map((m) => `<option>${m}</option>`).join('');
    ms.onchange = () => { st.mat = ms.value; apply(); };
    let t; $('#f-q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value.trim().toLowerCase(); apply(); }, 120); };
    sort = $('#f-sort'); sort.onchange = apply;
    const rack = $('#f-rack'); rack.onclick = () => { st.rack = !st.rack; rack.classList.toggle('on', st.rack); apply(); };
    $('#f-reset').onclick = () => {
      st.wing = 'all'; st.rar.clear(); st.fam.clear(); st.mat = 'all'; st.q = ''; st.rack = false;
      ws.value = 'all'; ms.value = 'all'; $('#f-q').value = ''; sort.value = 'cat'; rack.classList.remove('on');
      $$('#f-rar .chip, #f-col .dot').forEach((b) => b.classList.remove('on')); apply();
    };
  }
  function match(f) {
    if (st.wing !== 'all' && f.wing !== st.wing) return false;
    if (st.rar.size && !st.rar.has(f.rarity)) return false;
    if (st.fam.size && ![...st.fam].some((x) => f.fams.has(x))) return false;
    if (st.mat !== 'all' && f.finish !== st.mat) return false;
    if (st.rack && !favs.has(f.id)) return false;
    if (st.q && !st.q.split(/\s+/).every((w) => f.text.indexOf(w) >= 0)) return false;
    return true;
  }
  const SORTS = {
    rar: (a, b) => b.rarity - a.rarity || b.price - a.price,
    up: (a, b) => a.price - b.price || a.no - b.no,
    down: (a, b) => b.price - a.price || a.no - b.no,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  const SORT_LABEL = { rar: 'Rarest first', up: 'Cheapest first', down: 'Most expensive first', name: 'A to Z' };
  function apply() {
    const cards = {}; $$('.ex[data-id]', $('#rooms')).forEach((c) => { cards[c.dataset.id] = c; });
    const hallMode = sort.value !== 'cat';
    const hall = $('#hall'), hg = $('#hall-grid');
    let shown = 0;
    if (hallMode) {
      const list = fits.filter(match).sort(SORTS[sort.value]);
      for (const f of fits) cards[f.id].hidden = true;
      for (const f of list) { const c = cards[f.id]; c.hidden = false; hg.appendChild(c); }
      shown = list.length;
      for (const w of wings) { rooms[w.id].sec.hidden = true; const pc = $(`#plan .room[data-w="${w.id}"] .pc`); if (pc) pc.textContent = list.filter((f) => f.wing === w.id).length; }
      hall.hidden = shown === 0;
      $('#hall-sub').textContent = SORT_LABEL[sort.value] + (st.wing !== 'all' ? ' · ' + byWing(st.wing).name : '');
      $('#hall-count').textContent = shown + ' WORKS';
    } else {
      hall.hidden = true;
      for (const w of wings) {
        const r = rooms[w.id]; let n = 0;
        for (const f of fits) if (f.wing === w.id) { const c = cards[f.id]; if (c.parentNode !== r.grid) r.grid.appendChild(c); const ok = match(f); c.hidden = !ok; if (ok) n++; }
        // keep catalogue order inside the room
        fits.filter((f) => f.wing === w.id).forEach((f) => r.grid.appendChild(cards[f.id]));
        r.sec.hidden = n === 0;
        $('.room-count', r.sec).textContent = n === 20 ? '20 WORKS' : n + ' OF 20 WORKS';
        shown += n;
        const pc = $(`#plan .room[data-w="${w.id}"] .pc`); if (pc) pc.textContent = n;
      }
    }
    $('.empty').style.display = shown ? 'none' : 'block';
    $('#count').textContent = `SHOWING ${shown} OF ${fits.length}`;
  }
  const byWing = (id) => wings.find((w) => w.id === id);

  // ------------------------------------------------------------ vitrine
  const HTTP = /^https?:/.test(location.protocol);
  let cur = null, view = HTTP && window.RiderView ? 'rider' : 'gallery';
  let RV = null, riderPick = null, riderLight = 'fire', riderCam = 'turn', riderPose = 'still';
  const POSES = ['still', 'walk', 'aim'];
  try { riderPick = localStorage.getItem('dz_rider'); } catch (e) { /* private mode */ }
  const riderFor = (f) => (riderPick && RiderView.RIDERS.indexOf(riderPick) >= 0 ? riderPick : RiderView.RIDERS[[...f.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % RiderView.RIDERS.length]);
  function riderShow() {
    const f = byId[cur], v = $('#vitrine'), box = $('.vit-rider', v); if (!f || !box) return;
    const err = $('.rider-err', v);
    if (!HTTP) { err.hidden = false; err.innerHTML = 'The rider is a real game model and loads over http.<br>Run <code>python tools/serve.py 8738 .</code> and open <code>localhost:8738/studio/museum/</code>.'; return; }
    if (!RV) {
      try { RV = RiderView.create($('#rider-cv'), { base: '../../game/assets/', onError: (e) => { err.hidden = false; err.textContent = 'Could not load the rider: ' + e.message; } }); } catch (e) { RV = null; }
      if (!RV) { err.hidden = false; err.textContent = 'This browser has no WebGL2, so the rider view is off. The plate is in THE PLATE.'; return; }
    }
    err.hidden = true;
    const r = riderFor(f);
    $('.rider-pick', v).innerHTML = RiderView.RIDERS.map((id) => `<button data-r="${id}" class="${id === r ? 'sel' : ''}">${id}</button>`).join('');
    $('.rider-plate', v).innerHTML = `<img alt="" src="${plateURL(f)}">`;
    box.classList.toggle('fire', riderLight === 'fire'); box.classList.toggle('game', riderCam === 'game');
    $('#r-light').classList.toggle('on', riderLight === 'fire'); $('#r-cam').classList.toggle('on', riderCam === 'game');
    $('#r-pose').textContent = { still: 'POSE: TURN', walk: 'POSE: WALK', aim: 'POSE: AIM' }[riderPose];
    RV.setLight(riderLight); RV.setCam(riderCam); RV.setPose(riderPose);
    const want = cur;
    RV.show(f, r).then((res) => {
      if (cur !== want || !res) return;
      const fz = res.forged;
      box.classList.toggle('forged', !!fz);
      $('.rider-cap', v).textContent = fz
        ? `The forged model: ${fz.tris.toLocaleString()} triangles, rigged, with idle, walk and aim frames. These are the same files the game loads. Drag to turn it.`
        : 'Preview: this fit painted on a game rider by the game\'s own code. Its forged model is still in the queue.';
    });
    RV.start();
  }
  function visibleOrder() {
    const ids = $$('.ex[data-id]', $('#rooms')).filter((c) => !c.hidden && !c.closest('[hidden]')).map((c) => c.dataset.id);
    return ids.length ? ids : fits.map((f) => f.id);
  }
  function openVit(id) {
    cur = id; const f = byId[id]; const v = $('#vitrine');
    v.hidden = false; document.body.style.overflow = 'hidden';
    $('.vit-fig', v).classList.remove('zoomed');
    $('.vit-fig', v).innerHTML = FP.fitSVG(f, { w: 400, h: 840 });
    const L = f.layers || {};
    const sw = (c, label) => c ? `<div class="sw"><i style="background:${hex(c)}"></i>${label}<code>${hex(c)}</code></div>` : '';
    const row = (k, c, txt) => txt ? `<tr><td>${k}</td><td>${c ? `<i style="background:${hex(c)}"></i>` : ''}${esc(txt)}</td></tr>` : '';
    const cut = f.cut || {}, mat = f.mat || {};
    const nice = (s) => String(s || '').replace(/_/g, ' ');
    $('.vit-info', v).innerHTML = `<div class="cat">${catNo(f)} · Room ${ROMAN[wings.findIndex((w) => w.id === f.wing)]} · ${esc(f.id)}</div>
<h2>${esc(f.name)}</h2><div class="col">${esc(f.collection)}</div>
<span class="badge" style="--gc:${RCOL[f.rarity]}">${RAR[f.rarity].toUpperCase()}</span><span class="price">${fmt(f.price)} SCRIP</span>
<div class="story">&ldquo;${esc(f.story)}&rdquo;</div>
<h3>THE LAYERS</h3><table class="layers">${row('TOP', f.top, L.top)}${row('OUTER', f.outer, L.outer)}${row('BOTTOM', f.bottom, L.bottom)}${row('SHOES', f.shoes, L.shoes)}${row('KIT', f.accent, L.accessories)}</table>
<h3>PALETTE</h3><div class="swatches">${sw(f.top, 'top')}${sw(f.outer, 'outer')}${sw(f.bottom, 'bottom')}${sw(f.shoes, 'shoes')}${sw(f.accent, 'hardware')}${f.trim ? sw(f.trim, 'trim') : ''}</div>
<h3>CONSTRUCTION</h3><div class="tags">${[`finish: ${f.finish}`, `top: ${nice(cut.top)} / ${nice(mat.top)}`, cut.outer && cut.outer !== 'none' ? `outer: ${nice(cut.outer)} / ${nice(mat.outer)}` : 'no outer layer', `bottom: ${nice(cut.bottom)} / ${nice(mat.bottom)}`, `shoes: ${nice(cut.shoes)}`, f.pattern && f.pattern !== 'none' ? `pattern: ${nice(f.pattern)} on ${f.patternOn}` : ''].filter(Boolean).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
<h3>KIT</h3><div class="tags">${(f.accessories || []).map((a) => `<span class="tag">${esc(nice(a))}</span>`).join('')}</div>
<div class="vit-tools"><button id="v-fav">${favs.has(f.id) ? '&#9829; ON MY RACK' : '&#9825; ADD TO MY RACK'}</button><button id="v-copy" title="Copy the fit id for the game">COPY FIT ID</button></div>`;
    $('#v-fav').onclick = () => { toggleFav(f.id); openVit(f.id); };
    $('#v-copy').onclick = (e) => { const b = e.currentTarget; (navigator.clipboard ? navigator.clipboard.writeText(f.id) : Promise.reject()).then(() => { b.textContent = 'COPIED'; }, () => { b.textContent = f.id; }); };
    setView(view);
    if (location.hash !== '#' + f.id) history.replaceState(null, '', '#' + f.id);
  }
  function closeVit() { $('#vitrine').hidden = true; document.body.style.overflow = ''; cur = null; if (RV) RV.stop(); history.replaceState(null, '', location.pathname + location.search); }
  function step(d) { const ids = visibleOrder(); let i = ids.indexOf(cur); if (i < 0) i = 0; openVit(ids[(i + d + ids.length) % ids.length]); }
  function setView(vw) {
    view = vw; const v = $('#vitrine');
    v.classList.toggle('fire', vw === 'fire'); v.classList.toggle('rider', vw === 'rider');
    $$('.vit-tabs button', v).forEach((b) => b.classList.toggle('sel', b.dataset.v === vw));
    if (vw === 'rider' && cur) riderShow(); else if (RV) RV.stop();
  }
  function toggleFav(id) {
    favs.has(id) ? favs.delete(id) : favs.add(id); saveFavs();
    $$(`.ex[data-id="${id}"] .fav`).forEach((b) => b.classList.toggle('on', favs.has(id)));
    if (st.rack) apply();
  }

  // ------------------------------------------------------------ wiring
  function wire() {
    document.addEventListener('click', (e) => {
      const fav = e.target.closest('.fav'); if (fav) { e.stopPropagation(); toggleFav(fav.closest('.ex').dataset.id); return; }
      const ex = e.target.closest('#rooms .ex'); if (ex) openVit(ex.dataset.id);
    });
    document.addEventListener('keydown', (e) => {
      const v = $('#vitrine');
      if (!v.hidden) {
        if (e.key === 'Escape') closeVit(); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
        else if (e.key === '1') setView('rider'); else if (e.key === '2') setView('gallery'); else if (e.key === '3') setView('fire');
        else if (view === 'rider' && (e.key === 'f' || e.key === 'F')) { riderLight = riderLight === 'fire' ? 'gallery' : 'fire'; riderShow(); }
        else if (view === 'rider' && (e.key === 'g' || e.key === 'G')) { riderCam = riderCam === 'game' ? 'turn' : 'game'; riderShow(); }
        else if (view === 'rider' && (e.key === 'p' || e.key === 'P')) { riderPose = POSES[(POSES.indexOf(riderPose) + 1) % POSES.length]; riderShow(); }
        return;
      }
      if (e.key === 'Enter' && document.activeElement && document.activeElement.classList.contains('ex')) openVit(document.activeElement.dataset.id);
    });
    const v = $('#vitrine');
    v.addEventListener('click', (e) => { if (e.target === v) closeVit(); });
    $('.vit-x', v).onclick = closeVit; $('.navb.prev', v).onclick = () => step(-1); $('.navb.next', v).onclick = () => step(1);
    $$('.vit-tabs button', v).forEach((b) => b.onclick = () => setView(b.dataset.v));
    $('.rider-pick', v).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; riderPick = b.dataset.r; try { localStorage.setItem('dz_rider', riderPick); } catch (er) { /* ok */ } riderShow(); });
    $('#r-light').onclick = () => { riderLight = riderLight === 'fire' ? 'gallery' : 'fire'; riderShow(); };
    $('#r-cam').onclick = () => { riderCam = riderCam === 'game' ? 'turn' : 'game'; riderShow(); };
    $('#r-pose').onclick = () => { riderPose = POSES[(POSES.indexOf(riderPose) + 1) % POSES.length]; riderShow(); };
    const fig = $('.vit-fig', v);
    fig.addEventListener('click', (e) => {
      const svg = $('svg', fig); if (!svg) return;
      if (fig.classList.contains('zoomed')) { fig.classList.remove('zoomed'); return; }
      const r = svg.getBoundingClientRect();
      svg.style.transformOrigin = `${((e.clientX - r.left) / r.width * 100).toFixed(1)}% ${((e.clientY - r.top) / r.height * 100).toFixed(1)}%`;
      fig.classList.add('zoomed');
    });
    const h = location.hash.slice(1); if (h && byId[h]) openVit(h);
    // the forge's progress: every fit whose 3D game model exists gets a 3D mark on its frame
    if (HTTP) fetch('../../game/assets/cosmetics/fits/manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { models: [] }))
      .then((m) => {
        const ids = new Set((m.models || []).map((e) => e.id).filter((id) => byId[id]));
        $$('.ex[data-id]').forEach((el) => el.classList.toggle('forged', ids.has(el.dataset.id)));
        const n = $('#forged-n'); if (n) n.textContent = ids.size + ' / ' + fits.length;
      }).catch(() => {});
    window.addEventListener('hashchange', () => { const id = location.hash.slice(1); if (id && byId[id] && id !== cur) openVit(id); else if (!id && cur) closeVit(); });
  }

  skyline(); stats(); plan(); buildRooms(); buildBar(); apply(); wire();
})();
