// Studio credits: for each animation studio AniList names, find its official website (Wikidata P856) and its logo
// (Wikidata P154, a file on Wikimedia Commons), and save the logo into public/data/studios/ so the site never loads
// images from other hosts. Runs at build time only. No key needed.
//
// Wrong match? Put a fix in scripts/studio-overrides.json, keyed by the studio name as AniList writes it:
//   { "Bones": { "wikidata": "Q123" } }              use this Wikidata item
//   { "Some Studio": { "site": "https://…" } }        use this site, keep looking for a logo
//   { "Some Studio": { "logo": false } }              show the name instead of a logo
//   { "Some Studio": { "skip": true } }               no lookup; name and AniList link only
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DATA_CONFIG } from './config.mjs';
import { logoTone } from './logotone.mjs';

const WD = 'https://www.wikidata.org/w/api.php';
const FILEPATH = 'https://commons.wikimedia.org/wiki/Special:FilePath/';
// Wikimedia asks automated clients to say who they are. Generic on purpose: no personal details.
const UA = 'AnimeRewindCatalogBuilder/0.2 (personal non-commercial project; build-time only)';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Words in a Wikidata description that say the item is a studio or company, not a person, a film or a place.
const STUDIO_WORDS = /\b(anim\w*|studio|company|production|film|entertainment|kabushiki|corporation|enterprise)\b/i;
// A plain "company" is not enough: Orange matched the French telecom and Nexus a German e-health firm. The description
// has to point at animation, a studio or Japan before an item can count as the studio.
const ANIME_HINT = /\b(anim\w*|studio|japan\w*)\b/i;
const NOT_STUDIO = /\b(television series|anime series|manga|film directed|novel|album|song|character|given name|family name|human settlement|video game)\b/i;

export function normalize(s) { return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); }

export function pickEntity(name, entities) {
  const want = normalize(name);
  const scored = entities.map((e, i) => {
    const desc = e.descriptions?.en?.value || '';
    const labels = [e.labels?.en?.value, ...(e.aliases?.en || []).map(a => a.value)].filter(Boolean).map(normalize);
    let s = 0;
    if (labels.includes(want)) s += 4;
    else if (labels.some(l => l.includes(want) || want.includes(l))) s += 1;
    if (STUDIO_WORDS.test(desc)) s += 3;
    if (NOT_STUDIO.test(desc)) s -= 6;
    if (!ANIME_HINT.test(desc)) s -= 6;
    if (e.claims?.P856) s += 1;
    if (e.claims?.P154) s += 1;
    return { e, s: s - i * 0.1 };
  }).filter(x => x.s >= 5).sort((a, b) => b.s - a.s);
  return scored[0]?.e || null;
}

export function claimValue(entity, prop) {
  const list = entity?.claims?.[prop] || [];
  const best = list.find(c => c.rank === 'preferred') || list.find(c => c.rank !== 'deprecated');
  return best?.mainsnak?.datavalue?.value ?? null;
}

export function safeSite(u) {
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.includes('.') ? x.toString() : null; } catch { return null; }
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

