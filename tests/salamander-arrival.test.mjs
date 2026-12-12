import {it,expect} from 'vitest';
import {trackArrivals,arrivalMs} from '../features/map/salamander-arrival.js';

function spirit(id,extra={}){
  return {id,q:2,r:3,status:'active',state:{
    summoning_action_id:'same-cast',summon_template_key:'eldsalamander_frammanad',...extra}};
}
const lights=rows=>rows.map(c=>({id:'summon:'+c.id}));

it('seeds the initial board and only starts on first placement, including the player view without reserves',()=>{
  const existing=spirit('old'),next=spirit('new'),rows=[existing,next];
  for(const gm of [true,false]){
    const read=trackArrivals();
    const first=gm?[existing,spirit('new',{in_reserve:true})]:[existing];
    expect(read(first,lights([existing]),0,true).size).toBe(0);
    expect(read(rows,lights(rows),510,true).get(next.id)?.start).toBe(510);
    expect(read(rows,lights(rows),900,true).get(next.id)?.start).toBe(510);
    expect(read(rows,lights(rows),510+arrivalMs,true).size).toBe(0);
    expect(read(rows,lights(rows),8000,true).size).toBe(0);
    expect(trackArrivals()(rows,lights(rows),0,true).size).toBe(0);
  }
});

it('tracks four independent placements from one cast, dropping moved, hidden and removed actors',()=>{
  const read=trackArrivals(),rows=['a','b','c','d'].map(id=>spirit(id));
  read([],[],0,true);
  expect(read(rows,lights(rows),10,true).size).toBe(4);
  const moved=[{...rows[0],q:7},rows[1],rows[2]];
  const remaining=read(moved,lights([rows[0],rows[1]]),70,true);
  expect([...remaining.keys()]).toEqual(['b']);
  expect([...read(rows,lights(rows),100,true).keys()]).toEqual(['b']);
  expect(read(rows,lights(rows),120,false).size).toBe(0);
  expect(read(rows,lights(rows),150,true).size).toBe(0);
});

it('never replays a withheld appearance, a continuing companion or a placement during reduced motion',()=>{
  const read=trackArrivals();
  const rows=[spirit('hidden'),spirit('bound',{summon_bond:'other'}),spirit('sylph',{summon_template_key:'sylf_frammanad'}),
    spirit('unrelated',{summoning_action_id:null}),{...spirit('dead'),status:'dead'}];
  read([],[],0,true);
  expect(read(rows,lights(rows.slice(1)),10,true).size).toBe(0);
  expect(read(rows,lights(rows),20,true).size).toBe(0);
  rows.push(spirit('still'));
  expect(read(rows,lights(rows),30,false).size).toBe(0);
  expect(read(rows,lights(rows),40,true).size).toBe(0);
});
