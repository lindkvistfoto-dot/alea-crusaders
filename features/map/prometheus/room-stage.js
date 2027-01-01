// One renderer per displayed room. Ownership switches synchronously between
// the adventure page and its same-origin combat frame. A separate board
// always gets its own renderer. No game state is stored in this session.
const create=options=>import('./pixi-scene.js').then(m=>m.createScene(options));

export function roomStage(open=create){
  let current;
  function retire(){
    const slot=current;
    if(!slot)return;
    current=null;
    slot.release?.();
    slot.controller.abort();
    slot.scene?.destroy();
  }
  async function acquire({backend,profile,signal,lost,getTextureMark}){
    signal.throwIfAborted();
    const settings=JSON.stringify(profile);
    // A previous WebGPU attempt may already have selected the GL renderer.
    // Reuse it instead of probing again on each adventure/combat switch.
    if(backend==='webgpu'&&current?.key==='webgl/'+settings&&current.scene)backend='webgl';
    const key=backend+'/'+settings;
    if(current&&current.key!==key)retire();
    if(!current){
      const controller=new AbortController();
      const slot=current={key,controller};
      const fail=error=>{
        if(slot!==current)return;
        const notify=slot.lost;
        retire();
        notify?.(error);
      };
      // Borrowed renderers outlive their combat frame. Resolve the current
      // owner's clock at upload time, without retaining its old meter.
      slot.ready=Promise.resolve().then(()=>open({backend,profile,signal:controller.signal,lost:fail,
        getTextureMark:()=>slot.getTextureMark?.()})).then(scene=>{
        if(slot!==current){scene.destroy();throw new DOMException('Room changed','AbortError');}
        slot.scene=scene;
        return scene;
      },error=>{if(slot===current)retire();throw error;});
    }
    const slot=current;
    slot.release?.();
    function release(){
      if(slot.release!==release)return;
      signal.removeEventListener('abort',release);
      slot.release=slot.lost=slot.getTextureMark=null;
      slot.scene?.canvas.remove();
      slot.scene?.empty();
    }
    slot.lost=lost;slot.release=release;slot.getTextureMark=getTextureMark;
    signal.addEventListener('abort',release,{once:true});
    const scene=await slot.ready;
    if(slot.release!==release)throw new DOMException('Owner changed','AbortError');
    return {...scene,destroy:release,
      // An expired lease cannot poll the new owner's fence or replace its
      // WebGPU completion observer. Let draw() return the usual empty result.
      canDraw:scene.canDraw?onOpen=>slot.release!==release||scene.canDraw(onOpen):undefined,
      draw(items,rect,sample){
        if(slot.release!==release)return [];
        return scene.draw(items,rect,sample);
      },
      empty(){if(slot.release===release)scene.empty();}
    };
  }
  return {acquire,dispose:retire};
}

// A first visit should not lock the page behind a software-rendered Film
// frame. Respect saved and manual choices on every device.
export const autoRoom=(scene,menu)=>!scene.software||menu.explicit!==false;

export const hasRoom=room=>!!(room?.village?.cells?.length||room?.walls?.length||room?.doors?.length||room?.props?.length);
