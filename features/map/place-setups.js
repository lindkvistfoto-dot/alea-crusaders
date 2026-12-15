import {createCampaignFigureSources} from './campaign-figure-sources.js';
import {adventureGrid,hexCenter,nearestHex} from './adventure-hex-prepared.js';
import {placePreflight} from './place-preflight.js';
import './place-setups.css';

const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const btn=(action,title,extra='')=>'<button type="button" class="btn" data-pm="'+action+'" '+extra+'>'+esc(title)+'</button>';
const opt=(id,t,selected)=>'<option value="'+esc(id)+'" '+(id===selected?'selected':'')+'>'+esc(t)+'</option>';
const shapes={single:'1 hex',line2:'2 i rad',triangle3:'3 i triangel',diamond4:'4 i romb',line3:'3 i rad',giant7:'7 hexar'};
const sides={heroes:'Gruppen',enemies:'Fiender',neutral:'Neutral'};
const placeName=l=>[l?.location_key,l?.name].filter(Boolean).join(' · ');
const allowed=c=>centralCampaignId===c&&adventureCanManage();
const rpc=(c,map,action,data={})=>{
 if(!allowed(c))throw Error('Kampanjen eller rollen ändrades.');
 return dbJson('rpc/place_map_editor',{method:'POST',body:JSON.stringify({p_campaign:c,p_map:map,p_action:action,p_data:data})});
};
const sources=createCampaignFigureSources({rest:path=>dbJson(path)});
const fields=['character','npc_character','npc','monster'];
const keys=['Rollperson','SLP med formulär','SLP','Monster'];
export function newPiece(source,q,r,id=crypto.randomUUID()){
 const kind=fields.find(k=>source[k+'_id']);
 if(!kind)throw Error('Välj en figur ur registret.');
 return {id,kind,source_id:source[kind+'_id'],name:source.name,q,r,player_visible:kind==='character',
  side:kind==='character'?'heroes':kind==='monster'?'enemies':'neutral',participates:true,art:'auto',
  footprint:{shape:combatFootprintShape({name:source.name}),facing:0}};
}
export function importedDraft(old,next,location){
 if(old.scene===next.scene&&old.stamp===next.stamp)return old;
 const draft=structuredClone(next);
 if(location&&!draft.links.some(l=>l.location===location))draft.links.push({location,cells:[]});
 return draft;
}
function dialog(title,large=false){
 const el=document.createElement('dialog');
 el.className='place-setup'+(large?' place-large':'');
 el.setAttribute('aria-label',title);
 el.addEventListener('close',()=>el.remove(),{once:true});
 document.body.append(el);el.showModal();return el;
}
async function viewMap(id,preview){
 await openMap();
 await selectAdventureMap(id,{free:true});
 if(activeCampaignMap?.id===id)await window.aleaAdventureFigures?.refresh?.();
 if(preview&&activeCampaignMap?.id===id&&!adventurePlayerPreview)await toggleAdventurePreview();
}
// A direct return to the adventure does not first open the location register.
async function placeLabels(c){
 const known=campaignLocations.filter(l=>l.campaign_id===c);
 return known.length?known:dbJson('campaign_locations?campaign_id=eq.'+c+'&select=id,campaign_id,location_key,name&order=sort_order');
}
async function cards(location){
 const c=centralCampaignId;
 if(!allowed(c))return;
 const el=dialog('Platsens kartor');
 el.textContent='Läser kartor …';
 try{
  const [list,locations]=await Promise.all([rpc(c,null,'list'),placeLabels(c)]);
  if(!el.open||!allowed(c)){el.close();return;}
  const maps=campaignMaps.filter(m=>m.campaign_id===c);
  const items=maps.flatMap(m=>{
   const b=list.find(x=>x.map===m.id),link=b?.draft?.find(l=>l.location===location),live=b?.enabled&&b.live?.find(l=>l.location===location);
   if(!link&&!live)return [];
   const tag=live?'Kartakademin · aktiv'+(b.changed?' · nytt utkast':''):'Utkast';
   return ['<article data-map="'+m.id+'"><img alt=""><div><b>'+esc(m.name)+'</b><p>'+tag+' · version '+b.revision+
    ' · '+(live||link).cells.length+' ingångshexar</p><small>'+esc((live?b.live:b.draft).map(l=>placeName(locations.find(p=>p.id===l.location))).join(' / '))+'</small></div><footer>'+
    btn('edit','Redigera karta')+btn('setup','Figurer och ingångar')+btn('view','Öppna i äventyret')+btn('preview','Spelarvy i spelet')+'</footer></article>'];
  });
  el.innerHTML='<header><h2>'+esc(placeName(locations.find(l=>l.id===location)))+'</h2>'+btn('close','Stäng')+
   '</header><p>En plats kan ha flera kartor eller enbart berättelse. Flera platser kan dela karta med var sin ingång.</p>'+
   (items.join('')||'<p>Ingen karta kopplad ännu.</p>')+
   '<label>Välj befintlig karta<select>'+maps.map(m=>opt(m.id,m.name)).join('')+'</select></label>'+
   btn('setup','Koppla och förbered',maps.length?'':'disabled')+'<p>Skapa nya kartbilder i Kartakademin under Platser. Spelarvyn visar det sparade spelläget. Att öppna kartan privat flyttar ingen.</p>';
  for(const a of el.querySelectorAll('article')){
   getMapImageUrl(maps.find(m=>m.id===a.dataset.map)).then(url=>{if(el.open&&allowed(c))a.querySelector('img').src=url;}).catch(()=>{});
  }
  el.onclick=async e=>{
   const action=e.target.closest('[data-pm]')?.dataset.pm;
   if(!action)return;
   if(action==='close'||!allowed(c)){el.close();return;}
   const id=e.target.closest('article')?.dataset.map||el.querySelector('select').value;
   if(action==='setup'){await editor(id,location,locations);if(el.open){el.close();void cards(location);}return;}
   el.close();
   if(action==='edit')return openMapAreaEditor(id);
   try{await viewMap(id,action==='preview');}catch(error){alert(error.message);}
  };
 }catch(error){el.close();alert('Kunde inte läsa platsens kartor. '+error.message);}
}

