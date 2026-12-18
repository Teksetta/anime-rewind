/* Ramen Rewind neon sign (renamed from Anime Rewind on Dec 18; same tubes, colours and timings): the load-in, then the lit sign living in its home at the top left.
   Ported from the locked prototype (anime-picker/neon-sign/locked-2026-12-16). Every look, timing and sound value here
   is the tuned one, listed in neon-sign/PORT-NOTES.md: change them there first, on purpose.
   Runs on three r170 through the "three-neon" npm alias so the glass, bloom and colour match the prototype exactly;
   the rest of the app stays on three 0.128. Post-processing addons are copied into ./vendor for the same reason.
   Lettering: traced from Eli's Firefly sign (paths.js). Sounds: Eli's Epidemic Sound files in public/sfx/neon/.

   neonIntro() takes over the #intro overlay: the sign comes out of the shadows, the chain pulls (or you pull it),
   the tubes flicker on, the lit sign holds centre for a beat, then glides to the top left as the page fades in.
   Skip, Escape, Enter or Space jump to the lit sign in its home. With reduced motion, or a repeat visit when
   CONFIG.introEveryVisit is false, it starts there. In its home the chain still works (pull it, or bat it with the
   cursor), clicking the sign goes home like the old text logo, the sound follows the Sound button, and with the
   lights on the neon steps aside for the regular printed sign. */
import * as THREE from 'three-neon';
import { EffectComposer } from './vendor/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/postprocessing/OutputPass.js';
import { PATHS } from './paths.js';
import { CONFIG } from '../config.js';
import { store } from '../lib/store.js';
import './neon.css';

const SOUNDS = {chain:'sfx/neon/chain_pull.mp3', on:'sfx/neon/light_on.mp3', hum:'sfx/neon/hum_loop.wav'};
let running = null;

export function neonIntro(){
  if (running) return running;
  return running = new Promise((resolve, reject) => {
    let renderer;
    try { renderer = new THREE.WebGLRenderer({antialias:true}); }
    catch (e){ running = null; reject(e); return; }
    try { run(renderer, resolve); }
    catch (e){           // leave the page as it was, so the text intro can take over
      running = null;
      renderer.domElement.remove(); document.getElementById('neonHint')?.remove();
      document.getElementById('intro')?.classList.remove('neon');
      try { renderer.dispose(); } catch (_){}
      reject(e);
    }
  });
}

function run(renderer, resolve){
const D = document, B = D.body, ov = D.getElementById('intro');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const seen = store.get('introSeen', false); store.set('introSeen', true);
const instant = reduce || !ov || (!CONFIG.introEveryVisit && seen);
const lightsOn = () => B.classList.contains('lights-on');

/* ---------- renderer, scene, camera ---------- */
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0;
const cv = renderer.domElement;
cv.id = 'neon'; cv.setAttribute('aria-hidden', 'true');
B.appendChild(cv);
const hint = D.createElement('div');
hint.id = 'neonHint'; hint.setAttribute('aria-hidden', 'true'); hint.textContent = 'Pull the chain ↓';
B.appendChild(hint);
if (ov) ov.classList.add('neon');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);   // black = see-through: the canvas is screen-blended over the page
const camera = new THREE.PerspectiveCamera(32, innerWidth/innerHeight, 0.1, 100);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.7, 0.4, 0.84);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* off-state lighting: just enough to read the glass */
const hemi = new THREE.HemisphereLight(0x8890a8, 0x120c10, 0.35);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xdfe6ff, 0.9);
key.position.set(2.5, 4, 6);
scene.add(key);

/* no wall and no board: the tubes float on the page, held by their clear clips */

/* ---------- the sign ---------- */
const sign = new THREE.Group();
scene.add(sign);

const S = 0.001; // font units -> world
const V = (x,y) => new THREE.Vector2(x,y);
function place(strokes, sx, sy, dx, dy){
  return strokes.map(s => s.map(([x,y]) => V(x*sx+dx, y*sy+dy)));
}
// Layout, lettering and colour traced from Eli's Firefly sign: every letter is an outline loop of tube.
const toV = o => o.pts.map(([x,y]) => V(x,y));
const LETTERS = [];   // [{g, c, closed, paths}] in reading order
for (const o of PATHS){
  let L = LETTERS.find(l => l.g === o.g);
  if (!L){ L = {g:o.g, c:o.c, items:[]}; LETTERS.push(L); }
  L.items.push({pts:toV(o), closed:o.closed});
}

/* smooth a polyline into a neon-like bend: subdivide, then Chaikin corner cuts */
// glass is heated and bent, so every corner gets a real bend radius (a few tube widths)
const BEND = 0.05;
function fillet(pts, R){
  const out = [pts[0].clone()];
  for (let i=1;i<pts.length-1;i++){
    const p = pts[i], a = pts[i-1].clone().sub(p), b = pts[i+1].clone().sub(p);
    const la = a.length(), lb = b.length();
    a.divideScalar(la); b.divideScalar(lb);
    const inner = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1)), turn = Math.PI - inner;
    if (turn < 0.06){ out.push(p.clone()); continue; }
    const t = Math.min(R/Math.tan(inner/2), la*0.45, lb*0.45);
    const s0 = p.clone().addScaledVector(a, t), s1 = p.clone().addScaledVector(b, t);
    const n = Math.max(3, Math.ceil(turn/0.15));
    for (let k=0;k<=n;k++){
      const u = k/n, w0 = (1-u)*(1-u), w1 = 2*u*(1-u), w2 = u*u;
      out.push(new THREE.Vector2(s0.x*w0 + p.x*w1 + s1.x*w2, s0.y*w0 + p.y*w1 + s1.y*w2));
    }
  }
  out.push(pts[pts.length-1].clone());
  return out;
}
function smooth(raw, closed){
  let pts = raw.filter((v,i) => i===0 || v.distanceTo(raw[i-1]) > 1e-4);
  if (closed){        // start a loop mid-segment so its first corner bends like the rest
    const u = pts.slice(0, -1), m = u[0].clone().lerp(u[1], 0.5);
    pts = [m, ...u.slice(1), u[0], m.clone()];
  }
  if (pts.length > 2) pts = fillet(pts, BEND);
  const dense = [];
  for (let i=0;i<pts.length-1;i++){
    const a = pts[i], b = pts[i+1], n = Math.max(1, Math.ceil(a.distanceTo(b)/0.05));
    for (let k=0;k<n;k++) dense.push(a.clone().lerp(b, k/n));
  }
  dense.push(pts[pts.length-1].clone());
  let p = dense.filter((v,i)=> i===0 || v.distanceTo(dense[i-1]) > 1e-4);
  for (let it=0; it<2; it++){
    const q = [p[0]];
    for (let i=0;i<p.length-1;i++) q.push(p[i].clone().lerp(p[i+1],0.25), p[i].clone().lerp(p[i+1],0.75));
    q.push(p[p.length-1]);
    p = q;
  }
  return p;
}

const Z = 0.07;          // tube centre in front of the board face
const BOARD_FACE = -0.02;
const neonGroups = [];   // {name, level, mats:[{m,kind}], lights:[], keys}

