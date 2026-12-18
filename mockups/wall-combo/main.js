// Tape wall combo mock (Eli, Dec 18: "Mock the combo"): answer drift and the return pile together. The wall floats; each
// answer sorts it: shows that fit come forward and turn once, the rest drop out of the air into the return bin at the bottom.
// Go back or start over and they float back up. Answer drift and Return pile stay on the page to compare. Not part of the app.
// Eli, Dec 18: "What if we rolled forward with the return pile but that means at the title screen we showed a return slot at
// the bottom of the title". So it opens on the title: the locked sign (a flat picture of it here) with a return box under it,
// and now and then a tape is tossed into the box's slot. Pull the chain and the box slides down to be the bin's front lip,
// with the returned tapes already in the bin.
// It uses the app's own VHS sleeve (wallKit, the same model the drifting wall uses) and the same camera, lights and fog as
// the app's wall, so only the motion differs. Dev: npm run dev, then open /mockups/wall/ . Build: see vite.config.js here.
import '../../src/styles/theme.css';
import './wall.css';
import * as THREE from 'three';
import { wallKit, FILES, webglOK } from '../spin/tape3d-spin.js';
import SHOWS from './shows.json';

const DEV = import.meta.env.DEV;
/* claude.ai can't load AniList's pictures, so there the drawn stand-in covers show; real covers load in the Codespace */
const REAL = !/claude|anthropic|usercontent/.test(location.hostname);
if (!DEV) FILES.glb = 'vhs.gltf.json';
const BASE = DEV ? '/vhs/' : 'vhs/';
const MOTION = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = s => document.querySelector(s);
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = t => t * t * (3 - 2 * t);

/* ---------- Tune: the values worth trying, saved in this browser ---------- */
const TKEY = 'animeRewind.wallComboTune';
const TUNE = [ // key, label, min, max, step, default, group
  ['count', 'Tapes floating', 20, 120, 1, 68, 'Everything'],
  ['bright', 'Tape brightness', .3, 1.3, .05, 1, 'Everything'],
  ['shelfSpeed', 'Drift speed', 0, 1.5, .02, .3, '1 Rental shelf'],
  ['shelfLayers', 'Layers of shelves', 2, 3, 1, 3, '1 Rental shelf'],
  ['shelfGap', 'Space from one tape to the next', .62, 1.6, .02, .86, '1 Rental shelf'],
  ['shelfEmpty', 'Share of empty slots', 0, .5, .01, .12, '1 Rental shelf'],
  ['shelfGlow', 'Shelf edge glow (0 = none)', 0, 1, .05, .35, '1 Rental shelf'],
  ['driftSpeed', 'Float speed', 0, 2, .05, 1, '2 Answer drift'],
  ['fwd', 'How far the matches come forward', 0, 5, .1, 2.4, '2 Answer drift'],
  ['back', 'How far the rest fall back', 0, 8, .1, 4, '2 Answer drift'],
  ['dim', 'The rest dim to (1 = no dim)', .1, 1, .05, .45, '2 Answer drift'],
  ['ease', 'Time to move (s)', .2, 4, .1, 1.4, '2 Answer drift'],
  ['flow', 'Play speed', 0, 2, .05, .5, '3 Rewind stream'],
  ['rewX', 'Rewind speed (times play speed)', 5, 80, 1, 36, '3 Rewind stream'],
  ['rewS', 'Rewind length (s)', .4, 4, .1, 1.4, '3 Rewind stream'],
  ['dropEvery', 'A tape drops every (s)', .3, 8, .1, 2.2, '5 Return pile'],
  ['grav', 'Fall speed (gravity)', 2, 30, .5, 14, '5 Return pile'],
  ['pileMax', 'Tapes in the pile before the bin empties', 10, 80, 1, 42, '5 Return pile'],
  ['cFloat', 'Float speed', 0, 2, .05, 1, 'Drift and return'],
  ['cFwd', 'How far the matches come forward', 0, 5, .1, 2.4, 'Drift and return'],
  ['cStagger', 'The rest drop over (s)', 0, 3, .1, 1.2, 'Drift and return'],
  ['cGrav', 'Fall speed (gravity)', 2, 30, .5, 14, 'Drift and return'],
  ['cRise', 'Time to float back up (s)', .3, 3, .1, 1.1, 'Drift and return'],
  ['slotEvery', 'Title: a tape is returned every (s)', .6, 6, .1, 2.2, 'Drift and return']
];
for (let i = TUNE.length - 1; i >= 0; i--) if (/^[13] /.test(TUNE[i][6])) TUNE.splice(i, 1);   /* this page only shows 2, 5 and the combo */
const V = Object.fromEntries(TUNE.map(r => [r[0], r[5]]));
try { Object.assign(V, JSON.parse(localStorage.getItem(TKEY) || '{}')); } catch (e) {}
const saveTune = () => { try { localStorage.setItem(TKEY, JSON.stringify(V)); } catch (e) {} };

/* ---------- cover art: a drawn stand-in, swapped for the real cover where the image host allows it ---------- */
function wrap(x, text, max) { const out = []; let line = '';
  for (const w of text.split(/\s+/)) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line); return out; }
function drawn(t) {
  const W = 300, H = 540, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); if (!x) return c;
  const [a, b, d] = t.art.palette, g = x.createLinearGradient(0, 0, W * .4, H); g.addColorStop(0, b); g.addColorStop(1, d); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = a; x.globalAlpha = .9; x.beginPath(); x.arc(W * .62, H * .34, W * .3, 0, TAU); x.fill(); x.globalAlpha = 1;
  x.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 6; i++) x.fillRect(0, H * .34 + i * H * .045, W, H * .012);
  x.fillStyle = '#0b0b0d'; x.fillRect(0, 0, W, H * .065); x.fillRect(0, H * .935, W, H * .065);
  let fs = W * .15, lines; do { x.font = `800 ${fs}px Archivo, sans-serif`; lines = wrap(x, t.title.toUpperCase(), W * .86); fs -= 2; } while (lines.length > 3 && fs > 14);
  const lh = fs * 1.02; let y = H * .88 - lines.length * lh; x.fillStyle = '#fff'; x.textBaseline = 'top';
  lines.forEach((l, i) => x.fillText(l, W * .07, y + i * lh)); return c;
}
const ART = {};
const artFor = t => ART[t.id] || (ART[t.id] = { cover: drawn(t), users: [], real: false });
function loadReal(t) {
  const A = artFor(t); if (!REAL || A.real || !t.art.cover) return; A.real = true;
  const one = u => new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = rej; im.src = u; });
  one(t.art.cover + '?cors=1').catch(() => one(t.art.cover)).then(im => {
    const c = A.cover, x = c.getContext('2d'), s = Math.max(c.width / im.width, c.height / im.height);
    x.drawImage(im, (c.width - im.width * s) / 2, (c.height - im.height * s) / 2, im.width * s, im.height * s);
    A.users.forEach(f => f());
  }).catch(() => {});
}

