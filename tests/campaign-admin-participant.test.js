import {describe,expect,it,vi} from 'vitest';
import {addCampaignParticipant} from '../dev-tests/campaign-book/presentation.js';

const scope={id:'11111111-1111-4111-8111-111111111111',mode:'admin'};
const userId='22222222-2222-4222-8222-222222222222';

describe('campaign participant addition',()=>{
  it('only adds the requested participant to the held admin campaign',async()=>{
    const row={campaign_id:scope.id,user_id:userId,role:'player'};
    const write=vi.fn().mockResolvedValue([row]);
    await addCampaignParticipant({scope,userId,role:'player',verify:async()=>true,write});
    expect(write).toHaveBeenCalledWith('campaign_members',{
      method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify(row)
    });
  });
  it('rejects invalid roles and a stale admin campaign without writing',async()=>{
    const write=vi.fn();
    await expect(addCampaignParticipant({scope,userId,role:'admin',verify:async()=>true,write})).rejects.toThrow('roll');
    await expect(addCampaignParticipant({scope,userId,role:'gm',verify:async()=>false,write})).rejects.toThrow('ändrats');
    expect(write).not.toHaveBeenCalled();
  });
  it('does not reinterpret duplicates as role changes',async()=>{
    await expect(addCampaignParticipant({scope,userId,role:'gm',verify:async()=>true,write:async()=>[]})).rejects.toThrow('Ingen befintlig roll ändrades');
  });
});
