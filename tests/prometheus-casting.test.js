import {test,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {sigilFrame} from '../features/map/casting-sigil.js';
import {castingDetail,mageFrame} from '../features/map/prometheus/magic-events.js';
import {lyraModel} from '../features/map/prometheus/lyra-40.js';

const cast={clip:'fire',id:'local-only',start:300};
test('the palm, silhouette and seal keep one local phase across a new round',()=>{
  const ready=3300;
  for(const ms of [2200,2540,3300,3500,4100,5900]){
    const f=sigilFrame((ms-cast.start)/1000,(ms-ready)/1000,false);
    const p=mageFrame(ms,0,{...cast,ready},null);
    expect(p.rim).toBeCloseTo(.26+.49*f.pulse+.22*f.ready);
    expect(p.charge).toBeCloseTo(.16+.48*f.pulse+.25*f.ready);
    expect(p.t).toBeLessThan(2.45);
    expect(p).not.toHaveProperty('id');
  }
  const a=mageFrame(5900,0,cast),b=mageFrame(5900,0,{...cast,ready});
  for(const key of ['charge','gaze','rim'])expect(b[key]).toBeGreaterThan(a[key]);
});
test('a prepared hold relaxes at release and leaves the fire contact time intact',()=>{
  const cue={clip:'fire',start:100,success:true,prepared:true};
  const ms=100+1000*(2.88-2.45)/2.06;
  expect(mageFrame(ms,0,null,cue).t).toBeCloseTo(2.88);
  expect(mageFrame(320,0,null,cue).gaze).toBe(0);
  expect(mageFrame(320,0,null,{...cue,success:false}).t).toBeLessThan(2.58);
  expect(mageFrame(320,0,null,null).rim).toBeUndefined();
  expect(mageFrame(320,0,null,{...cue,prepared:false}).gaze).toBe(0);
});
test('lifting the head keeps all other anchors and the original animation intact',()=>{
  const bytes=gunzipSync(readFileSync('features/map/prometheus/lyra-40.bin'));
  const r=lyraModel(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  for(const clip of ['fire','earth','air','water']){
    const pose=mageFrame(5900,0,{...cast,clip,ready:3300});
    const raw=r.sample(clip,pose.t).slice(),raised=r.sample(clip,pose.t,pose).slice();
    expect(raised.every(Number.isFinite)).toBe(true);
    expect(raised.slice(8*12,9*12)).not.toEqual(raw.slice(8*12,9*12));
    expect(raised.slice(0,6*12)).toEqual(raw.slice(0,6*12));
    expect(raised.slice(27*12)).toEqual(raw.slice(27*12));
    expect(r.sample(clip,pose.t)).toEqual(raw);
  }
});
test('casting honours both local ceilings and bounds concurrent work',()=>{
  expect(castingDetail(2,undefined,1)).toEqual({width:512,fps:24});
  expect(castingDetail(1,'2',1)).toEqual({width:304,fps:16});
  expect(castingDetail(2,'1',1)).toEqual(castingDetail(1,'2',1));
  expect(castingDetail(2,'0',1)).toEqual({width:160,fps:10});
  expect(castingDetail(0,'2',1)).toEqual(castingDetail(2,'0',1));
  expect(castingDetail(2,'2',4)).toEqual({width:304,fps:9});
});
