import {describe,expect,it,vi} from 'vitest';
import {mapId,eligible,openScene,readBlock} from '../dev-tests/place-3d/scene.js';

describe('Katakomberna · private map viewer',()=>{
  const ready={dev:true,manager:true,preview:false,user:'sl',campaign:'campaign',site:'site',
    maps:[{id:mapId,campaign_id:'campaign',site_id:'site'}]};
  it('only offers the selected site and map in a managed DEV campaign',()=>{
    expect(eligible(ready)).toBe(true);
    for(const patch of [{dev:false},{manager:false},{preview:true},{user:null},{site:'parent'},{campaign:'different'},{maps:[{...ready.maps[0],id:'another'}]}]){
      expect(eligible({...ready,...patch})).toBe(false);
    }
  });
  it('can decode bytea on both REST configurations',async()=>{
    const bytes=Uint8Array.of(0,255,86);
    expect(await readBlock(()=>new Response(bytes),2,3)).toEqual(bytes);
    const get=vi.fn().mockResolvedValueOnce(new Response(null,{status:406}))
      .mockResolvedValueOnce(Response.json('\\x00ff56'));
    expect(await readBlock(get,2,3)).toEqual(bytes);
    expect(get.mock.calls).toEqual([[2,'application/octet-stream'],[2,'application/json']]);
  });
  it('rejects missing, invalid and forbidden data',async()=>{
    for(const response of [new Response(null,{status:403}),Response.json(null),Response.json('\\xazzz'),new Response(new Uint8Array(1))]){
      await expect(readBlock(()=>response,0,2)).rejects.toThrow();
    }
  });
  it('aborts before loading when leaving the campaign',async()=>{
    const request=vi.fn();
    await expect(openScene(request,AbortSignal.abort(),()=>{})).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  it('a correctly sized substitute never becomes an executable scene',async()=>{
    const request=vi.fn(i=>new Response(new Uint8Array(i===7?1777478:3145728)));
    await expect(openScene(request,new AbortController().signal,()=>{})).rejects.toThrow(/verifieras/);
    expect(request).toHaveBeenCalledTimes(8);
  });
});
