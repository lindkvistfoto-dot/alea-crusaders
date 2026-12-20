import {it,expect} from 'vitest';
import {currentHexLevel,setHexLevel} from '../features/map/hex-presentation.js';
import {fireBufferSize} from '../features/combat/eld-resolution.js';

it('keeps the original Pixi fire buffer outside the DEV pilot and at full detail',()=>{
 for(const root of [undefined,{dataset:{}},{dataset:{hexLevel:'2'}}]){
   for(const [w,h] of [[864,704],[9000,704],[3100,3000],[720,9000]]){
     const ratio=Math.min(1,1824/Math.max(w,h),Math.sqrt(1500000/(w*h)));
     expect(fireBufferSize(w,h,currentHexLevel(root))).toEqual({
       width:Math.ceil(w*ratio),height:Math.ceil(h*ratio)
     });
   }
 }
});

it('scales both small and capped fire surfaces locally and restores full density',()=>{
 const first={dataset:{}},other={dataset:{}};
 for(const [level,density] of [[2,1],[1,.75],[0,.5],[1,.75],[2,1]]){
   setHexLevel(first,level);
   const detail=currentHexLevel(first);
   expect(fireBufferSize(864,704,detail)).toEqual({width:864*density,height:704*density});
   expect(fireBufferSize(7296,704,detail)).toEqual({width:1824*density,height:176*density});
   expect(fireBufferSize(704,7296,detail)).toEqual({width:176*density,height:1824*density});
   const square=Math.ceil(Math.sqrt(1500000)*density);
   expect(fireBufferSize(3000,3000,detail)).toEqual({width:square,height:square});
   expect(fireBufferSize(864,704,currentHexLevel(other))).toEqual({width:864,height:704});
 }
});
