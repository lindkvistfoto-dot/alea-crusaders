// PROMETHEUS 05. 04 rig, 58 rigid joints, 40 Hz rotation / position / axial length.
// One small z-buffer for the two figures. No map texture, DOM, WebGL or timer.
export const SIZE=352;
const tone=v=>Math.min(255,v/(.95+v*.00094));
const K=['parry','down','hit','miss'];
const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v));
const ease=x=>(x=clamp(x),x*x*(3-2*x));

export async function preload(){
  const url=new URL('./astrid-05.bin',import.meta.url);
  const response=await fetch(url);
  if(!response.ok)throw Error('PROMETHEUS rig');
  const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return rig(bytes);
}

export function rig(bytes){
 const [version,nv]=new Uint32Array(bytes,0,2);
 const runs=new Uint32Array(bytes,8,58);
 const ni=runs.reduce((a,b)=>a+b,0);
 const start=240+nv*14;
 if(version!==0x0504||start+ni*2+4*129*58*16!==bytes.byteLength)throw Error('PROMETHEUS format');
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
 const pos=new Float32Array(nv*6);
 const light=new Float32Array(nv*3);
 const depth=new Float32Array(SIZE**2);
 const shadow=new Float32Array(SIZE**2);
 const pixels=new Uint32Array(SIZE**2);
 let ca,sa;
 return draw;

 function draw(k,raw,angle,kit='right-shield'){
   ca=Math.cos(angle);sa=Math.sin(angle);
   const block=k==='parry'||k==='down';
   let t=raw;
   // Cut B holds the shield for another tenth of a second, then recovers.
   if(block&&t>=1.30)t=t<1.47?1.30+(t-1.30)*.07/.17:t-.1+.1*ease((t-1.82)/.72);
   pose(k,t);
   const fade=k==='down'?ease((t-2.70)/.36):0;
   if(fade)for(let j=40;j<58;j++){
     const i=j*16;
     mat[i+12]*=1-fade;
     mat[i+13]+=(Math.sqrt(3)/2-mat[i+13])*fade;
     mat[i+14]*=1-fade;
     for(let n=0;n<12;n++)mat[i+n]*=1-.999*fade;
   }
   // The chirality is fixed for the take, before world rotation and lighting.
   // Slot 45 shares the guard's animated hand origin, including during the fall.
   const side=kit.startsWith('left-')?-1:1,armed=kit.endsWith('-weapon');
   if(armed){
     const reach=ease((t-.75)/.50)*(1-ease((t-1.54)/.84));
     const fall=k==='down'?ease((t-1.46)/.77):0;
     const turn=-1.24+reach*1.52;
     const pitch=(.53-.29*reach)*(1-fall);
     const c=Math.cos(turn),s=Math.sin(turn),h=Math.cos(pitch),z=Math.sin(pitch);
     const scale=1-.999*fade;
     const prop=[-s,c,0,0,-c*z,-s*z,h,0,c*h,s*h,z,0];
     for(let i=0;i<12;i++)mat[45*16+i]=prop[i]*scale;
     for(let i=12;i<15;i++)mat[45*16+i]=mat[51*16+i];
   }
   const [x,y,contact]=block?[.346,.524,1.30]:[.126,.529,1.343];
   const pulse=k!=='miss'&&t>=contact?Math.exp(-(t-contact)*23)*(block?1.16:.31):0;
   return paint(side,armed,side*x*ca-y*sa,side*x*sa+y*ca,pulse,fade);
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

 // Joint-space normals, orthographic camera 80 degrees above the board. The
 // second projection uses the same geometry to cast a directional shadow.
 function paint(side,armed,fx,fy,flash,fade){
   const half=SIZE/2,unit=SIZE/5;
   for(let i=0;i<nv;i++){
     const joint=parts[i],d=joint*16,v=i*10,u=i*6;
     if(joint===(armed?44:45)||joint>=40&&fade===1){
       pos[u]=pos[u+3]=-100;
       continue;
     }
     const x=mesh[v],y=mesh[v+1],z=mesh[v+2];
     const a=mat[d]*x+mat[d+4]*y+mat[d+8]*z+mat[d+12];
     const b=mat[d+1]*x+mat[d+5]*y+mat[d+9]*z+mat[d+13];
     const h=mat[d+2]*x+mat[d+6]*y+mat[d+10]*z+mat[d+14];
     const X=ca*side*a-sa*b,Y=sa*side*a+ca*b;
     pos[u]=half+unit*X;
     pos[u+1]=half-unit*(Y+h*.17632698);
     pos[u+2]=h;
     pos[u+3]=half+unit*(X+.52*h);
     pos[u+4]=half-unit*(Y-.30*h);
     pos[u+5]=h;
     const nx=mesh[v+3],ny=mesh[v+4];
     const nz=mesh[v+5]/Math.max(.000001,mat[d+8]**2+mat[d+9]**2+mat[d+10]**2);
     const A=mat[d]*nx+mat[d+4]*ny+mat[d+8]*nz;
     const B=mat[d+1]*nx+mat[d+5]*ny+mat[d+9]*nz;
     const C=mat[d+2]*nx+mat[d+6]*ny+mat[d+10]*nz;
     const l=1/Math.sqrt(A*A+B*B+C*C+.000001);
     const F=(ca*side*A-sa*B)*l,G=(sa*side*A+ca*B)*l,H=C*l;
     const metal=mesh[v+9];
     const lit=Math.max(0,(-.52*F+.30*G+H)*.857);
     const specBase=Math.max(0,-.232*F+.046*G+.971*H);
     const fourth=specBase*specBase*specBase*specBase;
     const spec=fourth*fourth*fourth*fourth*fourth*fourth*(.32+metal);
     const rimBase=Math.max(0,.35*F-.85*G+.39*H);
     const rim=rimBase*rimBase*rimBase*rimBase;
     const glint=flash>.02?flash*Math.max(0,1-1.6*((X-fx)**2+(Y-fy)**2)):0;
     const shine=spec*141+glint*98;
     const base=.49+lit*.83;
     light[i*3]=mesh[v+6]*(base+.03)+shine+rim*37;
     light[i*3+1]=mesh[v+7]*(base+.04-lit*.10)+shine*.92+rim*73;
     light[i*3+2]=mesh[v+8]*(base+.20-lit*.29)+shine*.72+rim*108;
   }
   shadow.fill(-1);depth.fill(-1);pixels.fill(0);
   raster(3,shadow);
   for(let i=0;i<pixels.length;i++)if(shadow[i]>0)pixels[i]=0x90090408;
   raster(0,depth);
   return pixels;
 }

 // Screen-space barycentric interpolation. Both windings occur on the braids,
 // shield and cloth. Occlusion is resolved per pixel, never by actor sort order.
 function raster(offset,zbuf){
   for(let p=0;p<ni;p+=3){
     const u=faces[p]*6+offset,v=faces[p+1]*6+offset,w=faces[p+2]*6+offset;
     const ax=pos[u],bx=pos[v],cx=pos[w];
     const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx)));
     const right=Math.min(SIZE-1,Math.floor(Math.max(ax,bx,cx)));
     if(left>right)continue;
     const ay=pos[u+1],by=pos[v+1],cy=pos[w+1];
     const top=Math.max(0,Math.ceil(Math.min(ay,by,cy)));
     const bottom=Math.min(SIZE-1,Math.floor(Math.max(ay,by,cy)));
     if(top>bottom)continue;
     const dx=bx-ax,dy=by-ay,ex=cx-ax,ey=cy-ay;
     const det=dx*ey-dy*ex;
     if(Math.abs(det)<.0001)continue;
     for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
       const b=((x-ax)*ey-(y-ay)*ex)/det;
       if(b<0||b>1)continue;
       const c=((y-ay)*dx-(x-ax)*dy)/det,a=1-b-c;
       if(c<0||a<0)continue;
       const z=a*pos[u+2]+b*pos[v+2]+c*pos[w+2],i=y*SIZE+x;
       if(z<=zbuf[i])continue;
       zbuf[i]=z;
       if(offset)continue;
       const k=u/2,m=v/2,n=w/2;
       const cast=Math.round(x+z*SIZE*.104)+SIZE*Math.round(y+z*SIZE*.0952654);
       const shade=shadow[cast]>z+.034 ? .65 : 1;
       const red=shade*(a*light[k]+b*light[m]+c*light[n]);
       const green=shade*(a*light[k+1]+b*light[m+1]+c*light[n+1]);
       const blue=shade*(a*light[k+2]+b*light[m+2]+c*light[n+2]);
       pixels[i]=0xff000000|tone(red)|tone(green)<<8|tone(blue)<<16;
     }
   }
 }
}
