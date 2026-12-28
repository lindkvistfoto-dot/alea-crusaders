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

it('leaves a queued hold alone while rotating and resumes as soon as the device is free',async()=>{
  const {frame,scene,meter,done,camera}=setup();
  const task=Promise.withResolvers();
  done.mockReturnValueOnce(task.promise);
  frame(0);await Promise.resolve();
  frame(1);frame(2);
  expect(scene.draw).toHaveBeenCalledOnce();
  expect(meter.secondYield).toHaveBeenCalledOnce();
  expect(meter.secondBusy).not.toHaveBeenCalled();
  task.resolve();await Promise.resolve();
  frame(3);await Promise.resolve();frame(4);
  expect(scene.draw).toHaveBeenCalledTimes(3);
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

it('lets the map recover during a long hold without delaying the actual cast',async()=>{
  const {frame,scene,meter,mage,camera}=setup();
  for(let i=0;i<=24;i+=2){frame(i);await Promise.resolve();}
  // At 30 map pulses/s the old 30 fps fallback submitted both every time.
  expect(scene.draw).toHaveBeenCalledTimes(7);
  expect(meter.secondYield).toHaveBeenCalledTimes(5);
  frame(84);await Promise.resolve();
  expect(scene.draw).toHaveBeenCalledTimes(7);
  mage.cue={clip:'fire',prepared:true,start:3000,success:true};
  mage.data=mageFrame(3100,0,null,mage.cue);
  frame(86);
  expect(scene.draw).toHaveBeenCalledTimes(8);
  expect(scene.draw.mock.lastCall[0][0].data).toEqual(mage.data);
  camera.stop();
});
