import {afterEach,expect,it,vi} from 'vitest';
import {secondCamera} from '../features/map/prometheus/second-camera.js';
import {project} from '../features/map/prometheus/pixi-camera.js';

afterEach(()=>vi.unstubAllGlobals());

// Real scheduler and optics with an always-ready renderer. Frame cadence
// here is an invariant, not a graphics hardware performance measurement.
function setup(model='lyra',mode='real3d'){
  const hero={model,id:'a',shown:true,moving:true,x:0,y:0,r:25,angle:0};
  const guard={model:'guard',id:'b',shown:true,x:Math.sqrt(3)*hero.r,y:0,r:hero.r,angle:0};
  const feed={clientWidth:353,clientHeight:264,append(el){el.parentNode=this;}};
  const label={},section={dataset:{view:'camera',battleId:'f',cameraMax:String(mode==='max3d')},
    querySelector:k=>k==='.combat-camera-feed'?feed:label};
  const state={actors:[hero,guard],root:{querySelector:()=>section},camera2Mode:mode,
    fight:{id:'f',active_actor_id:'a',round_number:1},cameraVisible:()=>true,cameraTheme:'village'};
  const meter={secondDue:vi.fn(),secondSample:(now,motion,rate)=>({now,motion,rate}),
    secondFrame:vi.fn(),stage(){},drawn:vi.fn()};
  const frames=[];
  const scene={name:'WebGPU',limit:8192,canvas:{setAttribute(){},remove(){this.parentNode=null;}},
    warmBackdrop:vi.fn(),warmModel:vi.fn(),canDraw:vi.fn(()=>true),
    draw(items,rect,sample){frames.push({items,rect,sample});return items;}};
  const camera=secondCamera(async()=>scene,meter);
  const frame=(i,hz=60)=>camera.update(state,state.actors,null,i*1000/hz,false,true);
  async function run(first,last){
    for(let i=first;i<=last;i++){frame(i);await Promise.resolve();}
  }
  return {state,scene,meter,feed,hero,guard,frames,run,frame};
}

it.each(['lyra','evalin','fire'])('finishes every %s stop, including yaw, before idling',async model=>{
  const {hero,frames,run,meter}=setup(model);
  await run(0,20);
  hero.moving=false;
  await run(21,150);
  const transition=frames.filter(f=>f.sample.lensMoving);
  expect(transition.length).toBeGreaterThan(17);
  expect(transition[0].sample.now).toBeCloseTo(350);
  const zoom=transition.slice(0,17);
  expect(new Set(zoom.map(f=>f.rect.cam.fov)).size).toBe(17);
  expect(zoom.at(-1).rect.cam.face).toBe(true);
  for(const [i,f] of transition.entries()){
    expect(f.sample).toMatchObject({rate:60,motion:true,constrained:false,rateReason:'active'});
    expect(f.sample.now).toBeCloseTo((21+i)*1000/60);
    expect(meter.secondDue).toHaveBeenCalledWith(f.sample.now,true,60,false);
  }
  const last=transition.at(-1).rect.cam;
  expect(last.tx).toBeCloseTo(Math.sin(.29),12);
  const idle=frames.filter(f=>!f.sample.motion);
  expect(idle.length).toBeGreaterThan(10);
  expect(idle.every(f=>f.sample.rate===15&&f.sample.rateReason==='idle'&&
    f.rect.cam.tx===last.tx&&f.rect.cam.fov===last.fov)).toBe(true);
  // A stationary change of facing wakes the lens before its idle deadline.
  hero.angle+=1;
  await run(151,151);
  expect(frames.at(-1).sample).toMatchObject({rate:60,lensMoving:true});
});

it('holds the directed eyeline once the camera settles',async()=>{
  const {hero,frames,run}=setup('astrid','max3d');
  hero.moving=false;
  await run(0,308);
  const idle=frames.filter(f=>f.sample.rate===15);
  expect(idle.length).toBeGreaterThan(20);
  expect(new Set(idle.map(f=>f.rect.cam.tx)).size).toBe(1);
  expect(idle[0].rect.cam.tx).toBe(frames.filter(f=>f.sample.motion).at(-1).rect.cam.tx);
});

it.each(['reduced','base3d','software'])('respects %s during motion and stop',async mode=>{
  const {state,scene,hero,run,frames}=setup('evalin',mode);
  if(mode==='reduced')state.motion=false;
  if(mode==='software')scene.software=true;
  await run(0,18);
  hero.moving=false;
  await run(19,100);
  expect(frames.some(f=>f.sample.rate===60)).toBe(false);
  expect(frames.some(f=>f.sample.lensMoving)).toBe(mode!=='reduced');
  expect(frames.at(-1).sample.rate).toBe(15);
});

