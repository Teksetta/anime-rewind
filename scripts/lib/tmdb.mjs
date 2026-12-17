// Optional: where to watch, per region, from TMDB (their data comes from JustWatch).
// Runs only when TMDB_API_KEY is set. Credit both TMDB and JustWatch wherever this shows.
import { DATA_CONFIG, SERVICE_MAP } from './config.mjs';

const BASE = 'https://api.themoviedb.org/3';
export const LOGO_BASE = 'https://image.tmdb.org/t/p/w92';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function authed(url, key) {
  // A long key that starts with "eyJ" is a read access token; a short one is the older v3 key.
  if (key.startsWith('eyJ')) return [url, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } }];
  const u = new URL(url); u.searchParams.set('api_key', key);
  return [u.toString(), { headers: { Accept: 'application/json' } }];
}

async function get(url, key, fetchImpl) {
  const [u, opts] = authed(url, key);
  const res = await fetchImpl(u, opts);
  if (res.status === 429) { await sleep(2000); return get(url, key, fetchImpl); }
  if (!res.ok) throw new Error(`TMDB answered ${res.status}`);
  return res.json();
}

// US age ratings the site shows: TV Parental Guidelines for shows, MPA ratings for movies. "NR" and anything else is left out.
export const US_RATINGS = ['TV-Y', 'TV-Y7', 'TV-Y7-FV', 'TV-G', 'TV-PG', 'TV-14', 'TV-MA', 'G', 'PG', 'PG-13', 'R', 'NC-17'];

// Shows: TMDB content_ratings for the region. Movies: the region's release certification, theatrical release first.
export function ratingOf(type, detail, region = 'US') {
  const ok = r => (typeof r === 'string' && US_RATINGS.includes(r.trim()) ? r.trim() : null);
  if (type === 'tv') return ok((detail?.content_ratings?.results || []).find(r => r.iso_3166_1 === region)?.rating);
  const dates = (detail?.release_dates?.results || []).find(r => r.iso_3166_1 === region)?.release_dates || [];
  const order = [3, 2, 1, 4, 5, 6]; // theatrical, limited, premiere, digital, physical, TV
  const sorted = [...dates].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  for (const d of sorted) { const r = ok(d.certification); if (r) return r; }
  return null;
}

// TMDB's own where-to-watch page for a show, or null. Only https www.themoviedb.org links pass.
export function watchPageOf(url) {
  if (typeof url !== 'string' || url.length > 300) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'www.themoviedb.org' && !u.username && !u.port && /^\/(tv|movie)\/\d+[\w-]*\/watch$/.test(u.pathname) ? u.toString() : null;
  } catch { return null; }
}

export function mapProviders(regionBlock) {
  if (!regionBlock) return [];
  const out = [], seen = new Set();
  const add = (list, kind) => (list || []).forEach(p => {
    const hit = SERVICE_MAP[p.provider_name];
    if (!hit || seen.has(hit[0])) return;
    seen.add(hit[0]);
    const entry = { service: hit[0], kind: kind === 'sub' ? hit[1] === 'free' ? 'free' : 'subscription' : kind };
    // The provider's logo from TMDB's image server, small size. Left out when TMDB has none.
    if (typeof p.logo_path === 'string' && /^\/[\w.-]+\.(png|jpe?g|svg|webp)$/i.test(p.logo_path)) entry.logo = `${LOGO_BASE}${p.logo_path}`;
    out.push(entry);
  });
  add(regionBlock.flatrate, 'sub');
  add(regionBlock.free, 'free');
  add(regionBlock.ads, 'free');
  add(regionBlock.rent, 'rent');
  add(regionBlock.buy, 'rent');
  return out;
}

// deadline (a Date.now() value) stops early so a weekly run stays inside its time limit; done (a Set) collects the ids looked at.
export async function enrichWatch(titles, { key, region = DATA_CONFIG.region, fetchImpl = fetch, log = console.log, deadline = Infinity, done = null, delayMs = DATA_CONFIG.tmdbDelayMs } = {}) {
  let hits = 0;
  for (const t of titles) {
    if (Date.now() > deadline) { log(`  TMDB: out of time, ${titles.length - (done?.size ?? 0)} titles wait for the next run`); break; }
    const type = t.format === 'movie' ? 'movie' : 'tv';
    const q = new URL(`${BASE}/search/${type}`);
    q.searchParams.set('query', t.title);
    if (t.year) q.searchParams.set(type === 'movie' ? 'year' : 'first_air_date_year', t.year);
    try {
      const found = await get(q.toString(), key, fetchImpl);
      const best = (found.results || []).find(r => r.original_language === 'ja') || found.results?.[0];
      if (best) {
        // One details call brings the age rating and, appended, the where-to-watch list.
        const extra = type === 'tv' ? 'content_ratings' : 'release_dates';
        const detail = await get(`${BASE}/${type}/${best.id}?append_to_response=watch/providers,${extra}`, key, fetchImpl);
        const prov = detail['watch/providers'] || await get(`${BASE}/${type}/${best.id}/watch/providers`, key, fetchImpl);
        const block = prov.results?.[region];
        const watch = mapProviders(block);
        if (watch.length) {
          // Keep AniList's link straight to the show on each service TMDB also lists.
          const urls = new Map((t.watch || []).filter(w => w.url).map(w => [w.service, w.url]));
          for (const w of watch) if (urls.has(w.service)) w.url = urls.get(w.service);
          t.watch = watch; t.watchSource = 'tmdb'; hits++;
        }
        // TMDB's where-to-watch page for this show and region, for services with no link of their own.
        const page = watchPageOf(block?.link);
        if (page) t.watchLink = page; else delete t.watchLink;
        const rating = ratingOf(type, detail, DATA_CONFIG.ratingRegion);
        if (rating) t.rating = rating; else delete t.rating;
        if (type === 'tv' && DATA_CONFIG.seasonSource === 'tmdb') {
          const n = (detail.seasons || []).filter(x => x.season_number > 0).length || detail.number_of_seasons;
          if (Number.isInteger(n) && n > 0) { t.seasons = n; t.seasonSource = 'tmdb'; }
        }
      }
    } catch (e) {
      log(`  TMDB skipped "${t.title}": ${e.message}`);
    }
    done?.add(t.id);
    await sleep(delayMs);
  }
  log(`TMDB: where-to-watch found for ${hits} of ${titles.length} titles in ${region}`);
  return hits;
}
