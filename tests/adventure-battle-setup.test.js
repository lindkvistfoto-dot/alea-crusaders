import {expect,it} from 'vitest';
import {battleDraftRows,toBattleDraft,battleStartBlock} from '../features/map/adventure-battle-setup.js';

const figures=[
  {id:'hero-slot',kind:'character',source_id:'astrid',q:3,r:4,player_visible:true},
  {id:'foe-slot',kind:'monster',source_id:'skeleton',q:4,r:4,player_visible:false},
  {id:'other-foe-slot',kind:'monster',source_id:'skeleton',q:5,r:4,player_visible:true},
];
const roster={character:[{character_id:'astrid',name:'Astrid'}],monster:[{monster_id:'skeleton',name:'Skelettvakt'}]};

it('brings saved combatants into the board without losing identities, positions or hidden state',()=>{
  const rows=battleDraftRows({figures},roster);
  expect(rows).toHaveLength(3);
  expect(rows[1]).toMatchObject({name:'Skelettvakt',unavailable:false,player_visible:false});
  expect(toBattleDraft(rows)).toEqual(figures);
  expect(toBattleDraft(rows.map(row=>row.character_id?{...row,q:8}:row))[0].q).toBe(8);
  expect(figures[0].q).toBe(3);
});

it('does not silently remove missing figures or flag them missing while the roster loads',()=>{
  expect(battleDraftRows({figures},null).every(row=>!row.unavailable)).toBe(true);
  const rows=battleDraftRows({figures},{character:roster.character});
  expect(rows[1]).toMatchObject({name:'Figur 2',unavailable:true,monster_id:'skeleton'});
  expect(toBattleDraft(rows)).toEqual(figures);
  expect(battleStartBlock({current:true,separate:true,rows,rosterLoaded:true})).toContain('markerade figurerna');
});

it('puts current-map before Play on both kinds without disclosing a private lineup',()=>{
  const rows=battleDraftRows({figures},roster);
  for(const separate of [false,true]){
    expect(battleStartBlock({current:false,separate,rows,rosterLoaded:true})).toContain('Gör kartan aktuell');
    expect(battleStartBlock({current:true,separate,rows,rosterLoaded:true})).toBe('');
  }
  expect(battleStartBlock({current:true,separate:true,rows:[],rosterLoaded:true})).toContain('synlig rollperson');
  expect(battleStartBlock({current:true,separate:true,rows,rosterLoaded:true,draftError:true})).toContain('Läs om kartan');
});
