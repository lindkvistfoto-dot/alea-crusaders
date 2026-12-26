import {decodeMaxPart} from './max-decode.js';

// One worker per loading actor. Its only persistent state identifies layouts
// whose index buffer was already sent to that actor's rendering context.
const layouts=new Set();
self.onmessage=({data:{bytes,hair,model}})=>{
  try{
    const part=decodeMaxPart(bytes,hair,layouts,model);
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
