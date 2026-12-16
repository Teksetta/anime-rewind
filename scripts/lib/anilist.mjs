// Pulls popular, non-adult anime from AniList's public GraphQL API. No key needed.
import { DATA_CONFIG } from './config.mjs';

export const ANILIST_URL = 'https://graphql.anilist.co';

export const QUERY = `
query ($page: Int, $perPage: Int, $formats: [MediaFormat]) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { hasNextPage }
    media(type: ANIME, isAdult: false, sort: POPULARITY_DESC, format_in: $formats) {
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
        edges { role node { name { full } image { large } } voiceActors(language: JAPANESE, sort: [RELEVANCE]) { name { full } } }
      }
      externalLinks { site type }
      studios(isMain: true) { edges { isMain node { id name isAnimationStudio siteUrl } } }
    }
  }
}`;

// Later seasons that did not make the popularity cut, looked up by id so the season count can follow the whole run.
export const CHAIN_QUERY = `
query ($ids: [Int]) {
  Page(page: 1, perPage: 50) {
    media(id_in: $ids, type: ANIME) { id format episodes title { romaji english } synonyms relations { edges { relationType node { id type format } } } }
  }
}`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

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

export function fetchPage(page, { fetchImpl = fetch, log = console.log } = {}) {
  return post(QUERY, { page, perPage: DATA_CONFIG.perPage, formats: DATA_CONFIG.formats }, { fetchImpl, log, what: `page ${page}` });
}

/**
 * Follows SEQUEL links of TV entries past the edge of the pull, so a show whose later seasons are less popular
 * still counts all of them. Returns extra records (id, format, episodes, relations) used only for counting.
 */
export async function fetchSequelChains(media, { fetchImpl = fetch, log = console.log, rounds = DATA_CONFIG.seasonChainRounds } = {}) {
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
      await sleep(DATA_CONFIG.anilistDelayMs);
      const page = await post(CHAIN_QUERY, { ids: ids.slice(i, i + 50) }, { fetchImpl, log, what: 'the season lookup' });
      for (const m of page.media) { known.set(m.id, m); extra.push(m); frontier.push(m); }
    }
    log(`  followed ${ids.length} later seasons outside the top titles`);
  }
  return extra;
}

export async function fetchAll({ pages = DATA_CONFIG.pages, fetchImpl, log = console.log } = {}) {
  const all = [];
  for (let p = 1; p <= pages; p++) {
    log(`AniList page ${p} of ${pages}`);
    const page = await fetchPage(p, { fetchImpl, log });
    all.push(...page.media);
    if (!page.pageInfo.hasNextPage) break;
    if (p < pages) await sleep(DATA_CONFIG.anilistDelayMs);
  }
  return all;
}
