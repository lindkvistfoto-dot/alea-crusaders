// Offline only. Run with the trusted PROMETHEUS 33.5 Kallkod/a33 and an
// empty output directory. Sample the same bind pose as pack-lyra.cjs.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const [src,out]=process.argv.slice(2);
const digest=require('node:crypto').createHash;
const expected={
  mage:'fee7b6eff7e89a4e408a8aaa25768ba327a20ed4d63790fecf946f7d98868b4f',
  time:'25cb7be07850d7c390080119c8d64fba1fb8b8fcb5e88982e651d5498bf7362f',
  lyra:'ea9598edcf17c27dc756edff0ff93676ab769ccbd5c3b227e4fe63fbf817e298'
};
function source(name){
  const data=fs.readFileSync(path.join(src,name+'.js'),'utf8');
  assert.equal(digest('sha256').update(data).digest('hex'),expected[name],name+' source mismatch');
  return data;
}
const code=source('mage').replace('if(overrides.capture)return {','if(true)return {');
const adapter=source('lyra').replace('mage.rig.pose(f.clock,f)[0]','mage.rig.pose(f.clock,f)');
const {m,h,theta,az}=Function(code+'\n'+source('time')+'\n'+adapter+`
  let rig=make24(lyra25),actor=rehearsal24(rig,library24(),0);
  return mageScore331({rig,run:magic26.spool(actor)},
    {T:0,t:0,walk:{},travel:{},spawn:-10,a:'L',kind:'idle',u:-1.18});
`)();
const {cos,sin,hypot}=Math;
const offset=[.056,2.115,0];
const drape=new Map(m.cloth25.map(a=>[a.id,a]));
function influences(i){
  const d=drape.get(i),v=i-m.keys.length;
  if(d)return d.bones.map((b,k)=>[m.slots[b],d.ws[k]]);
  if(v<0)return [[m.slots[m.keys[i]],1]];
  const links=[];
  for(let k=4*v;k<4*v+4;k++)if(m.weights[k]>0)links.push([m.boneNames[m.joints[k]],m.weights[k]]);
  return links;
}

// Reconstruct the discovery order of the original motion palette. The
// weld is used ONLY to number the joints. Keep individual vertices in all
// 3D surfaces, including lace, even when they share the same grid square.
const bones=new Map(),cells=new Set();
for(let j=0;j<m.faces.length;j+=3){
  const first=m.faces[j]*10;
  if(!m.mesh[first]&&!m.mesh[first+2])continue;
  for(let k=j;k<j+3;k++){
    const i=m.faces[k],p=m.mesh.subarray(10*i,10*i+3),step=p[2]>1.37?.0105:.020;
    const cell=m.maps[8*i+7]+' '+Array.from(p,x=>Math.round(x/step)).join(' ');
    if(cells.has(cell))continue;
    cells.add(cell);
    for(const [name] of influences(i))if(!bones.has(name))bones.set(name,bones.size);
  }
}
bones.set('staff',bones.size);
assert.deepEqual(['h','r','neck','w0','staff'].map(key=>bones.get(key)),[8,31,120,144,159]);
function joint(name){
  if(bones.has(name))return bones.get(name);
  // A few tassels on each cuff collapsed entirely during the old weld.
  // Their closest surviving neighbour on the same sleeve carries them.
  const [,side,index]=name.match(/^Thread\.([01])\.(\d+)$/);
  for(let d=1;d<20;d++)for(const k of [Number(index)-d,Number(index)+d]){
    const b=bones.get('Thread.'+side+'.'+k);
    if(b!=null)return b;
  }
  throw Error('Unbound vertex '+name);
}

