import {guardMax} from './guard-max.js';
import {decodeGuard} from './guard-decode.js';

self.onmessage=({data:{bytes,mask,max}})=>{
  try{
    const rig=decodeGuard(bytes,mask,true);
    if(max)rig.max=guardMax(rig);
    // Each surface has several views for body, weapon and shield. Transfer
    // each backing store once and keep their original offsets intact.
    const transfer=new Set([rig.motion.buffer]);
    for(const model of [rig,rig.max]){
      if(model)for(const {data} of model.parts)for(const view of Object.values(data))transfer.add(view.buffer);
    }
    self.postMessage(rig,[...transfer]);
  }catch{self.postMessage(null);}
};
