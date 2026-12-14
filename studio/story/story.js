// DEADLINE: ATLANTA · STORY BOARD. Renders the lore bible from game/src/roster.js (the same file the game loads)
// plus the long-form material that only the bible needs: the label, the night, the map, the storyboard.
import { ROSTER, ROSTER_BY_ID, FACTIONS, DISTRICTS, RADIO_EXTRA, HITLIST_EXTRA, ENEMY_KINDS_EXTRA, LORE_SNIPPETS } from '../../game/src/roster.js';

// The game's own data (cast, enemies, hit list). Optional: the page still renders if it is mid-edit.
let G = {};
try { G = await import('../../game/src/data.js'); } catch (e) { console.warn('data.js not loaded, using fallbacks', e); }

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Portraits: the model sessions' cuts in art/chars/<id>/ (x4 upscale first, then the plain cut), our own sheet crop last.
const VIEW = { f: 'front', s: 'left', b: 'back' };
// Where each figure sits on the concept sheets (sheet letter, row-cell). Shown instead of the raw art id.
const SLOT = {"a_opium":"A1-1","a_techwear":"A1-2","a_puffer":"A1-3","a_trench":"A1-4","a_shambler":"A2-1","a_runner":"A2-2","a_riot":"A2-3","a_hazmat":"A2-4","a_bloated":"A3-1","a_stalker":"A3-2","a_medic":"A3-3","a_trader":"A3-4","b_opium":"B1-1","b_techwear":"B1-2","b_puffer":"B1-3","b_trench":"B1-4","b_shambler":"B2-1","b_runner":"B2-2","b_riot":"B2-3","b_hazmat":"B2-4","b_noble":"B3-1","b_feral":"B3-2","b_lycan":"B3-3","b_halflycan":"B3-4","b_bloated":"B4-1","b_stalker":"B4-2","b_medic":"B4-3","b_trader":"B4-4","c_opium":"C1-1","c_blond":"C1-2","c_rebel":"C1-3","c_gothic":"C1-4","c_shambler":"C2-1","c_runner":"C2-2","c_swat":"C2-3","c_hazmat":"C2-4","c_elder":"C3-1","c_nocturne":"C3-2","c_thrall":"C3-3","c_bathybrid":"C3-4","c_alpha":"C4-1","c_halflycan":"C4-2","c_lycanhunter":"C4-3","c_cryptid":"C4-4","c_medic":"C5-1","c_trader":"C5-2","c_mechanic":"C5-3","c_scavenger":"C5-4"};
const slotTxt = (id) => { const s = SLOT[id] || '?'; return `sheet ${s[0]}, row ${s[1]}, cell ${s.slice(3)}`; };
const srcs = (id, v, sm) => { const a = [`../../art/chars/${id}/${VIEW[v]}_x4.png`, `../../art/chars/${id}/${VIEW[v]}.png`]; return [...(sm ? a.reverse() : a), `img/${id}_${v}.png`]; };
const pic = (id, v = 'f', sm = false) => srcs(id, v, sm)[0];
const img = (id, v = 'f', cls = '', extra = '', sm = false) => `<img src="${pic(id, v, sm)}" data-id="${id}" data-v="${v}"${sm ? ' data-sm="1"' : ''} class="${cls}" alt="" loading="lazy" ${extra}>`;
const thumb = (id, extra = '') => img(id, 'f', '', extra, true);
const SIL = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 120"><g fill="#2a2224"><circle cx="30" cy="17" r="11"/><path d="M14 34h32l6 40-7 2-4-26v66h-9V84h-4v32h-9V50l-4 26-7-2z"/></g></svg>');
addEventListener('error', (e) => { // a missing cut falls through to the next source
  const im = e.target; if (!(im instanceof HTMLImageElement) || !im.dataset.id) return;
  const list = srcs(im.dataset.id, im.dataset.v || 'f', !!im.dataset.sm), n = +(im.dataset.try || 0) + 1;
  if (n < list.length) { im.dataset.try = n; im.src = list[n]; }
  else if (n === list.length) { im.dataset.try = n; im.classList.add('sil'); im.src = SIL; }   // no art for this one: a plain silhouette
}, true);
const disp = (c) => c.nick || c.name;
const chip = (id) => { const c = ROSTER_BY_ID[id]; return c ? `<span class="chip" data-open="${id}"><i>${thumb(id)}</i>${esc(disp(c)).toUpperCase()}</span>` : ''; };
const ROLE_COL = { crew: '#e0141e', survivor: '#3dc4ff', vendor: '#3dff8b', enemy: '#8a8a8a', elite: '#b13dff', boss: '#ffcc33' };
const KIND_BODY = { walker: 'a_shambler', runner: 'b_runner', brute: 'b_riot', bloater: 'a_hazmat', nosfer: 'b_noble', count: 'c_elder', lycan: 'b_lycan', stalker: 'a_stalker', thrall: 'c_thrall', cryptid: 'c_cryptid' };
const cityClock = (min) => { const m = Math.round(min * 20), h = Math.floor(m / 60) % 12 || 12; return `${h}:${String(m % 60).padStart(2, '0')} AM`; };
const mmss = (min) => `${String(Math.floor(min)).padStart(2, '0')}:${String(Math.round((min % 1) * 60)).padStart(2, '0')}`;
function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ============================================================================ THE LABEL
const LABEL_PROSE = [
  "A vampire's problem is time. A record label's whole business is time: masters that never expire, contracts that run in perpetuity throughout the universe, catalogues that keep earning long after the artists age and die. The Count worked this out in 1888, the first time he heard a human voice come back out of a wax cylinder, and he has not had a bad quarter since.",
  "Outerscope signs the talent, owns the masters and keeps the blood. Artists who sign the long-form deal (clause 66, page 66) get forever: they are turned, they never age and they never leave. Artists who don't sell get shelved, and a shelved vampire starves. The label calls that artist development.",
  "By 2009 the sound of the world was coming out of Atlanta, so the Count built the Spire on Peachtree to sit on top of it: sixty-six floors of black glass, no windows above sixty, an executive express lift that only goes to the roof.",
  "Then the label hit the problem every label hits. A thrall costs a bite, and bites don't scale. So Studio Zero, the research floor in the Spire's sub-basement, tried to bottle loyalty: <b>SUPERFAN</b>, an energy shot cut with the Count's own blood, built to make fans who never stop paying.",
  "It launched on a Friday at 7 PM on the Spire plaza, at the release party for VIGIL's debut, <b>NO DAYLIGHT</b>. Ten thousand free cans, cold, in a red you could see from the interstate, handed out to a beat the label took from the producer without asking.",
  "Blood without the bite doesn't make thralls. It makes the dead: all of the hunger and none of the master. Wristband #0001 hit the floor in the VIP line at 8:47. He got back up at 8:51. Label staff kept handing out cans until 9:02, when the first bite went in. By midnight the city inside the Perimeter belonged to the night, the bombers were fuelling, and a voice nobody could trace came on the radio with a plan.",
];
const ONESHEET = [
  ['FOUNDED', '1888, Savannah, as the Outerscope Phonograph &amp; Sheet Music Co.'],
  ['HQ', 'The Spire, Peachtree St. 66 floors. No windows above 60.'],
  ['CHAIRMAN &amp; CEO', 'The Count (since 1888)'],
  ['HEAD OF A&amp;R', 'Mother Pallor'],
  ['SLOGAN', '<b>WE OWN THE SOUND.</b>'],
  ['TERM', 'In perpetuity throughout the universe'],
  ['ROYALTY', '12% after recoupment. Recoupment: pending.'],
  ['CLAUSE 66', 'One pint per album cycle'],
  ['NEWEST SIGNING', 'VIGIL (contract torn in half, 6:02 PM)'],
];
const LOGO = `<svg width="92" height="92" viewBox="0 0 100 100" aria-hidden="true">
  <circle cx="50" cy="50" r="44" fill="none" stroke="#e0141e" stroke-width="5"/>
  <g stroke="#e0141e" stroke-width="4"><line x1="50" y1="0" x2="50" y2="14"/><line x1="50" y1="86" x2="50" y2="100"/><line x1="0" y1="50" x2="14" y2="50"/><line x1="86" y1="50" x2="100" y2="50"/></g>
  <circle cx="50" cy="50" r="27" fill="#e0141e"/><circle cx="60" cy="43" r="25" fill="#0b0505"/><circle cx="50" cy="50" r="2.5" fill="#fff"/></svg>`;