/* ---------- the scene: the app wall's camera, lights and fog ---------- */
let GL = webglOK(), r = null, scene, cam, kit = null;
const FLAT = new THREE.BoxGeometry(.56, 1, .13);
const MATS = {};
function matFor(t) {
  const have = MATS[t.id]; if (have && have.kit === !!kit) return have.mat;
  const A = artFor(t); let mat;
  if (kit) { const s = kit.sleeveMat(t, A.cover); A.users.push(() => s.paint(A.cover)); mat = s.mat; }
  else { const tx = new THREE.CanvasTexture(A.cover); tx.encoding = THREE.sRGBEncoding; A.users.push(() => { tx.needsUpdate = true; });
    const sp = new THREE.MeshStandardMaterial({ color: new THREE.Color(t.art.palette[2]).lerp(new THREE.Color('#111'), .3), roughness: .6 });
    const ed = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: .5 });
    mat = [sp, sp, ed, ed, new THREE.MeshStandardMaterial({ map: tx, roughness: .38 }), sp]; }
  (Array.isArray(mat) ? mat : [mat]).forEach(m => { m.userData.base = m.color.clone(); });
  MATS[t.id] = { mat, kit: !!kit }; loadReal(t); return mat;
}
/* brightness per show: Tune's brightness, times the dimming in Answer drift */
const DIM = {};
function shade() { for (const id in MATS) { const k = V.bright * (DIM[id] ?? 1), m = MATS[id].mat;
  (Array.isArray(m) ? m : [m]).forEach(x => x.color.copy(x.userData.base).multiplyScalar(k)); } }

const POOL = 200, tapes = [];
function makeTape(i) {
  const show = SHOWS[i % SHOWS.length], mesh = new THREE.Mesh(kit ? kit.sleeveGeo : FLAT, matFor(show));
  if (kit) mesh.add(new THREE.Mesh(kit.caseGeo, kit.casMat));
  mesh.visible = false; scene.add(mesh); return { mesh, show };
}
function setShow(tp, t) { tp.show = t; tp.mesh.material = matFor(t); }
function upgrade(k) { kit = k;
  for (const tp of tapes) { tp.mesh.geometry = k.sleeveGeo; tp.mesh.material = matFor(tp.show); tp.mesh.add(new THREE.Mesh(k.caseGeo, k.casMat)); }
  shade(); }
function hideAll() { for (const tp of tapes) { tp.mesh.visible = false; tp.mesh.rotation.set(0, 0, 0); tp.mesh.rotation.order = 'XYZ'; } }

const day = () => document.body.classList.contains('lights-on');
function fog() { if (!scene) return; scene.fog = new THREE.Fog(new THREE.Color(day() ? '#ece7de' : '#0f0e15'), 7, 17); if (MODE && MODE.lights) MODE.lights(); }

/* ---------- 1 Rental shelf parallax ---------- */
/* Shelves at two or three depths, like walking past a video store wall: the near rack slides by faster than the far wall.
   Each layer is rows of tapes standing face out on a dim plank; a few slots sit empty, the way a real shelf does. */
const shelf = {
  key: 'shelf', n: '1', name: 'Rental shelf', sub: 'Layers drifting past',
  about: 'Dim shelves at different depths slide sideways, the near rack faster than the far wall, like walking past a video store.',
  enter() {
    this.layers = []; this.extra = []; const R = rng(7); let used = 0;
    /* front: one low rack along the bottom; middle: a rack across the middle; back: the wall's upper shelves, above the
       rack (the rack hides the wall's lower ones, so they'd only cost frames) */
    const specs = [
      { z: -.5, k: 1, tops: [-3.45] },
      { z: -4, k: .6, tops: [-2.4, -.95, .5] },
      { z: -7.5, k: .36, tops: [1.95, 3.4, 4.85] }
    ].slice(0, V.shelfLayers);
    if (V.shelfLayers === 2) specs[1].tops = [-2.4, -.95, .5, 1.95, 3.4];
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x1a1823, roughness: .9 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff4fb8, transparent: true, opacity: V.shelfGlow });
    this.plankMat = plankMat; this.glowMat = glowMat; this.lights();
    for (const s of specs) {
      const d = 7 - s.z, halfW = d * Math.tan(25 * Math.PI / 180) * cam.aspect, n = Math.ceil((halfW * 2 + 2) / V.shelfGap), W = n * V.shelfGap;
      const L = { z: s.z, k: s.k, W, off: 0, tapes: [] };
      for (const top of s.tops) {
        if (used + n > POOL) continue;   /* a whole row or none: a part row would leave a gap that drifts past */
        const plank = new THREE.Mesh(new THREE.BoxGeometry(W + 4, .05, .36), plankMat); plank.position.set(0, top - .025, s.z - .05); scene.add(plank); this.extra.push(plank);
        const edge = new THREE.Mesh(new THREE.BoxGeometry(W + 4, .014, .01), glowMat); edge.position.set(0, top - .008, s.z + .135); scene.add(edge); this.extra.push(edge);
        for (let i = 0; i < n; i++) {
          if (R() < V.shelfEmpty) continue;
          const tp = tapes[used++]; setShow(tp, SHOWS[(i * 7 + Math.round(top * 13) + Math.round(s.z * 5) + 100) % SHOWS.length]);
          tp.base = i * V.shelfGap; tp.mesh.visible = true;
          tp.mesh.position.set(0, top + .5, s.z); tp.mesh.rotation.set(0, (R() - .5) * .14, (R() - .5) * .03);
          L.tapes.push(tp);
        }
      }
      this.layers.push(L);
    }
  },
  update(dt) {
    for (const L of this.layers) { L.off += V.shelfSpeed * L.k * dt * (MOTION ? 1 : 0);
      for (const tp of L.tapes) { let x = (tp.base + L.off) % L.W; if (x < 0) x += L.W; tp.mesh.position.x = x - L.W / 2; } }
  },
  lights() { if (!this.plankMat) return; this.plankMat.color.set(day() ? 0xcfc6b8 : 0x1a1823); this.glowMat.color.set(day() ? 0xc7bfb2 : 0xff4fb8); this.glowMat.opacity = V.shelfGlow; },
  tune() { this.glowMat && (this.glowMat.opacity = V.shelfGlow); },
  rebuildOn: ['shelfLayers', 'shelfGap', 'shelfEmpty'],
  exit() { for (const m of this.extra) { scene.remove(m); m.geometry.dispose(); } this.extra = []; this.layers = []; }
};

