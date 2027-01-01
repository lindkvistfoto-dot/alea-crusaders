import {DROP} from './coin.js';

const maxWait=850;
const livePose=Symbol('livePose');
const pending=(point,now)=>point&&!point.sent&&now-point.at<=maxWait;

// A companion carries the public action on its own clip, an Astrid duel
// and a guard take on the board cue. Only match the two live principals.
export function strikeId(a,b,cue){
  if(!a||!b?.target||!(b.beat>0)||!Number.isFinite(b.t))return;
  const row=cue?.row;
  if(row)return row.combatant_id===a.id&&row.target_combatant_id===b.id?row.id:undefined;
  const clip=a.cue;
  if(clip?.source===a.id&&clip.target===b.id&&clip.resolution)return clip.rowId;
}

// Take only the rig channels. Never retain a token, a casting, a scene
// or a result. The current authorised poses supply everything else.
function sample(p){
  return {t:p.t,dx:p.dx,dy:p.dy,data:p.data&&{...p.data}};
}
function slot(p){
  return {id:p.id,model:p.model,kit:p.kit,x:p.x,y:p.y,r:p.r,scale:p.scale,
    armed:p.data?.armed,mirror:p.data?.mirror};
}
function same(p,k){
  return p.id===k.id&&p.model===k.model&&p.kit===k.kit&&p.x===k.x&&p.y===k.y&&
    p.r===k.r&&p.scale===k.scale&&p.data?.armed===k.armed&&p.data?.mirror===k.mirror;
}

function current(take,s,a,b,cue,room,now){
  const id=strikeId(a,b,cue);
  if(!id||s.fight.active_actor_id!==a.id||a.moving||b.moving||a.shown===false||b.shown===false||
     b.t>=DROP||b.kind!=='hit'&&b.kind!=='down'&&b.kind!=='parry')return;
  const resolution=cue?.row?.result?.resolution_id??a.cue?.resolution;
  if(!resolution)return;
  const f=s.fight;
  if(!take||take.id!==id||take.resolution!==resolution||take.viewer!==s.viewer||
     take.fight!==f.id||take.round!==f.round_number||take.room!==room||
     take.clip!==a.cue?.clip||take.start!==a.cue?.start||take.end!==a.cue?.end||
     take.kind!==b.kind||take.defense!==b.defense||take.item!==b.parryItem||
     take.failed!==b.attemptedParry||!same(a,take.a)||!same(b,take.b)||now<take.at){
    return {id,resolution,viewer:s.viewer,fight:f.id,round:f.round_number,room,
      clip:a.cue?.clip,start:a.cue?.start,end:a.cue?.end,
      kind:b.kind,defense:b.defense,item:b.parryItem,failed:b.attemptedParry,
      a:slot(a),b:slot(b),at:now};
  }
  take.at=now;
  return take;
}

// Only an observed, still live melee clip can cross the guard's beat.
// Sample both authored rigs, including the guard's solo fall. Leave the
// attack, FX owner, idle/flicker clocks and next frame's recovery alone.
function crossing(take,a,b,now){
  if(!(b.attemptedParry||b.kind==='parry')||b.model!=='guard'||!a.data||
     !a.cue||a.cue.clip!==a.data.clip||!(now>=a.cue.start&&now<a.cue.end))return;
  if(b.t<b.beat){take.before=now;return;}
  if(take.before==null||now-take.before>maxWait||b.t-b.beat<=.10)return;
  const clip=a.data.clip;
  if(a.model==='evalin'&&[1,5,9].includes(clip))return {...a.data,u:0};
  if(a.model==='fire'&&clip===3)return {...a.data,t:1.36};
  if(a.model==='lyra'&&clip==='strike')return {...a.data,t:1.18};
}

export function companionImpact(){
  let take;
  function reset(){take=undefined;}
  function frame(s,items,cue,room,now){
    if(cue?.row||s.planning||!s.enabled||!s.motion)return reset();
    const a=items.find(p=>p.id===s.fight.active_actor_id&&p.cue?.resolution);
    if(!a)return reset();
    const b=items.find(p=>p.id===a.cue.target);
    if(!b?.target||!(b.kind==='parry'||b.attemptedParry)||
       s.cameraVisible&&(!s.cameraVisible(a)||!s.cameraVisible(b)))return reset();
    take=current(take,s,a,b,cue,room,now);
    if(!take||take.sent)return;
    const data=crossing(take,a,b,now);
    take.crossed=!!data;
    if(data){
      // The independent lens may already have shown this impact. Let it
      // continue on the live clip instead of rewinding the sparks twice.
      a[livePose]={data:a.data,t:b.t};
      a.data=data;b.t=b.beat;
    }
    if(b.t>=b.beat&&b.t-b.beat<=.10)return take;
  }
  function painted(point,ready){
    if(point&&point===take&&ready.some(p=>p.id===point.a.id&&p.shown)&&
       ready.some(p=>p.id===point.b.id&&p.shown))point.sent=true;
  }
  return {frame,painted,reset};
}

// Two bounded checkpoints, no new animation clock. If a submission fails,
// use the next available lens frame for the missed pose. Never delay the
// map, queue a second draw on one pulse, repeat FX or outlive the strike.
export function secondImpact(){
  let take;
  function reset(){take=undefined;}
  function frame(s,subjects,cue,room,now,disabled){
    const [a,b]=subjects;
    if(disabled||!a?.shown||!b?.shown)return reset();
    take=current(take,s,a,b,cue,room,now);
    if(!take)return;
    if(take.contact?.sent&&a[livePose]){
      subjects[0]={...a,data:a[livePose].data};
      subjects[1]={...b,t:a[livePose].t};
      return;
    }
    const dt=b.t-b.beat;
    // Companion clips advance on a continuous clock and can cross the
    // exact beat between pulses. Accept the first contact sample only.
    if(!take.attempt&&(b.attemptedParry||b.kind==='parry')&&dt>=-.205&&dt<-.045)
      take.attempt={at:now,a:sample(a),b:sample(b)};
    if(!take.contact&&dt>=0&&dt<=.10)
      take.contact={at:now,crossed:!!a[livePose],a:sample(a),b:sample(b)};
    // An independent close-up may cross while the map queue is busy.
    if(!take.contact&&!cue?.row){
      const data=crossing(take,a,b,now);
      if(data)take.contact={at:now,crossed:true,a:{...sample(a),data},b:{...sample(b),t:b.beat}};
    }
    const point=pending(take.attempt,now)?take.attempt:take.contact;
    if(pending(point,now)){
      if(point.at!==now||point.crossed){
        subjects[0]={...a,...point.a};
        subjects[1]={...b,...point.b};
      }
      return point;
    }
  }
  return {frame,reset};
}
