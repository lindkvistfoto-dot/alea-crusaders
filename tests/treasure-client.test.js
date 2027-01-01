import {expect,it,vi} from 'vitest';
import {treasureClient,treasureStatus,distribution,roomLabel} from '../features/treasures/client.js';

const draft={id:'cache',campaign_id:'dev',location_id:'crypt',event_id:'bell',revision:1,items:[{name:'Rubin',quantity:3,remaining:3}]};
const awarded={...draft,awarded_at:'2027-01-01',revision:2};
const setup=(request,options={})=>treasureClient({campaign:'dev',valid:()=>true,request,...options});

it('limits GM room reads to the selected location and shows only shared stock in group view',async()=>{
  const read=vi.fn(async()=>[draft,{...awarded,location_id:'tower'},{...awarded,campaign_id:'other'}]);
  expect(await setup(read).read('crypt')).toEqual([draft]);
  expect(JSON.parse(read.mock.calls[0][1].body)).toEqual({p_campaign:'dev',p_location:'crypt'});
  expect(await setup(read,{group:true}).read()).toEqual([{...awarded,location_id:'tower'}]);
});

it('loads labels for the selected admin campaign, including distinct rooms with identical names',async()=>{
  const fetch=vi.fn(async path=>{
    const row={campaign_id:'dev'};
    const data={
      campaign_sites:[{...row,id:'s',name:'Byn'},{...row,id:'t',name:'Tornet',parent_site_id:'s'}],
      campaign_events:[{...row,id:'e',name:'Fälla'}],
      campaign_locations:[{...row,id:'1',site_id:'t',location_key:'2',name:'Vind'},{...row,id:'2',site_id:'s',location_key:'1',name:'Vind'}]
    };
    return [...data[path.split('?')[0]],{id:'foreign',campaign_id:'other'}];
  });
  const result=await setup(fetch).choices();
  expect(result.locations).toEqual([{id:'2',name:'Byn › 1. Vind'},{id:'1',name:'Byn › Tornet › 2. Vind'}]);
  expect(result.events.map(row=>row.id)).toEqual(['e']);
  expect(fetch.mock.calls.every(([path])=>path.includes('campaign_id=eq.dev'))).toBe(true);
  expect(roomLabel([{id:'s',parent_site_id:'s',name:'Byn'}],{site_id:'s',name:'Vind'})).toBe('Byn › Vind');
});

it('rejects stale controls, late responses and revoked admin access',async()=>{
  let live=true;
  const request=vi.fn(async()=>{live=false;return [draft];});
  const api=setup(request,{valid:()=>live,verify:async()=>false});
  await expect(api.write('award',draft)).rejects.toThrow(/behörighet/);
  await expect(api.read()).rejects.toThrow(/behörighet/);
  await expect(api.write('delete',draft)).rejects.toThrow(/behörighet/);
  expect(request).toHaveBeenCalledTimes(1);
});

it('uses the original revision for each write and never awards a stale or unrelated row',async()=>{
  const request=vi.fn(async()=>awarded),api=setup(request);
  await api.write('award',draft);
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
    p_campaign:'dev',p_action:'award',p_id:'cache',p_revision:1,p_data:{}
  });
  await expect(api.write('award',awarded)).rejects.toThrow();
  await expect(api.write('delete',{...draft,campaign_id:'other'})).rejects.toThrow();
  await expect(setup(request,{group:true}).write('save',null)).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(1);
  expect(treasureStatus(draft)).toBe('Dold för gruppen');
  expect(treasureStatus(awarded)).toBe('Hos gruppen');
  expect(treasureStatus({...awarded,items:[{remaining:0}]})).toBe('Fördelad');
});

it('requires a current PC and an available positive whole quantity',()=>{
  const roster=[{_dbId:'lyra'},{_dbId:'guard',isNpc:true}];
  expect(distribution(awarded,0,2,'lyra',roster)).toEqual({index:0,quantity:2,character_id:'lyra'});
  for(const qty of [NaN,0,-1,.1,4])expect(()=>distribution(awarded,0,qty,'lyra',roster)).toThrow();
  for(const who of ['unknown','guard',''])expect(()=>distribution(awarded,0,1,who,roster)).toThrow();
  expect(()=>distribution(draft,0,1,'lyra',roster)).toThrow();
});
