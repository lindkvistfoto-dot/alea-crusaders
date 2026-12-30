// PROMETHEUS 38. Original shells, 05 motion, 58 rigid joints, 40 Hz rotation / position / axial length.
// One pose for both figures. The CPU backend owns a shared z-buffer.
import {bakeMotion,poseTime,secondary,withTabard} from './secondary.js';
import {articulate} from './anatomy.js';
import {presence,livingPose} from './life.js';
import {IMPACT} from './coin.js';
import {gravePose} from './grave-model.js';
import {GRAVE_SPAN} from './grave-space.js';
import {duelRig} from './rigs.js';
import {widths} from './quality.js';
export const SIZE=widths[2];
const tone=v=>v<190?v:255-4225/(v-125);
const K=['parry','down','hit','miss'];
const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v));
const ease=x=>(x=clamp(x),x*x*(3-2*x));

export async function preload(ceiling){
  const response=await fetch(duelRig.source);
  if(!response.ok)throw Error('PROMETHEUS rig');
  const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return rig(bytes,ceiling);
}

export function rig(bytes,ceiling=SIZE){
 if(!widths.includes(ceiling))throw Error("PROMETHEUS quality");
 const [version,nv]=new Uint32Array(bytes,0,2);
 const runs=new Uint32Array(bytes,8,58);
 const ni=runs.reduce((a,b)=>a+b,0);
 const start=240+nv*14;
 if(version!==duelRig.format||start+ni*2+4*129*58*16!==bytes.byteLength)throw Error('PROMETHEUS format');
 const move=new Int16Array(bytes,start+ni*2);
 const mat=new Float32Array(58*16);

 const vertices=new DataView(bytes,240,nv*14);
 const mesh=new Float32Array(nv*10),parts=new Uint8Array(nv);
 const faces=new Uint16Array(bytes,start,ni);
 for(let j=0,p=0;j<58;j++){
   for(let end=p+runs[j];p<end;p++)parts[faces[p]]=j;
 }
 for(let i=0;i<nv;i++){
   for(let a=0;a<3;a++){
     mesh[i*10+a]=vertices.getInt16(i*14+2*a,true)/13000;
     mesh[i*10+a+3]=vertices.getInt8(i*14+6+a)/127;
     mesh[i*10+a+6]=vertices.getUint8(i*14+10+a);
   }
   mesh[i*10+9]=vertices.getUint8(i*14+13)/128;
 }

 const full=withTabard(mesh,parts,faces);
 const models=[17,34].slice(0,ceiling===widths[0]?1:2).map(d=>simplify(full.mesh,full.parts,full.faces,d));
 if(ceiling===SIZE)models.push(full);
 const tracks=bakeMotion(K,(k,t)=>{pose(k,t);return mat;});
 pose('miss',0);
 const animate=secondary(models,tracks,mat);
 const scratch=new Float32Array(Math.max(...models.map(m=>m.parts.length))*6);
 const pixels=new Uint32Array(ceiling*ceiling),depth=new Float32Array(ceiling*ceiling);
 const D=112,shade=new Float32Array(D*D),cover=new Float32Array(D*D),tmp=new Float32Array(D*D);
 let ca,sa,side,guardSide,span;
 // attachSkin supports the earlier PSK1 adapter. The DEV worker uses the
 // whole-pair GPU path or the CPU renderer.
 let skin,gpu;
 // Motion supplies one immutable frame description to either backend. The
 // arrays are borrowed until the next sample. No simulation happens in GL.
 draw.attachGPU=fn=>{gpu=fn;draw.gpuFailed=null;};
 draw.attachSkin=fn=>{skin=fn;};
 draw.backend='CPU';
 return draw;
 function draw(k,raw,angle,kit='right-shield',width=ceiling,pass='both',motion=true,life=null,incoming=false,defense=null,grave=null,attempt){
   span=grave?GRAVE_SPAN:5;
   const solo=grave?.distance===0,kind=k;
   if(solo)k='miss';
   ca=Math.cos(angle);sa=Math.sin(angle);
   const block=!incoming&&(k==='parry'||k==='down');
   const t=incoming||solo?0:poseTime(k,raw);
   pose(incoming?'miss':k,t);
   if(!incoming&&k==='down'&&t>1.87)fallen(t);
   const sealed=!incoming&&k==='down'&&raw>=IMPACT;

   // Choose the bind pose once in model space. Bearings never change hands.
   side=kit.startsWith('left-')?-1:1;
   const armed=kit.endsWith('-weapon'),dual=kit.endsWith('-dual');
   guardSide=(armed?side:-side)*(kit.includes('-same-')?-1:1);
   // At rest use the original crown, head angle and wrist silhouette. Blend
   // the two linked tracks identically before the animated weight transfer.
   const rest=1-ease((t-.05)/.66)+ease((t-2.37)/.71);
   for(const joint of [28,31])rotateZ(joint,-.46*rest);
   const tilt=-.75*(1-(k==='down'?ease((t-1.42)/.92):0));
   for(let i=42*16;i<42*16+3;i++){
     const y=mat[i+4],z=mat[i+8];
     mat[i+4]=y*Math.cos(tilt)+z*Math.sin(tilt);
     mat[i+8]=z*Math.cos(tilt)-y*Math.sin(tilt);
   }
   if(!armed){
     // Lift the carved face of the guard's disc into the key light.
     const i=44*16;
     const a=.23*rest,co=Math.cos(a),si=Math.sin(a);
     for(const j of [i,i+4,i+8]){
       const y=mat[j+1],z=mat[j+2];
       mat[j+1]=y*co+z*si;mat[j+2]=-y*si+z*co;
     }
   }
   if(!armed&&block&&!attempt){
     // Turn the full chain around the shoulder, then pivot the disc about
     // the hand. Both segment lengths and the palm offset stay fixed.
     const reach=ease((t-.85)/.43)*(1-ease((t-1.355)/(k==='down' ? .12 : .49)));
     for(const j of [49,50,51,44])pivot(j,49,-.18*reach);
     pivot(44,51,-1.21*reach);
   }
   if(armed||dual){
     const reach=ease((t-.75)/.50)*(1-ease((t-1.54)/.84));
     const fall=k==='down'?ease((t-1.46)/.77):0;
     const turn=(dual?(-3.29+.48*reach):-1.24+reach*1.52)+
       (dual?2.16:-1.6)*(k==='down'?ease((t-1.93)/.72):0);
     const pitch=(dual ? .20+.48*reach : .53-.29*reach)*(1-fall);
     const c=Math.cos(turn),s=Math.sin(turn),h=Math.cos(pitch),z=Math.sin(pitch);
     const prop=[-s,c,0,0,-c*z,-s*z,h,0,c*h,s*h,z,0];
     for(let i=0;i<12;i++)mat[45*16+i]=prop[i];
     for(let i=12;i<15;i++)mat[45*16+i]=mat[(dual?57:51)*16+i];
   }
   const contact=incoming||block?1.30:1.343;
   const pulse=k!=='miss'&&raw>=contact?Math.exp(-(raw-contact)*23)*
     (k==='parry'?1.16:defense==='armor'?.68:.31):0;
   const level=Math.min(models.length-1,width===SIZE?2:width===widths[1]?1:0);
   if(!solo&&(pass!=='guard'||incoming)){
     const p=presence(k,raw,life);
     animate(level,mat,k,incoming&&raw>=3.14?3.14:raw,motion,p);
     livingPose(mat,p,dual);
     // The 37 landing moves the whole upper body and preserves both ankles.
     // Solve the 11 shoulder and knee chains first. A defence uses the
     // neutral pose here, then 38/39 drive the incoming reaction below.
     if(motion)articulate(mat,incoming?'miss':k,t,p);
     if(!incoming&&motion)duelRig.animate(mat,raw,contact);
   }
   if(!grave&&!incoming&&k==='parry'&&defense)duelRig.guardParry(mat,raw,defense,dual,side,guardSide);
   if(!grave&&!incoming&&attempt)duelRig.guardParry(mat,raw,attempt,dual,side,guardSide,contact);
   const [x,y]=incoming?duelRig.guardAttack(mat,raw,k,defense,dual,side,guardSide,attempt):
     block?[side*.346,.524]:[side*.126,.529];
   let shift=0,spirit;
   if(grave){
     // A corner contact is farther from the centroid than a flat edge.
     // Bridge the extra distance during the lunge, never by resizing a rig.
     const {model,distance,weak}=grave;
     const lunge=ease((raw-.65)/.62)*(1-ease((raw-1.54)/.87));
     shift=Math.sqrt(3)/2-distance/2+(!incoming&&!solo?(distance-2)*lunge:0);
     if(!solo)for(let i=0;i<40;i++)mat[i*16+13]+=shift;
     if(pass!=='hero'&&!sealed){
       const p=gravePose(model.rig,kind,raw,incoming,defense,life,solo,weak);
       const y=solo?0:distance/2-(incoming?(distance-2)*lunge:0);
       spirit={model,p,y,level};
     }
   }
   // The offline portrait camera borrows the pose for this call only.
   if(typeof pass==='function')return pass(models[level],mat,side,guardSide,armed,dual,sealed);
   if(gpu&&!grave){
     try{
       const image=gpu({model:models[models.length-1],pose:mat,width:widths[level],pass,
         ca,sa,side,guardSide,armed,dual,span,fx:x*ca-y*sa,fy:x*sa+y*ca,flash:pulse});
       draw.backend='Astrid 77 · GPU';
       return image;
     }catch{
       const lost=gpu;
       gpu=null;draw.gpuFailed='gpu-frame';
       try{lost.dispose?.();}catch{/* CPU still owns this pose. */}
     }
   }
   return paint(models[level],widths[level],armed,dual,x*ca-(y+shift)*sa,
     x*sa+(y+shift)*ca,pulse,sealed,pass,motion,grave,spirit,solo);
 }
 function pose(k,t){
  const ff=clamp(t*40,0,127.9999),ix=Math.floor(ff),f=ff-ix,step=58*8,offset=(K.indexOf(k)*129+ix)*step;
  for(let j=0;j<58;j++){
    let p=offset+j*8,q=p+step,d=j*16;
    let b=move[p]*move[q]+move[p+1]*move[q+1]+move[p+2]*move[q+2]+move[p+3]*move[q+3]<0?-f:f;
    let x=move[p]*(1-f)+move[q]*b,y=move[p+1]*(1-f)+move[q+1]*b,z=move[p+2]*(1-f)+move[q+2]*b,w=move[p+3]*(1-f)+move[q+3]*b;
    let v=2/(x*x+y*y+z*z+w*w),l=((1-f)*move[p+7]+move[q+7]*f)/8192;
    mat[d]=1-v*(y*y+z*z);mat[d+1]=v*(x*y+w*z);mat[d+2]=v*(x*z-w*y);mat[d+3]=0;
    mat[d+4]=v*(x*y-w*z);mat[d+5]=1-v*(x*x+z*z);mat[d+6]=v*(y*z+w*x);mat[d+7]=0;
    mat[d+8]=l*v*(x*z+w*y);mat[d+9]=l*v*(y*z-w*x);mat[d+10]=l*(1-v*(x*x+y*y));mat[d+11]=0;
    for(let a=0;a<3;a++)mat[d+12+a]=(move[p+4+a]*(1-f)+move[q+4+a]*f)/8192;
    mat[d+15]=1;
  }
 }

 // Align one rigid segment with a ground direction. Carry its endpoint to
 // the next joint, preserving the original segment length and axial twist.
 function aim(j,x,y,z,blend){
   const off=j*16,tip=off+8;
   const length=Math.hypot(mat[tip],mat[tip+1],mat[tip+2]);
   const a=mat[tip]/length,b=mat[tip+1]/length,c=mat[tip+2]/length;
   const d=a+(x-a)*blend,e=b+(y-b)*blend,f=c+(z-c)*blend;
   const n=Math.hypot(d,e,f);
   const u=(b*f-c*e)/n,v=(c*d-a*f)/n,w=(a*e-b*d)/n;
   const q=1/(1+(a*d+b*e+c*f)/n);
   for(let p=off;p<=tip;p+=4){
     const X=v*mat[p+2]-w*mat[p+1],Y=w*mat[p]-u*mat[p+2],Z=u*mat[p+1]-v*mat[p];
     mat[p]+=X+q*(v*Z-w*Y);mat[p+1]+=Y+q*(w*X-u*Z);mat[p+2]+=Z+q*(u*Y-v*X);
   }
   for(let i=0;i<3;i++)mat[off+28+i]=mat[off+12+i]+mat[tip+i];
 }

 function fallen(t){
   // Move the hips to the centre of the seal while the guard is falling.
   const ground=ease((t-1.87)/.78);
   const hit=ease((t-IMPACT)/.10);
   const flick=hit*(1-ease((t-IMPACT-.10)/.32));
   for(let j=40;j<58;j++){
     const d=j*16+12;
     mat[d]-=.174*ground;mat[d+1]-=.139*ground;
   }
   // The detached disc lands flat beside the torso.
   mat[44*16+12]+=.81*ground;mat[44*16+13]+=.145*ground;
   const legs=ground*(.32+.68*hit);
   aim(46,-.45,-.89,.09,legs);
   aim(47,-.64,-.77,-.16,legs);
   aim(52,-.92,-.39,.09,legs);
   aim(53,-.83,-.55,-.16,legs);
   aim(49,.63,-.78,-.18,ground);
   aim(50,.42,-.9,.05,ground);
   aim(55,-.77,.62,-.18,ground);
   aim(56,-.84,.54,.06,ground);
   for(const foot of [48,54]){
     const a=ground*.06+hit*.95+flick*(foot===48 ? .21 : .12);
     const co=Math.cos(a),si=Math.sin(a);
     rotateZ(foot,(foot===48?1.06:-.45)*flick);
     for(let i=foot*16+4;i<foot*16+7;i++){
       const y=mat[i],z=mat[i+4];
       mat[i]=y*co-z*si;mat[i+4]=y*si+z*co;
     }
   }
 }

 function pivot(joint,origin,angle){
   const p=joint*16+12,o=origin*16+12;
   const x=mat[p]-mat[o],y=mat[p+1]-mat[o+1];
   mat[p]=mat[o]+x*Math.cos(angle)-y*Math.sin(angle);
   mat[p+1]=mat[o+1]+x*Math.sin(angle)+y*Math.cos(angle);
   rotateZ(joint,angle);
 }

 function rotateZ(joint,angle){
   const c=Math.cos(angle),s=Math.sin(angle);
   for(let i=joint*16;i<joint*16+12;i+=4){
     const x=mat[i],y=mat[i+1];
     mat[i]=x*c-y*s;mat[i+1]=y*c+x*s;
   }
 }

 // A low-resolution ground plane keeps soft contact shadows even in the
 // lightest mode. No map data is ever transferred to the worker.
 function contact(joint,radius,strength){
   const d=joint*16+12,x=mat[d]*(joint<40?side:guardSide),y=mat[d+1];
   const u=D*(.5+(ca*x-sa*y)/span),v=D*(.5-(sa*x+ca*y)/span);
   const r=D*radius/span;
   for(let j=Math.max(0,Math.floor(v-r));j<=Math.min(D-1,v+r);j++){
     for(let i=Math.max(0,Math.floor(u-r));i<=Math.min(D-1,u+r);i++){
       const q=Math.max(0,1-((u-i)**2+(v-j)**2)/(r*r)),p=j*D+i;
       cover[p]=1-(1-cover[p])*(1-q*q*strength);
     }
   }
 }

 function ground(n,pass,grave,solo){
   for(let p=D;p<D*D-D;p++)tmp[p]=.25*(cover[p-1]+cover[p+1])+.5*cover[p];
   for(let p=D;p<D*D-D;p++)cover[p]=.25*(tmp[p-D]+tmp[p+D])+.5*tmp[p];
   if(!solo&&pass!=='guard'){
     contact(0,.75,.73);contact(18,.27,.87);contact(23,.27,.87);
   }
   if(!grave&&pass!=='hero'){
     contact(40,.78,.70);contact(48,.265,.88);contact(54,.265,.88);
     if(mat[42*16+14]<.6)contact(42,.38,.63);
   }
   const scale=(D-1)/n;
   for(let y=0;y<n;y++){
     const Y=y*scale,j=Y|0,b=Y-j;
     for(let x=0;x<n;x++){
       const X=x*scale,i=X|0,a=X-i,k=j*D+i;
       let alpha=(1-b)*(cover[k]+a*(cover[k+1]-cover[k]))+
                    b*(cover[k+D]+a*(cover[k+D+1]-cover[k+D]));
       // Fade the long shadow of a 3.25 m silhouette at the canvas edge.
       if(grave&&alpha>0)alpha*=ease(Math.min(x,y,n-1-x,n-1-y)/(n*.115));
       pixels[y*n+x]=alpha>.002?((alpha*248)<<24)|0x070405:0;
     }
   }
 }

 function paint(model,n,armed,dual,fx,fy,flash,sealed,pass,motion,grave,spirit,solo){
   const {mesh,parts,faces}=model;
   const unit=n/span,half=n/2,pt=scratch;
   let body;
   if(skin&&!solo&&pass!=='guard'){
     try{
       body=skin(mat,widths.indexOf(n),n,ca,sa,side,span);
     }catch{
       skin=null;
     }
   }
   draw.backend=body?'Astrid 77 · WebGL2':'CPU';
   shade.fill(-2);cover.fill(0);
   if(!solo&&!(grave&&pass==='guard'))for(let i=0;i<parts.length;i++){
     const cloth=parts[i]===58,joint=cloth?1:parts[i],d=joint*16,v=i*10,u=i*6;
     if(body&&joint<40&&joint!==28&&joint!==34&&joint!==31&&joint!==37){
       pt[u]=-100;continue;
     }
     if(cloth&&!motion){pt[u]=-100;continue;}
     if(((grave||pass==='hero')&&joint>=40)||(pass==='guard'&&joint<40)||
        (joint===44&&(armed||sealed))||(joint===45&&(sealed||(!armed&&!dual)))){
       pt[u]=-100;
       continue;
     }
     const sign=joint<40?side:guardSide;
     const x=mesh[v],y=mesh[v+1],z=mesh[v+2];
     const a=sign*(mat[d]*x+mat[d+4]*y+mat[d+8]*z+mat[d+12]);
     const b=mat[d+1]*x+mat[d+5]*y+mat[d+9]*z+mat[d+13];
     const h=mat[d+2]*x+mat[d+6]*y+mat[d+10]*z+mat[d+14];
     const X=ca*a-sa*b,Y=sa*a+ca*b;
     pt[u]=half+unit*X;
     pt[u+1]=half-unit*(Y+h*.17632698);
     pt[u+2]=h;
     const sx=(D*(.5+(X+.55*h)/span))|0,sy=(D*(.5-(Y-.49*h)/span))|0;
     if(sx>0&&sy>0&&sx<D-1&&sy<D-1){
       const p=sx+sy*D;
       if(h>shade[p])shade[p]=h;
       const opacity=.42;
       if(cover[p]<opacity){
         for(let q=p-D;q<=p+D;q+=D){
           cover[q]=Math.max(cover[q],opacity);
           cover[q+1]=Math.max(cover[q+1],opacity*.76);
           cover[q-1]=Math.max(cover[q-1],opacity*.76);
         }
       }
     }
     const nx=mesh[v+3],ny=mesh[v+4];
     const nz=mesh[v+5]/Math.max(.000001,mat[d+8]**2+mat[d+9]**2+mat[d+10]**2);
     const A=sign*(mat[d]*nx+mat[d+4]*ny+mat[d+8]*nz);
     const B=mat[d+1]*nx+mat[d+5]*ny+mat[d+9]*nz;
     const C=mat[d+2]*nx+mat[d+6]*ny+mat[d+10]*nz;
     const l=1/Math.sqrt(A*A+B*B+C*C+.000001);
     const F=(ca*A-sa*B)*l,G=(sa*A+ca*B)*l,H=C*l;
     const metal=mesh[v+9];

     // Warm key from the upper left and a restrained cool edge opposite.
     const lit=Math.max(0,-.496*F+.471*G+.73*H);
     const rimBase=Math.max(0,.83*F+.42*G+.35*H);
     const rim=rimBase*rimBase*rimBase*rimBase;
     const specBase=Math.max(0,-.274*F+.167*G+.947*H);
     const fourth=specBase*specBase*specBase*specBase;
     const spec=fourth*fourth*fourth*fourth*fourth*fourth*fourth;
     const flashLight=flash>.02?flash*Math.max(0,1-3*((X-fx)**2+(Y-fy)**2)):0;
     const shine=spec*(61+metal*151)+flashLight*38;
     const base=(joint===44 ? .34 : .204)+.785*lit+.074*Math.max(H,0);
     const edge=rim*(.25+.75*metal);
     pt[u+3]=mesh[v+6]*(base+.012)+shine+edge*62;
     pt[u+4]=mesh[v+7]*(base+.028-.08*lit)+shine*.92+edge*74;
     pt[u+5]=mesh[v+8]*(base+.06-.18*lit)+shine*.82+edge*108;
   }
   // The visible GPU surface contributes to the same contact-shadow atlas.
   if(body){
     const scale=D/n;
     for(let i=0;i<n*n;i++){
       const alpha=body[4*i+3];
       if(!alpha)continue;
       const z=alpha*(4/255)-1;
       const x=Math.floor(i%n*scale+z*.55*D/span);
       const y=Math.floor(Math.floor(i/n)*scale+z*.666327*D/span);
       if(x<0||y<0||x>=D||y>=D)continue;
       const p=y*D+x;
       shade[p]=Math.max(shade[p],z);
       cover[p]=Math.max(cover[p],.42);
     }
   }
   let ghost;
   if(spirit){
     const {model,p,y,level}=spirit;
     ghost=model.project(model.models[level],p,side,y,ca,sa,n,span,shade,cover,D,flash);
   }
   ground(n,pass,grave,solo);depth.fill(-1,0,n*n);
   if(body)for(let i=0;i<n*n;i++){
     const off=i*4,alpha=body[off+3];
     if(!alpha)continue;
     depth[i]=alpha*(4/255)-1;
     pixels[i]=0xff000000|body[off]|body[off+1]<<8|body[off+2]<<16;
   }
   if(!solo&&!(grave&&pass==='guard'))raster(faces,n);
   if(ghost)raster(ghost.faces,n,ghost.points,true);
   return pixels.subarray(0,n*n);
 }

 function raster(faces,n,pt=scratch,floor=false){
   const scale=D/n;
   for(let p=0;p<faces.length;p+=3){
     const u=faces[p]*6,v=faces[p+1]*6,w=faces[p+2]*6;
     const ax=pt[u],bx=pt[v],cx=pt[w];
     const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx)));
     const right=Math.min(n-1,Math.floor(Math.max(ax,bx,cx)));
     if(left>right)continue;
     const ay=pt[u+1],by=pt[v+1],cy=pt[w+1];
     const top=Math.max(0,Math.ceil(Math.min(ay,by,cy)));
     const bottom=Math.min(n-1,Math.floor(Math.max(ay,by,cy)));
     if(top>bottom)continue;
     const dx=bx-ax,dy=by-ay,ex=cx-ax,ey=cy-ay;
     const det=dx*ey-dy*ex;
     if(Math.abs(det)<.0001)continue;
     for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
       const b=((x-ax)*ey-(y-ay)*ex)/det;
       if(b<0||b>1)continue;
       const c=((y-ay)*dx-(x-ax)*dy)/det,a=1-b-c;
       if(c<0||a<0)continue;
       const z=a*pt[u+2]+b*pt[v+2]+c*pt[w+2],i=y*n+x;
       if(z<=depth[i]||floor&&z<0)continue;
       depth[i]=z;
       const cast=((x*scale+z*(.55*D/span))|0)+D*((y*scale+z*(.666327*D/span))|0);
       const occlusion=shade[cast]>z+.095 ? .61 : 1;
       const light=occlusion*(.69+.31*Math.min(1,z*2.7));
       const red=light*(a*pt[u+3]+b*pt[v+3]+c*pt[w+3]);
       const green=light*(a*pt[u+4]+b*pt[v+4]+c*pt[w+4]);
       const blue=light*(a*pt[u+5]+b*pt[v+5]+c*pt[w+5]);
       pixels[i]=0xff000000|tone(red)|tone(green)<<8|tone(blue)<<16;
     }
   }
 }
}

