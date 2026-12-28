// The composition stays in a 1080-unit square. The actual surface can be
// letterboxed, inside the encounter iframe, or magnified by pinch zoom.
export function pixelSizes(canvas,viewport){
  const rect=canvas.getBoundingClientRect();
  return sizes(Math.min(rect.width,rect.height),viewport);
}
function sizes(css,viewport){
  const pixels=css*(window.devicePixelRatio||1)*(viewport?.scale||1);
  // Quantize the demand so subpixel layout jitter never recreates buffers.
  const side=Math.max(0,Math.ceil(pixels/16)*16);
  return {
    labels:Math.min(2560,Math.max(1080,side)),
    motion:Math.min(1536,Math.max(1080,side)),
    face:Math.max(1728,2*side),
    rank:Math.max(2160,2*side)
  };
}

function currentViewport(){
  let viewport=window.visualViewport;
  // Only the top-level viewport reports pinch scale in a same-origin frame.
  try{viewport=window.top?.visualViewport||viewport}catch{ /* Cross-origin embed. */ }
  return viewport;
}

// Match combatPositionDiceLayer's board threshold and the 740px CSS square
// without mounting a stage, moving the public dice or measuring a hidden map.
export function openingSide(board){
  if(!board)return;
  const {width,height}=board.getBoundingClientRect();
  const side=Math.min(width,height,740);
  if(side>=80)return sizes(side,currentViewport()).motion;
}

export function observePixels(canvas,apply){
  const viewport=currentViewport();
  let timer,density;
  const refresh=()=>{
    clearTimeout(timer);
    apply(pixelSizes(canvas,viewport));
  };
  // Coalesce the resize stream of a single pinch. No animation loop at rest.
  const changed=()=>{
    clearTimeout(timer);
    timer=setTimeout(refresh,90);
  };
  function watchDensity(){
    density=window.matchMedia?.('(resolution: '+window.devicePixelRatio+'dppx)');
    density?.addEventListener('change',watchDensity,{once:true});
    changed();
  }
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(changed):null;
  observer?.observe(canvas);
  viewport?.addEventListener('resize',changed);
  window.addEventListener('resize',changed);
  watchDensity();
  refresh();
  return ()=>{
    clearTimeout(timer);
    observer?.disconnect();
    density?.removeEventListener('change',watchDensity);
    viewport?.removeEventListener('resize',changed);
    window.removeEventListener('resize',changed);
  };
}

// A full square at 2x a zoomed phone screen would allocate tens of millions
// of MSAA pixels. Only cover the resting dice, with room for their bevels.
// The area limit applies to the whole party, never once per combatant.
export function diceWindow(poses,side,edge){
  let left=1080,top=1080,right=0,bottom=0;
  if(poses)for(const {x,y,radius} of poses){
    // Bounding sphere radius of the T10 is 1.075 in model space.
    const pad=radius*1.08+3;
    left=Math.min(left,x-pad);top=Math.min(top,y-pad);
    right=Math.max(right,x+pad);bottom=Math.max(bottom,y+pad);
  }
  if(right<=left||bottom<=top){left=top=0;right=bottom=1080;}
  const w=right-left,h=bottom-top;
  const scale=Math.min(side/1080,edge/Math.max(w,h),Math.sqrt(4194304/(w*h)));
  const width=Math.max(1,Math.floor(w*scale)),height=Math.max(1,Math.floor(h*scale));
  // Match the exact pixel aspect ratio without shifting the optical center.
  const unitsPerPixel=Math.max(w/width,h/height);
  return {width,height,w:width*unitsPerPixel,h:height*unitsPerPixel,
    x:(left+right)/2-540,y:(top+bottom)/2-540};
}
