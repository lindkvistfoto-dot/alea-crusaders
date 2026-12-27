import {evalinFrame} from '../../features/map/prometheus/evalin-events.js'

export function pose(t,action,mirror){
 const clip={last:42,throw:42,stab:1,hit:'hit',block:'block'}[action]
 const data=evalinFrame(t*1000,0,clip?{clip,start:0,end:2580,angle:0}:null,
   {armed:action!=='last'&&action!=='empty',mirror})
 if(action==='walk')data.gait={phase:t*1.35,weight:1,stride:.29,look:0}
 data.evalin134=true
 return data
}
