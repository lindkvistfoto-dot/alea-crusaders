import { describe, it, expect, vi } from 'vitest';
import { imageAt, imageInCampaign, medalsFor, presentationPayload } from '../dev-tests/campaign-book/presentation.js';

const c='00000000-0000-0000-0000-000000000001';
const other='00000000-0000-0000-0000-000000000002';
const p='00000000-0000-0000-0000-000000000003';
const b='00000000-0000-0000-0000-000000000004';
const m='00000000-0000-0000-0000-000000000005';
const image={id:p,campaign_id:c,storage_bucket:'campaign-location-assets',storage_path:c+'/library/image.webp',mime_type:'image/webp'};

describe('campaign presentation',()=>{
  it('saves independent media links and uses an existing medal ID only',()=>{
    expect(presentationPayload(c,'intro',p,b,m)).toEqual({p_campaign_id:c,p_description:'intro',
      p_poster_image_id:p,p_banner_image_id:b,p_medal_id:m});
    expect(presentationPayload(c,'','','','').p_medal_id).toBeNull();
    expect(()=>presentationPayload(c,'',p,b,'new-medal')).toThrow();
  });
  it('requires same campaign, approved bucket and safe scoped image paths',()=>{
    expect(imageInCampaign(image,c)).toBe(true);
    expect(imageInCampaign({...image,campaign_id:other},c)).toBe(false);
    expect(imageInCampaign({...image,storage_bucket:'another-bucket'},c)).toBe(false);
    expect(imageInCampaign({...image,storage_path:c+'/../'+other+'/x'},c)).toBe(false);
    expect(imageInCampaign({...image,mime_type:'image/svg+xml'},c)).toBe(false);
  });
  it('does not trust returned cross-campaign rows or arbitrary image IDs',async()=>{
    const read=vi.fn(async()=>[{...image,id:b},{...image,campaign_id:other},image]);
    expect(await imageAt(read,c,p)).toEqual(image);
    expect(read).toHaveBeenCalledWith(expect.stringContaining('campaign_id=eq.'+c));
    expect(await imageAt(read,c,null)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('uses the Troférummet public active medal registry and checks scope',async()=>{
    const current={id:m,campaign_id:c,name:'Existing medal'};
    const global={id:p,campaign_id:null};
    const reader=vi.fn(async()=>[current,global,{id:b,campaign_id:other}]);
    expect(await medalsFor(reader,c)).toEqual([current,global]);
    expect(await medalsFor(reader,c,m)).toEqual([current]);
    expect(reader.mock.calls[0][0]).toMatch(/^arcane_trophy_public_definitions\?.*category=eq.medal&status=eq.active&visibility=eq.public/);
  });
});
