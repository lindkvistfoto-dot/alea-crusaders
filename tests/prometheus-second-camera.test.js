import {describe,it,expect,vi} from 'vitest';
import {cameraSubjects,secondCamera} from '../features/map/prometheus/second-camera.js';

function setup(){
  const actors=['a','b','c'].map((id,i)=>({id,name_snapshot:id,model:i?'guard':'astrid',
    x:i*30,y:0,r:16,angle:0,shown:true}));
  const label={},feed={clientWidth:320,clientHeight:240,append:vi.fn(node=>node.parentNode=feed),closest:()=>section};
  const section={dataset:{view:'camera',battleId:'battle'},querySelector:q=>q==='.combat-camera-feed'?feed:label};
  const state={actors,root:{querySelector:()=>section},fight:{id:'battle',active_actor_id:'a'},
    cameraVisible:p=>p.id!=='c',focus:'b'};
  const canvas={setAttribute:vi.fn(),remove:vi.fn(()=>canvas.parentNode=null)};
  const scene={canvas,limit:2048,draw:vi.fn(items=>items),destroy:vi.fn()};
  const open=vi.fn(async()=>scene),camera=secondCamera(open);
  const step=(now=0)=>camera.update(state,actors,null,now);
  return {state,actors,section,feed,label,scene,open,camera,step};
}
describe('Kamera 2',()=>{
  it('switches the close-up independently, including review of the injured limb',async()=>{
    const {state,actors,section,scene,open}=setup();
    const meter={secondSample:()=>({}),secondFrame:vi.fn(),stage:vi.fn(),secondBreak:vi.fn()};
    const camera=secondCamera(open,meter);
    scene.name='WebGPU';
    const step=t=>camera.update(state,actors,null,t,false,true,undefined,false);
    Object.assign(section.dataset,{view:'hit',victim:'a',zone:'right_arm',cameraMax:'true'});
    step(0);await Promise.resolve();step(35);
    const first=open.mock.calls[0][0];
    expect(first.profile).toMatchObject({astridMax:true,shadows:'ultra',camera2:true,limit:Infinity});
    expect(scene.draw.mock.lastCall[0][0]).toMatchObject({cameraZone:'right_arm',id:'a'});
    expect(meter.secondFrame).toHaveBeenLastCalledWith(
      expect.objectContaining({cameraMax:true,backend:'WebGPU'}),800,600);
    section.dataset.cameraMax='false';
    step(70);await Promise.resolve();step(105);
    expect(first.signal.aborted).toBe(true);
    expect(scene.destroy).toHaveBeenCalledOnce();
    expect(open.mock.lastCall[0].profile).toMatchObject({shadows:'high',camera2:true,limit:768});
    expect(meter.secondFrame).toHaveBeenLastCalledWith(
      expect.objectContaining({cameraMax:false,backend:'WebGPU'}),640,480);
    expect(section.dataset.view).toBe('hit');
    expect(actors[0].cameraZone).toBeUndefined();
    camera.stop();
  });
  it('disposes late MAX startup without disturbing the new lens or retrying old device loss',async()=>{
    const {section,step,open,camera,scene}=setup();
    const request=Promise.withResolvers(),destroy=vi.fn();
    open.mockReturnValueOnce(request.promise);
    section.dataset.cameraMax='true';
    step();
    const first=open.mock.calls[0][0];
    section.dataset.cameraMax='false';
    step(10);await Promise.resolve();
    request.resolve({destroy});await Promise.resolve();
    first.lost();
    step(110);
    expect(first.signal.aborted).toBe(true);
    expect(destroy).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledTimes(2);
    expect(scene.draw).toHaveBeenCalledOnce();
    camera.stop();
  });
  it('does not warm a hidden MAX subject, and only warms a permitted rig once',async()=>{
    const {camera,state,section,scene,step}=setup();
    section.dataset.cameraMax='true';
    state.fight.active_actor_id='b';state.focus=null;
    state.cameraVisible=p=>p.id==='b';
    scene.warmAstrid=vi.fn();
    step();await Promise.resolve();step(90);
    expect(scene.warmAstrid).not.toHaveBeenCalled();
    state.cameraVisible=p=>p.id!=='c';
    step(200);step(300);
    expect(scene.warmAstrid).toHaveBeenCalledOnce();
    camera.stop();
  });
  it('fails over to Realism once on a broken MAX model and allows a deliberate retry',async()=>{
    const {section,scene,open,step,camera}=setup();
    section.dataset.cameraMax='true';
    section.cameraMaxFailed=vi.fn();
    scene.draw.mockImplementationOnce(()=>{throw Error('load error');});
    step();await Promise.resolve();step(80);step(100);await Promise.resolve();step(180);
    expect(section.cameraMaxFailed).toHaveBeenCalledOnce();
    expect(section.dataset.cameraMax).toBe('false');
    expect(open.mock.lastCall[0].profile.astridMax).toBeUndefined();
    expect(scene.draw).toHaveBeenCalledTimes(2);
    section.dataset.cameraMax='true';step(200);
    expect(open.mock.lastCall[0].profile.astridMax).toBe(true);
    camera.stop();
  });
  it('uses the active subject and selected target, with the current attack taking priority',()=>{
    const {state,actors}=setup();
    expect(cameraSubjects(actors,state)).toEqual(actors.slice(0,2));
    expect(cameraSubjects(actors,state,{row:{combatant_id:'b',target_combatant_id:'a'}})).toEqual([actors[1],actors[0]]);
    state.focus='a';
    expect(cameraSubjects(actors,state)).toEqual([actors[0]]);
  });
  it('excludes clipped or missing models and never substitutes an unrelated hero',()=>{
    const {state,actors}=setup();
    state.focus='c';
    expect(cameraSubjects(actors,state)).toEqual([actors[0]]);
    actors[0].shown=false;
    expect(cameraSubjects(actors,state)).toEqual([]);
  });
  it('does not open a scene for hidden, mobile, gallery or unrelated views',()=>{
    const {section,step,open}=setup();
    for(const mode of [undefined,'gallery','hit']){section.dataset.view=mode;step();}
    section.dataset.view='camera';section.dataset.battleId='other';step();
    section.dataset.battleId='battle';section.querySelector=()=>({clientWidth:0,clientHeight:0});step();
    expect(open).not.toHaveBeenCalled();
  });
  it('keeps the board poses intact, follows focus and releases the canvas on loss of visibility',async()=>{
    const {state,actors,scene,feed,step,open,camera}=setup();
    step();await Promise.resolve();step(100);
    expect(scene.draw.mock.calls[0][1].cam.mode).toBe('duel');
    expect(scene.draw.mock.calls[0][0][0]).not.toBe(actors[0]);
    expect(feed.append).toHaveBeenCalledTimes(1);
    state.focus=null;step(101);
    expect(scene.draw.mock.calls[1][1].cam.mode).toBe('portrait');
    expect(open).toHaveBeenCalledTimes(1);
    actors[0].shown=false;step(102);
    expect(scene.canvas.parentNode).toBeNull();
    camera.stop();
    expect(scene.destroy).toHaveBeenCalledOnce();
  });
  it('clears a revoked target even when the map cannot submit a frame',async()=>{
    const {camera,scene,state,actors,step}=setup();
    step();await Promise.resolve();step(100);
    state.cameraVisible=p=>p.id==='a';
    camera.recheck(state,actors);
    expect(scene.canvas.parentNode).toBeNull();
    expect(scene.draw).toHaveBeenCalledOnce();
  });
  it('keeps a late load out of a different battle',async()=>{
    const {camera,scene,step,open}=setup();
    step();camera.stop();await Promise.resolve();
    expect(open.mock.calls[0][0].signal.aborted).toBe(true);
    expect(scene.destroy).toHaveBeenCalledOnce();
    expect(scene.draw).not.toHaveBeenCalled();
  });
});