/* ---------- 2 Answer-driven drift ---------- */
/* The app's drifting wall, but each answer sorts it: tapes that fit float forward (and turn once as they come), the rest sink
   back into the fog and dim. Answer the card to try it. */
let ANS = {};
const fits = t => (!ANS.mood || t.mood.includes(ANS.mood)) && (!ANS.time || t.length === ANS.time);
const anyAns = () => !!(ANS.mood || ANS.time);
const drift = {
  key: 'drift', n: '2', name: 'Answer drift', sub: 'Your answers sort the wall',
  about: 'The wall floats as it does now. Each answer sorts it: shows that fit come forward and turn once, the rest sink back and dim.',
  enter() { const R = rng(42); this.list = tapes.slice(0, V.count);
    this.list.forEach((tp, i) => { setShow(tp, SHOWS[i % SHOWS.length]); tp.mesh.visible = true;
      tp.mesh.position.set(-12 + R() * 24, -8 + R() * 16, 0); tp.z0 = -9 + R() * 8; tp.dz = 0; tp.ph = R() * 6; tp.ry = (R() - .5) * .9; tp.spin = 1;
      tp.mesh.rotation.set((R() - .5) * .3, tp.ry, (R() - .5) * .3); tp.was = null; });
    this.answer(); },
  answer() { const on = anyAns();
    for (const tp of this.list) { const f = on ? fits(tp.show) : null; if (f && tp.was !== true) tp.spin = -Math.random() * .5; tp.was = f; }
    readout(); },
  update(dt, now) { const sp = MOTION ? V.driftSpeed : 0, on = anyAns(), a = 1 - Math.exp(-dt * 3 / V.ease);
    for (const s of SHOWS) { const target = on && !fits(s) ? V.dim : 1; DIM[s.id] = (DIM[s.id] ?? 1) + (target - (DIM[s.id] ?? 1)) * a; }
    for (const tp of this.list) { const m = tp.mesh;
      m.position.x += .32 * sp * dt; m.position.y += .52 * sp * dt;
      if (m.position.y > 8.5) { m.position.y -= 17; m.position.x -= Math.random() * 6; } if (m.position.x > 12.5) m.position.x -= 25;
      const target = !on ? 0 : fits(tp.show) ? V.fwd : -V.back; tp.dz += (target - tp.dz) * a; m.position.z = tp.z0 + tp.dz;
      if (tp.spin < 1) tp.spin = Math.min(1, tp.spin + dt / 1.1);
      m.rotation.y = tp.ry + (MOTION ? Math.sin(now / 1600 + tp.ph) * .12 : 0) + TAU * smooth(clamp(tp.spin, 0, 1)); }
    shade(); },
  exit() { for (const s of SHOWS) delete DIM[s.id]; shade(); }
};

/* ---------- 3 Rewind stream ---------- */
/* Tapes flow slowly one way, like a tape playing. On load, and when you skip the questions, the whole stream rewinds:
   it races back the other way for a moment with a VCR readout and tracking lines, then settles into play again. */
const rew = {
  key: 'rewind', n: '3', name: 'Rewind stream', sub: 'Plays slow, rewinds fast',
  about: 'Tapes flow slowly to the right, like a tape playing. On load and when you skip, the stream rewinds fast the other way, then plays on.',
  enter() { const R = rng(11); this.list = tapes.slice(0, V.count); this.t = -1;
    this.list.forEach((tp, i) => { setShow(tp, SHOWS[(i * 5) % SHOWS.length]); tp.mesh.visible = true;
      tp.mesh.position.set(-15 + R() * 30, -6.5 + R() * 13, -9 + R() * 8); tp.ph = R() * 6; tp.ry = (R() - .5) * .6; tp.y0 = tp.mesh.position.y; });
    clearTimeout(this.tm); this.tm = setTimeout(() => this.burst(), 500); },
  burst() { if (!MOTION) return; this.t = 0; },
  env() { if (this.t < 0) return 0; const T = V.rewS, up = Math.min(.22, T * .2), down = Math.min(.6, T * .4);
    if (this.t < up) return smooth(this.t / up); if (this.t > T - down) return smooth(clamp((T - this.t) / down, 0, 1)); return 1; },
  update(dt, now) { if (this.t >= 0) { this.t += dt; if (this.t > V.rewS) this.t = -1; }
    const e = this.env(), v = (MOTION ? V.flow : 0) * (1 - e - e * V.rewX);
    $('#rew').classList.toggle('on', e > .05); if (e > .05) $('#rew').style.setProperty('--band', (40 + Math.sin(now / 90) * 30) + '%');
    for (const tp of this.list) { const m = tp.mesh; m.position.x += v * dt;
      if (m.position.x > 15) m.position.x -= 30; if (m.position.x < -15) m.position.x += 30;
      m.position.y = tp.y0 + (MOTION ? Math.sin(now / 2200 + tp.ph) * .18 : 0);
      m.rotation.set(0, tp.ry + (MOTION ? Math.sin(now / 1700 + tp.ph) * .1 : 0) + e * .45, e * Math.sin(now / 40 + tp.ph) * .02); } },
  exit() { clearTimeout(this.tm); $('#rew').classList.remove('on'); }
};

/* ---------- 5 Return slot pile ---------- */
/* Now and then a tape drops in from the top, tumbles and lands on a loose pile at the bottom, like the return bin at a
   rental store. When the pile is full, the bin empties and it starts again. */
