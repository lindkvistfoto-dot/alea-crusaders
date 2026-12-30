import {decodeElement} from './element-data.js';
import {elementMantle} from './element-max.js';

self.onmessage=({data:{bytes,elementMax,bones}})=>{
  const model=bytes?decodeElement(bytes):{};
  const transfer=bytes?[model.V.buffer,model.indices.buffer]:[];
  if(elementMax){
    model.mantle=elementMantle(bones??model.spec.bones);
    for(const a of Object.values(model.mantle))if(ArrayBuffer.isView(a))transfer.push(a.buffer);
  }
  self.postMessage(model,transfer);
};
