// A map change can start many unrelated catalogue and panel reads at once.
// Bound only these background reads in the Kandra host. No writes, combat
// endpoints, realtime messages, shared results or retries go through here.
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
function limitReads(scope){
  const queue=[];
  let running=0;
  function drain(){
    while(running<3&&queue.length){
      const {start,resolve,reject,owner,signal,cancel}=queue.shift();
      signal?.removeEventListener('abort',cancel);
      if(signal?.aborted||scope()!==owner){
        reject(signal?.reason??new DOMException('Kampanjen ändrades','AbortError'));
        continue;
      }
      running++;
      void (async()=>{
        try{resolve(await start());}catch(error){reject(error);}
        finally{running--;drain();}
      })();
    }
  }
  return (owner,options,start)=>{
    return new Promise((resolve,reject)=>{
      const {signal}=options;
      if(signal?.aborted){reject(signal.reason);return;}
      const item={owner,signal,start,resolve,reject,cancel(){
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

export function kandraReads(scope){
  const catalogue=limitReads(scope),panels=limitReads(scope);
  return (path,options,start)=>{
    const owner=scope();
    if(!owner)return start();
    const endpoint=path.split('?',1)[0],method=options.method??'GET';
    if(method==='GET'&&endpoint.startsWith('rule_'))return catalogue(owner,options,start);
    if(method==='GET'&&tables.has(endpoint)||method==='POST'&&reads.has(endpoint)){
      return panels(owner,options,start);
    }
    return start();
  };
}
