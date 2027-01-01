// Trace only while the local DEV meter is active. Patch the Pixi instance
// for the synchronous draw, never the GPU device or a shared prototype.
// Stages may nest. A slow submit can include driver backpressure.
export function tracedRender(renderer,draw,mark,lens,view){
  if(!mark||!renderer.gpu?.device)return draw();
  const restore=[],prefix=lens?'lens':'map';
  function watch(owner,key,stage){
    const original=owner?.[key];
    if(typeof original!=='function')return;
    const own=Object.hasOwn(owner,key);
    function measured(...args){
      const start=mark();
      try{return original.apply(this,args);}
      finally{
        const end=mark(prefix+stage,start);
        if(stage==='Texture'&&mark.texture){
          try{
            const source=args[0];
            mark.texture(source,start,end,lens,false,source===renderer.material3d?.materialStoreBuffer?.texture?.source);
          }catch{/* Diagnostics cannot replace the original result or error. */}
        }
      }
    }
    try{owner[key]=measured;}catch{return;}
    restore.push(()=>{if(own)owner[key]=original;else delete owner[key];});
  }
  try{
    watch(renderer.renderTarget?.adaptor,'_buildDescriptor','Target');
    watch(renderer.texture,'_initSource','Texture');
    watch(view?._meshPipe,'update','Meshes');
    watch(view?._meshPipe,'draw','Pass');
    watch(renderer.pipeline,'_createPipeline','Pipeline');
    watch(renderer.pipeline,'_createModule','Shader');
    watch(renderer.buffer,'createGPUBuffer','Buffer');
    watch(renderer.encoder,'postrender','Submit');
    return draw();
  }finally{for(const undo of restore)undo();}
}
