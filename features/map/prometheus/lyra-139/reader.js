import {decode} from './decode.js'

// A build reads one part at a time. Reuse a single worker, retaining only
// the current source for local recovery if startup or a message fails.
export function partReader(signal){
 let worker,disabled=false,pending
 function close(){
  disabled=true
  if(!worker)return
  worker.onmessage=worker.onerror=worker.onmessageerror=null
  worker.terminate()
  worker=null
  signal.removeEventListener('abort',close)
  pending?.(null)
 }
 async function read(part,a,skin){
  signal.throwIfAborted()
  if(!worker&&!disabled&&typeof Worker!=='undefined'){
   try{
    worker=new Worker(new URL('./decode-worker.js',import.meta.url),{type:'module',name:'PROMETHEUS • Lyra 139'})
    worker.onerror=worker.onmessageerror=close
    signal.addEventListener('abort',close,{once:true})
   }catch{close()}
  }
  if(worker){
   const packet=await new Promise(resolve=>{
    const timer=setTimeout(close,3000)
    pending=value=>{clearTimeout(timer);pending=null;resolve(value)}
    worker.onmessage=({data})=>{
     const ok=part.id==='hair'?data?.raw instanceof Uint8Array&&data.raw.length>=32*part.vertices&&Array.isArray(data.runs):
      data?.p?.length===3*part.vertices&&data?.indices?.length===3*part.triangles
     if(ok)pending(data)
     else close()
    }
    try{worker.postMessage({part,a,skin})}catch{close()}
   })
   signal.throwIfAborted()
   if(packet)return packet
  }
  return decode(part,a,skin)
 }
 return {read,close}
}
