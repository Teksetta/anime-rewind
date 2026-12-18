// Studio drawer mock (Eli, Dec 18: "treat the animation houses the same way as the voice actors. Clicking on the logo
// would pull up the same kind of tool to see what other things they made" ... "only as a mock up"). A standalone page,
// not part of the app. The tape viewer is a stand-in; the drawer is the thing to look at.
// One drawer, two sources: a studio (from its logo under Animated by) or a voice actor (from a name in the cast list).
// It opens from the right over the viewer, lists that studio's or actor's shows from our catalog as leaning spines on
// shelves (the More like this look), grouped by decade, and a pick flies the tape into the viewer and adds to the trail.
// Dev: npm run dev, then open /mockups/drawer/ . Build: see vite.config.js here.
import '../../src/styles/theme.css';
import '../../src/styles/app.css';
import './drawer.css';
import DATA from './shows.json';

const DEV = import.meta.env.DEV;
/* claude.ai can't load AniList's pictures, so there drawn stand-ins show; real covers load in the Codespace */
const REAL = !/claude|anthropic|usercontent/.test(location.hostname);
const ASSET = DEV ? '/' : '';
const MOTION = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = DATA.titles, byId = Object.fromEntries(T.map(t => [t.id, t]));
const ERAS = [['now', 'Now'], ['2010s', '2010s'], ['2000s', '2000s'], ['80s90s', '80s and 90s']];
const fmt = t => t.format === 'movie' ? 'Movie' : t.format === 'ova' ? 'OVA' : 'Series';
const initials = n => n.split(/\s+/).map(w => w[0]).slice(0, 2).join('');

/* ---------- sources: what a drawer can be opened for ---------- */
const SRC = {
  studio: name => {
    const list = T.filter(t => t.studios.some(s => s.name === name)), s = list.flatMap(t => t.studios).find(s => s.name === name) || { name };
    return { kind: 'studio', key: 'studio:' + name, name, label: 'Studio', logo: s.logo, url: s.url, list };
  },
  actor: name => {
    const list = T.filter(t => t.cast.some(p => p.va === name)), img = T.flatMap(t => t.cast).find(p => p.va === name && p.vaImg);
    return { kind: 'actor', key: 'actor:' + name, name, label: 'Japanese voice', img: img && img.vaImg, list,
      role: t => (t.cast.find(p => p.va === name) || {}).character };
  }
};