const parts=new Map();
function part(name){
  if(!parts.has(name))parts.set(name,{ids:new Map(),p:[],n:[],rgb:[],j:[],w:[],f:[]});
  return parts.get(name);
}
function append(p,pos,norm,rgb,links){
  const length=hypot(...norm);
  const id=p.p.length/3;
  p.p.push(...pos.map((x,k)=>x+offset[k]));
  p.n.push(...(length>1e-8?norm.map(x=>x/length):[0,0,1]));
  p.rgb.push(...rgb.map(x=>Math.max(0,Math.min(255,Math.round(x)))));
  const js=[0,0,0,0],ws=[0,0,0,0];
  let max=0,total=0;
  for(const [k,[name,w]] of links.entries()){
    if(!w)continue;
    js[k]=joint(name);
    total+=ws[k]=Math.round(w*255);
    if(ws[k]>ws[max])max=k;
  }
  assert(total>=253&&total<=257);
  ws[max]+=255-total;
  p.j.push(...js);p.w.push(...ws);
  return id;
}
function vertex(p,i){
  if(!p.ids.has(i)){
    const v=Array.from(m.mesh.subarray(i*10,i*10+9));
    p.ids.set(i,append(p,v.slice(0,3),v.slice(3,6),v.slice(6),influences(i)));
  }
  return p.ids.get(i);
}
// 08 replaces the whole head including the hood and neck. The pleated
// shawl and its scalloped trim remain bound to the chest (joint 31).
function material(i){
  if(m.wardrobe24.hidden[i])return null;
  const [name]=influences(i)[0];
  if(name==='h'||name==='neck'||name.startsWith('Temple.')||name.startsWith('eye'))return null;
  const tag=m.maps[8*i+7];
  return tag===1?'skin':tag===8?'cloth':tag===9?'gold':'leather';
}
// A latitude ring collapses at each pole of the garment studs.
function samePoint(i,j){
  const a=i*10,b=j*10,v=m.mesh;
  return v[a]===v[b]&&v[a+1]===v[b+1]&&v[a+2]===v[b+2];
}
for(let j=0;j<m.faces.length;j+=3){
  const [a,b,c]=m.faces.subarray(j,j+3),x=material(a),y=material(b),z=material(c);
  if(!x||!y||!z||samePoint(a,b)||samePoint(b,c)||samePoint(c,a))continue;
  const p=part(y===z?y:x);
  p.f.push(vertex(p,a),vertex(p,b),vertex(p,c));
}

// Match the legacy grip, collar heights and gemstone tip. Duplicate the
// ring at material boundaries for distinct metal, wood and crystal normals.
const axes=[[-cos(az),-sin(az),0],[sin(az)*cos(theta),-cos(az)*cos(theta),-sin(theta)],
  [sin(az)*sin(theta),-cos(az)*sin(theta),cos(theta)]];
const rings=[[-.642,0],[-.642,.017],[-.63,.023],[-.604,.017],[.59,.022],[.63,.028],[.65,.021],[.87,.018],[.89,.046],[.925,.038],[.958,.06],[1.028,.006],[1.028,0]];
for(let j=1;j<rings.length;j++){
  const [z0,r0]=rings[j-1],[z1,r1]=rings[j];
  const name=j>9?'gem':[4,7].includes(j)?'oak':'gold';
  const rgb={gem:[113,224,255],gold:[227,170,77],oak:[112,62,38]}[name];
  const p=part(name),start=p.p.length/3,count=name==='gem'?12:36;
  const radial=(t,d,z)=>axes[2].map((up,k)=>up*z+d*(cos(t)*axes[0][k]+sin(t)*axes[1][k]));
  for(let i=0;i<count;i++){
    const t=i*2*Math.PI/count,a=start+2*i,b=start+2*((i+1)%count);
    for(const [z,r] of [rings[j-1],rings[j]]){
      const pos=radial(t,r,z).map((x,k)=>x+h[k]);
      append(p,pos,radial(t,z1-z0,r0-r1),rgb,[['staff',1]]);
    }
    if(r0)p.f.push(a,b,a+1);
    if(r1)p.f.push(a+1,b,b+1);
  }
}
fs.mkdirSync(out,{recursive:true});
for(const [name,p] of parts){
  console.log(name,p.p.length/3,'vertices',p.f.length/3,'triangles');
  for(const [key,Type] of Object.entries({p:Float32Array,n:Float32Array,rgb:Uint8Array,j:Uint8Array,w:Uint8Array,f:Uint32Array})){
    fs.writeFileSync(path.join(out,name+'.'+key),Buffer.from(new Type(p[key]).buffer));
  }
}