it('yields the next due secondary draw after map pressure without hiding the authorised frame',async()=>{
  const {state,actors,open,scene,feed}=setup();
  const meter={secondYield:vi.fn(),secondSample:vi.fn()};
  const camera=secondCamera(open,meter);
  camera.update(state,actors,null,0);await Promise.resolve();
  camera.update(state,actors,null,100);
  camera.update(state,actors,null,200,true);
  expect(scene.draw).toHaveBeenCalledOnce();
  expect(meter.secondYield).toHaveBeenCalledOnce();
  expect(scene.canvas.parentNode).toBe(feed);
  camera.update(state,actors,null,217);
  expect(scene.draw).toHaveBeenCalledTimes(2);
  camera.stop();
});

describe('Live close-up continuity',()=>{
  it('resumes on successive attacks and lights the correct rig only from contact',async()=>{
    const {section,camera,state,scene,actors,step,label}=setup();
    section.selectView=vi.fn(view=>section.dataset.view=view);
    step();await Promise.resolve();
    for(let i=1;i<=3;i++){
      section.dataset.view='gallery';
      scene.canvas.remove();label.textContent='På tur';
      const cue={row:{id:String(i),combatant_id:'b',target_combatant_id:'a'}};
      Object.assign(actors[0],{target:true,hitZone:'right_arm',beat:1,t:.9});
      camera.update(state,actors,cue,i*200);
      expect(section.dataset.view).toBe('camera');
      expect(label.textContent).toBe('b · a');
      expect(scene.draw.mock.lastCall[0][1].cameraGlow).toBeUndefined();
      actors[0].t=1.1;
      camera.update(state,actors,cue,i*200+40);
      const [guard,astrid]=scene.draw.mock.lastCall[0];
      expect(guard.cameraZone).toBeUndefined();
      expect(astrid.cameraZone).toBe('right_arm');
      expect(astrid.cameraGlow).toBeGreaterThan(0);
      expect(actors[0].cameraZone).toBeUndefined();
    }
    expect(section.selectView).toHaveBeenCalledTimes(3);
  });
  it('reviews only the visible victim and clears on loss of visibility',async()=>{
    const {state,section,scene,step}=setup();
    Object.assign(section.dataset,{view:'hit',victim:'b',zone:'right_leg'});
    step();await Promise.resolve();step(100);
    const [items,rect]=scene.draw.mock.lastCall;
    expect(items.map(p=>p.id)).toEqual(['b']);
    expect(items[0].cameraZone).toBe('right_leg');
    expect(rect.cam.mid).toBeLessThan(1.1);
    state.cameraVisible=()=>false;
    step(101);
    expect(scene.canvas.parentNode).toBeNull();
  });
  it('uses the same step, gaze and weight as the map on every confirmed walk',async()=>{
    const {state,actors,scene,step}=setup();
    state.focus=null;
    const gait={phase:.27,stride:.32,weight:.94,look:-.22};
    Object.assign(actors[0],{model:'evalin',gait,data:{clip:0,walk:[2,1],gait},moving:true});
    step();await Promise.resolve();step(100);
    const [walker]=scene.draw.mock.lastCall[0];
    expect(walker.gait).toEqual(gait);
    expect(walker.data).toEqual({clip:0,walk:[2,1],gait});
    expect(walker.windup).toBeUndefined();
  });
  it('softens only Evalin’s legacy stride and tracks his attack after target selection clears',async()=>{
    const {state,actors,scene,step}=setup();
    state.focus=null;
    Object.assign(actors[0],{model:'evalin',data:{walk:[2,1]},active:true});
    step();await Promise.resolve();step(100);step(135);
    expect(scene.draw).toHaveBeenCalledTimes(2);
    expect(scene.draw.mock.lastCall[0][0].data.walk).toEqual([1.24,.62]);
    expect(actors[0].data.walk).toEqual([2,1]);
    actors[0].cue={target:'b',rowId:'attack'};
    step(140);
    expect(scene.draw.mock.lastCall[0].map(p=>p.id)).toEqual(['a','b']);
  });
  it('can restart after a transient draw failure without retrying every frame',async()=>{
    const {step,scene,open}=setup();
    scene.draw.mockImplementationOnce(()=>{throw Error('lost')});
    step();await Promise.resolve();step(100);step(200);
    expect(open).toHaveBeenCalledOnce();
    step(3200);await Promise.resolve();step(3300);
    expect(scene.draw).toHaveBeenCalledTimes(2);
  });
});

