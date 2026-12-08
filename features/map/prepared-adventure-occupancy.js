// Advisory preflight for the SL preparing a separate encounter. The start RPC
// still owns the authoritative, transactional check. No player needs this query.
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const status=['setup','active','paused'];

export async function readPreparedAdventureOccupancy({manager,campaign,figures,read}){
 if(manager!==true||typeof campaign!=='string'||!uuid.test(campaign)||!Array.isArray(figures))return null;
 const ids=[...new Set(figures.filter(f=>f?.kind==='character'&&typeof f.source_id==='string'&&uuid.test(f.source_id)).map(f=>f.source_id))];
 if(!ids.length)return 0;
 try{
  const rows=await read('combatants?select=source_id,instance:combat_instances!combatants_combat_id_fkey!inner(campaign_id,status)'
   +'&campaign_id=eq.'+encodeURIComponent(campaign)+'&source_type=eq.character&side=eq.heroes'
   +'&source_id=in.('+ids.map(encodeURIComponent).join(',')+')'
   +'&instance.campaign_id=eq.'+encodeURIComponent(campaign)+'&instance.status=in.('+status.join(',')+')');
  if(!Array.isArray(rows))return null;
  return new Set(rows.filter(r=>ids.includes(r?.source_id)&&r.instance?.campaign_id===campaign&&status.includes(r.instance.status))
   .map(r=>r.source_id)).size;
 }catch{return null;}
}

export function preparedAdventureOccupancyNotice(count){
 if(!Number.isInteger(count)||count<=0)return '';
 if(count===1)return 'En rollperson deltar redan i en öppen strid. Avsluta den gamla striden innan du startar en ny.';
 return count+' rollpersoner deltar redan i en öppen strid. Avsluta den gamla striden innan du startar en ny.';
}
