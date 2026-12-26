// Material slots for the existing Lyra 40 and Evalin 42 bind meshes.
// These bundles lost the object groups in the single-pass WebGL export.
// Use their original vertex runs and joint ids, never the lit pixel colour.
// Keep the original material if a replacement asset has another layout.
function lyra(i,bone,red,blue){
  if(bone===6||bone===7)return 'eyes';
  if(bone===159)return blue>200?'gem':red>200?'gold':'oak';
  if(bone<=5)return 'leather';
  if(bone===120||bone>=123&&bone<=138||bone>=142&&bone<=157)return 'skin';
  if(bone>=8&&bone<=26){
    if(i<686||red>99&&red>blue+15)return 'skin';
    if(i<3312||i>=16344&&i<18595)return 'hair';
  }
  if(i>=22866&&i<24137||i>=4704&&i<4948||i>=6663&&i<6867)
    return red>=143?'gold':'leather';
  return 'cloth';
}
function evalin(i,bone){
  if(bone===7||bone===24)return 'eyes';
  if(bone===62||bone===6)return 'bone';
  if(bone===60)return i>=39306?'brass':i>=39276?'iron':'oak';
  if(bone===59||i>=37451||i>=23253&&i<25045||i>=27286&&i<29061)return 'leather';
  if(i<23253||i>=25045&&i<25977||i>=29061&&i<29997||i>=31306&&i<31910)return 'feather';
  return 'cloth';
}

export function surfaceGroups(key,rig,from,to){
  const [,,rgb,bones]=rig.attributes;
  const choose=key==='lyra'&&rig.info.count===27799&&rig.info.n===160?lyra:
    key==='evalin'&&rig.info.count===39326&&rig.info.n===68?evalin:null;
  if(!choose)return;
  const out=new Map(),{faces}=rig;
  const slot=i=>choose(i,bones[4*i],rgb[3*i],rgb[3*i+2]);
  for(let i=from;i<to;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2];
    const left=slot(a),right=slot(b);
    const name=left===right||slot(c)!==right?left:right;
    let group=out.get(name);
    if(!group)out.set(name,group=[]);
    group.push(a,b,c);
  }
  return out;
}

// A four-influence skin cannot interpolate joint *indices*. Sum the
// weights of matching joints, retain the strongest four and renormalise.
function interpolateSkin(joints,weights,i,j,k){
  for(const base of [i,j]){
    for(let n=0;n<4;n++){
      const bone=joints[base+n];
      let amount=weights[base+n];
      if(!amount)continue;
      if(base===i){
        for(let l=j;l<j+4;l++)if(joints[l]===bone)amount+=weights[l];
      }else{
        let seen=false;
        for(let l=i;l<i+4;l++)if(joints[l]===bone&&weights[l])seen=true;
        if(seen)continue;
      }
      let pos=k;
      while(pos<k+4&&weights[pos]>=amount)pos++;
      if(pos===k+4)continue;
      for(let l=k+3;l>pos;l--){weights[l]=weights[l-1];joints[l]=joints[l-1];}
      joints[pos]=bone;weights[pos]=amount;
    }
  }
  const total=weights[k]+weights[k+1]+weights[k+2]+weights[k+3];
  for(let l=k;l<k+4;l++)weights[l]/=total;
}

