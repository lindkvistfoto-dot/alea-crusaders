import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {placePreflight} from '../features/map/place-preflight.js';

const cells=runInNewContext(readFileSync(new URL('../features/combat/footprint.js',import.meta.url),'utf8')+'\ncombatFootprintCells');
const map={width:800,height:800,pixels_per_meter:40};
const guard={id:'a',source_id:'guard',kind:'monster',name:'Vakt',q:1,r:3};
function check({figures=[guard],entry=[],terrain=[],...options}={}){
 const draft={figures,links:[{location:'gate',cells:entry}],terrain};
 const before=structuredClone(draft);
 const issues=placePreflight({map,config:{},cells,draft,locations:[{id:'gate',name:'Porten'}],...options});
 expect(draft).toEqual(before);
 return issues;
}

it('allows two independent guards, but points to the colliding outer hex on a rotated figure',()=>{
 const other={...guard,id:'b',q:2};
 expect(check({figures:[guard,other]})).toEqual([]);
 const large={...other,footprint:{shape:'triangle3',facing:2}};
 expect(check({figures:[guard,large]})).toContainEqual({figure:'b',message:expect.stringMatching(/Vakt .*Starthex \(1,3\).*Vakt/)});
 expect(check({figures:[guard,guard]})[0].message).toMatch(/eget ID/);
});
it('names a missing start field and prevents a bad arrival before moving the group',()=>{
 expect(check({figures:[{...guard,q:null}]})[0]).toMatchObject({figure:'a',message:expect.stringMatching(/Starthex/)});
 const errors=check({entry:[[1,3],[2,3],[2,3]],party:[{name:'A'},{name:'B'},{name:'C'}]});
 expect(errors.map(e=>e.message)).toEqual([expect.stringMatching(/Porten .*Ingång 1.*Vakt/),expect.stringMatching(/dubbel/),expect.stringMatching(/C/)]);
 expect(check({entry:[[2,3]],terrain:[{q:2,r:3,movement_mode:'blocked'}]})[0].location).toBe('gate');
});
it('checks the floor mask, scale, boundaries and the correct generation of objects',()=>{
 expect(check({config:{freeSight:{width:4,height:4,runs:[[15,1]]}}})[0].figure).toBe('a');
 expect(check({map:{...map,pixels_per_meter:0}})[0].message).toMatch(/skala/);
 expect(check({entry:[[-3,1]]})[0].message).toMatch(/utanför/);
 const objects=[{x:173,y:180,scale_factor:1,rotation:0,live:true,movement_blocking:true,object_definition:{width_m:2,depth_m:2}}];
 expect(check({objects})).toEqual([]);
 expect(check({objects,map:{...map,objects_initialized_at:'now'}})[0].figure).toBe('a');
});
