import {afterEach,expect,it,vi} from 'vitest';
import {secondCamera} from '../features/map/prometheus/second-camera.js';
import {submissionGate} from '../features/map/prometheus/pixi-timing.js';
import {mageFrame} from '../features/map/prometheus/magic-events.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';

afterEach(()=>vi.unstubAllGlobals());

function setup(recorder){
  const held={clip:'fire',kind:'orb',start:0};
  const mage={model:'lyra',id:'l',shown:true,active:true,angle:0,x:0,y:0,r:20,
    data:mageFrame(2800,0,held)};
  const actors=[mage,{model:'astrid',id:'a',shown:true,angle:0,x:240,y:0,r:20}];
  const feed={clientWidth:320,clientHeight:265,append(el){el.parentNode=this;}};
  const label={},section={dataset:{view:'camera',battleId:'f',cameraMax:'true'},
    querySelector:k=>k==='.combat-camera-feed'?feed:label};
  const state={actors,root:{querySelector:()=>section},fight:{id:'f',active_actor_id:'l',round_number:4},
    yaw:0,pitch:20,cameraVisible:()=>true};
  const done=vi.fn(()=>Promise.resolve());
  const gate=submissionGate({queue:{onSubmittedWorkDone:done}});
  const scene={name:'WebGPU',limit:8192,canDraw:vi.fn(gate.canDraw),
    canvas:{setAttribute(){},remove(){this.parentNode=null;}},
    warmAstrid:vi.fn(),draw:vi.fn(items=>{gate.submitted();return items;}),destroy:vi.fn()};
  const open=vi.fn(async()=>scene),meter=recorder??{secondYield:vi.fn(),secondBreak:vi.fn(),secondBusy:vi.fn()};
  const camera=secondCamera(open,meter);
  function frame(i,rotate=true){
    if(rotate)state.yaw=i*.02;
    camera.update(state,actors,null,i*1000/60,false,true);
  }
  return {camera,scene,state,feed,frame,open,done,meter,mage,held};
}

it.each([
  ['base3d','BAS',false,320,265,30],
  ['real3d','Realism','high',640,530,60],
  ['max3d','MAX','ultra',800,663,60]
])('uses the selected %s close-up independently of a fast MAX board',async(mode,label,shadows,width,height,fps)=>{
  const meter=frameMeter();
  const {frame,scene,state,camera,open}=setup(meter);
  const viewer=state.root.querySelector('#combatArtViewer');
  viewer.dataset.cameraMax=String(mode==='max3d');
  if(mode==='base3d')state.camera2Mode=mode;
  scene.canvas.setAttribute=vi.fn();
  meter.start();
  for(let i=0;i<=120;i++){frame(i);await Promise.resolve();}
  const report=await meter.finish();
  expect(open.mock.calls[0][0].profile).toMatchObject({fps,shadows,camera2:true});
  expect(scene.canvas.setAttribute).toHaveBeenCalledWith('aria-label',expect.stringContaining('Kamera 2 · '+label+' · '));
  expect(report.camera2).toMatchObject({width,height,frames:fps*2,profiles:[{mode,backend:'WebGPU'}]});
  expect(report.camera2.motion.fps).toBeCloseTo(fps);
  expect(report.camera2.motion.fast).toBe(fps===60?fps*2:0);
  camera.stop();
});

it('keeps every healthy spell frame during orbit and postpones unrelated MAX preloading',async()=>{
  const {frame,scene,meter,camera}=setup();
  for(let i=0;i<=120;i++){frame(i);await Promise.resolve();}
  expect(scene.draw).toHaveBeenCalledTimes(120);
  expect(meter.secondYield).not.toHaveBeenCalled();
  expect(scene.warmAstrid).not.toHaveBeenCalled();
  frame(121,false);
  expect(scene.warmAstrid).toHaveBeenCalledOnce();
  camera.stop();
});

