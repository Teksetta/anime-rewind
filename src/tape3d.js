// The selected tape in 3D, built on Eli's VHS model (public/vhs/vhs.glb).
// The sleeve stands up front; the cassette starts inside it and slides out the open side for the reveal.
// One model for every show: only the textures change. Cover art goes on the sleeve front, the title on the
// sleeve spine, and the banner art on the cassette's label. Texture regions are in UV below.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/* Where each piece sits on the texture sheets, as fractions of the sheet (across, down).
   Measured from the model's UVs. On a 4096 sheet: sleeve front 1548 x 2834 px, cassette label 893 x 536 px
   (the label is stored turned a quarter turn clockwise on the sheet; paintLabel() handles that). */
export const UV = {
  sleeveFront: [.398, .300, .776, .992],
  sleeveSpine: [.784, .298, .877, .995],
  label: [.703, .780, .834, .998],
  sleeveBack: [.005, .300, .388, .995]   /* the back panel: measured from the model, faces -z, reads upright from behind */
};
const FILES = {
  glb: 'vhs.glb',
  cas: { color: 'tex/cas_color.jpg', normal: 'tex/cas_normal.jpg', orm: 'tex/cas_orm.jpg' },
  slv: { color: 'tex/slv_08.jpg', normal: 'tex/slv_normal.jpg', orm: 'tex/slv_orm.jpg' },
  glass: { color: 'tex/glass_color.png', opacity: 'tex/glass_opacity.jpg', rough: 'tex/glass_rough.jpg', normal: 'tex/glass_normal.jpg' }
};
const SHEET = 2048;

/* asked once per page: each probe opens a WebGL context, and browsers only keep a handful alive at a time */
let glProbe = null;
export function webglOK() {
  if (glProbe !== null) return glProbe;
  try { const c = document.createElement('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); glProbe = !!(g && typeof g.getParameter === 'function');
    try { const x = g && g.getExtension && g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) {} }
  catch (e) { glProbe = false; }
  return glProbe;
}

/* ---------- loading (once per page) ---------- */
let assets = null;
const loadImg = (url, cors) => new Promise((res, rej) => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error('could not load ' + url)); i.src = url; });
function tex(image, srgb) { const t = new THREE.Texture(image); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.encoding = THREE.sRGBEncoding; t.needsUpdate = true; return t; }
export function preloadTape3D(base = 'vhs/', sleeve) {
  if (assets) return assets;
  const files = { ...FILES, slv: { ...FILES.slv, ...(sleeve ? { color: sleeve } : {}) } };
  const glb = new Promise((res, rej) => new GLTFLoader().load(base + files.glb, res, undefined, rej));
  const I = { cas: {}, slv: {}, glass: {} }, jobs = [];
  for (const g of ['cas', 'slv', 'glass']) for (const k in files[g]) jobs.push(loadImg(base + files[g][k]).then(i => { I[g][k] = i; }));
  assets = Promise.all([glb, ...jobs]).then(([gltf]) => ({
    gltf, I,
    T: { casN: tex(I.cas.normal), casO: tex(I.cas.orm), slvN: tex(I.slv.normal), slvO: tex(I.slv.orm),
      glC: tex(I.glass.color, true), glA: tex(I.glass.opacity), glR: tex(I.glass.rough), glN: tex(I.glass.normal) }
  })).catch(e => { assets = null; throw e; });
  return assets;
}

/* ---------- painting the per-show textures ---------- */
const R = (r, S) => [r[0] * S, r[1] * S, (r[2] - r[0]) * S, (r[3] - r[1]) * S];
function coverFit(x, src, X, Y, W, H) {
  const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height; if (!sw || !sh) return;
  const s = Math.max(W / sw, H / sh); x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip();
  x.drawImage(src, X + (W - sw * s) / 2, Y + (H - sh * s) / 2, sw * s, sh * s); x.restore();
}
function fitFont(x, text, weight, max, width, family) { let fs = max; do { x.font = `${weight} ${fs}px ${family}`; fs -= 2; } while (x.measureText(text).width > width && fs > 10); }
/* the spine's count, like a 90s tape's volume number: only for a show with two or more seasons. Movies and one-season
   shows get no count window at all, and the title has the whole spine (Eli, Dec 18: for movies and only one season
   "that doesn't make sense") */
export function spineCount(t) {
  return t && t.seasons > 1 ? [String(t.seasons), 'SEASONS'] : null;
}
/* which season each tape of a season stack stands for (Eli, Dec 18: "the spine should represent an incremental count of
   seasons... not necessarily each one in order", and "the one floating is always 1"). The big tape is season 1; the k
   tapes in the stack share out 2 to n, first and last always in, so a 12-season show reads 1, then 2, 5, 9, 12 */
export function pileSeason(j, k, n) {
  if (!(n > 1) || k < 1) return j + 2;
  return k === 1 ? n : Math.round(2 + j * (n - 2) / (k - 1));
}
/* the count window's sticker, one design for every spine (the big tape, each season tape in the stack, and the More like
   this spines, which are pictures of this same painted spine): the label in cyan League Spartan over a cream sticker with
   a red tab and the number in Archivo (Eli, Dec 17 call: "the spines don't match the spine design in the tape stacking") */
function stickerCount(x, sx, sw, by, bh, lab, num) {
  const m = sw * .1, lx = sx + 2 * m, lw = sw - 4 * m, ly = by + bh * .36, lh = bh * .56;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  fitFont(x, lab, 700, sw * .14, lw, '"League Spartan", Archivo, sans-serif'); x.fillStyle = '#9adfe2'; x.fillText(lab, sx + sw / 2, by + bh * .2);
  x.fillStyle = '#efe6d2'; x.fillRect(lx, ly, lw, lh); x.fillStyle = '#e8442e'; x.fillRect(lx, ly, lw * .12, lh);
  fitFont(x, num, 800, Math.round(lh * .7), lw * .78, 'Archivo, sans-serif'); x.fillStyle = '#1d1b18'; x.fillText(num, lx + lw * .56, ly + lh * .54);
}
/* spine (Eli, Dec 17): the show's palette, a strip of its banner art running down the spine (the cover, or the drawn
   stand-in, when there's no banner), the title in League Spartan, and the count at the foot in the cyan VCR readout */
function paintSpine(x, art, t, sx, sy, sw, sh, v = {}) {
  /* v: one season tape's own look in the pile (Eli, Dec 17 call: "create variety in the tapes"): the art strip panned,
     zoomed or mirrored, the stripe's colour, a touch lighter or darker, and flip (the tape lies upside down, so the
     count is painted at the head end turned round and reads the right way up at the same end as the others; the title
     runs down from below it and reads upside down, like a tape put back the other way) */
  const pal = (t.art && t.art.palette) || [], g = x.createLinearGradient(0, sy, 0, sy + sh), flip = !!v.flip;
  g.addColorStop(0, pal[1] || '#2a2633'); g.addColorStop(1, pal[2] || '#111014'); x.fillStyle = g; x.fillRect(sx, sy, sw, sh);
  if (art) {
    const z = v.zoom || 1, pan = v.pan || 0;
    x.save(); x.beginPath(); x.rect(sx, sy, sw, sh); x.clip(); x.translate(sx + sw / 2, sy + sh / 2); x.rotate(Math.PI / 2); if (v.mirror) x.scale(1, -1);
    coverFit(x, art, -sh * z / 2 + pan * sh * (z - 1) / 2, -sw * z / 2, sh * z, sw * z); x.restore();
  }
  const sh2 = x.createLinearGradient(sx, 0, sx + sw, 0);   /* darken the art so the title reads, a little heavier at the edges */
  sh2.addColorStop(0, 'rgba(8,7,10,.62)'); sh2.addColorStop(.5, 'rgba(8,7,10,.38)'); sh2.addColorStop(1, 'rgba(8,7,10,.62)'); x.fillStyle = sh2; x.fillRect(sx, sy, sw, sh);
  if (v.shade) { x.fillStyle = v.shade > 0 ? `rgba(255,248,236,${(v.shade * .12).toFixed(3)})` : `rgba(8,7,10,${(-v.shade * .22).toFixed(3)})`; x.fillRect(sx, sy, sw, sh); }
  x.fillStyle = v.stripe || '#e8442e'; x.fillRect(sx, flip ? sy + sh * .968 : sy + sh * .02, sw, sh * .012);
  const cnt = v.count ? null : v.season && t && t.seasons > 1 ? [String(v.season), 'SEASON'] : spineCount(t), win = !!(v.count || cnt);   /* no count: no window, and the title runs the length of the spine */
  x.save(); x.translate(sx + sw / 2, sy + sh * (flip ? .27 : .06)); x.rotate(Math.PI / 2);
  const title = t.title.toUpperCase(); fitFont(x, title, 700, sw * .5, sh * (win ? .68 : .88), '"League Spartan", Archivo, sans-serif');
  x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = sw * .06; x.fillText(title, 0, sw * .03); x.restore();
  /* the count: a dark window at the foot (the head, turned round, on a flipped tape) */
  if (!win) return;
  const m = sw * .1, bh = sh * .18, by = flip ? sy + sh * .03 : sy + sh * .79;
  x.save(); if (flip) { x.translate(sx + sw / 2, by + bh / 2); x.rotate(Math.PI); x.translate(-(sx + sw / 2), -(by + bh / 2)); }
  x.fillStyle = '#08070a'; x.fillRect(sx + m, by, sw - 2 * m, bh);
  if (v.count) v.count(x, sx, sw, by, bh);
  else stickerCount(x, sx, sw, by, bh, cnt[1], cnt[0]);
  x.restore();
}
function paintSleeve(c, base, cover, t, spine = cover, back = null, season = 0) {
  const x = c.getContext('2d'), S = c.width; x.drawImage(base, 0, 0, S, S);
  const [X, Y, W, H] = R(UV.sleeveFront, S); coverFit(x, cover, X, Y, W, H);
  const [sx, sy, sw, sh] = R(UV.sleeveSpine, S);
  paintSpine(x, spine, t, sx, sy, sw, sh, { season });   /* the big tape passes 1: it's season 1 and its stack holds the rest */
  /* the back of the box (the big tape only): back(x, X, Y, W, H, t) paints inside the back panel */
  if (back) { const [bx, by, bw, bh] = R(UV.sleeveBack, S); x.save(); x.beginPath(); x.rect(bx, by, bw, bh); x.clip(); try { back(x, bx, by, bw, bh, t); } catch (e) { console.warn('sleeve back:', e.message); } x.restore(); }
}
function paintLabel(c, base, banner, t) {
  const x = c.getContext('2d'), S = c.width; x.drawImage(base, 0, 0, S, S);
  const LW = 640, LH = 386, L = document.createElement('canvas'); L.width = LW; L.height = LH; const g = L.getContext('2d');
  g.fillStyle = '#f6f3ee'; g.fillRect(0, 0, LW, LH);
  g.fillStyle = '#e8442e'; g.font = '600 17px Archivo, sans-serif'; g.textBaseline = 'middle';
  g.fillText('☐ SP  ☐ LP     ☐ MONO  ☐ STEREO     NOISE REDUCTION ☐ ON ☐ OFF', 18, 30); g.fillRect(0, 56, LW, 5);
  coverFit(g, banner, 14, 72, LW - 28, LH - 86);
  const gr = g.createLinearGradient(0, LH - 120, 0, LH - 14); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.75)'); g.fillStyle = gr; g.fillRect(14, LH - 120, LW - 28, 106);
  const title = t.title.toUpperCase(); fitFont(g, title, 800, 44, LW - 64, 'Archivo, sans-serif');
  g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.fillText(title, 32, LH - 32);
  const [X, Y, W, H] = R(UV.label, S); x.save(); x.translate(X + W, Y); x.rotate(Math.PI / 2); x.drawImage(L, 0, 0, H, W); x.restore();
}

/* ---------- light: one set of values for the big tape and the season pile. Defaults come from the theme
   (--t3d-exposure and friends); the Tune panel changes them live (it fires 'ar-tune', and each stage reads them again). ---------- */
