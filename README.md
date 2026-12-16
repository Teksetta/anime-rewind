# Anime Rewind

An anime picker you browse like a late-night video store. A neon sign flickers on, a few quick questions over a drifting wall of VHS tapes, a shelf of picks, and cassettes that slide out of their sleeves beside the details.

Working name. Change it in `index.html` (title and the neon sign).

## Run it

Needs Node 18 or newer.

```
npm install
npm run dev
```

Open the address it prints. With no real data yet, it runs on 24 hand-made sample titles.

## Get real titles

```
npm run data
```

Pulls about 200 popular titles from AniList (no key needed), checks them against the data contract, and writes `public/data/catalog.json`. The site picks that file up on its own. Takes about 15 seconds. Run it weekly at most.

For where-to-watch by country, add a free TMDB key first (see `DEPLOY.md`):

```
TMDB_API_KEY=your_key npm run data
```

## Check it

```
npm test
```

Runs the data checks offline, then clicks through the app in a fake browser, once without 3D and once with it.

## Where things live

| To change | Edit |
|---|---|
| Colours, fonts, the two room themes | `src/styles/theme.css` |
| Intro timing, tape reveal (side or under), trailer delay, background blur and opacity, hover lift | `src/styles/theme.css`, bottom block |
| Click sound file, growing-up pictures, intro on every visit | `src/config.js` |
| Layout and components | `src/styles/app.css` |
| Motion, blur, tape counts, speeds | `src/config.js` |
| Questions, scoring, the 3D tape wall, the detail strip | `src/app.js` |
| Saving answers (browser now, a server later) | `src/lib/store.js` |
| What the data script pulls and how it maps genres to moods | `scripts/lib/config.mjs` |
| The data contract | `scripts/lib/contract.mjs` |

The look is kept apart from the flow on purpose: restyle `theme.css` and the questions, scoring and 3D keep working.

## Known gaps

- Sub or dub has no dependable public source, so that filter hides itself when the data has none.
- Ratings stay hidden until you pick a score source. AniList's average is in the data as `score`.
- Later seasons fold into the first only when both are in the pull.
- Real cover images paint onto the drifting 3D wall only if the image host allows it (CORS). If not, the wall keeps the generated art and the real cover shows everywhere else.
- Trailers play from YouTube inside the details column. A few studios block embedding; those show YouTube's own "unavailable" screen.

## Going live

See `DEPLOY-NETLIFY.md` (private GitHub repo plus Netlify on a subdomain). `DEPLOY.md` has the older GoDaddy and GitHub Pages routes.

## Seasons and studio credits (Dec 16)
- Seasons: counted from AniList, following each show's SEQUEL links between TV entries (the script looks past the top titles for later seasons). Shows with 2 to 3 seasons get a neat stack of tapes behind the selected one, 4 or more a messy pile, capped at `pileMax` (5) tapes in src/config.js; the label shows the real number. Set `seasonSource: 'tmdb'` in scripts/lib/config.mjs to use TMDB's count instead (needs TMDB_API_KEY).
- Studio credits: animation studios from AniList. `npm run data` also looks up each studio's official site (Wikidata) and logo (Wikimedia Commons), saves logos to public/data/studios/ and remembers lookups in scripts/cache/studios.json. Commit both with the catalog. A studio without a logo shows its name as a wordmark; one without a site links to its AniList page. Fix a wrong match in scripts/studio-overrides.json (see the top of scripts/lib/studios.mjs). Skip the lookup with `npm run data -- --no-studios`.
