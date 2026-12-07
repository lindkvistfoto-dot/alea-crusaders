export function readCampaignSuiteIdentity(){
 if(typeof centralReady==='undefined'||!centralReady||typeof supabaseSession==='undefined'||
    typeof activeUser!=='function'||typeof ALEA_SUPABASE_CONFIG==='undefined')return null;
 const uid=supabaseSession?.user?.id,profile=activeUser(),environment=ALEA_SUPABASE_CONFIG?.name;
 if(!uid||profile?.id!==uid||!environment)return null;
 return {user:uid,environment,admin:profile.admin===true};
}
const key=identity=>identity ? identity.environment+'\\0'+identity.user+'\\0'+Number(identity.admin===true) : '';
export function createCampaignSuiteGate({probe,now=()=>Date.now(),ttl=20_000}){
 let viewer='',generation=0,ready=false,next=0,inFlight=null;
 function reset(newKey){
  viewer=newKey;generation++;ready=false;next=0;inFlight=null;
 }
 function tick(identity){
  const current=key(identity);
  if(current!==viewer)reset(current);
  if(!current||inFlight||next>now())return inFlight;
  const sequence=generation;
  inFlight=Promise.resolve().then(()=>probe(identity)).then(
   version=>{if(sequence===generation)ready=version===1;},
   error=>{
    if(sequence!==generation)return;
    const message=String(error?.message||'');
    // A definite missing endpoint/schema reverts. A transient transport
    // outage in an already verified account does not redraw the whole admin.
    if(/could not find.*read_campaign_suite_version|schema cache|relation .* does not exist|not authorized|unauthorized|permission denied/i.test(message))ready=false;
   }
  ).finally(()=>{if(sequence===generation){next=now()+ttl;inFlight=null;}});
  return inFlight;
 }
 return {tick,ready(identity){return ready&&!!viewer&&key(identity)===viewer;}};
}
export const campaignSuiteGate=createCampaignSuiteGate({
 probe:()=>dbJson('rpc/read_campaign_suite_version',{method:'GET',cache:'no-store'}),
});
export function createLegacyRestore(){
 const undo=[];
 return {
  move(node){
   if(!node?.parentNode)return;
   const anchor=node.ownerDocument.createComment('campaign-suite return');
   node.before(anchor);undo.push(()=>{if(anchor.parentNode)anchor.replaceWith(node);});
  },
  remove(node){if(node){this.move(node);node.remove();}},
  action(node,mutate){
   const inline=node.getAttribute('onclick'),handler=node.onclick,disabled=node.disabled;
   undo.push(()=>{if(inline!=null)node.setAttribute('onclick',inline);else node.removeAttribute('onclick');node.onclick=handler;if(typeof disabled==='boolean')node.disabled=disabled;});
   mutate();
  },
  text(node,text){if(node){const old=node.textContent;undo.push(()=>{node.textContent=old;});node.textContent=text;}},
  hidden(node,value){if(node){const old=node.hidden;undo.push(()=>{node.hidden=old;});node.hidden=value;}},
  add(node){undo.push(()=>node.remove());},
  release(){while(undo.length)undo.pop()();}
 };
}