function neonMaterials(hex){
  const c = new THREE.Color(hex);
  const offTint = c.clone().lerp(new THREE.Color(0xe8e4ea), 0.62).multiplyScalar(0.4);
  const core = new THREE.MeshStandardMaterial({color:offTint, roughness:0.32, metalness:0,
    emissive:c.clone().lerp(new THREE.Color(0xffffff),0.04), emissiveIntensity:0});
  const glass = new THREE.MeshPhysicalMaterial({color:c.clone().lerp(new THREE.Color(0xffffff),0.4), roughness:0.08,
    metalness:0, transparent:true, opacity:0.28, depthWrite:false, clearcoat:1, clearcoatRoughness:0.05,
    emissive:c, emissiveIntensity:0});
  return {core, glass};
}

const clipMat = new THREE.MeshStandardMaterial({color:0x9aa0a8, roughness:0.35, metalness:0.6});
const capMat  = new THREE.MeshStandardMaterial({color:0x07060a, roughness:0.6});
const tubeGeos = [];

function addTube(points, r, mats, parent, closed){
  const p3 = points.map(v => new THREE.Vector3(v.x, v.y, Z));
  const curve = new THREE.CatmullRomCurve3(p3, false, 'centripetal');
  const len = curve.getLength();
  const segs = Math.max(16, Math.ceil(len*160));
  const core = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, r, 12, false), mats.core);
  const glass = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, r*1.3, 14, false), mats.glass);
  glass.renderOrder = 2;
  parent.add(core, glass);
  // every open end is a rounded, sealed glass cap that glows to the tip;
  // the blacked-out electrode drops from behind the cap through the board
  if (!closed){
    for (const t of [0,1]){
      const at = curve.getPointAt(t);
      const cc = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), mats.core); cc.position.copy(at);
      const gc = new THREE.Mesh(new THREE.SphereGeometry(r*1.3, 18, 12), mats.glass); gc.position.copy(at); gc.renderOrder = 2;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(r*0.7, r*0.7, Z - BOARD_FACE - r*0.6, 10), capMat);
      stem.rotation.x = Math.PI/2; stem.position.set(at.x, at.y, (Z - r*0.6 + BOARD_FACE)/2);
      parent.add(cc, gc, stem);
    }
  }
  // clear standoff clips holding the tube off the board
  const n = len > 0.9 ? 3 : len > 0.35 ? 2 : 1;
  for (let i=0;i<n;i++){
    const t = n === 1 ? 0.5 : 0.12 + 0.76*i/(n-1);
    const at = curve.getPointAt(t);
    const clip = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, Z-BOARD_FACE, 8), clipMat);
    clip.rotation.x = Math.PI/2;
    clip.position.set(at.x, at.y, (Z+BOARD_FACE)/2);
    parent.add(clip);
  }
}

function makeGroup(name, hex, items, r, lightPos, lightPower, parent){
  const mats = neonMaterials(hex);
  const g = {name, hex, level:0, mats, lights:[], keys:null, start:0, power:lightPower, idle:1, glow:GLOW[hex], paths:[], closed:[], phase:neonGroups.length*0.35};
  for (const it of items){ const p = smooth(it.pts, it.closed); g.paths.push(p); g.closed.push(it.closed); addTube(p, r, mats, parent, it.closed); }
  for (const p of lightPos){
    const L = new THREE.PointLight(hex, 0, 8, 2);
    L.position.set(p[0], p[1]-0.15, 2.0); parent.add(L); g.lights.push(L);
  }
  neonGroups.push(g);
  return g;
}

const PINK = 0xff2ae6, CYAN = 0x12e8f0, AMBER = 0xffa62b;
const GLOW = {[PINK]:2.75, [CYAN]:1.15, [AMBER]:2.0};
const TUBE_R = 0.0155;   // thin, even tube like the reference work
const cx = l => { let s=0,n=0; for (const it of l.items) for (const v of it.pts){ s+=v.x; n++; } return s/n; };
/* the mark after REWIND: the ramen bowl (bw*, Eli's Firefly reference: pink bowl, cyan steam and ◀◀) or the rewind arrows (ar*),
   picked by CONFIG.signMark; the other one isn't built */
const MARK = CONFIG.signMark === 'arrows' ? 'ar' : 'bw', isMark = g => /^(ar|bw)\d/.test(g);
const pinkL = LETTERS.filter(l => l.c === 'p' && !isMark(l.g)), markPL = LETTERS.filter(l => l.c === 'p' && isMark(l.g) && l.g.startsWith(MARK)), cyanL = LETTERS.filter(l => l.c === 'c' && (!isMark(l.g) || l.g.startsWith(MARK)));
// one group per letter so each catches on its own; a few carry the coloured spill light
// each line of lettering lives in its own group: stacked for the title screen, side by side in the top bar
const lineP = new THREE.Group(), lineC = new THREE.Group(), lineB = new THREE.Group(); sign.add(lineP, lineC, lineB);
/* Dec 18, traced from Eli's flat Firefly drawing: the bowl stands big on the left of both lines and the paths are centred
   around it. The arrows version has no bowl, so its two lines shift back to the middle (OFF) on the title screen. */
const BOWL = MARK === 'bw';
const markParent = BOWL ? lineB : lineC;
const ctr = ls => { const b = new THREE.Box2(); for (const l of ls) for (const it of l.items) for (const v of it.pts) b.expandByPoint(new THREE.Vector2(v[0] ?? v.x, v[1] ?? v.y)); const c = b.getCenter(new THREE.Vector2()); return [c.x, c.y]; };
const letterL = cyanL.filter(l => !isMark(l.g)), arrowL = cyanL.filter(l => isMark(l.g));   /* arrowL: the mark's tubes, bowl or arrows */
/* the layout comes from the traced paths: what lights is centred (OFF), framed (BW, BH) and lit from the middle of each line */
const box2 = ls => { const b = new THREE.Box2(); for (const l of ls) for (const it of l.items) for (const v of it.pts) b.expandByPoint(v); return b; };
const SB = box2([...pinkL, ...letterL, ...arrowL, ...markPL]), SC = SB.getCenter(new THREE.Vector2());
const OFF = new THREE.Vector2(-SC.x, 0.02 - SC.y);
const BW = SB.max.x - SB.min.x + 0.55, BH = SB.max.y - SB.min.y + 0.45, BY = 0.02;
const yP = box2(pinkL).getCenter(new THREE.Vector2()).y, yC = box2(letterL).getCenter(new THREE.Vector2()).y;
const animeGroups = pinkL.map((l,i) => makeGroup('anime'+i, PINK, l.items, TUBE_R, (i===0||i===3) ? [[cx(l),yP]] : [], 0.4, lineP));
const wordLetters = letterL.map((l,i) => makeGroup("word"+l.g, CYAN, l.items, TUBE_R, (i===1||i===4) ? [[cx(l),yC]] : [], 0.3, lineC));
const gArrows = makeGroup('arrows', CYAN, arrowL.flatMap(l => l.items), TUBE_R, [ctr(arrowL)], 0.3, markParent);
/* the bowl's pink tubes (bowl, foot, noodles, chopsticks); none in the arrows version */
const gMarkP = markPL.length ? makeGroup('bowl', PINK, markPL.flatMap(l => l.items), TUBE_R, [ctr(markPL)], 0.3, markParent) : null;

