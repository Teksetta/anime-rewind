// Runs the real app code in a fake browser (no WebGL) and clicks through the main flow.
//   npm run test:ui                      with the hand-made sample
//   npm run test:ui -- path/to/catalog.json   with a catalog the data script made
import { build } from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';
import { readFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const use3d = args.includes('--3d');
const fly = args.includes('--fly');   // give the fake browser a stand-in for element.animate so the fly-forward runs
const catalogPath = args.find(a => !a.startsWith('--'));
const realCat = catalogPath ? JSON.parse(await readFile(catalogPath, 'utf8')) : null;
const CATJ = realCat || JSON.parse(await readFile('src/data/sample-catalog.json', 'utf8')), CAT = Array.isArray(CATJ) ? CATJ : (CATJ.shows || CATJ.titles || CATJ.items || []);
const out = await build({ entryPoints: ['src/main.js'], bundle: true, write: false, format: 'iife', loader: { '.css': 'empty' }, logLevel: 'silent',
  plugins: use3d ? [{ name: 'three-stub', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: new URL('./test-shims/three-stub.js', import.meta.url).pathname })); } }] : [] });
const js = out.outputFiles[0].text;
const html = (await readFile('index.html', 'utf8')).replace(/<script type="module"[^>]*><\/script>/, '').replace('</body>', '<script>' + js.replace(/<\/script>/g, '<\\/script>') + '</script></body>');

const errs = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errs.push(String(e.message || e).slice(0, 200)));
vc.on('error', e => errs.push('console: ' + e));
const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://example.test/', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
  const ctx = new Proxy({}, { get: (t, k) => k === 'measureText' ? (s => ({ width: String(s).length * 10 })) : (k in t ? t[k] : (() => ({ addColorStop() {} }))), set: (t, k, v) => (t[k] = v, true) });
  w.HTMLCanvasElement.prototype.getContext = function (type) { return type && type.startsWith('webgl') ? (use3d ? {} : null) : ctx; };
  w.HTMLElement.prototype.getBoundingClientRect = function () { return { left: 10, top: 10, width: 300, height: 500, right: 310, bottom: 510 }; };
  w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AA';
  w.matchMedia = () => ({ matches: false });
  if (fly) w.Element.prototype.animate = function (k, o) { const d = (typeof o === 'number' ? o : (o && o.duration) || 0) + ((o && o.delay) || 0); return { finished: new Promise(r => setTimeout(r, d)), cancel() {} }; };
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.document.fonts = { load: () => Promise.resolve() };
  w.scrollTo = () => {}; w.HTMLElement.prototype.scrollTo = function () {}; w.HTMLElement.prototype.scrollIntoView = function () {};
  w.fetch = async () => realCat ? { ok: true, json: async () => realCat } : { ok: false };
} });
const w = dom.window, d = w.document, $ = s => d.querySelector(s), sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const check = (c, m) => c ? console.log('ok   ' + m) : fail(m);

