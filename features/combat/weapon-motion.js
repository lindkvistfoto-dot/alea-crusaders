import {motionForWeapon,motionPose,weaponMotionArtHint,placeMotionArt,spriteReflection} from '../equipment/weapon-motion-preview.js';

const NS='http://www.w3.org/2000/svg';
const FPS=24;

export function attackVector(a,b){
 const dx=b.x-a.x,dy=b.y-a.y,distance=Math.hypot(dx,dy);
 return Number.isFinite(distance)&&distance>.01?{angle:Math.atan2(dy,dx),distance}:null;
}

// Match the point-up hex proportions on the rendered battle board.
export function spearHexStroke(from,target,size){
 const d=attackVector(from,target);
 if(!d||!Number.isFinite(size)||size<=0)return null;
 const normal=Math.round(d.angle/(Math.PI/3))*Math.PI/3;
 const inset=(Math.sqrt(3)/2)*size/Math.cos(d.angle-normal);
 if(d.distance<=inset)return null;
 return {origin:{x:from.x+Math.cos(d.angle)*inset,y:from.y+Math.sin(d.angle)*inset},
  angle:d.angle,reach:(d.distance-inset)*.84}
}

// Resolve the actual item first; never substitute different art for an uncalibrated override.
export function weaponMotionModel(weapon,rule,profile,resolveReference,artUrl){
 if(!weapon||weapon._unarmed)return null;
 const reference=weapon.imageOverridePath||resolveReference?.(rule)||rule?.image_path||weapon.image_path;
 const art=weaponMotionArtHint(reference);
 if(!art)return null;
 const mode=motionForWeapon({
  category:rule?.category||weapon.weaponCategory||weapon.category,
  weaponClass:rule?.weapon_class||weapon.weaponType, name:rule?.name||weapon.name,
  motion:rule?.animation_motion
 });
 if(!['sweep','thrust'].includes(mode))return null;
 const url=artUrl?.(reference);
 if(!url)return null;
 return {reference,mode,url,hand:visualHand(profile,String(weapon.equipId||weapon.id||'')),
  ...(mode==='thrust'&&art.hexThrust?{hexThrust:true}:{})};
}

export function visualHand(profile={},id){
 const eq=profile.currentEquipment||{};
 if(!id)return 'right';
 const left=eq.leftHand?.kind==='weapon'&&String(eq.leftHand.itemId)===id;
 const right=eq.rightHand?.kind==='weapon'&&String(eq.rightHand.itemId)===id;
 if(left!==right)return left?'left':'right';
 return /^(left|vänster)/i.test(eq.mainHand||eq.primaryHand||eq.dominantHand||
   profile.mainHand||profile.primaryHand||profile.dominantHand||profile.dominant_hand||'')?'left':'right';
}

