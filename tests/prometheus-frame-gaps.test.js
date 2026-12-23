import {afterEach,expect,it,vi} from 'vitest';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {showReport} from '../features/map/prometheus/measurement-ui.js';

afterEach(()=>vi.unstubAllGlobals());

function submit(m,now,extra={}){
  const {phase='action',clip='clip',camera='fight',actors=3,width=1888,
    software=false,drain,resize,cpu=1}=extra;
  m.scenePulse(now);
  const s=m.sceneSample(phase,clip,now,60);
  Object.assign(s,{camera,drain,resize,software,round:extra.round,movement:extra.movement,start:performance.now()-cpu});
  m.sceneFrame(s,'WebGPU',width,1888,actors);
  return s;
}

it('keeps the entire 1866.6 ms stall and distinguishes a late RAF from repeated queue waits',()=>{
  const results=[];
  for(const stalled of ['queue','pulse']){
    const m=frameMeter();
    m.start();
    submit(m,0);submit(m,33.4);
    if(stalled==='queue')for(let i=1;i<=111;i++){
      m.scenePulse(33.4+i*1000/60);
      m.sceneNote('queue');
    }
    submit(m,1900);
    const report=m.stop();
    const [gap]=report.gaps.peaks;
    expect(report.scene[0].interval.max).toBeCloseTo(1866.6,6);
    expect(report.gaps.count).toBe(1);
    expect(gap.ms).toBeCloseTo(1866.6,6);
    expect(gap.queue).toBe(stalled==='queue'?111:0);
    expect(gap.longestPulse).toBeCloseTo(stalled==='queue'?1000/60:1866.6,6);
    results.push(report.scene[0].fps);
  }
  expect(results[0]).toBe(results[1]);
});

it('relates map, size, loading and restart observations to their exact gap and omits private data',()=>{
  const m=frameMeter();m.start();
  submit(m,0,{clip:'private-1'});
  m.sceneNote('map');m.sceneNote('assets');m.sceneNote('empty');m.sceneNote('restart');
  m.sceneNote('private-2');m.sceneNote('__proto__');
  submit(m,124,{clip:'private-1',actors:4,width:1870});
  submit(m,226,{clip:'private-1',actors:4,width:1870});
  const r=m.stop();
  expect(r.gaps.peaks[0]).toMatchObject({map:1,assets:1,empty:1,resize:1,changed:true,restart:1});
  expect(r.gaps.peaks[1]).toMatchObject({map:0,assets:0,empty:0,resize:0,changed:false,restart:0});
  expect(JSON.stringify(r)).not.toContain('private');
});

it('reports phase and clip boundaries separately from true interruptions and steady intervals',()=>{
  const m=frameMeter();m.start();
  submit(m,0);submit(m,50);
  submit(m,500,{phase:'duel'});submit(m,850,{phase:'duel',clip:2});
  m.sceneNote('assets');m.interrupt('hidden');m.interrupt('pause');
  submit(m,6000);submit(m,6260);
  const r=m.stop();
  expect(r.gaps).toMatchObject({count:1,transitions:2,pauses:1,pausedMs:5150,maxPause:5150,reasons:{hidden:1,pause:0}});
  expect(r.gaps.peaks.map(p=>[p.ms,p.steady,p.transition])).toEqual([
    [450,false,true],[350,false,true],[260,true,false]]);
  expect(r.gaps.peaks[2].assets).toBe(0);
  expect(r.scene[0].interval.max).toBe(260);
  expect(r.scene[0].steady.over50).toBe(1);
  expect(r.scene[1].interval).toBeNull();
});

it('uses only the prior submission for a delayed GPU result, keeping an unsampled gap unknown',async()=>{
  const m=frameMeter();m.start();
  const first=submit(m,0,{cpu:22,drain:async()=>first.receiveGPU(57)});
  submit(m,64);
  const last=submit(m,123,{drain:async()=>last.receiveGPU(88)});
  const before=m.snapshot();
  const r=await m.finish();
  expect(before.gaps.peaks[0].gpu).toBeNull();
  expect(r.gaps.peaks[0].cpu).toBeGreaterThanOrEqual(22);
  expect(r.gaps.peaks.map(g=>g.gpu)).toEqual([57,null]);
  expect(r.scene[0].gpu.max).toBe(88);
});

