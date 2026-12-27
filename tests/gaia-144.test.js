import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {BloomEffect,FxaaEffect,SsaoEffect} from '@pixi/3d/extras';
import {HdrGuard} from '../features/map/prometheus/hdr-guard.js';
import {film} from '../features/map/prometheus/pixi-effects.js';
import {settings} from '../dev-tests/gaia-140/trial.js';

afterEach(()=>vi.unstubAllGlobals());

function effects(profile,coarse){
  vi.stubGlobal('matchMedia',query=>({matches:coarse&&query==='(pointer: coarse)'}));
  const root=new Container3D(),view={root};
  try{
    film(view,profile);
    return view.passes??[];
  }finally{root.destroy({children:true,geometry:true,material:true});}
}

it.each([false,true])('protects just the mobile bloom input with the same MAX lighting (camera2 %s)',camera2=>{
  const profile=settings(camera2);
  const mobile=effects(profile,true),desktop=effects(profile,false);
  const guard=mobile.at(-3),bloom=mobile.at(-2);
  expect(guard).toBeInstanceOf(HdrGuard);
  expect(guard).toMatchObject({enabled:true,stage:'beforeToneMapping'});
  expect(bloom).toBeInstanceOf(BloomEffect);
  expect(bloom.levels).toBe(5);
  expect(bloom.threshold).toBeCloseTo(.87);
  expect(bloom.intensity).toBeCloseTo(.385);
  expect(bloom.radius).toBeCloseTo(.69);
  expect(mobile[0]).toBeInstanceOf(SsaoEffect);
  expect(mobile.at(-1)).toBeInstanceOf(FxaaEffect);
  expect(mobile.filter(p=>p!==guard).map(p=>p.constructor)).toEqual(desktop.map(p=>p.constructor));
  expect(desktop.some(p=>p instanceof HdrGuard)).toBe(false);
});

it('allows isolated trials on both devices without adding work to non-HDR profiles',()=>{
  const profile=settings(false);
  expect(effects({...profile,hdrGuard:false},true).some(p=>p instanceof HdrGuard)).toBe(false);
  expect(effects({...profile,hdrGuard:true},false).at(-3)).toBeInstanceOf(HdrGuard);
  expect(effects({shadows:'high'},true).at(-3)).toBeInstanceOf(HdrGuard);
  expect(effects({shadows:false},true)).toEqual([]);
});