/* jumpers: painted-black wire carrying the circuit from one tube to the next, run flat along the board */
const jumperMat = new THREE.MeshStandardMaterial({color:0x0a090c, roughness:0.3, metalness:0.05});
function addJumper(a, b, r, parent){
  const dir = b.clone().sub(a), len = dir.length(); if (len < 1e-3) return; dir.normalize();
  const zb = BOARD_FACE + 0.012, sag = Math.min(0.08, len*0.12);
  const P = (v, z) => new THREE.Vector3(v.x, v.y, z);
  const a1 = a.clone().addScaledVector(dir, 0.03), b1 = b.clone().addScaledVector(dir, -0.03);
  const mid = a.clone().lerp(b, 0.5); mid.y -= sag;
  const curve = new THREE.CatmullRomCurve3([P(a,zb), P(a1.clone().lerp(mid,0.3),zb), P(mid,zb), P(b1.clone().lerp(mid,0.3),zb), P(b,zb)], false, 'centripetal');
  parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.ceil(len*90)+20, r*0.45, 8, false), jumperMat));
}
// wire each tube to the next at their closest electrode ends (any point on a closed loop)
function ends(g){ return g.paths.map((p,i) => g.closed[i] ? p.filter((_,k) => k%6===0) : [p[0], p[p.length-1]]); }
function wire(groups, parent){
  const sets = groups.flatMap(ends);
  for (let i=0;i<sets.length-1;i++){
    let best = null;
    for (const a of sets[i]) for (const b of sets[i+1]){ const d = a.distanceTo(b); if (!best || d < best[0]) best = [d,a,b]; }
    if (best) addJumper(best[1], best[2], TUBE_R, parent);
  }
}
wire(animeGroups, lineP);
if (BOWL){ wire(wordLetters, lineC); wire([gMarkP, gArrows].filter(Boolean), lineB); } else wire([...wordLetters, gArrows], lineC);
// the horizontal lockup for the top bar (Eli, Dec 16): "Ramen" then "REWIND" on one line, sharing a baseline
const bounds = ls => { const b = new THREE.Box2(); for (const l of ls) for (const it of l.items) for (const v of it.pts) b.expandByPoint(v); return b; };
// "Ramen" is scaled down to the height of "REWIND" so the line reads evenly across (Eli, Dec 16); it keeps its script
const bP0 = bounds(pinkL), bC = bounds(BOWL ? letterL : cyanL), LOCK_GAP = 0.3;
const bL = bounds(letterL);   /* match "Ramen" to REWIND's letters; the bowl's steam and chopsticks may rise above them */
const lockK = (bL.max.y - bL.min.y)/(bP0.max.y - bP0.min.y);
const bP = new THREE.Box2(bP0.min.clone().multiplyScalar(lockK), bP0.max.clone().multiplyScalar(lockK));
/* in the bar the bowl leads the line, a little taller than the words (it spills a few pixels above and below the
   words' slot, into the bar's own height), everything centred on one line */
const bB = BOWL ? bounds([...markPL, ...arrowL]) : null, BOWL_K = 1.35, GAP_B = 0.2;
/* Dec 18 (Eli: "kill the wordmark but keep the logo and make it bigger"): with CONFIG.topLogo 'bowl' the bar shows the
   ramen bowl alone, sized by --logo-h in theme.css; 'lockup' brings back the bowl + "Ramen REWIND" line */
const BAR_BOWL = BOWL && CONFIG.topLogo !== 'lockup';
const kB = BAR_BOWL ? 1 : BOWL ? BOWL_K*(bL.max.y - bL.min.y)/(bB.max.y - bB.min.y) : 1;
const wB = BOWL ? kB*(bB.max.x - bB.min.x) + GAP_B : 0;
const HW = BAR_BOWL ? bB.max.x - bB.min.x : wB + (bP.max.x - bP.min.x) + LOCK_GAP + (bC.max.x - bC.min.x);
const HH = BAR_BOWL ? bB.max.y - bB.min.y : Math.max(bP.max.y - bP.min.y, bC.max.y - bC.min.y);
const lockB = BOWL ? new THREE.Vector2(-HW/2 - kB*bB.min.x, -kB*(bB.min.y + bB.max.y)/2) : new THREE.Vector2();
if (BAR_BOWL) B.classList.add('bar-bowl');
const lockP = new THREE.Vector2(-HW/2 + wB - bP.min.x, -(bP.min.y + bP.max.y)/2);
const lockC = new THREE.Vector2(-HW/2 + wB + (bP.max.x - bP.min.x) + LOCK_GAP - bC.min.x, -(bC.min.y + bC.max.y)/2);
D.documentElement.style.setProperty('--lockup-ratio', (HW/HH).toFixed(3));
/* lights on: the same one-line lockup, drawn from the same tube paths as a flat SVG in the #home button, so day mode shows
   this sign (switched off in daylight: tinted glass with a highlight) instead of the old text logo (Eli, Dec 16) */
try {
  const home0 = D.getElementById('home');
  if (home0 && !home0.querySelector('svg.lockup-day')){
    const f = n => n.toFixed(4), out = [], back = [];
    const P = (v, k, o) => f(v.x*k + o.x) + ' ' + f(-(v.y*k + o.y));
    /* the rewind arrows stay drawn as tubes (glass with a highlight, frosted backer behind them) */
    const line = (ls, k, o, cls) => { for (const l of ls) for (const it of l.items){
      const pts = smooth(it.pts, it.closed); if (pts.length < 2) continue;
      const d = 'M' + pts.map(v => P(v, k, o)).join('L');
      /* the backer: the same path drawn very wide, so it follows the tube like acrylic cut to the sign's shape */
      back.push(`<path d="${d}" style="stroke-width:calc(${f(TUBE_R*2*k)}px * var(--day-backer-w,5))"/>`);
      out.push(`<path class="${cls}" d="${d}" stroke-width="${f(TUBE_R*2*k)}"/>`, `<path class="${cls} hl" d="${d}" stroke-width="${f(TUBE_R*.7*k)}"/>`); } };
    /* the words go solid in daylight (Eli, Dec 17 call: the thin tubes were hard to read on a light page). Each letter is
       traced as a run of open tube segments around its outline: a segment that nearly closes on itself is its own ring
       (a counter like the hole in A or R), the rest are joined end to nearest end into one outline, then filled even-odd.
       A stroke of the same colour along the outline rounds the corners like the bent glass. */
    const solid = (ls, k, o, cls, script) => { for (const l of ls){
      if (script){ for (const it of l.items){ const pts = smooth(it.pts, it.closed); if (pts.length < 2) continue;
        out.push(`<path class="${cls} bold" d="M${pts.map(v => P(v, k, o)).join('L')}${it.closed ? 'Z' : ''}" stroke-width="${f(TUBE_R*2*k*2.4)}"/>`); } continue; }
      const rings = [], rest = [];
      for (const it of l.items){
        const pts = smooth(it.pts, it.closed); if (pts.length < 2) continue;
        (it.closed || pts[0].distanceTo(pts[pts.length-1]) < 0.1 ? rings : rest).push(pts);
      }
      if (rest.length){
        let ch = rest.shift().slice();
        while (rest.length){
          const e = ch[ch.length-1]; let best = null;
          rest.forEach((r, i) => { for (const rev of [0,1]){ const q = rev ? r[r.length-1] : r[0], dd = e.distanceTo(q); if (!best || dd < best[0]) best = [dd, i, rev]; } });
          const r = rest.splice(best[1], 1)[0]; ch = ch.concat(best[2] ? r.slice().reverse() : r);
        }
        rings.push(ch);
      }
      const d = rings.map(r => 'M' + r.map(v => P(v, k, o)).join('L') + 'Z').join('');
      out.push(`<path class="${cls} solid" d="${d}" fill-rule="evenodd" stroke-width="${f(TUBE_R*2*k)}"/>`);
    } };
    if (!BAR_BOWL){ solid(pinkL, lockK, lockP, 'p', true); solid(letterL, 1, lockC, 'c'); } line(arrowL, BOWL ? kB : 1, BOWL ? lockB : lockC, 'c'); line(markPL, kB, lockB, 'p');
    /* lights on only: a light see-through fill behind the arrow tubes (Eli, Dec 16: "in light mode lets fill the back in with a
       light transparent fill"; since Dec 17 the letters are solid, so it backs the arrows only). Knobs in theme.css */
    home0.insertAdjacentHTML('beforeend', `<svg class="lockup-day" aria-hidden="true" viewBox="${f(-HW/2)} ${f(-HH/2)} ${f(HW)} ${f(HH)}" preserveAspectRatio="xMinYMid meet"><g class="bk">${back.join('')}</g>${out.join('')}</svg>`);
  }
} catch (e){ console.warn('Day lockup unavailable, keeping the text logo', e); }

