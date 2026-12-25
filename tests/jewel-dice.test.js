import {readFileSync} from 'node:fs';
import {Application} from 'pixi.js';
import {Vector3} from '@pixi/3d';
import {expect,it,vi} from 'vitest';
import {makeJewelDice,preloadStone} from '../src/features/dice/initiative/jewel-dice.js';
import faces from '../src/features/dice/initiative/t10-faces.json';

const glb=readFileSync(new URL('../src/features/dice/initiative/t10.glb',import.meta.url));

it('uses one Pixi layer for all T10 roles, with independent fades and a reusable model',async()=>{
  const fetchStone=vi.fn(async()=>({ok:true,arrayBuffer:async()=>Uint8Array.from(glb).buffer}));
  const render=vi.fn(),destroy=vi.fn(),host={append:vi.fn()};
  let stage,layer,second;
  try{
    vi.stubGlobal('fetch',fetchStone);
    vi.stubGlobal('removeEventListener',vi.fn());
    vi.stubGlobal('cancelAnimationFrame',vi.fn());
    vi.spyOn(Application.prototype,'init').mockImplementation(async function(options){
      expect(options.autoStart).toBe(false);
      const canvas={remove:vi.fn(),setAttribute:vi.fn(),dataset:{}};
      this.renderer={canvas,render,destroy,gl:{getParameter:()=>'WebGL 2.0',isContextLost:()=>false},
        resize(width,height){Object.assign(canvas,{width,height})}};
      for(const plugin of Application._plugins)plugin.init.call(this,options);
      stage=this.stage;
    });
    fetchStone.mockResolvedValueOnce({ok:false,status:503});
    await expect(preloadStone()).rejects.toThrow('503');
    const loading=preloadStone();
    layer=await makeJewelDice();
    await loading;
    const entries=['player','foe','npc','foe','player','foe'].map((role,i)=>({role,die:i+1}));
    layer.attach(host,entries,864);
    expect(layer.canvas.dataset.stones).toBe('emerald,ruby,sapphire,ruby,emerald,ruby');
    expect(host.append).toHaveBeenCalledWith(layer.canvas);
    const dice=stage.children[0].root.children.filter(node=>node.children.length===3);
    expect(dice).toHaveLength(6);
    const meshes=dice.flatMap(d=>d.children);
    const geometries=new Set(meshes.map(m=>m.geometry));
    const release=[...geometries].map(geometry=>vi.spyOn(geometry,'destroy'));
    const materials=new Set(meshes.map(m=>m.material));
    expect(geometries.size).toBe(3);
    expect(materials.size).toBe(7); // shared gold, three stones and their grooves
    for(let i=0;i<6;i++)layer.pose(i,i+1,-.35,540,540,71,(i+1)/7);
    const fades=meshes.map(m=>m.material);
    for(const [i,d] of dice.entries())for(const mesh of d.children){
      expect(mesh.material.alphaMode).toBe('blend');
      expect(mesh.material.alpha).toBeCloseTo((i+1)/7);
      expect(mesh.material.state.depthMask).toBe(true);
    }
    layer.render();
    expect(render).toHaveBeenCalledOnce();
    // Test the actual transformed GLB face directions for all sixty landings.
    for(let value=1;value<=10;value++){
      layer.attach(host,entries.map(e=>({...e,die:value})),864);
      for(const [i,d] of dice.entries()){
        const x=175+i%3*350,y=450+Math.floor(i/3)*325;
        layer.pose(i,value,.27,x,y,71,1);
        expect(layer.pose(i,value,.78,x,y,71,1)).toEqual({x,y});
        const heights=faces.map(f=>new Vector3(...f.normal).applyQuaternion(d.quaternion).z);
        const face=faces[heights.indexOf(Math.max(...heights))];
        expect(face.value).toBe(value);
        expect(new Vector3(...face.up).applyQuaternion(d.quaternion).y).toBeGreaterThan(.95);
        for(const mesh of d.children)expect(materials.has(mesh.material)).toBe(true);
      }
    }
    expect(()=>layer.attach(host,[{role:'player',die:0}],864)).toThrow(RangeError);
    layer.dispose();layer.dispose();
    expect(destroy).toHaveBeenCalledOnce();
    for(const free of release)expect(free).toHaveBeenCalledWith(true);
    for(const resource of [...materials,...fades])expect(resource.destroyed).toBe(true);
    second=await makeJewelDice();
    vi.stubGlobal('document',{createElement:()=>host});
    second.warm();
    expect(second.canvas.dataset.stones).toBeUndefined();
    expect(second.canvas.remove).toHaveBeenCalledOnce();
    second.attach(host,entries,512);
    expect(second.canvas.hidden).toBe(true);
    second.render();
    expect(second.canvas.hidden).toBe(false);
    expect(fetchStone).toHaveBeenCalledTimes(2); // first failure plus one successful fetch
  }finally{layer?.dispose();second?.dispose();vi.unstubAllGlobals();vi.restoreAllMocks()}
});
