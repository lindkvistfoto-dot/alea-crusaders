import {createScene} from '../../features/map/prometheus/pixi-scene.js'
import {presets} from '../../features/map/prometheus/quality.js'
import {roomLamp} from '../../features/map/prometheus/room-light.js'
import {makeActor} from './view/actor.js'
import {memory} from './view/bench.js'

export const cells=[[0,0],[-2,0],[-1,0],[1,0],[-1.5,-1.5],[1.5,-1.5],[-.5,1.5],[1.5,1.5]]
export function cast(seconds,settings){
 return cells.map(([col,y],i)=>{
  const model=i===0?'lyra':i===1?'astrid':'guard'
  const t=(seconds+(i<3?0:i*.23))%3*1.05
  const p={id:model+i,model,x:Math.sqrt(3)*col,y,r:1,angle:i===0?0:i===1?Math.PI/2:i===2?-Math.PI/2:Math.atan2(-col,-y),
    t,life:{time:seconds+i},kit:'right-dual',beat:1.343,kind:i===1||i===2?'hit':'miss',target:i===2}
  if(!i)p.data={t:seconds,clip:'fire',charge:settings.spell==='none'?0:1,spell:settings.spell,day:settings.day,torch:settings.torch}
  return p
 })
}
export function frame(board,o){
 const w=board?o.width:Math.round(o.width*.66),h=Math.round(o.width*.66)
 const rect={w,h,width:9.6,height:6.336,cx:0,cy:0,r:1,timeOfDay:o.day,cameraTheme:'catacomb'}
 const lamp=roomLamp({type:'fackla',on:o.torch,color:'#ff8d35',intensity:1.6,motion:.22},[-.95,.74],4.7)
 rect.room={lamps:lamp?[lamp]:[]}
 if(!board){
  const pitch=.115,yaw=o.yaw*Math.PI/180,D=5.1,span=1.42
  rect.cam={mode:'portrait',mid:1.214,focus:'lyra0',near:true,D,cw:w,ch:h,F:D*h/span,
    s:Math.sin(pitch),c:Math.cos(pitch),tx:Math.sin(yaw),tz:Math.cos(yaw),
    fov:360/Math.PI*Math.atan(span/(2*D))}
 }
 return rect
}
export async function pane(board,tier,settings,progress,lost,options={}){
 const stop=new AbortController()
 const profile={...presets[{bas:'base3d',pixi:'real3d',maxi:'max3d'}[tier]].pixi,camera2:!board}
 if(options.stride){profile.overview133=true;profile.shadows='high'}
 if(!settings.shadows)profile.shadows=false
 let renderer
 profile.lyraFactory=(signal,r)=>{
  renderer=r
  return makeActor(signal,board,tier,profile.shadows,progress,options)
 }
 const scene=await createScene({profile,backend:settings.api,signal:stop.signal,lost,waitForAll:true})
 const rect=frame(board,settings)
 const draw=(t,o,sample)=>{
  Object.assign(rect,frame(board,o))
  const items=cast(t,o).slice(0,board?8:1)
  return scene.draw(items,rect,sample)?.length===items.length
 }
 return {board,tier,rect,draw,scene,mem:()=>memory(renderer).managedBytes,
  destroy(){stop.abort();scene.destroy()}}
}
