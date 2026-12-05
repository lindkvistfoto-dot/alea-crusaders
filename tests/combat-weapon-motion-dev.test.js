import {describe,expect,it} from 'vitest';
import {attackVector,previewEnabled,visualHand} from '../features/combat/weapon-motion-dev.js';

describe('Opt-in DEV weapon motion',()=>{
 it('aims at all six neighboring hexes, including up-right at −60°',()=>{
   const directions=[[2,0],[1,Math.sqrt(3)],[-1,Math.sqrt(3)],[-2,0],[-1,-Math.sqrt(3)],[1,-Math.sqrt(3)]];
   directions.forEach(([x,y],i)=>{
    const a=attackVector({x:4,y:5},{x:4+x,y:5+y});
    expect(a.distance).toBeCloseTo(2);
    expect((Math.round(a.angle*180/Math.PI)+360)%360).toBe(i*60);
   });
   expect(attackVector({x:1,y:1},{x:1,y:1})).toBeNull();
 });
 it('honors the chosen equipped hand; mirrors two-handed art only if the primary hand is left',()=>{
   const ref={kind:'weapon',itemId:'id'};
   expect(visualHand({currentEquipment:{leftHand:ref}},'id')).toBe('left');
   expect(visualHand({currentEquipment:{rightHand:ref},dominant_hand:'left'},'id')).toBe('right');
   expect(visualHand({currentEquipment:{leftHand:ref,rightHand:ref},dominant_hand:'left'},'id')).toBe('left');
 });
 it('requires explicit DEV opt-in even if embedded in the adventure map',()=>{
   const developer={name:'development'},live={name:'live'};
   expect(previewEnabled(developer,{search:''})).toBe(false);
   expect(previewEnabled(developer,{search:'?view=adventure'},{search:'?vapenprov=1'})).toBe(true);
   expect(previewEnabled(live,{search:'?vapenprov=1'})).toBe(false);
 });
});
