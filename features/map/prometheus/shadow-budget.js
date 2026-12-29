import {lensSun} from './shadow-lens.js';
import {mobileBoard} from './quality.js';
// The tactical view already supersamples the scene. Size the sun map from
// the actual render target, never from a device name or the CSS viewport.
// Keep a dead band on resize so a one-pixel change can't rebuild the atlas.
export function sunBudget(view,sun,profile,film=false){
  let size=0,last=-Infinity,previous;
  const poses=[];
  const tactical=!film&&!profile.camera2;
  const sizeLens=profile.camera2&&!profile.reference159?lensSun(view,sun):null;
  let normal=0;
  const mobile=mobileBoard(profile);
  const regularFilter=view.shadowFilter;
  // Retain the 158 invalidation rules for the comparison pass. The live
  // path gets both fit and depth decisions from a single shadowState scan.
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
  if(!film)sun.shadow.update='manual';
  return (now,items,rect,sample,state)=>{
    const edge=Math.max(rect.w,rect.h);
    const close=!!(rect.cam?.near||rect.cam?.face||rect.principals);
    const large=edge>(normal===4096?1344:1536)||!Number.isFinite(edge);
    const small=mobile&&rect.w>0&&rect.h>0&&edge<=(size===1024?1152:1080);
    normal=film||large||tactical&&close?4096:small?1024:2048;
    const next=sizeLens?sizeLens(items,rect,normal,sample,now):normal;
    if(!film&&!sizeLens&&next!==size){
      view.shadowQuality=next===4096?'ultra':next===1024?'medium':'high';
      // Pixi 3D 0.2 uses offsets of ±1 texel for pcf and ±2 for pcf-high.
      // Halving both keeps the outer samples at the same world distance.
      if(mobile)view.shadowFilter=next===1024?'pcf':regularFilter;
    }
    // Moving cameras, terrain cuts, arrivals and gestures need fresh
    // shadows immediately. At rest let only subtle idle motion wait one
    // 60 Hz frame. Use elapsed time so a slow GPU never skips a refresh.
    const dirty=tactical&&(state?state.dirty:changed(items,rect));
    const staticLayer=state?.frozen&&now>=last&&size===next;
    const refresh=!staticLayer&&(!tactical||close||dirty||size!==next||now<last||now-last>=32);
    if(film)sun.shadow.update=refresh?1:'manual';
    size=next;
    if(refresh){
      if(!film)sun.refreshShadows();
      last=now;
    }
    if(sample){sample.sunSize=size;sample.sunReuse=!refresh;}
  };
}
