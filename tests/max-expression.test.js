import {it,expect} from 'vitest';
import {maxExpression} from '../features/map/prometheus/max-expression.js';

it('keeps focus, effort, exhalation and recovery on the authored frames of the 86 strike',()=>{
  const peaks={focus:[103,.763],eyes:[103,.95],lips:[103,.985],breath:[108,.755],recovery:[117,.365]};
  const frames=Array.from({length:193},(_,i)=>maxExpression(i+1));
  for(const [name,[frame,peak]] of Object.entries(peaks)){
    const curve=frames.map(weights=>weights[name]);
    expect(curve.indexOf(Math.max(...curve))+1).toBe(frame);
    expect(curve[frame-1]).toBeCloseTo(peak,6);
  }
  expect(frames[102].blink).toBe(0);
  expect(frames[102].gaze).toBe(1);
  expect(frames[102].sleeve).toBeGreaterThan(0);
  expect(frames[105].sleeve).toBe(1);
  expect(frames[117].sleeve).toBe(0);
});

it('preserves both blinks and plays them on the idle clock while keeping the shoulder in guard',()=>{
  expect(maxExpression(45).blink).toBe(1);
  expect(maxExpression(163).blink).toBe(1);
  const a=maxExpression(21,{time:44/24});
  expect(a.blink).toBeCloseTo(1,10);
  expect(maxExpression(21,{time:162/24}).blink).toBeCloseTo(1,10);
  expect(maxExpression(103,{time:44/24}).blink).toBe(0);
  expect(maxExpression(21,{time:44/24+8}).blink).toBeCloseTo(a.blink,10);
  for(const key of Object.keys(a))if(key!=='blink')expect(a[key]).toBe(maxExpression(21)[key]);
});

it('interpolates signed pad and strap coefficients, keeping frame 193 identical to frame 1',()=>{
  const a=maxExpression(102),b=maxExpression(103),mid=maxExpression(102.5);
  for(const k of Object.keys(a))expect(mid[k]).toBeCloseTo((a[k]+b[k])/2,7);
  for(const prefix of ['pad','strap']){
    expect(Object.keys(a).some(k=>k.startsWith(prefix)&&a[k]!==0)).toBe(true);
  }
  expect(maxExpression(193)).toEqual(maxExpression(1));
  expect(maxExpression(Infinity)).toEqual(maxExpression(1));
  expect(maxExpression(0)).toEqual(maxExpression(1));
});
