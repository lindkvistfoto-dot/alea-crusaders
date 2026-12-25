import {describe,it,expect} from 'vitest';
import {Vector3} from '@pixi/3d';
import {faceValues,shownValue,sizes} from '../src/features/dice/max/catalog.js';
import {models} from '../dev-tests/dice-max-122/models.js';
import {orientation} from '../dev-tests/dice-max-122/view.js';

describe.each(sizes)('T%i MAX',sides=>{
  it('lands with the requested result closest to the camera for every engraving',()=>{
    for(const [,faces] of models[sides])for(const face of faces){
      const pose=orientation(sides,face);
      const scores=faces.map(f=>new Vector3(...f.normal).applyQuaternion(pose).z);
      expect(faces[scores.indexOf(Math.max(...scores))]).toBe(face);
      expect(new Vector3(...face.up).applyQuaternion(pose).y).toBeGreaterThan(.80);
    }
  });
  it('uses only engraved faces and round-trips every result',()=>{
    for(let n=1;n<=sides;n++){
      const values=faceValues(sides,n);
      expect(values).toHaveLength(models[sides].length);
      values.forEach((value,i)=>expect(models[sides][i][1].some(f=>f.value===value)).toBe(true));
      expect(shownValue(sides,values)).toBe(n);
    }
    for(const n of [0,1.2,sides+1,NaN])expect(()=>faceValues(sides,n)).toThrow(RangeError);
  });
});

it('keeps 10 separate from percentile 0 and reserves 00 + 0 for 100',()=>{
  expect(faceValues(10,10)).toEqual([10]);
  expect(faceValues(100,9)).toEqual([0,9]);
  expect(faceValues(100,10)).toEqual([10,0]);
  expect(faceValues(100,99)).toEqual([90,9]);
  expect(faceValues(100,100)).toEqual([0,0]);
  for(const faces of [[1,0],[10,10],[100,0],[0],[-10,9],[0,2,3]])
    expect(()=>shownValue(100,faces)).toThrow(RangeError);
});
