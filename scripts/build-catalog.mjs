#!/usr/bin/env node
// Builds public/data/catalog.json.
//   npm run data                      weekly run: grow the catalog by one batch, re-check the oldest titles, drop what's gone
//                                     (a full build the first time, when there is no catalog yet)
//   npm run data -- --full            rebuild from scratch (the top DATA_CONFIG.pages pages only)
//   TMDB_API_KEY=... npm run data     also fill where-to-watch from TMDB / JustWatch
//   npm run data -- --fixture scripts/fixtures/anilist-sample.json   offline full build, for testing
//   npm run data -- --no-studios      skip the studio site and logo lookup (Wikidata / Wikimedia Commons)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fetchAll, fetchSequelChains } from './lib/anilist.mjs';
import { enrichStudios } from './lib/studios.mjs';
import { enrichWatch } from './lib/tmdb.mjs';
import { buildCatalog, markStreaming, CONTRACT } from './lib/map.mjs';
import { validateCatalog } from './lib/contract.mjs';
import { emptyState, pullBatch, mergeCatalog, nextState } from './lib/incremental.mjs';
import { DATA_CONFIG } from './lib/config.mjs';

const started = Date.now();
const budgetEnd = started + DATA_CONFIG.runBudgetMin * 60e3;
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const out = resolve(opt('--out') || 'public/data/catalog.json');
const statePath = resolve(opt('--state') || 'scripts/cache/catalog-state.json');
const fixture = opt('--fixture');
const readJson = async (p, fallback) => { try { return JSON.parse(await readFile(p, 'utf8')); } catch { return fallback; } };
const STUDIO_CREDIT = 'Studio websites from Wikidata. Studio logos from Wikimedia Commons; each logo is a trademark of its studio and links to its file page.';
const TMDB_CREDIT = 'Where to watch from TMDB (themoviedb.org) and JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.';
const key = process.env.TMDB_API_KEY;

const prev = fixture || args.includes('--full') ? null : await readJson(out, null);
const incremental = !!(prev && prev.contract === CONTRACT && Array.isArray(prev.titles) && prev.titles.length);

async function finish(catalog, state) {
  markStreaming(catalog.titles);
  // One odd title shouldn't sink the whole week: leave out titles that fail the contract on their own,
  // and only stop if a lot of them do (that means something is really wrong).
  const bad = catalog.titles.filter(t => validateCatalog({ ...catalog, titles: [t] }).length);
  if (bad.length && bad.length <= Math.max(10, catalog.titles.length * 0.05)) {
    for (const t of bad) console.log(`  left out ${t.id} "${t.title}": ${validateCatalog({ ...catalog, titles: [t] }).join('; ')}`);
    catalog.titles = catalog.titles.filter(t => !bad.includes(t));
    if (state) for (const t of bad) delete state.checked?.[t.anilistId];
  }
  const problems = validateCatalog(catalog);
  if (problems.length) {
    console.error(`Catalog failed the contract check (${problems.length} problems):\n- ` + problems.slice(0, 20).join('\n- '));
    process.exit(1);
  }
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(catalog));
  if (state) {
    await mkdir(dirname(statePath), { recursive: true });
    await writeFile(statePath, JSON.stringify(state, null, 1) + '\n');
  }
  const ns = catalog.titles.filter(t => t.notStreaming).length;
  console.log(`Wrote ${catalog.titles.length} titles to ${out} (${ns} not streaming in ${DATA_CONFIG.region}) in ${Math.round((Date.now() - started) / 60e3)} min`);
}

if (incremental) {
  const state = { ...emptyState(), ...(await readJson(statePath, {})) };
  console.log(`Weekly run: ${prev.titles.length} titles now, starting at AniList page ${state.nextPage}`);
  const batch = await pullBatch({ prevTitles: prev.titles, state, stopGrowingAt: started + DATA_CONFIG.runBudgetMin * 0.4 * 60e3 });
  console.log(`Batch: ${batch.records.length} titles from AniList; ${batch.remove.size} to remove (${batch.stats.gone.length} gone from AniList, ${batch.stats.dropped.length} filtered out, ${batch.stats.folded.length} now part of an earlier season)`);
  const attribution = new Set(prev.attribution || []);
  if (!args.includes('--no-studios')) {
    console.log('Looking up studio sites and logos (Wikidata, Wikimedia Commons)');
    const st = await enrichStudios(batch.records);
    if (st.withSite || st.withLogo) attribution.add(STUDIO_CREDIT);
  }
  let watchDone = null;
  if (key) {
    watchDone = new Set();
    const known = new Set(prev.titles.map(t => t.anilistId));
    const order = [...batch.records].sort((a, b) => (known.has(a.anilistId) ? 1 : 0) - (known.has(b.anilistId) ? 1 : 0)); // new titles first
    await enrichWatch(order, { key, deadline: budgetEnd, done: watchDone });
    attribution.add(TMDB_CREDIT);
  } else console.log('No TMDB_API_KEY set, so where-to-watch comes from AniList streaming links (not region specific).');
  const merged = mergeCatalog(prev, batch, { watchDone });
  console.log(`Added ${merged.added}, removed ${merged.removed}${merged.cut.length ? `, ${merged.cut.length} cut at the ${DATA_CONFIG.maxTitles}-title limit` : ''}`);
  const catalog = { contract: CONTRACT, source: 'AniList', generatedAt: new Date().toISOString(), attribution: [...attribution], titles: merged.titles };
  await finish(catalog, nextState(state, batch, merged, { watchDone }));
  process.exit(0);
}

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
  if (st.withSite || st.withLogo) catalog.attribution.push(STUDIO_CREDIT);
}
if (key && !fixture) {
  await enrichWatch(catalog.titles, { key });
  catalog.attribution.push(TMDB_CREDIT);
} else if (!fixture) {
  console.log('No TMDB_API_KEY set, so where-to-watch comes from AniList streaming links (not region specific).');
}
// A full build starts the weekly bookmark after the pages it just pulled, with every title checked now.
const now = new Date().toISOString();
await finish(catalog, fixture ? null : {
  ...emptyState(),
  nextPage: DATA_CONFIG.pages + 1,
  checked: Object.fromEntries(catalog.titles.map(t => [t.anilistId, now])),
});