const FLOOR = -3.7, X0 = -6.6, X1 = 6.6, BIN = .22, NB = Math.ceil((X1 - X0) / BIN);
/* where a tape lying at x, z with this yaw and tilt comes to rest on the pile, and the pile's new height there (the combo's bin) */
function spot(h, x, z, yaw, tilt) {
  const half = Math.abs(Math.cos(yaw)) * .28 + Math.abs(Math.sin(yaw)) * .5, b0 = clamp(Math.floor((x - half - X0) / BIN), 0, NB - 1), b1 = clamp(Math.ceil((x + half - X0) / BIN), 0, NB - 1);
  const row = z > -2.5 ? NB : 0; let base = 0; for (let b = b0; b <= b1; b++) base = Math.max(base, h[row + b]);
  const rest = FLOOR + base + .07 + Math.sin(tilt) * .45, top = base + .1 + Math.sin(tilt) * .3;
  for (let b = b0; b <= b1; b++) h[row + b] = Math.max(h[row + b], top - (Math.abs(b - (b0 + b1) / 2) / ((b1 - b0) / 2 + 1)) * .08);
  return rest;
}
const pile = {
  key: 'pile', n: '5', name: 'Return pile', sub: 'Tapes drop into a bin',
  about: 'Now and then a tape drops in from the top and lands on a loose pile at the bottom, like a store\'s return bin. When the pile is full, the bin empties.',
  enter() { this.R = rng(5); this.h = new Float32Array(NB * 2); this.live = []; this.free = tapes.slice(0, POOL); this.next = .6; this.emptying = -1; this.k = 0;
    const pre = Math.min(18, Math.floor(V.pileMax / 2)); for (let i = 0; i < pre; i++) this.drop(true); },
  drop(settled) { const tp = this.free.shift(); if (!tp) return; const R = this.R;
    setShow(tp, SHOWS[(this.k++ * 11 + 3) % SHOWS.length]); const m = tp.mesh; m.visible = true; m.rotation.order = 'YXZ';
    const yaw = (R() - .5) * 1.8, tilt = .12 + R() * .3, x = X0 + .7 + R() * (X1 - X0 - 1.4), z = -3.3 + R() * 1.6;
    const half = Math.abs(Math.cos(yaw)) * .28 + Math.abs(Math.sin(yaw)) * .5, b0 = clamp(Math.floor((x - half - X0) / BIN), 0, NB - 1), b1 = clamp(Math.ceil((x + half - X0) / BIN), 0, NB - 1);
    /* the pile keeps a height for each strip across, in two rows (back and front), so tapes land on what's under them */
    const row = z > -2.5 ? NB : 0; let base = 0; for (let b = b0; b <= b1; b++) base = Math.max(base, this.h[row + b]);
    const rest = FLOOR + base + .07 + Math.sin(tilt) * .45, top = base + .1 + Math.sin(tilt) * .3;
    for (let b = b0; b <= b1; b++) this.h[row + b] = Math.max(this.h[row + b], top - (Math.abs(b - (b0 + b1) / 2) / ((b1 - b0) / 2 + 1)) * .08);
    Object.assign(tp, { yaw, tilt, rest, vy: 0, st: settled ? 2 : 0, t: 0, spinX: (R() - .5) * 6, spinY: (R() - .5) * 4, spinZ: (R() - .5) * 3 });
    m.position.set(x, settled ? rest : 6.5, z);
    if (settled) m.rotation.set(-Math.PI / 2 + tilt, yaw, 0); else m.rotation.set(R() * TAU, R() * TAU, 0);
    this.live.push(tp); },
  empty() { if (this.emptying < 0) this.emptying = 0; },
  update(dt) { const R = this.R;
    if (this.emptying >= 0) { this.emptying += dt; const e = this.emptying;
      for (const tp of this.live) { tp.mesh.position.y -= dt * (2 + e * 9); tp.mesh.position.x += Math.sin(e * 40 + tp.yaw * 9) * .004; }
      if (e > 1.3) { for (const tp of this.live) { tp.mesh.visible = false; this.free.push(tp); } this.live = []; this.h.fill(0); this.emptying = -1; this.next = .4; }
    } else if (MOTION) { this.next -= dt; if (this.next <= 0) { this.drop(false); this.next = V.dropEvery * (.6 + R() * .8);
        if (this.live.filter(t => t.st === 2).length >= V.pileMax) this.empty(); } }
    for (const tp of this.live) { const m = tp.mesh;
      if (tp.st === 0) { tp.vy += V.grav * dt; m.position.y -= tp.vy * dt; m.rotation.x += tp.spinX * dt; m.rotation.y += tp.spinY * dt; m.rotation.z += tp.spinZ * dt;
        if (m.position.y <= tp.rest) { m.position.y = tp.rest; tp.st = 1; tp.t = 0; tp.from = m.rotation.clone(); } }
      else if (tp.st === 1) { tp.t = Math.min(1, tp.t + dt / .32); const k = smooth(tp.t), f = tp.from;
        const near = (a, b) => b + ((((a - b) % TAU) + TAU * 1.5) % TAU - Math.PI);   /* settle the short way round */
        m.rotation.set(near(f.x, -Math.PI / 2 + tp.tilt) * (1 - k) + (-Math.PI / 2 + tp.tilt) * k, near(f.y, tp.yaw) * (1 - k) + tp.yaw * k, near(f.z, 0) * (1 - k));
        m.position.y = tp.rest + Math.sin(Math.PI * tp.t) * .1 * (1 - tp.t); if (tp.t >= 1) tp.st = 2; } } },
  exit() {}
};

/* ---------- 2 + 5 Drift and return ---------- */
/* The answer drift wall, but the shows that don't fit don't just sink back: they fall out of the air into the return bin
   along the bottom, one after another. What fits comes forward and turns once. Take an answer back and the tapes it ruled
   out lift out of the bin and float again. */
