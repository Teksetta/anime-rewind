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
import { mapProviders, enrichWatch, ratingOf, watchPageOf } from './lib/tmdb.mjs';
import { pullBatch, mergeCatalog, nextState, emptyState } from './lib/incremental.mjs';
import { markStreaming, rankReach, watchFromLinks, serviceUrl, realImage, buildCatalog as build2 } from './lib/map.mjs';
import { DATA_CONFIG } from './lib/config.mjs';
import { logoTone } from './lib/logotone.mjs';
import { applyTone } from './lib/studios.mjs';
import { deflateSync } from 'node:zlib';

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

ok(!buildCatalog([{ ...fx.media[0], id: 9500, status: 'NOT_YET_RELEASED', episodes: null }]).titles.length, 'a show that has not aired yet is left out until it does');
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
ok(copy[0].rating === undefined, 'no rating from TMDB stores none');
const wl = mapProviders({ flatrate: [{ provider_name: 'Crunchyroll', logo_path: '/abc123.jpg' }, { provider_name: 'Netflix', logo_path: 'javascript:x' }] });
ok(wl[0].logo === 'https://image.tmdb.org/t/p/w92/abc123.jpg' && !('logo' in wl[1]), 'provider logo from TMDB, left out when odd: ' + JSON.stringify(wl));
const badL = JSON.parse(JSON.stringify(cat)); badL.titles[0].watch[0].logo = 'https://evil.example/x.png';
ok(validateCatalog(badL).length === 1, 'contract rejects a provider logo from another host');
// age ratings: one details call with watch providers and ratings appended
const seenUrls = [];
const tmdb2 = async url => { seenUrls.push(url); return { status: 200, ok: true, json: async () => url.includes('/search/')
  ? { results: [{ id: 7, original_language: 'ja' }] }
  : url.includes('/tv/') ? { 'watch/providers': { results: { US: { flatrate: [{ provider_name: 'Hulu' }] } } }, content_ratings: { results: [{ iso_3166_1: 'JP', rating: 'R15+' }, { iso_3166_1: 'US', rating: 'TV-14' }] } }
  : { 'watch/providers': { results: {} }, release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ type: 4, certification: '' }, { type: 3, certification: 'PG-13' }] }] } } }; };
const two = JSON.parse(JSON.stringify([cat.titles.find(t => t.id === 'al9001'), cat.titles.find(t => t.id === 'al9003')]));
two[0].rating = 'TV-MA';
await enrichWatch(two, { key: 'test', fetchImpl: tmdb2, log: () => {}, delayMs: 0 });
ok(two[0].rating === 'TV-14' && two[0].watch[0].service === 'Hulu', 'show gets its US TV rating and providers from one details call');
ok(two[1].rating === 'PG-13', 'movie gets its US theatrical certification');
ok(seenUrls.filter(u => !u.includes('/search/')).length === 2 && seenUrls.every(u => !u.includes('/watch/providers?') && !/\/watch\/providers$/.test(u)), 'no separate providers call when appended: ' + seenUrls.join(' '));
ok(ratingOf('tv', { content_ratings: { results: [{ iso_3166_1: 'US', rating: 'NR' }] } }) === null && ratingOf('movie', {}) === null, 'not rated or missing stores nothing');
const badR = JSON.parse(JSON.stringify(cat)); badR.titles[0].rating = 'R15+';
ok(validateCatalog(badR).length === 1, 'contract rejects a non-US rating');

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

