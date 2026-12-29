// Run only in the geometry worker. Keep the rigged vertex data intact and
// collapse only edges internal to a small cell. Unconnected parts, UV seams
// and open boundaries must not be welded across a cell.
function surface({positions,indices,step,rigidJoints}){
  const n=positions.length/3,cell=new Int32Array(positions.length);
  const boundary=new Int32Array(n),parent=new Uint32Array(n);
  for(let i=0;i<cell.length;i++)cell[i]=Math.round(positions[i]/step);
  for(let i=0;i<n;i++)parent[i]=i;
  // On a closed fan every neighbour occurs once in each direction.
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    boundary[a]+=b-c;boundary[b]+=c-a;boundary[c]+=a-b;
  }
  function root(i){
    while(parent[i]!==i)i=parent[i]=parent[parent[i]];
    return i;
  }
  function join(a,b){
    if(boundary[a]||boundary[b])return;
    // Rigid actors must not weld adjacent bones. Keep skull and jaw exact.
    if(rigidJoints&&(rigidJoints[4*a]!==rigidJoints[4*b]||
      rigidJoints[4*a]===6||rigidJoints[4*a]===7))return;
    const i=3*a,j=3*b;
    if(cell[i]===cell[j]&&cell[i+1]===cell[j+1]&&cell[i+2]===cell[j+2]){
      parent[root(b)]=root(a);
    }
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    join(a,b);join(b,c);join(c,a);
  }
  for(let i=0;i<n;i++)parent[i]=root(i);
  // Only the worker's private copy is compacted in place.
  let k=0;
  for(let i=0;i<indices.length;i+=3){
    const a=parent[indices[i]],b=parent[indices[i+1]],c=parent[indices[i+2]];
    if(a===b||a===c||b===c)continue;
    indices[k++]=a;indices[k++]=b;indices[k++]=c;
  }
  return k&&k<indices.length*.9?indices.slice(0,k):null;
}

// Preserve every fibre, including both ends and the last partial segment.
// Lyra and Astrid have opposite ribbon windings.
function ribbons({lengths,len,count,uint32,size,segments,balanced}){
  // A fixed integer step can nearly double the requested segment count.
  // On the mobile board distribute the remainder over the whole fibre.
  const step=n=>balanced?Math.max(1,(n-1)/segments):Math.max(1,Math.floor((n-1)/segments));
  const parts=n=>balanced?Math.min(n-1,segments):Math.ceil((n-1)/step(n));
  let total=0;
  for(let i=0;i<count;i++){
    const n=lengths?lengths[i]:len;
    total+=6*parts(n);
  }
  if(!total||total>=size*.9)return null;
  const output=uint32?new Uint32Array(total):new Uint16Array(total);
  let k=0,first=0;
  for(let i=0;i<count;i++){
    const n=lengths?lengths[i]:len,last=first+2*(n-1);
    const stride=step(n),pieces=parts(n);
    let a=first;
    for(let j=1;j<=pieces;j++){
      const b=j===pieces?last:first+2*Math.round(j*stride);
      output[k++]=a;output[k++]=lengths?b:a+1;output[k++]=lengths?a+1:b;
      output[k++]=lengths?a+1:b;output[k++]=lengths?b:a+1;output[k++]=b+1;
      a=b;
    }
    first=last+2;
  }
  return output;
}

export function overviewMesh(job){
  return job.positions?surface(job):ribbons(job);
}