await sleep(400);
check(d.body.classList.contains('nogl') !== use3d, use3d ? '3D path runs' : 'flat path runs (no WebGL)');
check($('#quiz').classList.contains('on'), 'questions show first');
{ const c=$('#quiz .counter .lcd'), w=$('#welcome .counter .lcd'); check(c && w && !/[◀▶]/.test(c.textContent+w.textContent) && c.querySelectorAll('svg.tri').length===(c.textContent.includes('PLAY')?1:0) && w.querySelectorAll('svg.tri').length===2, 'VCR readout triangles are drawn, not borrowed font characters'); }
check(!$('#welcome').classList.contains('on') && !$('#results').classList.contains('on'), 'only one screen shows at a time');
check(/just want to search/.test($('#qcard').textContent) && d.body.classList.contains('point-search'), 'first visit asks: help picking, or search');
$('#qcard [data-v=help]').click(); await sleep(350);
$('#qcard [data-v=new]').click(); await sleep(350);
$('#qcard [data-v]').click(); await sleep(350);            // first mood
$('#qcard [data-v]').click(); await sleep(350);            // first time option
const g = d.querySelectorAll('#qcard [data-v]'); g[0].click(); g[1].click(); $('#qNext').click(); await sleep(350);
$('#qNext').click(); await sleep(2600);                    // skip grew-up picks
check($('#results').classList.contains('on'), 'results show after the questions');
check(!$('#quiz').classList.contains('on') && !$('#welcome').classList.contains('on'), 'results land on their own, nothing stacked');
{ const ns = await readFile(new URL('../src/neon/neonSign.js', import.meta.url), 'utf8'), app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  check(!/autoPull\(\);\s*\n\s*\}\s*\n\s*if \(state === 'lighting'/.test(ns) && !/el > 4\.6/.test(ns), 'the title sign waits for a pull on the chain or Skip; it never pulls itself');
  check(/camera\.position\.set\(0, 0, camDist/.test(ns) && !/par\.lerp/.test(ns), 'the sign holds still under the mouse (no parallax or tilt)');
  check(/solid\(pinkL[^\n]*solid\(letterL[^\n]*line\(arrowL/.test(ns), 'lights on: the words are solid, the rewind arrows stay tubes');
  check(/addPause\('\+=0',\(\)=>\{chain\.classList\.add\('wait'\)\}\)/.test(app), 'the text intro also waits on the chain'); }
const tapes = d.querySelectorAll('#grid .tape');
check(tapes.length > 0, `grid has ${tapes.length} tapes`);
{ const css = await readFile(new URL('../src/styles/app.css', import.meta.url), 'utf8');
  check(/\.tapes\{[^}]*align-items:start/.test(css), 'gallery rows top-align every tape, however long a title runs');
  check(/\.tape \.nm\{[^}]*-webkit-line-clamp:2/.test(css) && !/\.tape \.nm\{[^}]*min-height/.test(css), 'the name under each tape is two lines at most, and the year line hugs it');
  check(/\.tape:hover \.st:has\(\.stt\[data-cut\]\) \.stb[^{]*\{max-height:var\(--st-reveal\)\}/.test(css) && /\.tape:hover \.stt\[data-cut\][^{]*\{display:block\}/.test(css), 'hovering a tape slides the rest of a cut title into view');
  check(!/\.tape:hover \.stf[,{]/.test(css) && !/\.tape:hover \.stb[,{]/.test(css), 'a title that fits has no hover reveal');
  check(/\.row\.fd\{[^}]*mask-image/.test(css), 'tape viewer info fades as it scrolls off the top'); }
await sleep(50);
{ const st = [...tapes].map(b => b.querySelector('.slv .st .stt'));
  check(st.every(Boolean), 'every gallery sleeve carries its title on the art');
  check([...tapes].every(b => b.querySelector('.slv .st').getAttribute('aria-hidden') === 'true' && !b.querySelector('.slv .st .str')), 'the title on the art is for the eye (the name below is read out), with no count readout on the art');
  check(st.every(e => { const fs = +e.dataset.fs, cl = +e.dataset.cl; return fs >= 7 && fs <= 25 && (e.hasAttribute('data-cut') ? fs <= 10 : cl * fs * 1.05 <= 45.001); }),
    'each sleeve title fills its box without going past a third of the sleeve, and only a cut one sits at the smallest size');
  check(new Set(st.map(e => e.style.fontFamily)).size > 1, 'the titles use more than one font'); }
tapes[0].click(); await sleep(fly ? 60 : 400);
if (fly) {
  check(d.querySelectorAll('.flyer .fbox .ff').length === 6, 'clicked tape becomes a six-sided box in flight');
  check(!!d.querySelector('.flyer .fshadow'), 'the flying tape casts a shadow');
  check(!!d.querySelector('.layer .stage.landing'), 'the big tape waits hidden until the flying one lands');
  check(tapes[0].querySelector('.slv').style.visibility === 'hidden', 'the shelf tape leaves its spot');
  await sleep(500);
  const f = d.querySelector('.flyer .ff.fr'); check(f && f.style.getPropertyValue('--sh') !== '' && f.style.getPropertyValue('--sp') !== '', 'faces get shading and a highlight as it turns');
  await sleep(1400);
  check(!d.querySelector('.flyer'), 'the stand-in is gone after the landing');
  check(!d.querySelector('.layer .stage.landing') && tapes[0].querySelector('.slv').style.visibility === '', 'the big tape shows and the shelf tape is back');
  check(!d.querySelector('.landing-fx-slot'), 'no effect clip plays while landingFx is empty');
}
check(d.querySelectorAll('.layer .row').length > 0, 'a tape opens into the detail strip');
const row = d.querySelector('.layer .row');
check(!!row.querySelector('h2').textContent, 'detail shows a title: ' + row.querySelector('h2').textContent);
await sleep(200);
check(d.querySelectorAll('.layer .stage .case').length === 1, 'one sleeve and cassette in the tape column');
check(!/clamshell/.test(d.querySelector('.layer').innerHTML), 'no clamshell anywhere');
{ const r0 = d.querySelector('.layer .row');
  check(!!r0.querySelector('.fline .facts + [data-act=seen]') && !r0.querySelector('.acts [data-act=seen]'), 'Seen it sits on the info line at the top, not at the bottom');
  check(!r0.querySelector('[data-act=next],[data-act=where],.seemore'), 'no Next tape, Where to watch or Show all buttons');
  check(!!r0.querySelector('.hs .cast') && !r0.querySelector('.chips.tagz [hidden]') && ![...r0.querySelectorAll('h3 .n:not(.src)')].some(n => !n.closest('.studios')), 'cast scrolls sideways; every genre and tag shows; no counts in the headings');
  check(!r0.querySelector('.where') || !!r0.querySelector('.hs .where .person'), 'where to watch uses the cast cards and side scroll');
  check([...r0.querySelectorAll('.mlt .tape')].every(b => b.querySelector('.spn b')), 'more like this tapes carry a spine');
  { const css = await readFile(new URL('../src/styles/app.css', import.meta.url), 'utf8');
  check(/\.mlt \.tape\{[^}]*transform-origin:0 100%;transform:rotate\(var\(--l\)\)/.test(css) && /\.mlt \.tape:first-child\{transform:none;margin-right:var\(--lx\)\}/.test(css), 'the first more like this spine stands against the wall and the rest lean left onto it');
  check(/\.mlt \.hs\{margin-left:calc\(var\(--mlt-bleed,64px\) \* -1\)/.test(css) && /\.mlt \.hs \.hsi\{padding-left:var\(--mlt-bleed,64px\)\}/.test(css), 'the spine row leaves room on the left for a tape turning to its cover');
  check(/\.rows\{--mlt-bleed:64px\}/.test(css) && /\.row\{margin-left:calc\(var\(--mlt-bleed\) \* -1\);padding-left:var\(--mlt-bleed\);pointer-events:none\}/.test(css) && /\.row>\*\{pointer-events:auto\}/.test(css), 'each show reaches past its left edge by the same, so its scroll fade mask does not cut the spines off (clicks pass through)'); }
  check(!r0.querySelector('[data-act=more]') && !r0.querySelector('.mlt[inert]') && [...r0.querySelectorAll('h3')].some(h => h.textContent === 'More like this'), 'more like this is always open, under its own label');
  check([...r0.querySelectorAll('.mlt .tape')].every(b => b.querySelector('.box > .spn') && b.querySelector('.box > .slv img') && b.querySelector('.spn .sr') && (b.querySelector('.spn .sc em') && b.querySelector('.spn .sc i') ? !b.querySelector('.spn b.full') : !!b.querySelector('.spn b.full'))), 'each spine is drawn like the 3D spine (red rule, count window or a full-length title) and turns to a cover');
  { const byId = id => CAT.find(t => t.id === id); const sp = [...r0.querySelectorAll('.mlt .tape')].map(b => [byId(b.dataset.id), !!b.querySelector('.spn .sc')]).filter(([t]) => t);
    check(sp.length && sp.every(([t, c]) => c === (t.seasons > 1)), `only shows with 2+ seasons get the count window on the spine; movies and one-season shows don't (Eli, Dec 18) (${sp.filter(([, c]) => c).length} of ${sp.length} have one)`); }
  check([...r0.querySelectorAll('.where .av')].every(a => a.textContent.trim().length === 1), 'where to watch keeps the letter under any logo'); }
check(!!d.querySelector('.layer .stage .cas .lab .art img'), 'cassette label carries the show art');
check(!!d.querySelector('.layer .dbg img.on'), 'blurred background image is set');
{ const st = d.querySelectorAll('.layer .row .studios .studio'); check(st.length > 0 && [...st].every(x => !x.querySelector('.wm') && !!x.querySelector('.sn b')), `studio credits show on the detail (${st.length} cards)`);
  const links = d.querySelectorAll('.layer .studios a.sn, .layer .studios a.lc'); check([...links].every(a => a.target === '_blank' && /noopener/.test(a.rel)), 'studio links open in a new tab with noopener');
  check(!/missing|no logo/i.test(d.querySelector('.layer .studios').textContent), 'no "missing logo" wording');
  check(!d.querySelector('.layer .studios .lcred') && [...d.querySelectorAll('.layer .studios .lc')].every(a => a.closest('.cred-t')), 'the logo credit sits behind the info icon, not as a line below');
  check(!d.querySelector('.layer .row h3 .n') && !!d.querySelector('.layer .row h3 .cred'), 'credits and counts are out of the headings; Where to watch credit is behind the info icon'); }
{ const t0 = d.querySelector('.layer .row h2').textContent; const pile = d.querySelectorAll('.layer .pile .ptape').length, lab = d.querySelector('.layer .pseasons');
  check(pile <= 4 && (lab.hidden ? pile === 0 : pile >= 1), `season pile matches the label for ${t0}: ${pile} extra tapes, label "${lab.hidden ? '' : lab.textContent}"`); }
{ const nx = d.querySelector('.layer .navpk[data-pk="1"]'), pv = d.querySelector('.layer .navpk[data-pk="-1"]'), t1 = d.querySelectorAll('.layer .row h2')[1];
  const name = nx && nx.querySelector('.pkt span').textContent;
  check(!!nx && !!t1 && name === t1.textContent && nx.querySelector('button').getAttribute('aria-label') === 'Next tape: ' + name && /^NEXT · 02 \/ /.test(nx.querySelector('.pkt b').textContent) && !!nx.querySelector('.pkcard img').getAttribute('src'),
    `the next arrow's card names the next tape (${name})`);
  check(!!pv && pv.classList.contains('none') && pv.querySelector('button').getAttribute('aria-label') === 'Previous tape', 'on the first tape the previous arrow has no card'); }
d.querySelector('.layer [data-nav="1"]').click(); await sleep(1500);
check(d.querySelectorAll('.layer .stage .case').length === 1, 'switching tapes leaves exactly one tape on stage');
{ const pv = d.querySelector('.layer .navpk[data-pk="-1"]'), t0 = d.querySelectorAll('.layer .row h2')[0].textContent;
  check(!pv.classList.contains('none') && pv.querySelector('.pkt span').textContent === t0, `after a step the previous arrow's card names the tape before (${t0})`); }
d.querySelector('.layer .stage .case').click(); await sleep(300);
{ const fk = d.querySelector('.layer .vkey[data-vk=flip]'), ek = d.querySelector('.layer .vkey[data-vk=eject]');
  check(fk && ek && !fk.textContent.trim() && !ek.textContent.trim() && fk.getAttribute('aria-label') && ek.title, 'Flip and Eject keys sit under the tape, icon only, named for screen readers (Eli, Dec 18)');
  if (fk && d.querySelector('.layer .stage .case')) { check(fk.disabled && !ek.disabled, 'the flat tape has no back, so Flip is dimmed and Eject is live');
    const was = ek.getAttribute('aria-pressed'); ek.click(); await sleep(300); check(ek.getAttribute('aria-pressed') !== was, `Eject slides the cassette and the key follows (${was} to ${ek.getAttribute('aria-pressed')})`); } }
check(!realCat || !$('#fAudio'), 'audio filter hidden when the data has no sub/dub');
check(!realCat || /AniList|JustWatch/.test(row.textContent) || !row.querySelector('.where'), 'where-to-watch names its source');
d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await sleep(100);
check(!!d.querySelector('.layer .navpk[data-pk="1"].kb') && !d.querySelector('.layer .navpk[data-pk="-1"].kb'), 'the right arrow key shows the next card for a moment');
await sleep(1500); check(!d.querySelector('.layer .navpk.kb'), 'and it goes away again');
d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(1200);
check(d.querySelectorAll('.layer').length === 0, 'Esc closes the detail');
{ const sb = $('#sortBy'); check(!!sb && sb.querySelectorAll('button').length === 2, 'the wall has a Best match / A to Z sort');
  check(!!sb.closest('#rail') && !sb.closest('.rhead'), 'the sort sits in the left rail with the filters');
  sb.querySelector('[data-sort=az]').click(); await sleep(50);
  const nm = [...d.querySelectorAll('#grid .tape .slv img')].map(n => n.alt.replace(/^(the|a|an)\s+/i, ''));
  check(nm.length > 1 && nm.every((x, i) => !i || nm[i - 1].localeCompare(x, 'en', { sensitivity: 'base', numeric: true }) <= 0), 'A to Z puts the wall in title order');
  sb.querySelector('[data-sort=match]').click(); await sleep(50); }

{ d.querySelector('#grid .tape').click(); await sleep(fly ? 2200 : 600);
  const row = d.querySelector('.layer .row'), chs = row ? [...row.querySelectorAll('.tagz .chip')] : [], bar = row && row.querySelector('.likebar');
  check(chs.length > 1 && chs.every(c => c.tagName === 'BUTTON') && !!bar && bar.classList.contains('off'), 'details page tag chips are buttons and the more-like bar waits hidden (Eli, Dec 18)');
  if (chs.length > 1 && bar) {
    chs[0].click(); await sleep(50);
    check(chs[0].getAttribute('aria-pressed') === 'true' && !bar.classList.contains('off') && /this 1 thing/.test(bar.querySelector('.likego').textContent), 'one tap turns a chip on and shows "Show me more like this 1 thing"');
    chs[1].click(); await sleep(50);
    check(/these 2 things/.test(bar.querySelector('.likego').textContent) && d.querySelectorAll('.layer').length > 0, 'a second tap counts 2 and the details stay open');
    bar.querySelector('.likeclr').click(); await sleep(50);
    check(bar.classList.contains('off') && !row.querySelector('.tagz .chip[aria-pressed=true]'), 'Clear turns every chip off and hides the bar');
    { const css = await readFile(new URL('../src/styles/app.css', import.meta.url), 'utf8');
    check(/\.likebar\{[^}]*transition:grid-template-rows/.test(css) && /\.likebar\.off\{[^}]*visibility:hidden/.test(css), 'the bar grows in and folds away rather than popping (Eli, Dec 18)'); }
    const picks = [chs[0].dataset.tag, chs[1].dataset.tag]; chs[0].click(); chs[1].click(); await sleep(50);
    bar.querySelector('.likego').click(); await sleep(1200);
    const n = d.querySelectorAll('#grid .tape').length;
    check(d.querySelectorAll('.layer').length === 0 && $('#results').classList.contains('on') && n > 0, `the button closes the details and the gallery shows ${n} tapes like ${picks.join(' and ')}`);
    check($('#rTitle').textContent.startsWith('More like') && !$('#likeEnd').hidden, 'the heading says "More like" with a Clear button');
    { const on = [...d.querySelectorAll('#fGen .chip[aria-pressed=true]')].map(c => c.dataset.g || c.dataset.t);
    check(picks.every(p => on.includes(p)) && on.length === picks.length, `the side panel shows ${picks.join(' and ')} ticked (Eli, Dec 18)`);
    const c0 = [...d.querySelectorAll('#fGen .chip[aria-pressed=true]')].find(c => (c.dataset.g || c.dataset.t) === picks[0]); c0.click(); await sleep(200);
    const n2 = d.querySelectorAll('#grid .tape').length, on2 = [...d.querySelectorAll('#fGen .chip[aria-pressed=true]')].map(c => c.dataset.g || c.dataset.t);
    check(on2.length === 1 && on2[0] === picks[1] && $('#rTitle').textContent.includes(picks[1]) && !$('#rTitle').textContent.includes(picks[0]) && n2 > 0, `unticking ${picks[0]} in the side panel leaves more like ${picks[1]} (${n2} tapes)`); }
    $('#likeEnd').click(); await sleep(200);
    check($('#likeEnd').hidden && !$('#rTitle').textContent.startsWith('More like') && !d.querySelector('#fGen .chip[aria-pressed=true]'), 'Clear more like this ends it and unticks the side panel');
    d.querySelector('#grid .tape').click(); await sleep(fly ? 2200 : 600);
    { const r2 = d.querySelector('.layer .row'), tg = r2 && r2.querySelector('.tagz .chip:not([data-genre])');
    if (tg) { const name = tg.dataset.tag; tg.click(); await sleep(50); r2.querySelector('.likego').click(); await sleep(1200);
      const tp = d.querySelector('#fGen .chip.tagpick[aria-pressed=true]');
      check(!!tp && tp.dataset.t === name && d.querySelectorAll('#grid .tape').length > 0, `a tag pick (${name}) shows as its own ticked chip after the genres`);
      tp.click(); await sleep(200);
      check(!d.querySelector('#fGen .chip.tagpick') && $('#likeEnd').hidden, 'unticking the last pick ends more like this'); } } } }

check(!d.querySelector('#grid .tape .nm') && !!d.querySelector('#grid .tape .slv + .yr'), 'no name under the gallery tapes, the year line only (Eli, Dec 18)');

// the in-between path: its first question offers titles from whatever catalog is loaded
$('#home').click(); await sleep(400);
check($('#welcome').classList.contains('on'), 'coming back shows the welcome back screen');
check(!$('#quiz').classList.contains('on'), 'welcome back shows alone');
$('#wRetake').click(); await sleep(400);
d.querySelector('#qcard [data-v=some]').click(); await sleep(400);
const posters = d.querySelectorAll('#qcard .tile.poster');
check(posters.length > 0, `title picker offers ${posters.length} posters from this catalog`);
check(errs.length === 0, 'no script errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
process.exit(process.exitCode || 0);
