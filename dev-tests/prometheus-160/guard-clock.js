// Only the lab's extra GPU samples use these resources. Both timestamps
// belong to the same encoder as coverage, restoration and history copy.
export function guardClock(){
  let pair,result,read,pending;
  const times=[];
  function begin(device,cmd){
    if(pending||!device.features.has('timestamp-query'))return;
    if(!pair){
      pair=device.createQuerySet({type:'timestamp',count:2});
      const b=GPUBufferUsage;
      result=device.createBuffer({size:16,usage:b.QUERY_RESOLVE|b.COPY_SRC});
      read=device.createBuffer({size:16,usage:b.COPY_DST|b.MAP_READ});
    }
    const stamp=i=>cmd.beginComputePass({timestampWrites:{querySet:pair,endOfPassWriteIndex:i}}).end();
    stamp(0);
    return ()=>{
      stamp(1);
      cmd.resolveQuerySet(pair,0,2,result,0);
      cmd.copyBufferToBuffer(result,0,read,0,16);
      return ()=>{
        pending=read.mapAsync(GPUMapMode.READ).then(()=>{
          const [a,b]=new BigUint64Array(read.getMappedRange());
          if(b>a)times.push(Number(b-a)/1e6);
        }).catch(()=>{}).finally(()=>{
          if(read.mapState==='mapped')read.unmap();
          pending=null;
        });
      };
    };
  }
  return {begin,times,drain:()=>pending,destroy(){pair?.destroy();result?.destroy();read?.destroy();}};
}