/* haze: two slow layers of soft noise in front of the board that only show where the neon lights them */
const fogVert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const fogFrag = `
varying vec2 vUv; uniform float uTime, uPink, uCyan, uAmber, uSeed, uAmt;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i=0;i<5;i++){ v += a*n(p); p = p*2.03 + vec2(17.,9.); a *= .5; } return v; }
void main(){
  vec2 p = vUv*vec2(3.4,1.7) + uSeed;
  float t = uTime*.03;
  vec2 q = vec2(fbm(p + vec2(t,-t*.6)), fbm(p + vec2(-t*.7,t*.4) + 5.2));
  float f = smoothstep(.38, .9, fbm(p + q*1.7 + vec2(t*.9, t*.2)));
  vec2 c = (vUv - .5)*vec2(1., 1.3);
  float m = exp(-dot(c,c)*6.5)
          * smoothstep(0.,.15,vUv.x)*smoothstep(1.,.85,vUv.x)*smoothstep(0.,.15,vUv.y)*smoothstep(1.,.85,vUv.y);
  vec3 col = vec3(1.,.16,.76)*uPink*smoothstep(.3,.75,vUv.y)
           + vec3(.16,.86,1.)*uCyan*smoothstep(.72,.28,vUv.y)
           + vec3(1.,.62,.16)*uAmber*smoothstep(.55,.85,vUv.x)*smoothstep(.45,.75,vUv.y)
           + vec3(.03);
  gl_FragColor = vec4(col*f*m*uAmt, 1.);
}`;
const fogs = [[BW*1.424,BH*1.79,0.32,0.0,0.24],[BW*1.705,BH*2.22,0.6,3.7,0.17]].map(([w,h,z,sd,amt]) => {
  const mat = new THREE.ShaderMaterial({vertexShader:fogVert, fragmentShader:fogFrag, transparent:true, depthWrite:false,
    blending:THREE.AdditiveBlending, uniforms:{uTime:{value:0}, uPink:{value:0}, uCyan:{value:0}, uAmber:{value:0}, uSeed:{value:sd}, uAmt:{value:amt}}});

  mat.userData.base = amt;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w,h), mat);
  m.position.set(0, 0.02, z); m.renderOrder = 5; sign.add(m);
  return m;
});
// haze drifts on its own between none and 30% of the original full-strength fog (Eli's tuned level)
const hazeMax = 0.3, breathe = true;
function hazeAt(now){
  if (!breathe || reduce) return hazeMax;
  // two slow, out-of-step waves so the drift never feels like a metronome
  const w = 0.5 + 0.32*Math.sin(now*0.42) + 0.18*Math.sin(now*0.17 + 1.3);
  return hazeMax * THREE.MathUtils.smoothstep(w, 0.08, 0.92);
}


/* layout bounds of the lettering (used for framing, the chain and the corner dock) */
const steel = new THREE.MeshStandardMaterial({color:0xb8bcc4, roughness:0.25, metalness:0.95});

/* pull chain hanging from a small switch box fixed to the sign, so it travels with the logo */
const chain = new THREE.Group();
/* hangs just past the tail of "Ramen" (its right-most point), where a lead runs to it from the switch box */
const TAIL = pinkL.flatMap(l => l.items.flatMap(it => it.pts)).reduce((a, v) => v.x > a.x ? v : a);
const CX = TAIL.x + 0.09 + OFF.x, CUP = 0, CLEN = 0.42, CTOP = TAIL.y + 0.02 + OFF.y;
const switchBox = new THREE.Group(); sign.add(switchBox);
{
  const housing = new THREE.MeshStandardMaterial({color:0x0b0a0e, roughness:0.45, metalness:0.2});
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.07), housing);
  box.position.set(CX, CTOP + 0.05, 0.06); switchBox.add(box);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.004, 8, 16), steel);
  eye.position.set(CX, CTOP - 0.004, 0.08); switchBox.add(eye);
  // black lead from the switch to the tail of the n
  const a = new THREE.Vector3(CX - 0.06, CTOP + 0.06, BOARD_FACE + 0.012), b = new THREE.Vector3(TAIL.x + OFF.x, TAIL.y + OFF.y, BOARD_FACE + 0.012);
  const lead = new THREE.CatmullRomCurve3([a, a.clone().lerp(b,0.5).add(new THREE.Vector3(0,-0.02,0)), b]);
  switchBox.add(new THREE.Mesh(new THREE.TubeGeometry(lead, 24, TUBE_R*0.45, 8), jumperMat));
}
{
  const bead = new THREE.SphereGeometry(0.011, 10, 8);
  // spare beads ride up inside the switch box and feed out as the chain is pulled
  chain.userData.spare = [];
  for (let k = 7; k >= 1; k--){
    const b = new THREE.Mesh(bead, steel); b.position.set(0, k*0.026, 0); b.visible = false;
    chain.add(b); chain.userData.spare.push(b);
  }
  chain.userData.beads = [];
  for (let y = 0; y < CLEN; y += 0.026){
    const b = new THREE.Mesh(bead, steel); b.position.set(0, -y, 0); chain.add(b);
    chain.userData.beads.push({m: b, s: y / CLEN});
  }
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.11, 18),
    new THREE.MeshStandardMaterial({color:0xc9a24a, roughness:0.3, metalness:0.9}));
  handle.position.y = -CLEN - 0.06; chain.add(handle); chain.userData.handleIndex = chain.children.length-1;
  chain.position.set(CX, CTOP, 0.08);
  chain.userData.hit = new THREE.Mesh(new THREE.BoxGeometry(0.3, CLEN + 0.3, 0.3), new THREE.MeshBasicMaterial({visible:false}));
  chain.userData.hit.position.y = -(CLEN + 0.1)/2; chain.add(chain.userData.hit);
}
sign.add(chain);


/* Eli's sounds (Epidemic Sound, his licence): chain pull trimmed to the main clink, the fluorescent
   switch-on, and a 6 s seamless loop cut from his separate hum recording. They follow the app's Sound button. */
const soundBtn = D.getElementById('soundBtn');
const soundPref = () => !!soundBtn && soundBtn.getAttribute('aria-pressed') === 'true';

