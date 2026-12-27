// Orthographic depth in map metres. This local scratch buffer is used once
// per build, before upload, and is never sampled by gameplay or picking.
const scale=52,stride=884,offset=1;
function stamp(depth,mesh,x,z){
  const {indices,positions:p}=mesh.geometry;
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const ax=(p[a]+x+offset)*scale,az=(p[a+2]+z+offset)*scale;
    const ux=(p[b]-p[a])*scale,uz=(p[b+2]-p[a+2])*scale;
    const vx=(p[c]-p[a])*scale,vz=(p[c+2]-p[a+2])*scale;
    const det=ux*vz-vx*uz;
    if(Math.abs(det)<.001)continue;
    const y=p[a+1],dy=p[b+1]-y,dv=p[c+1]-y;
    const top=Math.max(0,Math.ceil(az+Math.min(0,uz,vz)));
    const bottom=Math.min(stride-1,Math.floor(az+Math.max(0,uz,vz)));
    const left=Math.max(0,Math.ceil(ax+Math.min(0,ux,vx)));
    const right=Math.min(stride-1,Math.floor(ax+Math.max(0,ux,vx)));
    for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++){
      const u=((col-ax)*vz-(row-az)*vx)/det;
      const v=((row-az)*ux-(col-ax)*uz)/det;
      if(u<0||v<0||u+v>1)continue;
      const j=row*stride+col;
      depth[j]=Math.max(depth[j],y+u*dy+v*dv);
    }
  }
}

const rays=[1,-1,stride,-stride,stride+1,stride-1,-stride+1,-stride-1];
// Approximate the fraction of visible sky above each stone. A taller
// object nearby should darken a joint more than one across the street.
// Direct moving shadows are still supplied by the actual scene lights.
export function contactShade(floor,sections,verge){
  const depth=new Float32Array(stride*stride).fill(-1);
  for(const mesh of floor.children)stamp(depth,mesh,0,0);
  for(const mesh of verge?.children||[])stamp(depth,mesh,0,0);
  for(const {cell,node} of sections){
    for(const mesh of node.children){
      if(mesh.label?.includes('masonry')||mesh.label?.includes('undergrowth'))stamp(depth,mesh,cell.x,cell.z);
    }
  }
  for(const mesh of floor.children){
    const {positions:p,attributes}=mesh.geometry;
    const colors=attributes.aColor.buffer.data;
    for(let i=0,j=0;i<p.length;i+=3,j+=4){
      const k=Math.round((p[i]+offset)*scale)+stride*Math.round((p[i+2]+offset)*scale);
      const h=p[i+1]+.006;
      let blocked=0;
      for(const d of rays){
        const slope=Math.max(0,(depth[k+d*2]-h)*19,(depth[k+d*6]-h)*6,(depth[k+d*16]-h)*1.57,(depth[k+d*31]-h)*.43);
        blocked+=slope/(.72+slope);
      }
      const visibility=Math.max(.24,1-.112*blocked);
      colors[j]*=visibility;
      colors[j+1]*=visibility;
      colors[j+2]*=.06+.94*visibility;
    }
  }
}
