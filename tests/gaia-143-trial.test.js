import {expect,it} from 'vitest';
import {project} from '../features/map/prometheus/pixi-camera.js';
import {village} from '../features/map/prometheus/gaia-layout.js';
import {passage} from '../dev-tests/gaia-140/passage.js';
import {shot} from '../dev-tests/gaia-140/trial.js';

const routes={backe:[[-2,6],[-1,6]],sanka:[[-1,7],[0,7]],sten:[[1,7],[1,8]]};
const options={view:'steg',yaw:0,zoom:1,party:true,light:'morning',w:1500,h:850};

it.each(['astrid','guard','lyra','evalin'])('scrubs the same %s pose across three public paths in both directions',model=>{
  for(const [path,endpoints] of Object.entries(routes)){
    const walk=passage(model,path);
    const [a,b]=endpoints.map(([q,r])=>village.cells.find(p=>p.q===q&&p.r===r&&p.kind==='open'));
    const {sample,duration}=walk;
    const start=sample(0).actor,end=sample(duration).actor;
    expect(start).toMatchObject({model,x:a.x,y:a.z});
    expect(end.x).toBeCloseTo(b.x);
    expect(end.y).toBeCloseTo(b.z);
    const elapsed=duration*.5;
    const mid=sample(elapsed),back=sample(duration+480+elapsed);
    expect(mid.actor.gait.weight).toBe(1);
    expect(back.actor.gait.weight).toBe(1);
    if(model==='lyra'||model==='evalin'){
      expect(mid.actor.data.gait).toEqual(mid.actor.gait);
      expect(mid.actor.data.angle).toBe(mid.actor.angle);
    }
    expect(back.actor.x).toBeCloseTo(mid.actor.x);
    expect(back.actor.y).toBeCloseTo(mid.actor.y);
    expect(Math.cos(mid.actor.angle-back.actor.angle)).toBeCloseTo(-1);
    expect(sample(elapsed)).toEqual(mid);
    const on=shot({...options,walk,elapsed}),off=shot({...options,walk,elapsed,footing:false});
    expect(on.actors).toEqual([mid.actor]);
    expect(off.actors).toEqual(on.actors);
    expect(on.rect.disableFooting).toBe(false);
    expect(off.rect).toEqual({...on.rect,disableFooting:true});
    for(const viewport of [{},{w:390,h:570}]){
      const {rect}=shot({...options,...viewport,walk,elapsed});
      for(const actor of [start,mid.actor,end])for(const h of [-.11,model==='evalin'?1.5:2.24]){
        const [x,y]=project(rect.cam,actor.x-rect.cx,h,actor.y-rect.cy);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(rect.w);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(rect.h);
      }
    }
  }
});
