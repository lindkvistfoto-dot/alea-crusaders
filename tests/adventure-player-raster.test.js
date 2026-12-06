import { describe,it,expect } from 'vitest';
import { discoveryMask, knownMarkers, redactRaster } from '../supabase/functions/adventure-player-map/mask.js';
function raster(areas){
 const pixels={width:8,height:6,data:new Uint8Array(8*6*4).fill(171)};
 redactRaster(pixels,areas);
 return (x,y)=>[...pixels.data.slice((y*8+x)*4,(y*8+x)*4+4)];
}
const room={explored:true,shape_type:'rect',shape_data:{x:1,y:1,width:5,height:4}};
const closed={explored:false,shape_type:'polygon',shape_data:{points:[[3,2],[7,2],[7,5],[3,5]]}};
describe('protected adventure raster',()=>{
 it('discards all original channels outside discovery, including transparent RGB',()=>{
  const read=raster([room]);expect(read(0,0)).toEqual([0,0,0,255]);expect(read(2,2)).toEqual([171,171,171,171]);
 });
 it('conceals overlapping rooms regardless of draw order',()=>{
  for(const shapes of [[room,closed],[closed,room]])expect(raster(shapes)(4,3)).toEqual([0,0,0,255]);
 });
 it('applies the same map coordinates in high-density strips, including concealed overlaps',()=>{
  const expected=discoveryMask(32,24,[room,closed],4);
  const bottom=discoveryMask(32,12,[room,closed],4,12);
  expect(bottom).toEqual(expected.slice(32*12));
  expect(expected[9*32+7]).toBe(1);
  expect(expected[12*32+14]).toBe(0);
 });
 it('fails closed if an invalid concealed shape cannot be evaluated',()=>{
  expect(()=>raster([room,{...closed,shape_data:{points:[]}}])).toThrow();
 });
});

describe('distant overview visibility',()=>{
 const area=(status,x,width)=>({status,shape_type:'rect',shape_data:{x,y:0,width,height:8}});
 it('renders known, unexplored art without unlocking any area details',()=>{
  const known={...room,status:'unexplored',explored:false};
  const read=raster([known]);
  expect(read(0,0)).toEqual([0,0,0,255]);
  expect(read(2,2)).toEqual([124,104,72,255]);
 });
 it('hides unknown polygons and never samples their colors into known areas',()=>{
  const shapes=[area('explored',0,8),area('unexplored',6,18),area('unknown',14,4)];
  function produce(secret){
   const image={width:24,height:8,data:new Uint8Array(24*8*4)};
   for(let y=0;y<8;y++)for(let x=0;x<24;x++){
    const offset=(y*24+x)*4;
    image.data.set(x>=14&&x<18?[secret,255-secret,180,255]:[x%2?40:140,70,50,255],offset);
   }
   redactRaster(image,shapes);
   return image.data;
  }
  const pixels=produce(10);
  expect(pixels).toEqual(produce(230));
  const read=x=>[...pixels.slice(x*4,x*4+4)];
  expect(read(0)).toEqual([140,70,50,255]);
  expect(read(7)).not.toEqual([40,70,50,255]);
  expect(read(14)).toEqual([0,0,0,255]);
  expect(read(20)).not.toEqual([140,70,50,255]);
  expect(read(20)).not.toEqual([0,0,0,255]);
 });
 it('keeps recognizable details in lightly softened known areas at overview resolution',()=>{
  const width=1535,height=8;
  const image={width,height,data:new Uint8Array(width*height*4)};
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const level=x>=4&&x<8?230:30;
   image.data.set([level,level,level,255],(y*width+x)*4);
  }
  redactRaster(image,[area('unexplored',0,width)]);
  const read=x=>[...image.data.slice(x*4,x*4+4)];
  expect(read(5)[0]).toBeGreaterThan(180);
  expect(read(1)[0]).toBeLessThan(80);
  expect(read(5)[0]).toBeGreaterThan(read(5)[2]); // keep sepia
 });
 it('treats a new unrecognized status as hidden even if the legacy flag says explored',()=>{
  expect(raster([{...room,status:'future'}])(2,2)).toEqual([0,0,0,255]);
 });
});

it('places anonymous markers only in visible interiors, excluding unknown overlaps',()=>{
 const zones=[
  {status:'unexplored',shape_type:'rect',shape_data:{x:1,y:1,width:17,height:8}},
  {status:'unknown',shape_type:'rect',shape_data:{x:7,y:0,width:5,height:10}},
  {status:'explored',shape_type:'rect',shape_data:{x:18,y:1,width:6,height:8}}
 ];
 const points=knownMarkers(zones,24,10);
 expect(points).toHaveLength(1);
 const [x,y]=points[0];
 expect(x>=1&&x<18&&y>=1&&y<9).toBe(true);
 expect(x<7||x>=12).toBe(true);
 expect(knownMarkers(zones.map(z=>({...z,status:'unknown'})),24,10)).toEqual([]);
});
