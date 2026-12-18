// Run with the a33 directory of PROMETHEUS 33.5 as first argument.
// The stand-alone sources generate mesh + rig here. No evaluator is shipped to the map.
const fs=require('node:fs'),zlib=require('node:zlib');
const src=p=>fs.readFileSync(process.argv[2]+'/'+p+'.js','utf8');
const code=src('mage').replace('if(overrides.capture)return {','if(true)return {');
const adapter=src("lyra").replace('mage.rig.pose(f.clock,f)[0]','mage.rig.pose(f.clock,f)').replace('mage.run(tc)','mage.run(tc+(x.offset||0))');
const [mage,score]=Function(code+'\n'+src('time')+'\n'+adapter+`
let rig=make24(lyra25),actor=rehearsal24(rig,library24(),0);
return [{rig,run:magic26.spool(actor)},mageScore331];`)();
function sample(kind,t,offset=0){
 const x=score(mage,{T:t,t,walk:{},travel:{},spawn:-10,a:'L',kind,u:t-1.18,offset});
 const {m,h,theta,az}=x,{cos,sin}=Math;
 m.F.staff=[h,[[-cos(az),-sin(az),0],[sin(az)*cos(theta),-cos(az)*cos(theta),-sin(theta)],[sin(az)*sin(theta),-cos(az)*sin(theta),cos(theta)]]];
 return m;
}
const m=sample('idle',0),index=new Map(),orig=[],faces=[],seen=new Set(),ids=[],weights=[],positions=[],colors=[],normals=[];
const drape=new Map(m.cloth25.map(a=>[a.id,a])),used=new Map();
function bone(k){if(!used.has(k))used.set(k,used.size);return used.get(k);}
const vmap=new Int32Array(m.mesh.length/10).fill(-1);
function vert(i){
 if(vmap[i]!==-1)return vmap[i];
 const v=m.mesh.subarray(i*10,i*10+10),s=v[2]>1.37?.0105:.020;
 const key=m.maps[8*i+7]+' '+Array.from(v.slice(0,3),x=>Math.round(x/s)).join(' ');
 if(index.has(key))return vmap[i]=index.get(key);
 const n=orig.length;index.set(key,n);orig.push(i);
 const j=i-m.keys.length,d=drape.get(i);
 if(d){
  ids.push(...d.bones.map(b=>bone(m.slots[b])));weights.push(...d.ws);
 }else if(j>=0){
  for(let k=4*j;k<4*j+4;k++){
   ids.push(m.weights[k]>0?bone(m.boneNames[m.joints[k]]):0);weights.push(m.weights[k]);
  }
 }else{
  ids.push(bone(m.slots[m.keys[i]]),0,0,0);weights.push(1,0,0,0);
 }
 positions.push(...v.slice(0,3));normals.push(...v.slice(3,6));colors.push(...v.slice(6,9));
 return vmap[i]=n;
}
for(let j=0;j<m.faces.length;j+=3){
 let i=m.faces[j];if(!m.mesh[10*i]&&!m.mesh[10*i+2])continue;
 const tri=[i,m.faces[j+1],m.faces[j+2]].map(vert);
 if(new Set(tri).size!==3||seen.has(String(tri)))continue;
 seen.add(String(tri));faces.push(...tri);
}
function transpose(M){return M[0].map((_,i)=>M.map(v=>v[i]))}
const dot=(a,b)=>a.reduce((s,v,i)=>s+b[i]*v,0);
const mv=(M,v)=>M.map(row=>dot(row,v));
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const inverse=([a,b,c])=>[cross(b,c),cross(c,a),cross(a,b)].map(v=>v.map(t=>t/dot(a,cross(b,c))));
const offset=[.056,2.115,0],staff=bone('staff'),palm=bone('w0');
const rings=[[-.642,.017],[-.63,.023],[-.604,.017],[.59,.022],[.63,.028],[.65,.021],[.87,.018],[.89,.046],[.925,.038],[.958,.06],[1.028,.006]];
for(let j=0;j<rings.length;j++)for(let i=0;i<12;i++){
 const [z,r]=rings[j],v=[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6),0],a=positions.length/3,b=a-i+(i+1)%12;
 const [o,R]=m.F.staff,N=mv(transpose(R),v);
 positions.push(...add(o,mv(transpose(R),[v[0]*r,v[1]*r,z])));
 normals.push(...N);colors.push(...(j>7?[113,224,255]:[1,4,7].includes(j)?[227,170,77]:[112,62,38]));
 ids.push(staff,0,0,0);weights.push(1,0,0,0);
 if(j)faces.push(a-12,b-12,a,a,b-12,b);
}
const names=[...used.keys()],n=names.length,count=positions.length/3;
const bind=names.map(k=>[add(m.F[k][0],offset),inverse(m.F[k][1])]);
const loops={},samples=[];
function clip(name,kind,len,frames,base=0){
 loops[name]=[samples.length/(12*n),frames,len];
 for(let i=0;i<=frames;i++){
  const frame=sample(kind,len*i/frames,base);
  names.forEach((key,j)=>{
   const [o,B]=bind[j],[p,R]=frame.F[key],rows=transpose(R).map(a=>transpose(B).map(b=>dot(a,b)));
   for(let k=0;k<3;k++)samples.push(...rows[k],p[k]+offset[k]-dot(rows[k],o));
  });
 }
}
clip('idle','idle',5,34);clip('strike','act',2.52,42);
for(const [i,name] of ['fire','air','water','earth'].entries())clip(name,'spell',4.76,67,i*4.8);
const packed=new Int16Array(samples.length);
for(let i=0;i<samples.length;i++){
 const q=Math.round(samples[i]*5400);
 if(!Number.isFinite(q)||Math.abs(q)>32767)throw Error('palette '+i+' '+samples[i]);
 packed[i]=q-(i<12*n?0:Math.round(samples[i-12*n]*5400));
}
if(n>255||count>65535)throw Error('index width');
const info={count,n,num:faces.length,loops,staff,palm,palmOrigin:bind[palm][0]};
console.log(info);
const header=Buffer.from(JSON.stringify(info));
const block=(a,s=1,max=255)=>new Uint8Array(a.map(v=>Math.max(0,Math.min(max,Math.round(v*s)))));
const parts=[new Uint32Array([0x34304c59,header.length]),header,new Int16Array(positions.map((v,i)=>Math.round((v+offset[i%3])*12000))),new Int8Array(normals.map(v=>Math.round(v*120))),block(colors),block(ids),block(weights,255),new Uint16Array(faces),packed];
fs.writeFileSync(process.argv[3],zlib.gzipSync(Buffer.concat(parts.map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength))),{level:9}));
