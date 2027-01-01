// Device independent presentation. The game specifies a CSS viewport, a
// renderer supplies its limits. Never size a frame from the actors' bounds.
export function outputSize(width,height,profile,{dpr=globalThis.devicePixelRatio,scale=0,limit}={}){
  const longest=Math.max(width,height);
  const ceiling=Number.isFinite(limit)&&limit>0?limit:Infinity;
  let density;
  if(profile.shadows==='ultra'){
    // Automatic Film preserves the previous supersampling on smaller
    // screens. Native pixels always win, even on an ultrawide or 5K screen.
    const native=Number.isFinite(dpr)&&dpr>0?dpr:1;
    // MAX keeps the same automatic supersampling even beyond the Film
    // budget. The user can also choose any explicit native multiplier.
    const reference=profile.astridMax?2.5:Math.min(2.5,3840/longest,Math.sqrt(8294400/(width*height)));
    density=Number.isFinite(scale)&&scale>0?native*scale:Math.max(native,reference);
  }else if(profile.viewportPixels){
    // Retain 2× supersampling up to the area budget. Beyond it prefer
    // native pixels up to Realism's normal density and device limits.
    const native=Number.isFinite(dpr)&&dpr>0?dpr:1;
    density=Math.min(2,profile.limit/longest,Math.max(native,Math.sqrt(profile.viewportPixels/(width*height))));
  }else{
    density=Math.min(profile.limit/longest,profile.shadows?2:profile.fps===30?1:1.5);
  }
  const ratio=Math.min(ceiling/longest,density);
  return {w:Math.max(1,Math.round(width*ratio)),h:Math.max(1,Math.round(height*ratio)),
    constrained:density>ratio};
}
