// Offline inspection only. No imports from the game client.
// All positions refer to the authored poses used by the 80 degree renderer.
const PI=Math.PI,rad=PI/180,clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const ease=x=>(x=clamp(x),x*x*(3-2*x));
export function motion(t){
 const u=clamp((t-7.5)/14.6),d=.105;
 const f=u<d?u*u/(2*d*(1-d)):u>1-d?1-(1-u)**2/(2*d*(1-d)):(u-d*.5)/(1-d);
 const crane=ease((t-5.0)/2.5);
 const az=(30+60*crane+360*f)*rad;
 const el=(80*(1-crane)+crane*(5.7+4*Math.cos(az)**4))*rad;
 const angle=az/rad;
 const bump=(a,b)=>Math.exp(-(Math.min(Math.abs(angle-a),Math.abs(angle-a-360),Math.abs(angle-a+360))**2)/(b*b));
 const span=3.12+crane*(.02+.56*bump(156,37)+.37*bump(334,34)+.96*bump(291,18));
 const target=.97;
 const play=clamp((t-14.47)*.87,0,3.14);
 return {az,el,span,target,play}
}

// Orthogonal axes in the horizontal plane. The camera moves on a circle
// and always looks at the same point, 0.97 m above the middle of the pair.
export function portrait(width,height){
 const pixels=new Uint32Array(width*height),depth=new Float32Array(pixels.length);
 const points=new Float32Array(65536*6);
 const N=240,shade=new Float32Array(N*N),blur=new Float32Array(N*N);
 // Short directional shadows. Soften distant silhouettes but retain the
 // contact at each foot. All values live on the same six metre square.
 function penumbra(){
   for(let i=3;i<N-3;i++)for(let j=3;j<N-3;j++){
     const n=i*N+j;
     blur[n]=(shade[n]*4+(shade[n-1]+shade[n+1])*3+(shade[n-2]+shade[n+2])*2+shade[n-3]+shade[n+3])/16;
   }
   for(let i=3;i<N-3;i++)for(let j=3;j<N-3;j++){
     const n=i*N+j;
     shade[n]=(blur[n]*4+(blur[n-N]+blur[n+N])*3+(blur[n-2*N]+blur[n+2*N])*2+blur[n-3*N]+blur[n+3*N])/16;
   }
 }
 const tone=v=>v<184?v:255-5041/(v-113);
 function render(model,mat,side,guardSide,armed,dual,sealed,az,el,span,target){
   const {mesh,parts,faces}=model;
   const C=Math.cos(az),S=Math.sin(az),a=Math.sin(el),b=Math.cos(el);
   const cx=width/2,cy=height*.5,distance=6.9,focal=width*distance/span;
   const pt=points;
   pixels.fill(0);depth.fill(-100);shade.fill(0);
   for(let i=0;i<parts.length;i++){
     const v=i*10,j=parts[i]===58?1:parts[i],d=j*16,u=i*6;
     if((j===44&&(armed||sealed))||(j===45&&(sealed||(!armed&&!dual)))){pt[u]=-1e4;continue;}
     const sign=j<40?side:guardSide;
     const x=mesh[v],y=mesh[v+1],z=mesh[v+2];
     const X=sign*(mat[d]*x+mat[d+4]*y+mat[d+8]*z+mat[d+12]);
     const Y=mat[d+1]*x+mat[d+5]*y+mat[d+9]*z+mat[d+13];
     const Z=mat[d+2]*x+mat[d+6]*y+mat[d+10]*z+mat[d+14];
     const sx=(N*.5+(X+.55*Z)*N/6)|0,sy=(N*.5-(Y-.49*Z)*N/6)|0;
     if(sx>3&&sy>3&&sx<N-4&&sy<N-4){
       const k=sx+sy*N,opacity=.5+.46*Math.max(0,1-7*Z);
       if(opacity>shade[k]){
         for(let p=k-N;p<=k+N;p+=N){
           shade[p-1]=Math.max(shade[p-1],opacity);
           shade[p]=Math.max(shade[p],opacity);
           shade[p+1]=Math.max(shade[p+1],opacity);
         }
       }
     }
     const l=X*C+Y*S,h=Y*C-X*S,dep=a*(Z-target)-h*b,scale=focal/(distance-dep);
     pt[u]=cx+l*scale;pt[u+1]=cy-(h*a+(Z-target)*b)*scale;pt[u+2]=dep;
     const nx=mesh[v+3],ny=mesh[v+4];
     const nz=mesh[v+5]/Math.max(.000001,mat[d+8]**2+mat[d+9]**2+mat[d+10]**2);
     const A=sign*(mat[d]*nx+mat[d+4]*ny+mat[d+8]*nz);
     const B=mat[d+1]*nx+mat[d+5]*ny+mat[d+9]*nz;
     const D=mat[d+2]*nx+mat[d+6]*ny+mat[d+10]*nz;
     const n=1/Math.sqrt(A*A+B*B+D*D+.000001);
     const F=(C*A+S*B)*n,G=(C*B-S*A)*n,H=D*n;
     const lit=Math.max(0,-F*.47-G*.56+.68*H);
     const rim=Math.max(0,F*.78+G*.43+H*.45);
     const spec=Math.max(0,-.29*F-.83*G+.46*H)**32*(50+mesh[v+9]*150);
     const warm=Math.max(0,(-.63*A+.56*B+.48*D)*n);
     const base=.30+lit*.72+warm*.14;
     pt[u+3]=mesh[v+6]*(base+.06+warm*.065)+spec+rim**3*40;
     pt[u+4]=mesh[v+7]*base+spec*.93+rim**3*60;
     pt[u+5]=mesh[v+8]*(base+.12-.22*lit-warm*.095)+spec*.85+rim**3*96;
   }
   for(let p=0;p<faces.length;p+=3){
     const u=faces[p]*6,v=faces[p+1]*6,w=faces[p+2]*6;
     const ax=pt[u],bx=pt[v],wx=pt[w];
     const left=Math.max(0,Math.ceil(Math.min(ax,bx,wx))),right=Math.min(width-1,Math.floor(Math.max(ax,bx,wx)));
     if(left>right||ax===-1e4||bx===-1e4||wx===-1e4)continue;
     const ay=pt[u+1],by=pt[v+1],wy=pt[w+1];
     const top=Math.max(0,Math.ceil(Math.min(ay,by,wy))),bottom=Math.min(height-1,Math.floor(Math.max(ay,by,wy)));
     if(top>bottom)continue;
     const dx=bx-ax,dy=by-ay,ex=wx-ax,ey=wy-ay,det=dx*ey-dy*ex;
     if(Math.abs(det)<.00001)continue;
     for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
       const q=((x-ax)*ey-(y-ay)*ex)/det;
       if(q<0||q>1)continue;
       const r=((y-ay)*dx-(x-ax)*dy)/det,o=1-q-r;
       if(r<0||o<0)continue;
       const Z=o*pt[u+2]+q*pt[v+2]+r*pt[w+2],i=y*width+x;
       if(Z<=depth[i])continue;
       depth[i]=Z;
       const red=o*pt[u+3]+q*pt[v+3]+r*pt[w+3];
       const green=o*pt[u+4]+q*pt[v+4]+r*pt[w+4];
       const blue=o*pt[u+5]+q*pt[v+5]+r*pt[w+5];
       pixels[i]=0xff000000|tone(red)|tone(green)<<8|tone(blue)<<16;
     }
   }
   penumbra();
   return pixels;
 }
 render.shade=shade;
 return render;
}
