import {expect,it} from 'vitest';
import {battleDraftRows,toBattleDraft,battleStartBlock,canResetBystridTest,freshTestEnemies} from '../features/map/adventure-battle-setup.js';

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

it.each([
  {board:'Bystrid',map:{id:'c1c82cce-073d-4c3f-8f0c-b7244c759521'}},
  {board:'Generalprov 110',campaign:'8cc37c85-5b1a-4fea-805f-9b9862e698dc',map:{id:'96cc5310-4bfe-4fb8-b68e-24f057644d3a'}},
])('only enables restoring $board in DEV for SL between fights',({campaign,map})=>{
  const project='https://wkiuyklzzroavclnsxna.supabase.co';
  const base={campaign,map,gm:true,ready:true,session:'session',
    grid:{},draftMode:true,draft:{revision:5},rows:battleDraftRows({figures},roster)};
  expect(canResetBystridTest(base,project)).toBe(true);
  if(campaign){
    expect(canResetBystridTest({...base,campaign:'other'},project)).toBe(false);
    expect(canResetBystridTest({...base,campaign:undefined},project)).toBe(false);
  }
  for(const partial of [{map:{id:'other'}},{gm:false},{ready:false},{session:null},{grid:null},{draftMode:false},
    {draft:null},{draft:{revision:0}},{draftError:true},{encounter:'active'},{pausedEncounter:'paused'},{busy:true},
    {rows:[base.rows[0]]},{rows:base.rows.map(r=>({...r,unavailable:true}))}]){
    expect(canResetBystridTest({...base,...partial},project)).toBeFalsy();
  }
  expect(canResetBystridTest(base,'https://wbmosmkirsitkonejzpg.supabase.co')).toBe(false);
});

it('renews only enemy slot IDs, preserving visibility, source and position for same-template monsters',()=>{
  const rows=battleDraftRows({figures},roster);
  let id=0;
  const after=freshTestEnemies(rows,()=> 'new-foe-'+(++id));
  expect(after[0]).toBe(rows[0]);
  expect(toBattleDraft(after)).toEqual([
    figures[0],{...figures[1],id:'new-foe-1'},{...figures[2],id:'new-foe-2'}
  ]);
  expect(toBattleDraft(rows)).toEqual(figures);
});
