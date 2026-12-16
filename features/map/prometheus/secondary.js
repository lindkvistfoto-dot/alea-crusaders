// PROMETHEUS 09. Everything here runs in model space, before handedness,
// projection and LOD rasterization. No wall clock, outcome events or RNG.
const HZ=80, STEPS=256, LINKS=6, CLOTH=58;
const limit=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
const softStep=u=>(u=limit(u,0,1),u*u*(3-2*u));

export function poseTime(kind,t){
  if(t<1.30||(kind!=='parry'&&kind!=='down'))return t;
  // Cut B holds the shield, but the dynamic chains keep advancing.
  return t<1.47?1.30+(t-1.30)*.07/.17:t-.1+.1*softStep((t-1.82)/.72);
}

// Track lateral and forward inertia in the moving frame of each anchor.
// Input is the change of velocity, including the turn of the anchor.
function driver(joint){
  const d=joint*16;
  let x,y,yaw,dx=0,dy=0,turn=0;
  return mat=>{
    const a=mat[d+12],b=mat[d+13],r=Math.atan2(mat[d+1],mat[d]);
    const vx=(a-(x??a))*HZ,vy=(b-(y??b))*HZ,spin=(r-(yaw??r))*HZ;
    const ax=vx-dx,ay=vy-dy,t=spin-turn;
    x=a;y=b;yaw=r;dx=vx;dy=vy;turn=spin;
    return [-ax*mat[d]-ay*mat[d+1]+.26*t,-ax*mat[d+4]-ay*mat[d+5]];
  };
}

// A torsion spring at each link. The root is fixed. Successive sections
// inherit the parent's bend and are progressively less stiff at the tip.
// Bake on load so an arbitrary seek, a dropped frame and a replay agree.
export function bakeMotion(kinds,readPose){
  const tracks={};
  for(const kind of kinds){
    const head=driver(5),waist=driver(1);
    const track=tracks[kind]=new Float32Array((STEPS+1)*LINKS*4);
    const angles=new Float64Array(LINKS*4),speed=new Float64Array(LINKS*4);
    for(let i=0;i<=STEPS;i++){
      const mat=readPose(kind,poseTime(kind,i/HZ));
      const force=[...head(mat),...waist(mat)];
      // Locks brush the upper back. A continuing shoulder turn carries
      // the ends around even when the head has already slowed down.
      const turn=Math.atan2(mat[49],mat[48])-Math.atan2(mat[81],mat[80]);
      const drag=Math.sign(turn)*Math.max(0,Math.abs(turn)-.21);
      for(let j=0;j<LINKS;j++){
        const w=27-j*2.85;
        for(let a=0;a<4;a++){
          const p=j*4+a;
          const parent=j?angles[p-4]:0;
          const gain=(a%2?1.8:3.1)*(.46+j*.21);
          speed[p]+=gain*force[a]+(w*w*(.56*parent-angles[p])-w*.96*speed[p])/HZ;
          angles[p]+=speed[p]/HZ;
          track[i*LINKS*4+p]=(angles[p]+(a===0?drag*(.27+.25*j):0))*(1-softStep((i/HZ-2.78)/.36));
        }
      }
    }
  }
  return tracks;
}

