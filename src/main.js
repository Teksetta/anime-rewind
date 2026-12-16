// Entry: load the styles, find the catalog, start the app.
import './styles/theme.css';
import './styles/app.css';
import sample from './data/sample-catalog.json';
import { start } from './app.js';

// Real data lives at public/data/catalog.json (made by `npm run data`). Until it exists, the hand-made sample runs.
async function loadCatalog() {
  try {
    const res = await fetch('./data/catalog.json', { cache: 'no-cache' });
    if (res.ok) {
      const cat = await res.json();
      if (cat.contract === 'anime-picker/catalog@0.1' && Array.isArray(cat.titles) && cat.titles.length) return cat;
    }
  } catch (e) { /* no real catalog yet */ }
  return sample;
}

loadCatalog().then(start);
