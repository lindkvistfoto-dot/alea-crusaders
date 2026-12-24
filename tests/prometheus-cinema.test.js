import {afterEach,expect,it,vi} from 'vitest';
import {secondCamera} from '../features/map/prometheus/second-camera.js';
import {cinemaFeed} from '../features/map/prometheus/cinema-feed.js';
import {coinRecoil,followBlade,secondDirection} from '../features/map/prometheus/second-direction.js';
import {strikeTime,tacticalLens} from '../features/map/prometheus/duel-camera.js';
import {framing,groundMatrix,project,screenPoint} from '../features/map/prometheus/pixi-camera.js';
import {IMPACT,END} from '../features/map/prometheus/coin.js';
import {presets} from '../features/map/prometheus/quality.js';

afterEach(()=>vi.unstubAllGlobals());

async function encounter(reverse=false){
  const first=reverse?'guard':'astrid',other=reverse?'astrid':'guard';
  const [a,b]=[first,other].map((model,i)=>({model,id:i?'b':'a',r:40,x:245+i*40*Math.sqrt(3),y:272,
    angle:i?-Math.PI/2:Math.PI/2,shown:true,visible_to_players:true,status:'active',t:0,kind:'miss'}));
  const feed=cinemaFeed();
  const roll={id:'one',phase:'attack',target:'b'};
  const row={id:'one',slot_key:'primary',action_type:'attack',combat_id:'fight',round_number:3,
    combatant_id:'a',status:'planned',player_visible:true};
  const label={};
  const section={dataset:{battleId:'fight',view:'camera'},selectView(mode){this.dataset.view=mode;},
    querySelector:q=>q==='.combat-camera-feed'?host:label};
  const host={clientWidth:352,clientHeight:264,append(node){node.parentNode=this;},closest:()=>section};
  const canvas={setAttribute(){},remove(){canvas.parentNode=null;}};
  const scene={canvas,limit:2048,name:'WebGPU',draw:vi.fn(items=>items)};
  const state={enabled:true,motion:true,actors:[a,b],fight:{id:'fight',active_actor_id:'a',round_number:3,status:'active'},
    root:{querySelector:()=>section},actions:[],cameraVisible:p=>!!p.visible_to_players,
    defeatedImage:{},get cinema(){return feed.read(this,this.roll);}};
  const camera=secondCamera(async()=>scene);
  function frame(now,cue,items=[a,b]){
    camera.update(state,items,cue,now,false,true);
    const [actors,rect]=scene.draw.mock.lastCall||[];
    return {actors,rect,cam:rect?.cam,shot:rect?.shot};
  }
  frame(0);await Promise.resolve();
  return {a,b,row,state,frame,camera,roll,scene,canvas,section};
}

