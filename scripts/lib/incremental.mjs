// Weekly catalog growth: add the next batch of titles, re-check the oldest ones, drop what AniList no longer has.
// The full rebuild (build-catalog.mjs --full) still works; this is the default when a catalog already exists.
import { DATA_CONFIG } from './config.mjs';
import { fetchPage, fetchByIds, fetchSequelChains, sleep } from './anilist.mjs';
import { shouldKeep, foldSeasons, toRecord, rankReach } from './map.mjs';

const isSeriesFormat = f => f === 'TV' || f === 'TV_SHORT';
const seriesPrequels = m => (m.relations?.edges || [])
  .filter(e => e.relationType === 'PREQUEL' && isSeriesFormat(e.node?.format))
  .map(e => e.node.id);

export function emptyState() {
  return { version: 1, nextPage: 1, checked: {} };
}

/**
 * Pulls one week's batch from AniList and turns it into catalog records.
 * Returns { records, remove: Set of AniList ids to take out, nextPage, stats }.
 */
export async function pullBatch({ prevTitles, state, fetchImpl = fetch, log = console.log, delayMs = DATA_CONFIG.anilistDelayMs, cfg = DATA_CONFIG, stopGrowingAt = Infinity }) {
  const pool = new Map(); // AniList id -> full record
  const add = list => list.forEach(m => pool.set(m.id, m));
  const existing = prevTitles.map(t => t.anilistId).filter(Number.isInteger);
  const stats = { grewPages: 0, wrapped: false, trending: 0, rechecked: 0, gone: [], dropped: [], folded: [], retryLater: 0 };
  let nextPage = Math.max(1, state.nextPage || 1);

  // 1. Grow: the next pages by popularity, picking up where last week stopped.
  if (prevTitles.length >= cfg.maxTitles) log(`Catalog is at its ${cfg.maxTitles}-title limit, so this run only re-checks.`);
  else {
    for (let i = 0; i < cfg.growPages; i++) {
      if (Date.now() > stopGrowingAt) { log('  out of time for growing, the next run picks up here'); break; }
      if (i) await sleep(delayMs);
      log(`AniList page ${nextPage} by popularity (${i + 1} of ${cfg.growPages} this run)`);
      let page;
      try { page = await fetchPage(nextPage, { fetchImpl, log, sort: 'POPULARITY_DESC' }); }
      catch (e) { log(`  page ${nextPage} failed, the next run starts there: ${e.message}`); break; }
      add(page.media);
      stats.grewPages++;
      if (!page.pageInfo?.hasNextPage) { nextPage = 1; stats.wrapped = true; log('  reached the end of AniList, back to page 1 next run'); break; }
      nextPage++;
    }
  }

  // 2. Trending now, so a new hit doesn't wait months for the bookmark to reach it.
  for (let p = 1; p <= cfg.trendingPages; p++) {
    await sleep(delayMs);
    try { const page = await fetchPage(p, { fetchImpl, log, sort: 'TRENDING_DESC' }); add(page.media); stats.trending += page.media.length; }
    catch (e) { log(`  trending page ${p} failed: ${e.message}`); break; }
  }

  // 3. Re-check the titles checked longest ago (never-checked ones first). Anything AniList no longer returns is gone.
  const checkedAt = id => Date.parse(state.checked?.[id] || 0) || 0;
  const due = existing.filter(id => !pool.has(id)).sort((a, b) => checkedAt(a) - checkedAt(b)).slice(0, cfg.refreshPerRun);
  if (due.length) {
    log(`Re-checking ${due.length} titles already in the catalog`);
    await sleep(delayMs);
    const got = await fetchByIds(due, { fetchImpl, log, delayMs });
    add(got.media);
    stats.rechecked = got.media.length;
    stats.retryLater = got.failed.length;
    if (got.missing.length > Math.max(5, due.length * cfg.maxGoneShare)) {
      log(`  ${got.missing.length} titles came back missing at once; that looks like an AniList problem, so nothing is dropped this run`);
    } else stats.gone = got.missing;
  }

  // 4. A later season (Season 3 trending, say) brings in its first season, which is the title the site shows.
  for (let r = 0; r < cfg.seasonChainRounds; r++) {
    const want = new Set();
    for (const m of pool.values()) if (isSeriesFormat(m.format)) for (const id of seriesPrequels(m)) if (!pool.has(id)) want.add(id);
    if (!want.size) break;
    await sleep(delayMs);
    const got = await fetchByIds([...want], { fetchImpl, log, delayMs });
    if (!got.media.length) break;
    add(got.media);
    log(`  brought in ${got.media.length} earlier seasons so their shows start at season 1`);
  }

  // 5. Same rules as the full build: keep safe titles, fold later seasons into their first, follow sequels for counts.
  const kept = [...pool.values()].filter(m => shouldKeep(m) && cfg.formats.includes(m.format));
  const keptIds = new Set(kept.map(m => m.id));
  log('Following later seasons so season counts are complete');
  await sleep(delayMs);
  const chain = await fetchSequelChains(kept, { fetchImpl, log, delayMs });
  const fold = foldSeasons(kept, chain);
  const records = kept.filter(m => fold.keep.has(m.id)).map(m => toRecord(m, { ...fold, popRank: new Map(), total: 1 }));

  // What comes out of the catalog: gone from AniList, no longer passing the filters, or now folded into an earlier season.
  const remove = new Set(stats.gone);
  const existingSet = new Set(existing);
  for (const id of pool.keys()) if (existingSet.has(id) && !keptIds.has(id)) { remove.add(id); stats.dropped.push(id); }
  for (const run of fold.members.values()) for (const m of run.slice(1)) if (existingSet.has(m.id)) { remove.add(m.id); stats.folded.push(m.id); }
  for (const r of records) remove.delete(r.anilistId);
  return { records, remove, nextPage, stats };
}