// weekly growth: grow from the bookmark, re-check old titles, drop what's gone, fold a stray later season
{
  const universe = new Map(fx.media.map(m => [m.id, m]));
  const pages = { POPULARITY_DESC: [[9004, 9007], [9005, 9006]], TRENDING_DESC: [[9004]] };
  const seen = { idQueries: 0 };
  const alFetch = async (url, opts) => {
    const { query, variables: v } = JSON.parse(opts.body);
    let Page;
    if (query.includes('pageInfo')) {
      const list = pages[v.sort[0]];
      Page = { pageInfo: { hasNextPage: v.page < list.length }, media: (list[v.page - 1] || []).map(id => universe.get(id)) };
    } else if (query.includes('characters')) { seen.idQueries++; Page = { media: v.ids.map(id => universe.get(id)).filter(Boolean) }; }
    else Page = { media: fx.extra.filter(m => v.ids.includes(m.id)) };
    return { status: 200, ok: true, headers: { get: () => null }, json: async () => ({ data: { Page } }) };
  };
  const old = buildCatalog([universe.get(9002), universe.get(9003)], { generatedAt: '2026-12-01T00:00:00Z' });
  const ghost = { ...JSON.parse(JSON.stringify(old.titles.find(t => t.anilistId === 9003))), id: 'al9999', anilistId: 9999, title: 'Gone Show' };
  old.titles.find(t => t.anilistId === 9003).watch = [{ service: 'Netflix', kind: 'subscription' }];
  old.titles.push(ghost);
  ok(old.titles.some(t => t.anilistId === 9002), 'setup: season 2 stands alone when season 1 was never pulled');
  const cfg = { ...DATA_CONFIG, growPages: 3, trendingPages: 1, refreshPerRun: 50 };
  const state = emptyState();
  const batch = await pullBatch({ prevTitles: old.titles, state, fetchImpl: alFetch, log: () => {}, delayMs: 0, cfg });
  const got = batch.records.map(r => r.anilistId).sort();
  ok(JSON.stringify(got) === JSON.stringify([9001, 9003, 9004, 9007]), 'batch: new titles, re-checked title, season 1 brought in, filters kept: ' + got);
  ok(batch.stats.gone.join() === '9999' && batch.remove.has(9999), 'a title AniList no longer has is removed');
  ok(batch.remove.has(9002) && batch.stats.folded.includes(9002), 'the stray season 2 folds into season 1 and leaves the list');
  ok(batch.nextPage === 1 && batch.stats.wrapped, 'bookmark wraps to page 1 at the end of AniList');
  ok(batch.records.find(r => r.anilistId === 9001).seasons === 4, 'season count follows the run past the batch');
  const merged = mergeCatalog(old, batch, { watchDone: new Set() });
  const after = merged.titles.map(t => t.anilistId);
  ok(after.length === 4 && !after.includes(9999) && !after.includes(9002) && merged.added === 3 && merged.removed === 2, 'merge adds 3 and removes 2: ' + after);
  ok(merged.titles.find(t => t.anilistId === 9003).watch[0].service === 'Netflix', 'a re-checked title TMDB did not reach keeps last week\'s where-to-watch');
  ok(merged.titles[0].anilistId === 9001 && merged.titles[0].reach === 'mainstream' && merged.titles.filter(t => t.reach === 'mainstream').length === 2 && merged.titles[2].reach !== 'mainstream', 'reach re-ranked across the whole catalog');
  const st = nextState({ ...state, checked: { 9999: '2026-01-01T00:00:00Z', 9002: '2026-01-01T00:00:00Z' } }, batch, merged, { now: '2026-12-21T11:00:00Z' });
  ok(st.checked[9001] === '2026-12-21T11:00:00Z' && !st.checked[9999] && !st.checked[9002] && st.lastRun.added === 3, 'state: checked dates set, removed titles forgotten');
  const half = nextState(state, batch, merged, { now: 'x', watchDone: new Set(['al9001']) });
  ok(half.checked[9001] === 'x' && !half.checked[9004], 'a title TMDB ran out of time for stays due for next run');
  const cat3 = { contract: old.contract, source: 'test', generatedAt: 'now', attribution: [], titles: merged.titles };
  cat3.titles.find(t => t.anilistId === 9004).watch = [];
  markStreaming(cat3.titles);
  ok(cat3.titles.find(t => t.anilistId === 9004).notStreaming === true && cat3.titles.find(t => t.anilistId === 9001).notStreaming === undefined, 'a show nothing streams stays, marked not streaming');
  ok(validateCatalog(cat3).length === 0, 'grown catalog passes the contract: ' + validateCatalog(cat3).join('; '));
  const capped = mergeCatalog(old, batch, { maxTitles: 2 });
  ok(capped.titles.length === 2 && capped.cut.length === 2 && capped.titles[0].anilistId === 9001, 'catalog stops at its title limit, most popular kept');
  // an outage that returns most re-checked titles as missing drops nothing
  const many = Array.from({ length: 8 }, (_, i) => ({ ...ghost, id: 'al' + (8000 + i), anilistId: 8000 + i }));
  const quiet = await pullBatch({ prevTitles: [...old.titles.filter(t => t.anilistId === 9003), ...many], state: emptyState(), fetchImpl: alFetch, log: () => {}, delayMs: 0, cfg: { ...cfg, growPages: 0, trendingPages: 0 } });
  ok(quiet.stats.gone.length === 0 && quiet.remove.size === 0, 'many missing at once looks like an outage, so nothing is dropped');
  const bad3 = JSON.parse(JSON.stringify(cat3)); bad3.titles[0].notStreaming = true;
  ok(validateCatalog(bad3).length === 1, 'contract rejects notStreaming on a show that has places to watch');
}

