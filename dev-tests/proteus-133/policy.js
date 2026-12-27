export const steps=[
 ['3D + MAX','pixi','maxi',1500],
 ['MAX solo','maxi','off',1500],
 ['MAX + MAX','maxi','maxi',1500],
 ['MAX optimerad','opt','maxi',1500],
 ['Bytestest','swap','maxi',1500],
 ['Auto 60','auto','maxi',1500],
 ['Auto 60 · 1920','auto','maxi',1920],
 ['Auto 60 · 2560','auto','maxi',2560]
]
export const names={bas:'BAS',pixi:'3D',opt:'MAX optimerad',maxi:'MAX fri',off:'Av',auto:'Auto',swap:'Bytestest'}
export function profile(width){
 if(width>1920)return {stride:2,medium:[]}
 return {stride:width>1500?3:4,medium:['body','boots','skirt','cloak','hood','sjal','belt','lace','sleeves']}
}
export function fits(report,target){
 const budget=1000/target
 return report.count>=30&&report.fps>=target*.96&&report.p95<=budget*1.12&&
   report.gpu.every(ms=>ms==null||ms<=budget*.96)
}
// No upgrades during action. Choose a pre-rendered lower tier on sustained
// pressure only. Individual frames, GC and tab visibility do not trigger it.
export function pressure(){
 let gaps=[],slow=0
 return function sample(gap,target,gpu=[]){
  if(gap<=0)return false
  gaps.push(gap)
  if(gaps.length<30)return false
  const fps=30000/gaps.reduce((s,n)=>s+n,0),p95=gaps.sort((a,b)=>a-b)[28]
  gaps=[]
  slow=(fps<target*.91||p95>1300/target||gpu.some(ms=>ms>1100/target))?slow+1:0
  if(slow>=2){slow=0;return true}
  return false
 }
}
export function verdict(r){
 if(r.aborted)return 'Avbrutet'
 if(r.software)return 'Mjukvarurendering'
 if(r.config?.duration===15)return 'Snabbprov'
 if(!r.complete||r.frames<61||r.elapsed<60000)return 'Ofullständigt'
 return r.fps>=57&&r.intervals.p95<=18.5&&r.long<=.01*(r.frames-1)?'Nära 60 fps':'Under målet'
}
