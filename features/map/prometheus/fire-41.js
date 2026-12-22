import {binary,unpack,program,surface} from './magic-data.js';
import {sharedRig} from './element-rig.js';
import {bitmapRenderer} from './gpu-timer.js';
import {plumes} from './fire-plumes.js';
import vertex from './fire-vert.glsl?raw';
import body from './fire-body.frag?raw';
import plumeVertex from './fire-plume.vert?raw';
import plumeFragment from './fire-plume.frag?raw';
import postVertex from './fire-post.vert?raw';
import postFragment from './fire-post.frag?raw';

// PROMETHEUS 34.3. Keep the rig and the fire material independent.
export function elementModel(bytes){
  const {info,take}=binary(bytes,0x34314658),{count:n,num}=info;
  const xyz=take(Int16Array,n*3),normal=take(Int8Array,n*3),color=take(Uint8Array,n*3);
  const bones=take(Uint8Array,n*4),weights=take(Uint8Array,n*4);
  const delta=take(Int16Array,num),faces=new Uint32Array(num),v=new Float32Array(n*17);
  let index=0;
  for(let i=0;i<num;i++)faces[i]=index=(index+delta[i])&65535;
  for(let i=0;i<n;i++){
    const a=17*i,b=3*i,c=4*i;
    for(let k=0;k<3;k++){
      if(i)xyz[b+k]+=xyz[b+k-3];
      v[a+k]=xyz[b+k]/13500;v[a+k+3]=normal[b+k]/125;v[a+k+6]=color[b+k]/255;
    }
    const sum=weights[c]+weights[c+1]+weights[c+2]+weights[c+3];
    for(let k=0;k<4;k++){
      v[a+9+k]=bones[c+k];v[a+13+k]=weights[c+k]/sum;
    }
  }
  return sharedRig(info,v,faces);
}

// Deterministic, seamless noise tile. Each channel has an independent spectrum.
function perlinTile(N=512){
 let seed=33971;const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 let f=new Float32Array(N*N*4),bytes=new Uint8Array(f.length);
 for(let c=0;c<4;c++){
   let weight=1;
   for(let octave=0;octave<(c<2?6:1);octave++){
     const n=(c===3?64:7)*2**octave,grid=new Float32Array(n*n*2);
     for(let i=0;i<grid.length;i+=2){const a=next()*6.283185;grid[i]=Math.cos(a);grid[i+1]=Math.sin(a)}
     for(let y=0;y<N;y++){
       const v=y*n/N,k=v|0,b=v-k,j=(k+1)%n,py=b*b*b*(b*(b*6-15)+10);
       for(let x=0;x<N;x++){
         const u=x*n/N,l=u|0,a=u-l,m=(l+1)%n,px=a*a*a*(a*(a*6-15)+10);
         const i0=2*(k*n+l),i1=2*(k*n+m),i2=2*(j*n+l),i3=2*(j*n+m);
         const q=(grid[i0]*a+grid[i0+1]*b)*(1-px)+(grid[i1]*(a-1)+grid[i1+1]*b)*px;
         const w=(grid[i2]*a+grid[i2+1]*(b-1))*(1-px)+(grid[i3]*(a-1)+grid[i3+1]*(b-1))*px;
         f[4*(y*N+x)+c]+=weight*(q+(w-q)*py);
       }
     }
     weight*=.563;
   }
 }
 for(let i=0;i<f.length;i++)bytes[i]=Math.min(255,Math.max(0,128+f[i]*(i%4<2?147:185)));
 return bytes
}
function stream(r){
 const v=r.vertex,idx=r.indices;
 // Rest coordinates keep the internal currents locked to the pose.
 const attr=new Float32Array((v.length/9)*8);
 for(let [name,s,n,mat] of r.spec.ranges){
    let group=0,sides=1,isLock=name.startsWith('lock');
    if(name==='Form')group=1;
    if(name.startsWith('Eye.')||mat===1)group=2;
    if(name==='Mouth')group=3;
    if(name==='Crown')group=4;
    if(isLock){group=name.endsWith('strand')?6:5;sides=group===5?18:10}
    if(name.startsWith('Arc.')||name.startsWith('Yoke.')||name.startsWith('Back.')||name.startsWith('Fold.')){group=7;sides=name.endsWith('.line')?6:13}
    for(let i=0;i<n;i++){
       let j=i+s,a=17*j,b=8*j;attr[b]=r.V[a];attr[b+1]=r.V[a+1];attr[b+2]=r.V[a+2];attr[b+3]=group;
       let u=Math.floor(i/sides)/(n/sides-1),t=i%sides/sides*6.283185;
       attr[b+4]=u;attr[b+5]=Math.cos(t);attr[b+6]=Math.sin(t);attr[b+7]=(s*1.4437)%5;
    }
 }
 const fx=plumes(r);
 return {v,idx,attr,tile:perlinTile(256),effects:fx.vertices,update(p,time,style,az,el){
   r.skinAt(p);return fx.populate(p,v,time,style,az,el)
 }}
}
export function fireConfig(p,time,options={}){
 const pulse=(x,d=.2)=>Math.exp(-((p.t-x)**2)/(d*d));
 const strike=p.id===3?pulse(1.43,.231):0,hit=p.id===5?pulse(.78,.15):0,guard=p.id===4?pulse(.9,.35):0;
 let rise=p.id===6?pulse(1.91,.54):0,fall=p.id===7?pulse(1.24,.51):0;
 const heat=options.heat??1;
 return new Float32Array([time,heat*(1+.162*strike+.085*hit+.12*rise),options.size??1,options.bloom??1,
  strike,hit,guard,rise+fall,options.embers??1,options.power??1,options.stone?1:0,options.fx===false?0:1])
}