/**
 * Merges a batch into the previous catalog. watchDone holds the record ids TMDB looked at this run;
 * a re-checked title TMDB didn't get to keeps last week's where-to-watch.
 */
export function mergeCatalog(prev, batch, { watchDone = null, maxTitles = DATA_CONFIG.maxTitles } = {}) {
  const old = new Map(prev.titles.map(t => [t.anilistId, t]));
  const byId = new Map(old);
  for (const id of batch.remove) byId.delete(id);
  for (const r of batch.records) {
    const was = old.get(r.anilistId);
    if (was && watchDone && !watchDone.has(r.id)) {
      // This week's AniList links still reach the services last week's list names.
      const urls = new Map((r.watch || []).filter(w => w.url).map(w => [w.service, w.url]));
      r.watch = (was.watch || []).map(w => urls.has(w.service) ? { ...w, url: urls.get(w.service) } : w);
      if (was.watchSource) r.watchSource = was.watchSource; else delete r.watchSource;
      if (was.watchLink) r.watchLink = was.watchLink;
      if (was.rating) r.rating = was.rating;
    }
    byId.set(r.anilistId, r);
  }
  let titles = [...byId.values()].sort((a, b) => (b.pop ?? -1) - (a.pop ?? -1));
  const cut = titles.slice(maxTitles).map(t => t.anilistId);
  titles = titles.slice(0, maxTitles);
  rankReach(titles);
  const added = batch.records.filter(r => !old.has(r.anilistId)).length;
  const removed = [...old.keys()].filter(id => !byId.has(id) || cut.includes(id)).length;
  return { titles, cut, added, removed };
}

// Updates the bookmark and the checked dates. Only titles fully looked at this run count as checked.
export function nextState(state, batch, merged, { now = new Date().toISOString(), watchDone = null } = {}) {
  const checked = { ...(state.checked || {}) };
  const live = new Set(merged.titles.map(t => t.anilistId));
  for (const r of batch.records) if (!watchDone || watchDone.has(r.id)) checked[r.anilistId] = now;
  for (const id of Object.keys(checked)) if (!live.has(Number(id))) delete checked[id];
  return {
    version: 1,
    nextPage: batch.nextPage,
    checked,
    lastRun: { at: now, total: merged.titles.length, added: merged.added, removed: merged.removed, rechecked: batch.stats.rechecked, pagesGrown: batch.stats.grewPages },
  };
}
