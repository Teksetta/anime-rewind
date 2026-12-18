// Runs the real 3D tape (Eli's VHS model from public/vhs) in a fake browser with a renderer that draws nothing:
// the model loads, the landing spot for the fly-forward comes back, the cassette slides out and the reels keep turning,
// and dragging turns the sleeve.
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path';
const root = path.resolve('public');
const srv = http.createServer(async (q, s) => { try { s.end(await readFile(path.join(root, decodeURIComponent(q.url.split('?')[0])))); } catch { s.statusCode = 404; s.end(); } }).listen(0);
const port = srv.address().port;
const stub = `export * from '${path.resolve('node_modules/three/build/three.module.js')}';
export class WebGLRenderer { constructor(o={}){ this.domElement=o.canvas; this.frames=0; this.capabilities={getMaxAnisotropy:()=>8,isWebGL2:true}; this.toneMapping=0; this.outputEncoding=3000; this.autoClear=true; this.xr={enabled:false}; }
  setPixelRatio(){} setSize(){} setClearColor(){} getClearColor(c){return c} getClearAlpha(){return 0} setClearAlpha(){} dispose(){} getRenderTarget(){return null} setRenderTarget(){} clear(){} setViewport(){} setScissor(){} setScissorTest(){} getPixelRatio(){return 1} compile(){}
  render(scene){ this.frames++; scene.updateMatrixWorld(); window.__frames=this.frames; } }`;
const stubPath = path.join((await import('node:os')).tmpdir(), 'three-stub-rich.js');
await (await import('node:fs/promises')).writeFile(stubPath, stub);
const out2 = await build({ stdin: { contents: `import {tape3DStage, pileSeason} from './src/tape3d.js'; window.tape3DStage=tape3DStage; window.pileSeason=pileSeason;`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', logLevel: 'silent',
  plugins: [{ name: 's', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: stubPath })); } }] });
const errs = [];
const dom = new JSDOM(`<div class=dwrap><div class=dbar></div><div class=dscroll><div id=st style="width:400px;height:600px"></div></div></div>`, { url: `http://localhost:${port}/`, runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const ctx = new Proxy({}, { get: (t, k) => k === 'measureText' ? (s => ({ width: String(s).length * 10 })) : k === 'createImageData' ? ((a, b) => ({ data: new Uint8ClampedArray(a * b * 4) })) : k === 'canvas' ? undefined : (k in t ? t[k] : (() => ({ addColorStop() {} }))), set: (t, k, v) => (t[k] = v, true) });
w.HTMLCanvasElement.prototype.getContext = () => ctx;
w.Element.prototype.getBoundingClientRect = function () { return /dwrap|dscroll/.test(this.className) ? { left: 0, top: 0, width: 1200, height: 800, right: 1200, bottom: 800 } : { left: 100, top: 50, width: 400, height: 600, right: 500, bottom: 650 }; };
Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get: () => 400 }); Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get: () => 600 });
w.ResizeObserver = class { observe() {} disconnect() {} };
w.Image = class { constructor() { this.width = this.naturalWidth = 64; this.height = this.naturalHeight = 64; } set src(v) { this._s = v; setTimeout(() => this.onload && this.onload(), 5); } get src() { return this._s; } };
w.console.warn = (...a) => errs.push(a.join(' ')); w.addEventListener('error', e => errs.push(e.message));
w.eval(out2.outputFiles[0].text);
const st = w.document.getElementById('st'); let rest = null, gateOpen;
const gate = new Promise(r => gateOpen = r);
const ms = (n, d) => d, cssv = n => w.document.documentElement.style.getPropertyValue(n).trim();
const t = { id: 'x', title: 'Cowboy Bebop', art: {}, seasons: 4 };
const pileShape = t => Array.from({ length: Math.min(t.seasons || 1, 5) - 1 }, (_, j) => ({ dx: j % 2 ? .02 : -.02, yaw: j % 2 ? 3 : -3, dz: j === 2 ? .1 : 0, flip: j === 1, v: 1, tint: j / 3, shade: j ? .5 : -.5, alt: j / 3, pan: .5, stripe: j / 3 }));
const backs = [];
let KEYS = null; const S = w.tape3DStage(st, { motion: true, ms, cssv, base: 'vhs/', sleeve: 'tex/slv_08.jpg', art: () => ({ cover: new w.Image(), banner: new w.Image() }), pileShape, back: (x, X, Y, W, H, t) => backs.push([t.title, W, H]), onFail: () => errs.push('FELL BACK to flat'), onKeys: k => { KEYS = k; } });
const done = S.show(t, 1, { gate, onRest: i => rest = i });
const sleep = m => new Promise(r => setTimeout(r, m));
for (let i = 0; i < 60 && !rest; i++) await sleep(100);
let bad = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
{ const ps = (k, n) => Array.from({ length: k }, (_, j) => w.pileSeason(j, k, n)).join();
  check(ps(1, 2) === '2' && ps(2, 3) === '2,3' && ps(4, 5) === '2,3,4,5', 'a stack of a 5-season show reads seasons 2 to 5 under the big tape\'s season 1');
  check(ps(4, 12) === '2,5,9,12' && new Set(ps(4, 12).split(',')).size === 4, 'a 12-season stack spreads out to 2, 5, 9 and 12, each a different season (Eli, Dec 18)'); }
