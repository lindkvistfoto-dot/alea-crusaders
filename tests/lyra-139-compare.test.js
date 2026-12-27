import {expect,it} from 'vitest';
import {compare,setupShot,versions} from '../dev-tests/lyra-139/trial.js';
import {presets} from '../features/map/prometheus/quality.js';

const settings={view:'map',pose:'orb',size:480,light:'morning',intervals:30};

it('locks the tilted map, fire pose, portrait, lighting and resolution across all three tiers',()=>{
  expect(versions.map(v=>v.tier)).toEqual(['legacy','pixi','maxi']);
  for(const [view,pose,pitch] of [['map','orb',29],['portrait','idle',8]]){
    const shots=versions.map(({tier})=>setupShot({...settings,view,pose},tier));
    shots.forEach(({profile,cast,rect},index)=>{
      expect(profile).toEqual({...presets.max3d.pixi,lyraTier:versions[index].tier});
      expect(rect).toEqual(shots[0].rect);
      expect(rect).toMatchObject({w:480,h:600,timeOfDay:'morning',cam:{mode:view,ortho:view==='map'}});
      expect(rect.cam.s).toBeCloseTo(Math.sin(pitch*Math.PI/180));
      expect(cast).toEqual(shots[0].cast);
      expect(cast[0].data).toMatchObject({clip:'idle',t:1.5});
      expect(cast[0].data.preparation).toEqual(pose==='orb'?{kind:'orb',age:1.5}:undefined);
    });
  }
});

it('keeps one renderer alive, reuses the chosen backend and counts queue delays after warm-up',async()=>{
  let now=0,live=0;
  const attempts=[],saved=[];
  await compare(settings,{
    signal:new AbortController().signal,
    frame:async()=>now+=100,
    progress:()=>{},
    open:async({backend,profile})=>{
      attempts.push(backend);
      if(backend==='webgpu')throw Error('WebGPU unavailable');
      expect(live++).toBe(0);
      let ticks=0;
      return {
        canvas:profile.lyraTier,name:'WebGL2',limit:2048,
        canDraw:()=>++ticks%6!==0,
        draw(items,rect,sample){
          sample.triangles=123;
          return ticks<=2?[]:items;
        },
        destroy:()=>live--
      };
    },
    capture(index,canvas,{triangles,timing}){
      expect(live).toBe(1);
      expect(canvas).toBe(versions[index].tier);
      expect(triangles).toBe(123);
      expect(timing).toMatchObject({n:30,median:100,p95:200});
      saved.push(now);
    }
  });
  expect(live).toBe(0);
  expect(attempts).toEqual(['webgpu','webgl','webgl','webgl']);
  expect(saved).toHaveLength(3);
  expect(saved[0]).toBeGreaterThanOrEqual(1500+30*100);
});

it('releases the active renderer on cancellation and never starts the next tier',async()=>{
  const controller=new AbortController();
  let started=0,closed=0;
  await expect(compare(settings,{
    signal:controller.signal,progress:()=>{},
    open:async()=>{started++;return {destroy(){closed++;}};},
    frame:async()=>{controller.abort();return 0;}
  })).rejects.toMatchObject({name:'AbortError'});
  expect([started,closed]).toEqual([1,1]);
});

it('captures a still on the first complete frame before requesting another animation frame',async()=>{
  let n=0,copied=0;
  await compare({...settings,intervals:0},{
    signal:new AbortController().signal,
    frame:async()=>++n*16,
    progress:()=>{},
    open:async()=>({
      limit:2048,name:'WebGL2',canDraw:()=>true,
      draw:items=>items,destroy:()=>{}
    }),
    capture(i,canvas,sample){
      expect(sample.timing).toBeNull();
      expect(n).toBe(++copied);
    }
  });
  expect(copied).toBe(3);
});

it('separates occasional long frame intervals from optional, delayed GPU timings',async()=>{
  let t=0;
  const probes=[];
  await compare({...settings,intervals:3},{
    signal:new AbortController().signal,
    frame:async()=>t+=100,
    progress:()=>{},
    open:async()=>{
      let i=0;
      return {limit:2048,name:'WebGL2',canDraw:()=>true,destroy:()=>{},
        draw(items,rect,sample){
          if(sample.receiveGPU){
            if(i===1)t+=900;
            const ms=[3,8,2,7][i++];
            if(i===4)sample.drain=async()=>sample.receiveGPU(ms);
            else sample.receiveGPU(ms);
          }
          return items;
        }};
    },
    capture(i,canvas,sample){probes.push(sample.timing);}
  });
  expect(probes).toHaveLength(3);
  for(const t of probes)expect(t).toMatchObject({n:3,median:100,max:1000,long:3,gpuMs:5,gpuSamples:4});
});
