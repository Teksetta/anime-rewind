// Offline tests for the data script. Run: npm run data:test
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildCatalog, stripHtml, trimSynopsis, paletteOf } from './lib/map.mjs';
import { validateCatalog } from './lib/contract.mjs';
import { fetchAll, fetchSequelChains } from './lib/anilist.mjs';
import { enrichStudios, pickEntity } from './lib/studios.mjs';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mapProviders, enrichWatch } from './lib/tmdb.mjs';

const fx = JSON.parse(await readFile(new URL('./fixtures/anilist-sample.json', import.meta.url), 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const cat = buildCatalog(fx.media, { generatedAt: '2026-12-08T00:00:00Z' });
const ids = cat.titles.map(t => t.id);
ok(validateCatalog(cat).length === 0, 'fixture catalog passes the contract: ' + validateCatalog(cat).join('; '));
ok(!ids.includes('al9005') && !ids.includes('al9006'), 'ecchi and adult titles are left out');
ok(!ids.includes('al9002'), 'season 2 folds into season 1');
const club = cat.titles.find(t => t.id === 'al9001');
ok(club.seasons === 2 && club.episodes === 25 && club.length === 'short', 'seasons and episodes add up');
ok(club.synopsis === 'Three friends start a very small club. Then things get weird.', 'synopsis cleaned: ' + club.synopsis);
ok(!club.tags.includes('big twist'), 'spoiler tags are dropped');
ok(club.mood.includes('light') && club.mood.includes('mind'), 'moods from genres and tags: ' + club.mood);
ok(club.watch.length === 2 && club.watch[0].service === 'Crunchyroll', 'streaming links mapped, info links ignored');
ok(club.trailer === 'https://www.youtube.com/watch?v=abc123', 'trailer url');
ok(club.cast[0].va === 'Voice One' && club.cast[1].va === null, 'cast with missing voice actor');
ok(club.cast[0].main === true && club.cast[0].img === 'https://example.invalid/char-aki.jpg', 'main character keeps its portrait');
ok(club.cast[1].main === false && club.cast[1].img === null, 'character without a portrait gets null');
ok(buildCatalog(fx.media, { extra: fx.extra }).titles.find(t => t.id === 'al9001').alt.includes('Test Club Finale'), 'alt titles reach seasons found past the pull');
ok(['Tesuto Kurabu', 'Tesuto', 'Test Club Season 2', 'TC2'].every(a => club.alt.includes(a)) && !club.alt.includes('Test Club') && !club.alt.some(a => /[\u3040-\u30ff]/.test(a)), 'alt titles from synonyms and folded seasons: ' + club.alt.join(', '));
ok(club.trailerVideo?.site === 'youtube' && club.trailerVideo.id === 'abc123', 'trailer site and id');
ok(cat.titles.find(t => t.id === 'al9003').trailerVideo === null, 'no trailer gives null');
ok(club.audio === undefined, 'audio left out when unknown');
const film = cat.titles.find(t => t.id === 'al9003');
ok(film.title === 'Sora no Eiga' && film.format === 'movie' && film.runtimeMin === 112 && film.case === 'clamshell', 'movie falls back to romaji title');
ok(film.era === '80s90s' && film.reach === 'gem', 'era and reach: ' + film.era + ' ' + film.reach);
ok(film.art.cover.endsWith('9003.jpg') && film.art.banner, 'cover and banner kept');
ok(film.watch[0].service === 'Tubi' && film.watch[0].kind === 'free', 'Tubi is free');
const airing = cat.titles.find(t => t.id === 'al9004');
ok(airing.airing === true && airing.episodes === 6 && airing.era === 'now', 'airing show counts aired episodes');
const web = cat.titles.find(t => t.id === 'al9007');
ok(web.format === 'ova' && web.length === 'long' && web.trailer.includes('dailymotion'), 'ONA maps to ova, long');
ok(stripHtml('a &amp; b<br>c [Written by MAL Rewrite]') === 'a & b c', 'html stripped');
ok(trimSynopsis('One. Two. ' + 'x'.repeat(400)).length <= 321, 'synopsis trimmed');
ok(paletteOf('#ffffff').length === 3 && paletteOf(null)[0] === '#e4a15d', 'palette with fallback');

// network layer, with a fake fetch: pagination, rate limit retry
let calls = 0;
const fakeFetch = async (url, opts) => {
  calls++;
  if (calls === 1) return { status: 429, ok: false, headers: { get: () => '0' } };
  const page = JSON.parse(opts.body).variables.page;
  return { status: 200, ok: true, headers: { get: () => null }, json: async () => ({ data: { Page: { pageInfo: { hasNextPage: page < 2 }, media: page === 1 ? fx.media.slice(0, 4) : fx.media.slice(4) } } }) };
};
const media = await fetchAll({ pages: 3, fetchImpl: fakeFetch, log: () => {} });
ok(media.length === 7 && calls === 3, 'fetches pages, retries after a 429, stops at the last page');

// TMDB mapping
const w = mapProviders({ flatrate: [{ provider_name: 'Crunchyroll' }, { provider_name: 'Some Unknown' }], ads: [{ provider_name: 'Tubi TV' }], rent: [{ provider_name: 'Amazon Video' }] });
ok(JSON.stringify(w) === JSON.stringify([{ service: 'Crunchyroll', kind: 'subscription' }, { service: 'Tubi', kind: 'free' }, { service: 'Prime Video', kind: 'rent' }]), 'TMDB providers mapped: ' + JSON.stringify(w));
const tmdbFetch = async url => ({ status: 200, ok: true, json: async () => url.includes('/search/')
  ? { results: [{ id: 5, original_language: 'ja' }] }
  : { results: { US: { flatrate: [{ provider_name: 'Netflix' }] } } } });
const copy = JSON.parse(JSON.stringify(cat.titles.slice(0, 2)));
await enrichWatch(copy, { key: 'test', fetchImpl: tmdbFetch, log: () => {} });
ok(copy[0].watch[0].service === 'Netflix' && copy[0].watchSource === 'tmdb', 'TMDB result replaces AniList links');

// seasons follow the run past the pull
const cat2 = buildCatalog(fx.media, { extra: fx.extra });
const club2 = cat2.titles.find(t => t.id === 'al9001');
ok(club2.seasons === 4 && club2.episodes === 49, 'season run followed past the pull: ' + club2.seasons + ' seasons, ' + club2.episodes + ' eps');
let chainCalls = 0;
const chainFetch = async (url, opts) => { chainCalls++; const ids = JSON.parse(opts.body).variables.ids; return { status: 200, ok: true, headers: { get: () => null }, json: async () => ({ data: { Page: { media: fx.extra.filter(m => ids.includes(m.id)) } } }) }; };
const ex = await fetchSequelChains(fx.media, { fetchImpl: chainFetch, log: () => {}, rounds: 6 });
ok(ex.length === 2 && chainCalls === 2, 'sequel lookup walks two hops: ' + ex.map(m => m.id));

// studios: animation studios only, AniList link until a site is found
ok(club.studios.length === 2 && club.studios.every(s => s.urlKind === 'anilist' && s.url.startsWith('https://anilist.co/studio/')), 'animation studios only, AniList link by default');
ok(pickEntity('Bones', [{ id: 'Q1', labels: { en: { value: 'Bones' } }, descriptions: { en: { value: 'American television series' } } }, { id: 'Q2', labels: { en: { value: 'Bones' } }, descriptions: { en: { value: 'Japanese animation studio' } }, claims: { P856: [] } }]).id === 'Q2', 'picks the studio, not the TV show with the same name');
ok(pickEntity('Orange', [{ id: 'Q1431486', labels: { en: { value: 'Orange' } }, descriptions: { en: { value: 'French multinational telecommunications company' } }, claims: { P856: [], P154: [] } }]) === null, 'a same-named company outside animation is not taken for the studio');
ok(pickEntity('Orange', [{ id: 'Q7', labels: { en: { value: 'Orange' } }, descriptions: { en: { value: 'Japanese 3DCG animation company' } } }]).id === 'Q7', 'the animation company with that name still matches');
ok(pickEntity('Studio Nologo', [{ id: 'Q9', labels: { en: { value: 'Someone Else' } }, descriptions: { en: { value: 'Japanese voice actress' } } }]) === null, 'no match when nothing looks like the studio');
const dir = await mkdtemp(join(tmpdir(), 'studios-'));
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const wdFetch = async url => {
  const u = String(url);
  if (u.includes('wbsearchentities')) return { status: 200, ok: true, json: async () => ({ search: u.includes('Test') ? [{ id: 'Q501' }] : [{ id: 'Q503' }] }) };
  if (u.includes('wbgetentities')) return { status: 200, ok: true, json: async () => ({ entities: u.includes('Q501')
    ? { Q501: { id: 'Q501', labels: { en: { value: 'Test Animation' } }, descriptions: { en: { value: 'Japanese animation studio' } },
        claims: { P856: [{ rank: 'normal', mainsnak: { datavalue: { value: 'https://test-anim.example/' } } }], P154: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Test Animation logo.svg' } } }] } } }
    : { Q503: { id: 'Q503', labels: { en: { value: 'Studio Nologo' } }, descriptions: { en: { value: 'Japanese animation studio' } }, claims: {} } } }) };
  if (u.includes('Special:FilePath')) return { status: 200, ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => PNG };
  return { status: 404, ok: false };
};
const sc = JSON.parse(JSON.stringify(cat.titles));
const res = await enrichStudios(sc, { fetchImpl: wdFetch, log: () => {}, cachePath: join(dir, 'cache.json'), overridesPath: join(dir, 'none.json'), outDir: join(dir, 'studios') });
const s1 = sc.find(t => t.id === 'al9001').studios;
ok(s1[0].url === 'https://test-anim.example/' && s1[0].urlKind === 'site' && s1[0].logo === 'data/studios/501.png' && s1[0].logoCredit.includes('commons.wikimedia.org/wiki/File:Test_Animation_logo.svg'), 'studio site and logo filled: ' + JSON.stringify(s1[0]));
ok(s1[1].logo === null && s1[1].urlKind === 'anilist', 'studio with no logo keeps its name and AniList link');
ok((await readdir(join(dir, 'studios'))).includes('501.png') && res.withLogo === 1, 'logo saved locally, once for a studio used twice');
ok(validateCatalog({ ...cat, titles: sc }).length === 0, 'catalog with studios passes the contract');
const bad = JSON.parse(JSON.stringify(sc)); bad[0].studios = [{ name: 'X', url: 'javascript:alert(1)', logo: null }];
ok(validateCatalog({ ...cat, titles: bad }).length === 1, 'contract rejects a non-http studio link');

console.log(`All ${n} data checks passed. ${cat.titles.length} of ${fx.media.length} fixture records kept.`);