// The original shell ends at the belt and leather tassets. Extend the belt
// with narrow pleated blue panels, brass piping and a pointed hem.
export function withTabard(source,joints,indices){
  const vertices=[],triangles=[];
  const cols=[-1,-.925,-.86,-.67,-.38,0,.38,.67,.86,.925,1];
  for(const face of [-1,1]){
    for(let row=0;row<=12;row++)for(let col=0;col<cols.length;col++){
      const u=row/12,v=cols[col],wave=Math.cos(v*6.28);
      const x=v*(.106+.041*u);
      const y=face*(.164+.093*u+.014*wave+.054*Math.sin(u*3.14));
      const z=-.027-u*(.596-.125*Math.abs(v));
      const brass=col===1||col===9||row===11;
      const blue=wave>0?[62,118,190]:[35,72,131];
      const index=joints.length+vertices.length/10;
      vertices.push(x,y,z,Math.sin(v*6.28)*.78,face,.25,...(brass?[203,152,74]:blue),brass?.71:.04);
      if(row&&col){
        const prev=index-cols.length;
        triangles.push(prev-1,prev,index,index,index-1,prev-1);
      }
    }
  }
  // The toe bones were the only support visible from eye level. Fill in
  // the heel and arch on each existing foot, without moving the ankles.
  function bone(y,z,rx,ry,rz){
    for(let i=0;i<=6;i++)for(let j=0;j<=10;j++){
      const lat=Math.PI*(i/6-.5),lon=Math.PI*j/5;
      const a=Math.cos(lat)*Math.cos(lon),b=Math.cos(lat)*Math.sin(lon),c=Math.sin(lat);
      const ix=joints.length+vertices.length/10;
      vertices.push(a*rx,y+b*ry,z+c*rz,a/rx,b/ry,c/rz,201,181,145,.04);
      if(i&&j)triangles.push(ix-12,ix-11,ix,ix,ix-1,ix-12);
    }
  }
  function foot(){
    const first=joints.length+vertices.length/10;
    bone(-.007,-.035,.043,.052,.045);
    bone(.048,-.043,.05,.064,.023);
    bone(.103,-.057,.055,.038,.023);
    return first;
  }
  const left=foot(),right=foot();
  const mesh=new Float32Array(source.length+vertices.length);
  const parts=new Uint8Array(joints.length+vertices.length/10);
  const faces=new Uint16Array(indices.length+triangles.length);
  mesh.set(source);mesh.set(vertices,source.length);
  parts.set(joints);parts.fill(CLOTH,joints.length,left);
  parts.fill(48,left,right);parts.fill(54,right);
  faces.set(indices);faces.set(triangles,indices.length);
  return {mesh,parts,faces};
}

// Map a rest tangent (0,-sin(r),-cos(r)) to the two-axis bend. Orthonormal
// frames transport cross sections and their normals without stretching.
function bend(m,d,r,side,pitch){
  const s=Math.sin(r),c=Math.cos(r),a=Math.sin(side),b=Math.cos(side);
  const f=Math.sin(r-pitch),g=Math.cos(r-pitch);
  m[d]=b;m[d+1]=a*f;m[d+2]=a*g;
  m[d+3]=-s*a;m[d+4]=c*g+s*f*b;m[d+5]=-c*f+s*g*b;
  m[d+6]=-c*a;m[d+7]=-s*g+c*f*b;m[d+8]=s*f+c*g*b;
}

// Record the rest orientation of the twelve rigid braid sections relative
// to the skull. The baked head and the two root positions stay untouched.
function bindBraids(rest){
  const basis=new Float32Array(12*9);
  for(let i=0;i<12;i++)for(let col=0;col<3;col++)for(let a=0;a<3;a++){
    const p=(6+i)*16+col*4,q=80+4*a;
    basis[i*9+col*3+a]=rest[p]*rest[q]+rest[p+1]*rest[q+1]+rest[p+2]*rest[q+2];
  }
  const rot=new Float32Array(9);
  return (mat,sample)=>{
    for(let i=0;i<12;i++){
      const j=i%LINKS,side=i<6?-1:1,off=(6+i)*16;
      const amp=1.30+.18*j;
      const swing=sample(j,0,.75+side*.4)*amp;
      const lift=sample(j,1,.75+side*.4)*amp;
      bend(rot,0,1.15-.13*j,side*.039+1.24*Math.tanh(swing),.39*Math.tanh(lift*2)-.024);
      for(let col=0;col<3;col++){
        const p=9*i+3*col;
        const x=basis[p],y=basis[p+1],z=basis[p+2];
        const h=rot[0]*x+rot[3]*y+rot[6]*z;
        const k=rot[1]*x+rot[4]*y+rot[7]*z;
        const l=rot[2]*x+rot[5]*y+rot[8]*z;
        for(let a=0;a<3;a++){
          mat[off+4*col+a]=(mat[80+a]*h+mat[84+a]*k+mat[88+a]*l)*(col===2?1.23:1);
        }
      }
      if(j<5)for(let a=0;a<3;a++)mat[off+28+a]=mat[off+12+a]+mat[off+8+a];
    }
  };
}

