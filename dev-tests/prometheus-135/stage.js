import {createScene} from '../../features/map/prometheus/pixi-scene.js'
import {presets} from '../../features/map/prometheus/quality.js'
import {individual,motion,bind} from '../../features/map/prometheus/rig-family.js'
import {makeActor} from '../proteus-132/view/actor.js'
import {mannequin} from './dummy.js'

// Direct legacy entry for A/B at the same clock, without retargeting.
function reference(id,t,mirror){
 const p={id,model:id,x:0,y:0,r:1,t:0,angle:0,life:{time:t},kit:mirror?'left-dual':'right-dual',kind:'miss'}
 if(id==='evalin')p.data={clip:0,t,armed:true,mirror,evalin134:true}
 if(id==='lyra')p.data={clip:'idle',t:t%5,mirror}
 return p
}
export function shot(ids,t,o){
 const group=ids.length>1,board=o.pitch===80
 const cast=ids.map((id,i)=>{
  const body=individual(id,group||o.original?{}:o)
  const p=o.original?reference(id,t,o.mirror):bind(motion(body,t,o.action,o.mirror))
  if(o.studio){
   p.data={t,day:'morning',spell:'none',torch:false}
   if(o.mirror)p.bodyScale=[-(p.bodyScale?.[0]??1),p.bodyScale?.[1]??1,p.bodyScale?.[2]??1]
  }
  p.x=(i-(ids.length-1)/2)*1.44
  p.angle=-o.yaw*Math.PI/180
  return p
 })
 const h=group?680:840,w=group?1190:840
 const height=group?1.9:individual(ids[0],o.original?{}:o).height
 // Keep a fixed lens while changing an individual's height. Include weapon tips.
 const sword=ids.includes('astrid')
 const nominal=individual(ids[0]).height
 const span=(group?(ids.length===2?2.45:3.18):Math.max(nominal,height)*(sword?1.67:1.55))/o.zoom
 const rect={w,h,width:span*w/h,height:span,r:1,cx:0,cy:0,timeOfDay:'morning',room:{lamps:[]},cameraTheme:'forest'}
 if(!board){
  const pitch=o.pitch*Math.PI/180,D=group?7:4
  rect.cam={mode:'portrait',mid:height*(sword?.61:.56),focus:ids[0],near:false,D,cw:w,ch:h,F:D*h/span,
   s:Math.sin(pitch),c:Math.cos(pitch),tx:0,tz:1,fov:360/Math.PI*Math.atan(span/(2*D))}
 }
 return {cast,rect}
}
export async function open(tier,board,lost,studio,progress){
 const stop=new AbortController()
 const profile={...presets[tier].pixi,rigFactory:mannequin,camera2:!board,evalin134:true}
 if(studio){
  const level={base3d:'bas',real3d:'pixi',max3d:'maxi'}[tier]
  profile.lyraFactory=signal=>makeActor(signal,board,level,profile.shadows,progress)
 }
 let scene
 for(const backend of ['webgpu','webgl']){
  try{scene=await createScene({profile,backend,signal:stop.signal,lost,waitForAll:true});break}
  catch(e){if(backend==='webgl')throw e}
 }
 return {scene,draw(ids,t,o){
   if(!scene.canDraw())return
   const {cast,rect}=shot(ids,t,o),stats={}
   if(scene.draw(cast,rect,stats)?.length===cast.length)return stats
  },destroy(){stop.abort();scene.destroy()}}
}
