import '../../src/styles/weapon-motion-preview.css';

const WIDTH=480, HEIGHT=230, ORIGIN=[135,135], TAU=Math.PI*2;
const MOTIONS={sweep:'Svep',thrust:'Stöt',projectile:'Projektil'};
const hints=Object.freeze({
 // Astrid's equipped Dödsbringaren override (720 × 900), not the master sword.
 'd656cb9b-833a-4ac9-a422-1b589dfaec23.webp':{grip:[.835,.178],tip:[.060,.988]},
 // Verified 900 px DEV catalogue art: grip mid-point to blade tip.
 'c000389b-68f2-4148-b1c5-577571941666.webp':{grip:[.853,.144],tip:[.042,.988]},
 'c227ddb4-478f-401e-84eb-fe00ec8ff5cb.webp':{grip:[.837,.170],tip:[.070,.985]},
 '80ae140a-fcd4-439c-8ac0-01d94f955971.webp':{grip:[.904,.121],tip:[.067,.974]},
 'eca455e5-3685-4f0b-b7a9-e2c0c0e6c315.webp':{grip:[.848,.167],tip:[.022,.968],edge:-1},
 'cc441df1-4137-4351-b477-69f0df42f303.webp':{grip:[.913,.093],tip:[.012,.981],edge:-1},
 '3db4c7b7-99fc-4e65-b75f-c6906d82ef93.webp':{grip:[.917,.125],tip:[.009,.99],edge:-1},
 // Near-combat spears: actual shaft and tip positions on their 900 px cutouts.
 '10503f15-48f7-4b6e-b5e6-9652bf756b22.webp':{grip:[.461,.557],tip:[.984,.019],hexThrust:true},
 '090c6c61-c8f2-47b7-b3a2-c558a829de60.webp':{grip:[.410,.625],tip:[.986,.012],hexThrust:true},
 'e74d6a89-f895-4877-93c4-b832484ebb16.webp':{grip:[.218,.767],tip:[.813,.137],edge:1,head:true},
 '01b381d4-359e-4aac-a048-7cf89c2fc505.webp':{grip:[.223,.754],tip:[.740,.165],edge:1,head:true}
});
let active=null, generation=0, stopRun=null;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function motionForWeapon(config={}){
 const {category,weaponClass,name,motion}=config;
 if(Object.hasOwn(MOTIONS,motion))return motion;
 if(category==='projectile'||category==='thrown')return 'projectile';
 if(['spjut','dolkar','slagsmal'].includes(weaponClass)||/^(pik|spetum)$/iu.test(name||''))return 'thrust';
 return 'sweep';
}
export function visualLength(value,mode){
 if(mode==='projectile')return 92;
 const n=String(value??'').trim();
 return n!==''&&Number.isFinite(Number(n))?88+clamp(Number(n),0,3)*27:115;
}
const sweepAngles=[[-149,0],[-168,.26],[-151,.37],[-107,.47],[-60,.57],[-27,.66],[-21,.79],[-25,1]];
export function motionPose(mode,t,hand='right'){
 t=clamp(t,0,1);
 if(mode==='projectile')return {x:48+t*265,y:-Math.sin(t*Math.PI)*11,angle:0};
 if(mode==='thrust'){
  const depth=t<.29?-17*t/.29:t<.60?-17+(t-.29)*99/.31:82*(1-(t-.60)/.4);
  return {x:depth,y:0,angle:0};
 }
 // Aligned sweep: the midpoint goes towards the target, not above it.
 const index=sweepAngles.findIndex(([,at])=>at>=t);
 let deg=sweepAngles[0][0];
 if(index>0){const [a,start]=sweepAngles[index-1], [b,end]=sweepAngles[index];deg=a+(b-a)*(t-start)/(end-start)}
 return {x:Math.sin(Math.PI*t)*22-6,y:0,angle:(deg+90)*TAU/360*(hand==='left'?-1:1)};
}
export function weaponMotionArtHint(reference){
 const basename=String(reference||'').split('/').pop();
 return Object.hasOwn(hints,basename)?hints[basename]:null;
}
export function spriteReflection(mode,hand,edge){
 // During the forward stroke, the right-hand sweep moves to the positive
 // side of the grip-to-tip axis, and the left-hand sweep to the negative.
 return mode==='sweep'&&((hand==='left')!==(edge===-1))?-1:1;
}
export function placeMotionArt(measured,width,height,swap=false){
 const flip=swap&&measured.estimated;
 const [grip,tip]=flip?[measured.tip,measured.grip]:[measured.grip,measured.tip];
 return {grip,axis:[(tip[0]-grip[0])*width,(tip[1]-grip[1])*height]};
}
function aimArt(view,swap=false){
 const {grip,axis}=placeMotionArt(view.measured,view.width,view.height,swap);
 view.blade.anchor.set(...grip);
 view.axis=axis;
}
function disposeView(view){
 view.app.destroy({removeView:true},{children:true,texture:false,textureSource:false});
 view.texture?.destroy(true);
}
function close(){
 generation++;stopRun?.();stopRun=null;
 if(active){disposeView(active);active=null}
}
function estimate(img){
 // Estimate the diagonal axis from visible pixels only, without modifying original art.
 const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,96,96);
 const rgba=ctx.getImageData(0,0,96,96).data, ps=[];
 for(let y=0;y<96;y++)for(let x=0;x<96;x++)if(rgba[(y*96+x)*4+3]>130)ps.push([x/95,y/95]);
 if(ps.length<25||ps.length>7500)return {grip:[.86,.13],tip:[.12,.86],estimated:true};
 const mean=[0,0];for(const p of ps){mean[0]+=p[0]/ps.length;mean[1]+=p[1]/ps.length}
 let xx=0,xy=0,yy=0;for(const p of ps){const x=p[0]-mean[0],y=p[1]-mean[1];xx+=x*x;xy+=x*y;yy+=y*y}
 const a=Math.atan2(2*xy,xx-yy)/2, u=[Math.cos(a),Math.sin(a)];
 if((u[0]-u[1])<0){u[0]*=-1;u[1]*=-1}
 const d=ps.map(p=>(p[0]-mean[0])*u[0]+(p[1]-mean[1])*u[1]).sort((a,b)=>a-b);
 const point=f=>mean.map((v,i)=>clamp(v+d[Math.floor((d.length-1)*f)]*u[i],0,1));
 return {grip:point(.94),tip:point(.015),estimated:true};
}
async function loadView(host,url,id,reference){
 const PIXI=await import('pixi.js');
 if(generation!==id||!host.isConnected)return null;
 const app=new PIXI.Application();
 await app.init({width:WIDTH,height:HEIGHT,preference:'webgl',backgroundAlpha:0,resolution:Math.min(devicePixelRatio||1,1.5),autoDensity:true,antialias:true,autoStart:false,sharedTicker:false});
 const view={app,texture:null};
 try{
  if(generation!==id||!host.isConnected){disposeView(view);return null}
  const img=new Image();img.crossOrigin='anonymous';img.src=url;await img.decode();
  if(generation!==id||!host.isConnected){disposeView(view);return null}
  view.texture=PIXI.Texture.from(img);
  const known=weaponMotionArtHint(reference);
  const measured=known||estimate(img);
  const stageBackground=new PIXI.Graphics(), marker=new PIXI.Graphics(), rig=new PIXI.Container(), blade=new PIXI.Sprite(view.texture);
  rig.addChild(blade);app.stage.addChild(stageBackground,rig,marker);
  Object.assign(view,{rig,blade,marker,measured,stageBackground,width:img.naturalWidth,height:img.naturalHeight});
  aimArt(view);
  host.replaceChildren(app.canvas);
  return view;
 }catch(error){disposeView(view);throw error}
}
function render(view,opts,t){
 const {rig,blade,marker,measured,stageBackground,axis,app}=view;
 const {mode,hand,mark,length}=opts, p=motionPose(mode,t,hand), span=visualLength(length,mode);
 const sz=span/Math.max(1,Math.hypot(...axis));
 const reflection=spriteReflection(mode,hand,measured.edge);
 rig.position.set(ORIGIN[0]+p.x,ORIGIN[1]+p.y);
 rig.rotation=p.angle;
 rig.scale.set(1,mode==='sweep'?.67:1);
 // Align asset axis first; local reflection tracks the selected hand/edge.
 blade.rotation=reflection*-Math.atan2(axis[1],axis[0]);
 blade.scale.set(sz,reflection*sz);
 marker.clear();stageBackground.clear();
 const contact=ORIGIN[0]+(mode==='projectile'?370-ORIGIN[0]:span+(mode==='thrust'?70:20));
 stageBackground.circle(contact,ORIGIN[1],22).stroke({color:0xc2a077,alpha:.40,width:1});
 stageBackground.circle(ORIGIN[0],ORIGIN[1],7).stroke({color:0xd9ae6e,alpha:.36,width:1});
 if(mark){
  const [x,y]=ORIGIN, gx=rig.x,gy=rig.y;
  marker.moveTo(x,y).lineTo(contact,ORIGIN[1]).stroke({color:0x9bdcf5,alpha:.65,width:1});
  marker.moveTo(contact-9,y-5).lineTo(contact,y).lineTo(contact-9,y+5).stroke({color:0x9bdcf5,alpha:.78,width:1});
  marker.circle(gx,gy,5).stroke({color:0xf9d489,width:2});
  marker.circle(contact,y,5).stroke({color:0xf3a58a,width:2});
  marker.circle(gx+Math.cos(p.angle)*span,gy+Math.sin(p.angle)*span*rig.scale.y,3).fill({color:0xc6f3ff});
 }
 app.render();
}
export function bindWeaponMotionPreview(panel,read){
 if(!panel||typeof read!=='function')return;
 const find=key=>panel.querySelector('[data-motion-'+key+']');
 const play=find('play'), stop=find('stop'), host=find('host'), status=find('status'), trial=find('trial');
 const hand=find('hand'), slow=find('slow'), mark=find('mark'), legend=find('legend');
 const orientation=document.createElement('button');
 orientation.type='button';orientation.className='smallbtn';
 orientation.textContent='Byt greppände';orientation.hidden=true;
 stop.insertAdjacentElement('afterend',orientation);
 let orientationSource=null, swapped=false;
 function clear(){close();host.replaceChildren();host.hidden=true;stop.hidden=true;legend.hidden=true;orientation.hidden=true;orientation.onclick=null}
 async function start(){
  clear();
  const data=read(),mode=trial.value||motionForWeapon(data),info=data.source(mode),id=generation;
  if(!info?.url){status.textContent=mode==='projectile'?'Ingen projektilbild vald.':'Ingen vapenbild vald.';return}
  host.hidden=false;stop.hidden=false;status.textContent='Laddar rörelseprov…';
  try{
   const view=await loadView(host,info.url,id,info.reference);
   if(!view||generation!==id)return;
   active=view;
   const opts={mode,hand:hand.value,mark:mark.checked,length:data.length};
   const canSwap=mode!=='projectile'&&view.measured.estimated;
   if(canSwap&&orientationSource!==info.url){orientationSource=info.url;swapped=false}
   if(canSwap&&swapped)aimArt(view,true);
   orientation.hidden=!canSwap;
   let previous=0;
   const paint=t=>{previous=t;opts.mark=mark.checked;render(view,opts,t);legend.hidden=!opts.mark};
   const lengthText=String(data.length??'').trim()!==''?' · Vapenlängd '+data.length:' · Standardlängd i provet';
   const describe=()=>{
    orientation.setAttribute('aria-pressed',String(canSwap&&swapped));
    const measured=view.measured;
    status.textContent=MOTIONS[mode]+(mode==='projectile'?'':lengthText)+
     (measured.head?' · Grepp och hammarhuvud utmärkta':measured.estimated?' · Grepp och träffände uppskattade':' · Grepp och spets utmärkta')+
     (canSwap&&swapped?' · Greppände bytt':'')+
     (mode==='sweep'&&measured.edge&&!measured.head?' · Egg kalibrerad':'')+'. Ingen träff eller parad simuleras.';
   };
   describe();
   orientation.onclick=()=>{
    if(active!==view||!canSwap)return;
    swapped=!swapped;aimArt(view,swapped);describe();paint(previous);
   };
   const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
   mark.onchange=()=>{if(active===view)paint(previous)};
   if(reduce){paint(mode==='sweep'?.50:.60);return}
   const duration=(mode==='sweep'?910:mode==='projectile'?440:610)*(slow.checked?2:1);
   let raf=0,started=null,last=-1;
   stopRun=()=>{cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',onHidden)};
   const onHidden=()=>{if(document.hidden){stopRun?.();stopRun=null}};
   document.addEventListener('visibilitychange',onHidden);
   const tick=now=>{
    if(active!==view||!panel.isConnected){if(active===view)clear();return}
    started??=now;
    const t=clamp((now-started)/duration,0,1), frame=Math.floor(t*duration*24/1000);
    if(frame!==last||t===1){paint(t);last=frame}
    if(t<1)raf=requestAnimationFrame(tick);else{stopRun?.();stopRun=null}
   };
   paint(0);raf=requestAnimationFrame(tick);
  }catch(error){
   if(generation!==id)return;
   clear();status.textContent='Förhandsvisningen kunde inte starta. Kontrollera bilden och att webbläsaren stöder WebGL.';
   console.warn('Weapon motion preview',error);
  }
 }
 play.onclick=start;stop.onclick=()=>{clear();status.textContent='Förhandsvisningen är stängd.'};
}
if(typeof window!=='undefined')window.aleaWeaponMotionPreview={bind:bindWeaponMotionPreview,close};
