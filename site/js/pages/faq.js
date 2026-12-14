// FAQ & SYSTEM REQUIREMENTS: render tiers from engine.js TIERS, the auto tier's starting guess from the engine's own gpuHint
// (read from its source), settings presets from main.js / ui.js, and a live, local-only check of this browser.
import { boot, $, esc, observe, ROOT } from '../shell.js';
import { facts } from '../facts.js';
import { TIERS } from '../../../game/src/engine.js';

boot('faq');
const F = await facts(), P = F.pace;

// ---------------------------------------------------------------- performance answer, from the settings the game offers
{
  const Q = P.quality || {}, label = { hd: 'HD', crisp: 'Medium', potato: 'Low', classic: 'Retro pixel' };
  const q = Object.entries(Q).sort((a, b) => b[1] - a[1]).map(([k, h]) => `<b>${label[k] || k}</b> (${h}p)`).join(', ');
  $('#perfq').insertAdjacentHTML('beforeend', `<ul class="rules"><li><b>Graphics</b>: ${q}. Lower is lighter.</li>
    <li><b>Max zombies</b>: ${P.maxZ.join(', ')} on screen at once. The late game is where this bites.</li>
    <li>Turn off <b>screen shake</b> and <b>scanlines</b> if you like a cleaner picture; they cost almost nothing.</li>
    <li>Close other heavy tabs. A browser game shares the GPU with everything else you have open.</li></ul>`);
}

// ---------------------------------------------------------------- tiers
const ORDER = ['high', 'ps3', 'potato', 'retro'].filter((k) => TIERS[k]).concat(Object.keys(TIERS).filter((k) => !['high', 'ps3', 'potato', 'retro'].includes(k)));
const TC = { high: '#ffcc33', ps3: '#ff2a33', potato: '#8a8a8a', retro: '#77ffff' };
const feats = (t) => [t.h ? `up to ${t.h}p` : 'pixel-perfect 270p', t.shadow ? `${t.shadow} shadows` : 'no shadows', t.bloom ? 'bloom' : '', t.ao ? 'ambient occlusion' : '', t.haze ? 'light haze' : '',
  t.spot ? 'shadowed flashlight' : '', t.fxaa ? 'FXAA' : '', `${t.maxl} lights per cell`].filter(Boolean);

// the engine's own first guess for a GPU name (function body read from engine.js; falls back to the same rules)
let hint = (name) => { const s = (name || '').toLowerCase(); if (/swiftshader|llvmpipe|softpipe|basic render|microsoft basic|mali|adreno|powervr|videocore|tegra/.test(s) || (/intel/.test(s) && !/iris|arc/.test(s))) return 'potato'; return 'ps3'; };
try {
  const src = await (await fetch(ROOT + 'game/src/engine.js', { cache: 'no-store' })).text();
  const m = src.match(/function gpuHint\(name\) \{([\s\S]*?)\n\}/);
  if (m) { const fn = Function('name', m[1]); if (typeof fn('nvidia') === 'string' && fn('swiftshader') === 'potato') hint = fn; }   // same-origin game source
} catch (e) { /* keep the fallback */ }

// ---------------------------------------------------------------- this browser, checked locally
const c = document.createElement('canvas'), gl = c.getContext('webgl2');
let gpu = '';
if (gl) { const ext = gl.getExtension('WEBGL_debug_renderer_info'); gpu = (ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ''; gl.getExtension('WEBGL_lose_context')?.loseContext(); }
const touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
const start = !gl ? null : touch ? 'potato' : hint(gpu);
const set = (() => { try { return JSON.parse(localStorage.getItem('deadline_settings') || 'null'); } catch (e) { return null; } })();
$('#mycheck').innerHTML = [
  ['WebGL2', gl ? 'Supported' : 'Not available', gl ? 'ok' : 'bad'],
  ['Graphics', gpu ? gpu.replace(/ANGLE \((.*)\)/, '$1').replace(/, or similar|Direct3D11 vs_\S+ ps_\S+|\(0x[0-9A-F]+\)/gi, '').slice(0, 60) : (gl ? 'Hidden by the browser' : '—'), ''],
  ['Auto starts at', start ? (TIERS[start] || { label: start }).label : '—', start ? 'ok' : 'bad'],
  ['Input', touch ? 'Touch' : 'Mouse & keyboard' + ('getGamepads' in navigator ? ' · gamepads OK' : ''), ''],
  ['CPU threads', navigator.hardwareConcurrency || '?', ''],
  ['Your settings', set ? `${set.quality || 'default'} · ${set.maxZ || '?'} max` : 'Not played here yet', ''],
].map(([k, v, cl]) => `<div><span>${k}</span><b class="${cl}">${esc(String(v))}</b></div>`).join('')
  + (gl ? '' : `<div style="grid-column:1/-1"><span>Heads up</span><b class="bad" style="font-size:16px">This browser can't run the game. Try the latest Chrome, Edge, Firefox or Safari, and check that hardware acceleration is on.</b></div>`);

$('#tiers').innerHTML = ORDER.map((k) => { const t = TIERS[k]; return `<div class="tier reveal${k === start ? ' me' : ''}" style="--tc:${TC[k] || '#fff'}"><div class="px">${k === start ? 'Yours to start · ' : ''}${k === 'retro' ? 'A style, never auto' : 'Auto tier'}</div>
  <h4>${esc(t.label)}</h4><p>${esc(t.desc)}.</p><div class="tags">${feats(t).map((f) => `<span class="tag ghost">${esc(f)}</span>`).join('')}</div></div>`; }).join('');

$('#start').innerHTML = `<thead><tr><th>Your graphics</th><th>Auto starts at</th><th>Then</th></tr></thead><tbody>
  ${[['NVIDIA, AMD, Apple silicon, Intel Iris Xe / Arc', hint('nvidia geforce')], ['Older Intel HD / UHD graphics', hint('intel(r) uhd graphics')], ['Phones and tablets (Mali, Adreno, PowerVR…)', hint('adreno')],
    ['Software rendering (no GPU)', hint('swiftshader')]].map(([g, t]) => `<tr><td>${g}</td><td class="name">${esc((TIERS[t] || { label: t }).label)}</td><td>${t === 'potato' ? 'Climbs to PS3 if your GPU has room' : 'Climbs to HIGH if it holds 60 fps, drops if it doesn\'t'}</td></tr>`).join('')}</tbody>`;

observe(document);
