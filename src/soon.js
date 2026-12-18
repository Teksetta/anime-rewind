// Coming-soon landing page: the Ramen Rewind title sign on its own. Pull the chain (or press Space or Enter) to switch
// it on and off. Nothing else loads: no catalog, no tape wall, no 3D tape.
import './styles/theme.css';
import './styles/app.css';
import './styles/soon.css';

const showText = () => { document.querySelector('.isign')?.classList.add('lit'); };
const gl = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
if (gl) import('./neon/neonSign.js').then(m => m.neonIntro({ stay: true, sound: true })).catch(e => { console.warn('Neon sign unavailable, showing the text sign', e); showText(); });
else showText();
