import {describe,it,expect,vi} from 'vitest';
import {EventEmitter} from 'node:events';
import {classify,devOrigin,followRegion,inspect} from '../scripts/step28-region.mjs';

describe('European Kandra route',()=>{
  it('accepts a known EU source and nearby European edge, excluding raw trace fields',()=>{
    expect(classify('loc=SE\r\ncolo=ARN\r\nip=192.0.2.1\r\n','abcdef-DUB'))
      .toEqual({country:'SE',edge:'ARN',dev:'DUB',eligible:true});
  });
  it.each([['US','PDX','abc-AMS'],['SE','PDX','abc-ARN'],['SE','ARN','abc-ATL'],
    ['SE','ARN',null],['XX','XXX','abc-FRA'],['IE','DUB','missing']])(
    'rejects incomplete or non-European evidence (%s %s %s)',(country,edge,ray)=>{
      expect(classify('loc='+country+'\ncolo='+edge,ray).eligible).toBe(false);
    });
  it('probes without forwarding secrets or following redirects',async()=>{
    const get=vi.fn().mockResolvedValueOnce(new Response('loc=IE\ncolo=DUB'))
      .mockResolvedValueOnce(new Response('',{status:401,headers:{'cf-ray':'ab123-DUB'}}));
    expect((await inspect(devOrigin(),get)).eligible).toBe(true);
    for(const [,o] of get.mock.calls){
      expect(o.redirect).toBe('error');
      expect(o.headers).toBeUndefined();
    }
  });
  function watcher(role){
    const page=new EventEmitter();
    const read=followRegion(page,role,'https://dev.invalid');
    const send=(ray,path='move_adventure_combatant')=>page.emit('response',{
      url:()=>'https://dev.invalid/rest/v1/rpc/'+path,
      request:()=>({method:()=>'POST'}),headers:()=>({'cf-ray':ray}),ok:()=>true});
    return {read,send};
  }
  it('requires all 64 GM movement requests including warmup',()=>{
    const {read,send}=watcher('gm');
    for(let i=0;i<63;i++)send('ab-ARN');
    send('ab-DUB','encounter_sync');
    expect(read().valid).toBe(false);
    send('ab-ARN');
    expect(read()).toMatchObject({moves:64,valid:true,locations:['ARN']});
  });
  it('flags a route change on any player',()=>{
    const {read,send}=watcher('player');
    expect(read().valid).toBe(false);
    send('ab-DUB','encounter_board');
    expect(read().valid).toBe(true);
    send('ab-ORD','encounter_sync');
    expect(read()).toMatchObject({valid:false,invalid:1,reads:2});
  });
});

it('requires a verified route for the full mixed series including dice and damage',async()=>{
  const {followMatrix}=await import('../scripts/encounter-matrix-region.mjs');
  const {profile}=await import('../scripts/encounter-control.mjs');
  expect(profile(true,'mode=step28\nseries=europe40')).toBe('europe40');
  expect(()=>profile(true,'mode=step26\nseries=europe40')).toThrow();
  expect(()=>profile(false,'mode=step28\nseries=europe40')).toThrow();
  const page=new EventEmitter(),gm=followMatrix(page,devOrigin(),true),player=followMatrix(page,devOrigin(),false);
  function send(path,method='POST',ray='af-ARN'){
    const request={url:()=>devOrigin()+'/rest/v1/'+path,method:()=>method};
    page.emit('response',{request:()=>request,headers:()=>({'cf-ray':ray}),ok:()=>true});
  }
  for(let i=0;i<32;i++)send('rpc/move_adventure_combatant');
  for(let i=0;i<12;i++){
    send('rpc/share_adventure_roll');send('combat_instances?id=eq.example','PATCH');send('combat_log');
  }
  expect(gm().valid).toBe(true);
  expect(player().valid).toBe(false);
  send('rpc/encounter_sync');
  expect(player().valid).toBe(true);
  send('rpc/encounter_board','POST','aa-MSP');
  send('combat_log','POST','bb-MSP');
  expect(gm().invalid).toBe(1);
  expect(player().valid).toBe(false);
});
