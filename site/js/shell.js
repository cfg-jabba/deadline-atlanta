// The site's shell: nav, footer, embers, torn edges, scroll reveals. Every page calls boot('<page id>').
import { readSave, num } from './facts.js';

export const ROOT = new URL('../../', import.meta.url).href;          // the project root (works under any host path)
export const SITE = ROOT + 'site/';
export const GAME_URL = ROOT + 'game/index.html';
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

export const PAGES = [
  { id: 'how', label: 'How to Play', href: SITE + 'how-to-play.html' },
  { id: 'crew', label: 'The Crew', href: SITE + 'crew.html' },
  { id: 'bestiary', label: 'Bestiary', href: SITE + 'bestiary.html' },
  { id: 'arsenal', label: 'Arsenal', href: SITE + 'arsenal.html' },
  { id: 'unlocks', label: 'Unlocks', href: SITE + 'unlockables.html' },
  { id: 'world', label: 'World', href: SITE + 'world.html' },
  { id: 'media', label: 'Media', href: SITE + 'media.html' },
  { id: 'faq', label: 'FAQ', href: SITE + 'faq.html' },
];

export function boot(page) {
  document.documentElement.classList.remove('nojs');
  nav(page); footer(); torn(); embers(); observe(document);
}

function nav(page) {
  const el = $('#nav'); if (!el) return;
  el.innerHTML = `<div class="wrap">
    <a class="brand" href="${ROOT}index.html" aria-label="DEADLINE: ATLANTA home"><b>DEADLINE</b><span>ATLANTA</span></a>
    <button class="burger" aria-label="Menu" aria-expanded="false" aria-controls="navlist"><i></i></button>
    <ul id="navlist">${PAGES.map((p) => `<li><a href="${p.href}"${p.id === page ? ' aria-current="page"' : ''}>${p.label}</a></li>`).join('')}</ul>
    <div class="play"><a class="btn sm gold" href="${GAME_URL}">Play now <span class="tri" aria-hidden="true"></span></a></div>
  </div>`;
  const b = $('.burger', el);
  const set = (open) => { el.classList.toggle('open', open); b.setAttribute('aria-expanded', open); document.body.style.overflow = open ? 'hidden' : ''; };
  b.addEventListener('click', () => set(!el.classList.contains('open')));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  $$('#navlist a', el).forEach((a) => a.addEventListener('click', () => set(false)));
  matchMedia('(min-width: 1001px)').addEventListener('change', (m) => { if (m.matches) set(false); });
}

function footer() {
  const el = $('#foot'); if (!el) return;
  const s = readSave();
  el.innerHTML = `<div class="wrap">
    <div class="cols">
      <div>
        <a class="brand" href="${ROOT}index.html" style="display:inline-flex"><b>DEADLINE</b><span>ATLANTA</span></a>
        <p style="margin-top:16px;max-width:38ch">Eighteen minutes until the bombers hit Atlanta at dawn. Six gears. One elevator. Free, in your browser, on our own engine.</p>
        <a class="btn sm" href="${GAME_URL}">Play now <span class="tri" aria-hidden="true"></span></a>
        ${s && s.runs ? `<p class="small" style="margin-top:14px;color:#7fb">Your save on this browser: ${num(s.runs)} runs · ${num(s.wins || 0)} extractions · best ${num(s.best || 0)}</p>` : ''}
      </div>
      <div><h4>The game</h4><ul>${PAGES.slice(0, 4).map((p) => `<li><a href="${p.href}">${p.label}</a></li>`).join('')}</ul></div>
      <div><h4>More</h4><ul>${PAGES.slice(4).map((p) => `<li><a href="${p.href}">${p.label}</a></li>`).join('')}</ul></div>
      <div><h4>Studio</h4><ul>
        <li><a href="${ROOT}studio/index.html">The studio</a></li>
        <li><a href="${ROOT}studio/story/index.html" data-needs>The story bible</a></li>
        <li><a href="${ROOT}studio/museum/index.html" data-needs>Fashion museum</a></li>
        <li><a href="${ROOT}studio/models/index.html" data-needs>Model gallery</a></li>
        <li><a href="${SITE}faq.html#credits">Credits</a></li>
      </ul></div>
    </div>
    <div class="legal"><span>© 2026 Crystal Frog Games · DZ engine · DZ Gothic and Inter type, no plugins, nothing tracked.</span>
      <span>Outerscope Records, the Count and every name in DEADLINE are made up. Any resemblance to a real label is a coincidence the vampires would deny.</span></div>
  </div>`;
  // sibling pages still being built by other teams: hide the link until it exists
  import('./facts.js').then(({ exists }) => $$('[data-needs]', el).forEach(async (a) => { if (!(await exists(a.href))) a.closest('li').remove(); }));
}

