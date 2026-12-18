// The whole experience. Look and tunables are kept out of here: see styles/theme.css and config.js.
import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONFIG } from './config.js';
import { store } from './lib/store.js';
import { BACKS, backFor, loadBackArt } from './backs.js';
import { webglOK as realGL, preloadTape3D, tape3DStage, cubicBezier, wallKit, sleeveThumbs, spineCount, spineShots } from './tape3d.js';

let glAny=null;  /* asked once: each probe opens a WebGL context, and browsers keep only a handful alive */
function webglOK(){if(glAny===null){try{const c=document.createElement('canvas'),g=c.getContext('webgl2')||c.getContext('webgl');glAny=!!g;try{const x=g&&g.getExtension&&g.getExtension('WEBGL_lose_context');if(x)x.loseContext()}catch(e){}}catch(e){glAny=false}}return glAny}

export function start(CATALOG){
const SAMPLE=/^sample/.test(CATALOG.source||'');
const HAS_AUDIO=CATALOG.titles.some(t=>t.audio&&t.audio.length);

/* ---------- config: tunables in one place ---------- */
const MOTION=!matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.style.setProperty('--push',CONFIG.pushBack);
document.documentElement.style.setProperty('--blur',CONFIG.blur+'px');
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const D=s=>MOTION?s:0.001;
/* timings and sizes live in theme.css as variables; read them here so there is one place to change them */
const cssv=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const ms=(n,def=0)=>{const v=cssv(n);if(!v)return def;const f=parseFloat(v);return isNaN(f)?def:v.endsWith('ms')?f:v.endsWith('s')?f*1000:f};


/* ---------- data (matches the data contract; real files drop in here) ---------- */
const CAT=CATALOG.titles;
/* about 30 summaries come from AniList with HTML entities in them (&mdash;, &rsquo;, &#12467;...), and the details page showed
   them as typed text (design review, Dec 18): turn them back into the characters once, before anything reads them */
const ENT={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0',ndash:'\u2013',mdash:'\u2014',lsquo:'\u2018',rsquo:'\u2019',ldquo:'\u201c',rdquo:'\u201d',hellip:'\u2026',
  auml:'\u00e4',ouml:'\u00f6',uuml:'\u00fc',eacute:'\u00e9',Eacute:'\u00c9',egrave:'\u00e8',aacute:'\u00e1',oacute:'\u00f3',iacute:'\u00ed',uacute:'\u00fa',ccedil:'\u00e7',ntilde:'\u00f1'};
const unent=s=>typeof s==='string'&&s.includes('&')?s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(m,k)=>{if(k[0]!=='#')return ENT[k]??m;
  const n=/^#x/i.test(k)?parseInt(k.slice(2),16):+k.slice(1);return n>0&&n<0x110000?String.fromCodePoint(n):m}):s;
CAT.forEach(t=>{t.title=unent(t.title);t.synopsis=unent(t.synopsis)});
const byId=Object.fromEntries(CAT.map(t=>[t.id,t]));
const GENRES=['action','adventure','comedy','drama','fantasy','mystery','romance','sci-fi','slice of life','sports','psychological','supernatural','mecha','horror','thriller'];
const SERVICES=[['Crunchyroll','#f47521'],['Netflix','#d81f26'],['Max','#5a2be0'],['Hulu','#1ce783'],['Prime Video','#1a98ff'],['Tubi','#7408ff'],['HIDIVE','#00aeef'],['Disney+','#113ccf'],['Apple TV','#1d1d1f']];
const SVC=Object.fromEntries(SERVICES);
const KIND={subscription:'With subscription',rent:'Rent or buy',free:'Free with ads'};
const MOODS={light:'Light and fun',emotional:'Emotional',intense:'Intense',mind:'Mind-bending'};
const TIMES={movie:'A movie',short:'A short series',long:'A long binge'};
const ERAS={'80s90s':'80s and 90s','2000s':'2000s','2010s':'2010s',now:'Right now'};
const GREW={
  pokemon:{l:'Pokémon',match:/pok[eé]mon/i,tags:['adventure','fantasy','light'],c:['#ffcb05','#3d7dca']},
  pixar:{l:'Pixar movies',tags:['emotional','light','adventure'],c:['#7ec8e3','#f1c40f']},
  starwars:{l:'Star Wars',tags:['sci-fi','adventure','action'],c:['#111','#ffe81f']},
  potter:{l:'Harry Potter',tags:['fantasy','adventure','mystery'],c:['#5d0f14','#d3a625']},
  scooby:{l:'Scooby-Doo',tags:['mystery','comedy','light'],c:['#6fc276','#a8508f']},
  rangers:{l:'Power Rangers',tags:['action','mecha','sci-fi'],c:['#e2231a','#111']},
  sports:{l:'Sports movies',tags:['sports','drama','emotional'],c:['#2e8b57','#f5f5f5']},
  twilight:{l:'The Twilight Zone',tags:['mind','psychological','sci-fi'],c:['#222','#9aa']},
  fairy:{l:'Fairy tales',tags:['fantasy','emotional','light'],c:['#c9a0dc','#f9e79f']}
};

/* ---------- procedural cover art (no real images in the preview) ---------- */
function hash(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0}
function rng(seed){let s=seed%2147483647||7;return()=>(s=s*16807%2147483647)/2147483647}
function wrap(ctx,text,maxW){const w=text.split(' '),out=[];let cur='';for(const x of w){const t=cur?cur+' '+x:x;if(ctx.measureText(t).width>maxW&&cur){out.push(cur);cur=x}else cur=t}if(cur)out.push(cur);return out}
function motif(ctx,t,W,H){
  const [a,b,c]=t.art.palette,R=rng(hash(t.id));
  ctx.save();
  switch(t.art.motif){
    case'sun':{const r=W*.42,cx=W*.6,cy=H*.4;ctx.fillStyle=a;ctx.beginPath();ctx.arc(cx,cy,r,0,7);ctx.fill();ctx.fillStyle=c;for(let i=0;i<7;i++){const y=cy+i*r*.16,h=2+i*2.2;ctx.fillRect(0,y,W,h)}break}
    case'rings':{for(let i=9;i>0;i--){ctx.strokeStyle=i%2?a:b;ctx.lineWidth=W*.035;ctx.beginPath();ctx.arc(W*.5,H*.38,i*W*.06,0,7);ctx.stroke()}break}
    case'bars':{ctx.translate(W/2,H*.4);ctx.rotate(-.5);for(let i=-8;i<8;i++){ctx.fillStyle=i%3?a:b;ctx.fillRect(i*W*.13,-H,W*.06,H*2)}break}
    case'grid':{ctx.strokeStyle=a;ctx.lineWidth=2;const hz=H*.42;for(let i=0;i<14;i++){const y=hz+Math.pow(i/13,2)*H*.6;ctx.globalAlpha=.25+i/20;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}for(let i=-10;i<=10;i++){ctx.beginPath();ctx.moveTo(W/2+i*8,hz);ctx.lineTo(W/2+i*W*.22,H);ctx.stroke()}ctx.globalAlpha=1;ctx.fillStyle=a;ctx.beginPath();ctx.arc(W*.5,hz,W*.18,Math.PI,0);ctx.fill();break}
    case'moon':{ctx.fillStyle=a;ctx.beginPath();ctx.arc(W*.58,H*.3,W*.3,0,7);ctx.fill();ctx.fillStyle=b;ctx.beginPath();ctx.arc(W*.7,H*.24,W*.27,0,7);ctx.fill();ctx.fillStyle='#fff';for(let i=0;i<40;i++){ctx.globalAlpha=R()*.8;ctx.fillRect(R()*W,R()*H*.6,2,2)}break}
    case'bolt':{ctx.fillStyle=a;ctx.beginPath();ctx.moveTo(W*.62,H*.05);ctx.lineTo(W*.25,H*.45);ctx.lineTo(W*.5,H*.45);ctx.lineTo(W*.3,H*.72);ctx.lineTo(W*.8,H*.32);ctx.lineTo(W*.55,H*.32);ctx.closePath();ctx.fill();break}
    case'wave':{for(let k=0;k<6;k++){ctx.strokeStyle=k%2?a:b;ctx.lineWidth=W*.04;ctx.beginPath();for(let x=0;x<=W;x+=6){const y=H*.18+k*H*.07+Math.sin(x/W*Math.PI*3+k)*H*.03;x?ctx.lineTo(x,y):ctx.moveTo(x,y)}ctx.stroke()}break}
    case'shards':{for(let i=0;i<16;i++){ctx.fillStyle=i%2?a:b;ctx.globalAlpha=.35+R()*.6;ctx.beginPath();ctx.moveTo(R()*W,R()*H*.7);ctx.lineTo(R()*W,R()*H*.7);ctx.lineTo(R()*W,R()*H*.7);ctx.fill()}break}
    case'petals':{for(let i=0;i<26;i++){ctx.fillStyle=i%3?a:'#fff';ctx.globalAlpha=.5+R()*.5;ctx.beginPath();ctx.ellipse(R()*W,R()*H*.7,W*(.02+R()*.05),W*(.01+R()*.025),R()*3,0,7);ctx.fill()}break}
    case'leaf':{for(let i=0;i<5;i++){ctx.fillStyle=i%2?a:b;ctx.save();ctx.translate(W*(.2+R()*.6),H*(.15+R()*.4));ctx.rotate(R()*3);ctx.beginPath();ctx.ellipse(0,0,W*.26,W*.09,0,0,7);ctx.fill();ctx.restore()}break}
  }
  ctx.restore();
}
/* the age rating as an old rental store sticker in the cover's top left corner, where a "VHS" mark used to sit (Eli, Dec 17
   call: every tape is VHS, so it said nothing). A tape with no rating gets nothing there. */
function ratingSticker(x,t,W,H){const r0=t&&(t.rating||t.certification),r=typeof r0==='string'&&/^[A-Za-z0-9+\- ]{1,8}$/.test(r0.trim())?r0.trim().toUpperCase():'';if(!r)return;
  const h=H*.072,fs=h*.5;x.save();x.font=`800 ${fs}px "League Spartan", Archivo, sans-serif`;const w=Math.max(h*1.5,x.measureText(r).width+h*.55);
  x.translate(W*.05+w/2,H*.025+h/2);x.rotate(-.07);
  const box=()=>{x.beginPath();x.roundRect?x.roundRect(-w/2,-h/2,w,h,h*.18):x.rect(-w/2,-h/2,w,h)};
  x.shadowColor='rgba(0,0,0,.45)';x.shadowBlur=h*.12;x.shadowOffsetY=h*.05;x.fillStyle='#ffd23f';box();x.fill();
  x.shadowColor='transparent';x.lineWidth=Math.max(1,h*.05);x.strokeStyle='#e8442e';box();x.stroke();
  x.fillStyle='#e8442e';x.font=`700 ${h*.2}px "League Spartan", Archivo, sans-serif`;x.textAlign='center';x.textBaseline='middle';x.fillText('RATED',0,-h*.26);
  x.fillStyle='#141210';x.font=`800 ${fs}px "League Spartan", Archivo, sans-serif`;x.fillText(r,0,h*.13);x.restore()}
function drawCover(t,W=300,H=540,text=true){
  const cv=document.createElement('canvas');cv.width=W;cv.height=H;const x=cv.getContext('2d');
  const [a,b,c]=t.art.palette;const g=x.createLinearGradient(0,0,W*.4,H);g.addColorStop(0,b);g.addColorStop(1,c);x.fillStyle=g;x.fillRect(0,0,W,H);
  motif(x,t,W,H);
  if(!text)return cv;
  x.fillStyle='#0b0b0d';x.fillRect(0,0,W,H*.065);x.fillRect(0,H*.935,W,H*.065);
  x.fillStyle='#fff';x.textBaseline='middle';
  x.font='600 '+H*.026+'px Archivo, sans-serif';x.textAlign='right';x.fillText('HI-FI STEREO',W-12,H*.034);
  x.fillText((t.format==='movie'?'FEATURE':t.format==='ova'?'OVA':'SERIES')+' · '+t.year,W-12,H*.968);x.textAlign='left';
  let fs=W*.16,lines;do{x.font='800 '+fs+'px Archivo, sans-serif';lines=wrap(x,t.title.toUpperCase(),W*.86);fs-=2}while((lines.length>3||lines.some(l=>x.measureText(l).width>W*.86))&&fs>14);
  const lh=fs*1.02;let y=H*.86-lines.length*lh;
  x.fillStyle='rgba(0,0,0,.35)';x.fillRect(0,y-lh*.3,W,lines.length*lh+H*.09);
  x.fillStyle='#fff';x.textBaseline='top';lines.forEach((l,i)=>x.fillText(l,W*.07,y+i*lh));
  x.font='600 '+W*.05+'px system-ui, sans-serif';x.fillStyle=a;x.fillText((t.titleJa||'').slice(0,18),W*.07,y+lines.length*lh+4);
  ratingSticker(x,t,W,H);
  return cv;
}
/* "What did you love growing up?" pictures: your own image if set in config.js, else the catalog cover, else a drawn placeholder */
const GA={};
function grewArt(g){if(GA[g.l])return GA[g.l];const W=320,H=200,cv=document.createElement('canvas');cv.width=W;cv.height=H;const x=cv.getContext('2d');
  x.fillStyle='#0d0c10';x.fillRect(0,0,W,H);
  const r=x.createRadialGradient(W*.74,H*.28,4,W*.74,H*.28,W*.8);r.addColorStop(0,g.c[1]);r.addColorStop(.5,g.c[0]);r.addColorStop(1,'#0d0c10');x.globalAlpha=.8;x.fillStyle=r;x.fillRect(0,0,W,H);x.globalAlpha=1;
  x.fillStyle='rgba(0,0,0,.2)';for(let y=0;y<H;y+=3)x.fillRect(0,y,W,1);
  x.fillStyle='rgba(255,255,255,.93)';x.font='800 30px Archivo, sans-serif';x.textBaseline='bottom';
  wrap(x,g.l.toUpperCase(),W-36).slice(0,2).reverse().forEach((l,i)=>x.fillText(l,18,H-16-i*32));
  return GA[g.l]=cv.toDataURL('image/png')}
function grewImg(k,g){const own=(CONFIG.grewImages||{})[k];if(own)return own;
  if(g.match){const t=CAT.find(x=>g.match.test(x.title)||g.match.test(x.titleJa||''));if(t)return ART[t.id].url}
  return grewArt(g)}

const ART={};
/* real art comes from AniList's image server. Where that server can't be reached (the claude.ai preview blocks it), the
   first failed picture flips REAL off: every picture already on the page swaps to the generated stand-in art and new ones
   use it straight away, so nothing shows up blank (Eli, Dec 16: "None of the artwork is coming through"). */
let REAL=true;const REALSRC=new Map();
/* the drawn stand-in cover is only drawn when something first asks for it (Dec 17: with ~690 shows, drawing every one at
   start-up froze the page) */
function buildArt(){CAT.forEach(t=>{let c=null,u=null,h=null;const cv=()=>(c||=drawCover(t)),gu=()=>(u||=cv().toDataURL('image/jpeg',.86)),gh=()=>(h||=drawCover(t,800,400,false).toDataURL('image/jpeg',.82));
  ART[t.id]={get cover(){return cv()},tex:[],gu,gh,
  drop(){if(this.tex.some(x=>x&&x.isTexture))return;c=null;u=null;h=null;this.tex=[];this.painted=this.painting=false},   /* let a far-off tile's canvases go (rebuilt on the way back) */
  get url(){return REAL&&t.art.cover||gu()},
  get hero(){return REAL&&(t.art.banner||t.art.cover)||gh()}};
  if(t.art.cover)REALSRC.set(t.art.cover,[t.id,'gu']);if(t.art.banner)REALSRC.set(t.art.banner,[t.id,'gh'])})}
function realOff(){if(!REAL)return;REAL=false;document.querySelectorAll('img').forEach(im=>{const k=REALSRC.get(im.getAttribute('src'));if(k)im.src=ART[k[0]][k[1]]()});
  CAT.forEach(t=>{const A=ART[t.id];if(!A.painted)A.tex.forEach(tx=>tx.needsUpdate=true)})}
/* a picture that fails swaps to its own stand-in; only when the image host looks blocked (three failures before any real
   picture has loaded) does everything switch to stand-ins (Dec 17: with ~690 shows one missing banner used to swap every
   picture on the page at once and froze it) */
let realOK=false,realBad=0;
addEventListener('load',e=>{const im=e.target;if(im instanceof HTMLImageElement&&REALSRC.has(im.getAttribute('src')))realOK=true},true);
addEventListener('error',e=>{const im=e.target;if(!(im instanceof HTMLImageElement))return;const k=REALSRC.get(im.getAttribute('src'));if(!k)return;
  if(!realOK&&++realBad>=3)return realOff();im.src=ART[k[0]][k[1]]()},true);
/* real cover images: shown as plain <img> right away; painted onto a 3D case only when that case is first drawn,
   and only if the image host allows it (CORS). Until then the generated art stands in. */
/* one CORS copy of each real picture, shared by the shelf tiles and the big tape, so a picture loads once and the big tape
   has it the moment a tape is picked. If the CORS load fails (a browser can hand back a cached copy of the plain <img> load,
   which a canvas can't use), it tries once more with a query string that skips that cached copy. */
const REALIMG=new Map();
function realImg(url){if(!url)return Promise.reject(new Error('no picture'));let p=REALIMG.get(url);if(p)return p;
  const one=u=>new Promise((res,rej)=>{const im=new Image();im.crossOrigin='anonymous';im.decoding='async';im.onload=()=>res(im);im.onerror=()=>rej(new Error('could not load '+u));im.src=u});
  const cu=url+(url.includes('?')?'&':'?')+'cors=1';p=one(cu).catch(()=>one(url));REALIMG.set(url,p);return p}   /* the query-string copy first: it's only ever asked for with CORS, so the cache never hands back the plain one (Dec 17: ~60 blocked-picture errors in Eli's console) */
function paintReal(t){const A=ART[t.id];if(!t.art.cover||A.painting||!REAL)return;A.painting=true;
  realImg(t.art.cover).then(im=>{const c=ART[t.id].cover,x=c.getContext('2d'),W=c.width,H=c.height,s=Math.max(W/im.width,H/im.height);
    x.drawImage(im,(W-im.width*s)/2,(H-im.height*s)/2,im.width*s,im.height*s);
    ratingSticker(x,t,W,H);
    A.painted=true;ART[t.id].tex.forEach(tx=>tx.needsUpdate=true)},
  ()=>{if(!A.painted)A.tex.forEach(tx=>tx.needsUpdate=true)})}  /* a blocked cover lets anything waiting on it go ahead with the stand-in art */
function texFor(t,aniso){const tex=new THREE.CanvasTexture(ART[t.id].cover);ART[t.id].tex.push(tex);tex.encoding=THREE.sRGBEncoding;tex.anisotropy=aniso;paintReal(t);return tex}
const trailerYT=t=>{const v=t.trailerVideo;if(v&&v.site==='youtube'&&/^[\w-]{11}$/.test(v.id||''))return v.id;return ytId(t.trailer)};
const ytId=u=>{const m=String(u||'').match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{11})/);return m?m[1]:null};
/* every credit in the app sits behind one small info icon (Eli, Dec 17 call: credit is fine, but don't "litter the screen with
   tons of things that don't push the story forward"): hover, keyboard focus or a tap shows it, and any link stays reachable */
