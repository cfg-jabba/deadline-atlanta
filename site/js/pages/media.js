// MEDIA: stills and the gameplay clip listed in site/media/media.json (written by tools/site/shoot.py, every frame from the
// game's own renderer, muted), a fact sheet from the game's data, and the press kit files that exist.
import { boot, $, $$, esc, observe, SITE, ROOT } from '../shell.js';
import { facts, exists } from '../facts.js';

boot('media');
const F = await facts();
const M = await fetch(SITE + 'media/media.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null) || { stills: [] };

// ---------------------------------------------------------------- the clip (muted, no audio track at all)
if (M.clip) {
  const c = M.clip, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('#clipbox').innerHTML = `<video src="${SITE}media/${esc(c.file)}" poster="${SITE}media/${esc(c.poster || '')}" muted playsinline loop ${reduce ? 'controls' : 'autoplay controls'} preload="metadata" width="1280" height="720" aria-label="${esc(c.alt || 'Gameplay footage')}"></video>`;
  if (c.note) $('#clipnote').textContent = c.note;
} else $('#clip').remove();

// ---------------------------------------------------------------- stills + lightbox
const S = M.stills || [];
if (!S.length) $('#stills').remove();
else {
  $('#gallery').innerHTML = S.map((s, i) => `<a href="${SITE}media/${esc(s.file)}" data-i="${i}" id="${esc(s.id)}" class="reveal"><img src="${SITE}media/${esc(s.thumb || s.file)}" alt="${esc(s.alt)}" loading="lazy" width="640" height="360"><span>${esc(s.title)}</span></a>`).join('');
  const lb = $('#lb'); let cur = 0;
  const show = (i) => {
    cur = (i + S.length) % S.length; const s = S[cur];
    lb.innerHTML = `<div class="panel" style="padding:12px"><button class="x" aria-label="Close">×</button><img src="${SITE}media/${esc(s.file)}" alt="${esc(s.alt)}">
      <div class="cap"><span>${esc(s.title)}</span><span class="nav2"><button class="btn sm ghost" data-d="-1" aria-label="Previous">◀</button><button class="btn sm ghost" data-d="1" aria-label="Next">▶</button><a class="btn sm" href="${SITE}media/${esc(s.file)}" download>Download</a></span></div></div>`;
    if (!lb.open) lb.showModal();
    history.replaceState(null, '', '#' + s.id);
  };
  $('#gallery').addEventListener('click', (e) => { const a = e.target.closest('a[data-i]'); if (a) { e.preventDefault(); show(+a.dataset.i); } });
  lb.addEventListener('click', (e) => { if (e.target === lb || e.target.closest('.x')) lb.close(); const b = e.target.closest('[data-d]'); if (b) show(cur + +b.dataset.d); });
  lb.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(cur + 1); if (e.key === 'ArrowLeft') show(cur - 1); });
  lb.addEventListener('close', () => history.replaceState(null, '', location.pathname));
  const h = location.hash.slice(1), at = S.findIndex((s) => s.id === h); if (at >= 0) show(at);
}

// ---------------------------------------------------------------- press kit
{
  const P = F.pace;
  $('#factsheet').innerHTML = `<b>DEADLINE: ATLANTA</b> by Crystal Frog Games. Free, in the browser (WebGL2), on our own engine. Keyboard and mouse, gamepad, touch.
    ${F.CAST.length} riders, ${Object.keys(F.WEAPONS).length} guns, ${F.CARDS.length} perk cards, ${Object.keys(F.ENEMIES).length} kinds of dead, one ${Math.round(P.run / 60)}-minute night.`;
  const items = [
    ['site/media/logo.png', 'Logo', 'Transparent PNG, red on clear'], ['site/img/logo.svg', 'Logo (vector)', 'SVG wordmark'],
    ['site/media/og.jpg', 'Key art', '1200 × 630'], ['press/cover.jpg', 'Cover', 'Store-page cover'],
    ...S.slice(0, 4).map((s) => [`site/media/${s.file}`, s.title, 'Full-size screenshot']),
    M.clip ? [`site/media/${M.clip.file}`, 'Gameplay clip', 'WebM, silent'] : null,
  ].filter(Boolean);
  const ok = await Promise.all(items.map(([f]) => exists(ROOT + f)));
  $('#kit').innerHTML = items.filter((_, i) => ok[i]).map(([f, t, d]) => `<a href="${ROOT}${f}" download><b>${esc(t)}</b><span>${esc(d)}</span></a>`).join('');
}

observe(document);
