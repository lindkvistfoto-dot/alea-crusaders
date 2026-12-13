import {expect, it, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../features/map/adventure-encounter.js',import.meta.url),'utf8');
const readLayer=source.slice(source.indexOf('  function readSummonPoses(){'),source.indexOf('  if(context.confirm)window.askConfirm'));
const path='combatants?combat_id=eq.demo&select=*&order=sort_order.asc,name_snapshot.asc';
const id='22222222-2222-4222-8222-222222222222';
const art={combatant_id:id,image_path:'hermes/battle-pose-cutout/'+id+'/'+'a'.repeat(64)+'.webp'};
const summon={id,source_type:'npc',state:{summoning_action_id:'cast',in_reserve:false},status:'active'};
const pose='rpc/read_adventure_eldsalamander_poses';
function harness(gm,rows,figures=[]){
 const context={gm,id:'demo',active:true,visibleFigures:()=>figures};
 const original=vi.fn(async url=>url===pose?[art]:rows.shift());
 const env={window:{},context,original,headers:{},turns:{summons:[]},refreshArt:vi.fn()};
 runInNewContext('let summonPoses=new Map(),summonPoseRequest;'+readLayer+';this.size=()=>summonPoses.size;',env);
 return {...env,read:()=>env.window.dbJson(path),paths:()=>original.mock.calls.map(([url])=>url)};
}
it('skips the pose lookup without a summon, restores it on arrival and clears it on expiry',async()=>{
 const h=harness(true,[[{id:'a'}],[summon],[{...summon,status:'removed'}]]);
 await h.read();expect(h.paths()).toEqual([path]);
 await h.read();expect(h.size()).toBe(1);
 await h.read();expect(h.size()).toBe(0);
 expect(h.paths()).toEqual([path,path,pose,path]);
 expect(h.refreshArt).toHaveBeenCalledTimes(3);
});
it('does not request pose data for the dead or reserve',async()=>{
 const h=harness(true,[[{...summon,status:'dead'},{...summon,state:{...summon.state,in_reserve:true}}]]);
 await h.read();expect(h.paths()).toEqual([path]);
});
it('continues to require the player visibility projection before fetching a roster',async()=>{
 const h=harness(false,[[summon]],['visible','summon:untrusted']);
 await h.read();
 expect(h.paths()).toEqual([pose,path+'&visible_to_players=eq.true&or=(source_instance_key.in.(visible),id.in.('+id+'))']);
 expect(h.size()).toBe(1);
});
it('never sends an unrestricted player read when pose lookup fails',async()=>{
 const h=harness(false,[]);
 h.original.mockRejectedValueOnce(Error('denied'));
 expect(await h.read()).toEqual([]);expect(h.paths()).toEqual([pose]);
});
it('a late GM response cannot put the old figure back in the pose map',async()=>{
 const gate=Promise.withResolvers(),h=harness(true,[gate.promise,[]]);
 const pending=h.read();await h.read();gate.resolve([summon]);await pending;
 expect(h.size()).toBe(0);expect(h.refreshArt).toHaveBeenCalledOnce();
 expect(h.paths()).toEqual([path,path]);
});
it('leaves writes and partial roster queries untouched',async()=>{
 const h=harness(true,[[],[]]);
 await h.window.dbJson('combatants?id=eq.actor',{method:'PATCH'});
 await h.window.dbJson('combatants?combat_id=eq.demo&select=id');
 expect(h.paths()).toEqual(['combatants?id=eq.actor','combatants?combat_id=eq.demo&select=id']);
 expect(h.refreshArt).not.toHaveBeenCalled();
});
