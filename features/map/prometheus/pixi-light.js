import {shadowState} from './shadow-state.js';
import {sunBudget} from './shadow-budget.js';
import {lampFrame} from './room-light.js';
import {environment} from './pixi-environment.js';
import {SpotLight,DirectionalLight, PointLight, PlaneGeometry, Box, Material3D, Mesh3D} from '@pixi/3d';

// Retain each local light's attenuation in the receiver. Shadows darken the map,
// and point lights give it a low-opacity reflection close to the projectile.
// Characters and visible architecture share a directional depth layer.
function catcherBit(gpu){
 const f=gpu?'let ':'float ',v=gpu?'vec3<f32>':'vec3';
 return {
  material:gpu?'var shade04=0.0; var spill04=vec3<f32>(0.0);':'float shade04=0.0; vec3 spill04=vec3(0.0);',
  lobePerLight:`
   shade04 = max(shade04,1.0-shadow);
   if (light.rangeSq>0.0) { spill04 += light.color * (attenuation * nDotL); }
  `,
  end:`
   ${f}lum04=max(max(spill04.r,spill04.g),spill04.b);
   ${f}glow04=min(0.37,lum04*0.117);
   ${f}ink04=0.41*shade04*(1.0-glow04);
   alpha=ink04+glow04;
   finalColor=(ink04*${v}(0.009,0.015,0.030)+glow04*spill04/max(lum04,0.001))/max(alpha,0.001);
  `
 };
}
// Vary the reflected colour at grazing angles, using the local position of
// the moving light. Specular streaks occupy the plane, not the character.
function wetBit(gpu){
 const b=catcherBit(gpu),f=gpu?'let ':'float ',v=gpu?'vec3<f32>':'vec3',w=gpu?'input.vPosition':'vPosition';
 b.lobePerLight=`
   if (light.rangeSq<=0.0){shade04=max(shade04,1.0-shadow);}
   if (light.rangeSq>0.0) {
    ${f}reflect05=pow(max(0.0, dot(viewDir,reflect(-lightDir,normal))),12.0);
    ${f}wave05=0.72+0.28*sin((${w}.z+material.mapZ)*93.0+sin((${w}.x+material.mapX)*19.0+(${w}.z+material.mapZ)*21.0));
    spill04+=light.color*(attenuation*nDotL*shadow*(0.6+3.1*reflect05*wave05));
   }`;
 b.end=b.end.replace('0.37','0.49').replace('0.41','0.55');
 return b;
}
const wet={name:'rain92',bindings:{material:{mapX:'f32',mapZ:'f32'}},gl:{fragment:wetBit(false)},gpu:{fragment:wetBit(true)}};
const catcher={
 name:'groundSun04',gl:{fragment:catcherBit(false)},gpu:{fragment:catcherBit(true)}
};
const classic=[[0xffebce,2.38,-.55,.91,.7],[0xbdd9ff,1.69,1,.48,.56],[0xffd69f,2.66,.35,.77,-1],[0x89c7ff,1.25,-.6,.59,-1]];
const sunlit=[[0xffdfae,4.14,.65,1.27,-.63],[0xb6d5ff,1.28,-.85,.54,.91],[0xffe5c4,1.36,.41,.42,1],[0xa8c6f4,1.16,-.6,.53,-1]];

const mapTilt=Math.sin(80*Math.PI/180);
const handColors={fire:0xff6d17,air:0xaadfff,water:0x249cff,earth:0xffc957};

// Convert the rig's local point using the same pose as the mesh. No emitter
// can outlive its visible actor. The source is shared by the 3D and FX passes.
export function emission(p,rect){
 const f=p.marker?.fire,hand=p.marker?.preparation??p.marker?.hand,charge=p.data?.charge;
 if(!p.shown||!(f?.strength>.01||hand&&charge>.005))return;
 const [x,y,z]=f?[f.x,f.y,f.z]:hand;
 const c=Math.cos(p.angle),s=Math.sin(p.angle),k=p.scale||1;
 const {r,cx,cy,cam}=rect;
 const time=f?.time||0;
 return {
   x:(p.x+(p.dx||0)-cx)/r+k*(c*x+s*z),
   y:(p.lift||0)+(p.terrainY||0)+k*y,
   z:(p.y+(p.dy||0)-cy)/r/(cam?1:mapTilt)+k*(c*z-s*x),
   color:f?0xff7624:handColors[p.data.clip]||handColors.air,
   power:f?f.strength*(3.05+.29*Math.sin(time*16.755)+.17*Math.sin(time*33.51)):1.4*charge
 };
}