// Build the two cheaper meshes once, preserving joints and material seams.
// Only indices, vertices and image resolution change, never the sampled pose.
function simplify(mesh,parts,faces,density){
 const source=new Map(),vertices=new Float32Array(mesh.length);
 const joints=new Uint8Array(parts.length),index=new Uint16Array(parts.length);
 const count=new Uint16Array(parts.length);
 for(let i=0;i<parts.length;i++){
   const off=i*10,joint=parts[i];
   const cells=joint===28||joint===45?density*4:joint===5||joint===34||joint===44?density*1.35:density;
   let key=joint;
   for(let a=0;a<3;a++)key=key*256+128+Math.round(mesh[off+a]*cells);
   for(let a=6;a<9;a++)key=key*8+Math.round(mesh[off+a]/64);
   let v=source.get(key);
   if(v===undefined){
     v=source.size;source.set(key,v);joints[v]=joint;
   }
   index[i]=v;count[v]++;
   for(let a=0;a<10;a++)vertices[v*10+a]+=mesh[off+a];
 }
 for(let i=0;i<source.size;i++)for(let a=0;a<10;a++)vertices[i*10+a]/=count[i];
 const tris=new Uint16Array(faces.length);
 let length=0;
 for(let p=0;p<faces.length;p+=3){
   const u=index[faces[p]],v=index[faces[p+1]],w=index[faces[p+2]];
   if(u===v||v===w||w===u)continue;
   tris[length++]=u;tris[length++]=v;tris[length++]=w;
 }
 return {mesh:vertices.slice(0,source.size*10),parts:joints.slice(0,source.size),faces:tris.slice(0,length)};
}

// Render only the defeated actor and crop around its own hex. The other
// actor and its shadow are excluded before the crop in both directions.
export function guardFrame(draw,t,angle,kit,width,incoming=false,grave=null){
  const pixels=draw('down',t,angle,kit,width,incoming?'hero':'guard',true,null,incoming,null,grave);
  const radius=(incoming?-1:1)*width*(grave?grave.distance/GRAVE_SPAN:Math.sqrt(3)/5)/2;
  const n=grave?Math.round(width*2.5/GRAVE_SPAN):width/2;
  const left=Math.round((width-n)/2-Math.sin(angle)*radius);
  const top=Math.round((width-n)/2-Math.cos(angle)*radius);
  const out=new Uint32Array(n*n);
  for(let row=0;row<n;row++){
    const start=(top+row)*width+left;
    out.set(pixels.subarray(start,start+n),row*n);
  }
  return out.buffer;
}