it.each([false,true])('directs the turn, pending dice and one confirmed knockout in either direction (reverse=%s)',async reverse=>{
  const {a,b,row,state,frame,camera,roll,scene,canvas}=await encounter(reverse);
  expect(frame(50).shot).toBe('opening');
  expect(frame(3000).cam.D).toBeLessThan(5);
  state.actions=[row];expect(frame(3600).shot).toBe('select');
  expect(frame(4100).actors[0].windup).toBeGreaterThan(0);
  state.focus='b';const target=frame(4300);
  expect(target.shot).toBe('target');
  expect(target.cam.tx).toBeLessThan(-.5);
  state.roll=roll;
  const attack=frame(4500);
  expect(attack.shot).toBe('attack');
  expect(frame(6200).cam.tx).toBeGreaterThan(attack.cam.tx);
  state.actions=[{...row}];
  const reverseShot=frame(9700);
  expect(reverseShot.cam.tx).toBeGreaterThan(.6);
  const hold=frame(19500);
  expect(hold.cam.D).toBeGreaterThan(reverseShot.cam.D);
  expect(hold.actors[0].windup).toBeLessThan(1.17);
  expect(hold.actors[1].brace).toBeGreaterThan(0);
  expect(a.windup).toBeUndefined();expect(b.brace).toBeUndefined();
  expect(hold.actors.every(p=>!p.cameraZone&&!p.target&&!p.t)).toBe(true);
  expect(hold.rect.coin).toBeUndefined();
  const offer={...row,target_combatant_id:'b',status:'resolved',result:{success:true,awaiting_parry:true,hit_resolved:false}};
  state.actions=[offer];state.roll=null;state.focus=null;
  b.angle=.18;
  const decision=frame(20100);
  expect(decision.shot).toBe('parry');
  expect(decision.actors[1].angle).toBeCloseTo(-Math.PI/2);
  expect(b.angle).toBe(.18);
  state.roll={...roll,phase:'defence'};expect(frame(20200).shot).toBe('defence');
  state.roll.phase='damage';expect(frame(20300).shot).toBe('damage');
  state.roll=null;state.actions=[];
  Object.assign(b,{held:true,status:'dead',current_kp:0});
  expect(frame(20334).shot).toBe('damage');
  delete b.held;
  const cue={id:'c',row:offer,victim:b.id,kind:'down'};
  Object.assign(b,{status:'dead',kind:'down',target:true,hitZone:'left_arm',beat:1.3});
  const strike=(ms,t)=>{
    a.t=b.t=t;
    return frame(ms,cue);
  };
  expect(strike(20368,.05).shot).toBe('strike');
  expect(strike(20960,1).rect.blade).toBeGreaterThan(.6);
  strike(21104,1.29);
  const contact=strike(21120,1.30);
  expect(contact.actors[1].cameraZone).toBe('left_arm');
  expect(contact.actors[0].windup).toBeUndefined();
  expect(strike(21780,2.4).cam.mid).toBeLessThan(contact.cam.mid);
  expect(strike(22300,3.3).rect.coin.pose.height).toBeGreaterThan(0);
  b.shown=false;
  expect(strike(22740,IMPACT).rect.coin.pose.height).toBe(0);
  a.t=0;
  camera.recheck(state,[a]);expect(canvas.parentNode).toBeNull();
  state.actions=[];state.roll=null;
  const win=frame(23600,null,[a]);
  expect(win.shot).toBe('victory');
  expect(frame(24400,null,[a]).shot).toBe('victory');
  const hero=frame(26900,null,[a]);
  expect(hero.shot).toBe('hero');
  expect(hero.cam.D).toBeLessThan(win.cam.D);
  expect(scene.draw.mock.lastCall[0]).toHaveLength(1);
});

it('takes a quick result immediately and drops anticipation on inspection, loss of sight, or a new turn',async()=>{
  const {a,b,state,frame,row,roll,scene,section,canvas,camera}=await encounter();
  state.actions=[row];state.roll=roll;
  frame(100);expect(frame(850).actors[0].windup).toBeGreaterThan(0);
  b.visible_to_players=false;camera.recheck(state,[a,b]);
  expect(canvas.parentNode).toBeNull();
  expect(frame(910).actors).toHaveLength(1);
  b.visible_to_players=true;
  const cue={row:{...row,target_combatant_id:'b'},kind:'miss'};
  Object.assign(b,{target:true,beat:1.343,t:.1});
  expect(frame(1000,cue).shot).toBe('strike');
  section.dataset.view='gallery';
  frame(1100,cue);expect(canvas.parentNode).toBeNull();
  expect(section.dataset.view).toBe('gallery');
  Object.assign(section.dataset,{view:'hit',victim:'b',zone:'head'});
  const inspect=frame(1200,cue);
  expect(inspect.shot).toBeUndefined();
  expect(inspect.actors[0].cameraZone).toBe('head');
  section.dataset.view='camera';state.fight.active_actor_id='b';state.fight.round_number++;
  frame(1300);
  expect(scene.draw.mock.lastCall[0][0].id).toBe('b');
  expect(scene.draw.mock.lastCall[0][0].windup).toBeUndefined();
});

