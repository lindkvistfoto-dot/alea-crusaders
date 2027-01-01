// ARCANE CINEMA • 107. A take is a view of the current event, never a queue.
// Waiting uses local seconds. A resolved clip uses only the board's rig time.
import {strikeId} from './second-impact.js';
import {DROP,IMPACT} from './coin.js';

const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const mix=(a,b,t)=>a+(b-a)*t;
const principal=p=>p?.model==='astrid'||p?.model==='guard';
const ally=p=>p?.model==='lyra'||p?.model==='evalin'||p?.model==='fire';
export function stagedPair(a,b){
  if(!b)return principal(a);
  if(a?.model==='guard')return b.model==='astrid'||ally(b);
  if(a?.model==='grave')return b.model==='astrid';
  return b.model==='guard'&&(a?.model==='astrid'||ally(a));
}
const waits=new Set(['select','target','attack','parry','defence','damage']);

export function secondDirection(){
  let fight,round,turn,started,phase,partner,action,sequence,won,first;
  const shot={};
  function reset(){
    fight=turn=round=phase=partner=action=won=undefined;
    sequence=0;
  }
  reset();
  function read(s,[a,b],intent,cue,now,disabled){
    const f=s.fight;
    if(disabled||!stagedPair(a,b)||a.id!==f.active_actor_id||!Number.isInteger(f.round_number)||
       a.preview||s.planning)return reset();
    // Companion melee lives on the weapon clip, not on the Astrid clock.
    // Leave ranged shots, spell trajectories and manual portraits alone.
    const clip=a.cue&&a.cue.clip!==42&&strikeId(a,b,null);
    if(a.cue&&!clip||!cue&&!clip&&!intent&&(!principal(a)||b&&!principal(b)))return reset();
    if(fight!==f.id||turn!==a.id||round!==f.round_number||now<started){
      first=fight!==f.id;
      reset();
      fight=f.id;turn=a.id;round=f.round_number;
    }
    let next;
    if(cue||clip){
      const id=cue?.row?.id||clip;
      if(!id||!b?.target||!Number.isFinite(b.t)||!(b.beat>0))return reset();
      // A server refresh may replace both objects in mid-swing.
      if(action!==id){
        sequence++;
        action=id;
      }
      won=b.kind==='down'&&b.t>=IMPACT;
      next='strike';
    }else if(a.travel||a.moving){
      next='track';
    }else if(intent?.actor===a.id&&waits.has(intent.phase)&&
      (intent.phase==='select'?!b:b&&b.id===intent.target)){
      next=intent.phase;
    }else if((won||phase==='victory')&&!b)next='victory';
    else if(!b)next=first?'opening':'hero';
    else next='pair';
    if(next!==phase||b?.id!==partner){
      started=now;phase=next;partner=b?.id;
      if(next!=='strike')won=false;
      first=next==='opening';
    }
    const age=(now-started)*.001;
    if(next==='victory'&&age>3.2){
      phase=next='hero';started=now-3200;
    }
    shot.phase=next;
    shot.wait=waits.has(next)?next:null;
    shot.age=(now-started)*.001;
    // Rotate the blocking for repeated attacks, never the line of action.
    shot.variant=(round+sequence-(next==='strike'?1:0))%3;
    shot.motion=next==='strike'||next==='track'||shot.age<(shot.wait?10:3.2);
    return shot;
  }
  // The fallen rig leaves the roster at the hand-off to the SVG coin.
  // Keep the shot clock alone, never that last canvas or either pose.
  function handedOff(id,f){
    return !!won&&partner===id&&fight===f.id&&turn===f.active_actor_id&&round===f.round_number;
  }
  return {read,reset,handedOff};
}

