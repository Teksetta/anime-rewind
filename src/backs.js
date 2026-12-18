// The back of the 3D tape's sleeve (moved in from the spin mock, Dec 18: Eli, "Put it in the app"). Three designs, and each
// show gets one by RULES below. Each one paints the sleeve's back panel on the texture sheet:
// paint(x, X, Y, W, H, t) with x a 2D context already clipped to the panel. Everything is drawn from the show's own
// data; pictures are the main characters only (the front already uses the cover, the cassette label the banner).
// When a character picture can't load (the claude.ai page blocks outside pictures), a drawn stand-in takes its place.

const PAPER = '#f6f3ee', RED = '#e8442e', CYAN = '#12e8f0', INK = '#1d1b18', NIGHT = '#121016';
const SPARTAN = '"League Spartan", Archivo, sans-serif', ARCHIVO = 'Archivo, system-ui, sans-serif', LCD = 'VT323, monospace';

/* ---------- pictures ---------- */
export const ART = {};   /* show id -> main character pictures, in cast order */
const one = u => new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async'; im.onload = () => res(im); im.onerror = () => rej(new Error('could not load ' + u)); im.src = u; });
export const loadImg = url => one(url + (url.includes('?') ? '&' : '?') + 'cors=1').catch(() => one(url));
export const mainCast = t => (t.cast || []).filter(c => c.main).slice(0, 4);
export function loadBackArt(t, onLoad, load = loadImg) {
  const a = ART[t.id] || (ART[t.id] = []); if (a.asked) return; a.asked = true;
  mainCast(t).forEach((c, i) => c.img && load(c.img).then(im => { a[i] = im; onLoad(t); }).catch(() => {}));
}

