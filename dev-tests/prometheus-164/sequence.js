import {boardProfile,presets} from '../../features/map/prometheus/quality.js';
import {guardTakes} from '../../features/map/prometheus/guard-take.js';
import {resolvedPair} from '../../features/map/prometheus/events.js';
import {duelPose} from '../../features/map/prometheus/duel-pose.js';
import {strikeTime} from '../../features/map/prometheus/duel-camera.js';
import {SPEED} from '../../features/map/prometheus/life.js';
import {framing} from '../../features/map/prometheus/pixi-camera.js';
import {cameraSubjects} from '../../features/map/prometheus/second-camera.js';
import {secondDirection} from '../../features/map/prometheus/second-direction.js';
import {secondPoses} from '../../features/map/prometheus/second-poses.js';
import {secondLens} from '../../features/map/prometheus/second-lens.js';
import {secondCast} from '../../features/map/prometheus/second-cast.js';
import {idle,models} from '../bystrid-rotation/solo.js';
import {encounter,radius} from '../bystrid-rotation/trial.js';

// Every defender faces the same cut twice, first stopping it, then getting hit.
// A small run samples the same timeline on either side of every contact.
const shots=[
  ['d','astrid','shield'],['astrid','d','weapon'],['a','lyra','weapon'],
  ['b','evalin','weapon'],['c','fire','weapon']
];
export const trials=shots.flatMap(([source,target,item])=>[false,true].map(failed=>{
  const model=target==='d'?'guard':target;
  const label=(model==='fire'?'Eldelementar':models[model])+(failed?' · misslyckad':' · lyckad');
  return {source,target,model,item,failed,label};
}));
const span=3000;
const sample=[0,30,75,90,105,145];
export const indexAt=t=>Math.floor(t/span);

function state(i,actors){
  const {source,target,item,failed}=trials[i];
  const common={combat_id:'trial',round_number:i+1,status:'resolved',player_visible:true};
  const parry={success:!failed,item_kind:item};
  const result={resolution_id:'strike-'+i,weapon_name:source==='astrid'?'Dödsbringaren':'Kortsvärd',
    weapon_key:'blade',attack_mode:'melee',hit_resolved:true,awaiting_parry:false,success:true,outcome:'success',
    parry_decision:failed?'failed':'parried',parry_action_id:'defence-'+i,parry};
  if(failed){
    result.damage={kp_before:11,kp_after:9,net_damage:2,defeated:false};
    result.hit_location={key:'chest'};
  }
  const row={...common,id:'attack-'+i,action_type:'attack',combatant_id:source,target_combatant_id:target,result};
  const reply={...common,id:result.parry_action_id,action_type:'parry',combatant_id:target,
    target_combatant_id:source,result:{...parry,reaction_to_action_id:row.id}};
  return {fight:{id:'trial',round_number:i+1,active_actor_id:source},actors,viewer:'trial',enabled:true,motion:true,
    actions:[row,reply],cameraVisible:()=>true,visibleFire:()=>true,focus:target};
}

// Resolve real linked public rows. Resampling for a retry, a warm-up or a
// sparse functional run must not skip the guard clock's 50 ms integration cap.
function timeline(s){
  const row=s.actions[0],pair=resolvedPair(row,s.actors,s.actions);
  const beat=pair&&!pair.incoming&&pair.kind!=='parry'?1.343:1.30;
  const contact=Math.ceil(beat*60/SPEED);
  const guard=guardTakes();
  let prev;
  return (items,frame)=>{
    const step=frame-90+contact;
    if(step<0)return;
    if(pair){
      const t=step===contact?beat:strikeTime(step*SPEED/60,beat);
      if(t>=3.14)return;
      const cue={...pair,beat,row,t};
      for(const p of items)if(p.id===pair.a.id||p.id===pair.b.id)duelPose(p,cue);
      return cue;
    }
    if(prev==null||step<=prev){
      guard.reset();guard.observe({...s,actions:[]});guard.observe(s);
      prev=-1;
    }
    if(prev+1<step){
      // A seek into recovery must not reuse mutable channels left over
      // from the last active pose on the way to this frame.
      const scratch=items.map(p=>({...p}));
      while(prev+1<step)guard.frame(s,scratch,++prev*1000/60,false);
    }
    prev=step;
    return guard.frame(s,items,step*1000/60,false);
  };
}