check(rest && rest.width > 50 && rest.height > rest.width, 'the 3D tape reports where its sleeve sits, for the landing');
check(rest && Math.abs(rest.yaw - 11.46) < .1 && rest.depth > .1 && rest.perspective > 0, 'and the angle, depth and camera perspective to match');
let launched = 0, impacted = null, landedN = 0;
const fl = S.fly3d({ cx: 150, cy: 300, h: 120, ry: 4, rx: 0 }, { spins: 2, windup: 40, ms: 300, onLaunch: () => launched++, onImpact: r => impacted = r, onLand: () => landedN++ });
await sleep(120);
const cvMid = w.document.querySelector('canvas.t3d');
check(fl && launched === 1 && cvMid.parentNode === w.document.body && cvMid.style.position === 'fixed', 'the real 3D tape flies itself: from the clicked tile, its canvas covers the window');
await fl; const cvEnd = w.document.querySelector('canvas.t3d');
check(impacted && impacted.width > 0 && landedN === 1 && cvEnd.parentNode === st && !cvEnd.style.position, 'it lands on its spot and the canvas goes back into the stage');
gateOpen(); await sleep(2600);
const f1 = w.__frames; await sleep(1000);
check(w.__frames - f1 > 30, 'reels keep turning once the tape is out');
const sh = S._shadows();
check(sh.sleeve > .3 && sh.tape > .2, `soft shadows sit under the sleeve and the slid-out cassette (${sh.sleeve.toFixed(2)}, ${sh.tape.toFixed(2)})`);
check(sh.pad > 0 && Math.abs(sh.sx - sh.sgx) < sh.pad, `the sleeve's shadow sits right under the sleeve and moves with it (${(sh.sx - sh.sgx).toFixed(3)} off)`);
{ const R = w.document.documentElement.style; R.setProperty('--tape-group-y', '.2'); w.dispatchEvent(new w.Event('ar-tune'));
  const sh = S._shadows();
  check(sh.lift > 0 && Math.abs(sh.sy - (sh.floor - sh.lift)) < sh.lift * .2, `a lifted tape casts its shadow down on the season pile's floor (lift ${sh.lift.toFixed(3)}, shadow ${(sh.sy - sh.floor).toFixed(3)})`);
  check(sh.tape > .2 && sh.tape <= sh.sleeve + 1e-6 && sh.tape > sh.sleeve * .5, `the slid-out cassette casts its own shadow on that floor too, as dark as the sleeve's once clear (${sh.tape.toFixed(2)} vs ${sh.sleeve.toFixed(2)})`);
  R.removeProperty('--tape-group-y'); w.dispatchEvent(new w.Event('ar-tune')); }
