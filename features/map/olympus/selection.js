// Local GM selection. Always pick in the current document's client space:
// the same code works in the map window and in the embedded combat frame.
const controls='button,input,textarea,select,a,[contenteditable],[role="button"],[role="textbox"],[role="slider"],[data-secret-eye],[data-handle],[data-object-hit]';
const projected=':scope > [data-prometheus-body],:scope > polygon[aria-hidden="true"][fill="transparent"]';
const marker='data-olympus-selected';
const idOf=token=>token.dataset.figureId||token.dataset.tokenId;
const stop=e=>{e.preventDefault();e.stopImmediatePropagation();};
const centre=el=>{
  const {left,top,width,height}=el.getBoundingClientRect();
  return {x:left+width/2,y:top+height/2};
};
const rect=(a,b)=>({left:Math.min(a.x,b.x),top:Math.min(a.y,b.y),
  width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)});

export function createSelection({host,surface,active,tokenSelector,onChange}){
  const doc=host.ownerDocument,win=doc.defaultView;
  const map=()=>typeof surface==='function'?surface():surface;
  const controller=new win.AbortController();
  const on=(type,fn)=>win.addEventListener(type,fn,{capture:true,signal:controller.signal});
  const box=doc.createElement('div'),style=doc.createElement('style');
  box.setAttribute('aria-hidden','true');
  box.style.cssText='position:fixed;pointer-events:none;z-index:10004;box-sizing:border-box;border:1px solid #ffe6a5;background:#60d7cd24;box-shadow:0 0 0 1px #241912aa,inset 0 0 8px #80f5dd44';
  // Never insert children in the SVG. PROMETHEUS owns the hit shapes and
  // tracks changes to the number and order of each token's children.
  style.textContent=`
    [data-olympus-selected] > :is([data-face],[data-icarus]) {
      filter:drop-shadow(0 0 2px #162323) drop-shadow(0 0 4px #7fffd9);
    }
    [data-olympus-selected] .adventure-overview-ring,
    [data-olympus-selected] > polygon[aria-hidden="true"][fill="transparent"] {
      stroke:#8affda!important;stroke-opacity:1!important;stroke-width:2.5!important;
      stroke-linejoin:round;vector-effect:non-scaling-stroke;
    }`;
  doc.head.append(style);

  let selected=new Map(),gesture,suppress;
  const ids=()=>[...selected.keys()];
  const observer=new win.MutationObserver(records=>{
    // Hover hints, lights and animation nodes change every frame. Reconcile
    // only when a marked token leaves the map or changes identity/visibility.
    if(records.some(r=>r.type==='attributes')||
       [...selected.values()].some(token=>!host.contains(token)))refresh();
  });
  function visible(token){
    if(!idOf(token)||token.closest('[hidden],[inert]')||!token.getClientRects().length)return false;
    if(token.checkVisibility?.({opacityProperty:true,visibilityProperty:true})===false)return false;
    const css=win.getComputedStyle(token);
    return css.visibility==='visible'&&css.opacity!=='0'&&css.pointerEvents!=='none';
  }
  function commit(next){
    const changed=selected.size!==next.size||ids().some(id=>!next.has(id));
    for(const [id,el] of selected)if(next.get(id)!==el)el.removeAttribute(marker);
    for(const [id,el] of next)if(selected.get(id)!==el)el.setAttribute(marker,'');
    if(!next.size)observer.disconnect();
    else if(!selected.size)observer.observe(host,{subtree:true,childList:true,attributes:true,
      attributeFilter:['data-token-id','data-figure-id','hidden','visibility']});
    selected=next;
    if(changed)onChange(ids());
  }
  function refresh(){
    if(!selected.size)return;
    const current=map(),next=new Map();
    if(current&&host.contains(current)){
      const byId=new Map([...current.querySelectorAll(tokenSelector)].map(el=>[idOf(el),el]));
      for(const id of ids()){
        const el=byId.get(id);
        if(el&&visible(el))next.set(id,el);
      }
    }
    commit(next);
  }
  // The actual projected silhouette can be far from the original SVG
  // artwork. Ignore stale transparent artwork outside that silhouette.
  function tokenAt(svg,{x,y}){
    const stack=doc.elementsFromPoint(x,y);
    let nearest,best=Infinity;
    for(const node of stack){
      const token=node.closest(tokenSelector);
      if(!token||!svg.contains(token)||!visible(token))continue;
      const body=token.querySelector(projected);
      if(body&&node!==body)continue;
      const circle=token.querySelector('.adventure-overview-hit');
      if(!circle)return nearest||token;
      const p=centre(circle),distance=Math.hypot(p.x-x,p.y-y);
      if(distance<best){nearest=token;best=distance;}
    }
    return nearest;
  }
  function inBox(svg,bounds){
    const next=new Map(selected);
    for(const el of svg.querySelectorAll(tokenSelector)){
      if(!visible(el)||next.has(idOf(el)))continue;
      const body=el.querySelector(projected);
      const target=body||el.querySelector('.adventure-overview-hit,:scope > rect,:scope > [data-icarus]')||el;
      const {x,y}=centre(target);
      if(x<bounds.left||x>bounds.left+bounds.width||y<bounds.top||y>bounds.top+bounds.height)continue;
      // Respect the current SVG clip and any off-screen portions of the map.
      if(doc.elementsFromPoint(x,y).some(node=>body?node===body:el.contains(node)))
        next.set(idOf(el),el);
    }
    return next;
  }

  function cancel(){
    const id=gesture?.id;
    gesture=null;
    box.remove();
    if(id!=null&&host.hasPointerCapture(id))host.releasePointerCapture(id);
  }
  function clear(){cancel();commit(new Map());}
  const ready=()=>!doc.hidden&&host.isConnected&&active()&&
    ![...doc.querySelectorAll('dialog[open],[aria-modal="true"]:not([hidden],.hidden)')]
      .some(el=>el.getClientRects().length);
  // Capture before the exploration document's hold-to-lift handler.
  on('pointerdown',e=>{
    if(e.pointerType!=='mouse'||!e.isPrimary)return;
    suppress=null;
    if(e.defaultPrevented||e.button!==0||!e.shiftKey||e.altKey||e.ctrlKey||e.metaKey||
       !host.contains(e.target)||e.target.closest(controls)||!ready())return;
    const svg=map();
    // Exploration ground is a sibling of the pointer-transparent figure layer.
    if(!svg||!host.contains(svg)||!svg.getClientRects().length||
       (!svg.contains(e.target)&&!svg.classList.contains('adventure-figure-layer')))return;
    const start={x:e.clientX,y:e.clientY},token=tokenAt(svg,start);
    stop(e);
    gesture={id:e.pointerId,svg,start,token};
    suppress=e.pointerId;
    host.setPointerCapture(e.pointerId);
  });
  function track(e){
    const g=gesture;
    if(!g&&e.type==='pointerup'&&e.pointerId===suppress&&host.contains(e.target))return stop(e);
    if(!g||e.pointerId!==g.id)return;
    stop(e);
    if(!ready()||g.svg!==map())return cancel();
    const end={x:e.clientX,y:e.clientY};
    g.moved ||= Math.hypot(end.x-g.start.x,end.y-g.start.y)>4;
    const bounds=rect(g.start,end);
    if(e.type==='pointermove'){
      if(g.moved&&!g.token){
        if(!box.isConnected)doc.body.append(box);
        for(const [key,value] of Object.entries(bounds))box.style[key]=value+'px';
      }
      return;
    }
    cancel();
    if(g.moved){
      if(!g.token)commit(inBox(g.svg,bounds));
    }else if(!g.token)clear();
    else if(tokenAt(g.svg,end)===g.token){
      const next=new Map(selected),id=idOf(g.token);
      if(!next.delete(id))next.set(id,g.token);
      commit(next);
    }
  }
  on('pointermove',track);
  on('pointerup',track);
  on('pointercancel',e=>{if(gesture?.id===e.pointerId)cancel();});
  on('lostpointercapture',e=>{if(gesture?.id===e.pointerId&&e.target===host)cancel();});
  on('blur',e=>{if(e.target===win)cancel();});
  on('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||(!gesture&&!selected.size)||
       e.target.closest?.(controls)||!ready())return;
    stop(e);
    if(gesture)cancel();else clear();
  });
  // A cancelled pointerdown can still generate a native click on release.
  for(const name of ['click','dblclick'])on(name,e=>{
    if(suppress!=null&&e.detail&&e.button===0&&host.contains(e.target)&&
      (e.pointerId==null||suppress===e.pointerId))stop(e);
  });
  return {ids,refresh,clear,destroy(){controller.abort();clear();style.remove();}};
}
