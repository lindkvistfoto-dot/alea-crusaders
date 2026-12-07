import {describe,expect,it} from 'vitest';
import {recordedOpening} from '../features/map/adventure-opening-replay.js';

const now=Date.parse('2026-12-07T09:00:00Z');
const fight={id:'fight',status:'active',round_number:1};
const actors=[
  {id:'hero',name_snapshot:'Astrid',visible_to_players:true},
  {id:'guard',name_snapshot:'Skelettvakt',visible_to_players:true},
  {id:'secret',name_snapshot:'Dolt skelett',visible_to_players:false},
];
const log=(actor_id,rank,die,extra={})=>({
  combat_id:fight.id,event_type:'initiative',round_number:1,actor_id,player_visible:true,
  created_at:'2026-12-07T08:59:58Z',details:{rank,die,smi:10,total:10+die},...extra,
});
describe('authoritative map initiative presentation',()=>{
  it('preserves actual T10 faces and sorted ranks without picking new dice',()=>{
    expect(recordedOpening(fight,actors,[log('hero',2,5),log('guard',1,10)],false,now))
      .toEqual([
        {combatant_id:'guard',name:'Skelettvakt',rank:1,die:10,smi:10,total:20},
        {combatant_id:'hero',name:'Astrid',rank:2,die:5,smi:10,total:15},
      ]);
  });
  it('lets players see only the projected participants and public log rows',()=>{
    const logs=[log('secret',1,10),log('guard',2,8,{player_visible:false}),log('hero',3,5),log('missing',4,4)];
    expect(recordedOpening(fight,actors,logs,false,now).map(r=>r.combatant_id)).toEqual(['hero']);
    expect(recordedOpening(fight,actors,logs,true,now).map(r=>r.combatant_id)).toEqual(['secret','guard','hero']);
  });
  it('skips previous rounds, old starts and malformed or unrelated receipts',()=>{
    const logs=[log('hero',1,10,{combat_id:'another-fight'}),log('secret',2,11),
      log('guard',1,6,{created_at:'2026-12-07T08:58:00Z'})];
    expect(recordedOpening(fight,actors,logs,true,now)).toBeNull();
    expect(recordedOpening({...fight,round_number:2},actors,[log('hero',1,7)],true,now)).toBeNull();
  });
});
