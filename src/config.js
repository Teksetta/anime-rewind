// Tunables in one place: motion, blur, how many tapes, how fast. Change freely.
// Look-and-feel timings and sizes (intro, tape reveal, trailer, background) live in styles/theme.css.
export const CONFIG={pushBack:.92,blur:7,wallCount:68,wallTitles:60,swapEvery:.9,driftX:.32,driftY:.52,maxPicks:12,mashMs:260,
  // Sound file for the intro's pull chain. Drop it in public/sfx/. If it's missing, nothing happens.
  clickSound:'sfx/click.mp3',
  // Play the intro on every visit (true) or only the first time on this device (false).
  introEveryVisit:true,
  // "What did you love growing up?" pictures. Anime picks use the catalog cover when that title is in the data.
  // For the rest, put an image in public/img/grew/ and its path here, e.g. pixar:'img/grew/pixar.jpg'.
  // Empty means a drawn placeholder.
  // The selected tape in 3D, from the VHS model in public/vhs/ (vhs.glb plus textures in vhs/tex/).
  // vhs3d:false uses the flat drawn sleeve instead. vhsSleeve is the sleeve texture under each show's cover art;
  // swap in your own retro template here (same 2048 sheet layout as tex/slv_08.jpg).
  vhs3d:true, vhsBase:'vhs/', vhsSleeve:'tex/slv_08.jpg',
  // Shows with more than one season get a pile of extra tapes behind the selected one. This many tapes at most, in all.
  pileMax:5,
  grewImages:{pokemon:'',pixar:'',starwars:'',potter:'',scooby:'',rangers:'',sports:'',twilight:'',fairy:''}
};
