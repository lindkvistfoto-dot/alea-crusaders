import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {afterEach,expect,it,vi} from 'vitest';
import {magicStage} from '../features/map/prometheus/magic-stage.js';
import {guardTakes} from '../features/map/prometheus/guard-take.js';
import {lyraModel} from '../features/map/prometheus/lyra-40.js';
import {retarget} from '../features/map/prometheus/lyra-139/retarget.js';
import {evalinModel} from '../features/map/prometheus/evalin-42.js';
import {decodeElement} from '../features/map/prometheus/element-data.js';
import {sharedRig} from '../features/map/prometheus/element-rig.js';

afterEach(()=>vi.unstubAllGlobals());

function scene(model,decision,{armor=false,fatal=false,warm=true,lit=true,fallenFire=false,priorLit=true,priorVisible=true}={}){
  const guard=guardTakes();
  const g={id:'g',side:'enemies',source_type:'monster',name_snapshot:'Skelettvakt',
    visible_to_players:true,status:'active',current_kp:6,q:1,r:0};
  const v={...g,id:'v',q:0,side:'heroes',source_type:model==='fire'?'npc':'character',
    state:model==='fire'?{summon_template_key:'eldsalamander_frammanad',summoning_action_id:'cast'}:{},
    name_snapshot:model==='evalin'?'Evalin Hugger':'Lyra Gråväv'};
  const s={actors:[g,v],viewer:'p',enabled:true,motion:true,actions:[],
    fight:{id:'f',round_number:1,active_actor_id:'g'},cameraVisible:()=>priorVisible,visibleFire:()=>priorLit,
    visibleFallenFire:id=>id==='v'&&fallenFire};
  const source={id:'g',model:'guard',column:1,row:0,r:36,x:50,y:0,shown:true};
  const target={id:'v',model,column:0,row:0,r:36,x:0,y:0,shown:true,
    data:{clip:model==='lyra'?'idle':0,t:1,time:1,armed:true,mirror:true}};
  guard.observe(s);
  if(warm)guard.painted(null,[source,target],s);
  s.cameraVisible=()=>true;s.visibleFire=()=>lit;

  const success=decision==='parried',active=success||decision==='failed';
  const damage=armor?0:fatal?6:2;
  const parry={success,item_kind:'weapon',item_key:'w'};
  const result={attack_mode:'melee',weapon_name:'Kortsvärd',resolution_id:'strike',
    hit_resolved:true,awaiting_parry:false,success:true,outcome:'success',parry_decision:decision};
  if(active)Object.assign(result,{parry_action_id:'p',parry});
  if(!success){
    v.current_kp-=damage;
    if(fatal)v.status='dead';
    result.damage={kp_before:6,kp_after:v.current_kp,net_damage:damage,defeated:fatal};
  }
  const action={id:'a',round_number:1,action_type:'attack',status:'resolved',combatant_id:'g',
    target_combatant_id:'v',player_visible:true,result,combat_id:'f'};
  const response={...action,id:'p',action_type:'parry',combatant_id:'v',target_combatant_id:'g',
    result:{...parry,reaction_to_action_id:'a'}};
  s.actions=active?[action,response]:[action];
  guard.observe(s);
  const map={querySelector:()=>({dataset:{x:'0',y:'0'},isConnected:true})};
  function next(now){
    const a={...source},fallen=fatal&&guard.companion(s,map,now);
    const b=fatal&&!fallen?null:{...target,...fallen};
    const items=b?[a,b]:[a];
    const take=guard.frame(s,items,now,false);
    guard.painted(take,items,s);
    return b?.target?b:undefined;
  }
  function contact(){
    for(let i=0;i<800;i+=50)next(i);
    return next(800);
  }
  return {s,v,guard,action,response,contact,next};
}

