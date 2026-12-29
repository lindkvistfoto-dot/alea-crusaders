import {decodeMaxPart} from './max-decode.js';
import {curveLevels,windEnvelope} from './max-hair-curves.js';

// One worker per loading actor. Keep a single strip's sway envelope
// between packets. The actual controls are transferred to Pixi as before.
let wind;
const layouts=new Set();
self.onmessage=({data:{bytes,hair,model,curveLens}})=>{
  try{
    const part=decodeMaxPart(bytes,hair,layouts,model);
    if(curveLens&&hair){
      if(part.motion)wind=windEnvelope(part.motion);
      else{
        part.curveLevels=curveLevels(part,wind);
        wind=null;
      }
    }
    const transfer=new Set();
    function collect(value){
      if(ArrayBuffer.isView(value))transfer.add(value.buffer);
      else if(value&&typeof value==='object')for(const v of Object.values(value))collect(v);
    }
    collect(part);
    self.postMessage({part},[...transfer]);
  }catch(error){
    self.postMessage({error:error.message||'Astrid MAX'});
  }
};