// jagged paper edges between bands: <svg class="torn" data-torn="#0b0404"></svg>
export function torn(root = document) {
  for (const svg of $$('svg.torn[data-torn]', root)) {
    const col = svg.dataset.torn, seed = [...(svg.dataset.seed || col)].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7);
    let r = seed; const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
    let d = 'M0 26 L0 ' + (14 + rnd() * 8).toFixed(1);
    for (let x = 0; x <= 1600; x += 8 + rnd() * 26) d += ` L${x.toFixed(1)} ${(4 + rnd() * 18).toFixed(1)}`;
    d += ' L1600 12 L1600 26 Z';
    svg.setAttribute('viewBox', '0 0 1600 26'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = `<path d="${d}" fill="${col}"/>`;
  }
}

// scroll reveal for anything with .reveal (call again after rendering new content). A rAF-throttled scroll check rather than
// IntersectionObserver: an anchor jump or a fast fling can skip an element entirely, and then it would stay hidden.
const pending = new Set(); let queued = false;
function sweep() {
  queued = false; const lim = innerHeight * 0.94;
  for (const e of pending) if (e.getBoundingClientRect().top < lim) { e.classList.add('in'); pending.delete(e); }
}
export function observe(root) {
  $$('.reveal:not(.in)', root).forEach((e) => pending.add(e));
  if (!observe.on) {
    observe.on = true;
    const q = () => { if (!queued && pending.size) { queued = true; requestAnimationFrame(sweep); } };
    addEventListener('scroll', q, { passive: true }); addEventListener('resize', q); addEventListener('hashchange', q);
  }
  queued = true; requestAnimationFrame(sweep);
}

// embers: one canvas, a handful of glowing sparks rising through the page. Off for reduced motion, paused when hidden.
function embers() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'); c.id = 'embers'; c.setAttribute('aria-hidden', 'true'); document.body.prepend(c);
  const x = c.getContext('2d'); let W = 0, H = 0, dpr = 1, parts = [], last = performance.now(), acc = 0;
  const sprite = (rgb) => { const s = document.createElement('canvas'); s.width = s.height = 32; const g = s.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, `rgba(255,250,220,1)`); gr.addColorStop(0.18, `rgba(${rgb},0.95)`); gr.addColorStop(0.5, `rgba(${rgb},0.22)`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return s; };
  const SP = [sprite('255,122,26'), sprite('255,204,51'), sprite('255,60,30')];
  const fit = () => { dpr = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight; c.width = W * dpr; c.height = H * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0); };
  fit(); addEventListener('resize', fit);
  const max = () => Math.round(Math.min(64, Math.max(18, W * H / 26000)));
  const spawn = (y) => ({ x: Math.random() * W, y: y ?? H + 10, vx: (Math.random() - .5) * 14, vy: -(18 + Math.random() * 46), s: 3 + Math.random() * 7, life: 0, max: 5 + Math.random() * 9,
    w: Math.random() * 6.28, f: 0.6 + Math.random() * 1.6, sp: SP[Math.random() * 3 | 0] });
  for (let i = 0; i < max(); i++) parts.push(spawn(Math.random() * H));
  const step = (now) => {
    requestAnimationFrame(step);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now; acc += dt;
    if (W < 700 && acc < 1 / 30) return; acc = 0;     // phones: 30 fps is plenty for sparks
    x.clearRect(0, 0, W, H); x.globalCompositeOperation = 'lighter';
    const t = now / 1000;
    for (const p of parts) {
      p.life += dt; p.w += dt * p.f;
      p.x += (p.vx + Math.sin(p.w) * 16) * dt; p.y += p.vy * dt;
      const k = p.life / p.max, a = Math.min(1, p.life * 2) * (1 - k) * (0.55 + 0.45 * Math.sin(t * 9 + p.w * 3));
      if (a > 0.02) { x.globalAlpha = a; const s = p.s * (1 - k * 0.5); x.drawImage(p.sp, p.x - s, p.y - s, s * 2, s * 2); }
    }
    x.globalAlpha = 1;
    parts = parts.filter((p) => p.life < p.max && p.y > -20);
    while (parts.length < max()) parts.push(spawn());
  };
  requestAnimationFrame(step);
}

// what this browser's save says (rendered by pages that care)
export function saveStrip(s, extra = '') {
  if (!s) return `<div class="mysave"><span><span class="k">Your save</span><b>NO RUNS YET</b></span><span>Play once and this page reads your progress from the game's save in this browser. Nothing leaves your machine.</span>${extra}</div>`;
  return `<div class="mysave">
    <span><span class="k">Scrip</span><b>${num(s.scrip || 0)}</b></span><span><span class="k">Runs</span><b>${num(s.runs || 0)}</b></span>
    <span><span class="k">Extractions</span><b>${num(s.wins || 0)}</b></span><span><span class="k">Best score</span><b>${num(s.best || 0)}</b></span>
    <span><span class="k">666 Mode</span><b>${s.m666 ? 'UNLOCKED' : 'LOCKED'}</b></span>${extra}</div>`;
}
