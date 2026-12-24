import {IMPACT,END} from './coin.js';
import {project} from './pixi-camera.js';

const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);

// Symmetric speed ramp on both rigs. Preserve the authoritative beat,
// return to real time before recovery, never move the coin or sound cues.
export function strikeTime(t,beat){
  const delta=t-beat;
  if(Math.abs(delta)>=.38)return t;
  return t-.63*delta*(1-(delta/.38)**2)**2;
}

function safe(cam,p){
  if(!p||p.moving)return false;
  const [x,y]=project(cam,(p.x-cam.cx)/cam.r,0,(p.y-cam.cy)/cam.r);
  const pad=cam.k*1.25;
  return x>pad&&x<cam.cw-pad&&y>pad&&y<cam.ch-pad;
}

// A gentle push around the target in the tactical 80° view. Never edit
// the user's viewBox, zoom setting or angle. Any manual movement cancels
// the take, including an orbit or resize during the wind-up.
export function tacticalLens(){
  let last,blockedUntil=0,cancelled;
  function reset(){last=cancelled=null;blockedUntil=0;}
  function frame(rect,items,cue,now,visible){
    const c=rect?.cam;
    const moved=!c?.ortho||c.mode!=='map'||c.near||Math.abs(c.s-Math.sin(80*Math.PI/180))>.00001||
      last&&(last.cx!==c.cx||last.cy!==c.cy||last.k!==c.k||last.r!==c.r||
        last.cw!==c.cw||last.ch!==c.ch||last.tx!==c.tx||last.tz!==c.tz||last.s!==c.s);
    last=c;
    if(moved)blockedUntil=now+1500;
    if(!cue?.cinema||cue.kind!=='down'||cancelled===cue.id)return rect;
    if(moved||now<blockedUntil){cancelled=cue.id;return rect;}
    const amount=ease((cue.t-cue.beat)/1.32)*(1-ease((cue.t-IMPACT)/(END-IMPACT)));
    if(!amount)return rect;
    const victim=items.find(p=>p.id===cue.victim),actor=items.find(p=>p.id===cue.row.combatant_id);
    if(!safe(c,victim)||!safe(c,actor)||visible&&(!visible(actor)||!visible(victim))){
      cancelled=cue.id;return rect;
    }
    const ratio=1+.09*amount;
    const shiftX=(victim.x-c.cx)*(1-1/ratio),shiftY=(victim.y-c.cy)*(1-1/ratio);
    const cx=c.cx+shiftX,cy=c.cy+shiftY;
    const cam={...c,cx,cy,shiftX,shiftY,k:c.k*ratio,groundK:c.k,
      px:c.px+shiftX*c.k/c.r,py:c.py+shiftY*c.k/c.r};
    return {...rect,cam,cx,cy,width:rect.width/ratio,height:rect.height/ratio};
  }
  return {frame,reset};
}