function credit(text,url,lab){return `<span class="cred"><button class="cred-i" type="button" aria-label="Source: ${esc(text)}" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.4"/></svg></button><span class="cred-t" role="tooltip"><b aria-hidden="true">Source</b>${esc(text)}${url?` <a class="lc" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(lab||'Source')}<i aria-hidden="true"> ↗</i></a>`:''}</span></span>`}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('.cred-i');document.querySelectorAll('.cred.open').forEach(c=>{if(!b||c!==b.parentNode){c.classList.remove('open');c.firstChild.setAttribute('aria-expanded','false')}});
  if(b){e.stopPropagation();const c=b.parentNode,on=c.classList.toggle('open');b.setAttribute('aria-expanded',on)}},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('.cred.open').forEach(c=>c.classList.remove('open'))});
function watchNote(t){return SAMPLE?'Sample streaming data, made up for the demo':t.watchSource==='tmdb'?`Streaming data from JustWatch via TMDB, ${CATALOG.region||'US'}. This product uses the TMDB API but is not endorsed or certified by TMDB.`:'Streaming links from AniList'}

/* ---------- sound (off until asked) ---------- */
let AC=null,soundOn=store.get('sound2',CONFIG.soundOn!==false);   /* on by default for the neon sign's sounds (Eli, Dec 16); the button still turns it off and remembers */
function sfx(kind){if(!soundOn)return;try{AC=AC||new AudioContext();const o=AC.createOscillator(),g=AC.createGain(),n=AC.currentTime;o.connect(g);g.connect(AC.destination);
  if(kind==='tick'){o.type='square';o.frequency.setValueAtTime(880,n);g.gain.setValueAtTime(.05,n);g.gain.exponentialRampToValueAtTime(.001,n+.06);o.start(n);o.stop(n+.07)}
  else{o.type='triangle';o.frequency.setValueAtTime(160,n);o.frequency.exponentialRampToValueAtTime(60,n+.18);g.gain.setValueAtTime(.18,n);g.gain.exponentialRampToValueAtTime(.001,n+.22);o.start(n);o.stop(n+.25)}}catch(e){}}

/* the pull-chain click: plays public/sfx/click.mp3 when sound is on; stays silent if the file is missing or the browser blocks it */
let clickAudio=null,clickOK=null;
function playClick(){if(!soundOn||clickOK===false)return;
  try{if(clickOK===null){clickOK=undefined;fetch(CONFIG.clickSound,{method:'HEAD'}).then(r=>{clickOK=r.ok;if(r.ok)playClick()}).catch(()=>clickOK=false);return}
    if(!clickOK)return;clickAudio=clickAudio||new Audio(CONFIG.clickSound);clickAudio.currentTime=0;const p=clickAudio.play();p&&p.catch(()=>{})}catch(e){}}

/* ---------- layer 3: the drifting tape wall ---------- */
let GL=true;
const wall={speed:1,tapes:[],frozen:false,
  init(){
    try{this.r=new THREE.WebGLRenderer({canvas:$('#wall'),antialias:true,alpha:true})}catch(e){GL=false;document.body.classList.add('nogl');return}
    const r=this.r;r.setPixelRatio(Math.min(devicePixelRatio,1.75));r.outputEncoding=THREE.sRGBEncoding;
    this.scene=new THREE.Scene();this.cam=new THREE.PerspectiveCamera(50,1,.1,60);this.cam.position.set(0,0,7);
    this.scene.add(new THREE.AmbientLight(0xffffff,.75));const d=new THREE.DirectionalLight(0xffffff,.8);d.position.set(-3,4,6);this.scene.add(d);
    this.fog();
    this.geo=new THREE.BoxGeometry(.56,1,.13);this.mats={};
    /* the wall only ever shows a pool of titles, so a big catalog doesn't load hundreds of textures */
    this.pool=CAT.slice(0,CONFIG.wallTitles||60);
    const R=rng(42);
    for(let i=0;i<CONFIG.wallCount;i++){const t=this.pool[i%this.pool.length];const m=new THREE.Mesh(this.geo,this.mat(t.id));
      m.position.set(-12+R()*24,-8+R()*16,-9+R()*8);m.rotation.set((R()-.5)*.3,(R()-.5)*.9,(R()-.5)*.3);m.userData={id:t.id,ph:R()*6,ry:m.rotation.y};this.scene.add(m);this.tapes.push(m)}
    this.resize();addEventListener('resize',()=>this.resize());
    /* swap the plain boxes for the same VHS model as the big tape once it loads; if it can't, the boxes stay */
    if(use3dTape())wallKit(CONFIG.vhsBase||'vhs/',CONFIG.vhsSleeve).then(k=>this.upgrade(k)).catch(e=>console.warn('Wall keeps the flat tapes:',e.message));
    this.last=performance.now();this.swapT=0;this.loop=this.loop.bind(this);requestAnimationFrame(this.loop);
  },
  upgrade(k){this.kit=k;this.m3={};const todo=[...this.tapes];
    /* a few tapes per frame, so painting the sleeves never stalls the drift */
    const step=()=>{for(const m of todo.splice(0,6)){m.geometry=k.sleeveGeo;m.material=this.mat(m.userData.id);m.add(new THREE.Mesh(k.caseGeo,k.casMat))}
      this.geo=todo.length?this.geo:k.sleeveGeo;if(this.frozen)this.render();if(todo.length)requestAnimationFrame(step)};step()},
  mat(id){if(this.kit){if(this.m3[id])return this.m3[id].mat;const t=byId[id],A=ART[id],m=this.m3[id]=this.kit.sleeveMat(t,A.cover);
      A.tex.push({set needsUpdate(v){if(v)m.paint(A.cover)}});paintReal(t);return m.mat}
    if(this.mats[id])return this.mats[id];const t=byId[id];
    const sp=new THREE.MeshStandardMaterial({color:new THREE.Color(t.art.palette[2]).lerp(new THREE.Color('#111'),.3),roughness:.6});
    const ed=new THREE.MeshStandardMaterial({color:0x151517,roughness:.5});
    return this.mats[id]=[sp,sp,ed,ed,new THREE.MeshStandardMaterial({map:texFor(t,4),roughness:.38}),sp]},
  fog(){if(!this.scene)return;const c=new THREE.Color(document.body.classList.contains('lights-on')?'#ece7de':'#0f0e15');this.scene.fog=new THREE.Fog(c,7,17);this.render()},
  resize(){if(!this.r)return;this.r.setSize(innerWidth,innerHeight,false);this.cam.aspect=innerWidth/innerHeight;this.cam.updateProjectionMatrix();this.render()},
  render(){this.r&&this.r.render(this.scene,this.cam)},
  loop(now){const dt=Math.min(.05,(now-this.last)/1000);this.last=now;
    if(!this.frozen){const sp=MOTION?this.speed:0;
      for(const m of this.tapes){m.position.x+=CONFIG.driftX*sp*dt;m.position.y+=CONFIG.driftY*sp*dt;
        if(m.position.y>8.5){m.position.y-=17;m.position.x-=Math.random()*6}if(m.position.x>12.5)m.position.x-=25;
        if(MOTION&&!m.userData.busy)m.rotation.y=m.userData.ry+Math.sin(now/1600+m.userData.ph)*.12}
      this.swapT+=dt;if(MOTION&&this.swapT>CONFIG.swapEvery&&this.speed<3){this.swapT=0;this.swap()}
      this.render();requestAnimationFrame(this.loop)}else this.running=false},
  swap(){const m=this.tapes[Math.floor(Math.random()*this.tapes.length)];if(m.userData.busy)return;m.userData.busy=true;const nt=this.pool[Math.floor(Math.random()*this.pool.length)];m.userData.id=nt.id;
    if(Math.random()<.5){gsap.to(m.rotation,{y:m.rotation.y+Math.PI*2,duration:1.2,ease:'power2.inOut',onComplete:()=>{m.rotation.y=m.userData.ry;m.userData.busy=false}});setTimeout(()=>{m.material=this.mat(nt.id)},300)}
    else{gsap.to(m.position,{y:m.position.y-.9,duration:.35,ease:'power2.in',yoyo:true,repeat:1,onRepeat:()=>{m.material=this.mat(nt.id)},onComplete:()=>m.userData.busy=false})}},
  speedOff(ids){return new Promise(res=>{if(!this.r||!MOTION){this.freeze();return res()}
      gsap.to(this,{speed:28,duration:1.1,ease:'power2.in'});
      ids.slice(0,6).forEach((id,i)=>{const m=new THREE.Mesh(this.geo,this.mat(id));if(this.kit)m.add(new THREE.Mesh(this.kit.caseGeo,this.kit.casMat));m.position.set((i%3-1)*1.4,(i<3?.8:-.8),-24);this.scene.add(m);
        gsap.to(m.position,{z:7.5,duration:1.15,delay:.25+i*.11,ease:'power2.in',onComplete:()=>this.scene.remove(m)});gsap.to(m.rotation,{y:(i%2?1:-1)*.5,duration:1.2,delay:.25+i*.11})});
      gsap.to('#wall',{opacity:0,duration:.35,delay:1.25,onComplete:()=>{this.speed=1;this.freeze();gsap.to('#wall',{opacity:1,duration:.7});res()}})})},
  freeze(){this.frozen=true;$('#wall').classList.add('frozen');setTimeout(()=>this.render(),40)},
  thaw(){if(!this.r)return;$('#wall').classList.remove('frozen');gsap.set('#wall',{opacity:1});this.speed=1;if(this.frozen){this.frozen=false;this.last=performance.now();requestAnimationFrame(this.loop)}}
};

/* ---------- questionnaire ---------- */
const Q={
  start:{q:'Need help picking a show, or just want to search?',hint:'The search bar is up top. Or answer five quick questions.',type:'one',opts:[['help','Help me pick','Five quick questions, then a shelf of tapes'],['search','I’ll search','Type a title, genre or mood up top']]},
  fork:{q:'How well do you know anime?',hint:'This picks your path. Five quick questions either way.',type:'one',opts:[['new','Brand new','Show me where to start'],['some','Seen a few','I have favorites and want more'],['fan','Longtime fan','Surprise me with something I missed']]},
  mood:{q:'What are you in the mood for?',type:'one',two:true,opts:Object.entries(MOODS).map(([v,l])=>[v,l,{light:'Laughs and good vibes',emotional:'Bring the tissues',intense:'Edge of your seat',mind:'Make my brain hurt'}[v]])},
  time:{q:'How much time do you want to give it?',type:'one',opts:[['movie','A movie','One sitting, about two hours'],['short','A short series','Under about 26 episodes'],['long','A long binge','Something to live in for weeks']]},
  genres:{q:'What pulls you in?',hint:'Pick up to three.',type:'multi',max:3,chips:GENRES.slice(0,12)},
  grew:{q:'What did you love growing up?',hint:'Anime or not. Pick any that fit, or skip.',type:'visual',max:3,skip:true},
  loved:{q:'Which ones have you loved so far?',hint:'Pick a few, or search for one.',type:'titles',max:4},
  stretch:{q:'More of the same, or a stretch?',type:'one',opts:[['same','More of the same','Stay close to what I loved'],['stretch','Stretch me','Something different, but still good']]},
  favs:{q:'Your all-time favorites?',hint:'We will skip these and steer around them.',type:'titles',max:5},
  depth:{q:'How deep do you want to go?',type:'one',opts:[['gem','Hidden gems','Stuff most people missed'],['cult','Cult classics','The ones fans argue about'],['any','Anything I have not seen','No preference']]},
  era:{q:'What era are you craving?',type:'one',two:true,opts:[...Object.entries(ERAS).map(([v,l])=>[v,l,'']),['any','Any era','']]},
  exclude:{q:'Anything to leave out?',hint:'Optional. Pick what you never want to see.',type:'multi',max:6,skip:true,chips:['romance','horror','sports','mecha','slice of life','long runners']}
};
const PATHS={new:['fork','mood','time','genres','grew'],some:['fork','loved','stretch','mood','time'],fan:['fork','favs','depth','era','exclude']};
let A=store.get('answers',{})||{};let qi=0,FIRST=false;

// VT323 has no ◀ or ▶, so the browser borrowed them from another font and they sat a pixel or two off (Eli, Dec 18).
// Drawn instead on VT323's own pixel grid (50 x 80 units, caps 560 tall), so they sit on the baseline at cap height.
const TRI_R='<svg class="tri" viewBox="0 0 400 560" aria-hidden="true"><path d="M0 0V560H100V480H200V400H300V320H400V240H300V160H200V80H100V0Z"/></svg>';
function counterHTML(){if(FIRST)return `<div class="counter"><span class="lcd" aria-label="Play">PLAY ${TRI_R}</span><span class="lbl">First time here? Welcome in.</span></div>`;
  const n=A.fork?PATHS[A.fork].length:null,p=n?qi/(n-1||1):0;
  return `<div class="counter"><span class="lcd">00:0${qi+1}<small> / ${n?'00:0'+n:'--:--'}</small></span>
  <svg class="reels go" viewBox="0 0 120 44" aria-hidden="true"><g class="spin"><circle class="tape" cx="26" cy="22" style="r:${8+12*(1-p)}"/><circle class="hub" cx="26" cy="22" r="6"/></g><rect x="40" y="36" width="40" height="2" fill="#3a2f2a"/><g class="spin"><circle class="tape" cx="94" cy="22" style="r:${8+12*p}"/><circle class="hub" cx="94" cy="22" r="6"/></g></svg>
  <span class="lbl">Question ${qi+1}${n?' of '+n:''}</span></div>`}
function renderQ(){const id=FIRST?'start':(A.fork?PATHS[A.fork]:['fork'])[qi],d=Q[id],v=A[id];let body='';
  if(d.type==='one')body=`<div class="opts${d.two?' two':''}">${d.opts.map(([k,l,s],i)=>`<button class="opt" data-v="${k}" aria-pressed="${v===k}"><kbd>${i+1}</kbd><div><b>${esc(l)}</b>${s?`<span>${esc(s)}</span>`:''}</div></button>`).join('')}</div>`;
  if(d.type==='multi')body=`<div class="slots">${d.chips.map(c=>`<button class="slot" data-v="${c}" aria-pressed="${(v||[]).includes(c)}"><span>${esc(c)}</span></button>`).join('')}</div>`;
  if(d.type==='visual')body=`<div class="tiles">${Object.entries(GREW).map(([k,g])=>`<button class="tile" data-v="${k}" aria-pressed="${(v||[]).includes(k)}"><img src="${esc(grewImg(k,g))}" data-g="${k}" alt=""><span>${esc(g.l)}</span></button>`).join('')}</div>`;
  if(d.type==='titles'){const pre=CAT.slice().sort((a,b)=>(a.reach==='mainstream'?0:1)-(b.reach==='mainstream'?0:1)).slice(0,8).map(t=>t.id);const sel=v||[];const show=[...new Set([...sel,...pre])].slice(0,Math.max(8,sel.length));
    body=`<div class="ac"><input id="acIn" type="text" placeholder="Search a title you've seen" aria-label="Search titles you have seen" autocomplete="off"><ul id="acList" hidden></ul></div><div class="tiles posters">${show.map(id=>`<button class="tile poster" data-v="${id}" aria-pressed="${sel.includes(id)}"><img src="${ART[id].url}" alt=""><span>${esc(byId[id].title)}</span></button>`).join('')}</div>`}
  const multi=d.type!=='one',last=A.fork&&qi===PATHS[A.fork].length-1,cnt=(v||[]).length;
  $('#qcard').innerHTML=counterHTML()+`<h1 class="q">${esc(d.q)}</h1>${d.hint?`<p class="hint">${esc(d.hint)}</p>`:'<p class="hint"></p>'}${body}
   <div class="nav"><button class="btn" id="qBack" ${qi?'':'disabled'}>Back</button>${multi?`<button class="btn pri" id="qNext" ${cnt||d.skip?'':'disabled'}>${!cnt&&d.skip?'Skip':last?'Show my tapes':'Next'}</button>`:''}</div>`;
  $('#qcard').querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>pick(id,d,b.dataset.v));
  $('#qcard').querySelectorAll('img[data-g]').forEach(im=>im.onerror=()=>{im.onerror=null;im.src=grewArt(GREW[im.dataset.g])});
  $('#qBack').onclick=()=>{qi=Math.max(0,qi-1);renderQ();anim()};
  if($('#qNext'))$('#qNext').onclick=next;
  if(d.type==='titles'){const inp=$('#acIn'),ul=$('#acList');inp.oninput=()=>{const s=inp.value.trim().toLowerCase();if(!s){ul.hidden=true;return}
    const m=CAT.filter(t=>hit([t.title,t.titleJa,...(t.alt||[])].join(' '),s)).slice(0,6);ul.hidden=!m.length;
    ul.innerHTML=m.map(t=>`<li><button data-id="${t.id}"><img src="${ART[t.id].url}" alt=""><span><b>${esc(t.title)}</b><br><small>${t.year}</small></span></button></li>`).join('');
    ul.querySelectorAll('button').forEach(b=>b.onclick=()=>{const cur=A[id]||[];if(!cur.includes(b.dataset.id)&&cur.length<d.max)A[id]=[...cur,b.dataset.id];renderQ();$('#acIn').focus()})}}
}
function anim(){if(!MOTION)return;gsap.fromTo('#qcard>*',{y:14,opacity:0},{y:0,opacity:1,duration:.32,stagger:.03,ease:'power2.out'})}
function pick(id,d,v){sfx('tick');
  if(id==='start'){FIRST=false;document.body.classList.remove('point-search');store.set('visited',true);
    if(v==='search'){A={};wall.freeze();showResults(true);setTimeout(()=>$('#q').focus(),60)}else{qi=0;renderQ();anim()}return}
  if(d.type==='one'){A[id]=v;if(id==='fork'){qi=0}renderQ();setTimeout(next,MOTION?230:0);return}
  const cur=A[id]||[];A[id]=cur.includes(v)?cur.filter(x=>x!==v):(cur.length<d.max?[...cur,v]:cur);renderQ()}
function next(){const path=PATHS[A.fork];if(qi<path.length-1){qi++;renderQ();anim()}else finishQuiz()}
async function finishQuiz(){store.set('answers',A);store.set('visited',true);computeList();
  if(MOTION)await gsap.to('#qcard',{scale:.9,opacity:0,duration:.35,ease:'power2.in'});
  $('#quiz').classList.remove('on');
  await wall.speedOff(LIST.map(t=>t.id));gsap.set('#qcard',{scale:1,opacity:1});showResults(true)}
function startQuiz(first=false){qi=0;A={};FIRST=first;document.body.classList.toggle('point-search',first);show('quiz');wall.thaw();renderQ();anim()}