/* ---------- the viewer (a stand-in for the app's tape viewer) ---------- */
let cur = byId[DATA.start];
const trail = [{ type: 'show', id: cur.id }];   /* shows and drawers, in the order you went */
function coverHTML(t, cls = '') {
  const [a, b, c] = t.palette;
  return `<span class="cov ${cls}" style="--a:${a};--b:${b};--c:${c}">${REAL && t.cover ? `<img src="${esc(t.cover)}" alt="" onerror="this.remove()">` : ''}<b>${esc(t.title)}</b></span>`;
}
function studioCard(s) {
  const n = T.filter(t => t.studios.some(x => x.name === s.name)).length;
  const logo = s.logo && /^data\/studios\/[\w.-]+$/.test(s.logo) ? ASSET + s.logo : null;
  return `<div class="studio">
    <button type="button" class="plate${logo ? '' : ' none'} opener" data-open="studio" data-name="${esc(s.name)}" aria-label="More from ${esc(s.name)}: ${n} shows" title="More from ${esc(s.name)}">
      ${logo ? `<img src="${logo}" alt="" onerror="this.closest('.plate').classList.add('none');this.remove()">` : ''}<em>${esc(s.name)}</em><i class="shelf" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3 2v11M6 2v11M9.5 3.5l2.6 9.3M2 14h12"/></svg></i>
    </button>
    <span class="sn"><b>${esc(s.name)}</b>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">Visit the studio <i aria-hidden="true">↗</i></a>` : ''}</span>
  </div>`;
}
function renderViewer(t) {
  const [a, b, c] = t.palette;
  $('#bg').style.cssText = `--a:${a};--b:${b};--c:${c}`;
  $('#bg').innerHTML = REAL && t.banner ? `<img src="${esc(t.banner)}" alt="" onerror="this.remove()">` : '';
  $('#sleeve').innerHTML = coverHTML(t, 'big');
  $('#info').innerHTML = `<h2>${esc(t.title)}</h2>
    <p class="meta">${t.year} · ${fmt(t)}${t.seasons > 1 ? ` · ${t.seasons} seasons` : ''}${t.genres.length ? ' · ' + t.genres.map(esc).join(', ') : ''}</p>
    <p class="syn">${esc(t.synopsis)}${t.synopsis.length >= 420 ? '…' : ''}</p>
    ${t.cast.length ? `<h3>Main cast</h3><ul class="cast">${t.cast.map(p => `<li><span class="ch">${esc(p.character)}</span>${p.va ? `<button type="button" class="va opener" data-open="actor" data-name="${esc(p.va)}" title="More with ${esc(p.va)}">${esc(p.va)}</button>` : ''}</li>`).join('')}</ul>` : ''}
    ${t.studios.length ? `<aside class="studios" aria-label="Animation studio"><h3>Animated by</h3><div class="slist">${t.studios.map(studioCard).join('')}</div></aside>` : ''}`;
}
function renderTrail() {
  const el = $('#trail');
  if (trail.length < 2) { el.innerHTML = ''; el.classList.remove('on'); return; }
  el.classList.add('on');
  el.innerHTML = `<button type="button" class="back" aria-label="Back to ${esc(label(trail[trail.length - 3] || trail[0]))}" data-step="${Math.max(0, trail.length - 3)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5"/></svg></button><ol>${trail.map((s, i) =>
    `<li>${i === trail.length - 1 ? `<span aria-current="page">${esc(label(s))}</span>` : `<button type="button" data-step="${i}" class="${s.type === 'drawer' ? 'via' : ''}">${s.type === 'drawer' && s.kind === 'studio' ? '<i class="shelf" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3 2v11M6 2v11M9.5 3.5l2.6 9.3M2 14h12"/></svg></i>' : ''}${esc(label(s))}</button>`}</li>`).join('')}</ol>`;
}
const label = s => s.type === 'show' ? byId[s.id].title : s.name;
/* stepping back along the trail: a show just loads; a drawer reopens where you were in it */
$('#trail').addEventListener('click', e => {
  const b = e.target.closest('[data-step]'); if (!b) return;
  const i = +b.dataset.step, s = trail[i];
  if (s.type === 'show') { trail.length = i + 1; go(byId[s.id], false); }
  else { trail.length = i; go(byId[trail[i - 1].id], false); openDrawer(SRC[s.kind](s.name), s.state); }
});

/* ---------- the drawer ---------- */
const D = { src: null, filter: 'all', sort: 'pop', group: true, opener: null };
function openDrawer(src, state) {
  D.src = src; Object.assign(D, { filter: 'all', sort: 'pop', group: true }, state || {});
  const yrs = src.list.map(t => +t.year), lo = Math.min(...yrs), hi = Math.max(...yrs);
  const face = src.kind === 'studio'
    ? `<span class="dlogo${src.logo ? '' : ' none'}">${src.logo ? `<img src="${ASSET + src.logo}" alt="" onerror="this.parentNode.classList.add('none');this.remove()">` : ''}<em>${esc(initials(src.name))}</em></span>`
    : `<span class="dlogo face">${REAL && src.img ? `<img src="${esc(src.img)}" alt="" onerror="this.remove()">` : ''}<em>${esc(initials(src.name))}</em></span>`;
  $('#dhead').innerHTML = `${face}<div class="dt"><span class="kind">${src.label}</span><h2 id="dTitle">${esc(src.name)}</h2>
    <p>${src.list.length} show${src.list.length === 1 ? '' : 's'} here, ${lo === hi ? lo : `${lo} to ${hi}`}${src.url ? ` · <a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">Visit the studio ↗</a>` : ''}</p></div>
    <button type="button" class="dclose" aria-label="Close"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>`;
  $('#dhead .dclose').onclick = closeDrawer;
  renderCtl(); renderBody();
  const dr = $('#drawer'), sc = $('#scrim');
  if (dr.hidden) {
    D.opener = document.activeElement;
    dr.hidden = sc.hidden = false; void dr.offsetWidth; dr.classList.add('on'); sc.classList.add('on');
    $('#viewer').inert = true;
  }
  if (state && state.scroll) $('#dbody').scrollTop = state.scroll; else $('#dbody').scrollTop = 0;
  $('#dhead .dclose').focus({ preventScroll: true });
}
function closeDrawer(opts = {}) {
  const dr = $('#drawer'), sc = $('#scrim'); if (dr.hidden) return;
  dr.classList.remove('on'); sc.classList.remove('on'); $('#viewer').inert = false;
  const done = () => { dr.hidden = sc.hidden = true; };
  MOTION ? setTimeout(done, 360) : done();
  if (!opts.keepFocus && D.opener && D.opener.isConnected) D.opener.focus({ preventScroll: true });
}
function renderCtl() {
  const L = D.src.list, n = k => L.filter(t => k === 'all' || (k === 'movie' ? t.format === 'movie' : t.format !== 'movie')).length;
  const chip = (k, lab) => n(k) ? `<button type="button" class="chip" data-f="${k}" aria-pressed="${D.filter === k}">${lab} <span>${n(k)}</span></button>` : '';
  $('#dctl').innerHTML = `<div class="chips" role="group" aria-label="Show">${chip('all', 'All')}${n('movie') && n('series') ? chip('series', 'Series') + chip('movie', 'Movies') : ''}</div>
    <div class="seg" role="group" aria-label="Order"><button type="button" data-s="pop" aria-pressed="${D.sort === 'pop'}">Popular</button><button type="button" data-s="new" aria-pressed="${D.sort === 'new'}">Newest</button></div>`;
}
$('#dctl').addEventListener('click', e => {
  const f = e.target.closest('[data-f]'), s = e.target.closest('[data-s]');
  if (f) D.filter = f.dataset.f; else if (s) D.sort = s.dataset.s; else return;
  renderCtl(); renderBody(); $('#dbody').scrollTop = 0;
});
const spineCount = t => t.seasons > 1 ? [String(t.seasons), 'SEASONS'] : null;
function spine(t, face = false) {
  const sc = spineCount(t), [a, b] = [t.palette[1], t.palette[2]], here = t.id === cur.id, role = D.src.role && D.src.role(t);
  return `<button type="button" class="tape${here ? ' here' : ''}${face ? ' face' : ''}" data-id="${t.id}" style="--a:${a};--b:${b}" aria-label="${esc(t.title)}, ${t.year}${role ? `, as ${esc(role)}` : ''}${here ? ', showing now' : ''}" title="${esc(t.title)} (${t.year})${role ? ` · ${esc(role)}` : ''}">
    <span class="box"><span class="spn" aria-hidden="true"><span class="sa">${REAL && t.banner ? `<img src="${esc(t.banner)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span><span class="sd"></span><span class="sr"></span><b${sc ? '' : ' class="full"'}>${esc(t.title)}</b>${sc ? `<span class="sc" style="--lf:${Math.min(14, 95 / sc[1].length).toFixed(1)};--nf:${Math.min(62, 140 / sc[0].length).toFixed(1)}"><em>${sc[1]}</em><i>${sc[0]}</i></span>` : ''}</span>
    <span class="slv">${coverHTML(t)}</span></span><span class="nm">${esc(t.title)}</span></button>`;
}
/* ---------- face-out tapes: the "special" ones stand cover-forward, like a video store's display ----------
   One rule, easy to change: the top FACE.perEra shows by popularity in each decade shelf group (after the filter),
   plus the show you came from. Set perEra to 0 for all spines, or current to false to leave yours spine-out. */
