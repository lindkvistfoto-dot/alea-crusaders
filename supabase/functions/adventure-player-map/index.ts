import { Buffer } from 'node:buffer';
import { PNG } from 'npm:pngjs@7.0.0';
import jpeg from 'npm:jpeg-js@0.4.4';
import { hasMapArt, knownMarkers, redactRaster } from './mask.js';
import { projectBands } from './bands.js';

const base=Deno.env.get('SUPABASE_URL')!;
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const anon=Deno.env.get('SUPABASE_ANON_KEY')!;
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Expose-Headers':'ETag, X-Alea-Unexplored, X-Alea-Projection-Scope','Cache-Control':'private, no-store'};
const empty=(status:number)=>new Response(null,{status,headers:cors});

// A conditional response still checks current access, source bytes and discovery.
const encoder=new TextEncoder();
const signingKey=crypto.subtle.importKey('raw',encoder.encode(service),{name:'HMAC',hash:'SHA-256'},false,['sign']);
async function projectionTag(plan,sourceTag:string){
  const signature=await crypto.subtle.sign('HMAC',await signingKey,encoder.encode(JSON.stringify(['discovery-v4-light-softening',plan,sourceTag])));
  return '"'+Array.from(new Uint8Array(signature),n=>n.toString(16).padStart(2,'0')).join('')+'"';
}

Deno.serve(async req=>{
  if(req.method==='OPTIONS')return empty(204);
  if(req.method!=='POST')return empty(405);
  const jwt=req.headers.get('Authorization');
  if(!jwt)return empty(401);
  try{
    const {map_id:id,previous,encounter_id:encounter}=await req.json();
    const isUuid=(id:unknown):id is string=>typeof id==='string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
    if(!isUuid(id)||(encounter!==undefined&&!isUuid(encounter)))return empty(400);
    // Resolve access with the caller's JWT before reading any private geometry or pixels.
    const access=await fetch(base+'/rest/v1/campaign_maps?id=eq.'+id+'&player_visible=eq.true&select=id',{
      headers:{apikey:anon,Authorization:jwt}});
    if(!access.ok)return empty(access.status>=500||access.status===429?503:403);
    if(!(await access.json()).length)return empty(403);
    if(encounter){
      const fight=await fetch(base+'/rest/v1/adventure_player_encounters?id=eq.'+encounter+'&map_id=eq.'+id+
        '&settings->>origin=eq.adventure&settings->>position_scope=eq.battle&status=in.(active,paused)&select=id',{
        headers:{apikey:anon,Authorization:jwt,'x-client-info':'alea-adventure-combat'}});
      if(!fight.ok)return empty(fight.status>=500||fight.status===429?503:403);
      if(!(await fight.json()).length)return empty(403);
    }
    const headers={apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'};
    const planRpc=encounter?'prepared_adventure_raster_plan':'adventure_raster_plan';
    const result=await fetch(base+'/rest/v1/rpc/'+planRpc,{method:'POST',headers,
      body:JSON.stringify(encounter?{p_map_id:id,p_encounter_id:encounter}:{p_map_id:id})});
    if(!result.ok)return empty(503);
    const plan=await result.json();
    if(!plan)return empty(403);
    let pixels,tag='';
    const markerHeader=()=>({'X-Alea-Unexplored':JSON.stringify(knownMarkers(plan.areas,plan.width,plan.height)),
      ...(encounter?{'X-Alea-Projection-Scope':'prepared-battle'}:{})});
    if(hasMapArt(plan.areas)){
      const detail=/\/detail-[a-f0-9-]{36}\.webp$/.test(plan.path);
      const sourcePath=detail?plan.path+'.bands.zip':plan.path;
      const url=base+'/storage/v1/object/authenticated/campaign-maps/'+sourcePath.split('/').map(encodeURIComponent).join('/');
      if(typeof previous==='string'){
        const meta=await fetch(url,{method:'HEAD',headers});
        const sourceTag=meta.headers.get('ETag');
        if(meta.ok&&sourceTag&&previous===await projectionTag(plan,sourceTag))return empty(304);
      }
      const file=await fetch(url,{headers});
      if(!file.ok)return empty(503);
      const sourceTag=file.headers.get('ETag');
      if(sourceTag)tag=await projectionTag(plan,sourceTag);
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(detail){
        const body=await projectBands(bytes,plan);
        return new Response(body,{headers:{...cors,...markerHeader(),'Content-Type':'image/png',...(tag?{ETag:tag}:{})}});
      }
      if(bytes[0]===0x89)pixels=PNG.sync.read(Buffer.from(bytes.buffer));
      else if(bytes[0]===0xff)pixels=jpeg.decode(bytes,{useTArray:true});
      else {
        const webp=await import('npm:@cwasm/webp@0.1.5');
        pixels=webp.decode(bytes);
      }
      if(pixels.width!==plan.width||pixels.height!==plan.height)return empty(422);
      redactRaster(pixels,plan.areas);
    }else{
      // A uniform pixel scales to the intrinsic map frame without disclosing any art.
      tag=await projectionTag([id,'undiscovered'],'');
      if(tag===previous)return empty(304);
      pixels={width:1,height:1,data:new Uint8Array([0,0,0,255])};
    }
    const body=PNG.sync.write(pixels,{filterType:0,deflateLevel:2});
    return new Response(body,{headers:{...cors,...markerHeader(),'Content-Type':'image/png',...(tag?{ETag:tag}:{})}});
  }catch(e){console.error('Player raster failed',e instanceof Error?e.name:'Error');return empty(503);}
});