const CAN = `<svg width="140" height="262" viewBox="0 0 140 262" aria-label="A can of SUPERFAN">
  <defs><linearGradient id="canb" x1="0" x2="1"><stop offset="0" stop-color="#2a0004"/><stop offset=".16" stop-color="#a00e1a"/><stop offset=".3" stop-color="#ff5a5a"/><stop offset=".42" stop-color="#c0101e"/><stop offset=".8" stop-color="#4a0007"/><stop offset="1" stop-color="#140002"/></linearGradient>
  <linearGradient id="lid" x1="0" x2="1"><stop offset="0" stop-color="#444"/><stop offset=".3" stop-color="#eee"/><stop offset=".65" stop-color="#888"/><stop offset="1" stop-color="#2a2a2a"/></linearGradient></defs>
  <rect x="15" y="22" width="110" height="212" rx="10" fill="url(#canb)"/>
  <rect x="15" y="68" width="110" height="102" fill="#0b0505" opacity=".88"/>
  <text x="70" y="61" fill="#ffcc33" font-family="Impact,Arial Black" font-size="10" letter-spacing="2" text-anchor="middle">DRINK THE DROP</text>
  <text x="70" y="113" fill="#fff" font-family="Impact,Arial Black" font-size="36" text-anchor="middle" letter-spacing="1">SUPER</text>
  <text x="70" y="152" fill="#e0141e" font-family="Impact,Arial Black" font-size="40" text-anchor="middle" letter-spacing="3">FAN</text>
  <text x="70" y="188" fill="#fcc" font-family="Verdana" font-size="7.5" text-anchor="middle" letter-spacing="1">AN OUTERSCOPE BEVERAGE</text>
  <text x="70" y="200" fill="#fcc" font-family="Verdana" font-size="6.5" text-anchor="middle" opacity=".8">355 ML · PROPRIETARY BLEND</text>
  <rect x="33" y="30" width="7" height="196" fill="#fff" opacity=".16"/>
  <ellipse cx="70" cy="234" rx="55" ry="9" fill="#1a0003"/>
  <ellipse cx="70" cy="22" rx="55" ry="10" fill="url(#lid)"/><ellipse cx="70" cy="22" rx="44" ry="7" fill="#9a9a9a"/><rect x="57" y="15" width="26" height="8" rx="4" fill="#d8d8d8" stroke="#666"/>
  <path d="M40 240 q2 10 0 16 q-2 4 2 4 q4 0 2 -4 q-2 -6 0 -16z M88 238 q2 6 0 9 q-2 3 1 3 q3 0 1 -3 q-2 -3 0 -9z" fill="#8a0008"/></svg>`;
const CONTRACT = `<h4>OUTERSCOPE RECORDS · EXCLUSIVE RECORDING AGREEMENT · p. 66</h4>
  <p><b>66. PERPETUITY.</b> Artist hereby grants, assigns and transfers to Company, irrevocably and in perpetuity throughout the universe, all right, title and interest in and to Artist's name, likeness, voice, recordings and blood (the "Blood"), whether now known or hereafter devised.</p>
  <p><b>66(a).</b> Company shall collect the Blood at the conclusion of each Album Cycle, in an amount not less than one (1) pint. <b>66(b).</b> Artist acknowledges that daylight is not a term of this Agreement.</p>
  <div class="sigs"><b>ARTIST</b><span>torn in half, 6:02 PM</span><b>COMPANY</b><span>C.</span></div>
  <div class="void">VOID</div><div class="print"></div>`;

function renderLabel() {
  $('#label-prose').innerHTML = '<h3 class="bar">WHY A VAMPIRE RUNS A RECORD LABEL</h3>' + LABEL_PROSE.slice(0, 3).map((p) => `<p>${p}</p>`).join('') +
    '<h3 class="bar" style="margin-top:18px">HOW IT STARTED: SUPERFAN</h3>' + LABEL_PROSE.slice(3).map((p) => `<p>${p}</p>`).join('') +
    `<div class="chips" style="margin-top:10px">${['c_elder', 'b_noble', 'c_nocturne', 'c_thrall', 'b_feral', 'c_bathybrid'].map(chip).join('')}</div>`;
  $('#labelmark').innerHTML = LOGO + '<div class="wm">OUTERSCOPE<small>RECORDS · EST. 1888</small></div>';
  $('#onesheet').innerHTML = ONESHEET.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  $('#can').innerHTML = CAN + '<p>Ten thousand handed out free on the Spire plaza, 7 PM.</p>';
  $('#contract').innerHTML = CONTRACT;
}

// ============================================================================ THE NIGHT
const TIMELINE = [
  { era: 'BEFORE TONIGHT' },
  { when: '1837', t: 'TERMINUS', ids: ['c_alpha'], p: 'A stake marks the end of the Western & Atlantic line and a camp grows around it. That summer a rail gang is bitten in the river woods. The change makes them good at the hardest work, and they lay track by moonlight. The pack is older than the city\'s name.' },
  { when: '1864', t: 'THE FIRST BURNING', p: 'The city burns. The pack fights the fire house to house and saves the yards. Atlanta will put a phoenix on its seal: rising from the ashes. Remember that bird.' },
  { when: '1865', t: 'A GENTLEMAN FROM SAVANNAH', ids: ['c_elder'], p: 'A buyer who only takes evening appointments pays cash for the burned blocks along Peachtree. The pack smells him from the yards. They have hated each other ever since.' },
  { when: '1888', t: 'OUTERSCOPE', p: 'He hears his first recording and understands at once: a voice that never dies, owned forever. The Outerscope Phonograph & Sheet Music Co. opens that winter.' },
  { when: '1889', t: 'FOR STORAGE', ids: ['b_feral', 'c_bathybrid'], p: 'Outerscope buys six mausoleums at Westview Cemetery, for storage. The first shelved artists go in that year. Some of them are still there.' },
  { when: '1982', t: 'HOLLOW JACK', ids: ['c_lycanhunter'], p: 'A young wolf goes into the Chattahoochee woods for one night and never changes back. The pack starts leaving him the jobs nobody else can do.' },
  { when: '2009', t: 'THE SPIRE', p: 'Outerscope moves its headquarters to Atlanta, because that is where the sound is. The Spire opens on Peachtree. Earl Whitfield is hired to keep its lifts running.' },
  { when: 'THIS SPRING', t: 'THE SIGNING', ids: ['a_opium', 'b_opium', 'c_opium', 'c_blond'], p: 'Mother Pallor signs VIGIL, four kids out of Atlanta basements with a sound nobody can stop playing. Her notes: "Great pipes. Bad attitude. Turn him."' },
  { when: '3 WEEKS AGO', t: 'STUDIO ZERO', ids: ['a_techwear'], p: 'Work order: 4,000 litres of whole blood, donor C., billed to Marketing. LOOP, the studio engineer, saves a copy to a thumb drive in her hood.' },
  { era: 'TONIGHT' },
  { when: '6:02 PM', t: 'CLAUSE 66', ids: ['c_gothic'], cls: 'tonight', p: 'An hour before doors, MOURN finds clause 66 on page 66 and tears the contract in half in front of Mother Pallor. VIGIL plays the party anyway. Their fans are already outside.' },
  { when: '7:00 PM', t: 'NO DAYLIGHT', ids: ['c_opium', 'b_bloated'], cls: 'tonight', p: 'Release party on the Spire plaza. Ten thousand free cans of SUPERFAN, played in to SAINT CINDER\'s beat. The brand ambassadors start a six-hour livestream.' },
  { when: '8:47 PM', t: 'WRISTBAND #0001', ids: ['a_shambler', 'c_medic'], cls: 'tonight', p: 'First collapse, in the VIP line. SCRUBS, volunteering in the first-aid tent, treats the first fifteen "faints" and works out it is the drink by the fourth.' },
  { when: '8:51 PM', t: 'BACK UP', ids: ['b_trench'], cls: 'tonight', p: 'Wristband #0001 gets back up. Label staff hand out more cans. LENS films all of it.' },
  { when: '9:02 PM', t: 'FIRST BITE', ids: ['c_blond', 'b_runner'], cls: 'tonight', p: 'KEN CARSON stage-dives into a crowd that is already dead. The pit goes from mosh to massacre in eleven seconds.' },
  { when: '9:30 PM', t: 'THE LINE', ids: ['a_riot'], cls: 'tonight', p: 'Riot police lock the plaza. The line holds for eleven minutes.' },
  { when: '10:00 PM', t: 'STATE MEN', ids: ['b_riot'], cls: 'tonight', p: 'Troopers come up the interstate to reinforce the Line. They reinforce it.' },
  { when: '10:20 PM', t: 'CLIFTON ROAD', ids: ['a_hazmat', 'b_hazmat'], cls: 'tonight', p: 'Federal containment teams arrive from the labs on Clifton Road in level-A suits. The suits hold. The seals do not.' },
  { when: '11:00 PM', t: 'NO-KNOCK', ids: ['c_swat'], cls: 'tonight', p: 'A tactical team goes up the Spire to extract the executives.' },
  { when: '11:15 PM', t: 'MARTA STOPS', ids: ['c_hazmat', 'c_scavenger'], cls: 'tonight', p: 'Every train stops where it stands. Five Points is sealed with the decon crew inside. Down in the tunnels, Lost & Found starts shopping.' },
  { when: '11:30 PM', t: 'THE PERIMETER', cls: 'tonight', p: 'I-285 closes. The ring road is the quarantine line now. Nobody inside it is coming out by road.' },
  { when: '11:40 PM', t: 'PROTOCOL EXCLUSIVE', ids: ['c_mechanic', 'c_thrall'], cls: 'tonight', p: 'The Count locks the Spire. GREASE pulls the six drive gears from the executive express, on orders. The interns carry them off into the city. No-Knock comes back down the stairs working for the label.' },
  { when: '11:52 PM', t: 'OPERATION PHOENIX', cls: 'tonight', p: 'Authorised. Bombers wheels-up at 5:30. Target: everything inside the Perimeter, at dawn. Somebody in the briefing room calls it fitting.' },
  { when: '11:59 PM', t: 'DISPATCH', cls: 'tonight', p: 'A voice on a frequency nobody owns: six gears, one elevator, one way out. Ride.' },
  { era: 'THE RUN' },
  { when: '12:00 AM', t: 'EIGHTEEN MINUTES', cls: 'run', p: 'The run starts. Every minute on the clock is twenty minutes of the night.' },
  { when: '6:00 AM', t: 'DAWN', cls: 'run', p: 'The sun, the bombers and the end of the Spire arrive together. Be in the air.' },
];
function renderTimeline() {
  $('#timeline').innerHTML = TIMELINE.map((e) => e.era ? `<div class="tle era"><span>${e.era}</span></div>` :
    `<div class="tle ${e.cls || ''}"><div class="when">${esc(e.when)}</div><h4>${esc(e.t)}</h4><p>${esc(e.p)}</p>${e.ids ? `<div class="chips">${e.ids.map(chip).join('')}</div>` : ''}</div>`).join('');
  // alternate sides within each era (eras reset the rhythm)
  let i = 0; for (const el of $('#timeline').children) { if (el.classList.contains('era')) { i = 0; continue; } if (i++ % 2) el.classList.add('right'); }
}