it('uses the first recovered hardware map frame and never schedules a catch-up burst',async()=>{
  const {scene,state,actors,camera}=setup();
  scene.name='WebGPU';
  const step=(i,recovering=false)=>camera.update(state,actors,null,i*1000/60,recovering,true);
  step(0);await Promise.resolve();step(1);
  actors[0].moving=true;
  for(let i=2;i<=61;i++)step(i);
  expect(scene.draw).toHaveBeenCalledTimes(60);
  step(62,true);
  expect(scene.draw).toHaveBeenCalledTimes(61);
  for(let i=63;i<=82;i++)step(i);
  expect(scene.draw).toHaveBeenCalledTimes(81);
  for(let i=83;i<=122;i++)step(i);
  scene.draw.mockClear();
  for(let i=123;i<=182;i++)step(i);
  expect(scene.draw).toHaveBeenCalledTimes(60);
  actors[0].moving=false;
  scene.draw.mockClear();
  for(let i=183;i<=242;i++)step(i);
  expect(scene.draw).toHaveBeenCalledTimes(15);
  camera.stop();
});

it.each([60,72,75,90,120,144,165])('keeps the moving MAX close-up at 60 fps on a healthy %i Hz board',async hz=>{
  const {scene,state,actors,camera}=setup();
  scene.name='WebGPU';
  actors[0].moving=true;
  const pulse=i=>camera.update(state,actors,null,i*1000/hz,false,true);
  pulse(0);await Promise.resolve();
  for(let i=1;i<=hz;i++)pulse(i);
  scene.draw.mockClear();
  for(let i=hz+1;i<=hz*6;i++)pulse(i);
  expect(scene.draw).toHaveBeenCalledTimes(300);
  camera.stop();
});

