import {readFileSync} from 'node:fs';
import {afterEach,it,expect,vi} from 'vitest';
import {bronzeImpact,warmBronze} from '../features/map/prometheus/bronze-sound.js';
import {descent} from '../features/map/prometheus/layer.js';
import {coinPose,DROP,IMPACT,END} from '../features/map/prometheus/coin.js';
import {SPEED} from '../features/map/prometheus/life.js';

afterEach(()=>vi.unstubAllGlobals());

it('spins once through half a turn and holds its final pose, including on skipped frames',()=>{
  expect(coinPose(DROP).angle).toBe(-Math.PI);
  expect(coinPose((DROP+IMPACT)/2).angle).toBeCloseTo(-Math.PI/2);
  expect(coinPose(IMPACT).angle).toBeCloseTo(0);
  expect(coinPose(END).height).toBe(0);
  expect(coinPose(DROP,false).angle).toBeCloseTo(-.46);
});

it('preloads one short mixer-ready bronze impact, with silence at the tail and no late start',async()=>{
  const read=vi.fn(async url=>{
    const bytes=readFileSync(url);
    return {ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
  });
  vi.stubGlobal('fetch',read);
  expect(bronzeImpact()).toBeUndefined();
  await Promise.all([warmBronze(),warmBronze()]);
  const pcm=bronzeImpact();
  expect(pcm).toBeInstanceOf(Float32Array);
  expect(pcm.length).toBe(24000*1.24);
  expect(pcm.findIndex(v=>Math.abs(v)>.04)).toBeLessThan(240);
  expect(pcm.some(v=>Math.abs(v)>.5)).toBe(true);
  expect(pcm.every(v=>Math.abs(v)<1)).toBe(true);
  expect(pcm.slice(-240).every(v=>Math.abs(v)<.001)).toBe(true);
  expect(read).toHaveBeenCalledOnce();
});

it('keeps the flying copy in the discovery mask and lights the origin, six and twelve neighbours once',()=>{
  function element(){
    return {attrs:{},style:{},dataset:{},children:[],
      hasAttribute:k=>k==='data-arcane-coin',getAttribute(k){return this.attrs[k];},
      setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},
      append(...nodes){this.children.push(...nodes);},remove:vi.fn()};
  }
  vi.stubGlobal('document',{createElementNS:element});
  const clip=element(),map=element(),art=element(),to=element();
  to.querySelector=()=>art;
  to.closest=selector=>selector.includes('encounter-discovery')?clip:null;
  let rings;
  to.parentNode={insertBefore:node=>{rings=node.children;}};
  const d=descent(map,to,20,20,10,{}, {level:()=>2,glow:100});
  expect(clip.children).toEqual([d.shadow,d.disc]);
  expect(map.children).toHaveLength(0);
  expect(rings.map(p=>p.attrs.d.match(/M/g).length)).toEqual([1,6,12]);
  d.position((DROP+IMPACT)/2);
  expect(to.style.opacity).toBe('0');
  expect(d.flying.angle).toBeCloseTo(-Math.PI/2);
  d.position(IMPACT+.06*SPEED);
  expect(to.style.opacity).toBe('1');
  expect(d.disc.style.opacity).toBe('0');
  expect(rings.map(p=>+p.style.opacity>0)).toEqual([true,true,false]);
  d.position(IMPACT+.12*SPEED);
  expect(rings.every(p=>+p.style.opacity>0)).toBe(true);
  d.position(END);
  expect(d.flying).toBeNull();
  d.remove();
  expect(d.disc.remove).toHaveBeenCalledOnce();
});
