#!/usr/bin/env node
// Builds public/data/catalog.json. Run weekly at most.
//   npm run data                      pull from AniList (no key needed)
//   TMDB_API_KEY=... npm run data     also fill where-to-watch from TMDB / JustWatch
//   npm run data -- --fixture scripts/fixtures/anilist-sample.json   offline, for testing
//   npm run data -- --no-studios      skip the studio site and logo lookup (Wikidata / Wikimedia Commons)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fetchAll, fetchSequelChains } from './lib/anilist.mjs';
import { enrichStudios } from './lib/studios.mjs';
import { enrichWatch } from './lib/tmdb.mjs';
import { buildCatalog } from './lib/map.mjs';
import { validateCatalog } from './lib/contract.mjs';

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const out = resolve(opt('--out') || 'public/data/catalog.json');
const fixture = opt('--fixture');

let media, extra = [];
if (fixture) {
  console.log(`Reading AniList-shaped data from ${fixture} (no network)`);
  const fx = JSON.parse(await readFile(fixture, 'utf8'));
  media = fx.media; extra = fx.extra || [];
} else {
  media = await fetchAll();
  console.log('Following later seasons so season counts are complete');
  extra = await fetchSequelChains(media);
}
console.log(`Got ${media.length} records`);

const catalog = buildCatalog(media, { source: fixture ? `fixture: ${fixture}` : 'AniList', extra });
if (!fixture && !args.includes('--no-studios')) {
  console.log('Looking up studio sites and logos (Wikidata, Wikimedia Commons)');
  const st = await enrichStudios(catalog.titles);
  if (st.withSite || st.withLogo) catalog.attribution.push('Studio websites from Wikidata. Studio logos from Wikimedia Commons; each logo is a trademark of its studio and links to its file page.');
}
const key = process.env.TMDB_API_KEY;
if (key && !fixture) {
  await enrichWatch(catalog.titles, { key });
  catalog.attribution.push('Where to watch from TMDB (themoviedb.org) and JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.');
} else if (!fixture) {
  console.log('No TMDB_API_KEY set, so where-to-watch comes from AniList streaming links (not region specific).');
}

const problems = validateCatalog(catalog);
if (problems.length) {
  console.error(`Catalog failed the contract check (${problems.length} problems):\n- ` + problems.slice(0, 20).join('\n- '));
  process.exit(1);
}
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(catalog));
console.log(`Wrote ${catalog.titles.length} titles to ${out}`);