// ============================================================================ THE SIDES
const MESSENGERS = [ // fallback if data.js is mid-edit; the live list comes from data.js CAST
  { nick: 'FLASH', name: 'Rico Delgado', hood: 'Bankhead' }, { nick: 'SILK', name: 'Nadia Okafor', hood: 'Zone 6' },
  { nick: 'GHOST', name: 'Kenji Watanabe', hood: 'Buford Hwy' }, { nick: 'DEE', name: 'Dolores Kowalski', hood: 'Cabbagetown' },
  { nick: 'BRAKES', name: 'Marcus Bell', hood: 'West End' }, { nick: 'PREE', name: 'Priya Sharma', hood: 'Midtown' },
  { nick: 'TWO-TIMES', name: 'Tommy Russo', hood: 'Buckhead' },
];
const messengers = () => (G.CAST && G.CAST.length ? G.CAST : MESSENGERS);
function renderFactions() {
  $('#factions').innerHTML = Object.entries(FACTIONS).map(([id, f]) => {
    const mem = ROSTER.filter((c) => c.faction === id);
    const members = id === 'dispatch'
      ? messengers().map((m) => `<span class="messenger"><b>${esc(m.nick)}</b> ${esc(m.name)} · ${esc(m.hood)}</span>`).join('')
      : mem.map((c) => thumb(c.id, `data-open="${c.id}" title="${esc(disp(c))}"`)).join('');
    return `<div class="fac${id === 'dispatch' ? ' wide' : ''}" style="--fc:${f.col}"><div class="band">${f.name}<small>${id === 'dispatch' ? messengers().length + ' RIDERS' : mem.length + ' ON THE SHEETS'}</small></div>
      <div class="motto">“${esc(f.motto)}”</div><p>${esc(f.blurb)}</p><div class="wants">WANTS: ${esc(f.wants)}</div>
      <ul>${f.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul><div class="members">${members}</div></div>`;
  }).join('');
}

