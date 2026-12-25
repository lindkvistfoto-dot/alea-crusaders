// Only allowlisted panel reads compete for slots. Writes, combat and
// realtime messages remain immediate. No results survive dispatch.
const background=new Set(['campaign_audio_state','campaign_audio_events','campaign_day_state']);
const tables=new Set([
  'campaign_journal_entries','campaign_material_presentations','campaign_material_presentation_history',
  'campaign_images','campaign_image_links','campaign_location_assets','campaign_location_clips',
  'adventure_companions','arcane_system_assets','arcane_object_definitions',
  'character_rest_state','character_erf_awards','campaign_events','campaign_sites',
  'campaign_locations','campaign_location_event_links','campaign_npcs','campaign_monsters',
  'campaign_presentation','campaign_admin_archive'
]);
const reads=new Set([
  'rpc/messenger_overview','rpc/messenger_incoming','rpc/messenger_sections',
  'rpc/read_living_map_objects','rpc/read_adventure_player_objects','rpc/read_adventure_hex',
  'rpc/read_adventure_battle_preparation_for_map','rpc/read_gather_session'
]);

// Keep the initial rules catalogue out of the panel queue. A gallery or
// message arriving during login should not wait for all the rules.
function limitReads(scope,adaptive=false){
  const queue=[];
  let running=0,slowUntil=0;
  const capacity=()=>adaptive&&performance.now()<slowUntil?1:3;
  function drain(){
    while(running<capacity()&&queue.length){
      const {start,resolve,reject,owner,signal,cancel,followers}=queue.shift();
      signal?.removeEventListener('abort',cancel);
      if(signal?.aborted||scope()!==owner){
        reject(signal?.reason??new DOMException('Kampanjen ändrades','AbortError'));
        continue;
      }
      running++;
      void (async()=>{
        const began=performance.now();
        try{
          const response=await start();
          if(adaptive&&(response?.status===429||response?.status>=500||performance.now()-began>=800)){
            slowUntil=performance.now()+5000;
          }
          if(adaptive&&scope()!==owner)throw new DOMException('Kampanjen ändrades','AbortError');
          // Clone before dbJson consumes the body. Each reader parses its own copy.
          for(const follower of followers)follower.resolve(response.clone());
          resolve(response);
        }catch(error){reject(error);}
        finally{running--;drain();}
      })();
    }
  }
  return (owner,options,start,key)=>{
    return new Promise((resolve,reject)=>{
      const {signal}=options;
      if(signal?.aborted){reject(signal.reason);return;}
      // Merge only still-queued plain GETs. An already dispatched request
      // might predate a new revision. Never share headers or abort signals.
      const waiting=key&&queue.find(item=>item.owner===owner&&item.key===key);
      if(waiting){waiting.followers.push({resolve,reject});return;}
      const followers=[];
      const item={owner,signal,start,key,followers,resolve,reject(error){
        reject(error);
        for(const follower of followers)follower.reject(error);
      },cancel(){
        const index=queue.indexOf(item);
        if(index!==-1)queue.splice(index,1);
        reject(signal.reason);
      }};
      signal?.addEventListener('abort',item.cancel,{once:true});
      queue.push(item);
      drain();
    });
  };
}

export function kandraReads(scope,{adaptive=false}={}){
  const catalogue=limitReads(scope),panels=limitReads(scope,adaptive);
  return (path,options,start)=>{
    const owner=scope();
    if(!owner)return start();
    const endpoint=path.split('?',1)[0],method=options.method??'GET';
    if(method==='GET'&&endpoint.startsWith('rule_'))return catalogue(owner,options,start);
    if(method==='GET'&&(tables.has(endpoint)||adaptive&&background.has(endpoint))||
       method==='POST'&&reads.has(endpoint)){
      const key=adaptive&&method==='GET'&&Object.keys(options).every(k=>k==='method')?path:null;
      return panels(owner,options,start,key);
    }
    return start();
  };
}
