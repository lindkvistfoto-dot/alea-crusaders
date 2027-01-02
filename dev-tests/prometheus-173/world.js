import {encounter,radius} from '../bystrid-rotation/trial.js';
import {idle} from '../bystrid-rotation/solo.js';
import {resolvedPair} from '../../features/map/prometheus/events.js';
import {duelPose} from '../../features/map/prometheus/duel-pose.js';
import {strikeTime} from '../../features/map/prometheus/duel-camera.js';
import {SPEED} from '../../features/map/prometheus/life.js';
import {mageFrame,flameFrame} from '../../features/map/prometheus/magic-events.js';
import {movement} from './moves.js';

const duration=20000;
const partners={lyra:'a',astrid:'d',evalin:'c',fire:'c',a:'lyra',b:'lyra',c:'fire',d:'astrid'};
const turns=[
  [5800,'evalin',undefined,'Evalin går runt hörnet'],
  [9150,'astrid',undefined,'Astrid vänder tillbaka'],
  [11200,'astrid','d','Astrid hugger, vakten parerar'],
  [13300,'d','astrid','Vakten slår tillbaka, Astrid parerar'],
  [16500,'lyra','a','Lyra förbereder eld'],
  [20000,'fire','c','Eldsalamandern anfaller']
];

// Let the combat resolver assign the two roles and their actual parry item.
function exchange(actors,source,target,contact){
  const parry={success:true,item_kind:'shield'};
  const row={status:'resolved',combatant_id:source,target_combatant_id:target,result:{
    resolution_id:'trial-'+source,weapon_name:source==='astrid'?'Dödsbringaren':'Kortsvärd',
    weapon_key:'blade',attack_mode:'melee',hit_resolved:true,awaiting_parry:false,
    success:true,outcome:'success',parry_decision:'parried',parry}};
  const pair=resolvedPair(row,actors,[]);
  return (items,t)=>{
    const beat=1.30,elapsed=beat+(t-contact)*SPEED/1000;
    if(elapsed<0||elapsed>=3.14)return;
    const cue={...pair,row,beat,t:strikeTime(elapsed,beat)};
    for(const p of items)if(p.id===source||p.id===target)duelPose(p,cue);
  };
}

export function createWorld(){
  const {room,actors}=encounter(false);
  const roster=actors.map(({id,q,r,x,y,side})=>({id,column:q,row:r,side,x:x/radius,y:y/radius,
    model:side==='heroes'?id:'guard'}));
  for(const p of roster){
    const b=roster.find(a=>a.id===partners[p.id]);
    p.angle=Math.atan2(b.x-p.x,b.y-p.y);
  }
  function route(id,start,hexes){
    const cells=hexes.map(([q,r])=>{
      const cell=room.village.cells.find(c=>c.kind==='open'&&c.q===q&&c.r===r);
      return {x:cell.x,y:cell.z};
    });
    return {id,...movement(roster.find(p=>p.id===id).model,{id,start,cells},roster)};
  }
  const walks=[
    route('evalin',350,[[5,4],[5,3],[4,4],[5,4]]),
    route('astrid',6120,[[4,3],[4,2],[4,3]]),
    route('b',16700,[[1,5],[0,5],[1,5]])
  ];
  const attack=exchange(actors,'astrid','d',10000),counter=exchange(actors,'d','astrid',12000);
  const manual=new WeakMap();
  function plan(walk,stage){
    if(manual.has(walk))return manual.get(walk);
    const origin=walk.origin??frame(walk.start,stage).items;
    const initial=origin.map(({id,x,y,angle})=>({id,x,y,angle}));
    const model=roster.find(p=>p.id===walk.id)?.model;
    const path={initial,...movement(model,walk,initial)};
    manual.set(walk,path);
    return path;
  }
  function frame(now,stage,{focus,walk}={}){
    const t=now%duration,animated=stage>='E';
    const count=stage<'C'?0:stage==='C'?3:roster.length;
    const items=roster.slice(0,count).map((p,i)=>({
      ...idle(p.model,now+i*173),...p,shown:true,active:false
    }));
    const byId=id=>items.find(p=>p.id===id);
    let opponent,event=count===0?'Bystrid':count===3?'Tre hjältar':'Åtta figurer';
    let yaw=animated ? .16*Math.sin(2*Math.PI*t/duration) : 0;
    if(walk&&byId(walk.id)){
      const path=plan(walk,stage);
      for(const p of path.initial)if(byId(p.id))Object.assign(byId(p.id),p);
      const actor=byId(walk.id);
      path.pose(actor,now);
      focus??=actor.id;
      yaw=walk.yaw??(animated ? .16*Math.sin(2*Math.PI*walk.start/duration) : 0);
      event=actor.moving?'Egen förflyttning':'Förflyttning klar';
    }else if(animated){
      const [,source,target,label]=turns.find(([until])=>t<until);
      focus??=source;
      opponent=focus===source?target:focus===target?source:undefined;
      event=label;
      for(const path of walks)path.pose(byId(path.id),t,true);
      attack(items,t);counter(items,t);
      if(t>=13300&&t<16500){
        const p=byId('lyra');
        p.data=t<15300?mageFrame(t,0,{start:13300,clip:'fire',kind:'spirit'}):
          mageFrame(t,0,null,{start:15300,clip:'fire',prepared:true,success:true});
        if(t>=15300)event='Lyra släpper elden';
      }
      if(t>=16500&&t<19500)byId('fire').data=flameFrame(t,0,{start:16500,end:19500,clip:3});
      byId(source).active=true;
    }
    for(const p of items)if(p.data)p.data.angle=p.angle;
    return {items,focus:byId(focus)?.id??items[0]?.id,opponent,yaw,event};
  }
  return {room,actors,frame,duration,walkDuration:walk=>plan(walk,'E').duration};
}
