// Pre-multiply only these joints by a rigid transform. Axis-angle vectors
// are in radians, pivots in metres, all in frame-one coordinates. Apply
// distal rotations first so a bent elbow travels with its shoulder.
export function turn(m,chain,[x,y,z],[a,b,c],weight,dy=0,dz=0,dx=0){
  if(!weight)return;
  const angle=Math.hypot(a,b,c);
  if(angle){a/=angle;b/=angle;c/=angle;}
  const s=Math.sin(angle*weight),h=Math.cos(angle*weight),d=1-h;
  const xx=h+d*a*a,xy=d*a*b-s*c,xz=d*a*c+s*b;
  const yx=d*b*a+s*c,yy=h+d*b*b,yz=d*b*c-s*a;
  const zx=d*c*a-s*b,zy=d*c*b+s*a,zz=h+d*c*c;
  const tx=x+dx-xx*x-xy*y-xz*z,ty=y+dy-yx*x-yy*y-yz*z,tz=z+dz-zx*x-zy*y-zz*z;
  for(const joint of chain){
    for(let k=16*joint;k<16*joint+16;k+=4){
      const u=m[k],v=m[k+1],w=m[k+2],p=m[k+3];
      m[k]=xx*u+xy*v+xz*w+tx*p;
      m[k+1]=yx*u+yy*v+yz*w+ty*p;
      m[k+2]=zx*u+zy*v+zz*w+tz*p;
    }
  }
}
