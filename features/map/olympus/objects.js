import {node,choose} from './panels.js';
import {nearestHex} from '../adventure-hex.js';
import {lockPatch,openingKind} from '../room-objects.js';
import {concealedTemplate} from '../door-geometry.js';
import styles from './objects.css?inline';

const flags={movement_blocking:'Blockera rörelse',light_blocking:'Blockera ljus',earth_blocked:'Stoppa Jordväg',shadow_casting:'Kasta skugga'};
const properties=row=>Object.fromEntries(Object.keys(flags).map(key=>[key,!!row[key]]));
const hasEffect=values=>Object.values(values).some(Boolean);
const stable=row=>row.prepared_id||row.id;
function kindOf(row,def){
  const kind=row.door_swing!=null?'door':row.opening?.kind||row.opening_kind||openingKind(def);
  return kind==='door'||kind==='chest'?kind:null;
}
const opened=row=>row.opened===true||row.opening?.grade===-1;
const sealed=row=>row.opening?.grade!=null&&row.opening.grade>=0;
// These groups are a view over the library. A label never grants the
// ability to open an object, turn on a light, or change someone's inventory.
const doors='Dörrar',lights='Ljuskällor',treasure='Skatter och föremål';
function groupOf(kind,def,library){
  if(kind==='door')return doors;
  if(kind==='chest')return treasure;
  if(['light','light_source','torch','lantern','fire'].includes(def?.object_type)||library==='Eld och belysning')return lights;
  if(['treasure','loot','item'].includes(def?.object_type)||['Skatter','Föremål','Skatter/föremål','Vapen och utrustning'].includes(library))return treasure;
  // Some older unclassified pieces have only a display name.
  if(!library||library==='Övrigt'){
    const name=String(def?.name||'').toLocaleLowerCase('sv');
    if(/(fackla|lykta|eldskål|eldstad|bålplats|ljusstake)(?:$|[ ,])/.test(name))return lights;
    if(/(skatt|guldmynt|myntpåse|juvel)(?:$|[ ,])/.test(name))return treasure;
  }
  return library||'Övrigt';
}

// Markers describe the actions supported by the editor and trigger ideas
// for MOIRAI. They are labels, never an executable command or subscription.
export function objectProfile(row,def){
  const kind=kindOf(row,def),libraryCategory=String(def?.library_category||'').trim();
  const category=groupOf(kind,def,libraryCategory);
  const actions=[row.player_visible?'Dölj för spelare':'Visa för spelare'];
  if(kind)actions.push(sealed(row)?row.opening.grade>0?'Bryt försegling':'Lås upp':opened(row)?'Stäng':'Öppna');
  actions.push('Ljuspuls på SL-kartan');
  const triggers=kind==='door'?['Dörren öppnas','Dörren stängs','Någon passerar']:
    kind==='chest'?['Locket öppnas','Låset bryts']:
    category===lights?['Ljuset tänds','Ljuset släcks']:
    category===treasure?['Föremålet plockas upp','Föremålet undersöks']:['Objektet visas','Någon närmar sig'];
  return {category,libraryCategory,kind:kind||'box',actions,triggers};
}
const art={
  light:'M9 17c0-3-4-3-4-8a7 7 0 0 1 14 0c0 5-4 5-4 8ZM9 20h6m-5 3h4',
  gem:'M2 9l5-6h10l5 6-10 12ZM2 9h20M12 21 8 9l4-6 4 6Z',
  door:'M4 21V10a8 8 0 0 1 16 0v11ZM12 3v18M8 13h1m6 0h1',
  chest:'M3 10h18v10H3z M3 10V7q0-3 4-3h10q4 0 4 3v3 M10 10v4h4v-4',
  box:'M12 2 22 7v10l-10 5-10-5V7Z M2 7l10 5 10-5M12 12v10',
  eye:'M2 12Q12 -3 22 12 12 27 2 12ZM12 9a3 3 0 1 0 .1 0',
  hidden:'M3 3l18 18 M6 7q-3 2-4 5 7 10 15 5 M10 5q7-1 12 7l-2 3 M9 10q-2 6 5 5',
  power:'M12 2v10 M7 5a9 9 0 1 0 10 0',
  play:'M6 4v16l14-8Z',more:'M5 11v2m7-2v2m7-2v2',plus:'M4 12h16M12 4v16'
};
function icon(doc,key){
  const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg'),path=doc.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',art[key]||art.box);svg.append(path);return svg;
}

