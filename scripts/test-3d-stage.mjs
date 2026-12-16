// Runs the real 3D tape (Eli's VHS model from public/vhs) in a fake browser with a renderer that draws nothing:
// the model loads, the landing spot for the fly-forward comes back, the cassette slides out and the reels keep turning.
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
const out2 = await build({ stdin: { contents: `import {tape3DStage, sleeveShot, SHOT, setLight, LIGHT} from './src/tape3d.js'; window.tape3DStage=tape3DStage; window.sleeveShot=sleeveShot; window.SHOT=SHOT; window.setLight=setLight; window.LIGHT=LIGHT;`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', logLevel: 'silent',
  plugins: [{ name: 's', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: stubPath })); } }] });
const errs = [];
const dom = new JSDOM(`<div id=st style="width:400px;height:600px"></div>`, { url: `http://localhost:${port}/`, runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const ctx = new Proxy({}, { get: (t, k) => k === 'measureText' ? (s => ({ width: String(s).length * 10 })) : k === 'canvas' ? undefined : (k in t ? t[k] : (() => ({ addColorStop() {} }))), set: (t, k, v) => (t[k] = v, true) });
w.HTMLCanvasElement.prototype.getContext = () => ctx;
w.Element.prototype.getBoundingClientRect = function () { return { left: 100, top: 50, width: 400, height: 600 }; };
Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get: () => 400 }); Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get: () => 600 });
w.ResizeObserver = class { observe() {} disconnect() {} };
w.Image = class { constructor() { this.width = this.naturalWidth = 64; this.height = this.naturalHeight = 64; } set src(v) { this._s = v; setTimeout(() => this.onload && this.onload(), 5); } get src() { return this._s; } };
w.console.warn = (...a) => errs.push(a.join(' ')); w.addEventListener('error', e => errs.push(e.message));
w.HTMLCanvasElement.prototype.toBlob = function (cb) { setTimeout(() => cb({ size: 1 }), 1); }; w.URL.createObjectURL = () => 'blob:shot';
w.eval(out2.outputFiles[0].text);
const st = w.document.getElementById('st'); let rest = null, gateOpen;
const gate = new Promise(r => gateOpen = r);
const ms = (n, d) => d, cssv = n => '';
const t = { id: 'x', title: 'Cowboy Bebop', art: {}, seasons: 4 };
const pileShape = t => Array.from({ length: Math.min(t.seasons || 1, 5) - 1 }, (_, j) => ({ dx: j % 2 ? .02 : -.02, yaw: j % 2 ? 3 : -3, dz: j === 2 ? .1 : 0, flip: j === 1 }));
const S = w.tape3DStage(st, { motion: true, ms, cssv, base: 'vhs/', sleeve: 'tex/slv_08.jpg', art: () => ({ cover: new w.Image(), banner: new w.Image() }), pileShape, onFail: () => errs.push('FELL BACK to flat') });
const done = S.show(t, 1, { gate, onRest: i => rest = i });
const sleep = m => new Promise(r => setTimeout(r, m));
for (let i = 0; i < 60 && !rest; i++) await sleep(100);
let bad = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
check(rest && rest.width > 50 && rest.height > rest.width, 'the 3D tape reports where its sleeve sits, for the landing');
check(rest && Math.abs(rest.yaw - 11.46) < .1 && rest.depth > .1 && rest.perspective > 0, 'and the angle, depth and camera perspective to match');
gateOpen(); await sleep(2600);
const f1 = w.__frames; await sleep(1000);
check(w.__frames - f1 > 30, 'reels keep turning once the tape is out');
const sh = S._shadows();
check(sh.sleeve > .3 && sh.tape > .2, `soft shadows sit under the sleeve and the slid-out cassette (${sh.sleeve.toFixed(2)}, ${sh.tape.toFixed(2)})`);
check(sh.ext > 0 && sh.ext <= 240 && st.querySelector('.t3d-hit[role=button]') && !st.querySelector('canvas.t3d[role]'), 'the canvas runs past the stage for the swing, and clicks go to the stage, not the canvas');
const restL = (rest.left - 100) * (400 + sh.ext) / 400; /* the stub gives every box 400px; the canvas really runs 400 + ext */
check(sh.shift > 0 && restL >= sh.shift + 20, `the resting tape sits right of centre, clear of the season pile (moved ${sh.shift}px, sleeve starts ${Math.round(restL)}px in)`);
const pl = S._pile();
check(pl && pl.n === 3, 'a 4-season show gets a pile of 3 more tapes' + (pl ? ` (got ${pl.n})` : ''));
if (pl && pl.n) {
  check(pl.tapes.every((T, j) => T.spine[2] > .95 && (j === 1 ? T.along[0] < -.95 : T.along[0] > .95)), 'each lies flat with its spine to the camera; one is upside down, the rest read left to right');
  const ys = pl.tapes.map(T => T.end[1]); check(ys.every((y, i) => !i || Math.abs(y - ys[i - 1] - pl.ST * 1.01) < 1e-6) && Math.abs(ys[0] - pl.spot.y - pl.ST / 2) < 1e-6, 'they stack bottom up on the big tape\'s floor, one tape thick each');
  const ndc = (pl.spot.x - pl.camX) / ((pl.camZ - pl.spot.z) * pl.tf * pl.aspect);
  check(Math.abs(ndc - pl.nx) < 1e-6 && Math.abs(pl.nx + 1.5) < 1e-6, 'the pile is centred on the screen\'s left edge, so half of it is off screen');
  check(pl.left === '-100px' && pl.width === '500px', 'its canvas reaches from the screen edge to the stage');
  check(pl.tapes.every(T => Math.hypot(T.p[0] - T.end[0], T.p[1] - T.end[1]) < 1e-6), 'every tape has landed by the time the cassette is out');
}
S.show({ id: 'y', title: 'Mushishi', art: {}, seasons: 1 }, 1, {}); await sleep(2600);
check(S._pile().n === 0, 'switching to a one-season show clears the pile');
const L0 = S._light();
check(Math.abs(L0.exp - .92) < 1e-6 && Math.abs(L0.key - 1.2) < 1e-6, `the 3D tape starts a notch darker than before (brightness ${L0.exp}, main light ${L0.key})`);
w.setLight({ exposure: .7, key: .5, gloss: .6 }); const L1 = S._light();
check(L1.exp === .7 && L1.key === .5 && Math.abs(L1.gloss - .55) < 1e-6 && (L1.pileExp == null || L1.pileExp === .7), 'the lighting panel changes the big tape and the season pile live');
w.setLight({ exposure: .92, key: 1.2, gloss: .15 });
const shotUrl = await w.sleeveShot({ id: 'z', title: 'Odd Taxi', art: {} }, new w.Image(), { base: 'vhs/', sleeve: 'tex/slv_08.jpg' }).catch(e => 'ERR ' + e.message);
const k = w.SHOT.box || {};
check(shotUrl === 'blob:shot', 'a gallery tile can be drawn once from the real sleeve and handed back as an image' + (shotUrl !== 'blob:shot' ? ` (${shotUrl})` : ''));
check(k.r >= 0 && k.r < .01 && k.l >= 0 && Math.abs(k.t - k.b) < .01 && Math.min(k.l, k.t) < .02, `the sleeve fills the tile, right edge flush so the tape sliver hides behind it (l ${(k.l||0).toFixed(3)} r ${(k.r||0).toFixed(3)} t ${(k.t||0).toFixed(3)} b ${(k.b||0).toFixed(3)})`);
check(errs.length === 0, 'model loads with no errors and no fallback' + (errs.length ? ': ' + errs.join(' | ') : ''));
srv.close(); process.exit(bad ? 1 : 0);
