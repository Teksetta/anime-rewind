# Going live on Netlify (same setup as Watt Happened)

A private GitHub repo under Teksetta, a Netlify site that builds from it, and a subdomain of tofua-animation.com.
`animerewind.tofua-animation.com` below is a placeholder. Use whatever name you pick.

The data script does not run on Netlify. You pull the catalog on your Mac and commit it, so no API key ever goes to Netlify or GitHub.

## 1. Pull the real catalog (your Mac)

```
cd app
npm install
TMDB_API_KEY=your_key npm run data
npm test
npm run dev
```

Look it over at the address it prints. This writes `public/data/catalog.json`, which you commit.

## 2. Make the private repo and push

1. On GitHub, under the Teksetta account, create a new **private** repository, e.g. `anime-rewind`. Leave it empty (no README).
2. In Terminal, inside the `app` folder:

```
git init
git add .
git commit -m "Anime Rewind v2"
git branch -M main
git remote add origin https://github.com/Teksetta/anime-rewind.git
git push -u origin main
```

`.gitignore` keeps `node_modules`, `dist` and any `.env` file out.

## 3. Connect it in Netlify

1. Netlify: **Add new site > Import an existing project > GitHub**, pick `Teksetta/anime-rewind`.
2. Netlify reads `netlify.toml`: build command `npm run build`, publish folder `dist`. Leave the rest as is.
3. Deploy. You get a `*.netlify.app` address to check first.
4. No environment variables are needed, because the build doesn't run the data script.

## 4. Point the subdomain at it

1. Netlify: **Site configuration > Domain management > Add a domain**, enter `animerewind.tofua-animation.com`.
2. Where tofua-animation.com's DNS lives, add a **CNAME** record: name `animerewind`, value your site's `*.netlify.app` address.
3. Back in Netlify, wait for the domain to verify, then let it issue the HTTPS certificate.

## Refreshing titles later

Run `npm run data` on your Mac again, commit `public/data/catalog.json`, push. Netlify rebuilds by itself. Weekly at most.

If you'd rather Netlify refresh on its own, change the build command to `npm run data && npm run build` and add `TMDB_API_KEY` under **Site configuration > Environment variables**. Then each deploy pulls from AniList, which takes about 30 seconds and fails the deploy if AniList is down.

## Before you share the link

- Credits: the results sidebar credits AniList, and TMDB and JustWatch when where-to-watch comes from TMDB. Keep them.
- Covers and banners load from AniList's image server. Fine for a portfolio piece as far as I know, but check you're comfortable with that.
- Optional: drop `click.mp3` in `public/sfx/`, and growing-up pictures in `public/img/grew/` (see the README in each).

## Preview branch

The `preview` branch builds at https://preview--anime-rewind.netlify.app when Netlify branch builds are on. Production deploys only from `main`.