export async function loadFire(){
 const r=elementModel(await unpack(new URL('./element-41.bin',import.meta.url)));
 const {gl,canvas}=surface();
 const streamData=stream(r),{idx,v,attr,tile,effects}=streamData;
 function shader(vert,frag){
    const x=program(gl,vert,frag);
    const uniforms=['camera','focus','noiseMap','frame','life','fire','act','mode'];
    return {x,...Object.fromEntries(uniforms.map(name=>[name,gl.getUniformLocation(x,name)]))};
 }
 const lit=shader(vertex,body),add=shader(plumeVertex,plumeFragment),post=shader(postVertex,postFragment);
 const mesh=gl.createVertexArray(),fx=gl.createVertexArray();
 const ib=gl.createBuffer(),vb=gl.createBuffer(),ab=gl.createBuffer(),eb=gl.createBuffer();
 gl.bindVertexArray(mesh);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idx,gl.STATIC_DRAW);
 gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,v.byteLength,gl.DYNAMIC_DRAW);
 for(let i=0;i<3;i++){gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,12*i);gl.enableVertexAttribArray(i)}
 gl.bindBuffer(gl.ARRAY_BUFFER,ab);gl.bufferData(gl.ARRAY_BUFFER,attr,gl.STATIC_DRAW);
 for(let i=0;i<2;i++){gl.vertexAttribPointer(i+3,4,gl.FLOAT,false,32,16*i);gl.enableVertexAttribArray(i+3)}
 gl.bindVertexArray(fx);
 gl.bindBuffer(gl.ARRAY_BUFFER,eb);gl.bufferData(gl.ARRAY_BUFFER,effects.byteLength,gl.DYNAMIC_DRAW);
 for(let i=0;i<4;i++){gl.vertexAttribPointer(i,3,gl.FLOAT,false,48,12*i);gl.enableVertexAttribArray(i)}
 gl.bindVertexArray(null);
 const noise=gl.createTexture(),tx=gl.TEXTURE_2D;
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(tx,noise);gl.texImage2D(tx,0,gl.RGBA8,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,tile);
 gl.generateMipmap(tx);gl.texParameteri(tx,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(tx,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.activeTexture(gl.TEXTURE1);
 const fb=gl.createFramebuffer(),color=gl.createTexture(),depth=gl.createRenderbuffer();
 gl.bindTexture(tx,color);gl.texParameteri(tx,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(tx,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 for(let k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(tx,k,gl.CLAMP_TO_EDGE);
 let oldW=0,oldH=0,previous=null;
 return bitmapRenderer(gl,canvas,({clip,t,time,angle,width})=>{
    if(width!==canvas.width)canvas.width=canvas.height=width;
    const p=r.pose(clip,t),az=angle*180/Math.PI,el=80,h=3.12,focus=[p.world[0][0],0,0];
    const options={power:width<=144?.46:width<=256?.75:1,bloom:.85};
    let w=canvas.width,y=canvas.height;
    const style=fireConfig(p,time,options),count=streamData.update(p,time,style,az,el);
    const configure=pr=>{
       gl.useProgram(pr.x);
       gl.uniform4f(pr.camera,az*Math.PI/180,el*Math.PI/180,h,w/y);gl.uniform4f(pr.focus,...focus,p.world[0][0]);
       gl.uniform1i(pr.noiseMap,0);gl.uniform1i(pr.frame,1);gl.uniform1f(pr.life,p.scale);
       gl.uniform4fv(pr.fire,style,0,4);gl.uniform4fv(pr.act,style,4,4);gl.uniform4fv(pr.mode,style,8,4)
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    if(w!==oldW||y!==oldH){
       oldW=w;oldH=y;gl.bindTexture(tx,color);
       gl.texImage2D(tx,0,gl.RGBA8,w,y,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
       gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,tx,color,0);
       gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,y);
       gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
       if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Bildbufferten kunde inte skapas.');
    }
    gl.bindTexture(tx,null);gl.viewport(0,0,w,y);gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT);gl.bindVertexArray(mesh);
    if(previous!==p){gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferSubData(gl.ARRAY_BUFFER,0,v);previous=p}
    configure(lit);gl.drawElements(gl.TRIANGLES,idx.length,gl.UNSIGNED_INT,0);
    if(count){
       gl.bindVertexArray(fx);gl.bindBuffer(gl.ARRAY_BUFFER,eb);gl.bufferSubData(gl.ARRAY_BUFFER,0,effects,0,count*12);
       gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.ONE,gl.ONE,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
       gl.depthMask(false);configure(add);gl.drawArrays(gl.TRIANGLES,0,count);gl.depthMask(true);gl.disable(gl.BLEND)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(tx,color);gl.generateMipmap(tx);gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);configure(post);gl.drawArrays(gl.TRIANGLES,0,3);
    if(gl.isContextLost())throw Error('Lost flame context');
 });
}
