import { boot, $, esc, observe, ROOT, SITE } from '../shell.js';
import { facts, money, clock, num, exists } from '../facts.js';
import { mountTimeline } from '../timeline.js';
import { createViewer, rider } from '../viewer.js';
import { NEWS } from '../news.js';
import { snapshots, loadSnap, snapshot, diff } from '../changes.js';

const ICON = {
  gear: `<svg viewBox="0 0 64 64"><path fill="#77ffff" d="M28 2h8l2 9 6 3 8-5 6 6-5 8 3 6 9 2v8l-9 2-3 6 5 8-6 6-8-5-6 3-2 9h-8l-2-9-6-3-8 5-6-6 5-8-3-6-9-2v-8l9-2 3-6-5-8 6-6 8 5 6-3z"/><circle cx="32" cy="32" r="10" fill="#07131a"/></svg>`,
  lift: `<svg viewBox="0 0 64 64"><rect x="10" y="4" width="44" height="56" fill="none" stroke="#ffcc33" stroke-width="5"/><path fill="#ffcc33" d="M24 14l8-8 8 8zM24 50l8 8 8-8z"/><rect x="22" y="20" width="9" height="24" fill="#ffcc33"/><rect x="33" y="20" width="9" height="24" fill="#ffcc33"/></svg>`,
  heli: `<svg viewBox="0 0 64 64"><rect x="2" y="10" width="60" height="4" fill="#ff7a1a"/><rect x="30" y="12" width="4" height="10" fill="#ff7a1a"/><path fill="#ff7a1a" d="M10 26h30l10 8v10H18l-8-8z"/><rect x="48" y="30" width="14" height="4" fill="#ff7a1a"/><rect x="14" y="48" width="34" height="4" fill="#ff7a1a"/><rect x="20" y="44" width="4" height="6" fill="#ff7a1a"/><rect x="38" y="44" width="4" height="6" fill="#ff7a1a"/><rect x="16" y="28" width="10" height="8" fill="#1a0a04"/></svg>`,
};

boot('home');
const F = await facts();
const P = F.pace;

// ---- the hero: the clock is already running
{
  const el = $('#clock'); const t0 = performance.now();
  const tick = () => {
    const left = Math.max(0, P.run - (performance.now() - t0) / 1000);
    el.textContent = left > 0 ? clock(left) : '0:00';
    if (left <= 0) { el.parentElement.classList.add('dawn'); el.nextElementSibling.textContent = 'Dawn. You didn\'t play.'; return; }
    if (left < P.sirenSec) el.parentElement.classList.add('low');
    setTimeout(tick, 1000 - ((performance.now() - t0) % 1000));
  };
  tick();
  // the loop plays only where it can (not for reduced motion or data saver), else the poster stays
  const v = $('#herovid'), save = navigator.connection && navigator.connection.saveData;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !save && await exists(ROOT + 'site/media/hero.webm')) {
    v.src = ROOT + 'site/media/hero.webm'; v.play().catch(() => {});
  }
}

// ---- three jobs
const gearN = P.gearPlan.length, lastSignal = Math.max(...P.gearPlan.map((g) => g[1]));
$('#beats').innerHTML = [
  { n: '01', h: `Scavenge ${gearN} gears`, ico: ICON.gear, p: `Dispatch picks up the signals one at a time, from 0:00 to ${clock(lastSignal)} in. Some lie in the street. One runs. One is in a label safe. One is on a mini-boss.` },
  { n: '02', h: 'Fix the elevator', ico: ICON.lift, p: `Get all six to the Outerscope Spire and hold E for ${P.elevatorSec} seconds while every dead thing in Atlanta hears the motor.` },
  { n: '03', h: 'Hold the roof', ico: ICON.heli, p: `Sixty-six floors up, survive ${P.roofSec} seconds until the heli touches down. They climb. Of course they climb.` },
].map((b) => `<article class="beat reveal"><div class="beat-ico" aria-hidden="true">${b.ico}</div><div class="beat-n">${b.n}</div><h3>${esc(b.h)}</h3><p>${esc(b.p)}</p></article>`).join('');

