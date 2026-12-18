// Spin mock: drag the 3D tape to turn it, let go and it springs back; three back-of-box designs, each show getting one by
// the rules in backs.js (RULES), shown on six shows that cover every rule.
// A standalone page, not part of the app. Dev: npm run dev, then open /mockups/spin/ . Build: see vite.config.js here.
import '../../src/styles/theme.css';
import './spin.css';
import { tape3DStage, setBackPainter, FILES, webglOK } from './tape3d-spin.js';
import { BACKS, loadBackArt, loadImg, backFor, ruleFor } from './backs.js';
import SHOWS from './shows.json';

const DEV = import.meta.env.DEV;
/* the claude.ai page can't load outside pictures, so it uses the drawn stand-ins straight away */
const REAL = !/claude|anthropic|usercontent/.test(location.hostname);
if (!DEV) FILES.glb = 'vhs.gltf.json';
const BASE = DEV ? '/vhs/' : 'vhs/';

const root = document.documentElement;
const cssv = n => getComputedStyle(root).getPropertyValue(n).trim();
const ms = (n, d) => { const v = parseFloat(cssv(n)); return isNaN(v) ? d : v; };
const $ = s => document.querySelector(s);

/* ---------- Tune: spin values, kept in this browser ---------- */
const TUNE = [
  ['--spin-deg-per-px', 'Turn per pixel dragged', .1, 1.5, .05, .5, '°'],
  ['--spin-stiffness', 'Spring strength', 20, 300, 5, 90, ''],
  ['--spin-damping', 'Damping (1 = no bounce)', .2, 1.5, .05, .7, ''],
  ['--spin-throw', 'Flick carry', 0, 3, .1, 1.3, '×'],   /* Eli's values, Dec 17 */
  ['--spin-tilt-max', 'Up and down lean', 0, 30, 1, 20, '°']
];
const KEY = 'animeRewind.spinTune';
let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
const tuneBox = $('#tuneRows');
for (const [v, label, min, max, step, def, unit] of TUNE) {
  const val = saved[v] ?? def; root.style.setProperty(v, val);
  const row = document.createElement('label'); row.className = 'trow';
  row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}"><output>${val}${unit}</output>`;
  const inp = row.querySelector('input'), out = row.querySelector('output');
  inp.oninput = () => { root.style.setProperty(v, inp.value); out.textContent = inp.value + unit; saved[v] = +inp.value; try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) {} };
  row.dataset.v = v; row.dataset.def = def; row.dataset.unit = unit; tuneBox.append(row);
}
$('#tuneReset').onclick = () => { saved = {}; try { localStorage.removeItem(KEY); } catch (e) {} tuneBox.querySelectorAll('.trow').forEach(r => { const i = r.querySelector('input'); i.value = r.dataset.def; i.oninput(); }); saved = {}; try { localStorage.removeItem(KEY); } catch (e) {} };
$('#tuneCopy').onclick = async () => {
  const txt = TUNE.map(([v]) => `${v}: ${cssv(v)};`).join('\n'), b = $('#tuneCopy');
  try { await navigator.clipboard.writeText(txt); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Copy blocked'; }
  setTimeout(() => { b.textContent = 'Copy values'; }, 1400);
};

/* ---------- pictures for the front and the cassette label: drawn, or the real ones where the page can load them ---------- */
function drawn(show, W, H, withTitle) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), [a, b, d] = show.art.palette;
  const g = x.createLinearGradient(0, 0, W * .4, H); g.addColorStop(0, b); g.addColorStop(1, d); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = a; x.globalAlpha = .9; x.beginPath(); x.arc(W * .62, H * .36, Math.min(W, H) * .26, 0, Math.PI * 2); x.fill(); x.globalAlpha = 1;
  x.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 6; i++) x.fillRect(0, H * .36 + i * H * .045, W, H * .012);
  if (withTitle) { x.fillStyle = '#fff'; x.font = `800 ${W * .13}px Archivo, sans-serif`; x.textBaseline = 'bottom'; x.fillText(show.title.toUpperCase(), W * .07, H * .9); }
  return c;
}
const ARTS = {};
const artFor = t => ARTS[t.id] || (ARTS[t.id] = { cover: drawn(t, 780, 1404, true), banner: drawn(t, 900, 420, false), coverUrl: REAL ? t.art.cover : null, bannerUrl: REAL ? (t.art.banner || t.art.cover) : null, load: loadImg });

