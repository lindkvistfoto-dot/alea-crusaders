import {expect, test} from 'vitest';
import {adventureOverviewMarker} from '../features/map/adventure-overview-marker.js';
import {readFileSync} from 'node:fs';

test('adventure portrait uses screen size with hysteresis rather than a fixed zoom',()=>{
  expect(adventureOverviewMarker(22,.49)).toBe(true);
  expect(adventureOverviewMarker(22,1.8,true)).toBe(false);
  expect(adventureOverviewMarker(90,.49)).toBe(false);
  expect(adventureOverviewMarker(40,.75,false)).toBe(false);
  expect(adventureOverviewMarker(40,.75,true)).toBe(true);
});
test('tactical modes and invalid scales never use the overview representation',()=>{
  expect(adventureOverviewMarker(22,.49,true,true)).toBe(false);
  for(const scale of [0,-1,Infinity,undefined])expect(adventureOverviewMarker(22,scale,true)).toBe(false);
});
test('overview reuses scoped figure rows, stable coordinates and the existing hit target path',()=>{
  const script=readFileSync(new URL('../features/map/adventure-figures.js',import.meta.url),'utf8');
  expect(script).toContain("Boolean(row.character_id && v.overview)");
  expect(script).toContain("piece.setAttribute('transform','translate('+x+' '+y+')')");
  expect(script).toContain("combatRowPortraitUrl(actor(row,'hero'),{allowCombatIcon:false})");
  expect(script).toContain("rpc/read_adventure_player_figures");
  expect(script).toContain("pointerFigure(v,e.target,point)");
  expect(script).toContain("r:22,class:'adventure-overview-hit'");
});
