import {afterEach,expect,it,vi} from 'vitest';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {gpuTimer} from '../features/map/prometheus/pixi-timing.js';
import {showReport} from '../features/map/prometheus/measurement-ui.js';

afterEach(()=>vi.unstubAllGlobals());

it('probes every offset of a six-frame cycle, with no extra probes in steady state',()=>{
  const gl={getExtension:()=>gl,getQuery:(_,key)=>key===gl.CURRENT_QUERY?null:64,
    CURRENT_QUERY:17,QUERY_COUNTER_BITS_EXT:18,isContextLost:()=>false,getParameter:()=>false,
    createQuery:()=>({}),beginQuery(){},endQuery(){},getQueryParameter:()=>1,deleteQuery(){}};
  const timer=gpuTimer({gl});
  const draw=(token,phase)=>{
    const sample={token,phase};
    timer.begin(sample);
    timer.end();
    return !!sample.drain;
  };
  for(const [token,phase] of [[1,'idle'],[1,'action'],[2,'action']]){
    const probes=Array.from({length:144},(_,i)=>draw(token,phase)?i:null).filter(n=>n!=null);
    expect(probes[0]).toBe(0);
    expect(probes).toHaveLength(24);
    for(let i=0;i<6;i++)expect(probes.filter(n=>n%6===i)).toHaveLength(4);
    for(let i=1;i<probes.length;i++){
      const gap=probes[i]-probes[i-1];
      expect(gap).toBeGreaterThanOrEqual(4);
      expect(gap).toBeLessThanOrEqual(8);
    }
  }
  timer.destroy();
});

it('splits valid Pixi timings by shadow request on submission, including out-of-order results',async()=>{
  const meter=frameMeter();
  meter.start();
  const pending=[];
  function draw(now,phase,request,duration){
    const sample=meter.sceneSample(phase,1,now,60);
    sample.camera='map';
    sample.method='test';
    sample.drain=()=>{};
    if(request!=null)Object.assign(sample,{sunSize:1024,sunReuse:request});
    meter.sceneFrame(sample,'WebGPU',1014,1014,6);
    pending.unshift(()=>sample.receiveGPU(duration));
  }
  draw(0,'idle',false,32);
  draw(16,'idle',true,8);
  draw(2000,'idle',false,22);
  draw(2016,'idle',true,14);
  draw(2032,'idle',true,NaN);
  draw(2048,'idle',false,Infinity);
  draw(2064,'idle',true,0);
  draw(2080,'action',false,25);
  draw(2096,'duel',undefined,31);
  for(const deliver of pending)deliver();
  const report=await meter.finish();
  const [idle,action,duel]=report.scene;
  expect(idle).toMatchObject({attempts:7,sunReuse:4,gpu:{count:4,median:14},
    gpuRefresh:{count:2,median:22,max:32},gpuReuse:{count:2,median:8,max:14},
    steady:{gpu:{count:2},gpuRefresh:{count:1,median:22},gpuReuse:{count:1,median:14}}});
  expect(action).toMatchObject({gpuRefresh:{count:1,median:25},gpuReuse:null});
  expect(duel.gpu.median).toBe(31);
  expect(duel.gpuRefresh).toBeUndefined();
  expect(duel.gpuReuse).toBeUndefined();
  const labels=[];
  const el=()=>({style:{},append(){},insertRow:el,set textContent(value){labels.push(value);}});
  vi.stubGlobal('document',{createElement:el});
  showReport(el(),report,{mode:'max3d'});
  const rows=labels.flatMap((label,i)=>label?.startsWith?.('GPU · återanvänd skugga')?[labels.slice(i+1,i+3)]:[]);
  expect(rows).toEqual([[2,'8,00'],[1,'14,00']]);
  expect(labels).toContainEqual(expect.stringContaining('hela Pixi-ritningen'));
});
