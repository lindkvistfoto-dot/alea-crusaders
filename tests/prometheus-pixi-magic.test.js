import {afterEach,it,expect,vi} from 'vitest';
import {magicStage} from '../features/map/prometheus/magic-stage.js';
import {framing,project} from '../features/map/prometheus/pixi-camera.js';

afterEach(()=>{
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function fixture(){
  vi.useFakeTimers();
  vi.stubGlobal('CSS',{escape:s=>s});
  function element(){
    return {isConnected:true,style:{},dataset:{},children:[],
      append(el){this.children.push(el);el.parentNode=this;},
      remove(){this.parentNode.children=this.parentNode.children.filter(el=>el!==this);this.isConnected=false;},
      querySelector(){},setAttribute(k,v){this[k]=String(v);}};
  }
  vi.stubGlobal('document',{hidden:false,createElementNS:element,addEventListener:vi.fn()});
  const nodes={};
  const actors=['Lyra Gråväv','Evalin Hugger','Eldsalamander'].map((name_snapshot,q)=>{
    const id=['lyra','evalin','fire'][q];
    const visual=element(),face=element(),token=element();
    visual.dataset={x:100+q*50,y:80,size:50,preparing:'0',icarus:'ground'};
    face.querySelector=selector=>id==='fire'&&selector.includes('data-summon-pose');
    visual.querySelector=()=>face;token.querySelector=()=>visual;
    nodes[id]={visual,face,token};
    return {id,status:'active',current_kp:9,q,r:0,side:'heroes',name_snapshot,
      visible_to_players:true,source_type:q===2?'npc':'character',
      state:q===2?{summon_template_key:'eldsalamander_frammanad',effect_grade:3}:{}};
  });
  const map={querySelector:s=>nodes[s.match(/data-token-id="(.*?)"/)?.[1]]?.token,
    viewBox:{baseVal:{x:0,y:0,width:400,height:250}},clientWidth:800,clientHeight:500};
  const kit={key:'spear',armed:true,mirror:true};
  const s={actors,actions:[],viewer:'p',fight:{id:'f',campaign_id:'game',round_number:1,active_actor_id:'lyra'},
    enabled:true,motion:true,root:{querySelector:()=>map},evalinKit:()=>kit,visibleFire:()=>true};
  const clock={begin:vi.fn(()=>42),allows:()=>true,contact:vi.fn()};
  const worker={postMessage:vi.fn(),terminate:vi.fn()},workerFactory=vi.fn(()=>worker);
  const stage=magicStage({view:()=>s,clock,mode:'film3d',workerFactory});
  stage.sync(true);
  function frame(id,offset=0){
    return stage.idleActors(s,performance.now()+offset).find(p=>p.id===id);
  }
  function attack(source,weapon_name,extra={}){
    s.fight.active_actor_id=source;
    s.actions.push({id:'swing',combat_id:'f',round_number:1,action_type:'attack',player_visible:true,
      combatant_id:source,target_combatant_id:source==='lyra'?'evalin':'lyra',status:'resolved',
      result:{resolution_id:'roll',weapon_name,weapon_key:'spear',attack_mode:'melee',
        success:true,awaiting_parry:false,hit_resolved:true,...extra}});
    stage.sync(true);
  }
  return {s,nodes,kit,stage,clock,worker,workerFactory,frame,attack,map};
}

it('loads cold allies without an extra worker, respecting visibility, loadouts and summon discovery',()=>{
  const {s,stage,frame,nodes,workerFactory}=fixture();
  expect(frame('evalin').data).toMatchObject({armed:true,mirror:true});
  expect(frame('fire').scale).toBeCloseTo(1.57);
  const lyra=frame('lyra');
  expect(lyra.active).toBe(false);
  expect(stage.handles(s.actors[0],s.actors[1],'Stav','melee')).toBe(false);
  stage.share(lyra.owner,true);
  expect(stage.handles(s.actors[0],s.actors[1],'Stav','melee')).toBe(true);
  s.visibleFire=()=>false;
  expect(frame('fire')).toBeUndefined();
  s.visibleFire=()=>true;
  nodes.fire.face.querySelector=()=>null;
  expect(frame('fire')).toBeUndefined();
  s.evalinKit=()=>null;s.actors[0].visible_to_players=false;stage.sync();
  expect(stage.idleActors(s,performance.now())).toHaveLength(0);
  expect(workerFactory).not.toHaveBeenCalled();
  stage.stop();
});

it.each([
  ['lyra','Stav',{},'strike',720],
  ['evalin','Kastspjut',{attack_mode:'ranged'},42,850],
  ['fire','Klor',{},3,740]
])('only a submitted %s pose can release its attack clock', (id,name,extra,clip,impact)=>{
  const {stage,clock,frame,attack,workerFactory}=fixture();
  stage.share(frame(id).owner,true);attack(id,name,extra);
  const early=frame(id,100);
  expect(early.active).toBe(true);expect(early.data.clip).toBe(clip);
  stage.painted(early);
  const strike=frame(id,impact);
  expect(clock.contact).not.toHaveBeenCalled();
  stage.painted(strike);stage.painted(frame(id,impact+30));
  expect(clock.contact).toHaveBeenCalledExactlyOnceWith(42);
  expect(frame(id,2600).active).toBe(false);
  expect(workerFactory).not.toHaveBeenCalled();
  stage.stop();
});

it('cancels a revoked impact and follows both travel clocks without replay',()=>{
  const {s,stage,clock,frame,attack,workerFactory}=fixture();
  stage.share(frame('lyra').owner,true);attack('lyra','Stav');
  const stale=frame('lyra',900);
  s.actions[0].player_visible=false;
  expect(frame('lyra',901).active).toBe(false);stage.painted(stale);
  expect(clock.contact).not.toHaveBeenCalled();
  for(const id of ['fire','evalin']){
    const release=stage.travel(id,performance.now(),1200,[[10,2],[60,2],[60,102]],[0,400,1200],false);
    const item=frame(id,270);
    expect(item.active).toBe(true);expect(item.angle).toBeCloseTo(Math.PI/2);
    if(id==='evalin')expect(item.data.walk[0]).toBeGreaterThan(0);
    else expect(item.data.clip).toBe(2);
    release();
    expect(frame(id,400).active).toBe(false);
  }
  expect(workerFactory).not.toHaveBeenCalled();
  stage.stop();
});

it('keeps the existing spell clock and projects Lyra’s palm onto the SVG floor exactly once',()=>{
  const {s,nodes,stage,frame,map,workerFactory}=fixture();
  const v=nodes.lyra.visual;
  Object.assign(v.dataset,{preparing:'1',castingId:'cast',sigilStart:0,icarus:'air'});
  s.actions=[{id:'cast',combat_id:'f',combatant_id:'lyra',status:'planned',player_visible:true,
    source_data:{casting_spell:true,spell_name:'Eld'}}];
  stage.sync();
  const item=Object.assign(frame('lyra',1200),{x:100,y:80,r:50,angle:.38,
    marker:{hand:[.32,1.14,.28],palm:[.68,.37]}});
  expect(item.active).toBe(true);expect(item.data.charge).toBeGreaterThan(0);
  stage.share(item.owner,true);
  stage.painted(item,{});
  const marker=v.children[0];
  expect(Number(marker.dataset.palmX)).toBeCloseTo(.68);
  expect(Number(marker.dataset.palmY)).toBeCloseTo(.37);
  for(const mode of ['fight','duel','portrait']){
    const rect=framing(map,[item],{limit:3840,shadows:'ultra'},mode,'lyra');
    stage.painted(item,rect);
    const x=+marker.x+marker.dataset.palmX*marker.width;
    const z=+marker.y+marker.dataset.palmY*marker.height;
    const point=project(rect.cam,(x-rect.cx)/rect.r,0,(z-rect.cy)/rect.r);
    const c=Math.cos(item.angle),sin=Math.sin(item.angle);
    const hand=project(rect.cam,(item.x-rect.cx)/rect.r+.32*c+.28*sin,1.14,(item.y-rect.cy)/rect.r+.28*c-.32*sin);
    expect(point[0]).toBeCloseTo(hand[0]);expect(point[1]).toBeCloseTo(hand[1]);
  }
  expect(v.children).toHaveLength(1);
  stage.share(item.owner,false);expect(v.children).toHaveLength(0);
  expect(workerFactory).not.toHaveBeenCalled();
  stage.stop();
});

it('hands a running cue to a single worker only after fallback and disposes it on reconfiguration',()=>{
  const {stage,worker,workerFactory,frame}=fixture();
  stage.flame('fire',6,performance.now(),1000);
  expect(frame('fire',500).data.clip).toBe(6);
  expect(workerFactory).not.toHaveBeenCalled();
  stage.useShared(false);stage.useShared(false);
  expect(frame('fire')).toBeUndefined();
  vi.advanceTimersByTime(1);
  expect(workerFactory).toHaveBeenCalledTimes(1);
  expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({model:'fire',clip:6}));
  stage.configure('high3d');stage.sync();
  expect(worker.terminate).toHaveBeenCalledTimes(1);
  expect(frame('fire').active).toBe(false);
  expect(workerFactory).toHaveBeenCalledTimes(1);
  stage.stop();
});
