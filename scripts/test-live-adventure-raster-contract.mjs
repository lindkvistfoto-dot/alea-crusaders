import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';

const p=new URL('../supabase/functions/adventure-player-map/index.ts',import.meta.url);
const src=stripTypeScriptTypes(readFileSync(p,'utf8').replace(/^import .*?;\n/gm,''));
const base='https://invalid.prototype';const map=uid(),fight=uid();
async function request(mode){
 let handler;let steps=[];
 const ok=x=>new Response(JSON.stringify(x));
 runInNewContext(src,{
  Deno:{env:{get:k=>k==='SUPABASE_URL'?base:k},serve:h=>handler=h},fetch:async(url,options)=>{
   if(url.startsWith(base+'/rest/v1/campaign_maps?')){
    steps.push('caller-authorizes-map');assert.equal(options.headers.Authorization,'fixture-member');
    return ok(mode==='wrong-map'?[]:[{id:map}])
   }
   if(url.startsWith(base+'/rest/v1/adventure_player_encounters?')){
    steps.push('caller-authorizes-fight');
    assert.equal(options.headers.Authorization,'fixture-member');
    assert.equal(options.headers['x-client-info'],'alea-adventure-combat');
    assert.ok(url.includes('id=eq.'+fight)&&url.includes('map_id=eq.'+map));
    return ok(mode==='wrong-fight'?[]:[{id:fight}])
   }
   if(url.startsWith(base+'/rest/v1/rpc/')){
    const rp=url.split('/').at(-1);steps.push(rp);
    assert.deepEqual(JSON.parse(options.body),mode==='old-overview'?{p_map_id:map}:{p_map_id:map,p_encounter_id:fight});
    assert.equal(options.headers.Authorization,'Bearer SUPABASE_SERVICE_ROLE_KEY');
    return ok({path:'fixture',width:1,height:1,areas:[]})
   }
   throw Error('unexpected network location: '+url)
  },PNG:{sync:{write:()=>new Uint8Array([0x89,0x50,0x4e,0x47])}},knownMarkers:()=>[],redactRaster:()=>({}),
  hasMapArt:()=>false,Response,TextEncoder,Uint8Array,JSON,crypto,console
 });
 const response=await handler(new Request(base,{method:'POST',
  headers:{Authorization:'fixture-member','Content-Type':'application/json'},
  body:JSON.stringify({map_id:map,...(mode==='old-overview'?{}:{encounter_id:fight})})}));
 return {code:response.status,scope:response.headers.get('X-Alea-Projection-Scope'),steps};
}
test('legacy overview still uses normal private projection; prepared battle authenticates map AND encounter before touching raster RPC',async()=>{
 assert.deepEqual(await request('old-overview'),{code:200,scope:null,steps:['caller-authorizes-map','adventure_raster_plan']});
 assert.deepEqual(await request('wrong-map'),{code:403,scope:null,steps:['caller-authorizes-map']});
 assert.deepEqual(await request('wrong-fight'),{code:403,scope:null,steps:['caller-authorizes-map','caller-authorizes-fight']});
 assert.deepEqual(await request('prepared'),{code:200,scope:'prepared-battle',steps:['caller-authorizes-map','caller-authorizes-fight','prepared_adventure_raster_plan']});
});
