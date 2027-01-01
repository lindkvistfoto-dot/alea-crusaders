import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {Container3D} from '@pixi/3d';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';
import {overviewMesh} from '../features/map/prometheus/actor-reduce.js';
import {framing} from '../features/map/prometheus/pixi-camera.js';
import {secondLens} from '../features/map/prometheus/second-lens.js';
import {secondCast} from '../features/map/prometheus/second-cast.js';
import {idle} from '../dev-tests/bystrid-rotation/solo.js';
import {decodeHair} from '../features/map/prometheus/lyra-139/decode.js';
import {partReader} from '../features/map/prometheus/lyra-139/reader.js';
import parts from '../features/map/prometheus/lyra-139/pixi.json';

afterEach(()=>vi.unstubAllGlobals());
const data=names=>gunzipSync(Buffer.concat(names.map(name=>readFileSync('features/map/prometheus/lyra-139/'+name))));

it('preserves the ordered samples on both sides of all 26,436 strands, even at a batch split',()=>{
  let original=0,packed=0,strands=0;
  for(const part of parts.parts.filter(p=>p.id==='hair')){
    const source=data(part.blocks),a=decodeHair(part,source),b=decodeHair({...part,compact:true},source);
    expect(isDeepStrictEqual(a.raw,b.raw)).toBe(true);
    original+=a.runs.length;packed+=b.runs.length;
    strands+=b.runs.reduce((n,r)=>n+r.count,0);
    if(a.runs.length===1){expect(b.runs).toEqual(a.runs);continue;}
    const reference=new Uint32Array(3*part.triangles);
    let offset=0;
    for(const {start,count,len} of a.runs)for(let i=0;i<count;i++){
      for(let j=0;j<len-1;j++){
        const s=2*(start+i*len+j);
        reference.set([s,s+1,s+2,s+2,s+1,s+3],offset);
        offset+=6;
      }
    }
    offset=0;
    for(const r of b.runs){
      expect(r.indices).toBeInstanceOf(Uint16Array);
      expect(r.indices.every((n,i)=>n+2*r.start===reference[offset+i])).toBe(true);
      offset+=r.indices.length;
      const far=overviewMesh({layout:r.layout,segments:6,size:r.indices.length,balanced:true})??r.indices;
      let first=0,k=0;
      for(const {len,count,keep} of r.layout)for(let q=0;q<count;q++){
        const last=first+2*(len-1),pieces=keep?len-1:Math.min(6,len-1);
        if(far[k]!==first||far[k+6*pieces-1]!==last+1)throw Error('Missing strand endpoint');
        k+=pieces*6;first=last+2;
      }
      expect(k).toBe(far.length);
    }
    expect(offset).toBe(reference.length);
  }
  expect({original,packed,strands}).toEqual({original:47,packed:22,strands:26436});
},30000);

it('recovers locally once after a failed decoder and releases an aborted worker immediately',async()=>{
  const p=parts.parts.find(x=>x.id==='hair'),a=data(p.blocks);
  const terminate=vi.fn();
  let active;
  vi.stubGlobal('Worker',class{
    constructor(){active=this;}
    postMessage(){}
    terminate(){terminate();}
  });
  const reader=partReader(new AbortController().signal),job=reader.read(p,a);
  active.onmessageerror();
  expect((await job).runs).toEqual(decodeHair(p,a).runs);
  await reader.read(p,a);reader.close();
  expect(terminate).toHaveBeenCalledTimes(1);
  const controller=new AbortController(),next=partReader(controller.signal).read(p,a);
  controller.abort();
  await expect(next).rejects.toMatchObject({name:'AbortError'});
  expect(terminate).toHaveBeenCalledTimes(2);
});