it.each(['lyra','evalin','fire'])('%s separates a real block, an attempt, an unopposed hit and armour',model=>{
  const parry=scene(model,'parried').contact();
  expect(parry).toMatchObject({kind:'parry',t:1.30,attemptedParry:false});
  if(model==='lyra')expect(parry.data.staffDefence).toMatchObject({dt:0,block:true,failed:false});
  else expect(parry.data.clip).toBe(model==='evalin'?'block':4);
  for(const decision of ['failed','declined','unavailable'])for(const armor of [true,false]){
    const f=scene(model,decision,{armor});
    const before=JSON.stringify(f.s);
    const hit=f.contact(),failed=decision==='failed';
    expect(hit).toMatchObject({kind:'hit',t:1.30,attemptedParry:failed,defense:armor?'armor':null});
    if(model==='lyra')expect(hit.data.staffDefence).toEqual({dt:0,block:false,failed,armor});
    else expect(hit.data).toMatchObject({clip:model==='evalin'?'hit':5,attemptedParry:failed,armoredHit:armor});
    expect(JSON.stringify(f.s)).toBe(before);
  }
});

it('waits for a matching public failed reaction and cancels it on revocation',()=>{
  const {s,response,next}=scene('lyra','failed');
  s.actions.pop();
  expect(next(0)).toBeUndefined();
  s.actions.push(response);
  expect(next(50)?.attemptedParry).toBe(true);
  response.player_visible=false;
  expect(next(100)).toBeUndefined();
  response.player_visible=true;
  expect(next(150)).toBeUndefined();
  const other=scene('evalin','failed');
  other.response.result.item_key='wrong';
  expect(other.next(0)).toBeUndefined();
});

it.each(['evalin','fire'])('%s fallback keeps armour distinct and revokes an unconfirmed defence',model=>{
  vi.stubGlobal('CSS',{escape:s=>s});
  const visual={isConnected:true,dataset:{x:0,y:0,size:36},querySelector:()=>({querySelector:()=>true})};
  const token={isConnected:true,querySelector:()=>visual};
  for(const decision of ['failed','parried','declined']){
    const {s,response}=scene(model,decision,{armor:decision!=='parried'});
    // A different enemy leaves the reaction with the companion observer.
    s.actors[0].name_snapshot='Orch';
    s.evalinKit=()=>({key:'w',armed:true,mirror:false});
    s.root={querySelector:()=>({querySelector:()=>token})};
    const stage=magicStage({view:()=>s,mode:'max3d'});
    const actions=s.actions;
    s.actions=[];stage.sync(true);
    s.actions=actions;stage.sync(true);
    const pose=()=>stage.idleActors(s,performance.now())[0]?.data;
    const parry=decision==='parried';
    expect(pose()).toMatchObject({attemptedParry:decision==='failed',armoredHit:!parry,
      clip:model==='evalin'?(parry?'block':'hit'):(parry?4:5)});
    if(decision!=='declined'){
      response.player_visible=false;
      expect(pose().clip).toBe(0);
      response.player_visible=true;
      expect(pose().clip).toBe(0);
    }
    stage.stop();
  }
});

it('uses the confirmed fallen flame only for a previously shown lethal transition, never a living one',()=>{
  vi.stubGlobal('CSS',{escape:s=>s});
  const options={fatal:true,lit:false,fallenFire:true};
  const f=scene('fire','failed',options);
  expect(f.contact()).toMatchObject({attemptedParry:true,fallingCompanion:true,data:{clip:5}});
  f.s.visibleFallenFire=()=>false;
  expect(f.next(850)).toBeUndefined();
  for(const delta of [{fatal:false},{fallenFire:false},{warm:false},{priorLit:false},{priorVisible:false}])
    expect(scene('fire','failed',{...options,...delta}).next(0)).toBeUndefined();
  const replacement=scene('fire','failed',options);
  replacement.v.state.summoning_action_id='unrelated';
  expect(replacement.next(0)).toBeUndefined();
  const expired=scene('fire','failed',options);
  expired.v.state.summon_expired=true;
  expect(expired.next(0)).toBeUndefined();
});

it('keeps a lethal interception off screen during a split read and never revives a revoked take',()=>{
  vi.stubGlobal('CSS',{escape:s=>s});
  for(const reason of ['released','hidden','expired','wrong']){
    const {s,response,next}=scene('evalin','failed',{fatal:true});
    s.actions.pop();
    expect(next(0)).toBeUndefined();
    expect(next(50)).toBeUndefined();
    if(reason==='hidden')response.player_visible=false;
    if(reason==='wrong')response.combatant_id='another';
    s.actions.push(response);
    expect(!!next(reason==='expired'?4100:100)).toBe(reason==='released');
    if(reason==='released')s.actions.pop();
    else response.player_visible=true;
    expect(next(4200)).toBeUndefined();
  }
});

