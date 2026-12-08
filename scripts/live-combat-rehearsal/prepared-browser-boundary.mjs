import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire,stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
import {hasMapArt,knownMarkers,redactRaster} from '../../../draft/supabase/functions/adventure-player-map/mask.js';
const require=createRequire(new URL('../../../live/package.json',import.meta.url));
const {chromium}=require('playwright');
const {PNG}=require('pngjs');
const edgeBody=stripTypeScriptTypes(readFileSync(new URL('../../../draft/supabase/functions/adventure-player-map/index.ts',import.meta.url),'utf8')
 .replace(/^import .*?;\n/gm,''));
const source=readFileSync(new URL('../../../live/features/map/adventure-encounter.js',import.meta.url),'utf8');
const from=source.indexOf('async function preparedBattleRaster(');
const to=source.indexOf('async function readEncounterSources(',from);
assert.ok(from>=0&&to>from);
const clientBody=source.slice(source.indexOf("const clientInfo="),source.indexOf("export async function currentEncounter"))+source.slice(from,to);
const json=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
export async function exercisePreparedBrowser({db,sql,role,camp,gm,player,guest,detail,foreign,over,battle,old}){
 const base='https://prepared-synthetic.test';
 const planOnlySecret='fixture-service-only';
 const fakeKey='fixture-public';
 const known=new Set([gm,player,guest]);
 const audit=[];
 const sample=new PNG({width:320,height:320});
 for(let i=0;i<sample.data.length;i+=4)sample.data.set([110,48,206,255],i);
 const raw=PNG.sync.write(sample);
 let handler;
 const uidOf=auth=>String(auth||'').replace(/^Bearer /,'');
 const sqlMap=(id,visible=false)=>sql(
   'select id,campaign_id,name,width,height,player_visible,fully_revealed from campaign_maps where id=$1 and (not $2::boolean or player_visible)',[id,visible]);
 function equalParam(u,name){return u.searchParams.get(name)?.replace(/^eq\./,'');}
 const transport=async (where,opts={})=>{
  const u=new URL(where);
  assert.equal(u.origin,base);
  const auth=uidOf(opts.headers?.Authorization);
  if(u.pathname==='/rest/v1/campaign_maps'){
   assert(known.has(auth));await role(auth);
   audit.push(['map',auth]);
   return json(await sqlMap(equalParam(u,'id'),true));
  }
  if(u.pathname==='/rest/v1/combat_instances'){
   assert(known.has(auth));await role(auth);audit.push(['fight',auth]);
   assert.equal(opts.headers['x-client-info'],'alea-adventure-combat');
   return json(await sql("select id from combat_instances where id=$1 and map_id=$2 and settings->>'origin'='adventure' and settings->>'position_scope'='battle' and status in ('active','paused')",[equalParam(u,'id'),equalParam(u,'map_id')]));
  }
  if(u.pathname==='/rest/v1/rpc/prepared_adventure_raster_plan'){
   assert.equal(auth,planOnlySecret);audit.push(['plan']);
   const {p_map_id,p_encounter_id}=JSON.parse(opts.body);
   await db.exec('reset role;set role service_role');
   return json((await sql('select prepared_adventure_raster_plan($1,$2) p',[p_map_id,p_encounter_id]))[0].p);
  }
  if(u.pathname==='/storage/v1/object/authenticated/campaign-maps/battle.webp'){
   assert.equal(auth,planOnlySecret);audit.push(['pixels']);
   return new Response(raw,{headers:{ETag:'"fixture-image"'}});
  }
  throw Error('unexpected test transport '+u.pathname);
 };
 runInNewContext(edgeBody,{
  Deno:{env:{get:k=>({SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:planOnlySecret,SUPABASE_ANON_KEY:fakeKey}[k])},serve:h=>handler=h},
  fetch:transport,PNG,Buffer,knownMarkers,hasMapArt,redactRaster,
  projectBands:()=>{throw Error('Separate bands storage path is not under test');},
  Uint8Array,Response,TextEncoder,crypto,console
 });
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 const modes=[
  {who:gm,isGm:true,count:2},
  {who:player,isGm:false,count:1,edge:true},
  {who:guest,isGm:false,denies:true}
 ];
 try {
  for(const {who,isGm,count,denies,edge} of modes){
   const context=await browser.newContext();
   const page=await context.newPage();
   let stale=false;
   await page.route(base+'/**',async route=>{
    if(route.request().resourceType()==='document')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Prepared battle test</title>'});
    const request=route.request();
    const answer=await handler(new Request(request.url(),{method:request.method(),headers:request.headers(),body:request.postDataBuffer()}));
    const headers=Object.fromEntries(answer.headers);
    if(stale)delete headers['x-alea-projection-scope'];
    if(answer.status!==200)assert.equal(answer.headers.has('x-alea-projection-scope'),false);
    return route.fulfill({status:answer.status,headers,body:Buffer.from(await answer.arrayBuffer())});
   });
   await page.exposeFunction('fixtureRead',async(path)=>{
    const u=new URL('https://synthetic.db/'+path);
    await role(who);
    if(u.pathname==='/campaign_maps'){
     const rows=await sqlMap(equalParam(u,'id'));
     if(isGm)for(const row of rows)row.image_path='battle.webp';
     return rows;
    }
    if(u.pathname==='/combatants')return sql('select source_instance_key,source_type,source_id,side from combatants where combat_id=$1 and campaign_id=$2 and (not $3::boolean or visible_to_players)',[equalParam(u,'combat_id'),equalParam(u,'campaign_id'),!isGm]);
    throw Error('unexpected browser rest path '+u.pathname);
   });
   await page.goto(base+'/rehearsal');
   await page.evaluate(({base,who,gmArt,fakeKey})=>{
    window.dbJson=window.fixtureRead;
    window.getMapImageUrl=async()=>gmArt;
    window.ALEA_SUPABASE_CONFIG={endpoint:p=>base+p};
    window.SUPABASE_KEY=fakeKey;
    window.supabaseSession={access_token:who};
    window.fetchMapArtwork=f=>f();
   },{base,who,gmArt:'data:image/png;base64,'+raw.toString('base64'),fakeKey});
   const run=()=>page.evaluate(async({body,camp,isGm,detail,battle})=>{
    const mod=await import(URL.createObjectURL(new Blob([body],{type:'text/javascript'})));
    try{
     const board=await mod.separateEncounterBoard({campaign:camp,gm:isGm},{id:battle,map_id:detail,position_scope:'battle'});
     const art=new Image();art.src=board.map.image_url;await art.decode();
     const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
     const ctx=canvas.getContext('2d');ctx.drawImage(art,0,0,1,1);
     URL.revokeObjectURL(board.map.image_url);
     return {count:board.rows.length,w:art.naturalWidth,h:art.naturalHeight,px:Array.from(ctx.getImageData(0,0,1,1).data),privatePath:'image_path' in board.map};
    }catch(e){return {error:e.message};}
   },{body:clientBody,camp,isGm,detail,battle});
   audit.length=0;
   const result=await run();
   if(denies){
    assert.match(result.error,/inte tillgänglig/);
    assert.deepEqual(audit,[]);
    const denied=await page.evaluate(async({detail,battle})=>(await fetch('/functions/v1/adventure-player-map',{method:'POST',headers:{Authorization:'Bearer '+window.supabaseSession.access_token},body:JSON.stringify({map_id:detail,encounter_id:battle})})).status,{detail,battle});
    assert.equal(denied,403);
    assert.deepEqual(audit,[['map',guest]]);
   }else{
    assert.deepEqual(result,{count,w:320,h:320,px:[110,48,206,255],privatePath:isGm});
    assert.deepEqual(audit,edge?[['map',who],['fight',who],['plan'],['pixels']]:[]);
   }
   if(edge){
    audit.length=0;
    const tests=await page.evaluate(async({detail,over,foreign,battle,old})=>{
     const post=async(map_id,encounter_id)=>{
      const r=await fetch('/functions/v1/adventure-player-map',{method:'POST',headers:{Authorization:'Bearer '+window.supabaseSession.access_token},body:JSON.stringify({map_id,encounter_id})});
      return {status:r.status,bytes:(await r.arrayBuffer()).byteLength};
     };
     return [await post(detail,old),await post(over,battle),await post(foreign,battle)];
    },{detail,over,foreign,battle,old});
    assert.deepEqual(tests,Array(3).fill({status:403,bytes:0}));
    assert.equal(audit.some(step=>step[0]==='plan'||step[0]==='pixels'),false);
    audit.length=0;stale=true;
    assert.match((await run()).error,/skyddade stridskartan/);
   }
   await context.close();
  }
 } finally{await browser.close()}
 console.log('Prepared Play: same SQL + Edge handler + Chromium client. SL and player get correct separate map and pixels; guest and mismatched fight get no data; stale Edge rejected.');
}