// Clip the directional map to the actors in reach of the view. Snap the
// bounds in map metres, so panning doesn't move the grid under their feet.
function fitShadows(bounds,plane,items,{cam,cx,cy,r,roomBounds}){
 const x0=cx/r,z0=cy/r/(cam?1:mapTilt);
 let {left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,high=3}=roomBounds||{};
 for(const p of items){
   if(!p.shown||p.distant)continue;
   const x=p.x/r,z=p.y/r/(cam?1:mapTilt);
   const margin=3*Math.max(p.scale||1,p.model==='grave'?1.5:1);
   if(cam){
     const u=x-x0,v=z-z0,depth=u*cam.tx+v*cam.tz;
     const unit=cam.ortho?cam.k:cam.F/Math.max(.01,cam.D+cam.mid*cam.s-depth*cam.c);
     if(Math.abs(u*cam.tz-v*cam.tx)>cam.cw*.5/unit+margin||
       Math.abs(depth*cam.s+cam.mid*cam.c)>cam.ch*.5/unit+margin+(p.lift||0)+(p.terrainY||0))continue;
   }
   left=Math.min(left,x-margin);top=Math.min(top,z-margin);
   right=Math.max(right,x+margin);bottom=Math.max(bottom,z+margin);
   high=Math.max(high,(p.lift||0)+(p.terrainY||0)+margin);
 }
 plane.visible=Number.isFinite(left);
 if(!plane.visible)return;
 bounds.min.set(Math.floor(left)-x0,-1,Math.floor(top)-z0);
 bounds.max.set(Math.ceil(right)-x0,Math.ceil(high),Math.ceil(bottom)-z0);
 plane.position.set((bounds.min.x+bounds.max.x)/2,-.008,(bounds.min.z+bounds.max.z)/2);
 plane.scale.set(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z,1);
 plane.material.data.mapX=x0;
 plane.material.data.mapZ=z0;
}

