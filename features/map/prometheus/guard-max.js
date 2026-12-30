// The guard's reliefs are cut into the same seven draw groups as rig 04.
// Author in millimetres on its bind surfaces, before handedness and posing.
// No extra skeleton, texture, pass or per-frame tessellation is needed.
const gilded=[.74,.393,.117],bronze=[.38,.154,.044],edge=[.89,.596,.261];
const enamel=[.023,.135,.117],recess=[.075,.038,.019];

// A sequence of cross-sections with a central crease. Separate the normals
// on each side so a bevel catches the light as the shield rotates.
function emboss(face,surface,rows,light,dark,raised=false){
  let last;
  for(const [x,y,w,z] of rows){
    const rim=raised?2.4:-.9;
    const l=surface(x-w,y,rim),r=surface(x+w,y,rim),m=surface(x,y,w?z:rim);
    const L=surface(x-w,y,-1.7),R=surface(x+w,y,-1.7);
    if(last){
      if(last.w){
        face(last.l,last.m,m,light);
        face(last.m,last.r,m,dark);
      }
      if(w){
        face(last.l,m,l,light);
        face(last.r,r,m,dark);
      }
      if(raised){
        face(last.L,last.l,l,recess);face(last.L,l,L,bronze);
        face(last.R,r,last.r,recess);face(last.R,R,r,bronze);
      }
    }
    last={l,m,r,w,L,R};
  }
}

// The front of the helmet is an ellipsoid centred behind the brow band.
// The two swept wings follow the dome and stop inside the raised seams.
function helmet(face){
  for(const side of [-1,1]){
    const crown=(x,y,h)=>[side*x,y,21+125*Math.sqrt(1-(x/102)**2-((y-1752)/110)**2)+h];
    emboss(face,crown,[[17,1785,0],[21,1796,6,3],[24,1812,7,3.8],[29,1828,5,3],[39,1840,0]],edge,bronze);
    emboss(face,crown,[[24,1785,0],[32,1799,5,3],[39,1811,6,3.6],[47,1820,5,3],[57,1826,0]],gilded,bronze);
    emboss(face,crown,[[30,1784,0],[44,1794,7,3],[57,1801,7,3.6],[71,1804,0]],gilded,bronze);
    const pinion=(u,v,h)=>crown(v,-u,h);
    emboss(face,pinion,[[-1782,38,0],[-1784,53,2.4,3.8],[-1785,65,2.7,3.8],[-1786,80,0]],edge,bronze);
  }
}

// Centre, tilt and camber of the red planks on the guard's left forearm.
// Eight double-edged rays extend from the boss. Recessed green lozenges
// and the short satellite points alternate with the raised brass tips.
function shield(face){
  const nx=Math.sin(57*Math.PI/180),nz=Math.cos(57*Math.PI/180);
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8,c=Math.cos(a),s=Math.sin(a);
    const board=(u,v,h)=>{
      const x=.88+c*u-s*v,y=s*u+c*v,z=27.55-.00037*(u*u+v*v)+h;
      return [320+nz*x+nx*z,952+y,30-nx*x+nz*z];
    };
    if(i%2){
      emboss(face,board,[[0,131,0],[0,156,10,5.3],[0,180,0]],gilded,bronze,true);
    }else{
      const tip=i%4?174:195;
      emboss(face,board,[[0,85,0],[0,105,19,8.4],[0,128,12,9.5],[0,tip-19,4,5.6],[0,tip,0]],gilded,bronze,true);
      for(const side of [-1,1]){
        const inset=(x,y,z)=>board(side*x,y,z);
        emboss(face,inset,[[20,95,0],[26,113,6,5.5],[19,147,0]],enamel,edge,true);
      }
    }
  }
}

// A sun clasp fitted over the diagonal baldric. Keep it on the chest
// rather than the helmet joint, particularly when the jaw and neck turn.
function clasp(face){
  const ring=[[25,-2],[25,4],[22,7],[18,5],[11,8],[9,9],[7,13],[0,15]];
  const palette=[recess,gilded,bronze,recess,edge,enamel,enamel];
  const point=(i,j)=>{
    const a=i*Math.PI/8,[r,z]=ring[j];
    const x=r*Math.cos(a),y=r*Math.sin(a);
    return [64+x,1472+y,123-.18*x-.16*y+z];
  };
  for(let i=0;i<16;i++){
    for(let j=1;j<ring.length;j++){
      const c=j===4&&i%2?gilded:palette[j-1];
      face(point(i,j-1),point(i+1,j-1),point(i,j),c);
      if(j<ring.length-1)face(point(i+1,j-1),point(i+1,j),point(i,j),c);
    }
  }
}