/* ---------- matching ---------- */
function score(t,a){let s=0;const has=(arr,x)=>(arr||[]).includes(x);
  if(a.mood&&a.mood!=='any')s+=has(t.mood,a.mood)?3:-.5;
  if(a.time&&a.time!=='any')s+=t.length===a.time?2.5:-1;
  (a.genres||[]).forEach(g=>{if(has(t.genres,g))s+=2});
  (a.grew||[]).forEach(k=>GREW[k].tags.forEach(x=>{if(has(t.genres,x)||has(t.mood,x))s+=.7}));
  const seenSet=[...(a.loved||[]),...(a.favs||[])];
  if(seenSet.length){if(seenSet.includes(t.id))return -99;const gs=new Set(seenSet.flatMap(id=>byId[id].genres));const shared=t.genres.filter(g=>gs.has(g)).length;
    s+=a.stretch==='stretch'?(t.genres.length-shared)*1.2-shared*.4:shared*1.3}
  if(a.depth==='gem')s+=t.reach==='gem'?4:t.reach==='cult'?1:-1;
  if(a.depth==='cult')s+=t.reach==='cult'?4:t.reach==='gem'?1:-1;
  if(a.fork==='fan'&&t.reach==='mainstream')s-=.5;
  if(a.fork==='new'&&t.reach==='mainstream')s+=1;
  if(a.era&&a.era!=='any')s+=t.era===a.era?2.5:0;
  if((a.exclude||[]).some(x=>x==='long runners'?t.length==='long':has(t.genres,x)))return -99;
  if(seen.includes(t.id))s-=2;
  return s}

/* ---------- results (layer 2) ---------- */
let LIST=[],showAll=false,sortBy=store.get('sort','match'),F=store.get('filters',{services:[],audio:'any',hideSeen:false}),seen=store.get('seen',[]),want=store.get('want',[]),query='',like=[],likeOn=false;
/* search matches other titles and synonyms (alt) too, and ignores spaces and punctuation, so "dragonball" and "DBZ" find Dragon Ball */
const squash=x=>x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,''),hit=(hay,q)=>{hay=(hay||'').toLowerCase();if(hay.includes(q))return true;const k=squash(q);return !!k&&squash(hay).includes(k)};
function computeList(){const q=query.trim().toLowerCase();
  let rows=CAT.map(t=>({t,s:score(t,A)})).filter(r=>r.s>-50);
  /* a genre pick shows every show in those genres, best match first, not just the top few (Eli, Dec 17: Mecha showed 2 of 14 Gundams) */
  const gp=A.genres||[],P=likeP();if(P.length)rows=rows.filter(r=>(r.k=P.reduce((n,x)=>n+(r.t.genres.includes(x)||r.t.tags.includes(x)?1:0),0))>0);
  else if(gp.length)rows=rows.filter(r=>gp.some(g=>r.t.genres.includes(g)));
  if(F.services.length)rows=rows.filter(r=>r.t.watch.some(w=>F.services.includes(w.service)));
  if(F.audio!=='any')rows=rows.filter(r=>(r.t.audio||[]).includes(F.audio));
  if(F.hideSeen)rows=rows.filter(r=>!seen.includes(r.t.id));
  if(F.onlyWant)rows=rows.filter(r=>want.includes(r.t.id));
  if(q)rows=rows.filter(r=>hit([r.t.title,r.t.titleJa,...(r.t.alt||[]),...r.t.genres,...r.t.tags,...r.t.mood.map(m=>MOODS[m])].join(' '),q));
  rows.sort((x,y)=>(P.length?y.k-x.k:0)||y.s-x.s||y.t.year-x.t.year);
  const answered=Object.keys(A).length>1;
  LIST.total=rows.length;
  LIST=(answered&&!q&&!showAll&&!gp.length&&!F.onlyWant&&!P.length?rows.slice(0,CONFIG.maxPicks):rows).map(r=>r.t);
  /* A to Z (Eli, Dec 17 call): the same tapes, by title; "the" and "a" at the front don't count */
  if(sortBy==='az'){const key=t=>t.title.replace(/^(the|a|an)\s+/i,'');LIST.sort((x,y)=>key(x).localeCompare(key(y),'en',{sensitivity:'base',numeric:true}))}
  LIST.total=rows.length;
  return LIST}
/* more like this (Eli, Dec 18): the genres and tags picked on a details page land in the side panel, genres ticked in the
   genre chips and tags as extra ticked chips after them, so each can be unticked on its own. A tape needs at least one of the
   picks; the ones that share the most come first, then the usual order. */
const likeP=()=>likeOn?[...(A.genres||[]),...like]:[];
const andList=a=>a.length<3?a.join(' and '):a.slice(0,-1).join(', ')+' and '+a[a.length-1];
function headline(){if(likeP().length&&!query)return[`More like ${andList(likeP())}`,`${LIST.length} tapes, the ones that share the most first.`];
  if(query)return[`Tapes matching “${query}”`,`${LIST.length} found. ${sortBy==='az'?'A to Z.':'Your answers still set the order.'}`];
  if(Object.keys(A).length<=1)return['Every tape on the wall','Search, filter, or open any case.'];
  const m=A.mood&&A.mood!=='any'?MOODS[A.mood].toLowerCase():null,tm=A.time&&A.time!=='any'?{movie:'movie night',short:'short series',long:'long binge'}[A.time]:null;
  let h=A.fork==='fan'?(A.depth==='gem'?'Hidden gems you probably missed':A.depth==='cult'?'Cult classics for your shelf':'Deep cuts for a longtime fan'):m&&tm?`${m[0].toUpperCase()+m.slice(1)} picks for a ${tm}`:'Your picks';
  return[h,`${LIST.length} tapes${LIST.total>LIST.length?' of '+LIST.total+' that fit':''}, ${sortBy==='az'?'A to Z':'best match first'}. Change any answer or filter.`]}
/* ---------- sleeve titles (option 4, Eli Dec 17): the full title on a dark fade at the foot of the cover art, in one of
   CONFIG.sleeveTitleFonts (picked by the show's id, so it stays the same). Sized in cqw, hundredths of the tile's width:
   the biggest size whose wrapped lines fit a box a quarter of the sleeve tall (--st-box), never below --st-min. A title that
   still won't fit is cut with "…" and hover shows the rest (styles/app.css). Measured with the real font once it loads. ---------- */
const stVar=(k,d)=>{try{const v=parseFloat(getComputedStyle(document.documentElement).getPropertyValue(k));return v>0?v:d}catch(e){return d}};
const stFont=t=>{const F=CONFIG.sleeveTitleFonts||[];if(!F.length)return null;let h=7;for(const ch of String(t.id))h=(h*31+ch.charCodeAt(0))>>>0;return F[h%F.length]};
const stCase=s=>s!==s.toUpperCase()?s:s.toLowerCase().replace(/(^|[\s:(\-/])([a-z])/g,(m,a,b)=>a+b.toUpperCase());
let stCtx;const stW={};
function stMeasure(txt,f){const k=f.family+'|'+txt;if(k in stW)return stW[k];
  if(stCtx===undefined){try{stCtx=document.createElement('canvas').getContext('2d')||null}catch(e){stCtx=null}}
  let w=0;if(stCtx){stCtx.font=`${f.weight||400} 100px "${f.family}", ${f.fallback||'sans-serif'}`;w=stCtx.measureText(txt).width/100}
  if(!(w>0))w=txt===' '?.28:txt.length*.66;   /* no canvas (tests): an average letter width */
  return stW[k]=w}
function stFit(title,f){const BW=83,BH=stVar('--st-box',45),max=stVar('--st-max',25),min=stVar('--st-min',10),LH=1.05;
  const words=title.split(/\s+/).filter(Boolean).map(w=>stMeasure(w,f)),sp=stMeasure(' ',f);
  /* one long word (Assassination, Steins;Gate) may go a little under --st-min rather than break mid-word, never under --st-word-min */
  const floor=Math.max(stVar('--st-word-min',7),Math.min(min,Math.floor(BW/Math.max(...words,.01)*2)/2));
  for(let fs=max;fs>=floor;fs-=.5){let lines=1,cur=0,ok=true;
    for(const w of words){const len=w*fs;if(len>BW){ok=false;break}const gap=cur?sp*fs:0;if(cur+gap+len<=BW)cur+=gap+len;else{lines++;cur=len}}
    if(ok&&lines*fs*LH<=BH)return{fs,cl:lines,cut:false}}
  return{fs:floor,cl:Math.max(1,Math.floor(BH/(floor*LH))),cut:true}}
function stHtml(t){if(CONFIG.sleeveTitles===false)return'';const f=stFont(t);if(!f)return'';const title=stCase(t.title),{fs,cl,cut}=stFit(title,f);
  return`<span class="st" data-tid="${esc(t.id)}" aria-hidden="true"><span class="stf"></span><span class="stb"><span class="stt" data-fs="${fs}" data-cl="${cl}"${cut?' data-cut':''} style="--fs:${fs};--cl:${cl};font-family:'${f.family}',${f.fallback||'sans-serif'};font-weight:${f.weight||400}">${esc(title)}</span></span></span>`}
/* sizes worked out before the title fonts arrive use a stand-in font, so once they're in, size every title again */
let stFontsAsked=false;
function stFonts(){if(stFontsAsked||typeof document==='undefined'||!document.fonts||!document.fonts.load)return;stFontsAsked=true;
  Promise.all((CONFIG.sleeveTitleFonts||[]).map(f=>document.fonts.load(`${f.weight||400} 40px "${f.family}"`).catch(()=>{}))).then(()=>{
    for(const k in stW)delete stW[k];
    document.querySelectorAll('.st[data-tid]').forEach(el=>{const t=byId[el.dataset.tid],tt=el.querySelector('.stt'),f=t&&stFont(t);if(!f||!tt)return;
      const{fs,cl,cut}=stFit(stCase(t.title),f);tt.dataset.fs=fs;tt.dataset.cl=cl;cut?tt.dataset.cut='':delete tt.dataset.cut;tt.style.setProperty('--fs',fs);tt.style.setProperty('--cl',cl)})})}
function sortUI(){const b=$('#sortBy');if(!b)return;b.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.sort===sortBy));
  b.querySelector('[data-sort=match]').textContent=Object.keys(A).length>1||query?'Best match':'Suggested'}
/* the gallery adds tapes 48 at a time as you scroll near the end (Dec 17: the catalog grew to ~690 shows, and building
   every tile, picture and 3D sleeve at once froze the page) */
/* hovering a tape fetches and decodes the pictures its details page opens with, so a click doesn't wait on them */
const WARM=new Set();function warm(t){if(!t||!REAL||WARM.has(t.id))return;WARM.add(t.id);
  const u=t.art.banner||t.art.cover;if(u){const im=new Image();im.decoding='async';im.src=u;if(im.decode)im.decode().catch(()=>{})}
  if(t.art.cover)realImg(t.art.cover).catch(()=>{})}
const GRID_STEP=48;let gridShown=0,gridIO=null;
const tileHTML=(t,i)=>`<button class="tape" data-i="${i}"><span class="slv"><span class="peek"><i></i></span><img src="${ART[t.id].url}" alt="${esc(t.title)}" loading="lazy">${stHtml(t)}</span>${CONFIG.galleryTitles?`<span class="nm">${esc(t.title)}</span>`:''}<span class="yr">${t.year} · ${t.format==='movie'?'Movie':t.format==='ova'?'OVA':'Series'}${t.seasons>1?` · ${t.seasons} seasons`:''}${seen.includes(t.id)?'<span class="seen">Seen</span>':want.includes(t.id)?'<span class="seen want">To watch</span>':''}</span></button>`;
function gridMore(){const g=$('#grid'),from=gridShown,to=Math.min(LIST.length,from+GRID_STEP);if(!g||to<=from)return;
  const old=g.querySelector('.gmore');if(old)old.remove();
  g.insertAdjacentHTML('beforeend',LIST.slice(from,to).map((t,k)=>tileHTML(t,from+k)).join('')+(to<LIST.length?'<span class="gmore" aria-hidden="true"></span>':''));gridShown=to;
  [...g.querySelectorAll('.tape')].slice(from).forEach(b=>{b.onclick=()=>openDetail(LIST.slice(),+b.dataset.i,b.querySelector('img'),b);b.onpointerenter=()=>warm(LIST[+b.dataset.i]);sleeveTiles(b)});
  const m=g.querySelector('.gmore');if(m&&typeof IntersectionObserver!=='undefined'){gridIO=gridIO||new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting))gridMore()},{rootMargin:'900px 0px'});gridIO.disconnect();gridIO.observe(m)}}
/* nothing fits (design review, Dec 18): say what's in the way and give one button that clears it, instead of pointing
   "on the left", which is above the tapes on a phone */
const filtersOn=()=>F.services.length||F.audio!=='any'||F.hideSeen||F.onlyWant||(A.genres||[]).length||likeP().length;
function emptyHTML(){const f=filtersOn(),q=!!query.trim();
  const msg=q&&!f?`No tapes match \u201c${esc(query.trim())}\u201d.`:'No tapes fit all of that.';
  const lab=f&&q?'Clear the filters and search':f?'Clear the filters':q?'Clear the search':'';
  return `<div class="empty"><p>${msg}</p>${lab?`<button class="btn" id="emptyClear" type="button">${lab}</button>`:''}</div>`}
function wireEmpty(){const b=$('#emptyClear');if(!b)return;b.onclick=()=>{
  F={services:[],audio:'any',hideSeen:false,onlyWant:false};if(A.genres)A.genres=[];like=[];likeOn=false;
  if(query){query='';const q=$('#q');if(q)q.value=''}
  store.set('answers',A);store.set('filters',F);renderRail();computeList();renderGrid(true)}}
function renderGrid(drop){const [h,s]=headline();sortUI();const nm=store.get('name');$('#rTitle').textContent=nm&&!query?nm+', '+h[0].toLowerCase()+h.slice(1):h;$('#rSub').textContent=s;{const lc=$('#likeEnd');if(lc)lc.hidden=!(likeP().length&&!query)}
  gridShown=0;if(gridIO)gridIO.disconnect();$('#grid').innerHTML=LIST.length?'':emptyHTML();gridMore();wireEmpty();stFonts();
  const sa=$('#showAll');sa.hidden=!(LIST.total>LIST.length||showAll&&Object.keys(A).length>1&&!query);sa.textContent=showAll?'Show only my best matches':`See all ${LIST.total} that fit`;
  if(drop&&MOTION)gsap.from('#grid .tape',{y:-40,opacity:0,duration:.3,stagger:.035,ease:'back.out(1.6)'})}
/* gallery tiles: pictures of the same 3D sleeve as the big tape, drawn by one shared hidden renderer (sleeveThumbs).
   A tile changes over once its cover art is in, so it never steps back to the stand-in art; the flat tile stays if WebGL fails.
   Eli, Dec 17: some tiles came out 3D and others stayed flat. One failed picture used to switch the 3D tiles off for every
   tile after it, and a tile whose picture failed never asked again. Now a failed picture tries again (the renderer may be
   getting its context back), a tile that still fails is asked again on the next sweep, and only a run of failures in a row
   gives up on 3D tiles. */
const THUMB={};let thumbs=null,thumbFails=0,thumbSweep=0,thumbOK=false;
/* only tiles on or near the screen get their 3D picture (Dec 17: with ~690 shows, asking for all of them at once froze the page) */
let tileIO=null;
/* memory stays flat however far you scroll (Eli, Dec 17: "won't we run into the same problem?"): a tile more than about
   2,500px off screen gives back its 3D picture and its painted cover and shows the plain cover again; it gets its 3D
   picture again when it comes back near. At most TILE_MAX tiles hold a 3D picture at once. */
const TILE_MAX=120,LIVE=new Map();let farIO=null;
const tileId=b=>{const t=b.dataset.id?byId[b.dataset.id]:LIST[+b.dataset.i];return t&&t.id};
function tileRelease(b){const id=tileId(b);if(!id)return;if(farIO)farIO.unobserve(b);LIVE.delete(id);
  if(document.querySelector(`.layer .tape[data-id="${id}"]`))return;   /* still on an open details page */
  const T=THUMB[id];if(T&&T.url)URL.revokeObjectURL(T.url);delete THUMB[id];
  document.querySelectorAll(`.tape .slv img[data-tid="${id}"]`).forEach(x=>{x.src=ART[id].url;x.classList.remove('r3d')});ART[id].drop();if(tileIO)tileIO.observe(b)}
function tileLive(b){const id=tileId(b);if(!id||!b.closest('#grid'))return;LIVE.delete(id);LIVE.set(id,b);
  if(typeof IntersectionObserver!=='undefined'){farIO=farIO||new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting&&$('#results').classList.contains('on')&&!stack.length)tileRelease(e.target)}),{rootMargin:'2500px 0px'});farIO.observe(b)}
  for(const [k,el] of LIVE){if(LIVE.size<=TILE_MAX)break;if(el===b)continue;const r=el.getBoundingClientRect();if(r.height&&r.bottom>-1200&&r.top<innerHeight+1200)continue;tileRelease(el)}}
function sleeveTiles(root){if(!root||CONFIG.galleryThumbs3d===false||!use3dTape())return;
  try{thumbs=thumbs||sleeveThumbs(CONFIG.vhsBase||'vhs/',CONFIG.vhsSleeve)}catch(e){CONFIG.galleryThumbs3d=false;return}
  const bs=root.matches&&root.matches('button.tape')?[root]:[...root.querySelectorAll('button.tape')];
  if(typeof IntersectionObserver!=='undefined'){tileIO=tileIO||new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting)return;tileIO.unobserve(e.target);tile3d(e.target)}),{rootMargin:'600px 0px'});bs.forEach(b=>tileIO.observe(b))}
  else bs.forEach(tile3d)}
function tile3d(b){if(CONFIG.galleryThumbs3d===false)return;{const t=b.dataset.id?byId[b.dataset.id]:LIST[+b.dataset.i];const im=b.querySelector('.slv img');if(!t||!im)return;
    im.dataset.tid=t.id;const T=THUMB[t.id];if(T&&T.url){im.src=T.url;im.classList.add('r3d');tileLive(b);return}if(T&&!T.failed)return;
    const A=ART[t.id],me=THUMB[t.id]={url:null};
    const go=(n=0)=>thumbs.shot(t,A.cover).then(u=>{thumbFails=0;thumbOK=true;if(me.url)URL.revokeObjectURL(me.url);me.url=u;document.querySelectorAll(`.tape .slv img[data-tid="${t.id}"]`).forEach(x=>{x.src=u;x.classList.add('r3d')});tileLive(b)})
      .catch(e=>{if(n<2)return setTimeout(()=>go(n+1),600*(n+1));me.failed=true;
        if(++thumbFails>=8&&!thumbOK){CONFIG.galleryThumbs3d=false;console.warn('Gallery keeps the flat tapes:',e.message);return}
        clearTimeout(thumbSweep);thumbSweep=setTimeout(()=>{sleeveTiles($('#grid'));document.querySelectorAll('.mlt').forEach(sleeveTiles)},4000)});
    if(!t.art.cover||A.painted||!REAL)go();else{let done=false;A.tex.push({set needsUpdate(v){if(v&&!done){done=true;go()}}});paintReal(t)}}}
