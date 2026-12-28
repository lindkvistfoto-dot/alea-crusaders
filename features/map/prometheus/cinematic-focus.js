import {subjectHeights} from './second-lens.js';
import {DROP} from './coin.js';

const height=p=>(subjectHeights[p.model]||1.95)*(p.scale||1);
const base=p=>(p.terrainY||0)+(p.lift||0);
const center=(p,rect)=>[(p.x+(p.dx||0)-rect.cx)/rect.r,base(p)+height(p)*.54,
  (p.y+(p.dy||0)-rect.cy)/rect.r];
const mix=(a,b,t)=>a+(b-a)*t;

// Same release, interception and return as the authorised map effect.
// Convert the fraction of the board path to the lens's live hand and chest
// anchors. Map SVG pixels (including its projected arc) never enter this lens.
function projectile(rect,a,b,now){
  const cue=a.cue,track=cue?.flight;
  if(!b||a.model!=='lyra'||cue?.target!==b.id||!cue.success||!track)return;
  const {path,to}=track,t=(now-track.start)/1000;
  if(!path||!to||!(t>=path.release&&t<path.impact))return;
  const {from,stop,land,release,flight,rebound}=path;
  const range=Math.hypot(to[0]-from[0],to[1]-from[1]);
  if(!(range>.01))return;
  const stopAt=Math.min(1,Math.hypot(stop[0]-from[0],stop[1]-from[1])/range);
  const returning=t>=land&&rebound>0;
  const origin=center(a,rect),end=center(b,rect);
  const hand=a.marker?.hand;
  if(hand){
    const c=Math.cos(a.angle),s=Math.sin(a.angle);
    origin[0]+=c*hand[0]+s*hand[2];origin[1]=base(a)+hand[1];origin[2]+=c*hand[2]-s*hand[0];
  }
  const chest=center(a,rect);
  function point(time){
    const u=Math.max(0,returning?(time-land)/rebound:(time-release)/flight);
    const k=u*(.9+.1*u);
    const pos=origin.map((v,i)=>returning?mix(mix(v,end[i],stopAt),chest[i],k):mix(v,end[i],k*stopAt));
    pos[1]+=(returning?.42:.16)*Math.sin(Math.PI*k);
    return pos;
  }
  return {point:point(t),tail:point(t-.028),scale:path.scale};
}

// Evaluate after posing and terrain sampling. Only the principals determine
// focus. Expand immediately to include both bodies, ease back on recovery.
export function cinematicFocus(){
  let actor,partner,at,focus,span;
  return function follow(rect,items){
    const {cam,backdrop,principals}=rect;
    if(!cam?.near||!backdrop||!principals||items.length<principals)return;
    const {now,reduced,inspect,constrained}=backdrop;
    if(reduced||inspect){at=undefined;rect.supportFocus=0;return;}
    const a=items[0],b=principals===2?items[1]:null;
    rect.projectile=projectile(rect,a,b,now);
    if(constrained||!rect.supportFocus){at=undefined;rect.supportFocus=0;return;}
    const depth=([x,y,z])=>cam.D+(cam.mid-y)*cam.s-(x*cam.tx+z*cam.tz)*cam.c;
    const fall=rect.coin?.pose&&rect.coin.t>=DROP;
    let lo=Infinity,hi=-Infinity;
    function include(z,margin){
      lo=Math.min(lo,z-margin);hi=Math.max(hi,z+margin);
    }
    if(fall){
      const {x,y,pose}=rect.coin;
      include(depth([(x-rect.cx)/rect.r,pose.height,(y-rect.cy)/rect.r]),.95);
    }else{
      for(let i=0;i<principals;i++){
        const p=items[i];
        const point=center(p,rect);
        if(cam.face)point[1]=base(p)+height(p)*.78;
        include(depth(point),.65+(b ? .22 : 0)+Math.abs(cam.s)*height(p)*.55);
      }
    }
    const flame=rect.projectile?.point;
    const target=flame?depth(flame):(lo+hi)*.5;
    const dt=now-at,cut=actor!==a.id||partner!==b?.id||!(dt>=0&&dt<350);
    const ease=cut?1:1-Math.exp(-dt/(flame?55:110));
    focus=cut?target:mix(focus,target,ease);
    const required=Math.max(.85,hi-focus,focus-lo);
    span=cut?required:Math.max(required,mix(span,required,ease));
    rect.focusDistance=focus;rect.supportFocus=span;
    actor=a.id;partner=b?.id;at=now;
  };
}
