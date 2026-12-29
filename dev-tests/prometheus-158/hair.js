// Diagnostic only, outside measured frames. Replay the MAX wind and the
// camera-facing edges from max-hair.js at the current pose. Only scalp
// ribbons are counted, excluding eyebrow and eyelash controls. Includes
// all submitted triangles before viewport clipping, occlusion and MSAA.
export function hairStats(actor,rect){
  const stats={total:0,area1:0,area3:0,edge1:0,edge3:0};
  for(const root of actor.node.children){
    if(!root.visible)continue;
    for(const mesh of root.children){
      const g=mesh.geometry;
      if(!mesh.visible||g?.attributes.aPosition?.format!=='float32x4'||
        g.morphTargetCount||!mesh.material.extraBits?.length)continue;
      const xy=projectRibbon(mesh,rect),idx=g.indices;
      for(let i=0;i<idx.length;i+=3){
        const a=idx[i]*2,b=idx[i+1]*2,d=idx[i+2]*2;
        const x=xy[b]-xy[a],y=xy[b+1]-xy[a+1],u=xy[d]-xy[a],v=xy[d+1]-xy[a+1];
        const area=Math.abs(x*v-y*u)*.5,edge=Math.max(x*x+y*y,u*u+v*v,(u-x)**2+(v-y)**2);
        stats.total++;
        if(area<1)stats.area1++;
        if(area<3)stats.area3++;
        if(edge<1)stats.edge1++;
        if(edge<9)stats.edge3++;
      }
    }
  }
  return stats;
}

function projectRibbon(mesh,{cam,w,h}){
  const attr=mesh.geometry.attributes,p=attr.aPosition.buffer.data,t=attr.aNormal.buffer.data;
  const mask=attr.aColor1?.buffer.data,mat=mesh.material.data;
  const {cw,ch,mid,s,c,D,F,tx,tz}=cam,vx=tx*c,vy=s,vz=tz*c;
  const m=mesh.getGlobalTransform().elements;
  const xy=new Float32Array(p.length/2),vectors=[];
  if(mask)for(let i=0;mat['fiber'+i+'v0'];i++)vectors[i]=[0,1,2].map(j=>mat['fiber'+i+'v'+j]);
  for(let i=0;i<p.length;i+=8){
    let x=p[i],y=p[i+1],z=p[i+2];
    if(mask){
      const wind=vectors[mask[i+3]];
      for(let k=0;k<3;k++){
        const v=wind[k],r=mask[i+k]/65535;
        x+=r*v[0];y+=r*v[1];z+=r*v[2];
      }
    }
    const X=m[0]*x+m[4]*y+m[8]*z+m[12],Y=m[1]*x+m[5]*y+m[9]*z+m[13],Z=m[2]*x+m[6]*y+m[10]*z+m[14];
    const a=m[0]*t[i]+m[4]*t[i+1]+m[8]*t[i+2],b=m[1]*t[i]+m[5]*t[i+1]+m[9]*t[i+2],d=m[2]*t[i]+m[6]*t[i+1]+m[10]*t[i+2];
    const dx=b*vz-d*vy,dy=d*vx-a*vz,dz=a*vy-b*vx;
    const inv=1/Math.sqrt(Math.max(1e-8*(a*a+b*b+d*d),dx*dx+dy*dy+dz*dz,1e-16));
    for(let j=0;j<2;j++){
      const radius=p[i+4*j+3]*inv,xp=X+radius*dx,yp=Y+radius*dy,zp=Z+radius*dz;
      const v=xp*tx+zp*tz,depth=D+(mid-yp)*s-v*c,q=i/2+2*j;
      xy[q]=F*(xp*tz-zp*tx)/depth*w/cw;
      xy[q+1]=F*((mid-yp)*c+v*s)/depth*h/ch;
    }
  }
  return xy;
}
