import '../../src/styles/defeat-coin.css';

// The release manifest promotes this exact HERMES CORE image before Pages is deployed.
export const coinKey='arcane-nedkampad-skull-coin-v1';
const coinPath='hermes/system-asset/'+coinKey+'/876b9efc02cc710c72a325e96317b472fb20391bfe6839f87feeb2a792570d06.webp';
export const impactMs=650, rippleMs=245, defeatMs=impactMs+rippleMs;
const file=(env)=>env?.name==='live'&&env.url==='https://wbmosmkirsitkonejzpg.supabase.co'
  ?env.url+'/storage/v1/object/public/alea-hermes-public/'+coinPath:'';
const eligible=a=>a?.side==='enemies'&&a.source_type==='monster'&&a.visible_to_players===true
  &&a.state?.in_reserve!==true&&/^skelettvakt(?:$|[\s#-])/i.test(a.name_snapshot||'')
  &&(a.status==='active'||a.status==='dead');

export function defeatCoinTracker(){
  let scope='', previous=new Map(), transitions=new Map();
  function clear(){scope='';previous.clear();transitions.clear()}
  function observe(key,actors,now,reduced=false,ready=true){
    if(!key){clear();return new Map()}
    const same=scope===key;
    if(!same){clear();scope=key}
    const next=new Map(), result=new Map();
    for(const a of actors){
      if(!eligible(a))continue;
      next.set(a.id,a.status);
      if(a.status!=='dead'||reduced||!ready){transitions.delete(a.id);continue}
      if(same&&previous.get(a.id)==='active')transitions.set(a.id,now);
      const start=transitions.get(a.id), elapsed=now-start;
      if(elapsed>=0&&elapsed<defeatMs)result.set(a.id,elapsed);
      else transitions.delete(a.id);
    }
    for(const id of transitions.keys())if(!next.has(id))transitions.delete(id);
    previous=next;
    return result;
  }
  return {observe,clear};
}

const axial=(q,r)=>Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r));
export function rippleRings(q,r,at,g){
  const rings=[[],[],[]];
  for(let dr=-2;dr<=2;dr++)for(let dq=-2;dq<=2;dq++){
    const n=axial(dq,dr);if(n>2)continue;
    const c=at(q+dq,r+dr);
    if(c&&c.x>=0&&c.x<=g.width&&c.y>=0&&c.y<=g.height)rings[n].push(c);
  }
  return rings;
}

export function coinMarkup(url,cell,size,elapsed=null,figure='',wave=''){
  // Fixed sprite proportions: the visible metal occupies just under one hex.
  const half=size*.87;
  const image='<image href="'+url+'" x="'+(-half)+'" y="'+(-half)+'" width="'+(half*2)+'" height="'+(half*2)+'"/>';
  const anchor='transform="translate('+cell.x+' '+(cell.y-size*.06)+')"';
  if(elapsed===null)return '<g class="defeat-coin-plain" '+anchor+' pointer-events="none" aria-hidden="true">'+image+'</g>';
  return '<g class="defeat-coin-fx" style="--defeat-age:-'+Math.floor(elapsed)+'ms" pointer-events="none" aria-hidden="true">'+
    wave+'<g '+anchor+'><g class="defeat-coin-drop"><g class="defeat-coin-spin">'+image+'</g></g></g>'+
    '<g class="defeat-coin-fall">'+figure+'</g></g>';
}

const tracker=defeatCoinTracker();
let ready='', loading='', retryAt=0;
export const defeatCoin={
  clear:tracker.clear,
  begin(instance,actors,gm){
    const src=file(globalThis.ALEA_SUPABASE_CONFIG);
    const enabled=src&&instance?.id&&instance.status==='active'&&instance.settings?.origin==='adventure';
    if(enabled&&actors.some(eligible)&&ready!==src&&loading!==src&&Date.now()>=retryAt&&typeof Image==='function'){
      loading=src;
      const img=new Image();
      const failed=()=>{loading='';retryAt=Date.now()+30000;};
      img.onload=()=>{if(img.naturalWidth)ready=src;else failed();};
      img.onerror=failed;
      img.src=src;
    }
    return tracker.observe(enabled?JSON.stringify([instance.id,instance.map_id,gm]):'',actors,performance.now(),
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,ready===src&&!!src);
  },
  marker(actor,cell,size,elapsed,figure,wave){
    if(!eligible(actor)||actor.status!=='dead'||ready!==file(globalThis.ALEA_SUPABASE_CONFIG)||!ready)return '';
    return coinMarkup(ready,cell,size,elapsed??null,figure,wave);
  },
  rings:rippleRings
};
globalThis.aleaDefeatCoin=defeatCoin;