it('shows a lethal failed attempt only across a visible, already drawn transition',()=>{
  vi.stubGlobal('CSS',{escape:s=>s});
  const fresh=()=>scene('lyra','failed',{fatal:true});
  const {v,contact,next}=fresh();
  expect(contact()).toMatchObject({kind:'hit',fallingCompanion:true,attemptedParry:true,t:1.30});
  for(let i=850;i<1200;i+=50)next(i);
  expect(next(1200)).toBeUndefined();
  expect(v).toMatchObject({status:'dead',current_kp:0});
  expect(scene('lyra','failed',{fatal:true,warm:false}).next(0)).toBeUndefined();
  for(const revoke of [f=>f.s.viewer='other',f=>f.v.visible_to_players=false,f=>f.response.player_visible=false,
    f=>f.s.cameraVisible=()=>false,f=>f.s.fight.active_actor_id='v',f=>f.v.q=2]){
    const f=fresh();
    expect(f.next(0)).toBeTruthy();
    revoke(f);
    expect(f.next(100)).toBeUndefined();
  }
  const expired=scene('fire','failed',{fatal:true});
  expired.v.state.summon_expired=true;
  expect(expired.next(0)).toBeUndefined();
});

function load(file){
  const d=gunzipSync(readFileSync('features/map/prometheus/'+file));
  return d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength);
}
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
function point(rows,joint,[x,y,z]){
  return [0,4,8].map(k=>{
    const i=12*joint+k;
    return rows[i]*x+rows[i+1]*y+rows[i+2]*z+rows[i+3];
  });
}

it('keeps the shaft in Lyra’s hand through the catch, slip and recoil on both rigs',()=>{
  const rig=lyraModel(load('lyra-40.bin')),q=new Float32Array(57*8);
  const grip=[.254096,-.314267,1.092139],tip=[.273,-.535,2.096];
  for(const t of [0,2.5,5]){
    const idle=rig.sample('idle',t).slice();
    const staff=rows=>point(rows,159,tip);
    expect(staff(rig.sample('idle',t,{brace:1}))[0]).toBeLessThan(staff(idle)[0]-.2);
    for(const failed of [false,true]){
      for(let dt=-600;dt<=720;dt+=15){
        const m=rig.sample('idle',t,{staffDefence:{dt,block:!failed,failed}});
        expect(dist(point(m,125,grip),point(m,159,grip))).toBeLessThan(.001);
        expect(m.slice(0,72)).toEqual(idle.slice(0,72)); // boots
        retarget(m,q);
        expect(q.every(v=>Number.isFinite(v)&&Math.abs(v)<16)).toBe(true);
        if(dt===-120)expect(staff(m)[0]).toBeLessThan(-.4);
        if(dt===0)expect(staff(m)[0]<0).toBe(!failed);
        if(dt===720)expect(m).toEqual(idle);
      }
    }
    const hit=rig.sample('idle',t,{staffDefence:{dt:90,block:false,failed:false}});
    expect(dist(point(hit,8,[0,0,1.6]),point(idle,8,[0,0,1.6]))).toBeGreaterThan(.1);
  }
});

it('moves the actual spear and flame wrists before a failed impact and during the waiting guard',()=>{
  const evalin=evalinModel(load('evalin-42.bin'));
  const {spec,V,indices}=decodeElement(load('element-41.bin')),fire=sharedRig(spec,V,indices,true);
  function spear(data){
    evalin.sample(data.clip,data.t,{...data,evalin136:true});
    return evalin.trace.tip;
  }
  const wrist=data=>fire.pose(data.clip,data.t,data).q.w0.v.slice();
  for(const [model,measure] of [['evalin',spear],['fire',wrist]]){
    const idle={clip:0,t:1};
    expect(dist(measure(idle),measure({...idle,brace:.9}))).toBeGreaterThan(.08);
    const before=decision=>{
      const f=scene(model,decision);
      for(let i=0;i<650;i+=50)f.next(i);
      return measure(f.next(650).data);
    };
    expect(dist(before('failed'),before('declined'))).toBeGreaterThan(.14);
    const hit=measure(scene(model,'failed').contact().data);
    expect(dist(hit,measure(scene(model,'parried').contact().data))).toBeGreaterThan(.12);
  }
});
