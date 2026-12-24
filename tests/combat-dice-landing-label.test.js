import {describe,expect,it} from 'vitest';
import {paintedDiceBounds,placeLandingLabel} from '../src/features/dice/landing-label.js';

describe('ARCANE dice landing plaque',()=>{
 const view={left:0,top:0,right:390,bottom:400};
 const size={width:130,height:24};
 it('finds both painted dice and ignores the shadow and clear canvas',()=>{
  const width=16,height=12,data=new Uint8ClampedArray(width*height*4);
  const pixel=(x,y,r,a)=>data.set([r,15,12,a],(y*width+x)*4);
  expect(paintedDiceBounds(data,width,height)).toBeNull();
  for(let y=2;y<5;y++)for(let x=3;x<6;x++)pixel(x,y,123,255);
  for(let y=6;y<9;y++)for(let x=10;x<12;x++)pixel(x,y,181,255);
  pixel(15,1,16,230);pixel(0,11,190,115);
  expect(paintedDiceBounds(data,width,height)).toEqual({left:3/16,top:2/12,right:12/16,bottom:9/12});
 });
 it('puts a single plaque above the entire roll group without overlap',()=>{
  expect(placeLandingLabel({left:135,top:100,right:243,bottom:167},view,size)).toEqual({left:124,top:67});
 });
 it('fits a clipped phone viewport and flips below when the group lands high',()=>{
  expect(placeLandingLabel({left:22,top:83,right:65,bottom:121},{...view,left:20,top:76},size))
   .toEqual({left:28,top:130});
 });
 it('uses the side when the above/below options collide with a result or edge',()=>{
  const dice={left:85,top:15,right:115,bottom:55};
  expect(placeLandingLabel(dice,view,size,{left:20,top:62,right:180,bottom:90}))
   .toEqual({left:124,top:23});
 });
 it('does not pin an offscreen or too crowded roll to the top',()=>{
  expect(placeLandingLabel({left:1,top:-90,right:100,bottom:-50},view,size)).toBeNull();
  expect(placeLandingLabel({left:15,top:15,right:380,bottom:390},view,size)).toBeNull();
 });
});

it('prefers a close lower edge for plates and keeps damage and bonus in separate lanes',()=>{
 const size={width:140,height:26},die={left:108,top:88,right:148,bottom:134};
 const view={left:0,top:0,right:185,bottom:320};
 expect(placeLandingLabel(die,view,size,null,true)).toEqual({left:37,top:139});
 expect(placeLandingLabel(die,view,size,{left:0,top:141,right:185,bottom:173},true))
  .toEqual({left:37,top:57});
 expect(placeLandingLabel({...die,left:196,right:240},{...view,left:185,right:370},size,null,true))
  .toEqual({left:193,top:139});
});
