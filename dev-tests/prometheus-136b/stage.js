import {createScene} from '../../features/map/prometheus/pixi-scene.js'
import {presets} from '../../features/map/prometheus/quality.js'
import {pose} from '../proteus-134a/motion.js'

export function shot(board,o){
 const w=board?512:o.size,h=w
 const flight=o.action==='throw'||o.action==='last'
 const span=board?(flight?6.2:2.45):o.span
 const cy=board?(flight?1.86:.19):(o.release?.63:.1)
 const rect={w,h,width:span,height:span,r:1,cx:0,cy,timeOfDay:o.day,room:{lamps:[]},cameraTheme:'forest'}
 if(!board){
  const pitch=o.pitch*Math.PI/180,yaw=o.yaw*Math.PI/180,D=3.6
  rect.cam={mode:'portrait',mid:o.mid,focus:'evalin',near:false,D,cw:w,ch:h,F:D*h/span,
    s:Math.sin(pitch),c:Math.cos(pitch),tx:Math.sin(yaw),tz:Math.cos(yaw),
    fov:360/Math.PI*Math.atan(span/(2*D))}
 }
 return rect
}
export async function pane(board,tier,api,lost){
 const stop=new AbortController()
 const profile={...presets[tier].pixi,astridMax:false,evalin134:true,evalin136:true,camera2:!board}
 const scene=await createScene({profile,backend:api,signal:stop.signal,lost,waitForAll:true})
 function draw(t,o){
  const data=pose(t,o.action,o.mirror)
  const item={id:'evalin',model:'evalin',x:0,y:0,r:1,angle:0,t,life:{time:t},kit:'right-dual',kind:'miss',data}
  return scene.draw([item],shot(board,o),{})?.length===1
 }
 return {scene,draw,destroy(){stop.abort();scene.destroy()}}
}