// A separate Pixi canvas is positioned in combat-map coordinates. It does not own tokens,
// time, hit resolution, sound, or combat-log state.
function play({svg,a,b,mode,hand,url,reference,hexThrust=false,fromHex,hexSize,isCurrent,onWaiting,onFailure}){
 if(!svg?.isConnected||!url||!['sweep','thrust'].includes(mode))return null;
 const direction=attackVector(a,b);
 if(!direction||direction.distance>600)return null;
 const spear=hexThrust&&fromHex?spearHexStroke(fromHex,b,hexSize):null;
 if(hexThrust&&!spear)return null;
 const {distance}=direction,angle=spear?.angle??direction.angle,origin=spear?.origin??a;
 const radius=Math.ceil(distance*1.35);
 let app,texture,host,animation=0,cancelled=false,deadline=0,waiting=0;
 const release=()=>{
  if(cancelled)return;
  cancelled=true;clearTimeout(deadline);clearTimeout(waiting);cancelAnimationFrame(animation);
  host?.remove();
  if(app?.renderer)app.destroy({removeView:true},{children:true,texture:false,textureSource:false});
  texture?.destroy(true);
 };
 async function start(){
  const img=new Image();img.crossOrigin='anonymous';img.src=url;
  const [PIXI]=await Promise.all([import('pixi.js'),img.decode()]);
  if(cancelled||!isCurrent()){release();return;}
  const measured=weaponMotionArtHint(reference)||null;
  // Unknown source art is not guessed during combat; admin can still inspect it.
  if(!measured)throw Error('Vapenbilden är inte kalibrerad för stridskartan.');
  const extent=radius*2;
  const initializing=new PIXI.Application();
  await initializing.init({width:extent,height:extent,resolution:Math.min(devicePixelRatio||1,2),autoDensity:true,
    preference:'webgl',backgroundAlpha:0,antialias:true,autoStart:false,sharedTicker:false});
  if(cancelled||!isCurrent()){
   initializing.destroy({removeView:true},{children:true,texture:false,textureSource:false});
   return;
  }
  app=initializing;
  texture=PIXI.Texture.from(img,true);
  const blade=new PIXI.Sprite(texture), base=new PIXI.Container(),rig=new PIXI.Container();
  const trail=new PIXI.Graphics();
  base.position.set(radius,radius);base.rotation=angle;
  base.addChild(trail,rig);rig.addChild(blade);app.stage.addChild(base);
  const {grip,axis}=placeMotionArt(measured,img.naturalWidth,img.naturalHeight);
  const reflection=spriteReflection(mode,hand,measured.edge);
  const span=distance*(mode==='sweep'?.83:.55),s=span/Math.max(1,Math.hypot(...axis));
  blade.anchor.set(...grip);blade.rotation=-reflection*Math.atan2(axis[1],axis[0]);blade.scale.set(s,reflection*s);
  const fo=document.createElementNS(NS,'foreignObject');
  fo.setAttribute('x',String(origin.x-radius));fo.setAttribute('y',String(origin.y-radius));
  fo.setAttribute('width',String(extent));fo.setAttribute('height',String(extent));
  fo.setAttribute('pointer-events','none');fo.setAttribute('aria-hidden','true');
  fo.setAttribute('class','combat-weapon-motion');
  const div=document.createElement('div');div.style.cssText='width:100%;height:100%;pointer-events:none';
  app.canvas.style.cssText='display:block;width:100%;height:100%';div.appendChild(app.canvas);fo.appendChild(div);
  host=fo;svg.appendChild(fo);clearTimeout(deadline);clearTimeout(waiting);
  const duration=mode==='sweep'?910:610,mult=distance/145,squash=mode==='sweep'?.67:1;
  let previous=-1,zero=null;
  function paint(frame){
   const t=Math.min(1,frame/(duration*FPS/1000)),p=motionPose(mode,t,hand);
   rig.position.set(spear?p.x/82*spear.reach-span:p.x*mult,p.y*mult);
   rig.rotation=p.angle;rig.scale.set(1,squash);blade.alpha=Math.min(1,Math.max(0,(1-t)*9));
   trail.clear();
   if(mode==='sweep'&&t>=.4&&t<=.81){
    const from=Math.max(.4,t-.13),to=Math.min(.74,t);
    if(to>from)for(let k=0;k<8;k++){
     const x=motionPose(mode,from+(to-from)*k/8,hand),y=motionPose(mode,from+(to-from)*(k+1)/8,hand);
     const tip=z=>[z.x*mult+Math.cos(z.angle)*span,z.y*mult+Math.sin(z.angle)*span*squash];
     trail.moveTo(...tip(x)).lineTo(...tip(y))
       .stroke({color:0xffc477,alpha:(k+1)/10*(1-Math.max(0,t-.65)/.19),width:Math.max(.5,distance*.023)});
    }
   }
   app.render();
  }
  function tick(now){
   if(cancelled||!fo.isConnected||!isCurrent()){release();return;}
   zero??=now;
   const frame=Math.floor((now-zero)*FPS/1000);
   if(now-zero>duration+45){release();return;}
   if(frame!==previous){paint(frame);previous=frame;}
   animation=requestAnimationFrame(tick);
  }
  paint(0);animation=requestAnimationFrame(tick);
 }
 // Visual failures cannot reject or delay combat. Existing cues remain available.
 const failed=error=>{
  if(cancelled)return;
  try{if(isCurrent())onFailure?.(error);}finally{release();}
 };
 // Cold WebGL startup can outlast a fast roll. Show direction while it loads;
 // finishing the roll cancels a blade that has not appeared on the board.
 waiting=setTimeout(()=>{if(isCurrent())onWaiting();},420);
 deadline=setTimeout(()=>failed(Error('Vapenrörelsen tog för lång tid att ladda.')),4500);
 start().catch(failed);
 return {stop:release,started:()=>!!host};
}

if(typeof window!=='undefined')window.aleaBattleWeaponMotion={play,weaponMotionModel};