it('keeps cuts stable under redraw, varies repeated takes and never predicts a victory',async()=>{
  const {a,b,state,row}=await encounter();
  const director=secondDirection();
  Object.assign(b,{target:true,beat:1.3,t:1.25,kind:'hit'});
  const read=(id,now)=>director.read(state,[a,b],null,{row:{...row,id}},now,false).variant;
  const first=read('one',0);
  expect(read('one',80)).toBe(first);
  expect(read('two',1000)).not.toBe(first);
  b.kind='down';
  read('three',1200);
  expect(director.read(state,[a],null,null,1500,false).phase).toBe('hero');
  expect(director.read(state,[a],null,null,2000,true)).toBeUndefined();
  a.moving=true;
  expect(director.read(state,[a],null,null,2100,false).phase).toBe('track');
  a.model='evalin';
  expect(director.read(state,[a],null,null,2200,false)).toBeUndefined();
});

it('retimes the pose monotonically around contact without shifting any cue or extending playback',()=>{
  for(const beat of [1.3,1.343]){
    for(const t of [0,.5,beat,2,IMPACT,END])expect(strikeTime(t,beat)).toBe(t);
    expect(strikeTime(beat+.01,beat)-beat).toBeLessThan(.005);
    for(let i=1;i<=2000;i++){
      const before=strikeTime((i-1)*.001,beat);
      if(!(strikeTime(i*.001,beat)>before))throw Error('reversed clip at '+i);
    }
  }
  expect(coinRecoil(IMPACT)).toBe(0);
  expect(coinRecoil(IMPACT+.04)).toBeGreaterThan(0);
  expect(coinRecoil(IMPACT+.4)).toBe(0);
  const cam={mid:1.15},palette=new Float32Array(76*16);
  palette[70*16+13]=8;
  followBlade(cam,{model:'astrid'},{palette},1);
  expect(cam.mid).toBeCloseTo(1.39);
});

it('keeps the SVG, ground, picking and models aligned during a knockout push and yields to manual navigation',async()=>{
  const {a,b,row}=await encounter();
  const map={clientWidth:720,clientHeight:600,viewBox:{baseVal:{x:0,y:0,width:720,height:600}}};
  const lens=tacticalLens();
  const base=()=>framing(map,[a,b],presets.max3d.pixi,'map',a.id,b.id,.73);
  const first=base(),cue={id:'cue',row,cinema:true,kind:'down',victim:b.id,beat:1.3,t:1.3};
  expect(lens.frame(first,[a,b],cue,0)).toBe(first);
  cue.t=IMPACT;
  const push=lens.frame(base(),[a,b],cue,1500);
  const {cam}=push,mat=groundMatrix(cam);
  expect(push.w).toBe(first.w);expect(push.h).toBe(first.h);
  expect(cam.k).toBeCloseTo(first.cam.k*1.09);
  for(const {x,y} of [a,b,{x:190,y:400}]){
    const [u,v]=project(cam,(x-cam.cx)/cam.r,0,(y-cam.cy)/cam.r);
    expect(u).toBeCloseTo(x*mat[0]+y*mat[4]+mat[12]);
    expect(v).toBeCloseTo(x*mat[1]+y*mat[5]+mat[13]);
    const p=screenPoint(cam,{left:0,top:0,width:720,height:600},u,v);
    expect(p.x).toBeCloseTo(x);expect(p.y).toBeCloseTo(y);
  }
  const bounds={left:35,top:82,width:720,height:600};
  const after=screenPoint(cam,bounds,130,450,1.12);
  const manual=screenPoint(first.cam,bounds,130,450,1.12);
  expect(after.x).toBeCloseTo(manual.x);
  expect(after.y).toBeCloseTo(manual.y);
  cue.t=END;
  expect(lens.frame(base(),[a,b],cue,2000)).toEqual(first);
  cue.t=IMPACT;
  map.viewBox.baseVal.x+=25;
  const user=base();
  expect(lens.frame(user,[a,b],cue,2200)).toBe(user);
  expect(lens.frame(user,[a,b],cue,5200)).toBe(user);
  lens.reset();
  expect(lens.frame(user,[a,b],cue,5250,p=>p===a)).toBe(user);
  lens.reset();cue.cinema=false;
  expect(lens.frame(user,[a,b],cue,5300)).toBe(user);
});

