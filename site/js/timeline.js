// THE 18 MINUTES: the run drawn from the director's own constants (facts.pace). Scrub it with a mouse, finger or arrow keys.
import { clock, DEAD } from './facts.js';
import { esc } from './shell.js';

export const KIND_LABEL = { loose: 'Loose gear', carrier: 'Gear Runner', drill: 'Outerscope safe', hot: 'Hot zone', warden: 'Gear Warden' };
export const KIND_NOTE = {
  loose: 'Lying in the street. Grab it.',
  carrier: 'A fast one is carrying it. Run it down.',
  drill: (P) => `Hold E for ${P.drillSec} s to drill the label safe while the horde comes.`,
  hot: 'Dropped in the middle of a nest. Go loud.',
  warden: 'Bolted to a mini-boss. Take him apart.',
};
const DEAD_NAME = Object.fromEntries(Object.entries(DEAD).map(([k, v]) => [k, v.many]));

export function events(F, relays = false) {
  const P = F.pace, run = P.run, ev = [];
  // gear signals, in order (two at 0:00)
  let pull = 0;
  P.gearPlan.forEach(([kind, t], i) => {
    const at = relays && t > 0 ? Math.max(0, t - P.relayPull * ++pull) : t;
    ev.push({ lane: 'gear', t: at, base: t, kind, label: KIND_LABEL[kind] || kind, note: typeof KIND_NOTE[kind] === 'function' ? KIND_NOTE[kind](P) : KIND_NOTE[kind] || '', n: i + 1 });
  });
  // hordes: the first after firstHorde s, then every max(min, base - per * minute)
  for (let t = P.firstHorde; t < run; ) { const m = t / 60; ev.push({ lane: 'horde', t, size: Math.round(12 + m * P.hordeSize) }); t += Math.max(P.horde.min, P.horde.base - m * P.horde.per); }
  // the hit list
  const hl = F.HITLIST || [];
  for (let t = P.firstHit, i = 0; t < run; t += P.hitEvery, i++) { const h = hl[(t / P.hitEvery | 0) % hl.length]; ev.push({ lane: 'hit', t, label: h ? h.name : 'Bounty', note: h ? `${h.title} · $${h.reward}` : '' }); }
  // the Count
  P.bossTimes.forEach((t, i) => ev.push({ lane: 'boss', t, label: i ? 'The Count returns' : 'The Count rises', note: 'Outerscope\'s CEO walks Peachtree.' }));
  // new kinds of dead
  if (P.kinds) for (const [k, m] of Object.entries(P.kinds)) ev.push({ lane: 'kind', t: m * 60, label: DEAD_NAME[k] || k, kind: k });
  ev.push({ lane: 'mark', t: P.mutateMin * 60, label: 'They mutate', note: 'Faster dead; the label suits come out.' });
  ev.push({ lane: 'mark', t: run - P.sirenSec, label: 'Two minutes', note: 'The siren. Get to the Spire.' });
  return ev.sort((a, b) => a.t - b.t);
}
export const rateAt = (P, t) => { const m = t / 60; return (P.rate.base + m * P.rate.per) * Math.min(1, t / 20); };
export const capAt = (P, t) => Math.min(P.cap.max, P.cap.base + (t / 60) * P.cap.per);

