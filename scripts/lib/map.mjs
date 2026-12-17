// Turns one AniList media record into one catalog@0.1 record. Pure functions, no network.
import { DATA_CONFIG, GENRE_MAP, MOOD_RULES, SERVICE_MAP, SERVICE_HOSTS, MOTIFS } from './config.mjs';

export const CONTRACT = 'anime-picker/catalog@0.1';

export function stripHtml(s = '') {
  return String(s)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\((Source|Written by)[^)]*\)/gi, '')
    .replace(/\[(Source|Written by)[^\]]*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function trimSynopsis(s, max = DATA_CONFIG.synopsisMaxChars) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > max * 0.5 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…';
}

export function eraOf(year) {
  if (!year) return 'now';
  if (year < 2000) return '80s90s';
  if (year < 2010) return '2000s';
  if (year < 2020) return '2010s';
  return 'now';
}

export function formatOf(f) {
  if (f === 'MOVIE') return 'movie';
  if (f === 'TV' || f === 'TV_SHORT') return 'series';
  return 'ova'; // OVA, ONA, SPECIAL
}

export function lengthOf(format, totalEpisodes) {
  if (format === 'movie') return 'movie';
  return (totalEpisodes || 0) <= 26 ? 'short' : 'long';
}

export function moodsOf(m) {
  const tagNames = (m.tags || []).filter(t => !t.isMediaSpoiler && (t.rank ?? 100) >= 50).map(t => t.name);
  const scores = Object.entries(MOOD_RULES).map(([mood, r]) => [
    mood,
    (m.genres || []).filter(g => r.genres.includes(g)).length * 2 + tagNames.filter(t => r.tags.includes(t)).length,
  ]);
  scores.sort((a, b) => b[1] - a[1]);
  const out = scores.filter(([, s]) => s > 0).slice(0, 2).map(([mood]) => mood);
  return out.length ? out : ['light'];
}