function renderRail(){const a=A,opt=(o,v)=>Object.entries(o).map(([k,l])=>`<option value="${k}" ${v===k?'selected':''}>${esc(l)}</option>`).join('');
  $('#railBody').innerHTML=`<h3>Your answers</h3>
  <select id="fMood" aria-label="Mood"><option value="any">Any mood</option>${opt(MOODS,a.mood)}</select>
  <select id="fTime" aria-label="Time"><option value="any">Any length</option>${opt(TIMES,a.time)}</select>
  <select id="fEra" aria-label="Era"><option value="any">Any era</option>${opt(ERAS,a.era)}</select>
  <div class="chips" id="fGen">${GENRES.map(g=>`<button class="chip" data-g="${g}" aria-pressed="${(a.genres||[]).includes(g)}">${g}</button>`).join('')}${likeOn?like.map(g=>`<button class="chip tagpick" data-t="${esc(g)}" aria-pressed="true">${esc(g)}</button>`).join(''):''}</div>
  <h3>Where you watch</h3>${SERVICES.map(([s])=>`<label class="ck"><input type="checkbox" value="${s}" ${F.services.includes(s)?'checked':''}>${s}</label>`).join('')}
  ${HAS_AUDIO?`<h3>Audio</h3><div class="seg" id="fAudio">${[['any','Either'],['sub','Subbed'],['dub','Dubbed']].map(([k,l])=>`<button data-a="${k}" aria-pressed="${F.audio===k}">${l}</button>`).join('')}</div>`:''}
  <label class="ck" style="margin-top:10px"><input type="checkbox" id="fSeen" ${F.hideSeen?'checked':''}>Hide tapes I've seen</label>
  <label class="ck"><input type="checkbox" id="fWant" ${F.onlyWant?'checked':''}>Only tapes I want to watch</label>
  <h3>Next time</h3><input type="text" id="fName" placeholder="Your first name" aria-label="Your first name, so we can say hi next time" value="${esc(store.get('name')||'')}">
  <button class="btn" id="fRestart" style="width:100%;margin-top:6px">Start over</button>
  <p class="sample">Data sources ${credit(SAMPLE?`Sample data: ${CAT.length} titles entered by hand. Cover art is generated and streaming availability is made up.`:(CATALOG.attribution||[]).join(' ')+(CATALOG.generatedAt?` Updated ${String(CATALOG.generatedAt).slice(0,10)}.`:''))}</p>`;
  const upd=()=>{if(likeOn&&!likeP().length)likeOn=false;store.set('answers',A);store.set('filters',F);computeList();renderGrid(true)};
  $('#fMood').onchange=e=>{A.mood=e.target.value;upd()};$('#fTime').onchange=e=>{A.time=e.target.value;upd()};$('#fEra').onchange=e=>{A.era=e.target.value;upd()};
  $('#fGen').querySelectorAll('.chip[data-t]').forEach(c=>c.onclick=()=>{like=like.filter(x=>x!==c.dataset.t);c.remove();upd()});
  $('#fGen').querySelectorAll('.chip[data-g]').forEach(c=>c.onclick=()=>{const g=c.dataset.g,cur=A.genres||[];A.genres=cur.includes(g)?cur.filter(x=>x!==g):[...cur,g];c.setAttribute('aria-pressed',A.genres.includes(g));if(!A.fork)A.fork='browse';upd()});
  $('#railBody').querySelectorAll('input[type=checkbox][value]').forEach(c=>c.onchange=()=>{F.services=[...$('#railBody').querySelectorAll('input[type=checkbox][value]:checked')].map(x=>x.value);upd()});
  $('#fAudio')&&$('#fAudio').querySelectorAll('button').forEach(b=>b.onclick=()=>{F.audio=b.dataset.a;$('#fAudio').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));upd()});
  $('#fSeen').onchange=e=>{F.hideSeen=e.target.checked;upd()};
  $('#fWant').onchange=e=>{F.onlyWant=e.target.checked;upd()};
  $('#fName').onchange=e=>{store.set('name',e.target.value.trim().slice(0,40));renderGrid(false)};
  $('#fRestart').onclick=()=>{query='';$('#q').value='';showAll=false;startQuiz()}}
function showResults(drop){show('results');if(innerWidth<=860)$('#rail').open=false;renderRail();computeList();renderGrid(drop);$('#results').scrollTop=0}
function show(id){['welcome','quiz','results'].forEach(v=>$('#'+v).classList.toggle('on',v===id))}

/* ---------- the selected tape: a sleeve with the cassette sliding out of it ---------- */
const revealKind=()=>cssv('--tape-reveal')==='under'?'under':'side';
function caseHTML(t){return `<div class="case" role="button" tabindex="0" aria-label="${esc(t.title)}: slide the tape in or out"><div class="cas"><div class="ctop"><i></i><em>VHS</em><i></i></div><div class="wn l"><i class="reel"></i></div><div class="lab"><div class="stk"><div class="hd"><span>☐ SP ☐ LP</span><span>☐ MONO ☐ STEREO</span><span>NOISE REDUCTION ☐ ON ☐ OFF</span></div><div class="art"><img src="${ART[t.id].hero}" alt=""><b>${esc(t.title)}</b></div></div></div><div class="wn r"><i class="reel"></i></div></div><div class="shell"><img src="${ART[t.id].url}" alt=""><div class="sheen"></div></div></div>`}
function tapeStage(stage,onKeys){
  let cur=null,busy=null,want=null;
  /* the Flip and Eject keys: the flat sleeve has no back, so only Eject does anything here */
  const tell=()=>{if(onKeys)onKeys({flip:false,eject:!!cur,out:!!(cur&&cur.out),back:false})};
  /* one geometry for both reveals; sizes scale with the column so the tape fills it */
  const geo=c=>{const v=revealKind(),SW=stage.clientWidth||300,SH=stage.clientHeight||0,ratio=v==='side'?.6/.66:(.6/.66-.12+.9*103/187);
    const W=Math.max(120,Math.min(SW,SH?SH/ratio:SW)),sx=v==='side'?0:.2*W,sw=.6*W,sh=sw/.66,cw=.9*W,ch=cw*103/187,left=.05*W,top=sh-.12*W,s=.9;
    Object.assign(c.el.style,{width:W+'px',height:(v==='side'?sh:top+ch)+'px'});
    Object.assign(c.tape.style,{width:cw+'px',left:left+'px',top:top+'px'});Object.assign(c.shell.style,{left:sx+'px',width:sw+'px'});
    const cx=left+cw/2,cy=top+ch/2,T=(x,y,r,k)=>`translate(${x-cx}px,${y-cy}px) rotate(${r}deg) scale(${k})`,inX=sx+sw/2,inY=sh/2;
    c.v=v;c.G={start:T(inX,inY,90,s),side:T(sx+sw-.26*.54*W+.27*W,inY,0,.6),mid:T(inX,sh+cw*s/2+.03*W,90,s),under:'translate(0px,0px) rotate(0deg) scale(1)'};return c.G};
  const stopAnims=c=>{if(c&&c.tape.getAnimations)c.tape.getAnimations().forEach(a=>a.cancel())};
  const fade=(el,from,to,dur,ease)=>MOTION&&el.animate?el.animate([from,to],{duration:dur,easing:ease,fill:'forwards'}).finished.catch(()=>{}):Promise.resolve();
  function out(c,instant,dl){geo(c);stopAnims(c);const end=c.G[c.v];c.out=true;tell();
    if(instant||!MOTION||!c.tape.animate){c.tape.style.transform=end;return Promise.resolve()}
    c.tape.style.transform=c.G.start;const side=c.v==='side',delay=dl!=null?dl:ms('--reveal-delay',350);
    const k=side?[{transform:c.G.start},{transform:end}]:[{transform:c.G.start},{transform:c.G.mid,offset:.45,easing:'cubic-bezier(.5,0,.3,1)'},{transform:end}];
    const a=c.tape.animate(k,{duration:side?ms('--reveal-side',1000):ms('--reveal-under',1900),delay,easing:side?'cubic-bezier(.2,.7,.2,1)':'ease-out',fill:'both'});
    setTimeout(()=>{if(c===cur&&c.out)sfx('clunk')},delay);
    return a.finished.then(()=>{c.tape.style.transform=end;a.cancel()}).catch(()=>{})}
  function back(c){geo(c);stopAnims(c);c.out=false;tell();sfx('tick');if(!MOTION||!c.tape.animate){c.tape.style.transform=c.G.start;return}
    const from=c.G[c.v],k=c.v==='side'?[{transform:from},{transform:c.G.start}]:[{transform:from},{transform:c.G.mid,offset:.55},{transform:c.G.start}];
    const a=c.tape.animate(k,{duration:c.v==='side'?450:900,easing:'ease-in-out',fill:'both'});a.finished.then(()=>{c.tape.style.transform=c.G.start;a.cancel()}).catch(()=>{})}
  function build(t){const w=document.createElement('div');w.innerHTML=caseHTML(t);const el=w.firstElementChild;stage.append(el);
    const c={t,el,tape:el.querySelector('.cas'),shell:el.querySelector('.shell'),out:false};
    const toggle=()=>c.out?back(c):out(c);el.onclick=toggle;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}};
    geo(c);c.tape.style.transform=c.G.start;return c}
  /* switching tapes: the old one leaves completely, then the new one comes in and slides out. Never both at once. */
  async function run(){while(want){const {t,dir,o}=want;want=null;
      if(cur&&cur.t.id===t.id){if(!cur.out)await out(cur,o.instant);continue}
      const old=cur;cur=null;tell();
      if(old){stopAnims(old);if(!o.instant)await fade(old.el,{transform:'none',opacity:1},{transform:`translateY(${-dir*35}%)`,opacity:0},ms('--swap-out',360),'cubic-bezier(.5,0,.75,0)');old.el.remove()}
      if(want)continue;
      cur=build(t);tell();const land=!o.instant&&!!o.gate;  /* fly-forward: arrives by air, so no slide-in; wait for the landing */
      if(!o.instant&&!land)await fade(cur.el,{transform:`translateY(${dir*35}%)`,opacity:0},{transform:'none',opacity:1},ms('--swap-in',520),'cubic-bezier(.2,.8,.2,1)');
      if(want)continue;
      if(land){if(o.onRest){const b=cur.shell.getBoundingClientRect();o.onRest({left:b.left,top:b.top,width:b.width,height:b.height,yaw:0,depth:.22})}await o.gate;if(want)continue}
      await out(cur,o.instant,land?ms('--fly-reveal-delay',120):null)}
    busy=null}
  return{pile3d:()=>false,flip(){},eject(){if(cur)cur.out?back(cur):out(cur)},show(t,dir=1,o={}){want={t,dir,o};if(busy){if(!(cur&&cur.t.id===t.id))stopAnims(cur);return busy}return busy=run()},
    spin(on){if(cur)cur.tape.classList.toggle('spin',on)},
    resize(){if(!cur)return;const running=cur.tape.getAnimations&&cur.tape.getAnimations().length;geo(cur);if(!running)cur.tape.style.transform=cur.out?cur.G[cur.v]:cur.G.start}}}

/* the 3D tape (public/vhs): used when the browser has WebGL and config.vhs3d is on; the flat sleeve above stands in otherwise */
const HI={};
const art3d=t=>HI[t.id]||(HI[t.id]={cover:drawCover(t,780,1404),banner:drawCover(t,900,420,false),coverUrl:REAL&&t.art.cover||null,bannerUrl:REAL&&(t.art.banner||t.art.cover)||null,load:realImg});
const use3dTape=()=>CONFIG.vhs3d!==false&&realGL();
function tapeStageAuto(stage,onKeys){
  if(!use3dTape())return tapeStage(stage,onKeys);
  let impl;
  impl=tape3DStage(stage,{motion:MOTION,ms,cssv,base:CONFIG.vhsBase||'vhs/',sleeve:CONFIG.vhsSleeve,art:art3d,pileShape,
    back:(x,X,Y,W,H,t)=>BACKS[backFor(t)].paint(x,X,Y,W,H,t),   /* the back of the box: one of three designs, picked by the show (backs.js RULES) */
    onKeys,
    onFail(){const last=impl&&impl.current();impl=tapeStage(stage,onKeys);if(last)impl.show(last,1,{instant:true})}});
  /* the back's character pictures, once each, where the image host allows it; the back repaints as they arrive */
  const backArt=t=>{if(REAL&&t)loadBackArt(t,s=>impl&&impl.repaint&&impl.repaint(s),realImg)};
  return{flip:()=>impl.flip&&impl.flip(),eject:()=>impl.eject&&impl.eject(),show:(t,d,o)=>{backArt(t);return impl.show(t,d,o)},spin:on=>impl.spin(on),resize:()=>impl.resize(),pile3d:()=>!!(impl&&impl.hasPile&&impl.hasPile()),
    can3d:()=>!!(impl&&impl.ready3d&&impl.ready3d()),fly3d:(s,o)=>impl&&impl.fly3d?impl.fly3d(s,o):null}}

/* ---------- fly-forward: click a tape on the shelf and it spins toward you, stops hard where the big tape sits,
   then the cassette slides out as usual. With the 3D tape loaded, the real 3D tape flies (it swaps in right over the clicked
   tile, so there is no hand-off at the landing); otherwise a CSS box stands in and hands off to the flat or 3D tape.
   Timings in theme.css (--fly-*). Off with CONFIG.flyForward:false. Reduced motion: no flight, the details just open. ---------- */
const flyOK=()=>MOTION&&CONFIG.flyForward!==false&&typeof Element!=='undefined'&&!!Element.prototype.animate;
function flyForward(tile,t){
  const slv=tile.querySelector('.slv')||tile,from=slv.getBoundingClientRect();
  const ov=document.createElement('div');ov.className='flyer';ov.setAttribute('aria-hidden','true');
  ov.innerHTML=`<div class="fshadow"></div><div class="fbox" style="--pa:${t.art.palette[1]}"><div class="ff fr"><img src="${ART[t.id].url}" alt=""></div><div class="ff bk"></div><div class="ff sp"><i></i><b>${esc(t.title)}</b></div><div class="ff op"></div><div class="ff tp"></div><div class="ff bt"></div></div>`;
  ov.style.visibility='hidden';document.body.append(ov);  /* shown only if the real 3D tape can't fly (see attach) */
  const box=ov.querySelector('.fbox'),shadow=ov.querySelector('.fshadow'),F=[...box.children];
  let info=null,ctx=null,dead=false,raf=0,restFn,doneFn,base=null;
  const rested=new Promise(r=>restFn=r),landed=new Promise(r=>doneFn=r);
  const twist=parseFloat(cssv('--hover-twist'))||0,spins=Math.max(0,Math.round(parseFloat(cssv('--fly-spins'))||2));
  /* the box is laid out at one rect (the shelf tape, then the landing spot) and moved from there by a transform */
  const put=(R,d)=>{base=R;Object.assign(box.style,{left:R.left+'px',top:R.top+'px',width:R.width+'px',height:R.height+'px'});box.style.setProperty('--d',(R.width*d).toFixed(1)+'px')};
  /* light: a key light up and to the left, in front, like the 3D scene. Each face is shaded by how much it turns toward it,
     with a highlight where it catches the light. Shadow on the page: tight when the tape is down, bigger, softer and
     fainter the closer it comes to you (h, 0 to 1). */
  const Lt=(()=>{const v=[-.5,-.7,.9],n=Math.hypot(...v);return v.map(c=>c/n)})(),Hf=(()=>{const v=[Lt[0],Lt[1],Lt[2]+1],n=Math.hypot(...v);return v.map(c=>c/n)})();
  const N=[[0,0,1,.55],[0,0,-1,.25],[-1,0,0,.4],[1,0,0,.95],[0,-1,0,.5],[0,1,0,.3]];  /* front, back, spine, open side, top, bottom: normal + gloss */
  function apply(S){
    const k=S.w/base.width,bx=base.left+base.width/2,by=base.top+base.height/2;
    box.style.transform=`translate3d(${S.x-bx}px,${S.y-by}px,0) scale(${k}) rotateX(${S.rx}deg) rotateY(${S.ry}deg)`;
    const ry=S.ry*Math.PI/180,rx=S.rx*Math.PI/180,cy=Math.cos(ry),sy=Math.sin(ry),cx=Math.cos(rx),sx=Math.sin(rx);
    N.forEach(([a,b,c,g],i)=>{const x1=a*cy+c*sy,z1=-a*sy+c*cy,y2=b*cx-z1*sx,z2=b*sx+z1*cx;  /* rotateY then rotateX */
      const d=x1*Lt[0]+y2*Lt[1]+z2*Lt[2],sp=Math.max(0,x1*Hf[0]+y2*Hf[1]+z2*Hf[2]);
      const f=F[i].style;f.setProperty('--sh',(.62*(1-Math.min(1,.3+.75*Math.max(0,d)))).toFixed(3));f.setProperty('--sp',(g*Math.pow(sp,18)).toFixed(3))});
    F[0].style.setProperty('--sx',(50-sy*60).toFixed(1)+'%');  /* the glint slides across the cover as it turns */
    const h=S.h,W=S.w,H=S.w*base.height/base.width;
    Object.assign(shadow.style,{width:W+'px',height:H+'px',transform:`translate(${S.x-W/2+5+46*h}px,${S.y-H/2+9+64*h}px) scale(${1+.14*h})`,
      filter:`blur(${(7+34*h).toFixed(1)}px)`,opacity:(.5-.28*h).toFixed(3)})}
  /* a frame loop: fn(p) gets 0..1 over dur ms; cues fire once p passes them */
  function play(fn,dur,cues=[]){return new Promise(res=>{const t0=performance.now();let ci=0;
    const tick=now=>{if(dead)return res();const p=Math.min(1,(now-t0)/dur);
      while(ci<cues.length&&p>=cues[ci].p)cues[ci++].fn();
      apply(fn(p));if(p<1)raf=requestAnimationFrame(tick);else res()};
    raf=requestAnimationFrame(tick)})}
  const lerp=(a,b,k)=>a+(b-a)*k;
  const c0={x:from.left+from.width/2,y:from.top+from.height/2,w:from.width};
  const lift={...c0,y:c0.y-8,w:c0.w*1.06,ry:twist-14,rx:5,h:.15};
  const upE=cubicBezier(.3,.7,.4,1);
  let wound=null;
  /* the CSS stand-in: only when the 3D tape isn't loaded yet (or there's no WebGL) */
  const pageIn=()=>{if(ctx&&ctx.fadeIn)ctx.fadeIn(ms('--fly-page-fade',2000)/1000)};
  function startFlat(){pageIn();put(from,.22);slv.style.visibility='hidden';ov.style.visibility='';apply({...c0,ry:twist,rx:0,h:0});
    wound=play(p=>{const k=upE(p);return{x:c0.x,y:lerp(c0.y,lift.y,k),w:lerp(c0.w,lift.w,k),ry:lerp(twist,lift.ry,k),rx:lift.rx*k,h:lift.h*k}},ms('--fly-windup',160))}  /* a little lift on the shelf */
  /* the real 3D tape takes the flight itself: it appears right over the clicked tile, so the only swap is there, at tile size */
  async function go3d(){
    const ok=await Promise.race([rested.then(()=>true),wait(1200).then(()=>false)]);if(dead)return;
    const run=ok&&ctx.stg.fly3d({cx:c0.x,cy:c0.y,h:from.height,ry:twist,rx:0},{spins,windup:ms('--fly-windup',160),ms:ms('--fly-ms',1000),
      onLaunch(){slv.style.visibility='hidden';pageIn()},onImpact:R=>impact(R),onLand(){ctx.stage.classList.remove('landing')}});
    if(!run){startFlat();fadeIn3D();return go()}
    await run.catch(()=>{});
    ctx.stage.classList.remove('landing');slv.style.visibility='';ov.remove();doneFn()}
  /* where to land if the real tape hasn't reported its spot in time: left of centre in the tape column */
  const guess=()=>{const b=ctx.stage.getBoundingClientRect(),h=b.height*.78,w=h*300/540;return{left:b.left+b.width*.38-w/2,top:b.top+(b.height-h)/2,width:w,height:h,yaw:11.5,depth:.22}};
  function impact(R){sfx('clunk');
    const jolt=[{transform:'translate(0,0)'},{transform:'translate(0,5px)'},{transform:'translate(0,-2px)'},{transform:'translate(0,0)'}],o={duration:200,easing:'ease-out'};
    if(ctx.wrap.animate)ctx.wrap.animate(jolt,o);ov.animate(jolt,o);
    landingFx(R)}
  async function go(){
    await Promise.all([wound,Promise.race([rested,wait(ms('--fly-wait',300))])]);if(dead)return;
    const R=info||guess();
    if(R.perspective){ov.style.perspective=R.perspective+'px';ov.style.perspectiveOrigin=`${R.originX}px ${R.originY}px`}
    put(R,R.depth||.22);
    const X=R.left+R.width/2,Y=R.top+R.height/2,W=R.width,end=spins*360+(R.yaw||0),hit=.84;
    /* one curved flight (a bezier arcing up and over into the spot), one easing that starts soft and is still moving fast
       when it arrives, so it stops hard. It swells toward you on the way (shadow grows and softens), spins the whole time,
       then a short damped recoil settles it. The cassette's slide-out uses the same easing family. */
    const dist=Math.hypot(X-lift.x,Y-lift.y),arc=Math.max(70,dist*.32);
    const P=[[lift.x,lift.y],[lerp(lift.x,X,.25),lift.y-arc],[lerp(lift.x,X,.8),Y-arc*.55],[X,Y]];
    const bz=(i,u)=>{const v=1-u;return v*v*v*P[0][i]+3*v*v*u*P[1][i]+3*v*u*u*P[2][i]+u*u*u*P[3][i]};
    const goE=cubicBezier(.42,0,.88,.62);
    await play(p=>{
      if(p<hit){const u=goE(p/hit),bump=Math.sin(Math.PI*u);
        return{x:bz(0,u),y:bz(1,u),w:lerp(lift.w,W,u)+W*.16*bump,ry:lerp(lift.ry,end,u),rx:lift.rx*(1-u)-7*bump,h:Math.pow(bump,1.2)}}
      const q=(p-hit)/(1-hit),d=Math.exp(-4.5*q)*Math.sin(2.6*Math.PI*q)*(1-q);
      return{x:X,y:Y+3*d,w:W*(1-.022*d),ry:end+5*d,rx:1.5*d,h:.03*Math.max(0,d)}},
      ms('--fly-ms',1000),[{p:hit,fn:()=>impact(R)}]);
    if(dead)return;
    await Promise.race([rested,wait(4000)]);if(dead)return;  /* the first click can land before the 3D tape has loaded */
    ctx.stage.classList.remove('landing');slv.style.visibility='';
    await new Promise(r=>requestAnimationFrame(()=>r()));
    /* the stand-in fades out from the landing until the 3D tape's long fade-in (started just after the click) is done */
    const left=Math.max(ms('--fly-handoff',400),fadeEnd-performance.now());
    await ov.animate([{opacity:1},{opacity:0}],{duration:left,easing:'cubic-bezier(.4,0,.6,1)',fill:'forwards'}).finished.catch(()=>{});
    if(fade3d)try{fade3d.cancel()}catch(e){}
    ov.remove();doneFn()}
  /* the real 3D tape fades in slowly from a beat after the click, so its light comes up across the flight instead of
     switching on at the landing. The curve keeps it faint while the stand-in is far off and lets it build as it arrives. */
  let fade3d=null,fadeEnd=0;
  function fadeIn3D(){const cv=ctx&&ctx.stage.querySelector('canvas.t3d');const start=ms('--fly-fade-start',180),dur=ms('--fly-fade',1600);
    fadeEnd=performance.now()+start+dur;if(!cv||!cv.animate)return;
    fade3d=cv.animate([{opacity:0},{opacity:1}],{duration:dur,delay:start,easing:'cubic-bezier(.55,0,.7,.5)',fill:'both'})}
  return{landed,
    rest(i){if(i)info=i;restFn()},
    attach(c){ctx=c;c.stage.classList.add('landing');if(c.stg&&c.stg.can3d&&c.stg.can3d())go3d();else{startFlat();fadeIn3D();go()}},
    abort(){if(dead)return;dead=true;cancelAnimationFrame(raf);if(fade3d)try{fade3d.cancel()}catch(e){}ov.remove();slv.style.visibility='';if(ctx)ctx.stage.classList.remove('landing');restFn();doneFn()}}}