export function mountTimeline(el, F, { compact = false } = {}) {
  const P = F.pace, run = P.run;
  let relays = false, cursor = compact ? 7 * 60 : 0;
  el.classList.add('tl');
  el.innerHTML = `
    <div class="tl-read" aria-live="polite"></div>
    <div class="tl-scroll"><svg class="tl-svg" viewBox="0 0 1100 ${compact ? 250 : 330}" role="img" aria-label="Timeline of an 18 minute run"></svg></div>
    ${compact ? '' : `<div class="tl-ctl"><button class="btn sm ghost" aria-pressed="false" data-relay>Boost every relay</button>
      <span class="small muted">Each relay you boost pulls the next gear signal ${P.relayPull} s sooner and lights every gear for ${P.relayReveal} s (then ${P.relayCd} s to recharge).</span></div>`}`;
  const svg = el.querySelector('svg'), read = el.querySelector('.tl-read');
  const X0 = 104, X1 = 1084, x = (t) => X0 + (X1 - X0) * t / run;
  const L = compact ? { gear: 44, threat: 100, curve: [130, 220] } : { gear: 48, threat: 112, kind: 160, curve: [196, 300] };
  const draw = () => {
    const ev = events(F, relays);
    let s = '';
    // minute grid
    for (let m = 0; m <= run / 60; m++) { const xx = x(m * 60); s += `<line x1="${xx}" x2="${xx}" y1="20" y2="${L.curve[1]}" class="g${m % 3 ? '' : ' g3'}"/>`; if (m % 3 === 0) s += `<text x="${xx}" y="${L.curve[1] + 22}" class="ax" text-anchor="middle">${clock(run - m * 60)}</text>`; }
    // mutation band and siren band
    s += `<rect x="${x(P.mutateMin * 60)}" y="20" width="${x(run) - x(P.mutateMin * 60)}" height="${L.curve[1] - 20}" class="mut"/>`;
    s += `<rect x="${x(run - P.sirenSec)}" y="20" width="${x(run) - x(run - P.sirenSec)}" height="${L.curve[1] - 20}" class="siren"/>`;
    // lane labels
    const lab = (y, t) => `<text x="${X0 - 12}" y="${y + 4}" class="lane" text-anchor="end">${t}</text>`;
    s += lab(L.gear, 'GEARS') + lab(L.threat, 'THREAT') + (L.kind ? lab(L.kind, 'NEW DEAD') : '');
    // spawn rate (area) and cap (line)
    const N = 120, maxR = rateAt(P, run), maxC = P.cap.max, [cy0, cy1] = L.curve;
    let area = `M${x(0)} ${cy1}`, cap = '';
    for (let i = 0; i <= N; i++) { const t = run * i / N; area += ` L${x(t).toFixed(1)} ${(cy1 - (cy1 - cy0) * rateAt(P, t) / maxR).toFixed(1)}`; cap += `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${(cy1 - (cy1 - cy0) * capAt(P, t) / maxC).toFixed(1)} `; }
    s += `<path d="${area} L${x(run)} ${cy1} Z" class="rate"/><path d="${cap}" class="cap"/>`;
    s += `<text x="${x(run) - 4}" y="${cy0 + 12}" class="lg cap-l" text-anchor="end">ON-SCREEN CAP</text><text x="${x(run) - 4}" y="${cy1 - 8}" class="lg rate-l" text-anchor="end">SPAWNS / SEC</text>`;
    // events
    for (const e of ev) {
      const xx = x(e.t);
      if (e.lane === 'gear') { const dup = ev.filter((q) => q.lane === 'gear' && q.t === e.t).indexOf(e); s += gear(xx + dup * 16, L.gear - dup * 4, e.n, relays && e.t !== e.base); }
      if (e.lane === 'horde') s += `<path d="M${xx - 5} ${L.threat + 9} L${xx} ${L.threat - 9 - Math.min(14, e.size / 6)} L${xx + 5} ${L.threat + 9} Z" class="horde"/>`;
      if (e.lane === 'hit') s += `<rect x="${xx - 6}" y="${L.threat - 6}" width="12" height="12" transform="rotate(45 ${xx} ${L.threat})" class="hit"/>`;
      if (e.lane === 'boss') s += `<g class="boss"><circle cx="${xx}" cy="${L.threat}" r="13"/><text x="${xx}" y="${L.threat + 6}" text-anchor="middle">C</text></g>`;
      if (e.lane === 'kind' && L.kind) s += `<text x="${xx + 3}" y="${L.kind + 5}" class="kindt">${esc(e.label.toUpperCase())}</text><line x1="${xx}" x2="${xx}" y1="${L.kind - 9}" y2="${L.kind + 9}" class="kindl"/>`;
      if (e.lane === 'mark') s += `<text x="${xx + 5}" y="32" class="mark">${esc(e.label.toUpperCase())}</text>`;
    }
    s += `<line class="cur" x1="${x(cursor)}" x2="${x(cursor)}" y1="16" y2="${L.curve[1]}"/><circle class="curk" cx="${x(cursor)}" cy="${L.curve[1]}" r="6"/>`;
    s += `<rect class="hitbox" x="${X0}" y="0" width="${X1 - X0}" height="${L.curve[1] + 30}"/>`;
    svg.innerHTML = s;
    readout(ev);
  };
  const gear = (xx, y, n, moved) => `<g class="gearm${moved ? ' moved' : ''}" transform="translate(${xx} ${y})"><path d="${GEAR}"/><text y="4.5" text-anchor="middle">${n}</text></g>`;
  const readout = (ev) => {
    const t = cursor, m = t / 60, past = ev.filter((e) => e.t <= t), next = ev.find((e) => e.t > t && e.lane !== 'kind');
    const gears = past.filter((e) => e.lane === 'gear').length, hordes = past.filter((e) => e.lane === 'horde').length;
    const kinds = Object.entries(P.kinds || {}).filter(([, mm]) => m > mm).map(([k]) => DEAD_NAME[k] || k);
    const nextTxt = next ? `<b>${clock(next.t - t)}</b> to ${esc(next.lane === 'horde' ? `a horde of ~${next.size}` : next.lane === 'gear' ? `gear signal ${next.n}: ${next.label}` : next.lane === 'hit' ? `bounty: ${next.label}` : next.label)}` : 'Hold out.';
    read.innerHTML = `<div class="tl-clock"><span>${clock(run - t)}</span><small>until the bombs</small></div>
      <dl><div><dt>Gear signals live</dt><dd>${gears} / ${P.gearPlan.length}</dd></div><div><dt>Spawns / sec</dt><dd>${rateAt(P, t).toFixed(1)}</dd></div>
      <div><dt>Max on screen</dt><dd>${Math.round(capAt(P, t))}</dd></div><div><dt>Hordes so far</dt><dd>${hordes}</dd></div></dl>
      <p class="tl-next">${nextTxt}${kinds.length ? `<br><span class="muted">In the streets: Walkers${kinds.length ? ', ' + kinds.join(', ') : ''}${m > P.mutateMin ? ', mutated' : ''}.</span>` : ''}</p>`;
  };
  const setFromEvent = (e) => { const r = svg.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width * 1100; cursor = Math.max(0, Math.min(run, (px - X0) / (X1 - X0) * run)); draw(); };
  svg.addEventListener('pointerdown', (e) => { setFromEvent(e); const mv = (ev) => setFromEvent(ev); svg.addEventListener('pointermove', mv); addEventListener('pointerup', () => svg.removeEventListener('pointermove', mv), { once: true }); });
  svg.setAttribute('tabindex', '0');
  svg.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { cursor = Math.max(0, Math.min(run, cursor + (e.key === 'ArrowRight' ? 15 : -15))); draw(); e.preventDefault(); } });
  const rb = el.querySelector('[data-relay]');
  if (rb) rb.addEventListener('click', () => { relays = !relays; rb.setAttribute('aria-pressed', relays); draw(); });
  draw();
  return { set(t) { cursor = t; draw(); } };
}
// a small cog, 11 px radius
const GEAR = (() => { let d = ''; const n = 8; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, r = i % 2 ? 9 : 12; const a2 = (i + 1) / (n * 2) * Math.PI * 2; d += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)} L${(Math.cos(a2) * r).toFixed(1)} ${(Math.sin(a2) * r).toFixed(1)} `; } return d + 'Z'; })();
