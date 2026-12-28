import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';
import {sceneModels} from '../features/map/prometheus/pixi-scene.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {lensFrame} from '../features/map/prometheus/paired-clock.js';
import {film} from '../features/map/prometheus/pixi-effects.js';

afterEach(()=>vi.unstubAllGlobals());

it('selects optimized profiles for tactical boards, never changing the shared preset',()=>{
  const board=boardProfile('max3d');
  expect(board.board151).toBe(true);
  expect(boardProfile('max3d')).toBe(board);
  expect(presets.max3d.pixi.board151).toBeUndefined();
  expect(boardProfile('real3d')).toMatchObject({...presets.real3d.pixi,evalinBoard:'real'});
  expect(presets.real3d.pixi.evalinBoard).toBeUndefined();
  expect(boardProfile('unsupported')).toBeUndefined();
});

it('keeps sunlight, colour and emitter intensity while removing the second shadow pass on the board',()=>{
  function lights(profile){
    const view={root:new Container3D()};
    const update=film(view,profile);
    const fire={x:0,y:0,angle:0,scale:1,model:'fire',shown:true,marker:{fire:{x:0,y:1,z:0,strength:1}}};
    update(0,[fire],{cx:0,cy:0,r:1,timeOfDay:'morning'});
    const sun=view.root.children[0],spot=view.root.children.find(n=>n.type==='spot');
    const values={sun:sun.castShadow,spot:spot.castShadow,intensity:spot.intensity};
    view.root.destroy({children:true});
    return values;
  }
  const reference=lights(presets.max3d.pixi);
  expect(reference.sun&&reference.spot).toBe(true);
  expect(reference.intensity).toBeGreaterThan(0);
  expect(lights(boardProfile('max3d'))).toEqual({...reference,spot:false});
  expect(lights({...boardProfile('max3d'),camera2:true})).toEqual(reference);
});

it('samples the current pose only for matching, already presented models on a busy board',()=>{
  const pose={id:'a',visual:{},kit:'sword',model:'astrid',t:.5};
  const shown={...pose,t:.2,shown:true,terrainY:.7};
  expect(lensFrame([pose],[shown])).toEqual([expect.objectContaining({t:.5,shown:true,terrainY:.7})]);
  for(const delta of [{visual:{}},{shown:false},{kit:'bow'},{model:'lyra'},{owner:{}},{row:2}]){
    expect(lensFrame([pose],[{...shown,...delta}])).toEqual([]);
  }
  expect(lensFrame([pose])).toEqual([]);
});

it('reports actual skipped shadow triangles independently of colour and of GPU time',()=>{
  const meter=frameMeter();
  meter.start();
  for(const now of [0,17]){
    const sample=meter.sceneSample('action',1,now,60);
    Object.assign(sample,{camera:'map',triangles:1234,drawn:1,board151:true,culledActors:1,
      culledTriangles:1234,culledShadowTriangles:now?0:45});
    meter.sceneFrame(sample,'WebGPU',800,600,1);
  }
  expect(meter.stop().scene[0]).toMatchObject({board151:true,frames:2,culledFrames:2,
    totalCulledTriangles:2468,shadowSkippedFrames:1,totalCulledShadowTriangles:45});
});

it('does not shorten shared Astrid indices or lose a hair strand in the MAX portrait',async()=>{
  const read=vi.fn(async url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url)));
  vi.stubGlobal('fetch',read);
  const shared={};
  function camera(profile){
    const root=new Container3D(),signal=new AbortController().signal;
    const cast=sceneModels({root},signal,profile,undefined,shared);
    const p={id:'a',model:'astrid',kit:'right-dual',life:{time:1},angle:0,r:1,x:0,y:0,t:0,kind:'miss'};
    const rect={cx:0,cy:0,r:1,w:1890,h:1890,cam:{mode:'fight'}};
    return {
      async inspect(){
        const sample={drawn:0,triangles:0};
        await vi.waitUntil(()=>cast.update([p],rect,sample).length===1,{timeout:90000});
        const hair=root.children[0].children.find(n=>n.children?.some(m=>m.geometry?.attributes?.aPosition?.format==='float32x4'));
        return {total:sample.triangles,strips:hair.children.length,
          casting:hair.children.filter(m=>m.castShadow).length};
      },
      destroy:cast.destroy
    };
  }
  const board=camera(boardProfile('max3d'));
  const lens=camera({...presets.max3d.pixi,camera2:true});
  try{
    const first=await board.inspect(),loads=read.mock.calls.length;
    expect(shared.data.strips.reduce((n,p)=>n+(p.lengths?.length||0),0)).toBe(48484);
    expect(first.casting).toBe(0);
    expect(first.total).toBe(5703054);
    const full=await lens.inspect();
    expect(full).toEqual({total:9792262,strips:first.strips,casting:first.strips});
    expect(full.strips).toBeGreaterThan(0);
    expect(read).toHaveBeenCalledTimes(loads);
    board.destroy();
    expect(await lens.inspect()).toEqual(full);
  }finally{board.destroy();lens.destroy();}
},120000);
