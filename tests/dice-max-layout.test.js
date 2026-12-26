import {it,expect} from 'vitest';
import {sizes} from '../src/features/dice/max/catalog.js';
import {pack} from '../src/features/dice/max/scene.js';

it('fits even a full tray, keeps pairs together and preserves order',()=>{
  const full=sizes.flatMap(sides=>Array(20).fill(sides));
  for(const selection of [[],[4],[100],[6,100,6],[100,4,100,20],sizes,full,full.toReversed().slice(0,65)]){
    const places=pack(selection.map(sides=>({sides})));
    let pos=0,clearance=Infinity;
    for(const sides of selection){
      const first=places[pos++];
      if(sides===100){
        const second=places[pos++];
        expect(second.y).toBe(first.y);
        expect(second.x).toBeGreaterThan(first.x);
      }
    }
    expect(pos).toBe(places.length);
    for(const [i,{x,y,r}] of places.entries()){
      clearance=Math.min(clearance,1-Math.hypot(x,y)-r);
      for(const other of places.slice(0,i)){
        clearance=Math.min(clearance,Math.hypot(x-other.x,y-other.y)-r-other.r);
      }
    }
    expect(clearance).toBeGreaterThan(0);
  }
});
