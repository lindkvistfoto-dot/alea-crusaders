// Country and edge checks for the isolated DEV comparison. Never retain a
// trace body, full Ray ID, IP address, connection string or request headers.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const countries=new Set(('AT BE BG CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK').split(' '));
const edges=new Set(('AMS ARN ATH BGO BHX BRU BUD CDG CPH DUB DUS EDI FCO FRA GVA GOT HAM HEL KEF LHR LIS LUX MAD MAN MRS MXP OSL OTP PRG RIX SOF TLL VIE VNO WAW ZRH').split(' '));

export function classify(trace,ray){
  const country=trace.match(/^loc=([A-Z]{2})\r?$/m)?.[1]??null;
  const edge=trace.match(/^colo=([A-Z]{3})\r?$/m)?.[1]??null;
  const dev=endpoint(ray);
  return {country,edge,dev,eligible:countries.has(country)&&edges.has(edge)&&edges.has(dev)};
}

function endpoint(ray){
  return typeof ray==='string'?ray.match(/^[a-f\d]+-([A-Z]{3})$/i)?.[1]?.toUpperCase()??null:null;
}

export const isEuropeanRay=ray=>edges.has(endpoint(ray));

export function followRegion(page,role,origin){
  const locations=new Set();
  let moves=0,reads=0,invalid=0;
  page.on('response',response=>{
    const url=new URL(response.url());
    if(url.origin!==origin||response.request().method()!=='POST'||!url.pathname.startsWith('/rest/v1/rpc/'))return;
    if(role==='gm'&&url.pathname!=='/rest/v1/rpc/move_adventure_combatant')return;
    const edge=endpoint(response.headers()['cf-ray']);
    if(!edges.has(edge)||!response.ok())invalid++;
    if(edge)locations.add(edge);
    if(role==='gm')moves++;else reads++;
  });
  return ()=>({role,locations:[...locations].sort(),moves,reads,invalid,
    valid:invalid===0&&(role==='gm'?moves===64:reads>0)});
}

export function devOrigin(){
  // Use only the origin already pinned by the reviewed Kandra bootstrap.
  const source=readFileSync(new URL('./run-stability.cjs',import.meta.url),'utf8');
  const origin=source.match(/const url='(https:\/\/[a-z0-9]+\.supabase\.co)'/)?.[1];
  if(!origin)throw Error('Missing Kandra DEV origin');
  return origin;
}

export async function inspect(origin,get=fetch){
  const options=()=>({redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
  const trace=await get('https://www.cloudflare.com/cdn-cgi/trace',options());
  const api=await get(origin+'/rest/v1/',options());
  await api.body?.cancel();
  if(!trace.ok||![200,401,403].includes(api.status))throw Error('No route evidence');
  return classify(await trace.text(),api.headers.get('cf-ray'));
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  let route={eligible:false};
  try{route=await inspect(devOrigin());}catch{console.error('Region check unavailable');}
  mkdirSync('results',{recursive:true});
  writeFileSync('results/region.json',JSON.stringify(route)+'\n');
  console.log('Kandra region',JSON.stringify(route));
  if(!route.eligible){
    console.error('No verified European DEV route. Stopped before login and fixture setup.');
    process.exitCode=1;
  }
}