const combo = {
  key: 'combo', n: '2+5', name: 'Drift and return', sub: 'What doesn\'t fit goes in the bin',
  about: 'It opens on the title: a return box sits under the sign and tapes get tossed into its slot. Pull the chain and the box slides down to be the front of the bin, with those tapes in it. Then each answer sorts the wall: shows that fit come forward and turn once, the rest drop into the bin. Go back or start over and they float back up.',
  enter() { const R = this.R = rng(42); this.list = tapes.slice(0, V.count); this.h = new Float32Array(NB * 2); this.hx = new Float32Array(NB * 2);
    this.list.forEach((tp, i) => { setShow(tp, SHOWS[i % SHOWS.length]); tp.mesh.visible = true; this.float(tp, true); });
    /* the title's return slot: the spare tapes past the wall's count are the ones that get returned */
    this.spare = tapes.slice(V.count); this.drops = []; this.returned = []; this.extras = []; this.nRet = 0; this.next = .9; this.side = 1;
    this.phase = 'title'; this.pt = 0; this.ptTo = 0; this.bump = 0; this.popped = false;
    box.g.visible = true; box.count(0); titleUI(true);
    this.answer(); },
  /* Pull the chain: the box slides down and stretches into the bin's front lip; the tapes it took are in the bin */
  pull() { if (this.phase !== 'title') return;
    for (const d of this.drops) this.returnedOne(d.tp); this.drops = [];
    this.phase = 'dock'; this.ptTo = 1; this.popped = false; titleUI(false); },
  /* back to the title: answers clear (so the wall floats up again), the returned tapes sink, and the box rises back under the sign */
  toTitle() { if (this.phase === 'title') return; ANS = {}; qi = 0; card(); this.answer();
    for (const tp of this.extras) tp.sink = true; this.spare.push(...this.returned); this.returned = []; this.hx.fill(0); this.nRet = 0; box.count(0);
    this.phase = 'undock'; this.ptTo = 0; titleUI(true); $('#pull').disabled = true; },
  returnedOne(tp) { tp.mesh.visible = false; tp.mesh.quaternion.identity(); this.returned.push(tp); if (this.returned.length > 40) this.spare.push(this.returned.shift());
    this.nRet++; box.count(this.nRet); this.bump = 1; },
  dropOne() { const tp = this.spare.shift(); if (!tp) return; const R = this.R;
    setShow(tp, SHOWS[Math.floor(R() * SHOWS.length)]); tp.mesh.visible = true; tp.mesh.rotation.order = 'XYZ';
    const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * TAU, R() * TAU, R() * TAU));
    this.side = -this.side; this.drops.push({ tp, t: 0, side: this.side, q0, wob: (R() - .5) * .12 }); },
  popExtras() { this.popped = true; const R = this.R; this.hx.fill(0);
    this.extras = this.returned.slice(); this.returned = [];
    this.extras.forEach((tp, i) => { const m = tp.mesh, yaw = (R() - .5) * 1.8, tilt = .12 + R() * .3, x = X0 + .7 + R() * (X1 - X0 - 1.4), z = -3.3 + R() * 1.6;
      tp.rest = spot(this.hx, x, z, yaw, tilt); tp.pop = -i * .035; tp.sink = false; tp.st = 'extra';
      m.visible = true; m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2 + tilt, yaw, 0); m.position.set(x, tp.rest - 1.3, z); });
    for (let i = 0; i < this.h.length; i++) this.h[i] = Math.max(this.h[i], this.hx[i]); },
  /* the return box and its tapes, each frame */
  slot(dt) {
    if (this.pt !== this.ptTo) { this.pt = clamp(this.pt + Math.sign(this.ptTo - this.pt) * dt / (MOTION ? 1 : .001), 0, 1);
      if (this.pt === this.ptTo) { this.phase = this.ptTo ? 'play' : 'title'; $('#pull').disabled = this.phase !== 'title'; } }
    if (this.phase === 'dock' && this.pt > .55 && !this.popped) this.popExtras();
    const e = smooth(this.pt), ss = $('#slotspot').getBoundingClientRect();
    if (ss.height) this.p0 = toWorld(ss.left + ss.width / 2, ss.top + ss.height / 2, BOXZ);
    const p0 = this.p0 || [0, -1.2], lz = -1.3, ly = FLOOR - .17, lipW = X1 - X0 + 1.4;
    this.bump = Math.max(0, this.bump - dt * 4);
    box.g.position.set(p0[0] * (1 - e), p0[1] + (ly - p0[1]) * e - Math.sin(Math.PI * this.bump) * .035, BOXZ + (lz - BOXZ) * e);
    box.g.rotation.x = .35 + (.12 - .35) * e; box.lay(BOXW + (lipW - BOXW) * e, 1 - e, viewHalf(BOXZ + (lz - BOXZ) * e));
    /* a tape tossed up from below, turning upright, then dropped into the slot; the box itself hides what's gone in */
    if (this.phase === 'title' && MOTION) { this.next -= dt; if (this.next <= 0) { if (this.drops.length < 2) this.dropOne(); this.next = V.slotEvery * (.75 + this.R() * .5); } }
    const S = box.slit.getWorldPosition(new THREE.Vector3()), bottom = toWorld(0, innerHeight, S.z)[1], T1 = .9, T2 = .3, up = new THREE.Quaternion();
    for (const d of this.drops.slice()) { d.t += dt; const m = d.tp.mesh;
      if (d.t < T1) { const u = d.t / T1, a = 1 - u;
        const P0 = [S.x + d.side * 2.3, bottom - .9, S.z + .5], C = [S.x + d.side * 1, S.y + 1.8, S.z + .25], P1 = [S.x, S.y + .74, S.z];
        m.position.set(a * a * P0[0] + 2 * a * u * C[0] + u * u * P1[0], a * a * P0[1] + 2 * a * u * C[1] + u * u * P1[1], a * a * P0[2] + 2 * a * u * C[2] + u * u * P1[2]);
        up.setFromEuler(new THREE.Euler(0, 0, d.wob)); m.quaternion.slerpQuaternions(d.q0, up, smooth(Math.min(1, u * 1.3))); }
      else { const v = Math.min(1, (d.t - T1) / T2); m.position.set(S.x, S.y + .74 - 1.6 * v * v, S.z); m.quaternion.setFromEuler(new THREE.Euler(0, 0, d.wob * (1 - v)));
        if (v >= 1) { this.drops.splice(this.drops.indexOf(d), 1); this.returnedOne(d.tp); } } }
    /* the returned tapes come up out of the bin as the lip arrives, and sink back when you go back to the title */
    for (const tp of this.extras.slice()) { const m = tp.mesh;
      tp.pop = tp.sink ? tp.pop - dt / .35 : Math.min(1, tp.pop + dt / .45);
      m.position.y = tp.rest - 1.3 * (1 - smooth(clamp(tp.pop, 0, 1)));
      if (tp.sink && tp.pop <= 0) { m.visible = false; m.rotation.order = 'XYZ'; m.rotation.set(0, 0, 0); tp.st = null; this.extras.splice(this.extras.indexOf(tp), 1); this.spare.push(tp); } }
  },
  lights() { box && box.lights(); },
  /* put a tape back in the air: a fresh spot when it starts, the spot it rises to when it leaves the bin */
  float(tp, first) { const R = this.R, m = tp.mesh;
    tp.fx = -12 + R() * 24; tp.fy = -6 + R() * 13; tp.z0 = -9 + R() * 8; tp.dz = 0; tp.ph = R() * 6; tp.ry = (R() - .5) * .9;
    tp.rx = (R() - .5) * .3; tp.rz = (R() - .5) * .3; tp.spin = 1; tp.was = null; tp.wait = 0;
    if (first) { tp.st = 'air'; m.rotation.order = 'XYZ'; m.position.set(tp.fx, tp.fy, tp.z0); m.rotation.set(tp.rx, tp.ry, tp.rz); } },
  answer() { const on = anyAns(), R = this.R;
    const drop = [], lift = [];
    for (const tp of this.list) { const f = on ? fits(tp.show) : true;
      if (tp.st === 'air' || tp.st === 'rise') { if (!f) drop.push(tp); else if (on && tp.was !== true) tp.spin = -Math.random() * .5; tp.was = on ? f : null; }
      else if (f) lift.push(tp); }
    /* the rest go one after another, in a random order, across cStagger seconds */
    drop.sort(() => R() - .5).forEach((tp, i) => { tp.st = 'queued'; tp.wait = drop.length > 1 ? V.cStagger * i / (drop.length - 1) : 0; });
    /* the top of the pile lifts out first */
    lift.sort((a, b) => b.rest - a.rest).forEach((tp, i) => { tp.st = 'lift'; tp.wait = lift.length > 1 ? Math.min(.6, V.cStagger * .5) * i / (lift.length - 1) : 0; });
    if (!this.list.some(t => t.st === 'queued' || t.st === 'fall' || t.st === 'land' || t.st === 'bin')) this.h.set(this.hx);
    readout(); },
  fall(tp) { const R = this.R, m = tp.mesh, p = m.position;
    const yaw = (R() - .5) * 1.8, tilt = .12 + R() * .3, z = -3.3 + R() * 1.6;
    /* a tape on screen drops from where it is; one off screen comes in through the return slot at the top */
    const onScreen = Math.abs(p.x) < 7.2 && p.y > FLOOR + 1.2 && p.y < 5.5;
    const x = clamp(onScreen ? p.x + (R() - .5) * .8 : X0 + .7 + R() * (X1 - X0 - 1.4), X0 + .7, X1 - .7);
    if (!onScreen) { p.set(x, 6.5, z); }
    const rest = spot(this.h, x, z, yaw, tilt);
    m.rotation.reorder('YXZ');
    Object.assign(tp, { st: 'fall', yaw, tilt, rest, vy: -1.2, x0: p.x, y0: p.y, z1: p.z, xl: x, zl: z,
      spinX: (R() - .5) * 6, spinY: (R() - .5) * 4, spinZ: (R() - .5) * 3 }); },
  update(dt, now) { const sp = MOTION ? V.cFloat : 0, on = anyAns(), a = 1 - Math.exp(-dt * 3 / V.ease);
    this.slot(dt);
    for (const tp of this.list) { const m = tp.mesh;
      if (tp.st === 'queued') { tp.wait -= dt; if (tp.wait <= 0 || !MOTION) this.fall(tp); else this.air(tp, dt, now, sp, a, on); continue; }
      if (tp.st === 'air') { this.air(tp, dt, now, sp, a, on); continue; }
      if (tp.st === 'fall') { tp.vy += V.cGrav * dt; m.position.y -= tp.vy * dt * (MOTION ? 1 : 99);
        const k = smooth(clamp((tp.y0 - m.position.y) / Math.max(.01, tp.y0 - tp.rest), 0, 1));
        m.position.x = tp.x0 + (tp.xl - tp.x0) * k; m.position.z = tp.z1 + (tp.zl - tp.z1) * k;
        m.rotation.x += tp.spinX * dt; m.rotation.y += tp.spinY * dt; m.rotation.z += tp.spinZ * dt;
        if (m.position.y <= tp.rest) { m.position.set(tp.xl, tp.rest, tp.zl); tp.st = 'land'; tp.t = 0; tp.from = m.rotation.clone(); }
        continue; }
      if (tp.st === 'land') { tp.t = Math.min(1, tp.t + dt / .32); const k = smooth(tp.t), f = tp.from;
        const near = (x, b) => b + ((((x - b) % TAU) + TAU * 1.5) % TAU - Math.PI);
        m.rotation.set(near(f.x, -Math.PI / 2 + tp.tilt) * (1 - k) + (-Math.PI / 2 + tp.tilt) * k, near(f.y, tp.yaw) * (1 - k) + tp.yaw * k, near(f.z, 0) * (1 - k));
        m.position.y = tp.rest + Math.sin(Math.PI * tp.t) * .1 * (1 - tp.t); if (tp.t >= 1) tp.st = 'bin'; continue; }
      if (tp.st === 'lift') { tp.wait -= dt; if (tp.wait > 0 && MOTION) continue;
        tp.q0 = m.quaternion.clone(); tp.p0 = m.position.clone(); this.float(tp, false); tp.st = 'rise'; tp.t = 0; continue; }
      if (tp.st === 'rise') { tp.t = Math.min(1, tp.t + dt / (MOTION ? V.cRise : .01)); const k = smooth(tp.t);
        /* the spot it rises to keeps drifting, so it joins the wall already moving */
        tp.fx += .32 * sp * dt; tp.fy += .52 * sp * dt;
        const tgt = new THREE.Vector3(tp.fx, tp.fy, tp.z0), up = Math.sin(Math.PI * k) * .8;
        m.position.lerpVectors(tp.p0, tgt, k); m.position.y += up;
        const e = new THREE.Euler(tp.rx, tp.ry, tp.rz, 'XYZ'), q = new THREE.Quaternion().setFromEuler(e);
        m.quaternion.slerpQuaternions(tp.q0, q, k);
        if (tp.t >= 1) { tp.st = 'air'; m.rotation.order = 'XYZ'; m.rotation.set(tp.rx, tp.ry, tp.rz); m.position.copy(tgt); }
        continue; } }
    if (!this.list.some(t => t.st === 'bin' || t.st === 'land' || t.st === 'fall' || t.st === 'queued')) this.h.set(this.hx);
    readout(); },
  /* a tape in the air: the app wall's drift, with the matches brought forward */
  air(tp, dt, now, sp, a, on) { const m = tp.mesh;
    m.position.x += .32 * sp * dt; m.position.y += .52 * sp * dt;
    if (m.position.y > 8.5) { m.position.y -= 17; m.position.x -= Math.random() * 6; } if (m.position.x > 12.5) m.position.x -= 25;
    const target = on && tp.st === 'air' && fits(tp.show) ? V.cFwd : 0; tp.dz += (target - tp.dz) * a; m.position.z = tp.z0 + tp.dz;
    if (tp.spin < 1) tp.spin = Math.min(1, tp.spin + dt / 1.1);
    m.rotation.set(tp.rx, tp.ry + (MOTION ? Math.sin(now / 1600 + tp.ph) * .12 : 0) + TAU * smooth(clamp(tp.spin, 0, 1)), tp.rz); },
  exit() { for (const tp of this.list || []) { tp.mesh.rotation.order = 'XYZ'; }
    for (const tp of tapes) tp.mesh.quaternion.identity(); this.drops = []; this.extras = []; box.g.visible = false; }
};

