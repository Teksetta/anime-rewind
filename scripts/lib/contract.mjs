import { serviceUrl, anilistPage } from './map.mjs';
import { watchPageOf } from './tmdb.mjs';
// Checks a catalog against the catalog@0.1 contract. Returns a list of problems; empty means it passes.
const ENUMS = {
  format: ['movie', 'series', 'ova'],
  length: ['movie', 'short', 'long'],
  era: ['80s90s', '2000s', '2010s', 'now'],
  reach: ['mainstream', 'cult', 'gem'],
  case: ['clamshell', 'side', 'bottom'],
  mood: ['light', 'emotional', 'intense', 'mind'],
  kind: ['subscription', 'rent', 'free'],
  audio: ['sub', 'dub'],
};

export function validateCatalog(cat) {
  const errs = [];
  if (!cat || cat.contract !== 'anime-picker/catalog@0.1') errs.push('contract must be anime-picker/catalog@0.1');
  if (!Array.isArray(cat?.titles) || !cat.titles.length) { errs.push('titles must be a non-empty list'); return errs; }
  const ids = new Set();
  cat.titles.forEach((t, i) => {
    const at = `titles[${i}] (${t.id || '?'})`;
    if (!t.id || ids.has(t.id)) errs.push(`${at}: id missing or repeated`);
    ids.add(t.id);
    if (!t.title) errs.push(`${at}: title missing`);
    if (t.alt != null && (!Array.isArray(t.alt) || t.alt.some(a => typeof a !== 'string' || !a))) errs.push(`${at}: alt must be a list of names`);
    for (const k of ['format', 'length', 'era', 'reach', 'case']) if (!ENUMS[k].includes(t[k])) errs.push(`${at}: ${k} "${t[k]}" not allowed`);
    if (!Number.isInteger(t.year)) errs.push(`${at}: year must be a whole number`);
    if (!Array.isArray(t.mood) || !t.mood.length || t.mood.some(m => !ENUMS.mood.includes(m))) errs.push(`${at}: mood must list known moods`);
    if (!Array.isArray(t.genres) || !t.genres.length) errs.push(`${at}: genres must not be empty`);
    if (!Array.isArray(t.cast)) errs.push(`${at}: cast must be a list`);
    else if (t.cast.some(c => c.img != null && !/^https:\/\//.test(c.img))) errs.push(`${at}: cast images must be https links or none`);
    if (t.trailerVideo != null && (!['youtube', 'dailymotion'].includes(t.trailerVideo.site) || !t.trailerVideo.id)) errs.push(`${at}: trailerVideo needs a known site and an id`);
    if (t.studios != null && (!Array.isArray(t.studios) || t.studios.some(st => !st || !st.name || (st.url != null && !/^https?:\/\//.test(st.url)) || (st.logo != null && !/^data\/studios\/[\w.-]+$/.test(st.logo))))) errs.push(`${at}: studios need a name, an http(s) link or none, and a local logo path or none`);
    if (t.seasons != null && (!Number.isInteger(t.seasons) || t.seasons < 1)) errs.push(`${at}: seasons must be a whole number from 1`);
    if (!Array.isArray(t.watch) || t.watch.some(w => !w.service || !ENUMS.kind.includes(w.kind))) errs.push(`${at}: watch entries need a service and a known kind`);
    else if (t.watch.some(w => w.logo != null && !/^https:\/\/image\.tmdb\.org\/t\/p\/\w+\/[\w.-]+$/.test(w.logo))) errs.push(`${at}: watch logos must be TMDB image links`);
    if (Array.isArray(t.watch) && t.watch.some(w => w.url != null && !serviceUrl(w.service, w.url))) errs.push(`${at}: watch links must be https links on that service's own site`);
    if (t.watchLink != null && !watchPageOf(t.watchLink)) errs.push(`${at}: watchLink must be TMDB's where-to-watch page`);
    if (Array.isArray(t.cast) && t.cast.some(c => c.vaImg != null && !/^https:\/\//.test(c.vaImg))) errs.push(`${at}: voice actor photos must be https links or none`);
    if (Array.isArray(t.cast) && t.cast.some(c => (c.url != null && !anilistPage(c.url, 'character')) || (c.vaUrl != null && !anilistPage(c.vaUrl, 'staff')))) errs.push(`${at}: cast links must be AniList character and staff pages`);
    if (Array.isArray(t.studios) && t.studios.some(s => (s.logoClear != null && typeof s.logoClear !== 'boolean') || ((s.logoLum != null || s.logoTone != null) && (s.logoClear !== true || !(s.logoLum >= 0 && s.logoLum <= 1) || !['light', 'dark', 'mid'].includes(s.logoTone))))) errs.push(`${at}: studio logo tone needs logoClear true, logoLum 0 to 1 and logoTone light, dark or mid`);
    if (Array.isArray(t.cast) && t.cast.some(c => (c.dub != null && typeof c.dub !== 'string') || (c.dubImg != null && !/^https:\/\//.test(c.dubImg)) || (c.dubUrl != null && !anilistPage(c.dubUrl, 'staff')) || ((c.dubImg != null || c.dubUrl != null) && !c.dub) || (c.vaMore != null && !(Number.isInteger(c.vaMore) && c.vaMore > 0)))) errs.push(`${at}: dub voice actor fields need a name, https photo, AniList staff page; vaMore a whole number`);
    if (t.notStreaming != null && (t.notStreaming !== true || t.watch?.length)) errs.push(`${at}: notStreaming is only true, and only when watch is empty`);
    if (t.rating != null && !['TV-Y', 'TV-Y7', 'TV-Y7-FV', 'TV-G', 'TV-PG', 'TV-14', 'TV-MA', 'G', 'PG', 'PG-13', 'R', 'NC-17'].includes(t.rating)) errs.push(`${at}: rating "${t.rating}" is not a known US rating`);
    if (t.pop != null && !(Number.isFinite(t.pop) && t.pop >= 0)) errs.push(`${at}: pop must be a number from 0`);
    if (t.audio != null && (!Array.isArray(t.audio) || t.audio.some(a => !ENUMS.audio.includes(a)))) errs.push(`${at}: audio must be sub and/or dub`);
    if (!t.art || !Array.isArray(t.art.palette) || t.art.palette.length !== 3) errs.push(`${at}: art.palette needs three colours`);
    if (!t.airing && (t.format === 'movie' ? t.runtimeMin == null : t.episodes == null)) errs.push(`${at}: ${t.format === 'movie' ? 'runtimeMin' : 'episodes'} missing`);
  });
  return errs;
}