const FACE = { perEra: 2, current: true };
function specials(list) {
  const top = list.slice().sort((x, y) => y.pop - x.pop).slice(0, FACE.perEra).map(t => t.id);
  return new Set(FACE.current ? [...top, cur.id] : top);
}
/* filling shelves by width: a spine leans and takes its strip, a face-out tape stands and takes its cover's width,
   and each shelf keeps room for one spine to turn to its cover on hover */
function shelvesFor(list, face) {
  const h = parseFloat(getComputedStyle($('#drawer')).getPropertyValue('--sp-h')) || 168;
  const sw = h * .134, cw = h * 300 / 540, lx = h * Math.sin(8.5 * Math.PI / 180);
  const room = $('#dbody').clientWidth - 40 - (cw - sw) - 4;
  const wide = (t, first) => face.has(t.id) ? cw + lx + 4 : first ? sw + lx : sw / Math.cos(8.5 * Math.PI / 180) + .6;
  const out = []; let row = [], used = 0;
  for (const t of list) {
    const w = wide(t, !row.length);
    if (row.length && used + w > room) { out.push(row); row = []; used = 0; }
    used += wide(t, !row.length); row.push(t);
  }
  if (row.length) out.push(row);
  return out;
}
function renderBody() {
  let L = D.src.list.filter(t => D.filter === 'all' || (D.filter === 'movie' ? t.format === 'movie' : t.format !== 'movie'));
  L = L.slice().sort(D.sort === 'new' ? (x, y) => y.year - x.year || y.pop - x.pop : (x, y) => y.pop - x.pop);
  const groups = D.group ? ERAS.map(([k, lab]) => [lab, L.filter(t => t.era === k)]).filter(g => g[1].length) : [['', L]];
  $('#dbody').innerHTML = groups.map(([lab, list]) => { const face = specials(list);
    return `<section class="era">${lab ? `<h3>${lab} <span>${list.length}</span></h3>` : ''}<div class="mlt">${shelvesFor(list, face).map(s => `<div class="tapes shelf">${s.map(t => spine(t, face.has(t.id))).join('')}</div>`).join('')}</div></section>`; }).join('')
    || '<p class="empty">Nothing here with that filter.</p>';
  spFit($('#dbody'));
}
function spFit(root) {   /* the app's spine title fit: shrink to the strip, down to 10px */
  root.querySelectorAll('.mlt .spn b').forEach(b => { const w = b.parentNode.clientWidth; if (!w) return; let fs = Math.round(w * .5); do { b.style.fontSize = fs + 'px'; fs--; } while (b.scrollHeight > b.clientHeight + 1 && fs >= 10); });
}
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (D.src && !$('#drawer').hidden) renderBody(); }, 120); });

