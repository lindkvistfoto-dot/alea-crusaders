import {blend} from './camera-transition.js';

// One unbroken, level orbit between a slow descent and the return to
// the viewer's live lens. Keep most of the sweep at constant velocity.
const approach=1350,orbit=10500;
export const openingMs=2*approach+orbit;
const ease=t=>t*t*(3-2*t);
function progress(t){
  const ramp=.12;
  if(t<=0)return 0;
  if(t>=1)return 1;
  if(t>1-ramp)return 1-progress(1-t);
  return (t<ramp?t*t/(2*ramp):t-ramp/2)/(1-ramp);
}

// Fit a circle around authorised combatants, including the near edge
// of their hexes. Facing changes must not cause zoom pumping mid-shot.
function establish(c,items,visible){
  const group=visible?items.filter(p=>visible(p)):items;
  if(!group.length)return;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const p of group){
    left=Math.min(left,p.x);right=Math.max(right,p.x);
    top=Math.min(top,p.y);bottom=Math.max(bottom,p.y);
  }
  const cx=(left+right)/2,cy=(top+bottom)/2;
  let radius=0;
  for(const p of group)radius=Math.max(radius,Math.hypot(p.x-cx,p.y-cy)/c.r+1);
  const tilt=38*Math.PI/180,s=Math.sin(tilt),cos=Math.cos(tilt);
  const span=Math.max(7,2.4*radius*c.ch/c.cw,2.55*(s*radius+cos*1.65));
  const D=Math.max(17.2,span*1.95);
  return {...c,mode:'low',cx,cy,D,F:D*c.ch/span,mid:.85,s,c:cos,
    ortho:false,near:false,face:false,
    px:c.px+(cx-c.cx)*c.k/c.r,py:c.py+(cy-c.cy)*c.k/c.r};
}

export function openingLens(rect,lens,elapsed){
  if(elapsed<=0||elapsed>=openingMs)return rect;
  const c=rect.cam;
  const t=ease(Math.min(1,elapsed/approach,(openingMs-elapsed)/approach));
  const angle=progress((elapsed-approach)/orbit)*2*Math.PI;
  // The angle is zero throughout the descent. Use zero again on ascent
  // so interpolation cannot unwind the tour in the reverse direction.
  const cam=blend(c,lens,t,angle===2*Math.PI?0:angle);
  if(t===1){cam.near=false;cam.face=false;}
  cam.shiftX=(cam.px-c.cw/2)*c.r/c.k;
  cam.shiftY=(cam.py-c.ch/2)*c.r/c.k;
  cam.zoomTarget=c;
  const height=cam.D*cam.ch/cam.F*cam.r;
  return {...rect,cam,cx:cam.cx,cy:cam.cy,width:height*cam.cw/cam.ch,height};
}

// Driven by the existing board submission loop. No second renderer,
// animation callback or stored change to the user's camera or SVG.
// The only thing deferred is the local replay of recorded initiative.
export function battleOpening(available){
  let shot;
  function clear(){
    if(!shot)return;
    const previous=shot;
    clearTimeout(shot.timer);
    shot=null;
    return previous;
  }
  function finish(){const state=clear();state?.complete(state.elapsed);}
  function interrupt(){clear()?.skip();}
  function begin(complete,skip){
    if(shot||!available())return false;
    // A missing model, software fallback or detached board must not leave
    // a waiting initiative sidebar. The real clock starts on a drawn frame.
    shot={complete,skip,elapsed:0,timer:setTimeout(finish,7500)};
    return true;
  }
  function frame(rect,items,now,visible,busy,loaded){
    if(!shot)return rect;
    if(busy||!available()||items.some(p=>p.travel)){
      interrupt();
      return rect;
    }
    const c=rect.cam;
    if(!c)return rect;
    if(!shot.lens){
      // Start on a submitted image, after model and terrain preparation.
      // Let one late rig join during descent rather than hanging the tour.
      if(loaded&&items.length){
        if(!loaded.size)return rect;
        shot.first??=now;
        if(now-shot.first<1500&&items.some(p=>loaded.get(p.id)!==p.model))return rect;
      }
      const lens=establish(c,items,visible);
      if(!lens)return rect;
      shot.lens=lens;shot.base=c;shot.last=now;
      clearTimeout(shot.timer);
      shot.timer=setTimeout(finish,openingMs+4000);
    }
    const b=shot.base;
    if(c.mode!==b.mode||c.r!==b.r||c.cw!==b.cw||c.ch!==b.ch||c.k!==b.k||
       !c.near&&(c.tx!==b.tx||c.tz!==b.tz||c.s!==b.s||c.cx!==b.cx||c.cy!==b.cy)){
      interrupt();
      return rect;
    }
    // A slow frame should never make the next view leap across the field.
    shot.elapsed+=Math.max(0,Math.min(80,now-shot.last));
    shot.last=now;
    if(shot.elapsed>=openingMs){finish();return rect;}
    return openingLens(rect,shot.lens,shot.elapsed);
  }
  return {begin,frame,finish,interrupt,clear,get active(){return !!shot;},get elapsed(){return shot?.elapsed??0;}};
}