it.each([
  [353,264,1,8192,706,528],
  [480,360,1,8192,960,720],
  [700,525,1,8192,1182,887],
  [960,720,1,8192,1182,887],
  [960,720,2,8192,1920,1440],
  [960,720,2,1024,1024,768],
  [720,960,2,8192,1440,1920]
])('fits Realism in %ix%i CSS at DPR %i with limit %i',async(w,h,dpr,limit,rw,rh)=>{
  vi.stubGlobal('devicePixelRatio',dpr);
  const {scene,feed,frames,run}=setup();
  scene.limit=limit;
  feed.clientWidth=w;feed.clientHeight=h;
  await run(0,2);
  expect(frames.at(-1).rect).toMatchObject({w:rw,h:rh});
  expect(frames.at(-1).sample).toMatchObject({cssWidth:w,cssHeight:h});
});

it.each([['lyra',1.95,.92],['evalin',1.22,.72]])('fits a closer %s portrait, and leaves room for both duelists',async(model,height,span)=>{
  const {hero,guard,state,frames,run,feed}=setup(model);
  feed.clientWidth=480;feed.clientHeight=320;
  hero.moving=false;
  await run(0,5);
  const portrait=frames.at(-1).rect.cam;
  expect(portrait.D*portrait.ch/portrait.F).toBeLessThan(1.17*span);
  expect(project(portrait,0,height,0)[1]).toBeGreaterThan(.04*portrait.ch);
  if(model==='lyra')expect(project(portrait,0,1.01,0)[1]).toBeLessThan(.98*portrait.ch);
  state.focus='b';
  await run(6,7);
  const duel=frames.at(-1).rect.cam;
  for(const [actor,top] of [[hero,height],[guard,1.95]]){
    // Include a half radius around the weapon shoulder and both boots.
    for(const side of [-.5,.5])for(const y of [0,top]){
      const [u,v]=project(duel,(actor.x-duel.cx)/actor.r+side,y,(actor.y-duel.cy)/actor.r);
      expect(u>0&&u<duel.cw&&v>0&&v<duel.ch).toBe(true);
    }
  }
});

it('prepares the backdrop on demand, never a hidden model',async()=>{
  const {state,scene,run}=setup();
  state.focus='b';state.cameraVisible=p=>p.id==='a';
  await run(0,1);
  expect(scene.warmModel).toHaveBeenCalledExactlyOnceWith('lyra');
  expect(scene.warmBackdrop).toHaveBeenCalledExactlyOnceWith('village');
});

it('marks a same-pulse reconstructed contact as recovered',async()=>{
  const {hero,guard,state,run,meter,frames}=setup('evalin');
  state.focus='b';
  Object.assign(hero,{moving:false,data:{clip:1,u:-1},
    cue:{source:'a',target:'b',clip:1,rowId:'strike',resolution:'roll',start:0,end:1600}});
  Object.assign(guard,{target:true,kind:'parry',beat:1.3,t:1.2});
  await run(0,1);
  guard.t=1.5;hero.data.u=.2;
  await run(9,9);
  expect(frames.at(-1).items[1].t).toBe(1.3);
  expect(meter.drawn.mock.lastCall.at(-1)).toBe(true);
});

it.each([75,120,144])('keeps the settling phase on the paired 60 fps clock at %i Hz',async hz=>{
  const {hero,frames,frame}=setup();
  // Feed exactly one browser pulse at a time, with the board honouring
  // the deadline returned by camera 2.
  let due=0;
  for(let i=0;i<4*hz;i++){
    const now=i*1000/hz;
    if(now+1<due)continue;
    hero.moving=i<2*hz;
    due=frame(i,hz)??0;
    await Promise.resolve();
  }
  const moving=frames.filter(f=>f.sample.motion);
  const elapsed=moving.at(-1).sample.now-moving[0].sample.now;
  expect(1000*(moving.length-1)/elapsed).toBeGreaterThanOrEqual(59.5);
  const settling=moving.filter(f=>f.sample.lensMoving);
  expect(new Set(settling.map(f=>f.rect.cam.fov)).size).toBeGreaterThanOrEqual(16);
  expect(settling.at(-1).rect.cam.tx).toBeCloseTo(Math.sin(.29),12);
  expect(settling.every(f=>!f.sample.constrained)).toBe(true);
  for(let i=1;i<moving.length;i++){
    const dt=moving[i].sample.now-moving[i-1].sample.now;
    expect(dt).toBeGreaterThan(0);
    expect(dt).toBeLessThanOrEqual(1000/hz*Math.ceil(hz/60)+.01);
  }
  expect(frames.at(-1).sample.rate).toBe(15);
});
