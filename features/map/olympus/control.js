import {button,node,panels} from './panels.js';
import {mountActions} from './control-actions.js';
import {mountMap} from './control-map.js';
import {mountRoster} from './roster.js';
import {mountObjects} from './objects.js';
import {mountMedia} from './media.js';
import {mountEvents} from './moirai.js';
import styles from './control.css?inline';

export function mountControl(root,ctx){
  const doc=root.ownerDocument,win=doc.defaultView;
  const {live,control,actions,read,sync}=ctx;
  const {v,placement}=control;
  let board,objects,roster,player,marker,timeout,check,session=v.session;
  const sheets=[],modules=[];
  const box=(name,tag='section')=>node(doc,tag,null,'oc-'+name);
  const css=text=>{const el=node(doc,'style',text);sheets.push(el);doc.head.append(el);};
  css(styles);
  const header=box('header','header'),strip=box('strip'),layout=box('layout','div');
  const brand=box('brand','div');
  brand.append(node(doc,'span','OLYMPUS'),node(doc,'small','SL · Kontrollbord'));
  header.append(brand);
  const left=box('left oc-panel'),center=box('center'),right=box('right');
  const map=box('map oc-panel'),media=box('media oc-panel'),items=box('items oc-panel');
  const tools=box('tools oc-panel'),nav=box('bar'),camera=box('views'),book=box('book');
  const toast=box('toast','output');toast.setAttribute('role','status');toast.hidden=true;
  const events=box('events');
  tools.append(nav,events,book);center.append(map,media);right.append(items,tools);
  layout.append(left,center,right);root.className='oc';root.append(header,strip,layout,toast);
  function notify(message){
    if(!live()||!message)return;
    toast.textContent=message;toast.hidden=false;
    win.clearTimeout(timeout);timeout=win.setTimeout(()=>toast.hidden=true,5500);
  }
  const ui={
    css,notify,showMap:ctx.returnToMap,current:()=>live()?v:null,refresh:()=>{if(live())sync();},
    select:id=>{if(live())actions.focus(id);},
    arm:(spec,event)=>live()&&!marker&&actions.arm(spec,event),
    stop:()=>{if(live()&&!placement.current?.saving)actions.stop();},
    battle:()=>live()?control.battle():null,
    blocked:()=>live()?control.blocked():'Kartfönstret har stängts.',
    mutateFigure:(id,action)=>live()&&control.mutateFigure(id,action),
    armObject(fn){
      if(fn&&(!live()||placement.current||v.encounter||v.pausedEncounter))return false;
      marker=fn;ui.refresh();return true;
    },
    onObject:()=>!!marker,
    objects:rows=>{if(live())board?.markers(rows);},
    flashObject:id=>{if(live())board?.flash(id);}
  };
  function tab(showBook){
    events.hidden=showBook;book.hidden=!showBook;
    eventTab.setAttribute('aria-pressed',String(!showBook));notes.setAttribute('aria-pressed',String(showBook));
  }
  const eventTab=button(doc,'Händelser',()=>tab(false)),notes=button(doc,'SL-bok',()=>tab(true));
  nav.append(eventTab,notes,node(doc,'small','MOIRAI'));tab(false);
  const eventPanel=mountEvents(events,v,ui);
  function openCamera(show){
    camera.hidden=!show;views.setAttribute('aria-expanded',String(show));
    if(show)camera.querySelector('input')?.focus();
  }
  const views=button(doc,'Kameravyer',()=>openCamera(camera.hidden),'Spara eller visa en kameravy på huvudkartan');
  camera.id='oc-camera';views.setAttribute('aria-controls',camera.id);
  camera.append(node(doc,'strong','Kameravyer · huvudkartan'));
  openCamera(false);
  function outside(e){
    if(!camera.hidden&&!camera.contains(e.target)&&!views.contains(e.target))openCamera(false);
  }
  const updateViews=panels.camera(doc,camera,{camera:(method,slot,name)=>{
    if(!live())return;
    const ok=actions.camera(method,slot,name);
    if(ok&&method==='restore'){openCamera(false);views.focus();}
    notify(ok?'Kameravy '+({save:'sparad',remove:'borttagen',restore:'visad'})[method]+'.':'Kameravyn är inte tillgänglig.');
    sync();
  }});
  const updateBook=panels.manuscript(doc,book);
  function key(e){
    if(e.key==='Escape'&&!doc.querySelector('dialog[open]')){
      if(!camera.hidden){openCamera(false);views.focus();return;}
      if(marker)v.objects?.olympus?.stop();else ui.stop();
    }
  }
  function update(){
    if(!live())return;
    if(v.session!==session){session=v.session;marker=null;}
    const data=read('monster');
    check();updateViews(data);
    const separate=!!ctx.bookOpen?.();
    if(separate&&!notes.hidden)tab(false);
    notes.hidden=separate;
    if(!separate)updateBook(data);
    // Keep an existing private playlist accessible even if a GM opens
    // the book in mid-session. The tactical map uses the remaining space.
    media.hidden=separate&&!player.hasPrivateFiles();
    center.classList.toggle('oc-expanded',media.hidden);
    for(const module of modules)module.update(v);
    board.update(data);
  }
  function destroy(){
    win.clearTimeout(timeout);win.removeEventListener('keydown',key);
    doc.removeEventListener('pointerdown',outside);doc.removeEventListener('focusin',outside);
    eventPanel.destroy();
    for(const module of modules)module.destroy();
    board?.destroy();
    if(!placement.current?.saving)actions.stop();
    for(const sheet of sheets)sheet.remove();
    root.replaceChildren();
  }
  try{
    const checkActions=mountActions(header,strip,ctx,ui);
    check=()=>{checkActions();eventPanel.update();};
    board=mountMap(map,ctx,ui,id=>{roster.select(id);ui.select(id);},id=>objects.select(id),(...args)=>marker?.(...args),views);
    map.append(camera);
    doc.addEventListener('pointerdown',outside);doc.addEventListener('focusin',outside);
    modules.push(roster=mountRoster(left,v,ui));
    modules.push(objects=mountObjects(items,v,ui));
    modules.push(player=mountMedia(media,v,ui));
    win.addEventListener('keydown',key);
    update();
    return {update,check,destroy};
  }catch(error){destroy();throw error;}
}