// Seat both sparks just behind the orbital rims. They must be occluded
// by the skull and remain at the same depth in both cameras.
function eyes(face){
  for(const sign of [-1,1]){
    const x=sign*37;
    const point=i=>[x+5*Math.cos(i*Math.PI/4),1712+5.6*Math.sin(i*Math.PI/4),99];
    for(let i=0;i<8;i++){
      face(point(i),point(i+1),[x,1712,104],enamel);
      face(point(i+1),point(i),[x,1712,74],recess);
    }
  }
}

function relief(build,joint){
  const positions=[],normals=[],colors=[];
  build((a,b,c,tint)=>{
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
    const u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
    const X=y*w-z*v,Y=z*u-x*w,Z=x*v-y*u;
    const back=build===shield?X*.839+Z*.545<0:Z<0;
    const len=Math.hypot(X,Y,Z)*(back?-1:1);
    for(const p of back?[a,c,b]:[a,b,c]){
      positions.push(p[0]/1000,p[1]/1000,p[2]/1000);
      normals.push(X/len,Y/len,Z/len);
      colors.push(...tint,1);
    }
  });
  return {positions,normals,colors,joint};
}

function extend(base,additions,key){
  const result=new Float32Array(additions.reduce((n,part)=>n+part[key].length,base.length));
  result.set(base);
  let at=base.length;
  for(const part of additions){
    result.set(part[key],at);
    at+=part[key].length;
  }
  return result;
}

// The bone and cloth groups have odd face counts. Each has a collapsed
// source face whose last two corners are coincident and rigid on the
// same joint. Skip just that face to keep WebGPU's 4-byte alignment.
// These particular corners stay protected by the skull and open-edge
// masks at every field LOD. Fall back to the full packet on a mismatch.
function collapsed({positions:p,joints,indices},surface){
  const at=surface===0?14254*3:surface===2?19083*3:-1;
  if(at<0||at+2>=indices.length)return -1;
  const a=indices[at],b=indices[at+1],c=indices[at+2];
  const joint=surface===0?6:27;
  if(joints[a*4]!==joint||joints[b*4]!==joint||joints[c*4]!==joint)return -1;
  for(let k=0;k<3;k++)if(p[b*3+k]!==p[c*3+k])return -1;
  return at;
}

function pack({slot,surface,data}){
  const extra=[];
  if(surface===0&&slot==='body')extra.push(relief(eyes,6));
  if(surface===1&&slot==='body')extra.push(relief(helmet,6),relief(clasp,4));
  if(surface===1&&slot==='shield')extra.push(relief(shield,14));
  const first=data.positions.length/3,added=extra.reduce((n,part)=>n+part.positions.length/3,0);
  // 04 has only rigid weights. An exact unit vector fits in unorm8x4.
  const weights=new Uint8Array((first+added)*4);
  for(let i=0;i<weights.length;i+=4)weights[i]=255;
  const skip=slot==='body'&&(data.indices.length+added)%2?collapsed(data,surface):-1;
  const size=data.indices.length-(skip>=0?3:0);
  const Index=first+added<=65535&&(size+added)%2===0?Uint16Array:Uint32Array;
  const indices=new Index(size+added);
  if(skip<0)indices.set(data.indices);
  else{
    indices.set(data.indices.subarray(0,skip));
    indices.set(data.indices.subarray(skip+3),skip);
  }
  if(!added)return {surface,slot,data:{...data,weights,indices}};
  const joints=new Uint8Array(weights.length);
  joints.set(data.joints);
  let v=first;
  for(const {positions,joint} of extra)for(let k=0;k<positions.length;k+=3){
    indices[size+v-first]=v;
    joints[v*4]=joint;v++;
  }
  return {surface,slot,data:{indices,joints,weights,
    positions:extend(data.positions,extra,'positions'),normals:extend(data.normals,extra,'normals'),
    colors:extend(data.colors,extra,'colors')}};
}

export function guardMax(rig){
  const parts=rig.parts.map(pack);
  return {motion:rig.motion,parts,triangles:parts.reduce((n,p)=>n+p.data.indices.length/3,0)};
}
