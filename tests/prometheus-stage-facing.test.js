import {expect,it} from 'vitest';
import {stageFacing} from '../features/map/prometheus/stage-facing.js';

function setup(){
  const actors=[],pieces=[],orient=stageFacing();
  const s={actors,actions:[],viewer:'p',fight:{id:'f',campaign_id:'game',round_number:1,active_actor_id:'lyra'}};
  function pair(id,x){
    for(const enemy of [false,true]){
      const model=enemy?'guard':id;
      const key=enemy?id+'-guard':id;
      actors.push({id:key,q:x,r:+enemy,side:enemy?'enemies':'heroes',status:'active',visible_to_players:true});
      pieces.push({model,id:key,x:x*100,y:enemy?50:0,r:25,angle:0,t:0,kind:'miss',kit:'right-dual',
        data:enemy||id==='astrid'?undefined:{angle:0}});
    }
  }
  ['astrid','lyra','fire','evalin'].forEach(pair);
  function frame(now=0,duel){
    const visible=actors.filter(a=>a.visible_to_players&&!a.state?.in_reserve);
    const items=pieces.filter(p=>visible.some(a=>a.id===p.id)).map(p=>({...p,data:p.data&&{...p.data}}));
    expect(orient(items,s,duel,now)).toBe(items);
    return Object.fromEntries(items.map(p=>[p.id,p]));
  }
  return {s,orient,frame,pieces};
}

it('keeps eight actors facing their own rivals even with Astrid in the scene',()=>{
  const {s,frame}=setup();
  const cast=frame();
  for(const name of ['astrid','evalin','lyra','fire']){
    expect(cast[name].partnerId).toBe(name+'-guard');
    expect(cast[name+'-guard'].partnerId).toBe(name);
    expect(cast[name+'-guard'].angle).toBeCloseTo(Math.PI);
  }
  s.focus='evalin-guard';
  const turned=frame(600);
  expect(turned.lyra.angle).toBeCloseTo(Math.atan2(200,50));
  expect(turned.lyra.data.angle).toBe(turned.lyra.angle);
  expect(turned['evalin-guard'].partnerId).toBe('lyra');
  expect(turned['fire-guard'].partnerId).toBe('fire');
  s.planning=true;
  expect(frame(900).lyra.partnerId).toBe('lyra-guard');
});

it('does not use a hidden, reserved or dead opponent and resets viewer-local turns',()=>{
  const {s,frame,orient}=setup();
  s.focus='evalin-guard';frame();
  s.actors[7].visible_to_players=false;s.actors[3].state={in_reserve:true};s.actors[5].status='dead';
  s.viewer='another';
  const actor=frame(1).lyra;
  expect(actor.partnerId).toBe('astrid-guard');
  expect(actor.angle).toBeCloseTo(Math.atan2(-100,50));
  s.actors[1].visible_to_players=false;orient.reset();
  expect(frame(2).lyra.partnerId).toBeUndefined();
});

it('preserves active weapon anchors, including the last frame of a duel, and travel turns',()=>{
  const {s,pieces,frame}=setup();
  s.focus='fire-guard';
  pieces[6].angle=1.2;pieces[6].cue={travel:true};
  pieces[0].angle=1.1;pieces[1].angle=-1.05;
  s.actors[1].status='dead';
  const out=frame(0,{row:{},a:{id:'astrid'},b:{id:'astrid-guard'}});
  expect(out.evalin.angle).toBe(1.2);
  expect(out.astrid.angle).toBe(1.1);
  expect(out['astrid-guard'].angle).toBe(-1.05);
  expect(out.astrid.partnerId).toBe('astrid-guard');
});

it.each([['lyra','strike',2350,1.18*1460/2.52],['fire',3,1480,1480*1.36/3],['evalin',1,1560,1560*1.21/2.58]])(
  'matches a visible melee reaction to %s and its real clip contact',(id,clip,end,contact)=>{
    const {s,frame,pieces}=setup(),target=id+'-guard';
    s.fight.active_actor_id=id;s.focus='astrid-guard';
    const cue={clip,start:0,end,rowId:'a',resolution:'r',source:id,target};
    pieces.find(p=>p.id===id).cue=cue;
    const result={resolution_id:'r',hit_resolved:true,awaiting_parry:false,attack_mode:'melee',
      hit_location:{key:'right_arm'},success:true,damage:{net_damage:2}};
    s.actions.push({id:'a',combat_id:'f',round_number:1,combatant_id:id,target_combatant_id:target,
      action_type:'attack',player_visible:true,status:'resolved',result});
    const cast=frame(contact);
    expect(cast[id].partnerId).toBe(target);
    expect(cast[target]).toMatchObject({partnerId:id,kind:'hit',target:true,hitZone:'right_arm'});
    expect(cast[target].t).toBeCloseTo(cast[target].beat);
    result.damage=null;result.parry_decision='parried';result.parry={item_kind:'shield',success:true};
    expect(frame(contact)[target]).toMatchObject({kind:'parry',defense:'shield',beat:1.30});
    result.attack_mode='ranged';expect(frame(contact)[target].target).toBeFalsy();
    result.attack_mode='melee';s.actions[0].player_visible=false;
    expect(frame(contact)[target].target).toBeFalsy();
  });

it('lets the visible casting target take precedence without manufacturing a melee response',()=>{
  const {s,frame,pieces}=setup();
  s.focus='fire-guard';
  pieces[2].cue={rowId:'spell',source:'lyra',target:'evalin-guard',clip:'fire',start:0,end:2200};
  const items=frame(510);
  expect(items.lyra.partnerId).toBe('evalin-guard');
  expect(items['evalin-guard'].partnerId).toBe('lyra');
  expect(items['evalin-guard'].target).toBeFalsy();
});
