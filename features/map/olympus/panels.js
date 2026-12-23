// Create nodes in their destination document. User-authored labels and
// manuscript text are always text, including in the auxiliary windows.
export function node(doc,tag,text,cls){
  const el=doc.createElement(tag);
  if(text!=null)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
export function button(doc,text,run,title){
  const el=node(doc,'button',text);
  el.type='button';el.onclick=run;
  if(title)el.title=title;
  return el;
}
export function choose(doc,options,value,run,label){
  const input=node(doc,'select');
  for(const [key,text] of options){
    const option=node(doc,'option',text);
    option.value=key;input.append(option);
  }
  input.value=value;input.setAttribute('aria-label',label);
  input.onchange=()=>run(input.value);
  return input;
}
function checkbox(doc,text,checked,run){
  const label=node(doc,'label'),input=node(doc,'input');
  input.type='checkbox';input.checked=checked;
  input.onchange=()=>run(input.checked);
  label.append(input,text);
  return label;
}
function catalogue(doc,body,api){
  const prefs=api.prefs;
  const options=node(doc,'div',null,'ol-row');
  const list=node(doc,'div',null,'ol-list');
  const state=node(doc,'p');
  state.setAttribute('role','status');
  const cancel=button(doc,'Avbryt',api.stop);
  const search=node(doc,'input');
  search.type='search';search.placeholder='Sök figur';search.value=prefs.search;
  search.setAttribute('aria-label','Sök figur');
  const change=(key,value)=>{api.stop();prefs[key]=value;api.sync();};
  const category=choose(doc,[['monster','Fiender'],['npc','SLP'],['character','Rollpersoner']],
    prefs.category,value=>{search.value=prefs.search='';change('category',value);},'Figurtyp');
  const hidden=checkbox(doc,'Dold för spelarna',prefs.hidden,v=>change('hidden',v));
  const repeat=checkbox(doc,'Placera flera',prefs.repeat,v=>change('repeat',v));
  options.classList.add('ol-filter');
  options.append(category,search,hidden,repeat);
  search.oninput=()=>{prefs.search=search.value;api.sync();};
  body.append(options,state,cancel,list);
  let previous;
  return data=>{
    const {armed,blocked,choices}=data;
    hidden.hidden=prefs.category==='character';
    repeat.hidden=prefs.category!=='monster';
    state.textContent=armed||blocked||'Klicka och välj en hex, eller dra till kartan.';
    cancel.hidden=!armed;
    // Keep the source node attached for the entire browser drag gesture.
    const signature=JSON.stringify([choices,blocked,prefs.category,prefs.search]);
    if(previous===signature||data.dragging)return;
    previous=signature;
    list.replaceChildren();
    const filter=prefs.search.trim().toLocaleLowerCase('sv');
    for(const {id,name} of choices){
      if(!name.toLocaleLowerCase('sv').includes(filter))continue;
      const start=e=>api.arm({id,category:prefs.category,hidden:prefs.hidden,repeat:prefs.repeat},e);
      const item=button(doc,name,()=>start(),'Klicka för att placera eller dra till en hex');
      item.setAttribute('aria-label',name);
      item.disabled=!!blocked;
      item.draggable=!blocked;
      item.ondragstart=e=>{if(!start(e))e.preventDefault();};
      list.append(item);
    }
    if(!list.children.length)list.append(node(doc,'p',filter?'Inga träffar.':'Inga figurer i denna kategori.'));
  };
}
function roster(doc,body,api){
  const turn=node(doc,'strong');
  const list=node(doc,'div',null,'ol-list');
  const clear=button(doc,'Rensa markering',api.clear);
  body.append(turn,node(doc,'p','Klicka för att centrera. Shift + klick eller dra en ram med Shift för att välja flera.'),clear,list);
  let previous;
  return data=>{
    const signature=JSON.stringify([data.turn,data.rows,data.selected]);
    if(previous===signature)return;
    previous=signature;
    turn.textContent=data.turn;
    clear.hidden=!data.selected.length;
    clear.textContent='Rensa markering ('+data.selected.length+')';
    list.replaceChildren();
    for(const row of data.rows){
      const item=button(doc,row.name,()=>api.focus(row.id),'Centrera på kartan');
      item.classList.toggle('ol-selected',data.selected.includes(row.id));
      if(row.active)item.classList.add('ol-active');
      if(row.detail)item.append(node(doc,'small',row.detail));
      list.append(item);
    }
    if(!data.rows.length)list.append(node(doc,'p','Inga figurer att visa.'));
  };
}
function manuscript(doc,body){
  let previous;
  return ({room})=>{
    const signature=JSON.stringify(room);
    if(signature===previous)return;
    previous=signature;
    body.replaceChildren();
    if(!room){body.append(node(doc,'p','Välj ett rum på kartan för att läsa SL-texten.'));return;}
    body.append(node(doc,'strong',room.title));
    for(const {title,text} of room.sections)body.append(node(doc,'h4',title),node(doc,'div',text,'ol-text'));
    if(!room.sections.length)body.append(node(doc,'p','Rummet saknar anteckningar.'));
  };
}
function camera(doc,body,api){
  const rows=[1,2,3,4].map(slot=>{
    const row=node(doc,'div',null,'ol-row');
    const name=node(doc,'input');
    name.type='text';name.maxLength=40;name.placeholder='Vy '+slot;
    name.setAttribute('aria-label','Namn på vy '+slot);
    const recall=button(doc,'Visa',()=>api.camera('restore',slot));
    const save=button(doc,'Spara',()=>api.camera('save',slot,name.value),'Spara nuvarande kameravy');
    const remove=button(doc,'×',()=>api.camera('remove',slot),'Ta bort vy '+slot);
    remove.setAttribute('aria-label','Ta bort vy '+slot);
    row.append(name,save,recall,remove);body.append(row);
    let last;
    return (value,map)=>{
      const key=JSON.stringify([map,value]);
      if(last!==key){name.value=value||'';last=key;}
      recall.disabled=remove.disabled=!value;
    };
  });
  return data=>rows.forEach((update,index)=>update(data.slots[index],data.map));
}
export const panels={catalogue,roster,camera,manuscript};