function local(){
  vi.stubGlobal('fetch',async u=>new Response(readFileSync(typeof u==='string'?new URL('..'+u,import.meta.url):u)));
  vi.stubGlobal('Worker',class{
    constructor(url){if(!String(url).includes('actor-overview-worker'))throw Error('Local unpack');}
    postMessage(job,transfer=[]){
      const copy=structuredClone(job,{transfer});
      queueMicrotask(()=>this.onmessage({data:overviewMesh(copy)}));
    }
    terminate(){}
  });
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function settle(cast,actors,rect){
  const start=performance.now();
  for(;;){
    const sample={drawn:0,triangles:0,measureModels:true};
    const ready=cast.update(actors,rect,sample);
    if(ready.length===actors.length&&!cast.update.pending158())return sample;
    if(performance.now()-start>60000)throw Error('Actor loading timed out');
    await sleep(10);
  }
}

it('keeps seven Film actors intact and restores the original meshes on a Realism camera cut',async()=>{
  local();
  const ctrl=new AbortController(),shared={lyraCommon:{}};
  const map=boardProfile('film3d'),closeup={...presets.real3d.pixi,camera2:true,limit:768};
  const make=profile=>battleModels({root:new Container3D()},ctrl.signal,profile,null,shared);
  const board=make(map),lens=make(closeup);
  const layout=[['lyra',0,0],['astrid',-2,0],['evalin',0,2],['guard',1.73,0],['guard',2.6,-1.5],['guard',.87,-1.5],['guard',-1.73,-3]];
  const setup=focus=>layout.map(([m,x,y],i)=>({...idle(m,1000),id:'slot'+i,x,y,shown:true,active:i===focus}));
  const meter=frameMeter();
  meter.start();
  try{
    const w=1888/90,list=setup(0);
    const rect=framing({clientWidth:755,clientHeight:755,viewBox:{baseVal:{width:w,height:w,x:-w/2,y:-w/2}}},list,map,'map',list[0].id,null,0,{pitch:80,dpr:1});
    rect.film=true;
    const total=await settle(board,list,rect);
    expect(total.triangles).toBe(2449651);
    expect(total.models.main).toMatchObject({guard:467584,lyra:1008242,evalin:596168,astrid:377657});
    const frame=Object.assign(meter.sceneSample('action',null,100,60),total,{camera:'map'});
    meter.sceneFrame(frame,'WebGPU',1888,1888,7);
    function shot(index,extra,distance){
      const all=setup(index),a=all[index],actors=[a];
      const rect=framing({clientWidth:353,clientHeight:264,viewBox:{baseVal:{width:353,height:264,x:0,y:0}}},actors,closeup,'portrait',a.id,null,0,{pitch:80,dpr:1});
      secondLens().frame(rect,actors,null,1000,false,false);
      rect.backdrop={theme:'village',now:1000};
      if(extra!=null){
        const p=all[extra];
        p.x=a.x-distance*rect.cam.tx;p.y=a.y-distance*rect.cam.tz;
        secondCast(rect,[a,p],{cameraVisible:()=>true},actors,{theme:'village'});
      }else secondCast(rect,all,{cameraVisible:()=>true},actors,{theme:'village'});
      return settle(lens,actors,rect);
    }
    const group=await shot(2);
    expect(group.models.main.evalin).toBe(656720);
    expect(group.models.background.lyra).toBeLessThan(1945200);
    expect(group.models.background.astrid).toBe(377657);
    expect(group.triangles).toBe(2772633);
    const snapshot=Object.assign(meter.secondSample(100,true,60),group,{backend:'WebGPU',cameraMax:false});
    meter.secondFrame(snapshot,706,528);
    const distant=await shot(0,2,8.65);
    expect(distant.models.main.lyra).toBe(2513428);
    expect(distant.models.background.evalin).toBeLessThan(596168);
    const duck=lens.figureActor('slot2').node;
    const feathers=duck.children.filter(m=>/^body\/feather(Neck|Throat)$/.test(m.label));
    const previous=feathers.map(m=>m.geometry);
    expect(feathers).toHaveLength(2);
    expect((await shot(2)).models.main.evalin).toBe(656720);
    expect(feathers.every((m,i)=>m.geometry!==previous[i])).toBe(true);
    const report=meter.stop();
    expect(report.scene[0].modelsAtPeak[0]).toEqual({model:'lyra',triangles:1008242,background:false});
    expect(report.camera2.profiles[0].modelsAtPeak[0]).toEqual({model:'lyra',triangles:1738256,background:true});
    expect(JSON.stringify(report)).not.toContain('slot2');
  }finally{ctrl.abort();lens.destroy();board.destroy();}
},120000);

it('never merges a new peak with the previous frame or includes unregistered model names',()=>{
  const meter=frameMeter();
  meter.start();
  for(const [t,model] of [[10,'guard'],[20,'private']]){
    const sample=meter.secondSample(t,true,60);
    Object.assign(sample,{backend:'WebGPU',cameraMax:false,triangles:t,drawn:1,models:{main:{[model]:t}}});
    meter.secondFrame(sample,706,528);
  }
  const [row]=meter.stop().camera2.profiles;
  expect(row.peakTriangles).toBe(20);
  expect(row.modelsAtPeak).toBeUndefined();
});
