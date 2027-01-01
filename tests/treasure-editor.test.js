import {describe, expect, it} from 'vitest';
import {editTreasure, treasurePayload} from '../features/treasures/editor.js';

const draft = {name:'  Skattkistan  ', description:'  Under altaret ', location_id:'chapel', event_id:'', items:[
  {kind:'coin', quantity:'37', currency:'GM', remaining:0},
  {kind:'jewel', quantity:'2', name:' Rubin ', value_sm:'125.25', bep:'0.01'},
  {kind:'item', quantity:'1', name:'Nyckel', value_sm:'', bep:'0'},
  {kind:'equipment', quantity:'4', catalog_id:'torch', name:'Fackla'},
  {kind:'weapon', quantity:'1', catalog_id:'sword', snapshot:{damage:'100T6'}},
  {kind:'artifact', quantity:'1', catalog_id:'ring', powers:['untrusted']},
]};

describe('room treasure editor', () => {
  it('submits only editable fields and preserves zero and optional values', () => {
    expect(treasurePayload(draft)).toEqual({
      name:'Skattkistan', description:'Under altaret', location_id:'chapel', event_id:null, items:[
        {kind:'coin',quantity:37,currency:'GM'},
        {kind:'jewel',quantity:2,name:'Rubin',value_sm:125.25,bep:0.01},
        {kind:'item',quantity:1,name:'Nyckel',bep:0},
        {kind:'equipment',quantity:4,catalog_id:'torch'},
        {kind:'weapon',quantity:1,catalog_id:'sword'},
        {kind:'artifact',quantity:1,catalog_id:'ring'},
      ],
    });
    expect(treasurePayload({...draft,event_id:'opening'}).event_id).toBe('opening');
  });

  it.each([{name:' '}, {description:'x'.repeat(2001)}, {location_id:''}, {items:[]},
    {items:Array(101).fill(draft.items[0])}])('requires a valid room treasure definition', change => {
    expect(()=>treasurePayload({...draft,...change})).toThrow();
  });

  it.each([
    [0,{quantity:'0'}], [0,{quantity:'1.2'}], [0,{quantity:'1000000'}], [0,{currency:'USD'}],
    [1,{name:'  '}], [1,{value_sm:'-1'}], [1,{value_sm:'1.123'}], [2,{bep:'10000'}],
    [3,{quantity:'10000'}], [4,{quantity:'101'}], [5,{quantity:'2'}], [5,{catalog_id:''}],
    [5,{kind:'other'}],
  ])('identifies invalid item data on row %d', (index,change) => {
    const items = draft.items.with(index,{...draft.items[index],...change});
    expect(()=>treasurePayload({...draft,items})).toThrow('Rad '+(index+1)+' ·');
  });

  it('never opens or reads registries in an expired campaign scope', async () => {
    expect(await editTreasure({valid:()=>false})).toBe(false);
  });
});
