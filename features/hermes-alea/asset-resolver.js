import {createHermesAleaClient} from './client.js';

const assetKeyPattern=/^hermes-alea:[a-f0-9-]{36}$/i;
const assetPathPattern=/^trophy\/[a-f0-9-]{36}\.webp$/i;
const signedPathPattern=/^\/object\/sign\/hermes-alea-display\/trophy\/[a-f0-9-]{36}\.webp\?token=[A-Za-z0-9_.-]+$/;
let client=null,assets=new Map(),expiresAt=0,inFlight=null;

function origin(){
 return String(globalThis.ALEA_SUPABASE_CONFIG?.url||'https://wbmosmkirsitkonejzpg.supabase.co').replace(/\/$/,'');
}
function prime(rows=[]){
 ++selection;catalogue=null;
 const next=new Map();
 for(const row of Array.isArray(rows)?rows:[]){
  if(!assetKeyPattern.test(String(row?.asset_key||''))||
     !assetPathPattern.test(String(row?.asset_path||''))||
     row?.publication_status&&row.publication_status!=='published'||
     !signedPathPattern.test(String(row?.hermes_alea_signed_path||'')))continue;
  next.set(String(row.asset_key),row);
 }
 assets=next;
 expiresAt=Date.now()+45*60*1000;
 return assets;
}
function getClient(){
 if(client)return client;
 if(typeof window.dbJson!=='function'||typeof window.authFetch!=='function')
  throw new Error('HERMES ALEA:s gemensamma bildtjänst är ännu inte tillgänglig.');
 client=createHermesAleaClient({
  targetPolicies:{},
  environment:window.ALEA_SUPABASE_CONFIG?.name==='live'?'LIVE':'DEV',
  rpc:(name,args)=>window.dbJson('rpc/'+name,{method:'POST',body:JSON.stringify(args)}),
  request:(path,options={})=>window.authFetch(path,{...options,headers:{Authorization:'Bearer session',...(options.headers||{})}})
 });
 return client;
}
async function load(force=false){
 if(!force&&Date.now()<expiresAt)return assets;
 if(inFlight)return inFlight;
 inFlight=getClient().loadAssets(window.dbJson).then(rows=>prime(rows)).finally(()=>{inFlight=null});
 return inFlight;
}
// The shared view also contains map and administration art. Loading a rule
// catalogue must not sign every private display the account can manage.
// Keep the full view's normal refresh path for editors and map objects.
let selection=0,catalogue=null;
async function loadCatalogue(rows,scope){
 if(globalThis.ALEA_SUPABASE_CONFIG?.name!=='development')return load();
 const owner=scope(),ticket=++selection;
 catalogue=null;
 const current=()=>ticket===selection&&owner===scope();
 if(!owner)return;
 const keys=new Set(rows.map(row=>row.image_asset_id).filter(key=>assetKeyPattern.test(key)));
 if(!keys.size)return;
 const api=getClient();
 const visible=await window.dbJson('hermes_alea_assets?select=*');
 const signed=[];
 for(const row of visible||[]){
  if(!current())return;
  if(!keys.has(row.asset_key)||row.publication_status!=='published'||
     row.asset_path!=='trophy/'+row.asset_key.slice('hermes-alea:'.length)+'.webp')continue;
  keys.delete(row.asset_key);
  signed.push(await api.signDisplayAsset(row));
 }
 if(!current())return;
 // A full refresh that raced this catalogue owns the shared resolver.
 if(inFlight)return inFlight;
 // Do not extend the lifetime of full-view URLs or reuse this subset
 // after an account, campaign or role change.
 catalogue={current,until:Date.now()+45*60*1000,items:new Map(signed.map(row=>[row.asset_key,row]))};
}
function urlForRecord(row){
 const path=row?.hermes_alea_signed_path;
 if(!assetKeyPattern.test(String(row?.asset_key||''))||
    !assetPathPattern.test(String(row?.asset_path||''))||
    row?.publication_status&&row.publication_status!=='published'||
    !signedPathPattern.test(String(path||'')))return '';
 return origin()+'/storage/v1'+path;
}
function url(key){
 if(catalogue&&(!catalogue.current()||Date.now()>=catalogue.until))catalogue=null;
 return urlForRecord(catalogue?.items.get(key)??assets.get(String(key||'')));
}
// Display paths are fixed by the hermes_alea_jobs output_path constraint.
async function signedDisplayUrl(key){
 if(!assetKeyPattern.test(key))return '';
 const row=await getClient().signDisplayAsset({asset_key:key,asset_path:'trophy/'+key.slice('hermes-alea:'.length)+'.webp'});
 return urlForRecord(row);
}
function reference(record){
 const key=String(record?.image_asset_id||'');
 if(key.startsWith('hermes-alea:'))return key;
 return record?.image_path||null;
}

const resolver=Object.freeze({load,loadCatalogue,prime,url,urlForRecord,signedDisplayUrl,reference});
globalThis.aleaHermesAssetResolver=resolver;
export {load,prime,url,urlForRecord,signedDisplayUrl,reference};
export default resolver;
