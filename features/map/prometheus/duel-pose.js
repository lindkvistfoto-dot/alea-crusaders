import {impactOf} from './strike-reaction.js';
import {SPEED} from './life.js';

// Keep the first submitted interception even after a stalled board pulse.
// The duel's original time still owns recoil, the fall and the coin.
export function duelTime(cue,t,strike){
  if(!strike)return t;
  const parry=cue.attemptedParry||cue.kind==='parry';
  return t<1.78||parry&&t-cue.beat<=.85*SPEED?cue.beat:t;
}

// Canonical board roles are always Astrid and her opponent, independent
// of who is attacking. Keep the failed guard on the defending rig only.
export function duelPose(p,duel){
  const hero=p.model==='astrid';
  p.incoming=!!duel.incoming;
  p.target=hero===p.incoming;
  p.kind=duel.kind;
  p.t=duel.t;
  p.beat=duel.beat;
  p.defense=duel.defense;
  if(p.target&&(p.kind==='hit'||p.kind==='down')){
    p.impact=impactOf(duel.row);
    p.hitZone=duel.row.result?.hit_location?.key;
    if(duel.attemptedParry){
      p.attemptedParry=true;
      p.parryItem=duel.parryItem;
    }
  }
  if(p.target&&p.model==='guard'){
    const lean=.12*Math.sin(Math.PI*Math.min(1,p.t/2.7))**2*p.r;
    p.dx=lean*Math.sin(p.angle);p.dy=lean*Math.cos(p.angle);
  }
  return p;
}