/* ---------- sound ---------- */
let ac = null, hum = null, soundOn = soundPref(), bufs = {}, onSrc = null;
// the files download straight away (small), and decode once the browser allows sound
const raw = {};
for (const [k, url] of Object.entries(SOUNDS)){
  fetch(url).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => { raw[k] = b; if (ac) decodeOne(k); }).catch(() => {});
}
setTimeout(() => prime(), 0);
function decodeOne(k){
  const b = raw[k]; if (!b) return; raw[k] = null;
  ac.decodeAudioData(b).then(d => { bufs[k] = d; if (k === 'hum') startHum(); }).catch(() => {});
}
function decodeAll(){ for (const k of Object.keys(SOUNDS)) decodeOne(k); }
function startHum(){
  const src = ac.createBufferSource(); src.buffer = bufs.hum; src.loop = true;
  src.connect(hum); src.start();
}
// the audio context is made (paused) and the sounds decoded as soon as they arrive, so the very first pull already has
// its real clink; the browser only lets it play once the visitor has clicked or pressed a key, which the pull itself is
function prime(){
  if (!soundOn || ac) return;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    hum = ac.createGain(); hum.gain.value = 0; hum.connect(ac.destination);
    decodeAll();
  } catch(e){ ac = null; }
}
function audio(){
  if (!gestured && navigator.userActivation?.hasBeenActive) gestured = true;   // a click before this loaded counts too
  if (!soundOn) return null;
  prime();
  if (!ac || !gestured) return null;
  try { if (ac.state === 'suspended') ac.resume(); } catch(e){}
  return ac;
}
function play(name, gain, offset = 0, when = 0, dur = undefined){
  const a = audio(); if (!a || !bufs[name]) return null;
  const src = a.createBufferSource(); src.buffer = bufs[name];
  const g = a.createGain(); g.gain.value = gain;
  src.connect(g); g.connect(a.destination); src.start(a.currentTime + when, offset, dur);
  return {src, g};
}
function click(){
  // the recorded pull starts right on its main clink, so it lands the moment the switch trips
  if (play('chain', 0.55)) return;
  const a = audio(); if (!a) return;
  const len = Math.floor(a.sampleRate*0.04), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i=0;i<len;i++) d[i] = (Math.random()*2-1) * Math.pow(1-i/len, 6);
  const src = a.createBufferSource(); src.buffer = buf;
  const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
  const g = a.createGain(); g.gain.value = 0.5;
  src.connect(hp); hp.connect(g); g.connect(a.destination); src.start();
}
const ON_STEADY = 3.05;   // seconds into the switch-on clip where its buzz settles
function lightOnSound(bootSecs){
  stopLightOn();
  // skip into the clip so its buzz settles about when the last tube catches
  const off = THREE.MathUtils.clamp(ON_STEADY - bootSecs, 0, 1.4);
  onSrc = play('on', 0.6, off, 0.1);
}
function stopLightOn(){
  if (!onSrc || !ac) return;
  onSrc.g.gain.setTargetAtTime(0, ac.currentTime, 0.04);
  onSrc.src.stop(ac.currentTime + 0.3); onSrc = null;
}

if (soundBtn) new MutationObserver(() => {
  const on = soundPref(); if (on === soundOn) return;
  soundOn = on;
  if (!on){ if (hum){ hum.gain.cancelScheduledValues(ac.currentTime); hum.gain.setTargetAtTime(0, ac.currentTime, 0.05); } stopLightOn(); }
  else audio();
}).observe(soundBtn, {attributes:true, attributeFilter:['aria-pressed']});
/* ---------- boot-up scripting ---------- */
// keys: [seconds, level] steps; after the last step the tube holds at 1
let seed = 7;
const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647;
function strike(n){            // a tube trying to catch: dim strike, a few blips, then hold
  const k = [[0.05 + rnd()*0.05, 0.12]];
  for (let i=0;i<n;i++) k.push([0.03 + rnd()*0.05, 0.7 + rnd()*0.3], [0.05 + rnd()*0.14, rnd()*0.15]);
  k.push([0.08, 1], [0.04, 0.55]);
  return k;
}
const W_STUTTER = [[0.05,0.12],[0.04,1],[0.16,0],[0.05,1],[0.08,0],[0.09,1],[0.05,0.1],[0.03,1],[0.22,0.12],[0.04,1],[0.05,0],[0.55,0],[0.06,0.9],[0.05,0.15],[0.08,1],[0.04,0.3]];
const span = k => k.reduce((a,[d]) => a + d, 0);

let state = 'idle', t0 = 0, lit = false, litDone = 0, touched = false, gestured = false;
const clock = new THREE.Clock();

function scheduleOn(at){
  seed = 7 + Math.floor(Math.random()*1000);
  let end = at;
  const set = (g, start, keys) => { g.start = start; g.keys = keys; end = Math.max(end, start + span(keys)); };
  if (reduce){
    for (const g of neonGroups) set(g, at, [[0.4,'fade']]);
    return end;
  }
  // "Anime" catches stroke by stroke, left to right
  animeGroups.forEach((g,i) => set(g, at + i*0.11 + rnd()*0.06, strike(1 + Math.floor(rnd()*3))));
  // then REWIND letter by letter; the W fights it for a while
  const r0 = at + 0.55;
  wordLetters.forEach((g,i) => set(g, r0 + i*0.13 + rnd()*0.05, i === 2 ? W_STUTTER : strike(1 + Math.floor(rnd()*2))));
  // the mark (the ramen bowl, or the rewind arrows) pops on last
  if (gMarkP) set(gMarkP, r0 + 1.75, [[0.05,1],[0.1,0],[0.04,1],[0.06,0.2]]);
  set(gArrows, r0 + (gMarkP ? 1.95 : 1.75), [[0.05,1],[0.1,0],[0.04,1],[0.06,0.2]]);
  return end;
}
function levelFor(g, now){
  let t = now - g.start;
  if (t < 0) return 0;
  for (const [d,v] of g.keys){
    if (t < d) return v === 'fade' ? t/d : v;
    t -= d;
  }
  g.keys = null; return 1;
}

function pull(){
  const now = clock.getElapsedTime();
  click();
  hint.classList.remove('on');
  if (lit){
    lit = false; state = 'off';
    stopLightOn();
    for (const g of neonGroups){ g.keys = null; g.target = 0; }
  } else {
    lit = true; state = 'lighting';
    for (const g of neonGroups) g.target = 1;
    const done = scheduleOn(now + 0.1);
    lightOnSound(done - (now + 0.1));
    litDone = done + 0.4;
  }
}

/* ---------- chain: drag it down, or let it pull itself ---------- */
const PULL_MAX = 0.14, PULL_AT = 0.07;
let shadowLift = 0, humMix = 1, leave = null, fadeK = 1;
let bend = 0, bendVel = 0, lastBat = 0, wasNear = false, prevPX = null;
let chainOff = 0, chainVel = 0, swing = 0, swingVel = 0, dragging = false, armed = true, dragY = 0, dragX = 0, autoAt = -1;
const worldPerPx = () => 2*camDist*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)) / innerHeight / sign.scale.x;
function pullStep(off){            // fire the switch once per pull, on the way down
  if (armed && off > PULL_AT){ armed = false; pull(); }
}
function autoPull(){ touched = true; autoAt = clock.getElapsedTime(); armed = true; }

