import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it} from 'vitest';
import {adventureCombatTerrain} from '../features/map/adventure-combat-terrain.js';

const map={width:100,height:100,pixels_per_meter:10};
const center=(q,r)=>[Math.sqrt(3)*10*(q+r/2),15*r];
function raster(test){
 const runs=[];let start=null;
 for(let i=0;i<10000;i++){
  const free=test(i%100,Math.floor(i/100));
  if(free&&start===null)start=i;
  if(!free&&start!==null){runs.push([start,i-start]);start=null;}
 }
 if(start!==null)runs.push([start,10000-start]);
 return {width:100,height:100,runs};
}
it('has free centres on either side of an unmapped pixel but forbids the straight step',()=>{
 const terrain=adventureCombatTerrain(map,{freeSight:raster((x,y)=>x!==43||y!==30)});
 expect(terrain.stand(1,2)).toBe(true);
 expect(terrain.stand(2,2)).toBe(true);
 expect(terrain.step(1,2,2,2)).toBe(false);
 expect(terrain.step(1,2,1,3)).toBe(true);
 expect(terrain.step(1,3,2,2)).toBe(true);
 expect(terrain.stand(0,0)).toBe(false);
});
it('marks a hex center outside the saved floor as blocked even if the image is present',()=>{
 const [x,y]=center(2,2);
 const terrain=adventureCombatTerrain(map,{freeSight:raster((xx,yy)=>xx!==Math.floor(x)||yy!==y)});
 expect(terrain.stand(1,2)).toBe(true);
 expect(terrain.stand(2,2)).toBe(false);
 expect(terrain.step(1,2,2,2)).toBe(false);
});
it('forbids crossing a thin wall or a live solid object without invalidating the free hex beyond it',()=>{
 const wall={movement:true,closed:false,points:[[43,25],[43,35]]};
 const withWall=adventureCombatTerrain(map,{geometry:[wall]});
 expect(withWall.stand(2,2)).toBe(true);
 expect(withWall.step(1,2,2,2)).toBe(false);
 expect(withWall.step(1,2,1,3)).toBe(true);
 const object={movement_blocking:true,live:true,x:43,y:30,rotation:0,scale_factor:1,object_definition:{width_m:1,depth_m:1}};
 expect(adventureCombatTerrain(map,{},[object]).step(1,2,2,2)).toBe(true);
 expect(adventureCombatTerrain({...map,objects_initialized_at:'yes'},{},[object]).step(1,2,2,2)).toBe(false);
});
it('applies the terrain check while selecting an alternate route rather than painting the blocked edge reachable',()=>{
 const source=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
 const start=source.indexOf('function combatReachableHexes(');
 const end=source.indexOf('function combatEnteredHexKeys(',start);
 const cells=[{key:'1,2'},{key:'2,2'},{key:'1,3'}];
 const actor={q:1,r:2};
 const context={window:{aleaAdventureCombatTerrain:adventureCombatTerrain(map,{freeSight:raster((x,y)=>x!==43||y!==30)})},
  combatRuntimeHexCells:()=>cells,combatCannotMove:()=>false,activeCombat:{phase:'movement'},combatMovementAllowance:()=>2,
  combatFlightCapabilities:()=>({ignore_terrain:false}),combatFootprintCanStand:()=>true,combatMentalMovementAllowed:()=>true,
  combatFootprintCells:(_actor,q,r)=>[{q,r}],combatFootprintKey:node=>node.q+','+node.r,
  combatHexNeighbors:(q,r)=>[[q+1,r],[q-1,r],[q,r+1],[q,r-1],[q+1,r-1],[q-1,r+1]]};
 runInNewContext(source.slice(start,end),context);
 expect(context.combatMovementHexPath(actor,2,2)).toEqual({cost:2,path:[{q:1,r:3},{q:2,r:2}]});
 // A detour cannot be submitted as a direct step through a wall.
 context.aleaPlayerTurns={adjacentOnly:true};
 expect(context.combatMovementHexPath(actor,2,2)).toBeNull();
 cells[2].movement_mode='difficult';
 expect(context.combatMovementHexPath(actor,1,3)).toEqual({cost:2,path:[{q:1,r:3}]});
 context.aleaPlayerTurns={shortRoutes:true};
 context.combatMovementAllowance=()=>10;
 cells.push({key:'3,2'});
 expect(context.combatMovementHexPath(actor,2,2)).toEqual({cost:3,path:[{q:1,r:3},{q:2,r:2}]});
 expect(context.combatMovementHexPath(actor,3,2)).toBeNull();
 delete context.aleaPlayerTurns;
 delete cells[2].movement_mode;
 expect(context.combatMovementHexPath(actor,2,2)?.cost).toBe(2);
 context.combatMovementAllowance=()=>1;
 expect(context.combatReachableHexes(actor).has('2,2')).toBe(false);
});

it('reuses routes within a preview and checks the live board again on confirmation',()=>{
 const source=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
 const start=source.indexOf('function combatReachableHexes(');
 const end=source.indexOf('function combatEnteredHexKeys(',start);
 const actor={q:0,r:0},cells=[];
 for(let q=-3;q<=3;q++)for(let r=-3;r<=3;r++)cells.push({key:q+','+r});
 let checks=0,blocked=false;
 const context={combatRuntimeHexCells:()=>cells,combatCannotMove:()=>false,activeCombat:{phase:'movement'},
  combatMovementAllowance:()=>2,combatFlightCapabilities:()=>({ignore_terrain:false}),
  combatFootprintCanStand:(_actor,q,r)=>{checks++;return !(blocked&&q===1&&r===0);},
  combatMentalMovementAllowed:()=>true,combatFootprintCells:(_actor,q,r)=>[{q,r}],combatFootprintKey:c=>c.q+','+c.r,
  combatHexNeighbors:(q,r)=>[[q+1,r],[q-1,r],[q,r+1],[q,r-1],[q+1,r-1],[q-1,r+1]]};
 runInNewContext(source.slice(start,end),context);
 const reachable=context.combatReachableHexes(actor);
 expect(reachable.size).toBe(19);
 expect(checks).toBe(18);
 expect(context.combatMovementHexPath(actor,2,0,reachable)).toEqual({cost:2,path:[{q:1,r:0},{q:2,r:0}]});
 expect(checks).toBe(18);
 blocked=true;
 expect(context.combatMovementHexPath(actor,2,0)).toBeNull();
 expect(checks).toBeGreaterThan(18);
});
