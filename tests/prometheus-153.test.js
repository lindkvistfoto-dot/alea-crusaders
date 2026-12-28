import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {figureTravel} from '../features/map/living-hex.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {glint,footprint} from '../features/map/prometheus/board-inlays.js';
import {ruinScale} from '../features/map/prometheus/room-geometry.js';
import {advanceFlight} from '../features/combat/eld.js';

it('keeps the path visible through a stalled first submission',()=>{
  const flight={start:100,last:100};
  advanceFlight(flight,116);
  advanceFlight(flight,1616);
  expect(1616-flight.start).toBe(66);
  advanceFlight(flight,1632);
  expect(1632-flight.start).toBe(82);
});

it('keeps nearby ruins up at 80 degrees until the ray crosses their footprint',()=>{
  const wall={x:0,z:0,height:2};
  const ray={x:1.55,z:0,vx:-Math.tan(Math.PI/18),vz:0,reach:Infinity,lift:0};
  expect(ruinScale(wall,[ray],true)).toBe(1);
  expect(ruinScale(wall,[ray],false)).toBeLessThan(1);
  expect(ruinScale(wall,[{...ray,x:1}],true)).toBeLessThan(1);
});

it('uses one decoration per occupied cell, independent of the two SVG strokes',()=>{
  const poly=x=>({points:{numberOfItems:6,getItem:()=>({x,y:12})}});
  const marker={querySelectorAll:()=>[poly(6),poly(6),poly(18),poly(18)]};
  expect(footprint(marker,12,12)).toEqual([[-6,0],[6,0]]);
  expect(glint(7800)).toEqual(glint(0));
  expect(glint(1300)[0]).toBeCloseTo(Math.sqrt(3)/2);
});

it.each([['guard',320],['evalin',320],['lyra',320],['astrid',400],['fire',240/.595],[undefined,240]])(
  'sets the combat step without changing the route for %s',(model,time)=>{
    const points=[[0,0],[1,0],[2,1]];
    const path=figureTravel(points,80,model);
    expect(path.duration).toBeCloseTo(2*time);
    expect(path.keyframes.at(-1).transform).toBe('translate(2px,1px)');
  });

it('records primary parries only while measuring, by FV and side',()=>{
  const meter=frameMeter();
  meter.parry(8,8,true,true);
  meter.start();
  meter.parry(8,8,true,true);meter.parry(9,8,false,true);
  meter.parry(4,8,true,false);meter.parry(3,10,true,true);
  meter.parry(21,8,true,true);
  const {parries}=meter.stop();
  expect(parries).toHaveLength(3);
  expect(parries[0]).toMatchObject({fv:8,ok:1,count:2,enemy:true});
  expect(parries[0].faces.slice(7,9)).toEqual([1,1]);
  meter.start();expect(meter.stop().parries).toEqual([]);
});

it('shows summoned allied health without exposing numeric KP to players or revealing hidden units',()=>{
  const code=readFileSync('features/combat/runtime.js','utf8');
  const fn=runInNewContext(code.slice(code.indexOf('function combatIndicatorActorVisible'),code.indexOf('function combatIndicatorLoss('))+
    code.slice(code.indexOf('function combatIndicatorStatusMarkup'),code.indexOf('function combatLossMarkup('))+
    'combatIndicatorStatusMarkup',{escAttr:String,combatLossMarkup:()=>''});
  const actor={id:'a',source_type:'npc',state:{summon_template_key:'eldsalamander_frammanad'},
    side:'heroes',status:'active',current_kp:8,max_kp:11,visible_to_players:true};
  const show=(a,gm=false)=>fn(a,{x:10,y:12},42,{gm});
  expect(show(actor)).toContain('combat-indicator-bar-fill high');
  expect(show(actor)).not.toContain('8 / 11');
  expect(show(actor,true)).toContain('8 / 11');
  expect(show({...actor,visible_to_players:false})).toBe('');
  expect(show({...actor,side:'enemies'})).not.toContain('8 / 11');
  expect(show({...actor,state:{}})).not.toContain('combat-indicator-bar-fill');
});