check(sh.ext > 0 && sh.ext <= 240 && st.querySelector('.t3d-hit[role=button]') && !st.querySelector('canvas.t3d[role]'), 'the canvas runs past the stage for the swing, and clicks go to the stage, not the canvas');
const restL = (rest.left - 100) * (400 + sh.ext + sh.extl) / 400 - sh.extl; /* the stub gives every box 400px; the canvas really runs extl + 400 + ext, starting extl left of the stage */
check(sh.shift > 0 && restL >= sh.shift + 20, `the resting tape sits right of centre, clear of the season pile (moved ${sh.shift}px, sleeve starts ${Math.round(restL)}px in)`);
const L0 = S._light();
check(Math.abs(L0.exp - 1.11) < 1e-6 && Math.abs(L0.key - .47) < 1e-6, `the 3D tape starts with Eli's light (brightness ${L0.exp}, main light ${L0.key})`);
{ const cs = w.document.documentElement.style; cs.setProperty('--t3d-exposure', '.7'); cs.setProperty('--t3d-key', '.5'); cs.setProperty('--t3d-gloss', '.6'); w.dispatchEvent(new w.Event('ar-tune'));
  const L1 = S._light(); check(Math.abs(L1.exp - .7) < 1e-6 && Math.abs(L1.key - .5) < 1e-6 && Math.abs(L1.gloss - .55) < 1e-6 && (L1.pileExp == null || Math.abs(L1.pileExp - .7) < 1e-6), 'the light sliders change the big tape and the season pile live');
  ['--t3d-exposure', '--t3d-key', '--t3d-gloss'].forEach(k => cs.removeProperty(k)); w.dispatchEvent(new w.Event('ar-tune')); }