it('observes changes to the close-up size without reading layout after every submission',async()=>{
  let notify;
  const disconnect=vi.fn();
  vi.stubGlobal('ResizeObserver',class{
    constructor(fn){notify=fn;}
    observe(){}
    disconnect=disconnect;
  });
  const {scene,step,camera,feed}=setup();
  try{
    step();await Promise.resolve();
    notify([{target:feed,contentRect:{width:350,height:260}}]);
    Object.defineProperty(feed,'clientWidth',{get(){throw Error('synchronous layout');}});
    step(100);step(200);
    expect(scene.draw.mock.lastCall[1].cam.cw).toBe(350);
    notify([{target:feed,contentRect:{width:370,height:280}}]);
    step(300);
    expect(scene.draw.mock.lastCall[1].cam.cw).toBe(370);
    camera.stop();
    expect(disconnect).toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();}
});

describe('The world behind Camera 2',()=>{
  it('ignores a stale target while walking but follows confirmed attacks',()=>{
    const {state,actors}=setup();
    actors[0].travel={start:1};
    expect(cameraSubjects(actors,state)).toEqual([actors[0]]);
    expect(cameraSubjects(actors,state,{row:{combatant_id:'a',target_combatant_id:'b'}})).toEqual(actors.slice(0,2));
  });

  it('revokes a supporting rig before the next scheduled frame and reacts to a closed door',async()=>{
    const {state,actors,scene,camera,feed,label}=setup();
    Object.assign(actors[2],{x:15,y:-42});
    state.cameraVisible=()=>true;
    const room={doors:[{a:[0,-40],b:[24,-40],open:true}]};
    const draw=t=>camera.update(state,actors,null,t,false,true,room);
    draw(0);await Promise.resolve();draw(80);
    expect(scene.draw.mock.lastCall[0].map(p=>p.id)).toEqual(['a','b','c']);
    expect(label.textContent).toBe('a · b');
    expect(scene.canvas.parentNode).toBe(feed);
    state.cameraVisible=p=>p.id!=='c';
    scene.canDraw=()=>false;
    draw(81);
    expect(scene.canvas.parentNode).toBeNull();
    scene.canDraw=()=>true;
    draw(200);
    expect(scene.canvas.parentNode).toBe(feed);
    camera.recheck(state,actors,{doors:[]});
    expect(scene.canvas.parentNode).toBeNull();
    camera.stop();
  });

  it('discards the glow of an offscreen summon immediately when permission changes',async()=>{
    const {state,actors,scene,camera,step}=setup();
    Object.assign(actors[2],{x:16,y:20,model:'fire',marker:{fire:{strength:1}}});
    state.cameraVisible=state.visibleFire=()=>true;
    step();await Promise.resolve();step(100);
    expect(scene.draw.mock.lastCall[1].emitters).toEqual([actors[2]]);
    state.visibleFire=()=>false;
    camera.recheck(state,actors);
    expect(scene.canvas.parentNode).toBeNull();
    camera.stop();
  });
});

