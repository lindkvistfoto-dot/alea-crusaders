// Decisions use the interval between consecutive *submissions*. A full queue
// throttles this loop. Irregular pointer events and idle time are not samples.
const order=['bas','pixi','maxi']
const percentile=(a,p)=>[...a].sort((a,b)=>a-b)[Math.ceil(p*a.length)-1]
export function controller(){
 let last=null,queue=[],slow=0,stable=0,ignore=0,ceiling=2,key
 function reset(id,forget=false){
  if(forget||key!==id)ceiling=2
  key=id;last=null;queue=[];slow=stable=0;ignore=8
 }
 function sample(now,kind,target){
  const previous=last
  last=now
  if(!previous||!target||now<=previous)return
  if(ignore){ignore--;return}
  queue.push(now-previous)
  if(queue.length<30)return
  const p95=percentile(queue,.95),fps=30000/queue.reduce((a,b)=>a+b,0)
  queue=[]
  const budget=1000/target,idx=order.indexOf(kind)
  if(idx<0)throw Error('Okänd profil')
  if(p95>1.28*budget||fps<target*.88){slow++;stable=0}
  else if(p95<=1.09*budget&&fps>=target*.96){stable++;slow=0}
  else{slow=stable=0}
  let to=kind
  if(slow>=2&&idx>0){
   ceiling=Math.min(ceiling,idx-1)
   to=order[idx-1]
  }else if(stable>=4&&idx<ceiling)to=order[idx+1]
  return {fps,p95,to}
 }
 return {reset,sample}
}
export function recommend(rows,target=60){
 const r=rows.filter(x=>x.frames>=60&&x.actualIntervalMs?.p95>0)
 if(r.length!==3||new Set(r.map(x=>x.kind)).size!==3||new Set(r.map(x=>[x.shot,x.light,x.width,x.height].join(','))).size!==1)return null
 return order.slice().reverse().find(k=>r.some(x=>x.kind===k&&x.fps>=target*.96&&x.actualIntervalMs.p95<=1.15*1000/target))||'none'
}
