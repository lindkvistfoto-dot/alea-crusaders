import {expect,it} from 'vitest';
import {advance,speeds,studioSettings} from '../dev-tests/prometheus-149/studio.js';

const settings=s=>studioSettings(new URLSearchParams(s));
const clip={id:'parry-up-right',duration:2.32};

it('keeps the existing slow speeds and accepts the four faster rates on shared links',()=>{
  expect(speeds).toEqual([.25,.5,1,1.25,1.5,1.75,2]);
  for(const speed of speeds){
    const state=settings('speed='+speed);
    expect(advance(clip,.86,.04,true,state).time).toBeCloseTo(.86+.04*speed);
    expect(advance(clip,.86,0,true,state).time).toBe(.86);
  }
  expect(settings('speed=1,75').speed).toBe(1.75);
  expect(settings('speed=2.0').speed).toBe(2);
  for(const bad of ['','-1','Infinity','3','0','1.1','no']){
    expect(settings('speed='+bad+'&take=b')).toEqual({speed:1,compare:false,take:'a'});
  }
});

it('plays a normal take before the selected speed, even when looping is off',()=>{
  const a=settings('compare=1');
  expect(a).toEqual({speed:1.5,compare:true,take:'a'});
  expect(advance(clip,.4,.06,false,a).time).toBeCloseTo(.46);
  const held=advance(clip,2.31,.06,false,a);
  expect(held).toMatchObject({take:'a',time:clip.duration});
  const paused=advance(clip,held.time,0,false,{...a,...held});
  expect(paused).toEqual(held);
  const start=advance(clip,held.time,.32,false,{...a,...held});
  expect(start).toEqual({take:'b',time:0,held:0});
  const b=settings('compare=1&take=b&speed=1.5');
  expect(advance(clip,.4,.06,false,b).time).toBeCloseTo(.49);
  expect(advance(clip,2.31,.06,false,b)).toMatchObject({take:'b',time:clip.duration,stop:true});
});

it('changes rate from the current frame and repeats the whole pair from zero',()=>{
  const guard={id:'guard',peak:1.26,duration:4};
  const b=settings('compare=1&take=b&speed=1.25');
  const frame=advance(guard,.4,.04,true,b);
  expect(advance(guard,frame.time,.04,true,{...b,speed:2}).time).toBeCloseTo(.53);
  expect(advance(guard,4,.02,true,{...b,held:.35})).toEqual({take:'a',time:0,held:0});
  // Outside comparisons, the existing guard still loops its breathing section.
  expect(advance(guard,3.98,.04,true,settings('')).time).toBeCloseTo(guard.peak+.02);
});
