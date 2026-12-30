import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {presets} from '../features/map/prometheus/quality.js';

afterEach(()=>vi.unstubAllGlobals());

it.each([
  {version:162,profile:{...presets.max3d.pixi,elementMax:false},extra:0,rings:22},
  {version:163,profile:presets.max3d.pixi,extra:6144,rings:18}
])('adds skinned flames only in MAX and keeps the original poses, morphs and light in both full views ($version)',async({profile,extra,rings})=>{
  const signal=new AbortController().signal;
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  const film=await createAlly('fire',signal,presets.film3d.pixi);
  const board=await createAlly('fire',signal,profile);
  const lens=await createAlly('fire',signal,{...profile,camera2:true});
  try{
    const meshes=actor=>actor.node.children.filter(m=>m.skeleton);
    const light=actor=>actor.node.children.find(m=>!m.skeleton);
    const [body,plume,wisps]=meshes(board);
    expect(meshes(film)).toHaveLength(2);
    expect(meshes(board)).toHaveLength(3);
    expect(meshes(lens)).toHaveLength(3);
    expect(body.skeleton).toBe(plume.skeleton);
    expect(body.skeleton).toBe(wisps.skeleton);
    expect(body.skeleton===meshes(lens)[0].skeleton).toBe(false);
    expect(body.geometry.morphTargetCount).toBe(10);
    expect(body.geometry.indices.length+plume.geometry.indices.length).toBe(338136+extra*3);
    expect(wisps.castShadow).toBe(false);
    expect(wisps.material.alphaMode).toBe('blend');
    expect(wisps.material.state.blendMode).toBe('add');
    expect(wisps.geometry.indices.every(i=>i<wisps.geometry.vertexCount)).toBe(true);
    expect(wisps.geometry.indices.length/3).toBe(126*(rings-1)*8*2);
    expect(wisps.geometry.vertexCount).toBe(126*rings*8);
    const roots=wisps.geometry.attributes.aPosition.buffer.data;
    const lensRoots=meshes(lens)[2].geometry.attributes.aPosition.buffer.data;
    expect(roots.every((value,i)=>value===lensRoots[i])).toBe(true);
    const weights=wisps.geometry.attributes.aWeights.buffer.data;
    const joints=wisps.geometry.attributes.aJoints.buffer.data;
    expect(joints.every(id=>id<112)).toBe(true);
    for(let i=0;i<weights.length;i+=4*rings*8){
      expect(weights[i]+weights[i+1]+weights[i+2]+weights[i+3]).toBeCloseTo(1);
    }
    const times=[1.065,1.98,1.7,1.43,0.9,0.78,1.15,2.95];
    for(const [clip,t] of times.entries()){
      const frame={clip,t,time:1234+t},marker={};
      film.pose(frame,marker);
      for(const actor of [board,lens]){
        const sample={};
        actor.pose(frame,sample);
        expect(sample.fire).toEqual(marker.fire);
        expect(meshes(actor)[0].weights).toEqual(meshes(film)[0].weights);
        expect(light(actor).intensity).toBe(light(film).intensity);
        expect(light(actor).range).toBe(light(film).range);
        const data=meshes(actor)[2].material.data;
        expect(data.flameTime).toBeCloseTo(frame.time);
        expect(data.flameLife*data.flamePower).toBeCloseTo(marker.fire.strength);
      }
    }
    expect(wisps.material.data.flameLife).toBeLessThan(.01);
    board.pose({clip:0,t:0});
    expect(wisps.material.data.flameLife).toBe(1);
    expect(meshes(lens)[2].material.data.flameLife).toBeLessThan(.01);
  }finally{board.destroy();lens.destroy();film.destroy();}
});
