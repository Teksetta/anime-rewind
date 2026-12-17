// Read-only check: how many catalog shows have a title logo on TMDB?
// Run:  TMDB_API_KEY=your_key npm run logo-check
// It reads public/data/catalog.json, finds each show on TMDB (AniList's TMDB link when it has one,
// else a search by title and year), asks TMDB for that show's logos and prints a summary.
// It writes nothing and never prints the key.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const TMDB = 'https://api.themoviedb.org/3';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function authed(url, key) {
  // A long key that starts with "eyJ" is a read access token; a short one is the older v3 key.
  if (key.startsWith('eyJ')) return [url, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } }];
  const u = new URL(url); u.searchParams.set('api_key', key);
  return [u.toString(), { headers: { Accept: 'application/json' } }];
}
async function get(url, key, fetchImpl, tries = 0) {
  const [u, opts] = authed(url, key);
  const res = await fetchImpl(u, opts);
  if (res.status === 429 && tries < 5) { await sleep(2000); return get(url, key, fetchImpl, tries + 1); }
  if (res.status === 401) throw Object.assign(new Error('TMDB did not accept the key (401). Check TMDB_API_KEY.'), { fatal: true });
  if (!res.ok) throw new Error(`TMDB answered ${res.status}`);
  return res.json();
}

/* AniList sometimes lists a TMDB link for a show; use it when it's there (one request per 50 shows) */
async function anilistTmdbLinks(ids, fetchImpl, log) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const query = 'query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){id externalLinks{url site}}}}';
    try {
      const res = await fetchImpl('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables: { ids: chunk } }) });
      if (!res.ok) throw new Error(`AniList answered ${res.status}`);
      const j = await res.json();
      for (const m of j.data?.Page?.media || []) for (const l of m.externalLinks || []) {
        const hit = /themoviedb\.org\/(tv|movie)\/(\d+)/.exec(l.url || '');
        if (hit) { out.set(m.id, { type: hit[1], id: +hit[2] }); break; }
      }
    } catch (e) { log(`  (AniList links skipped for a batch: ${e.message}; searching TMDB by title instead)`); }
    await sleep(700);
  }
  return out;
}

export async function checkLogos(titles, { key, fetchImpl = fetch, log = console.log, delayMs = 260, links } = {}) {
  links ??= await anilistTmdbLinks(titles.map(t => t.anilistId).filter(Boolean), fetchImpl, log);
  const rows = [];
  for (const [i, t] of titles.entries()) {
    const type = t.format === 'movie' ? 'movie' : 'tv';
    let match = links.get(t.anilistId), via = 'AniList link';
    try {
      if (!match) {
        via = 'search';
        for (const name of [t.title, t.titleJa].filter(Boolean)) {
          const q = new URL(`${TMDB}/search/${type}`);
          q.searchParams.set('query', name);
          if (t.year) q.searchParams.set(type === 'movie' ? 'year' : 'first_air_date_year', t.year);
          const found = await get(q.toString(), key, fetchImpl);
          const best = (found.results || []).find(r => r.original_language === 'ja') || found.results?.[0];
          if (best) { match = { type, id: best.id }; break; }
          await sleep(delayMs);
        }
      }
      if (!match) { rows.push({ t, status: 'not found' }); continue; }
      const img = await get(`${TMDB}/${match.type}/${match.id}/images`, key, fetchImpl);
      const langs = (img.logos || []).map(l => l.iso_639_1 || 'none');
      rows.push({ t, match, via, langs, en: langs.some(l => l === 'en' || l === 'none'), any: langs.length > 0 });
    } catch (e) {
      if (e.fatal) throw e;
      rows.push({ t, status: e.message });
    }
    if ((i + 1) % 20 === 0) log(`  checked ${i + 1} of ${titles.length}`);
    await sleep(delayMs);
  }
  return rows;
}

export function summary(rows) {
  const ok = rows.filter(r => r.match);
  const en = ok.filter(r => r.en), any = ok.filter(r => r.any), other = any.filter(r => !r.en);
  const pct = n => rows.length ? ` (${Math.round(n / rows.length * 100)}%)` : '';
  const lines = [
    '', 'TMDB title logos',
    `  Shows in the catalog:             ${rows.length}`,
    `  Matched on TMDB:                  ${ok.length}${pct(ok.length)}`,
    `  With an English or no-text logo:  ${en.length}${pct(en.length)}`,
    `  With any logo at all:             ${any.length}${pct(any.length)}`,
  ];
  if (other.length) lines.push('', 'Logo only in another language:', ...other.map(r => `  - ${r.t.title} (${r.t.year}): ${[...new Set(r.langs)].join(', ')}`));
  const none = ok.filter(r => !r.any);
  if (none.length) lines.push('', 'No logo on TMDB:', ...none.map(r => `  - ${r.t.title} (${r.t.year})`));
  const miss = rows.filter(r => !r.match);
  if (miss.length) lines.push('', 'Not found on TMDB (or skipped):', ...miss.map(r => `  - ${r.t.title} (${r.t.year}): ${r.status}`));
  return lines.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const key = (process.env.TMDB_API_KEY || '').trim();
  if (!key) {
    console.log('No TMDB key found. Run it like this, with your own key in place of your_key:\n\n  TMDB_API_KEY=your_key npm run logo-check\n');
    process.exit(1);
  }
  const titles = JSON.parse(await readFile(new URL('../public/data/catalog.json', import.meta.url), 'utf8')).titles;
  console.log(`Checking ${titles.length} shows on TMDB. This takes a minute or two and changes no files.`);
  try { console.log(summary(await checkLogos(titles, { key }))); }
  catch (e) { console.log(e.message); process.exit(1); }
}
