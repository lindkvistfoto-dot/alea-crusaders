export function parseEntranceCells(text){
 const raw=text.trim().split(/[;\n]/).map(s=>s.trim()).filter(Boolean);
 if(!raw.length||raw.length>32)throw Error('Ange 1–32 ingångshexar.');
 const cells=raw.map(s=>{
  if(!/^-?\d{1,6}\s*,\s*-?\d{1,6}$/.test(s))throw Error('Ange q,r för varje ingångshex, en per rad.');
  return s.split(',').map(Number);
 });
 if(new Set(cells.map(String)).size!==cells.length)throw Error('Ange olika ingångshexar.');
 return cells;
}

if(typeof window!=='undefined'){
 const controls=document.getElementById('adventureControls');
 const host=document.createElement('details');
 host.className='slcb-module adventure-detail-maps';
 host.hidden=true;
 const summary=document.createElement('summary');summary.textContent='Översikt och detaljkartor';host.append(summary);
 const body=document.createElement('div');body.className='figure-picker';host.append(body);
 controls.append(host);
 let campaign,links,failed=false,revision=0,lastKey,busy=false,pick=null;
 const rpc=(name,args)=>dbJson('rpc/'+name,{method:'POST',body:JSON.stringify(args)});
 const read=async captured=>{
  const version=++revision;
  try{
   const rows=await rpc('adventure_detail_links_for_sl',{p_campaign:captured});
   if(campaign===captured&&version===revision){links=rows;failed=false;}
  }catch{
   if(campaign===captured&&version===revision)failed=true;
  }
  sync();
 };
 const text=(tag,value,parent=body)=>{
  const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;
 };
 const button=(label,fn,parent=body)=>{
  const el=text('button',label,parent);el.className='btn';el.type='button';el.disabled=busy;el.addEventListener('click',fn);return el;
 };
 const travel=async (from,to,label)=>{
  if(busy||!adventureCanManage()||campaignActiveMapId!==from)return;
  const c=campaign;
  busy=true;sync();
  try{
   const session=await window.aleaReadAdventureSession();
   if(c!==campaign||campaignActiveMapId!==from||!adventureCanManage())return;
   if(session?.status!=='active')throw Error('Starta ett spelmöte först.');
   if(!await askConfirm(label,'Flyttar de utplacerade rollpersonerna och öppnar kartan för spelarna.','Flytta gruppen'))return;
   if(c!==campaign||campaignActiveMapId!==from||!adventureCanManage())return;
   await activateCampaignMapById(to,{session:session.id,from});
  }catch(error){alert(error.message);}
  finally{busy=false;sync();}
 };
 const picking=()=>Boolean(pick&&campaign===centralCampaignId&&campaignActiveMapId===pick.overview
   &&activeCampaignMap?.id===pick.detail&&adventureCanManage());
 function pickTap(event){
  if(!picking())return false;
  const cell=window.aleaAdventureFigures?.entranceHex(event);
  if(!cell){showBackupToast('Välj en ledig hex innanför kartan.');return true;}
  const index=pick.cells.findIndex(([q,r])=>q===cell.q&&r===cell.r);
  if(index>=0)pick.cells.splice(index,1);
  else if(pick.cells.length<32)pick.cells.push([cell.q,cell.r]);
  sync();return true;
 }
 function sync(){
  const allowed=adventureCanManage()&&Boolean(centralCampaignId&&activeCampaignMap);
  if(!allowed){
   host.hidden=true;host.open=false;body.replaceChildren();campaign=null;links=null;lastKey=null;failed=false;pick=null;++revision;return;
  }
  if(campaign!==centralCampaignId){
   campaign=centralCampaignId;links=null;lastKey=null;failed=false;pick=null;void read(campaign);
  }
  if(failed){
   // Older database deployments keep their existing map controls unchanged.
   host.hidden=true;return;
  }
  host.hidden=false;
  const map=activeCampaignMap.id,current=campaignActiveMapId;
  if(pick&&current!==pick.overview)pick=null;
  const list=links||[];
  const byId=id=>campaignMaps.find(m=>m.id===id);
  const key=JSON.stringify([campaign,map,current,links,busy,pick,campaignMaps.map(m=>[m.id,m.name])]);
  if(key===lastKey)return;
  lastKey=key;body.replaceChildren();
  if(!links){text('p','Läser kartövergångar…');return;}
  if(!current){text('p','Välj en aktuell karta först.');return;}
  if(picking()){
   const editing=pick;
   text('p','Tryck på lediga hexar på detaljkartan. Tryck igen för att ta bort en vald hex.');
   text('output',editing.cells.length+' valda: '+(editing.cells.map(String).join(' · ')||'inga'));
   const leave=()=>{pick=null;sync();return selectAdventureMap(editing.overview);};
   button('Spara ingångar',async ()=>{
    if(busy||!picking()||!editing.cells.length)return;
    const c=campaign;
    busy=true;sync();
    try{
     await rpc('save_adventure_detail_link',{p_campaign:c,p_overview:editing.overview,p_detail:editing.detail,p_entrances:editing.cells});
     if(c===campaign && pick===editing && picking()){
      await leave();
      await read(c);
      if(c===campaign&&!failed)showBackupToast('✓ Kartövergången sparad');
     }
    }catch(error){alert('Kunde inte spara övergången: '+error.message);}
    finally{busy=false;sync();}
   }).disabled=busy||!editing.cells.length;
   button('Avbryt val av ingångar',leave);
   return;
  }
  const parent=list.find(l=>l.detail_id===current);
  const children=list.filter(l=>l.overview_id===current);
  if(parent&&byId(parent.overview_id)){
   button('Tillbaka till översikten',()=>travel(current,parent.overview_id,'Tillbaka till '+byId(parent.overview_id).name));
  }
  for(const l of children)if(byId(l.detail_id)){
   const name=byId(l.detail_id).name;
   button('Ta gruppen till '+name,()=>travel(current,l.detail_id,'Ta gruppen till '+name));
  }
  if(map!==current){
   text('p','Du tittar på en annan karta. Gruppen står kvar tills du väljer att flytta den.');
   return;
  }
  if(parent)return;
  const candidates=campaignMaps.filter(m=>m.id!==map&&!list.some(l=>l.overview_id===m.id||(l.detail_id===m.id&&l.overview_id!==map)));
  if(!candidates.length)return;
  const config=text('details','');
  text('summary','Koppla detaljkarta',config);
  const sel=text('select','',text('label','Detaljkarta ',config));
  sel.setAttribute('aria-label','Detaljkarta');
  for(const candidate of candidates)text('option',candidate.name,sel).value=candidate.id;
  const input=text('textarea','',text('label','Ingångshexar (q,r) ',config));
  input.rows=3;input.placeholder='3,4\n2,4\n2,5';input.disabled=busy;sel.disabled=busy;
  text('p','En ledig hex per rollperson. Ingången måste vara utforskad för att synas i spelarvyn.',config);
  const showCells=()=>{input.value=(children.find(l=>l.detail_id===sel.value)?.entrances||[]).map(String).join('\n');};
  sel.addEventListener('change',showCells);showCells();
  button('Välj ingångar på kartan',()=>{
   if(busy||!adventureCanManage()||campaignActiveMapId!==map||activeCampaignMap?.id!==map)return;
   const detail=sel.value;
   try{pick={overview:map,detail,cells:input.value.trim()?parseEntranceCells(input.value):[]};}
   catch(error){alert(error.message);return;}
   void selectAdventureMap(detail);
  },config);
  button('Spara övergång',async ()=>{
   if(busy||!adventureCanManage()||activeCampaignMap?.id!==map||campaignActiveMapId!==map)return;
   const c=campaign,d=sel.value;
   try{
    const cells=parseEntranceCells(input.value);
    busy=true;sync();
    await rpc('save_adventure_detail_link',{p_campaign:c,p_overview:map,p_detail:d,p_entrances:cells});
    if(c===campaign){await read(c);if(c===campaign&&!failed)showBackupToast('✓ Kartövergången sparad');}
   }catch(error){alert('Kunde inte spara övergången: '+error.message);}
   finally{busy=false;sync();}
  },config);
 }
 window.aleaDetailMaps={sync,picking,pickTap};
 sync();
}
