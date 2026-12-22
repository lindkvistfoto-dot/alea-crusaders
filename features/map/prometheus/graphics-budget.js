import {presets,validMode} from './quality.js';

// Keep the original rhythm on a display whose refresh isn't a multiple of
// the target. A missed slot is discarded, never queued for a catch-up burst.
export function nextFrame(due,now,fps){
  const step=1000/fps;
  return due+step>=now+step/2?due+step:now+step;
}

// One WebGL worker serves all visible figures. Time the path to the painted
// canvas, including time lost to the main thread. GPU queries stay opt-in.
export function webglBudget(mode){
  const max=presets[validMode(mode)].max;
  let level=max,cool=0,changes=0,recoverAt=0;
  // Only three model types, never actor identifiers. A cheap Lyra frame
  // cannot cancel repeated overruns of a much heavier fire shader.
  const heat=new Map();
  function set(next,now){
    level=next;
    changes++;heat.clear();cool=0;
    recoverAt=now+5000;
  }
  return {
    get level(){return level;},
    get changes(){return changes;},
    sample({model,now,work,elapsed,interval,fps}){
      if(level<0||![now,work,elapsed,interval,fps].every(x=>Number.isFinite(x)&&x>=0)||!fps)return;
      const frame=1000/fps;
      // Coarse modes intentionally run slower. Never interpret their normal
      // cadence, a single shader stall or a gap between clips as overload.
      const late=work>Math.min(50,.85*frame)||elapsed>Math.min(85,1.15*frame)||interval>1.6*frame;
      const prior=heat.get(model)||0;
      const severe=work>100||elapsed>140||interval>3*frame;
      const pressure=late?prior+(severe?2:1):Math.max(0,prior-1);
      heat.set(model,pressure);
      cool=!late&&work<12&&elapsed<18&&interval<1.23*frame?cool+1:0;
      if(pressure>=5)set(level-1,now);
    },
    // Never switch up in the middle of a cast, travel or strike.
    recover(now){
      if(level>=0&&level<max&&cool>=30&&now>=recoverAt)set(level+1,now);
    }
  };
}

// A shared worker must not spend a strike's next slot compiling an idle
// actor. Pick the most overdue action first and rotate peers by deadline.
export function selectFrame(actors,now,duel,idle){
  let active,rest,warm,count=0,visible=0;
  for(const p of actors){
    if(p.shared)continue;
    if(p.cue||p.cast){
      count++;
      if(!active||p.due<active.due)active=p;
    }else if(idle&&p.inView!==false){
      visible++;
      if(!rest||p.due<rest.due)rest=p;
      if(p.warm&&(!warm||p.due<warm.due))warm=p;
    }
  }
  // Background poses stay visible. During a spell they can use spare time
  // only if already warm and the next foreground frame isn't imminent.
  const background=!!(active||duel);
  const spare=active&&warm&&warm.due<=now&&active.due-now>=Math.max(22,(warm.cost||0)+5);
  return {chosen:spare?warm:active||rest,count,visible:visible+count,background};
}