// Links straight to the show on each service, and voice actor photos
{
  const links = watchFromLinks([
    { site: 'Crunchyroll', type: 'STREAMING', url: 'https://www.crunchyroll.com/es/series/GX1/show', language: 'Spanish' },
    { site: 'Crunchyroll', type: 'STREAMING', url: 'https://www.crunchyroll.com/series/GX1/show', language: 'English' },
    { site: 'Netflix', type: 'STREAMING', url: 'https://evil.example/netflix', language: null },
    { site: 'Hulu', type: 'STREAMING', url: 'https://www.hulu.com/series/x', isDisabled: true },
    { site: 'Official Site', type: 'INFO', url: 'https://show.example' },
  ]);
  ok(links.length === 2 && links[0].url === 'https://www.crunchyroll.com/series/GX1/show', 'English Crunchyroll link wins over Spanish: ' + JSON.stringify(links));
  ok(links[1].service === 'Netflix' && !('url' in links[1]), 'a link off the service\'s own site is dropped, the service stays');
  ok(serviceUrl('Prime Video', 'https://www.amazon.com/dp/B0') && !serviceUrl('Prime Video', 'http://www.amazon.com/dp/B0') && !serviceUrl('Netflix', 'https://netflix.com.evil.example/x') && !serviceUrl('Netflix', 'https://user@www.netflix.com/title/1'), 'service links: https, own host, no tricks');
  const more = mapProviders({ flatrate: [{ provider_name: 'HIDIVE' }, { provider_name: 'Disney Plus' }, { provider_name: 'Apple TV Plus' }] });
  ok(JSON.stringify(more.map(x => x.service)) === '["HIDIVE","Disney+","Apple TV"]' && more.every(x => x.kind === 'subscription'), 'HIDIVE, Disney+ and Apple TV mapped: ' + JSON.stringify(more));
  ok(serviceUrl('HIDIVE', 'https://www.hidive.com/tv/x') && serviceUrl('Apple TV', 'https://tv.apple.com/us/show/x') && !serviceUrl('Apple TV', 'https://www.apple.com/x'), 'links for the new services stay on their own sites');
  ok(realImage('https://s4.anilist.co/file/anilistcdn/staff/large/default.jpg') === null && realImage('https://s4.anilist.co/file/anilistcdn/staff/large/n95185-x.jpg'), 'AniList\'s grey stand-in picture counts as no picture');
  const m = JSON.parse(JSON.stringify(fx.media.find(x => x.id === 9001)));
  m.characters = { edges: [
    { role: 'MAIN', node: { name: { full: 'Aki' }, image: { large: 'https://s4.anilist.co/file/anilistcdn/character/large/b1-a.jpg' }, siteUrl: 'https://anilist.co/character/1/Aki' }, voiceActors: [{ name: { full: 'Kana Hanazawa' }, image: { large: 'https://s4.anilist.co/file/anilistcdn/staff/large/n1-b.jpg' }, siteUrl: 'https://anilist.co/staff/1' }] },
    { role: 'SUPPORTING', node: { name: { full: 'Bo' }, image: { large: 'https://s4.anilist.co/file/anilistcdn/character/large/default.jpg' }, siteUrl: 'https://evil.example/character/2' }, voiceActors: [{ name: { full: 'Someone' }, image: { large: 'https://s4.anilist.co/file/anilistcdn/staff/large/default.jpg' } }] },
  ] };
  const c = build2([m], { generatedAt: '2026-12-17T00:00:00Z' });
  const cast = c.titles[0].cast;
  ok(cast[0].vaImg === 'https://s4.anilist.co/file/anilistcdn/staff/large/n1-b.jpg' && cast[0].va === 'Kana Hanazawa', 'voice actor photo kept');
  ok(!('vaImg' in cast[1]) && cast[1].img === null, 'no photo means no field');
  ok(cast[0].url === 'https://anilist.co/character/1/Aki' && cast[0].vaUrl === 'https://anilist.co/staff/1', 'character and voice actor AniList pages kept');
  ok(!('url' in cast[1]) && !('vaUrl' in cast[1]), 'a page off AniList, or none, means no field');
  ok(!('dub' in cast[0]) && !('vaMore' in cast[0]), 'an answer with no languages: first voice actor is Japanese, no dub');
  const d = JSON.parse(JSON.stringify(m));
  d.characters = { edges: [{ role: 'MAIN', node: { name: { full: 'Goku' } }, voiceActors: [
    { id: 1, name: { full: 'Sean Schemmel' }, languageV2: 'English', image: { large: 'https://s4.anilist.co/file/anilistcdn/staff/large/n2-a.jpg' }, siteUrl: 'https://anilist.co/staff/2/Sean-Schemmel' },
    { id: 2, name: { full: 'Masako Nozawa' }, languageV2: 'Japanese', image: { large: 'https://s4.anilist.co/file/anilistcdn/staff/large/n3-b.jpg' }, siteUrl: 'https://anilist.co/staff/3' },
    { id: 3, name: { full: 'Ian James Corlett' }, languageV2: 'English', image: { large: 'https://s4.anilist.co/file/anilistcdn/staff/large/default.jpg' } },
    { id: 4, name: { full: 'Mario Castañeda' }, languageV2: 'Spanish' },
    { id: 4, name: { full: 'Mario Castañeda' }, languageV2: 'Spanish' },
  ] }] };
  const g = build2([d], { generatedAt: '2026-12-17T00:00:00Z' }).titles[0].cast[0];
  ok(g.va === 'Masako Nozawa' && g.vaUrl === 'https://anilist.co/staff/3', 'Japanese voice actor picked by language, not order');
  ok(g.dub === 'Sean Schemmel' && g.dubImg.endsWith('n2-a.jpg') && g.dubUrl === 'https://anilist.co/staff/2/Sean-Schemmel', 'first English dub voice actor with photo and page');
  ok(g.vaMore === 2, 'other voice actors counted once each (second English dub, Spanish): ' + g.vaMore);
  const jpOnly = JSON.parse(JSON.stringify(d)); jpOnly.characters.edges[0].voiceActors = [jpOnly.characters.edges[0].voiceActors[1]];
  const j = build2([jpOnly], { generatedAt: '2026-12-17T00:00:00Z' }).titles[0].cast[0];
  ok(!('dub' in j) && !('dubImg' in j) && !('vaMore' in j), 'no English entry, no dub fields');
  ok(validateCatalog(build2([d], { generatedAt: '2026-12-17T00:00:00Z' })).length === 0, 'catalog with dub fields passes');
  ok(validateCatalog(c).length === 0, 'catalog with voice actor photos passes: ' + validateCatalog(c).join('; '));
  // TMDB keeps AniList's links for the services it lists, and adds its own watch page
  const t3 = [{ ...JSON.parse(JSON.stringify(c.titles[0])), watch: [{ service: 'Crunchyroll', kind: 'subscription', url: 'https://www.crunchyroll.com/series/GX1/show' }] }];
  const tmdb3 = async url => ({ status: 200, ok: true, json: async () => url.includes('/search/') ? { results: [{ id: 9, original_language: 'ja' }] }
    : { 'watch/providers': { results: { US: { link: 'https://www.themoviedb.org/tv/9-club/watch?locale=US', flatrate: [{ provider_name: 'Crunchyroll' }, { provider_name: 'Hulu' }] } } }, content_ratings: { results: [] } } });
  await enrichWatch(t3, { key: 'test', fetchImpl: tmdb3, log: () => {}, delayMs: 0 });
  ok(t3[0].watch[0].url === 'https://www.crunchyroll.com/series/GX1/show' && !('url' in t3[0].watch[1]), 'TMDB list keeps the Crunchyroll link, Hulu has none');
  ok(t3[0].watchLink === 'https://www.themoviedb.org/tv/9-club/watch?locale=US', 'TMDB watch page stored for the rest');
  ok(watchPageOf('https://www.themoviedb.org.evil.example/tv/9/watch') === null && watchPageOf('https://www.themoviedb.org/tv/9-club/reviews') === null, 'only TMDB watch pages pass');
  const bad = JSON.parse(JSON.stringify({ ...c, titles: t3 })); bad.titles[0].watch[1].url = 'https://evil.example/hulu';
  ok(validateCatalog(bad).length === 1, 'contract rejects a watch link off the service\'s site');
}