/* ---------- framing ---------- */
const FRAME_W = BW + 0.5, FRAME_H = BH + 0.9;
let camDist = 8, corner = {s:1, x:0, y:0}, dock = 0, dockTarget = 0, dockAt = -1;
const HOLD = 2.4;   // let the lit sign sit in the middle for a couple of beats before it moves home
// home: after the title sign fades out, the lettering lives in the top bar as one horizontal line, and the canvas
// shrinks to just the bar around it
let home = false, view = {x:0, y:0, w:innerWidth, h:innerHeight};
function setLockup(on){         // on: "Ramen" and "REWIND" side by side; off: stacked like the title screen
  lineP.position.set(on ? lockP.x : OFF.x, on ? lockP.y : OFF.y, 0);
  lineP.scale.setScalar(on ? lockK : 1);
  lineC.position.set(on ? lockC.x : OFF.x, on ? lockC.y : OFF.y, 0);
  lineB.position.set(on ? lockB.x : 0, on ? lockB.y : 0, 0);
  lineB.scale.setScalar(on ? kB : 1);
  switchBox.visible = chain.visible = !on;    // the pull chain belongs to the title screen, not the bar
  if (BAR_BOWL) lineP.visible = lineC.visible = !on;   // the bar shows the bowl alone
  for (const f of fogs) f.scale.set(on ? (BAR_BOWL ? 0.32 : 1.3) : 1, on ? (BAR_BOWL ? 0.55 : 0.3) : 1, 1);
}
setLockup(false);   /* start stacked; the arrows version also needs OFF applied */
// the slot in the top bar: the #home button is sized by CSS to the lockup (height --lockup-h, width from the
// lockup's ratio, capped so search and the switches keep their room); the lettering fills it
function barSlot(){
  const homeEl = D.getElementById('home'), top = D.querySelector('header.top');
  if (!homeEl || !top) return null;
  const hr = homeEl.getBoundingClientRect(), tr = top.getBoundingClientRect();
  if (!hr.width || !hr.height) return null;
  return {hr, tr};
}
function frame(){
  const a = innerWidth/innerHeight, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
  camDist = Math.max(FRAME_H/2/tan, FRAME_W/2/(tan*a));
  const visH = 2*camDist*tan, visW = visH*a;
  const ppw = innerHeight/visH;
  const bar = barSlot();
  if (bar){
    const {hr} = bar, s = Math.min(hr.height/(HH*ppw), hr.width/(HW*ppw));
    corner = {s, x: (hr.left + s*HW*ppw/2 - innerWidth/2)/ppw, y: (innerHeight/2 - (hr.top + hr.bottom)/2)/ppw};
  } else {
    const s = Math.min(0.4*visW/HW, 1);
    corner = {s, x: -visW/2 + 0.04*visW + s*HW/2, y: visH/2 - 0.05*visH - s*HH/2};
  }
  return ppw;   // px per world unit at the sign
}
// in the bar the canvas covers the bar's own height (the glow stops at its edge) and runs from the left edge to
// a little past the lettering, short of the search box when it shares the row
function homeRect(ppw){
  const bar = barSlot();
  const cx = innerWidth/2 + corner.x*ppw, cy = innerHeight/2 - corner.y*ppw, k = corner.s*ppw;
  let x1 = cx + HW/2*k + 110, y0 = cy - 40, y1 = cy + 40;
  if (bar){
    const {hr, tr} = bar, sf = D.getElementById('searchForm'), sr = sf && sf.getBoundingClientRect();
    y0 = tr.top; y1 = Math.min(tr.bottom, hr.bottom + (hr.top - tr.top)); const c = (y0 + y1)/2, hh = Math.max(y1 - y0, hr.height*3)/2; y0 = c - hh; y1 = c + hh;
    if (sr && sr.width && sr.left > hr.right && sr.top < hr.bottom && sr.bottom > hr.top) x1 = Math.min(x1, sr.left + 40);
  }
  const x0 = 0, X1 = Math.min(innerWidth, Math.ceil(x1)), Y0 = Math.max(0, Math.floor(y0)), Y1 = Math.min(innerHeight, Math.ceil(y1));
  return {x:x0, y:Y0, w:Math.max(1, X1-x0), h:Math.max(1, Y1-Y0)};
}
let sized = '';
function fit(){
  camera.aspect = innerWidth/innerHeight;
  const ppw = frame();
  if (home){
    view = homeRect(ppw);
    camera.setViewOffset(innerWidth, innerHeight, view.x, view.y, view.w, view.h);
  } else {
    view = {x:0, y:0, w:innerWidth, h:innerHeight};
    camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();
  const key = view.w + 'x' + view.h;
  if (key !== sized){ sized = key; renderer.setSize(view.w, view.h); composer.setSize(view.w, view.h); bloom.resolution.set(view.w, view.h); }
  cv.style.left = view.x + 'px'; cv.style.top = view.y + 'px';
  cv.classList.toggle('home', home);
}
addEventListener('resize', fit);
// the top bar can change without a window resize (fonts loading, the search box wrapping): keep the sign in its slot
if (typeof ResizeObserver === 'function'){ const top = D.querySelector('header.top'); if (top){ const ro = new ResizeObserver(() => fit()); ro.observe(top); const h = D.getElementById('home'); if (h) ro.observe(h); } }
// the canvas is fixed to the window, so it follows the bar if the page scrolls
addEventListener('scroll', () => { if (home) fit(); }, {passive:true, capture:true});
fit();

/* ---------- input: the canvas lets every click through, so the chain listens on the window ---------- */
const mouse = new THREE.Vector2();
const ray = new THREE.Raycaster();
const shown = () => !(home && lightsOn());
const ndc = e => new THREE.Vector2((e.clientX - view.x)/view.w*2 - 1, -((e.clientY - view.y)/view.h*2 - 1));
function overChain(e){
  if (home || dockTarget || !shown()) return false;
  const p = ndc(e); if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return false;
  ray.setFromCamera(p, camera);
  return ray.intersectObject(chain.userData.hit, false).length > 0;
}
let cursorSet = false, eatClick = false;
function cursor(c){
  if (!c && !cursorSet) return;
  D.documentElement.style.cursor = c; cursorSet = !!c;
}
const onDown = e => {
  gestured = true; audio();
  if (!overChain(e)) return;
  e.preventDefault(); e.stopPropagation(); eatClick = true;
  dragging = true; touched = true; armed = true; autoAt = -1;
  dragY = e.clientY - chainOff/worldPerPx(); dragX = e.clientX;
  cursor('grabbing');
  hint.classList.remove('on');
};
const onMove = e => {
  mouse.set(e.clientX/innerWidth*2-1, -(e.clientY/innerHeight*2-1));
  if (dragging){
    chainOff = THREE.MathUtils.clamp((e.clientY - dragY)*worldPerPx(), 0, PULL_MAX);
    swing = THREE.MathUtils.clamp((e.clientX - dragX)*worldPerPx()*0.8, -0.25, 0.25);
    pullStep(chainOff);
  } else if (shown() && !home && !dockTarget){ cursor(overChain(e) ? 'grab' : ''); batCheck(e); }
};
/* cat mode: swipe the cursor through the chain and it gets batted around */
const _p = new THREE.Vector3();
function toPx(v){ v.project(camera); return [view.x + (v.x+1)/2*view.w, view.y + (1-v.y)/2*view.h]; }
function batCheck(e){
  const t = performance.now()/1000, cur = [e.clientX, e.clientY, t];
  const prev = prevPX; prevPX = cur;
  if (!prev || autoAt >= 0) return;
  const dt = Math.max(t - prev[2], 0.008);
  const vx = (cur[0]-prev[0])/dt, vy = (cur[1]-prev[1])/dt;
  chain.getWorldPosition(_p); const top = toPx(_p);
  chain.children[chain.userData.handleIndex].getWorldPosition(_p); const bot = toPx(_p);
  // closest point on the chain's screen line to the cursor
  const lx = bot[0]-top[0], ly = bot[1]-top[1], L2 = lx*lx + ly*ly || 1;
  const u = THREE.MathUtils.clamp(((cur[0]-top[0])*lx + (cur[1]-top[1])*ly)/L2, 0, 1);
  const dx = cur[0] - (top[0]+u*lx), dy = cur[1] - (top[1]+u*ly);
  const near = Math.hypot(dx, dy) < 16 + 6*u;
  // a fast swipe can jump right over the chain between two mouse events, so also catch a crossing
  const side = q => (q[0]-top[0])*ly - (q[1]-top[1])*lx;
  const pu = ((prev[0]-top[0])*lx + (prev[1]-top[1])*ly)/L2;
  const crossed = side(prev)*side(cur) < 0 && pu > 0.05 && pu < 1.05 && u > 0.05 && u < 1;
  if ((near && !wasNear || crossed && !near) && u > 0.08){
    const along = 0.35 + 0.65*u;                       // lower down = more leverage
    const hit = THREE.MathUtils.clamp(vx/380, -4.2, 4.2) * along;
    swingVel += hit;
    bendVel -= hit*2.2;                                // the tail lags, so the chain curls
    if (u > 0.75 && vy < -200) chainVel += Math.max(vy, -1500)*0.00018;  // swat up from below
    const s = Math.min(Math.abs(hit)/4, 1);
    if (s > 0.15 && t - lastBat > 0.15){ lastBat = t; play('chain', 0.08 + 0.22*s, 0.80, 0, 0.35); }
  }
  wasNear = near;
}
const release = () => {
  if (!dragging) return;
  dragging = false; cursor('');
  if (armed) autoPull();          // a tap on the chain still pulls it
  chainVel = 0;
};
// in its home, a click on the sign itself (outside the page's own controls) goes home, like the old text logo
function onSign(e){
  if (!home || !shown()) return false;
  const k = corner.s*frame(), cx = innerWidth/2 + corner.x*k/corner.s, cy = innerHeight/2 - corner.y*k/corner.s;
  return Math.abs(e.clientX - cx) < HW/2*k && Math.abs(e.clientY - cy) < HH/2*k;
}
const onClick = e => {
  if (eatClick){ eatClick = false; e.preventDefault(); e.stopPropagation(); return; }
  if (e.target.closest && e.target.closest('button,a,input,select,textarea,label,[role=button],.card,.layer,[tabindex]')) return;
  if (onSign(e)) D.getElementById('home')?.click();
};
addEventListener('pointerdown', onDown, {capture:true});
addEventListener('pointermove', onMove, {passive:true});
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
addEventListener('click', onClick, {capture:true});
D.documentElement.addEventListener('pointerleave', () => { prevPX = null; wasNear = false; });
// any click or key anywhere on the page is enough for the browser to allow sound
addEventListener('keydown', () => { gestured = true; audio(); }, {capture:true});

/* ---------- the load-in sequence ---------- */
let leaving = false;
function setMask(m){ cv.style.maskImage = m; cv.style.webkitMaskImage = m; }
function reveal(now){           // the page fades in under the docking sign, then the old overlay goes
  if (leaving) return; leaving = true;
  removeEventListener('keydown', onKey, true);
  const fin = () => {
    ov?.remove();
    B.classList.remove('intro-in', 'sign-hold');
    resolve();
  };
  B.classList.add('neon-live');
  if (now || !B.classList.contains('intro')){ B.classList.remove('intro'); fin(); return; }
  B.classList.remove('intro'); B.classList.add('intro-in'); ov?.classList.add('out');
  setTimeout(fin, Math.max(css('--intro-page-in') || 700, css('--intro-glide') || 900) + 80);
}
// the hand-off (Eli, Dec 16): the lit sign fades out where it is, then the page draws in with the lockup
// already sitting in the top bar
// custom properties in ms (the built CSS writes 800ms as .8s, the Tune panel writes 800ms); plain numbers as they are
const css = n => { const v = getComputedStyle(D.documentElement).getPropertyValue(n).trim(), f = parseFloat(v);
  return isNaN(f) ? 0 : /ms$/.test(v) ? f : /s$/.test(v) ? f*1000 : f; };
function goHome(){
  if (dockTarget) return;
  dockTarget = 1;
  // back into the shadows it came out of: the sign recedes into the distance as the dark closes in (Eli, Dec 16)
  const out = reduce ? 0 : (css('--neon-exit') || 1600), gap = reduce ? 0 : (css('--neon-fade-gap') || 150);
  const depth = getComputedStyle(D.documentElement).getPropertyValue('--neon-exit-depth').trim();
  leave = {at: clock.getElapsedTime(), dur: Math.max(out, 1)/1000, depth: depth === '' || isNaN(parseFloat(depth)) ? 1 : parseFloat(depth)};
  state = 'leaving'; hint.classList.remove('on');
  setTimeout(() => {
    cv.style.transition = 'none'; cv.style.opacity = '0'; state = 'on'; leave = null; setMask('');
    dock = 1; setLockup(true); home = true;
    const inn = reduce ? 0 : (css('--intro-page-in') || 700);
    void cv.offsetWidth;
    cv.style.transition = `opacity ${inn}ms ease`;
    reveal(false); fit();      // reveal first: it switches on the CSS that sizes the bar's slot
    requestAnimationFrame(() => requestAnimationFrame(() => { cv.style.opacity = '1'; }));
  }, out + gap);
}
function lightAll(){
  lit = true; state = 'on'; dockAt = -1; autoAt = -1; touched = true;
  for (const g of neonGroups){ g.keys = null; g.target = 1; g.level = 1; }
  setMask(''); hint.classList.remove('on');
}
function skip(){
  if (dockTarget) return;
  stopLightOn(); lightAll(); humMix = 0; goHome();
}
function onKey(e){ if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter'){ e.preventDefault(); skip(); } }
const skipBtn = ov?.querySelector('.iskip');
if (skipBtn) skipBtn.onclick = skip;
addEventListener('keydown', onKey, true);

const fullRun = true;
audio();   // ready the sounds now if the visitor already clicked while the page loaded
state = 'fadein'; t0 = clock.getElapsedTime();
if (instant){
  lightAll(); humMix = 0; dock = dockTarget = 1; setLockup(true); home = true; reveal(true); fit();
}

let last = 0;
const ease = t => t<0.5 ? 4*t*t*t : 1-Math.pow(-2*t+2,3)/2;
const handlePos = new THREE.Vector3();
function tick(){
  const now = clock.getElapsedTime(), dt = Math.min(Math.max(now - last, 0), 0.05); last = now;
  const el = now - t0;
  if (!shown()){ requestAnimationFrame(tick); return; }

  // fade + push in, then wait for a pull (or pull by itself)
  let push = 1;
  if (state === 'fadein'){
    // out of the shadows: a rim light catches the glass edges first, the dark pulls back, then the room light comes up
    const f = Math.min(el/(reduce ? 0.6 : 2.8), 1), e = ease(f);
    renderer.toneMappingExposure = ease(Math.min(f*2.2, 1));
    push = ease(Math.min(f*1.25, 1));
    shadowLift = e;
    const sw = ease(Math.min(f*1.3, 1));
    key.position.set(THREE.MathUtils.lerp(-5, 2.5, sw), THREE.MathUtils.lerp(1.2, 4, sw), THREE.MathUtils.lerp(-3, 6, sw));
    key.intensity = 0.9 * Math.min(f*3, 1);
    const r = -40 + 160*e;   // the dark pulls back from the middle
    setMask(`radial-gradient(ellipse 70% 80% at 50% 50%, #000 ${r}%, transparent ${r + 38}%)`);
    if (f >= 1){ state = 'waiting'; setMask(''); }
  } else if (state === 'leaving' && leave){
    // the entrance run backwards: the room light goes, the sign pushes back, the key light swings away, the dark closes
    const g = 1 - Math.min((now - leave.at)/leave.dur, 1), e = ease(g);
    renderer.toneMappingExposure = fadeK = ease(Math.min(g*2.2, 1));
    push = 1 - (1 - ease(Math.min(g*1.25, 1)))*leave.depth;
    shadowLift = e;
    const sw = ease(Math.min(g*1.3, 1));
    key.position.set(THREE.MathUtils.lerp(-5, 2.5, sw), THREE.MathUtils.lerp(1.2, 4, sw), THREE.MathUtils.lerp(-3, 6, sw));
    key.intensity = 0.9 * Math.min(g*3, 1);
    const r = -40 + 160*e;
    setMask(`radial-gradient(ellipse 70% 80% at 50% 50%, #000 ${r}%, transparent ${r + 38}%)`);
  } else { renderer.toneMappingExposure = 1; shadowLift = 1; fadeK = 1; }
  if (state === 'waiting'){
    /* the sign waits on the chain: no auto-pull. The only ways past are pulling it or Skip (Eli, Dec 17 call: "I don't want
       them going past it without interacting with the pull switch") */
    hint.classList.toggle('on', !dragging && el > 3.0);
  }
  if (state === 'lighting' && now > litDone){
    state = 'on';
    if (fullRun) dockAt = now + HOLD;
  }
  if (dockAt > 0 && now > dockAt){
    dockAt = -1;
    if (lit) goHome();
  }

  // chain: scripted tug, drag, or spring back with a little bounce
  if (autoAt >= 0){
    const k = (now - autoAt)/0.42;
    chainOff = Math.sin(Math.min(k,1)*Math.PI/2)*0.13; pullStep(chainOff);
    if (k >= 1){ autoAt = -1; chainVel = 0; }
  } else if (!dragging){
    chainVel += (-90*chainOff - 7*chainVel)*dt;
    chainOff = Math.max(chainOff + chainVel*dt, -0.012);
    swingVel += (-30*swing - 1.2*swingVel)*dt;
    swing += swingVel*dt;
  }
  if (!dragging && chainOff < 0.02 && autoAt < 0) armed = true;
  chain.position.y = CTOP - chainOff;
  for (const s of chain.userData.spare) s.visible = s.position.y - chainOff < -0.004;
  swing = THREE.MathUtils.clamp(swing, -0.9, 0.9);
  chain.rotation.z = swing*0.35 + Math.sin(now*1.3)*0.012;
  bendVel += (-170*bend - 5*bendVel)*dt; bend = THREE.MathUtils.clamp(bend + bendVel*dt, -1, 1);
  for (const b of chain.userData.beads) b.m.position.x = bend * 0.09 * b.s * b.s;
  chain.children[chain.userData.handleIndex].position.x = bend * 0.09;
  chain.children[chain.userData.handleIndex].rotation.z = bend * 0.35;

  // levels
  let total = 0;
  // in its home (top-left corner) the sign is dialed back; the full look is for the close-up
  const dk = THREE.MathUtils.clamp(dock, 0, 1);
  const byColor = {[PINK]:[0,0], [CYAN]:[0,0], [AMBER]:[0,0]};
  for (const g of neonGroups){
    let L;
    if (g.keys) L = levelFor(g, now);
    else if (g.target === 0) L = g.level * Math.pow(0.0005, dt); // quick afterglow decay
    else L = g.target ?? 0;
    if (L > 0.98 && !g.keys && !reduce && Math.random() < 0.0012) g.idle = 0.55 + Math.random()*0.3;
    g.idle += (1 - g.idle) * 0.25;
    g.level = L;
    // once fully on, the glow breathes: a slow rise and fall, each letter a touch out of step
    const breath = reduce ? 1 : 1.01 + 0.03*Math.sin(now*0.55 + g.phase) + 0.015*Math.sin(now*0.23 + g.phase*1.7);
    const v = L * (L > 0.98 ? g.idle * breath : 1);
    g.mats.core.emissiveIntensity = v * g.glow * (1 - 0.2*dk) * fadeK;
    g.mats.glass.emissiveIntensity = v * (1 - 0.35*dk);
    g.mats.glass.opacity = 0.26 - v*0.1;
    for (const l of g.lights) l.intensity = v * g.power * (1 - 0.7*dk) * fadeK;
    byColor[g.hex][0] += v; byColor[g.hex][1]++;
    total += v;
  }
  const avg = Math.min(total/neonGroups.length, 1);
  // the glow around the tubes swells and settles slowly while the sign is on (no flicker)
  const swell = reduce ? 0 : 0.5 + 0.35*Math.sin(now*0.5) + 0.15*Math.sin(now*0.21 + 0.8);
  bloom.strength = 0.7 * (1 + (swell - 0.5) * 0.45 * avg) * (1 - 0.5*dk) * fadeK;
  hemi.intensity = (0.35 - avg*0.15) * shadowLift*shadowLift;
  // the hum lets go slowly once the sign heads home: about four seconds to silence, eased so there's no drop-off
  humMix += ((dockTarget > 0 ? 0 : 1) - humMix) * Math.min(dt/1.4, 1);
  if (hum && soundOn && ac) hum.gain.setTargetAtTime(0.4 * avg * humMix*humMix, ac.currentTime, 0.08);

  // haze picks up whatever colour is lit
  const haze = hazeAt(now);
  // in the corner the sign is small, so the haze never drifts all the way out there
  const hazeHome = Math.max(haze, hazeMax * 0.55 * dk);
  for (const f of fogs){
    f.material.uniforms.uAmt.value = f.material.userData.base * hazeHome * (1 + 0.7*dk);
    f.material.uniforms.uTime.value = now;
    f.material.uniforms.uPink.value  = byColor[PINK][0]/(byColor[PINK][1]||1);
    f.material.uniforms.uCyan.value  = byColor[CYAN][0]/(byColor[CYAN][1]||1);
    f.material.uniforms.uAmber.value = byColor[AMBER][0]/(byColor[AMBER][1]||1);
  }

  // centre stage for the title screen, or the top bar once home (no flight between them: it fades)
  sign.scale.setScalar(home ? corner.s : 0.82 + 0.18*push);
  sign.position.set(home ? corner.x : 0, home ? corner.y : 0, 0);

  // camera held still: the sign stays put under the mouse, on the title screen and in the top bar (Eli, Dec 17 call: no
  // mouse shift or tilt). The tubes still undulate and glow on their own
  camera.position.set(0, 0, camDist + (1-push)*2.5);
  camera.lookAt(0, 0, 0);

  // keep the "pull the chain" hint beside the handle
  chain.children[chain.userData.handleIndex].getWorldPosition(handlePos);
  handlePos.project(camera);
  hint.style.left = (view.x + (handlePos.x+1)/2*view.w) + 'px';
  hint.style.top = (view.y + (1-handlePos.y)/2*view.h) + 'px';

  if (shown()) composer.render();
  requestAnimationFrame(tick);
}

tick();
}
