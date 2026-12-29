import {decodeGuard} from './guard-decode.js';

self.onmessage=({data:{bytes,mask}})=>{
  try{
    const rig=decodeGuard(bytes,mask);
    // Each surface has several views for body, weapon and shield. Transfer
    // each backing store once and keep their original offsets intact.
    const transfer=new Set([rig.motion.buffer]);
    for(const {data} of rig.parts)for(const view of Object.values(data))transfer.add(view.buffer);
    self.postMessage(rig,[...transfer]);
  }catch{self.postMessage(null);}
};
