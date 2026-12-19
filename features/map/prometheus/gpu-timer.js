// Worker-local WebGL2 elapsed time. One outstanding query per GL context,
// inspected only on later draws. Transfer and CPU timings stay separate.
export function bitmapRenderer(gl,canvas,render){
  let ext,query,epoch;
  function discard(){
    const old=query;query=null;
    if(old)try{gl.deleteQuery(old);}catch{/* Context already lost. */}
  }
  function begin(token,marker){
    if(!token){discard();return false;}
    const timing=marker.timing={supported:false};
    try{
      if(ext===undefined)ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
      if(!ext)return false;
      timing.supported=true;
      if(epoch!==token){discard();epoch=token;}
      const ready=query&&gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE);
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)){discard();return false;}
      if(query&&!ready)return false;
      if(ready){
        const ns=gl.getQueryParameter(query,gl.QUERY_RESULT);
        discard();
        if(Number.isFinite(ns)&&ns>=0)timing.ms=ns/1e6;
      }
      query=gl.createQuery();
      if(!query)return false;
      gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
      return true;
    }catch{
      discard();ext=null;timing.supported=false;return false;
    }
  }
  return (frame,marker={})=>{
    const measuring=begin(frame.measure,marker);
    try{
      render(frame,marker);
    }finally{
      if(measuring){
        try{gl.endQuery(ext.TIME_ELAPSED_EXT);}
        catch{discard();ext=null;marker.timing.supported=false;}
      }
    }
    return canvas.transferToImageBitmap();
  };
}
