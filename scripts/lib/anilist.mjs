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
        edges { node { name { full } } voiceActors(language: JAPANESE, sort: [RELEVANCE]) { name { full } } }
      }
      externalLinks { site type }
    }
  }
}`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function fetchPage(page, { fetchImpl = fetch, log = console.log } = {}) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = await fetchImpl(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { page, perPage: DATA_CONFIG.perPage, formats: DATA_CONFIG.formats } }),
    });
    if (res.status === 429) {
      const wait = (Number(res.headers.get('retry-after')) || 60) * 1000;
      log(`  AniList asked us to slow down, waiting ${Math.round(wait / 1000)}s`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`AniList answered ${res.status} on page ${page}`);
    const json = await res.json();
    if (json.errors) throw new Error('AniList error: ' + json.errors.map(e => e.message).join('; '));
    return json.data.Page;
  }
  throw new Error(`AniList kept rate limiting page ${page}`);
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
