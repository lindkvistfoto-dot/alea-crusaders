// The administration picker can point to another campaign than the play tab.
// Capture the selection when the view opens and recheck after every await.
export function treasureClient({campaign,valid,verify,request,group=false}){
  function check(){
    if(!campaign||!valid())throw Error('Kampanjen eller behörigheten har ändrats. Öppna vyn igen.');
  }
  async function send(path,body){
    check();
    const result=await request(path,{cache:'no-store',signal:AbortSignal.timeout(15000),
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    check();
    return result;
  }
  async function read(location){
    const rows=await send('rpc/read_room_treasures',{p_campaign:campaign,...(location?{p_location:location}:{})});
    if(!Array.isArray(rows))throw Error('Kunde inte läsa kampanjens skatter.');
    return rows.filter(row=>row.campaign_id===campaign&&(!group||row.awarded_at)&&(!location||row.location_id===location));
  }
  async function choices(){
    const list=async (table,fields)=>{
      const rows=await send(table+'?campaign_id=eq.'+encodeURIComponent(campaign)+'&select=id,campaign_id,name'+fields+'&order=name.asc');
      return rows.filter(row=>row.campaign_id===campaign);
    };
    const [sites,rooms,events]=await Promise.all([
      list('campaign_sites',',parent_site_id'),list('campaign_locations',',site_id,location_key'),list('campaign_events',',status')
    ]);
    const locations=rooms.map(room=>({id:room.id,name:roomLabel(sites,room)}))
      .sort((a,b)=>a.name.localeCompare(b.name,'sv',{numeric:true}));
    return {locations,events};
  }
  async function write(action,row,data={}){
    check();
    if((row&&row.campaign_id!==campaign)||(!row&&action!=='save')||
       (group&&action!=='distribute')||!!row?.awarded_at!==(action==='distribute'))
      throw Error('Åtgärden gäller inte den här skatten.');
    if(verify&&!await verify())throw Error('Kampanjen eller behörigheten har ändrats.');
    const saved=await send('rpc/manage_room_treasure',{
      p_campaign:campaign,p_action:action,p_id:row?.id??null,p_revision:row?.revision??0,p_data:data
    });
    if(action!=='delete'&&(!saved?.id||saved.campaign_id!==campaign||(row&&row.id!==saved.id)))
      throw Error('Ändringen kunde inte bekräftas. Uppdatera listan.');
    return saved;
  }
  return {read,choices,write};
}

export function roomLabel(sites,room){
  const parts=[(room.location_key?room.location_key+'. ':'')+(room.name||'Rum')];
  const seen=new Set();
  let site=sites.find(s=>s.id===room.site_id);
  while(site&&!seen.has(site.id)){
    parts.unshift(site.name);
    seen.add(site.id);
    site=sites.find(s=>s.id===site.parent_site_id);
  }
  return parts.join(' › ');
}

export function treasureStatus(row){
  if(!row.awarded_at)return row.location_id?'Dold för gruppen':'Rum saknas';
  return row.items.some(item=>item.remaining>0)?'Hos gruppen':'Fördelad';
}

export function distribution(row,index,quantity,characterId,roster){
  const item=row.items[index];
  if(!row.awarded_at||!item||!Number.isSafeInteger(quantity)||quantity<1||quantity>item.remaining)
    throw Error('Kontrollera hur många som finns kvar.');
  if(!characterId||!roster.some(c=>!c.isNpc&&c._dbId===characterId))
    throw Error('Välj en rollperson i gruppen.');
  return {index,quantity,character_id:characterId};
}
