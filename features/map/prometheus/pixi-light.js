import {SpotLight,DirectionalLight, PointLight, PlaneGeometry, Box, Material3D, Mesh3D} from '@pixi/3d';

// Retain each local light's attenuation in the receiver. Shadows darken the map,
// and point lights give it a low-opacity reflection close to the projectile.
// Only the animated characters contribute depth to the sun map.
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
    ${f}wave05=0.72+0.28*sin(${w}.z*93.0+sin(${w}.x*19.0+${w}.z*21.0));
    spill04+=light.color*(attenuation*nDotL*shadow*(0.6+3.1*reflect05*wave05));
   }`;
 b.end=b.end.replace('0.37','0.49').replace('0.41','0.55');
 return b;
}
const wet={name:'rain05',gl:{fragment:wetBit(false)},gpu:{fragment:wetBit(true)}};
const catcher={
 name:'groundSun04',gl:{fragment:catcherBit(false)},gpu:{fragment:catcherBit(true)}
};
const classic=[[0xffebce,2.38,-.55,.91,.7],[0xbdd9ff,1.69,1,.48,.56],[0xffd69f,2.66,.35,.77,-1],[0x89c7ff,1.25,-.6,.59,-1]];
const sunlit=[[0xffdfae,4.14,.65,1.27,-.63],[0xb6d5ff,1.28,-.85,.54,.91],[0xffe5c4,1.36,.41,.42,1],[0xa8c6f4,1.16,-.6,.53,-1]];
export function lighting(view,quality='ultra'){
 const upgraded=quality!=='base',night=quality==='real'||quality==='film',film=quality==='film';
 const moon=[[0xb2d9ff,5.75,.62,1.30,-1],[0x9bc4ff,1.05,-.85,.54,.91],[0xffdba6,1.26,.41,.42,.90],[0xffb166,2.1,-.8,.33,-.77]];
 if(upgraded){
  view.environment={skyColor:0xb8d4ff,groundColor:0x96705a,intensity:.54};
  if(night)view.environment={skyColor:0x9bbfea,groundColor:0x6a5246,intensity:.38};
  view.shadowQuality=(quality==='ultra'||night)?'ultra':'high';
  view.shadowFilter=(quality==='ultra'||night)?'pcf-high':'pcf';
 }
 const bounds=Box.fromCenterSize({x:0,y:1,z:0},{x:19,y:7,z:19});
 for(const [i,[color,intensity,x,y,z]] of (night?moon:upgraded?sunlit:classic).entries()){
  const l=new DirectionalLight({intensity,color,castShadow:upgraded&&i===0,
    shadow:{bounds,bias:.00032,normalBias:.004,update:1}});
  l.position.set(x,y,z);l.lookAt({x:0,y:0,z:0});view.root.addChild(l);
 }
 if(!upgraded)return ()=>{};
 const plane=new Mesh3D({
  geometry:new PlaneGeometry({width:48,height:48}),
  material:new Material3D({extraBits:[night?wet:catcher],alphaMode:'blend',roughness:1}),
  castShadow:false,receiveShadow:true
 });
 plane.rotation.x=-Math.PI*.5;plane.position.y=-.008;view.root.addChild(plane);
 function point(color,range,radius){
  const light=new PointLight({color,range,radius,intensity:0,castShadow:false});
  view.root.addChild(light);return light;
 }
 function sconce(x,z,toX,toZ,intensity,shadows){
  const spot=new SpotLight({color:0xff9d42,intensity,range:6.25,radius:.52,coneAngle:61,penumbra:.73,
    castShadow:shadows,shadow:{bias:.0005,normalBias:.004,update:1}});
  spot.position.set(x,1.63,z);spot.lookAt({x:toX,y:.77,z:toZ});view.root.addChild(spot);return spot;
 }
 const warmA=night?sconce(-2.51,-3.95,-1.7,-.71,12,film):null;
 const warmB=night?sconce(5.2,-3.0,2.6,.15,9,false):null;
 const hitLight=night?point(0xffaf55,1.48,.21):null;
 // Labb 05 used four pre-programmed duels. Only verified contacts in this
 // fight may emit a flash. Magic lights are bound to their actual meshes.
 return (now,items,rect)=>{
   const t=now*.001;
   if(warmA)warmA.intensity=11.8+.41*Math.sin(7.7*t)+.18*Math.cos(21.3*t);
   if(warmB)warmB.intensity=8.9+.38*Math.cos(8.9*t)+.27*Math.sin(14.1*t);
   if(!hitLight)return;
   const hit=items.find(p=>p.target&&p.kind!=='miss');
   hitLight.intensity=0;
   if(!hit)return;
   const dt=hit.t-hit.beat;
   if(dt<0||dt>.35)return;
   const x=(hit.x-rect.cx)/rect.r,z=(hit.y-rect.cy)/rect.r;
   hitLight.position.set(x+.38*Math.sin(hit.angle),1.2,z+.38*Math.cos(hit.angle));
   hitLight.intensity=7.6*Math.exp(-dt*17);
 };
}
