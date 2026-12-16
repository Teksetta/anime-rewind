// Everything the data script decides lives here, so it can be tuned without touching the logic.
export const DATA_CONFIG = {
  // How many records to pull, most popular first. 60 pages of 25 = 1,500 records, which is about 1,000 titles
  // once later seasons fold into their first season (Dragon Ball was past the old 200 cut).
  // Smaller pages keep each AniList query light now that it asks for up to 10 cast members per title.
  pages: 60,
  perPage: 25,
  // AniList allows about 30 requests a minute right now (their docs say 90 when healthy). Stay well under.
  anilistDelayMs: 2500,
  tmdbDelayMs: 120,
  region: 'US',
  formats: ['TV', 'TV_SHORT', 'MOVIE', 'OVA', 'ONA'],
  // Adult titles are excluded twice: in the query and again here. Ecchi is left out too, by default.
  excludeGenres: ['Hentai', 'Ecchi'],
  synopsisMaxChars: 320,
  // Other names a title can be searched by: its other titles, AniList synonyms (like "DBZ") and its folded later seasons.
  altMax: 8,
  altMaxChars: 48,
  // Cast members per title, main roles first, then supporting. Was 4, which is why every show stopped at 4.
  castMax: 10,
  // Seasons = the run of TV entries linked by AniList SEQUEL relations (each new season is its own AniList entry).
  // The script follows that run past the top titles, up to this many hops.
  seasonChainRounds: 6,
  // Set to 'tmdb' to use TMDB's season count instead when TMDB_API_KEY is set and TMDB found the show.
  // TMDB splits long shows by broadcast year or arc, so its numbers run higher (One Piece is 1 on AniList, 20+ on TMDB).
  seasonSource: 'anilist',
  // Studio credits: official site and logo from Wikidata / Wikimedia Commons, saved into public/data/studios/.
  // Looked-up studios are remembered in scripts/cache/studios.json and checked again after this many days.
  studioRecheckDays: 90,
  studioDelayMs: 400,
  studioLogoMaxBytes: 1500000,
  studioLogoWidth: 480,
};

// AniList genre -> our genre list. Anything not listed is dropped.
export const GENRE_MAP = {
  Action: 'action', Adventure: 'adventure', Comedy: 'comedy', Drama: 'drama', Fantasy: 'fantasy',
  Mystery: 'mystery', Romance: 'romance', 'Sci-Fi': 'sci-fi', 'Slice of Life': 'slice of life',
  Sports: 'sports', Psychological: 'psychological', Supernatural: 'supernatural', Mecha: 'mecha',
  Horror: 'horror', Thriller: 'thriller', 'Mahou Shoujo': 'fantasy',
};

// Our four moods, scored from genres and a few tags. A title gets its top one or two.
export const MOOD_RULES = {
  light: { genres: ['Comedy', 'Slice of Life', 'Sports'], tags: ['Iyashikei', 'Cute Girls Doing Cute Things', 'Food', 'Parody'] },
  emotional: { genres: ['Drama', 'Romance'], tags: ['Tragedy', 'Coming of Age', 'Found Family', 'Grief', 'Family Life'] },
  intense: { genres: ['Action', 'Horror', 'Thriller'], tags: ['War', 'Survival', 'Gore', 'Revenge', 'Martial Arts'] },
  mind: { genres: ['Psychological', 'Mystery'], tags: ['Time Manipulation', 'Time Loop', 'Philosophy', 'Unreliable Narrator', 'Mind Games', 'Cyberpunk'] },
};

// Streaming names as AniList or TMDB write them -> the names the site shows, and what kind of access.
export const SERVICE_MAP = {
  Crunchyroll: ['Crunchyroll', 'subscription'],
  Netflix: ['Netflix', 'subscription'],
  Hulu: ['Hulu', 'subscription'],
  Max: ['Max', 'subscription'], 'HBO Max': ['Max', 'subscription'],
  'Amazon Prime Video': ['Prime Video', 'subscription'], 'Amazon Video': ['Prime Video', 'rent'], 'Prime Video': ['Prime Video', 'subscription'],
  Tubi: ['Tubi', 'free'], 'Tubi TV': ['Tubi', 'free'],
};

export const MOTIFS = ['bars', 'sun', 'moon', 'rings', 'shards', 'bolt', 'wave', 'grid', 'petals', 'leaf'];