export function lighting(view,quality='ultra',profile={},diagnostic){
 const upgraded=quality!=='base',cinema=quality==='real'||quality==='film',film=quality==='film';
 // REBIRTH II varies depth passes alone. Neither light nor reflection is removed.
 const sunShadows=diagnostic!=='noShadows'&&diagnostic!=='noSun';
 const fireShadows=film&&diagnostic!=='noShadows'&&diagnostic!=='noFire';
 const moon=[[0xb2d9ff,5.75,.62,1.30,-1],[0x9bc4ff,1.05,-.85,.54,.91],[0xffdba6,1.26,.41,.42,.90],[0xffb166,2.1,-.8,.33,-.77]];
 if(upgraded){
  view.shadowQuality=(quality==='ultra'||cinema)?'ultra':'high';
  view.shadowFilter=(quality==='ultra'||cinema)?'pcf-high':'pcf';
 }
 const bounds=Box.fromCenterSize({x:0,y:1,z:0},{x:19,y:7,z:19});
 const sources=(upgraded?sunlit:classic).map(([color,intensity,x,y,z],i)=>{
  const l=new DirectionalLight({intensity,color,castShadow:sunShadows&&upgraded&&i===0,
    shadow:{bounds,bias:.00032,normalBias:.004,update:1}});
  l.position.set(x,y,z);l.lookAt({x:0,y:0,z:0});
  return view.root.addChild(l);
 });
 if(!upgraded)return ()=>{};
 const track=sunShadows&&!profile.reference159?shadowState():null;
 const budget=sunShadows&&(film?track:profile.evalinBoard||profile.board151||profile.camera2)
   ?sunBudget(view,sources[0],profile,film):null;
 const plane=new Mesh3D({
  geometry:new PlaneGeometry({width:1,height:1}),
  material:new Material3D({extraBits:[cinema?wet:catcher],alphaMode:'blend',roughness:1}),
  castShadow:false,receiveShadow:true
 });
 plane.rotation.x=-Math.PI*.5;view.root.addChild(plane);
 const hitLight=view.root.addChild(new PointLight({color:0xffaf55,range:1.48,radius:.21,intensity:0}));
 const pool=[],fixtures=[];
 let phase,theme;
 return (now,items,rect,sample,surface,figureActor)=>{
   const next=environment(rect.timeOfDay);
   if(phase!==next||theme!==rect.cameraTheme){
     phase=next;theme=rect.cameraTheme;
     const indoor=theme==='chapel'||theme==='catacomb',forest=theme==='forest';
     const sun=indoor?.52:forest?.78:1;
     view.environment={skyColor:indoor?0xb7bdd6:phase.sky,
       groundColor:forest?0x70784c:phase.ground,intensity:phase.fill*(indoor?.8:1)};
     const sky=rect.timeOfDay==='night'||rect.timeOfDay==='evening'?moon:sunlit;
     for(const [i,l] of sources.entries()){
       const [color,intensity,x,y,z]=sky[i];
       l.color=i?color:phase.sun;
       l.intensity=i?intensity*(indoor?.8:1):phase.strength*sun;
       if(i)l.position.set(x,y,z);
       else l.position.set(...phase.dir);
       l.lookAt({x:0,y:0,z:0});
     }
   }
   const state=track?.(items,rect);
   if(!state?.fit)fitShadows(bounds,plane,items,rect);
   if(sample&&sunShadows){
     sample.sunFitReuse=!!state?.fit;
     if(film&&!budget){sample.sunSize=4096;sample.sunReuse=false;}
   }
   budget?.(now,items,rect,sample,state);
   if(rect.room?.village?.floor)plane.visible=false;
   // Broad light under a casting hand or an elemental. Reuse slots across
   // attacks. Film's second shadow map follows a real emitter.
   // Only lamps already admitted by the current view reach the custom
   // skin. The studio portrait and close inspection keep their own light.
   function reflectFire(p,source,k){
     if(!figureActor||p.model!=='fire'||!p.marker?.fire||rect.cam?.face||rect.backdrop?.inspect)return;
     for(const actor of items)if(actor.shown&&actor.model==='lyra'){
       figureActor(actor.id)?.reflectFire?.(source,k);
     }
   }
   let slot=0;
   for(const p of items){
     const source=cinema&&!rect.principals&&emission(p,rect);
     if(!source)continue;
     const lamp=pool[slot]??=view.root.addChild(new SpotLight({
       coneAngle:76,penumbra:.62,castShadow:fireShadows&&slot===0,
       shadow:{bias:.0005,normalBias:.004,update:1}
     }));
     const k=p.scale||1;
     lamp.visible=true;lamp.position.set(source.x,source.y,source.z);
     lamp.rotation.x=-Math.PI/2;
     lamp.color=source.color;lamp.intensity=source.power*k*k;
     lamp.range=k*3.45;lamp.radius=k*.55;
     reflectFire(p,source,k);
     slot++;
   }
   if(sample&&fireShadows&&!sunShadows)sample.fireOnly=slot>0;
   while(slot<pool.length)pool[slot++].visible=false;
   let n=0;
   function point(local,power,range,radius,height=0){
     const spot=fixtures[n++]??=view.root.addChild(new PointLight());
     spot.position.set(local.x,local.y+height,local.z);
     spot.color=local.color;spot.range=range;spot.intensity=power;
     spot.radius=radius;spot.visible=true;
   }
   // Room lamp heights are measured above the floor. Use each lens's
   // own authorised GAIA surface, just as groundPose does for the cast.
   function fixture(local){
     const y=surface?.(local.x+rect.cx/rect.r,local.z+rect.cy/rect.r);
     point(local,local.power,local.range,.26,Number.isFinite(y)?y:0);
   }
   if(rect.principals){
     // An elemental or charged hand can be just out of shot. Its position
     // already includes the actor's terrain height and flight, exactly once.
     const spill=p=>{
       if(n>=2)return;
       const source=emission(p,rect);
       if(!source)return;
       const k=p.scale||1;
       point(source,source.power*k*k*1.6,k*4.8,k*.43);
       reflectFire(p,source,k);
     };
     for(const p of items)spill(p);
     for(const p of rect.emitters)spill(p);
     for(const lamp of rect.localLights)fixture(lamp);
   }else if(cinema)for(const lamp of rect.room?.lamps||[]){
     fixture(lampFrame(lamp,rect,now));
   }
   while(n<fixtures.length)fixtures[n++].visible=false;
   const hit=items.find(p=>p.shown&&p.target&&!p.background&&p.kind!=='miss');
   hitLight.visible=false;
   const flame=hit?.model==='fire'&&hit.impact;
   if(!hit||!cinema&&!flame)return;
   const dt=hit.t-hit.beat;
   if(!(dt>=0&&dt<=.35))return;
   const a=hit.contact;
   if(a)hitLight.position.set(a.x,a.y,a.z);
   else hitLight.position.set((hit.x-rect.cx)/rect.r+.38*Math.sin(hit.angle),1.2,
     (hit.y-rect.cy)/rect.r+.38*Math.cos(hit.angle));
   hitLight.visible=true;
   hitLight.range=flame?2.45:1.48;
   hitLight.intensity=flame?flame.power*(5*Math.exp(-dt*32)+
     (flame.lethal?23:14)*Math.exp(-(((dt-(flame.lethal?.235:.15))/.085)**2))):7.6*Math.exp(-dt*17);
 };
}