const pl = S._pile();
check(pl && pl.n === 3, 'a 4-season show gets a pile of 3 more tapes' + (pl ? ` (got ${pl.n})` : ''));
if (pl && pl.n) {
  check(pl.tapes.every(T => T.spine[2] > .95 && T.along[0] * (T.flip ? -1 : 1) > .95), 'each lies flat with its spine to the camera; the ones marked to flip lie upside down (end over end), the rest the right way up');
  check(pl.tapes.some(T => T.flip) && pl.tapes.some(T => !T.flip), 'the stack mixes upside-down tapes with right-way-up ones');
  const ys = pl.tapes.map(T => T.end[1]); check(ys.every((y, i) => !i || Math.abs(y - ys[i - 1] - pl.ST * 1.01) < 1e-6) && Math.abs(ys[0] - pl.spot.y - pl.ST / 2) < 1e-6, 'they stack bottom up on the big tape\'s floor, one tape thick each');
  const ndc = (pl.spot.x - pl.camX) / ((pl.camZ - pl.spot.z) * pl.tf * pl.aspect);
  check(Math.abs(ndc - pl.nx) < 1e-6 && Math.abs(pl.nx + 1.5) < 1e-6, 'the pile is centred on the screen\'s left edge, so half of it is off screen');
  check(pl.left === '-100px' && pl.width === '500px', 'its canvas reaches from the screen edge to the stage');
  check(pl.tapes.every(T => Math.hypot(T.p[0] - T.end[0], T.p[1] - T.end[1]) < 1e-6), 'every tape has landed by the time the cassette is out');
  { const sl = S._shadows().sleeve; check(Math.abs(pl.shadow - sl) < .05, `lights on, the landed pile's shadow matches the big tape's (${pl.shadow.toFixed(2)} vs ${sl.toFixed(2)})`);
    w.document.body.classList.add('lights-off'); w.dispatchEvent(new w.Event('ar-tune')); const p2 = S._pile().shadow, s2 = S._shadows().sleeve;
    check(p2 > .3 && Math.abs(p2 - s2) < .05, `lights off, the landed pile casts a shadow as dark as the big tape's (${p2.toFixed(2)} vs ${s2.toFixed(2)})`);
    check(Math.abs(sl - s2 * .4) < .05, `lights on, the big tape's shadow is 0.4 of its lights-off strength (Eli's value) (${sl.toFixed(2)} vs ${s2.toFixed(2)})`);
    w.document.body.classList.remove('lights-off'); w.dispatchEvent(new w.Event('ar-tune')); }
}
S.show({ id: 'y', title: 'Mushishi', art: {}, seasons: 1 }, 1, {}); await sleep(2600);
check(S._pile().n === 0, 'switching to a one-season show clears the pile');
/* drag to spin (Dec 18): only the sleeve turns; the cassette stays put when it's out and goes round with the sleeve when it's in */
{ const hit = st.querySelector('.t3d-hit'), pe = (type, x, y = 300) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true }); Object.defineProperty(e, 'pointerId', { value: 7 }); hit.dispatchEvent(e); };
  const deg = r => r * 180 / Math.PI;
  await sleep(2500);   /* the slide's spring has a long soft tail */
  check(backs.some(b => b[0] === 'Mushishi' && b[1] > 100 && b[2] > b[1]), 'the back of the box is painted for the show on the tape');
  let a = S._spin(); check(a && a.out && a.y === 0 && a.sgY === 0, 'the cassette is out and the sleeve faces front');
  const piv0 = a.piv.join(), q0 = a.pivQ.join();
  pe('pointerdown', 200); for (let i = 1; i <= 10; i++) { pe('pointermove', 200 + i * 20); await sleep(16); }
  a = S._spin(); check(Math.abs(deg(a.sgY) - 100) < 1 && a.drag, `dragging 200px turns the sleeve 100 degrees (Eli's 0.5 per px) (${deg(a.sgY).toFixed(1)})`);
  check(a.piv.join() === piv0 && a.pivQ.join() === q0, 'with the cassette out, the cassette doesn\'t move while the sleeve turns');
  check(a.sgZ > 0 && !a.overlap, `the turning sleeve comes forward ${a.sgZ.toFixed(3)} so it never goes through the cassette`);
  check(Math.abs(a.shY - a.sgY) < 1e-9, 'its shadow turns with it');
  let worst = false; for (const x of [260, 320, 380, 440, 520, 600]) { pe('pointermove', x); await sleep(16); worst = worst || S._spin().overlap; }
  check(!worst, 'all the way round, the sleeve never overlaps the cassette');
  await sleep(150); pe('pointerup', 600); hit.click();   /* the click a browser sends at the end of a drag */
  await sleep(2500); a = S._spin();
  check(Math.abs(Math.abs(a.y) - Math.PI) < 1e-9 && !a.overlap && a.out, `let go nearer the back and it stays on the back, clear of the cassette (Eli, Dec 18) (${deg(a.y).toFixed(1)} degrees)`);
  check(a.out, 'the click that ends a drag doesn\'t slide the cassette');
  pe('pointerdown', 200); for (const x of [260, 320, 380, 420]) { pe('pointermove', x); await sleep(16); } await sleep(150); pe('pointerup', 420); hit.click();
  await sleep(2500); a = S._spin(); check(Math.abs(Math.abs(a.y) - Math.PI) > 1 && Math.abs(Math.cos(a.y) - 1) < 1e-9 && a.sgZ === 0 && a.out, `turn it 110 degrees on from the back and it settles on the front, and steps back into place (${deg(a.y).toFixed(1)})`);
  hit.click(); await sleep(1800); a = S._spin(); check(!a.out, 'a click slides the cassette back in');
  pe('pointerdown', 200); for (let i = 1; i <= 6; i++) { pe('pointermove', 200 + i * 30); await sleep(16); }
  a = S._spin(); const sq = a.sgQ.map(v => v.toFixed(6)).join(), pq = a.pivQ.map(v => v.toFixed(6)).join();
  check(Math.abs(deg(a.sgY) - 90) < 1 && sq === pq, `with the cassette inside, it turns with the sleeve (${deg(a.sgY).toFixed(1)} degrees)`);
  check(Math.abs(Math.hypot(a.piv[0] - a.sgX, a.piv[2] - a.sgZ) - Math.hypot(a.home[0], a.home[2])) < 1e-6, 'and stays inside it, turning about the sleeve\'s middle');
  await sleep(120); pe('pointerup', 380); hit.click();   /* that click is swallowed as the end of a drag */
  hit.click(); a = S._spin(); check(!a.out && a.y !== 0, 'a click on a turned tape turns it to the front first');
  await sleep(2600); a = S._spin(); check(a.out && a.y === 0, 'then slides the cassette out');
  pe('pointerdown', 200); pe('pointermove', 300); const lean0 = S._spin().y; pe('pointermove', 300, 900); a = S._spin();
  check(Math.abs(deg(a.x) - 20) < 1e-6 && a.y === lean0, `dragging up and down leans it, up to Eli's 20 degrees (${deg(a.x).toFixed(1)})`);
  pe('pointerup', 300, 900); await sleep(2000);
  /* Eli, Dec 18: letting go must end the drag, wherever the mouse is */
  pe('pointerdown', 200); pe('pointermove', 260); { const e = new w.MouseEvent('pointerup', { clientX: 900, clientY: 300, bubbles: true }); Object.defineProperty(e, 'pointerId', { value: 7 }); w.document.body.dispatchEvent(e); }
  a = S._spin(); const y1 = a.y; pe('pointermove', 500); await sleep(30);
  check(!a.drag && S._spin().y !== y1 + 240 * .5 * Math.PI / 180, 'let go outside the tape and the drag ends; the mouse moving after that doesn\'t turn it');
  await sleep(2000); pe('pointerdown', 200); pe('pointermove', 240);
  { const e = new w.MouseEvent('pointermove', { clientX: 400, clientY: 300, buttons: 0, bubbles: true }); Object.defineProperty(e, 'pointerId', { value: 7 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); st.querySelector('.t3d-hit').dispatchEvent(e); }
  check(!S._spin().drag, 'a mouse move with no button held ends a drag whose release was missed');
  pe('pointerdown', 200); pe('pointermove', 240); w.dispatchEvent(new w.Event('blur')); check(!S._spin().drag, 'so does the window losing focus');
  await sleep(2000);
  /* Eli, Dec 18: the Flip and Eject keys under the tape */
  check(KEYS && KEYS.back === (Math.cos(S._spin().y) < 0) && KEYS.flip, `the keys know which face is showing (${KEYS && KEYS.back ? 'back' : 'front'})`);
  if (KEYS.back) { S.flip(); await sleep(2500); }
  a = S._spin(); check(a.out && a.y === 0 && KEYS && KEYS.flip && KEYS.eject && KEYS.out && !KEYS.back, 'with the cassette out and the front showing, both keys are live and Eject reads as out');
  S.flip(); await sleep(2500); a = S._spin();
  check(Math.abs(Math.abs(a.y) - Math.PI) < 1e-9 && a.out && KEYS.back && !KEYS.eject && KEYS.flip, 'Flip turns the sleeve to its back and Eject dims (nowhere to go)');
  S.eject(); await sleep(1500); check(S._spin().out, 'Eject does nothing while the back is showing');
  S.flip(); await sleep(2500); a = S._spin(); check(a.y === 0 && !KEYS.back && KEYS.eject, 'Flip again turns it to the front and Eject comes back');
  S.eject(); await sleep(1800); a = S._spin(); check(!a.out && !KEYS.out, 'Eject puts the cassette back');
  S.flip(); await sleep(2500); a = S._spin(); check(!a.out && Math.abs(Math.abs(a.y) - Math.PI) < 1e-9, 'with the cassette inside, Flip turns the whole tape round');
  S.flip(); await sleep(2500); S.eject(); await sleep(2600); a = S._spin(); check(a.out && a.y === 0, 'and back, then Eject slides it out again');
  await sleep(500); }
check(!!w.document.querySelector('.dwrap > canvas.t3d-shadow'), 'in the details panel the shadow is drawn on its own canvas under the text');
check(errs.length === 0, 'model loads with no errors and no fallback' + (errs.length ? ': ' + errs.join(' | ') : ''));
srv.close(); process.exit(bad ? 1 : 0);