// ---- the box, counted
const evo = F.CARDS.filter((c) => c.req).length, packs = F.CARDS.filter((c) => c.pack).length;
const figs = [
  [F.CAST.length, 'riders to play'], [Object.keys(F.ENEMIES).length, 'kinds of dead'], [Object.keys(F.WEAPONS).length, 'weapons, one a wonder weapon'],
  [F.CARDS.length, 'perk cards'], [evo, 'evolutions'], [packs, 'cards locked in packs'], [F.MACHINES.length, 'perk machines'],
  [P.maxLevel, 'levels'], [F.heat.length, 'heat tiers'], [Object.keys(F.SPELLS).length, 'vampire spells'],
];
$('#figs').innerHTML = figs.map(([n, l]) => `<div class="fig reveal"><div class="figure" data-count="${n}">${n}<small>${esc(l)}</small></div></div>`).join('');
countUp();

// ---- the crew lineup, live
$('#crewlist').innerHTML = F.CAST.map((c) => `<a class="crewrow" href="${SITE}crew.html#rider-${c.id}"><b>${esc(c.nick)}</b><span>${esc(c.name)} · ${esc(c.hood)}</span><em>${esc(c.perk)}</em></a>`).join('');
const lv = $('#lineup');
const viewer = createViewer($('canvas', lv), { onState: (s) => lv.classList.toggle('nogl', s === 'nogl') });
viewer.show(F.CAST.map(rider));
if (!viewer.live && matchMedia('(pointer: coarse)').matches) {
  const b = document.createElement('button'); b.className = 'btn vstart-btn'; b.innerHTML = 'Render live <span class="tri"></span>';
  const w = document.createElement('div'); w.className = 'vstart'; w.append(b); lv.append(w);
  b.addEventListener('click', () => { if (viewer.start()) w.remove(); });
}

// ---- the 18 minutes
mountTimeline($('#tl'), F, { compact: true });

// ---- devlog: the game's own patch notes first, then the posts
{
  const cards = [];
  const snaps = await snapshots();
  if (snaps.length) {
    const base = await loadSnap(snaps[0].file);
    const ch = base ? diff(base, snapshot(F)) : [];
    if (ch.length) {
      const top = ch.slice(0, 7);
      cards.push(`<article class="post auto reveal"><div class="post-meta"><span class="tag cyan">Patch notes</span><span>written by the game</span></div>
        <h3>${ch.length} change${ch.length > 1 ? 's' : ''} since ${esc(snaps[0].label)}</h3>
        <ul class="changes">${top.map((c) => `<li><b>${esc(c.what)}</b> ${esc(c.txt)}</li>`).join('')}</ul>
        ${ch.length > top.length ? `<details><summary>All ${ch.length}</summary><ul class="changes">${ch.slice(top.length).map((c) => `<li><b>${esc(c.what)}</b> ${esc(c.txt)}</li>`).join('')}</ul></details>` : ''}</article>`);
    }
  }
  for (const n of NEWS.filter((n) => !n.when || n.when(F)).slice(0, cards.length ? 2 : 3)) {
    cards.push(`<article class="post reveal"><div class="post-meta"><span class="tag red">${esc(n.tag)}</span><time datetime="${n.date}">${fmtDate(n.date)}</time></div>
      <h3>${esc(n.title)}</h3><p>${esc(n.body)}</p>${n.link ? `<a href="${ROOT}${n.link}">Read more →</a>` : ''}</article>`);
  }
  $('#newsgrid').innerHTML = cards.join('');
}

// ---- media teaser
{
  const shots = await fetch(SITE + 'media/media.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const list = shots ? shots.stills.slice(0, 3) : [];
  $('#shots').innerHTML = list.map((s) => `<a class="shot reveal" href="${SITE}media.html#${esc(s.id)}"><img src="${SITE}media/${esc(s.thumb || s.file)}" alt="${esc(s.alt)}" loading="lazy" width="640" height="360"><span>${esc(s.title)}</span></a>`).join('');
  if (!list.length) $('#media').remove();
}
observe(document);

function fmtDate(d) { return new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
function countUp() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return; io.unobserve(e.target);
    const el = e.target, n = +el.dataset.count, small = el.querySelector('small').outerHTML, t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / 900), v = Math.round(n * (1 - Math.pow(1 - k, 3))); el.innerHTML = v + small; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), { threshold: 0.6 });
  document.querySelectorAll('[data-count]').forEach((e) => io.observe(e));
}