/* Landing effect hook: a short transparent clip (smoke burst, electric discharge, flame) plays over the tape the moment it lands.
   Nothing plays until CONFIG.landingFx lists a clip (files in public/fx/). Each clip comes in two files so the see-through
   background works everywhere: WebM VP9 with alpha (Chrome, Firefox, Edge) and HEVC with alpha (Safari). A browser that
   can play neither gets no clip. See README, "Landing effect". */
const fxSafari=()=>/Apple/.test(navigator.vendor||'')&&!/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent||'');
function fxSource(c){const v=document.createElement('video'),can=t=>!!(v.canPlayType&&v.canPlayType(t));
  if(typeof c==='string')c={webm:c};
  if(fxSafari())return c.hevc&&can('video/mp4; codecs="hvc1"')?c.hevc:null;  /* Safari drops WebM alpha, so HEVC or nothing */
  return c.webm&&can('video/webm; codecs="vp9"')?c.webm:null}
function landingFx(rect){const list=[].concat(CONFIG.landingFx||[]).filter(Boolean);if(!list.length||!MOTION)return null;
  const src=fxSource(list[Math.floor(Math.random()*list.length)]);if(!src)return null;
  const h=rect.height*(CONFIG.landingFxScale||1.6),w=h*16/9,cx=rect.left+rect.width/2;  /* the pack is 16:9 (1920x1080) */
  const top=CONFIG.landingFxAnchor==='bottom'?rect.top+rect.height*1.05-h:rect.top+rect.height/2-h/2;
  const slot=document.createElement('div');slot.className='landing-fx-slot';slot.setAttribute('aria-hidden','true');
  Object.assign(slot.style,{left:cx-w/2+'px',top:top+'px',width:w+'px',height:h+'px'});
  const v=document.createElement('video');v.muted=true;v.playsInline=true;v.autoplay=true;v.preload='auto';v.src=src;
  const end=()=>slot.remove();v.onended=end;v.onerror=end;setTimeout(end,10000);
  slot.append(v);document.body.append(slot);const p=v.play&&v.play();if(p&&p.catch)p.catch(end);return slot}
/* ---------- seasons: extra tapes in a pile off the left edge of the screen, half on and half off, built up one at a time
   as the cassette slides out. 1 season = no pile; 2-3 = a neat stack; 4-5 = a messier one. Never more than CONFIG.pileMax
   tapes in all (counting the big one); the label carries the real number. The 3D stage draws the pile with real tapes;
   the flat stand-in below is only for browsers without 3D. ---------- */
function pileShape(t){const n=Math.max(1,t.seasons|0),R=rng(hash(t.id)),k=Math.min(n,CONFIG.pileMax||5)-1,messy=n>=4,out=[],
    cn=(v,d,lo,hi)=>{v=parseFloat(cssv(v));return Math.min(hi,Math.max(lo,isNaN(v)?d:v))},V=cn('--pile-variety',1,0,2),F=cn('--pile-flips',.4,0,1);
  /* stable per show and season (seeded by its id): left/right (tape lengths), front/back (sleeve widths) and a turn, a
     little more with --pile-variety; each tape's own look (tint, shade, which picture and where on the spine, stripe), and
     some lie upside down (--pile-flips; their count is painted turned round so it still reads the right way up at the
     same end: Eli, Dec 17 call). The 3D stack reads it all; the flat stand-in uses the offsets only */
  for(let j=0;j<k;j++){const side=j%2?1:-1,jit=Math.max(.5,V);
    out.push({dx:side*(messy?.03:.015)+(R()-.5)*(messy?.2:.08)*jit,dz:(R()-.5)*(messy?.3:.14)*jit,yaw:side*(messy?2:1)+(R()-.5)*(messy?22:9)*jit,
      flip:R()<F,tint:R(),shade:R()*2-1,alt:R(),pan:R()*2-1,mirror:R()<.35,stripe:R(),v:V})}
  if(F>=.2&&k>=2&&!out.some(s=>s.flip))out[1+Math.floor(R()*(k-1))].flip=true;   /* a stack of 3 or more always shows at least one turned over */
  return out}
function pileCtl(box,label,owns){let id=null;
  return{show(t,o={}){if(!box||t.id===id)return;id=t.id;const n=Math.max(1,t.seasons|0);
    label.hidden=n<2;label.innerHTML=n>1?`<i></i><b>${n}</b><span>seasons</span>`:'';
    const shape=owns()?[]:pileShape(t),pal=t.art.palette;
    const stage=box.parentElement,sr=stage.getBoundingClientRect(),ed=(box.closest('.dscroll')||document.body).getBoundingClientRect().left,off=Math.min(0,ed-sr.left);
    box.style.setProperty('--pl',off+'px');box.style.setProperty('--pw',(stage.clientWidth-off)+'px');box.style.setProperty('--tw',Math.round(Math.min(stage.clientHeight*.62,stage.clientWidth*.9))+'px');
    const lead=(o.gate?ms('--fly-reveal-delay',120):ms('--reveal-delay',350))+ms('--pile-lead',250),stag=ms('--pile-stagger',170);
    box.innerHTML=shape.map((p,j)=>`<span class="ptape" style="--x:${(p.dx*100).toFixed(1)}%;--y:${j};--r:${(p.yaw*.35).toFixed(1)}deg;--a:${pal[j%2]};--b:${pal[2]};--d:${lead+j*stag}ms"><b>${esc(t.title)}</b><i>${j+2}</i></span>`).join('');
    box.classList.toggle('on',shape.length>0);box.classList.remove('drop');if(MOTION&&!o.instant&&shape.length){void box.offsetWidth;box.classList.add('drop')}}}}

/* ---------- hero header: still banner, then a muted looping trailer when there is one ---------- */
function heroCtl(onSpin){let row=null,timer=0;
  const ifr=()=>row&&row.querySelector('.hero iframe');
  const yt=(f,a=[])=>{const w=ifr();if(w&&w.contentWindow)w.contentWindow.postMessage(JSON.stringify({event:'command',func:f,args:a}),'*')};
  function play(h,id){const old=h.querySelector('iframe');if(old)old.remove();const f=document.createElement('iframe');
    f.src=`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}&controls=0&modestbranding=1&playsinline=1&rel=0&iv_load_policy=3&enablejsapi=1`;
    f.title='Trailer';f.allow='autoplay; encrypted-media; picture-in-picture';f.referrerPolicy='strict-origin-when-cross-origin';  /* YouTube refuses embeds that arrive with no referrer (error 153) */
    f.tabIndex=-1;f.setAttribute('aria-hidden','true');
    f.onload=()=>{if(row&&row.contains(f)){h.classList.add('playing');onSpin(true)}};
    h.querySelector('.still').after(f)}
  function stop(){clearTimeout(timer);if(!row)return;const h=row.querySelector('.hero');h.classList.remove('kb','playing','loud','paused');h.querySelector('[data-h=pause]').setAttribute('aria-label','Pause trailer');const f=h.querySelector('iframe');if(f)f.remove();
    h.querySelector('.ctl').hidden=true;const m=h.querySelector('[data-h=mute]');m.setAttribute('aria-label','Unmute trailer');onSpin(false);row=null}
  function start(r){if(r===row)return;stop();row=r;const h=r.querySelector('.hero'),id=h.dataset.yt;
    if(!id){if(MOTION)h.classList.add('kb');return}
    h.querySelector('.ctl').hidden=false;
    if(MOTION)timer=setTimeout(()=>play(h,id),ms('--hero-still',3000))}
  /* pause and play: the button, or a click anywhere on the playing trailer (Eli, Dec 17) */
  function hold(h,id,paused){const b=h.querySelector('[data-h=pause]');h.classList.toggle('paused',paused);b.setAttribute('aria-label',paused?'Play trailer':'Pause trailer');
    if(paused){clearTimeout(timer);if(ifr())yt('pauseVideo');onSpin(false)}else if(!ifr())play(h,id);else{yt('playVideo');onSpin(true)}}
  function wire(r){const h=r.querySelector('.hero'),id=h.dataset.yt;if(!id)return;
    h.querySelector('[data-h=pause]').onclick=()=>{if(r!==row)return;hold(h,id,!h.classList.contains('paused'))};
    h.addEventListener('click',e=>{if(r!==row||e.target.closest('.ctl')||!ifr())return;hold(h,id,!h.classList.contains('paused'))});
    h.querySelector('[data-h=mute]').onclick=e=>{if(r!==row)return;if(h.classList.contains('paused'))hold(h,id,false);const loud=!h.classList.contains('loud');h.classList.toggle('loud',loud);e.currentTarget.setAttribute('aria-label',loud?'Mute trailer':'Unmute trailer');if(!ifr())play(h,id);yt(loud?'unMute':'mute')};
    h.querySelector('[data-h=replay]').onclick=()=>{if(r!==row)return;clearTimeout(timer);if(h.classList.contains('paused')){h.classList.remove('paused');h.querySelector('[data-h=pause]').setAttribute('aria-label','Pause trailer');onSpin(!!ifr())}if(!ifr())play(h,id);else{yt('seekTo',[0,true]);yt('playVideo')}}}
  return{start,stop,wire}}

/* ---------- detail strip + layer stack ---------- */
const stack=[];
function depths(){const res=$('#results');res.classList.toggle('depth-back',stack.length===1);res.classList.toggle('depth-gone',stack.length>1);
  stack.forEach((L,i)=>{const fromTop=stack.length-1-i;L.el.classList.toggle('depth-back',fromTop===1);L.el.classList.toggle('depth-gone',fromTop>1)});
  document.documentElement.style.overflow=stack.length?'hidden':''}
const SIM={};function similar(t){return SIM[t.id]||=CAT.filter(x=>x.id!==t.id).map(x=>({x,s:x.genres.filter(g=>t.genres.includes(g)).length*2+x.mood.filter(m=>t.mood.includes(m)).length})).sort((a,b)=>b.s-a.s).slice(0,4).map(r=>r.x)}  /* worked out once per show (Dec 17: 49 rows each sorting ~690 shows slowed the click) */
function fmtLen(t){if(t.format==='movie')return t.runtimeMin?`${t.runtimeMin} min`:'Feature';const e=t.episodes?`${t.episodes}${t.airing?' so far':''}`:'Still airing';return t.epMin?`${e} × ${t.epMin} min`:e}
/* studio credits: logo (saved locally by the data script) beside the name, or just the name; links open in a new tab */
const safeUrl=u=>/^https?:\/\//i.test(u||'')?u:null;
/* logo contrast (Eli, Dec 17): a white logo on the light paper plate disappears, so the plate flips to a dark backing.
   The catalog's tone field wins when it's there (light = light-colored logo, needs the dark plate). Until then the browser
   reads the logo itself: same-origin PNG, average brightness of its opaque pixels. Logos with their own solid
   background, or dark and colored logos, keep the paper plate, which already reads in both modes. */
/* The paper plate is light in both modes, so the question is only whether a dark plate reads better. logoLum is
   the logo's brightness (0 black, 1 white, gamma values); past about .48 a dark plate gives more contrast than the paper,
   so it flips. Dark and mid logos already read on the paper in either mode; opaque logos bring their own background. */
const DARK_PLATE_AT=.48;
const plateTone=s=>{if(s.logoClear===false)return'';if(typeof s.logoLum==='number')return s.logoLum>DARK_PLATE_AT?' on-dark':'';
  return s.logoTone==='light'?' on-dark':(s.logoTone||s.tone)?'':null}; /* null: no data yet, the browser checks */
window.arLogoTone=img=>{try{const w=Math.min(64,img.naturalWidth||0),h=Math.round(w*(img.naturalHeight||0)/(img.naturalWidth||1));if(!w||!h)return;
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,w,h);
  const d=x.getImageData(0,0,w,h).data;let a=0,l=0,clear=0;
  for(let i=0;i<d.length;i+=4){const o=d[i+3]/255;if(o<.1){clear++;continue}a+=o;l+=o*(.2126*d[i]+.7152*d[i+1]+.0722*d[i+2])/255}
  if(!a||clear<(w*h)*.08)return; /* no see-through area: the logo brings its own background */
  if(l/a>DARK_PLATE_AT)img.parentNode.classList.add('on-dark')}catch(e){}};
function studiosHTML(t){const list=(t.studios||[]).filter(s=>s&&s.name);if(!list.length)return'';
  const card=s=>{const url=safeUrl(s.url),logo=s.logo&&/^data\/studios\/[\w.-]+$/.test(s.logo)?s.logo:null,cr=logo&&safeUrl(s.logoCredit);
    /* no logo, or one that fails to load: no plate at all, just the name and the link (Eli, Dec 16: "no logo = just the name").
       The logo's credit sits on the logo itself and shows on hover, tap or keyboard focus (Eli, Dec 17) */
    const tone=plateTone(s);
    const plate=logo?`<span class="plate${tone||''}"><img src="${esc(logo)}" alt="" loading="lazy"${tone===null?' onload="arLogoTone(this)"':''} onerror="this.parentNode.remove()"></span>`:'',cred=cr?credit(`${s.name} logo from Wikimedia Commons; the logo is a trademark of its studio.`,cr,'Logo file'):'';
    const nm=`<b>${esc(s.name)}</b>${url?`<span>${s.urlKind==='site'?'Visit the studio':'Studio on AniList'} <i aria-hidden="true">↗</i></span>`:''}`;
    return `<div class="studio">${plate}${url?`<a class="sn" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.name)}, ${s.urlKind==='site'?'studio website':'studio page on AniList'}, opens in a new tab">${nm}</a>`:`<span class="sn">${nm}</span>`}${cred}</div>`};
  return `<aside class="studios" aria-label="Animation studio"><h3>Animated by</h3><div class="slist">${list.map(card).join('')}</div></aside>`}
/* Where to watch mirrors the Animated by cards (Eli, Dec 17 call): the service's logo on the left at full strength, the
   name and the offer on the right, and the whole card links out. The link is the show's watch page from the catalog when the
   data script has one (watchLink), else a JustWatch search for the title. */
/* nothing to watch it on (Eli, Dec 17: The Big O "should show something rather than being empty"): say so, and offer a few
   close shows that are streaming, each opening in the viewer like More like this */