/* picking a spine: the tape flies from the shelf to the viewer's tape spot while the drawer slides away */
$('#dbody').addEventListener('click', e => {
  const b = e.target.closest('.tape'); if (!b) return;
  const t = byId[b.dataset.id];
  if (t.id === cur.id) { closeDrawer(); return; }
  trail.push({ type: 'drawer', kind: D.src.kind, name: D.src.name, state: { filter: D.filter, sort: D.sort, scroll: $('#dbody').scrollTop } }, { type: 'show', id: t.id });
  fly(b.querySelector('.box'), t);
  closeDrawer({ keepFocus: true });
});
function fly(from, t) {
  const to = $('#sleeve'), a = from.getBoundingClientRect(), z = to.getBoundingClientRect();
  if (!MOTION || !a.width) { go(t); return; }
  const f = document.createElement('div'); f.className = 'flyer'; f.innerHTML = coverHTML(t, 'big'); document.body.append(f);
  Object.assign(f.style, { left: z.left + 'px', top: z.top + 'px', width: z.width + 'px', height: z.height + 'px' });
  to.style.visibility = 'hidden';
  const k = a.height / z.height, dx = a.left + a.width / 2 - (z.left + z.width / 2), dy = a.top + a.height / 2 - (z.top + z.height / 2);
  f.animate([{ transform: `translate(${dx}px,${dy}px) scale(${k}) rotateY(-80deg)`, opacity: .6 }, { transform: `translate(${dx * .35}px,${dy * .2 - 30}px) scale(${(1 + k) / 2}) rotateY(-30deg)`, opacity: 1, offset: .55 }, { transform: 'none', opacity: 1 }],
    { duration: 720, easing: 'cubic-bezier(.3,.7,.2,1)' }).finished.then(() => { go(t); to.style.visibility = ''; f.remove(); });
}
function go(t, keep = true) {
  cur = t; renderViewer(t); renderTrail();
  if (keep) { const last = trail[trail.length - 1]; if (!last || last.id !== t.id) trail.push({ type: 'show', id: t.id }); renderTrail(); }
  const h = $('#info h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }   /* a screen reader hears the new show */
}

/* openers: a studio logo or an actor's name */
document.addEventListener('click', e => {
  const o = e.target.closest('.opener'); if (!o || o.closest('.drawer')) return;
  openDrawer(SRC[o.dataset.open](o.dataset.name));
});
$('#scrim').onclick = () => closeDrawer();
addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#drawer').hidden) { e.preventDefault(); closeDrawer(); }
  if (e.key === 'Tab' && !$('#drawer').hidden) {   /* keep focus inside the open drawer */
    const f = [...$('#drawer').querySelectorAll('button,a[href]')].filter(x => x.offsetParent);
    if (!f.length) return; const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});
$('#lights').onclick = () => {
  const on = !document.body.classList.contains('lights-on');
  document.body.classList.toggle('lights-on', on); document.body.classList.toggle('lights-off', !on);
  $('#lights').setAttribute('aria-pressed', on); $('#lights').textContent = on ? 'Lights off' : 'Lights on';
};

renderViewer(cur); renderTrail();
