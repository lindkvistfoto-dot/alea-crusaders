import {describe,it,expect} from 'vitest';
import {Quaternion,Vector3} from '@pixi/3d';
import {Texture} from 'pixi.js';
import {physicalDice,landing,tumble} from '../src/features/dice/initiative/pixi-dice.js';
import {solid} from '../src/features/dice/initiative/solids.js';
import {polished} from '../src/features/dice/initiative/inlay.js';

describe('DEV 117 · Arcane dice',()=>{
  it('uses zero on the units die and only 00 + 0 for 100',()=>{
    for(let value=1;value<=100;value++){
      const entry={type:'d100',value,x:200,size:45,base:'#102e52'};
      const [tens,units]=physicalDice([entry]);
      expect([tens.type,units.type]).toEqual(['d100','d0']);
      expect(tens.value+units.value).toBe(value%100);
      expect(tens.value%10).toBe(0);
      expect(units.value).toBe(value%10);
      expect(tens.x+tens.size).toBeLessThan(units.x-units.size);
      expect(units.base).toBe(entry.base);
    }
    for(const value of [0,101,-1,1.5,NaN])expect(()=>physicalDice([{type:'d100',value}])).toThrow();
  });

  it.each(['d3','d4','d6','d8','d10','d12','d20','d100','d0'])(
    'lands %s on its matching face with upright digits for every throw',type=>{
      const {faces}=solid(type);
      for(let i=0;i<6;i++)for(const target of faces){
        const rest=landing(type,target,i);
        const q=new Quaternion();
        for(const t of [-1,-.01,0,.497,.78,2.4]){
          const offset=tumble(q,rest,i,t);
          expect(q.magnitude()).toBeCloseTo(1,5);
          if(t<.78)continue;
          expect(offset).toEqual({dx:0,dy:0,height:0});
          const depth=f=>new Vector3(...f.normal).applyQuaternion(q).z;
          const closest=faces.reduce((a,b)=>depth(a)>depth(b)?a:b);
          expect(closest).toBe(target);
          expect(new Vector3(...closest.up).applyQuaternion(q).y).toBeGreaterThan(.8);
        }
      }
    });

  it('uses one shared mask texture with distinct stone tints and dark ink on ivory',()=>{
    const materials=['#0b3522','#641b1d','#102e52','#d8bd82'].map(base=>polished(Texture.WHITE,base));
    const [green,red,blue,ivory]=materials.map(m=>m.data.baseColor);
    expect(green[1]).toBeGreaterThan(green[2]);
    expect(red[0]).toBeGreaterThan(red[1]);
    expect(blue[2]).toBeGreaterThan(blue[1]);
    expect(materials.map(m=>m.data.baseColor[0]>.42)).toEqual([false,false,false,true]);
    expect(ivory[1]).toBeGreaterThan(ivory[2]);
    for(const m of materials){
      expect(m.textures.baseColor).toBe(Texture.WHITE);
      m.destroy();
    }
  });
});