/* ---------- the stage ---------- */
let show = SHOWS[0], pick = backFor(show), rest = 'front', stage = null;
setBackPainter((x, X, Y, W, H, t) => BACKS[pick].paint(x, X, Y, W, H, t));
const host = $('#stage');
const fonts = () => document.fonts && document.fonts.load ? Promise.all(['700 40px "League Spartan"', '40px VT323', '400 20px Archivo', '600 20px Archivo', '800 40px Archivo'].map(f => document.fonts.load(f).catch(() => {}))) : Promise.resolve();
const ang = $('#ang'), face = $('#face');
const onSpin = a => {
  let d = ((a * 180 / Math.PI) % 360 + 540) % 360 - 180;   /* -180..180, 0 = front */
  const ad = Math.abs(d); ang.textContent = String(Math.round(d)).padStart(4, ' ') + '°';
  face.textContent = ad < 30 ? 'FRONT' : ad > 150 ? 'BACK' : 'SIDE';
};

fonts().then(() => {
  if (!webglOK()) { host.classList.add('no3d'); host.innerHTML = '<p class="t3d-note">This browser can\'t draw the 3D tape. The back designs are still shown on the right.</p>'; return; }
  stage = tape3DStage(host, { motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, ms, cssv, base: BASE, art: artFor, pileShape: () => [], spinRest: () => rest, onSpin,
    onFail() { host.classList.add('no3d'); host.innerHTML = '<p class="t3d-note">The 3D tape couldn\'t load here. The back designs are still shown on the right.</p>'; } });
  /* the app shows the tape with its cassette out; here it goes back in so the back of the box is clear when you turn it */
  stage.show(show, 1, { instant: true }).then(() => stage.slide(false));
  thumbs();
});
const art = t => { if (REAL) loadBackArt(t, s => { if (s !== show) return; if (stage) stage.repaint(); thumbs(); }); };
art(show);

/* ---------- back picker, with a flat preview of each design ---------- */
const backs = $('#backs');
BACKS.forEach((b, i) => {
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'bk'; btn.setAttribute('aria-pressed', String(i === pick));
  btn.innerHTML = `<canvas width="392" height="712" aria-hidden="true"></canvas><span class="bn">${b.name}<i class="auto" title="The back this show gets">This show</i></span><span class="bl">${b.line}</span>`;
  btn.onclick = () => { pick = i; marks(); if (stage) { stage.repaint(); if (stage.isOut()) stage.slide(false); stage.spinTo(Math.PI); } };
  backs.append(btn);
});
function marks() { $('#why').textContent = ruleFor(show).why; const auto = backFor(show); backs.querySelectorAll('.bk').forEach((e, j) => { e.setAttribute('aria-pressed', String(j === pick)); e.classList.toggle('is-auto', j === auto); }); }
marks();
/* ---------- show picker: each show turns up with its own back ---------- */
const showsBox = $('#shows');
SHOWS.forEach((t, i) => {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'key sh'; b.setAttribute('aria-pressed', String(t === show));
  b.innerHTML = `${t.title}<small>${BACKS[backFor(t)].name}</small>`;
  b.onclick = () => {
    if (t === show) return; const dir = i > SHOWS.indexOf(show) ? 1 : -1; show = t; pick = backFor(t); art(t); marks(); thumbs();
    showsBox.querySelectorAll('.sh').forEach(e => e.setAttribute('aria-pressed', String(e === b)));
    if (stage) stage.show(t, dir).then(() => { if (show === t) { stage.slide(false); stage.spinTo(Math.PI); } });
  };
  showsBox.append(b);
});
function thumbs() {
  backs.querySelectorAll("canvas").forEach((c, i) => { const x = c.getContext("2d"); if (!x) return; x.save(); x.beginPath(); x.rect(0, 0, c.width, c.height); x.clip(); try { BACKS[i].paint(x, 0, 0, c.width, c.height, show); } catch (e) { console.warn(e); } x.restore(); });
}

/* ---------- turn, slide and release controls ---------- */
const bFront = $('#toFront'), bBack = $('#toBack'), bOut = $('#slideOut'), bIn = $('#slideIn');
bFront.onclick = () => stage && stage.spinTo(0);
bBack.onclick = () => { if (!stage) return; if (stage.isOut()) stage.slide(false); stage.spinTo(Math.PI); };
bOut.onclick = () => stage && stage.slide(true);
bIn.onclick = () => stage && stage.slide(false);
document.querySelectorAll('[data-rest]').forEach(b => b.onclick = () => { rest = b.dataset.rest; document.querySelectorAll('[data-rest]').forEach(e => e.setAttribute('aria-pressed', String(e === b))); });
/* nothing to do = disabled (Eli's rule) */
setInterval(() => {
  if (!stage || !stage.ready3d()) { [bFront, bBack, bOut, bIn].forEach(b => b.disabled = true); return; }
  const a = ((stage.spinAngle() * 180 / Math.PI) % 360 + 540) % 360 - 180;
  bFront.disabled = Math.abs(a) < 2; bBack.disabled = Math.abs(a) > 178;
  const o = stage.isOut(); bOut.disabled = o; bIn.disabled = !o;
}, 200);