async function injury(reverse=true){
  const scene=await encounter(reverse);
  const {a,b,row,state}=scene;
  const damage={gross_damage:8,armor_absorption:3,net_damage:5,kp_before:18,kp_after:13,defeated:false};
  const result={resolution_id:'strike',success:true,outcome:'success',attack_mode:'melee',
    awaiting_parry:false,hit_resolved:true,hit_location:{key:'right_arm',roll:6},damage};
  Object.assign(row,{target_combatant_id:b.id,status:'resolved',result});
  state.actions=[row];state.focus=null;
  Object.assign(b,{target:true,kind:'hit',hitZone:'right_arm',beat:1.3,current_kp:13,kit:'right-same-weapon'});
  const cue={row,kind:'hit',victim:b.id};
  const strike=(ms,t)=>{a.t=b.t=t;return scene.frame(ms,cue);};
  function idle(ms){
    a.t=b.t=0;
    Object.assign(b,{target:false,kind:'miss',beat:undefined,hitZone:undefined});
    return scene.frame(ms);
  }
  return {...scene,damage,strike,idle};
}

it.each([true,false])('cuts to the actual surviving rig, then leaves the shot without changing tabs (incoming=%s)',async reverse=>{
  const {a,b,section,canvas,strike,idle}=await injury(reverse);
  expect(strike(100,1.30).shot).toBe('strike');
  expect(strike(300,1.63).rect.wound).toBeUndefined();
  const close=strike(750,2.38);
  expect(close.shot).toBe('wound');
  expect(close.cam.face).toBe(true);
  expect(close.cam.focus).toBe(b.id);
  expect(close.rect.wound.label).toBe('Höger arm');
  expect(close.rect.wound.damage.net_damage).toBe(5);
  expect(close.rect.coin).toBeUndefined();
  expect(close.actors[0].wound).toBeUndefined();
  expect(close.actors[1].ember).toBeGreaterThan(.6);
  expect([a.wound,b.wound,b.cameraZone]).toEqual([undefined,undefined,undefined]);
  const host=canvas.parentNode;
  const recovery=strike(1200,3.126);
  const hold=idle(1500);
  expect(hold.shot).toBe('wound');
  expect(hold.rect.wound.progress).toBeGreaterThan(recovery.rect.wound.progress);
  expect(hold.actors[1].cameraZone).toBe('right_arm');
  expect(hold.actors[1].target).toBe(false);
  expect(canvas.parentNode).toBe(host);
  expect(section.dataset.view).toBe('camera');
  expect(idle(2610).shot).toBe('hero');
  expect(idle(2700).actors.map(p=>p.id)).toEqual([a.id]);
});

it.each(['action','gallery','invalid','reduced','turn','hidden','walk'])('immediately gives up the wound shot on %s',async reason=>{
  const {a,b,state,section,canvas,row,strike,idle}=await injury();
  expect(strike(100,2.9).shot).toBe('wound');
  if(reason==='action')state.actions.push({...row,id:'next',status:'planned',result:null});
  if(reason==='gallery')section.dataset.view='gallery';
  if(reason==='invalid')row.player_visible=false;
  if(reason==='reduced')state.motion=false;
  if(reason==='turn')state.fight.active_actor_id=b.id;
  if(reason==='hidden')state.cameraVisible=p=>p.id!==b.id;
  if(reason==='walk')a.moving=true;
  const next=idle(170);
  if(reason==='gallery')expect(canvas.parentNode).toBeNull();
  else{
    expect(next.rect.wound).toBeUndefined();
    expect(next.actors.every(p=>!p.ember&&!p.wound)).toBe(true);
  }
});
