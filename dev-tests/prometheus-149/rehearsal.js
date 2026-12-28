import {isHeroMove,canUseMotion} from '../../features/map/prometheus/hero-moves.js';
import {astridClips} from '../../features/map/prometheus/astrid-motion.js';
import {spearFlourishDuration} from '../../features/map/prometheus/evalin-flourish.js';

const forms=astridClips.filter(c=>c.kind==='cut'||c.kind==='thrust');
const kata=[astridClips[0],...forms];
const series={id:'series',label:'Hela svärdsserien',duration:kata.reduce((s,c)=>s+c.duration,0)};
const flourish={id:'spear-flourish',label:'Spjutvirvel',duration:spearFlourishDuration,peak:3.18};
export const clips=[...astridClips,series,flourish];
export function actorOf(clip,role){
  if(clip===flourish)return 'evalin';
  if(role==='guard'&&(clip===series||kata.includes(clip)))return 'guard';
  return 'astrid';
}
const sources={astrid:'character',evalin:'character',guard:'monster'};
function previewClip(clip,role){
  return clip&&(!role||canUseMotion(clip.id,sources[role]))?clip:astridClips[0];
}
export const clipFor=(id,role)=>previewClip(clips.find(c=>c.id===id),role);
export function availableFor(clip,role){
  return actorOf(clip,role)===role&&canUseMotion(clip.id,sources[role]);
}
export const groups=[
  ['HERO MOVES',clips.filter(c=>isHeroMove(c.id))],
  ['Stridsrörelser',[astridClips[0],series]],
  ['Magiförberedelser',[clipFor('air-path')]],
  ['Hugg',forms.filter(c=>c.kind==='cut')],['Stick',forms.filter(c=>c.kind==='thrust')]
];
export function sample(clip,time){
  if(clip!==series)return {clip,time};
  for(const item of kata){
    if(time<item.duration)return {clip:item,time};
    time-=item.duration;
  }
  return {clip:kata.at(-1),time:kata.at(-1).duration};
}

export function clipName(clip,mirror){
  if(!mirror)return clip.label;
  return clip.label.replace(/höger|vänster/g,m=>m==='höger'?'vänster':'höger');
}

export function rehearsal({clip,time,role,mirror=false,theme='village',view='cinema',yaw=0,pitch=10,
  zoom=1,w,h,reduced=false}){
  clip=previewClip(clip,role);
  const model=actorOf(clip,role),duck=model==='evalin';
  const {clip:move,time:motionTime}=sample(clip,time);
  const motion=move.id;
  const source_type=sources[model];
  const item={id:model,model,source_type,x:0,y:0,r:1,t:0,kind:'miss',angle:0,life:{time},
    kit:mirror?'left-dual':'right-dual',motion,motionTime};
  if(model==='guard')item.kit=mirror?'left-same-dual':'right-same-dual';
  if(duck)item.data={source_type,clip:0,armed:true,mirror,t:motionTime,motion,motionTime};
  const u=Math.max(0,Math.min(1,time/clip.duration)),a=.5-.5*Math.cos(Math.PI*u);
  const victory=motion==='victory',air=motion==='air-path',wide=clip===series||move.kind==='cut';
  let span=duck?2.07:victory?3.52:wide?3.24:air?2.35:motion==='guard'?2.35:2.78;
  let mid=duck?.78:victory?1.54:wide?1.25:air?.94:1.00;
  const ready=motion==='guard';
  const open=ready?.5+.5*Math.cos(Math.PI*Math.min(1,time/1.26)):0;
  if(ready&&!wide){mid+=.19*open;span+=.38*open;}
  const side=mirror?-1:1;
  const pull=clip===series&&view==='cinema'?.5+.5*Math.cos(Math.PI*Math.min(1,Math.max(0,time-2.8)/1.84)):0;
  if(view==='cinema'){
    const arc=Math.sin(Math.PI*u)**2;
    yaw=side*(duck?24-38*a:air?-36+51*a:victory?-47+60*a:-53+26*arc);
    if(ready&&!wide){
      const orbit=2*Math.PI*Math.max(0,time-move.peak)/(move.duration-move.peak);
      yaw=side*(-49+12*(1-Math.cos(orbit)));
    }
    if(pull){
      mid+=(1+.19*open-mid)*pull;
      span+=(2.35+.38*open-span)*pull;
    }
    pitch=duck?6:air?10:victory?9-14*Math.sin(Math.PI*u):12;
    if(victory){
      const lift=Math.min(1,time/1.26,(clip.duration-time)/1.14);
      const level=Math.max(0,Math.min(1,lift));
      const ease=level*level*(3-2*level);
      mid=1.02+.52*ease;span=2.84+.68*ease;
    }
  }else if(view==='front'){yaw=0;pitch=7;}
  else if(view==='side'){yaw=-side*90;pitch=7;}
  else if(view==='map'){yaw=0;pitch=80;}
  else if(view==='close'){yaw=side*-25;pitch=6;mid=duck?.87:air?1.29:1.44;span=duck?1.04:1.33;}
  const tilt=Math.abs(pitch);
  if(tilt>30){
    const high=Math.min(1,(tilt-30)/40);
    span+=( (duck?3.12:3.94)-span)*high;
    mid+=(.86-mid)*high;
  }
  // Allow the full lateral follow-through on narrow screens. Keep the
  // same width between clips during continuous playback.
  const across=view==='close'?1.26:duck?2.1:air?2.16:victory?2.48:wide?3.96:motion==='guard'?2.1:3.42;
  const width=across+(2.1-across)*pull;
  span=Math.max(span,width*h/w)/zoom;
  const az=yaw*Math.PI/180,el=pitch*Math.PI/180;
  const D=6.9,cam={mode:'duel',near:true,ortho:false,focus:model,cx:0,cy:0,r:1,
    cw:w,ch:h,D,mid,tx:Math.sin(az),tz:Math.cos(az),s:Math.sin(el),c:Math.cos(el),
    F:D*h/span,fov:360/Math.PI*Math.atan(span/(2*D))};
  const rect={cam,w,h,r:1,cx:0,cy:0,width:span*w/h,height:span,principals:1,
    emitters:[],localLights:[],cameraTheme:theme,timeOfDay:theme==='chapel'?'evening':'afternoon',
    backdrop:{theme,now:time*1000,reduced,inspect:false,waitForSky:true}};
  return {items:[item],rect,yaw,pitch,move};
}
