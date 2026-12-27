import {button,choose,node} from './panels.js';
import {createCampaignFigureSources} from '../campaign-figure-sources.js';
import {addReserve,category,editable,placeReserve,preparation,profileOf,removeReserve,rosterKey,
  setProfile,sourceField,sourceKey} from './roster-model.js';
import {readActor,instanceForm} from './roster-editor.js';
import styles from './roster.css?inline';

const labels={monster:'Fiende',npc:'SLP',character:'Rollperson'};
const nameOf=(plan,row)=>profileOf(plan,row)?.name_snapshot||row.name||'Namnlös';
const lower=s=>String(s||'').toLocaleLowerCase('sv');
const refreshSources=createCampaignFigureSources({rest:path=>dbJson(path)});

function cutout(doc,row,battle){
  const el=node(doc,'div',null,'olr-art'),field=sourceField(row);
  if(field||battle){
    const actor={id:'map-'+(row.character_id||row.id||row[field]),source_id:row[field],name_snapshot:row.name,
      source_type:field==='npc_character_id'?'character':category(row),
      side:row.character_id?'heroes':row.monster_id?'enemies':'neutral',race:row.race,gender:row.gender};
    try{
      const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','-60 -118 120 125');
      svg.setAttribute('aria-hidden','true');
      // Same trusted generator and escaping as the map. No raw author markup.
      svg.innerHTML=(battle?battle.art?.(row.id):window.aleaCombatPaperDollMap?.renderAdventureToken?.(actor,100))||'';
      if(svg.childElementCount&&!svg.querySelector('.adventure-initials'))el.append(svg);
    }catch{/* Art is optional, e.g. while the first map loads. */}
  }
  if(!el.childElementCount)el.textContent=String(row.name||'?').slice(0,2).toUpperCase();
  return el;
}

