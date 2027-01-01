import {decodeAstrid86} from './astrid-86-decode.js';

self.onmessage=({data:{bytes,film}})=>{
  try{
    const packet=decodeAstrid86(bytes,film);
    const transfer=[packet.motion.buffer];
    for(const group of packet.groups.values()){
      for(const array of Object.values(group))transfer.push(array.buffer);
    }
    self.postMessage(packet,transfer);
  }catch{self.postMessage(null);}
};
