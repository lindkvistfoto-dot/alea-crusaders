import {swordForms} from './sword-forms.js';

// The rig samples authored seconds. Define rates around the unopposed
// impact, so shield, blade and attacker all use the same timeline.
function makeTempo({impact,duration}){
  const segments=[];
  let source=0,play=0,rate=1.4;
  function until(end,next=rate){
    const seconds=2*(end-source)/(rate+next);
    segments.push({source,play,rate,delta:next-rate,seconds});
    source=end;
    play+=seconds;
    rate=next;
  }
  until(impact-.52);     // Load
  until(impact-.42,1.6);
  until(impact-.25);     // Accelerate the arm
  until(impact-.15,1.75);
  until(impact+.03);     // All contacts, including the early low parry
  until(impact+.13,1.5);
  until(impact+.26);     // Follow through
  until(impact+.38,1.35);
  until(duration);       // Return to guard

  // Integrate a smoothstep in playback time. The derivative is the
  // desired rate, with no sudden change in velocity or acceleration.
  function sourceTime(t){
    if(t<=0)return 0;
    if(t>=play)return duration;
    const s=segments.find(v=>t<v.play+v.seconds);
    const u=(t-s.play)/s.seconds;
    return s.source+s.seconds*(s.rate*u+s.delta*u*u*u*(1-.5*u));
  }
  function playTime(t){
    if(t<=0)return 0;
    if(t>=duration)return play;
    const s=segments.findLast(v=>t>=v.source);
    if(!s.delta)return s.play+(t-s.source)/s.rate;
    // Invert the smooth ramp for scrubbing, frame steps and rate changes.
    let u=(t-s.source)/(s.seconds*(s.rate+s.delta/2));
    for(let i=0;i<3;i++){
      const error=u*s.rate+s.delta*u*u*u*(1-.5*u)-(t-s.source)/s.seconds;
      u-=error/(s.rate+s.delta*u*u*(3-2*u));
    }
    return s.play+u*s.seconds;
  }
  return Object.freeze({duration:play,sourceTime,playTime});
}

const cuts=new Map(swordForms.filter(c=>c.kind==='cut').map(c=>[c.id,makeTempo(c)]));
const cache=new WeakMap();
export function swordTempo(clip){
  const curve=cuts.get(clip.attack||clip.id);
  if(!curve)return;
  if(!cache.has(clip))cache.set(clip,Object.freeze({...curve,impact:curve.playTime(clip.impact)}));
  return cache.get(clip);
}

// Keep every member of a mixed sequence in its own local time.
export function swordSequence(clips){
  let length=0,duration=0;
  const parts=clips.map(clip=>{
    const tempo=swordTempo(clip);
    const part={source:length,play:duration,tempo};
    length+=clip.duration;
    duration+=tempo?.duration??clip.duration;
    return part;
  });
  return Object.freeze({
    duration,
    sourceTime(t){
      if(t<=0)return 0;
      if(t>=duration)return length;
      const {play,source,tempo}=parts.findLast(p=>p.play<=t);
      return source+(tempo?tempo.sourceTime(t-play):t-play);
    },
    playTime(t){
      if(t<=0)return 0;
      if(t>=length)return duration;
      const {play,source,tempo}=parts.findLast(p=>p.source<=t);
      return play+(tempo?tempo.playTime(t-source):t-source);
    }
  });
}