/* ---------- helpers ---------- */
const sp = (x, v) => { if ('letterSpacing' in x) x.letterSpacing = v; };
function lines(x, text, maxW) {
  const out = []; let l = '';
  for (const w of String(text).split(/\s+/)) { const t = l ? l + ' ' + w : w; if (x.measureText(t).width > maxW && l) { out.push(l); l = w; } else l = t; }
  if (l) out.push(l); return out;
}
/* the biggest size (max..min) whose wrapped lines fit the box */
function block(x, text, weight, family, max, min, maxW, maxH, lh = 1.25) {
  for (let fs = max; fs >= min; fs--) { x.font = `${weight} ${fs}px ${family}`; const L = lines(x, text, maxW); if (L.length * fs * lh <= maxH && L.every(s => x.measureText(s).width <= maxW)) return { fs, L, lh: fs * lh }; }
  x.font = `${weight} ${min}px ${family}`; return { fs: min, L: lines(x, text, maxW), lh: min * lh };
}
function drawBlock(x, b, X, Y, align = 'left', W = 0) {
  x.textBaseline = 'top'; x.textAlign = align;
  b.L.forEach((s, i) => x.fillText(s, align === 'center' ? X + W / 2 : align === 'right' ? X + W : X, Y + i * b.lh));
  x.textAlign = 'left'; return Y + b.L.length * b.lh;
}
function fitLine(x, text, weight, family, max, maxW, min = 10) { let fs = max; do { x.font = `${weight} ${fs}px ${family}`; fs -= 1; } while (x.measureText(text).width > maxW && fs > min); return fs + 1; }
function rr(x, X, Y, W, H, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }
function coverImg(x, im, X, Y, W, H, ay = .2) { const s = Math.max(W / im.width, H / im.height), w = im.width * s, h = im.height * s; x.drawImage(im, X + (W - w) / 2, Y + (H - h) * ay, w, h); }
const firstSentence = s => { const m = String(s).match(/^.*?[.!?](\s|$)/); return (m ? m[0] : s).trim(); };
const restOf = s => String(s).slice(firstSentence(s).length).trim();
const initials = n => n.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/* a character frame: the real picture when it loaded, otherwise a drawn stand-in in the show's colours */
function portrait(x, t, i, name, X, Y, W, H, pal) {
  x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip();
  const im = (ART[t.id] || [])[i];
  if (im) coverImg(x, im, X, Y, W, H, .12);
  else {
    const g = x.createLinearGradient(X, Y, X + W * .4, Y + H); g.addColorStop(0, pal[1] || '#3a3344'); g.addColorStop(1, pal[2] || '#16131b'); x.fillStyle = g; x.fillRect(X, Y, W, H);
    x.fillStyle = 'rgba(255,255,255,.13)';
    x.beginPath(); x.arc(X + W / 2, Y + H * .4, Math.min(W, H) * .2, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.ellipse(X + W / 2, Y + H * 1.02, W * .46, H * .36, 0, 0, Math.PI * 2); x.fill();
    const fs = Math.min(W, H) * .16; x.font = `700 ${fs}px ${SPARTAN}`; x.fillStyle = 'rgba(255,255,255,.55)'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(initials(name), X + W / 2, Y + H * .4); x.textAlign = 'left';
  }
  x.restore();
}
/* decorative barcode, the same bars for the same show */
function barcode(x, X, Y, W, H, seed) {
  x.fillStyle = '#fff'; x.fillRect(X, Y, W, H);
  let h = hash(seed), cx = X + W * .07; const end = X + W * .93, barH = H * .72, u = W / 140;
  x.fillStyle = '#000';
  while (cx < end) { h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0; const bw = u * (1 + (h % 3)); if ((h >>> 5) % 5 > 1) x.fillRect(cx, Y + H * .08, Math.min(bw, end - cx), barH); cx += bw + u * (1 + ((h >>> 9) % 2)); }
  const d = String(hash(seed + 'n')).padStart(10, '0').slice(0, 10);
  x.font = `${H * .16}px ${ARCHIVO}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.fillText(`0 ${d.slice(0, 5)} ${d.slice(5)} 7`, X + W / 2, Y + H * .97); x.textAlign = 'left';
}
function ratingBox(x, X, Y, S, rating, color = '#fff') {
  x.strokeStyle = color; x.lineWidth = S * .06; x.strokeRect(X, Y, S, S);
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  const [a, b] = String(rating || 'NR').split('-');
  x.font = `700 ${S * .26}px ${SPARTAN}`; x.fillText(a, X + S / 2, Y + S * (b ? .34 : .5));
  if (b) { x.font = `700 ${S * .36}px ${SPARTAN}`; x.fillText(b, X + S / 2, Y + S * .7); }
  x.textAlign = 'left';
}
/* a VCR display: black window, cyan segment-style text with a soft glow */
function readout(x, X, Y, W, H, text) {
  x.fillStyle = '#060507'; rr(x, X, Y, W, H, H * .18); x.fill();
  const fs = fitLine(x, text, 400, LCD, H * .78, W * .9);
  x.font = `400 ${fs}px ${LCD}`; x.textBaseline = 'middle'; x.textAlign = 'center';
  x.shadowColor = 'rgba(18,232,240,.6)'; x.shadowBlur = H * .25; x.fillStyle = CYAN; x.fillText(text, X + W / 2, Y + H * .54);
  x.shadowBlur = 0; x.textAlign = 'left';
}
/* rental-store sticker: paper, red type */
function sticker(x, X, Y, text, fs) {
  x.font = `700 ${fs}px ${SPARTAN}`; sp(x, `${fs * .06}px`);
  const w = x.measureText(text).width + fs * 1.1, h = fs * 1.55;
  x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = fs * .25; x.shadowOffsetY = fs * .08; x.fillStyle = PAPER; rr(x, X, Y, w, h, fs * .3); x.fill(); x.restore();
  x.fillStyle = RED; x.textBaseline = 'middle'; x.fillText(text, X + fs * .55, Y + h * .56); sp(x, '0px');
  return w;
}
const movie = t => t.format === 'movie';
const facts = t => [t.year, movie(t) ? 'FEATURE FILM' : t.episodes ? `${t.episodes} EPS` : null, !movie(t) && t.epMin ? `${t.epMin} MIN` : null, t.rating].filter(Boolean);
const studio = t => (t.studios || []).map(s => s.name).join(' & ');
const runLine = t => movie(t) ? 'A FEATURE FILM' : [t.episodes ? `${t.episodes} EPISODES` : null, t.epMin ? `${t.epMin} MINUTES EACH` : null].filter(Boolean).join('  ·  ');

/* ---------- 1. Classic rental: the back of a late-80s store tape ---------- */
function classic(x, X, Y, W, H, t) {
  const u = W / 784, pal = (t.art && t.art.palette) || [], M = W * .07, IW = W - 2 * M;
  x.fillStyle = NIGHT; x.fillRect(X, Y, W, H);
  /* banner: the show's colour with three speed stripes */
  const bh = H * .125; x.fillStyle = pal[0] || RED; x.fillRect(X, Y, W, bh);
  x.fillStyle = pal[1] || '#7d3b3a'; for (let i = 0; i < 3; i++) { const sx = X + W * (.7 + i * .09); x.beginPath(); x.moveTo(sx, Y); x.lineTo(sx + W * .05, Y); x.lineTo(sx - W * .03, Y + bh); x.lineTo(sx - W * .08, Y + bh); x.closePath(); x.fill(); }
  const title = t.title.toUpperCase(), fs = fitLine(x, title, 700, SPARTAN, 92 * u, W * .66);
  x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 10 * u; x.fillText(title, X + M, Y + bh * .56); x.shadowBlur = 0;
  /* under the banner: the Japanese title and the tape's format */
  x.font = `600 ${26 * u}px ${ARCHIVO}`; x.fillStyle = pal[0] || RED; x.textBaseline = 'middle'; x.fillText(t.titleJa || '', X + M, Y + bh + 30 * u);
  x.font = `400 ${30 * u}px ${LCD}`; x.fillStyle = CYAN; x.textAlign = 'right'; x.fillText('HI-FI STEREO  ·  SP', X + W - M, Y + bh + 30 * u); x.textAlign = 'left';
  /* three stills: the main characters, tilted like photos stuck on */
  const cast = mainCast(t), sy = Y + H * .185, sh = H * .2, gap = 22 * u, sw = (IW - 2 * gap) / 3;
  const ns = Math.min(3, cast.length), sx0 = X + M + (IW - (ns * sw + (ns - 1) * gap)) / 2;   /* fewer than three leads: centre the stills */
  [-2.2, 1.6, -1].slice(0, ns).forEach((a, i) => {
    const c = cast[i]; const cx = sx0 + i * (sw + gap) + sw / 2, cy = sy + sh / 2;
    x.save(); x.translate(cx, cy); x.rotate(a * Math.PI / 180);
    x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 16 * u; x.shadowOffsetY = 6 * u; x.fillStyle = '#fbf8f2'; x.fillRect(-sw / 2, -sh / 2, sw, sh); x.shadowBlur = 0; x.shadowOffsetY = 0;
    portrait(x, t, i, c.character, -sw / 2 + 9 * u, -sh / 2 + 9 * u, sw - 18 * u, sh - 18 * u, pal); x.restore();
  });
  /* synopsis */
  x.fillStyle = '#e9e4da'; const b = block(x, t.synopsis || '', 400, ARCHIVO, 31 * u, 18 * u, IW, H * .2, 1.32);
  drawBlock(x, b, X + M, Y + H * .415);
  /* VCR readout */
  readout(x, X + M, Y + H * .635, IW, H * .052, facts(t).join('  ·  '));
  /* genre stickers, wrapping */
  let gx = X + M, gy = Y + H * .708; const gfs = 21 * u;
  for (const g of t.genres || []) { x.font = `700 ${gfs}px ${SPARTAN}`; const w = x.measureText(g.toUpperCase()).width + gfs * 1.1; if (gx + w > X + W - M) { gx = X + M; gy += gfs * 1.9; } gx += sticker(x, gx, gy, g.toUpperCase(), gfs) + 12 * u; }
  /* starring the voices of */
  const vy = Math.max(Y + H * .79, gy + gfs * 2.1);
  if (cast.length) { x.font = `600 ${17 * u}px ${ARCHIVO}`; x.fillStyle = '#aaa4b8'; sp(x, `${3 * u}px`); x.textBaseline = 'top'; x.fillText('STARRING THE VOICES OF', X + M, vy); sp(x, '0px'); }
  x.fillStyle = '#fff'; const nb = block(x, cast.map(c => c.va).join('  ·  ').toUpperCase(), 700, SPARTAN, 27 * u, 15 * u, IW, H * .062, 1.2);
  drawBlock(x, nb, X + M, vy + 28 * u);
  /* bottom strip: rating, studio, barcode */
  const fy = Y + H * .885, fh = H - (fy - Y); x.fillStyle = '#08070a'; x.fillRect(X, fy, W, fh);
  x.fillStyle = RED; x.fillRect(X, fy, W, 5 * u);
  const rs = fh * .62; ratingBox(x, X + M, fy + (fh - rs) / 2, rs, t.rating);
  x.fillStyle = '#aaa4b8'; x.font = `600 ${15 * u}px ${ARCHIVO}`; sp(x, `${2 * u}px`); x.textBaseline = 'top'; x.fillText('ANIMATED BY', X + M + rs + 26 * u, fy + fh * .28); sp(x, '0px');
  x.fillStyle = '#fff'; x.font = `700 ${34 * u}px ${SPARTAN}`; x.fillText(studio(t).toUpperCase(), X + M + rs + 26 * u, fy + fh * .28 + 22 * u);
  const bw = W * .3; barcode(x, X + W - M - bw, fy + fh * .18, bw, fh * .64, t.id);
}

/* ---------- 2. Meet the crew: the main characters and who voices them ---------- */
function crew(x, X, Y, W, H, t) {
  const u = W / 784, pal = (t.art && t.art.palette) || [], M = W * .065, IW = W - 2 * M;
  const g = x.createLinearGradient(X, Y, X, Y + H); g.addColorStop(0, pal[2] || '#1a1520'); g.addColorStop(1, '#0b0a0e'); x.fillStyle = g; x.fillRect(X, Y, W, H);
  /* header: a readout and the title */
  x.font = `400 ${46 * u}px ${LCD}`; x.fillStyle = CYAN; x.textBaseline = 'middle'; x.shadowColor = 'rgba(18,232,240,.55)'; x.shadowBlur = 12 * u;
  x.fillText('MEET THE CREW', X + M, Y + H * .055); x.shadowBlur = 0;
  const tt = t.title.toUpperCase(); fitLine(x, tt, 700, SPARTAN, 34 * u, IW * .45); x.fillStyle = '#fff'; x.textAlign = 'right'; x.fillText(tt, X + W - M, Y + H * .057); x.textAlign = 'left';
  x.fillStyle = RED; x.fillRect(X + M, Y + H * .092, IW, 5 * u);
  /* the 2 x 2 grid */
  const cast = mainCast(t), gap = 20 * u, top = Y + H * .118, cw = (IW - gap) / 2, ch = H * .3;
  cast.forEach((c, i) => {
    const cx = X + M + (i % 2) * (cw + gap), cy = top + Math.floor(i / 2) * (ch + gap), ph = ch * .74;
    x.save(); rr(x, cx, cy, cw, ph, 10 * u); x.clip(); portrait(x, t, i, c.character, cx, cy, cw, ph, pal);
    const sh = x.createLinearGradient(0, cy + ph * .6, 0, cy + ph); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.45)'); x.fillStyle = sh; x.fillRect(cx, cy, cw, ph); x.restore();
    x.fillStyle = '#fff'; fitLine(x, c.character, 700, SPARTAN, 27 * u, cw, 12 * u); x.textBaseline = 'top'; x.fillText(c.character, cx, cy + ph + 10 * u);
    x.fillStyle = '#aaa4b8'; fitLine(x, 'voiced by ' + c.va, 400, ARCHIVO, 20 * u, cw, 11 * u); x.fillText('voiced by ', cx, cy + ph + 44 * u);
    const vw = x.measureText('voiced by ').width; x.fillStyle = CYAN; x.fillText(c.va, cx + vw, cy + ph + 44 * u);
  });
  /* the pitch: the synopsis's first sentence */
  const py = top + 2 * ch + gap + 18 * u;
  x.fillStyle = '#f3efe6'; const b = block(x, firstSentence(t.synopsis || ''), 600, ARCHIVO, 32 * u, 18 * u, IW, Y + H * .865 - py, 1.28);
  drawBlock(x, b, X + M, py);
  readout(x, X + M, Y + H * .875, IW * .66, H * .05, [t.year, movie(t) ? 'FEATURE' : t.episodes ? `${t.episodes} EPS` : null, studio(t).toUpperCase(), t.rating].filter(Boolean).join(' · '));
  x.font = `600 ${17 * u}px ${ARCHIVO}`; x.fillStyle = '#aaa4b8'; x.textBaseline = 'top';
  const tags = block(x, (t.tags || []).slice(0, 4).join('  ·  '), 600, ARCHIVO, 17 * u, 12 * u, IW * .62, H * .05, 1.2);
  drawBlock(x, tags, X + M, Y + H * .94);
  barcode(x, X + W - M - IW * .3, Y + H * .875, IW * .3, H * .1, t.id);
}

/* ---------- 3. Just the words: big type, a credit block, no pictures ---------- */
function words(x, X, Y, W, H, t) {
  const u = W / 784, M = W * .075, IW = W - 2 * M;
  x.fillStyle = PAPER; x.fillRect(X, Y, W, H);
  /* top: title and a red rule */
  x.fillStyle = INK; x.font = `700 ${30 * u}px ${SPARTAN}`; sp(x, `${2 * u}px`); x.textBaseline = 'middle'; x.fillText(t.title.toUpperCase(), X + M, Y + H * .05); sp(x, '0px');
  x.textAlign = 'right'; x.font = `400 ${30 * u}px ${LCD}`; x.fillStyle = RED; x.fillText(`${t.year}`, X + W - M, Y + H * .052); x.textAlign = 'left';
  x.fillStyle = RED; x.fillRect(X + M, Y + H * .078, IW, 7 * u);
  /* the first sentence, as big as it fits */
  x.fillStyle = INK; const big = block(x, firstSentence(t.synopsis || ''), 800, ARCHIVO, 84 * u, 30 * u, IW, H * .4, 1.04);
  let y = drawBlock(x, big, X + M, Y + H * .11);
  /* the rest, smaller */
  const rest = restOf(t.synopsis || '');
  if (rest) { x.fillStyle = '#5f594f'; const b = block(x, rest, 400, ARCHIVO, 30 * u, 16 * u, IW, Y + H * .69 - (y + 26 * u), 1.32); y = drawBlock(x, b, X + M, y + 26 * u); }
  /* genres as one line */
  x.fillStyle = RED; fitLine(x, (t.genres || []).join('  /  ').toUpperCase(), 700, SPARTAN, 22 * u, IW); x.textBaseline = 'top'; x.fillText((t.genres || []).join('  /  ').toUpperCase(), X + M, Y + H * .715);
  /* the credit block, like a poster's billing: narrow caps, centred */
  x.fillStyle = INK; const cast = mainCast(t), cl = [`ANIMATED BY ${studio(t).toUpperCase()}`, cast.length ? 'STARRING THE VOICES OF' : '', cast.map(c => c.va.toUpperCase()).join('   '), runLine(t)].filter(Boolean);
  const cfs = Math.min(...cl.map(l => { sp(x, `${1.5 * u}px`); return fitLine(x, l, 700, SPARTAN, 26 * u, IW, 11 * u); }));
  x.font = `700 ${cfs}px ${SPARTAN}`; x.textAlign = 'center'; x.textBaseline = 'top';
  cl.forEach((l, i) => { x.globalAlpha = l === 'STARRING THE VOICES OF' ? .6 : 1; x.fillText(l, X + W / 2, Y + H * .765 + i * cfs * 1.25); }); x.globalAlpha = 1; x.textAlign = 'left'; sp(x, '0px');
  /* foot: rating, SP sticker, barcode */
  const fy = Y + H * .895, rs = H * .075; ratingBox(x, X + M, fy, rs, t.rating, INK);
  sticker(x, X + M + rs + 22 * u, fy + rs * .2, 'SP', 26 * u);
  barcode(x, X + W - M - IW * .34, fy, IW * .34, rs, t.id);
}

export const BACKS = [
  { id: 'classic', name: 'Classic rental', line: 'Banner, character stills, synopsis, a VCR readout, genre stickers, cast, barcode.', paint: classic },
  { id: 'crew', name: 'Meet the crew', line: 'The four main characters with who voices them, and a one-line pitch.', paint: crew },
  { id: 'words', name: 'Just the words', line: 'Big synopsis type and a poster-style credit block. No pictures.', paint: words }
];

/* Which back a show gets (Eli, Dec 17: "there's gotta be a way to say in this situation do this"). In order:
   1. a movie: Just the words. The credit block is a film poster's billing, so it belongs on films.
   2. four or more main characters with pictures: Meet the crew. An ensemble show sells on its cast.
   3. one to three main characters: Classic rental, with the leads as the stills.
   4. no character pictures at all: Just the words, since there is nothing to put in the frames. */
const pics = t => mainCast(t).filter(c => c.img).length;
export const RULES = [
  { when: t => t.format === 'movie', back: 'words', why: 'Movies get Just the words: the credit block is a film poster\'s billing.' },
  { when: t => pics(t) >= 4, back: 'crew', why: 'Four or more main characters get Meet the crew: an ensemble sells on its cast.' },
  { when: t => pics(t) >= 1, back: 'classic', why: 'One to three main characters get Classic rental, with the leads as the stills.' },
  { when: () => true, back: 'words', why: 'No character pictures, so Just the words: nothing to put in the frames.' }
];
export const ruleFor = t => RULES.find(r => r.when(t));
export const backFor = t => BACKS.findIndex(b => b.id === ruleFor(t).back);
