// Generate the same ordered triangle pairs at every level. For the board,
// preserve the original per-run cutoffs even when a batch splits a run.
export function hairIndices(layout,segments,balanced=false){
 let total=0
 const plan=layout.map(({len,count,keep})=>{
  const last=len-1
  let step=segments&&!keep?Math.max(1,last/segments):1
  if(!balanced)step=Math.floor(step)
  let pieces=balanced&&segments&&!keep?Math.min(last,segments):Math.ceil(last/step)
  if(pieces>=last*.9){step=1;pieces=last}
  total+=6*count*pieces
  return {len,count,pieces,step}
 })
 const indices=new Uint16Array(total)
 let k=0,base=0
 for(const {len,count,pieces,step} of plan){
  for(let i=0;i<count;i++){
   let a=base
   for(let j=1;j<=pieces;j++){
    const b=base+2*(j===pieces?len-1:Math.round(j*step))
    indices[k++]=a;indices[k++]=a+1;indices[k++]=b
    indices[k++]=b;indices[k++]=a+1;indices[k++]=b+1
    a=b
   }
   base+=2*len
  }
 }
 return indices
}
