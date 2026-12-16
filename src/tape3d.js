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
  label: [.703, .780, .834, .998]
};
const FILES = {
  glb: 'vhs.glb',
  cas: { color: 'tex/cas_color.jpg', normal: 'tex/cas_normal.jpg', orm: 'tex/cas_orm.jpg' },
  slv: { color: 'tex/slv_08.jpg', normal: 'tex/slv_normal.jpg', orm: 'tex/slv_orm.jpg' },
  glass: { color: 'tex/glass_color.png', opacity: 'tex/glass_opacity.jpg', rough: 'tex/glass_rough.jpg', normal: 'tex/glass_normal.jpg' }
};
const SHEET = 2048;

export function webglOK() {
  try { const c = document.createElement('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); return !!(g && typeof g.getParameter === 'function'); }
  catch (e) { return false; }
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
function paintSleeve(c, base, cover, t) {
  const x = c.getContext('2d'), S = c.width; x.drawImage(base, 0, 0, S, S);
  const [X, Y, W, H] = R(UV.sleeveFront, S); coverFit(x, cover, X, Y, W, H);
  const [sx, sy, sw, sh] = R(UV.sleeveSpine, S);
  x.fillStyle = '#111014'; x.fillRect(sx, sy, sw, sh);
  x.fillStyle = '#e8442e'; x.fillRect(sx, sy + sh * .02, sw, sh * .012);
  x.save(); x.translate(sx + sw / 2, sy + sh * .06); x.rotate(Math.PI / 2);
  const title = t.title.toUpperCase(); fitFont(x, title, 800, sw * .5, sh * .8, 'Archivo, sans-serif');
  x.fillStyle = '#f2efe9'; x.textBaseline = 'middle'; x.fillText(title, 0, 0); x.restore();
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

/* ---------- the stage ---------- */
const ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const easeIn = k => k * k * k, easeOut = k => 1 - Math.pow(1 - k, 3);
const PROPS = ['x', 'y', 'z', 'ry', 'rz'];
function sample(keys, f) {
  let i = 1; while (i < keys.length - 1 && f > keys[i].t) i++;
  const a = keys[i - 1], b = keys[i], k = ease(Math.min(1, Math.max(0, (f - a.t) / (b.t - a.t || 1)))), o = {};
  for (const p of PROPS) o[p] = (a[p] || 0) + ((b[p] || 0) - (a[p] || 0)) * k; return o;
}

/* opts: motion, ms(name,def), cssv(name), base, sleeve, art(t) -> {cover, banner, coverUrl, bannerUrl}, onFail() */
export function tape3DStage(stage, opts) {
  const cv = document.createElement('canvas'); cv.className = 't3d'; cv.tabIndex = 0; cv.setAttribute('role', 'button');
  const note = document.createElement('p'); note.className = 't3d-note'; note.textContent = 'Loading the tape…';
  stage.append(cv, note);
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.outputEncoding = THREE.sRGBEncoding;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(22, 1, .01, 10);
  const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-.5, .7, .9); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffc9b8, 1.1); rim.position.set(.7, .4, -.6); scene.add(rim);
  const rig = new THREE.Group(); scene.add(rig);
  const YAW = .2;
  let M = null, cur = null, out = false, want = null, busy = null, anims = [], dirty = true, raf = 0, failed = false;
  let px = 0, py = 0, vh = .5, mode = 'side';
  const motion = opts.motion !== false;

  /* the cassette's path, scaled to the model: out the open side, back behind the sleeve, settle at a slight tilt */
  function keysFor(m) {
    const { SW, SH, ST } = M, D = ST * 1.85;
    return m === 'upright'
      ? [{ t: 0 }, { t: .42, x: SW * 1.12, z: -.004 }, { t: .6, x: SW * 1.2, z: -D * 1.2 }, { t: 1, x: SW * 1.1, y: SH * .24, z: -D * 1.2, ry: -.18, rz: -Math.PI / 2 + .08 }]
      : [{ t: 0 }, { t: .5, x: SW * 1.12, z: -.004 }, { t: .68, x: SW * 1.14, z: -D, ry: -.15 }, { t: 1, x: SW * .63, y: SH * .09, z: -D, ry: -.3, rz: -.05 }];
  }
  function pose(p) { M.piv.position.set(M.home.x + (p.x || 0), M.home.y + (p.y || 0), M.home.z + (p.z || 0)); M.piv.rotation.set(0, p.ry || 0, p.rz || 0); dirty = true; }
  function fit() {
    if (!M) return; const w = stage.clientWidth || 300, h = stage.clientHeight || 300;
    r.setSize(w, h, false); cam.aspect = w / h;
    const keep = { p: M.piv.position.clone(), r: M.piv.rotation.clone(), y: rig.rotation.y, x: rig.rotation.x, ry: rig.position.y };
    rig.rotation.set(0, YAW, 0); rig.position.y = 0; pose(keysFor(mode).slice(-1)[0]); rig.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(rig), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    const tf = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), d = Math.max(s.y / 2 / tf, s.x / 2 / (tf * cam.aspect)) * 1.12 + s.z / 2;
    cam.position.set(c.x, c.y, c.z + d); cam.lookAt(c); cam.updateProjectionMatrix(); vh = 2 * tf * d * 1.05;
    M.piv.position.copy(keep.p); M.piv.rotation.copy(keep.r); rig.rotation.set(keep.x, keep.y, 0); rig.position.y = keep.ry; dirty = true;
  }
  function tween(dur, step, o = {}) {
    return new Promise(res => {
      if (!motion || o.instant || dur <= 0) { step(1); res(); return; }
      anims.push({ start: performance.now() + (o.delay || 0), dur, step, res, alive: o.alive || (() => true) });
    });
  }
  const stale = () => !!(want && cur && want.t.id !== cur.id);
  function reveal(instant) {
    mode = (opts.cssv('--tape-reveal') || '') === 'upright' ? 'upright' : 'side'; fit();
    out = true; const keys = keysFor(mode);
    return tween(opts.ms('--reveal-3d', 1700), f => pose(sample(keys, f)), { instant, delay: opts.ms('--reveal-delay', 350), alive: () => !stale() });
  }
  function tuck() { out = false; const keys = keysFor(mode); return tween(opts.ms('--tuck-3d', 900), f => pose(sample(keys, 1 - f)), { alive: () => !stale() }); }

  function paint(t) {
    const A = opts.art(t);
    paintSleeve(M.slvC, M.I.slv.color, A.cover, t); paintLabel(M.casC, M.I.cas.color, A.banner, t);
    M.slvT.needsUpdate = M.casT.needsUpdate = true; dirty = true;
    cv.setAttribute('aria-label', `${t.title}: slide the tape in or out`);
    /* real cover and banner images replace the drawn stand-ins if the image host allows it */
    const swap = (url, fn) => url && loadImg(url, true).then(im => { if (cur && cur.id === t.id) { fn(im); dirty = true; } }).catch(() => {});
    swap(A.coverUrl, im => { paintSleeve(M.slvC, M.I.slv.color, im, t); M.slvT.needsUpdate = true; });
    swap(A.bannerUrl, im => { paintLabel(M.casC, M.I.cas.color, im, t); M.casT.needsUpdate = true; });
  }
  async function run() {
    while (want) {
      if (!M) { await ready; if (failed || !M) { busy = null; return; } }
      const { t, dir, o } = want; want = null;
      if (cur && cur.id === t.id) { if (!out) await reveal(o.instant); continue; }
      if (cur && !o.instant) await tween(opts.ms('--swap-out', 360), f => { rig.position.y = -dir * vh * easeIn(f); dirty = true; });
      if (want) continue;
      cur = t; out = false; paint(t); pose({}); rig.position.y = o.instant ? 0 : dir * vh;
      if (!o.instant) await tween(opts.ms('--swap-in', 520), f => { rig.position.y = dir * vh * (1 - easeOut(f)); dirty = true; });
      if (want) continue;
      await reveal(o.instant);
    }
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
    for (const m of [sleeve, body, glass]) if (m && m.geometry && !m.geometry.attributes.uv2) m.geometry.setAttribute('uv2', m.geometry.attributes.uv);
    const mk = () => { const c = document.createElement('canvas'); c.width = c.height = SHEET; const t = new THREE.CanvasTexture(c); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = r.capabilities.getMaxAnisotropy(); return [c, t]; };
    const [slvC, slvT] = mk(), [casC, casT] = mk(), T = a.T;
    sleeve.material = new THREE.MeshStandardMaterial({ map: slvT, normalMap: T.slvN, aoMap: T.slvO, roughnessMap: T.slvO, metalnessMap: T.slvO, roughness: 1, metalness: 1, side: THREE.DoubleSide, envMapIntensity: .8 });
    body.material = new THREE.MeshStandardMaterial({ map: casT, normalMap: T.casN, aoMap: T.casO, roughnessMap: T.casO, metalnessMap: T.casO, roughness: 1, metalness: 1, envMapIntensity: .7 });
    if (glass) glass.material = new THREE.MeshStandardMaterial({ map: T.glC, alphaMap: T.glA, roughnessMap: T.glR, normalMap: T.glN, roughness: 1, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.3 });
    M = { piv, home, SW: ss.x, SH: ss.y, ST: ss.z, I: a.I, slvC, slvT, casC, casT, mats: [sleeve.material, body.material, glass && glass.material] };
    note.remove(); fit();
  }).catch(e => { failed = true; console.warn('3D tape unavailable, using the flat tape:', e.message); destroy(); opts.onFail && opts.onFail(); });

  function frame(now) {
    if (!stage.isConnected) { destroy(); return; }
    raf = requestAnimationFrame(frame);
    for (const a of [...anims]) {
      if (!a.alive()) { anims.splice(anims.indexOf(a), 1); a.res(); continue; }
      const f = (now - a.start) / a.dur; if (f < 0) continue;
      a.step(Math.min(1, f)); if (f >= 1) { anims.splice(anims.indexOf(a), 1); a.res(); }
    }
    if (motion) { const ty = YAW + px * .14, tx = py * .07, dy = ty - rig.rotation.y, dx = tx - rig.rotation.x;
      if (Math.abs(dy) + Math.abs(dx) > 1e-4) { rig.rotation.y += dy * .08; rig.rotation.x += dx * .08; dirty = true; } }
    else if (rig.rotation.y !== YAW) { rig.rotation.y = YAW; dirty = true; }
    if (M && dirty) { r.render(scene, cam); dirty = false; }
  }
  raf = requestAnimationFrame(frame);
  const ro = new ResizeObserver(() => fit()); ro.observe(stage);
  stage.addEventListener('pointermove', e => { const b = stage.getBoundingClientRect(); px = (e.clientX - b.left) / b.width * 2 - 1; py = (e.clientY - b.top) / b.height * 2 - 1; });
  stage.addEventListener('pointerleave', () => { px = py = 0; });
  const toggle = () => { if (!M || !cur || anims.length) return; out ? tuck() : reveal(); };
  cv.onclick = toggle; cv.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!failed) { failed = true; destroy(); opts.onFail && opts.onFail(); } });

  function destroy() {
    cancelAnimationFrame(raf); ro.disconnect(); anims.forEach(a => a.res()); anims = [];
    if (M) { M.slvT.dispose(); M.casT.dispose(); M.mats.forEach(m => m && m.dispose()); }
    if (scene.environment) scene.environment.dispose(); r.dispose(); cv.remove(); note.remove();
  }
  return {
    show(t, dir = 1, o = {}) { want = { t, dir, o }; if (busy) return busy; return busy = run(); },
    current: () => (want && want.t) || cur,
    spin() {},
    resize() { fit(); }
  };
}
