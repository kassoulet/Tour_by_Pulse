// main.js - browser player for the JS port of "Tour" (640x480 SCREEN buffer, 32 bit 0x00RRGGBB).
import { Engine, PICTURE_RATE, pictureAt, syntheticTimeline } from './engine.js';
import { xmTimeline, timelineFromTable, timeOf } from './xmtime.js';
import { loadAssets } from './assets.js';
import { ChiptuneJsPlayer } from '../vendor/chiptune3/chiptune3.js';
import './fx/index.js';
import { ahead } from './fx/cellrd.js';

// Chapters = (order,row) where a new part starts in script.unr
const CHAPTERS = [
  [0, 0, 'Title picture slideshow'], [8, 0, 'Echo feedback & palette'], [9, 0, 'Glass scene (unrdisp)'], [11, 0, 'Tentacle'],
  [13, 0, 'Volumes & marching cubes'], [16, 30, 'Reebok'], [18, 0, 'Cellular automaton & hires scene'], [22, 0, 'City lights'], [25, 0, 'The End'],
];

const $ = (id) => document.getElementById(id);
const fmt = (s) => { s = Math.max(0, s | 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

const canvas = $('screen'), g = canvas.getContext('2d', { alpha: false });
const W = 640, H = 480, img = g.createImageData(W, H), px32 = new Uint32Array(img.data.buffer);
const stage = $('stage');

let eng = null, tl = null, xmData = null, chapters = [], player = null, ctxA = null;
let playing = false, started = false, tBase = 0, tWall = 0, lastPos = null, silent = true;
let showHud = false, simulated = false;

const now = () => performance.now() / 1000;
const curT = () => (playing ? tBase + (now() - tWall) : tBase);
function setT(t) { tBase = t; tWall = now(); }

function present(scr) { // 0x00RRGGBB -> canvas ABGR
  const d = scr.data;
  for (let i = 0; i < W * H; i++) { const v = d[i]; px32[i] = 0xff000000 | ((v & 255) << 16) | (v & 0xff00) | ((v >> 16) & 255); }
  g.putImageData(img, 0, 0);
}
const status = (msg) => { $('status').textContent = msg; };

async function boot() {
  status('loading assets…');
  const assets = await loadAssets('assets/', (p) => { $('bar').style.width = (p * 100 | 0) + '%'; });
  try {
    const r = await fetch('assets/tour3.xm'); if (!r.ok) throw new Error('tour3.xm ' + r.status);
    xmData = await r.arrayBuffer(); tl = xmTimeline(xmData);
    try { const j = await fetch('assets/xm_times.json'); if (j.ok) tl = timelineFromTable(await j.json()); } catch (e) { /* keep the effect-walker timeline */ } // libopenmpt's exact clock (the audio is played by libopenmpt)
  } catch (e) { console.warn('module not available, silent mode with a synthetic timeline:', e.message); xmData = null; tl = syntheticTimeline(); }
  eng = new Engine(assets, assets.text('script.unr'), tl);
  chapters = CHAPTERS.map(([o, r, n]) => ({ t: timeOf(tl, o, r), name: n }));
  const seek = $('seek'); seek.max = String(Math.ceil(eng.endTime * 10));
  const marks = $('marks'); marks.innerHTML = '';
  chapters.forEach((c) => { const m = document.createElement('i'); m.style.left = (c.t / eng.endTime * 100) + '%'; m.title = c.name; marks.appendChild(m); });
  eng.seek(0); present(eng.bufs.SCREEN);
  // warm pass: run the first 2 s of every chapter once (script expression compile, material shaders, scene parsing happen on first use, which would hitch the live playback), then back to 0; play() seeks to 0 anyway
  { const T = performance.now(); for (let k = 0; k < chapters.length; k++) { status('preparing ' + (k + 1) + '/' + chapters.length + '…'); await new Promise((r) => setTimeout(r)); try { eng.seek(Math.min(chapters[k].t + 2, eng.endTime - 0.05)); } catch (e) { console.warn('warm', k, e); } }
    eng.seek(0); present(eng.bufs.SCREEN); window.warmMs = performance.now() - T; }
  simulateAhead();
  $('loading').hidden = true; $('start').hidden = false; status(xmData ? 'ready' : 'ready (silent: tour3.xm missing, timing approximate)');
}

/** The reaction-diffusion scene (18:0 to 22:0) is a simulation from its first picture on: a worker runs it once now, and jumps into
 *  the scene continue from the states it sends.  A jump before it is done simulates the rest itself: same pictures, only slower. */
function simulateAhead() {
  if (ahead.start === null) return;
  try {
    const w = new Worker(new URL('./fx/cellrd-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { if (e.data.done) { w.terminate(); simulated = true; } else ahead.keep(e.data.n, e.data.state); };
    w.postMessage({ seed: ahead.start, pictures: pictureAt(timeOf(tl, 22, 0)) - pictureAt(timeOf(tl, 18, 0)) });
  } catch (e) { console.warn('no worker:', e.message); }
}

async function startAudio() {
  silent = true;
  if (!xmData) return;
  try {
    player = new ChiptuneJsPlayer({ repeatCount: 0 });
    ctxA = player.context;
    await new Promise((res, rej) => { player.onInitialized(res); setTimeout(() => rej(new Error('audio init timeout')), 8000); });
    player.onProgress((m) => { lastPos = { pos: m.pos, at: now() }; });
    player.onEnded(() => { if (curT() > eng.endTime - 3) end(); });
    player.play(xmData.slice(0));
    silent = false;
  } catch (e) { console.warn('audio unavailable, running silent:', e); silent = true; }
}

function end() { playing = false; setT(0); eng.seek(0); present(eng.bufs.SCREEN); ui(); status('end — press play to watch again'); if (player && !silent) { player.setPos(0); player.pause(); } }

async function play() {
  if (!started) { started = true; $('start').hidden = true; await startAudio(); setT(0); eng.seek(0); }
  else if (!silent) player.unpause();
  setT(curT()); playing = true; ui();
}
function pause() { setT(curT()); playing = false; lastPos = null; if (!silent) player.pause(); ui(); }
function toggle() { playing ? pause() : play(); }
function seekTo(t) {
  t = Math.min(Math.max(0, t), eng.endTime - 0.05);
  setT(t);
  if (started && !silent) { player.setPos(t); lastPos = null; }
  $('busy').hidden = false;
  setTimeout(() => { eng.seek(t); present(eng.bufs.SCREEN); $('busy').hidden = true; }, 0);
}
function chapterIndex(t) { let k = 0; chapters.forEach((c, i) => { if (t >= c.t - 0.001) k = i; }); return k; }
function step(dir) {
  const t = curT(), k = chapterIndex(t);
  if (dir < 0) seekTo(t - chapters[k].t > 2 ? chapters[k].t : chapters[Math.max(0, k - 1)].t);
  else seekTo(chapters[Math.min(chapters.length - 1, k + 1)].t);
}
function ui() {
  $('play').textContent = playing ? '⏸' : '▶'; $('play').title = playing ? 'Pause (space)' : 'Play (space)';
  stage.classList.toggle('paused', started && !playing);
}

let lastHud = 0;
// reading outputLatency can freeze the page for good in Firefox, so it is not read there; the picture is then early by that (unmeasured) delay
const FIREFOX = /firefox/i.test(navigator.userAgent);
const latency = () => (ctxA ? (!FIREFOX && ctxA.outputLatency || 0) + (ctxA.baseLatency || 0) : 0);
/** Demo time of this refresh.  The computer's clock drives it (Firefox's audio clock moves in steps) and is pulled to the position
 *  the music player reports, running at most 10% faster or slower: the time never goes back.  Off by more than 0.12 s: taken over. */
function clock() {
  const w = now(), t = curT(), dt = Math.min(w - tick, 0.1); tick = w;
  if (silent || !playing || !lastPos || w - lastPos.at > 0.5) return t;   // no news (just resumed, or no sound)
  const err = lastPos.pos + w - lastPos.at - latency() - t;
  audioErr = err; setT(Math.abs(err) > 0.12 ? t + err : t + Math.max(-0.1 * dt, Math.min(0.1 * dt, err * dt * 6)));
  return tBase;
}
let tick = 0, audioErr = 0;
function frame() {
  requestAnimationFrame(frame);
  if (!eng || !started) return;
  const t = clock();
  if (t >= eng.endTime) { end(); return; }
  if (playing) { // the picture depends on the demo time only: a fast screen shows some twice, a slow one skips some
    let p = pictureAt(t); const next = eng.k + 1, x = t * PICTURE_RATE;
    if (x > next - 0.3 && x < next + 1.3) p = next;   // when refresh and picture change fall together, small timing errors must not show one twice and skip one
    if (p < eng.k && p > eng.k - 35) p = eng.k;
    if (p !== eng.k) { eng.picture(Math.min(p, eng.lastPicture)); present(eng.bufs.SCREEN); }
  }
  const k = chapterIndex(t);
  $('time').textContent = fmt(t) + ' / ' + fmt(eng.endTime);
  $('chap').textContent = (k + 1) + '/' + chapters.length + ' · ' + chapters[k].name;
  const sk = $('seek'); if (document.activeElement !== sk) sk.value = String(Math.round(t * 10));
  if (showHud && now() - lastHud > 0.25) {
    lastHud = now(); const [o, r] = eng.posAt(t);
    $('hud').textContent = 'order ' + o + ':' + String(r).padStart(2, '0') + '  Frame ' + (t * 100 | 0) + '\n'
      + eng.events.map((e) => `${e.type} ${e.name}${e.suppressed ? ' (suppressed)' : ''}${!e.impl ? ' (not ported)' : ''}${e.failed ? ' (FAILED)' : ''}`).join('\n');
  }
}

function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else (stage.requestFullscreen || stage.webkitRequestFullscreen).call(stage);
}

$('start').addEventListener('click', play);
$('play').addEventListener('click', toggle);
$('prev').addEventListener('click', () => step(-1));
$('next').addEventListener('click', () => step(1));
$('fs').addEventListener('click', fullscreen);
canvas.addEventListener('click', () => (started ? toggle() : play()));
canvas.addEventListener('dblclick', fullscreen);
$('seek').addEventListener('change', (e) => seekTo(+e.target.value / 10));
$('vol').addEventListener('input', (e) => { if (player) player.setVol(+e.target.value); });
// CRT overlay: scanline period = k whole device pixels per source row (k = floor(available device px / 480)), so no moire. Display only.
const scanEl = stage.querySelector('.scanlines'), scanChk = $('scan');
let crtWanted = false; try { crtWanted = localStorage.getItem('tour.crt') === '1'; } catch (e) { /* ignore */ }
function crtLayout() {
  const dpr = window.devicePixelRatio || 1;
  const availH = Math.min(stage.clientHeight, stage.clientWidth * 3 / 4) * dpr;
  const k = Math.floor(availH / H + 1e-6), ok = k >= 2;
  scanChk.disabled = !ok; scanChk.parentElement.classList.toggle('off', !ok);
  scanChk.parentElement.title = ok ? 'CRT scanlines (C)' : 'CRT scanlines unavailable: the window is too small (needs at least 2 device pixels per source row)';
  scanChk.checked = ok && crtWanted;
  const on = ok && crtWanted; stage.classList.toggle('scan', on);
  // canvas: always an integer multiple of the source in device px (no resampling) once k >= 1; the overlay only with CRT on
  for (const [el, sized] of [[canvas, k >= 1], [scanEl, on]]) {
    if (sized) { Object.assign(el.style, { objectFit: 'fill', position: 'absolute', inset: '0', margin: 'auto', width: (k * W / dpr) + 'px', height: (k * H / dpr) + 'px' }); }
    else for (const p of ['objectFit', 'position', 'inset', 'margin', 'width', 'height']) el.style[p] = '';
  }
  if (on && scanEl.height !== H * k) drawScan(k);
}
// bitmap overlay (not a CSS gradient: CSS tile sizes are quantised to 1/64 css px, which drifts at fractional dpr). 1 bitmap row = 1 device row.
function drawScan(k) {
  const w = 160, h = H * k; scanEl.width = w; scanEl.height = h;
  const c = scanEl.getContext('2d'), im = c.createImageData(w, h), d = im.data;
  for (let y = 0; y < h; y++) {
    const f = ((y % k) + 0.5) / k, band = f < 0.4 ? 0 : 0.35 * (f - 0.4) / 0.6; // 40% clear, then ramp to 35% black
    for (let x = 0; x < w; x++) {
      const r = Math.hypot((x + 0.5) / w * 2 - 1, (y + 0.5) / h * 2 - 1) / Math.SQRT2, v = r < 0.65 ? 0 : 0.15 * ((r - 0.65) / 0.35) ** 2;
      d[(y * w + x) * 4 + 3] = Math.round(255 * (1 - (1 - band) * (1 - v)));
    }
  }
  c.putImageData(im, 0, 0);
}
function setCrt(v) { crtWanted = v; try { localStorage.setItem('tour.crt', v ? '1' : '0'); } catch (e) { /* ignore */ } crtLayout(); }
scanChk.addEventListener('change', (e) => setCrt(e.target.checked));
new ResizeObserver(crtLayout).observe(stage);
addEventListener('resize', crtLayout); document.addEventListener('fullscreenchange', crtLayout);
(function watchDpr() { const m = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`); m.addEventListener('change', () => { crtLayout(); watchDpr(); }, { once: true }); })();
crtLayout();
$('hudb').addEventListener('change', (e) => { showHud = e.target.checked; $('hud').hidden = !showHud; });
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
  if (!eng) return;
  if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  else if (e.key === 'f' || e.key === 'F') fullscreen();
  else if ((e.key === 'c' || e.key === 'C') && !scanChk.disabled) setCrt(!crtWanted);
  else if (e.key === 'l') seekTo(curT() + 5);
  else if (e.key === 'j') seekTo(curT() - 5);
});
// links with data-chapter="<index>" anywhere on the page jump to a chapter
document.querySelectorAll('[data-chapter]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); const i = +a.dataset.chapter; if (!started) play().then(() => seekTo(chapters[i].t)); else seekTo(chapters[i].t); stage.scrollIntoView({ behavior: 'smooth', block: 'center' }); }));

boot().then(() => { requestAnimationFrame(frame); window.demo = { get simulated() { return simulated; }, eng, seekTo, chapters, time: curT, audioError: () => audioErr, get tl() { return tl; } }; }).catch((e) => { console.error(e); status('error: ' + e.message); });
