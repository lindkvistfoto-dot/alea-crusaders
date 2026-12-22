import {expect,it} from 'vitest';
import {Container3D} from '@pixi/3d';
import {decodeHair,maxHair} from '../features/map/prometheus/max-hair.js';

// Two independent strips with a real taper and a lid control. The format is
// independent of package URLs, so this test runs without downloading a model.
function sample(){
  const data=new Uint8Array(20+5*23);
  data.set([72,57,52,49,2,0,0,0,5,0,0,0,8,2,0,0,3,0,2,0]);
  let offset=20;
  const put=(array,stride)=>{
    const bytes=new Uint8Array(array.buffer);
    for(let i=0;i<stride;i++)for(let j=i;j<bytes.length;j+=stride)data[offset++]=bytes[j];
  };
  put(Int32Array.from([0,1600000,0,100,-1600000,0,0,0,0,-300,0,0,200,0,0]),12);
  put(Uint16Array.from([9310,8190,1440,3490,540]),2);
  put(new Uint8Array(15).fill(60),3);
  const delta=new Int16Array(15);
  for(let i=1;i<15;i+=3)delta[i]=-4900;
  put(delta,6);
  return data.buffer;
}

it('keeps every control point, separates curves and projects their original radius symmetrically',()=>{
  const {indices,positions,normals,colors}=decodeHair(sample());
  expect(positions.length).toBe(5*2*4);
  expect([...indices]).toEqual([0,2,1,1,2,3,2,4,3,3,4,5,6,8,7,7,8,9]);
  expect(positions[16]).toBeCloseTo(.0002,8);
  expect(positions[27]).toBeCloseTo(-.0000349,9);
  expect(positions[27]).toBe(-positions[31]);
  expect(normals[0]).toBe(127);
  expect(colors[39]).toBe(255);
});

it('attaches hair to the portrait joint and restores lashes exactly after blinking',()=>{
  const actor=new Container3D(),hair=maxHair(actor),strip=hair.add(sample());
  const palette=new Float32Array(16*76),k=67*16;
  for(let i=0;i<16;i+=5)palette[k+i]=1;
  palette[k+13]=.25;
  const p=strip.geometry.attributes.aPosition.buffer.data;
  const initial=p.slice();
  hair.pose(palette,{blink:.5});
  expect(strip.parent.position.y).toBe(.25);
  expect(p[1]).toBeCloseTo(1.6-.00245,6);
  expect(p[5]).toBe(p[1]);
  expect(p[7]).toBe(initial[7]);
  hair.pose(palette,{blink:1});
  expect(p[1]).toBeCloseTo(1.6-.0049,6);
  hair.pose(palette,{});
  expect(p).toEqual(initial);
  actor.destroy({children:true,geometry:true,material:true});
});

it('rejects invalid counts, broken strips and unknown controls before allocating buffers',()=>{
  const data=sample(),u8=new Uint8Array(data);
  expect(()=>decodeHair(data.slice(0,-1))).toThrow('hair');
  for(const [offset,bad] of [[0,0],[4,255],[11,255],[12,64],[16,1],[18,10]]){
    const value=u8[offset];u8[offset]=bad;
    expect(()=>decodeHair(data)).toThrow('hair');
    u8[offset]=value;
  }
});

it('interpolates P82 controls on the source timeline and requires a matching hair packet',()=>{
  const actor=new Container3D(),hair=maxHair(actor);
  const packet=new ArrayBuffer(12+193*36+40),header=new DataView(packet);
  header.setUint32(0,0x4d543934);
  header.setUint32(4,5,true);
  header.setUint32(8,1,true);
  const tracks=new Float32Array(packet,12,193*9);
  tracks[9]=.014;
  tracks[192*9]=.009;
  const weights=new Uint8Array(packet,12+tracks.byteLength);
  weights.fill(255,0,10);
  expect(()=>hair.add(packet.slice(0,-1))).toThrow('hair');
  expect(hair.add(packet)).toBeUndefined();
  expect(()=>hair.add(packet)).toThrow('hair');
  const raw=sample().slice(0,20+5*17);
  new Uint8Array(raw).fill(0,12,14);
  const strip=hair.add(raw);
  const palette=new Float32Array(16*76);
  for(let i=0;i<16;i+=5)palette[67*16+i]=1;
  hair.pose(palette,{},1.5);
  expect(strip.material.data.fiber0v0[0]).toBeCloseTo(.007,6);
  expect(strip.geometry.attributes.aColor1.buffer.data[0]).toBe(65535);
  expect(strip.geometry.attributes.aColor1.buffer.data[4]).toBe(65535);
  hair.pose(palette,{},193);
  expect(strip.material.data.fiber0v0[0]).toBeCloseTo(.009,6);
  hair.pose(palette,{},1);
  expect(strip.material.data.fiber0v0[0]).toBe(0);
  actor.destroy({children:true,geometry:true,material:true});
});
