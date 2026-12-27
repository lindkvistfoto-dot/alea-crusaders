// Both the embedded catalogue and the child window call this map-owned
// controller. No figure, room, credentials or gameplay command travels in
// DataTransfer. Only the original document has the matching one-use ticket.
const mime='application/x-alea-olympus';
export function createPlacement({viewport,resolve,begin,move,release,clear,changed}){
  let current,destroyed=false;
  const events=new AbortController();
  const on=(type,fn)=>viewport.addEventListener(type,fn,{capture:true,signal:events.signal});
  const point=e=>({clientX:e.clientX,clientY:e.clientY});
  function stop(){
    const t=current;
    if(!t)return;
    current=null;
    clear(t);
    changed();
  }
  function arm(spec,event){
    stop();
    const source=resolve(spec);
    if(destroyed||source?.revision==null)return false;
    const t=current={
      spec,source,
      valid:()=>current===t&&resolve(spec)?.revision===source.revision,
      cancel(){if(current===t)stop();},
      committing(){
        t.saving=true;
        changed();
      },
      complete(ok){
        if(current!==t)return;
        stop();
        if(ok&&spec.repeat&&spec.category==='monster')arm(spec);
      }
    };
    if(event){
      const data=event.dataTransfer;
      if(!data){stop();return false;}
      t.nonce=crypto.randomUUID();
      data.effectAllowed='copy';
      data.setData(mime,t.nonce);
      // A late dragend must not cancel an accepted drop or its next repeat.
      event.currentTarget.addEventListener('dragend',()=>{if(t.nonce)t.cancel();},{once:true});
    }else if(!begin(t,null)){stop();return false;}
    changed();
    return true;
  }
  function accept(e,at=point(e)){
    const t=current;
    if(!t?.nonce||!Array.from(e.dataTransfer?.types||[]).includes(mime))return;
    e.preventDefault();e.stopPropagation();
    if(!t.valid()){stop();return;}
    if(e.type==='drop'&&e.dataTransfer.getData(mime)!==t.nonce){stop();return;}
    e.dataTransfer.dropEffect='copy';
    if(!t.started){
      if(!begin(t,at)){stop();return;}
      t.started=true;
    }else move(t,at);
    if(e.type==='drop'&&current===t){
      t.nonce=null;t.released=true;
      release(t);
    }
  }
  on('dragover',accept);
  on('drop',accept);
  on('dragleave',e=>{
    if(current?.nonce&&current.started&&!viewport.contains(e.relatedTarget))move(current,{clientX:-1,clientY:-1});
  });
  // A second view of the same map supplies intrinsic pixels. Native drops
  // still need the one-use ticket. Clicks only consume a click-armed piece.
  function placeAt(x,y,event){
    const t=current;
    if(!t||t.saving||t.released||!Number.isFinite(x)||!Number.isFinite(y))return;
    const at={clientX:-1,clientY:-1,olympusMap:[x,y]};
    if(event)return accept(event,at);
    if(t.nonce)return;
    if(!t.valid()){stop();return;}
    move(t,at);
    if(t===current){t.released=true;release(t);}
  }
  return {arm,stop,placeAt,get current(){return current;},
    validate(){if(current&&!current.saving&&!current.valid())stop();},
    destroy(){destroyed=true;events.abort();stop();}};
}
