// Offline tests for the data script. Run: npm run data:test
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildCatalog, stripHtml, trimSynopsis, paletteOf } from './lib/map.mjs';
import { validateCatalog } from './lib/contract.mjs';
import { fetchAll } from './lib/anilist.mjs';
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

console.log(`All ${n} data checks passed. ${cat.titles.length} of ${fx.media.length} fixture records kept.`);
