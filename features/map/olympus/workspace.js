import {createDesks} from './desks.js';
import {panels,node,button,choose} from './panels.js';
import styles from './workspace.css?inline';

const labels={catalogue:'Placera figurer',roster:'På kartan',camera:'Kameravyer',manuscript:'Äventyrsbok'};
const ids=Object.keys(labels);
const windows=ids.map((_,i)=>i+2);
const locations=[[1,'På kartan'],...windows.map(n=>[n,'Fönster '+n])];
export function layoutFor(count){
  return Object.fromEntries(ids.map(id=>[id,count===1?1:count===3&&id==='manuscript'?3:2]));
}
export function readLayout(storage,key){
  const layout=layoutFor(1);
  try{
    const saved=JSON.parse(storage.getItem(key));
    if(saved?.desks===true)return {...layoutFor(3),desks:true};
    for(const id of ids)if(windows.includes(saved?.[id]))layout[id]=saved[id];
  }catch{}
  return layout;
}
function style(doc){
  const sheet=node(doc,'style',styles);
  doc.head.append(sheet);
  return sheet;
}
const isOpen=entry=>{
  try{return !entry.win.closed&&entry.win.document===entry.doc&&entry.root.isConnected;}
  catch{return false;}
};

// This is a set of views of one running game. Child windows have no router,
// auth client, subscriptions, renderer or listener for external commands.
export function createWorkspace({anchor,user,authorized,read,actions,onExit,control}){
  const doc=anchor.ownerDocument,win=doc.defaultView;
  const key='alea.dev.olympus.layout.v1.'+user;
  let storage;
  try{storage=win.localStorage;}catch{}
  let layout=readLayout(storage,key),destroyed=false,pending=false,watch;
  const children=new Map();
  const sheet=style(doc);
  const launcher=button(doc,'OLYMPUS',toggle,'Öppna spelledarens arbetsyta');
  launcher.className='ol-launch';launcher.setAttribute('aria-expanded','false');
  anchor.append(launcher);
  const main=createSurface(doc,1);
  main.root.hidden=true;
  doc.body.append(main.root);
  const settings=node(doc,'details',null,'ol-settings');
  const summary=node(doc,'summary','Anpassa arbetsytan');
  const presets=node(doc,'div',null,'ol-row');
  for(const n of (control?[1,2]:[1,2,3]))presets.append(button(doc,n===1?'En skärm':n+' skärmar',()=>setLayout(layoutFor(n))));
  const selectors=ids.map(id=>{
    const row=node(doc,'label',labels[id]);
    row.append(choose(doc,locations,layout[id],n=>setLayout({...layout,[id]:Number(n)}),'Placering för '+labels[id]));
    return row;
  });
  const targets=node(doc,'div',null,'ol-row');
  settings.append(summary,presets,...selectors,node(doc,'p','Öppna varje fönster och flytta det till valfri skärm. Fördelningen sparas i den här webbläsaren.'));
  const board=control&&createDesks({doc,allowed,announce,sync,
    source:()=>({control,read,actions}),
    select:()=>{settings.open=false;setLayout({...layoutFor(3),desks:true});},
    show:()=>{if(main.root.hidden&&!destroyed)toggle();},
    hide:()=>{if(!main.root.hidden&&!destroyed)toggle();}});
  if(board)main.grid.before(board.tray,board.bar);
  main.grid.before(settings,targets);
  const defaults={category:'monster',hidden:true,repeat:false,search:''},prefs={...defaults};
  win.addEventListener('pagehide',exit);
  arrange();

  function exit(){if(!destroyed)onExit();}
  function allowed(){
    if(destroyed)return false;
    if(authorized())return true;
    exit();return false;
  }
  function toggle(){
    if(!allowed())return;
    main.root.hidden=!main.root.hidden;
    launcher.setAttribute('aria-expanded',String(!main.root.hidden));
    if(!main.root.hidden){void board?.restore();sync();}
  }
  function announce(message){
    for(const surface of [main,...children.values()])surface.message.textContent=message;
  }
  function createSurface(d,n){
    const root=node(d,'section',null,'ol-work '+(n===1?'ol-dock':'ol-pop'));
    root.setAttribute('aria-label','OLYMPUS · Spelledare');
    const header=node(d,'header');
    const title=node(d,'strong','OLYMPUS');
    const context=node(d,'small');
    header.append(title,context,n===1?button(d,'Minimera',toggle):button(d,'Till kartfönstret',()=>dock(n),'Flytta tillbaka till kartfönstret'));
    const message=node(d,'div',null,'ol-message');
    message.setAttribute('role','status');
    const grid=node(d,'div',null,'ol-grid');
    root.append(header,message,grid);
    return {doc:d,win:d.defaultView,root,grid,context,message,n,modules:new Map()};
  }
  function dock(n){
    setLayout(Object.fromEntries(ids.map(id=>[id,layout[id]===n?1:layout[id]])));
  }
  function setLayout(next){
    if(!allowed())return;
    actions.stop();layout=next;
    try{storage.setItem(key,JSON.stringify(layout));announce('');}
    catch{announce('Fördelningen gäller bara tills du laddar om.');}
    arrange();
  }
  function forget(n){
    const entry=children.get(n);
    if(!entry)return;
    children.delete(n);
    entry.root.replaceChildren();
    if(isOpen(entry))entry.win.close();
    if(!children.size){win.clearInterval(watch);watch=null;}
  }
  function recover(n,entry){
    if(children.get(n)!==entry)return;
    forget(n);
    if(allowed()){
      actions.stop();
      arrange();
      main.root.hidden=false;launcher.setAttribute('aria-expanded','true');
      announce('Fönster '+n+' stängdes. Panelerna finns här.');
    }
  }
  function open(n){
    if(!allowed()||!Object.values(layout).includes(n))return;
    const existing=children.get(n);
    if(existing&&isOpen(existing)){existing.win.focus();return;}
    forget(n);
    // One explicit gesture per popup. Nothing is moved until we have a
    // usable same-origin document. A blocked window leaves every tool here.
    const child=win.open('','_blank','popup,width=760,height=820,resizable=yes,scrollbars=yes');
    if(!child){announce('Tillåt popupfönster eller använd panelerna här.');return;}
    const d=child.document;
    d.title='OLYMPUS · SL · '+n;d.documentElement.lang='sv';
    d.body.className='ol-page';style(d);
    const entry=createSurface(d,n);
    d.body.append(entry.root);children.set(n,entry);
    child.addEventListener('pagehide',()=>queueMicrotask(()=>recover(n,entry)),{once:true});
    child.addEventListener('keydown',e=>{if(e.key==='Escape'&&allowed())actions.stop();});
    watch??=win.setInterval(()=>{
      if(allowed())for(const [id,panel] of children)if(!isOpen(panel))recover(id,panel);
    },500);
    actions.stop();announce('');arrange();
  }
  function mount(surface,id){
    const {doc:d,modules,grid}=surface;
    const section=node(d,'details',null,'ol-module');
    section.open=true;
    const body=node(d,'div',null,'ol-body');
    section.append(node(d,'summary',labels[id]),body);
    grid.append(section);
    const api={prefs,sync};
    for(const [name,fn] of Object.entries(actions))api[name]=(...args)=>{
      if(!allowed()||!section.isConnected||modules.get(id)?.section!==section||
         (surface!==main&&(!isOpen(surface)||children.get(surface.n)!==surface)))return;
      const result=fn(...args);
      if(name==='camera'){
        announce(result?'Kameravy '+({save:'sparad',remove:'borttagen',restore:'visad'})[args[0]]+'.':'Kameravyn är inte tillgänglig.');
        sync();
      }
      return result;
    };
    modules.set(id,{section,update:panels[id](d,body,api)});
  }
  function arrange(){
    const three=!!(board&&layout.desks);
    board?.mode(three);
    for(const row of selectors)row.hidden=three;
    main.grid.hidden=three;
    if(three)main.context.textContent='';
    const used=three?[]:windows.filter(n=>Object.values(layout).includes(n));
    for(const n of children.keys())if(!used.includes(n))forget(n);
    selectors.forEach((row,i)=>row.querySelector('select').value=layout[ids[i]]);
    targets.replaceChildren(...used.map(n=>button(doc,(children.has(n)?'Visa':'Öppna')+' fönster '+n,()=>open(n))));
    for(const surface of [main,...children.values()]){
      for(const id of ids){
        const owner=three?null:children.get(layout[id])||main;
        const old=surface.modules.get(id);
        if(owner===surface){if(!old)mount(surface,id);}
        else if(old){old.section.remove();surface.modules.delete(id);}
      }
    }
    sync();
  }
  function sync(){
    if(!allowed())return;
    board?.sync();
    if(pending||!children.size&&(main.root.hidden||main.grid.hidden))return;
    pending=true;
    queueMicrotask(()=>{
      pending=false;
      if(!allowed())return;
      const data=read(prefs.category);
      for(const panel of [main,...children.values()]){
        if(panel===main?main.root.hidden:!isOpen(panel))continue;
        panel.context.textContent=data.context;
        for(const module of panel.modules.values())module.update(data);
      }
    });
  }
  const api={sync,
    suspend(){
      // No DOM, choices or callbacks from the outgoing map stay active.
      // Abort the transfer if setting up the replacement throws or yields.
      let waiting=true;board?.detach();
      for(const surface of [main,...children.values()]){
        surface.modules.clear();surface.grid.replaceChildren();
        surface.context.textContent=surface.message.textContent='';
      }
      Object.assign(prefs,defaults);
      queueMicrotask(()=>{if(waiting)api.destroy();});
      return binding=>{
        waiting=false;
        ({authorized,read,actions,onExit,control}=binding);
        board?.resume();
        if(allowed())arrange();
        return api;
      };
    },
    destroy(){
      if(destroyed)return;
      destroyed=true;board?.destroy();
      win.removeEventListener('pagehide',exit);
      for(const n of children.keys())forget(n);
      launcher.remove();main.root.remove();sheet.remove();
    }
  };
  return api;
}