const SIMW={};function similarStreaming(t){return SIMW[t.id]||=CAT.filter(x=>x.id!==t.id&&x.watch&&x.watch.length).map(x=>({x,s:x.genres.filter(g=>t.genres.includes(g)).length*2+x.mood.filter(m=>t.mood.includes(m)).length})).sort((a,b)=>b.s-a.s).slice(0,6).map(r=>r.x)}
/* Eli, Dec 17 (second pass): one row. On the left a greyed lockup that reads like a switched-off service card, on the right
   tapes in exactly the More like this style (spines, hover turn, fly-forward), all of them streaming today */
const REGION=r=>r==='US'?'U.S.':r==='UK'?'U.K.':r;
function noWatchHTML(t){const alt=similarStreaming(t);
  return `<h3>Where to watch</h3><div class="nowatch mlt"><div class="nwl" role="note"><span class="plate" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M9 20h6M4 3l16 18"/></svg></span><span class="sn"><b>Not streaming right now</b><span>on ${esc(REGION(CATALOG.region||'US'))} services</span>${alt.length?`<span class="nwwhy">Similar shows you can stream now <i aria-hidden="true">→</i></span>`:''}</span></div>${alt.length?`<div class="hs mltrow" role="region" aria-label="Streaming shows like this, scroll sideways" tabindex="0"><div class="hsi tapes">${alt.map((x,k)=>spineTape(x,k)).join('')}</div></div>`:''}</div>`}
function watchHTML(t){if(!t.watch.length)return noWatchHTML(t);
  const link=safeUrl(t.watchLink)||`https://www.justwatch.com/${(CATALOG.region||'US').toLowerCase()}/search?q=${encodeURIComponent(t.title)}`;
  const card=w=>{const logo=safeUrl(w.logo),url=safeUrl(w.url)||link;
    return `<a class="studio svc" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(w.service)}, ${esc(KIND[w.kind]||'')}, opens in a new tab"><span class="plate logo" style="background:${w.logoTone==='light'?'#1d1b18':w.logoTone==='dark'?'#f6f3ee':(SVC[w.service]||'#555')}"><i aria-hidden="true">${esc(w.service[0])}</i>${logo?`<img src="${esc(logo)}" alt="" loading="lazy" onerror="this.remove()">`:''}</span><span class="sn"><b>${esc(w.service)}</b><span>${esc(KIND[w.kind]||'')} <i aria-hidden="true">↗</i></span></span></a>`};
  return `<h3>Where to watch ${credit(watchNote(t))}</h3><div class="slist wlist">${t.watch.map(card).join('')}</div>`}
/* character art from AniList (https only); the initials stay underneath when a show has none or a picture fails */
const charArt=c=>safeUrl(c&&(c.image||c.img));
/* the voice actor's photo sits behind the character like a second card in a deck, peeking out and fanned (Eli, Dec 17 call),
   and hovering or focusing the card splits the two apart side by side. No photo in the catalog, no back card. */
const vaArt=c=>safeUrl(c&&(c.vaImg||c.vaImage));
/* initials stand in for any missing or broken photo: big letters on a card tinted from the show's palette, the same
   size as a photo, so it reads as intentional (Eli, Dec 17 call) */
const inits=n=>esc(String(n||'').split(/[\s\-]+/).filter(Boolean).map(w=>w[0]).join('').slice(0,2).toUpperCase());
/* each card links out to read more on AniList (Eli, Dec 17: IMDb has no open data): the catalog's own link when it has
   one, otherwise the page id read from AniList's picture name (character .../b<id>-..., staff .../n<id>-...) */
const aniPage=(u,kind)=>{const m=/^https:\/\/s4\.anilist\.co\/file\/anilistcdn\/(character|staff)\/[a-z]+\/[bn](\d+)-/.exec(u||'');return m&&m[1]===kind?`https://anilist.co/${kind}/${m[2]}`:null};
/* the English dub's actor, when the catalog has one (data thread fields: dub, dubImg, dubUrl; vaMore = how many other
   voice actors AniList lists, for the +N chip). Until those land every card shows the Japanese actor only, the way it did before. */
const vaEnArt=c=>safeUrl(c&&(c.dubImg||c.vaEnImg));
const castCard=pal=>c=>{const va=vaArt(c),hasVA=!!(c.va&&c.va.trim()),enName=(c.dub||c.vaEn||'').toString().trim(),hasEN=!!enName,ch=charArt(c),en=hasEN&&vaEnArt(c),
    chUrl=safeUrl(c.url)||aniPage(ch,'character'),vaUrl=safeUrl(c.vaUrl)||aniPage(va,'staff'),enUrl=hasEN&&(safeUrl(c.dubUrl||c.vaEnUrl)||aniPage(en,'staff')),
    more=Math.max(0,Math.floor(+(c.vaMore??c.dubMore)||0)),
    out=(u,cls,lab,body,st)=>u?`<a class="${cls}" href="${esc(u)}" target="_blank" rel="noopener noreferrer" aria-label="${lab}, read more on AniList, opens in a new tab"${st}>${body}</a>`:`<span class="${cls}"${st} aria-hidden="true">${body}</span>`,
    chip=n=>n?(chUrl?`<a class="dubn" href="${esc(chUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${n} more voice actor${n>1?'s':''} for ${esc(c.character)} on AniList, opens in a new tab">+${n}</a>`:`<span class="dubn" aria-hidden="true">+${n}</span>`):'',
    card=(cls,name,lang,photo,u,lab,st)=>out(u,cls,lab,`<em>${inits(name)}</em>${photo?`<img src="${esc(photo)}" alt="" loading="lazy" onerror="this.remove()">`:''}<i class="vl"><b>${lang}</b><span class="nmc">${esc(name)}</span></i>`,st);
  /* a card shuffle on hover (Eli, Dec 17): the Japanese card, then the English dub card, slide out to the right of the character, then +N.
     At rest only the Japanese card peeks out, dimmed. The box never changes size; the fan spills over the neighbors. */
  const back=hasVA?card('vab ini',c.va,'JP',va,vaUrl,`${esc(c.va)}, Japanese voice of ${esc(c.character)}`,` style="--ta:${pal[2]||pal[1]};--tb:${pal[1]}"`,!hasEN):'';
  const dub=hasEN?card('vab ven ini',enName,'EN',en,enUrl,`${esc(enName)}, English voice of ${esc(c.character)}`,` style="--ta:${pal[1]};--tb:${pal[2]||pal[1]}"`,true):'';
  const front=out(chUrl,'av ini',esc(c.character),`<em>${inits(c.character)}</em>${ch?`<img src="${esc(ch)}" alt="" loading="lazy" onerror="this.remove()">`:''}`,` style="--ta:${pal[1]};--tb:${pal[2]||pal[1]}"`);
  const nm=(u,tag,txt,cls)=>u?`<a class="pn${cls?' '+cls:''}" href="${esc(u)}" target="_blank" rel="noopener noreferrer" tabindex="-1"><${tag}>${txt}</${tag}></a>`:`<${tag}${cls?` class="${cls}"`:''}>${txt}</${tag}>`;
  /* the actors' names live in the caption under the card, each with its JP or EN tag (Eli, Dec 17: names on the stacked
     photos covered the faces), so the photos in the stack stay whole and the names read at full size */
  const lg=l=>`<i class="lg" aria-hidden="true">${l}</i>`;
  return `<div class="person${hasVA?' hasva':''}${hasEN?' hasen':''}"><div class="deck${hasEN?' en':''}">${dub}${back}${front}${hasVA?chip(more):''}</div>${nm(chUrl,'b',esc(c.character))}${hasVA?nm(vaUrl,'span',lg('JP')+esc(c.va),'val'):''}${hasEN?nm(enUrl,'span',lg('EN')+esc(enName),'val ven-n'):''}</div>`};
function rowHTML(t,i){return `<section class="row" data-i="${i}" aria-label="${esc(t.title)}">${rowInner(t)}</section>`}
function rowInner(t){const cast=t.cast||[],tags=[...t.genres,...t.tags];const pal=t.art.palette;
  return `
   <div class="hero" data-yt="${trailerYT(t)||''}" style="--a:${pal[1]};--b:${pal[2]}"><img class="still" src="${ART[t.id].hero}" alt="" loading="lazy"><span class="fmt">${t.format==='movie'?'Feature film':t.format==='ova'?'OVA':'TV series'}</span>
    <div class="ctl" hidden><button data-h="mute" aria-label="Unmute trailer"><svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="#fff"/><path class="mx" d="M16 9l5 6M21 9l-5 6"/></svg></button><button data-h="pause" aria-label="Pause trailer"><svg viewBox="0 0 24 24"><path class="pa" d="M9 6v12M15 6v12"/><path class="pl" d="M8 5.5l11 6.5-11 6.5z" fill="#fff"/></svg></button><button data-h="replay" aria-label="Replay trailer"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/></svg></button></div></div>
   <h2>${esc(t.title)}</h2>${t.titleJa?`<p class="ja" lang="ja">${esc(t.titleJa)}</p>`:''}
   <div class="fline"><dl class="facts"><div><dt>Year</dt><dd>${t.year}</dd></div><div><dt>${t.format==='movie'?'Runtime':'Episodes'}</dt><dd>${fmtLen(t)}</dd></div>${t.seasons>1?`<div><dt>Seasons</dt><dd>${t.seasons}</dd></div>`:''}${t.audio&&t.audio.length?`<div><dt>Audio</dt><dd>${t.audio.map(a=>a==='sub'?'Subbed':'Dubbed').join(', ')}</dd></div>`:''}${rating(t)?`<div class="rt"><dt>Rated</dt><dd><span class="rbadge">${esc(rating(t))}</span></dd></div>`:''}${(t.cast||[]).some(p=>p&&p.dub)?'<div class="dubw"><dt>Audio</dt><dd><span class="chip dubd" title="English dub available">Dubbed</span></dd></div>':''}</dl><button class="btn seenb" data-act="seen" aria-pressed="${seen.includes(t.id)}">${seen.includes(t.id)?'Seen it ✓':'Seen it'}</button><button class="btn seenb wantb" data-act="want" aria-pressed="${want.includes(t.id)}">${want.includes(t.id)?'Want to watch ✓':'Want to watch'}</button></div>
   <p class="syn">${esc(t.synopsis)}</p>
   ${studiosHTML(t)}
   ${cast.length?`<h3>Cast</h3><div class="hs castwrap" role="region" aria-label="Cast, scrolls sideways" tabindex="0"><div class="hsi cast">${cast.map(castCard(pal)).join('')}</div></div>`:''}
   <h3>Genres and tags</h3><div class="chips tagz">${tags.map(g=>`<button type="button" class="chip" data-tag="${esc(g)}"${t.genres.includes(g)?' data-genre=""':''} aria-pressed="false">${esc(g)}</button>`).join('')}</div><div class="likebar off"><div><button type="button" class="btn pri likego">Show me more like this 1 thing</button><button type="button" class="btn likeclr">Clear</button></div></div>
   ${watchHTML(t)}
   <h3>More like this</h3>
   <div class="mlt"><div class="hs mltrow" role="region" aria-label="More like this, scrolls sideways" tabindex="0"><div class="hsi tapes">${similar(t).map((x,k)=>spineTape(x,k)).join('')}</div></div></div>`}
/* the age rating, from the catalog when the data script has one (TV-14, TV-MA, PG-13...); nothing shows without one */
const rating=t=>{const r=t&&(t.rating||t.certification);return typeof r==='string'&&/^[A-Za-z0-9+\- ]{1,8}$/.test(r.trim())?r.trim():''};
/* a "More like this" tape standing spine out (Eli, Dec 17 call): the spine is drawn like the 3D tape's sleeve spine (palette,
   a strip of banner art, the red rule, the title in League Spartan, the count window in the cyan VCR readout), at a real
   VHS spine's shape, about 1 wide to 7.5 tall. Hover or focus turns the whole tape in 3D to show its cover. */
function spineTape(x,k){const sc=spineCount(x);   /* only shows with 2+ seasons carry a count (Eli, Dec 18) */
  return `<button class="tape" data-id="${x.id}" style="--a:${x.art.palette[1]};--b:${x.art.palette[2]}"><span class="box"><span class="spn" aria-hidden="true"><span class="sa"><img src="${ART[x.id].hero}" alt="" loading="lazy" onerror="this.remove()"></span><span class="sd"></span><span class="sr"></span><b${sc?'':' class="full"'}>${esc(x.title)}</b>${sc?`<span class="sc" style="--lf:${Math.min(14,95/sc[1].length).toFixed(1)};--nf:${Math.min(62,140/sc[0].length).toFixed(1)}"><em>${esc(sc[1])}</em><i>${esc(sc[0])}</i></span>`:''}</span><span class="slv"><span class="peek"><i></i></span><img src="${ART[x.id].url}" alt="${esc(x.title)}" loading="lazy">${stHtml(x)}</span></span><span class="nm">${esc(x.title)}</span></button>`}
/* the spine title shrinks to fit its strip like the 3D spine's (down to 10px, then "…"); run once a row is on screen and again when the fonts land */
function spFit(root){root.querySelectorAll('.mlt .spn b').forEach(b=>{const w=b.parentNode.clientWidth;if(!w)return;let fs=Math.round(w*.5);
  do{b.style.fontSize=fs+'px';fs--}while(b.scrollHeight>b.clientHeight+1&&fs>=10)})}
/* More like this spines as pictures of the real sleeve's spine (Eli, Dec 17: the type and colours have to match the season
   stack beside it): spineShots paints and lights them the way the big tape is lit. Until a picture is in, and wherever
   WebGL fails, the page-drawn spine above stands in. --sp-r carries the sleeve's real spine shape to the CSS. */
const SPINE={};let spines=null;
function spineTiles(root){if(!root||CONFIG.spineShots3d===false||!use3dTape())return;
  try{if(!spines){spines=spineShots(CONFIG.vhsBase||'vhs/',CONFIG.vhsSleeve,cssv);spines.ready.then(r=>document.documentElement.style.setProperty('--sp-r',r.toFixed(4))).catch(()=>{})}}catch(e){CONFIG.spineShots3d=false;return}
  const put=(id,u)=>document.querySelectorAll(`.mlt .tape[data-id="${id}"] .spn`).forEach(sp=>{let im=sp.querySelector('img.sp3');if(!im){im=document.createElement('img');im.className='sp3';im.alt='';sp.append(im)}im.src=u});
  root.querySelectorAll('.mlt button.tape').forEach(b=>{const t=byId[b.dataset.id];if(!t)return;const S=SPINE[t.id];if(S){if(S.url)put(t.id,S.url);return}
    const me=SPINE[t.id]={url:null},url=REAL&&(t.art.banner||t.art.cover);
    (url?realImg(url).catch(()=>drawCover(t,900,420,false)):Promise.resolve(drawCover(t,900,420,false))).then(art=>spines.shot(t,art))
      .then(u=>{me.url=u;put(t.id,u)}).catch(e=>{CONFIG.spineShots3d=false;console.warn('More like this keeps the drawn spines:',e.message)})})}
/* prev/next arrows with a peek (Eli, Dec 17, picked "Card drops under the arrow"): hovering an arrow, tabbing to it or
   stepping with the arrow keys drops a small card under it with the tape you'd switch to: number, cover and title */
/* a side-scroll row fades out on the side that has more to see */
function hsEdge(h){const m=h.scrollWidth-h.clientWidth;h.classList.toggle('more-l',h.scrollLeft>2);h.classList.toggle('more-r',m>2&&h.scrollLeft<m-2)}
const navPk=(d,lab,path)=>`<span class="navpk" data-pk="${d}"><button class="icon-btn" data-nav="${d}" aria-label="${lab}"><svg viewBox="0 0 24 24"><path d="${path}"/></svg></button><span class="pkcard" aria-hidden="true"><img alt=""><span class="pkt"><b></b><span></span></span></span></span>`;
/* the tape's two keys, VCR style, at the bottom of its column (Eli, Dec 18: "icon only and at the bottom of that column... No
   words"). Flip turns the sleeve to its other face; Eject slides the cassette out and back. Each says what it does in its
   tooltip and to a screen reader only, and is dimmed when it has nowhere to go (Eject while the back is showing) */
const VKEYS=`<div class="vkeys" role="group" aria-label="Tape controls"><button type="button" class="vkey" data-vk="flip" aria-label="Turn the tape around" title="Turn the tape around" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3.5" width="6" height="15" rx="1"/><path d="M6.5 10.6C4.3 11.1 3 11.9 3 12.8c0 1.8 4 3.2 9 3.2s9-1.4 9-3.2c0-.9-1.3-1.7-3.5-2.2"/><path d="M15.4 9.2l2.1 1.4-1.4 2.1"/></svg></button><button type="button" class="vkey" data-vk="eject" aria-label="Eject the tape" title="Eject the tape" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M12 5l7 8H5z"/><rect class="fill" x="5" y="16" width="14" height="3" rx=".5"/></svg></button></div>`;
function vkeys(el,k){const f=el.querySelector('[data-vk=flip]'),e=el.querySelector('[data-vk=eject]');if(!f||!e)return;
  f.disabled=!k.flip;const fl=k.back?'Turn the tape to the front':'Turn the tape around';f.setAttribute('aria-label',fl);f.title=fl;
  e.disabled=!k.eject;e.setAttribute('aria-pressed',String(!!k.out));const el2=k.out?'Put the tape back in':'Eject the tape';e.setAttribute('aria-label',el2);e.title=el2}
