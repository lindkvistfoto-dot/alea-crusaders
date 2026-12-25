import {it,expect} from 'vitest';
import {guardTakes} from '../features/map/prometheus/guard-take.js';
import {cameraSubjects} from '../features/map/prometheus/second-camera.js';
import {woundShot} from '../features/map/prometheus/second-wound.js';

it.each([['lyra','Lyra Gråväv'],['evalin','Evalin Hugger']])('shows one public guard attack and wound against %s', (model,name)=>{
  const common={visible_to_players:true,status:'active',r:0};
  const actors=[{...common,id:'g',q:0,side:'enemies',source_type:'monster',name_snapshot:'Skelettvakt'},
    {...common,id:'h',q:1,side:'heroes',source_type:'character',name_snapshot:name,current_kp:10}];
  const s={enabled:true,motion:true,viewer:'v',fight:{id:'f',status:'active',round_number:2,active_actor_id:'g'},
    actors,actions:[],cameraVisible:()=>true};
  const row={combat_id:'f',round_number:2,action_type:'attack',status:'resolved',id:'a',player_visible:true,
    combatant_id:'g',target_combatant_id:'h',result:{resolution_id:'r',weapon_name:'Kortsvärd',attack_mode:'melee',
      hit_resolved:true,awaiting_parry:false,success:true,outcome:'success',hit_location:{key:'abdomen'},
      damage:{net_damage:3,kp_before:13,kp_after:10,defeated:false}}};
  const director=guardTakes();
  director.observe(s);s.actions.push(row);director.observe(s);
  function frame(t){
    const items=actors.map(p=>({id:p.id,column:p.q,row:0,r:20,x:p.q*35,y:0,shown:true,model:p.q?model:'guard'}));
    const cue=director.frame(s,items,t,false);
    return {cue,wound:woundShot(s,cameraSubjects(items,s,cue),cue)};
  }
  expect(frame(0).cue.kind).toBe('hit');
  expect(frame(800).cue.t).toBeLessThan(.1);
  for(let t=816;t<1900;t+=16)frame(t);
  expect(frame(1900).wound).toMatchObject({label:'Mage',damage:{net_damage:3}});
  for(let t=1916;t<3000;t+=16)frame(t);
  director.observe(s);
  expect(frame(3000).cue).toBeUndefined();
  director.reset();director.observe(s);expect(frame(3050).cue).toBeUndefined();
  s.actions.push({...row,id:'b',player_visible:false,result:{...row.result,resolution_id:'r2'}});
  director.observe(s);expect(frame(3100).cue).toBeUndefined();
  s.actions.push({...row,id:'c',result:{...row.result,resolution_id:'r3',success:false,outcome:'fail'}});
  director.observe(s);expect(frame(3200).cue.kind).toBe('miss');
  s.cameraVisible=()=>false;expect(frame(3216).cue).toBeUndefined();
});

import {liveTravel} from '../features/map/adventure-live.js';

it.each([true,false])('keeps the full stride on a ten-hex walk, GM=%s',gm=>{
  const grid={xPitch:20,rowPitch:18},calls=[];
  let now=0;
  const travel=liveTravel({now:()=>now,motion:()=>80,steady:true,recoverArrival:!gm,onTravel:()=>{}});
  function render(x){
    const token={dataset:{},animate(frames,options){
      calls.push({frames,options});
      return {finished:new Promise(()=>{}),cancel(){}};
    }};
    travel.render([{id:'h',cell:[x,0],token}],grid,1);
  }
  render(0);render(10);
  now=100;render(10);now=230;
  const cells=Array.from({length:11},(_,i)=>[i,0]);
  expect(gm?travel.replay('h',cells):travel.move('h',cells)).toBe(true);
  expect(calls.at(-1).options.duration).toBe(2400);
  expect(calls.at(-1).frames[0].transform).toBe('translate(-200px,0px)');
  expect(calls.at(-1).frames.at(-1).transform).toBe('translate(0px,0px)');
  travel.clear();
});
