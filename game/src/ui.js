// DEADLINE UI: menus, HUD, perk cards, radar, overlay text, crosshair, admin panel. Plain DOM + one 2D overlay canvas.
// Every menu works with the mouse, the keyboard (arrows, Enter, Esc) and a controller (D-pad/stick, A, B, Y, LB/RB, Start).
import { CAST, CARDS, CARD, CATS, RARITY, WEAPONS, MACHINES, SPELLS, SKINS } from './data.js';
import { HEAT_NAMES } from './game.js';
import { W } from './world.js';
import { PAD_GLYPH, KEY_GLYPH } from './pad.js';

const $ = (s) => document.querySelector(s);
const CAT_GLYPH = { combat: '✚', mobility: '➤', loadout: '▣', duality: '♰', style: '★', gear: '⚙', evo: '☠' };
const fmt = (n) => Math.round(n).toLocaleString();
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const FONT = (px, w = 700) => `${w} ${Math.round(px)}px Bahnschrift, "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", sans-serif`;
const LAYERS = ['results', 'cards', 'pause', 'how', 'settings', 'boosters', 'title'];
const visible = (el) => el && el.isConnected && el.offsetParent !== null && !el.disabled;

export class UI {
  constructor(eng, cb) {
    this.eng = eng; this.cb = cb; this.screen = 'loading'; this.frame = 0; this.hero = eng.save.hero; this.m666 = false;
    this.ov = $('#ov'); this.ctx = this.ov.getContext('2d'); this.mm = $('#minimap'); this.mctx = this.mm.getContext('2d');
    this.armAt = 0; this.lastPointer = 0; this.cards = null; this.picking = false; this.kick = 0; this.lastN = 0;
    const fit = () => { const d = Math.min(devicePixelRatio || 1, 2); this.ov.width = innerWidth * d; this.ov.height = innerHeight * d; this.ctx.setTransform(d, 0, 0, d, 0, 0); if ('fontStretch' in this.ctx) this.ctx.fontStretch = 'condensed'; };
    fit(); addEventListener('resize', fit);
    document.addEventListener('pointerdown', () => { this.lastPointer = performance.now(); }, true);
    addEventListener('mousemove', (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) document.body.classList.remove('nav'); });
    document.body.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) this.act(b.dataset.act, b.dataset.arg, b, 'click'); });
    addEventListener('keydown', (e) => this.key(e));
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && new URLSearchParams(location.search).has('admin')) setTimeout(() => this.toggleAdmin(), 500);
    this.buildAdmin();
  }
  show(id) { for (const el of document.querySelectorAll('.screen')) el.classList.toggle('on', el.id === id); this.screen = id; this.focusFirst(); }
  loading(n) { this.show('loading'); $('#loadbar').style.width = Math.min(100, n / 24 * 100) + '%'; }
  error(e) { this.show('loading'); $('#loading').innerHTML = `<div class="panel"><h2>Can't start</h2><p>${e.message || e}</p><p>DEADLINE needs a browser with WebGL2 (Chrome, Edge, Firefox, Safari 15+).</p></div>`; console.error(e); }
  hud(on) { $('#hud').classList.toggle('on', on); if (on) this.show('none'); }
  ateEsc() { return performance.now() - (this.escAt || 0) < 250; }   // Esc already used to back out of a sub-screen this press
  get padOn() { return document.body.classList.contains('pad'); }
  glyph(a) { return (this.padOn ? PAD_GLYPH : KEY_GLYPH)[a]; }

  // ------------------------------------------------------------ focus + navigation (keyboard and controller)
  layer() { for (const id of LAYERS) { const el = document.getElementById(id); if (el.classList.contains('on')) return el; } return null; }
  items(L) { return [...L.querySelectorAll('[data-act]')].filter((el) => visible(el) && !el.hasAttribute('data-nonav')); }
  focus(el) { if (this.focusEl) this.focusEl.classList.remove('focus'); this.focusEl = el || null; if (el) el.classList.add('focus'); }
  focusFirst() { const L = this.layer(); if (!L) return this.focus(null); this.focus(L.querySelector('[data-first]') || this.items(L)[0]); }
  move(dir) {
    const L = this.layer(); if (!L) return; const list = this.items(L); if (!list.length) return;
    const cur = list.includes(this.focusEl) ? this.focusEl : null; if (!cur) return this.focus(list[0]);
    const r0 = cur.getBoundingClientRect(), x0 = r0.left + r0.width / 2, y0 = r0.top + r0.height / 2;
    let best = null, bs = 1e9;
    for (const el of list) {
      if (el === cur) continue; const r = el.getBoundingClientRect(), dx = r.left + r.width / 2 - x0, dy = r.top + r.height / 2 - y0;
      const along = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy, across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
      if (along < 4) continue; const sc = along + across * 2.2; if (sc < bs) { bs = sc; best = el; }
    }
    if (best) { this.focus(best); this.eng.A.play('xp'); }
  }
  activate(src) { const L = this.layer(); if (!L) return; const el = visible(this.focusEl) && L.contains(this.focusEl) ? this.focusEl : (L.querySelector('[data-first]') || this.items(L)[0]); if (el) this.act(el.dataset.act, el.dataset.arg, el, src); }
  back() {
    const L = this.layer(); if (!L) return;
    if (L.id === 'pause') this.act('resume'); else if (['how', 'settings', 'boosters'].includes(L.id)) this.act('back');
  }
  // controller nav edges from pad.js, once per frame
  nav(n) {
    if (!n) return; const keys = Object.keys(n); if (!keys.length) return;
    const L = this.layer(); if (!L) return;
    document.body.classList.add('nav');
    if (L.id === 'title') { if (n.left || n.lb) return this.act('prevhero'); if (n.right || n.rb) return this.act('nexthero'); if (n.y) return this.act('fit'); if (n.start) return this.act('start'); }
    if (L.id === 'cards' && n.y) return this.act('redraw', null, null, 'nav');
    if (L.id === 'pause' && n.start) return this.act('resume');
    for (const d of ['up', 'down', 'left', 'right']) if (n[d]) this.move(d);
    if (n.a) this.activate('nav');
    if (n.b) this.back();
  }
  key(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    const L = this.layer(); if (!L) return;
    const k = e.key, dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[k];
    if (dir) { document.body.classList.add('nav'); if (L.id === 'title' && (dir === 'left' || dir === 'right')) this.act(dir === 'left' ? 'prevhero' : 'nexthero'); else this.move(dir); e.preventDefault(); return; }
    if (k === 'Enter') { document.body.classList.add('nav'); this.activate('key'); e.preventDefault(); return; }
    // Esc on the pause screen is the game loop's (it toggles pause); here it backs out of sub-screens
    if (k === 'Escape' && ['how', 'settings', 'boosters'].includes(L.id)) { this.escAt = performance.now(); this.act('back'); return; }
    if (L.id === 'title' && (k === 'a' || k === 'A')) this.act('prevhero');
    if (L.id === 'title' && (k === 'd' || k === 'D')) this.act('nexthero');
  }

  // ------------------------------------------------------------ menus
  title() {
    this.hud(false); this.show('title'); const s = this.eng.save;
    $('#t-stats').textContent = `BEST ${fmt(s.best)}   ·   RUNS ${s.runs}   ·   EXTRACTIONS ${s.wins}   ·   SCRIP ${fmt(s.scrip)}`;
    const b = $('#b666'); b.style.display = s.m666 ? '' : 'none'; b.textContent = `666 MODE: ${this.m666 ? 'ON' : 'OFF'}`; b.classList.toggle('on666', this.m666);
    this.riderInfo();
  }
  riderInfo() {
    const i = Math.max(0, CAST.findIndex((q) => q.id === this.hero)), c = CAST[i], s = this.eng.save, skin = SKINS.find((k) => k.id === s.skin) || SKINS[0];
    $('#ridername').innerHTML = `${c.nick}<small>RIDER ${i + 1} / ${CAST.length}</small>`; { const pn = $('#playname'); if (pn) pn.textContent = c.nick; }   // PLAY AS DESTROY LONELY: you know who you are before you start
    $('#riderinfo').innerHTML = `<div class="nick">${c.nick}</div><div class="who">${c.name} · ${c.hood}</div><p class="blurb">"${c.blurb}"</p>
      <div class="perk">${c.perk}</div><div class="wpn">Starts with <b>${WEAPONS[c.weapon].name}</b></div>
      <div class="fit"><button data-act="fit" data-nonav>FIT: ${skin.name.replace(' (default)', '')} <kbd class="only-pad py pb">Y</kbd></button></div>`;
  }
  boosters(reveal) {
    this.show('boosters'); const s = this.eng.save;
    const packCards = CARDS.filter((c) => c.pack);
    $('#scrip').textContent = fmt(s.scrip);
    $('#packlist').innerHTML = packCards.map((c) => `<div class="mini ${s.unlocked.includes(c.id) ? 'got' : ''}" style="--cat:${CATS[c.cat].col}"><b>${s.unlocked.includes(c.id) ? c.name : '???'}</b><span>${s.unlocked.includes(c.id) ? c.desc : RARITY[c.rar]}</span></div>`).join('');
    $('#packreveal').innerHTML = reveal ? reveal.map((c) => this.cardHTML(c, 0, true)).join('') : '';
    $('#openpack').disabled = s.scrip < 300 || packCards.every((c) => s.unlocked.includes(c.id));
    this.focusFirst();
  }
  settings() {
    this.show('settings'); const st = this.eng.settings;
    $('#set-q').innerHTML = [['hd', 'HD'], ['crisp', 'MEDIUM'], ['potato', 'LOW'], ['classic', 'RETRO PIXEL']].map(([q, n]) => `<button class="${st.quality === q ? 'sel' : ''}" data-act="quality" data-arg="${q}">${n}</button>`).join('');
    $('#set-z').innerHTML = [150, 260, 380].map((q) => `<button class="${st.maxZ === q ? 'sel' : ''}" data-act="maxz" data-arg="${q}">${q}</button>`).join('');
    $('#set-vol').value = st.vol; $('#set-shake').textContent = st.shake ? 'ON' : 'OFF'; $('#set-zoom').textContent = (st.zoom || 0) < -0.12 ? 'SHOULDER' : (st.zoom || 0) <= 0.15 ? 'CLOSE' : st.zoom < 0.75 ? 'MID' : 'FAR'; $('#set-scan').textContent = st.scan ? 'ON' : 'OFF';
    if (this.keepFocus) { const el = document.querySelector(`#settings [data-act="${this.keepFocus[0]}"]${this.keepFocus[1] ? `[data-arg="${this.keepFocus[1]}"]` : ''}`); if (el) this.focus(el); this.keepFocus = null; }
  }
  act(a, arg, el, src) {
    const s = this.eng.save, st = this.eng.settings; this.eng.A.unlock();
    switch (a) {
      case 'start': {
        const seedv = ($('#seed').value || '').trim(); const seed = seedv ? (parseInt(seedv, 36) || seedv.split('').reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)) : undefined;
        this.cb.play({ hero: this.hero, seed, m666: this.m666 && s.m666 }); break;
      }
      case 'prevhero': case 'nexthero': {
        const i = CAST.findIndex((q) => q.id === this.hero), n = CAST[(i + (a === 'nexthero' ? 1 : -1) + CAST.length) % CAST.length];
        this.hero = n.id; s.hero = n.id; this.eng.persist(); this.cb.heroChanged(n.id); this.riderInfo(); this.eng.A.play('card'); break;
      }
      case 'fit': { const i = SKINS.findIndex((k) => k.id === s.skin); s.skin = SKINS[(i + 1) % SKINS.length].id; this.eng.persist(); this.riderInfo(); break; }
      case 't666': if (s.m666) { this.m666 = !this.m666; this.title(); this.focus($('#b666')); } break;
      case 'boosters': this.boosters(); break;
      case 'openpack': {
        const locked = CARDS.filter((c) => c.pack && !s.unlocked.includes(c.id)); if (s.scrip < 300 || !locked.length) return;
        s.scrip -= 300; const got = []; for (let i = 0; i < 3 && locked.length; i++) got.push(locked.splice(Math.random() * locked.length | 0, 1)[0]);
        for (const c of got) s.unlocked.push(c.id); this.eng.persist(); this.eng.A.play('level'); this.boosters(got); break;
      }
      case 'settings': this.settings(); break;
      case 'quality': this.cb.quality(arg); this.keepFocus = ['quality', arg]; this.settings(); break;
      case 'maxz': st.maxZ = +arg; this.eng.persist(); this.keepFocus = ['maxz', arg]; this.settings(); break;
      case 'shake': st.shake = !st.shake; this.eng.persist(); this.keepFocus = ['shake']; this.settings(); break;
      case 'zoom': st.zoom = (st.zoom || 0) < -0.12 ? 0 : (st.zoom || 0) <= 0.15 ? 0.5 : st.zoom < 0.75 ? 1 : -0.32; this.eng.persist(); this.keepFocus = ['zoom']; this.settings(); break;   // the mouse wheel also zooms in a run
      case 'scan': st.scan = !st.scan; this.eng.R.post.scan = st.scan ? 1 : 0; this.eng.persist(); this.keepFocus = ['scan']; this.settings(); break;
      case 'how': this.howFrom = $('#pause').classList.contains('on') ? 'pause' : null; this.show('how'); break;
      case 'back':
        if (this.howFrom === 'pause' && this.screen === 'how') { this.howFrom = null; this.show('none'); $('#pause').classList.add('on'); this.focusFirst(); }
        else this.title();
        break;
      case 'menu': $('#pause').classList.remove('on'); $('#results').classList.remove('on'); this.hideCards(); this.cb.menu(); break;
      case 'again': $('#results').classList.remove('on'); this.cb.play({ hero: this.hero, m666: this.lastM666 }); break;
      case 'resume': this.cb.resume(); break;
      case 'card': this.choose(+arg, src); break;
      case 'redraw': this.requestRedraw(src); break;
    }
  }

  // ------------------------------------------------------------ cards: deal, arm, one clean pick
  cardHTML(c, lvl, reveal) {
    const cat = CATS[c.cat];
    return `<div class="card r${c.rar} ${c.cat === 'evo' ? 'evo' : ''} ${reveal ? 'reveal' : ''}" style="--cat:${cat.col}">
      <div class="band">${cat.name}</div><div class="glyph">${CAT_GLYPH[c.cat]}</div>
      <div class="cname">${c.name}</div><div class="rar">${RARITY[c.rar]}${c.max > 1 ? ` · LV ${lvl} → ${lvl + 1}/${c.max}` : ''}</div>
      <div class="desc">${c.desc}</div></div>`;
  }
  showCards(cards, g, redrawn) {
    const el = $('#cards'), arm = redrawn ? 0.4 : 0.8;
    this.cards = cards; this.picking = false; this.armAt = performance.now() + arm * 1000;
    el.style.setProperty('--arm', arm + 's'); el.classList.remove('armed', 'arming'); void el.offsetWidth; el.classList.add('on', 'arming');
    clearTimeout(this.armTO); this.armTO = setTimeout(() => { el.classList.remove('arming'); el.classList.add('armed'); }, arm * 1000);
    const keys = this.padOn ? null : ['1', '2', '3'];
    $('#cardrow').innerHTML = cards.map((c, i) => `<div class="cardwrap" data-act="card" data-arg="${i}">${this.cardHTML(c, g.p.cards[c.id] || 0)}${keys ? `<div class="key">${keys[i]}</div>` : ''}</div>`).join('');
    $('#lvlup').innerHTML = `LEVEL <span>${g.p.level}</span>`;
    $('#cardsub').textContent = this.padOn ? 'choose one · A to take · Y redraw' : 'choose one · click or 1 2 3 · R redraw';
    $('#redraw').innerHTML = `REDRAW · ${g.p.redraws} LEFT`; $('#redraw').disabled = g.p.redraws <= 0;
    this.focus($('#cardrow').children[0]);
  }
  ready(src) { const now = performance.now(); return this.cards && !this.picking && now >= this.armAt && (src !== 'click' || this.lastPointer >= this.armAt); }
  choose(i, src) {
    if (!this.ready(src) || !this.cards[i]) return;
    this.picking = true; this.eng.A.play('card');
    [...$('#cardrow').children].forEach((w, j) => w.classList.add(j === i ? 'chosen' : 'dropped'));
    setTimeout(() => { this.picking = false; this.cards = null; this.cb.pick(i); }, 420);
  }
  requestRedraw(src) { if (!this.ready(src)) return; this.cb.redraw(); }
  hideCards() { $('#cards').classList.remove('on', 'armed', 'arming'); this.cards = null; if (this.focusEl && $('#cards').contains(this.focusEl)) this.focus(null); }
  pause(on) {
    $('#pause').classList.toggle('on', on);
    if (on) { const g = this.cb.getGame(); $('#owned').innerHTML = Object.entries(g.p.cards).map(([id, l]) => `<span style="color:${CATS[CARD[id].cat].col}">${CARD[id].name}${l > 1 ? ' ' + l : ''}</span>`).join(' · ') || 'No cards yet.'; this.focusFirst(); }
    else { if ($('#how').classList.contains('on') && this.howFrom === 'pause') { this.howFrom = null; this.show('none'); } this.focus(null); }
  }
  results(r, g) {
    this.lastM666 = r.m666;
    const el = $('#results'); el.classList.add('on');
    const head = r.won ? 'EXTRACTED' : r.why === 'nuke' ? 'THE CITY IS GONE' : r.why === 'quit' ? 'YOU WALKED AWAY' : 'YOU DIED';
    $('#res-h').textContent = head; $('#res-h').className = r.won ? 'won' : 'lost';
    $('#res-b').innerHTML = `<table>
      <tr><td>SCORE</td><td>${fmt(r.score)}</td></tr><tr><td>KILLS</td><td>${fmt(r.kills)}</td></tr>
      <tr><td>LEVEL</td><td>${r.level}</td></tr><tr><td>GEARS</td><td>${r.gears}/6</td></tr>
      <tr><td>CREW SAVED</td><td>${r.saved}</td></tr><tr><td>TIME</td><td>${clock(r.time)}</td></tr>
      <tr><td>SCRIP EARNED</td><td class="gold">+${fmt(r.scrip)}</td></tr></table>
      ${r.unlocked666 ? '<p class="unlock">666 MODE UNLOCKED. The moon is red now.</p>' : ''}
      ${r.won && !r.unlocked666 && !this.eng.save.m666 ? `<p class="hint">666 Mode: extract using only the Starter 9 and zero redraws.</p>` : ''}`;
    this.focusFirst();
  }

  // ------------------------------------------------------------ HUD (DOM, updated a few times a second where it can be)
  update(g, fps, stats, dt) {
    this.frame++;
    if (this.adminOn && this.frame % 10 === 0) this.adminStats(g, fps, stats);
    if (!g) return;
    const p = g.p, s = g.s, pad = this.padOn;
    const bar = (id, v) => { const e = $(id); const w = (Math.max(0, Math.min(1, v)) * 100).toFixed(1) + '%'; if (e.style.width !== w) e.style.width = w; };
    bar('#xp', p.xp / g.xpNeed(p.level)); bar('#heat', p.heat);
    if (this.frame % 2 === 0) this.radar(g);
    if (this.frame % 3) return;
    if (pad !== this.lastPad) { this.lastPad = pad; for (const e of document.querySelectorAll('[data-g]')) e.textContent = this.glyph(e.dataset.g); }
    const hp = `${Math.ceil(Math.max(0, p.hp))} / ${s.hpMax}`; if ($('#hpn').textContent !== hp) $('#hpn').textContent = hp;
    const nm = `${g.cast.nick}<small>LV ${p.level}</small>`; if (this.lastName !== nm) { this.lastName = nm; $('#name').innerHTML = nm; }
    const t = g.timeLeft; const te = $('#timer'); te.textContent = clock(t); te.classList.toggle('red', t < 120);
    $('#gears').innerHTML = Array.from({ length: 6 }, (_, i) => `<i class="${i < p.gears ? 'got' : ''}">⚙</i>`).join('');
    $('#obj').textContent = g.phase === 'roof' ? 'HOLD THE ROOF' : p.gears >= 6 ? 'GET TO THE OUTERSCOPE SPIRE' : 'FIND THE EXTRACTION GEARS';
    $('#cash').textContent = '$' + fmt(p.cash); $('#score').textContent = fmt(p.score) + ' PTS';
    $('#heatn').textContent = `${HEAT_NAMES[p.tier]}  x${p.tier + 1}`; $('#heatn').style.color = ['#bbb', '#fc6', '#fa3', '#f73', '#f43', '#f24', '#f2a', '#fff'][p.tier];
    const w = WEAPONS[s.weapon];
    $('#wname').textContent = w.name; $('#ammo').innerHTML = p.reloadT > 0 ? 'RELOADING' : `${p.ammo}<small> / ${g.magSize()}</small>`;
    const st = [];
    if (p.bleed) st.push(`<span class="bad">BLEEDING ×${p.bleed}  [${this.glyph('bandage')}]</span>`);
    st.push(`<span>BANDAGES ${p.bandages}</span>`);
    if (p.revives) st.push(`<span class="good">REVIVES ${p.revives}</span>`);
    for (const id of Object.keys(p.perks)) { const m = MACHINES.find((q) => q.id === id); st.push(`<span style="color:rgb(${m.col.map((c) => c * 255 | 0)})">${m.name}</span>`); }
    const sh = st.join(''); if (this.lastStatus !== sh) { this.lastStatus = sh; $('#status').innerHTML = sh; }
    const sp = (id, cd, max, ready) => { const e = $(id); e.style.setProperty('--cd', max ? Math.max(0, cd / max) : 0); e.classList.toggle('ready', ready); };
    sp('#sp-dash', p.dashCd, SPELLS.dash.cd * s.dashCd * s.spellCd, p.dashCd <= 0);
    sp('#sp-nova', p.novaCd, SPELLS.nova.cd * s.spellCd, p.novaCd <= 0 && p.blood >= 30);
    sp('#sp-feed', p.feedCd, SPELLS.feed.cd * s.spellCd, p.feedCd <= 0);
    sp('#sp-lord', p.lordCd, SPELLS.lord.cd * s.spellCd, p.lordCd <= 0 && p.blood >= 100);
    sp('#sp-taunt', p.tauntCd, 8, p.tauntCd <= 0);
    const pr = (g.prompt || '').replace(/\[E\]/g, `[${this.glyph('use')}]`); $('#prompt').textContent = pr; $('#prompt').classList.toggle('on', !!pr);
    const rc = g.radioCur; $('#radio').classList.toggle('on', !!rc); if (rc) $('#radiotext').textContent = rc.line;
    const ng = g.nearestGear(); const sig = ng ? Math.max(0, 1 - Math.hypot(ng.x - p.x, ng.z - p.z) / 90) : 0;
    const sgh = 'SIGNAL ' + [0.2, 0.4, 0.6, 0.8].map((v) => `<i class="${sig > v ? 'on' : ''}"></i>`).join(''); if (this.lastSig !== sgh) { this.lastSig = sgh; $('#signal').innerHTML = sgh; }
  }
  // radar: player-centred, north-up, 70 m radius; health arc on the left of the ring, blood on the right
  radar(g) {
    const c = this.mctx, S = this.mm.width, cx = S / 2, RR = S / 2 - 18, wd = g.world, p = g.p, s = g.s, range = 55, k = RR / range;
    if (this.mmWorld !== wd) {
      this.mmWorld = wd; const B = Math.min(2048, Math.max(768, Math.round(W * 3))); const off = document.createElement('canvas'); off.width = off.height = B; const o = off.getContext('2d');
      o.fillStyle = '#16120f'; o.fillRect(0, 0, B, B);
      if (wd.paintMinimap) wd.paintMinimap(o, B);   // deadline-map's styled map (roads, parks, freeway, rail, the Spire)
      else {
        const kk = B / W;
        for (const [x0, x1] of wd.blocksX) for (const [z0, z1] of wd.blocksZ) { o.fillStyle = '#2a2523'; o.fillRect(x0 * kk, z0 * kk, (x1 - x0) * kk, (z1 - z0) * kk); }
        for (const b of wd.buildings) { o.fillStyle = b === wd.meridianB ? '#a08040' : '#4d4541'; o.fillRect(b.x0 * kk, b.z0 * kk, (b.x1 - b.x0) * kk, (b.z1 - b.z0) * kk); }
      }
      this.mmBg = off; this.mmK = B / W;
    }
    c.clearRect(0, 0, S, S);
    c.save(); c.beginPath(); c.arc(cx, cx, RR, 0, 7); c.clip();
    c.fillStyle = '#1b1714'; c.fillRect(0, 0, S, S);
    const K = this.mmK; c.filter = 'brightness(1.75) contrast(1.3) saturate(1.2)';
    c.drawImage(this.mmBg, (p.x - range) * K, (p.z - range) * K, range * 2 * K, range * 2 * K, cx - RR, cx - RR, RR * 2, RR * 2);
    c.filter = 'none';
    const at = (x, z) => [cx + (x - p.x) * k, cx + (z - p.z) * k];
    const dot = (x, z, col, r) => { const [u, v] = at(x, z); c.fillStyle = col; c.beginPath(); c.arc(u, v, r, 0, 7); c.fill(); };
    let n = 0;
    for (const z of g.zombies) { if (z.dead || Math.abs(z.x - p.x) > range || Math.abs(z.z - p.z) > range) continue; if (++n > 260) break; dot(z.x, z.z, z.d.boss ? '#ff2020' : z.kind === 'dancer' ? '#ff4fd8' : z.d.elite ? '#ff6aa8' : '#ff3a2e', z.d.boss ? 8 : z.d.elite ? 4.6 : 3.4); }
    for (const m of wd.machines) { const d = MACHINES.find((q) => q.id === m.id); dot(m.x, m.z, `rgb(${d.col.map((v) => v * 255 | 0)})`, 4); }
    for (const b of wd.boxes) dot(b.x, b.z, '#f2c14e', 4);
    for (const r of wd.relays) dot(r.x, r.z, r.cd > 0 ? '#5a3030' : '#ff4a3a', 4);
    c.restore();
    // things you are looking for pin to the rim when they are out of range
    const pin = (x, z, col, r, blink) => {
      if (blink && (this.frame >> 3) % 2) return;
      let [u, v] = at(x, z); const dx = u - cx, dy = v - cx, d = Math.hypot(dx, dy);
      if (d > RR - 8) { u = cx + dx / d * (RR - 8); v = cx + dy / d * (RR - 8); }
      c.fillStyle = col; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.arc(u, v, r, 0, 7); c.fill(); c.stroke();
    };
    for (const v of g.survivors) if (v.state === 'wait') pin(v.x, v.z, '#33ddff', 6, true);
    for (const gs of wd.gearSpots) if (!gs.taken && gs.live && (gs.revealed || g.revealT > 0 || Math.hypot(gs.x - p.x, gs.z - p.z) < 40)) pin(gs.carrier && !gs.carrier.dead ? gs.carrier.x : gs.x, gs.carrier && !gs.carrier.dead ? gs.carrier.z : gs.z, '#6ff3ff', 7);
    if (p.gears >= 6) pin(wd.elevator.x, wd.elevator.z, '#ffdd33', 8, true);
    if (g.hit && !g.hit.dead) pin(g.hit.x, g.hit.z, '#f2c14e', 6);
    // you
    c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.arc(cx, cx, 13, 0, 7); c.fill();
    c.save(); c.translate(cx, cx); c.rotate(p.aim); c.scale(1.4, 1.4); c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.moveTo(11, 0); c.lineTo(-7, -7); c.lineTo(-3, 0); c.lineTo(-7, 7); c.closePath(); c.fill(); c.stroke(); c.restore();
    // the ring: track, health (left, fills from the bottom), blood (right, tick at Nova's 30)
    const gap = 0.16, lw = 13, rr = RR + 8;
    c.lineCap = 'butt'; c.lineWidth = lw + 4; c.strokeStyle = 'rgba(0,0,0,.65)'; c.beginPath(); c.arc(cx, cx, rr, 0, 7); c.stroke();
    const hf = Math.max(0, Math.min(1, p.hp / s.hpMax)), low = hf < 0.25;
    c.lineWidth = lw; c.strokeStyle = 'rgba(255,255,255,.08)'; c.beginPath(); c.arc(cx, cx, rr, Math.PI / 2 + gap, Math.PI * 1.5 - gap); c.stroke();
    c.beginPath(); c.arc(cx, cx, rr, -Math.PI / 2 + gap, Math.PI / 2 - gap); c.stroke();
    if (hf > 0) {
      c.strokeStyle = p.bleed && (this.frame >> 2) % 2 ? '#ff3b3b' : low ? ((this.frame >> 3) % 2 ? '#ff3b3b' : '#a01818') : hf < 0.5 ? '#f2c14e' : '#7fe07f';
      c.beginPath(); c.arc(cx, cx, rr, Math.PI / 2 + gap, Math.PI / 2 + gap + (Math.PI - 2 * gap) * hf); c.stroke();
    }
    const bf = Math.max(0, Math.min(1, p.blood / 100));
    if (bf > 0) { c.strokeStyle = bf >= 1 ? '#ff2a4a' : '#b0102a'; c.beginPath(); c.arc(cx, cx, rr, Math.PI / 2 - gap, Math.PI / 2 - gap - (Math.PI - 2 * gap) * bf, true); c.stroke(); }
    c.strokeStyle = '#fff'; c.lineWidth = 3; const tk = Math.PI / 2 - gap - (Math.PI - 2 * gap) * 0.3;
    c.beginPath(); c.moveTo(cx + Math.cos(tk) * (rr - lw / 2), cx + Math.sin(tk) * (rr - lw / 2)); c.lineTo(cx + Math.cos(tk) * (rr + lw / 2), cx + Math.sin(tk) * (rr + lw / 2)); c.stroke();
    c.font = FONT(17); c.textAlign = 'center'; c.fillStyle = 'rgba(255,255,255,.7)'; c.fillText('N', cx, 12);
  }

  // ------------------------------------------------------------ overlay: world-anchored text, markers, crosshair
  overlay(g, R, time, I) {
    const c = this.ctx, w = innerWidth, h = innerHeight; c.clearRect(0, 0, w, h);
    const dt = Math.min(0.1, Math.max(0, time - (this.lastT ?? time))); this.lastT = time;
    const inGame = !g.menu;
    if (!inGame) return;
    const p = g.p, py = p.y || 0;
    c.textAlign = 'center'; c.lineJoin = 'round';
    for (const t of g.texts) {
      const s = R.project(t.x, (t.y || 2) + py, t.z); if (!s) continue;
      const a = Math.min(1, t.t * 2.5); c.globalAlpha = a; c.font = FONT(15 * (t.size || 1));
      c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 4; c.strokeText(t.s, s[0], s[1]); c.fillStyle = t.col; c.fillText(t.s, s[0], s[1]);
    }
    c.globalAlpha = 1;
    // the party: every follower and every rider still waiting gets a name tag, followers a health bar
    const tags = [];
    for (const v of g.survivors) {
      if (v.state !== 'follow' && v.state !== 'wait') continue;
      const s0 = R.project(v.x, (v.y || 0) + 2.45, v.z); if (!s0 || s0[0] < 0 || s0[1] < 0 || s0[0] > w || s0[1] > h) continue;
      tags.push([v, s0[0], s0[1]]);
    }
    tags.sort((a, b) => b[2] - a[2]);   // lowest on screen first; anything that would overlap it steps up a line
    for (let i = 0; i < tags.length; i++) for (let j = 0; j < i; j++) if (Math.abs(tags[i][1] - tags[j][1]) < 70 && Math.abs(tags[i][2] - tags[j][2]) < 22) { tags[i][2] = tags[j][2] - 22; j = -1; }
    for (const [v, sx, sy] of tags) {
      const s = [sx, sy];
      c.font = FONT(14); c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 4; c.fillStyle = v.state === 'follow' ? '#6ff3ff' : '#ffffff';
      const nm = v.state === 'wait' ? v.cast.nick + ' · HELP' : v.cast.nick; c.strokeText(nm, s[0], s[1]); c.fillText(nm, s[0], s[1]);
      if (v.state === 'follow') { const f = Math.max(0, Math.min(1, v.hp / 120)); c.fillStyle = 'rgba(0,0,0,.7)'; c.fillRect(s[0] - 20, s[1] + 5, 40, 5); c.fillStyle = f < 0.3 ? '#ff3b3b' : '#74dc6c'; c.fillRect(s[0] - 20, s[1] + 5, 40 * f, 5); }
    }
    // counter-kill prompts over lunging zombies
    const cg = this.glyph('counter');
    for (const z of g.zombies) {
      if (z.atkT > 0 && !z.thrall && !z.dead && (z.x - p.x) ** 2 + (z.z - p.z) ** 2 < 7) {
        const s = R.project(z.x, z.y + 2.4 * z.d.scale, z.z); if (!s) continue;
        const pulse = 1 + 0.15 * Math.sin(time * 30), r = 12 * pulse;
        c.fillStyle = 'rgba(0,0,0,.7)'; c.beginPath(); c.arc(s[0], s[1] - 6, r, 0, 7); c.fill(); c.strokeStyle = '#ff3b3b'; c.lineWidth = 2; c.stroke();
        c.font = FONT(16 * pulse); c.fillStyle = '#ff3b3b'; c.fillText(cg, s[0], s[1]);
      }
      if (z.d.boss && !z.dead) this.bossBar(c, z, w);
    }
    // the hit list target
    if (g.hit && !g.hit.dead) { const s = R.project(g.hit.x, g.hit.y + 3.2 * g.hit.d.scale, g.hit.z); if (s) { const t = '☠ ' + g.hit.bounty.name.toUpperCase(); c.font = FONT(14); c.fillStyle = '#f2c14e'; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 4; c.strokeText(t, s[0], s[1]); c.fillText(t, s[0], s[1]); } }
    // edge arrows: elevator when ready, revealed gears, waiting survivors
    const targets = [];
    if (g.phase !== 'roof') {
      if (p.gears >= 6) targets.push([g.world.elevator.x, g.world.elevator.z, '#ffdd33', 'ELEVATOR']);
      for (const gs of g.world.gearSpots) if (!gs.taken && gs.live && (gs.revealed || g.revealT > 0)) targets.push([gs.carrier && !gs.carrier.dead ? gs.carrier.x : gs.x, gs.carrier && !gs.carrier.dead ? gs.carrier.z : gs.z, '#6ff3ff', 'GEAR']);
      for (const v of g.survivors) if (v.state === 'wait' && Math.hypot(v.x - p.x, v.z - p.z) < 70) targets.push([v.x, v.z, '#33ddff', v.cast.nick]);
      if (g.hit && !g.hit.dead) targets.push([g.hit.x, g.hit.z, '#f2c14e', 'BOUNTY']);
    }
    for (const [x, z, col, label] of targets) {
      const s = R.project(x, 1, z); if (!s) continue;
      if (s[0] > 30 && s[0] < w - 30 && s[1] > 30 && s[1] < h - 30) continue;
      // arrows ride an ellipse inside the HUD so they never sit on the timer, the radar or the ammo
      const cx = w / 2, cy = h / 2, a = Math.atan2(s[1] - cy, s[0] - cx);
      const px = cx + Math.cos(a) * (w / 2 - 70), pyy = cy + Math.sin(a) * (h / 2 - 125);
      c.save(); c.translate(px, pyy); c.rotate(a); c.fillStyle = col; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.moveTo(14, 0); c.lineTo(-6, -9); c.lineTo(-2, 0); c.lineTo(-6, 9); c.closePath(); c.fill(); c.stroke(); c.restore();
      c.font = FONT(13); c.fillStyle = col; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 3; const d = label + ' ' + Math.round(Math.hypot(x - p.x, z - p.z)) + 'm';
      c.strokeText(d, px - Math.cos(a) * 30, pyy - Math.sin(a) * 30 + 4); c.fillText(d, px - Math.cos(a) * 30, pyy - Math.sin(a) * 30 + 4);
    }
    // announcements
    let y = h * 0.24;
    for (const a of g.announce) {
      c.globalAlpha = Math.min(1, a.t * 2); c.font = FONT(a.big ? 42 : 26);
      c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 6; c.strokeText(a.text, w / 2, y); c.fillStyle = a.col; c.fillText(a.text, w / 2, y); y += a.big ? 46 : 32;
    }
    c.globalAlpha = 1;
    // you are here: a bobbing chevron over the rider's head, gold on a dark outline, so the main character never gets lost in the horde
    if (g.phase !== 'lost' && !this.cards && g.camYaw == null) { const s = R.project(p.x, py + 2.35, p.z); if (s) { const x = s[0], yy = s[1] - 6 + Math.sin(time * 4) * 3;
      c.lineJoin = 'round'; c.beginPath(); c.moveTo(x - 14, yy - 14); c.lineTo(x + 14, yy - 14); c.lineTo(x, yy + 5); c.closePath();
      c.shadowColor = 'rgba(255,216,74,.7)'; c.shadowBlur = 12; c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,.85)'; c.stroke(); c.fillStyle = p.hp / g.s.hpMax < 0.25 && (this.frame >> 3) % 2 ? '#ff4a3a' : '#ffd84a'; c.fill(); c.shadowBlur = 0;
      const nm = (g.cast.nick || g.cast.name || '').toUpperCase(); c.font = FONT(15); c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.9)'; c.strokeText(nm, x, yy - 20); c.fillStyle = '#fff'; c.fillText(nm, x, yy - 20); } }
    // run start: the rider's name, big, so nobody watching a demo wonders who they are playing
    if (g.t < 4 && g.phase !== 'lost' && !this.cards) { const a = Math.min(1, g.t * 2, (4 - g.t) * 1.5); c.globalAlpha = a; c.textAlign = 'center'; c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,.85)';
      // a lower third: PLAYING AS in gold, the name under it, the crew under that
      const ly = h * 0.74, nm = (g.cast.nick || '').toUpperCase(); c.font = FONT(14); c.lineWidth = 4; c.strokeText('PLAYING AS', w / 2, ly - 30); c.fillStyle = '#ffd84a'; c.fillText('PLAYING AS', w / 2, ly - 30);
      c.font = FONT(34); c.lineWidth = 5; c.strokeText(nm, w / 2, ly); c.fillStyle = '#fff'; c.fillText(nm, w / 2, ly);
      if (g.cast.crew === 'opium') { c.font = FONT(13); c.lineWidth = 4; c.strokeText('OPIUM', w / 2, ly + 20); c.fillStyle = 'rgba(255,255,255,.7)'; c.fillText('OPIUM', w / 2, ly + 20); }
      c.globalAlpha = 1; }
    // stamina: a small wheel beside the rider, only while it is being spent
    const sf = p.stam / g.s.stamMax; this.stamA = Math.max(0, Math.min(1, (this.stamA || 0) + (sf < 0.995 ? dt * 6 : -dt * 2)));
    if (this.stamA > 0.01) { const s = R.project(p.x, py + 1.1, p.z); if (s) { const x = s[0] + 30, yy = s[1] - 8; c.globalAlpha = this.stamA; c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.6)'; c.beginPath(); c.arc(x, yy, 9, 0, 7); c.stroke(); c.strokeStyle = sf < 0.25 ? '#ff5a4f' : '#f2e15a'; c.beginPath(); c.arc(x, yy, 9, -Math.PI / 2, -Math.PI / 2 + sf * Math.PI * 2); c.stroke(); c.globalAlpha = 1; } }
    if (!I.isTouch) this.crosshair(c, g, R, I, dt); else this.sticks(c, I);
    // downed
    if (p.downT > 0) { c.font = FONT(32); c.fillStyle = '#ff3b3b'; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 6; const t = 'DOWN  ' + p.downT.toFixed(1); c.strokeText(t, w / 2, h * 0.62); c.fillText(t, w / 2, h * 0.62); }
    if (p.bandT > 0) { c.font = FONT(17); c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 4; c.strokeText('BANDAGING', w / 2, h * 0.62); c.fillText('BANDAGING', w / 2, h * 0.62); }
  }
  // the reticle: its gap is the gun's real spread at that distance, it kicks on each shot, turns red over a target,
  // draws the reload as a ring, and flashes a hit marker (white hit, gold crit, red kill)
  crosshair(c, g, R, I, dt) {
    const p = g.p, s = g.s, w = WEAPONS[s.weapon], py = (p.y || 0) + 1.2;
    let x = I.mx, y = I.my, ax, az;
    if (I.usingPad) { const d = 9; ax = p.x + Math.cos(p.aim) * d; az = p.z + Math.sin(p.aim) * d; const pr = R.project(ax, py, az); if (!pr) return; [x, y] = pr; }
    else { const a = R.unproject(x, y, py); ax = a[0]; az = a[1]; }
    if (g.muzzleN !== this.lastN) { this.lastN = g.muzzleN; this.kick = Math.min(1, this.kick + (w.pellets > 1 || w.boom ? 0.9 : 0.35)); }
    this.kick = Math.max(0, this.kick - dt * 5);
    const pp = R.project(p.x, py, p.z), dpx = pp ? Math.hypot(x - pp[0], y - pp[1]) : 120;
    const spread = w.pellets > 1 ? w.spread * 0.5 * (1 + s.proj * 0.15) : w.spread * s.spread + (s.proj ? 0.04 * s.proj : 0);
    const gap = 5 + Math.min(46, dpx * Math.tan(spread)) + this.kick * 9;
    const reload = p.reloadT > 0, over = !reload && !!g.nearestZ(ax, az, 1.0);
    const col = reload ? '#9a9a9a' : over ? '#ff3b3b' : '#ffffff';
    const seg = (x0, y0, x1, y1) => { c.moveTo(x0, y0); c.lineTo(x1, y1); };
    const draw = (lw, stroke) => {
      c.lineWidth = lw; c.strokeStyle = stroke; c.beginPath();
      seg(x - gap - 8, y, x - gap, y); seg(x + gap, y, x + gap + 8, y); seg(x, y - gap - 8, x, y - gap); seg(x, y + gap, x, y + gap + 8);
      c.stroke();
      if (w.pellets > 1) { c.beginPath(); c.arc(x, y, gap + 4, 0, 7); c.lineWidth = lw * 0.6; c.stroke(); }
    };
    c.lineCap = 'round'; draw(4.5, 'rgba(0,0,0,.6)'); draw(2, col);
    c.fillStyle = col; c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill();
    if (reload) {
      const tot = w.reload * s.reload, f = 1 - Math.max(0, p.reloadT) / tot;
      c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.6)'; c.beginPath(); c.arc(x, y, gap + 13, 0, 7); c.stroke();
      c.strokeStyle = '#f2c14e'; c.beginPath(); c.arc(x, y, gap + 13, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); c.stroke();
    } else {
      const mag = g.magSize();
      if (p.ammo <= Math.max(1, mag * 0.25)) {
        const t = p.ammo <= 0 ? `RELOAD [${this.glyph('reload')}]` : String(p.ammo);
        c.font = FONT(14); c.textAlign = 'center'; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 3; c.strokeText(t, x, y + gap + 26); c.fillStyle = p.ammo <= 0 ? '#ff5a4f' : '#f2c14e'; c.fillText(t, x, y + gap + 26);
      }
    }
    const hm = g.hitMark;
    if (hm && hm.t > 0) {
      hm.t -= dt; const a = Math.min(1, hm.t / 0.08), r0 = 5 + (1 - a) * 3, r1 = hm.kill ? 15 : 11;
      c.globalAlpha = a; c.lineWidth = hm.kill ? 3 : 2; c.strokeStyle = hm.kill ? '#ff3b3b' : hm.crit ? '#f2c14e' : '#ffffff'; c.beginPath();
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) seg(x + dx * r0, y + dy * r0, x + dx * r1, y + dy * r1);
      c.stroke(); c.globalAlpha = 1;
    }
    c.lineCap = 'butt';
  }
  bossBar(c, z, w) {
    const bw = Math.min(560, w * 0.6), x = (w - bw) / 2, y = 112;
    c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillRect(x - 2, y - 2, bw + 4, 10);
    c.fillStyle = '#c0101e'; c.fillRect(x, y, bw * Math.max(0, z.hp / z.maxHp), 6);
    c.font = FONT(15); c.fillStyle = '#fff'; c.textAlign = 'center'; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 3;
    c.strokeText('THE COUNT · OUTERSCOPE RECORDS, CEO', w / 2, y - 7); c.fillText('THE COUNT · OUTERSCOPE RECORDS, CEO', w / 2, y - 7);
  }
  sticks(c, I) {
    for (const s of ['move', 'aim']) { const t = I.touch[s]; if (!t) continue; c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3; c.beginPath(); c.arc(t.ox, t.oy, 60, 0, 7); c.stroke(); c.fillStyle = 'rgba(226,36,44,0.55)'; c.beginPath(); const dx = t.x - t.ox, dy = t.y - t.oy, l = Math.min(60, Math.hypot(dx, dy)), a = Math.atan2(dy, dx); c.arc(t.ox + Math.cos(a) * l, t.oy + Math.sin(a) * l, 24, 0, 7); c.fill(); }
  }

  // ------------------------------------------------------------ admin panel
  toggleAdmin() { this.adminOn = !this.adminOn; $('#admin').classList.toggle('on', this.adminOn); }
  buildAdmin() {
    const el = $('#admin');
    el.innerHTML = `<h4>ADMIN PANEL <small>[\` or F2]</small></h4><pre id="adstats"></pre>
      <label><input type="checkbox" id="ad-god"> God mode</label>
      <label><input type="checkbox" id="ad-nospawn"> Stop spawns</label>
      <label>Time scale <input type="range" id="ad-ts" min="0.1" max="3" step="0.1" value="1"> <span id="ad-tsv">1</span></label>
      <label>Spawn rate <input type="range" id="ad-sr" min="0" max="6" step="0.25" value="1"> <span id="ad-srv">1</span></label>
      <div class="grid">
        <button data-ad="lvl">+1 level</button><button data-ad="lvl5">+5 levels</button><button data-ad="cash">+$5000</button><button data-ad="blood">Full blood</button>
        <button data-ad="gears">All 6 gears</button><button data-ad="reveal">Reveal gears</button><button data-ad="count">Spawn Count</button><button data-ad="horde">Spawn horde</button>
        <button data-ad="hit">Hit list now</button><button data-ad="kill">Kill all</button><button data-ad="minute">Clock to 1:00</button><button data-ad="roof">Roof now</button>
        <button data-ad="heal">Heal</button><button data-ad="unlock">Unlock packs</button><button data-ad="scrip">+1000 scrip</button><button data-ad="u666">Unlock 666</button>
      </div>
      <label>Give card <select id="ad-card">${CARDS.map((c) => `<option value="${c.id}">${CATS[c.cat].name}: ${c.name}</option>`).join('')}</select><button data-ad="give">Give</button></label>
      <label>Weapon <select id="ad-wpn">${Object.keys(WEAPONS).map((k) => `<option value="${k}">${WEAPONS[k].name}</option>`).join('')}</select><button data-ad="wpn">Equip</button></label>
      <button data-ad="reset" class="danger">Reset save</button>`;
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-ad]'); if (b) this.adminAct(b.dataset.ad); });
    el.addEventListener('input', () => {
      const g = this.cb.getGame(); if (!g) return;
      g.admin.god = $('#ad-god').checked; g.admin.noSpawn = $('#ad-nospawn').checked;
      g.timeScale = +$('#ad-ts').value; $('#ad-tsv').textContent = g.timeScale; g.admin.spawnMul = +$('#ad-sr').value; $('#ad-srv').textContent = g.admin.spawnMul;
    });
  }
  adminAct(a) {
    const g = this.cb.getGame(), s = this.eng.save; if (!g) return; const p = g.p;
    switch (a) {
      case 'lvl': p.xp = g.xpNeed(p.level); g.checkLevel(); break;
      case 'lvl5': for (let i = 0; i < 5; i++) { p.xp = g.xpNeed(p.level); g.checkLevel(); } break;
      case 'cash': p.cash += 5000; break; case 'blood': p.blood = 100; break; case 'heal': p.hp = g.s.hpMax; p.bleed = 0; break;
      case 'gears': for (const q of g.world.gearSpots) q.taken = true; p.gears = 6; break;
      case 'reveal': g.revealT = 120; break;
      case 'count': g.spawn('count', null, true); break;
      case 'horde': for (let i = 0; i < 60; i++) g.spawn(g.pickKind(g.t / 60)); break;
      case 'hit': g.hitT = 0; g.hit = null; break;
      case 'kill': for (const z of g.zombies) if (!z.dead) g.kill(z, {}, false); break;
      case 'minute': g.timeLeft = 60; break;
      case 'roof': p.gears = 6; g.goRoof(); break;
      case 'unlock': for (const c of CARDS) if (c.pack && !s.unlocked.includes(c.id)) s.unlocked.push(c.id); this.eng.persist(); break;
      case 'scrip': s.scrip += 1000; this.eng.persist(); break;
      case 'u666': s.m666 = true; this.eng.persist(); break;
      case 'give': g.takeCard(CARD[$('#ad-card').value]); break;
      case 'wpn': p.boxWeapon = $('#ad-wpn').value; g.recompute(); p.ammo = g.magSize(); break;
      case 'reset': if (confirm('Wipe all DEADLINE progress?')) { localStorage.removeItem('deadline_save'); location.reload(); } break;
    }
  }
  adminStats(g, fps, st) {
    if (!g) return;
    $('#adstats').textContent = `fps ${fps.toFixed(0)}  draws ${st.draws}  tris ${(st.tris / 1000).toFixed(0)}k  pts ${st.pts}\nzombies ${g.zombies.length}  bullets ${g.bullets.length}  parts ${g.parts.length}\nseed ${g.seed}  t ${clock(g.t)}  phase ${g.phase}  level ${g.p.level}`;
  }
}
