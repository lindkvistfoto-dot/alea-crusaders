// Offline only. Pass the trusted Bystrid 33.5 a33 directory and destination.
// Keep the two original bone influences and separate the removable javelin.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const source=fs.readFileSync(path.join(process.argv[2],'duck.js'),'utf8');
const start=source.indexOf('function makeEvalin28()'),end=source.indexOf('function hall28()',start);
if(start<0||end<=start)throw Error('Missing Evalin master');
const d=Function(source.slice(start,end)+';return makeEvalin28()')();
Object.assign(d.config,{boots:true,rich:true,gear:true});
const {model,points,norm,bones,weights,j1,j2,ids,keys}=d;
const positions=[],normals=[],colors=[],joints=[],blend=[],body=[],spear=[];
const grid=new Map(),seen=new Set(),cache=new Int32Array(ids.length).fill(-1);
function vertex(i){
  if(cache[i]!==-1)return cache[i];
  const p=points.subarray(i*3,i*3+3),size=ids[i]===5?.001:p[2]>.93?.0047:.0105;
  const key=[ids[i],model.maps[i*8+7],j1[i],size,...Array.from(p,x=>Math.round(x/size))].join('/');
  if(grid.has(key))return cache[i]=grid.get(key);
  const index=positions.length/3;
  grid.set(key,index);
  positions.push(...p);normals.push(...norm.subarray(i*3,i*3+3));
  colors.push(...model.mesh.subarray(i*10+6,i*10+9));
  const q=Math.round(255*weights[i]);
  joints.push(j1[i],j2[i],0,0);blend.push(255-q,q,0,0);
  return cache[i]=index;
}
for(let j=0;j<model.faces.length;j+=3){
  const i=model.faces[j];
  if(!d.visible(ids[i])||j1[i]===keys.silver)continue;
  const tri=[i,model.faces[j+1],model.faces[j+2]].map(vertex);
  if(new Set(tri).size!==3||seen.has(String(tri)))continue;
  seen.add(String(tri));
  (j1[i]===keys.finery?spear:body).push(...tri);
}
const count=positions.length/3,n=bones.length;
if(n>255||count>65535||!spear.length)throw Error('Unexpected mesh');
const header=Buffer.from(JSON.stringify({n,bones,count,body:body.length,num:body.length+spear.length}));
const parts=[new Uint32Array([0x34324556,header.length]),header,
  new Int16Array(positions.map(v=>Math.round(v*12000))),new Int8Array(normals.map(v=>Math.round(v*120))),
  new Uint8Array(colors.map(v=>Math.max(0,Math.min(255,Math.round(v))))),
  new Uint8Array(joints),new Uint8Array(blend),new Uint16Array(body.concat(spear))];
const bytes=zlib.gzipSync(Buffer.concat(parts.map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength))),{level:9});
console.log({n,count,triangles:(body.length+spear.length)/3,bytes:bytes.length});
fs.writeFileSync(process.argv[3],bytes);
