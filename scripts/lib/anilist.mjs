// Pulls popular, non-adult anime from AniList's public GraphQL API. No key needed.
import { DATA_CONFIG } from './config.mjs';

export const ANILIST_URL = 'https://graphql.anilist.co';

// Everything the site needs about one title. Shared by the page query and the look-up-by-id query.
export const MEDIA_FIELDS = `
      id idMal isAdult format status episodes duration seasonYear startDate { year }
      title { romaji english native }
      synonyms
      description(asHtml: false)
      genres
      tags { name rank isMediaSpoiler isAdult }
      averageScore popularity
      coverImage { extraLarge large color }
      bannerImage
      trailer { id site }
      nextAiringEpisode { episode }
      relations { edges { relationType node { id type format } } }
      characters(sort: [ROLE, RELEVANCE], perPage: ${DATA_CONFIG.castMax}) {
        edges { role node { name { full } image { large } siteUrl } voiceActors(language: JAPANESE, sort: [RELEVANCE]) { name { full } image { large } siteUrl } }
      }
      externalLinks { site type url language isDisabled }
      studios(isMain: true) { edges { isMain node { id name isAnimationStudio siteUrl } } }
`;

export const QUERY = `
query ($page: Int, $perPage: Int, $formats: [MediaFormat], $sort: [MediaSort]) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { hasNextPage }
    media(type: ANIME, isAdult: false, sort: $sort, format_in: $formats) {${MEDIA_FIELDS}    }
  }
}`;

// The same fields for titles already in the catalog, looked up by id. No adult or format filter here on purpose:
// a title that turned adult or changed format still comes back, so the script can drop it, and only titles
// AniList no longer has at all are missing from the answer.
export const ID_QUERY = `
query ($ids: [Int], $perPage: Int) {
  Page(page: 1, perPage: $perPage) {
    media(id_in: $ids, type: ANIME) {${MEDIA_FIELDS}    }
  }
}`;

// Later seasons that did not make the popularity cut, looked up by id so the season count can follow the whole run.
export const CHAIN_QUERY = `
query ($ids: [Int]) {
  Page(page: 1, perPage: 50) {
    media(id_in: $ids, type: ANIME) { id format episodes title { romaji english } synonyms relations { edges { relationType node { id type format } } } }
  }
}`;

export const sleep = ms => new Promise(r => setTimeout(r, ms));

async function post(query, variables, { fetchImpl = fetch, log = console.log, what = 'a query' } = {}) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = await fetchImpl(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 429) {
      const wait = (Number(res.headers.get('retry-after')) || 60) * 1000;
      log(`  AniList asked us to slow down, waiting ${Math.round(wait / 1000)}s`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`AniList answered ${res.status} on ${what}`);
    const json = await res.json();
    if (json.errors) throw new Error('AniList error: ' + json.errors.map(e => e.message).join('; '));
    return json.data.Page;
  }
  throw new Error(`AniList kept rate limiting ${what}`);
}

export function fetchPage(page, { fetchImpl = fetch, log = console.log, sort = 'POPULARITY_DESC' } = {}) {
  return post(QUERY, { page, perPage: DATA_CONFIG.perPage, formats: DATA_CONFIG.formats, sort: [sort] }, { fetchImpl, log, what: `page ${page}` });
}

// Full records for up to perPage ids at a time. Returns { media, missing } where missing lists ids AniList did not return.
export async function fetchByIds(ids, { fetchImpl = fetch, log = console.log, delayMs = DATA_CONFIG.anilistDelayMs, chunk = DATA_CONFIG.perPage } = {}) {
  const media = [], missing = [], failed = [];
  for (let i = 0; i < ids.length; i += chunk) {
    const part = ids.slice(i, i + chunk);
    if (i) await sleep(delayMs);
    let page;
    try { page = await post(ID_QUERY, { ids: part, perPage: chunk }, { fetchImpl, log, what: 'a look-up by id' }); }
    catch (e) { log(`  look-up by id failed, will try these again next run: ${e.message}`); failed.push(...part); continue; }
    const got = new Set(page.media.map(m => m.id));
    // An empty answer for a big chunk is more likely a hiccup than that many deletions, so it doesn't count as gone.
    if (!got.size && part.length >= 5) { failed.push(...part); continue; }
    media.push(...page.media);
    missing.push(...part.filter(id => !got.has(id)));
  }
  return { media, missing, failed };
}

/**
 * Follows SEQUEL links of TV entries past the edge of the pull, so a show whose later seasons are less popular
 * still counts all of them. Returns extra records (id, format, episodes, relations) used only for counting.
 */
export async function fetchSequelChains(media, { fetchImpl = fetch, log = console.log, rounds = DATA_CONFIG.seasonChainRounds, delayMs = DATA_CONFIG.anilistDelayMs } = {}) {
  const known = new Map(media.map(m => [m.id, m]));
  const extra = [];
  const isSeries = f => f === 'TV' || f === 'TV_SHORT';
  let frontier = media;
  for (let r = 0; r < rounds; r++) {
    const want = new Set();
    for (const m of frontier) {
      if (!isSeries(m.format)) continue;
      for (const e of m.relations?.edges || []) if (e.relationType === 'SEQUEL' && isSeries(e.node.format) && !known.has(e.node.id)) want.add(e.node.id);
    }
    if (!want.size) break;
    const ids = [...want];
    frontier = [];
    for (let i = 0; i < ids.length; i += 50) {
      await sleep(delayMs);
      const page = await post(CHAIN_QUERY, { ids: ids.slice(i, i + 50) }, { fetchImpl, log, what: 'the season lookup' });
      for (const m of page.media) { known.set(m.id, m); extra.push(m); frontier.push(m); }
    }
    log(`  followed ${ids.length} later seasons outside the top titles`);
  }
  return extra;
}

export async function fetchAll({ pages = DATA_CONFIG.pages, fetchImpl, log = console.log, delayMs = DATA_CONFIG.anilistDelayMs } = {}) {
  const all = [];
  for (let p = 1; p <= pages; p++) {
    log(`AniList page ${p} of ${pages}`);
    const page = await fetchPage(p, { fetchImpl, log });
    all.push(...page.media);
    if (!page.pageInfo.hasNextPage) break;
    if (p < pages) await sleep(delayMs);
  }
  return all;
}
