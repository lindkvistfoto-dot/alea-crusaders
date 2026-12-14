import {describe,expect,it} from 'vitest';
import {terrainKind,terrainLoops,terrainOverlay} from '../features/map/terrain-shimmer.js';

const g={size:20,xPitch:20*Math.sqrt(3),offsetX:13,offsetY:-4};
const cell=(q,r)=>({q,r,x:g.offsetX+g.xPitch*(q+r/2),y:g.offsetY+30*r});
const ring=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]].map(([q,r])=>cell(q,r));
const fields={blocked:ring,difficult:[cell(0,0),cell(4,1)]};

describe('sammanhängande terräng',()=>{
 it('tar bort delade kanter i alla sex riktningar',()=>{
  for(const adjacent of ring){
   const loops=terrainLoops([cell(0,0),adjacent]);
   expect(loops).toHaveLength(1);
   expect(loops[0]).toHaveLength(10);
  }
  expect(terrainLoops([...ring,cell(0,0)]).map(l=>l.length)).toEqual([18]);
 });
 it('bevarar fristående fält och gångbara hål, även vid negativa koordinater',()=>{
  expect(terrainLoops([...ring,cell(-6,3)]).map(l=>l.length).sort((a,b)=>a-b)).toEqual([6,6,18]);
  expect(terrainOverlay(fields,g)).toContain('clip-rule="evenodd"');
  expect(terrainOverlay({blocked:[],difficult:[]},g)).toBe('');
 });
 it('visar en glimt per terrängtyp och samma animationsfas efter omritning',()=>{
  const markup=terrainOverlay(fields,g,{now:500,motion:80});
  expect(markup.match(/class="terrain-sheen"/g)).toHaveLength(2);
  expect(markup).not.toContain('terrain-marks');
  expect(markup).toContain('pointer-events="none"');
  expect(terrainOverlay(fields,g,{now:8900,motion:80})).toBe(markup);
 });
 it('visar permanenta tecken för varje hex under själva förflyttningsvalet även när effekterna är av',()=>{
  const markup=terrainOverlay(fields,g,{planning:true,glow:0,motion:0});
  expect(markup.match(/>×<\/tspan>/g)).toHaveLength(6);
  expect(markup.match(/>2<\/tspan>/g)).toHaveLength(2);
  expect(markup).not.toContain('terrain-sheen');
  expect(markup).toContain('fill-rule="evenodd"');
 });
 it('skiljer verkliga hinder från sikt, räckvidd och terräng som kan flygas över',()=>{
  expect(terrainKind({movement_mode:'free',sight_mode:'blocked'},false)).toBe('');
  expect(terrainKind({movement_mode:'blocked'},false)).toBe('blocked');
  expect(terrainKind({movement_mode:'difficult'},false)).toBe('difficult');
  for(const movement_mode of ['blocked','difficult']){
   expect(terrainKind({movement_mode},false,true)).toBe(movement_mode==='blocked'?'blocked':'');
   expect(terrainKind({movement_mode},true,true)).toBe('blocked');
   expect(terrainKind({movement_mode,adventure_movement_blocked:true},false,true)).toBe('blocked');
  }
 });
});
