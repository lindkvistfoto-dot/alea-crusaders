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
  // Changing shadowFilter invalidates every material shader in Pixi 3D.
  // Keep the original kernel and bound its *outer* sample by one pixel.
  const radius=view.shadowFilter==='pcf-high'?2:1;
  let compact=false,since,previous,qualifying=0;
  return (items,rect,normal,sample,now)=>{
    const candidate=normal/2;
    const pitch=projectedTexel(sun.shadow.bounds,items,rect,candidate);
    // Never allocate a smaller depth texture for a brief camera cut.
    // Require continuous eligible frames as well as elapsed time. Restore
    // full precision immediately, including for a new protected subject.
    if(!(pitch*radius<=(compact?1:.85))){
      compact=false;since=undefined;qualifying=0;
    }else if(!compact){
      if(since==null||now<previous||now-previous>150){since=now;qualifying=0;}
      qualifying++;
      compact=qualifying>=24&&now-since>=2000;
    }
    previous=now;
    const size=compact?candidate:normal;
    const quality=size===4096?'ultra':size===2048?'high':'medium';
    if(view.shadowQuality!==quality)view.shadowQuality=quality;
    if(sample)sample.sunTexelPx=pitch;
    return size;
  };
}