function vkeysWire(el,L){el.querySelector('[data-vk=flip]').onclick=()=>L.stg.flip();el.querySelector('[data-vk=eject]').onclick=()=>L.stg.eject()}
function openDetail(list,i,fromImg,flyFrom){
  /* the details page holds the clicked tape and the 48 around it, not the whole gallery (Dec 17: ~690 rows froze it);
     the counter still counts across the whole list */
  let off=0;const total=list.length;if(total>49){off=Math.max(0,Math.min(i-24,total-49));list=list.slice(off,off+49);i-=off}
  const F=flyFrom&&flyOK()?flyForward(flyFrom,list[i]):null;  /* measure the shelf tape before the shelf moves back */
  const el=document.createElement('div');el.className='layer';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Tape details');
  el.innerHTML=`<div class="scrim"></div><div class="dwrap"><div class="dbg" aria-hidden="true"><img alt=""><img alt=""></div><div class="dbar"><span class="ct"></span>
   ${navPk(-1,'Previous tape','M15 6l-6 6 6 6')}${navPk(1,'Next tape','M9 6l6 6-6 6')}
   <button class="icon-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg><span>Close</span></button></div>
   <div class="dscroll"><div class="dgrid"><div class="pin"><div class="stage"><div class="pile" aria-hidden="true"></div></div><div class="ptitle"></div><div class="pseasons" hidden></div><div class="tip">Click the tape to slide it in or out. Arrow keys step through.</div>${VKEYS}</div><div class="rows">${list.map((t,k)=>`<section class="row" data-i="${k}" aria-label="${esc(t.title)}"></section>`).join('')}</div></div></div></div>`;
  $('#layers').append(el);
  const L={el,list,active:i,pending:i,last:0,from:fromImg,scroll:el.querySelector('.dscroll'),stage:el.querySelector('.stage'),pin:el.querySelector('.pin'),rows:[...el.querySelectorAll('.row')]};
  L.fly=F;if(F)L.stage.classList.add('landing');stack.push(L);depths();
  L.stg=tapeStageAuto(L.stage,k=>vkeys(el,k));vkeysWire(el,L);L.hero=heroCtl(on=>L.stg.spin(on));
  L.setUI=k=>{const t=list[k];el.querySelector('.ct').textContent=`${String(k+1+off).padStart(2,'0')} / ${String(total).padStart(2,'0')}`;el.querySelector('.ptitle').textContent=t.title;L.peekFill(k)};
  const pad2=n=>String(n).padStart(2,'0');
  L.peekFill=k=>el.querySelectorAll('.navpk').forEach(p=>{const d=+p.dataset.pk,j=k+d,t=list[j],b=p.querySelector('button'),nm=d<0?'Previous':'Next';
    p.classList.toggle('none',!t);b.disabled=!t;if(!t){b.setAttribute('aria-label',nm+' tape');return}
    const im=p.querySelector('img');if(im.dataset.id!==t.id){im.dataset.id=t.id;im.src=ART[t.id].url}
    p.querySelector('.pkt b').textContent=`${d<0?'PREV':'NEXT'} · ${pad2(j+1)} / ${pad2(list.length)}`;p.querySelector('.pkt span').textContent=t.title;b.setAttribute('aria-label',`${nm} tape: ${t.title}`)});
  /* an arrow key shows the same peek for a moment */
  L.peek=d=>{const p=el.querySelector(`.navpk[data-pk="${d}"]`);if(!p)return;el.querySelectorAll('.navpk.kb').forEach(x=>x!==p&&x.classList.remove('kb'));p.classList.add('kb');clearTimeout(L.pkt);L.pkt=setTimeout(()=>p.classList.remove('kb'),ms('--peek-hold',1100))};
  L.pile=pileCtl(el.querySelector('.pile'),el.querySelector('.pseasons'),()=>L.stg.pile3d());
  /* background texture: crossfade between two copies of the hero image */
  L.bg=t=>{const im=el.querySelectorAll('.dbg img'),on=el.querySelector('.dbg img.on');if(on&&on.dataset.id===t.id)return;const nx=on===im[0]?im[1]:im[0];nx.dataset.id=t.id;nx.src=ART[t.id].hero;if(on)on.classList.remove('on');nx.classList.add('on')};
  /* the details page is built in steps so the fly-forward has the frames to itself (Eli, Dec 17 call: "left hand, right hand"):
     the clicked show's row first, the rest after the tape lands, a few at a time in idle moments; the trailer, the blurred
     background, More like this and the season stack also wait for the landing */
  L.filled=new Set();L.live=false;L.mq=[];
  L.fill=k=>{if(k<0||k>=list.length||L.filled.has(k))return false;L.filled.add(k);const r=L.rows[k];r.innerHTML=rowInner(list[k]);L.wire(r,k);return true};
  /* rows filled above the one in view would push it down: keep it where it is */
  L.fillKeep=ks=>{const a=L.rows[L.active],y0=a.getBoundingClientRect().top;let up=false,any=false;
    ks.forEach(k=>{if(L.fill(k)){any=true;if(k<L.active)up=true}});
    if(up){const d=a.getBoundingClientRect().top-y0;if(d){L.scroll.scrollTop+=d}}
    if(any)L.fit();return any};
  L.activate=(k,dir,o={})=>{L.fillKeep([k]);const t=list[k];L.setUI(k);
    const late=()=>{if(!el.isConnected||L.active!==k)return;L.pile.show(t,o);L.bg(t);L.hero.start(L.rows[k])};
    L.stg.show(t,dir,o);if(o.gate)o.gate.then(late);else late()};
  /* side-scroll rows (cast, where to watch; Eli, Dec 17: "just side swipe and see it"): each starts at the content's left
     edge and, only when it has more than fits, runs on to the panel's right edge, with the fade on the side that has more */
  /* the far edge is the panel's visible right edge (inside its scrollbar). Each row's box reaches it too, because the
     row's own top fade (.row.fd mask) clips anything past the row's edge, which cut Cast off hard (Eli, Dec 17 call) */
  L.fit=()=>{const ds=L.scroll||el.querySelector('.dscroll'),edge=ds.getBoundingClientRect().left+ds.clientWidth,
      rows=[...el.querySelectorAll('.rows>.row')],hs=[...el.querySelectorAll('.row .hs')];   /* all reads, then all writes */
    rows.forEach(r=>{r.style.marginRight='';r.style.paddingRight=''});hs.forEach(h=>h.style.marginRight='');
    const rr=rows.map(r=>[r,Math.max(0,Math.round(edge-r.getBoundingClientRect().right))]);
    hs.map(h=>[h,Math.max(0,Math.round(edge-h.getBoundingClientRect().right)),h.querySelector('.hsi').scrollWidth>h.clientWidth+1])
      .forEach(([h,room,over])=>{h.classList.toggle('over',over);h.style.marginRight=over?-room+'px':''});
    rr.forEach(([r,room])=>{if(room){r.style.marginRight=-room+'px';r.style.paddingRight=room+'px'}});hs.forEach(hsEdge)};
  /* a row's fade follows its content as pictures and fonts land (Eli, Dec 17: Cast cut off hard on the right) */
  L.hro=typeof ResizeObserver!=='undefined'?new ResizeObserver(es=>es.forEach(e=>{const h=e.target.closest('.hs');if(h)hsEdge(h)})):null;
  /* every step lands the hero (or its trailer) just under the header divider, so the details start right below it (Eli, Dec 16) */
  L.heroY=k=>{const h=L.rows[k].querySelector('.hero')||L.rows[k],y=h.getBoundingClientRect().top-L.scroll.getBoundingClientRect().top+L.scroll.scrollTop;
    return Math.max(0,Math.round(y-(innerWidth<=760&&k?128:0)-(CONFIG.heroGap??12)))};
  L.go=(k,o={})=>{k=Math.max(0,Math.min(list.length-1,k));const dir=k>=L.active?1:-1;L.fillKeep([k-1,k,k+1]);L.active=L.pending=k;L.lock=true;clearTimeout(L.lt);
    L.scroll.scrollTo({top:L.heroY(k),behavior:o.instant||!MOTION?'auto':'smooth'});
    L.lt=setTimeout(()=>L.lock=false,o.instant?60:700);L.activate(k,dir,{instant:o.instant})};
  L.step=d=>{const now=performance.now(),mash=now-L.last<CONFIG.mashMs;L.last=now;L.pending=Math.max(0,Math.min(list.length-1,(mash?L.pending:L.active)+d));
    if(mash){L.setUI(L.pending);clearTimeout(L.mt);L.mt=setTimeout(()=>L.go(L.pending,{instant:true}),140)}else L.go(L.pending)};
  L.scroll.addEventListener('scroll',()=>{if(innerWidth<=760)L.pin.classList.toggle('shrunk',L.scroll.scrollTop>40);if(L.lock)return;
    const y=L.scroll.scrollTop+(innerWidth<=760?128:0)+L.scroll.clientHeight*.3;let k=0;L.rows.forEach((r,j)=>{if(r.offsetTop<=y)k=j});if(k!==L.active){const dir=k>L.active?1:-1;L.active=L.pending=k;L.activate(k,dir)}},{passive:true});
  el.querySelector('[data-close]').onclick=()=>closeTop(false);
  el.querySelector('.scrim').onclick=()=>closeTop(true);
  el.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>L.step(+b.dataset.nav));
  L.wire=(row,k)=>{const t=list[k];L.hero.wire(row);
    row.querySelectorAll('.hs').forEach(h=>{h.addEventListener('scroll',()=>hsEdge(h),{passive:true});if(L.hro){L.hro.observe(h);L.hro.observe(h.querySelector('.hsi'))}});
    row.querySelector('[data-act=seen]').onclick=e=>{const b=e.currentTarget;seen=seen.includes(t.id)?seen.filter(x=>x!==t.id):[...seen,t.id];store.set('seen',seen);const on=seen.includes(t.id);b.setAttribute('aria-pressed',on);b.textContent=on?'Seen it ✓':'Seen it';renderGrid(false)};
    row.querySelector('[data-act=want]').onclick=e=>{const b=e.currentTarget;want=want.includes(t.id)?want.filter(x=>x!==t.id):[...want,t.id];store.set('want',want);const on=want.includes(t.id);b.setAttribute('aria-pressed',on);b.textContent=on?'Want to watch ✓':'Want to watch';if(F.onlyWant)computeList();renderGrid(false)};
    row.querySelectorAll('.mlt').forEach(box=>{   /* More like this, and the not-streaming row's tapes */
    box.querySelectorAll('.tape').forEach(b=>b.onclick=()=>{const x=byId[b.dataset.id];openDetail([x,...similar(x)],0,b.querySelector('.slv img'),b)});  /* flies and spins like a shelf tape (Eli, Dec 16) */
    if(!L.io){sleeveTiles(box);spineTiles(box);spFit(box)}else if(L.live)L.io.observe(box);else L.mq.push(box)})};
  L.ro=new ResizeObserver(()=>{L.stg.resize();L.fit();clearTimeout(L.rpt);L.rpt=setTimeout(()=>{const b=el.querySelector('.dbar');b.classList.add('rp');requestAnimationFrame(()=>b.classList.remove('rp'))},120)});L.ro.observe(L.scroll);L.ro.observe(L.stage);L.ro.observe(el.querySelector('.dbar'));
  /* More like this is always open now: draw each row's tapes (3D covers, spine titles) once it comes near the screen */
  L.io=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting)return;L.io.unobserve(e.target);sleeveTiles(e.target);spineTiles(e.target);spFit(e.target);requestAnimationFrame(L.fit)}),{root:L.scroll,rootMargin:'600px 0px'}):null;
  /* first the clicked show; without an IntersectionObserver (tests) every row is built at once, as before */
  if(L.io)L.fill(i);else list.forEach((_,k)=>L.fill(k));
  const idle=window.requestIdleCallback?f=>requestIdleCallback(f,{timeout:400}):f=>setTimeout(f,50);
  L.pump=()=>{if(!el.isConnected)return;if(L.lock)return setTimeout(L.pump,150);
    const ks=[];for(let k=L.active+1;k<list.length&&ks.length<3;k++)if(!L.filled.has(k))ks.push(k);
    if(!ks.length)for(let k=L.active-1;k>=0&&ks.length<3;k--)if(!L.filled.has(k))ks.push(k);
    if(!ks.length)return;L.fillKeep(ks);idle(L.pump)};
  L.goLive=()=>{if(L.live||!el.isConnected)return;L.live=true;if(L.io){L.mq.forEach(m=>L.io.observe(m));L.mq=[]}
    if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>el.isConnected&&spFit(el));idle(L.pump)};
  /* the info dissolves as it scrolls off the top (Eli, Dec 17 call: "start to fade out that info section"), but only near
     the end of a show (Eli, later on the call: "a hard crop when it goes through", the fade only "near the bottom"): while more
     than --scroll-fade-near px of the show is left on screen the top edge is a hard crop; past that the fade band grows in,
     up to --scroll-fade px (both in Tune). A row resting with its trailer under the header never fades. */
  L.fade=()=>{const F=parseFloat(getComputedStyle(L.scroll).getPropertyValue('--scroll-fade'))||0,st=L.scroll.scrollTop,top=L.scroll.getBoundingClientRect().top;
    L.rows.forEach((r,k)=>{const b=r.getBoundingClientRect(),fy=top-b.top;
      if(!F||fy<=0||b.bottom<=top){if(r.classList.contains('fd')){r.classList.remove('fd');r.style.removeProperty('--fy');r.style.removeProperty('--fb')}return}
      const rest=L.heroY(k)-(b.top-top+st),near=parseFloat(getComputedStyle(L.scroll).getPropertyValue('--scroll-fade-near'))||0,left=b.bottom-top,
        band=F*Math.min(Math.max(0,Math.min(1,(fy-rest)/F)),near>0?Math.max(0,Math.min(1,1-left/near)):1);
      r.classList.add('fd');r.style.setProperty('--fy',fy.toFixed(1)+'px');r.style.setProperty('--fb',band.toFixed(1)+'px')});
    L.fadeIn2()};
  /* each piece of a show (title, info, cast, studios, where to watch, more like this) fades in once as it comes up from the
     bottom edge: clear at the edge, solid after --scroll-fade-in px of scroll (Tune), then it stays solid for good
     (Eli, Dec 17: "that fade effect should disappear after a certain amount of scroll for the piece that's coming in") */
  L.fadeIn2=()=>{const FI=parseFloat(getComputedStyle(L.scroll).getPropertyValue('--scroll-fade-in'))||0,bot=L.scroll.getBoundingClientRect().top+L.scroll.clientHeight;
    L.rows.forEach(r=>{const rb=r.getBoundingClientRect();if(rb.top>=bot||rb.bottom<=bot-L.scroll.clientHeight)return;for(const c of r.children){if(c.dataset.in)continue;
      const got=bot-c.getBoundingClientRect().top,o=FI>0?Math.max(0,Math.min(1,got/FI)):1;
      if(o>=1){c.dataset.in='1';c.style.removeProperty('opacity');continue}
      const v=o.toFixed(3);if(c.style.opacity!==v)c.style.opacity=v}})};
  L.scroll.addEventListener('scroll',()=>{if(!L.fq)L.fq=requestAnimationFrame(()=>{L.fq=0;L.fade()})},{passive:true});
  L.setUI(i);
  /* the "click the tape" hint shows once, on the first visit, then never again (Eli, Dec 17 call) */
  {const tip=el.querySelector('.tip');if(store.get('tipSeen'))tip.remove();else{store.set('tipSeen',true);
    const off=()=>{tip.classList.remove('show');el.removeEventListener('pointerdown',off,true);el.removeEventListener('keydown',off,true)};
    setTimeout(()=>tip.isConnected&&tip.classList.add('show'),F?1400:400);setTimeout(off,F?7000:6000);el.addEventListener('pointerdown',off,true);el.addEventListener('keydown',off,true)}}
  requestAnimationFrame(()=>{L.scroll.scrollTop=L.heroY(i);L.lock=true;setTimeout(()=>L.lock=false,300);L.fit();if(F)F.landed.then(()=>setTimeout(L.goLive,80));setTimeout(L.goLive,F?3200:60);if(F){F.attach({stage:L.stage,wrap:el.querySelector('.dwrap'),stg:L.stg,fadeIn:d=>L.fadeIn&&L.fadeIn(d)});L.activate(i,1,{gate:F.landed,onRest:F.rest})}else L.activate(i,1)});
  if(MOTION){const dw=el.querySelector('.dwrap'),inner=el.querySelectorAll('.dwrap>.dbar,.dwrap>.dscroll'),scrim=el.querySelector('.scrim');
    /* the panel's tint and the blur behind it ease up together (no opacity on the panel, which made the blur switch on at the end).
       With a fly-forward the page waits hidden and fades in over the flight itself (the flight calls L.fadeIn when the tape lifts
       off), so the tape and the page arrive together. */
    const fadeIn=(d=.8)=>{if(L.faded)return;L.faded=true;
      gsap.fromTo(dw,{'--dw-a':0,'--dw-blur':'0px'},{'--dw-a':1,'--dw-blur':'6px',duration:d,ease:'power2.out',clearProps:'--dw-a,--dw-blur'});
      gsap.fromTo(inner,{opacity:0,y:F?0:30},{opacity:1,y:0,duration:F?d*.85:.45,delay:F?d*.15:0,ease:'power2.out',clearProps:'opacity,transform'});
      gsap.fromTo(scrim,{opacity:0},{opacity:1,duration:F?d:.6,clearProps:'opacity'})};
    L.fadeIn=fadeIn;
    if(F){gsap.set(dw,{'--dw-a':0,'--dw-blur':'0px'});gsap.set(inner,{opacity:0});gsap.set(scrim,{opacity:0});setTimeout(()=>fadeIn(),2500)}  /* the safety net if the flight never starts */
    else fadeIn()}
  el.querySelector('[data-close]').focus({preventScroll:true});
}
function closeTop(gentle){const L=stack.pop();if(!L)return;sfx('tick');const dur=gentle?.7:.35;
  depths();if(L.fly)L.fly.abort();L.hero.stop();L.ro.disconnect();if(L.io)L.io.disconnect();
  const done=()=>{L.el.remove();if(L.from&&document.contains(L.from))L.from.closest('button').focus({preventScroll:true})};
  if(MOTION)gsap.to(L.el,{opacity:0,scale:gentle?.96:.98,duration:dur,ease:gentle?'power1.inOut':'power2.in',onComplete:done});else done()}

/* ---------- global wiring ---------- */
const pop=b=>{b.classList.remove('pop');void b.offsetWidth;b.classList.add('pop')};
function setLights(on){document.body.classList.toggle('lights-on',on);document.body.classList.toggle('lights-off',!on);dispatchEvent(new Event('ar-tune'));const b=$('#lightsBtn');b.setAttribute('aria-pressed',on);b.setAttribute('aria-label',on?'Turn the lights off':'Turn the lights on');store.set('lights',on);wall.fog()}
function setSound(on){soundOn=on;store.set('sound2',on);const b=$('#soundBtn');b.setAttribute('aria-pressed',on);b.setAttribute('aria-label',on?'Turn sound off':'Turn sound on')}
/* rocker switch click, made in code (placeholder until real click files land in public/sfx/).
   Plays only with sound on; the sound switch still makes its own last click when it turns sound off. */
function swClick(on){try{AC=AC||new AudioContext();const c=AC;if(c.state==='suspended')c.resume();const t=c.currentTime+.005,vol=CONFIG.switchClickVolume??1;
  const burst=(t,dur,freq,q,gain)=>{const n=Math.ceil(c.sampleRate*dur),b=c.createBuffer(1,n,c.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,3);
    const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=b;f.type='bandpass';f.frequency.value=freq;f.Q.value=q;g.gain.value=gain*vol;s.connect(f);f.connect(g);g.connect(c.destination);s.start(t)};
  const thump=(t,freq,dur,gain)=>{const o=c.createOscillator(),g=c.createGain();o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(freq*.5,t+dur);
    g.gain.setValueAtTime(gain*vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+dur+.02)};
  burst(t,.012,1800,1.2,.5);thump(t,on?190:165,.05,.5);burst(t+.018,.02,on?2600:2300,2.5,.9)}catch(e){}}
$('#lightsBtn').onclick=()=>{const on=!document.body.classList.contains('lights-on');setLights(on);if(soundOn)swClick(on)};
$('#soundBtn').onclick=()=>{const was=soundOn;setSound(!soundOn);if(was||soundOn)swClick(soundOn)};
setSound(soundOn);
{const top=$('header.top'),setH=()=>document.documentElement.style.setProperty('--top-h',top.offsetHeight+'px');setH();if(window.ResizeObserver)new ResizeObserver(setH).observe(top)}
$('#q').addEventListener('focus',()=>document.body.classList.remove('point-search'));
/* more like this (Eli, Dec 18): on a details page, a tap turns a genre or tag chip on or off. With one or more on, a button
   shows under the chips, centred, with the count ("Show me more like this 1 thing"), and Clear turns them all off. The button
   closes the details and brings the gallery back with the tapes that share those picks, the most shared first. Clear on the
   gallery's heading ends it. */
