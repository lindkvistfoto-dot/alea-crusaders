import {decode} from './decode.js'

self.onmessage=({data:{part,a,skin}})=>{
 const packet=decode(part,a,skin)
 const buffers=packet.raw?[packet.raw.buffer,...packet.runs.filter(r=>r.indices).map(r=>r.indices.buffer)]:
  Object.values(packet).map(v=>v.buffer)
 self.postMessage(packet,buffers)
}
