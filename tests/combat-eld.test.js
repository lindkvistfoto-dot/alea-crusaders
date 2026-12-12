import {describe,it,expect} from 'vitest';
import {eldPath,eldPosition,eldSpell,eldReader,eldCues,firstBarrier} from '../features/combat/eld-path.js';

describe('ELD (F) on the battle map',()=>{
 it('starts on the selected hand, travels continuously and hits in every direction',()=>{
   let cases=0;
   for(let q=-7;q<=7;q++)for(let r=-7;r<=7;r++){
     if((!q&&!r)||Math.abs(q+r)>7)continue;
     const x=100*Math.sqrt(3)*(q+r/2),y=150*r;
     const from=[x>=0?58:-58,0],to=[x,y],origin=[0,-16];
     const path=eldPath({from,to,origin});
     const start=eldPosition(path,path.release),end=eldPosition(path,path.impact);
     expect([start.px,start.py]).toEqual(from);
     expect(end.px).toBeCloseTo(x,7);expect(end.py).toBeCloseTo(y,7);
     for(const u of [.05,.4,.6,.95]){
       const {heading}=eldPosition(path,path.release+path.flight*u);
       expect(Math.cos(heading)*(x-from[0])+Math.sin(heading)*y).toBeGreaterThan(0);
     }
     const bounce=eldPath({from,to,origin,kind:'reflect'});
     const ward=eldPosition(bounce,bounce.land),back=eldPosition(bounce,bounce.impact);
     expect([ward.px,ward.py]).toEqual(bounce.stop);
     expect(back.px).toBeCloseTo(origin[0]);expect(back.py).toBeCloseTo(origin[1]);
     cases++;
   }
   expect(cases).toBe(168);
 });
 it('handles a close ward, an invalid vector and a failed cast at the origin',()=>{
   expect(eldPath({from:[10,0],to:[11,0],kind:'block'}).stop[0]).toBeGreaterThan(10);
   expect(eldPath({from:[1,1],to:[1,1]})).toBeNull();
   expect(eldPath({from:[0,0],to:[2,NaN]})).toBeNull();
   expect(eldPath({from:[0,0],to:[0,0],kind:'fail'}).end).toBeLessThan(1);
 });
 it('uses the first blocking boundary of Beskyddare in the casting direction',()=>{
   const areas=[{id:'far',i:4},{id:'near',i:1}],checks=areas.map(a=>({area_id:a.id,blocked:true}));
   expect(firstBarrier([0,1,2,3,4],areas,checks,(a,x)=>x>=a.i)).toBe(.125);
   expect(firstBarrier([0,1,2,3,4],areas,checks.slice(0,1),(a,x)=>x>=a.i)).toBe(.875);
 });
 const entry=id=>({id,actor_id:'A',event_type:'spell_attack',player_visible:true,details:{
  spell_name:'ELD (F)',success:true,effect_grade:3,target_results:[{target_id:'B',effect_grade:1},{target_id:'C',effect_grade:2,blocked_by_beskyddare:true},{target_id:'B'}]}});
 it('skips history, duplicate rolls, redraws, hidden results and unrelated spells',()=>{
   const read=eldReader();
   expect(read('fight',[entry(10)],true)).toEqual([]);
   expect(read('fight',[entry(10),entry(11)],true).map(c=>[c.target,c.kind,c.eg])).toEqual([['B','hit',1],['C','block',2]]);
   expect(read('fight',[entry(10),entry(11)],true)).toEqual([]);
   expect(read('fight',[entry(12)],false)).toEqual([]);
   expect(read('fight',[entry(12)],true)).toEqual([]);
   expect(read('other',[entry(13)],true)).toEqual([]);
   expect(eldCues({...entry(14),player_visible:false})).toEqual([]);
   for(const name of ['ELDKLOT','FRAMMANA/SKICKA BORT ELEMENTAR – ELD (F)','FROST','ELDVÄG'])expect(eldSpell({spell_name:name})).toBe(false);
 });
 it('waits for antimagic, recovers the original target and never projects a failed cast',()=>{
   const row=entry(20);row.event_type='spell_after_antimagic';
   row.details.awaiting_antimagic=true;
   expect(eldCues(row)).toEqual([]);
   row.details.awaiting_antimagic=false;
   row.details.target_results=[{target_id:'A',original_target_id:'C',reflected:true}];
   expect(eldCues(row)[0]).toMatchObject({kind:'reflect',actor:'A',target:'C'});
   row.details.success=false;
   expect(eldCues(row)[0]).toMatchObject({kind:'fail',actor:'A',target:'A'});
 });
});
