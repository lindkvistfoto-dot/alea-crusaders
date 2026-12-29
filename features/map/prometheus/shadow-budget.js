// The tactical view already supersamples the scene. Size the sun map from
// the actual render target, never from a device name or the CSS viewport.
// Keep a dead band on resize so a one-pixel change can't rebuild the atlas.
export function sunBudget(view,sun,profile){
  let size=0,last=-Infinity,previous;
  const poses=[];
  const tactical=!profile.camera2;
  const keys=['id','model','shown','x','y','dx','dy','angle','lift','scale','terrainY','kit','armed','held','preview'];
  function changed(items,rect){
    const c=rect.cam;
    const lens=[rect.room,rect.roomBounds,rect.cx,rect.cy,rect.r,rect.w,rect.h,rect.timeOfDay,
      rect.cameraTheme,c?.D,c?.mid,c?.s,c?.c,c?.tx,c?.tz,c?.fov,c?.k,c?.ortho];
    let dirty=!previous||lens.some((v,i)=>previous[i]!==v)||items.length!==poses.length;
    previous=lens;
    poses.length=items.length;
    for(let i=0;i<items.length;i++){
      const p=items[i],d=p.data,pose=poses[i]??={};
      if(p.active||p.moving||p.travel||p.gait||p.motion||p.cue||p.target||p.windup||
         p.incoming||p.brace||p.wound||p.t||d?.charge||d?.preparation||d?.gait||d?.walk||d?.motion)dirty=true;
      if(pose.armedData!==d?.armed||pose.mirror!==d?.mirror)dirty=true;
      pose.armedData=d?.armed;
      pose.mirror=d?.mirror;
      for(const key of keys){
        if(pose[key]!==p[key])dirty=true;
        pose[key]=p[key];
      }
    }
    return dirty;
  }
  sun.shadow.update='manual';
  return (now,items,rect,sample)=>{
    const edge=Math.max(rect.w,rect.h);
    const close=!!(rect.cam?.near||rect.cam?.face||rect.principals);
    const large=edge>(size===4096?1344:1536)||!Number.isFinite(edge);
    const next=large||tactical&&close?4096:2048;
    if(next!==size)view.shadowQuality=next===4096?'ultra':'high';
    // Moving cameras, terrain cuts, arrivals and gestures need fresh
    // shadows immediately. At rest let only subtle idle motion wait one
    // 60 Hz frame. Use elapsed time so a slow GPU never skips a refresh.
    const dirty=tactical&&changed(items,rect);
    const refresh=!tactical||close||dirty||size!==next||now<last||now-last>=32;
    size=next;
    if(refresh){
      sun.refreshShadows();
      last=now;
    }
    if(sample){sample.sunSize=size;sample.sunReuse=!refresh;}
  };
}
