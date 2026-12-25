import {confirmedWound,woundShot} from './second-wound.js';

const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const mix=(a,b,t)=>a+(b-a)*t;

// Keep the board's contact and recovery intact. Only the end of the
// close-up can use idle time. Never hold the turn or replay a hit.
export function injuryReel(){
  let last;
  function reset(){last=null;}
  function continuation(s,items,cue,now,disabled){
    if(!last||cue)return null;
    const a=items.find(p=>p.id===last.actor);
    const same=a?.cue?.rowId===last.id&&a.cue.resolution===last.resolution;
    if(same&&items.some(p=>p.id===last.target&&p.target&&p.t<3.14))return null;
    if(disabled||!s.enabled||now<last.at||now-last.at>1400||last.progress+(now-last.at)/2200>=1||
       a?.cue&&!same||a?.moving||a?.travel||
       s.fight.id!==last.fight||s.fight.active_actor_id!==last.actor||s.fight.round_number!==last.round||
       (s.focus&&s.focus!==last.target&&s.focus!==last.focus)){
      reset();return null;
    }
    return last;
  }
  function frame(s,subjects,cue,now,tail,disabled){
    const [a,b]=subjects;
    if(disabled||!b||b.moving||a.moving){reset();return;}
    if(tail&&last===tail&&tail.target===b.id&&!b.cue){
      const shot=confirmedWound(s,a,b,tail.id,tail.resolution,tail.key);
      const progress=tail.progress+(now-tail.at)/2200;
      if(shot&&progress<1)return {...shot,progress};
      reset();return;
    }
    const hit=woundShot(s,subjects,cue);
    if(!hit){reset();return;}
    if(last?.id!==hit.id||last.resolution!==hit.resolution){
      last={actor:a.id,target:b.id,key:hit.key,id:hit.id,resolution:hit.resolution,
        fight:s.fight.id,round:s.fight.round_number,focus:s.focus};
    }
    // Even the shorter companion clips get a readable hold on the result.
    hit.progress*=.41;
    last.at=now;last.progress=hit.progress;
    return hit;
  }
  return {reset,continuation,frame};
}

// PROMETHEUS 91 C. Keep both rigs warm. Use the actual anatomical side
// in world space, leaving the handedness correction to the skin shader.
export function injuryLens(rect,b,wound){
  const {cam}=rect,{key,progress:t}=wound;
  const arm=key.endsWith('_arm'),leg=key.endsWith('_leg'),head=key==='head';
  const side=key.startsWith('right_')?-1:key.startsWith('left_')?1:0;
  const push=ease(t/.39)*(1-ease((t-.59)/.41));
  const bladeArm=b.model==='astrid'&&key===(b.kit?.startsWith('left-')?'left_arm':'right_arm');
  const azimuth=bladeArm?.35-.22*push:arm?.69-.18*push:leg?.37:.22;
  const yaw=b.angle+(side||1)*azimuth+.09*(t-.5);
  const mid=b.model==='evalin'?(head?1.04:arm?.81:leg?.32:key==='abdomen'?.59:.77):
    head?1.52:arm?1.29:leg?.52:key==='abdomen'?.93:1.16;
  const span=Math.max(mix(leg?1.72:1.58,head?.99:leg?1.13:1.15,push),1.2*cam.ch/cam.cw);
  const pitch=leg?.18:head?.012:.052;
  cam.tx=Math.sin(yaw);cam.tz=Math.cos(yaw);
  const shift=side*(arm?.10:leg?.095:0)*cam.r;
  const cx=b.x+(b.dx||0)+cam.tz*shift,cy=b.y+(b.dy||0)-cam.tx*shift;
  cam.px+=(cx-cam.cx)*cam.k/cam.r;cam.py+=(cy-cam.cy)*cam.k/cam.r;
  rect.cx=cam.cx=cx;rect.cy=cam.cy=cy;
  cam.face=true;cam.focus=b.id;cam.mid=mid+(b.lift||0)+(arm?.055*push:0);
  cam.s=Math.sin(pitch);cam.c=Math.cos(pitch);cam.D=4.25-.77*push;
  cam.F=cam.D*cam.ch/span;cam.fov=360/Math.PI*Math.atan(span/(2*cam.D));
  rect.height=cam.r*span;rect.width=rect.height*cam.cw/cam.ch;
  rect.shot='wound';rect.wound=wound;
  b.cameraZone=key;
  b.wound=true;
  const pulse=ease(t/.23)*(1-ease((t-.53)/.31));
  b.cameraGlow=.035+.27*pulse;
  b.ember=pulse;
}