/* ---------- the return box ---------- */
/* A plain drop box like a video store's: a dark metal body, its top tipped toward you with the slot in it, a rental sticker
   that says RETURNS and a VCR readout counting what came back. It's real 3D so a tape going into the slot is hidden by the box. */
const BOXZ = 1, BOXW = 2.6, BOXH = .55, BOXD = .7;
const viewHalf = z => (7 - z) * Math.tan(25 * Math.PI / 180) * cam.aspect;
function toWorld(px, py, z) { const hh = (7 - z) * Math.tan(25 * Math.PI / 180); return [(px / innerWidth - .5) * 2 * hh * cam.aspect, (.5 - py / innerHeight) * 2 * hh]; }
let box = null;
function makeBox() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x24222b, roughness: .5, metalness: .3 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1, BOXH, BOXD), bodyMat); g.add(body);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x3b3846, roughness: .35, metalness: .5 });
  const edge = new THREE.Mesh(new THREE.BoxGeometry(1, .04, .04), edgeMat); edge.position.set(0, BOXH / 2 - .005, BOXD / 2 + .005); g.add(edge);
  /* the slot: a dark opening on the top, with a lighter rim around it */
  const rim = new THREE.Mesh(new THREE.PlaneGeometry(.98, .3), new THREE.MeshStandardMaterial({ color: 0x4a4656, roughness: .4, metalness: .4 }));
  rim.rotation.x = -Math.PI / 2; rim.position.set(0, BOXH / 2 + .002, .03); g.add(rim);
  const slit = new THREE.Mesh(new THREE.PlaneGeometry(.86, .2), new THREE.MeshBasicMaterial({ color: 0x050407 }));
  slit.rotation.x = -Math.PI / 2; slit.position.set(0, BOXH / 2 + .004, .03); g.add(slit);
  const face = (w, h, cw, ch) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; const tx = new THREE.CanvasTexture(c); tx.encoding = THREE.sRGBEncoding;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false })); m.position.z = BOXD / 2 + .003; g.add(m); return { m, c, tx }; };
  const stk = face(.74, .24, 296, 96), lcd = face(.46, .22, 184, 88);
  const paintStk = () => { const x = stk.c.getContext('2d'); if (!x) return; const W = stk.c.width, H = stk.c.height;
    x.fillStyle = '#f6f3ee'; x.fillRect(0, 0, W, H); x.fillStyle = '#e8442e'; x.fillRect(0, 0, W * .1, H);
    x.fillStyle = '#1a0d08'; x.font = '700 50px "League Spartan", Archivo, sans-serif'; x.textBaseline = 'middle'; x.fillText('RETURNS', W * .17, H * .56); stk.tx.needsUpdate = true; };
  let n = 0;
  const paintLcd = () => { const x = lcd.c.getContext('2d'); if (!x) return; const W = lcd.c.width, H = lcd.c.height;
    x.fillStyle = '#060507'; x.fillRect(0, 0, W, H); x.fillStyle = '#12e8f0'; x.shadowColor = 'rgba(18,232,240,.6)'; x.shadowBlur = 12;
    x.font = '400 72px VT323, monospace'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(String(Math.min(99, n)).padStart(2, '0'), W / 2, H * .54); x.shadowBlur = 0; lcd.tx.needsUpdate = true; };
  paintStk(); paintLcd(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { paintStk(); paintLcd(); });
  g.visible = false; scene.add(g);
  box = { g, slit,
    count(k) { n = k; paintLcd(); },
    /* width w; s = how much of the slot shows (gone once it's the lip); vh = half the view's width there, to keep the labels on screen */
    lay(w, s, vh) { body.scale.x = w; edge.scale.x = w; slit.scale.set(Math.max(.001, s), 1, 1); rim.scale.set(Math.max(.001, s), 1, 1); slit.visible = rim.visible = s > .01;
      /* the counter sits at the box's right end on the title, and beside the sticker on the lip (the panel covers the right side) */
      const sx = Math.max(-w / 2 + .5, -vh + .7); stk.m.position.set(sx, -.02, BOXD / 2 + .003);
      lcd.m.position.set((w / 2 - .36) * s + (sx + .64) * (1 - s), -.02, BOXD / 2 + .003); },
    lights() { const on = day(); bodyMat.color.set(on ? 0xb9b1a4 : 0x24222b); edgeMat.color.set(on ? 0xd8d1c5 : 0x3b3846); } };
  box.lay(BOXW, 1, 9); box.lights();
}
function titleUI(on) { document.body.classList.toggle('titling', on); $('#pull').disabled = !on; }
$('#pull').onclick = () => { if (GL && MODE === combo) combo.pull(); else titleUI(false); };

