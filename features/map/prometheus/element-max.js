// 163. A crown, mantle and rising tongues cut from the same fire as the
// elemental. Control points in millimetres, in 41's Z-up bind space.
// Each rail is the centre of a twisting, lenticular flame volume.
// First point inside the original surface, final point at the flame tip.
const crest=[
  ['h',39, [  0, 40,1860],[-46, 26,1972],[ 52, -24,1984],[  5,-45,2088]],
  ['h',30, [ 41, 58,1866],[125, 53,1965],[ 19, -36,1973],[101,-59,2045]],
  ['h',20, [ 89, 39,1885],[201, 49,1931],[100,-106,1954],[169,-97,2006]],
  ['h',23, [ 98, 21,1824],[222, 29,1828],[196, -13,1925],[273, 17,1912]],
  ['h',28, [ 53,-69,1857],[ 97,-210,1934],[175,-127,1977],[134,-244,2023]],
  ['r',24, [139,  1,1557],[224, 29,1632],[256, -54,1580],[327,-63,1670]],
  ['r',15, [182,  1,1555],[248, 47,1611],[274,  -8,1545],[311,  3,1604]],
  ['f',21, [187,  0, 964],[296, 19,1014],[200,  38,1124],[285,-27,1203]],
  ['f',13, [187,  4, 984],[242, 94,1031],[167,  33,1073],[210,101,1141]]
];
const slices=16,sides=8;
const upperCount=(2*crest.length-1)*sides*(slices+1);

// Build once in the decoder. Never share renderer-owned geometry,
// palettes or poses between actors, just these immutable bind attributes.
export function elementMantle(joints41){
  const count=upperCount+7*sides*(slices+1);
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3);
  const colors=new Float32Array(count*4),uvs=new Float32Array(count*2);
  const joints=new Uint8Array(count*4),weights=new Float32Array(count*4);
  const indices=new Uint16Array(count/(slices+1)*slices*6);
  const bones=Object.fromEntries(joints41.map((b,i)=>[b.key,i]));
  let vertex=0,index=0;
  function tongue(bone,radius,a,b,c,d,phase,turn){
    for(let i=0;i<=slices;i++){
      const u=i/slices,v=1-u;
      const at=k=>(a[k]*v*v*v+3*b[k]*v*v*u+3*c[k]*v*u*u+d[k]*u*u*u)*.001;
      const slope=k=>(b[k]-a[k])*v*v+2*(c[k]-b[k])*v*u+(d[k]-c[k])*u*u;
      const x=at(0),y=at(1),z=at(2);
      const dx=slope(0),dy=slope(1),dz=slope(2);
      // Cross the tangent with +Y. These authored curves always rise
      // or travel sideways, so neither perpendicular can vanish.
      const h=Math.hypot(dx,dz),l=Math.hypot(h,dy);
      const ax=dz/h,az=-dx/h,bx=-dy*dx/(l*h),by=h/l,bz=-dy*dz/(l*h);
      const twist=phase+turn*u;
      const co=Math.cos(twist),si=Math.sin(twist);
      const width=.001*radius*(.009+v*(.75+.65*Math.sin(Math.PI*u)));
      for(let j=0;j<sides;j++,vertex++){
        const angle=j*(2*Math.PI/sides),p=Math.cos(angle),q=Math.sin(angle);
        const w=width*(p*co-.42*q*si),r=width*(p*si+.42*q*co);
        const n=Math.hypot(.42*p,q),nx=(.42*p*co-q*si)/n,ny=(.42*p*si+q*co)/n;
        const k=3*vertex,m=4*vertex;
        positions[k]=x+ax*w+bx*r;
        positions[k+1]=y+by*r;
        positions[k+2]=z+az*w+bz*r;
        normals[k]=ax*nx+bx*ny;
        normals[k+1]=by*ny;
        normals[k+2]=az*nx+bz*ny;
        colors[m]=.35+.48*q*q;
        colors[m+1]=colors[m+2]=0;
        colors[m+3]=1;
        uvs[2*vertex]=7;uvs[2*vertex+1]=u;
        joints[m]=bones[bone];weights[m]=1;
        if(!i)continue;
        const next=j+1===sides?vertex-j:vertex+1;
        indices[index++]=vertex-sides;indices[index++]=next-sides;indices[index++]=next;
        indices[index++]=vertex-sides;indices[index++]=next;indices[index++]=vertex;
      }
    }
  }
  for(const sign of [1,-1]){
    for(let i=sign===1?0:1;i<crest.length;i++){
      const [joint,r,...points]=crest[i];
      const bone=joint==='f'?(sign===1?'f0':'f1'):joint;
      const rail=points.map(([x,y,z],k)=>[sign*x,y,z+(sign===1?0:Math.sin(i*2)*k*6)]);
      tongue(bone,r,...rail,sign*.15,sign*(1.9+.38*(i%3)));
    }
  }
  // Fire peeling away from the core. The first joint follows the foot
  // of the column, so the tongues vanish with the actor on dismissal.
  for(let i=0;i<7;i++){
    const a=2*Math.PI*i/7,bend=.76+.13*Math.sin(i*2);
    const point=(r,w,z)=>[r*Math.cos(a+w),r*Math.sin(a+w),z];
    tongue('base0',38,point(187,0,53),point(433,.42,202),
      point(128,bend,313),point(264,bend+.46,530+112*Math.sin(5*i)),a,2.1);
  }
  return {count,positions,normals,colors,uvs,joints,weights,indices};
}

// The little spirit between the caster's hands has no ground column.
// Its complete upper mantle is the prefix of the combat geometry.
export function upperMantle({positions,normals,colors,uvs,joints,weights,indices}){
  return {
    count:upperCount,positions:positions.subarray(0,upperCount*3),normals:normals.subarray(0,upperCount*3),
    colors:colors.subarray(0,upperCount*4),uvs:uvs.subarray(0,upperCount*2),
    joints:joints.subarray(0,upperCount*4),weights:weights.subarray(0,upperCount*4),
    indices:indices.subarray(0,upperCount/(slices+1)*slices*6)
  };
}
