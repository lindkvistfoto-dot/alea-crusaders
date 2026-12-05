import { describe, expect, it, vi } from 'vitest';
import { readBook, readChapter, roster, exactCount, PILOT_CAMPAIGN } from '../dev-tests/campaign-book/data.js';
const owner='12345678-9999-4444-9999-999999999999';
const id='11111111-2222-4444-8888-012345678901';
const details=(path)=>new URL(path,'https://test.invalid/');
describe('read-only campaign book preview',()=>{
  it('uses the authorized campaign on each query, and scoped display names only', async()=>{
    const result = await readBook({campaignId:PILOT_CAMPAIGN,page:2,get:async path=>{
      const {pathname,searchParams:p}=details(path);
      if(pathname==='/campaigns') return [{id:PILOT_CAMPAIGN,name:'Kampanj ur databasen'}];
      if(pathname==='/profiles'){
        expect(p.get('id')).toBe('in.('+owner+')');
        expect(p.get('select')).toBe('id,display_name');
        return [{id:owner,display_name:'Spelare'}];
      }
      expect(p.get('campaign_id')).toBe('eq.'+PILOT_CAMPAIGN);
      if(pathname==='/campaign_members')return [{user_id:owner,role:'gm'}];
      expect(pathname).toBe('/game_sessions');
      expect(p.get('select')).not.toContain('summary');
      expect(p.get('offset')).toBe('48');
      return [{id,status:'active'}];
    },count:async path=>{
      const {pathname,searchParams:p}=details(path);
      expect(p.get('campaign_id')).toBe('eq.'+PILOT_CAMPAIGN);
      if(pathname==='/game_sessions')return 62;
      if(pathname==='/combat_instances'){expect(p.get('status')).toBe('in.(active,paused,completed)');return 5;}
      expect(p.get('status')).toBe('eq.explored');return 7;
    }});
    expect(result.stats).toEqual({sessions:62,battles:5,places:7});
    expect(result.profiles[0].display_name).toBe('Spelare');
  });
  it('does not request related data for a rejected campaign',async()=>{
    const get=vi.fn().mockResolvedValue([]);
    const count=vi.fn();
    await expect(readBook({campaignId:PILOT_CAMPAIGN,get,count})).rejects.toThrow('inte tillgänglig');
    expect(get).toHaveBeenCalledTimes(1);expect(count).not.toHaveBeenCalled();
  });
  it('never asks for active or paused drafts, and shows recorded character snapshots',async()=>{
    const get=vi.fn(async path=>details(path).pathname==='/game_sessions'?[{id,summary:' Klar. '}]:[{character_name_snapshot:'Historisk rollperson'}]);
    expect(await readChapter({get,campaignId:PILOT_CAMPAIGN,session:{id,status:'active'}})).toEqual({summary:'',participants:['Historisk rollperson']});
    expect(get).toHaveBeenCalledTimes(1);
    expect(await readChapter({get,campaignId:PILOT_CAMPAIGN,session:{id,status:'closed'}})).toEqual({summary:'Klar.',participants:['Historisk rollperson']});
    const p=details(get.mock.calls[1][0]).searchParams;
    expect(p.get('status')).toBe('eq.closed');expect(p.get('id')).toBe('eq.'+id);
    expect(p.get('campaign_id')).toBe('eq.'+PILOT_CAMPAIGN);
  });
  it('excludes NPCs and does not infer owners or show external portraits',()=>{
    const c=(namn,isNpc,img)=>({identity:{namn},isNpc,img,ownerId:owner});
    const chars=[c('Astrid',false,'data:image/webp;base64,AbC='),c('Lyra',false,'https://unrelated.invalid/x.png'),c('SLP',true,'')];
    const people=roster(chars,[{user_id:owner,role:'player'}],[{id:owner,display_name:' Namn ' }],x=>x.img);
    expect(people).toEqual([{name:'Astrid',player:'Namn',picture:'data:image/webp;base64,AbC='},{name:'Lyra',player:'Namn',picture:''}]);
    expect(roster(chars,[],[{id:owner,display_name:'Namn'}],x=>x.img).every(x=>!x.player)).toBe(true);
  });
  it('distinguishes no permission or unreadable count from zero',()=>{
    expect(exactCount('*/0')).toBe(0);
    expect(exactCount('0-4/19')).toBe(19);
    expect(exactCount('0-4/*')).toBe(null);
  });
});