const likeBar=w=>{const on=[...w.querySelectorAll('.tagz .chip[aria-pressed=true]')],bar=w.querySelector('.likebar');if(!bar)return;
  bar.classList.toggle('off',!on.length);const n=on.length;if(!n)return;bar.querySelector('.likego').textContent=`Show me more like ${n===1?'this':'these'} ${n} thing${n===1?'':'s'}`};
document.addEventListener('click',e=>{const t=e.target.closest&&e.target;if(!t)return;
  const c=t.closest('.tagz .chip[data-tag]'),w=t.closest('.row')||document;
  if(c){c.setAttribute('aria-pressed',c.getAttribute('aria-pressed')!=='true');sfx('tick');likeBar(w);return}
  if(t.closest('.likeclr')){w.querySelectorAll('.tagz .chip[aria-pressed=true]').forEach(x=>x.setAttribute('aria-pressed','false'));sfx('tick');likeBar(w);return}
  if(!t.closest('.likego'))return;
  const pk=[...w.querySelectorAll('.tagz .chip[aria-pressed=true]')].map(x=>x.dataset.tag);if(!pk.length)return;
  A.genres=pk.filter(g=>GENRES.includes(g));like=pk.filter(g=>!GENRES.includes(g));likeOn=true;
  sfx('tick');while(stack.length)closeTop(false);showAll=false;query='';$('#q').value='';
  if(!A.fork)A.fork='browse';store.set('answers',A);
  if(!$('#results').classList.contains('on'))wall.freeze();showResults(true)});
$('#likeEnd').onclick=()=>{like=[];likeOn=false;A.genres=[];store.set('answers',A);sfx('tick');renderRail();computeList();renderGrid(true)};
$('#home').onclick=()=>{while(stack.length)closeTop(false);query='';$('#q').value='';store.get('answers')?showWelcome():startQuiz()};
$('#searchForm').onsubmit=e=>{e.preventDefault();query=$('#q').value;if(!$('#results').classList.contains('on')){wall.freeze();showResults(true)}else{computeList();renderGrid(true)}};
$('#q').oninput=e=>{if($('#results').classList.contains('on')){query=e.target.value;computeList();renderGrid(false)}};
$('#skipQuiz').onclick=()=>{A={};wall.freeze();showResults(true)};
$('#sortBy')&&$('#sortBy').querySelectorAll('button').forEach(b=>b.onclick=()=>{if(sortBy===b.dataset.sort)return;sortBy=b.dataset.sort;store.set('sort',sortBy);computeList();renderGrid(false)});
$('#showAll').onclick=()=>{showAll=!showAll;computeList();renderGrid(true)};
$('#wResume').onclick=()=>{A=store.get('answers',{});wall.freeze();showResults(true)};
$('#wRetake').onclick=()=>startQuiz();
$('#wBrowse').onclick=()=>{A={};wall.freeze();showResults(true)};
$('#forget').onclick=()=>{store.clear();seen=[];want=[];F={services:[],audio:'any',hideSeen:false};startQuiz()};
function showWelcome(){const n=store.get('name');$('#wq').textContent=n?`Welcome back, ${n}.`:'Welcome back.';show('welcome');wall.thaw();if(MOTION)gsap.from('#welcome .card',{y:20,opacity:0,duration:.4})}
addEventListener('keydown',e=>{if(e.target.matches&&e.target.matches('input,select,textarea'))return;
  if(stack.length){const L=stack[stack.length-1];if(e.key==='Escape')closeTop(false);else if(e.key==='ArrowRight'||e.key==='ArrowDown'&&e.altKey){e.preventDefault();L.step(1);L.peek(1)}else if(e.key==='ArrowLeft'){e.preventDefault();L.step(-1);L.peek(-1)}return}
  const vis=$('.view.on');if(!vis)return;const n=+e.key;
  if(n>=1&&n<=9){const b=vis.querySelectorAll('.opt')[n-1];if(b){e.preventDefault();b.click()}}
  if(e.key==='Enter'&&vis.id==='quiz'&&$('#qNext')&&!$('#qNext').disabled&&!e.target.closest('button')){e.preventDefault();next()}});

/* ---------- intro: blank screen, sign in, pull chain, flicker, glide to the corner ---------- */
function intro(){return new Promise(res=>{const ov=$('#intro'),B=document.body;let tl=null,done=false;
  const end=()=>{if(done)return;done=true;if(tl)tl.kill();gsap.killTweensOf('#intro .isign');if(ov)ov.remove();
    const wasHidden=B.classList.contains('intro');B.classList.remove('intro','sign-hold');
    if(wasHidden){B.classList.add('intro-in');setTimeout(()=>B.classList.remove('intro-in'),ms('--intro-page-in',700)+60)}res()};
  const seen=store.get('introSeen',false);store.set('introSeen',true);
  if(!ov||!MOTION||(!CONFIG.introEveryVisit&&seen)){end();return}
  const sign=ov.querySelector('.isign'),chain=ov.querySelector('.ichain'),S=(n,d)=>ms(n,d)/1000,ch=S('--intro-chain',700),up=-innerHeight*1.1;
  ov.querySelector('.iskip').onclick=end;
  addEventListener('keydown',function k(e){if(e.key==='Escape'||e.key===' '||e.key==='Enter'){removeEventListener('keydown',k);end()}});
  function glide(){const a=sign.getBoundingClientRect(),b=$('#home').getBoundingClientRect(),k=a.height?b.height/a.height:.3;
    B.classList.remove('intro');B.classList.add('intro-in');ov.classList.add('out');
    gsap.to(sign,{x:'+='+((b.left+b.width/2)-(a.left+a.width/2)),y:'+='+((b.top+b.height/2)-(a.top+a.height/2)),scale:k,duration:S('--intro-glide',900),ease:'power3.inOut',
      onComplete:()=>{B.classList.remove('sign-hold');gsap.to(sign,{opacity:0,duration:.25,onComplete:end})}})}
  gsap.set(chain,{y:up});
  chain.onclick=()=>{if(!chain.classList.contains('wait'))return;chain.classList.remove('wait');tl&&tl.play()};
  tl=gsap.timeline()
    .fromTo(sign,{opacity:0,scale:.86,y:30},{opacity:1,scale:1,y:0,duration:S('--intro-sign-in',900),ease:'power3.out'},S('--intro-blank',450))
    .to(chain,{y:0,duration:ch*.45,ease:'power2.out'})
    /* waits here for a pull on the chain (or Skip): no going past without it (Eli, Dec 17 call) */
    .addPause('+=0',()=>{chain.classList.add('wait')})
    .to(chain,{y:28,duration:ch*.25,ease:'power2.in',onComplete:playClick})
    .to(chain,{y:0,duration:ch*.3,ease:'back.out(3)'})
    .add(()=>sign.classList.add('lit'))
    .to(chain,{y:up,duration:.5,ease:'power2.in'},'+=.3')
    .add(glide,'+='+Math.max(.1,S('--intro-flicker',1200)-.8));
})}

/* ---------- tuning panel: dev and preview builds only (never in the live site) ----------
   Cassette rest position after it lands (X right, Y up, in sleeve widths and heights), the 3D tape's fade timing, and
   switches that turn off one part of the details page at a time, to find what makes the light jump. */
const TUNE=(()=>{try{const e=import.meta.env;return !!(e&&(e.DEV||e.VITE_TUNING==='1'))}catch(e){return false}})();
function tunePanel(){
  const root=document.documentElement.style,num=(k,d)=>{const v=cssv(k);if(!v)return d;const f=parseFloat(v);return isNaN(f)?d:v.endsWith('ms')?f:v.endsWith('s')?f*1000:f};  /* the built CSS writes 1700ms as 1.7s */
  /* [css var, label, min, max, step, default, section, unit] */
  const S=[['--tape-group-x','Move right',-1.5,1.5,.01,-.07,'Tape and cassette together'],['--tape-group-y','Move up',-1,1,.01,.2,'Tape and cassette together'],
    ['--cas-rest-x','Cassette X (right)',-.5,2,.01,.52,'Cassette after it lands'],['--cas-rest-y','Cassette Y (up)',-.4,.5,.01,.09,'Cassette after it lands'],
    ['--reveal-3d','Slide out (ms)',400,3000,10,1700,'Timing: try it with a click','ms'],['--tuck-3d','Slide back in (ms)',300,2500,10,900,'Timing: try it with a click','ms'],
    ['--row-space','Space between shows (px)',40,320,4,160,'Details page layout','px'],['--neon-exit','Title sign pushes back (ms)',300,5000,50,1600,'Title sign (reload to replay the exit)','ms'],['--day-backer-a','Lights on: fill behind the sign',0,1,.01,.55,'Title sign (reload to replay the exit)'],['--day-backer-w','Lights on: how far the fill reaches',1,10,.1,5,'Title sign (reload to replay the exit)'],['--hover-twist','Sleeve turn on hover (deg)',-30,30,1,-11,'Gallery hover','deg'],['--grid-shadow-day','Lights on: gallery tape shadow (0 = none)',0,1,.05,0,'Gallery hover'],['--mlt-wall-lean','More like this: how far the spines lean on the wall (deg)',0,20,.5,8.5,'Details page layout','deg'],['--mlt-shadow','More like this: soft shadow under each tape (0 = none)',0,1.5,.05,.6,'Details page layout'],['--tape-shadow-day','Lights on: big tape shadow strength',0,1.5,.05,.4,'Details page layout'],['--pile-shadow-day','Lights on: season stack shadow strength',0,1.5,.05,.4,'Details page layout'],['--pile-variety','Season stack: how different each tape looks (0 = all alike)',0,2,.05,1,'Details page layout'],['--pile-flips','Season stack: share of tapes lying upside down',0,1,.05,.4,'Details page layout'],['--va-peek','Cast: how far the voice actor card peeks out (px)',0,50,1,22,'Details page layout','px'],['--va-dim','Cast: voice actor card strength at rest (1 = full)',0,1,.05,.5,'Details page layout'],['--va-fan','Cast: voice actor card fan angle (deg)',0,20,.5,7,'Details page layout','deg'],['--studio-logo-max','Animated by: logo max width (px)',60,200,2,120,'Details page layout','px'],['--studio-min','Animated by: card min width (px)',160,300,4,200,'Details page layout','px'],['--studio-max','Animated by: card max width (px)',220,440,4,320,'Details page layout','px'],['--scroll-fade-in','Each piece fades in over this much scroll (px, 0 = off)',0,300,5,100,'Details page layout','px'],['--va-stack-x','Cast hover: how far right the actor stack sits (px)',64,90,1,72,'Details page layout','px'],['--va-stack-scale','Cast hover: actor card size in the stack',.5,1,.01,.85,'Details page layout',''],['--va-stack-up','Cast hover: how far the first actor card rises (px)',0,30,1,12,'Details page layout','px'],['--va-stack-gap','Cast hover: gap between stacked cards (px)',0,16,1,4,'Details page layout','px'],['--va-stack-tilt','Cast hover: how much each stacked card turns (deg)',0,15,.5,5,'Details page layout','deg'],['--cast-dim','Cast hover: neighbors dim to (1 = no dim)',.3,1,.05,.6,'Details page layout'],['--bg-max','Blurred hero behind the page: strongest opacity',0,1,.01,.6,'Details page layout'],['--bg-blur','Blurred hero: blur (px)',0,120,1,50,'Details page layout','px'],['--bg-from','Blurred hero: fade starts (bottom left, %)',0,100,1,10,'Details page layout','%'],['--bg-to','Blurred hero: full strength by (top right, %)',0,100,1,90,'Details page layout','%'],['--scroll-fade','Info fades out over this distance as it scrolls off the top (px)',0,500,10,250,'Details page layout','px'],['--scroll-fade-near','Info: hard crop until only this much of the show is left, then fade (px)',0,1000,10,300,'Details page layout','px'],['--neon-exit-depth','How far back it goes',0,3,.05,1,'Title sign (reload to replay the exit)'],['--lockup-h','Top bar sign height (px)',12,64,1,28,'Title sign (reload to replay the exit)','px'],['--logo-h','Top bar bowl logo height (px)',24,96,1,48,'Title sign (reload to replay the exit)','px'],['--fly-ms','Flight from the shelf (ms)',400,2500,10,1000,'Timing: try it with a click','ms'],
    ['--spin-deg-per-px','Turn per pixel dragged (deg)',.1,1.5,.05,.5,'Spin the tape (drag the big tape)'],['--spin-stiffness','Spring strength',20,300,5,90,'Spin the tape (drag the big tape)'],['--spin-damping','Damping (1 = no bounce)',.2,1.5,.05,.7,'Spin the tape (drag the big tape)'],['--spin-throw','Flick carry',0,3,.1,1.3,'Spin the tape (drag the big tape)'],['--spin-tilt-max','Up and down lean (deg)',0,30,1,20,'Spin the tape (drag the big tape)'],['--spin-rest-side','Let go: 0 = back to the front, 1 = nearer face',0,1,1,1,'Spin the tape (drag the big tape)'],['--fly-page-fade','Details page fade-in (ms)',200,3000,10,2000,'Timing: try it with a click','ms'],
    ['--t3d-exposure','Overall brightness',.4,1.8,.01,1.11,'Light and shading (changes live)'],['--t3d-key','Main light',0,3,.01,.47,'Light and shading (changes live)'],['--t3d-key-angle','Main light angle (deg)',-90,90,1,-20,'Light and shading (changes live)'],
    ['--t3d-rim','Warm edge light',0,2.5,.01,0,'Light and shading (changes live)'],['--t3d-fill','Room light and reflections',0,2,.01,.57,'Light and shading (changes live)'],['--t3d-gloss','Plastic shine',0,1,.01,.09,'Light and shading (changes live)'],
    ['--tape-shadow','Shadow darkness',0,2.5,.01,1.5,'Light and shading (changes live)'],['--t3d-shadow-soft','Shadow softness',.5,4,.01,2.5,'Light and shading (changes live)']];
  const U=k=>(S.find(x=>x[0]===k)||[])[7]||'';
  const C=[['tune-no-spines','More like this as leaning spines (untick for covers)'],['tune-no-dwblur','Details panel blur'],['tune-no-dbg','Blurred hero background'],['tune-no-dim','Darken the page behind']];
  const theme={};S.forEach(([k,,,,,d])=>theme[k]=num(k,d));
  let saved={};try{saved=JSON.parse(localStorage.getItem('ar-tune')||'{}')||{}}catch(e){}
  const val=k=>saved[k]!=null?saved[k]:theme[k];
  const apply=()=>{S.forEach(([k])=>{if(saved[k]!=null)root.setProperty(k,saved[k]+U(k));else root.removeProperty(k)});
    C.forEach(([c])=>document.body.classList.toggle(c,!!saved[c]));dispatchEvent(new Event('ar-tune'))};
  const btn=document.createElement('button');btn.className='tune-btn';btn.type='button';btn.textContent='Tune';btn.setAttribute('aria-expanded','false');
  const box=document.createElement('div');box.className='tune';box.hidden=true;box.setAttribute('role','dialog');box.setAttribute('aria-label','Tuning');
  /* sections fold (Eli, Dec 17: "it's hard to find anything"): one folding group per section, every slider kept, all closed
     at first, and which ones are open is remembered on this browser */
  const secs=[...new Set(S.map(r=>r[6]))],OPEN='ar-tune-open',CHK='Details page: untick to turn off';
  let open=[];try{open=JSON.parse(localStorage.getItem(OPEN)||'[]')||[]}catch(e){}
  const grp=(name,body)=>`<details class="tg" data-sec="${esc(name)}"${open.includes(name)?' open':''}><summary>${esc(name)}</summary>${body}</details>`;
  box.innerHTML=`<p class="th">Tuning <small>preview only</small></p>`+
    secs.map(sec=>grp(sec,S.filter(r=>r[6]===sec).map(([k,l,lo,hi,st])=>`<label><span>${l}<b data-v="${k}"></b></span><input type="range" data-k="${k}" min="${lo}" max="${hi}" step="${st}"></label>`).join(''))).join('')+
    grp(CHK,C.map(([c,l])=>`<label class="tc"><input type="checkbox" data-c="${c}"> ${l}</label>`).join(''))+
    `<div class="tb"><button type="button" data-a="copy">Copy values</button><button type="button" data-a="reset">Reset</button></div><textarea hidden readonly></textarea>`;
  const sync=()=>{box.querySelectorAll('input[data-k]').forEach(i=>{const k=i.dataset.k;i.value=val(k);box.querySelector(`b[data-v="${k}"]`).textContent=(+val(k)).toFixed(i.step<1?2:0)});
    box.querySelectorAll('input[data-c]').forEach(i=>i.checked=!saved[i.dataset.c])};
  const store_=()=>{try{localStorage.setItem('ar-tune',JSON.stringify(saved))}catch(_){}};
  box.addEventListener('input',e=>{const k=e.target.dataset.k;if(!k)return;saved[k]=+e.target.value;store_();apply();sync()});
  box.addEventListener('change',e=>{const c=e.target.dataset.c;if(!c)return;if(e.target.checked)delete saved[c];else saved[c]=1;store_();apply()});
  const lines=()=>S.map(([k,,,,st])=>`  ${k}: ${(+val(k)).toFixed(st<1?2:0)}${U(k)};`).join('\n')+
    C.filter(([c])=>saved[c]).map(([,l])=>`\n  /* off while testing: ${l} */`).join('');
  box.addEventListener('click',async e=>{const a=e.target.dataset&&e.target.dataset.a;if(!a)return;
    if(a==='reset'){saved={};store_();apply();sync();return}
    const txt=lines(),ta=box.querySelector('textarea'),b=e.target;
    try{await navigator.clipboard.writeText(txt);b.textContent='Copied'}catch(_){ta.hidden=false;ta.value=txt;ta.select();b.textContent='Select and copy below'}
    setTimeout(()=>{b.textContent='Copy values'},1800)});
  box.addEventListener('toggle',()=>{try{localStorage.setItem(OPEN,JSON.stringify([...box.querySelectorAll('details.tg[open]')].map(d=>d.dataset.sec)))}catch(_){}},true);
  const toggle=on=>{box.hidden=!on;btn.setAttribute('aria-expanded',String(on));if(on)sync()};
  btn.onclick=()=>toggle(box.hidden);
  document.body.append(btn,box);apply();sync()}

/* ---------- boot ---------- */
async function boot(){
  await Promise.race([Promise.all([document.fonts.load('800 40px Archivo'),document.fonts.load('20px VT323'),document.fonts.load('700 20px "League Spartan"'),document.fonts.load('40px Monoton')]),wait(2500)]).catch(()=>{});
  buildArt();if(!webglOK()){GL=false;document.body.classList.add('nogl')}else wall.init();
  setLights(store.get('lights',false));
  if(store.get('answers'))showWelcome();else startQuiz(!store.get('visited'));
  if(CONFIG.neonSign!==false&&GL)import('./neon/neonSign.js').then(m=>m.neonIntro()).catch(e=>{console.warn('Neon sign unavailable, using the text intro',e);intro()});else intro();
  if(TUNE)tunePanel();
  if(use3dTape())setTimeout(()=>preloadTape3D(CONFIG.vhsBase||'vhs/',CONFIG.vhsSleeve).catch(()=>{}),1500);
}

boot();
}
