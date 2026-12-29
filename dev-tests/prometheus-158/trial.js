import {mageFrame,flameFrame} from '../../features/map/prometheus/magic-events.js';
import {idle} from '../bystrid-rotation/solo.js';
import {encounter,radius} from '../bystrid-rotation/trial.js';
import {framing} from '../../features/map/prometheus/pixi-camera.js';
import {secondLens} from '../../features/map/prometheus/second-lens.js';
import {secondCast} from '../../features/map/prometheus/second-cast.js';

// Positions in local scene units. These are moving ALEA rigs, not a claim
// about the future baseball assets or their material/shadow costs.
export const field=[
  ['Pitcher',0,1.8],['Catcher',0,11],['Första bas',8,-1],['Andra bas',3,-4],
  ['Tredje bas',-8,-1],['Shortstop',-3,-4],['Vänsterfält',-10,-9],
  ['Centerfält',0,-12],['Högerfält',10,-9],
  ['Slagman',-1.3,9],['Löpare 1',7,1.8],['Löpare 2',0,-6.7],['Löpare 3',-7,1.8],
  ['Coach 1',10,3.8],['Coach 3',-10,3.8],['På däck',-6,9.3],
  ['Hemdomare',0,13],['Domare 1',11,-1],['Domare 2',1,-3],['Domare 3',-11,-1]
];
export function fieldActors(now){
  const focus=[9,0,10,7][Math.floor(now/1500)%4];
  return field.map(([id,x,y],i)=>{
    const phase=i*1.41+now*.001;
    return {...idle('guard',now+i*817),id,x,y,shown:true,active:i===focus,
      angle:Math.atan2(-x,7-y)+.065*Math.sin(phase),kit:i%3?'right-dual':'left-dual'};
  });
}

// The stress shot keeps 20 moving bodies and changes the principal
// every 1.5 s. Use the same casting/elemental clips as live combat.
export function spellActors(t){
  const items=fieldActors(t);
  const mage={...idle('lyra',t),shown:true,active:t<1500,id:'Lyra',x:-1.3,y:9,angle:Math.PI};
  mage.data=t<1600?mageFrame(t,0,{start:0,clip:'fire',kind:'spirit'}):
    mageFrame(t,0,null,{start:1600,clip:'fire',prepared:true,success:true});
  items[9]=mage;
  items[0]={...idle('fire',t),shown:true,active:t>=1500&&t<3000,id:'Eldsalamander',
    x:0,y:5+.65*Math.cos(t*.002),data:flameFrame(t,0,{start:0,end:3200,clip:3})};
  return items;
}

function viewport(w,h,size,x=0,y=0){
  return {clientWidth:w,clientHeight:h,viewBox:{baseVal:{x:x-size/2,y:y-size/2,width:size,height:size}}};
}
export function trial(mode,width,profiles,desktop=false){
  const spell=mode==='spell',crowd=mode==='field'||spell,village=mode==='battle',{actors,room}=encounter();
  const map=crowd?viewport(width,width,32):viewport(width,width,village?13:5,village?7.5:0,village?7.5:0);
  // MAX automatically supersamples a desktop panel at 2.5x. The
  // shadow footprint needs the panel's CSS size as well as output pixels.
  const panel=desktop&&width===1888;
  const lens=panel?viewport(353,264,3):width===1888?viewport(883,660,3):viewport(Math.round(width*.75),Math.round(width*.56),3);
  const options={dpr:1,scale:1};
  const lensOptions=panel?{dpr:1,scale:2.5}:options;
  const common=village?{room,scenery:{terrain:'3d',objects:'3d'}}:{};
  const angle=t=>.28*Math.sin(t*.001);
  function cast(t){
    if(spell)return spellActors(t);
    if(crowd)return fieldActors(t);
    if(!village)return [{...idle('astrid',t),active:false,shown:true,angle:angle(t)}];
    return actors.filter(p=>p.id!=='fire').map(({id,x,y},i)=>({
      ...idle(i<3?id:'guard',t+i*311),id,x:x/radius,y:y/radius,shown:true,
      angle:angle(t)+(i>=3?Math.PI:0),active:id==='astrid'
    }));
  }
  return time=>{
    const items=cast(time),focus=items.find(p=>p.active)||items[0];
    const lighting={...common,film:true,gaiaTime:time/1000,trialTime:time,timeOfDay:'morning'};
    const board=framing(map,items,profiles[0],crowd?'map':'low',focus.id,null,spell?time*Math.PI/3000:crowd?0:angle(time),
      spell?{...options,pitch:57.5+22.5*Math.cos(time*Math.PI/3000)}:options);
    const group=[{...focus}];
    const shot=framing(lens,group,profiles[1],'portrait',focus.id,null,0,lensOptions);
    // Identical, time-addressable cuts for each pass, also on slow devices.
    secondLens().frame(shot,group,null,time,false,false);
    secondCast(shot,items,{cameraVisible:()=>true,visibleFire:()=>true},group);
    return [{items,rect:{...board,...lighting}},{items:group,rect:{...shot,...lighting},subject:focus.id}];
  };
}
