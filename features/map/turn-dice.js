// The panel is rebuilt independently of the dice layer. Keep a turn's
// resolved faces only in this viewer's DOM, never in the campaign snapshot.
export function diceTurn(clear){
  let key;
  return fight=>{
    // During a background read the current fight is briefly undefined.
    if(!fight)return;
    const next=fight.status==='completed'?null:
      JSON.stringify([fight.id,fight.round_number,fight.active_actor_id]);
    if(key!==undefined&&next!==key)clear();
    key=next;
  };
}

function part(name,text){
  const node=document.createElement('span');
  node.className=name;
  if(text!=null)node.textContent=text;
  return node;
}

function readout(label,values,faces,groups){
  if(faces.length===1){
    const [sides,value]=faces[0];
    values.append(part('turn-die-type','T'+sides+' · '),part('turn-value',String(value)));
    return;
  }
  let offset=0;
  if(groups?.some(g=>g.kind==='bonus')){
    for(const group of groups){
      const rolls=faces.slice(offset,offset+group.qty).map(f=>f[1]);
      offset+=group.qty;
      values.append(part('turn-group',(group.kind==='bonus'?'SB ':'')+rolls.join(' + ')));
    }
  }else if(faces.length<=6){
    values.append(part('turn-group',faces.map(f=>f[1]).join(' + ')));
  }
  values.append(part('turn-value',(values.firstChild?' = ':'Summa ')+faces.reduce((sum,f)=>sum+f[1],0)));
  label.title=faces.map(([s,v])=>'T'+s+' = '+v).join(' · ');
}

// One throw can contain several dice. Keep the confirmed values legible
// even while the 3D assets load, on context loss and with reduced motion.
export function turnDice(layer,reduced,presented,replay){
  let tray,current,timer,frame,watch;
  const landed=new Set();
  function dismiss(){
    clearTimeout(timer);
    current?.release?.();
    if(current?.rolling)current.item.remove();
    current=null;
  }
  function clear(){
    dismiss();
    landed.clear();
    watch?.disconnect();watch=null;
    tray?.remove();
    tray=null;
    if(frame!=null)cancelAnimationFrame(frame);
    frame=null;
    presented?.(null);
  }
  function reveal(){
    if(frame!=null)return;
    frame=requestAnimationFrame(()=>{
      frame=null;
      if(!tray)return;
      // Do not steal map clicks or touches when all results fit.
      const overflow=tray.scrollHeight>tray.clientHeight+1;
      tray.classList.toggle('turn-overflow',overflow);
      tray.tabIndex=overflow?0:-1;
      if(overflow)tray.scrollTop=tray.scrollHeight;
    });
  }
  function outcomeFor(record,d,text){
    if(d.outcome)record.label.setAttribute('data-outcome',d.outcome);
    record.outcome.textContent=text||'';
  }
  function show(event,style,target,outcome){
    const {actor,data:d}=event;
    if(d.stage==='outcome'){
      if(!current||current.rolling||!outcome||current.actor!==actor||
         current.target!==(event.target??null)||current.kind!==d.kind||
         current.confirmation!==!!d.confirmation)return false;
      outcomeFor(current,d,outcome);
      reveal();
      return true;
    }
    dismiss();
    if(!tray){
      tray=document.createElement('div');
      tray.className='combat-turn-dice';
      tray.setAttribute('role','log');
      tray.setAttribute('aria-label','Tärningar den här turen');
      layer.append(tray);
      if(typeof ResizeObserver==='function'){
        watch=new ResizeObserver(reveal);
        watch.observe(tray);
      }
    }
    const rolling=d.stage==='rolling';
    const item=part('combat-turn-roll'+(rolling?' turn-rolling':''));
    const faces=part('combat-replay-dice');
    const label=part('combat-roll-plaque plate-'+style.tone);
    const title=part('turn-purpose',style.label);
    const values=part('turn-values');
    const result=part('turn-outcome');
    const name=style.name||'';
    const who=name+(target?' → '+target.name_snapshot:'');
    title.title=who;
    title.setAttribute('aria-label',who+' · '+style.label);
    label.append(title,values,result);
    const record=current={actor,target:event.target??null,kind:d.kind,confirmation:!!d.confirmation,
      item,label,outcome:result,rolling};
    if(rolling){
      item.setAttribute('aria-hidden','true');
      values.textContent='Rullar…';
    }else{
      const history=part('turn-roller',name);
      history.title=who;
      label.prepend(history);
      readout(label,values,d.faces,style.groups);
      outcomeFor(record,d,event.localDetail||outcome);
      landed.add(record);
    }
    const fallback=part('turn-fallback');
    fallback.style.setProperty('--die-colour',style.themeColor);
    fallback.setAttribute('aria-hidden','true');
    for(const [sides,value] of rolling?[[0,0]]:d.faces){
      const die=part('turn-face',value?String(value):'◆');
      if(sides)die.append(part('turn-die-type','T'+sides));
      fallback.append(die);
    }
    faces.append(fallback);
    item.append(faces,label);
    tray.append(item);
    try{record.release=replay(faces,event,style,reduced);}catch{ /* Keep the fallback faces. */ }
    // A camera cue is temporary, the dice remain until the turn changes.
    timer=setTimeout(()=>{
      if(current!==record)return;
      if(rolling){dismiss();if(!landed.size)return clear();}
      presented?.(null);
    },rolling?12000:3000);
    reveal();
    presented?.(event,label);
    return true;
  }
  function restrict(actors){
    const allowed=e=>actors.has(e.actor)&&(!e.target||actors.has(e.target));
    const hidden=current&&!allowed(current);
    if(hidden)dismiss();
    for(const record of landed)if(!allowed(record)){
      record.item.remove();
      landed.delete(record);reveal();
    }
    if(tray&&!current&&!landed.size)clear();
    else if(hidden)presented?.(null);
  }
  return {show,clear,restrict};
}
