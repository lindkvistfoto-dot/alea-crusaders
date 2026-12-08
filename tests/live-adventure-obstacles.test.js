import {describe, expect, it, vi} from 'vitest';
import {createLegacyAdventureObstacles} from '../features/map/live-adventure-obstacles.js';
const campaignId='10000000-0000-0000-0000-000000000001',mapId='20000000-0000-0000-0000-000000000002';
const row={campaign_id:campaignId,map_id:mapId,x:'10',y:'10',rotation:'90',geometry:{width_m:'2',depth_m:'1'}};
const make=(options={})=>createLegacyAdventureObstacles({campaignId,mapId,manager:true,read:async()=>[row],getScale:()=>2,...options});
describe('LIVE adventure legacy obstacle boundary',()=>{
  it('reads only the current campaign and map and blocks rotated edges',async()=>{
    const read=vi.fn(async()=>[row]), m=make({read});
    expect(m.blocks([10,20])).toBe(true);
    expect(await m.refresh()).toBe(true);
    expect(read.mock.calls[0][0]).toContain('campaign_id=eq.'+campaignId+'&map_id=eq.'+mapId);
    expect(m.blocks([10,11.5])).toBe(true);
    expect(m.blocks([12,10])).toBe(false);
    expect(m.blocks([6,10],[14,10])).toBe(true);
    expect(m.blocks([6,13],[14,13])).toBe(false);
  });
  it('does not request private geometry for a player',async()=>{
    const read=vi.fn(),m=make({manager:false,read});
    expect(await m.refresh()).toBe(false);
    expect(read).not.toHaveBeenCalled();
    expect(m.blocks([10,10])).toBe(false);
  });
  it('does not treat a scope mismatch, a malformed row, or a failed read as empty space',async()=>{
    for(const read of [async()=>[{...row,map_id:campaignId}],async()=>[{...row,geometry:null}],async()=>{throw Error('network');}]){
      const m=make({read});
      expect(await m.refresh()).toBe(false);
      expect(m.blocks([100,100])).toBe(true);
    }
  });
  it('permits empty maps without attempting to calibrate and ignores an old response',async()=>{
    let first;
    const read=vi.fn().mockImplementationOnce(()=>new Promise(f=>{first=f})).mockResolvedValueOnce([]);
    const m=make({read,getScale:()=>0});
    const pending=m.refresh();
    expect(await m.refresh()).toBe(true);
    first([row]);
    expect(await pending).toBe(false);
    expect(m.blocks([10,10])).toBe(false);
    m.destroy();
    expect(m.blocks([10,10])).toBe(true);
    expect(await m.refresh()).toBe(false);
  });
});
