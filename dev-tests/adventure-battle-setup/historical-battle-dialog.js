// Isolated historical demo only; the application now prepares figures on the SL Control Board.
import {adventureCell,adventureGrid,hexCenter} from '../../features/map/adventure-hex.js';
import {mapPointer} from '../../features/map/polygon-edit-geometry.js';
import './historical-battle-dialog.css';

const ns='http://www.w3.org/2000/svg';
const kinds={character:'Rollpersoner',npc_character:'SLP',npc:'SLP',monster:'Fiender i kampanjen'};
const key=row=>row.kind+':'+row.source_id;
const elem=(tag,text)=>Object.assign(document.createElement(tag),text===undefined?{}:{textContent:text});
function svg(tag,attrs){
  const node=document.createElementNS(ns,tag);
  Object.entries(attrs).forEach(([name,value])=>node.setAttribute(name,value));
  return node;
}
function replaceOptions(select,empty,rows,selected){
  select.replaceChildren(new Option(empty,''));
  for(const [id,name] of rows)select.append(new Option(name,id));
  select.value=selected||'';
}

export function prepareBattlePlacement(rows,source,map,grid,point,movingId,makeId=()=>crypto.randomUUID()){
  const moving=rows.find(row=>row.id===movingId);
  const old=moving||((source.kind==='character')&&rows.find(row=>key(row)===key(source)));
  if(!old&&!source.source_id)return null;
  const cell=adventureCell(map,grid,point,rows,old?.id);
  if(!cell)return null;
  const placement={id:old?.id||makeId(),kind:old?.kind||source.kind,source_id:old?.source_id||source.source_id,
    q:cell.q,r:cell.r,player_visible:old?.player_visible??(source.kind==='character')};
  return old?rows.map(row=>row.id===old.id?placement:row):[...rows,placement];
}

