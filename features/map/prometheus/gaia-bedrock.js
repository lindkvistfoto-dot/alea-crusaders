import {Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {ruinStone} from './gaia-ruin-finish.js';
import {completeVillage} from './gaia-layout.js';

const h=Math.sqrt(3)/2;
const rim=[[h,-.5],[h,.5],[0,1],[-h,.5],[-h,-.5],[0,-1]];
const palette=colors=>colors.map(rgb=>[16,8,0].map(shift=>((rgb>>shift&255)/255)**2.2));
const soil=palette([0x674932,0x77583f,0x5c4332,0x594430,0x664a37]);
const ledge=palette([0x796c59,0x90816e,0x726454,0x847562,0x817462]);
const shale=palette([0x504b48,0x706456,0x686059,0x5b544d,0x494848]);
const growth=palette([0x6a7b3b,0x778242,0x626e33,0x93904a,0x515e37]);
const bottom=-.71;
const depths=[-.02,-.112,-.205,-.365,-.464,-.61,bottom];
const insets=[0,.036,.068,.084,.116,.147,.207];

// Every corner belongs to one, two or three cells. Its inward bisector
// follows from the visible centres alone, even at reentrant corners and holes.
function boundary(cells){
  const vertices=new Map(),edges=new Map(),caps=[];
  for(const {x,z,seed} of cells){
    const corners=rim.map(([u,v])=>{
      const key=Math.round((x+u)*1e5)+','+Math.round((z+v)*1e5);
      if(!vertices.has(key))vertices.set(key,{key,x:x+u,z:z+v,dx:0,dz:0});
      const p=vertices.get(key);
      p.dx-=u/h;p.dz-=v/h;
      return p;
    });
    caps.push({x,z,corners});
    for(let i=0;i<6;i++){
      const a=corners[i],b=corners[(i+1)%6];
      if(!edges.delete(b.key+'/'+a.key))edges.set(a.key+'/'+b.key,{a,b,seed:(seed|0)^Math.imul(i+1,0x9e3779b1)});
    }
  }
  return {edges,caps,vertices};
}

function courses(vertices){
  for(const p of vertices){
    const {x,z,dx,dz}=p;
    const wave=.045*Math.sin(x*2.7+z*1.63)+.021*Math.cos(z*4.1-x*3.59);
    p.rows=insets.map((d,i)=>{
      if(i&&i<6)d*=1+.17*Math.sin(5.2*x+8.1*z+i);
      const drop=i&&i<6?wave+.022*Math.sin(7*x+z*2.5+i*4):0;
      return [x+d*dx,depths[i]+drop,z+d*dz];
    });
  }
}

function surfaces(edges,caps,extra=0){
  // At most 30 fractured slabs and three 12-leaf stems per exposed edge.
  const capacity=edges*(30*22+36*10)+caps*18+extra;
  const pos=new Float32Array(3*capacity),norm=new Float32Array(3*capacity);
  const colors=new Float32Array(4*capacity);
  const indices=new (capacity>65535?Uint32Array:Uint16Array)(edges*(30*30+36*12)+caps*18+extra);
  let vertices=0,count=0;
  function face(points,color,value){
    const p=points[0],q=points[1],r=points[2];
    const a=q[0]-p[0],b=q[1]-p[1],c=q[2]-p[2],d=r[0]-p[0],e=r[1]-p[1],f=r[2]-p[2];
    const u=b*f-c*e,v=c*d-a*f,w=a*e-b*d;
    const length=Math.sqrt(u*u+v*v+w*w);
    if(length<1e-10)return;
    const base=vertices;
    for(let i=0;i<points.length;i++){
      const point=points[i],k=value*(point[3]??1),j=vertices*3,l=vertices*4;
      pos[j]=point[0];pos[j+1]=point[1];pos[j+2]=point[2];
      norm[j]=u/length;norm[j+1]=v/length;norm[j+2]=w/length;
      const tint=point[4]??color;
      colors[l]=k*tint[0];colors[l+1]=k*tint[1];colors[l+2]=k*tint[2];colors[l+3]=1;
      vertices++;
    }
    for(let i=2;i<points.length;i++){
      indices[count++]=base;indices[count++]=base+i-1;indices[count++]=base+i;
    }
  }
  function emit(root){
    if(!count)return;
    const geometry=new Geometry3D({dynamic:true,positions:pos.subarray(0,3*vertices),normals:norm.subarray(0,3*vertices),
      colors:colors.subarray(0,4*vertices),indices:indices.subarray(0,count),
      interleave:false,quantizeNormals:false});
    const material=new Material3D({roughness:.94,vertexColors:true,extraBits:[ruinStone]});
    material.data.ruinPhase=.727;
    const mesh=root.addChild(new Mesh3D({geometry,material,castShadow:false,receiveShadow:true}));
    mesh.label='gaia/bedrock';
  }
  return {face,emit};
}

function cliff({a,b,seed},face){
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=list=>list[Math.floor(list.length*rand())];
  const nx=b.z-a.z,nz=a.x-b.x;
  // Project flat, chipped fronts from a continuous recessed joint. Each
  // course splits at different points, so fissures do not form stacks.
  for(let i=0;i<6;i++){
    const [x,y,z]=a.rows[i],[u,v,w]=b.rows[i];
    const [X,Y,Z]=a.rows[i+1],[U,V,W]=b.rows[i+1];
    const earth=i<2;
    const count=Math.floor(earth?4+rand()*4:2+rand()*3);
    const lift=[.015,.029,.051,.056,.069,.056][i];
    const shade=[1.05,.78,.89,.81,.65,.39][i];
    const at=(s,t,d,light)=>[
      (x+(u-x)*s)*(1-t)+(X+(U-X)*s)*t+nx*d,
      (y+(v-y)*s)*(1-t)+(Y+(V-Y)*s)*t,
      (z+(w-z)*s)*(1-t)+(Z+(W-Z)*s)*t+nz*d,light];
    let l=0,L=0;
    for(let j=1;j<=count;j++){
      const r=j===count?1:(j+rand()*.46-.23)/count;
      const R=j===count?1:(j+rand()*.50-.25)/count;
      const color=pick(earth?soil:rand()<(i===2?.66:.29)?ledge:shale);
      const k=shade*(.74+.49*rand()),depth=lift*(.43+rand()*.56);
      const outside=[at(l,0,0,.37),at(r,0,0,.39),at(R,1,0,.24),at(L,1,0,.21)];
      function chip(t,right){
        const left=l+(L-l)*t,width=r+(R-r)*t-left;
        const cut=.032+.129*rand();
        const front=Math.min(depth*(.54+.46*rand()),i===0?t*.029:1);
        return at(left+width*(right?1-cut:cut),t,front,1.13-.39*t);
      }
      const inner=[chip(.14+rand()*.16,false),chip(.075+rand()*.23,true),
        chip(.73+rand()*.21,true),chip(.75+rand()*.18,false)];
      for(let f=0;f<4;f++){
        const g=(f+1)%4;
        face([outside[f],outside[g],inner[g],inner[f]],color,k*(f===0?1.27:f===2?.49:.82));
      }
      face([inner[0],inner[1],inner[2]],color,k);
      face([inner[2],inner[3],inner[0]],color,k*(.91+rand()*.15));
      l=r;L=R;
    }
  }

  // Tufts root in the topsoil. Fold each leaf along its vein and let the
  // two halves catch different amounts of light against the darker ledges.
  const at=(s,y,d,light)=>[a.x-s*nz-nx*d,y,a.z+s*nx-nz*d,light];
  for(let n=0;n<3;n++){
    if(rand()<.32)continue;
    const start=.115+(.76/3)*(n+rand()),length=.098+.29*rand(),swing=rand()*.086-.043;
    const path=(t,x,y,d,gain)=>at(start+swing*t+.014*Math.sin(t*7)+x,-.021-length*t+y,.004+.015*t+d,gain);
    const steps=Math.ceil(length/.034);
    for(let j=0;j<steps;j++){
      const t=j/steps,q=(j+1)/steps;
      const vein=path(t,0,0,0,.65);
      face([vein,path(t,.009,0,0,.8),path(q,.007,0,0,.7),path(q,0,0,0,.56)],soil[1],1);
      const w=(.038+.031*rand())*(1-.59*t),side=j%2?1:-1,color=pick(growth);
      const tip=path(t,w*side,-w*1.5,-.003,1.08);
      const left=path(t,(side*.55-.54)*w,-w*(.74+.34*side),.008,.78);
      const right=path(t,(side*.55+.54)*w,-w*(.74-.34*side),.008,1);
      face([vein,right,tip],color,1.31);
      face([vein,tip,left],color,.93);
    }
  }
}

// Join the fully released Bystrid board to its 15 × 15 foundation. Its
// outer rows end at z=1 and z=14. The right edge of both rows is 16h,
// leaving two corner pockets beyond the four edge strips. No new cells
// are added to the walking surface, the picking layer or the visibility map.
const divisions=7;
const bankColours=palette([0x4c3a2b,0x4f452f,0x434a28,0x445424]);
function bank({a,b,seed},face,corner=false){
  const horizontal=!corner&&(a.z<=1&&b.z<=1||a.z>=14&&b.z>=14);
  if(!horizontal&&a.x===0&&b.x===0)return;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  // A shallow, mossy stone shelf slopes up to the edge of the frame.
  // Independent strips share all their ends, including acute corners.
  const at=(u,v)=>{
    if(u>0&&u<1&&v>0&&v<1){
      u+=(rand()-.5)*.49/divisions;v+=(rand()-.5)*.49/divisions;
    }
    const x=a.x+(b.x-a.x)*u,z=a.z+(b.z-a.z)*u;
    const X=horizontal?x:x+((x<7.5?0:15)-x)*v;
    const Z=horizontal?z+((z<7.5?0:15)-z)*v:z;
    const wave=.5+.24*Math.cos(X*9+Z*6)+.19*Math.sin(X*21-Z*5);
    // The top/bottom strips meet the corner pockets at a right angle.
    // Pin that shared vertical seam to the same level as the hex rim.
    const width=horizontal?Math.min(z,15-z,x,16*h-x):Math.min(x,15-x);
    const y=-.02-(.028+.07*wave)*Math.sin(Math.PI*v)*Math.min(1,2*width);
    const roots=.5+.22*Math.sin(6*X+Z*8)+.26*Math.cos(4*X-3*Z);
    return [X,y,Z,.52+.52*wave+.10*rand(),bankColours[Math.floor(4*roots)]];
  };
  let before;
  for(let i=0;i<=divisions;i++){
    const row=[];
    for(let j=0;j<=divisions;j++){
      row.push(at(i/divisions,j/divisions));
      if(!i||!j)continue;
      const A=before[j-1],B=row[j-1],C=row[j],D=before[j];
      face([A,B,C],null,1);
      face([A,C,D],null,1);
      if(rand()>.26)continue;
      // Fractured gravel lies within its triangle, away from the playable hex.
      const chip=rand()<.25?growth:rand()<.6?shale:ledge;
      const tint=chip[Math.floor(rand()*chip.length)],gain=.64+rand()*.42;
      const center=[(A[0]+B[0]+C[0])/3,(A[1]+B[1]+C[1])/3,(A[2]+B[2]+C[2])/3];
      const gravel=[A,B,C].map(p=>{
        const f=.17+rand()*.65;
        return [...center.map((v,k)=>v+(p[k]-v)*f),.42];
      });
      center[1]+=.008+rand()*.024;
      for(let k=0;k<3;k++)face([gravel[k],gravel[(k+1)%3],center],tint,gain);
    }
    before=row;
  }
}
function foundation(edges,face){
  for(const edge of edges.values())bank(edge,face);
  bank({a:{x:16*h,z:0},b:{x:16*h,z:1},seed:211},face,true);
  bank({a:{x:16*h,z:14},b:{x:16*h,z:15},seed:818},face,true);
  const corners=[[0,0],[15,0],[15,15],[0,15]],ring=[];
  for(const [i,[x,z]] of corners.entries()){
    const [u,v]=corners[(i+1)%4];
    for(let j=0;j<15;j++){
      const X=x+(u-x)*j/15,Z=z+(v-z)*j/15;
      ring.push({x:X,z:Z,dx:X===0?1:X===15?-1:0,dz:Z===0?1:Z===15?-1:0});
    }
  }
  courses(ring);
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length];
    cliff({a,b,seed:Math.imul(i+1,0x9e3779b1)},face);
    face([[7.5,bottom,7.5],a.rows[6],b.rows[6]],shale[0],.25);
  }
}

export function bedrock(cells){
  const root=new Container3D(),{edges,caps,vertices}=boundary(cells);
  // Restricted or partial layouts must retain their exact silhouette,
  // including holes. Only the canonical released floor has a square base.
  if(completeVillage(cells)){
    const mesh=surfaces(60,0,(edges.size+2)*divisions**2*15+60*3);
    foundation(edges,mesh.face);
    mesh.emit(root);
    return root;
  }
  const mesh=surfaces(edges.size,caps.length);
  courses(vertices.values());
  for(const edge of edges.values())cliff(edge,mesh.face);
  for(const {x,z,corners} of caps){
    for(let i=0;i<6;i++){
      mesh.face([[x,bottom,z],corners[i].rows[6],corners[(i+1)%6].rows[6]],shale[0],.25);
    }
  }
  mesh.emit(root);
  return root;
}