it('matches only overlapping long tasks even if reported before, after or at the end of a capture',()=>{
  let onRecords,drain=[],stops=0,starts=0;
  vi.stubGlobal('PerformanceObserver',class{
    static supportedEntryTypes=['longtask'];
    constructor(fn){onRecords=records=>fn({getEntries:()=>records});}
    observe(options){expect(options.entryTypes).toEqual(['longtask']);starts++;}
    takeRecords(){return drain.splice(0);}
    disconnect(){stops++;}
  });
  const m=frameMeter();
  m.scenePulse(1);m.sceneNote('map');
  expect(starts).toBe(0);
  m.start();submit(m,100);
  onRecords([{startTime:75,duration:80,name:'private-url'}]);
  submit(m,200);
  submit(m,290);
  onRecords([{startTime:206,duration:55.5}]);
  submit(m,373);
  drain=[{startTime:309,duration:90}];
  const r=m.stop();
  expect(r.gaps.peaks.map(g=>g.task)).toEqual([55,55.5,64]);
  expect(r.gaps.observed).toBe(true);
  expect(stops).toBe(1);
  onRecords([{startTime:110,duration:87}]);
  expect(m.snapshot()).toEqual(r);
  expect(JSON.stringify(r)).not.toContain('private');
});

it('bounds the detail list while counting every slow interval and preserving the worst after the ring rolls',()=>{
  vi.stubGlobal('PerformanceObserver',class{
    static supportedEntryTypes=['longtask'];
    observe(){throw Error('disabled');}
  });
  const m=frameMeter();m.start();
  submit(m,0);submit(m,1866.6);
  for(let i=1;i<=7300;i++)submit(m,1866.6+75*i);
  const r=m.stop();
  expect(r.gaps.observed).toBe(false);
  expect(r.gaps.count).toBe(7301);
  expect(r.scene[0].over50).toBe(7301);
  expect(r.gaps.peaks).toHaveLength(24);
  expect(r.gaps.peaks[0].ms).toBe(1866.6);
  m.start();
  expect(m.stop().gaps.peaks).toHaveLength(0);
});

function reportText(report){
  let all='';
  const el=()=>({style:{},append(){},insertRow:el,set textContent(value){all+=value+'\n';}});
  vi.stubGlobal('document',{createElement:el});
  showReport(el(),report,{mode:'film3d'});
  return all;
}
it('shows only observed round and movement boundaries, without actor names or IDs',()=>{
  const m=frameMeter();m.start();
  submit(m,0,{round:2,movement:'private-id'});
  submit(m,100,{round:3,movement:'evalin'});
  submit(m,250,{round:3,movement:'lyra'});
  submit(m,1566.5,{round:3,movement:'lyra'});
  const report=m.stop();
  expect(report.gaps.peaks[0]).toMatchObject({fromRound:3,round:3,fromMovement:'lyra',movement:'lyra'});
  expect(JSON.stringify(report)).not.toContain('private-id');
  const ui=reportText(report);
  expect(ui).toContain('Runda 3 · Lyra i rörelse');
  expect(ui).toContain('Runda 2 → 3 · Evalin i rörelse efter avbrottet');
  expect(ui).toContain('Evalin i rörelse före avbrottet · Lyra i rörelse efter avbrottet');
});

it.each([['stress',false],['stress',true],['action',true]])('never declares parity for %s or software=%s', (phase,software)=>{
  const m=frameMeter();m.start();
  for(let i=0;i<240;i++)submit(m,i*1000/60,{phase,software,actors:8});
  m.sceneNote('map');
  submit(m,4150,{phase,software,actors:8});
  const ui=reportText(m.stop());
  expect(ui).not.toContain('uppnådda');
  expect(ui).toContain('Längsta bildintervall');
  expect(ui).toContain('kartlagret ersattes');
  expect(ui).toContain('GPU-prov saknas');
  if(phase==='stress'){
    expect(ui).toContain('Åttafigursprov');
    expect(ui).not.toContain('Ingen duell');
  }
});
