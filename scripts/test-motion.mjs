// Checks the cassette's slide-out path is one continuous move: no stop partway, never pushes forward through the
// sleeve front, and only drops back behind the sleeve once it is nearly clear of the open side.
import { build } from 'esbuild';
const out = await build({ stdin: { contents: "export { cassettePath, pathAt, cubicBezier } from './src/tape3d.js';", resolveDir: process.cwd() },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
  plugins: [{ name: 'three-stub', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: new URL('./test-shims/three-stub.js', import.meta.url).pathname })); } }] });
const { cassettePath, pathAt, cubicBezier } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
let bad = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const E = cubicBezier(.45, 0, .2, 1);
check(E(0) === 0 && E(1) === 1 && [...Array(99)].every((_, i) => E((i + 1) / 100) >= E(i / 100)), 'easing runs 0 to 1 without going backwards');
const dims = { SW: .1, SH: .18, ST: .025 };
for (const mode of ['side', 'upright']) {
  const c = cassettePath(mode, dims), N = 400, pts = [...Array(N + 1)].map((_, i) => pathAt(c, i / N));
  const sp = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y, p.z - pts[i].z, (p.ry - pts[i].ry) * .05, (p.rz - pts[i].rz) * .05) * N);
  const mean = sp.reduce((a, b) => a + b) / sp.length, mid = sp.slice(N * .08, N * .92), low = Math.min(...mid);
  check(low > mean * .25, `${mode}: keeps moving the whole way (slowest middle speed ${(low / mean * 100).toFixed(0)}% of average)`);
  check(pts.every(p => p.z <= 1e-9), `${mode}: never moves forward into the sleeve front`);
  const early = pts.filter(p => p.x < dims.SW * .95 && pts.indexOf(p) < N / 2);
  check(early.every(p => Math.abs(p.y) < 1e-9 && Math.abs(p.z) < 1e-9 && Math.abs(p.ry) < 1e-9 && Math.abs(p.rz) < 1e-9), `${mode}: slides straight out sideways until it clears the sleeve (no lift or turn inside the slot)`);
  const firstBack = pts.find(p => p.z < -dims.ST * .05);
  check(firstBack.x >= dims.SW * .8, `${mode}: drops back only once ${(firstBack.x / dims.SW * 100).toFixed(0)}% of the way clear`);
  const e = pts[N]; check(Math.abs(e.z) > dims.ST, `${mode}: settles behind the sleeve`);
  const sMin = Math.min(...pts.map(p => p.sx)), relMax = Math.max(...pts.map(p => p.x)), absMax = Math.max(...pts.map(p => p.x + p.sx));
  check(sMin <= -dims.SW * .5 && Math.abs(pts[0].sx) < 1e-9 && Math.abs(pts[N].sx) < 1e-6, `${mode}: sleeve drifts left ${(-sMin / dims.SW).toFixed(2)} sleeve widths and comes back to rest`);
  const inside = pts[N].x < relMax - dims.SW * .15;   /* it comes back in (side); upright settles beside the sleeve instead */
  if (!inside) check(relMax <= pts[N].x + dims.SW * .2, `${mode}: settles beside the sleeve without swinging far past it`);
  if (inside) check(absMax <= relMax * .65, `${mode}: the cassette travels ${(absMax / relMax * 100).toFixed(0)}% as far on screen as it pulls away from the sleeve`);
  const sv = pts.slice(1).map((p, i) => Math.abs(p.sx - pts[i].sx) * N), peakAt = pts.findIndex(p => p.sx === sMin) / N, gapAt = pts.findIndex(p => p.x === relMax) / N;
  if (inside) check(Math.abs(peakAt - gapAt) < .15, `${mode}: sleeve and cassette are furthest apart at the same moment (${peakAt.toFixed(2)} vs ${gapAt.toFixed(2)})`);
}
{ const a = cassettePath('side', dims), b = cassettePath('side', dims, { x: 1, y: -.1 }), e = pathAt(b, 1), m0 = pathAt(a, .4), m1 = pathAt(b, .4);
  check(Math.abs(e.x - dims.SW) < 1e-9 && Math.abs(e.y + dims.SH * .1) < 1e-9 , 'the cassette\'s rest spot can be moved (X and Y)'); }
{ const d2 = { ...dims, CW: dims.SW * .95 }, c = cassettePath('side', d2), rel = Math.max(...[...Array(401)].map((_, i) => pathAt(c, i / 400).x));
  check(rel >= d2.CW && rel <= d2.CW + dims.SW * .2, `side: pulls away just far enough to clear the sleeve (${(rel / dims.SW).toFixed(2)} sleeve widths, cassette is 0.95)`); }
process.exit(bad ? 1 : 0);