export const LIGHT = { exposure: 1.11, key: .47, keyAngle: -20, rim: 0, fill: .57, gloss: .09, shadow: 1.5, soft: 2.5 };   /* Eli's values, Dec 16 */
export const LIGHT_VARS = { exposure: '--t3d-exposure', key: '--t3d-key', keyAngle: '--t3d-key-angle', rim: '--t3d-rim', fill: '--t3d-fill', gloss: '--t3d-gloss', shadow: '--tape-shadow', soft: '--t3d-shadow-soft' };
export function readLight(cssv) { if (!cssv) return; for (const k in LIGHT_VARS) { const v = parseFloat(cssv(LIGHT_VARS[k])); if (!isNaN(v)) LIGHT[k] = v; } }
const KEYPOS = new THREE.Vector3(-.5, .7, .9), UPY = new THREE.Vector3(0, 1, 0);
function lightRig(r, key, rim, root, after) {
  return () => {
    r.toneMappingExposure = LIGHT.exposure; key.intensity = LIGHT.key; rim.intensity = LIGHT.rim;
    key.position.copy(KEYPOS).applyAxisAngle(UPY, THREE.MathUtils.degToRad(LIGHT.keyAngle));
    root.traverse(o => { const ms = o.material ? [].concat(o.material) : []; for (const m of ms) { if (!m.isMeshStandardMaterial) continue;
      const b = m.userData.lightBase || (m.userData.lightBase = { e: m.envMapIntensity, r: m.roughness });   /* kept on the material, so clones start from the same base */
      m.envMapIntensity = b.e * LIGHT.fill; if (m.roughnessMap && b.r === 1) m.roughness = Math.max(.05, 1.15 - LIGHT.gloss); } });
    if (after) after();
  };
}

/* ---------- motion ---------- */
const easeIn = k => k * k * k, easeOut = k => 1 - Math.pow(1 - k, 3);
/* CSS-style cubic-bezier easing, shared with the fly-forward in app.js so both moves feel like one family */
export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  return t => {
    if (t <= 0) return 0; if (t >= 1) return 1;
    let u = t; for (let i = 0; i < 8; i++) { const x = ((ax * u + bx) * u + cx) * u - t, d = (3 * ax * u + 2 * bx) * u + cx; if (Math.abs(x) < 1e-6 || !d) break; u -= x / d; }
    u = Math.min(1, Math.max(0, u)); return ((ay * u + by) * u + cy) * u;
  };
}
const smooth = (a, b, u) => { const k = Math.min(1, Math.max(0, (u - a) / (b - a))); return k * k * (3 - 2 * k); };
/* The cassette's way out of the sleeve, as one gesture: across and down along a curve (a cubic bezier through control
   points), easing back behind the sleeve once it has cleared the open side, turning while it travels. The curve swings
   well past where it settles (about 1.7 sleeve widths out), so for a moment the tape passes over the details text.
   Every channel overlaps the others, so there's no stop between "out" and "behind". u runs 0 (inside) to 1 (settled).
   The path is the cassette's place relative to the sleeve. The sleeve meanwhile drifts left (sx, up to s sleeve widths)
   and comes back, so the two pull apart: the cassette's own travel across the screen is about half the gap between them.
   Sizes: SW, SH, ST = sleeve width, height, thickness. */
export function cassettePath(mode, { SW, SH, ST, CW }, rest = {}) {
  const D = ST * 1.85;
  const c = mode === 'upright'
    ? { P: [[0, 0], [SW * 2.35, SH * .02], [SW * 2.1, SH * .28], [SW * 1.1, SH * .24]], z: [-D * 1.2, .26, .9], ry: [-.18, .3, 1], rz: [-Math.PI / 2 + .08, .32, .97] }
    : { P: [[0, 0], [SW * 2.4, SH * .015], [SW * 2.0, SH * .12], [SW * .63, SH * .09]], z: [-D, .28, .9], ry: [-.3, .3, 1], rz: [-.05, .45, 1] };
  /* where it settles can be moved (--cas-rest-x / -y, in sleeve widths and heights) */
  if (rest.x != null || rest.y != null) c.P = [c.P[0], c.P[1], c.P[2], [rest.x != null ? SW * rest.x : c.P[3][0], rest.y != null ? SH * rest.y : c.P[3][1]]];
  /* it only has to clear the sleeve: the furthest it pulls away from the sleeve is its own width plus a small gap
     (or a little past where it settles, if that is further out). The curve keeps its shape, just shorter. */
  const want = Math.max((CW || SW * .95) + SW * .1, c.P[3][0] + SW * .1);
  const peak = f => { let m = 0; for (let i = 1; i < 60; i++) { const u = i / 60, v = 1 - u; m = Math.max(m, 3 * v * v * u * c.P[1][0] * f + 3 * v * u * u * c.P[2][0] * f + u * u * u * c.P[3][0]); } return m; };
  let lo = 0, hi = 2; for (let i = 0; i < 30; i++) { const f = (lo + hi) / 2; if (peak(f) < want) lo = f; else hi = f; }
  c.P = [c.P[0], [c.P[1][0] * hi, c.P[1][1]], [c.P[2][0] * hi, c.P[2][1]], c.P[3]];
  /* the sleeve slides the other way and takes part of that, so the cassette itself moves only a little on screen */
  c.s = Math.max(SW * .5, want * .45);
  /* uc: the moment the cassette is fully out of the open side. Until then it only slides sideways along the slot;
     the lift, the drop back and the turns all wait for it. */
  const clear = CW || SW * .95; let uc = .6;
  for (let i = 1; i <= 240; i++) { const u = i / 240, v = 1 - u; if (3 * v * v * u * c.P[1][0] + 3 * v * u * u * c.P[2][0] + u * u * u * c.P[3][0] >= clear) { uc = Math.min(.6, u); break; } }
  c.uc = uc;
  const after = w => [w[0], Math.max(w[1], uc), Math.max(w[2], uc + .12)];
  c.z = after(c.z); c.ry = after(c.ry); c.rz = after(c.rz);
  return c;
}
export function pathAt(c, u) {
  const v = 1 - u, B = i => v * v * v * c.P[0][i] + 3 * v * v * u * c.P[1][i] + 3 * v * u * u * c.P[2][i] + u * u * u * c.P[3][i];
  const sx = c.s ? -c.s * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 1.2) : 0;   /* sleeve: out to the left and back, peaking with the cassette */
  return { x: B(0), y: B(1) * (c.uc != null ? smooth(c.uc, Math.min(1, c.uc + .2), u) : 1), z: c.z[0] * smooth(c.z[1], c.z[2], u), ry: c.ry[0] * smooth(c.ry[1], c.ry[2], u), rz: c.rz[0] * smooth(c.rz[1], c.rz[2], u), sx };
}

/* ---------- reels: the model's reels are part of the case, so two spinning ones are drawn in and sit just under the window.
   Measured from the model: hubs at x = +-4.618, z = -4.935 (model units), flange radius about 4.05, window glass at y 0.99. ---------- */
const REEL = { x: 4.618, z: -4.935, y: .975, r: 4.05 };
function reelTexture(pack) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), m = S / 2, k = m / REEL.r;
  x.fillStyle = '#0d0c0f'; x.beginPath(); x.arc(m, m, m - 1, 0, Math.PI * 2); x.fill();                     /* inside of the case */
  const g = x.createRadialGradient(m, m, 1.1 * k, m, m, pack * k); g.addColorStop(0, '#2b1f18'); g.addColorStop(.7, '#22180f'); g.addColorStop(1, '#3a2a1f');
  x.fillStyle = g; x.beginPath(); x.arc(m, m, pack * k, 0, Math.PI * 2); x.fill();                            /* the wound tape */
  x.strokeStyle = 'rgba(255,235,210,.05)'; x.lineWidth = 1; for (let r = 1.3; r < pack; r += .11) { x.beginPath(); x.arc(m, m, r * k, 0, Math.PI * 2); x.stroke(); }
  x.strokeStyle = 'rgba(255,240,225,.22)'; x.lineWidth = 2; x.beginPath(); x.arc(m, m, pack * k, -.3, .9); x.stroke();   /* a glint on the pack edge so the turn reads */
  x.fillStyle = 'rgba(225,228,236,.30)';                                                                         /* clear flange with three molded spokes */
  for (let i = 0; i < 3; i++) { x.save(); x.translate(m, m); x.rotate(i * Math.PI * 2 / 3); x.fillRect(1 * k, -.16 * k, (REEL.r - 1.15) * k, .32 * k); x.restore(); }
  x.strokeStyle = 'rgba(225,228,236,.35)'; x.lineWidth = 3; x.beginPath(); x.arc(m, m, (REEL.r - .1) * k, 0, Math.PI * 2); x.stroke();
  x.fillStyle = '#e3dfd6'; x.beginPath(); x.arc(m, m, 1.05 * k, 0, Math.PI * 2); x.fill();                     /* white hub with six teeth */
  x.fillStyle = '#16151a'; x.beginPath(); x.arc(m, m, .55 * k, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#e3dfd6'; for (let i = 0; i < 6; i++) { x.save(); x.translate(m, m); x.rotate(i * Math.PI / 3); x.fillRect(.3 * k, -.08 * k, .3 * k, .16 * k); x.restore(); }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
}

