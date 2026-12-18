// Tunables in one place: motion, blur, how many tapes, how fast. Change freely.
// Look-and-feel timings and sizes (intro, tape reveal, trailer, background) live in styles/theme.css.
export const CONFIG={pushBack:.92,blur:7,wallCount:68,wallTitles:60,swapEvery:.9,driftX:.32,driftY:.52,maxPicks:12,mashMs:260,
  // Sound file for the intro's pull chain. Drop it in public/sfx/. If it's missing, nothing happens.
  clickSound:'sfx/click.mp3',
  // Play the intro on every visit (true) or only the first time on this device (false).
  introEveryVisit:true,
  // The 3D neon sign for the intro and the logo (src/neon/). false = the original text sign and its CSS intro.
  neonSign:true,
  // The neon mark after REWIND: 'bowl' (the ramen bowl from Eli's Firefly reference: pink bowl, cyan steam and ◀◀, Dec 18) or 'arrows' (the original traced rewind arrows).
  signMark:'bowl',
  // The top-left logo once the sign docks: 'bowl' (the ramen bowl alone, sized by --logo-h in styles/theme.css; Eli, Dec 18) or 'lockup' (the bowl plus "Ramen REWIND" on one line).
  topLogo:'bowl',
  // The show's name under each tape in the gallery. false = the year line only, since the sleeve prints the title (Eli, Dec 18: "drop the titles"). true brings the names back.
  galleryTitles:false,
  soundOn:true,
  switchClickVolume:1,      /* rocker switch click volume (placeholder click made in code) */       // sound starts on; the Sound button turns it off and remembers the choice
  // "What did you love growing up?" pictures. Anime picks use the catalog cover when that title is in the data.
  // For the rest, put an image in public/img/grew/ and its path here, e.g. pixar:'img/grew/pixar.jpg'.
  // Empty means a drawn placeholder.
  // The selected tape in 3D, from the VHS model in public/vhs/ (vhs.glb plus textures in vhs/tex/).
  // vhs3d:false uses the flat drawn sleeve instead. vhsSleeve is the sleeve texture under each show's cover art;
  // swap in your own retro template here (same 2048 sheet layout as tex/slv_08.jpg).
  vhs3d:true, vhsBase:'vhs/', vhsSleeve:'tex/slv_08.jpg',
  // Shows with more than one season get a pile of extra tapes behind the selected one. This many tapes at most, in all.
  pileMax:5,
  // Click a tape on the shelf: it spins and flies toward you into the tape column (false = the details just open).
  // Timings are in styles/theme.css (--fly-*). People who ask their device for reduced motion never get the flight.
  flyForward:true,
  // Landing effect: a short see-through clip that plays over the tape when it lands (smoke burst, electric discharge, flame).
  // Empty means nothing plays. Put clips in public/fx/ and list them; one is picked at random each time. Each clip as two files:
  //   landingFx:[{webm:'fx/smoke-01.webm', hevc:'fx/smoke-01.mov'}, {webm:'fx/zap-03.webm', hevc:'fx/zap-03.mov'}]
  // webm = VP9 with alpha (Chrome, Firefox, Edge). hevc = HEVC with alpha (Safari). A browser without its file plays nothing.
  // See README, "Landing effect", for how to convert the clips.
  //   landingFxScale: clip height as a multiple of the tape's height. landingFxAnchor: 'center' or 'bottom' (flames and smoke rise from the base).
  landingFx:[], landingFxScale:1.6, landingFxAnchor:'center',
  // Gallery sleeve titles (option 4, Eli Dec 17): the full title sits on a dark fade at the foot of the cover art,
  // sized to fill a box a third of the sleeve tall, never below the floor in theme.css; past that it ends in "…" and hover shows the rest.
  // Each show gets one of these fonts, picked by its id, so it keeps the same one every visit. Load new ones in index.html too.
  sleeveTitleFonts:[{family:'Cinzel',weight:800,fallback:'serif'},{family:'Bungee',weight:400},{family:'Righteous',weight:400},
    {family:'Black Ops One',weight:400},{family:'Russo One',weight:400},{family:'Bebas Neue',weight:400}],
  sleeveTitles:true,
  grewImages:{pokemon:'',pixar:'',starwars:'',potter:'',scooby:'',rangers:'',sports:'',twilight:'',fairy:''}
};
