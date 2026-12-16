# Putting Anime Rewind on a subdomain

The built site is plain static files: `npm run build` makes a `dist/` folder of HTML, CSS, JS and the catalog. Any host that serves files works. Nothing here touches your WordPress site.

Below, `picker.yourdomain.com` stands for whatever subdomain you choose.

## Before you go live

1. **Name.** Replace "Anime Rewind" in `index.html` (the `<title>` and the neon sign button).
2. **Real data.** `npm run data`, then `npm run dev` and look it over.
3. **Terms.** Read AniList's API terms and, if you use it, TMDB's. As far as I know both allow non-commercial use with credit, which fits a portfolio piece, but I haven't checked the current wording. The site already shows the credit lines in the results sidebar. TMDB also asks for its logo where its data appears; add it if you use a key.
4. **Cover images.** The data points at AniList's image server rather than copying the files. Confirm you're comfortable hotlinking them, or switch to the generated art by removing `cover` and `banner` in `scripts/lib/map.mjs`.

## Option A: your current host (GoDaddy), no new accounts

Good for: getting it up today. Refresh is manual.

1. In GoDaddy, open your hosting's cPanel and go to **Domains** (or **Subdomains**). Create `picker` under your domain. Note the folder it makes, usually `public_html/picker`.
2. On your computer: `npm run data && npm run build`.
3. In cPanel **File Manager**, open that folder and upload everything inside `dist/` (not the `dist` folder itself). Or use SFTP with your hosting login.
4. Visit `https://picker.yourdomain.com`. If it says not secure, run **SSL/TLS Status** in cPanel and issue a certificate for the new subdomain.
5. To refresh titles, repeat steps 2 and 3. Weekly at most.

Note: this is the same aging host as your portfolio. A static folder can't break WordPress, but if you move hosts later, this moves with it.

## Option B: GitHub Pages, refreshes itself weekly

Good for: no upkeep. Needs a GitHub account and a repository.

1. Put this folder in a GitHub repository (private is fine on most plans; Pages from a private repo needs a paid plan, so public is the simple route).
2. Repository **Settings > Pages > Source: GitHub Actions**.
3. Optional: **Settings > Secrets and variables > Actions**, add `TMDB_API_KEY`.
4. Push to `main`. The workflow in `.github/workflows/refresh-catalog.yml` pulls the data, runs the tests, builds and publishes. It runs again every Monday on its own.
5. Custom subdomain: in **Settings > Pages**, enter `picker.yourdomain.com`. Then in GoDaddy **DNS**, add a `CNAME` record: name `picker`, value `yourusername.github.io`. Tick **Enforce HTTPS** once it shows up.

## Getting a TMDB key (optional, only you can do this)

1. Make a free account at themoviedb.org.
2. **Settings > API**, request a developer key, describe it as a personal, non-commercial portfolio project.
3. Use either the "API Key" or the "API Read Access Token". Keep it out of the code: pass it on the command line or as a GitHub secret.

Without it, where-to-watch comes from AniList's streaming links, which aren't country specific.

## Checks after it's live

- Open it on your phone: the detail strip stacks and the case sits on top.
- Turn on "reduce motion" in your OS: the wall stops drifting and swaps stop.
- Try a browser with WebGL off: it falls back to flat covers.
