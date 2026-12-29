import {adventureCombatTerrain} from '../adventure-combat-terrain.js';

// Public floor plan of the Bystrid pilot. No tokens, objects, campaign
// coordinates beyond the visible board, or discovery data. This is a set
// for the renderer only. Movement still uses the encounter's own terrain.
export const directions=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
const lanes=[[],[4,5],[3,4,5],[1,2,3,4,5,6],[1,2,3,4,5,6],
  [0,1,2,3,4],[-2,-1,0,1,2,3],[-2,-1,0,1],[-3,-2,-1,0,1,2],[-4,-3,-2,0,1,2]];
export const closedEdge=[[-2,7],[-3,8]];
const key=(q,r)=>q+','+r;
const seedOf=(q,r)=>{
  let n=Math.imul(q+51,73856093)^Math.imul(r+97,19349663);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  return (n^(n>>>15))>>>0;
};

function layout(){
  const cells=[],blocked=new Set();
  for(let r=1;r<=9;r++){
    for(let q=Math.ceil(.5-r/2);q+r/2<=15/Math.sqrt(3)-.5;q++){
      const x=Math.sqrt(3)*(q+r/2),z=1.5*r,seed=seedOf(q,r);
      const open=lanes[r].includes(q);
      if(!open)blocked.add(key(q,r));
      cells.push({q,r,x,z,seed,kind:open?'open':'ruin',height:0,neighbors:0});
    }
  }
  for(const c of cells){
    if(c.kind==='open')continue;
    let count=0;
    directions.forEach(([dq,dr],i)=>{
      if(blocked.has(key(c.q+dq,c.r+dr))){c.neighbors|=1<<i;count++;}
    });
    const variation=c.seed/2**32;
    if(count===0||variation<.19){
      c.kind='rubble';
      c.height=.23+.17*variation;
    }else c.height=Math.min(2.85,.56+count*.18+1.48*variation);
  }
  return {cells,floor:false};
}
export const village=layout();

// The combat iframe may supply a structured clone of the released set.
// Only an exact match qualifies for the full terrain and its outer frame.
const fields=['x','z','q','r','height','kind','seed','neighbors'];
export function completeVillage(cells){
  return cells===village.cells||cells?.length===village.cells.length&&
    village.cells.every((cell,i)=>fields.every(k=>cell[k]===cells[i]?.[k]));
}

const paved={...village,floor:true};
const checked=new WeakMap();

// Compare against the static surface only, never occupancy, a locked door,
// an invisible object or the mutable outcome of an encounter.
export function matchesVillage(surface){
  for(const {q,r,kind} of village.cells){
    if(surface.stand(q,r)!==(kind==='open'))return false;
    if(kind!=='open')continue;
    for(const [u,v] of directions){
      if(!lanes[r+v]?.includes(q+u))continue;
      const closed=closedEdge.every(([x,y])=>x===q&&y===r||x===q+u&&y===r+v);
      if(surface.step(q,r,q+u,r+v)===closed)return false;
    }
  }
  return true;
}
function matchesFloor(map,freeSight,ppm){
  if(!Array.isArray(freeSight?.runs)||!freeSight.runs.length)return false;
  if(checked.has(freeSight))return checked.get(freeSight);
  let same=false;
  try{same=matchesVillage(adventureCombatTerrain(map,{pixelsPerMeter:ppm,freeSight}));}
  catch{return false;}
  checked.set(freeSight,same);
  return same;
}

// Source.gaia comes from the existing DEV project + map allowlist. Reject
// changed footprints, incomplete releases and unknown viewer regions. Never
// extrapolate a ruin from a player's fog, occupied tile or secret door.
export function bystridVillage(source,mask){
  const {map,gaia,config}=source;
  if(!gaia||!map.player_visible||!map.fully_revealed||gaia.width!==map.width||
     gaia.height!==map.height||map.width!==map.height||map.width!==1254)return;
  const ppm=map.width/15,scale=config?.pixelsPerMeter??map.pixels_per_meter??ppm;
  if(Math.abs(scale-ppm)>.00001||!Number.isFinite(Number(scale)))return;
  if(!mask.covered([[0,0],[0,map.height],[map.width,map.height],[map.width,0]]))return;
  if(config?.freeSight&&!matchesFloor(map,config.freeSight,ppm))return;
  if(source.gm&&!config?.freeSight)return;
  // A restricted viewer may receive just the released board and scale.
  // Never send them the GM's mask or derive scenery from their fog.
  return source.separate||source.battle?paved:village;
}
