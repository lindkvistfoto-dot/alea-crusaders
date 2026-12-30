import {place,popupFeatures} from './screens.js';

// The opener owns the game. Keep one board document, even across a direct
// map handoff, but revoke its controllers before binding a different map.
export function createControlHost({doc,allowed,source,announce,sync,onClose,book=false,onReady}){
  const host=doc.defaultView;
  const title=book?'OLYMPUS · Vänster · Äventyrsbok':'OLYMPUS · SL-kontrollbord';
  let entry,api,generation=0,queued=false,watch;
  function connected(){
    try{return !!entry&&!entry.win.closed&&entry.win.document===entry.doc&&entry.root.isConnected&&
      (!entry.frame||entry.frame.isConnected);}
    catch{return false;}
  }
  function detach(){
    generation++;
    const old=api;api=null;
    old?.destroy();
    entry?.root.replaceChildren();
  }
  function destroy(){
    host.clearInterval(watch);
    const old=entry,live=connected();
    detach();entry=null;
    if(!old)return;
    if(old.frame)old.frame.remove();
    else if(live)old.win.close();
  }
  function close(){
    if(!entry)return;
    destroy();
    if(allowed())onClose();
  }
  async function resume(){
    if(!connected())return;
    const token=++generation,el=entry.root;
    const live=()=>generation===token&&connected()&&allowed();
    el.textContent='Öppnar OLYMPUS …';
    try{
      const mount=book?(await import('./book.js')).mountBook:(await import('./control.js')).mountControl;
      if(!live())return;
      el.replaceChildren();
      api=mount(el,{...source(),live,sync,
        returnToMap(){if(live()){if(entry.frame)close();host.focus();}},close:()=>{if(live())close();}});
      onReady?.();
    }catch(error){
      if(!live())return;
      console.error('OLYMPUS',error);
      el.textContent=title+' kunde inte öppnas. ';
      const exit=el.ownerDocument.createElement('button');
      exit.textContent='Tillbaka till kartan';exit.onclick=()=>{if(live())close();};el.append(exit);
    }
  }
  function position(screen){
    if(connected()&&!entry.frame)place(entry.win,screen);
  }
  function open(inline,side=false,screen){
    if(connected()&&!!entry.frame===inline){position(screen);entry.win.focus();return true;}
    let win,frame;
    if(!inline){
      try{win=host.open('','_blank',popupFeatures(screen,book));}catch{}
      if(!win&&side){
        announce('Tillåt popupfönster för webbplatsen och försök igen. Du kan också använda kontrollbordet på kartskärmen.');
        return false;
      }
    }
    if(!win){
      frame=doc.createElement('iframe');frame.title=title;
      frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;background:#101718;z-index:10100;border:0';
      doc.body.append(frame);win=frame.contentWindow;
    }
    if(!win){frame?.remove();announce('Kunde inte öppna SL-kontrollbordet.');return false;}
    destroy();
    const d=win.document,root=d.createElement('main');
    d.documentElement.lang='sv';d.title=side&&!book?'OLYMPUS · Höger · SL-kontrollbord':title;
    d.body.append(root);
    const current=entry={root,frame,win,doc:d};
    win.addEventListener('pagehide',()=>queueMicrotask(()=>{if(entry===current)close();}),{once:true});
    watch=host.setInterval(()=>{
      if(!allowed())return;
      if(!connected())close();
      else api?.check();
    },700);
    position(screen);
    void resume();
    return true;
  }
  function refresh(){
    if(!api||queued)return;
    queued=true;
    queueMicrotask(()=>{queued=false;if(connected()&&allowed())api?.update();});
  }
  return {open,detach,resume,destroy,sync:refresh,position,popup:()=>connected()&&!entry.frame,ready:()=>!!api&&connected()};
}