const MODES = [combo, drift, pile];
let MODE = null;
function setMode(md, first) {
  if (MODE && MODE.exit) MODE.exit(); hideAll(); MODE = md; titleUI(md === combo);
  if (GL) md.enter(); marks(); readout();
  if (!first && GL) { r.domElement.style.transition = 'none'; r.domElement.style.opacity = 0; requestAnimationFrame(() => { r.domElement.style.transition = 'opacity .5s'; r.domElement.style.opacity = 1; }); }
}

/* ---------- the stand-in question card ---------- */
const Q = [
  { id: 'mood', q: 'What are you in the mood for?', opts: [['light', 'Something light', 'Laughs and good vibes'], ['emotional', 'Something emotional', 'Bring the tissues'], ['intense', 'Something intense', 'Edge of your seat'], ['mind', 'Something mind-bending', 'Make my brain hurt']] },
  { id: 'time', q: 'How much time do you want to give it?', opts: [['movie', 'A movie', 'One sitting, about two hours'], ['short', 'A short series', 'Under about 26 episodes'], ['long', 'A long binge', 'Something to live in for weeks']] }
];
let qi = 0;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function card() {
  const done = qi >= Q.length, d = Q[Math.min(qi, Q.length - 1)], n = SHOWS.filter(fits).length;
  $('#card').innerHTML = `<div class="counter"><span class="lcd">${done ? 'STOP ■' : `00:0${qi + 1}<small> / 00:0${Q.length}</small>`}</span><span class="lbl">${done ? 'Sample answers in' : `Question ${qi + 1} of ${Q.length}`}</span></div>
    <h3>${done ? 'That\'s the sample.' : esc(d.q)}</h3><p class="hint">${done ? `${n} of ${SHOWS.length} shows fit your answers.` : 'A stand-in for the real card, so you can judge the wall behind it.'}</p>
    ${done ? '' : `<div class="opts">${d.opts.map(([v, l, s], i) => `<button class="opt" data-v="${v}" aria-pressed="${ANS[d.id] === v}"><kbd>${i + 1}</kbd><div><b>${esc(l)}</b><span>${esc(s)}</span></div></button>`).join('')}</div>`}
    <div class="cnav"><button class="key small" id="cBack" type="button" ${qi ? '' : 'disabled'}>Back</button><span class="fit" id="fit"></span>
      ${done ? '<button class="key small" id="cOver" type="button">Start over</button>' : '<button class="key small" id="cSkip" type="button">Skip</button>'}</div>`;
  $('#card').querySelectorAll('.opt').forEach(b => b.onclick = () => { ANS[d.id] = b.dataset.v; qi++; card(); if (MODE === drift || MODE === combo) MODE.answer(); });
  $('#cBack').onclick = () => { qi = Math.max(0, qi - 1); delete ANS[Q[qi].id]; card(); if (MODE === drift || MODE === combo) MODE.answer(); };
  if ($('#cSkip')) $('#cSkip').onclick = () => { if (MODE === rew) rew.burst(); qi = 0; ANS = {}; card(); if (MODE === drift || MODE === combo) MODE.answer(); };
  if ($('#cOver')) $('#cOver').onclick = () => { qi = 0; ANS = {}; card(); if (MODE === drift || MODE === combo) MODE.answer(); };
  readout();
}
function readout() { const f = $('#fit'); if (!f) return; const nb = MODE === combo && MODE.list ? MODE.list.filter(t => t.st === 'bin' || t.st === 'land').length + (MODE.extras || []).filter(t => !t.sink).length : 0;
  f.textContent = MODE === combo && (anyAns() || nb) ? `${nb} IN THE BIN` : MODE === drift && anyAns() ? `${SHOWS.filter(fits).length} OF ${SHOWS.length} FIT` : ''; }

