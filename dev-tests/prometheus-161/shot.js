import {boardProfile,presets} from '../../features/map/prometheus/quality.js';
import {framing} from '../../features/map/prometheus/pixi-camera.js';
import {mageFrame,flameFrame} from '../../features/map/prometheus/magic-events.js';
import {secondLens} from '../../features/map/prometheus/second-lens.js';
import {secondCast} from '../../features/map/prometheus/second-cast.js';
import {idle} from '../bystrid-rotation/solo.js';
import {encounter,radius} from '../bystrid-rotation/trial.js';

function viewport(w,h,x,y,span){
  return {clientWidth:w,clientHeight:h,viewBox:{baseVal:{x:x-span/2,y:y-span/2,width:span,height:span}}};
}
export function shot(mode){
  const mobile=mode==='mobile',small=mode==='small',max=mode==='max'||mobile;
  const {room,actors}=encounter(true),at=actors.find(a=>a.id==='lyra');
  const x=at.x/radius,y=at.y/radius;
  const map=viewport(mobile?390:small?320:1888,mobile?390:small?320:1888,x,y,mobile?7.5:13);
  const lens=viewport(small?240:353,small?180:264,0,0,3);
  const profiles=[{...boardProfile(small?'high3d':max?'max3d':'film3d'),mobileBoard155:mobile}];
  if(!mobile)profiles.push({...presets[small?'high3d':max?'max3d':'real3d'].pixi,camera2:true,limit:max?Infinity:768});
  const scenery={terrain:'3d',objects:'3d'};
  function pose(t){
    const preparing=t>=500&&t<2500,present=t>=2500&&t<8500;
    const mage={...idle('lyra',t),x,y,shown:true,angle:0,active:!present};
    if(preparing)mage.data=mageFrame(t,0,{start:500,clip:'fire',kind:'spirit'});
    if(present&&t<5500)mage.data=mageFrame(t,0,null,{start:2500,clip:'fire',prepared:true,success:true});
    const items=[mage];
    if(present){
      const start=t<5500?2500:5500;
      items.push({...idle('fire',t),shown:true,x:x+Math.sqrt(3),y,
        data:flameFrame(t,0,{clip:start===2500?6:7,start,end:start+3000})});
    }
    const focus=items.at(-1),options={scale:1,dpr:mobile?1014/390:1,pitch:80};
    const light={film:!small,timeOfDay:'morning',trialTime:t,gaiaTime:t/1000,...(small?{}:{room,scenery})};
    const rect=framing(map,items,profiles[0],'map',focus.id,null,0,options);
    const frames=[{items,rect:{...rect,...light}}];
    if(!mobile){
      const group=[{...focus}];
      const camera=framing(lens,group,profiles[1],'portrait',focus.id,null,0,{dpr:1,scale:small?1:max?2.5:2});
      secondLens().frame(camera,group,null,t,false,false);
      secondCast(camera,items,{cameraVisible:()=>true,visibleFire:()=>true},group);
      frames.push({items:group,rect:{...camera,...light}});
    }
    return frames;
  }
  return {profiles,pose,steps:small?18:540};
}
