import {turn} from './rig-turn.js';

// Astrid 86 and MAX blend the leather from the belt (56) through the
// hips (55) into the thighs (57/58). Apply the torso turn to the belt
// in its own bind frame, preserving the authored motion of both skins.
const span=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
export const astridPelvis=[0,1,55,65,66];
export const astridTorso=[...span(2,46),56,...span(67,75)];
// The sword solver already positions the sword arm in actor space.
const swordChest=[...span(2,27),56,67,68,69,71,72];
const hipLeather=[55];

export function turnSwordTorso(m,waist,chest){
  turn(m,swordChest,waist,chest,1);
  // Carry some of the long sword wind-up through the overlapping panels.
  // The lower fasteners stay with their respective thighs.
  const share=.2;
  turn(m,hipLeather,waist,chest,share);
  // Linear skinning loses radius midway between two rotated frames.
  // Restore that loss on the horizontal axes of the soft leather only.
  const loss=1/Math.cos(chest[1]*(1-share)/2)-1;
  const base=16*hipLeather[0];
  for(let k=base;k<base+16;k+=4){
    m[k]+=loss*(m[k]-waist[0]*m[k+3]);
    m[k+2]+=loss*(m[k+2]-waist[2]*m[k+3]);
  }
}
