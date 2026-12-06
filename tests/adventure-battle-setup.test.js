import {expect,it} from 'vitest';
import {prepareBattlePlacement} from '../features/map/adventure-battle-setup.js';
import {adventureGrid,hexCenter} from '../features/map/adventure-hex.js';

const map={width:960,height:700,pixels_per_meter:39};
const grid=adventureGrid(map,null);
const astrid={kind:'character',source_id:'astrid'};
const skeleton={kind:'monster',source_id:'skeleton'};
const on=(rows,subject,q,r,id)=>prepareBattlePlacement(rows,subject,map,grid,hexCenter(grid,q,r),id,()=>subject.source_id+'-slot');

it('places different figures privately and never moves or mutates an exploration object',()=>{
  const exploration=Object.freeze({id:'overworld',q:8,r:6,...astrid});
  const first=on([],exploration,3,4);
  expect(first).toEqual([{id:'astrid-slot',...astrid,q:3,r:4,player_visible:true}]);
  expect(on(first,skeleton,3,4)).toBeNull();
  const second=on(first,skeleton,4,5);
  expect(second[1]).toMatchObject({kind:'monster',player_visible:false});
  expect(exploration).toMatchObject({q:8,r:6});
  expect(first).toHaveLength(1);
});

it('moves one existing rollperson without duplicating them and preserves hidden state',()=>{
  const placed=[{...astrid,id:'same',q:3,r:4,player_visible:false}];
  const moved=on(placed,astrid,4,4);
  expect(moved).toEqual([{...astrid,id:'same',q:4,r:4,player_visible:false}]);
  expect(on(moved,{},6,5,'same')[0]).toMatchObject({q:6,r:5,player_visible:false});
  expect(on(moved,{},500,99,'same')).toBeNull();
});
