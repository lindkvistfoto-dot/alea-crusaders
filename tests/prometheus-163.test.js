import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {presets,boardProfile} from '../features/map/prometheus/quality.js';
import {Container3D} from '@pixi/3d';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {sequence163,profiles163,phase163,portrait163} from '../dev-tests/prometheus-163/sequence.js';
import {track163,verdict} from '../dev-tests/prometheus-163/measure.js';
import {summary} from '../dev-tests/prometheus-161/bench.js';

afterEach(()=>vi.unstubAllGlobals());

it('enables both new actors only at MAX and keeps the previous fire path in the comparison',()=>{
  for(const key of ['base3d','high3d','real3d','film3d','max3d']){
    for(const p of [presets[key].pixi,boardProfile(key)]){
      expect(!!p.guardMax).toBe(key==='max3d');
      expect(!!p.elementMax).toBe(key==='max3d');
    }
  }
  for(const [i,p] of profiles163(true).entries()){
    expect(p).toEqual({...profiles163()[i],guardMax:false,elementMax:false});
    expect(p.fireMax).toBe(true);
  }
  for(const model of ['guard','fire']){
    const old=portrait163(model,false,-1.12,true),current=portrait163(model,false,-1.12,false);
    expect(old.items).toEqual(current.items);
    expect(old.rect).toEqual(current.rect);
  }
});

it('stages one foreground packet in the worker, even with separate devices, without sharing poses',async()=>{
  const scope={};
  vi.stubGlobal('self',scope);
  await import('../features/map/prometheus/guard-decode-worker.js');
  const posts=vi.fn();
  vi.stubGlobal('Worker',class{
    postMessage(data){
      posts(data.max);
      scope.postMessage=(model,transfer)=>{
        const packet=structuredClone(model,{transfer});
        expect(packet.max.parts[0].data.weights).toBeInstanceOf(Uint8Array);
        queueMicrotask(()=>this.onmessage({data:packet}));
      };
      scope.onmessage({data:structuredClone(data)});
    }
    terminate(){}
  });
  vi.stubGlobal('fetch',vi.fn(async url=>new Response(readFileSync(url))));
  const owner={},a=new AbortController(),b=new AbortController();
  const [p,q]=profiles163();
  const [left,right]=await Promise.all([guardFactory(undefined,p,a.signal,owner),guardFactory(undefined,q,b.signal,owner)]);
  try{
    expect(posts).toHaveBeenCalledExactlyOnceWith(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    const x=left.create(),y=right.create();
    const ga=x.node.children[0].geometry,gb=y.node.children[0].geometry;
    expect(ga).not.toBe(gb);
    expect(ga.positions.buffer===gb.positions.buffer).toBe(true);
    expect(x.skeleton).not.toBe(y.skeleton);
    a.abort();left.destroy();
    y.pose({incoming:true,t:1.28});
    expect(y.visibleTriangles).toBeGreaterThan(172020);
  }finally{a.abort();b.abort();left.destroy();right.destroy();}
});

it('lets the board finish when camera two closes during the same two parallel downloads',async()=>{
  const go=Promise.withResolvers();
  vi.stubGlobal('fetch',vi.fn(async(url,{signal})=>{
    await go.promise;
    signal.throwIfAborted();
    return new Response(readFileSync(url));
  }));
  const owner={},a=new AbortController(),b=new AbortController();
  const [p,q]=profiles163();
  const lens=guardFactory(undefined,q,b.signal,owner);
  const board=guardFactory(undefined,p,a.signal,owner);
  expect(fetch).toHaveBeenCalledTimes(2);
  b.abort();
  go.resolve();
  await expect(lens).rejects.toMatchObject({name:'AbortError'});
  const factory=await board;
  try{expect(factory.create().triangles).toBeGreaterThan(172020);}
  finally{a.abort();factory.destroy();}
});

it.each(['max','mobile','small'])('uses the same poses and viewport per variant in %s',scene=>{
  const [old,now]=['162','163'].map(variant=>sequence163({scene,variant}));
  for(const t of [0,500,1650,3499,3500,5499,5500,7000,8500,11000,11500]){
    const [frame,lens]=now.pose(t);
    const other=old.pose(t);
    const items=frame.items;
    expect(items).toEqual(other[0].items);
    expect(items.filter(p=>p.model==='guard')).toHaveLength(4);
    expect(items.some(p=>p.model==='fire')).toBe(t>=5500&&t<11500);
    expect(!!items.find(p=>p.model==='lyra').data.preparation).toBe(t>=3500&&t<5500);
    expect(frame.rect.w).toBe(({max:1888,mobile:1014,small:320})[scene]);
    if(scene==='mobile')expect(lens).toBeUndefined();
    else{
      expect(lens.items).toEqual(other[1].items);
      expect(lens.items[0].model).toBe(t<3500||t>=11500?'guard':t<5500?'lyra':'fire');
      expect(lens.rect.w).toBe(scene==='max'?883:240);
      expect(lens.rect.cam).toEqual(other[1].rect.cam);
    }
  }
});

it('separates timings, identifies stalls during the attack and never labels mobile or software as 60/60',()=>{
  const trace=track163();
  const records=Array.from({length:720},(_,i)=>{
    const start=i*1000/60;
    const r={t:start,start,answers:[start+4,start+6]};
    trace.begin(r,start);
    r.begin=[start,start+1];r.end=[start+1,start+2];r.triangles=[300,100];
    return r;
  });
  const result={options:{scene:'max'},series:[summary(records,0,true)]};
  trace.finish(records,result.series[0]);
  expect(result.series[0].cameras[1]).toMatchObject({latency95:6,cpu95:1,triangles:{peak:100}});
  expect(verdict(result)).toBe('60/60 uppnått');
  expect(verdict({...result,options:{scene:'mobile'}})).toBe('60 på mobilen');
  expect(verdict({...result,series:[summary(records,0,false)]})).toBe('Funktionsprov');
  records[50].answers[0]+=70;
  const row=summary(records,0,true);
  trace.finish(records,row);
  expect(row.trace.slowest[0].phase).toBe('Hugg');
  expect(phase163(9500)).toBe('Upplösning');
  expect(row.goal).toBe(false);
  trace.close();
});

it('has the near Lyra available on the very first frame of the cut to the spirit',async()=>{
  const read=url=>readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url);
  vi.stubGlobal('fetch',vi.fn(url=>new Response(read(url))));
  const root=new Container3D(),ctrl=new AbortController();
  const {pose,profiles}=sequence163({scene:'max',variant:'163'});
  const lens=battleModels({root},ctrl.signal,profiles[1],undefined,{});
  function draw(t){
    const {items,rect}=pose(t)[1];
    return lens.update(items,rect);
  }
  const wait={timeout:45000,interval:10};
  try{
    await vi.waitUntil(()=>draw(3510).length===3,wait);
    const before=[...root.children];
    await vi.waitUntil(()=>!lens.warmFire(null,true),wait);
    expect(root.children).toHaveLength(3);
    expect(before.every((node,i)=>root.children[i]===node)).toBe(true);
    const requests=fetch.mock.calls.length;
    expect(draw(5500).map(p=>p.model)).toEqual(['fire','guard','lyra']);
    expect(root.children.includes(before[0])).toBe(false);
    expect(draw(8500)).toHaveLength(3);
    expect(draw(3510)).toHaveLength(3);
    expect(root.children.includes(before[0])).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(requests);
  }finally{ctrl.abort();lens.destroy();}
  expect(root.children).toHaveLength(0);
},100000);
