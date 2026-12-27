import {village,closedEdge} from '../../features/map/prometheus/gaia-layout.js';
import {framing,project} from '../../features/map/prometheus/pixi-camera.js';
import {evalinFrame} from '../../features/map/prometheus/evalin-events.js';
import {lampFrame} from '../../features/map/prometheus/room-light.js';
import {presets} from '../../features/map/prometheus/quality.js';

// Invented positions on the public floor plan. These never enter the encounter.
const cast=[['lyra',3,3,-.48],['astrid',4,4,-.92],['evalin',5,4,-1.2],
  ['guard',1,5,1.96],['guard',0,6,2.1],['guard',1,6,2.24],['guard',0,7,2.48]];
const locations=cast.map(([model,q,r,angle],i)=>{
  const cell=village.cells.find(c=>c.q===q&&c.r===r&&c.kind==='open');
  return {model,id:model==='guard'?'guard'+i:model,x:cell.x,y:cell.z,r:1,angle};
});
const stage={...village,floor:true};
const torches=[
  {x:4.43,y:3.87,h:1.76,range:5,power:4.1,color:0xff953e,period:140,motion:0},
  {x:10,y:10,h:1.7,range:5.2,power:4.1,color:0xff8a36,period:140,motion:0}
];

// A mock doorway and furnishings on an empty stretch of road, only for the
// object comparison. No campaign IDs, placements, discovery or interaction.
const display={
  walls:[{a:[5.5,6.45],b:[7.12,6.45]},{a:[8.48,6.45],b:[10.1,6.45]}],
  doors:[{a:[7.12,6.45],b:[8.48,6.45],material:'oak',double:true}],
  props:[{kind:'barrel',x:6.42,y:7.08},{kind:'crate',x:5.94,y:7.62,angle:.32},
    {kind:'chest',x:8.53,y:7.66,angle:-.34},{kind:'barrel',x:9.22,y:7.04}]
};
export const settings=(portrait,figures='max')=>({
  ...(figures==='base'?presets.base3d:figures==='3d'?presets.real3d:presets.max3d).pixi,camera2:portrait
});
export function shot({view,w,h,yaw=0,zoom=1,light,party,focus='lyra',flame=true,orb=true,dx=0,dz=0,max=true,walk,elapsed=0,footing=true,
  figures,scenery,showObjects=false}){
  const portrait=view==='portrait',pitch=walk?20:portrait?8:Number(view);
  const troop=walk?[]:locations.map((p,i)=>({...p,t:0,beat:1.343,kind:'miss',life:{time:1.5+i},kit:'right-dual',
    data:i===0?{clip:'idle',t:1.5,mirror:false,...(orb?{preparation:{kind:'orb',age:1.5}}:{})}:
      i===2?evalinFrame(1500,0,null,{armed:true,mirror:false}):undefined}));
  const actors=walk?[walk.sample(elapsed).actor]:portrait?troop.filter(p=>p.id===focus):party?troop:[];
  const profile=settings(portrait,figures);
  // Show the whole crossing at a low angle. The camera stays put while the
  // boots cross the ridge, even when comparing a frame with contact off.
  const size=walk?Math.max(walk.mid*2+.71,4.35*h/w):
    Math.max(pitch===80?16:pitch===45?13.8:11.85,(pitch===80?16.8:19)*h/w);
  const lamps=flame?torches:[];
  const rect={room:{village:{...stage,max},lamps,...(showObjects?display:{})},
    scenery,cameraTheme:'village',timeOfDay:light,gaiaTime:0};
  if(walk)rect.disableFooting=!footing;
  if(portrait)Object.assign(rect,{principals:1,emitters:[],backdrop:{theme:'village',now:0,reduced:true,waitForSky:true}});

  // Keep the room, cast and playhead alive. A turn changes only the two
  // camera axes. Pan/zoom also need a new projection, never a new room.
  let offset;
  function aim(angle,magnification,x,z){
    if(!rect.cam||magnification!==zoom||x!==dx||z!==dz){
      zoom=magnification;dx=x;dz=z;
      const height=size/zoom/(pitch===80?1:.91),width=height*w/h;
      const box={x:(walk?.cx??7.45)+dx-width/2,y:(walk?.cy??(pitch===80?7.5:8.92))+dz-height/2,width,height};
      const viewport={clientWidth:w,clientHeight:h,viewBox:{baseVal:box}};
      Object.assign(rect,framing(viewport,portrait||walk?actors:troop,profile,portrait?'portrait':pitch===80?'map':'fight',
        walk?actors[0].id:focus,null,0,{pitch,dpr:1,scale:1,limit:Math.max(w,h),fullBody:true}));
      if(walk)rect.cam.mid=walk.mid;
      offset=portrait?Math.atan2(rect.cam.tx,rect.cam.tz):walk?.yaw||0;
      if(portrait)rect.localLights=lamps.map(p=>lampFrame(p,rect,0));
    }
    // The lens captured at pointerdown is still needed for pan unprojection.
    rect.cam={...rect.cam,tx:Math.sin(angle+offset),tz:Math.cos(angle+offset)};
  }
  aim(yaw,zoom,dx,dz);
  return {actors,rect,aim};
}

const corners=Array.from({length:7},(_,i)=>[Math.cos(i*Math.PI/3-Math.PI/2),Math.sin(i*Math.PI/3-Math.PI/2)]);
const lanes=village.cells.filter(p=>p.kind==='open').map(p=>corners.map(([u,v])=>[p.x+u,p.z+v]));
const [a,b]=closedEdge.map(([q,r])=>village.cells.find(p=>p.q===q&&p.r===r));
const s=.5/Math.sqrt(3);
const closure=[s,-s].map(k=>[(a.x+b.x)/2+k*(a.z-b.z),(a.z+b.z)/2+k*(b.x-a.x)]);

export function paintLanes(svg,cam){
  if(cam.face)return;
  const box='0 0 '+cam.cw+' '+cam.ch;
  if(svg.getAttribute('viewBox')!==box)svg.setAttribute('viewBox',box);
  if(!svg.childElementCount)for(const style of ['lane','closed']){
    const line=document.createElementNS(svg.namespaceURI,'path');
    line.setAttribute('class',style);
    svg.append(line);
  }
  const path=points=>'M'+points.map(([x,z])=>project(cam,x-cam.cx,0,z-cam.cy).join(',')).join('L');
  svg.children[0].setAttribute('d',lanes.map(path).join(''));
  svg.children[1].setAttribute('d',path(closure));
}