const viewport=(clientWidth,clientHeight,x=0,y=0,width=11)=>({clientWidth,clientHeight,
  viewBox:{baseVal:{x:x-width/2,y:y-width/2,width,height:width}}});
export function sequence164({scene,prep}){
  const small=scene==='small',mobile=scene==='mobile',mode=small?'high3d':'max3d';
  const profiles=[{...boardProfile(mode),mobileBoard155:mobile}];
  if(!mobile)profiles.push({...presets[mode].pixi,camera2:true});
  if(small){profiles[0].limit=320;profiles[1].limit=240;}
  const {room,actors}=encounter();
  const cell=room.village.cells.find(p=>p.q===4&&p.r===4&&p.kind==='open');
  Object.assign(actors.find(a=>a.id==='b'),{q:cell.q,r:cell.r,x:cell.x*radius,y:cell.z*radius});
  const roster=actors.map(({id,q,r,x,y,side})=>({id,column:q,row:r,x:x/radius,y:y/radius,
    model:side==='heroes'?id:'guard'}));
  const w=small?320:mobile?1014:1888;
  const map=viewport(w,w,8.66,6),lens=small?viewport(240,180):viewport(883,660);
  const direction=secondDirection(),poses=secondPoses(),camera=secondLens();
  const scenery={terrain:'3d',objects:'3d'};
  const states=trials.map((_,i)=>state(i,actors)),clocks=states.map(timeline);
  let last;
  function pose(t){
    const i=indexAt(t),s=states[i],{source,target}=trials[i];
    const frame=Math.round((t-i*span)*60/1000);
    const items=[];
    for(const slot of roster){
      if(small&&slot.id!==source&&slot.id!==target)continue;
      items.push({...idle(slot.model,t),...slot,shown:true,active:slot.id===source});
    }
    const a=items.find(p=>p.id===source),b=items.find(p=>p.id===target);
    a.angle=Math.atan2(b.x-a.x,b.y-a.y);b.angle=a.angle+Math.PI;
    const cue=clocks[i](items,frame);
    const options={scale:1,dpr:1,pitch:80};
    const light={film:!small,timeOfDay:'morning',trialTime:t,gaiaTime:t/1000,...(small?{}:{room,scenery})};
    const rect=framing(map,items,profiles[0],'map',source,target,0,options);
    const views=[{items,rect:{...rect,...light}}];
    if(mobile)return views;
    if(last!==i){direction.reset();poses.reset();camera.reset();last=i;}
    const intent=frame<42?{actor:source,target,phase:'parry'}:null;
    const group=cameraSubjects(items,s,cue,intent).map(p=>({...p}));
    const shot=direction.read(s,group,intent,cue,t,false);
    poses.frame(group,shot?.wait,t,!shot);
    const near=framing(lens,group,profiles[1],'duel',source,target,0,options);
    camera.frame(near,group,cue,t,false,false,shot);
    secondCast(near,items,s,group,{theme:'village'});
    views.push({items:group,rect:{...near,...light,backdrop:{theme:'village',now:t,waitForSky:true}}});
    return views;
  }
  const prepare=prep==='warm'?[...shots.map((_,i)=>(i*2+.5)*span),0]:[0];
  return {profiles,pose,steps:trials.length*(small?sample.length:180),duration:span*trials.length,
    timeAt:small?j=>Math.floor(j/sample.length)*span+sample[j%sample.length]*1000/60:undefined,
    version:164,title:'Pareringar',prepare,quickPrep:small,label:'Förbereder stridens kameror'};
}
