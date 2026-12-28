import {afterEach,expect,it,vi} from 'vitest';
import {diceWindow,observePixels,openingSide,pixelSizes} from '../src/features/dice/initiative/quality.js';

const canvas={getBoundingClientRect:()=>({width:830,height:340})};

afterEach(()=>{
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('uses the shorter CSS dimension and supersamples resting dice independently of motion',()=>{
  vi.stubGlobal('window',{devicePixelRatio:3});
  expect(pixelSizes(canvas,{scale:1})).toEqual({labels:1080,motion:1080,face:2048,rank:2160});
  expect(pixelSizes(canvas,{scale:3})).toEqual({labels:2560,motion:1536,face:6144,rank:6144});
});

it('matches the opening board to the CSS square, respecting pinch, the motion limit and absent layout',()=>{
  const viewport={scale:1};
  vi.stubGlobal('window',{devicePixelRatio:2,top:{visualViewport:viewport}});
  const board=h=>({getBoundingClientRect:()=>({width:980,height:h})});
  expect(openingSide(null)).toBeUndefined();
  expect(openingSide(board(0))).toBeUndefined();
  expect(openingSide(board(79))).toBeUndefined();
  expect(openingSide(board(300))).toBe(1080);
  expect(openingSide(board(640))).toBe(1280);
  expect(openingSide(board(900))).toBe(1488);
  viewport.scale=4;
  expect(openingSide(board(640))).toBe(1536);
});

it('coalesces top-frame pinch, layout and display changes and cancels pending work on exit',()=>{
  vi.useFakeTimers();
  const viewport=Object.assign(new EventTarget(),{scale:1});
  const media=new EventTarget(),matchMedia=vi.fn(()=>media);
  vi.stubGlobal('window',Object.assign(new EventTarget(),{
    devicePixelRatio:2,visualViewport:new EventTarget(),top:{visualViewport:viewport},matchMedia
  }));
  let resize;
  const disconnect=vi.fn();
  vi.stubGlobal('ResizeObserver',class {
    constructor(cb){resize=cb}
    observe(el){expect(el).toBe(canvas)}
    disconnect=disconnect;
  });
  const apply=vi.fn(),stop=observePixels(canvas,apply);
  expect(apply).toHaveBeenCalledExactlyOnceWith({labels:1080,motion:1080,face:1728,rank:2160});
  resize();
  for(const scale of [1.1,1.8,2]){
    viewport.scale=scale;
    viewport.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(35);
  }
  expect(apply).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(90);
  expect(apply).toHaveBeenCalledTimes(2);
  expect(apply.mock.lastCall[0].rank).toBe(2720);
  window.devicePixelRatio=3;
  media.dispatchEvent(new Event('change'));
  expect(matchMedia).toHaveBeenLastCalledWith('(resolution: 3dppx)');
  vi.advanceTimersByTime(90);
  expect(apply.mock.lastCall[0].rank).toBe(4096);
  resize();
  stop();
  expect(disconnect).toHaveBeenCalledOnce();
  viewport.dispatchEvent(new Event('resize'));
  media.dispatchEvent(new Event('change'));
  window.dispatchEvent(new Event('resize'));
  vi.advanceTimersByTime(120);
  expect(apply).toHaveBeenCalledTimes(3);
});

it('keeps the original square for the throw and spends pixels only on the settled column',()=>{
  expect(diceWindow(null,1536,4096)).toEqual({x:0,y:0,w:1080,h:1080,width:1536,height:1536});
  const rank=[280,401,522].map(y=>({x:311,y,radius:47}));
  const frame=diceWindow(rank,6144,4096);
  expect(frame.x).toBeCloseTo(-229);
  expect(frame.y).toBeCloseTo(-139);
  expect(frame.width).toBeGreaterThan(600);
  expect(frame.width*frame.height).toBeLessThan(1300000);
});

it.each([1024,4096])('fits all 20 dice without clipping or stretching with a %i px limit',edge=>{
  const dice=Array.from({length:20},(_,i)=>({x:i<10?119:641,y:276+79.6*(i%10),radius:30}));
  const f=diceWindow(dice,15000,edge);
  expect(Math.max(f.width,f.height)).toBeLessThanOrEqual(edge);
  expect(f.width*f.height).toBeLessThanOrEqual(4194304);
  expect(f.width/f.height).toBeCloseTo(f.w/f.h,8);
  for(const {x,y,radius} of dice){
    expect(Math.abs(x-540-f.x)+radius*1.075).toBeLessThan(f.w/2);
    expect(Math.abs(y-540-f.y)+radius*1.075).toBeLessThan(f.h/2);
  }
});
