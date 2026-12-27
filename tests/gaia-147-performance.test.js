import {expect,it} from 'vitest';
import {performanceMeter} from '../dev-tests/gaia-140/performance.js';
import {gpuTimer} from '../features/map/prometheus/pixi-timing.js';

it.each([10,120])('uses actual elapsed time at %i fps after rolling over the window',fps=>{
  const meter=performanceMeter();
  meter.blocked(0);
  for(let i=1;i<=6*fps;i++)meter.record(i*1000/fps);
  const stats=meter.read(6000);
  expect(stats.frames).toBe(1+1.5*fps);
  expect(stats.fps).toBeCloseTo(fps);
  expect(stats.p95).toBeCloseTo(1000/fps);
  expect(stats.blocked).toBe(0);
  expect(stats.cpu).toBeNull();
  expect(stats.gpu).toBeNull();
});

it('counts denied requests as wait time, never as submitted frames or CPU samples',()=>{
  const meter=performanceMeter();
  meter.record(0,null,0);
  meter.record(16,{},2);
  meter.record(32,{},4);
  meter.record(32,{},99);
  expect(meter.read(32)).toBeNull();
  meter.record(48,{},NaN);
  meter.blocked(64);
  meter.blocked(72);
  meter.record(80);
  expect(meter.read(80)).toEqual({fps:50,p95:32,frames:5,blocked:2,cpu:2,gpu:null});
  meter.blocked(100);
  expect(meter.read(100)).toMatchObject({fps:40,p95:32,frames:5,blocked:3});
});

it('uses nearest-rank P95 and averages only completed GPU timings',()=>{
  const meter=performanceMeter(),sample={};
  for(let i=0;i<19;i++)meter.record(10*i);
  meter.record(210,{gpuMs:3});
  meter.record(250,sample);
  expect(meter.read(250)).toMatchObject({fps:80,p95:30,gpu:3});
  sample.receiveGPU(7);
  expect(meter.read(250).gpu).toBe(5);
});

it('receives real Pixi timer callbacks in ms after submitting a later frame',()=>{
  const gl={
    getExtension:()=>({QUERY_COUNTER_BITS_EXT:1}),getQuery:(_,key)=>key===1?64:0,
    isContextLost:()=>false,getParameter:()=>false,createQuery:()=>({}),
    QUERY_RESULT_AVAILABLE:2,getQueryParameter:(_,key)=>key===2?true:4500000,
    beginQuery(){},endQuery(){},deleteQuery(){}
  };
  const timer=gpuTimer({gl}),meter=performanceMeter();
  for(let i=0;i<=6;i++){
    const sample={};
    timer.begin(sample);
    timer.end();
    meter.record(i*16,sample,1);
    if(i===5)expect(meter.read(80).gpu).toBeNull();
  }
  expect(meter.read(96).gpu).toBe(4.5);
  timer.destroy();
});

it('holds a paused result until fresh input and isolates late replies across resets',()=>{
  const meter=performanceMeter(),sample={};
  for(let i=0;i<4;i++)meter.record(i*20,i===0?sample:null);
  expect(meter.read(9000)).toEqual(meter.read(60));
  meter.blocked(9000);
  expect(meter.read(9000)).toBeNull();
  for(let i=1;i<=4;i++)meter.record(9000+i*100);
  sample.receiveGPU(8);
  expect(meter.read(9400)).toMatchObject({fps:10,gpu:null,blocked:1});
  meter.record(0);
  expect(meter.read(0)).toBeNull();
  for(let i=1;i<=3;i++)meter.record(i*100);
  expect(meter.read(300).fps).toBe(10);
  meter.reset();
  expect(meter.read(300)).toBeNull();
});
