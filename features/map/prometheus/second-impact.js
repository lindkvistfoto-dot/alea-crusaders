import {DROP} from './coin.js';

const maxWait=850;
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

// Two bounded checkpoints, no new animation clock. If a submission fails,
// use the next available lens frame for the missed pose. Never delay the
// map, queue a second draw on one pulse, repeat FX or outlive the strike.
export function secondImpact(){
  let take;
  function reset(){take=undefined;}
  function frame(s,subjects,cue,room,now,disabled){
    const [a,b]=subjects;
    const id=!disabled&&strikeId(a,b,cue);
    if(!id||s.fight.active_actor_id!==a.id||a.moving||b.moving||!a.shown||!b.shown||
       b.t>=DROP||b.kind!=='hit'&&b.kind!=='down'&&b.kind!=='parry')return reset();
    const resolution=cue?.row?.result?.resolution_id??a.cue?.resolution;
    if(!resolution)return reset();
    const f=s.fight;
    if(!take||take.id!==id||take.resolution!==resolution||take.viewer!==s.viewer||
       take.fight!==f.id||take.round!==f.round_number||take.room!==room||
       take.kind!==b.kind||take.defense!==b.defense||take.item!==b.parryItem||
       take.failed!==b.attemptedParry||!same(a,take.a)||!same(b,take.b)||now<take.at){
      take={id,resolution,viewer:s.viewer,fight:f.id,round:f.round_number,room,
        kind:b.kind,defense:b.defense,item:b.parryItem,failed:b.attemptedParry,
        a:slot(a),b:slot(b),at:now};
    }
    const dt=b.t-b.beat;
    // Companion clips advance on a continuous clock and can cross the
    // exact beat between pulses. Accept the first contact sample only.
    if(!take.attempt&&(b.attemptedParry||b.kind==='parry')&&dt>=-.205&&dt<-.045)
      take.attempt={at:now,a:sample(a),b:sample(b)};
    if(!take.contact&&dt>=0&&dt<=.10)
      take.contact={at:now,a:sample(a),b:sample(b)};
    const point=pending(take.attempt,now)?take.attempt:take.contact;
    if(pending(point,now)){
      if(point.at!==now){
        subjects[0]={...a,...point.a};
        subjects[1]={...b,...point.b};
      }
      return point;
    }
  }
  return {frame,reset};
}