/* ---------- the panel ---------- */
function marks() {
  $('#dirs').innerHTML = MODES.map(m => `<button class="dir" type="button" data-k="${m.key}" aria-pressed="${m === MODE}"><b>${m.n} · ${m.name}</b><span>${m.sub}</span></button>`).join('');
  $('#dirs').querySelectorAll('.dir').forEach(b => b.onclick = () => setMode(MODES.find(m => m.key === b.dataset.k)));
  $('#about').textContent = MODE.about;
  const A = $('#actions'); A.innerHTML = '';
  const key = (label, fn) => { const b = document.createElement('button'); b.className = 'key small'; b.type = 'button'; b.textContent = label; b.onclick = fn; A.append(b); return b; };
  if (MODE === drift || MODE === combo) key('Clear answers', () => { ANS = {}; qi = 0; card(); MODE.answer(); });
  if (MODE === combo) key('Back to the title', () => GL ? combo.toTitle() : titleUI(true));
  if (MODE === rew) key('Rewind now', () => rew.burst()).disabled = !MOTION;
  if (MODE === pile) { key('Drop one', () => pile.drop(false)).disabled = !GL; key('Empty the bin', () => pile.empty()).disabled = !GL; }
  A.hidden = !A.children.length;
}
function tuneRows() {
  let g = null, h = '';
  for (const [k, l, mn, mx, st] of TUNE) { if (TUNE.find(r => r[0] === k)[6] !== g) { g = TUNE.find(r => r[0] === k)[6]; h += `<h3>${esc(g)}</h3>`; }
    h += `<label class="trow"><span>${esc(l)}</span><input type="range" min="${mn}" max="${mx}" step="${st}" value="${V[k]}" data-k="${k}"><output>${V[k]}</output></label>`; }
  $('#tuneRows').innerHTML = h;
  $('#tuneRows').querySelectorAll('input').forEach(inp => inp.oninput = () => { const k = inp.dataset.k; V[k] = +inp.value; inp.nextElementSibling.textContent = inp.value; saveTune();
    if (!GL) return;
    if (k === 'bright') shade();
    else if (k === 'count' && (MODE === drift || MODE === combo)) setMode(MODE, true);
    else if (MODE.rebuildOn && MODE.rebuildOn.includes(k)) setMode(MODE, true);
    else if (MODE.tune) MODE.tune(k); });
}
$('#tReset').onclick = () => { TUNE.forEach(r => { V[r[0]] = r[5]; }); saveTune(); tuneRows(); if (GL) { shade(); setMode(MODE, true); } };
$('#tCopy').onclick = () => { const t = TUNE.map(r => `${r[6]}: ${r[1]}: ${V[r[0]]}`).join('\n'); navigator.clipboard && navigator.clipboard.writeText(t).then(() => { $('#tCopy').textContent = 'Copied'; setTimeout(() => { $('#tCopy').textContent = 'Copy values'; }, 1400); }).catch(() => {}); };
$('#lights').onclick = () => { const on = !day(); document.body.classList.toggle('lights-on', on); document.body.classList.toggle('lights-off', !on); $('#lights').setAttribute('aria-pressed', on); fog(); };
$('#cardBtn').onclick = () => { const on = document.body.classList.toggle('nocard'); $('#cardBtn').setAttribute('aria-pressed', !on); };
$('#hidePanel').onclick = () => { const on = document.body.classList.toggle('nopanel'); $('#hidePanel').textContent = on ? 'Show panel' : 'Hide panel'; $('#hidePanel').setAttribute('aria-expanded', !on); };

/* ---------- start ---------- */
function resize() { if (!r) return; r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
let last = performance.now();
function loop(now) { const dt = Math.min(.05, (now - last) / 1000); last = now; if (MODE && MODE.update) MODE.update(dt, now); r.render(scene, cam); requestAnimationFrame(loop); }

const start = MODES[0];   /* the combo first; Answer drift and Return pile are there to compare */
if (GL) {
  try { r = new THREE.WebGLRenderer({ canvas: $('#wall'), antialias: true, alpha: true }); } catch (e) { GL = false; }
}
if (GL) {
  r.setPixelRatio(Math.min(devicePixelRatio, 1.75)); r.outputEncoding = THREE.sRGBEncoding;
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(50, 1, .1, 60); cam.position.set(0, 0, 7);
  scene.add(new THREE.AmbientLight(0xffffff, .75)); const d = new THREE.DirectionalLight(0xffffff, .8); d.position.set(-3, 4, 6); scene.add(d);
  resize(); for (let i = 0; i < POOL; i++) tapes.push(makeTape(i)); makeBox(); fog(); shade();
  addEventListener('resize', resize);
  wallKit(BASE).then(k => upgrade(k)).catch(e => { $('#note').textContent = 'The VHS model didn\'t load, so these are plain boxes: ' + e.message; });
  requestAnimationFrame(loop);
} else $('#note').textContent = 'This browser can\'t draw 3D here, so the tapes don\'t show. The card and panel still work.';
if (!MOTION) $('#note').textContent += ' Your system asks for less motion, so the tapes hold still.';
tuneRows(); card(); setMode(start, true);
/* for the page's own checks: ?debug exposes the tapes and the modes */
if (/[?&]debug\b/.test(location.search)) window.__wall = { tapes, MODES, V, get mode() { return MODE; }, setMode };