it.each([
  ['MAX',true,true,'WebGPU',false,true,60],
  ['3D',false,true,'WebGPU',false,true,60],
  ['BAS board',true,false,'WebGPU',false,true,30],
  ['software',true,true,'WebGPU',true,true,30],
  ['WebGL',true,true,'WebGL2',false,true,30],
  ['reduced',true,true,'WebGPU',false,false,30]
])('respects %s hardware and motion limits without an independent timer',async(_,max,map60,backend,software,motion,fps)=>{
  const {scene,state,camera}=setup();
  scene.name=backend;
  scene.software=software;
  state.motion=motion;
  state.root.querySelector('#combatArtViewer').dataset.cameraMax=String(max);
  for(let i=0;i<=120;i++){
    camera.update(state,state.actors,null,i*1000/60,false,true,undefined,map60);
    await Promise.resolve();
  }
  expect(scene.draw).toHaveBeenCalledTimes(2*fps);
  scene.canDraw.mockReturnValue(false);
  expect(camera.canPair(state,2034)).toBe(fps!==60);
  camera.stop();
});

it('allows a held spell the second slot and only pauses while both slots are busy',async()=>{
  const {frame,scene,meter,done,camera,state}=setup();
  const task=Promise.withResolvers();
  done.mockReturnValueOnce(task.promise).mockReturnValueOnce(task.promise);
  frame(0);await Promise.resolve();
  frame(1);
  expect(camera.canPair(state,1000/30)).toBe(true);
  frame(2);
  expect(camera.canPair(state,40)).toBe(true);
  expect(camera.canPair(state,50)).toBe(false);
  frame(3);
  expect(scene.draw).toHaveBeenCalledTimes(2);
  expect(meter.secondYield).not.toHaveBeenCalled();
  expect(meter.secondBusy).toHaveBeenCalledOnce();
  task.resolve();await Promise.resolve();
  expect(camera.canPair(state,200/3)).toBe(true);
  frame(4);
  expect(scene.draw).toHaveBeenCalledTimes(3);
  camera.stop();
});

it('never holds the board for a stale, hidden, mismatched or unready feed',async()=>{
  const {frame,scene,camera,feed,state}=setup();
  const section=state.root.querySelector('#combatArtViewer');
  frame(0);
  expect(camera.canPair(state,17)).toBe(true);
  await Promise.resolve();frame(1);await Promise.resolve();
  scene.canDraw.mockReturnValue(false);
  expect(camera.canPair(state,34)).toBe(false);
  scene.canDraw.mockClear();
  expect(camera.canPair(state,500)).toBe(true);
  feed.hidden=true;
  expect(camera.canPair(state,34)).toBe(true);
  feed.hidden=false;
  section.dataset.view='gallery';
  expect(camera.canPair(state,34)).toBe(true);
  section.dataset.view='camera';section.dataset.cameraMax='false';
  expect(camera.canPair(state,34)).toBe(true);
  section.dataset.cameraMax='true';
  state.fight.active_actor_id='a';
  expect(camera.canPair(state,34)).toBe(true);
  state.fight.active_actor_id='l';
  state.motion=false;
  expect(camera.canPair(state,34)).toBe(true);
  state.motion=true;
  state.cameraVisible=()=>false;
  camera.recheck(state,state.actors);
  expect(camera.canPair(state,34)).toBe(true);
  expect(scene.canDraw).not.toHaveBeenCalled();
  camera.stop();
});

it.each(['release','move','windup','rest'])('keeps the normal two WebGPU slots for %s',async phase=>{
  const {frame,scene,meter,done,camera,mage,held}=setup();
  const task=Promise.withResolvers();
  done.mockReturnValueOnce(task.promise);
  frame(0);await Promise.resolve();frame(1);
  if(phase==='release'){
    mage.cue={clip:'fire',prepared:true,start:3000,success:true};
    mage.data=mageFrame(3100,0,null,mage.cue);
  }
  if(phase==='move')mage.moving=true;
  if(phase==='windup')mage.data=mageFrame(500,0,held);
  frame(2,phase!=='rest');
  expect(scene.draw).toHaveBeenCalledTimes(2);
  expect(scene.draw.mock.lastCall[0][0].data).toEqual(mage.data);
  expect(meter.secondYield).not.toHaveBeenCalled();
  expect(scene.canDraw()).toBe(false);
  task.resolve();
  camera.stop();
});