// Blend adjacent frames on the existing mesh. Store only affected vertices
// and always skin from immutable bind data, including after a quality switch.
function binding(model){
  const {mesh,parts}=model,offsets=[],weights=[],bind=[];
  for(let i=0;i<parts.length;i++){
    const p=i*10,j=parts[i],y=mesh[p+1],z=mesh[p+2];
    let group,u;
    if(j===5&&y<-.175&&z<.035){
      group=0;u=(.035-z)/.635*softStep((-y-.175)/.088);
    }else if(j===CLOTH){group=y<0?1:2;u=(-z-.027)/.62;}
    else if((j===22||j===27)&&z<-.025){group=j===22?3:4;u=(-z-.025)/.34;}
    else continue;
    const f=limit(u,0,1)*LINKS,ix=Math.min(LINKS-1,Math.floor(f));
    offsets.push(p,(group*7+ix)*12);weights.push(f-ix);
    for(let a=0;a<6;a++)bind.push(mesh[p+a]);
  }
  return {offsets:new Uint32Array(offsets),weights:new Float32Array(weights),bind:new Float32Array(bind)};
}

export function secondary(models,tracks,rest){
  const hair=bindBraids(rest);
  const skins=models.map(binding),frames=new Float32Array(5*7*12);
  let frame,track,drift;
  function sample(j,axis,lag=0){
    const u=Math.max(0,frame-lag),i=Math.min(STEPS-1,Math.floor(u));
    const p=(i*LINKS+j)*4+axis;
    const offset=drift?(axis%2?drift.rise:drift.trail)*(axis<2?1:.46)*(.3+j*.24):0;
    return offset+track[p]+(u-i)*(track[p+4*LINKS]-track[p]);
  }
  function chain(group){
    const locks=group===0,leather=group>=3;
    const side=group===1?-1:1;
    let y=locks?-.19:leather?0:side*.165,z=locks?.035:leather?-.025:-.027;
    let x0=0,y0=y,z0=z;
    for(let i=0;i<=LINKS;i++){
      const d=(group*7+i)*12,j=Math.max(0,i-1);
      const amp=(i===0?0:.86+.12*j)*(leather?.42:locks?1.27:2.1);
      const lag=leather?0:locks?0:1.6;
      const swing=sample(j,locks?0:2,lag)*amp;
      const lift=sample(j,locks?1:3,lag)*amp;
      const dy=locks?-.088+.016*j:leather?0:side*.022;
      const dz=-(locks?.635:leather?.34:.62)/LINKS;
      const pitch=locks?.36*Math.tanh(lift*2):leather?.23*Math.tanh(lift*3):side*(.33*Math.tanh(lift*side*3)+.09*(i/6));
      bend(frames,d,Math.atan2(-dy,-dz),1.22*Math.tanh(swing),pitch);
      if(i){
        x0+=frames[d+3]*dy+frames[d+6]*dz;
        y0+=frames[d+4]*dy+frames[d+7]*dz;
        z0+=frames[d+5]*dy+frames[d+8]*dz;
        y+=dy;z+=dz;
      }
      frames[d+9]=x0-frames[d+3]*y-frames[d+6]*z;
      frames[d+10]=y0-frames[d+4]*y-frames[d+7]*z;
      frames[d+11]=z0-frames[d+5]*y-frames[d+8]*z;
    }
  }
  return (level,mat,kind,t,enabled=true,life=null)=>{
    drift=life;
    const {mesh}=models[level],{offsets,weights,bind}=skins[level];
    if(enabled){
      // Let even the most delayed tip reach rest on the last return frame.
      track=tracks[kind];frame=limit((t+(life ? .04*softStep((t-3)/.14) : 0))*HZ,0,STEPS);
      hair(mat,sample);
      for(let g=0;g<5;g++)chain(g);
    }
    for(let i=0;i<weights.length;i++){
      const v=offsets[i*2],d=offsets[i*2+1],f=weights[i];
      for(let k=0;k<6;k+=3){
        const p=i*6+k,x=bind[p],y=bind[p+1],z=bind[p+2];
        for(let a=0;a<3;a++){
          if(!enabled){mesh[v+k+a]=bind[p+a];continue;}
          const u=d+a,w=u+12;
          const m=frames[u]*x+frames[u+3]*y+frames[u+6]*z+(k?0:frames[u+9]);
          const n=frames[w]*x+frames[w+3]*y+frames[w+6]*z+(k?0:frames[w+9]);
          mesh[v+k+a]=m+f*(n-m);
        }
      }
    }
  };
}