// ============================================================================ ATLANTA
const PLACES = { // map position (600x600, north up), label side, landmarks, whose home it is
  'Peachtree':   { x: 300, y: 298, a: 'end', lm: 'The Spire (Outerscope HQ) · the plaza, ground zero · Five Points' },
  'Midtown':     { x: 318, y: 214, a: 'start', lm: 'The Night Ward parking deck · theatre row · the park' },
  'Buckhead':    { x: 330, y: 104, a: 'start', lm: "Blackout-glass mansions · BARREL's wine cellar · Executive Housing" },
  'Buford Hwy':  { x: 474, y: 150, a: 'middle', lm: 'Strip-mall kitchens, still lit · the creek beds · the river woods beyond' },
  'Cabbagetown': { x: 378, y: 312, a: 'start', lm: 'The mill lofts · the painted tunnel under Krog St (the Swap) · the old cemetery' },
  'Zone 6':      { x: 424, y: 398, a: 'start', lm: 'East Atlanta · Moreland Ave · an empty precinct' },
  'West End':    { x: 232, y: 396, a: 'end', lm: 'Westview Cemetery and the Shelved · a church-basement aid post · the old porches' },
  'Bankhead':    { x: 160, y: 262, a: 'middle', lm: 'The rail yards (Terminus) · Bankhead Hwy · the pawn shop' },
  'MARTA':       { x: 300, y: 344, a: 'start', lm: 'Five Points, sealed · trains stopped in the tunnels · Lost & Found\'s camp' },
};
function renderAtlanta() {
  const homes = {}; for (const m of messengers()) homes[m.hood] = m.nick;
  const r = rng(66); let fires = '';
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 230; fires += `<circle cx="${(300 + Math.cos(a) * d).toFixed(0)}" cy="${(305 + Math.sin(a) * d).toFixed(0)}" r="${(2 + r() * 6).toFixed(1)}" fill="url(#fire)" opacity="${(0.4 + r() * 0.6).toFixed(2)}"><animate attributeName="opacity" values="1;.4;1" dur="${(0.8 + r() * 1.6).toFixed(2)}s" repeatCount="indefinite"/></circle>`; }
  let grid = ''; for (let i = 30; i < 600; i += 30) grid += `<line x1="${i}" y1="0" x2="${i}" y2="600"/><line x1="0" y1="${i}" x2="600" y2="${i}"/>`;
  const pins = Object.entries(PLACES).map(([n, p]) => {
    const col = DISTRICTS[n]?.col || '#fff', dx = p.a === 'end' ? -14 : p.a === 'start' ? 14 : 0, dy = p.a === 'middle' ? -16 : 5;
    return `<g class="pin" data-d="${n}"><circle cx="${p.x}" cy="${p.y}" r="18" fill="${col}" opacity=".12"/><circle class="dot" cx="${p.x}" cy="${p.y}" r="7" fill="${col}" stroke="#000" stroke-width="2"/>
      <text x="${p.x + dx}" y="${p.y + dy}" text-anchor="${p.a}" font-size="17" fill="#fff" stroke="#000" stroke-width="4" paint-order="stroke">${n.toUpperCase()}</text></g>`;
  }).join('');
  $('#map').innerHTML = `<defs><radialGradient id="fire"><stop offset="0" stop-color="#ffd27a"/><stop offset=".4" stop-color="#ff6a1a"/><stop offset="1" stop-color="#ff2a00" stop-opacity="0"/></radialGradient>
      <path id="perimT" d="M 56 305 A 244 244 0 0 1 544 305"/><path id="perimB" d="M 50 305 A 250 250 0 0 0 550 305"/></defs>
    <g stroke="#2a0a0a" stroke-width="1" opacity=".55">${grid}</g>
    <path d="M 232 0 C 170 70 110 120 78 210 S 34 420 0 560" fill="none" stroke="#0e2a44" stroke-width="9" opacity=".9"/>
    <text x="62" y="140" fill="#3d7ab0" font-size="12" letter-spacing="2" transform="rotate(-58 62 140)">CHATTAHOOCHEE</text>
    <circle cx="300" cy="305" r="258" fill="none" stroke="#e0141e" stroke-width="4" stroke-dasharray="14 8" opacity=".9"/>
    <g font-size="12" letter-spacing="4" fill="#ff5a5a"><text><textPath href="#perimT" startOffset="50%" text-anchor="middle">I-285 · THE PERIMETER</textPath></text><text dy="-6"><textPath href="#perimB" startOffset="50%" text-anchor="middle">EVERYTHING INSIDE BURNS AT DAWN</textPath></text></g>
    <path d="M 296 40 C 306 200 292 430 302 570" fill="none" stroke="#3a1414" stroke-width="5"/><path d="M 40 350 L 562 340" fill="none" stroke="#3a1414" stroke-width="5"/>
    <path d="M 304 60 C 310 200 296 430 306 560" fill="none" stroke="#ff6a2a" stroke-width="2" stroke-dasharray="2 5"/><path d="M 60 346 L 545 336" fill="none" stroke="#3dc4ff" stroke-width="2" stroke-dasharray="2 5"/>
    ${fires}
    <g transform="translate(300 290)"><circle cx="0" cy="-20" r="26" fill="#e0141e" opacity=".14"/><polygon points="-8,0 8,0 3,-50 -3,-50" fill="#050101" stroke="#e0141e" stroke-width="2"/><line x1="0" y1="-50" x2="0" y2="-62" stroke="#e0141e" stroke-width="2"/><circle cx="0" cy="-63" r="3.5" fill="#f22"><animate attributeName="opacity" values="1;0;1" dur="1s" repeatCount="indefinite"/></circle></g>
    ${pins}
    <g fill="#a77" font-size="12" letter-spacing="2"><text x="562" y="34" text-anchor="middle" fill="#fff" font-size="16">N</text><path d="M562 40 l-6 14 l6 -4 l6 4z" fill="#fff"/>
      <text x="18" y="586">QUARANTINE MAP · 12:00 AM</text><text x="582" y="586" text-anchor="end" fill="#ff6a2a">— MARTA N/S  </text><text x="582" y="572" text-anchor="end" fill="#3dc4ff">— MARTA E/W  </text></g>`;
  $('#districts').innerHTML = Object.entries(DISTRICTS).map(([n, d]) => {
    const who = ROSTER.filter((c) => c.district === n);
    return `<div class="dist" id="d-${n.replace(/\W/g, '')}" style="--dc:${d.col}"><h4>${n.toUpperCase()}</h4>${homes[n] ? `<div class="home">HOME OF ${esc(homes[n])}</div>` : '<div class="home" style="color:#a77">NOBODY\'S HOME</div>'}
      <p>${esc(d.line)}</p><div class="lm">${esc(PLACES[n]?.lm || '')}</div><div class="chips">${who.map((c) => chip(c.id)).join('')}</div></div>`;
  }).join('');
  for (const g of document.querySelectorAll('#map .pin')) g.addEventListener('click', () => {
    document.querySelectorAll('#map .pin.on, .dist.on').forEach((e) => e.classList.remove('on')); g.classList.add('on');
    const card = $('#d-' + g.dataset.d.replace(/\W/g, '')); card.classList.add('on'); card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

// ============================================================================ BOSSES + HIT LIST
function stat(rows) { return `<div class="stat">${rows.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div>`; }
function renderBosses() {
  const E = G.ENEMIES || {}, cnt = E.count || { hp: 5200, dmg: 30, speed: [2.6, 2.6], scale: 2.3 }, ly = ENEMY_KINDS_EXTRA.lycan;
  const pallor = (G.HITLIST || []).find((h) => h.name === 'Mother Pallor') || { hpMul: 2.5, reward: 1000 };
  const C = ROSTER_BY_ID;
  $('#bosslist').innerHTML = `
  <div class="boss big"><div class="portrait" data-open="c_elder">${img('c_elder')}</div><div>
    <h4>THE COUNT</h4><div class="ttl">${esc(C.c_elder.title)}</div>
    <p>${esc(C.c_elder.bio)}</p>
    ${stat([['HP', cnt.hp.toLocaleString()], ['HITS FOR', cnt.dmg], ['PACE', 'Walks. Never runs.'], ['MEETINGS', '07:00 (2:20 AM) on Peachtree · 14:00 (4:40 AM), the encore · the roof, always'], ['WEAK TO', 'Stakes (x3), Silverblood, Night Lord, the DAWNBREAKER from the Lost &amp; Found box'], ['ENTOURAGE', 'The Suits in front, the Interns behind']])}
  </div></div>
  <div class="boss big alt"><div class="portrait" data-open="c_alpha">${img('c_alpha')}</div><div>
    <h4>ZERO MILE</h4><div class="ttl">${esc(C.c_alpha.name)} · ${esc(C.c_alpha.title)}</div>
    <p>${esc(C.c_alpha.bio)}</p>
    ${stat([['HP', `~${(ly.hp * 4).toLocaleString()} (4x lycan)`], ['WHEN', 'Proposed: 12:00 (4:00 AM), the pack moves on the Spire'], ['WANTS', 'The Count. You only if you are in the way.'], ['WEAK TO', 'Fire, silver. Regenerates otherwise.'], ['TWIST', 'If he meets the Count they fight each other. Let them.']])}
  </div></div>
  <div class="boss"><div class="portrait redacted"><span>PHOTO WITHHELD<br>BY LEGAL</span></div><div>
    <h4>MOTHER PALLOR</h4><div class="ttl">Head of A&amp;R, Outerscope Records</div>
    <p>She signs the talent. Then she turns it. Forty years of discovering the sound of Atlanta, and not one of her signings has ever seen a sunrise. She found VIGIL. She wants them back, on paper or in a coffin, and she will take either.</p>
    ${stat([['HIT LIST', `nosfer x${pallor.hpMul} HP · $${pallor.reward}`], ['MODEL', 'Not on the sheets yet. Until she gets one: the Suits body, paler, with a veil.']])}
  </div></div>
  <div class="boss mini"><div class="portrait" data-open="c_swat">${img('c_swat')}</div><div>
    <h4>THE GEAR WARDEN</h4><div class="ttl">Outerscope Security · the last gear, 11:00</div>
    <p>The game's last-gear mini-boss: a brute at 4x HP carrying gear six. In the world he is No-Knock's last man, who came down from the Spire working for the label.</p>
    ${stat([['BODY', 'No-Knock (sheet C2-3)'], ['BOUNTY', '$1,200']])}</div></div>
  <div class="boss mini"><div class="portrait" data-open="c_thrall">${img('c_thrall')}</div><div>
    <h4>THE GEAR RUNNER</h4><div class="ttl">Got your gear · 2:30</div>
    <p>The carried gear: a fast elite with gear three under its arm. In the world it is one of the Interns, unpaid, terrified and much faster than you.</p>
    ${stat([['BODY', 'the Interns (sheet C3-3)'], ['BOUNTY', '$400']])}</div></div>`;
  const posters = [...(G.HITLIST || []).map((h) => ({ ...h, body: h.name === 'Mother Pallor' ? null : KIND_BODY[h.kind], stand: h.name !== 'Mother Pallor' })), ...HITLIST_EXTRA.map((h) => ({ ...h, isNew: true }))];
  $('#wanted').innerHTML = posters.map((h) => `<div class="poster" ${h.body ? `data-open="${h.body}"` : ''}>${h.isNew ? '<span class="new">NEW</span>' : ''}<div class="w">WANTED</div>
    ${h.body ? `<div class="ph">${img(h.body)}</div>` : '<div class="ph redacted">PHOTO WITHHELD</div>'}
    <div class="n">${esc(h.name).toUpperCase()}</div><div class="t">${esc(h.title)}${h.line ? `<br><i>${esc(h.line)}</i>` : ''}</div>
    <div class="r">$${h.reward.toLocaleString()}</div><div class="m">${esc(h.kind).toUpperCase()} · x${h.hpMul} HP${h.district ? ' · ' + esc(h.district).toUpperCase() : ''}${h.drop ? ' · DROPS A GEAR' : ''}${h.stand && h.body ? ` · STAND-IN: ${esc(disp(ROSTER_BY_ID[h.body] || {})).toUpperCase()}` : ''}</div></div>`).join('') + YOU;
}

// The last poster on the wall is the one Outerscope printed tonight.
const YOU = `<div class="poster you"><div class="w">WANTED</div><div class="ph"><svg viewBox="0 0 100 120" aria-hidden="true"><circle cx="50" cy="30" r="17" fill="#0b0b0d" stroke="#e2242c" stroke-width="2"/><path d="M18 118 C18 74 30 56 50 56 C70 56 82 74 82 118z" fill="#0b0b0d" stroke="#e2242c" stroke-width="2"/><text x="50" y="38" text-anchor="middle" font-size="22" fill="#e2242c">?</text></svg></div>
  <div class="n">THE MESSENGER</div><div class="t">Unsigned. Carrying label property: six gears.<br><i>Printed by Outerscope Security at 12:05 AM. Every rider on the dispatch channel matches.</i></div>
  <div class="r">$66,000</div><div class="m">ANY RIDER · DEAD OR SIGNED · THE ROOF</div></div>`;

// ============================================================================ THE RUN (storyboard)
const SKY = {
  fire: 'linear-gradient(#0d0102 0%, #3a0606 48%, #9a2a08 82%, #e0641a 100%)',
  night: 'linear-gradient(#030104 0%, #1e0410 60%, #5a0c0c 100%)',
  cyan: 'linear-gradient(#020608 0%, #062a33 58%, #0d6a78 100%)',
  gold: 'linear-gradient(#0b0802 0%, #3a2806 60%, #9a7010 100%)',
  violet: 'linear-gradient(#06020f 0%, #2c0a4a 58%, #8a1a78 100%)',
  crimson: 'linear-gradient(#000 0%, #2a0006 45%, #9a0014 100%)',
  amber: 'linear-gradient(#0a0502 0%, #3a1c06 55%, #c0620a 100%)',
  dawn: 'linear-gradient(#1c1236 0%, #6a2a5c 38%, #ff7a52 72%, #ffd29a 100%)',
};
const RIM = { fire: 'rgba(255,110,30,.55)', night: 'rgba(255,40,40,.45)', cyan: 'rgba(80,255,255,.45)', gold: 'rgba(255,204,51,.5)', violet: 'rgba(220,80,255,.5)', crimson: 'rgba(255,20,40,.6)', amber: 'rgba(255,150,40,.55)', dawn: 'rgba(255,180,120,.5)' };
// cast: [id, x%, height%, flags] flags: f = far, x = flip
const BEATS = [
  { t: 0, title: 'SPAWN', mood: 'fire', cast: [['a_shambler', 16, 46, 'f'], ['c_shambler', 68, 40, 'f'], ['b_shambler', 84, 44, 'fx'], ['a_opium', 44, 82]],
    shot: "Top-down, low and red. The rider hits the street in their home district: sirens, a burning bus, the Spire's red light on the skyline. Down the block, the Guest List turns toward the noise.",
    play: 'Clock at 18:00. Starter 9, 100 HP, Blood Dash ready. Walkers only. Two gear signals are already live and close.', radio: ['start', 0] },
  { t: 0.5, title: 'FIRST BLOOD', mood: 'fire', cast: [['b_shambler', 82, 48, 'fx'], ['a_runner', 26, 62, 'x'], ['a_shambler', 64, 58], ['c_blond', 44, 80]], shout: 'LEVEL UP', sc: '#ffcc33',
    shot: 'Muzzle flash lights a street full of wristbands. The first level-up freezes the frame and deals three cards onto the asphalt.',
    play: 'Kills feed XP; every level deals three perk cards. Kill streaks build HEAT, up to x8 cash and score.', radio: 'Dispatch: that is a level. Pick a card, any card, but pick it fast.' },
  { t: 1, title: 'FIRST GEAR', mood: 'cyan', cast: [['b_shambler', 80, 46, 'fx'], ['b_opium', 40, 80]], gear: [60, 30],
    shot: 'A gear glints cyan in the gutter under a wrecked Outerscope promo truck. HUSH reaches for it without a word.',
    play: 'Two loose gears from the start. Signal relays (E) light every gear for 45 s and pull the next signal a minute closer.', radio: ['firstGear', 0] },
  { t: 1.5, title: 'THE FIRST HORDE', mood: 'night', cast: [['a_runner', 16, 46, 'f'], ['c_shambler', 38, 40, 'f'], ['a_hazmat', 62, 42, 'f'], ['b_runner', 86, 46, 'fx'], ['a_shambler', 30, 54], ['b_shambler', 70, 52, 'x'], ['a_riot', 50, 64]], shout: 'HORDE INCOMING', sc: '#ff4444',
    shot: "Wide. One side of the map goes dark with bodies, riot shields at the front like it's still their job.",
    play: '20 + 4 per minute of the dead from one bearing. First at 1:30, then every 90 s, tightening to every 45 s.', radio: ['horde', 0] },
  { t: 2.5, title: 'THE GEAR RUNNER', mood: 'cyan', cast: [['a_runner', 20, 52, 'f'], ['b_noble', 84, 50, 'fx'], ['c_thrall', 46, 72]], gear: [54, 44], shout: 'A RUNNER HAS YOUR GEAR', sc: '#77ffff',
    shot: 'An intern in a lanyard sprints down an alley with a brass gear under his arm. A suit watches from a doorway and does nothing.',
    play: 'Gear three rides on a fast elite carrier. Kill it before it loses you. Suggested body: the Interns.', radio: 'Dispatch: some intern just ran off with your gear. Unpaid, and still faster than you.' },
  { t: 2.5, label: '02:30+', title: 'THE HIT LIST', mood: 'gold', cast: [['c_thrall', 24, 48, 'f'], ['c_thrall', 76, 46, 'fx'], ['b_noble', 50, 80]], shout: 'HIT LIST: STERLING ASHGROVE', sc: '#ffcc33',
    shot: "Freeze-frame, wanted-poster style. A name stamps across the screen in gold over the target's face.",
    play: 'A named elite with a cash bounty, every 2:50 from 2:30. Bounty Hunter doubles the pay and drops a card.', radio: 'Dispatch: bounty up. Sterling Ashgrove, "Outerscope VP of Marketing". $1200 on the head.' },
  { t: 4, title: 'THE CREW', mood: 'fire', cast: [['b_runner', 14, 46, 'f'], ['c_shambler', 88, 44, 'fx'], ['a_puffer', 38, 76], ['b_techwear', 60, 70, 'x']],
    shot: "A flare on a rooftop in a district that isn't yours. Two of VIGIL's people back to back with one magazine between them.",
    play: 'Find the crew: survivors join, fight beside you and pick you up when you drop. Bloaters from 3:00, brutes from 4:00.', radio: 'Dispatch: a survivor is broadcasting. Find them, they shoot straight.' },
  { t: 5, title: 'THE SAFE', mood: 'cyan', cast: [['b_shambler', 16, 46, 'f'], ['c_swat', 80, 58, 'fx'], ['c_gothic', 42, 76]], gear: [62, 52], shout: 'GEAR IN AN OUTERSCOPE SAFE', sc: '#77ffff',
    shot: 'A label safe in a Buckhead basement, the drill screaming, MOURN with her back to the door counting down the cut.',
    play: 'Gear four is locked in a label safe: drill it and hold the line while it cuts.', radio: 'Dispatch: the gear is in an Outerscope label safe. Drill it. Hold the line while it cuts.' },
  { t: 6, title: 'THE DELUXE DROPS', mood: 'violet', cast: [['b_bloated', 64, 44, 'f'], ['a_bloated', 22, 62], ['b_noble', 82, 66, 'x'], ['a_stalker', 48, 76]], shout: 'THEY ARE MUTATING', sc: '#dd66ff',
    shot: "The frame shifts violet. A walker convulses and grows spines; across the street a pale man in a black suit steps out of a car that wasn't there.",
    play: '2 AM: the Deluxe. Runners spike, the Suits (nosfer) start to spawn and the spawn rate keeps climbing.', radio: ['min6', 0] },
  { t: 7, title: 'THE COUNT', mood: 'crimson', cast: [['b_noble', 22, 62, 'f'], ['c_nocturne', 78, 60, 'fx'], ['c_thrall', 36, 44, 'f'], ['c_elder', 52, 92]], shout: 'THE COUNT HAS RISEN', sc: '#ff2222',
    shot: "Siren. The Spire's doors open and the Count walks out onto Peachtree with his board behind him. He doesn't run. He never runs.",
    play: 'Boss, 5,200 HP. Stakes triple, Silverblood stacks, Night Lord shreds him. Kill him or outlast him; if he lives, he comes back.', radio: ['boss', 0] },
  { t: 8, title: 'THE NEST', mood: 'night', cast: [['a_shambler', 12, 44, 'f'], ['b_hazmat', 88, 44, 'fx'], ['a_runner', 28, 56], ['b_runner', 74, 54, 'x'], ['c_runner', 52, 68]], gear: [50, 36], shout: 'GEAR IN A HOT ZONE', sc: '#ff8844',
    shot: "The signal sits in the middle of a nest: twenty-five of the dead standing in a ring around the gear like it's a campfire.",
    play: 'Gear five spawns inside a horde. Deluxe runners (the Encore) are in the mix now.', radio: 'Dispatch: gear signal in the middle of a nest. Go loud or go home.' },
  { t: 11, title: 'THE GEAR WARDEN', mood: 'cyan', cast: [['a_riot', 22, 56, 'f'], ['b_riot', 78, 56, 'fx'], ['c_swat', 50, 86]], gear: [57, 42], shout: 'THE GEAR WARDEN', sc: '#77ffff',
    shot: "No-Knock's last man, in Outerscope Security colours now, walks out of the smoke with gear six bolted to his vest.",
    play: 'The last gear rides on a mini-boss brute at 4x HP. Suggested body: No-Knock.', radio: "Dispatch: that's Outerscope Security and he is wearing your last gear. Take it off him." },
  { t: 12, title: 'THE PACK', mood: 'amber', scene: 'tracks', cast: [['b_lycan', 18, 62, 'f'], ['b_feral', 90, 40, 'fx'], ['c_lycanhunter', 76, 64, 'x'], ['c_alpha', 46, 86]], shout: 'TERMINUS IS RUNNING', sc: '#ff9a2a',
    shot: 'Howls from the rail yards. Under a full moon, wolves pour across the tracks into Bankhead and tear into a pack of the Shelved.',
    play: 'Proposed event: the pack moves on the Spire. Lycans hunt vampires first, so let them thin the Court. Twelve minutes on the clock: the bombers are fuelling.', radio: 'Dispatch: bombers are fuelling. And something is howling in the Bankhead yards that hates the Count more than you do.', proposed: true },
  { t: 14, title: 'THE ENCORE', mood: 'crimson', cast: [['c_nocturne', 34, 46, 'f'], ['c_bathybrid', 18, 58, 'x'], ['b_feral', 82, 52, 'x'], ['c_elder', 54, 90]], shout: 'THE COUNT HAS RISEN', sc: '#ff2222',
    shot: 'The Count again, angrier, with the B-Sides wheeling overhead. He only ever does two.',
    play: 'Second rising at 14:00 if you are still in the streets. Either way he keeps one last meeting on the roof.', radio: ['boss', 4] },
  { t: 15, title: 'ALL SIX · THE ELEVATOR', mood: 'fire', scene: 'lobby', cast: [['a_runner', 10, 46, 'f'], ['c_swat', 90, 54, 'fx'], ['c_mechanic', 25, 72], ['a_opium', 73, 76, 'x']], shout: 'DEFEND THE ELEVATOR', sc: '#ff4444',
    shot: 'Six gears tick cyan across the HUD. The Spire lobby: marble, blood, the express doors. GREASE torques the last gear in as the dead pour through the revolving door.',
    play: 'With all six, hold E for 30 s to repair the lift while the spawn rate runs at 1.8x. Then ride to the roof.', radio: ['allGears', 0] },
  { t: 16, title: 'THE ROOF', mood: 'violet', scene: 'roof', cast: [['c_bathybrid', 88, 44, 'fx'], ['a_stalker', 14, 58], ['c_blond', 36, 70], ['c_elder', 64, 80, 'x']], shout: 'THE ROOF', sc: '#ffffff',
    shot: 'Sixty-six floors up, the city burns like a circuit board. Stalkers come over the parapet and the Count steps out of the stairwell for the last meeting.',
    play: 'Hold the pad for 75 s. The Count spawns on the roof; the dead climb the edges. When the bird lands, get in.', radio: ['roof', 0] },
  { t: 18, title: 'DAWN · OPERATION PHOENIX', mood: 'dawn', scene: 'sky', cast: [],
    shot: 'Pink light on the Perimeter. Bombers in a wedge over the skyline. The Spire takes the first one.',
    play: 'In the bird: WIN, scrip, unlocks. Still in the streets: the bombs end the run.', radio: ['win', 1] },
];
function cityLine(seed, w = 800, h = 200, spire = true) {
  const r = rng(seed); let s = '';
  for (let x = -10; x < w;) { const bw = 18 + r() * 46, bh = 30 + r() * 90; s += `<rect x="${x.toFixed(0)}" y="${(h - bh).toFixed(0)}" width="${bw.toFixed(0)}" height="${bh.toFixed(0)}"/>`; if (r() < 0.25) s += `<rect x="${(x + bw / 2 - 1).toFixed(0)}" y="${(h - bh - 14).toFixed(0)}" width="2" height="14"/>`; x += bw + r() * 4; }
  if (spire) s += `<polygon points="${w * 0.62 - 22},${h} ${w * 0.62 + 22},${h} ${w * 0.62 + 8},${h - 178} ${w * 0.62 - 8},${h - 178}"/><rect x="${w * 0.62 - 1}" y="${h - 196}" width="2" height="18"/>`;
  return s;
}
function sceneSVG(b) {
  const city = `<svg class="city" viewBox="0 0 800 200" preserveAspectRatio="xMidYMax slice"><g fill="rgba(0,0,0,.82)">${cityLine(b.t * 7 + 3)}</g><circle cx="${800 * 0.62}" cy="6" r="3" fill="#f22"><animate attributeName="opacity" values="1;0;1" dur="1s" repeatCount="indefinite"/></circle></svg>`;
  if (b.scene === 'lobby') return `<svg class="city" style="height:100%" viewBox="0 0 800 450" preserveAspectRatio="xMidYMax slice">
      <rect x="0" y="0" width="800" height="450" fill="rgba(10,4,4,.55)"/><g fill="rgba(0,0,0,.6)"><rect x="40" y="40" width="46" height="330"/><rect x="714" y="40" width="46" height="330"/></g>
      <rect x="330" y="156" width="140" height="190" fill="#1a0e04" stroke="#c9a040" stroke-width="6"/><rect x="340" y="166" width="58" height="180" fill="#2a1a0a"/><rect x="402" y="166" width="58" height="180" fill="#2a1a0a"/><rect x="398" y="166" width="4" height="180" fill="#ffd27a" opacity=".9"/>
      <text x="400" y="146" fill="#c9a040" font-family="Impact" font-size="15" text-anchor="middle" letter-spacing="4">EXECUTIVE EXPRESS · 66</text>
      <rect x="0" y="346" width="800" height="104" fill="#1a0a0a"/><path d="M0 346 L800 346" stroke="#c9a040" stroke-width="2" opacity=".6"/><ellipse cx="420" cy="400" rx="140" ry="16" fill="#5a0008" opacity=".8"/></svg>`;
  if (b.scene === 'roof') return `<svg class="city" style="height:100%" viewBox="0 0 800 450" preserveAspectRatio="xMidYMax slice">
      <g fill="rgba(0,0,0,.5)" transform="translate(0 250) scale(1 .45)">${cityLine(99, 800, 200, false)}</g>
      <g fill="#ff8a2a" opacity=".55">${Array.from({ length: 60 }, (_, i) => `<rect x="${(i * 53) % 800}" y="${320 + (i * 37) % 40}" width="2" height="2"/>`).join('')}</g>
      <g transform="translate(560 70) rotate(-6)"><rect x="-60" y="-4" width="120" height="3" fill="#000"/><ellipse cx="0" cy="14" rx="34" ry="13" fill="#000"/><rect x="26" y="10" width="54" height="6" fill="#000"/><rect x="74" y="0" width="5" height="18" fill="#000"/><circle cx="-26" cy="20" r="2" fill="#7f7"><animate attributeName="opacity" values="1;0;1" dur=".6s" repeatCount="indefinite"/></circle><path d="M-10 26 L-40 160 L40 160 L10 26z" fill="rgba(255,255,220,.08)"/></g>
      <rect x="0" y="372" width="800" height="78" fill="#0c0508"/><rect x="0" y="364" width="800" height="10" fill="#1e0e12"/><circle cx="400" cy="410" r="36" fill="none" stroke="#ffcc33" stroke-width="4" opacity=".7"/><text x="400" y="424" fill="#ffcc33" font-family="Impact" font-size="34" text-anchor="middle" opacity=".7">H</text></svg>`;
  if (b.scene === 'tracks') return `<svg class="city" style="height:100%" viewBox="0 0 800 450" preserveAspectRatio="xMidYMax slice">
      <circle cx="660" cy="200" r="50" fill="#ffe7b0"/><circle cx="660" cy="200" r="80" fill="#ffd27a" opacity=".18"/>
      <g fill="rgba(0,0,0,.7)" transform="translate(0 150)">${cityLine(41, 800, 200, true)}</g>
      <rect x="0" y="340" width="800" height="110" fill="#120804"/>
      <g stroke="#5a4030" stroke-width="3"><line x1="300" y1="340" x2="40" y2="450"/><line x1="360" y1="340" x2="250" y2="450"/><line x1="440" y1="340" x2="550" y2="450"/><line x1="500" y1="340" x2="760" y2="450"/></g>
      <g stroke="#2a1a10" stroke-width="5">${Array.from({ length: 6 }, (_, i) => { const y = 346 + i * i * 3.4 + i * 4; const k = (y - 340) / 110; return `<line x1="${300 - 260 * k}" y1="${y}" x2="${360 - 110 * k}" y2="${y}"/><line x1="${440 + 110 * k}" y1="${y}" x2="${500 + 260 * k}" y2="${y}"/>`; }).join('')}</g></svg>`;
  if (b.scene === 'sky') return `<svg class="city" style="height:100%" viewBox="0 0 800 450" preserveAspectRatio="xMidYMax slice">
      <circle cx="250" cy="430" r="90" fill="#fff2c8" opacity=".9"/><circle cx="250" cy="430" r="150" fill="#ffd29a" opacity=".25"/>
      <g fill="#1a0c18">${[[300, 90, 1], [360, 70, .8], [240, 70, .8], [420, 50, .6], [180, 50, .6]].map(([x, y, s]) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 0 L60 22 L40 26 L0 14 L-40 26 L-60 22z"/>`).join('')}</g>
      <g fill="rgba(20,6,14,.92)" transform="translate(0 250)">${cityLine(7, 800, 200, true)}</g>
      <circle cx="${800 * 0.62}" cy="262" r="40" fill="#fff" opacity=".9"><animate attributeName="r" values="30;60;30" dur="1.4s" repeatCount="indefinite"/></circle><circle cx="${800 * 0.62}" cy="262" r="90" fill="#ff7a1a" opacity=".45"/>
      <g transform="translate(120 150) scale(.55)" fill="#000"><rect x="-60" y="-4" width="120" height="3"/><ellipse cx="0" cy="14" rx="34" ry="13"/><rect x="26" y="10" width="54" height="6"/></g></svg>`;
  return city;
}
function radioLine(r) { if (typeof r === 'string') return r; const arr = RADIO_EXTRA[r[0]] || []; return arr[r[1]] || arr[0] || ''; }
function renderRun() {
  const ticks = Array.from({ length: 19 }, (_, i) => `<div class="tick${i === 0 ? ' first' : i === 18 ? ' last' : ''}" style="left:${(i / 18) * 100}%">${i % 3 === 0 ? String(i).padStart(2, '0') + ':00' : '·'}</div>`).join('');
  const mk = BEATS.map((b, i) => `<a class="mk${b.t / 18 > 0.8 ? ' end' : b.t / 18 < 0.12 ? ' start' : ''}" href="#beat-${i}" style="left:${Math.min(99.4, Math.max(0.6, (b.t / 18) * 100 + (b.label ? 1.6 : 0)))}%;--mc:${b.sc || (b.mood === 'cyan' ? '#7ff' : '#fff')}"><b></b><span>${b.label || mmss(b.t)} ${b.title}</span></a>`).join('');
  $('#runbar').innerHTML = `<div class="track"></div>${ticks}${mk}`;
  $('#jump').innerHTML = BEATS.map((b, i) => `<a href="#beat-${i}"><b>${b.label || mmss(b.t)}</b>${b.title}</a>`).join('');
  $('#board').innerHTML = BEATS.map((b, i) => {
    // Figures stand in profile (the sheet's side view), turned toward the middle of the shot; 'x' turns one away.
    // Near feet sit just under the bottom letterbox and every head clears the top one (bars are 11%).
    const figs = b.cast.map(([id, x, hgt, fl = '']) => {
      const far = fl.includes('f'), faceRight = (x < 50) !== fl.includes('x');
      return `<img class="fig ${far ? 'far' : ''} ${faceRight ? 'flip' : ''}" src="${pic(id, 's')}" data-id="${id}" data-v="s" style="left:${x}%;bottom:${far ? 21 : 8}%;height:${Math.min(far ? 54 : 79, Math.round(hgt * 0.86))}%" alt="">`;
    }).join('');
    const gear = b.gear ? `<div class="prop gearprop" style="left:${b.gear[0]}%;top:${b.gear[1]}%">⚙</div>` : '';
    return `<article class="beat" id="beat-${i}"><div class="frame" style="--sky:${SKY[b.mood]};--rim:${RIM[b.mood]}">
      ${sceneSVG(b)}${figs}${gear}<div class="fog"></div>
      <div class="stamp"><b>${b.label || mmss(b.t)}</b><span>${cityClock(b.t)}</span></div><div class="no">BEAT ${String(i + 1).padStart(2, '0')}${b.proposed ? ' · PROPOSED' : ''}</div>
      ${b.shout ? `<div class="shout" style="--sc:${b.sc}">${b.shout}</div>` : ''}<div class="title">${b.title}</div></div>
      <dl><dt>SHOT</dt><dd>${esc(b.shot)}</dd><dt>PLAY</dt><dd>${esc(b.play)}</dd><dt>RADIO</dt><dd class="rline">${esc(radioLine(b.radio))}</dd>
      ${b.cast.length ? `<dt>CAST</dt><dd><div class="chips">${[...new Set(b.cast.map((c) => c[0]))].map(chip).join('')}</div></dd>` : ''}</dl></article>`;
  }).join('');
}

// ============================================================================ CAST
const FAC_ORDER = ['vigil', 'swap', 'outerscope', 'terminus', 'dead', 'deluxe'];
const ROLES = ['crew', 'survivor', 'vendor', 'enemy', 'elite', 'boss'];
let fFac = 'all', fRole = 'all', shown = ROSTER.slice();
function card(c, i) {
  const f = FACTIONS[c.faction], newKind = c.enemyKind && !(G.ENEMIES || {})[c.enemyKind] && ENEMY_KINDS_EXTRA[c.enemyKind];
  return `<div class="cc r-${c.role}" data-open="${c.id}" style="--fc:${f.col};--rc:${ROLE_COL[c.role]};animation-delay:${Math.min(i, 24) * 0.02}s">
    <div class="band">${f.short}</div><div class="pic">${img(c.id)}<span class="sheet">${SLOT[c.id] || ''}</span></div>
    <div class="body"><div class="nk">${esc(disp(c)).toUpperCase()}</div>${c.nick ? `<div class="rn">${esc(c.name)}</div>` : ''}
      <div class="tt">${esc(c.title)} · ${esc(c.district)}</div>
      <div class="tags"><span class="tagc role">${c.role.toUpperCase()}</span>${c.enemyKind ? `<span class="tagc kind">${c.enemyKind.toUpperCase()}</span>` : ''}${newKind ? '<span class="tagc new">NEW KIND</span>' : ''}${c.unique ? '<span class="tagc uniq">ONE OF ONE</span>' : ''}</div>
      <p class="bio">${esc(c.bio)}</p><q>${esc(c.barks[0])}</q></div></div>`;
}
function renderCast() {
  const fb = [['all', `ALL ${ROSTER.length}`], ...FAC_ORDER.map((f) => [f, FACTIONS[f].short])];
  $('#f-fac').innerHTML = '<span class="lab">SIDE</span>' + fb.map(([k, n]) => `<button data-ff="${k}" class="${fFac === k ? 'sel' : ''}">${n}</button>`).join('');
  $('#f-role').innerHTML = '<span class="lab">ROLE</span>' + [['all', 'ANY']].concat(ROLES.map((r) => [r, r.toUpperCase()])).map(([k, n]) => `<button data-fr="${k}" class="${fRole === k ? 'sel' : ''}">${n}</button>`).join('');
  shown = ROSTER.filter((c) => (fFac === 'all' || c.faction === fFac) && (fRole === 'all' || c.role === fRole));
  $('#castcount').textContent = `SHOWING ${shown.length} OF ${ROSTER.length}`;
  $('#castgrid').innerHTML = shown.map(card).join('') || '<p class="dim">Nobody on the sheets fits that. Yet.</p>';
  focusable();
}
document.addEventListener('click', (e) => {
  const ff = e.target.closest('[data-ff]'), fr = e.target.closest('[data-fr]');
  if (ff) { fFac = ff.dataset.ff; renderCast(); } else if (fr) { fRole = fr.dataset.fr; renderCast(); }
});
const KIND_INFO = {
  walker: 'The bulk of the dead. Slow, groaning, everywhere.', runner: 'Sprinters. From 1:30; spike after the 6:00 mutation.',
  brute: 'Armoured riot dead. Elite, from 4:00. Also the Gear Warden.', bloater: 'Gas-filled suits and gorged mutants. Burst on death. From 3:00.',
  nosfer: 'The Court in the streets: blink, drain, elite. After 6:00.', count: 'The CEO. 7:00, 14:00 and the roof.',
};
function renderKinds() {
  const E = G.ENEMIES || {};
  const kinds = ['walker', 'runner', 'brute', 'bloater', 'nosfer', 'count', 'lycan', 'stalker', 'thrall', 'cryptid'];
  $('#kindmap').innerHTML = '<tr><th>KIND</th><th>BODIES ON THE SHEETS</th><th>HP</th><th>SPEED</th><th>HITS</th><th>WHAT IT DOES</th></tr>' + kinds.map((k) => {
    const d = E[k] || ENEMY_KINDS_EXTRA[k], isNew = !E[k] && ENEMY_KINDS_EXTRA[k], bodies = ROSTER.filter((c) => c.enemyKind === k);
    const th = (c) => thumb(c.id, `data-open="${c.id}" title="${esc(disp(c))}"`), crowd = bodies.filter((c) => !c.unique), named = bodies.filter((c) => c.unique);
    const spd = d ? (d.speed[0] === d.speed[1] ? `${d.speed[0]}` : d.speed.join('–')) : '?';
    return `<tr><td class="k">${k.toUpperCase()}${isNew ? '<small>NEW KIND</small>' : ''}</td><td class="bod"><div class="bodies">${crowd.map(th).join('')}${named.length ? `<span class="named"><em>NAMED</em>${named.map(th).join('')}</span>` : ''}</div></td>
      <td class="lbl" data-l="HP">${d ? d.hp : '?'}</td><td class="lbl" data-l="SPEED">${spd}</td><td class="lbl" data-l="HITS">${d ? d.dmg : '?'}</td><td class="n">${esc(isNew ? d.notes : KIND_INFO[k] || '')}</td></tr>`;
  }).join('');
}

// ============================================================================ DOSSIER
let cur = null, back = null;
function openDossier(id) {
  const c = ROSTER_BY_ID[id]; if (!c) return; cur = id;
  if (!$('#dossier').classList.contains('on')) back = document.activeElement;
  const f = FACTIONS[c.faction], box = $('#dossier');
  box.querySelector('.panel').style.setProperty('--fc', f.col);
  $('#d-turn').innerHTML = [['f', 'FRONT'], ['s', 'SIDE'], ['b', 'BACK']].map(([v, n]) => `<figure>${img(id, v)}<figcaption>${n}</figcaption></figure>`).join('');
  const meta = [['SIDE', f.name], ['ROLE', c.role.toUpperCase()], c.enemyKind && ['DRIVES', c.enemyKind.toUpperCase() + ((G.ENEMIES || {})[c.enemyKind] ? '' : ' (new kind)')],
    ['DISTRICT', esc(c.district)], ['SHEET', `${slotTxt(id)} · front, side, back`], c.perk && ['PERK IDEA', esc(c.perk)], c.hook && ['IN GAME', esc(c.hook)],
    ['ART', 'Cut-outs from <span class="mono">art/chars/</span> (front, left, back)']].filter(Boolean);
  $('#d-info').innerHTML = `<span class="band">${f.name}</span><h2>${esc(disp(c)).toUpperCase()}</h2>${c.nick ? `<div class="rn">${esc(c.name)}</div>` : ''}
    <div class="tt">${esc(c.title)}</div><p class="bio">${esc(c.bio)}</p><ul class="barks">${c.barks.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
    <div class="meta">${meta.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div>
    <div class="nav2"><button data-step="-1">◀ PREV</button><button data-step="1">NEXT ▶</button></div>`;
  box.classList.add('on'); box.querySelector('.x').focus({ preventScroll: true });
}
function closeDossier() { $('#dossier').classList.remove('on'); if (back && back.focus) back.focus({ preventScroll: true }); back = null; }
// Everything that opens a dossier is reachable by keyboard: Tab to it, Enter or Space opens it.
function focusable(root = document) { for (const el of root.querySelectorAll('[data-open]:not([tabindex])')) { el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Dossier: ' + disp(ROSTER_BY_ID[el.dataset.open] || {})); } }
function step(d) { const list = shown.some((c) => c.id === cur) ? shown : ROSTER; const i = list.findIndex((c) => c.id === cur); openDossier(list[(i + d + list.length) % list.length].id); }
document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-open]'); if (o) { openDossier(o.dataset.open); return; }
  const s = e.target.closest('[data-step]'); if (s) { step(+s.dataset.step); return; }
  if (e.target.closest('[data-close]') || e.target.id === 'dossier') closeDossier();
});
document.addEventListener('keydown', (e) => {
  const o = e.target.closest && e.target.closest('[data-open]');
  if (o && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openDossier(o.dataset.open); return; }
  if (!$('#dossier').classList.contains('on')) return;
  if (e.key === 'Tab') { const f = [...$('#dossier').querySelectorAll('button')]; const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } return; }
  if (e.key === 'Escape') closeDossier(); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
});

// ============================================================================ DISPATCH
const RKEYS = [['start', 'START'], ['firstGear', 'FIRST GEAR'], ['gear', 'GEAR'], ['horde', 'HORDE'], ['survivor', 'SURVIVOR'], ['min6', '2 AM'], ['boss', 'THE COUNT'], ['min12', '4 AM'], ['allGears', 'ALL SIX'], ['elevator', 'ELEVATOR'], ['low', 'TWO MINUTES'], ['roof', 'ROOF'], ['lowHp', 'LOW HP'], ['nearDeath', 'NEAR DEATH'], ['win', 'WIN'], ['lose', 'LOSE']];
let typer = 0; const lastPick = {};
function say(key) {
  const arr = RADIO_EXTRA[key]; let i; do { i = Math.floor(Math.random() * arr.length); } while (arr.length > 1 && i === lastPick[key]); lastPick[key] = i;
  const line = arr[i], el = $('#rtext'); clearInterval(typer); let n = 0; el.textContent = '';
  typer = setInterval(() => { el.textContent = line.slice(0, ++n); if (n >= line.length) clearInterval(typer); }, 18);
  document.querySelectorAll('#rkeys button').forEach((b) => b.classList.toggle('sel', b.dataset.k === key));
}
function renderRadio() {
  $('#rkeys').innerHTML = RKEYS.map(([k, n]) => `<button data-k="${k}">${n}</button>`).join('');
  $('#rkeys').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) say(b.dataset.k); });
  $('#script').innerHTML = RKEYS.map(([k, n]) => `<div class="ev"><h4>${n} <span class="dim mono" style="font-size:10px">RADIO_EXTRA.${k}</span></h4><ul>${RADIO_EXTRA[k].map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>`).join('');
  $('#evidence').innerHTML = LORE_SNIPPETS.map((s, i) => `<div class="ev-tag"><b>EVIDENCE #${String(i + 1).padStart(3, '0')}</b>${esc(s)}</div>`).join('');
  $('#lorecount').textContent = `${LORE_SNIPPETS.length} snippets in LORE_SNIPPETS`;
  $('#scriptcount').textContent = `${RKEYS.reduce((n, [k]) => n + RADIO_EXTRA[k].length, 0)} lines in RADIO_EXTRA`;
  if (matchMedia('(min-width: 761px)').matches) document.querySelectorAll('details.fold').forEach((d) => { d.open = true; }); // phones start folded
  let li = Math.floor(Math.random() * LORE_SNIPPETS.length);
  const showLore = () => { li = (li + 1 + Math.floor(Math.random() * (LORE_SNIPPETS.length - 1))) % LORE_SNIPPETS.length; $('#lorepick').innerHTML = `<b>EVIDENCE #${String(li + 1).padStart(3, '0')}</b>${esc(LORE_SNIPPETS[li])}`; };
  $('#lorenext').addEventListener('click', showLore); showLore();
  say('start');
}

// ============================================================================ MASTHEAD: skyline, embers, the clock
function renderMast() {
  const r = rng(1888), W = 1600, H = 300; let far = '', near = '', win = '';
  for (let x = -20; x < W;) { const bw = 28 + r() * 70, bh = 70 + r() * 130; far += `<rect x="${x | 0}" y="${(H - bh) | 0}" width="${bw | 0}" height="${bh | 0}"/>`; x += bw + r() * 5; }
  for (let x = -20; x < W;) {
    const bw = 40 + r() * 80, bh = 40 + r() * 140; near += `<rect x="${x | 0}" y="${(H - bh) | 0}" width="${bw | 0}" height="${bh | 0}"/>`;
    for (let wy = H - bh + 8; wy < H - 10; wy += 11) for (let wx = x + 6; wx < x + bw - 6; wx += 9) if (r() < 0.16) win += `<rect x="${wx | 0}" y="${wy | 0}" width="3" height="4" opacity="${(0.35 + r() * 0.65).toFixed(2)}"${r() < 0.12 ? ` class="fl" style="animation-delay:${(r() * 3).toFixed(2)}s"` : ''}/>`;
    x += bw + r() * 6;
  }
  const sx = 1010;
  $('#skyline').innerHTML = `<style>.fl{animation:blink ${1.3}s steps(2) infinite}</style>
    <defs><radialGradient id="mglow" cx=".5" cy="1" r=".8"><stop offset="0" stop-color="#ff8a2a" stop-opacity=".7"/><stop offset="1" stop-color="#ff2a00" stop-opacity="0"/></radialGradient></defs>
    <g fill="#1d0406">${far}</g>
    <polygon points="${sx - 34},${H} ${sx + 34},${H} ${sx + 12},18 ${sx - 12},18" fill="#050101" stroke="#3a0a0a"/><rect x="${sx - 1.5}" y="-6" width="3" height="26" fill="#050101"/>
    <circle cx="${sx}" cy="-6" r="4" fill="#ff2222"><animate attributeName="opacity" values="1;.1;1" dur="1.1s" repeatCount="indefinite"/></circle>
    <g transform="translate(${sx} 46)"><circle r="7" fill="none" stroke="#e0141e" stroke-width="1.5"/><circle r="4.4" fill="#e0141e"/><circle cx="1.6" cy="-1.4" r="4" fill="#050101"/></g>
    <g fill="#070102">${near}</g><g fill="#ffb347">${win}</g>
    <ellipse cx="800" cy="${H + 20}" rx="900" ry="90" fill="url(#mglow)"/>`;
  // embers
  const cv = $('#embers'), ctx = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)'); let parts = [], vis = true;
  const fit = () => { const d = Math.min(2, devicePixelRatio || 1); cv.width = cv.clientWidth * d; cv.height = cv.clientHeight * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
  fit(); addEventListener('resize', fit);
  new IntersectionObserver((en) => { vis = en[0].isIntersecting; }).observe($('#top'));
  const tick = () => {
    if (vis && !still.matches) {
      const w = cv.clientWidth, h = cv.clientHeight; ctx.clearRect(0, 0, w, h);
      if (parts.length < 70) parts.push({ x: Math.random() * w, y: h + 5, vx: (Math.random() - 0.5) * 0.4, vy: -0.4 - Math.random() * 1.1, l: 1, s: 0.8 + Math.random() * 1.8 });
      for (const p of parts) { p.x += p.vx + Math.sin(p.y * 0.02) * 0.3; p.y += p.vy; p.l -= 0.0035; ctx.fillStyle = `rgba(255,${120 + (p.l * 100) | 0},40,${Math.max(0, p.l).toFixed(2)})`; ctx.fillRect(p.x, p.y, p.s, p.s); }
      parts = parts.filter((p) => p.l > 0 && p.y > -10);
    }
    requestAnimationFrame(tick);
  };
  tick();
  // the clock: 18:00 down to nothing, a gear lights every three minutes
  const t0 = performance.now(), T = $('#hud-t'), Gs = $('#hud-g');
  const clock = () => {
    const left = Math.max(0, 18 * 60 - (performance.now() - t0) / 1000), got = Math.min(6, Math.floor((18 * 60 - left) / 180));
    T.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(Math.floor(left % 60)).padStart(2, '0')}`; T.classList.toggle('red', left < 120);
    Gs.innerHTML = Array.from({ length: 6 }, (_, i) => `<i class="${i < got ? 'got' : ''}">⚙</i>`).join('');
  };
  clock(); setInterval(clock, 1000);
}

// ============================================================================ boot
renderMast(); renderLabel(); renderTimeline(); renderFactions(); renderAtlanta(); renderBosses(); renderRun(); renderCast(); renderKinds(); renderRadio();
const navLinks = [...document.querySelectorAll('#nav a.btn')];
const navObs = new IntersectionObserver((en) => { for (const e of en) if (e.isIntersecting) navLinks.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }, { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('main section').forEach((sec) => navObs.observe(sec));
const nav = $('#nav'), navRow = $('#nav .wrap');
const navFade = () => nav.classList.toggle('more', navRow.scrollLeft + navRow.clientWidth < navRow.scrollWidth - 4);
navRow.addEventListener('scroll', navFade, { passive: true }); addEventListener('resize', navFade); navFade();
new MutationObserver(() => { const a = navRow.querySelector('a.on'); if (a && navRow.scrollWidth > navRow.clientWidth) navRow.scrollTo({ left: a.offsetLeft - (navRow.clientWidth - a.offsetWidth) / 2, behavior: 'smooth' }); })
  .observe(navRow, { subtree: true, attributes: true, attributeFilter: ['class'] });
focusable();