function hex(grid,q,r,cls,number){
 const [x,y]=hexCenter(grid,q,r),radius=grid.size*.94;
 const pts=Array.from({length:6},(_,i)=>{const a=Math.PI*(i/3+.5);return [x+radius*Math.cos(a),y+radius*Math.sin(a)].join(',');});
 return '<polygon class="'+cls+'" points="'+pts.join(' ')+'"/>'+(number?'<text x="'+x+'" y="'+y+'" font-size="'+grid.size*.54+'">'+number+'</text>':'');
}
function gridPattern(grid,id){
 const w=grid.width,h=grid.pitch*2,t=grid.size;
 const path='M0 '+t+' L'+w/2+' '+t/2+' L'+w+' '+t+' V'+2*t+' L'+w/2+' '+2.5*t+' L0 '+2*t+' Z M'+w/2+' 0 V'+t/2+' M'+w/2+' '+2.5*t+' V'+h;
 return '<defs><pattern id="'+id+'" patternUnits="userSpaceOnUse" width="'+w+'" height="'+h+'">'+
  '<path d="'+path+'" fill="none" stroke="#fff9" stroke-width="'+t*.02+'"/></pattern></defs>'+
  '<rect width="100%" height="100%" fill="url(#'+id+')"/>';
}
async function previewDraft(c,map,draft,grid){
 // This dialog is SL-only. Until sharing, the discovery RPC correctly returns
 // no IDs. A private diagram can describe intent but must never be sent as a
 // player projection. Once shared both the IDs and raster come from the server.
 if(!allowed(c))return;
 const shared=map.player_visible===true;
 const figures=structuredClone(draft.figures);
 const ids=shared?await rpc(c,map.id,'preview',{figures}):[];
 if(!allowed(c))return;
 const raster=shared?await readAdventureRaster(map):null;
 if(!allowed(c)){if(raster)URL.revokeObjectURL(raster.url);return;}
 const el=dialog('Förhandsvisa grundfigurer');
 if(raster)el.addEventListener('close',()=>URL.revokeObjectURL(raster.url),{once:true});
 const visible=figures.filter(a=>shared?ids.includes(a.id):
  a.player_visible===true&&Number.isInteger(a.q)&&Number.isInteger(a.r));
 el.innerHTML='<header><h2>'+(shared?'Grundfigurer i spelarvyn':'Privat uppställning för SL')+'</h2>'+btn('close','Stäng')+'</header>'+
  (raster?'<p>Spelarens kartbild med synliga startfigurer på upptäckt yta. Numren visar placering före spel. Kontrollera ljus, poser och pågående spel i Äventyrsvyn.</p>':
   '<p>Här visas de startfigurer du markerat som synliga. Gruppen ser ingenting ännu. Efter delning tar spelarvyn även hänsyn till utforskad yta.</p>')+
  '<div class="pm-stage">'+(raster?'<img alt="Spelarens kartbild">':'')+'<svg viewBox="0 0 '+map.width+' '+map.height+'">'+
  (raster?'':gridPattern(grid,'pm-private-preview'))+
  visible.map((a,i)=>combatFootprintCells(a).map(p=>hex(grid,p.q,p.r,a.side,String(i+1))).join('')).join('')+
  '</svg></div>'+(visible.length?'<ol>'+visible.map(a=>'<li>'+esc(a.name)+'</li>').join('')+'</ol>':
   '<p>Inga synliga startfigurer.</p>');
 if(raster)el.querySelector('img').src=raster.url;
 else el.querySelector('.pm-stage').style.aspectRatio=Number(map.width)+' / '+Number(map.height);
 el.querySelector('button').onclick=()=>el.close();
}
async function placementGround(id){
 const [academy,objects,maps]=await Promise.all([
   dbJson('campaign_map_academy?map_id=eq.'+id+'&select=configuration'),
   dbJson('campaign_map_objects?map_id=eq.'+id+'&movement_blocking=eq.true&select=x,y,rotation,scale_factor,live,movement_blocking,object_definition:arcane_object_definitions(width_m,depth_m)'),
   dbJson('campaign_maps?id=eq.'+id+'&select=objects_initialized_at')]);
 return {config:academy[0]?.configuration||{},objects,initialized:maps[0]?.objects_initialized_at};
}
async function editor(id,location=null,knownPlaces=null){
 const c=centralCampaignId,map=campaignMaps.find(m=>m.id===id&&m.campaign_id===c);
 if(!allowed(c)||!map)return;
 if(window.aleaKartakademin?.hasPendingChanges()){alert('Spara kartans ändringar innan du öppnar grunduppställningen.');return;}
 const el=dialog('Figurer och ingångar',true);
 try{
  el.textContent='Läser kartans grund …';
  const [data,roster,url,{config,objects,initialized},locations]=await Promise.all([rpc(c,id,'read'),sources(c),getMapImageUrl(map),
   placementGround(id),knownPlaces||placeLabels(c)]);
  if(!el.open||!allowed(c)){el.close();return;}
  const grid=adventureGrid(map,config);
  const available=Object.values(roster).flat();
  let result=data,draft=structuredClone(data.draft),selected=draft.figures[0]?.id,mode='select',choice=0,zoom=100,dirty=false,busy=false,msg='';
  let linked=location||draft.links[0]?.location||locations[0]?.id;
  if(location&&!draft.links.some(l=>l.location===location)){draft.links.push({location,cells:[]});dirty=true;msg='Spara utkast för att koppla platsen.';}
  const piece=()=>draft.figures.find(a=>a.id===selected),entrance=()=>draft.links.find(l=>l.location===linked);
  const canLeave=()=>!busy&&(!dirty||confirm('Stäng och lämna osparade ändringar?'));
  el.oncancel=e=>{if(!canLeave())e.preventDefault();};
  el.innerHTML='<header><h2>'+esc(map.name)+' · Figurer och ingångar</h2>'+btn('close','Stäng')+'</header>'+
   '<div class="pm-work"><div class="pm-left"><div class="pm-tools">'+btn('out','−')+btn('fit','Hela kartan')+btn('in','+')+btn('preview',map.player_visible?'Förhandsvisa som spelare':'Granska planerad synlighet')+
   '<span data-help></span></div><div class="pm-scroll"><div class="pm-stage"><img alt="Kartbild"><svg viewBox="0 0 '+map.width+' '+map.height+'" aria-label="Välj hex på kartan"></svg></div></div></div>'+
   '<aside></aside></div><footer><div role="status"></div>'+btn('save','Spara utkast')+btn('enable','Aktivera grund')+'</footer>';
  const get=s=>el.querySelector(s),svg=get('svg'),panel=get('aside');
  get('img').src=url;
  function paint(){
   const overlay=(config.geometry||[]).filter(g=>g.movement).map(g=>'<'+(g.closed?'polygon':'polyline')+' class="pm-wall" points="'+g.points.map(p=>p.map(Number).join(',')).join(' ')+'"/>').join('');
   svg.innerHTML=gridPattern(grid,'pm-grid')+overlay+
    (draft.terrain||[]).filter(a=>a.movement_mode==='blocked').map(a=>hex(grid,a.q,a.r,'pm-wall',({'air-floor':'F','air-roof':'T',mur:'M'})[a.notes])).join('')+
    (entrance()?.cells||[]).map(([q,r],i)=>hex(grid,q,r,'pm-entry','I'+(i+1))).join('')+
    draft.figures.map((a,i)=>a.q==null||a.r==null?'':combatFootprintCells(a).map(p=>hex(grid,p.q,p.r,(a.id===selected?'pm-selected ':a.side+' ')+(a.player_visible?'':'pm-hidden'),String(i+1)+(a.player_visible?'':' ?'))).join('')).join('');
   get('.pm-stage').style.width=zoom+'%';
   get('[data-help]').textContent=({'air-floor':'Markera golvhinder med fri höjd.', 'air-roof':'Markera tak med fri luftväg utomhus.', mur:'Markera en vanlig mur. Den stoppar rörelse och sikt. Jordväg kan passera.', 'air-clear':'Ta bort markerat hinder (F, T eller M).',select:'Välj en figur på kartan.',add:'Tryck på en starthex för varje nytt exemplar.',move:'Välj ny starthex.',entry:'Tryck för att lägga till eller ta bort en ingångshex.'})[mode];
  }
  function draw(){
   paint();const a=piece(),l=entrance();
   const select=(key,values,val)=>'<select data-key="'+key+'">'+Object.entries(values).map(([k,t])=>opt(k,t,val)).join('')+'</select>';
   const old=result.previous||[];
   const issues=placePreflight({map:{...map,objects_initialized_at:initialized},config,objects,draft,locations,cells:combatFootprintCells});
   const notes=issues.length?issues.map(x=>x.message).join('  '):dirty?'Osparat utkast · Spara för serverkontroll.':
    result.errors.length?result.errors.join('  '):'Starthexar och platskoppling kontrollerade.';
   get('[role=status]').textContent=(msg?msg+'  ':'')+notes;
   get('[data-pm=enable]').disabled=busy||dirty||!!issues.length||!!result.errors.length||!result.revision;
   get('[data-pm=save]').disabled=busy;
   const first=issues[0];
   if(first?.figure||first?.location){
    const jump=document.createElement('button');
    jump.type='button';jump.className='btn';jump.textContent=first.figure?'Visa figur':'Visa ingång';
    jump.onclick=()=>{
     if(first.figure){selected=first.figure;mode='move';}
     else{linked=first.location;mode='entry';}
     draw();panel.querySelector(first.figure?'fieldset':'[data-key=location]')?.scrollIntoView({block:'nearest'});
    };
    get('[role=status]').prepend(jump);
   }
   panel.innerHTML='<b>'+(result.enabled?'Kartakademin är aktiv':'Utkast · befintligt spel är kvar')+' · v'+result.revision+'</b>'+
    '<p>Grunduppställningen används vid första besöket. Senare ändringar bevarar redan spelade figurer. Ingångar uppdateras när du aktiverar grunden.</p>'+
    (result.scale&&map.pixels_per_meter&&Number(map.pixels_per_meter)!==Number(result.scale)?'<p class="pm-warn">Två skalor. Kartakademin använder '+Number(result.scale)+' px/m. Kartposten anger '+Number(map.pixels_per_meter)+'. Kontrollera måtten.</p>':'')+
    '<h3>Plats och ingång</h3><select aria-label="Plats" data-key="location">'+locations.map(p=>opt(p.id,(draft.links.some(l=>l.location===p.id)?'✓ ':'')+placeName(p),linked)).join('')+'</select>'+
    (l?btn('entry','Markera ingångar')+btn('unlink','Ta bort koppling')+'<p>'+esc(l.cells.map(([q,r],i)=>(i+1)+'. ('+q+', '+r+')').join(' · ')||'Utan ingång kan SL placera gruppen manuellt.')+'</p>':btn('link','Koppla plats',linked?'':'disabled'))+
    '<h3>Grundfigurer</h3><select aria-label="Figurregister" data-key="source">'+available.map((s,i)=>opt(String(i),keys[fields.findIndex(k=>s[k+'_id'])]+' · '+s.name,String(choice))).join('')+'</select>'+
    btn('add','Placera exemplar',available.length?'':'disabled')+btn('select','Välj figur')+
    '<ol>'+draft.figures.map((x,i)=>'<li>'+btn('pick',x.name+' ('+(x.q??'–')+', '+(x.r??'–')+')'+(x.player_visible?'':' · dold'),'data-i="'+i+'" aria-pressed="'+(x===a)+'"')+'</li>').join('')+'</ol>'+
    (a?'<fieldset><legend>Vald figur</legend><label>Namn<input data-key="name" maxlength="100" value="'+esc(a.name)+'"></label>'+
     '<label>Upptagna hexar'+select('shape',shapes,a.footprint.shape)+'</label>'+btn('rotate','Rotera 60° · läge '+a.footprint.facing)+
     '<label>Sida'+select('side',sides,a.side)+'</label><label>Visning på kartan'+select('art',{auto:'Pose från figurregistret',label:'Namnmarkör'},a.art)+'</label>'+
     '<label><input type="checkbox" data-key="visible" '+(a.player_visible?'checked':'')+'> Synlig för spelare på upptäckt yta</label>'+
     '<label><input type="checkbox" data-key="participates" '+(a.participates?'checked':'')+'> Deltar vid stridsstart</label>'+
     (old.length?'<label>Tidigare individ'+select('prior',{'':'Ny individ',...Object.fromEntries(old.filter(p=>p.source===a.source_id).map(p=>[p.actor,p.name+' ('+p.q+', '+p.r+') · '+p.status+' · '+p.actor.slice(0,8)]))},a.prior||'')+'</label>':'')+
     btn('move','Flytta')+btn('copy','Duplicera')+btn('remove','Ta bort')+'</fieldset>':'')+
    '<p>Frågetecken markerar dold figur för SL. Röda ytor visar rörelsehinder. Spara för att kontrollera hela ytan, även objekt och fri golvyta.</p>'+
    '<h3>Hinder i strid</h3>'+
    (draft.scene?'<p>Märk importerad terräng i stridsscenen och läs in den på nytt.</p>':
     btn('air-floor','F · Golvhinder')+btn('air-roof','T · Tak utomhus')+btn('mur','M · Mur')+btn('air-clear','Ta bort F/T/M')+
     '<p>Vanliga väggar i Kartakademin behöver ingen ny markering. Använd M för en mur ritad direkt i hexnätet. Använd F och T där luften är fri. Dessa hexar får bara passeras i luften och får aldrig vara slutmål.</p>')+
    (result.scenes?.length?'<h3>Övergång från Stridsscener</h3>':'')+
    (result.scenes||[]).map(s=>btn('import','Läs in '+s.name,'data-id="'+esc(s.id)+'"')).join('')+
    '<p>'+draft.terrain.length+' terränghexar i utkastet.</p>'+
    '<details><summary>Jämför med sparat spel</summary><p>Matcha varje tidigare deltagare under Vald figur. Spelad position och synlighet har företräde. Besegrade fiender återkommer inte.</p>'+
    old.map(p=>'<p>'+esc(p.name+' · '+p.actor.slice(0,8)+' · ('+p.q+', '+p.r+') · '+p.status+' · KP '+p.kp+' · PSY '+p.psy)+'</p>').join('')+
    '<b>Utplacerade figurer</b>'+result.current.map(p=>'<p>'+esc(p.name+' ('+p.q+', '+p.r+')')+'</p>').join('')+
    '<b>Tidigare förberedelser</b>'+result.preparations.flat().map(p=>'<p>'+esc(p.kind+' · '+p.id.slice(0,8)+' ('+p.q+', '+p.r+')')+'</p>').join('')+'</details>'+
    (result.enabled&&!result.played?btn('disable','Återgå till äldre väg'):'');
  }
  function change(){dirty=true;msg='';}
  svg.onclick=e=>{
   if(busy)return;
   const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
   const {q,r}=nearestHex(grid,[point.x,point.y]);
   if((mode.startsWith('air-')||mode==='mur')&&!draft.scene){
    const tiles=draft.terrain,index=tiles.findIndex(h=>h.q===q&&h.r===r);
    if(index>=0&&!['air-floor','air-roof','mur'].includes(tiles[index].notes)){
     msg='Här finns redan annan terräng. Den ligger kvar.';draw();return;
    }
    if(index>=0)tiles.splice(index,1);
    if(mode!=='air-clear')tiles.push({q,r,movement_mode:'blocked',movement_cost:1,sight_mode:mode==='mur'?'blocked':'clear',notes:mode});
   }else if(mode==='entry'&&entrance()){
    const cells=entrance().cells,i=cells.findIndex(p=>p[0]===q&&p[1]===r);
    if(i<0)cells.push([q,r]);else cells.splice(i,1);
   }else if(mode==='add'&&available[choice]){
    const a=newPiece(available[choice],q,r);draft.figures.push(a);selected=a.id;
   }else if(mode==='move'&&piece()){Object.assign(piece(),{q,r});mode='select';}
   else{selected=draft.figures.find(a=>combatFootprintCells(a).some(p=>q===p.q&&r===p.r))?.id;draw();return;}
   change();draw();
  };
  // Keep the focused input and the next tap target mounted while naming a piece.
  panel.oninput=e=>{
   if(busy||e.target.dataset.key!=='name'||!piece())return;
   const a=piece();a.name=e.target.value;change();
   get('[role=status]').textContent='Osparat utkast';
   get('[data-pm=enable]').disabled=true;
   const button=panel.querySelector('[data-pm=pick][data-i="'+draft.figures.indexOf(a)+'"]');
   if(button)button.textContent=a.name+' ('+(a.q??'–')+', '+(a.r??'–')+')'+(a.player_visible?'':' · dold');
  };
  panel.onchange=e=>{
   if(busy)return;
   const k=e.target.dataset.key,v=e.target.value,a=piece();
   if(k==='location'){linked=v;mode='select';draw();return;}
   if(k==='source'){choice=Number(v);mode='add';paint();return;}
   if(!a)return;
   if(k==='shape')a.footprint.shape=v;
   else if(k==='visible')a.player_visible=e.target.checked;
   else if(k==='participates')a.participates=e.target.checked;
   else if(k==='prior'){if(v)a.prior=v;else delete a.prior;}
   else if(['art','side'].includes(k))a[k]=v;
   else return;
   change();draw();
  };
  el.onclick=async e=>{
   const target=e.target.closest('[data-pm]'),op=target?.dataset.pm,a=piece();
   if(!op||busy)return;
   if(op==='close'){if(canLeave())el.close();return;}
   if(!allowed(c)){el.close();return;}
   if(op==='preview'){
    try{await previewDraft(c,map,draft,grid);}catch(error){msg='Spelarbilden är inte tillgänglig. '+error.message;draw();}
    return;
   }
   if(['in','out','fit'].includes(op)){zoom=op==='fit'?100:Math.min(600,Math.max(100,zoom+(op==='in'?50:-50)));paint();return;}
   if(['select','add','move','entry','air-floor','air-roof','mur','air-clear'].includes(op)){mode=op;paint();return;}
   if(op==='pick'){selected=draft.figures[Number(target.dataset.i)].id;mode='select';draw();return;}
   if(['save','enable','disable','import'].includes(op)){
    busy=true;panel.inert=true;
    try{
     if(op==='import'){
      const proposal=await rpc(c,id,'import',{scene:target.dataset.id});
      const next=importedDraft(draft,proposal,linked);
      if(next===draft){msg='Samma scen är redan inläst. Dina ändringar finns kvar.';return;}
      if(!confirm('Ersätt utkastet med '+proposal.figures.length+' figurer och '+proposal.terrain.length+' terränghexar? Den ursprungliga scenen bevaras.'))return;
      draft=next;selected=draft.figures[0]?.id;change();
     }else{
      if(op==='enable'&&!result.played&&(result.previous.length||result.current.length||result.preparations.length)&&!confirm('Här finns tidigare spel eller sparade förberedelser. Har du jämfört dem med utkastet? Senaste stridens kopplade individer följer med. Äldre förberedelser ligger kvar separat.'))return;
      if(op==='enable'&&!confirm(result.scenes?.length?
       'Aktivera grunden och lås äldre scener för den här kartan? Sparade positioner behålls.':
       'Aktivera grunduppställningen? Första besöket använder den här grunden. Redan placerade figurer behåller sina positioner.'))return;
      if(op==='disable'&&!confirm('Avaktivera kartgrunden? Redan placerade figurer ligger kvar.'))return;
      result=await rpc(c,id,op,{revision:result.revision,draft,reviewed:op==='enable'});
      draft=structuredClone(result.draft);dirty=false;msg=op==='save'?'Utkast sparat.':op==='enable'?'Kartakademin är aktiv.':'Äldre väg är aktiv.';
     }
    }catch(error){msg=error.message;}finally{busy=false;panel.inert=false;draw();}
    return;
   }
   if(op==='link'&&!entrance())draft.links.push({location:linked,cells:[]});
   if(op==='unlink')draft.links=draft.links.filter(l=>l.location!==linked);
   if(op==='rotate'&&a)a.footprint.facing=(a.footprint.facing+1)%6;
   if(op==='remove'&&a){draft.figures=draft.figures.filter(x=>x!==a);selected=null;}
   if(op==='copy'&&a){const copy={...structuredClone(a),id:crypto.randomUUID(),q:null,r:null};delete copy.prior;draft.figures.push(copy);selected=copy.id;mode='move';}
   change();draw();
  };
  draw();
  await new Promise(resolve=>el.addEventListener('close',resolve,{once:true}));
 }catch(error){el.close();alert('Kunde inte öppna kartgrunden. '+error.message);}
}