// Studio logo tone: how bright the visible part of a see-through logo is
{
  const png = (w, h, px) => { // px: [r,g,b,a] per pixel
    const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
    const raw = Buffer.alloc((w * 4 + 1) * h);
    px.forEach((p, i) => { const y = Math.floor(i / w), x = i % w; raw.set(p, y * (w * 4 + 1) + 1 + x * 4); });
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  };
  const white = logoTone(png(2, 2, [[255, 255, 255, 255], [0, 0, 0, 0], [0, 0, 0, 0], [255, 255, 255, 255]]), 'a.png');
  ok(white.clear && white.lum === 1 && white.tone === 'light', 'white logo on see-through background reads as light: ' + JSON.stringify(white));
  const black = logoTone(png(2, 1, [[10, 10, 10, 255], [0, 0, 0, 0]]), 'b.png');
  ok(black.clear && black.tone === 'dark', 'near-black see-through logo reads as dark');
  const red = logoTone(png(2, 1, [[230, 0, 18, 255], [0, 0, 0, 0]]), 'c.png');
  ok(red.tone === 'mid' && red.lum > 0.1 && red.lum < 0.25, 'strong red reads on either background: ' + red.lum);
  const solid = logoTone(png(1, 1, [[255, 255, 255, 255]]), 'd.png');
  ok(solid.clear === false, 'a logo with its own solid background is not see-through');
  const gif = Buffer.from('474946383961010001008000 00ffffff000000 21f90401000000 00 2c00000000010001000002024401003b'.replace(/ /g, ''), 'hex');
  ok(logoTone(gif, 'e.gif').clear === true, 'GIF transparency read');
  ok(logoTone(Buffer.from([0xff, 0xd8, 0xff]), 'f.jpg').clear === false && logoTone(Buffer.from('nope'), 'g.png') === null, 'JPG counts as solid, junk says nothing');
  const s = applyTone({ name: 'X', logo: 'data/studios/1.png' }, white);
  ok(s.logoClear === true && s.logoLum === 1 && s.logoTone === 'light', 'studio gets logoClear, logoLum, logoTone');
  const s2 = applyTone({ name: 'Y', logo: 'data/studios/2.png', logoTone: 'dark' }, solid);
  ok(s2.logoClear === false && !('logoTone' in s2) && !('logoLum' in s2), 'solid logo: no tone fields');
  const cc = JSON.parse(JSON.stringify(cat)); cc.titles[0].studios = [s];
  ok(validateCatalog(cc).length === 0, 'catalog with logo tone passes: ' + validateCatalog(cc).join('; '));
  cc.titles[0].studios = [{ ...s, logoTone: 'bright' }];
  ok(validateCatalog(cc).length === 1, 'contract rejects an unknown tone');
}

console.log(`All ${n} data checks passed. ${cat.titles.length} of ${fx.media.length} fixture records kept.`);