async function getJson(url, fetchImpl) {
  for (let i = 0; i < 4; i++) {
    const res = await fetchImpl(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json' } });
    if (res.status === 429) { await sleep(5000 * (i + 1)); continue; }
    if (!res.ok) throw new Error(`Wikidata answered ${res.status}`);
    return res.json();
  }
  throw new Error('Wikidata kept rate limiting');
}

async function findEntity(name, override, fetchImpl) {
  let ids;
  if (override?.wikidata) ids = [override.wikidata];
  else {
    const q = new URL(WD);
    Object.entries({ action: 'wbsearchentities', search: name, language: 'en', uselang: 'en', type: 'item', limit: '6', format: 'json' }).forEach(([k, v]) => q.searchParams.set(k, v));
    ids = ((await getJson(q, fetchImpl)).search || []).map(r => r.id);
  }
  if (!ids.length) return null;
  const g = new URL(WD);
  Object.entries({ action: 'wbgetentities', ids: ids.join('|'), props: 'labels|aliases|descriptions|claims', languages: 'en', format: 'json' }).forEach(([k, v]) => g.searchParams.set(k, v));
  const ents = Object.values((await getJson(g, fetchImpl)).entities || {}).filter(e => !e.missing);
  if (override?.wikidata) return ents[0] || null;
  // keep the search order
  const order = new Map(ids.map((id, i) => [id, i]));
  ents.sort((a, b) => order.get(a.id) - order.get(b.id));
  return pickEntity(name, ents);
}

async function saveLogo(file, anilistId, outDir, fetchImpl) {
  const url = FILEPATH + encodeURIComponent(file.replace(/ /g, '_')) + `?width=${DATA_CONFIG.studioLogoWidth}`;
  const res = await fetchImpl(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA }, redirect: 'follow' });
  if (!res.ok) throw new Error(`Commons answered ${res.status}`);
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  const ext = EXT[type];
  if (!ext) throw new Error(`logo came back as ${type || 'unknown type'}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length || buf.length > DATA_CONFIG.studioLogoMaxBytes) throw new Error(`logo is ${buf.length} bytes`);
  const name = `${anilistId}.${ext}`;
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, name), buf);
  return `data/studios/${name}`;
}

async function exists(p) { try { await readFile(p); return true; } catch { return false; } }
async function readJson(p, fallback) { try { return JSON.parse(await readFile(p, 'utf8')); } catch { return fallback; } }

/**
 * Fills each title's studios with { url, urlKind: 'site', logo, logoCredit } where found.
 * Leaves the AniList link and no logo where not: the site then shows the studio's name as a wordmark.
 */
// logoClear: the logo has a see-through background. Only then logoLum (0 black to 1 white, its visible part) and
// logoTone ('light', 'dark' or 'mid') say whether it needs a backing to show on the page's background.
export function applyTone(s, tone) {
  delete s.logoClear; delete s.logoLum; delete s.logoTone;
  if (!tone) return s;
  s.logoClear = !!tone.clear;
  if (tone.clear) { s.logoLum = tone.lum; s.logoTone = tone.tone; }
  return s;
}

export async function enrichStudios(titles, {
  fetchImpl = fetch, log = console.log,
  cachePath = 'scripts/cache/studios.json', overridesPath = 'scripts/studio-overrides.json', outDir = 'public/data/studios',
  now = Date.now(),
} = {}) {
  const cache = await readJson(cachePath, {});
  const overrides = await readJson(overridesPath, {});
  const all = new Map();
  titles.forEach(t => (t.studios || []).forEach(s => all.set(s.anilistId, s.name)));
  let looked = 0;
  const stale = c => !c || now - Date.parse(c.checkedAt || 0) > DATA_CONFIG.studioRecheckDays * 864e5;
  for (const [id, name] of all) {
    const ov = overrides[name] || overrides[String(id)] || null;
    let c = cache[id];
    if (ov?.skip) c = { name, site: null, logo: null, logoFile: null, wikidata: null, checkedAt: new Date(now).toISOString() };
    else if (stale(c) || (ov && c?.override !== JSON.stringify(ov)) || (c.logo && !(await exists(join(outDir, c.logo.split('/').pop()))))) {
      c = { name, site: null, logo: null, logoFile: null, wikidata: null, override: ov ? JSON.stringify(ov) : undefined, checkedAt: new Date(now).toISOString() };
      try {
        const ent = await findEntity(name, ov, fetchImpl);
        looked++;
        if (ent) {
          c.wikidata = ent.id;
          c.site = safeSite(claimValue(ent, 'P856'));
          const file = claimValue(ent, 'P154');
          if (file && ov?.logo !== false) {
            try { c.logo = await saveLogo(String(file), id, outDir, fetchImpl); c.logoFile = String(file); }
            catch (e) { log(`  no logo saved for ${name}: ${e.message}`); }
          }
        }
      } catch (e) {
        log(`  studio lookup skipped for ${name}: ${e.message}`);
        c.checkedAt = new Date(0).toISOString(); // try again next run
      }
      await sleep(DATA_CONFIG.studioDelayMs);
    }
    if (ov?.site) c.site = safeSite(ov.site);
    if (ov?.logo === false) { c.logo = null; c.logoFile = null; }
    cache[id] = c;
  }
  const tones = new Map();
  const toneFor = async logo => {
    if (!tones.has(logo)) {
      const file = logo.split('/').pop();
      tones.set(logo, await readFile(join(outDir, file)).then(b => logoTone(b, file)).catch(() => null));
    }
    return tones.get(logo);
  };
  for (const t of titles) {
    for (const s of t.studios || []) {
      const c = cache[s.anilistId];
      if (!c) continue;
      if (c.site) { s.url = c.site; s.urlKind = 'site'; }
      if (c.logo) {
        s.logo = c.logo;
        s.logoCredit = 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(c.logoFile.replace(/ /g, '_'));
        applyTone(s, await toneFor(c.logo));
      }
    }
  }
  await mkdir(dirname(cachePath), { recursive: true });
  await writeFile(cachePath, JSON.stringify(cache, null, 1));
  const withLogo = Object.values(cache).filter(c => c.logo).length, withSite = Object.values(cache).filter(c => c.site).length;
  log(`Studios: ${all.size} animation studios, ${withSite} with an official site, ${withLogo} with a logo (looked up ${looked} this run)`);
  return { studios: all.size, withSite, withLogo };
}