function controls(v){
 if(!v.gm||!v.place)return '';
 const b=v.place;
 const links=b.links.map(l=>btn('card',placeName(campaignLocations.find(p=>p.id===l.location))||'Platsens kartor','data-location="'+esc(l.location)+'"')).join('');
 if(v.encounter||v.pausedEncounter)return '<section class="slcb-module"><b>'+ (v.pausedEncounter?'Pausad strid':'Pågående strid')+
  '</b><p>Ändringar i grunden flyttar inga deltagare. Återgå till striden via Strid.</p>'+links+'</section>';
 return '<section class="slcb-module"><b>Kartakademin · v'+b.revision+'</b><p>'+
  (b.ready?'Sparade positioner används. Play startar med figurerna på kartan.':
   'Öppna grunden för att placera figurerna. Gör sedan kartan aktuell och välj Samla spelarna före Play.')+'</p>'+
  links+(b.ready?'':btn('open','Öppna eller återuppta kartan'))+
  (campaignActiveMapId&&campaignActiveMapId!==v.map.id?b.links.filter(l=>l.cells.length).map(l=>btn('enter','Ta hit gruppen via '+(placeName(campaignLocations.find(p=>p.id===l.location))||'ingång '+(b.links.indexOf(l)+1)),'data-location="'+esc(l.location)+'"')).join(''):'')+
  (b.canReturn&&campaignActiveMapId===v.map.id?btn('return','Återvänd med gruppen'):'')+'</section>';
}
async function travel(v,target){
 const action=target.dataset.pm;
 if(action==='card')return cards(target.dataset.location);
 if(action==='open'&&!v.place.ready&&!await askConfirm('Öppna kartans spelläge','Detta placerar eller återställer kartans figurer i spelmötet. Synliga figurer på upptäckt yta kan ses av spelarna. Gruppen flyttas via ingångarna.','Öppna'))return;
 if(action!=='open'&&!await askConfirm('Byt karta','Flytta gruppen, gör kartan aktuell och samla spelarna?','Flytta och samla'))return;
 if(action==='enter'){
  const link=v.place.links.find(x=>x.location===target.dataset.location);
  if(!link)throw Error('Läs in platsens ingång på nytt.');
  const origin=campaignActiveMapId;
  // Read only live map data in play. Opening the editor here would query the
  // legacy import catalogue. The server checks private terrain under lock.
  const [party,ground,locations]=await Promise.all([
   dbJson('adventure_map_figures?campaign_id=eq.'+v.campaign+'&session_id=eq.'+v.session+
    '&map_id=eq.'+origin+'&character_id=not.is.null&select=id,name&order=id'),
   placementGround(v.map.id),placeLabels(v.campaign)]);
  if(!allowed(v.campaign))return;
  if(origin!==campaignActiveMapId)throw Error('Kartan har ändrats. Öppna ingången igen.');
  const figures=v.rows.map(f=>({...f,source_id:f.character_id||f.npc_character_id||f.monster_id||f.npc_id}));
  const [issue]=placePreflight({map:{...v.map,objects_initialized_at:ground.initialized},config:ground.config,
   objects:ground.objects,locations,cells:combatFootprintCells,party,
   draft:{figures,links:[link],terrain:[]}});
  if(issue)throw Error(issue.message);
 }
 const result=await rpc(v.campaign,v.map.id,action,{revision:v.place.revision,session:v.session,location:target.dataset.location});
 if(!allowed(v.campaign))return;
 if(action!=='open'){await loadCampaignMaps(false);await selectAdventureMap(result.map);}
 await window.aleaAdventureFigures?.refresh?.();
}
window.aleaPlaces={cards,editor,controls,travel,async locked(map){
 if(!map)return false;
 return (await rpc(centralCampaignId,null,'list')).some(b=>b.map===map&&b.enabled);
}};
