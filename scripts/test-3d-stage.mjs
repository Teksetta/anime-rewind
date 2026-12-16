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
const out2 = await build({ stdin: { contents: `import {tape3DStage} from './src/tape3d.js'; window.tape3DStage=tape3DStage;`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', logLevel: 'silent',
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
w.eval(out2.outputFiles[0].text);
const st = w.document.getElementById('st'); let rest = null, gateOpen;
const gate = new Promise(r => gateOpen = r);
const ms = (n, d) => d, cssv = n => '';
const t = { id: 'x', title: 'Cowboy Bebop', art: {} };
const S = w.tape3DStage(st, { motion: true, ms, cssv, base: 'vhs/', sleeve: 'tex/slv_08.jpg', art: () => ({ cover: new w.Image(), banner: new w.Image() }), onFail: () => errs.push('FELL BACK to flat') });
const done = S.show(t, 1, { gate, onRest: i => rest = i });
const sleep = m => new Promise(r => setTimeout(r, m));
for (let i = 0; i < 60 && !rest; i++) await sleep(100);
let bad = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
check(rest && rest.width > 50 && rest.height > rest.width, 'the 3D tape reports where its sleeve sits, for the landing');
check(rest && Math.abs(rest.yaw - 11.46) < .1 && rest.depth > .1 && rest.perspective > 0, 'and the angle, depth and camera perspective to match');
gateOpen(); await sleep(2600);
const f1 = w.__frames; await sleep(1000);
check(w.__frames - f1 > 30, 'reels keep turning once the tape is out');
check(errs.length === 0, 'model loads with no errors and no fallback' + (errs.length ? ': ' + errs.join(' | ') : ''));
srv.close(); process.exit(bad ? 1 : 0);
