import {describe,expect,it,vi} from 'vitest';
import {createCampaignFigureSources} from '../features/map/campaign-figure-sources.js';

const id=n=>'feed1234-12ab-4abc-8abc-00000000000'+n;
const A=id(1),B=id(2);
const own=(n,fields)=>({id:id(n),campaign_id:A,name:'A'+n,...fields});

describe('campaign placement catalog',()=>{
  it('scopes every fetch and rejects cross-campaign rows even for an admin',async()=>{
    const rest=vi.fn(async path=>path.startsWith('characters?')
      ?[own(3,{is_npc:false}),own(4,{is_npc:true}),own(5,{campaign_id:B,is_npc:false})]
      :path.startsWith('campaign_npcs?')
        ?[own(6,{active:true}),own(7,{campaign_id:B,active:true})]
        :[own(8,{active:true}),own(9,{campaign_id:B,active:true}),own('a',{active:false})]);
    const read=createCampaignFigureSources({rest});
    const result=await read(A);
    expect(rest).toHaveBeenCalledTimes(3);
    for(const [request] of rest.mock.calls)expect(request).toContain('?campaign_id=eq.'+A+'&');
    expect(result.character.map(r=>r.character_id)).toEqual([id(3)]);
    expect(result.npc).toMatchObject([{npc_character_id:id(4)},{npc_id:id(6)}]);
    expect(result.monster).toMatchObject([{monster_id:id(8)}]);
  });
  it('fails closed for invalid campaign scope, no query',async()=>{
    const rest=vi.fn();
    const read=createCampaignFigureSources({rest});
    await expect(read(null)).rejects.toThrow();
    await expect(read(A+'&campaign_id=not.is.null')).rejects.toThrow();
    expect(rest).not.toHaveBeenCalled();
  });
});