it('reuses the same scene after clipping or zero size and never submits or polls while hidden',async()=>{
  let notify,resize;
  vi.stubGlobal('IntersectionObserver',class{constructor(fn){notify=fn;} observe(){} disconnect(){}});
  vi.stubGlobal('ResizeObserver',class{constructor(fn){resize=fn;} observe(){} disconnect(){}});
  const {frame,scene,feed,camera,open}=setup();
  frame(0);await Promise.resolve();frame(1);await Promise.resolve();
  expect(scene.canvas.parentNode).toBe(feed);
  scene.canDraw.mockClear();
  notify([{target:feed,isIntersecting:false}]);
  frame(2);frame(3);
  expect(scene.canvas.parentNode).toBeNull();
  resize([{target:feed,contentRect:{width:0,height:0}}]);
  notify([{target:feed,isIntersecting:true}]);
  frame(4);
  expect(scene.draw).toHaveBeenCalledOnce();
  expect(scene.canDraw).not.toHaveBeenCalled();
  expect(scene.destroy).not.toHaveBeenCalled();
  resize([{target:feed,contentRect:{width:340,height:265}}]);
  frame(5);
  expect(scene.draw.mock.lastCall[1].cam.cw).toBe(340);
  expect(scene.draw).toHaveBeenCalledTimes(2);
  expect(scene.canvas.parentNode).toBe(feed);
  expect(open).toHaveBeenCalledOnce();
  camera.stop();
  expect(scene.destroy).toHaveBeenCalledOnce();
});

it('does not reattach the old picture if the subject is hidden while the pane is collapsed',async()=>{
  const {frame,scene,feed,camera,state}=setup();
  frame(0);await Promise.resolve();frame(1);await Promise.resolve();
  feed.clientWidth=0;
  frame(2);
  state.cameraVisible=()=>false;
  feed.clientWidth=320;
  frame(3);
  expect(scene.canvas.parentNode).toBeNull();
  expect(scene.draw).toHaveBeenCalledOnce();
  camera.stop();
});

it('keeps every available board frame during slow rotations and spell release',async()=>{
  const {frame,scene,meter,mage,camera}=setup();
  for(let i=0;i<=24;i+=2){frame(i);await Promise.resolve();}
  expect(scene.draw).toHaveBeenCalledTimes(12);
  expect(meter.secondYield).not.toHaveBeenCalled();
  frame(84);await Promise.resolve();
  expect(scene.draw).toHaveBeenCalledTimes(13);
  mage.cue={clip:'fire',prepared:true,start:3000,success:true};
  mage.data=mageFrame(3100,0,null,mage.cue);
  frame(86);
  expect(scene.draw).toHaveBeenCalledTimes(14);
  expect(scene.draw.mock.lastCall[0][0].data).toEqual(mage.data);
  camera.stop();
});

it('does not prepare a spare MAX hero on a software renderer or a congested camera',async()=>{
  for(const software of [true,false]){
    const {frame,scene,camera}=setup();
    scene.software=software;
    // Keep moving the lens until the three missed deadlines are observed.
    for(const i of [0,4,8,12,16,20]){
      frame(i,i<=12);
      await Promise.resolve();
    }
    expect(scene.draw).toHaveBeenCalled();
    expect(scene.warmAstrid).not.toHaveBeenCalled();
    // Speculation may resume after stable hardware frames, never on software.
    for(let i=21;i<58;i++){frame(i,false);await Promise.resolve();}
    expect(scene.warmAstrid).toHaveBeenCalledTimes(software?0:1);
    camera.stop();
  }
});

it('waits for calm, respects visibility and prepares the next authorised model in initiative order',async()=>{
  const {camera,scene,state,frame}=setup();
  state.fight.initiative={order:['l','a']};
  scene.prepareNext=vi.fn();
  for(let i=0;i<30;i++){frame(i);await Promise.resolve();}
  expect(scene.prepareNext).not.toHaveBeenCalled();
  state.cameraVisible=p=>p.id!=='a';
  for(let i=30;i<60;i++){frame(i,false);await Promise.resolve();}
  expect(scene.prepareNext).not.toHaveBeenCalled();
  state.cameraVisible=()=>true;
  for(let i=60;i<84;i++){frame(i,false);await Promise.resolve();}
  expect(scene.prepareNext).toHaveBeenCalledWith('astrid',expect.any(Number));
  expect(scene.warmAstrid).not.toHaveBeenCalled();
  expect(scene.draw.mock.calls.every(([items])=>items[0].model==='lyra')).toBe(true);
  camera.stop();
});
