import {afterEach,expect,it,vi} from 'vitest';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {showReport} from '../features/map/prometheus/measurement-ui.js';
import {combatRoute} from '../features/map/prometheus/combat-route.js';
import {secondCamera} from '../features/map/prometheus/second-camera.js';

afterEach(()=>vi.unstubAllGlobals());

function walker(model='evalin',clock={elapsed:100,hidden:'secret-clock'}){
  return {model,shown:true,id:'secret-id',name_snapshot:'secret-name',
    travel:combatRoute(0,[[0,0],[90,0]],1200,[0,1200],false,clock)};
}

function run(){
  const m=frameMeter();
  m.start();
  function frame(t,actor,{map=true,lens=actor,rate=60,software=false,retry=false}={}){
    m.scenePulse(t);
    let a=m.sceneSample('action',null,t,60);
    function board(){
      a.software=software;
      m.walk(a,[actor]);
      m.sceneFrame(a,'WebGPU',1888,1888,1);
    }
    if(map&&!retry)board();
    else m.sceneNote('queue');
    m.secondDue(t,rate!==15,rate);
    if(lens){
      const b=m.secondSample(t,rate!==15,rate);
      Object.assign(b,{backend:'WebGPU',software,independent:retry});
      m.walk(b,[{...lens}]);
      m.secondFrame(b,706,528);
    }else m.secondBusy();
    if(retry){
      a=m.sceneSample('action',null,t,60,a);
      board();
    }
  }
  return {m,frame};
}

it('measures movement separately per submission stream, preserving queue gaps and retries',()=>{
  const {m,frame}=run(),duck=walker();
  frame(0,duck);frame(16,duck,{lens:null});
  frame(33,duck,{retry:true});
  frame(50,duck,{map:false,lens:null});
  // The anchor changed, but the running gait clock did not.
  frame(100,walker('evalin',duck.travel.visualClock));
  const report=m.stop();
  expect(report.walks).toMatchObject([
    {view:'map',model:'evalin',goal:60,frames:4,interval:{count:3,p95:67,p99:67},short:0,over50:1},
    {view:'camera',model:'evalin',goal:60,frames:3,interval:{count:2},short:1,over50:1},
    {view:'pair',model:'evalin',goal:60,frames:3,interval:{count:2},short:1,over50:1}
  ]);
  expect(report.walks[2].fps).toBeCloseTo(20);
  expect(report.pairs.submitted).toBe(3);
  expect(JSON.stringify(report)).not.toContain('secret');
  let text='';
  const el=()=>({style:{},append(){},insertRow:el,set textContent(value){text+=value+'\n';}});
  vi.stubGlobal('document',{createElement:el});
  showReport(el(),report,{mode:'film3d'});
  expect(text).toContain('Förflyttning per figurmodell');
  expect(text).toContain('Evalin');
  expect(text).toContain('Kamera 2 · mål 60');
  expect(text).toContain('Bildpar · mål 60 · 20,00 par/s');
  expect(text).toContain('korta hack 1 · över 50 ms 1');
});

it('does not bridge two guards, a hidden actor, an interruption, a finished route or a camera cut',()=>{
  const {m,frame}=run(),a=walker('guard'),b=walker('guard');
  frame(0,a);
  frame(500,b);
  frame(510,b,{lens:a});
  m.secondBreak();
  frame(520,b);
  frame(530,b);
  frame(570,{...b,shown:false});
  frame(900,b);
  m.interrupt('hidden');
  frame(2000,b);
  b.travel.visualClock.elapsed=b.travel.duration;
  frame(2080,b);
  const rows=m.stop().walks;
  expect(rows).toHaveLength(3);
  expect(rows.find(r=>r.view==='map')).toMatchObject({model:'guard',frames:7,interval:{count:3,max:10}});
  for(const row of rows.filter(r=>r.view!=='map')){
    expect(row.interval).toMatchObject({count:1,max:10});
    expect(row.over50).toBe(0);
  }
  expect(rows.find(r=>r.view==='pair').frames).toBe(6);
});

it('accounts for reduced motion at its own rate and never labels software or idle frames as 60/60 pairs',()=>{
  const {m,frame}=run(),lyra=walker('lyra');
  frame(0,lyra,{rate:30});
  frame(34,lyra,{rate:30});
  frame(101,lyra,{rate:15});
  frame(162,lyra,{software:true});
  frame(196,lyra,{software:true});
  const {walks}=m.stop();
  expect(walks).toHaveLength(3);
  expect(walks.some(r=>r.view==='pair')).toBe(false);
  expect(walks.filter(r=>r.view==='camera')).toMatchObject([
    {goal:30,frames:2,short:0,missed:0},{goal:60,frames:2,short:1,missed:1}
  ]);
});

it('collects only visible routed subjects in the active measurement',()=>{
  const {m,frame}=run(),a=walker();
  const old=m.sceneSample('action',null,0,60);
  m.walk(old,[a]);
  // A prepared but unsubmitted sample carries no interval.
  frame(10,walker('secret-model'));
  frame(20,{...a,background:true});
  frame(30,{...a,travel:undefined,moving:true});
  frame(40,{...a,travel:combatRoute(0,[[0,0],[0,0]],900)});
  expect(m.stop().walks).toBeUndefined();
  m.start();
  m.sceneFrame(old,'WebGPU',1,1,1);
  expect(m.stop().walks).toBeUndefined();
});

it('matches a moving principal in the real lens scheduler and excludes the zoom back to rest',async()=>{
  const meter=frameMeter();
  meter.start();
  const hero={...walker(),moving:true,r:25,x:0,y:0,angle:0};
  const feed={clientWidth:353,clientHeight:264,append(el){el.parentNode=this;}};
  const section={dataset:{view:'camera',battleId:'f'},querySelector:k=>k==='.combat-camera-feed'?feed:{}};
  const state={actors:[hero],root:{querySelector:()=>section},camera2Mode:'real3d',
    fight:{id:'f',active_actor_id:hero.id,round_number:1},cameraVisible:()=>true,cameraTheme:'village'};
  const scene={name:'WebGPU',limit:8192,canvas:{setAttribute(){},remove(){}},draw:items=>items};
  const lens=secondCamera(async()=>scene,meter);
  for(let i=0;i<60;i++){
    const t=i*1000/60;
    if(i===30){hero.travel=undefined;hero.moving=false;}
    const sample=meter.sceneSample('action',null,t,60);
    meter.walk(sample,state.actors);
    meter.sceneFrame(sample,'WebGPU',1888,1888,1);
    lens.update(state,state.actors,null,t,false,true);
    await Promise.resolve();
  }
  lens.stop();
  const report=meter.stop();
  const pair=report.walks.find(r=>r.view==='pair');
  expect(pair.frames).toBeGreaterThan(20);
  expect(pair.fps).toBeCloseTo(60);
  expect(pair.interval.count).toBe(pair.frames-1);
  expect(report.camera2.motion.interval.count).toBeGreaterThan(pair.frames);
});
