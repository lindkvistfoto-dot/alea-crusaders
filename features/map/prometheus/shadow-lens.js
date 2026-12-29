// Camera 2 has a separate atlas. A small preview can still be a very tight
// shot. Compare texels at the nearer subject, never just the canvas width.
// Pixi 3D 0.2 projects the fixed box onto the light's X/Y axes and adds 10%
// padding. Its diagonal bounds either span for every campaign sun angle.
function projectedTexel(bounds,items,rect,size){
  const {cam,principals,w,h,r,cx,cy}=rect;
  if(!bounds||!principals||items.length<principals||cam?.face!==false||cam.ortho||
      rect.backdrop?.inspect||rect.wound||rect.blade||rect.coin||
      !(w>0&&h>0&&r>0&&cam.D>0&&cam.F>0&&cam.ch>0&&cam.cw>0))return;
  const {min,max}=bounds;
  const span=1.1*Math.hypot(max.x-min.x,max.y-min.y,max.z-min.z);
  // Respect native pixels and any smaller drawing buffer. Supersampling
  // the colour pass is independent of the depth-map grid.
  const scale=Math.max(w/cam.cw,h/cam.ch);
  const dpr=globalThis.devicePixelRatio;
  const pixels=cam.F*(dpr>0?Math.min(dpr,scale):scale);
  let nearest=Infinity;
  for(let i=0;i<principals;i++){
    const p=items[i];
    if(!p.shown||p.background||p.distant||p.hitZone||p.cameraZone||
       !['astrid','guard','evalin','lyra'].includes(p.model))return;
    const x=(p.x+(p.dx||0)-cx)/r,z=(p.y+(p.dy||0)-cy)/r;
    const y=(p.lift||0)+(p.terrainY||0);
    // Allow head height and a step towards the lens. Avoid tier changes
    // on a disappearing subject or a camera passing through the figure.
    const depth=cam.D+(cam.mid-y)*cam.s-(x*cam.tx+z*cam.tz)*cam.c-
      (p.scale||1)*(1+Math.max(0,cam.s)*2.1);
    nearest=Math.min(nearest,depth);
  }
  const pitch=span*pixels/(size*nearest);
  if(pitch>0&&Number.isFinite(pitch))return pitch;
}

export function lensSun(view,sun){
  const filter=view.shadowFilter;
  let compact=false;
  return (items,rect,normal,sample)=>{
    const candidate=normal/2;
    const pitch=projectedTexel(sun.shadow.bounds,items,rect,candidate);
    // Keep an atlas through small framing changes. Exceeding one pixel
    // or entering a protected shot always restores the original this frame.
    compact=pitch<=(compact?1:.85);
    const size=compact?candidate:normal;
    const quality=size===4096?'ultra':size===2048?'high':'medium';
    if(view.shadowQuality!==quality)view.shadowQuality=quality;
    // Halve PCF's outer offset with the map to retain its world radius.
    const next=compact?'pcf':filter;
    if(view.shadowFilter!==next)view.shadowFilter=next;
    // Estimate for the proposed smaller grid, even when it was rejected.
    if(sample)sample.sunTexelPx=pitch;
    return size;
  };
}