// One base colour from AniList -> three related colours for the generated case art.
export function paletteOf(hex) {
  const h = /^#?[0-9a-f]{6}$/i.test(hex || '') ? hex.replace('#', '') : 'e4a15d';
  const n = parseInt(h, 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const mix = (t, k) => '#' + rgb.map((c, i) => Math.round(c + (t[i] - c) * k).toString(16).padStart(2, '0')).join('');
  return ['#' + h.toLowerCase(), mix([30, 20, 40], 0.55), mix([16, 14, 24], 0.85)];
}

// Kept for the data contract only. Since Dec 14 the site shows every title as a sleeve and ignores this field.
export function caseOf(format, id) {
  if (format === 'movie') return 'clamshell';
  return id % 3 === 0 ? 'bottom' : 'side';
}

// A link straight to the show on that service, or null: https only, and only on the service's own host.
export function serviceUrl(service, url) {
  if (typeof url !== 'string' || url.length > 300) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  const ok = (SERVICE_HOSTS[service] || []).some(h => host === h || host.endsWith('.' + h));
  return ok ? u.toString() : null;
}

// AniList's streaming links, one per service. A link with no language or an English one wins over another language.
// AniList image links, minus its grey "no picture" stand-in.
export function realImage(url) {
  return typeof url === 'string' && /^https:\/\//.test(url) && !/\/default\.(jpg|png)$/i.test(url) ? url : null;
}

// An AniList character or staff page, or null: https://anilist.co/<kind>/<id> with at most a name slug after it.
export function anilistPage(url, kind) {
  if (typeof url !== 'string' || url.length > 200) return null;
  const re = new RegExp(`^https://anilist\\.co/${kind}/\\d+(/[\\w%.-]*)?$`);
  return re.test(url) ? url : null;
}

export function watchFromLinks(links = []) {
  const best = new Map();
  for (const l of links || []) {
    if (!l || (l.type && l.type !== 'STREAMING') || l.isDisabled) continue;
    const hit = SERVICE_MAP[l.site];
    if (!hit) continue;
    const url = serviceUrl(hit[0], l.url);
    const rank = !url ? 2 : (!l.language || /^english$/i.test(l.language)) ? 0 : 1;
    const had = best.get(hit[0]);
    if (had && had.rank <= rank) continue;
    best.set(hit[0], { rank, entry: url ? { service: hit[0], kind: hit[1], url } : { service: hit[0], kind: hit[1] } });
  }
  return [...best.values()].map(v => v.entry);
}

export function trailerOf(t) {
  if (!t || !t.id) return null;
  if (t.site === 'youtube') return `https://www.youtube.com/watch?v=${t.id}`;
  if (t.site === 'dailymotion') return `https://www.dailymotion.com/video/${t.id}`;
  return null;
}

// Other names to search by: this entry's other titles and synonyms, then those of its folded later seasons
// (so "dragon ball z" or "dbz" still finds a run that folded into Dragon Ball). Latin script only, short, no repeats.
export function altTitlesOf(m, run = [m]) {
  const own = (m.title.english || m.title.romaji || '').toLowerCase();
  const seen = new Set([own]), out = [];
  const add = s => {
    if (typeof s !== 'string') return;
    const v = s.replace(/\s+/g, ' ').trim();
    const k = v.toLowerCase();
    if (!v || v.length > DATA_CONFIG.altMaxChars || seen.has(k) || !/^[\x20-\x7E\u00C0-\u024F\u2018-\u201D]+$/.test(v)) return;
    seen.add(k); out.push(v);
  };
  for (const r of run) { add(r.title?.english); add(r.title?.romaji); (r.synonyms || []).forEach(add); }
  return out.slice(0, DATA_CONFIG.altMax);
}

export function shouldKeep(m) {
  if (m.isAdult) return false;
  if (m.status === 'NOT_YET_RELEASED') return false; // no episodes or runtime yet; it comes in once it airs
  if ((m.genres || []).some(g => DATA_CONFIG.excludeGenres.includes(g))) return false;
  if ((m.tags || []).some(t => t.isAdult && (t.rank ?? 0) >= 60)) return false;
  if (!m.title || !(m.title.english || m.title.romaji)) return false;
  return true;
}

/**
 * Seasons: a TV entry whose PREQUEL is also a TV entry in the pull is folded into the first season.
 * Returns { keep: Set of ids that start a run, seasons: Map id -> season count, totalEps: Map id -> episodes,
 *   members: Map id -> the records in that run, first season first }.
 */
export function foldSeasons(media, extra = []) {
  const byId = new Map(media.map(m => [m.id, m]));
  const chain = new Map([...extra.map(m => [m.id, m]), ...media.map(m => [m.id, m])]); // extra records only lengthen a run
  const isSeries = m => m && (m.format === 'TV' || m.format === 'TV_SHORT');
  const prequelOf = m => (m.relations?.edges || []).find(e => e.relationType === 'PREQUEL' && byId.has(e.node.id) && isSeries(byId.get(e.node.id)));
  const sequelOf = m => (m.relations?.edges || []).find(e => e.relationType === 'SEQUEL' && chain.has(e.node.id) && isSeries(chain.get(e.node.id)));
  const keep = new Set(), seasons = new Map(), totalEps = new Map(), members = new Map();
  for (const m of media) {
    if (isSeries(m) && prequelOf(m)) continue; // a later season, folded into its first
    keep.add(m.id);
    let n = 1, eps = m.episodes || 0, cur = m, guard = 0;
    const run = [m];
    const visited = new Set([m.id]);
    while (isSeries(cur) && guard++ < 40) {
      const s = sequelOf(cur);
      if (!s || visited.has(s.node.id)) break;
      visited.add(s.node.id);
      cur = chain.get(s.node.id);
      run.push(cur);
      n++; eps += cur.episodes || 0;
    }
    seasons.set(m.id, n);
    totalEps.set(m.id, eps);
    members.set(m.id, run);
  }
  return { keep, seasons, totalEps, members };
}

// Animation studios only (not producers or licensors), main credit first. Site and logo are filled in later by studios.mjs;
// until then each one links to its AniList studio page.
export function studiosOf(m) {
  const out = [], seen = new Set();
  const edges = [...(m.studios?.edges || [])].sort((a, b) => (b.isMain ? 1 : 0) - (a.isMain ? 1 : 0));
  for (const e of edges) {
    const n = e.node;
    if (!n || !n.isAnimationStudio || !n.name || seen.has(n.id)) continue;
    seen.add(n.id);
    const anilistUrl = /^https:\/\/anilist\.co\//.test(n.siteUrl || '') ? n.siteUrl : `https://anilist.co/studio/${n.id}`;
    out.push({ name: n.name, anilistId: n.id, url: anilistUrl, urlKind: 'anilist', logo: null });
  }
  return out.slice(0, 4);
}

// reach: most popular third is mainstream; well rated but less known is a hidden gem; the rest is cult.
export function reachOf(m, popRank, total) {
  if (popRank < total / 3) return 'mainstream';
  if ((m.averageScore || 0) >= 78) return 'gem';
  return 'cult';
}

// Re-ranks reach across the whole catalog, since weekly batches each see only part of it. Titles without pop keep theirs.
export function rankReach(titles) {
  const ranked = titles.filter(t => Number.isFinite(t.pop)).sort((a, b) => b.pop - a.pop);
  ranked.forEach((t, i) => { t.reach = reachOf({ averageScore: t.score }, i, ranked.length); });
}

// Shows nothing streams in the region stay in the catalog, marked so the site can say so.
export function markStreaming(titles) {
  for (const t of titles) {
    if (Array.isArray(t.watch) && t.watch.length) delete t.notStreaming;
    else t.notStreaming = true;
  }
}

export function toRecord(m, ctx) {
  const format = formatOf(m.format);
  const year = m.seasonYear || m.startDate?.year || null;
  const seasons = ctx.seasons.get(m.id) || 1;
  const airedSoFar = m.nextAiringEpisode?.episode ? m.nextAiringEpisode.episode - 1 : null;
  const episodes = format === 'movie' ? null : (ctx.totalEps.get(m.id) || m.episodes || airedSoFar || null);
  const airing = m.status === 'RELEASING';
  const genres = [...new Set((m.genres || []).map(g => GENRE_MAP[g]).filter(Boolean))].slice(0, 4);
  const tags = (m.tags || [])
    .filter(t => !t.isMediaSpoiler && !t.isAdult && (t.rank ?? 0) >= 60)
    .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0))
    .slice(0, 6).map(t => t.name.toLowerCase());
  const cast = (m.characters?.edges || [])
    .map(e => {
      const vas = (e.voiceActors || []).filter(v => v?.name?.full);
      const lang = v => (v.languageV2 || '').toLowerCase();
      // Older answers asked for Japanese only and carry no language: their first voice actor is the Japanese one.
      const ja = vas.find(v => lang(v) === 'japanese') || (vas[0] && !vas[0].languageV2 ? vas[0] : null);
      const en = vas.find(v => lang(v) === 'english');
      const seen = new Set([ja, en].filter(Boolean).map(v => v.id ?? v.name.full));
      const more = new Set(vas.map(v => v.id ?? v.name.full).filter(k => !seen.has(k))).size;
      return {
        character: e.node?.name?.full,
        va: ja?.name?.full || null,
        main: e.role === 'MAIN',
        img: realImage(e.node?.image?.large), // AniList character portrait (not a cutout; has its own background)
        vaImg: realImage(ja?.image?.large), // the Japanese voice actor's photo, for the card behind the character
        url: anilistPage(e.node?.siteUrl, 'character'), // the character's AniList page
        vaUrl: anilistPage(ja?.siteUrl, 'staff'), // the Japanese voice actor's AniList page
        dub: en?.name?.full || null, // the English dub voice actor
        dubImg: realImage(en?.image?.large),
        dubUrl: anilistPage(en?.siteUrl, 'staff'),
        vaMore: more, // other voice actors AniList lists for this character (other dubs and languages), for a "+N" chip
      };
    })
    .map(c => { for (const k of ['vaImg', 'url', 'vaUrl', 'dub', 'dubImg', 'dubUrl', 'vaMore']) if (!c[k]) delete c[k]; return c; })
    .filter(c => c.character).slice(0, DATA_CONFIG.castMax);
  const rec = {
    id: `al${m.id}`,
    anilistId: m.id,
    malId: m.idMal || null,
    title: m.title.english || m.title.romaji,
    titleJa: m.title.native || null,
    alt: altTitlesOf(m, ctx.members?.get(m.id) || [m]),
    format, year,
    ...(format === 'movie' ? { runtimeMin: m.duration || null } : { episodes, epMin: m.duration || null }),
    seasons,
    length: lengthOf(format, episodes),
    mood: moodsOf(m),
    genres: genres.length ? genres : ['drama'],
    tags,
    era: eraOf(year),
    reach: reachOf(m, ctx.popRank.get(m.id) ?? 0, ctx.total),
    synopsis: trimSynopsis(stripHtml(m.description || '')),
    cast,
    studios: studiosOf(m),
    watch: watchFromLinks(m.externalLinks),
    trailer: trailerOf(m.trailer),
    trailerVideo: m.trailer?.id && ['youtube', 'dailymotion'].includes(m.trailer.site) ? { site: m.trailer.site, id: m.trailer.id } : null,
    art: {
      palette: paletteOf(m.coverImage?.color),
      motif: MOTIFS[m.id % MOTIFS.length],
      cover: m.coverImage?.extraLarge || m.coverImage?.large || null,
      banner: m.bannerImage || null,
    },
    case: caseOf(format, m.id),
    ...(airing ? { airing: true } : {}),
    score: m.averageScore ?? null, // AniList average, 0 to 100. The site hides it until you pick a score source.
    pop: m.popularity ?? null, // AniList popularity (people with it on a list). Used to rank reach across weekly batches.
  };
  // audio (sub/dub) has no dependable source yet, so it is left out and the site hides that filter.
  return rec;
}

export function buildCatalog(media, { source = 'AniList', generatedAt = new Date().toISOString(), extra = [] } = {}) {
  const kept0 = media.filter(shouldKeep);
  const byPop = [...kept0].sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  const popRank = new Map(byPop.map((m, i) => [m.id, i]));
  const fold = foldSeasons(kept0, extra);
  const titles = kept0.filter(m => fold.keep.has(m.id)).map(m => toRecord(m, { ...fold, popRank, total: kept0.length }));
  return {
    contract: CONTRACT,
    source,
    generatedAt,
    attribution: [
      'Title, season and studio data from AniList (anilist.co).',
    ],
    titles,
  };
}
