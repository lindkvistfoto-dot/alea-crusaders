// A retained, full-size GAIA SVG gets a content-box notification before
// paint. Avoid forcing the whole combat shell to lay out while its token
// and panel replacements are still being installed. Framing still reads
// the actual viewport on every new submission.
export function boardSize(onMismatch){
  let observer,svg,parent,width,height,pending;
  function clear(){
    observer?.disconnect();
    observer=svg=parent=width=height=pending=undefined;
  }
  function submitted(map,full){
    pending=undefined;
    if(svg===map&&full&&map.parentElement===parent)return;
    clear();
    const Observer=map.ownerDocument?.defaultView?.ResizeObserver;
    if(!full||!Observer)return;
    const current=new Observer(entries=>{
      if(observer!==current)return;
      for(const row of entries){
        if(row.target!==svg)continue;
        width=Math.round(row.contentRect.width);
        height=Math.round(row.contentRect.height);
        if(pending&&!matches(svg,pending)){
          pending=undefined;
          onMismatch();
          return;
        }
      }
    });
    observer=current;svg=map;parent=map.parentElement;
    observer.observe(svg);
  }
  function matches(map,cam){
    return map===svg&&parent===map.parentElement&&map.isConnected&&
      width>0&&height>0&&cam.cw===width&&cam.ch===height;
  }
  function accepts(map,cam){
    pending=undefined;
    if(svg&&(map!==svg||map.parentElement!==parent))clear();
    if(!cam)return true;
    if(!matches(map,cam))return map.clientWidth===cam.cw&&map.clientHeight===cam.ch;
    pending=cam;
    return true;
  }
  return {submitted,accepts,clear};
}
