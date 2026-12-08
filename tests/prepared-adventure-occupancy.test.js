import {describe,expect,it,vi} from 'vitest';
import {readPreparedAdventureOccupancy as occupancy, preparedAdventureOccupancyNotice as notice} from '../features/map/prepared-adventure-occupancy.js';
const campaign='10000000-0000-0000-0000-000000000001';
const other='10000000-0000-0000-0000-000000000002';
const first='20000000-0000-0000-0000-000000000001';
const second='20000000-0000-0000-0000-000000000002';
const third='20000000-0000-0000-0000-000000000003';
const figures=[{kind:'character',source_id:first},{kind:'character',source_id:second},{kind:'monster',source_id:third}];
const combatant=(source_id,status='active',scope=campaign)=>({source_id,instance:{campaign_id:scope,status}});
describe('prepared encounter advisory is the same campaign and owned hero scope as Play',()=>{
 it('queries only staged PCs and counts a paused fight, a setup fight and duplicates correctly', async()=>{
  const data=[combatant(first,'paused'),combatant(first),combatant(second,'setup'),combatant(third),
    combatant(second,'completed'),combatant(first,'active',other)];
  const read=vi.fn(async()=>data);
  expect(await occupancy({manager:true,campaign,figures,read})).toBe(2);
  const q=new URL('https://example.test/'+read.mock.calls[0][0]).searchParams;
  expect(q.get('instance.status')).toBe('in.(setup,active,paused)');
  expect(q.get('source_id')).toBe('in.('+first+','+second+')');
  expect(q.get('side')).toBe('eq.heroes');
  expect(q.get('source_type')).toBe('eq.character');
  expect(q.get('campaign_id')).toBe('eq.'+campaign);
  expect(q.get('instance.campaign_id')).toBe('eq.'+campaign);
 });
 it('does not make requests as a player or for invalid/unbound scope',async()=>{
  const read=vi.fn();
  expect(await occupancy({manager:false,campaign,figures,read})).toBeNull();
  expect(await occupancy({manager:true,campaign:'wrong domain',figures,read})).toBeNull();
  expect(await occupancy({manager:true,campaign,figures:[{kind:'character',source_id:'bad'}],read})).toBe(0);
  expect(read).not.toHaveBeenCalled();
 });
 it('does not claim availability when the preflight transport fails',async()=>{
  expect(await occupancy({manager:true,campaign,figures,read:async()=>{throw Error('offline')}})).toBeNull();
  expect(await occupancy({manager:true,campaign,figures,read:async()=>null})).toBeNull();
  expect(notice(null)).toBe('');
  expect(notice(1)).toContain('öppen strid');
  expect(notice(2)).toMatch(/^2 rollpersoner/);
 });
});