/* ---------- the stage ---------- */
/* opts: motion, ms(name,def), cssv(name), base, sleeve, art(t) -> {cover, banner, coverUrl, bannerUrl}, onFail() */
export function tape3DStage(stage, opts) {
  readLight(opts.cssv);
  /* the canvas runs wider than the stage on the right (--t3d-ext) so the cassette can swing out over the details text;
     it takes no clicks, the hit area over the stage does */
  const cv = document.createElement('canvas'); cv.className = 't3d cold'; /* fades in once the model has drawn its first frame */ cv.setAttribute('aria-hidden', 'true');
  const hit = document.createElement('div'); hit.className = 't3d-hit'; hit.tabIndex = 0; hit.setAttribute('role', 'button');
  const note = document.createElement('p'); note.className = 't3d-note'; note.textContent = 'Loading the tape…';
  stage.append(cv, hit, note);
  let ext = 0, extl = 0;
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.outputEncoding = THREE.sRGBEncoding;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(22, 1, .01, 10);
  const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-.5, .7, .9); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffc9b8, 1.1); rim.position.set(.7, .4, -.6); scene.add(rim);
  const rig = new THREE.Group(); scene.add(rig);
  /* soft contact shadows on the floor: one under the sleeve, one that follows the cassette as it comes out.
     They live beside the rig (so they don't count when framing the tape) and copy its turn every frame. */
  const ground = new THREE.Group(); scene.add(ground);
  /* a crisp contact shadow: the sleeve's own footprint (width x thickness, softly rounded), darkest right at its edge and
     falling off over a short distance. Softness widens only that falloff, never the dark core. Built as pixel data, so it
     needs no 2D canvas, and rebuilt only when the size or softness changes. */
  function footTex(hw, hd, pad, rad) {
    const W = 192, H = Math.max(24, Math.min(192, Math.round(W * (hd + pad) / (hw + pad)))), a = new Uint8Array(W * H * 4);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = Math.abs(((i + .5) / W * 2 - 1) * (hw + pad)), z = Math.abs(((j + .5) / H * 2 - 1) * (hd + pad));
      const qx = x - (hw - rad), qz = z - (hd - rad), d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rad;
      let v; if (d <= 0) v = .82 + .18 * Math.min(1, -d / (hd * .9));
      else { const t = Math.min(1, d / pad), e = 1 - t * t * (3 - 2 * t); v = .82 * (.5 * Math.exp(-d / (pad * .2)) + .5 * Math.exp(-d / (pad * .55))) * e; }
      const k = (j * W + i) * 4; a[k] = a[k + 1] = a[k + 2] = 0; a[k + 3] = Math.round(255 * Math.min(1, v));
    }
    const t = new THREE.DataTexture(a, W, H, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }
  const foot = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = -1; ground.add(m); return m; };
  const shSleeve = foot(), shTape = foot();
  /* the two shadows are drawn on their own flat canvas that sits in the details panel under the scrolling column, so the
     tape can pass over the details text while its shadow stays behind the text (Eli, Dec 16). Each is one drawImage,
     mapped onto the floor as the 3D camera sees it. With no panel or no 2D canvas, they stay in the 3D scene. */
  const host = stage.closest('.dwrap'), scroller = host && host.querySelector('.dscroll');
  let sc = null, s2 = null;
  if (host) {
    const c = document.createElement('canvas'); c.className = 't3d-shadow'; c.setAttribute('aria-hidden', 'true');
    try { s2 = c.getContext('2d'); } catch (e) { s2 = null; }
    if (s2) { sc = c; host.insertBefore(sc, scroller || null); ground.visible = false; }
  }
  const imgs = new WeakMap();   /* three 0.128 textures have no userData, so the 2D copies are cached here */
  const imgOf = t => {
    let c = imgs.get(t); if (c) return c;
    const { data, width, height } = t.image; c = document.createElement('canvas'); c.width = width; c.height = height;
    const x = c.getContext('2d'), id = x.createImageData(width, height); id.data.set(data); x.putImageData(id, 0, 0);
    imgs.set(t, c); return c;
  };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  function placeShade() {
    if (!sc) return null;
    const cr = cv.getBoundingClientRect(), hr = host.getBoundingClientRect();
    const st = sc.style; st.left = (cr.left - hr.left - host.clientLeft) + 'px'; st.top = (cr.top - hr.top - host.clientTop) + 'px';
    st.width = cr.width + 'px'; st.height = cr.height + 'px';
    return cr;
  }
  function shade2d() { if (flying) return; try { shade2dRaw(); } catch (e) { if (sc) { sc.remove(); sc = null; ground.visible = true; } console.warn('2D tape shadow off, using the 3D one:', e.message); } }
  function shade2dRaw() {
    const cr = placeShade(); if (!cr) return;
    const dpr = r.getPixelRatio(), W = Math.max(1, Math.round(cr.width * dpr)), H = Math.max(1, Math.round(cr.height * dpr));
    if (sc.width !== W || sc.height !== H) { sc.width = W; sc.height = H; }
    s2.setTransform(1, 0, 0, 1, 0, 0); s2.clearRect(0, 0, W, H);
    if (!M) return;
    ground.updateMatrixWorld(true);
    const px = (v, m, x, y) => { v.set(x, y, 0).applyMatrix4(m.matrixWorld).project(cam); v.set((v.x + 1) / 2 * W, (1 - v.y) / 2 * H, 0); return v; };
    for (const m of [shSleeve, shTape]) {
      const a = m.material.opacity, t = m.material.map; if (!(a > .003) || !t) continue;
      const img = imgOf(t), C = px(_a, m, 0, 0).clone();
      /* X must be its own copy: Y reuses the same scratch vectors, and sharing them flattened the shadow to a line */
      const X = px(_b, m, .5, 0).sub(px(_c, m, -.5, 0)).clone(), Y = px(_b, m, 0, .5).sub(px(_c, m, 0, -.5));
      s2.globalAlpha = Math.min(1, a);
      s2.setTransform(X.x / img.width, X.y / img.width, Y.x / img.height, Y.y / img.height, C.x - X.x / 2 - Y.x / 2, C.y - X.y / 2 - Y.y / 2);
      s2.drawImage(img, 0, 0);
    }
    s2.setTransform(1, 0, 0, 1, 0, 0); s2.globalAlpha = 1;
  }
  const onScroll = () => placeShade();
  if (sc && scroller) scroller.addEventListener('scroll', onScroll, { passive: true });
  let shK = 1;   /* shadow strength: 0 while the tape is in the air on the fly-forward, back to 1 as it lands */
  /* the floor is the season pile's floor. Group Y lifts the big tape above it (the camera shifts, the pile's doesn't), so the
     shadow drops by the same amount and lands on that floor, softer and lighter the higher the tape floats */
  const lift = () => M ? Math.max(0, M.SH * grp('--tape-group-y')) : 0;
  const shPad = () => M ? M.SW * .075 * Math.max(.3, LIGHT.soft) + lift() * .7 : 0;   /* how far the sleeve's shadow reaches past its edge, in model units */
  let shKey = '';
  function shapeShadows() {
    const pad = shPad(), k = [M.SW, M.ST, pad].map(v => v.toFixed(4)).join();
    if (k === shKey) return; shKey = k;
    const cp = M.CT * 1.2 + pad * .8;
    for (const [m, hw, hd, pd] of [[shSleeve, M.SW / 2, M.ST / 2, pad], [shTape, M.CW / 2, M.CT / 2, cp]]) {
      if (m.material.map) m.material.map.dispose(); m.material.map = footTex(hw, hd, pd, Math.min(hd, hw) * .45); m.material.needsUpdate = true;
      m.userData.w = 2 * (hw + pd); m.userData.d = 2 * (hd + pd);
    }
  }
  /* lights on, the big tape's shadows are lighter (Eli, Dec 17: "still too bright... bring that down"): --tape-shadow-day */
  const tapeDayK = () => { if (typeof document === 'undefined' || document.body.classList.contains('lights-off')) return 1; const v = parseFloat(opts.cssv ? opts.cssv('--tape-shadow-day') : ''); return isNaN(v) ? .4 : v; };
  function shadows() {
    ground.position.copy(rig.position); ground.rotation.copy(rig.rotation);
    if (!M) return;
    shapeShadows();
    const up = lift(), fy = -M.SH / 2 - up - M.ST * .01, sh = LIGHT.shadow * shK * tapeDayK() * (1 - Math.min(.6, up / M.SH * 1.1));
    const sx = M.sg ? M.sg.position.x : 0;
    /* right under the sleeve's bottom edge, nudged a hair away from the key light */
    shSleeve.position.set(sx + M.SW * .012, fy, -M.ST * .08 + (M.sg ? M.sg.position.z : 0)); shSleeve.rotation.z = M.sg ? M.sg.rotation.y : 0; shSleeve.scale.set(shSleeve.userData.w, shSleeve.userData.d, 1);
    shSleeve.material.opacity = Math.min(1, .55 * sh);
    /* the cassette: its own footprint, darker and tighter the closer its lowest edge is to the floor, and only once it is out of the sleeve */
    const p = M.piv.position, rz = M.piv.rotation.z, c = Math.abs(Math.cos(rz)), s = Math.abs(Math.sin(rz));
    const low = p.y - (c * M.CH + s * M.CW) / 2, gap = Math.max(0, low - fy), clear = smooth(.25, .7, (p.x - M.home.x - sx) / M.SW);
    const spread = 1 + Math.max(0, gap - up) / (M.SH * 1.2), wide = (c * M.CW + s * M.CH) / M.CW;
    shTape.position.set(p.x + M.SW * .01, fy + M.ST * .005, p.z - M.ST * .05); shTape.scale.set(shTape.userData.w * wide * spread, shTape.userData.d * spread, 1);
    shTape.material.opacity = shSleeve.material.opacity * clear;   /* its own shadow on the pile's floor, as dark as the sleeve's (Eli: same value); only wider the higher it rides */
  }
  const YAW = .2;
  let M = null, cur = null, out = false, want = null, busy = null, anims = [], dirty = true, raf = 0, failed = false;
  let px = 0, py = 0, vh = .5, mode = 'side', last = 0;
  const motion = opts.motion !== false;

  const restAt = () => { const n = k => { const v = parseFloat(opts.cssv(k)); return isNaN(v) ? null : v; }; return { x: n('--cas-rest-x'), y: n('--cas-rest-y') }; };
  const pathFor = m => cassettePath(m, M, restAt());
  /* the tuning panel moved the cassette's rest spot: refit and, if it's out and still, put it there */
  const onTune = () => { readLight(opts.cssv); if (pile.t && pile.tapes.length && pile.key !== pileKey()) { const t = pile.t; pileClear(false); pileBuild(t, 0, true); } if (P && P.lit) P.lit(); if (pile.shadow && M) { pileShadowShape(pile.shadow); pile.shadow.material.opacity = pileShadowAmt(pile.shadow.userData.k); if (P) P.dirty = true; } if (!M) return; M.lit(); fit(); if (sC) { sC = pathFor(mode); pose(pathAt(sC, Math.min(1, Math.max(0, su)))); } };
  addEventListener('ar-tune', onTune);
  let sMax = Infinity;   /* how far left the sleeve may drift before it would leave the canvas (set in fit) */
  function pose(p) {
    const sx = Math.max(p.sx || 0, -sMax); if (M.sg) M.sg.position.x = sx;
    M.piv.position.set(M.home.x + (p.x || 0) + sx, M.home.y + (p.y || 0), M.home.z + (p.z || 0)); M.piv.rotation.set(0, p.ry || 0, p.rz || 0); dirty = true;
  }
  let shift = 0, yoff = 0; const tapeShift = () => { const v = parseFloat(opts.cssv('--tape-shift')); return isNaN(v) ? .45 : v; };
  /* the sleeve and cassette moved together as one (--tape-group-x / -y, in sleeve widths and heights; right and up are positive) */
  const grp = n => { const v = parseFloat(opts.cssv(n)); return isNaN(v) ? 0 : v; };
  let flying = false;
  function fit() {
    if (!M || flying) return; const w = stage.clientWidth || 300, h = stage.clientHeight || 300;
    cam.aspect = w / h; cam.clearViewOffset();
    const keep = { s: M.sg ? M.sg.position.x : 0, p: M.piv.position.clone(), r: M.piv.rotation.clone(), y: rig.rotation.y, x: rig.rotation.x, ry: rig.position.y, sr: M.sg.rotation.clone(), sz: M.sg.position.z };
    M.sg.rotation.set(0, 0, 0); M.sg.position.z = 0;   /* framed with the sleeve facing front, however it's turned right now */
    rig.rotation.set(0, YAW, 0); rig.position.y = 0; pose(pathAt(pathFor(mode), 1)); rig.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(rig), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    const tf = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), d = Math.max(s.y / 2 / tf, s.x / 2 / (tf * cam.aspect)) * 1.12 + s.z / 2;
    cam.position.set(c.x, c.y, c.z + d); cam.lookAt(c); vh = 2 * tf * d * 1.05;
    /* on wide screens the resting tape sits right of centre (--tape-shift, in sleeve widths) to leave the season pile room,
       and the canvas runs past the stage on the right (--t3d-ext) far enough for the cassette's swing over the details text */
    ext = 0; shift = 0; yoff = 0;
    { const ppu0 = h / (2 * tf * d); yoff = Math.round(M.SH * ppu0 * grp('--tape-group-y')); shift = Math.round(M.SW * ppu0 * grp('--tape-group-x')); }
    if (!(typeof matchMedia === 'function' && matchMedia('(max-width:760px)').matches)) {
      const ppu = h / (2 * tf * d), sr = stage.getBoundingClientRect(), box = stage.closest && stage.closest('.dscroll');
      const room = box ? box.getBoundingClientRect().right - sr.right - 8 : w * .6;
      shift = Math.round(M.SW * ppu * (Math.max(0, tapeShift()) + grp('--tape-group-x')));
      const pth = pathFor(mode); let far = 0;
      for (let i = 0; i <= 40; i++) { const q = pathAt(pth, i / 40); far = Math.max(far, M.home.x + (q.x || 0) + (M.CW || M.SW) * .6); }
      const need = w / 2 + shift + (far - c.x) * ppu * 1.15 - w;
      ext = Math.max(0, Math.round(Math.min(room, need, w * 1.4)));
    }
    /* the canvas also runs a little past the stage on the left (--t3d-extl), so the sleeve's shadow is never cut off there
       when the sleeve drifts left; the sleeve's drift is the same as before unless there is no room for its shadow */
    { const ppu = h / (2 * tf * d), sr = stage.getBoundingClientRect(), box = stage.closest && stage.closest('.dwrap');
      const padPx = shPad() * ppu * 1.25 + 6, roomL = box ? Math.max(0, sr.left - box.getBoundingClientRect().left - 2) : padPx;
      extl = Math.round(Math.min(roomL, padPx + 16));
      const edge = w / 2 + shift + (b.min.x - c.x) * ppu;   /* left edge of the resting sleeve, px from the stage's left */
      sMax = Math.max(0, Math.min(edge - 12, edge + extl - padPx) / ppu); }   /* room left of the resting sleeve, in model units */
    stage.style.setProperty('--t3d-extl', extl + 'px');
    stage.style.setProperty('--t3d-ext', ext + 'px'); stage.style.setProperty('--t3d-shift', shift + 'px'); stage.style.setProperty('--t3d-yoff', yoff + 'px');
    r.setSize(w + ext + extl, h, false);
    if (ext || extl || shift || yoff) cam.setViewOffset(w, h, -shift - extl, yoff, w + ext + extl, h); cam.updateProjectionMatrix();
    M.piv.position.copy(keep.p); M.piv.rotation.copy(keep.r); if (M.sg) M.sg.position.x = keep.s; M.sg.rotation.copy(keep.sr); M.sg.position.z = keep.sz; rig.rotation.set(keep.x, keep.y, 0); rig.position.y = keep.ry; dirty = true;
    pileFit();
  }
  function tween(dur, step, o = {}) {
    return new Promise(res => {
      if (!motion || o.instant || dur <= 0) { step(1); res(); return; }
      anims.push({ start: performance.now() + (o.delay || 0), dur, step, res, alive: o.alive || (() => true) });
    });
  }
  const stale = () => !!(want && cur && want.t.id !== cur.id);
  function setMode() { mode = (opts.cssv('--tape-reveal') || '') === 'upright' ? 'upright' : 'side'; fit(); }
  /* ---------- the slide in and out: one critically damped spring on the curve's progress (0 in, 1 out), stepped in the frame
     loop. A new click retargets it from wherever it is and however fast it is moving, so a click mid-slide turns it round
     smoothly instead of jumping to the start of another move. Settles in about --reveal-3d out and --tuck-3d back in. ---------- */
  let su = 0, sv = 0, sGoal = 0, sW = 4, sAt = 0, sC = null, sWait = [];
  const sEnd = () => { const w = sWait; sWait = []; w.forEach(f => f()); };
  function slideTo(goal, dur, o = {}) {
    const m = (opts.cssv('--tape-reveal') || '') === 'upright' ? 'upright' : 'side'; if (m !== mode) setMode();   /* no refit on every click */
    sC = pathFor(mode); sGoal = goal; sW = 6.6 / Math.max(.05, dur / 1000);
    if (!motion || o.instant) { su = goal; sv = 0; pose(pathAt(sC, su)); sEnd(); return Promise.resolve(); }
    sAt = performance.now() + (o.delay || 0);
    return new Promise(res => sWait.push(res));
  }
  function slideStep(now, dt) {
    if (!sC || (su === sGoal && sv === 0) || now < sAt) return;
    if (stale()) { sv = 0; sGoal = su; sEnd(); return; }
    const x0 = su - sGoal, c = sv + sW * x0, e = Math.exp(-sW * dt);
    su = sGoal + (x0 + c * dt) * e; sv = (sv - sW * c * dt) * e;
    if (Math.abs(su - sGoal) < 2e-4 && Math.abs(sv) < 2e-3) { su = sGoal; sv = 0; }
    pose(pathAt(sC, Math.min(1, Math.max(0, su))));
    if (sWait.length && Math.abs(su - sGoal) < .004) sEnd();
  }
  function slideReset() { su = sv = sGoal = 0; sC = null; sEnd(); }
  function reveal(instant, delay) {
    spinSnap(); out = true;
    return slideTo(1, opts.ms('--reveal-3d', 1700), { instant, delay: delay || 0 })
      .then(() => { if (out && !stale()) spinUp(); });
  }
  /* where the sleeve's front sits on screen with the cassette inside, for the fly-forward to land on.
     Measured face-on (no yaw); yaw, depth and the camera's perspective come back so a CSS box can match it. */
  function landInfo() {
    if (!M) return null;
    spinSnap(); setMode(); pose({}); rig.position.y = 0;
    /* snap the resting turn now, so the tape the flyer hands off to is already at the angle it lands at */
    const ky = motion ? YAW + px * .14 : YAW, kx = motion ? py * .07 : 0; rig.rotation.set(0, 0, 0); rig.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(M.sleeve), z = b.max.z;
    const a = new THREE.Vector3(b.min.x, b.max.y, z).project(cam), c = new THREE.Vector3(b.max.x, b.min.y, z).project(cam);
    rig.rotation.set(kx, ky, 0); rig.updateMatrixWorld(true); shadows(); r.render(scene, cam); shade2d(); dirty = false; cv.classList.remove('cold');
    const cr = cv.getBoundingClientRect(), X = v => cr.left + (v.x + 1) / 2 * cr.width, Y = v => cr.top + (1 - v.y) / 2 * cr.height;
    return { left: X(a), top: Y(a), width: X(c) - X(a), height: Y(c) - Y(a), yaw: rig.rotation.y * 180 / Math.PI, depth: M.ST / M.SW,
      perspective: cr.height / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), originX: cr.left + (cr.width - ext) / 2 + shift, originY: cr.top + cr.height / 2 };
  }
  function tuck() { spinSnap(); out = false; spinDown(); return slideTo(0, opts.ms('--tuck-3d', 900)); }
  /* ---------- drag to spin (from the spin mock, Dec 18). Drag sideways turns the sleeve, up and down leans it a little;
     let go and a spring settles it on the nearer face, front or back (Eli, Dec 18; --spin-rest-side: 0 brings it back to the front). Values: --spin-deg-per-px,
     --spin-stiffness, --spin-damping (1 = no overshoot), --spin-throw (how much of the flick carries), --spin-tilt-max (deg).
     Only the sleeve turns (Eli, Dec 18: "the spin should only affect the sleeve"). With the cassette inside, it goes round
     with the sleeve it's in; with the cassette out, the cassette stays where it is and the sleeve comes forward just enough
     to clear it while it turns. A click on a turned sleeve turns it back to the front first, then slides the cassette. ---------- */
  const TAU = Math.PI * 2, RAD = Math.PI / 180;
  const SP = { y: 0, v: 0, x: 0, vx: 0, goal: 0, drag: false, id: null, sx: 0, sy: 0, lx: 0, ly: 0, lt: 0, vel: 0, moved: 0, quiet: false, then: null, pend: false };
  const snum = (k, d) => { const v = parseFloat(opts.cssv(k)); return isNaN(v) ? d : v; };
  const spring = () => { const k = Math.max(1, snum('--spin-stiffness', 90)), z = Math.max(.05, snum('--spin-damping', .7)); return { k, c: 2 * z * Math.sqrt(k) }; };
  const spinStill = () => !SP.drag && SP.y === SP.goal && SP.v === 0 && SP.x === 0 && SP.vx === 0;
  const spinFront = () => spinStill() && SP.y === 0;
  const sliding = () => su !== sGoal || sv !== 0;
  /* the slide's spring has a long soft tail, so "in" and "out" don't wait for it to stop dead: in = all but home, out = well clear of the sleeve */
  const inside = () => !out && sGoal === 0 && su < .02, clearOut = () => out && sGoal === 1 && su > .85, canSpin = () => inside() || clearOut();
  function spinStep(dt) {
    if (SP.pend && !SP.drag && canSpin() && !anims.length) { SP.pend = false; flipNow(); }   /* a Flip pressed mid-slide waits for the slide */
    if (SP.drag || dt <= 0) return;
    if (!spinStill()) {
      const { k, c } = spring(), n = Math.max(1, Math.ceil(dt / .004)), h = dt / n;
      for (let i = 0; i < n; i++) { SP.v += (-k * (SP.y - SP.goal) - c * SP.v) * h; SP.y += SP.v * h; SP.vx += (-k * SP.x - c * SP.vx) * h; SP.x += SP.vx * h; }
      if (Math.abs(SP.y - SP.goal) < 1e-4 && Math.abs(SP.v) < 1e-3) { SP.y = SP.goal; SP.v = 0; const w = Math.round(SP.goal / TAU) * TAU; SP.y -= w; SP.goal -= w; }
      if (Math.abs(SP.x) < 1e-4 && Math.abs(SP.vx) < 1e-3) { SP.x = SP.vx = 0; }
    }
    if (SP.then && spinFront()) { const f = SP.then; SP.then = null; f(); }
  }
  function settle() {
    const { c } = spring(), proj = SP.y + SP.v / c, step = snum('--spin-rest-side', 1) >= .5 ? Math.PI : TAU;
    SP.goal = Math.round(proj / step) * step;
  }
  function spinTo(a) { SP.goal = a + Math.round((SP.y - a) / TAU) * TAU; }
  /* the Flip and Eject keys under the tape (Eli, Dec 18: icon only, at the bottom of the tape's column). Flip turns the
     sleeve to its other face; Eject slides the cassette out or back, and has nowhere to go while the back is showing */
  const backShowing = () => Math.cos(SP.drag ? SP.y : SP.goal) < 0;
  const keysBusy = () => !M || !cur || flying || anims.length > 0 || SP.drag;
  function flipNow() {
    SP.then = null; spinTo(Math.round(SP.goal / Math.PI) * Math.PI + Math.PI);
    if (!motion) { const w = Math.round(SP.goal / TAU) * TAU; SP.goal -= w; SP.y = SP.goal; SP.v = SP.x = SP.vx = 0; applySpin(); dirty = true; }
  }
  function flipKey() { if (keysBusy()) return; if (canSpin()) flipNow(); else SP.pend = true; }
  function ejectKey() {
    if (keysBusy() || backShowing()) return;
    SP.pend = false;
    const go = () => { if (!M || !cur || flying || anims.length) return; out ? tuck() : reveal(); };
    if (spinFront()) go(); else { spinTo(0); SP.then = go; }
  }
  let keySig = '';
  function keyState() { return { flip: !keysBusy(), eject: !keysBusy() && !backShowing(), out: !!out, back: backShowing() }; }
  function keysTell() { if (!opts.onKeys) return; const k = keyState(), sig = [k.flip, k.eject, k.out, k.back].join(); if (sig !== keySig) { keySig = sig; opts.onKeys(k); } }
  /* straight back to the front, no motion: a new tape, the flight, or a slide the app starts itself */
  function spinSnap() { if (SP.drag) { SP.drag = false; hit.classList.remove('grab'); } SP.then = null; SP.pend = false; if (SP.y || SP.x || SP.v || SP.vx || SP.goal) { SP.y = SP.goal = SP.v = SP.x = SP.vx = 0; applySpin(); } }
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3();
  const corners = (cx, cy, cz, hw, hh, hd, q, o) => { for (const a of [-1, 1]) for (const b of [-1, 1]) for (const d of [-1, 1]) { _v.set(a * hw, b * hh, d * hd).applyQuaternion(q); o.x0 = Math.min(o.x0, cx + _v.x); o.x1 = Math.max(o.x1, cx + _v.x); o.y0 = Math.min(o.y0, cy + _v.y); o.y1 = Math.max(o.y1, cy + _v.y); o.z0 = Math.min(o.z0, cz + _v.z); o.z1 = Math.max(o.z1, cz + _v.z); } return o; };
  const bnds = () => ({ x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity });
  const _qc = new THREE.Quaternion();
  function applySpin() {
    if (!M || !M.sg) return;
    const sg = M.sg; _e.set(SP.x, SP.y, 0); _q.setFromEuler(_e);
    let z = 0;
    if (inside()) {
      /* cassette inside: it turns with the sleeve, about the sleeve's middle */
      _v.copy(M.home).sub(sg.position).applyQuaternion(_q).add(sg.position);
      if (!M.piv.position.equals(_v) || !M.piv.quaternion.equals(_q)) { M.piv.position.copy(_v); M.piv.quaternion.copy(_q); dirty = true; }
    } else if (SP.y || SP.x) {
      /* cassette out: it stays put; the turning sleeve comes forward just enough to clear it (boxes in the tape's own frame) */
      const sb = corners(sg.position.x, sg.position.y, 0, M.SW / 2, M.SH / 2, M.ST / 2, _q, bnds());
      const p = M.piv.position; _qc.setFromEuler(M.piv.rotation);
      const cb = corners(p.x, p.y, p.z, M.CW / 2, M.CH / 2, M.CT / 2, _qc, bnds());
      if (sb.x0 < cb.x1 && cb.x0 < sb.x1 && sb.y0 < cb.y1 && cb.y0 < sb.y1) z = Math.max(0, cb.z1 + M.ST * .15 - sb.z0);
    }
    if (sg.rotation.x !== SP.x || sg.rotation.y !== SP.y || sg.position.z !== z) { sg.rotation.set(SP.x, SP.y, 0); sg.position.z = z; dirty = true; }
  }
  /* reels: once the tape is out they start slowly, come up to an easy steady turn, and wind down when it goes back in */
  let reelW = 0, reelGoal = 0, reelRamp = 1, reelSpeed = .18;
  function spinUp() { if (!M || !M.reels || !motion) return; reelGoal = 1; reelRamp = Math.max(.2, opts.ms('--reel-spinup', 1800) / 1000); reelSpeed = parseFloat(opts.cssv('--reel-speed')) || .18; }
  function spinDown() { reelGoal = 0; reelRamp = .45; }


  /* ---------- seasons: the extra tapes lie in a pile off the left edge of the screen, half on and half off, at the same
     scale as the big tape (same camera, set a little further back). They build up one at a time, bottom first, once the
     cassette starts sliding out, and slide away to the left when you move to another show. Drawn on a second canvas behind
     the big tape so the pile can reach past the stage to the screen edge. opts.pileShape(t) says how many and how askew. ---------- */
  const LAY = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(  /* standing sleeve -> lying flat, spine to camera, title reading left to right */
    new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)));
  const AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
  const slideIn = cubicBezier(.22, .61, .36, 1);   /* season tapes: quick start, long glide to a stop */
  const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-width:760px)').matches;
  let P = null; const pile = { id: null, tapes: [], shadow: null, t: null, art: null, key: '' };
  const pileKey = () => opts.cssv ? ['--pile-variety', '--pile-flips'].map(k => opts.cssv(k)).join() : '';   /* the Tune variety sliders rebuild the stack */
  function pileGL() {
    if (P !== null) return P;
    try {
      const c = document.createElement('canvas'); c.className = 't3d-pile'; c.setAttribute('aria-hidden', 'true'); stage.prepend(c);
      const pr = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true });
      pr.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); pr.outputEncoding = THREE.sRGBEncoding; pr.toneMapping = THREE.ACESFilmicToneMapping; pr.toneMappingExposure = 1.05;
      const ps = new THREE.Scene(), g = new THREE.PMREMGenerator(pr); ps.environment = g.fromScene(new RoomEnvironment(), .04).texture; g.dispose();
      const pk = key.clone(), pk2 = rim.clone(); ps.add(pk, pk2);
      P = { c, r: pr, scene: ps, cam: new THREE.PerspectiveCamera(22, 1, .01, 10), nx: -1, spot: null, dirty: true };
      P.lit = lightRig(pr, pk, pk2, ps, () => { P.dirty = true; }); P.lit();
    } catch (e) { console.info('season pile off:', e.message); P = false; }
    return P;
  }
  /* the pile's camera is the big tape's camera, widened to the left so it reaches the screen edge */
  function pileFit() {
    if (!P || !M) return;
    const sw = stage.clientWidth || 300, sh = stage.clientHeight || 300, sr = stage.getBoundingClientRect();
    const box = stage.closest && (stage.closest('.dscroll') || stage.closest('.layer')), edge = box ? box.getBoundingClientRect().left : 0;
    const off = Math.min(0, Math.round(edge - sr.left)), w = Math.max(1, sw - off);
    Object.assign(P.c.style, { left: off + 'px', width: w + 'px', height: sh + 'px' });
    P.r.setSize(w, sh, false);
    const C = P.cam; C.fov = cam.fov; C.aspect = cam.aspect; C.near = cam.near; C.far = cam.far; C.position.copy(cam.position); C.quaternion.copy(cam.quaternion);
    C.setViewOffset(sw, sh, off, 0, w, sh); C.updateProjectionMatrix();
    P.nx = -1 + 2 * off / sw;
    const o = pileSpot(); if (P.spot) { const dx = o.x - P.spot.x; for (const T of pile.tapes) { T.end.x += dx; T.g.position.x += dx; } if (pile.shadow) pile.shadow.position.x += dx; }
    P.spot = o; P.dirty = true;
  }
  /* middle of the pile: on the big tape's floor, a little behind it, centred on the screen's left edge */
  function pileSpot() {
    const z = -M.SW * .5 - M.ST * 1.4, tf = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    return { x: cam.position.x + P.nx * (cam.position.z - z) * tf * cam.aspect, y: -M.SH / 2, z };
  }
  /* a pile tape's sleeve: the big tape's sleeve (cover, spine art, title), with this tape's own season in the count window.
     Painted again whenever the big sleeve is (Eli, Dec 17: the real cover and banner load after the pile is built, and the
     pile kept the drawn stand-in) */
  /* each season tape gets its own look, seeded by the show and the season so a stack looks the same every visit (Eli,
     Dec 17 call: "create variety in the tapes... not 100% different... somewhat different"): a light tint of one of the
     show's colours over the sleeve, a little lighter or darker, the spine's art strip from the cover or the banner at its
     own pan, zoom or mirror, now and then a cream or cyan stripe, and some lie upside down. How far it goes: --pile-variety
     (0 = all alike), how many flip: --pile-flips (Tune) */
  function pileSkin(c, j, s = {}) {
    const S = c.width, x = c.getContext('2d'), V = s.v || 0, A = pile.art, t = A && A.t;
    x.drawImage(M.slvC, 0, 0, S, S);
    const pal = (t && t.art && t.art.palette) || [];
    if (V > 0 && pal.length) {
      x.save(); x.globalCompositeOperation = 'color'; x.globalAlpha = Math.min(.4, .16 * V); x.fillStyle = pal[Math.floor((s.tint || 0) * pal.length) % pal.length]; x.fillRect(0, 0, S, S); x.restore();
      const sd = (s.shade || 0) * Math.min(1, V); if (sd) { x.save(); x.fillStyle = sd > 0 ? `rgba(255,248,236,${(sd * .1).toFixed(3)})` : `rgba(8,7,10,${(-sd * .18).toFixed(3)})`; x.fillRect(0, 0, S, S); x.restore(); }
    }
    /* this tape's own season in the count window: SEASON over a cream sticker with the number. On a flipped tape it's
       painted turned round at the head end, so it still sits at the same end, the same way up, as the rest (Eli, Dec 17) */
    const num = String(pileSeason(j, (pile.shape || []).length, pile.t && pile.t.seasons)), count = (x2, sx, sw, by, bh) => stickerCount(x2, sx, sw, by, bh, 'SEASON', num);
    const [sx, sy, sw, sh] = R(UV.sleeveSpine, S), k = Math.min(1, V);
    if (t && (V > 0 || s.flip)) {
      const art = s.alt > .5 ? (A.cov || A.ban) : (A.ban || A.cov), stripes = ['#e8442e', '#e8442e', '#efe6d2', '#9adfe2'];
      paintSpine(x, art, t, sx, sy, sw, sh, { flip: !!s.flip, count, pan: (s.pan || 0) * k, zoom: 1 + .5 * k * Math.abs(s.pan || 0), mirror: V > .3 && s.mirror,
        stripe: V >= .5 ? stripes[Math.floor((s.stripe || 0) * stripes.length) % stripes.length] : '#e8442e', shade: (s.shade || 0) * k * .8 });
      return;
    }
    const m = sw * .1, by = sy + sh * .79, bh = sh * .18;   /* no variety and the right way up: the big tape's spine with this tape's count */
    x.save(); x.fillStyle = '#08070a'; x.fillRect(sx + m, by, sw - 2 * m, bh); count(x, sx, sw, by, bh); x.restore();
  }
  function pileRepaint() {
    if (!P || !pile.tapes.length) return;
    pile.tapes.forEach(T => { pileSkin(T.c, T.j, T.s); T.tx.needsUpdate = true; }); P.dirty = true;
  }
  function pileTape(j, s) {
    const c = document.createElement('canvas'); c.width = c.height = 1024; pileSkin(c, j, s);
    const tx = new THREE.CanvasTexture(c); tx.flipY = false; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.encoding = THREE.sRGBEncoding; tx.anisotropy = P.r.capabilities.getMaxAnisotropy();
    const mat = M.mats[0].clone(); mat.map = tx;
    const root = M.gltf.scene.clone(true), model = new THREE.Group(); model.add(root); model.rotation.z = Math.PI / 2; model.position.copy(M.off);
    root.traverse(o => { if (!o.isMesh) return; if (o.name === 'Sleeve') o.material = mat; else if (o.name === 'CaseBody') o.material = M.mats[1]; else if (o.name === 'Glass' && M.mats[2]) o.material = M.mats[2]; });
    const g = new THREE.Group(); g.add(model); return { g, mat, tx, c, j, s, end: null };
  }
  /* the pile's shadow: the same crisp contact shadow as the big tape's, the footprint of a tape lying flat (a touch
     larger for the stack's shuffle), and as dark as the sleeve's once every tape has landed */
  function pileShadow() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = -1; m.userData.k = 0; pileShadowShape(m); return m;
  }
  function pileShadowShape(m) {
    const pad = M.SW * .075 * Math.max(.3, LIGHT.soft), hw = M.SH * .54, hd = M.SW * .56, key = [hw, hd, pad].map(v => v.toFixed(4)).join();
    if (m.userData.key === key) return; m.userData.key = key;
    if (m.material.map) m.material.map.dispose(); m.material.map = footTex(hw, hd, pad, Math.min(hw, hd) * .2); m.material.needsUpdate = true;
    m.scale.set(2 * (hw + pad), 2 * (hd + pad), 1);
  }
  /* lights on, the pile's shadow is lighter (Eli, Dec 17 call: "a little overwhelming" in light mode): --pile-shadow-day in Tune */
  const dayK = () => { if (typeof document === 'undefined' || document.body.classList.contains('lights-off')) return 1; const v = parseFloat(opts.cssv ? opts.cssv('--pile-shadow-day') : ''); return isNaN(v) ? .4 : v; };
  const pileShadowAmt = k => Math.min(1, .55 * LIGHT.shadow * (1 - Math.min(.6, lift() / M.SH * 1.1))) * k * dayK();   /* the same darkness as the big tape's shadow (Eli: one value) */
  function pileBuild(t, delay, instant) {
    if (pile.id === t.id && pile.tapes.length) return;
    pileClear(false); pile.id = t.id; pile.t = t; pile.key = pileKey();
    const shape = opts.pileShape ? opts.pileShape(t) : []; pile.shape = shape;
    if (!shape.length || !M || narrow() || !pileGL()) return;
    pileFit(); const o = P.spot, stag = opts.ms('--pile-stagger', 170), dur = opts.ms('--pile-drop', 760);
    if (!pile.shadow) { pile.shadow = pileShadow(); P.scene.add(pile.shadow); }
    /* the shadow is there the whole time (Eli, Dec 17 call: it used to switch on as the tapes landed, like a light): full
       strength from the start, riding in under the bottom tape as it slides and staying put under the stack */
    pileShadowShape(pile.shadow); pile.shadow.position.set(o.x, o.y + M.ST * .01, o.z); pile.shadow.userData.k = 1; pile.shadow.material.opacity = pileShadowAmt(1);
    let y = o.y, landed = 0;
    shape.forEach((s, j) => {
      const T = pileTape(j, s);
      /* some lie upside down (turned end over end, spine still to the camera: Eli, Dec 17 call, "bring them back"); their
         count is painted turned round at the other end, so every count still sits at the same end the same way up */
      const q = new THREE.Quaternion().setFromAxisAngle(AY, THREE.MathUtils.degToRad(s.yaw || 0));
      if (s.flip) q.multiply(new THREE.Quaternion().setFromAxisAngle(AZ, Math.PI));
      T.end = { x: o.x + (s.dx || 0) * M.SH, y: y + M.ST / 2, z: o.z + (s.dz || 0) * M.SW, q: q.multiply(LAY) };
      y += M.ST * 1.01;
      pile.tapes.push(T); P.scene.add(T.g); P.lit();
      /* slides in flat from off the left edge at its own height (no drop onto the others) and eases to a stop in its
         spot; the little extra turn it carries settles out as it stops */
      const place = f => {
        const e = slideIn(f), E = T.end, k = 1 - e;
        T.g.position.set(E.x - M.SH * 1.25 * k, E.y, E.z + M.SW * .04 * k); T.g.quaternion.copy(E.q); T.g.rotateOnWorldAxis(AY, k * .22); P.dirty = true;
        if (j === 0 && pile.shadow) { pile.shadow.position.x = o.x - M.SH * 1.25 * k; pile.shadow.position.z = o.z + M.SW * .04 * k; }
      };
      place(instant || !motion ? 1 : 0);
      tween(dur, place, { instant, delay: delay + j * stag, alive: () => pile.tapes.includes(T) }).then(() => {
        if (!pile.tapes.includes(T)) return; landed++; P.dirty = true;
      });
    });
  }
  function pileClear(animate) {
    const old = pile.tapes; pile.tapes = []; pile.id = null;
    if (!P || !old.length) return;
    if (pile.shadow) { pile.shadow.userData.k = 0; pile.shadow.material.opacity = 0; }
    const gone = T => { P.scene.remove(T.g); T.mat.dispose(); T.tx.dispose(); P.dirty = true; };
    if (!animate || !motion) { old.forEach(gone); return; }
    const d = opts.ms('--pile-out', 380);
    old.forEach((T, j) => { const x0 = T.g.position.x;
      tween(d, f => { T.g.position.x = x0 - M.SH * 1.3 * easeIn(f); P.dirty = true; }, { delay: (old.length - 1 - j) * 40 }).then(() => gone(T)); });
  }

  function paint(t) {
    const A = opts.art(t);
    let cov = A.cover, ban = A.banner;   /* the sleeve's spine carries a strip of the banner, so either picture arriving repaints it */
    const PA = pile.art = { t, cov, ban };   /* the season tapes' spines draw from the same two pictures */
    paintSleeve(M.slvC, M.I.slv.color, cov, t, ban, opts.back, 1); paintLabel(M.casC, M.I.cas.color, ban, t);
    M.slvT.needsUpdate = M.casT.needsUpdate = true; dirty = true;
    hit.setAttribute('aria-label', `${t.title}: slide the tape in or out. Drag, or use the left and right arrow keys, to turn the box round`);
    /* real cover and banner images replace the drawn stand-ins if the image host allows it */
    const swap = (url, fn) => url && (A.load ? A.load(url) : loadImg(url, true)).then(im => { if (cur && cur.id === t.id) { fn(im); dirty = true; } }).catch(() => {});
    swap(A.coverUrl, im => { cov = PA.cov = im; paintSleeve(M.slvC, M.I.slv.color, cov, t, ban, opts.back, 1); M.slvT.needsUpdate = true; if (pile.id === t.id) pileRepaint(); });
    swap(A.bannerUrl, im => { ban = PA.ban = im; paintLabel(M.casC, M.I.cas.color, im, t); M.casT.needsUpdate = true; paintSleeve(M.slvC, M.I.slv.color, cov, t, ban, opts.back, 1); M.slvT.needsUpdate = true; if (pile.id === t.id) pileRepaint(); });
  }
  async function run() {
    while (want) {
      if (!M) { await ready; if (failed || !M) { busy = null; return; } }
      const { t, dir, o } = want; want = null;
      /* back to the tape that's already loaded (Eli, Dec 17: scroll on until the tape left, flick back, and the slot sat empty):
         if it's part way off screen, bring it home from wherever it is, put its season stack back, then reveal as usual */
      if (cur && cur.id === t.id) {
        const y0 = rig.position.y;
        if (Math.abs(y0) > 1e-4) {
          if (o.instant) { rig.position.y = 0; dirty = true; }
          else await tween(opts.ms('--swap-in', 520) * Math.min(1, Math.abs(y0) / vh + .25), f => { rig.position.y = y0 * (1 - easeOut(f)); dirty = true; });
          if (want) continue;
        }
        if (pile.id !== t.id) pileBuild(t, o.instant ? 0 : opts.ms('--pile-lead', 250), o.instant);
        if (!out) await reveal(o.instant); continue;
      }
      if (cur) pileClear(!o.instant);
      if (cur && !o.instant) await tween(opts.ms('--swap-out', 360), f => { rig.position.y = -dir * vh * easeIn(f); dirty = true; });
      if (want) continue;
      const land = !o.instant && !!o.gate; /* fly-forward: the tape arrives by air, so no slide-in; wait for the landing */
      spinSnap(); cur = t; out = false; reelW = reelGoal = 0; slideReset(); paint(t); pose({}); rig.position.y = o.instant || land ? 0 : dir * vh;
      if (!o.instant && !land) await tween(opts.ms('--swap-in', 520), f => { rig.position.y = dir * vh * (1 - easeOut(f)); dirty = true; });
      if (want) continue;
      if (land) { if (o.onRest) o.onRest(landInfo()); await o.gate; if (want) continue; }
      const dl = land ? opts.ms('--fly-reveal-delay', 120) : opts.ms('--reveal-delay', 350);
      pileBuild(t, o.instant ? 0 : dl + opts.ms('--pile-lead', 250), o.instant);
      await reveal(o.instant, dl);
    }
    if (cur && Math.abs(rig.position.y) > 1e-4) { rig.position.y = 0; dirty = true; }   /* never end a run with the slot empty */
    busy = null;
  }

  const ready = preloadTape3D(opts.base, opts.sleeve).then(a => {
    if (!stage.isConnected) return;
    const root = a.gltf.scene.clone(true), model = new THREE.Group(); model.add(root);
    model.rotation.z = Math.PI / 2; /* stands the sleeve up so its front art reads upright; the open side ends up on the right */
    rig.add(model); rig.updateMatrixWorld(true);
    const sleeve = root.getObjectByName('Sleeve'), vhs = root.getObjectByName('VHS'), body = root.getObjectByName('CaseBody'), glass = root.getObjectByName('Glass');
    if (!sleeve || !vhs || !body) throw new Error('model is missing Sleeve, VHS or CaseBody');
    const sb = new THREE.Box3().setFromObject(sleeve); model.position.sub(sb.getCenter(new THREE.Vector3())); rig.updateMatrixWorld(true);
    const ss = new THREE.Box3().setFromObject(sleeve).getSize(new THREE.Vector3());
    const home = new THREE.Box3().setFromObject(vhs).getCenter(new THREE.Vector3());
    const piv = new THREE.Group(); piv.position.copy(home); rig.add(piv); rig.updateMatrixWorld(true); piv.attach(vhs);
    const sg = new THREE.Group(); rig.add(sg); rig.updateMatrixWorld(true); sg.attach(sleeve);   /* lets the sleeve drift left while the cassette comes out */
    for (const m of [sleeve, body, glass]) if (m && m.geometry && !m.geometry.attributes.uv2) m.geometry.setAttribute('uv2', m.geometry.attributes.uv);
    const mk = () => { const c = document.createElement('canvas'); c.width = c.height = SHEET; const t = new THREE.CanvasTexture(c); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = r.capabilities.getMaxAnisotropy(); return [c, t]; };
    const [slvC, slvT] = mk(), [casC, casT] = mk(), T = a.T;
    sleeve.material = new THREE.MeshStandardMaterial({ map: slvT, normalMap: T.slvN, aoMap: T.slvO, roughnessMap: T.slvO, metalnessMap: T.slvO, roughness: 1, metalness: 1, side: THREE.DoubleSide, envMapIntensity: .8 });
    body.material = new THREE.MeshStandardMaterial({ map: casT, normalMap: T.casN, aoMap: T.casO, roughnessMap: T.casO, metalnessMap: T.casO, roughness: 1, metalness: 1, envMapIntensity: .7 });
    if (glass) glass.material = new THREE.MeshStandardMaterial({ map: T.glC, alphaMap: T.glA, roughnessMap: T.glR, normalMap: T.glN, roughness: 1, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.3 });
    /* two reels under the window; the supply reel holds most of the tape, so the take-up reel turns faster */
    const reels = [[-1, 3.55], [1, 2.15]].map(([side, pack]) => {
      const mat = new THREE.MeshStandardMaterial({ map: reelTexture(pack), roughness: .55, metalness: 0, transparent: true, envMapIntensity: .5 });
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(REEL.r, 64), mat); mesh.rotation.x = -Math.PI / 2;
      const spin = new THREE.Group(); spin.position.set(side * REEL.x, REEL.y, REEL.z); spin.add(mesh); vhs.add(spin);
      return { spin, mat, rate: 2.15 / pack };
    });
    const keepR = rig.rotation.clone(); rig.rotation.set(0, 0, 0); rig.updateMatrixWorld(true);
    const cs = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3()); rig.rotation.copy(keepR); rig.updateMatrixWorld(true);
    M = { CW: cs.x, CH: cs.y, CT: cs.z, reels, piv, sg, home, sleeve, gltf: a.gltf, off: model.position.clone(), SW: ss.x, SH: ss.y, ST: ss.z, I: a.I, slvC, slvT, casC, casT, mats: [sleeve.material, body.material, glass && glass.material] };
    M.lit = lightRig(r, key, rim, scene, () => { dirty = true; }); M.lit();
    note.remove(); fit();
  }).catch(e => { failed = true; console.warn('3D tape unavailable, using the flat tape:', e.message); destroy(); opts.onFail && opts.onFail(); });

  function frame(now) {
    if (!stage.isConnected) { destroy(); return; }
    raf = requestAnimationFrame(frame);
    keysTell();
    for (const a of [...anims]) {
      if (!a.alive()) { anims.splice(anims.indexOf(a), 1); a.res(); continue; }
      const f = (now - a.start) / a.dur; if (f < 0) continue;
      a.step(Math.min(1, f)); if (f >= 1) { anims.splice(anims.indexOf(a), 1); a.res(); }
    }
    if (motion && !flying) { const ty = YAW + px * .14, tx = py * .07, dy = ty - rig.rotation.y, dx = tx - rig.rotation.x;   /* holds still while the sleeve is being dragged */
      if (!SP.drag && Math.abs(dy) + Math.abs(dx) > 1e-4) { rig.rotation.y += dy * .08; rig.rotation.x += dx * .08; dirty = true; } }
    else if (rig.rotation.y !== YAW) { rig.rotation.y = YAW; dirty = true; }
    const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
    if (M && !flying) { slideStep(now, dt); spinStep(dt); applySpin(); }
    if (M && M.reels && (reelW > 0 || reelGoal > 0)) {
      /* ease toward the goal: slow to start (smooth ramp), then a steady turn of --reel-speed turns a second */
      const step = dt / reelRamp; reelW = reelGoal > reelW ? Math.min(reelGoal, reelW + step) : Math.max(reelGoal, reelW - step);
      const w = reelW * reelW * (3 - 2 * reelW) * reelSpeed * Math.PI * 2;
      for (const R of M.reels) R.spin.rotation.y -= w * R.rate * dt; dirty = true;
    }
    if (M && dirty) { shadows(); r.render(scene, cam); shade2d(); dirty = false; if (cv.classList.contains('cold')) requestAnimationFrame(() => cv.classList.remove('cold')); }
    if (P && P.dirty) { P.r.render(P.scene, P.cam); P.dirty = false; }
  }
  raf = requestAnimationFrame(frame);
  const ro = new ResizeObserver(() => fit()); ro.observe(stage);
  const cl1 = v => Math.max(-1, Math.min(1, v));   /* the hover twist never goes past what the stage's own edges give */
  stage.addEventListener('pointermove', e => { if (SP.drag) return; const b = stage.getBoundingClientRect(); px = cl1((e.clientX - b.left) / b.width * 2 - 1); py = cl1((e.clientY - b.top) / b.height * 2 - 1); });
  stage.addEventListener('pointerleave', () => { px = py = 0; });
  const toggle = () => {
    if (SP.quiet) { SP.quiet = false; return; }   /* that was a drag, not a click */
    if (!M || !cur || flying || anims.length) return;   /* anims: a tape swap or the flight; a slide in progress just turns round */
    const go = () => { if (!M || !cur || flying || anims.length) return; out ? tuck() : reveal(); };
    if (spinFront()) go(); else { spinTo(0); SP.then = go; }   /* turned round: face front first, then slide */
  };
  hit.onclick = toggle; hit.onkeydown = e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && M && cur && !flying && !anims.length && canSpin()) { e.preventDefault(); SP.then = null; spinTo(SP.goal + (e.key === 'ArrowLeft' ? -Math.PI : Math.PI)); }   /* keyboard: half a turn each press */
  };
  hit.addEventListener('pointerdown', e => {
    if (!M || !cur || flying || anims.length || !canSpin() || e.button > 0 || !motion) return;
    Object.assign(SP, { drag: true, id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, lt: performance.now(), vel: 0, moved: 0, v: 0, vx: 0, quiet: false, then: null });
    hit.classList.add('grab'); try { hit.setPointerCapture(e.pointerId); } catch (er) {}
    e.preventDefault();   /* no text selection or native drag, which can swallow the release */
  });
  hit.addEventListener('pointermove', e => {
    if (!SP.drag || e.pointerId !== SP.id) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) { endDrag(e); return; }   /* the button is already up: a release we never heard */
    const now = performance.now(), dx = e.clientX - SP.lx, dy = e.clientY - SP.ly, g = snum('--spin-deg-per-px', .5) * RAD, mx = snum('--spin-tilt-max', 20) * RAD;
    SP.y += dx * g; SP.x = Math.max(-mx, Math.min(mx, SP.x + dy * g * .5));
    SP.moved = Math.max(SP.moved, Math.hypot(e.clientX - SP.sx, e.clientY - SP.sy));
    SP.vel = SP.vel * .6 + dx * g / (Math.max(4, now - SP.lt) / 1000) * .4;
    SP.lx = e.clientX; SP.ly = e.clientY; SP.lt = now; SP.goal = SP.y; dirty = true;
  });
  /* Eli, Dec 18: "when I let go it thinks I'm still grabbing and follows the mouse". The drag now ends on any sign that the
     button is up: release on the tape or anywhere in the window, a cancel, lost capture, the window losing focus, or a move
     with no button held. */
  function endDrag(e) {
    if (!SP.drag || (e && e.pointerId != null && e.pointerId !== SP.id)) return;
    try { if (hit.hasPointerCapture && hit.hasPointerCapture(SP.id)) hit.releasePointerCapture(SP.id); } catch (er) {}
    SP.drag = false; hit.classList.remove('grab');
    if (performance.now() - SP.lt > 90) SP.vel = 0;   /* held still before letting go: no flick */
    SP.v = SP.vel * snum('--spin-throw', 1.3); settle();
    if (SP.moved > 5) { SP.quiet = true; setTimeout(() => { SP.quiet = false; }, 400); }   /* a drag is not a click: don't slide the tape too (only the click that ends this drag) */
  }
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) hit.addEventListener(k, endDrag);
  const winUp = e => endDrag(e), winBlur = () => endDrag(null);
  addEventListener('pointerup', winUp, true); addEventListener('pointercancel', winUp, true); addEventListener('blur', winBlur);
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!failed) { failed = true; destroy(); opts.onFail && opts.onFail(); } });

  function destroy() {
    cancelAnimationFrame(raf); ro.disconnect(); anims.forEach(a => a.res()); anims = []; sEnd();
    if (M) { M.slvT.dispose(); M.casT.dispose(); M.mats.forEach(m => m && m.dispose()); M.reels.forEach(r => { r.mat.map.dispose(); r.mat.dispose(); }); }
    if (P) { pileClear(false); if (pile.shadow) { pile.shadow.material.map.dispose(); pile.shadow.material.dispose(); pile.shadow.geometry.dispose(); } if (P.scene.environment) P.scene.environment.dispose(); P.r.dispose(); P.c.remove(); }
    [shSleeve, shTape].forEach(m => { if (m.material.map) m.material.map.dispose(); m.geometry.dispose(); m.material.dispose(); });
    if (sc) { sc.remove(); if (scroller) scroller.removeEventListener('scroll', onScroll); }
    removeEventListener('ar-tune', onTune); removeEventListener('pointerup', winUp, true); removeEventListener('pointercancel', winUp, true); removeEventListener('blur', winBlur);
    if (scene.environment) scene.environment.dispose(); r.dispose(); cv.remove(); hit.remove(); note.remove(); stage.style.removeProperty('--t3d-ext'); stage.style.removeProperty('--t3d-extl');
  }
  /* ---------- fly-forward with the real 3D tape: one object from the shelf to the stand, no stand-in, no hand-off.
     The canvas leaves the stage for the flight and covers the window (the camera's view offset keeps the stage's view
     where it was), the sleeve starts exactly over the clicked tile at its size and turn, lifts, arcs toward you while it
     spins, stops hard on its spot with a short recoil, and the canvas goes back into the stage. s: the tile on screen
     {cx, cy, h, ry, rx} (px, degrees). o: {spins, windup, ms, onLaunch, onImpact(rect), onLand}. ---------- */
  const D2R = Math.PI / 180, upE = cubicBezier(.3, .7, .4, 1), goE = cubicBezier(.42, 0, .88, .62);
  function fly3d(s, o = {}) {
    if (!M || failed || !motion || flying) return null;
    spinSnap(); setMode(); pose({}); rig.position.set(0, 0, 0); rig.scale.setScalar(1); rig.rotation.set(0, YAW, 0); rig.updateMatrixWorld(true);
    const cr = cv.getBoundingClientRect(), scr = v => { const q = v.clone().project(cam); return { x: cr.left + (q.x + 1) / 2 * cr.width, y: cr.top + (1 - q.y) / 2 * cr.height }; };
    const sb = new THREE.Box3().setFromObject(M.sleeve), rc = scr(sb.getCenter(new THREE.Vector3()));
    const top = scr(new THREE.Vector3(0, sb.max.y, sb.max.z)), bot = scr(new THREE.Vector3(0, sb.min.y, sb.max.z));
    const ppu = Math.abs(scr(new THREE.Vector3(M.SW, 0, 0)).x - scr(new THREE.Vector3(0, 0, 0)).x) / M.SW || 1;
    const restH = Math.abs(bot.y - top.y) || 1, restW = restH * M.SW / M.SH;
    const land = { left: rc.x - restW / 2, top: rc.y - restH / 2, width: restW, height: restH };
    /* lift the canvas out of the stage to cover the window */
    const w = stage.clientWidth || 300, h = stage.clientHeight || 300, sr = stage.getBoundingClientRect(), W = innerWidth, H = innerHeight, back = cv.nextSibling;
    flying = true; shK = 0; cv.classList.remove('cold');
    document.body.appendChild(cv); cv.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;z-index:60;pointer-events:none;opacity:1`;
    r.setSize(W, H, false); cam.setViewOffset(w, h, -(sr.left + shift), -sr.top + yoff, W, H); cam.updateProjectionMatrix();
    const put = (x, y, k, ry, rx) => { rig.scale.setScalar(k); rig.position.set((x - rc.x) / ppu, -(y - rc.y) / ppu, 0); rig.rotation.set(rx * D2R, ry, 0); rig.updateMatrixWorld(true); dirty = true; };
    const k0 = s.h / restH, ry0 = (s.ry || 0) * D2R, lift = { x: s.cx, y: s.cy - 8, k: k0 * 1.06, ry: ry0 - 14 * D2R, rx: 5 };
    put(s.cx, s.cy, k0, ry0, s.rx || 0); shadows(); r.render(scene, cam); shade2d(); dirty = false;
    if (o.onLaunch) o.onLaunch();
    const spins = Math.max(0, Math.round(o.spins == null ? 2 : o.spins)), end = YAW + spins * Math.PI * 2, hit = .84;
    const dist = Math.hypot(rc.x - lift.x, rc.y - lift.y), arc = Math.max(70, dist * .32);
    const P = [[lift.x, lift.y], [lift.x + (rc.x - lift.x) * .25, lift.y - arc], [lift.x + (rc.x - lift.x) * .8, rc.y - arc * .55], [rc.x, rc.y]];
    const bz = (i, u) => { const v = 1 - u; return v * v * v * P[0][i] + 3 * v * v * u * P[1][i] + 3 * v * u * u * P[2][i] + u * u * u * P[3][i]; };
    let hitDone = false;
    const done = () => {
      rig.scale.setScalar(1); rig.position.set(0, 0, 0); rig.rotation.set(motion ? py * .07 : 0, YAW, 0); shK = 1;
      if (o.onLand) o.onLand();
      cv.style.cssText = ''; if (back && back.parentNode === stage) stage.insertBefore(cv, back); else stage.prepend(cv);
      flying = false; fit(); shadows(); r.render(scene, cam); shade2d(); dirty = false;
    };
    return tween(o.windup != null ? o.windup : 160, f => { const k = upE(f);
        put(s.cx, s.cy + (lift.y - s.cy) * k, k0 + (lift.k - k0) * k, ry0 + (lift.ry - ry0) * k, (s.rx || 0) + (lift.rx - (s.rx || 0)) * k); })
      .then(() => tween(o.ms || 900, p => {
        if (p < hit) { const u = goE(p / hit), bump = Math.sin(Math.PI * u);
          put(bz(0, u), bz(1, u), lift.k + (1 - lift.k) * u + .16 * bump, lift.ry + (end - lift.ry) * u, lift.rx * (1 - u) - 7 * bump); return; }
        if (!hitDone) { hitDone = true; if (o.onImpact) o.onImpact(land); }
        const q = (p - hit) / (1 - hit), d = Math.exp(-4.5 * q) * Math.sin(2.6 * Math.PI * q) * (1 - q);
        shK = Math.min(1, q * 2.5);
        put(rc.x, rc.y + 3 * d, 1 - .022 * d, end + 5 * d * D2R, 1.5 * d);
      }))
      .then(done, e => { done(); throw e; });
  }

  return {
    ready3d: () => !!M && !failed,
    fly3d,
    show(t, dir = 1, o = {}) { want = { t, dir, o }; if (busy) return busy; return busy = run(); },
    current: () => (want && want.t) || cur,
    landInfo,
    hasPile: () => P !== false,
    _light: () => ({ exp: r.toneMappingExposure, key: key.intensity, gloss: M && M.mats[0].roughness, pileExp: P ? P.r.toneMappingExposure : null }),
    _shadows: () => (shadows(), { shift, sleeve: shSleeve.material.opacity, tape: shTape.material.opacity, ext, extl, pad: shPad(), sx: shSleeve.position.x, sy: shSleeve.position.y, floor: M ? -M.SH / 2 : 0, lift: lift(), sgx: M && M.sg ? M.sg.position.x : 0 }),
    _pile: () => P ? { n: pile.tapes.length, shadow: pile.shadow ? pile.shadow.material.opacity : 0, sleeveShadow: shSleeve.material.opacity, nx: P.nx, spot: P.spot, left: P.c.style.left, width: P.c.style.width, SH: M.SH, ST: M.ST, camZ: cam.position.z, camX: cam.position.x, tf: Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), aspect: cam.aspect,
      tapes: pile.tapes.map(T => ({ p: T.g.position.toArray(), end: [T.end.x, T.end.y, T.end.z], spine: new THREE.Vector3(-1, 0, 0).applyQuaternion(T.g.quaternion).toArray(), along: new THREE.Vector3(0, -1, 0).applyQuaternion(T.g.quaternion).toArray(), flip: !!(T.s && T.s.flip) })) } : P,
    spin() {},
    /* the sleeve's back again, e.g. once the character pictures for it have loaded */
    repaint(t) { if (!M || !cur || (t && t.id !== cur.id)) return; const A = pile.art; if (!A || A.t !== cur) return; paintSleeve(M.slvC, M.I.slv.color, A.cov, cur, A.ban, opts.back, 1); M.slvT.needsUpdate = true; dirty = true; },
    spinAngle: () => SP.y,
    flip: flipKey, eject: ejectKey, keys: keyState,
    _spin: () => { if (!M) return null; applySpin(); const sg = M.sg; _e.set(sg.rotation.x, sg.rotation.y, 0); _q.setFromEuler(_e);
      const sb = corners(sg.position.x, sg.position.y, sg.position.z, M.SW / 2, M.SH / 2, M.ST / 2, _q, bnds()), p = M.piv.position; _qc.copy(M.piv.quaternion);
      const cb = corners(p.x, p.y, p.z, M.CW / 2, M.CH / 2, M.CT / 2, _qc, bnds());
      const hitBox = sb.x0 < cb.x1 && cb.x0 < sb.x1 && sb.y0 < cb.y1 && cb.y0 < sb.y1 && sb.z0 < cb.z1 && cb.z0 < sb.z1;
      return { y: SP.y, x: SP.x, drag: SP.drag, out, sgY: sg.rotation.y, sgZ: sg.position.z, piv: p.toArray(), pivQ: M.piv.quaternion.toArray(), sgQ: sg.quaternion.toArray(), home: M.home.toArray(), sgX: sg.position.x, overlap: out && hitBox, shY: shSleeve.rotation.z }; },
    resize() { fit(); }
  };
}

/* ---------- the drifting wall: the same VHS model, shared by every tape ----------
   One geometry for the sleeve and one for the cassette inside it, baked standing up with the cover facing the camera
   (+z) and 1 unit tall, so the wall can swap them in for its plain boxes. Each show gets one small sleeve texture;
   the cassette shares one material. Nothing here needs an environment map, so metal stays off. */
export function wallKit(base = 'vhs/', sleeve) {
  return preloadTape3D(base, sleeve).then(a => {
    const root = a.gltf.scene.clone(true); root.updateMatrixWorld(true);
    const sleeve = root.getObjectByName('Sleeve'), body = root.getObjectByName('CaseBody');
    if (!sleeve || !body) throw new Error('model is missing Sleeve or CaseBody');
    const bake = o => { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); g.rotateZ(Math.PI / 2); return g; };
    const gs = bake(sleeve), gb = bake(body);
    /* turn the pair so the cover's face points at +z: average the normals of the triangles painted with the front art */
    const P = gs.attributes.position, U = gs.attributes.uv, N = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    const idx = gs.index ? gs.index.array : [...Array(P.count).keys()], [u0, v0, u1, v1] = UV.sleeveFront;
    for (let i = 0; i < idx.length; i += 3) { const k = idx[i]; const u = (U.getX(k) % 1 + 1) % 1, v = (U.getY(k) % 1 + 1) % 1;
      if (u < u0 || u > u1 || v < v0 || v > v1) continue;
      A.fromBufferAttribute(P, idx[i]); B.fromBufferAttribute(P, idx[i + 1]); C.fromBufferAttribute(P, idx[i + 2]);
      N.add(ab.subVectors(B, A).cross(ac.subVectors(C, A))); }
    N.y = 0; if (N.lengthSq() > 1e-12) { const ang = Math.atan2(N.x, N.z); gs.rotateY(-ang); gb.rotateY(-ang); }
    /* and which way the spine faces, from the triangles painted with the spine art (More like this shows the spine) */
    const S2 = new THREE.Vector3(), [p0, q0, p1, q1] = UV.sleeveSpine, P2 = gs.attributes.position, U2 = gs.attributes.uv, id2 = gs.index ? gs.index.array : [...Array(P2.count).keys()];
    for (let i = 0; i < id2.length; i += 3) { const k = id2[i]; const u = (U2.getX(k) % 1 + 1) % 1, v = (U2.getY(k) % 1 + 1) % 1;
      if (u < p0 || u > p1 || v < q0 || v > q1) continue;
      A.fromBufferAttribute(P2, id2[i]); B.fromBufferAttribute(P2, id2[i + 1]); C.fromBufferAttribute(P2, id2[i + 2]);
      S2.add(ab.subVectors(B, A).cross(ac.subVectors(C, A))); }
    S2.y = 0; if (S2.lengthSq() > 1e-12) S2.normalize(); else S2.set(1, 0, 0);
    gs.computeBoundingBox(); const bb = gs.boundingBox, c = bb.getCenter(new THREE.Vector3()), s = 1 / (bb.max.y - bb.min.y);
    for (const g of [gs, gb]) { g.translate(-c.x, -c.y, -c.z); g.scale(s, s, s); g.computeBoundingSphere(); }
    /* the real cassette has ~15k triangles; dozens of them on the wall would cost frames for something that only shows
       through the sleeve's open end, so the wall uses a plain black block of the same size there */
    gb.computeBoundingBox(); const cbx = gb.boundingBox, cs = cbx.getSize(new THREE.Vector3()), cc = cbx.getCenter(new THREE.Vector3());
    const block = new THREE.BoxGeometry(cs.x * .97, cs.y * .97, cs.z * .97); block.translate(cc.x, cc.y, cc.z);
    /* the gallery tiles are drawn one at a time, so they can afford the real cassette: it fills the sleeve's open slot
       with the actual tape instead of the page showing through (Eli, Dec 17) */
    const casFull = new THREE.MeshStandardMaterial({ map: tex(a.I.cas.color, true), normalMap: a.T.casN, roughnessMap: a.T.casO, roughness: 1, metalness: 0 });
    const casMat = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: .55, metalness: 0 });
    const SZ = 512;
    const sleeveMat = (t, cover) => { const cv = document.createElement('canvas'); cv.width = cv.height = SZ;
      const tx = new THREE.CanvasTexture(cv); tx.flipY = false; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.encoding = THREE.sRGBEncoding;
      const paint = im => { paintSleeve(cv, a.I.slv.color, im, t); tx.needsUpdate = true; }; paint(cover);
      return { mat: new THREE.MeshStandardMaterial({ map: tx, normalMap: a.T.slvN, roughnessMap: a.T.slvO, roughness: 1, metalness: 0, side: THREE.DoubleSide }), paint }; };
    return { sleeveGeo: gs, caseGeo: block, casMat, caseFullGeo: gb, casFull, sleeveMat, side: S2, front: N.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(N.x, N.z)).normalize() };
  });
}

/* ---------- gallery tiles: pictures of the same sleeve, drawn by one shared hidden renderer ----------
   One small WebGL canvas, never one per tile. Each show is drawn once, straight on, the same shape as the flat tile,
   and handed back as a picture URL; the tile keeps its CSS depth and hover. Any failure leaves the flat tile. */
export function sleeveThumbs(base = 'vhs/', sleeve) {
  let kit = null, r = null, scene, cam, mesh, lost = false, busy = Promise.resolve();
  const W = 360, ready = wallKit(base, sleeve).then(k => {
    kit = k; k.sleeveGeo.computeBoundingBox(); const b = k.sleeveGeo.boundingBox, w = b.max.x - b.min.x, h = b.max.y - b.min.y;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = Math.round(W * h / w);
    r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.outputEncoding = THREE.sRGBEncoding; r.setClearColor(0x000000, 0);
    /* a browser keeps only a few WebGL contexts and may take this one back for a while; pictures asked for meanwhile fail and are asked again */
    cv.addEventListener('webglcontextlost', () => { lost = true; }); cv.addEventListener('webglcontextrestored', () => { lost = false; });
    scene = new THREE.Scene(); cam = new THREE.OrthographicCamera(b.min.x, b.max.x, b.max.y, b.min.y, .1, 10); cam.position.set(0, 0, 3);
    scene.add(new THREE.AmbientLight(0xffffff, .72)); const d = new THREE.DirectionalLight(0xffffff, .75); d.position.set(-2, 3, 5); scene.add(d);
    mesh = new THREE.Mesh(k.sleeveGeo); scene.add(mesh); scene.add(new THREE.Mesh(k.caseFullGeo, k.casFull));
  });
  /* one picture at a time through the one renderer */
  const shot = (t, cover) => { const p = busy.then(() => ready).then(() => new Promise((res, rej) => {
    if (lost) { rej(new Error('the picture renderer is busy')); return; }
    const m = kit.sleeveMat(t, cover); mesh.material = m.mat; r.render(scene, cam);
    r.domElement.toBlob(bl => { m.mat.map.dispose(); m.mat.dispose(); bl ? res(URL.createObjectURL(bl)) : rej(new Error('no picture')); }, 'image/png');
  })); busy = p.catch(() => {}); return p; };
  return { ready, shot, dispose: () => { if (r) { r.dispose(); r.forceContextLoss && r.forceContextLoss(); } } };
}

/* ---------- More like this: pictures of a sleeve's spine, made the way the big tape and its season stack are ----------
   Eli, Dec 17: the page-drawn spine's type and colours didn't match the stack beside it. This paints the spine with the
   same paintSpine on the same sleeve, and lights it with the stage's tone mapping, room light, key light and Tune values,
   one picture at a time through one small hidden renderer. Any failure keeps the page-drawn spine. */
export function spineShots(base = 'vhs/', sleeve, cssv) {
  let r, scene, cam, key, mesh, A, ratio = .134, busy = Promise.resolve();
  const H = 500, ready = Promise.all([preloadTape3D(base, sleeve), wallKit(base, sleeve)]).then(([a, k]) => {
    A = a; const g = k.sleeveGeo.clone(), sd = k.side; g.rotateY(-Math.atan2(sd.x, sd.z)); g.computeBoundingBox();
    const b = g.boundingBox; ratio = (b.max.x - b.min.x) / (b.max.y - b.min.y);
    const cv = document.createElement('canvas'); cv.width = Math.max(8, Math.round(H * ratio)); cv.height = H;
    r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.setClearColor(0x000000, 0);
    scene = new THREE.Scene(); const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
    key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-.5, .7, .9); scene.add(key);
    cam = new THREE.OrthographicCamera(b.min.x, b.max.x, b.max.y, b.min.y, .1, 10); cam.position.set(0, 0, 3);
    if (!g.attributes.uv2 && g.attributes.uv) g.setAttribute('uv2', g.attributes.uv);
    mesh = new THREE.Mesh(g); scene.add(mesh);
    return ratio;
  });
  const fonts = () => (typeof document !== 'undefined' && document.fonts && document.fonts.load) ? Promise.all(['700 40px "League Spartan"', '40px VT323'].map(f => document.fonts.load(f).catch(() => {}))) : Promise.resolve();
  /* t: the show; art: its banner (or cover) picture or canvas, as the big tape's spine uses */
  const shot = (t, art) => { const p = busy.then(() => ready).then(fonts).then(() => new Promise((res, rej) => {
    readLight(cssv); r.toneMappingExposure = LIGHT.exposure; key.intensity = LIGHT.key;
    const c = document.createElement('canvas'); c.width = c.height = 1024; paintSleeve(c, A.I.slv.color, art, t, art);
    const tx = new THREE.CanvasTexture(c); tx.flipY = false; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.encoding = THREE.sRGBEncoding;
    const m = new THREE.MeshStandardMaterial({ map: tx, normalMap: A.T.slvN, aoMap: A.T.slvO, roughnessMap: A.T.slvO, metalnessMap: A.T.slvO, roughness: Math.max(.05, 1.15 - LIGHT.gloss), metalness: 1, envMapIntensity: .8 * LIGHT.fill });
    mesh.material = m; r.render(scene, cam);
    r.domElement.toBlob(bl => { tx.dispose(); m.dispose(); bl ? res(URL.createObjectURL(bl)) : rej(new Error('no picture')); }, 'image/png');
  })); busy = p.catch(() => {}); return p; };
  return { ready, shot, ratio: () => ratio, dispose: () => { if (r) { r.dispose(); r.forceContextLoss && r.forceContextLoss(); } } };
}