// An object's template.active is global library metadata. Never change it to
// switch a placed instance on or off. Door passage is determined by the RPC.
export function objectAction(row,def,command,restore){
  const kind=kindOf(row,def);
  if(command==='visibility')return {player_visible:!row.player_visible};
  if(command==='remove')return null;
  if(command==='unlock'&&kind&&sealed(row))return lockPatch(row,kind==='door'?'closed':null);
  if(command==='toggle'&&kind){
    if(sealed(row))throw Error('Lås upp objektet först.');
    return lockPatch(row,opened(row)?kind==='door'?'closed':null:-1);
  }
  if(command==='toggle'&&!kind){
    if(hasEffect(properties(row)))return properties({});
    if(restore&&hasEffect(properties(restore)))return properties(restore);
    throw Error('Välj vilka objektegenskaper som ska aktiveras.');
  }
  if(Object.hasOwn(flags,command)&&!(kind==='door'&&command!=='shadow_casting'))return {[command]:!row[command]};
  throw Error('Åtgärden är inte tillgänglig för detta objekt.');
}

export function mountObjects(root,v,ui){
  const doc=root.ownerDocument,wrap=node(doc,'div',null,'ol-objects');
  ui.css(styles);root.replaceChildren(wrap);
  let editor,off,destroyed=false,busy=false,placing=false,selected=null,remove=false;
  let mapGroup='',catalogGroup='',catalog=null,query='',onlyDoors=false,hidden=true,error='',serial=0,stamp='';
  const restore=new Map();
  const here=()=>!destroyed&&ui.current()===v&&v.gm&&!(v.separateBoard&&(v.encounter||v.pausedEncounter));
  const owner=()=>here()?v.objects?.olympus:null;
  const read=()=>owner()===editor?editor?.read():null;
  const canPlace=()=>here()&&v.ready&&!v.busy&&!v.encounter&&!v.pausedEncounter&&!v.placingCompanion;
  const button=(label,action,symbol,cls='',disabled=false)=>{
    const el=node(doc,'button',symbol?null:label,cls);
    el.type='button';el.title=label;el.setAttribute('aria-label',label);
    if(symbol)el.append(icon(doc,symbol));
    el.disabled=!!disabled;el.onclick=action;return el;
  };
  const line=(cls='')=>node(doc,'div',null,'oo-row '+cls);
  const note=text=>node(doc,'p',text,'oo-note');
  const notify=text=>{if(here())ui.notify(text);};
  function markers(state){
    return (state?.rows||[]).map(row=>{
      const def=state.definition(row.object_definition_id),kind=kindOf(row,def),open=opened(row);
      return {id:row.id,x:Number(row.x),y:Number(row.y),visible:!!row.player_visible,name:def?.name||'Objekt',
        ...objectProfile(row,def),open,active:kind?open:hasEffect(properties(row))};
    });
  }
  function filterMenu(profiles,current,change,label){
    const counts=new Map();
    for(const {category} of profiles)counts.set(category,(counts.get(category)||0)+1);
    const options=Array.from(counts.keys()).sort((a,b)=>a.localeCompare(b,'sv')).map(name=>[name,name+' ('+counts.get(name)+')']);
    const menu=choose(doc,[['','Alla kategorier'],...options],current,change,label);
    menu.className='oo-filter';menu.title=current||label;
    return menu;
  }
  function stop(){
    ++serial;
    if(placing){placing=false;ui.armObject(null);editor?.stop();}
    busy=false;
  }
  const dirty=()=>{stamp='';render();};
  function select(id){
    if(busy||placing)return;
    const row=read()?.rows.find(o=>o.id===id);
    selected=row?stable(row):null;remove=false;catalog=null;dirty();
  }
  async function change(row,command){
    const state=read(),now=state?.rows.find(o=>o.id===row.id);
    if(!now||busy||v.busy||state.pending||state.editing||state.error||!state.loaded){dirty();return;}
    if(command==='remove'&&(!canPlace()||!remove||selected!==stable(now)))return;
    const def=state.definition(now.object_definition_id),key=stable(now),kind=kindOf(now,def);
    const previous=properties(now),stored=restore.get(key);
    if(command==='toggle'&&!kind&&!hasEffect(previous)&&!stored){select(now.id);return;}
    if(command==='highlight'){editor.highlight(now.id);ui.flashObject?.(now.id);return;}
    const run=++serial;
    try{
      const values=objectAction(now,def,command,stored);
      busy=true;dirty();
      const saved=await editor.change(now.id,values);
      if(run!==serial||!here())return;
      if(!saved){notify(read()?.saveError||read()?.error||'Objektet kunde inte ändras.');return;}
      if(command==='toggle'&&!kind&&hasEffect(previous))restore.set(key,previous);
      else if(command!=='visibility')restore.delete(key);
      if(command==='remove'){selected=null;notify('Objektet togs bort från kartan.');}
      if(command==='toggle'&&kind)ui.flashObject?.(saved);
    }catch(err){notify(err.message);}
    finally{if(run===serial){busy=false;remove=false;dirty();ui.refresh();}}
  }
  function objectRow(state,row,marker,disabled){
    const item=line('oo-item'),kind=kindOf(row,state.definition(row.object_definition_id));
    const pos=nearestHex(v.grid,[marker.x,marker.y]);
    const status=sealed(row)?row.opening.grade>0?'Förseglad':'Låst':kind?marker.open?'Öppen':'Stängd':
      marker.active?'Aktiva egenskaper':restore.has(stable(row))?'Inaktiverad':'Dekor';
    const symbol=marker.kind!=='box'?marker.kind:marker.category===lights?'light':marker.category===treasure?'gem':'box';
    const name=button(marker.name,()=>select(row.id),symbol,'oo-name');
    name.title=marker.name+' · '+marker.category;
    const words=node(doc,'span'),location=pos?'Hex '+pos.q+', '+pos.r:Math.round(marker.x)+', '+Math.round(marker.y);
    words.append(node(doc,'span',marker.name),node(doc,'small',location+' · '+status));name.append(words);
    item.append(name,button(marker.visible?'Dölj för spelare':'Visa för spelare',()=>change(row,'visibility'),marker.visible?'eye':'hidden',marker.visible?'':'oo-gold',disabled));
    const play=kind&&!sealed(row);
    if(!kind&&(marker.active||restore.has(stable(row))))item.append(button(marker.active?'Inaktivera egenskaper':'Aktivera egenskaper',()=>change(row,'toggle'),'power',marker.active?'oo-on':'',disabled));
    item.append(button(play?(marker.open?'Stäng':'Öppna'):'Markera med ljuspuls på SL-kartan',
      ()=>change(row,play?'toggle':'highlight'),'play','oo-gold',disabled),
      button('Egenskaper för '+marker.name,()=>select(row.id),'more'));
    return item;
  }
  function detail(state,row,disabled){
    const def=state.definition(row.object_definition_id),kind=kindOf(row,def);
    const box=node(doc,'div',null,'oo-detail');
    const {category,libraryCategory,actions,triggers}=objectProfile(row,def);
    const label=libraryCategory&&libraryCategory!==category?category+' · '+libraryCategory:category;
    box.append(button(mapGroup?'‹ Till listan':'‹ Alla objekt',()=>select(null)),node(doc,'h3',def?.name||'Objekt'),node(doc,'small',label));
    if(row.secret_door)box.append(note(row.player_visible?'Avslöjad lönndörr':'Dold lönndörr'));
    if(remove){
      box.append(note('Ta bort detta objekt från den aktuella kartan? Mallen finns kvar i biblioteket.'),
        button('Ta bort',()=>change(row,'remove'),null,'oo-danger',disabled||!canPlace()),
        button('Avbryt',()=>{remove=false;dirty();}));return box;
    }
    const commands=kind?['visibility',sealed(row)?'unlock':'toggle','highlight']:['visibility','highlight'];
    box.append(node(doc,'strong','Interaktioner'));
    commands.forEach((command,i)=>box.append(button(actions[i],()=>change(row,command),null,command==='toggle'?'oo-gold':'',disabled)));
    if(category===lights)box.append(note('Kartans ljus styrs i Kartakademin. Blockera ljus påverkar bara ljusets väg.'));
    box.append(node(doc,'strong','MOIRAI · Planerade utlösare'),node(doc,'small',triggers.join(' · ')),
      node(doc,'strong','Egenskaper'));
    for(const [key,label] of Object.entries(flags)){
      if(kind==='door'&&key!=='shadow_casting')continue;
      const btn=button(label,()=>change(row,key),null,row[key]?'oo-on':'',disabled);
      btn.setAttribute('aria-pressed',String(!!row[key]));btn.append(node(doc,'span',row[key]?'På':'Av'));box.append(btn);
    }
    if(!kind)box.append(note('Strömknappen pausar aktiva egenskaper. Samma inställningar kan återställas så länge kontrollbordet är öppet.'));
    box.append(button('Ta bort från kartan',()=>{remove=true;dirty();},null,'oo-danger',disabled||!canPlace()));
    return box;
  }
  async function arm(def){
    if(busy||!canPlace()||owner()!==editor||!catalog?.includes(def))return;
    const run=++serial;
    const valid=()=>run===serial&&canPlace()&&owner()===editor;
    try{
      busy=true;dirty();
      if(!await editor.arm(def,hidden,valid)){notify('Objektet kan inte placeras. Kontrollera mått och kartans skala.');return;}
      if(!valid()){editor.stop();return;}
      placing=true;catalog=null;
      if(!ui.armObject((x,y)=>{if(valid())editor.place(x,y);else stop();})){
        stop();notify('Avsluta den andra kartåtgärden först.');dirty();
      }
    }catch(err){notify(err.message);}
    finally{if(run===serial){busy=false;dirty();}}
  }
  async function library(doors){
    if(!read()?.loaded||!canPlace()||busy)return;
    onlyDoors=doors;catalogGroup='';query='';selected=null;busy=true;error='';
    const run=++serial;dirty();
    try{
      const result=await editor.catalog();
      if(run===serial&&here())catalog=result.filter(def=>!onlyDoors||openingKind(def)==='door');
    }catch(err){error=err.message;}
    finally{if(run===serial){busy=false;dirty();}}
  }
  function libraryView(){
    const layout=node(doc,'div',null,'oo-library'),top=line();
    const search=node(doc,'input');search.type='search';search.placeholder=onlyDoors?'Sök dörr':'Sök objekt';search.value=query;
    search.setAttribute('aria-label',search.placeholder);
    top.append(search,button('Avbryt',()=>{catalog=null;dirty();}));
    const choice=node(doc,'label'),toggle=node(doc,'input');toggle.type='checkbox';toggle.checked=hidden;
    toggle.onchange=()=>{hidden=toggle.checked;};choice.append(toggle,' Dold för spelare');
    const items=node(doc,'div',null,'oo-list');
    const choices=catalog.map(def=>({def,...objectProfile({},def)}));
    const filter=()=>{
      query=search.value;
      const term=query.trim().toLocaleLowerCase('sv');
      const rows=choices.filter(({def,category,libraryCategory})=>(!catalogGroup||category===catalogGroup)&&
        [def.name,category,libraryCategory,def.object_type].join(' ').toLocaleLowerCase('sv').includes(term));
      items.replaceChildren(...rows.map(({def:d,category})=>{
        const el=button(d.name,()=>arm(d),null,'oo-template',busy);
        el.append(node(doc,'small',category));
        if(concealedTemplate(d))el.append(node(doc,'small','Alltid dold vid placering'));
        return el;
      }));
      if(!rows.length)items.append(note('Inga matchande objekt.'));
    };
    search.oninput=filter;filter();
    layout.append(top);
    if(!onlyDoors)layout.append(filterMenu(choices,catalogGroup,value=>{catalogGroup=value;filter();},'Kategori i objektbiblioteket'));
    layout.append(choice,items);return layout;
  }
  function render(){
    if(destroyed)return;
    const state=read();
    if(placing&&(!state?.placing||!canPlace()))stop();
    const pointers=markers(state);
    const next=JSON.stringify([pointers,state?.pending,state?.editing,state?.notice,state?.error,state?.saveError,state?.loaded,canPlace(),v.busy,busy,
      state?.rows.map(r=>[r.opening?.grade,...Object.values(properties(r))])]);
    if(stamp===next)return;
    stamp=next;
    ui.objects?.(pointers);
    const scroll=wrap.querySelector('.oo-list')?.scrollTop||0;
    const head=line('oo-head');
    const disabled=busy||v.busy||state?.pending||state?.editing||!!state?.error;
    head.append(icon(doc,'box'),node(doc,'h2','Objekt'),node(doc,'span',String(pointers.length),'oo-count'),
      button('Lägg till objekt',()=>library(false),'plus','oo-gold',disabled||!state?.loaded||!canPlace()));
    wrap.replaceChildren(head);
    if(!state){wrap.append(note(here()?'Väntar på objektredigeraren…':'Objekt är inte tillgängliga för den här kartan.'));return;}
    if(state.error||error){
      wrap.append(note(state.error||error),button('Läs om',()=>{error='';v.objects.refresh();dirty();}));return;
    }
    if(!state.loaded){wrap.append(note('Hämtar objekt…'));return;}
    if(state.pending||busy)wrap.append(note(state.pending?'Sparar…':'Arbetar…'));
    else if(state.saveError)wrap.append(note(state.saveError));
    if(state.placing){wrap.append(note(state.notice),button('Avbryt placering',()=>{stop();dirty();}));return;}
    if(state.editing){wrap.append(note('Avsluta objektredigeringen på huvudkartan för att använda listan.'));return;}
    if(catalog&&canPlace()){wrap.append(libraryView());return;}
    const row=state.rows.find(o=>stable(o)===selected);
    if(row){wrap.append(detail(state,row,disabled));return;}
    const items=node(doc,'div',null,'oo-list');
    if(!pointers.length)items.append(note('Inga objekt på kartan.'));
    if(mapGroup&&!pointers.some(p=>p.category===mapGroup))mapGroup='';
    if(pointers.length)wrap.append(filterMenu(pointers,mapGroup,value=>{
      mapGroup=value;items.scrollTop=0;dirty();
    },'Objektkategori på kartan'));
    state.rows.forEach((r,i)=>{
      if(!mapGroup||pointers[i].category===mapGroup)items.append(objectRow(state,r,pointers[i],disabled));
    });
    const bottom=line('oo-bottom');
    bottom.append(button('Objektbibliotek',()=>library(false),null,'',disabled||!canPlace()),button('Placera dörr',()=>library(true),null,'',disabled||!canPlace()));
    wrap.append(items,bottom);items.scrollTop=scroll;
    if(!canPlace()&&(v.encounter||v.pausedEncounter))wrap.append(note('Placering och borttagning är låsta under strid och paus.'));
  }
  function update(){
    if(destroyed)return;
    const api=owner();
    if(editor!==api){stop();off?.();editor=api;stamp='';catalog=null;mapGroup='';selected=null;restore.clear();off=api?.subscribe(render);}
    render();
  }
  update();
  return {update,select,destroy(){
    destroyed=true;off?.();stop();wrap.remove();
  }};
}