export function createAdventureBattleSetup({current,readSession,loadMaps,loadBoard,loadScenes,loadScene,readDraft,saveDraft,sources,startBattle,canStart=()=>true}){
  const dialog=elem('dialog');
  dialog.className='adventure-battle-setup';
  dialog.innerHTML='<header><div><h2 id="battleSetupHeading">Förbered stridskarta</h2><p>Endast SL. Ändrar inte utforskarkartan.</p></div><button type="button" class="btn" data-close>Stäng</button></header>'+
    '<div class="battle-setup-controls"><label>Stridskarta<select data-map></select></label><label>Fördefinierad scen<select data-scene></select></label>'+
    '<button type="button" class="btn" data-import>Läs in startpositioner</button></div>'+
    '<div class="battle-setup-controls"><label>Figur<select data-source></select></label>'+
    '<button type="button" class="btn" data-arm>Placera figur</button></div>'+
    '<div data-canvas></div><ul data-roster aria-label="Utplacerade figurer"></ul>'+
    '<footer><p data-message role="status" aria-live="polite"></p><button class="btn" type="button" data-reload>Läs om sparat</button> <button class="btn" type="button" data-save>Spara uppställningen</button></footer>';
  dialog.setAttribute('aria-labelledby','battleSetupHeading');
  if(startBattle){
    const start=elem('button','Gör aktuell');start.type='button';start.className='btn primary';
    start.setAttribute('data-start','');
    dialog.querySelector('footer').append(start);
  }
  document.body.append(dialog);
  const find=name=>dialog.querySelector('[data-'+name+']');
  const mapPicker=find('map'),scenePicker=find('scene'),sourcePicker=find('source'),canvas=find('canvas'),list=find('roster');
  let run=null;
  const alive=s=>Boolean(s&&run===s&&dialog.open&&current()===s.campaign);
  const message=value=>{find('message').textContent=value;};
  function render(s){
    if(!alive(s))return;
    if(s.chart&&canvas.firstChild!==s.chart)canvas.replaceChildren(s.chart);
    if(!s.chart)canvas.replaceChildren();
    s.chart?.classList.toggle('is-armed',Boolean(s.armed));
    if(s.tokens&&s.grid){
      const size=Math.max(s.grid.size*.7,Math.max(s.map.width,s.map.height)*.011);
      s.tokens.replaceChildren(...s.figures.map((row,i)=>{
        const [x,y]=hexCenter(s.grid,row.q,row.r);
        const token=svg('g',{transform:'translate('+x+','+y+')',class:'setup-token '+row.kind+(row.player_visible?'':' concealed')});
        token.append(svg('circle',{r:size}),svg('text',{'text-anchor':'middle','dominant-baseline':'central','font-size':size*1.1}));
        token.lastChild.textContent=String(i+1);
        return token;
      }));
    }
    const names=new Map(s.people.map(row=>[key(row),row.name]));
    list.replaceChildren(...s.figures.map((row,i)=>{
      const li=elem('li');
      const name=names.get(key(row))||'Figur som saknas i registret';
      const label=elem('span',(i+1)+'. '+name+' · '+row.q+', '+row.r+(row.player_visible?'':' · dold'));
      const action=(text,handler)=>{
        const b=elem('button',text);b.type='button';b.className='btn';b.disabled=s.busy;
        b.setAttribute('aria-label',text+' '+name);
        b.onclick=handler;
        return b;
      };
      li.append(label,action('Flytta',()=>arm(s,{moving:row.id})),action(row.player_visible?'Dölj':'Visa',()=>{
        s.figures=s.figures.map(x=>x.id===row.id?{...x,player_visible:!x.player_visible}:x);edit(s);
      }),action('Ta bort',()=>{
        s.figures=s.figures.filter(x=>x.id!==row.id);s.armed=null;edit(s);
      }));
      return li;
    }));
    mapPicker.disabled=s.busy||!s.maps.length;
    scenePicker.disabled=s.busy||!s.scenes.length;
    find('import').disabled=s.busy||!s.grid||!scenePicker.value;
    sourcePicker.disabled=s.busy||!s.grid||!s.people.length;
    find('arm').disabled=s.busy||!s.grid||!sourcePicker.value;
    find('save').disabled=s.busy||!s.grid||!s.dirty;
    find('reload').disabled=s.busy||!s.session;
    if(startBattle){
      const start=find('start');
      const usable=s.map?.player_visible&&s.map?.fully_revealed;
      start.disabled=s.busy||s.dirty||!s.revision||!s.grid||!s.figures.some(row=>row.kind==='character'&&row.player_visible)||!usable||!canStart();
      let hint=find('start-hint');
      if(!hint){
        hint=elem('p');hint.setAttribute('data-start-hint','');
        start.before(hint);
        start.setAttribute('aria-describedby',hint.id='preparedBattleStartHint');
      }
      hint.textContent=!s.map?'Välj en stridskarta.':
        !usable?'Gör stridskartan synlig för spelarna och visa hela kartan innan du samlar gruppen.':
        s.dirty||!s.revision?'Spara uppställningen innan du gör kartan aktuell.':
        !s.figures.some(row=>row.kind==='character'&&row.player_visible)?'Placera minst en synlig rollperson innan du gör kartan aktuell.':
        !canStart()?'Kartan kan inte göras aktuell i det här läget.':
        'Gör aktuell samlar spelarna på kartan. Striden börjar först när SL trycker på Play.';
      start.title=!usable?'En separat stridskarta måste vara delad och helt synlig för spelarna.':
        'Spara uppställningen med minst en synlig rollperson först.';
    }
  }
  function edit(s){s.dirty=true;message('Ändringar inte sparade.');render(s);}
  function arm(s,selection){s.armed=selection;message('Tryck på en ledig hexagon på stridskartan.');render(s);}
  function clickMap(s,event){
    if(!alive(s)||s.busy||!s.armed||!s.chart)return;
    const updated=prepareBattlePlacement(s.figures,s.armed.row||{},s.map,s.grid,mapPointer(event,s.chart),s.armed.moving);
    if(!updated){message('Välj en ledig hexagon inom kartans spelbara yta.');return;}
    s.figures=updated;s.armed=null;edit(s);
  }
  async function pickMap(s,id,figures=[]){
    s.map=s.maps.find(row=>row.id===id)||null;s.chart=null;s.grid=null;s.scenes=[];s.figures=figures;s.armed=null;
    replaceOptions(scenePicker,'Ingen vald scen',[]);
    if(!s.map)return;
    const [board,scenes]=await Promise.all([loadBoard(s.map),loadScenes(s.campaign,s.map.id)]);
    if(!alive(s))return;
    if(!board.url)throw Error('Kartbilden saknas.');
    const {map}=s;
    s.grid=adventureGrid(map,board.config);
    const chart=svg('svg',{viewBox:'0 0 '+map.width+' '+map.height,'aria-label':'Stridskarta: '+map.name});
    const w=s.grid.width,p=s.grid.pitch,z=s.grid.size;
    const pattern=svg('pattern',{id:'battleSetupHexPattern',width:w,height:p*2,patternUnits:'userSpaceOnUse'});
    // Draw the same point-up axial grid as the adventure board. The two
    // alternating rows are represented as a repeating SVG pattern.
    for(const [x,y] of [[0,0],[w,0],[w/2,p],[0,p*2],[w,p*2]]){
      const points=[[0,-z],[w/2,-z/2],[w/2,z/2],[0,z],[-w/2,z/2],[-w/2,-z/2]]
        .map(([dx,dy])=>(x+dx)+','+(y+dy)).join(' ');
      pattern.append(svg('polygon',{points,fill:'none',stroke:'#e9d4a9','stroke-width':Math.max(w*.022,.8),opacity:'.45'}));
    }
    const defs=svg('defs',{});defs.append(pattern);
    s.tokens=svg('g',{'pointer-events':'none'});s.chart=chart;
    chart.append(defs,svg('image',{href:board.url,width:map.width,height:map.height}),
      svg('rect',{width:map.width,height:map.height,fill:'url(#battleSetupHexPattern)'}),s.tokens);
    chart.onclick=event=>clickMap(s,event);
    s.scenes=scenes;
    replaceOptions(scenePicker,'Ingen vald scen',scenes.map(scene=>[scene.id,scene.name]));
  }
  async function perform(s,func){
    if(!alive(s)||s.busy)return;
    s.busy=true;render(s);
    try{await func();}
    catch(error){if(alive(s))message(error.message||'Förberedelsen kunde inte laddas.');}
    finally{if(alive(s)){s.busy=false;render(s);}}
  }
  async function reload(s,mapId){
    const draft=await readDraft(s.campaign,s.session,mapId||null);
    if(!alive(s))return;
    if(draft&&mapId&&draft.map_id!==mapId)throw Error('Fel kartuppställning mottogs. Inget har sparats.');
    const target=mapId||draft?.map_id||'';
    s.revision=draft?.revision||0;
    s.dirty=false;
    mapPicker.value=target;
    await pickMap(s,target,draft?.figures||[]);
    if(alive(s))message(draft?'Sparad uppställning inläst.':target?'Ingen sparad uppställning på den här kartan.':'Välj en stridskarta.');
  }
  function discard(s){return !s?.dirty||window.confirm('Släng de osparade ändringarna i stridsuppställningen?');}
  function close(){run=null;canvas.replaceChildren();list.replaceChildren();if(dialog.open)dialog.close();}
  function closeIfOutOfScope(){if(run&&current()!==run.campaign)close();}
  function syncSession(campaign,session){
    if(run&&(run.campaign!==campaign||(run.session&&run.session!==session)))close();
  }
  find('close').onclick=()=>{if(discard(run))close();};
  dialog.addEventListener('cancel',event=>{event.preventDefault();if(discard(run))close();});
  mapPicker.onchange=()=>{
    const s=run,id=mapPicker.value;
    if(!alive(s))return;
    if(!discard(s)){mapPicker.value=s.map?.id||'';return;}
    if(!id){mapPicker.value=s.map?.id||'';return;}
    const previous=s.map?.id||'';
    void perform(s,async()=>{
      try{await reload(s,id);}
      catch(error){if(alive(s))mapPicker.value=s.map?.id||previous;throw error;}
    });
  };
  scenePicker.onchange=()=>{if(run)render(run);};
  sourcePicker.onchange=()=>{if(run)render(run);};
  find('arm').onclick=()=>{const s=run;if(!alive(s))return;const row=s.people.find(x=>key(x)===sourcePicker.value);if(row)arm(s,{row});};
  find('import').onclick=()=>{
    const s=run,id=scenePicker.value;
    if(!alive(s)||!s.scenes.some(x=>x.id===id)||!discard(s))return;
    void perform(s,async()=>{
      const rows=await loadScene(s.campaign,id);
      if(!alive(s))return;
      const people=new Map(s.people.map(row=>[key(row),row]));
      const prepared=[];
      let skipped=0;
      for(const row of rows){
        const sourceId=row.source_id,kind=row.source_type==='character'&&!people.has('character:'+sourceId)?'npc_character':row.source_type;
        const source=people.get(kind+':'+sourceId);
        if(!source||!Number.isInteger(row.start_q)||!Number.isInteger(row.start_r)){skipped++;continue;}
        const placed=prepareBattlePlacement(prepared,source,s.map,s.grid,hexCenter(s.grid,row.start_q,row.start_r));
        if(!placed||(kind==='character'&&placed.length===prepared.length)){skipped++;continue;}
        placed.at(-1).player_visible=row.visible_to_players!==false;
        prepared.splice(0,prepared.length,...placed);
      }
      if(!prepared.length){message('Scenen har inga användbara startpositioner på den här kartan.');return;}
      s.figures=prepared;s.armed=null;edit(s);
      message(prepared.length+' figurer inlästa'+(skipped?' · '+skipped+' kunde inte placeras':'')+'. Spara när du är klar.');
    });
  };
  find('reload').onclick=()=>{const s=run;if(alive(s)&&discard(s))void perform(s,()=>reload(s,s.map?.id));};
  find('save').onclick=()=>{
    const s=run;
    if(!alive(s)||!s.map||!s.dirty)return;
    void perform(s,async()=>{
      const draft=await saveDraft(s.campaign,s.session,s.map.id,s.revision,s.figures);
      if(!alive(s))return;
      s.revision=draft.revision;s.figures=draft.figures;s.dirty=false;
      message('Uppställningen är sparad. Ingen strid har startat.');
    });
  };
  if(startBattle)find('start').onclick=()=>{
    const s=run;
    if(!alive(s)||find('start').disabled)return;
    void perform(s,async()=>{
      message('Gör stridskartan aktuell och samlar spelarna …');
      const encounter=await startBattle({campaign:s.campaign,session:s.session,map:s.map,revision:s.revision,
        figures:s.figures,scene:scenePicker.value},()=>alive(s));
      if(encounter&&alive(s))close();
    });
  };
  function open(){
    const campaign=current();
    if(!campaign||dialog.open)return;
    const s={campaign,session:null,map:null,revision:0,figures:[],dirty:false,maps:[],people:[],scenes:[],busy:false};
    run=s;
    replaceOptions(mapPicker,'Läser kartor …',[]);replaceOptions(scenePicker,'Ingen vald scen',[]);replaceOptions(sourcePicker,'Välj figur',[]);
    dialog.showModal();
    message('Läser spelmöte …');
    return perform(s,async()=>{
      const session=await readSession();
      if(!alive(s))return;
      if(session?.status!=='active')throw Error('Starta ett spelmöte för att spara en stridsuppställning.');
      s.session=session.id;
      const [maps,people]=await Promise.all([loadMaps(campaign),sources(campaign)]);
      if(!alive(s))return;
      s.maps=maps.filter(map=>map.image_path&&map.width>0&&map.height>0);
      s.people=people;
      replaceOptions(mapPicker,'Välj stridskarta',s.maps.map(map=>[map.id,map.name]));
      replaceOptions(sourcePicker,'Välj figur',s.people.map(row=>[key(row),kinds[row.kind]+' · '+row.name]));
      await reload(s);
    });
  }
  return {open,close,closeIfOutOfScope,syncSession};
}
