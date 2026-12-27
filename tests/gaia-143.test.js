import {readFileSync} from 'node:fs';
import {expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {village,closedEdge} from '../features/map/prometheus/gaia-layout.js';
import {maxGround} from '../features/map/prometheus/gaia-max-ground.js';
import {contactShade,walkingSurface} from '../features/map/prometheus/gaia-max-contact.js';
import {groundPose} from '../features/map/prometheus/gaia-footing.js';
import {combatRoute,routePose} from '../features/map/prometheus/combat-route.js';
import {mageFrame} from '../features/map/prometheus/magic-events.js';
import {evalinFrame} from '../features/map/prometheus/evalin-events.js';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {presets} from '../features/map/prometheus/quality.js';

const open=village.cells.filter(p=>p.kind==='open');
const radius=83.6;
const point=p=>[p.x*radius,p.z*radius];
const rect={cx:580,cy:795,r:radius,cam:{mode:'fight'}};
const cast=['astrid','guard','lyra','evalin'];

it('samples only the solid surface before bushes and ruins, including broken paving and the unpaved rut',()=>{
  const floor=maxGround(village.cells);
  try{
    const bush={geometry:{positions:[0,1.8,0,15,1.8,15,0,1.8,15],indices:[0,1,2]}};
    contactShade(floor,[],{children:[bush]});
    const y=walkingSurface(floor.children[0]);
    expect(y(-1,-1)).toBeUndefined();
    expect(y(23,1)).toBeUndefined();
    expect(y(NaN,1)).toBeUndefined();
    for(const c of open)expect(Math.abs(y(c.x,c.z))).toBeLessThan(.021);
    expect(y(Math.sqrt(3)*1.5,9)).toBeGreaterThan(.21);
    const rut=Array.from({length:101},(_,i)=>y(Math.sqrt(3)*(2.5+i*.01),10.5));
    expect(Math.min(...rut)).toBeLessThan(-.087);
  }finally{floor.destroy({children:true,geometry:true,material:true});}
});

it('respects world yaw, hand, pose offset, airborne and downed actors without accumulating changes',()=>{
  const plane=(x,z)=>.03*(x-3)+.09*(z-7);
  const a={x:2*radius,y:6*radius,dx:radius,dy:radius,model:'astrid',kit:'right-dual',angle:Math.PI/2};
  const pos=groundPose(plane,a,radius);
  expect(pos.y).toBeCloseTo(.02,6);
  expect(pos.height(.1,0)).toBeCloseTo(-.029,6);
  expect(pos.foot(.1,0,-.02,.18,.07,0)).toBeCloseTo(-.009+.18*.03,6);
  for(const p of [{...a,kit:'left-dual'},{...a,model:'guard'},{...a,model:'lyra',data:{mirror:true}}]){
    const g=groundPose(plane,p,radius);
    expect(g.height(.1,0)+g.y).toBeCloseTo(.009,6);
  }
  for(const overrides of [{model:'fire'},{model:'grave'},{lift:.3},{visual:{dataset:{icarus:'air'}}}]){
    expect(groundPose(plane,{...a,...overrides},radius)).toBeUndefined();
  }
  expect(groundPose(undefined,a,radius)).toBeUndefined();
  const down={...a,target:true,kind:'down'};
  const drop=t=>groundPose(plane,{...down,t},radius).y;
  expect(drop(1.3)).toBe(pos.y);
  expect(drop(2)).toBeGreaterThan(pos.y);
  expect(drop(2.58)).toBeGreaterThan(drop(2));
  expect(groundPose(plane,{...down,t:2.58},radius).pitch).toBeCloseTo(-Math.atan(.03),6);
  expect(drop(1.3)).toBe(pos.y);
});

function pose(model,travel,ms,duration){
  const step=routePose({model,travel,r:radius},ms),t=ms/duration;
  const [x,y]=travel.from.map((v,i)=>v+(travel.to[i]-v)*t);
  const angle=step?.heading??travel.legs[0].angle,gait=step?.gait;
  const p={id:model,model,x,y,r:radius,angle,kit:'right-same-dual',life:{time:ms*.001},gait,kind:'miss',t:0};
  if(model==='lyra')p.data={...mageFrame(ms,0),angle,gait,mirror:false};
  if(model==='evalin')p.data={...evalinFrame(ms,0,null,{armed:true,mirror:false}),angle,gait};
  return p;
}

it('poses all four skinned actors across every legal directed passage, with a reversible flat comparison',async()=>{
  const root=new Container3D(),control=new AbortController();
  const models=battleModels({root},control.signal,presets.max3d.pixi);
  const floor=maxGround(village.cells);
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url)));
  try{
    contactShade(floor,[]);
    const surface=walkingSurface(floor.children[0]);
    let paths=0,poses=0;
    for(const a of open)for(const b of open){
      if(Math.abs(Math.hypot(a.x-b.x,a.z-b.z)-Math.sqrt(3))>.00001)continue;
      if(closedEdge.every(([q,r])=>[a,b].some(p=>p.q===q&&p.r===r)))continue;
      const duration=600,route=combatRoute(0,[point(a),point(b)],duration);
      for(let ms=0;ms<=duration;ms+=50){
        const items=cast.map(model=>pose(model,route,ms,duration));
        if(!poses)await vi.waitFor(()=>expect(models.update(items,rect)).toHaveLength(4),{timeout:80000});
        const ready=models.update(items,rect,undefined,surface);
        if(ready.length!==4||!ready.every(p=>Number.isFinite(p.terrainY)&&p.shown&&Math.abs(p.terrainY)<.32))
          throw Error('Invalid pose on '+[a.q,a.r,b.q,b.r,ms]);
        if(ms===300){
          const heights=ready.map(p=>p.terrainY);
          if(a.q===-2&&a.r===6&&b.q===-1&&b.r===6){
            expect(heights.every(h=>h>.13)).toBe(true);
            expect(root.children.every(node=>node.position.y>.13)).toBe(true);
          }
          const uncorrected=models.update(items,rect);
          if(!uncorrected.every(p=>p.terrainY===0))throw Error('Stale ground');
          const replay=models.update(items,rect,undefined,surface);
          if(!replay.every((p,i)=>p.terrainY===heights[i]))throw Error('Non-deterministic contact');
        }
        poses+=ready.length;
      }
      paths++;
    }
    expect(paths).toBe(196);
    expect(poses).toBe(10192);
  }finally{
    models.destroy();control.abort();vi.unstubAllGlobals();
    floor.destroy({children:true,geometry:true,material:true});
  }
},120000);