export function mountRoster(root,initial,ui){
  const doc=root.ownerDocument;
  ui.css(styles);
  const el=node(doc,'section',null,'olr');
  const card=node(doc,'div',null,'olr-card'),nav=node(doc,'div',null,'olr-nav');
  const search=node(doc,'input'),list=node(doc,'div',null,'olr-list'),foot=node(doc,'small');
  const dialog=node(doc,'dialog',null,'olr-dialog');
  let v=initial,plan,scope,selected,lastMapId,signature,tab='active',alive=true,dragging=false,modal=0;
  let flight=false;
  const scopeOf=w=>JSON.stringify([rosterKey(w),w?.encounter,w?.pausedEncounter,!!w?.draftMode]);
  const valid=()=>alive&&v?.gm&&ui.current()===v&&scope===scopeOf(v);
  const blocked=()=>ui.blocked?.()||'';
  const canPrepare=()=>valid()&&!!plan&&!v.encounter&&!v.pausedEncounter&&!blocked();
  const live=()=>valid()&&v.encounter?ui.battle?.():null;
  const reserveMode=()=>tab==='reserve'&&!v.encounter;
  const rows=()=>reserveMode()?plan?.reserves||[]:v.encounter?live()?.rows||[]:v.rows||[];
  const find=row=>rows().find(item=>item.id===row.id&&sourceKey(item)===sourceKey(row));
  const redraw=()=>{signature=null;update(v);};
  function changeTab(next){
    tab=next;selected=null;search.value='';list.scrollTop=0;redraw();
  }
  const activeBtn=button(doc,'Aktiva',()=>changeTab('active'));
  const reserveBtn=button(doc,'Reserv',()=>changeTab('reserve'));
  const add=button(doc,'+ Lägg till',library);
  nav.append(activeBtn,reserveBtn,add);
  search.type='search';search.placeholder='Sök kombatant';search.setAttribute('aria-label',search.placeholder);
  search.oninput=redraw;
  el.append(card,nav,search,list,foot,dialog);
  root.append(el);

  function close(){
    ++modal;
    if(dialog.open)dialog.close();
    dialog.replaceChildren();
  }
  function show(title){
    close();
    const head=node(doc,'div',null,'olr-nav');
    head.append(node(doc,'strong',title),button(doc,'Stäng',close));
    dialog.append(head);dialog.showModal();
    const token=modal;
    return ()=>token===modal&&dialog.open&&canPrepare();
  }
  function reserve(row,hidden=true){
    if(!canPrepare())return;
    if(row.character_id&&[...v.rows,...plan.reserves].some(r=>r.character_id===row.character_id)){
      ui.notify('Rollpersonen finns redan i uppställningen.');return;
    }
    const next=addReserve(plan,row,hidden);
    if(!next)return;
    close();tab='reserve';selected=next.id;search.value='';redraw();
    if(row.id&&!row.reserve)ui.notify('Dold kopia i reserven. Originalet står kvar på kartan.');
    list.scrollTop=list.scrollHeight;
  }
  async function library(){
    if(!canPrepare())return;
    const open=show('Lägg till kombatant');
    const bar=node(doc,'div',null,'olr-nav'),query=node(doc,'input');
    const entries=node(doc,'div',null,'olr-choices'),hint=node(doc,'small');
    const toggler=node(doc,'label','Dold vid placering '),hidden=node(doc,'input');
    hidden.type='checkbox';hidden.checked=true;toggler.append(hidden);
    const group=choose(doc,[['monster','Fiender'],['npc','SLP'],['character','Rollpersoner'],['library','Regelbibliotek · SLP']],
      'monster',render,'Källa');
    query.type='search';query.placeholder='Sök figur';query.setAttribute('aria-label',query.placeholder);
    query.oninput=render;bar.append(group,query,toggler);
    dialog.append(bar,hint,entries);
    let globalRows,pending=false,error='';
    async function importNpc(row){
      if(!open()||pending||!globalRows?.includes(row))return;
      if(!doc.defaultView.confirm('Skapa en fristående kopia av '+row.name+' i kampanjens SLP-register?'))return;
      if(!open())return;
      const game=v,owner=scope,campaign=v.campaign;
      pending=true;render();
      let copied=false;
      try{
        await dbJson('rpc/add_global_npc_to_campaign',{method:'POST',
          body:JSON.stringify({p_global_npc_id:row.id,p_campaign_id:campaign})});
        copied=true;
        const sources=await refreshSources(campaign);
        if(!alive||!valid()||v!==game||scope!==owner)return;
        game.sourceRoster=sources;
        ui.refresh();
        if(open()){group.value='npc';query.value=row.name;}
        ui.notify('Kopian finns i kampanjens SLP-register.');
      }catch{
        if(valid()&&scope===owner)ui.notify(copied?'Kopian skapades. Öppna kartan igen för att läsa in den.':'Kunde inte kopiera SLP.');
      }finally{pending=false;if(open())render();}
    }
    function render(){
      if(!open())return;
      const global=group.value==='library',hero=group.value==='character';
      group.disabled=pending;toggler.hidden=global||hero;
      entries.replaceChildren();
      if(global&&!globalRows&&!pending&&!error){
        pending=true;
        dbJson('global_npcs?select=id,name&active=eq.true&order=name.asc,id.asc')
          .then(items=>{globalRows=items;})
          .catch(()=>{error='Biblioteket kunde inte läsas.';})
          .finally(()=>{pending=false;if(open())render();});
      }
      hint.textContent=pending?'Arbetar…':global?error||'En kopia läggs i kampanjens SLP-register.':'Lägg i reserven och dra sedan figuren till en hex.';
      const choices=global?globalRows||[]:v.sourceRoster?.[group.value]||[];
      for(const row of choices.filter(r=>lower(r.name).includes(lower(query.value)))){
        const line=node(doc,'div',null,'olr-nav');
        const act=button(doc,global?'Kopiera till kampanj':'+ Reserv',()=>{
          if(global)return importNpc(row);
          if(open()&&v.sourceRoster?.[group.value]?.includes(row))reserve(row,!hero&&hidden.checked);
        });
        act.disabled=pending||!!row.unavailable||!!(hero&&[...v.rows,...plan.reserves].some(r=>r.character_id===row.character_id));
        line.append(node(doc,'span',row.name),act);entries.append(line);
      }
      if(!entries.childElementCount&&!pending&&!error)entries.append(node(doc,'p','Inga träffar.'));
    }
    render();query.focus();
  }
  async function edit(row){
    if(!find(row)||!valid())return;
    if(v.encounter){
      if(live()?.edit(row.id))ui.showMap?.();
      else ui.notify('Avsluta pågående målval eller kartåtgärd först.');
      return;
    }
    if(!canPrepare()||!editable(row))return;
    const open=show('Redigera · '+nameOf(plan,row));
    const message=node(doc,'p','Hämtar grundvärden…');dialog.append(message);
    try{
      const actor=await readActor(v,row);
      if(!open())return;
      const apply=patch=>{
        if(!open()||!find(row)){close();ui.notify('Uppställningen har ändrats.');return;}
        setProfile(plan,row,patch);close();redraw();ui.notify(patch?'Sparat för den här figuren.':'Grundvärden återställda.');
      };
      message.textContent='Gäller bara den här figuren. Ändringarna finns i denna SL-flik och följer med vid stridsstart.';
      dialog.append(instanceForm(doc,actor,apply,()=>apply(null),close));
    }catch{if(open())message.textContent='Kunde inte läsa figurens stridsvärden.';}
  }
  function arm(row,event){
    const actual=find(row);
    if(!canPrepare()||!actual||actual.unavailable)return false;
    const local=plan;
    const spec={category:category(actual),id:sourceKey(actual),hidden:actual.player_visible===false,repeat:false};
    if(actual.reserve){
      spec.reserve={accept(id){
        if(!placeReserve(local,actual,id))return;
        if(valid()&&plan===local){tab='active';selected=id;search.value='';redraw();}
      }};
    }else spec.instance=actual.id;
    return ui.arm(spec,event);
  }
  function draggable(item,row){
    if(!canPrepare()||row.unavailable)return;
    item.draggable=true;item.title='Dra till en hex';
    item.ondragstart=e=>{
      dragging=true;
      if(!arm(row,e)){dragging=false;e.preventDefault();}
    };
    item.ondragend=()=>{dragging=false;redraw();};
  }
  async function change(row,action){
    if(action!=='remove'&&action!=='visibility')return;
    const actual=find(row);
    if(!valid()||!actual||flight)return;
    if(v.encounter){
      if(action==='visibility')await live()?.visibility(row.id);
      return;
    }
    if(!canPrepare())return;
    const removing=action==='remove';
    if(removing){
      const what=row.reserve?' ur den lokala reserven?':
        ' från kartan? Den sparade placeringen tas bort. Tidigare KP och status kan gå förlorade vid ny placering.';
      if(!doc.defaultView.confirm('Ta bort '+nameOf(plan,row)+what))return;
    }
    if(!canPrepare()||!find(row))return;
    ui.stop();
    if(row.reserve){
      if(removing)removeReserve(plan,actual);
      else actual.player_visible=!actual.player_visible;
      redraw();return;
    }
    const local=plan;
    flight=true;
    try{
      const saved=await ui.mutateFigure(row.id,action);
      if(saved&&removing)setProfile(local,row,null);
    }catch{if(valid())ui.notify('Kunde inte ändra figuren.');}
    finally{flight=false;if(valid())redraw();}
  }
  function renderCard(row){
    card.replaceChildren();
    if(!row){
      card.append(node(doc,'strong','Kombatanter'),node(doc,'small',
        reserveMode()?'Lägg till figurer från kampanjen eller regelbiblioteket.':'Ingen kombatant vald.'));
      return;
    }
    const label=nameOf(plan,row),art=cutout(doc,row,live());
    const top=node(doc,'div',null,'olr-top'),info=node(doc,'div');
    const stats=profileOf(plan,row)||row;
    const type=labels[row.source_type||category(row)]||'Kombatant';
    const where=row.reserve?'Reserv':row.q!=null?'Hex '+row.q+', '+row.r:'Strid';
    info.append(node(doc,'small',type+' · '+where),node(doc,'strong',label),
      node(doc,'small',row.player_visible===false?'Dold för spelarna':'Synlig för spelarna'));
    if(stats.current_kp!=null)info.append(node(doc,'small','KP '+stats.current_kp+'/'+stats.max_kp+
      (stats.current_psy!=null?' · PSY '+stats.current_psy+'/'+stats.max_psy:'')));
    draggable(art,row);
    top.append(art,info);card.append(top);
    const actions=node(doc,'div',null,'olr-nav');
    const canEdit=v.encounter?['npc','monster'].includes(row.source_type):editable(row);
    function control(text,run,disabled=false){
      const btn=button(doc,text,run);
      btn.disabled=disabled||(!v.encounter&&!canPrepare());actions.append(btn);return btn;
    }
    if(!v.encounter){
      control(row.reserve?'Placera':'Flytta',()=>{if(!arm(row))ui.notify('Kan inte placera figuren just nu.');},!!row.unavailable);
    }
    if(canEdit)control('Redigera',()=>edit(row),!!row.unavailable);
    // A placed ID can carry earlier combat state. Only copies enter this
    // tab's reserve. Never translate a reserve operation into a deletion.
    if(!v.encounter&&canEdit){
      const clone=control(row.reserve?'Klona':'Klona till reserv',()=>{
        const source=find(row);
        if(source&&!source.unavailable)reserve(source,true);
      },!!row.unavailable);
      clone.title=row.reserve?'Skapa en ny dold kopia i reserven':'Originalet står kvar på kartan. Kopian är dold vid placering.';
    }
    control(row.player_visible===false?'Visa':'Dölj',()=>change(row,'visibility'),!!(row.reserve&&row.character_id));
    if(!v.encounter)control('Ta bort',()=>change(row,'remove')).className='olr-remove';
    card.append(actions);
  }
  function select(id){
    if(!valid())return;
    if(v.encounter?!live()?.rows.some(r=>r.id===id):!v.rows.some(r=>r.id===id))return;
    tab='active';selected=id;search.value='';redraw();
    list.querySelector('[aria-pressed=true]')?.scrollIntoView?.({block:'nearest'});
  }
  function update(next){
    if(!alive||dragging)return;
    const changed=v!==next||scope!==scopeOf(next);
    v=next;
    if(changed){
      close();scope=scopeOf(next);plan=preparation(next);lastMapId=selected=null;
      tab='active';search.value='';signature=null;
    }
    if(!valid()){el.hidden=true;return;}
    el.hidden=false;
    const battle=live(),current=rows();
    const mapId=v.encounter?battle?.selected?.[0]:v.selected;
    if(mapId!==lastMapId){
      lastMapId=mapId;
      if(mapId&&!reserveMode())selected=mapId;
    }
    const row=current.find(r=>r.id===selected)||current.find(r=>r.active)||current[0];
    selected=row?.id;
    const n=v.encounter?battle?.rows?.length||0:v.rows.length;
    const stamp=JSON.stringify([tab,n,battle?.turn,plan?.reserves.length,blocked(),selected,search.value,
      current.map(r=>[r.id,r.name,r.active,r.player_visible,r.q,r.r,r.current_kp,r.max_kp,r.current_psy,
        r.max_psy,r.unavailable,r.place_participates,sourceKey(r),nameOf(plan,r)])]);
    if(stamp===signature)return;
    signature=stamp;
    renderCard(row);
    activeBtn.textContent='Aktiva '+n;activeBtn.setAttribute('aria-pressed',String(!reserveMode()));
    reserveBtn.textContent='Reserv '+(plan?.reserves.length||0);
    reserveBtn.setAttribute('aria-pressed',String(reserveMode()));
    reserveBtn.hidden=add.hidden=!!v.encounter;
    reserveBtn.disabled=!plan;add.disabled=!canPrepare();
    foot.textContent=v.encounter?battle?.turn||'Läser striden…':blocked()||
      (reserveMode()?'Lokal reserv · försvinner vid omladdning. Dra till en hex.':'Dra en figur till en hex eller välj Flytta.');
    const y=list.scrollTop;
    list.replaceChildren();
    for(const entry of current){
      const label=nameOf(plan,entry);
      if(!lower(label).includes(lower(search.value)))continue;
      const line=button(doc,'',()=>{
        if(!find(entry)||!valid())return;
        selected=entry.id;
        if(!entry.reserve)ui.select(entry.id);
        redraw();
      });
      line.dataset.side=entry.source_type||category(entry);
      line.setAttribute('aria-pressed',String(entry.id===selected));
      draggable(line,entry);
      const state=entry.player_visible===false?'Dold':entry.place_participates===false?'Utanför':
        entry.active?'I tur':entry.q!=null?entry.q+', '+entry.r:'Synlig';
      const npc=labels[line.dataset.side]||'';
      line.append(node(doc,'small',npc==='Rollperson'?'RP':npc),node(doc,'span',label),node(doc,'small',state));
      list.append(line);
    }
    if(!list.childElementCount)list.append(node(doc,'small',search.value?'Inga träffar.':'Listan är tom.'));
    list.scrollTop=y;
  }
  update(initial);
  return {update,select,destroy(){alive=false;close();el.remove();}};
}