describe('ARCANE medallion hand-off',()=>{
  it.each(['duel','shared','alone'])('follows the same visible victim beyond the last body pose (%s)',async mode=>{
    const {state,scene,actors,camera,feed}=setup();
    const [a,b]=actors;
    state.defeatedImage={naturalWidth:1254};
    const cue={id:'defeat',kind:'down',victim:'b',solo:mode!=='duel',
      source:mode==='shared'?a.id:undefined,
      row:mode==='duel'?{id:'one',combatant_id:a.id,target_combatant_id:b.id}:undefined};
    Object.assign(b,{kind:'down',target:true,t:1.3,beat:1.3});
    camera.update(state,actors,cue,0);await Promise.resolve();
    for(const t of [2.4,3.55,3.96,4.87]){
      b.t=t;b.shown=t<3.96;
      camera.update(state,actors,cue,t*1000/1.65);
      const [cast,rect]=scene.draw.mock.lastCall;
      expect(cast.slice(0,rect.principals).map(p=>p.id)).toEqual(mode==='alone'?['b']:['a','b']);
      expect(rect.coin.image).toBe(state.defeatedImage);
      expect(rect.coin.t).toBe(t);
      if(t<2.97)expect(rect.coin.pose).toBeNull();
      else if(t<3.96)expect(rect.coin.pose.height).toBeGreaterThan(0);
      else{
        expect(rect.coin.pose.height).toBe(0);
        expect(rect.cx).toBe(b.x);
        expect(rect.cy).toBe(b.y);
      }
    }
    expect(feed.append).toHaveBeenCalledOnce();
    state.cameraVisible=p=>p!==b;
    camera.recheck(state,actors);
    expect(scene.canvas.parentNode).toBeNull();
    camera.stop();
  });

  it('never promotes an invisible body, an unconfirmed target or a stale seal',()=>{
    const {state,actors}=setup(),[a,b]=actors;
    const cue={kind:'down',victim:'b'};
    Object.assign(b,{shown:false,kind:'down',target:true,t:4.1});
    expect(cameraSubjects(actors,state,cue)).toEqual([a]);
    state.defeatedImage={naturalWidth:1254};
    expect(cameraSubjects(actors,state)).toEqual([a]);
    expect(cameraSubjects(actors,state,{...cue,victim:'c'})).toEqual([a]);
    b.t=3.8;
    expect(cameraSubjects(actors,state,cue)).toEqual([a]);
    b.t=5.28;
    expect(cameraSubjects(actors,state,cue)).toEqual([a]);
  });

  it('keeps the previous framing without loaded artwork, and never shows the coin on inspection',async()=>{
    const {state,scene,actors,camera,section}=setup();
    const [a,b]=actors;
    Object.assign(b,{kind:'down',target:true,t:3.75,beat:1.3});
    const cue={kind:'down',victim:'b'};
    camera.update(state,actors,cue,0);await Promise.resolve();
    camera.update(state,actors,cue,50);
    expect(scene.draw.mock.lastCall[1].coin).toBeUndefined();
    expect(scene.draw.mock.lastCall[1].cx).toBeLessThan(b.x);
    state.defeatedImage={naturalWidth:1254};
    Object.assign(section.dataset,{view:'hit',victim:'b',zone:'head'});
    camera.update(state,actors,cue,100);
    expect(scene.draw.mock.lastCall[1].coin).toBeUndefined();
    camera.stop();
  });
});

it('only counts successful moving close-up draws in the shared cadence without starting Mät flyt',async()=>{
  const {open,actors,state,scene}=setup();
  const {rehearsalMeter}=await import('../features/map/encounter-rehearsal.js');
  const {frameMeter}=await import('../features/map/prometheus/frame-meter.js');
  const r=rehearsalMeter({tab:'test'}),meter=frameMeter(r);
  r.visible(true);actors[0].moving=true;
  const camera=secondCamera(open,meter);
  const step=t=>camera.update(state,actors,null,t);
  step(0);await Promise.resolve();step(50);
  scene.draw.mockReturnValueOnce(null);
  step(100);step(150);
  expect(meter.token).toBe(0);
  expect(r.snapshot()).toMatchObject({cameraFrames:2,cameraFps:10});
  camera.stop();
});