// Work in the actor-to-opponent basis. A negative angle looks over the
// attacker's shoulder. Never cross the line, even on a reverse reaction.
export function directLens(shot,cam,[a,b],base){
  const {age:u,phase,variant}=shot;
  const v=variant-1;
  const {ch,cw,r}=cam;
  // Hold the final authored eyeline once the direction enters rest.
  // Continuous drift here would otherwise animate at the idle rate.
  const at=Math.min(u,shot.wait?10:3.2);
  const drift=Math.sin(at*.49+v)*.044+Math.sin(at*.31)*.023;
  if(!b){
    const open=phase==='opening',win=phase==='victory',select=phase==='select';
    const dolly=ease(u/(select?1.4:3.2));
    if(phase==='track'){
      base.yaw+=.15+.09*Math.sin(u*1.12);
      base.span*=1+.04*Math.cos(u*1.25);
      return;
    }
    // Start wide enough for a glimpse of the authorised surroundings,
    // then come in below eye level. Keep the hero on the same eyeline.
    const span=select?mix(1.75,1.52,dolly):mix(open?3.05:win?2.54:1.75,1.22,dolly);
    cam.face=!(open||win);
    cam.mid=mix(open||win?1.02:1.3,select?1.31:1.42,dolly);
    cam.D=mix(open?6.6:4.7,3.8,dolly);
    base.span=Math.max(span,1.16*ch/cw);
    base.yaw+=mix(select?.48:open?-.78:win?-.65:-.41,select?.17:.08,dolly)+drift;
    base.pitch=mix(open?.18:-.046,select?-.065:.016,dolly);
    return;
  }
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)/r;
  // Ranged casts and the legacy solo fall keep their wide, fitted lens.
  if(!(d>0&&d<=2.1))return;
  // A large summon or a grave spirit needs the two-body fit. Keep the
  // director's timing and poses without applying a human eye height.
  if(a.model==='fire'||b.model==='fire'||a.model==='grave')return;
  let angle,span,weight,mid,horizon,dist;
  const arc=ease(u/2),hold=ease((u-2)/3);
  if(phase==='strike'){
    const t=b.t,delta=t-b.beat;
    if(t>=DROP&&b.kind==='down')return;
    const wind=ease(t/b.beat);
    const follow=ease((delta+.45)/.53);
    const release=ease((delta-.21)/.85);
    const fall=b.kind==='down'?ease((delta-.24)/1.08):0;
    const parry=b.kind==='parry',miss=b.kind==='miss';
    // Travel with the weapon until contact. No hit-specific framing or
    // body part appears while the outcome is still being decided.
    angle=mix(.59+.22*v,-.13+.14*v,wind)-.21*fall;
    // Let the eye catch a failing guard before following the actual hit.
    const attempt=b.attemptedParry?ease((delta+.56)/.31)*(1-ease((delta+.12)/.28)):0;
    weight=mix(.34,miss?.5:parry?.52:.64,follow)+.10*fall+.07*attempt;
    weight=mix(weight,.5,release*(1-fall));
    mid=1.28-.16*wind;
    const zone=b.cameraZone;
    const aim=zone==='head'?1.5:zone?.endsWith('_leg')?.76:zone==='abdomen'?1:1.2;
    mid+=((parry?1.23:aim)-mid)*ease(delta/.16)*(1-release);
    mid=mix(mid,1.02,release)-.42*fall;
    span=mix(2.12,miss?2.52:parry?1.96:2.08,wind)+.13*v;
    span=mix(span,2.88,release);
    dist=5.6-.88*wind+1.24*release;
    horizon=mix(.56,.38,wind)-.17*fall;
    if(!miss&&principal(a))base.blade=ease((t-.35)/.48)*(1-ease((delta+.12)/.26));
  }else if(phase==='pair'){
    angle=.19+drift;weight=.5;mid=1.04;span=2.84;dist=6.9;horizon=.33;
  }else if(u>=5){
    // One motivated reverse after five seconds, then settle without
    // replaying the question, cutting on a loop or freezing the cast.
    const settle=ease((u-5)/5);
    const side=phase==='damage'?-1:1;
    angle=side*mix(.93,.74,settle)+drift;
    weight=mix(.5-.22*side,.5,settle);
    mid=mix(1.37,1.06,settle);span=mix(1.42,2.68,settle);
    dist=mix(4.65,6.6,settle);horizon=.41-.09*settle;
  }else if(phase==='target'||phase==='parry'){
    const reaction=phase==='parry';
    angle=-.78+.12*arc+.14*hold+v*.045;
    weight=(reaction?.65:.59)+.035*arc;
    mid=reaction?1.40:1.33;span=(reaction?1.53:1.97)-.16*arc+.1*hold;
    dist=5.3-.63*arc-.18*hold;horizon=reaction?.46:.39;
  }else if(phase==='damage'){
    angle=1.04-.23*arc-.1*hold+v*.055;weight=.27+.12*arc;
    mid=1.39-.11*arc;span=1.62+.23*arc;dist=4.55+.67*arc;horizon=.54;
  }else{
    const defence=phase==='defence';
    const sweep=.74*arc+.26*hold;
    // Keep the raised hilt on the far side of the eye line. Cut to
    // the opposite shoulder rather than sweeping it across the face.
    angle=(defence?-.71:-.61)+sweep*(defence?.62:.53)+.07*v;
    if(a.model==='guard')angle=(defence?-.77:-.68)+sweep*(defence?.245:.155)+.035*v;
    weight=defence?.68-.15*arc:.42+.11*arc;
    mid=1.19+.085*sweep;span=defence?1.91+.18*arc:2.38-.26*arc;
    dist=6.6-1.42*sweep;horizon=.56-.19*sweep;
  }
  // Evalin's raised spear sits well below the guard's face. Lower the
  // aim with her share of the shot, keeping the other head in frame.
  if(a.model==='evalin'||b.model==='evalin'){
    const share=a.model==='evalin'?1-weight:weight;
    mid-=.51*share;
    span=Math.max(span,1.92);
  }
  cam.cx=a.x+dx*weight;cam.cy=a.y+dy*weight;cam.mid=mid;
  cam.D=dist;
  base.yaw=Math.atan2(dx,dy)-Math.PI/2+angle;
  base.span=Math.max(span,(phase==='strike'?2.86:2.25)*ch/cw);
  base.pitch=Math.atan((.5-horizon)*base.span/dist);
}

// The two authored rigs use different bind spaces for their weapons.
// Track a point on the moving blade, not an extrapolation from the hand.
// Limit vertical travel so the opponent stays readable even on a miss.
export function followBlade(cam,p,actor,weight){
  const hero=p.model==='astrid';
  const m=hero?actor.palette:actor.skeleton?.inverseBindMatrices;
  if(!m)return;
  const i=(hero?70:25)*16;
  const y=hero?-.409*m[i+1]+2.03*m[i+5]+.32*m[i+9]+m[i+13]:
    -.213*m[i+1]+.777*m[i+5]+.44*m[i+9]+m[i+13];
  if(Number.isFinite(y))cam.mid+=Math.max(-.18,Math.min(.24,(y-cam.mid)*.27))*weight;
}

export function coinRecoil(t){
  const u=(t-IMPACT)/.32;
  return u>0&&u<1?.033*Math.sin(u*Math.PI*3)*(1-u)**2:0;
}
