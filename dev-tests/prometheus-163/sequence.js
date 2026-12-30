import {boardProfile,presets} from '../../features/map/prometheus/quality.js';
import {framing} from '../../features/map/prometheus/pixi-camera.js';
import {secondCast} from '../../features/map/prometheus/second-cast.js';
import {secondLens} from '../../features/map/prometheus/second-lens.js';
import {mageFrame,flameFrame} from '../../features/map/prometheus/magic-events.js';
import {idle} from '../bystrid-rotation/solo.js';
import {encounter,radius} from '../bystrid-rotation/trial.js';

export function phase163(t){
  return t<400?'Gard':t<3500?'Hugg':t<5500?'Förberedelse':t<8500?'Framträdande':
    t<11500?'Upplösning':'Återgång';
}

export function profiles163(reference=false,mobile=false){
  const models={guardMax:!reference,elementMax:!reference};
  const profiles=[{...boardProfile('max3d'),...models,mobileBoard155:mobile}];
  if(!mobile)profiles.push({...presets.max3d.pixi,...models,camera2:true});
  return profiles;
}

const viewport=(clientWidth,clientHeight,x=0,y=0,span=4)=>({clientWidth,clientHeight,
  viewBox:{baseVal:{x:x-span/2,y:y-span/2,width:span,height:span}}});
const permission={cameraVisible:()=>true,visibleFire:()=>true};
function closeup(items,subject,profile,lens,t,light){
  const actors=[{...subject}];
  const camera=framing(lens,actors,profile,'portrait',subject.id,null,0,{scale:1,dpr:1});
  secondLens().frame(camera,actors,null,t,false,false);
  secondCast(camera,items,permission,actors,{theme:'village'});
  return {items:actors,rect:{...camera,...light,backdrop:{theme:'village',now:t,waitForSky:true}}};
}

// Deterministic simulated time, independent of how fast either GPU queue runs.
// Both versions have the same roster, lighting, supersampling and camera path.
export function sequence163({scene,variant}){
  const mobile=scene==='mobile',small=scene==='small';
  const profiles=profiles163(variant==='162',mobile);
  // A functional run still uses both new actors. Omit the expensive
  // village, Lyra MAX and the shadow passes on a software rasterizer.
  if(small)for(const p of profiles)Object.assign(p,{shadows:false,astridMax:false,lyraMax:false,
    terrainMax:false,limit:p.camera2?240:320,board151:!p.camera2,evalinBoard:undefined});
  const {room,actors}=encounter();
  const positions=new Map(actors.map(({id,x,y})=>[id,{x:x/radius,y:y/radius}]));
  const {x,y}=positions.get('lyra');
  const w=small?320:mobile?1014:1888;
  const map=viewport(w,w,x,y,mobile?7.5:11);
  const lens=small?viewport(240,180):viewport(883,660);
  const scenery={terrain:'3d',objects:'3d'};
  function pose(t){
    const preparing=t>=3500&&t<5500,present=t>=5500&&t<11500;
    const mage={...idle('lyra',t),x,y,shown:true,active:preparing||present&&t<6700};
    if(preparing)mage.data=mageFrame(t,0,{start:3500,clip:'fire',kind:'spirit'});
    if(present&&t<8500)mage.data=mageFrame(t,0,null,{start:5500,clip:'fire',prepared:true,success:true});
    const guards=['a','b','c','d'].map((id,i)=>{
      const pos=positions.get(id);
      const swing=i===0&&t>=400&&t<3500;
      return {...idle('guard',t+170*i),...pos,id,angle:Math.atan2(x-pos.x,y-pos.y),
        shown:true,active:swing,incoming:swing,t:swing?(t-400)/1000:0};
    });
    const items=[...guards,mage];
    if(present){
      const start=t<8500?5500:8500;
      items.push({...idle('fire',t),...positions.get('fire'),shown:true,
        data:flameFrame(t,0,{clip:start===5500?6:7,start,end:start+3000})});
    }
    const subject=present?items.at(-1):preparing?mage:guards[0];
    const rect=framing(map,items,profiles[0],'map',subject.id,null,0,{scale:1,dpr:1,pitch:80});
    const light={film:true,timeOfDay:'morning',trialTime:t,gaiaTime:t/1000,...(small?{}:{room,scenery})};
    const frames=[{items,rect:{...rect,...light}}];
    if(!mobile)frames.push(closeup(items,subject,profiles[1],lens,t,light));
    return frames;
  }
  return {profiles,pose,steps:small?24:720,duration:12000,version:163,
    // Stage both principals, ending with the guard seen on the first frame.
    prepare:[340,3510,0],quickPrep:small,label:'Förbereder vakter och eld'};
}

// An independent single still. No benchmark time or in-game visibility state.
export function portrait163(model,full,angle,reference){
  const profile=profiles163(reference)[1];
  const actor={...idle(model,400),active:full,shown:true};
  const frame=closeup([actor],actor,profile,viewport(960,840),400,{film:true,timeOfDay:'morning',trialTime:400});
  const {cam}=frame.rect;
  cam.tx=Math.sin(angle);cam.tz=Math.cos(angle);
  if(!full){
    // Use the same fixed crop on both sides. The live lens is untouched.
    const span=model==='fire'?1.14:.78;
    cam.mid=model==='fire'?1.58:1.55;
    cam.F=cam.D*cam.ch/span;
    cam.fov=360/Math.PI*Math.atan(span/(2*cam.D));
    frame.rect.height=span;frame.rect.width=span*cam.cw/cam.ch;
  }
  return {...frame,profile};
}