// One adaptive subdivision in bind space. Evaluate the shared edge of
// the cubic point-normal triangle at 1/2. Keep the original landmarks,
// hard edges, flat patches and weapon tips. Never run this per frame.
export function filmSurface(rig,faces,linear,refine){
  const [xyz,n,rgb,bones,w]=rig.attributes;
  const source=rig.info.count;
  const ids=new Int32Array(source).fill(-1);
  let count=0;
  for(const i of faces)if(ids[i]<0)ids[i]=count++;
  const capacity=count+(refine?faces.length:0);
  const positions=new Float32Array(3*capacity),normals=new Float32Array(3*capacity);
  const colors=new Float32Array(4*capacity),weights=new Float32Array(4*capacity);
  const joints=new Uint8Array(4*capacity);
  for(let i=0;i<source;i++){
    const v=ids[i];
    if(v<0)continue;
    const a=3*i,b=4*i;
    const scale=1/(Math.sqrt(n[a]**2+n[a+1]**2+n[a+2]**2)||1);
    for(let k=0;k<3;k++){
      positions[3*v+k]=xyz[a+k]/12000;
      normals[3*v+k]=n[a+k]*scale;
      colors[4*v+k]=linear[rgb[a+k]];
    }
    colors[4*v+3]=1;
    const total=w[b]+w[b+1]+w[b+2]+w[b+3];
    for(let k=0;k<4;k++){
      joints[4*v+k]=bones[b+k];weights[4*v+k]=w[b+k]/total;
    }
  }
  const mids=new Map();
  function mid(i,j){
    if(!refine||i===j)return -1;
    if(j<i){const swap=i;i=j;j=swap;}
    const key=i*source+j,found=mids.get(key);
    if(found!=null)return found;
    const v=curve(i,j);
    mids.set(key,v);
    return v;
  }
  function curve(i,j){
    const a=i*3,b=j*3,m=count*3;
    const cosine=normals[a]*normals[b]+normals[a+1]*normals[b+1]+normals[a+2]*normals[b+2];
    if(cosine<.55)return -1;
    let da=0,db=0,length2=0;
    for(let k=0;k<3;k++){
      const d=positions[b+k]-positions[a+k];
      da+=normals[a+k]*d;db+=normals[b+k]*d;length2+=d*d;
    }
    if(length2>.16**2||length2<1e-8)return -1;
    // Inconsistent endpoint planes can signal a fold or a hard seam.
    // Avoid rounding those edges or adding coplanar triangles.
    const delta2=(da*da+db*db-2*da*db*cosine)/64;
    if(da*db>=0||delta2<4e-10||delta2>.01*length2)return -1;
    const factor=Math.min(1,.0015/Math.sqrt(delta2))*.125;
    const scale=1/Math.sqrt(2+2*cosine);
    for(let k=0;k<3;k++){
      positions[m+k]=.5*(positions[a+k]+positions[b+k])+factor*(db*normals[b+k]-da*normals[a+k]);
      normals[m+k]=(normals[a+k]+normals[b+k])*scale;
      colors[4*count+k]=.5*(colors[4*i+k]+colors[4*j+k]);
    }
    colors[4*count+3]=1;
    interpolateSkin(joints,weights,4*i,4*j,4*count);
    return count++;
  }
  const indices=new Uint32Array(faces.length*(refine?4:1));
  let used=0;
  function tri(a,b,c){indices[used++]=a;indices[used++]=b;indices[used++]=c;}
  function split(a,b,c,ab,bc,ca){
    if(ab<0){tri(a,b,c);return;}
    tri(a,ab,ca<0?c:ca);
    if(bc<0)tri(ab,b,c);
    else{
      tri(ab,b,bc);
      if(ca<0)tri(ab,bc,c);
      else{tri(ab,bc,ca);tri(ca,bc,c);}
    }
  }
  for(let i=0;i<faces.length;i+=3){
    const a=ids[faces[i]],b=ids[faces[i+1]],c=ids[faces[i+2]];
    const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);
    // Rotate the winding until all split edges come first. Adjacent
    // triangles use exactly the same midpoint, even across materials.
    if(bc>=0&&ab<0)split(b,c,a,bc,ca,ab);
    else if(ca>=0&&bc<0)split(c,a,b,ca,ab,bc);
    else split(a,b,c,ab,bc,ca);
  }
  return {positions:positions.slice(0,3*count),normals:normals.slice(0,3*count),colors:colors.slice(0,4*count),
    weights:weights.slice(0,4*count),joints:joints.slice(0,4*count),indices:indices.slice(0,used)};
}

export function buildSurfaces(key,rig,film,spearOnly=false){
  const {num,body}=rig.info;
  const linear=Float32Array.from({length:256},(_,i)=>(i/255)**2.2);
  const parts=[];
  for(const [from,to] of body?[[0,body],[body,num]]:[[0,num]]){
    if(spearOnly&&!from)continue;
    const groups=surfaceGroups(key,rig,from,to);
    if(!groups)return;
    for(const [name,faces] of groups){
      parts.push({name,spear:from>0,data:filmSurface(rig,faces,linear,film)});
    }
  }
  return parts;
}
